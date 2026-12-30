import uuid
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.audit import log_audit
from app.database import get_db
from app.models import Complaint, User, Vehicle, Violation, utcnow
from app.schemas import ComplaintCreateRequest, ComplaintPublicOut, ComplaintUpdateRequest
from app.security import require_roles
from app.services.intelligence import run_intelligence_scan
from app.services.nlp_service import classify_complaint
from app.services.notifications import dispatch_notification

router = APIRouter(prefix="/api/complaints", tags=["Public Grievance & Complaints"])


@router.post("/", status_code=status.HTTP_201_CREATED)
def submit_complaint(payload: ComplaintCreateRequest, db: Session = Depends(get_db)):
    reg_norm = payload.vehicle_reg_number.strip().upper() if payload.vehicle_reg_number else None

    prior_count = 0
    if reg_norm:
        prior_count = db.query(Complaint).filter(Complaint.vehicle_reg_number == reg_norm).count()
        veh = db.query(Vehicle).filter(Vehicle.reg_number == reg_norm).first()
        if veh:
            prior_count += db.query(Violation).filter(Violation.vehicle_id == veh.id).count()

    nlp = classify_complaint(
        payload.description,
        incident_hour=payload.incident_hour,
        prior_offense_count=prior_count,
    )

    seq = db.query(Complaint).count() + 1
    ticket_number = f"SMG-CMP-2026-{seq:03d}"
    while db.query(Complaint).filter(Complaint.ticket_number == ticket_number).first():
        ticket_number = f"SMG-CMP-2026-{uuid.uuid4().hex[:4].upper()}"

    # Auto-assign to an active officer for queue triage
    default_officer = db.query(User).filter(User.role == "OFFICER", User.is_active.is_(True)).first()

    comp = Complaint(
        ticket_number=ticket_number,
        citizen_name=payload.citizen_name.strip(),
        citizen_phone=payload.citizen_phone.strip(),
        vehicle_reg_number=reg_norm,
        trip_receipt_code=payload.trip_receipt_code.strip().upper() if payload.trip_receipt_code else None,
        description=payload.description.strip(),
        auto_category=nlp["category"],
        priority=nlp["priority"],
        evidence_url=payload.evidence_url,
        status="OPEN",
        assigned_officer_id=default_officer.id if default_officer else None,
        created_at=utcnow(),
        updated_at=utcnow(),
    )
    db.add(comp)
    db.flush()

    dispatch_notification(
        db,
        title=f"Grievance Registered: {ticket_number}",
        message=f"Category: {comp.auto_category} | Priority: {comp.priority}. Shivamogga Traffic Police will review your complaint.",
        recipient_phone=comp.citizen_phone,
        channels=("SMS", "WHATSAPP"),
    )

    log_audit(
        db,
        action="COMPLAINT_SUBMITTED",
        target_type="COMPLAINT",
        target_id=ticket_number,
        details={
            "vehicle_reg_number": reg_norm,
            "auto_category": comp.auto_category,
            "priority": comp.priority,
            "reasoning": nlp["reasoning"],
        },
        actor_role="CITIZEN",
    )
    db.commit()
    run_intelligence_scan(db)

    return {
        "ticket_number": comp.ticket_number,
        "auto_category": comp.auto_category,
        "priority": comp.priority,
        "confidence": nlp["confidence"],
        "reasoning": nlp["reasoning"],
        "status": comp.status,
        "created_at": comp.created_at,
    }


@router.get("/track/{ticket_number}", response_model=ComplaintPublicOut)
def track_complaint_by_ticket(ticket_number: str, db: Session = Depends(get_db)):
    comp = (
        db.query(Complaint)
        .filter(Complaint.ticket_number == ticket_number.strip().upper())
        .first()
    )
    if not comp:
        raise HTTPException(status_code=404, detail="Complaint ticket not found")
    return ComplaintPublicOut(
        ticket_number=comp.ticket_number,
        vehicle_reg_number=comp.vehicle_reg_number,
        auto_category=comp.auto_category,
        priority=comp.priority,
        status=comp.status,
        resolution_notes=comp.resolution_notes,
        created_at=comp.created_at,
        updated_at=comp.updated_at,
    )


@router.get("/")
def list_complaints(
    status_filter: Optional[str] = None,
    priority_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    officer: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    q = db.query(Complaint)
    if status_filter:
        q = q.filter(Complaint.status == status_filter.upper())
    if priority_filter:
        q = q.filter(Complaint.priority == priority_filter.upper())
    rows = q.order_by(Complaint.created_at.desc()).all()
    return [
        {
            "id": c.id,
            "ticket_number": c.ticket_number,
            "citizen_name": c.citizen_name,
            "citizen_phone": c.citizen_phone,
            "vehicle_reg_number": c.vehicle_reg_number,
            "trip_receipt_code": c.trip_receipt_code,
            "description": c.description,
            "auto_category": c.auto_category,
            "priority": c.priority,
            "evidence_url": c.evidence_url,
            "status": c.status,
            "assigned_officer_id": c.assigned_officer_id,
            "resolution_notes": c.resolution_notes,
            "created_at": c.created_at,
            "updated_at": c.updated_at,
        }
        for c in rows
    ]


@router.patch("/{complaint_id}")
def update_complaint(
    complaint_id: int,
    payload: ComplaintUpdateRequest,
    db: Session = Depends(get_db),
    officer: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    comp = db.query(Complaint).filter(Complaint.id == complaint_id).first()
    if not comp:
        raise HTTPException(status_code=404, detail="Complaint not found")
    if payload.status not in ("OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"):
        raise HTTPException(status_code=400, detail="Invalid complaint status")

    prev = comp.status
    comp.status = payload.status
    if payload.assigned_officer_id is not None:
        comp.assigned_officer_id = payload.assigned_officer_id
    if payload.resolution_notes is not None:
        comp.resolution_notes = payload.resolution_notes
    comp.updated_at = utcnow()

    dispatch_notification(
        db,
        title=f"Grievance {comp.ticket_number} Updated: {comp.status}",
        message=comp.resolution_notes or f"Your grievance status is now {comp.status}.",
        recipient_phone=comp.citizen_phone,
        channels=("SMS", "WHATSAPP"),
    )

    log_audit(
        db,
        action="COMPLAINT_UPDATED",
        target_type="COMPLAINT",
        target_id=comp.ticket_number,
        details={"previous": prev, "new": comp.status, "notes": comp.resolution_notes},
        actor=officer,
    )
    db.commit()
    return {"id": comp.id, "ticket_number": comp.ticket_number, "status": comp.status}
