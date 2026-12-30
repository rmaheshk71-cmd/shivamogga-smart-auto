from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.audit import log_audit
from app.database import get_db
from app.models import (
    Driver,
    Inspection,
    IntelligenceAlert,
    User,
    Vehicle,
    Violation,
    utcnow,
)
from app.schemas import AlertReviewRequest, InspectionCreateRequest, ViolationCreateRequest
from app.security import require_roles
from app.services.intelligence import run_intelligence_scan
from app.services.notifications import dispatch_notification

router = APIRouter(prefix="/api/inspections", tags=["Inspections, Violations & Intelligence"])


@router.get("/")
def list_inspections(
    db: Session = Depends(get_db),
    officer: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    rows = db.query(Inspection).order_by(Inspection.inspected_at.desc()).limit(100).all()
    return [
        {
            "id": i.id,
            "officer_id": i.officer_id,
            "officer_name": i.officer.name if i.officer else "Officer",
            "driver_id": i.driver_id,
            "driver_name": i.driver.user.name if i.driver and i.driver.user else "",
            "driver_reg_id": i.driver.reg_id if i.driver else "",
            "vehicle_id": i.vehicle_id,
            "vehicle_reg_number": i.vehicle.reg_number if i.vehicle else "",
            "location_text": i.location_text,
            "lat": i.lat,
            "lng": i.lng,
            "permit_verified": i.permit_verified,
            "docs_verified": i.docs_verified,
            "remarks": i.remarks,
            "evidence_photo_url": i.evidence_photo_url,
            "inspected_at": i.inspected_at,
        }
        for i in rows
    ]


@router.post("/", status_code=status.HTTP_201_CREATED)
def log_field_inspection(
    payload: InspectionCreateRequest,
    db: Session = Depends(get_db),
    officer: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    driver = db.query(Driver).filter(Driver.id == payload.driver_id).first()
    vehicle = db.query(Vehicle).filter(Vehicle.id == payload.vehicle_id).first()
    if not driver or not vehicle:
        raise HTTPException(status_code=404, detail="Driver or vehicle not found")

    insp = Inspection(
        officer_id=officer.id,
        driver_id=driver.id,
        vehicle_id=vehicle.id,
        location_text=payload.location_text.strip(),
        lat=payload.lat,
        lng=payload.lng,
        permit_verified=payload.permit_verified,
        docs_verified=payload.docs_verified,
        remarks=payload.remarks,
        evidence_photo_url=payload.evidence_photo_url,
        inspected_at=utcnow(),
    )
    db.add(insp)
    db.flush()

    violation_created = None
    if payload.violation_type and payload.action_taken:
        viol = Violation(
            inspection_id=insp.id,
            driver_id=driver.id,
            vehicle_id=vehicle.id,
            violation_type=payload.violation_type.strip(),
            severity=payload.severity,
            action_taken=payload.action_taken,
            fine_amount=payload.fine_amount,
            verified_by_officer=True,
        )
        db.add(viol)
        db.flush()
        violation_created = viol.id

        if payload.action_taken == "SUSPENSION":
            driver.approval_status = "SUSPENDED"
            vehicle.approval_status = "SUSPENDED"

        if driver.user:
            dispatch_notification(
                db,
                title=f"Traffic Violation Recorded: {payload.action_taken}",
                message=f"{payload.violation_type} recorded on {vehicle.reg_number} at {payload.location_text}. Action: {payload.action_taken} (Fine Rs {payload.fine_amount}).",
                recipient_user_id=driver.user_id,
                recipient_phone=driver.user.phone,
            )

    log_audit(
        db,
        action="FIELD_INSPECTION_LOGGED",
        target_type="INSPECTION",
        target_id=insp.id,
        details={
            "vehicle": vehicle.reg_number,
            "location": insp.location_text,
            "permit_verified": insp.permit_verified,
            "docs_verified": insp.docs_verified,
            "violation_id": violation_created,
        },
        actor=officer,
    )
    db.commit()
    run_intelligence_scan(db)
    return {
        "id": insp.id,
        "vehicle_reg_number": vehicle.reg_number,
        "violation_id": violation_created,
        "inspected_at": insp.inspected_at,
    }


@router.get("/violations")
def list_violations(
    db: Session = Depends(get_db),
    officer: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    rows = db.query(Violation).order_by(Violation.created_at.desc()).limit(150).all()
    return [
        {
            "id": v.id,
            "inspection_id": v.inspection_id,
            "driver_id": v.driver_id,
            "driver_name": v.driver.user.name if v.driver and v.driver.user else "",
            "driver_reg_id": v.driver.reg_id if v.driver else "",
            "vehicle_id": v.vehicle_id,
            "vehicle_reg_number": v.vehicle.reg_number if v.vehicle else "",
            "violation_type": v.violation_type,
            "severity": v.severity,
            "action_taken": v.action_taken,
            "fine_amount": v.fine_amount,
            "verified_by_officer": v.verified_by_officer,
            "created_at": v.created_at,
        }
        for v in rows
    ]


@router.post("/violations", status_code=status.HTTP_201_CREATED)
def record_violation(
    payload: ViolationCreateRequest,
    db: Session = Depends(get_db),
    officer: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    driver = db.query(Driver).filter(Driver.id == payload.driver_id).first()
    vehicle = db.query(Vehicle).filter(Vehicle.id == payload.vehicle_id).first()
    if not driver or not vehicle:
        raise HTTPException(status_code=404, detail="Driver or vehicle not found")

    viol = Violation(
        inspection_id=payload.inspection_id,
        driver_id=driver.id,
        vehicle_id=vehicle.id,
        violation_type=payload.violation_type.strip(),
        severity=payload.severity,
        action_taken=payload.action_taken,
        fine_amount=payload.fine_amount,
        verified_by_officer=True,
    )
    db.add(viol)
    db.flush()

    if payload.action_taken == "SUSPENSION":
        driver.approval_status = "SUSPENDED"
        vehicle.approval_status = "SUSPENDED"

    if driver.user:
        dispatch_notification(
            db,
            title=f"Enforcement Action: {payload.action_taken}",
            message=f"{payload.violation_type} on {vehicle.reg_number}. Action: {payload.action_taken}.",
            recipient_user_id=driver.user_id,
            recipient_phone=driver.user.phone,
        )

    log_audit(
        db,
        action="VIOLATION_RECORDED",
        target_type="VIOLATION",
        target_id=viol.id,
        details={"vehicle": vehicle.reg_number, "type": viol.violation_type, "action": viol.action_taken},
        actor=officer,
    )
    db.commit()
    run_intelligence_scan(db)
    return {"id": viol.id, "vehicle_reg_number": vehicle.reg_number, "action_taken": viol.action_taken}


@router.get("/alerts")
def list_intelligence_alerts(
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    officer: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    q = db.query(IntelligenceAlert)
    if status_filter:
        q = q.filter(IntelligenceAlert.status == status_filter.upper())
    alerts = q.order_by(IntelligenceAlert.created_at.desc()).all()
    out = []
    for a in alerts:
        veh = db.query(Vehicle).filter(Vehicle.id == a.vehicle_id).first() if a.vehicle_id else None
        drv = db.query(Driver).filter(Driver.id == a.driver_id).first() if a.driver_id else None
        out.append(
            {
                "id": a.id,
                "alert_type": a.alert_type,
                "driver_id": a.driver_id,
                "driver_reg_id": drv.reg_id if drv else None,
                "driver_name": drv.user.name if drv and drv.user else None,
                "vehicle_id": a.vehicle_id,
                "vehicle_reg_number": veh.reg_number if veh else None,
                "title": a.title,
                "description": a.description,
                "severity": a.severity,
                "status": a.status,
                "reviewed_by": a.reviewed_by,
                "review_notes": a.review_notes,
                "created_at": a.created_at,
                "reviewed_at": a.reviewed_at,
            }
        )
    return out


@router.post("/alerts/scan")
def trigger_intelligence_scan(
    db: Session = Depends(get_db),
    officer: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    new_count = run_intelligence_scan(db)
    log_audit(
        db,
        action="INTELLIGENCE_SCAN_TRIGGERED",
        target_type="SYSTEM",
        target_id="ALERTS",
        details={"new_alerts_created": new_count},
        actor=officer,
    )
    db.commit()
    return {"new_alerts_created": new_count}


@router.patch("/alerts/{alert_id}/review")
def review_intelligence_alert(
    alert_id: int,
    payload: AlertReviewRequest,
    db: Session = Depends(get_db),
    officer: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    """Human-in-the-Loop verification of AI/automated compliance alerts."""
    alert = db.query(IntelligenceAlert).filter(IntelligenceAlert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")
    if payload.status not in ("CONFIRMED", "DISMISSED"):
        raise HTTPException(status_code=400, detail="Status must be CONFIRMED or DISMISSED")

    alert.status = payload.status
    alert.reviewed_by = officer.id
    alert.review_notes = payload.review_notes
    alert.reviewed_at = utcnow()

    created_violation_id = None
    if payload.status == "CONFIRMED" and payload.action_taken and alert.driver_id and alert.vehicle_id:
        viol = Violation(
            driver_id=alert.driver_id,
            vehicle_id=alert.vehicle_id,
            violation_type=f"Verified Alert: {alert.alert_type}",
            severity=alert.severity,
            action_taken=payload.action_taken,
            fine_amount=payload.fine_amount,
            verified_by_officer=True,
        )
        db.add(viol)
        db.flush()
        created_violation_id = viol.id
        if payload.action_taken == "SUSPENSION":
            drv = db.query(Driver).filter(Driver.id == alert.driver_id).first()
            veh = db.query(Vehicle).filter(Vehicle.id == alert.vehicle_id).first()
            if drv:
                drv.approval_status = "SUSPENDED"
            if veh:
                veh.approval_status = "SUSPENDED"

    log_audit(
        db,
        action=f"ALERT_{payload.status}",
        target_type="INTELLIGENCE_ALERT",
        target_id=alert.id,
        details={
            "alert_type": alert.alert_type,
            "action_taken": payload.action_taken,
            "violation_id": created_violation_id,
            "notes": payload.review_notes,
        },
        actor=officer,
    )
    db.commit()
    return {
        "id": alert.id,
        "status": alert.status,
        "violation_id": created_violation_id,
    }
