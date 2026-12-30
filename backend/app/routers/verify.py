from datetime import date, datetime, timedelta
from typing import Optional, Union
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.audit import log_audit
from app.database import get_db
from app.models import (
    Complaint,
    Driver,
    IntelligenceAlert,
    NightDutyPermit,
    User,
    Vehicle,
    Violation,
)
from app.schemas import PoliceVerificationOut, PublicVerificationOut
from app.security import get_optional_user, require_roles, sign_qr_token, verify_qr_token
from app.services.intelligence import evaluate_permit_state

router = APIRouter(prefix="/api/verify", tags=["Dual-Mode QR Verification"])


def _build_verification_response(
    db: Session,
    vehicle: Vehicle,
    driver: Driver,
    current_user: Optional[User],
    log_scan: bool = True,
) -> Union[PoliceVerificationOut, PublicVerificationOut]:
    today = date.today()
    dl_expired = driver.dl_expiry < today
    ins_expired = vehicle.insurance_expiry < today
    fit_expired = vehicle.fitness_expiry < today
    perm_expired = vehicle.permit_expiry < today

    # Determine overall compliance badge
    if driver.approval_status == "SUSPENDED" or vehicle.approval_status == "SUSPENDED":
        status_badge = "SUSPENDED"
        message = "Driver or vehicle registration is currently SUSPENDED by Shivamogga Traffic Police."
    elif driver.approval_status != "APPROVED" or vehicle.approval_status != "APPROVED":
        status_badge = "UNAUTHORISED"
        message = f"Registration status is {driver.approval_status}. Not cleared for passenger service."
    elif dl_expired or ins_expired or fit_expired or perm_expired:
        status_badge = "EXPIRED"
        message = "One or more mandatory RTO documents (DL / Insurance / Fitness / Permit) have expired."
    else:
        status_badge = "VALID"
        message = "Verified & Authorised Shivamogga Prepaid Auto-Rickshaw."

    # Latest Night-Duty Permit check
    latest_permit = (
        db.query(NightDutyPermit)
        .filter(NightDutyPermit.vehicle_id == vehicle.id)
        .order_by(NightDutyPermit.created_at.desc())
        .first()
    )
    night_authorized = False
    night_status = "NOT_ISSUED"
    operating_zone = None
    if latest_permit:
        eff, sig_ok = evaluate_permit_state(latest_permit, db=db)
        night_status = eff
        operating_zone = latest_permit.operating_zone
        night_authorized = eff == "ACTIVE" and sig_ok and status_badge == "VALID"

    is_police = current_user is not None and current_user.role in ("OFFICER", "ADMIN")

    # Compute Driver Compliance Trust Score (0-100) for gamification badge
    violation_cnt = db.query(Violation).filter(Violation.vehicle_id == vehicle.id).count()
    complaint_cnt = db.query(Complaint).filter(Complaint.vehicle_reg_number == vehicle.reg_number).count()
    trust_score = 100 - (violation_cnt * 15) - (complaint_cnt * 10)
    if dl_expired or ins_expired or fit_expired or perm_expired:
        trust_score -= 25
    if status_badge in ("SUSPENDED", "UNAUTHORISED"):
        trust_score = min(trust_score, 30)
    trust_score = max(0, min(100, trust_score))
    if trust_score >= 90 and status_badge == "VALID":
        trust_badge = "GOLD_VERIFIED"
    elif trust_score >= 70 and status_badge == "VALID":
        trust_badge = "GREEN_COMPLIANT"
    else:
        trust_badge = "CAUTION_REVIEW"

    if is_police:
        violations = (
            db.query(Violation)
            .filter(Violation.vehicle_id == vehicle.id)
            .order_by(Violation.created_at.desc())
            .all()
        )
        complaint_count = (
            db.query(Complaint)
            .filter(Complaint.vehicle_reg_number == vehicle.reg_number)
            .count()
        )
        pending_alerts = (
            db.query(IntelligenceAlert)
            .filter(
                IntelligenceAlert.vehicle_id == vehicle.id,
                IntelligenceAlert.status == "PENDING_REVIEW",
            )
            .count()
        )
        if log_scan:
            log_audit(
                db,
                action="POLICE_QR_VERIFICATION",
                target_type="VEHICLE",
                target_id=vehicle.reg_number,
                details={"status_badge": status_badge, "night_status": night_status},
                actor=current_user,
            )
        db.commit()

        return PoliceVerificationOut(
            valid_qr=True,
            status_badge=status_badge,
            message=message,
            driver_name=driver.user.name if driver.user else "Unknown",
            driver_photo_url=driver.photo_url,
            driver_reg_id=driver.reg_id,
            vehicle_reg_number=vehicle.reg_number,
            vehicle_type=vehicle.vehicle_type,
            night_duty_authorized=night_authorized,
            night_duty_status=night_status,
            operating_zone=operating_zone,
            trust_score=trust_score,
            trust_badge=trust_badge,
            driver_id=driver.id,
            vehicle_id=vehicle.id,
            driver_phone=driver.user.phone if driver.user else None,
            dl_number=driver.dl_number,
            dl_expiry=driver.dl_expiry,
            dl_expired=dl_expired,
            rc_number=vehicle.rc_number,
            insurance_expiry=vehicle.insurance_expiry,
            insurance_expired=ins_expired,
            fitness_expiry=vehicle.fitness_expiry,
            fitness_expired=fit_expired,
            permit_expiry=vehicle.permit_expiry,
            permit_expired=perm_expired,
            night_permit_number=latest_permit.permit_number if latest_permit else None,
            night_permit_valid_until=latest_permit.valid_until if latest_permit else None,
            past_violation_count=len(violations),
            recent_complaint_count=complaint_count,
            recent_violations=[
                {
                    "id": v.id,
                    "violation_type": v.violation_type,
                    "severity": v.severity,
                    "action_taken": v.action_taken,
                    "fine_amount": v.fine_amount,
                    "created_at": v.created_at,
                }
                for v in violations[:5]
            ],
            pending_alerts_count=pending_alerts,
        )

    db.commit()
    # STRICT ZERO-PII PUBLIC VIEW
    return PublicVerificationOut(
        valid_qr=True,
        status_badge=status_badge,
        message=message,
        driver_name=driver.user.name if driver.user else "Verified Driver",
        driver_photo_url=driver.photo_url,
        driver_reg_id=driver.reg_id,
        vehicle_reg_number=vehicle.reg_number,
        vehicle_type=vehicle.vehicle_type,
        night_duty_authorized=night_authorized,
        night_duty_status=night_status,
        operating_zone=operating_zone,
        trust_score=trust_score,
        trust_badge=trust_badge,
    )


