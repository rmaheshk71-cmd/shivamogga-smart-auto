from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.audit import log_audit
from app.config import get_settings
from app.database import get_db
from app.models import (
    Complaint,
    PrepaidBooking,
    RideFeedback,
    RideGuardianTrack,
    SOSAlert,
    StandQueueToken,
    User,
)
from app.schemas import LoginRequest, TokenResponse, UserCreate, UserOut, UserRoleUpdate
from app.security import (
    create_access_token,
    get_current_user,
    hash_password,
    require_roles,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication & Users"])


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.strip().lower()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated. Contact Traffic Police Admin.",
        )

    token = create_access_token({"sub": str(user.id), "role": user.role})
    log_audit(
        db,
        action="USER_LOGIN",
        target_type="USER",
        target_id=user.id,
        details={"email": user.email, "role": user.role},
        actor=user,
    )
    db.commit()
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


class PassengerRegisterRequest(BaseModel):
    name: str
    phone: str
    email: str
    password: str


@router.post("/register-passenger", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register_passenger(payload: PassengerRegisterRequest, db: Session = Depends(get_db)):
    email_norm = payload.email.strip().lower()
    if db.query(User).filter(User.email == email_norm).first():
        raise HTTPException(status_code=400, detail="Email already registered")

    user = User(
        name=payload.name.strip(),
        phone=payload.phone.strip(),
        email=email_norm,
        password_hash=hash_password(payload.password),
        role="PASSENGER",
        is_active=True,
    )
    db.add(user)
    db.flush()
    log_audit(
        db,
        action="PASSENGER_REGISTERED",
        target_type="USER",
        target_id=user.id,
        details={"email": user.email},
        actor=user,
    )
    db.commit()
    db.refresh(user)
    token = create_access_token({"sub": str(user.id), "role": user.role})
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/passenger/history")
def get_passenger_history(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    phone_norm = (current_user.phone or "").strip()
    queues = (
        db.query(StandQueueToken)
        .filter(StandQueueToken.passenger_phone == phone_norm)
        .order_by(StandQueueToken.created_at.desc())
        .all()
    )
    complaints = (
        db.query(Complaint)
        .filter(Complaint.citizen_phone == phone_norm)
        .order_by(Complaint.created_at.desc())
        .all()
    )
    sos_alerts = (
        db.query(SOSAlert)
        .filter(SOSAlert.citizen_phone == phone_norm)
        .order_by(SOSAlert.created_at.desc())
        .all()
    )
    bookings = (
        db.query(PrepaidBooking)
        .filter(
            (PrepaidBooking.passenger_phone == phone_norm)
            | (PrepaidBooking.passenger_name == current_user.name)
        )
        .order_by(PrepaidBooking.created_at.desc())
        .all()
    )
    settings = get_settings()
    base = (settings.BASE_URL or settings.FRONTEND_URL).rstrip("/")
    bookings_out = []
    for b in bookings:
        track = (
            db.query(RideGuardianTrack)
            .filter(RideGuardianTrack.booking_id == b.id)
            .first()
        )
        fb = db.query(RideFeedback).filter(RideFeedback.booking_id == b.id).first()
        bookings_out.append(
            {
                "booking_code": b.booking_code,
                "receipt_code": b.receipt.receipt_code if b.receipt else "",
                "pickup": b.receipt.pickup if b.receipt else "",
                "destination": b.receipt.destination if b.receipt else "",
                "distance_km": b.receipt.distance_km if b.receipt else 0,
                "ride_fare_amount": b.ride_fare_amount,
                "ride_payment_status": b.ride_payment_status,
                "refund_id": b.refund_id,
                "vehicle_reg_number": b.vehicle.reg_number if b.vehicle else None,
                "driver_name": b.driver.user.name if b.driver and b.driver.user else None,
                "ride_otp": b.ride_otp,
                "status": b.status,
                "guardian_phone": track.guardian_phone if track else None,
                "tracking_token": track.tracking_token if track else None,
                "tracking_url": f"{base}/track/{track.tracking_token}" if track else None,
                "feedback": (
                    {
                        "rating": fb.rating,
                        "tags": fb.tags,
                        "comment": fb.comment,
                        "created_at": fb.created_at,
                    }
                    if fb
                    else None
                ),
                "created_at": b.created_at,
            }
        )

    return {
        "user": UserOut.model_validate(current_user),
        "prepaid_bookings": bookings_out,
        "queue_tokens": [
            {
                "token_code": q.token_code,
                "stand_name": q.stand.name if q.stand else "",
                "destination": q.destination,
                "estimated_fare": q.estimated_fare,
                "is_priority_lane": q.is_priority_lane,
                "assigned_vehicle_reg": q.assigned_vehicle.reg_number if q.assigned_vehicle else None,
                "status": q.status,
                "created_at": q.created_at,
            }
            for q in queues
        ],
        "complaints": [
            {
                "ticket_number": c.ticket_number,
                "vehicle_reg_number": c.vehicle_reg_number,
                "auto_category": c.auto_category,
                "priority": c.priority,
                "status": c.status,
                "resolution_notes": c.resolution_notes,
                "created_at": c.created_at,
            }
            for c in complaints
        ],
        "sos_alerts": [
            {
                "alert_code": s.alert_code,
                "vehicle_reg_number": s.vehicle_reg_number,
                "status": s.status,
                "created_at": s.created_at,
            }
            for s in sos_alerts
        ],
    }


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.get("/users", response_model=List[UserOut])
def list_users(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("ADMIN", "OFFICER")),
):
    return db.query(User).order_by(User.id.desc()).all()


@router.post("/users", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("ADMIN")),
):
    email_norm = payload.email.strip().lower()
    if db.query(User).filter(User.email == email_norm).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    if payload.role not in ("ADMIN", "OFFICER", "DRIVER", "PASSENGER"):
        raise HTTPException(status_code=400, detail="Invalid role")

    user = User(
        name=payload.name.strip(),
        phone=payload.phone.strip(),
        email=email_norm,
        password_hash=hash_password(payload.password),
        role=payload.role,
        badge_number=payload.badge_number,
        is_active=True,
    )
    db.add(user)
    db.flush()
    log_audit(
        db,
        action="USER_CREATED",
        target_type="USER",
        target_id=user.id,
        details={"email": user.email, "role": user.role, "badge_number": user.badge_number},
        actor=admin,
    )
    db.commit()
    db.refresh(user)
    return user


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user_role(
    user_id: int,
    payload: UserRoleUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("ADMIN")),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if payload.role not in ("ADMIN", "OFFICER", "DRIVER", "PASSENGER"):
        raise HTTPException(status_code=400, detail="Invalid role")

    old_role = user.role
    user.role = payload.role
    if payload.badge_number is not None:
        user.badge_number = payload.badge_number
    if payload.is_active is not None:
        user.is_active = payload.is_active

    log_audit(
        db,
        action="USER_ROLE_UPDATED",
        target_type="USER",
        target_id=user.id,
        details={"old_role": old_role, "new_role": user.role, "is_active": user.is_active},
        actor=admin,
    )
    db.commit()
    db.refresh(user)
    return user
