from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.audit import log_audit
from app.database import get_db
from app.models import Driver, NightDutyPermit, User, Vehicle
from app.schemas import NightPermitActionRequest, NightPermitApplyRequest, NightPermitOut
from app.security import get_current_user, require_roles, sign_night_permit
from app.services.intelligence import evaluate_permit_state
from app.services.notifications import dispatch_notification

router = APIRouter(prefix="/api/permits", tags=["Night-Duty Permits"])


def _serialize_permit(p: NightDutyPermit, db: Session) -> NightPermitOut:
    effective, sig_valid = evaluate_permit_state(p, db=db)
    return NightPermitOut(
        id=p.id,
        permit_number=p.permit_number,
        driver_id=p.driver_id,
        vehicle_id=p.vehicle_id,
        valid_from=p.valid_from,
        valid_until=p.valid_until,
        operating_zone=p.operating_zone,
        status=p.status,
        effective_status=effective,
        signature_valid=sig_valid,
        qr_signature=p.qr_signature,
        approved_by=p.approved_by,
        remarks=p.remarks,
        driver_name=p.driver.user.name if p.driver and p.driver.user else None,
        driver_reg_id=p.driver.reg_id if p.driver else None,
        vehicle_reg_number=p.vehicle.reg_number if p.vehicle else None,
        created_at=p.created_at,
    )


@router.get("/", response_model=List[NightPermitOut])
def list_permits(
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(NightDutyPermit)
    if current_user.role == "DRIVER":
        driver = db.query(Driver).filter(Driver.user_id == current_user.id).first()
        if not driver:
            return []
        q = q.filter(NightDutyPermit.driver_id == driver.id)
    if status_filter:
        q = q.filter(NightDutyPermit.status == status_filter.upper())

    permits = q.order_by(NightDutyPermit.created_at.desc()).all()
    out = [_serialize_permit(p, db) for p in permits]
    db.commit()
    return out


@router.post("/apply", response_model=NightPermitOut, status_code=status.HTTP_201_CREATED)
def apply_night_permit(
    payload: NightPermitApplyRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("DRIVER", "OFFICER", "ADMIN")),
):
    vehicle = db.query(Vehicle).filter(Vehicle.id == payload.vehicle_id).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found")

    if current_user.role == "DRIVER":
        driver = db.query(Driver).filter(Driver.user_id == current_user.id).first()
        if not driver or vehicle.driver_id != driver.id:
            raise HTTPException(status_code=403, detail="You can only apply for your own registered vehicle")
    else:
        driver = vehicle.driver

    valid_from = payload.valid_from.replace(tzinfo=None)
    valid_until = payload.valid_until.replace(tzinfo=None)
    if valid_until <= valid_from:
        raise HTTPException(status_code=400, detail="valid_until must be after valid_from")

    seq = db.query(NightDutyPermit).count() + 1
    permit_number = f"SMG-NDP-2026-{seq:03d}"
    while db.query(NightDutyPermit).filter(NightDutyPermit.permit_number == permit_number).first():
        seq += 1
        permit_number = f"SMG-NDP-2026-{seq:03d}"

    sig = sign_night_permit(permit_number, driver.id, vehicle.id, valid_until.isoformat())
    permit = NightDutyPermit(
        permit_number=permit_number,
        driver_id=driver.id,
        vehicle_id=vehicle.id,
        valid_from=valid_from,
        valid_until=valid_until,
        operating_zone=payload.operating_zone.strip(),
        status="PENDING",
        qr_signature=sig,
    )
    db.add(permit)
    db.flush()

    log_audit(
        db,
        action="NIGHT_PERMIT_APPLIED",
        target_type="NIGHT_PERMIT",
        target_id=permit.permit_number,
        details={"vehicle": vehicle.reg_number, "zone": permit.operating_zone},
        actor=current_user,
    )
    db.commit()
    db.refresh(permit)
    return _serialize_permit(permit, db)


@router.patch("/{permit_id}/action", response_model=NightPermitOut)
def process_night_permit(
    permit_id: int,
    payload: NightPermitActionRequest,
    db: Session = Depends(get_db),
    officer: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    permit = db.query(NightDutyPermit).filter(NightDutyPermit.id == permit_id).first()
    if not permit:
        raise HTTPException(status_code=404, detail="Night-duty permit not found")

    if payload.status not in ("ACTIVE", "REJECTED", "SUSPENDED", "CANCELLED"):
        raise HTTPException(status_code=400, detail="Invalid permit action status")

    prev_status = permit.status
    permit.status = payload.status
    permit.approved_by = officer.id
    if payload.remarks is not None:
        permit.remarks = payload.remarks

    if payload.valid_until is not None:
        new_until = payload.valid_until.replace(tzinfo=None)
        permit.valid_until = new_until
        permit.qr_signature = sign_night_permit(
            permit.permit_number,
            permit.driver_id,
            permit.vehicle_id,
            new_until.isoformat(),
        )

    if permit.driver and permit.driver.user:
        dispatch_notification(
            db,
            title=f"Night-Duty Permit {payload.status}",
            message=f"Permit {permit.permit_number} ({permit.vehicle.reg_number}) is now {payload.status}.",
            recipient_user_id=permit.driver.user_id,
            recipient_phone=permit.driver.user.phone,
        )

    log_audit(
        db,
        action=f"NIGHT_PERMIT_{payload.status}",
        target_type="NIGHT_PERMIT",
        target_id=permit.permit_number,
        details={"previous": prev_status, "new": payload.status, "remarks": payload.remarks},
        actor=officer,
    )
    db.commit()
    db.refresh(permit)
    return _serialize_permit(permit, db)
