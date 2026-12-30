import uuid
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.audit import log_audit
from app.database import get_db
from app.models import SOSAlert, User, utcnow
from app.schemas import SOSActionRequest, SOSTriggerRequest
from app.security import require_roles
from app.services.notifications import dispatch_notification

router = APIRouter(prefix="/api/safety", tags=["Passenger SOS Safety Guardian"])


@router.post("/sos", status_code=status.HTTP_201_CREATED)
def trigger_sos(payload: SOSTriggerRequest, db: Session = Depends(get_db)):
    seq = db.query(SOSAlert).count() + 1
    code = f"SOS-SMG-{seq:03d}"
    while db.query(SOSAlert).filter(SOSAlert.alert_code == code).first():
        code = f"SOS-SMG-{uuid.uuid4().hex[:4].upper()}"

    alert = SOSAlert(
        alert_code=code,
        citizen_name=payload.citizen_name.strip(),
        citizen_phone=payload.citizen_phone.strip(),
        vehicle_reg_number=payload.vehicle_reg_number.strip().upper() if payload.vehicle_reg_number else None,
        trip_receipt_code=payload.trip_receipt_code.strip().upper() if payload.trip_receipt_code else None,
        lat=payload.lat,
        lng=payload.lng,
        trigger_type=payload.trigger_type,
        notes=payload.notes,
        status="ACTIVE_EMERGENCY",
        created_at=utcnow(),
    )
    db.add(alert)
    db.flush()

    # Notify active officers in-app + simulated emergency SMS/WhatsApp
    officers = db.query(User).filter(User.role.in_(["OFFICER", "ADMIN"]), User.is_active.is_(True)).all()
    for off in officers:
        dispatch_notification(
            db,
            title=f"EMERGENCY SOS {code}",
            message=f"Citizen {alert.citizen_name} ({alert.citizen_phone}) triggered {alert.trigger_type}. Vehicle: {alert.vehicle_reg_number or 'Unknown'} @ ({alert.lat:.4f}, {alert.lng:.4f}).",
            recipient_user_id=off.id,
            recipient_phone=off.phone,
            channels=("IN_APP", "SMS"),
        )

    dispatch_notification(
        db,
        title=f"SOS Alert Received ({code})",
        message="Shivamogga Traffic Police Control Room has received your live GPS coordinates.",
        recipient_phone=alert.citizen_phone,
        channels=("SMS", "WHATSAPP"),
    )

    log_audit(
        db,
        action="PASSENGER_SOS_TRIGGERED",
        target_type="SOS_ALERT",
        target_id=code,
        details={"vehicle": alert.vehicle_reg_number, "lat": alert.lat, "lng": alert.lng},
        actor_role="CITIZEN",
    )
    db.commit()
    db.refresh(alert)
    return {
        "id": alert.id,
        "alert_code": alert.alert_code,
        "status": alert.status,
        "vehicle_reg_number": alert.vehicle_reg_number,
        "lat": alert.lat,
        "lng": alert.lng,
        "created_at": alert.created_at,
    }


@router.get("/sos/{alert_code}")
def track_sos_public(alert_code: str, db: Session = Depends(get_db)):
    alert = db.query(SOSAlert).filter(SOSAlert.alert_code == alert_code.strip().upper()).first()
    if not alert:
        raise HTTPException(status_code=404, detail="SOS Alert not found")
    return {
        "alert_code": alert.alert_code,
        "status": alert.status,
        "vehicle_reg_number": alert.vehicle_reg_number,
        "lat": alert.lat,
        "lng": alert.lng,
        "created_at": alert.created_at,
        "resolved_at": alert.resolved_at,
    }


@router.get("/sos")
def list_sos_alerts(
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    officer: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    q = db.query(SOSAlert)
    if status_filter:
        q = q.filter(SOSAlert.status == status_filter.upper())
    rows = q.order_by(SOSAlert.created_at.desc()).all()
    return [
        {
            "id": a.id,
            "alert_code": a.alert_code,
            "citizen_name": a.citizen_name,
            "citizen_phone": a.citizen_phone,
            "vehicle_reg_number": a.vehicle_reg_number,
            "trip_receipt_code": a.trip_receipt_code,
            "lat": a.lat,
            "lng": a.lng,
            "trigger_type": a.trigger_type,
            "notes": a.notes,
            "status": a.status,
            "responding_officer_id": a.responding_officer_id,
            "created_at": a.created_at,
            "resolved_at": a.resolved_at,
        }
        for a in rows
    ]


@router.patch("/sos/{sos_id}")
def update_sos_status(
    sos_id: int,
    payload: SOSActionRequest,
    db: Session = Depends(get_db),
    officer: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    alert = db.query(SOSAlert).filter(SOSAlert.id == sos_id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="SOS alert not found")
    if payload.status not in ("OFFICER_RESPONDING", "RESOLVED"):
        raise HTTPException(status_code=400, detail="Invalid SOS status")

    alert.status = payload.status
    alert.responding_officer_id = officer.id
    if payload.notes:
        alert.notes = payload.notes
    if payload.status == "RESOLVED":
        alert.resolved_at = utcnow()

    dispatch_notification(
        db,
        title=f"SOS {alert.alert_code}: {payload.status}",
        message=f"Officer {officer.name} updated your SOS status to {payload.status}.",
        recipient_phone=alert.citizen_phone,
        channels=("SMS", "WHATSAPP"),
    )
    log_audit(
        db,
        action=f"SOS_{payload.status}",
        target_type="SOS_ALERT",
        target_id=alert.alert_code,
        details={"officer": officer.name, "notes": payload.notes},
        actor=officer,
    )
    db.commit()
    return {"id": alert.id, "alert_code": alert.alert_code, "status": alert.status}