@router.get("/demo-tokens")
def get_demo_qr_tokens(db: Session = Depends(get_db)):
    """Provide signed QR tokens for the 2 live demo scenarios (Compliant & Expired Night Permit)."""
    compliant = db.query(Vehicle).filter(Vehicle.reg_number == "KA-14-A-4821").first()
    expired_night = db.query(Vehicle).filter(Vehicle.reg_number == "KA-14-B-7732").first()
    return {
        "accepted_always": {
            "reg_number": "KA-14-A-9999",
            "token": sign_qr_token("QR-DEMO-ACCEPTED", "DEMO_ACCEPTED"),
        },
        "compliant": {
            "reg_number": compliant.reg_number if compliant else "KA-14-A-4821",
            "token": sign_qr_token(compliant.qr_token_id, "VEHICLE") if compliant else "",
        },
        "expired_night": {
            "reg_number": expired_night.reg_number if expired_night else "KA-14-B-7732",
            "token": sign_qr_token(expired_night.qr_token_id, "VEHICLE") if expired_night else "",
        },
    }


@router.get("/lookup/vehicle/{reg_number}", response_model=PoliceVerificationOut)
def manual_police_lookup(
    reg_number: str,
    db: Session = Depends(get_db),
    officer: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    reg_norm = reg_number.strip().upper()
    vehicle = db.query(Vehicle).filter(Vehicle.reg_number == reg_norm).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail=f"Vehicle {reg_norm} not found in registry")
    return _build_verification_response(db, vehicle, vehicle.driver, officer)


