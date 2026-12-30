from datetime import timedelta
from typing import Tuple
from sqlalchemy.orm import Session

from app.audit import log_audit
from app.models import (
    Complaint,
    Driver,
    IntelligenceAlert,
    NightDutyPermit,
    Vehicle,
    Violation,
    utcnow,
)
from app.security import verify_night_permit_signature
from app.services.notifications import dispatch_notification


def evaluate_permit_state(permit: NightDutyPermit, db: Optional[Session] = None) -> Tuple[str, bool]:
    """
    Live validity engine: verifies HMAC signature and transitions ACTIVE permits
    whose valid_until has elapsed to EXPIRED automatically.
    """
    now = utcnow()
    sig_valid = verify_night_permit_signature(
        permit.permit_number,
        permit.driver_id,
        permit.vehicle_id,
        permit.valid_until.isoformat(),
        permit.qr_signature,
    )
    effective = permit.status
    if permit.status == "ACTIVE" and permit.valid_until < now:
        effective = "EXPIRED"
        permit.status = "EXPIRED"
        if db is not None:
            log_audit(
                db,
                action="PERMIT_AUTO_EXPIRED",
                target_type="NIGHT_PERMIT",
                target_id=permit.permit_number,
                details={"valid_until": permit.valid_until.isoformat()},
                actor_role="SYSTEM",
            )
    return effective, sig_valid


def _create_alert_if_missing(
    db: Session,
    *,
    alert_type: str,
    driver_id: Optional[int],
    vehicle_id: Optional[int],
    title: str,
    description: str,
    severity: str = "HIGH",
) -> bool:
    existing = (
        db.query(IntelligenceAlert)
        .filter(
            IntelligenceAlert.alert_type == alert_type,
            IntelligenceAlert.vehicle_id == vehicle_id,
            IntelligenceAlert.driver_id == driver_id,
            IntelligenceAlert.status == "PENDING_REVIEW",
        )
        .first()
    )
    if existing:
        return False

    alert = IntelligenceAlert(
        alert_type=alert_type,
        driver_id=driver_id,
        vehicle_id=vehicle_id,
        title=title,
        description=description,
        severity=severity,
        status="PENDING_REVIEW",
        created_at=utcnow(),
    )
    db.add(alert)
    return True


def run_intelligence_scan(db: Session) -> int:
    """
    Automated compliance scanner (Human-in-the-Loop):
    1. Auto-expires elapsed Night-Duty Permits and flags them for officer review.
    2. Flags permits expiring within 7 days.
    3. Flags repeat-offender vehicles (>= 2 complaints OR >= 2 violations).
    4. Flags expiring DL / Insurance / Fitness within 15 days.
    Never issues autonomous punishments; only creates PENDING_REVIEW alerts.
    """
    created_count = 0
    now = utcnow()
    today = now.date()

    # 1. Night-Duty Permits check
    permits = db.query(NightDutyPermit).all()
    for permit in permits:
        prev_status = permit.status
        effective, _ = evaluate_permit_state(permit, db=db)
        vehicle = db.query(Vehicle).filter(Vehicle.id == permit.vehicle_id).first()
        driver = db.query(Driver).filter(Driver.id == permit.driver_id).first()
        reg_no = vehicle.reg_number if vehicle else f"Vehicle #{permit.vehicle_id}"

        if prev_status == "ACTIVE" and effective == "EXPIRED":
            if driver and driver.user:
                dispatch_notification(
                    db,
                    title="Night-Duty Permit Expired",
                    message=f"Permit {permit.permit_number} for {reg_no} has expired. Please renew immediately.",
                    recipient_user_id=driver.user_id,
                    recipient_phone=driver.user.phone,
                )
            if _create_alert_if_missing(
                db,
                alert_type="EXPIRING_PERMIT",
                driver_id=permit.driver_id,
                vehicle_id=permit.vehicle_id,
                title=f"Expired Night-Duty Permit: {reg_no}",
                description=f"Night-duty permit {permit.permit_number} expired on {permit.valid_until.strftime('%Y-%m-%d')}. Officer verification required if spotted operating after 10 PM.",
                severity="HIGH",
            ):
                created_count += 1
        elif effective == "ACTIVE" and permit.valid_until <= now + timedelta(days=7):
            if _create_alert_if_missing(
                db,
                alert_type="EXPIRING_PERMIT",
                driver_id=permit.driver_id,
                vehicle_id=permit.vehicle_id,
                title=f"Night-Duty Permit Expiring Soon: {reg_no}",
                description=f"Permit {permit.permit_number} expires on {permit.valid_until.strftime('%Y-%m-%d')}.",
                severity="MEDIUM",
            ):
                created_count += 1

    # 2. Repeat offender check (>= 2 complaints or >= 2 violations)
    vehicles = db.query(Vehicle).all()
    for vehicle in vehicles:
        complaint_count = (
            db.query(Complaint)
            .filter(Complaint.vehicle_reg_number == vehicle.reg_number)
            .count()
        )
        violation_count = (
            db.query(Violation).filter(Violation.vehicle_id == vehicle.id).count()
        )
        if complaint_count >= 2 or violation_count >= 2:
            if _create_alert_if_missing(
                db,
                alert_type="REPEAT_OFFENDER",
                driver_id=vehicle.driver_id,
                vehicle_id=vehicle.id,
                title=f"Repeat Offender Flagged: {vehicle.reg_number}",
                description=(
                    f"Vehicle {vehicle.reg_number} has {complaint_count} public complaint(s) "
                    f"and {violation_count} recorded violation(s). Requires Officer verification before enforcement."
                ),
                severity="HIGH",
            ):
                created_count += 1

        # 3. Vehicle documents expiry within 15 days
        for label, exp_date in (
            ("Insurance", vehicle.insurance_expiry),
            ("Fitness Certificate", vehicle.fitness_expiry),
            ("RTA Permit", vehicle.permit_expiry),
        ):
            if exp_date <= today + timedelta(days=15):
                state_word = "expired" if exp_date < today else "expiring soon"
                if _create_alert_if_missing(
                    db,
                    alert_type="EXPIRING_DOCUMENT",
                    driver_id=vehicle.driver_id,
                    vehicle_id=vehicle.id,
                    title=f"{label} {state_word}: {vehicle.reg_number}",
                    description=f"{label} for {vehicle.reg_number} valid until {exp_date.isoformat()}.",
                    severity="HIGH" if exp_date < today else "MEDIUM",
                ):
                    created_count += 1

    # 4. Driver DL expiry check
    drivers = db.query(Driver).all()
    for driver in drivers:
        if driver.dl_expiry <= today + timedelta(days=15):
            state_word = "expired" if driver.dl_expiry < today else "expiring soon"
            if _create_alert_if_missing(
                db,
                alert_type="EXPIRING_DOCUMENT",
                driver_id=driver.id,
                vehicle_id=None,
                title=f"Driving Licence {state_word}: {driver.reg_id}",
                description=f"DL {driver.dl_number} valid until {driver.dl_expiry.isoformat()}.",
                severity="HIGH" if driver.dl_expiry < today else "MEDIUM",
            ):
                created_count += 1

    db.commit()
    return created_count