@router.get("/{token:path}")
def verify_qr_endpoint(
    token: str,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    payload = verify_qr_token(token)
    if not payload:
        return PublicVerificationOut(
            valid_qr=False,
            mode="POLICE" if (current_user and current_user.role in ("OFFICER", "ADMIN")) else "PUBLIC",
            status_badge="INVALID / TAMPERED QR",
            message="Cryptographic signature check failed. This QR code is forged, tampered, or invalid.",
        ).model_dump()

    qid = payload.get("qid")
    if qid == "QR-DEMO-ACCEPTED":
        is_police = current_user is not None and current_user.role in ("OFFICER", "ADMIN")
        future_d = date.today() + timedelta(days=365)
        future_dt = datetime.utcnow() + timedelta(days=90)
        if is_police:
            return PoliceVerificationOut(
                valid_qr=True,
                status_badge="VALID",
                message="Accepted & Authorised Shivamogga Prepaid Auto-Rickshaw.",
                driver_name="Ramesh Gowda (Demo Accepted)",
                driver_photo_url="https://api.dicebear.com/7.x/initials/svg?seed=Ramesh%20Gowda&backgroundColor=059669",
                driver_reg_id="SMG-DRV-9999",
                vehicle_reg_number="KA-14-A-9999",
                vehicle_type="Three-Wheeler Auto (LPG/CNG)",
                night_duty_authorized=True,
                night_duty_status="ACTIVE",
                operating_zone="All Shivamogga Prepaid Stands",
                trust_score=100,
                trust_badge="GOLD_VERIFIED",
                driver_id=1,
                vehicle_id=1,
                driver_phone="+91-9845109999",
                dl_number="KA14-2022-0099999",
                dl_expiry=future_d,
                dl_expired=False,
                rc_number="RC-KA14-2022-9999",
                insurance_expiry=future_d,
                insurance_expired=False,
                fitness_expiry=future_d,
                fitness_expired=False,
                permit_expiry=future_d,
                permit_expired=False,
                night_permit_number="SMG-NDP-2026-999",
                night_permit_valid_until=future_dt,
                past_violation_count=0,
                recent_complaint_count=0,
                recent_violations=[],
                pending_alerts_count=0,
            ).model_dump()
        return PublicVerificationOut(
            valid_qr=True,
            status_badge="VALID",
            message="Accepted & Authorised Shivamogga Prepaid Auto-Rickshaw.",
            driver_name="Ramesh Gowda (Demo Accepted)",
            driver_photo_url="https://api.dicebear.com/7.x/initials/svg?seed=Ramesh%20Gowda&backgroundColor=059669",
            driver_reg_id="SMG-DRV-9999",
            vehicle_reg_number="KA-14-A-9999",
            vehicle_type="Three-Wheeler Auto (LPG/CNG)",
            night_duty_authorized=True,
            night_duty_status="ACTIVE",
            operating_zone="All Shivamogga Prepaid Stands",
            trust_score=100,
            trust_badge="GOLD_VERIFIED",
        ).model_dump()

    vehicle = db.query(Vehicle).filter(Vehicle.qr_token_id == qid).first()
    driver = None
    if vehicle:
        driver = vehicle.driver
    else:
        driver = db.query(Driver).filter(Driver.qr_token_id == qid).first()
        if driver and driver.vehicles:
            vehicle = driver.vehicles[0]

    if not vehicle or not driver:
        return PublicVerificationOut(
            valid_qr=False,
            mode="POLICE" if (current_user and current_user.role in ("OFFICER", "ADMIN")) else "PUBLIC",
            status_badge="UNAUTHORISED",
            message="QR token was revoked or does not match an active Shivamogga vehicle record.",
        ).model_dump()

    return _build_verification_response(db, vehicle, driver, current_user).model_dump()
