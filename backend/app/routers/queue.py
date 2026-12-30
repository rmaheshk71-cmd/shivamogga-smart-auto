import uuid
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.audit import log_audit
from app.database import get_db
from app.models import AutoStand, StandQueueToken, User, Vehicle, VehicleLiveStatus, utcnow
from app.schemas import QueueDispatchRequest, QueueJoinRequest
from app.security import require_roles
from app.services.fare_engine import compute_fare, get_active_fare_rule
from app.services.notifications import dispatch_notification
from app.services.routing_engine import MAX_AUTO_RADIUS_KM, calculate_road_distance_km

router = APIRouter(prefix="/api/queue", tags=["Passenger Stand Queue Management"])


def _serialize_token(t: StandQueueToken, ahead_count: int = 0) -> dict:
    return {
        "id": t.id,
        "token_code": t.token_code,
        "stand_id": t.stand_id,
        "stand_name": t.stand.name if t.stand else "",
        "passenger_name": t.passenger_name,
        "destination": t.destination,
        "distance_km": t.distance_km,
        "passengers_count": t.passengers_count,
        "is_priority_lane": t.is_priority_lane,
        "priority_reason": t.priority_reason,
        "assigned_vehicle_reg": t.assigned_vehicle.reg_number if t.assigned_vehicle else None,
        "assigned_driver_name": (
            t.assigned_vehicle.driver.user.name
            if t.assigned_vehicle and t.assigned_vehicle.driver and t.assigned_vehicle.driver.user
            else None
        ),
        "estimated_fare": t.estimated_fare,
        "estimated_wait_mins": t.estimated_wait_mins,
        "ahead_in_queue": ahead_count,
        "status": t.status,
        "created_at": t.created_at,
        "boarded_at": t.boarded_at,
    }


@router.get("/stands-summary")
def get_stands_queue_summary(db: Session = Depends(get_db)):
    stands = db.query(AutoStand).order_by(AutoStand.id.asc()).all()
    summaries = []
    for s in stands:
        waiting = (
            db.query(StandQueueToken)
            .filter(StandQueueToken.stand_id == s.id, StandQueueToken.status == "WAITING")
            .order_by(StandQueueToken.is_priority_lane.desc(), StandQueueToken.created_at.asc())
            .all()
        )
        dispatched = (
            db.query(StandQueueToken)
            .filter(StandQueueToken.stand_id == s.id, StandQueueToken.status == "DISPATCHED")
            .order_by(StandQueueToken.created_at.desc())
            .all()
        )
        est_wait = max(2, len(waiting) * 3) if s.status == "ACTIVE" else 0
        summaries.append(
            {
                "stand_id": s.id,
                "stand_name": s.name,
                "area": s.area,
                "status": s.status,
                "capacity": s.capacity,
                "waiting_count": len(waiting),
                "priority_waiting_count": sum(1 for w in waiting if w.is_priority_lane),
                "estimated_wait_mins": est_wait,
                "waiting_tokens": [_serialize_token(w, idx) for idx, w in enumerate(waiting)],
                "dispatched_tokens": [_serialize_token(d, 0) for d in dispatched[:5]],
            }
        )
    return summaries


@router.post("/join", status_code=status.HTTP_201_CREATED)
def join_stand_queue(payload: QueueJoinRequest, db: Session = Depends(get_db)):
    stand = db.query(AutoStand).filter(AutoStand.id == payload.stand_id).first()
    if not stand:
        raise HTTPException(status_code=404, detail="Auto stand not found")
    if stand.status != "ACTIVE":
        raise HTTPException(status_code=400, detail=f"Stand is currently {stand.status}")

    if payload.drop_lat is not None and payload.drop_lng is not None or payload.distance_km is None:
        dist_km, _, _ = calculate_road_distance_km(
            stand.lat, stand.lng, payload.destination, payload.drop_lat, payload.drop_lng
        )
    else:
        dist_km = round(float(payload.distance_km), 2)

    if dist_km > MAX_AUTO_RADIUS_KM:
        raise HTTPException(
            status_code=400,
            detail=f"Auto-rickshaw prepaid service is strictly limited to {MAX_AUTO_RADIUS_KM:g} km from {stand.name} (calculated {dist_km} km).",
        )

    rule = get_active_fare_rule(db)
    fare_calc = compute_fare(rule, distance_km=dist_km)

    waiting_list = (
        db.query(StandQueueToken)
        .filter(StandQueueToken.stand_id == stand.id, StandQueueToken.status == "WAITING")
        .all()
    )
    if payload.is_priority_lane:
        ahead = sum(1 for w in waiting_list if w.is_priority_lane)
    else:
        ahead = len(waiting_list)

    est_wait = max(2, (ahead + 1) * 3)
    prefix = "".join(ch for ch in stand.name.upper() if ch.isalpha())[:3] or "SMG"
    seq = db.query(StandQueueToken).count() + 1
    token_code = f"Q-{prefix}-{seq:03d}"
    while db.query(StandQueueToken).filter(StandQueueToken.token_code == token_code).first():
        token_code = f"Q-{prefix}-{uuid.uuid4().hex[:4].upper()}"

    tok = StandQueueToken(
        token_code=token_code,
        stand_id=stand.id,
        passenger_name=payload.passenger_name.strip(),
        passenger_phone=payload.passenger_phone.strip(),
        destination=payload.destination.strip(),
        distance_km=dist_km,
        passengers_count=payload.passengers_count,
        is_priority_lane=payload.is_priority_lane,
        priority_reason=payload.priority_reason or ("Priority Safety/Assistance" if payload.is_priority_lane else None),
        estimated_fare=fare_calc["estimated_fare"],
        estimated_wait_mins=est_wait,
        status="WAITING",
    )
    db.add(tok)
    db.flush()

    dispatch_notification(
        db,
        title=f"Queue Boarding Pass: {token_code}",
        message=f"Joined {stand.name} queue to {tok.destination}. Est. Fare ₹{tok.estimated_fare}, Wait ~{est_wait} min.",
        recipient_phone=tok.passenger_phone,
        channels=("SMS", "WHATSAPP"),
    )
    log_audit(
        db,
        action="QUEUE_TOKEN_ISSUED",
        target_type="QUEUE_TOKEN",
        target_id=token_code,
        details={"stand": stand.name, "priority": payload.is_priority_lane, "fare": tok.estimated_fare},
        actor_role="CITIZEN",
    )
    db.commit()
    db.refresh(tok)
    return _serialize_token(tok, ahead)


@router.get("/token/{token_code}")
def get_queue_token(token_code: str, db: Session = Depends(get_db)):
    tok = (
        db.query(StandQueueToken)
        .filter(StandQueueToken.token_code == token_code.strip().upper())
        .first()
    )
    if not tok:
        raise HTTPException(status_code=404, detail="Queue token not found")

    ahead = 0
    if tok.status == "WAITING":
        waiting = (
            db.query(StandQueueToken)
            .filter(StandQueueToken.stand_id == tok.stand_id, StandQueueToken.status == "WAITING")
            .order_by(StandQueueToken.is_priority_lane.desc(), StandQueueToken.created_at.asc())
            .all()
        )
        for idx, w in enumerate(waiting):
            if w.id == tok.id:
                ahead = idx
                break
    return _serialize_token(tok, ahead)


@router.post("/stands/{stand_id}/dispatch-next")
def dispatch_next_in_queue(
    stand_id: int,
    payload: Optional[QueueDispatchRequest] = None,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles("OFFICER", "ADMIN", "DRIVER")),
):
    next_tok = (
        db.query(StandQueueToken)
        .filter(StandQueueToken.stand_id == stand_id, StandQueueToken.status == "WAITING")
        .order_by(StandQueueToken.is_priority_lane.desc(), StandQueueToken.created_at.asc())
        .first()
    )
    if not next_tok:
        raise HTTPException(status_code=404, detail="No waiting passengers at this stand")

    veh = None
    if payload and payload.vehicle_reg_number:
        veh = (
            db.query(Vehicle)
            .filter(Vehicle.reg_number == payload.vehicle_reg_number.strip().upper())
            .first()
        )
    if not veh:
        veh = db.query(Vehicle).filter(Vehicle.approval_status == "APPROVED").first()

    next_tok.status = "DISPATCHED"
    next_tok.assigned_vehicle_id = veh.id if veh else None
    next_tok.boarded_at = utcnow()

    if veh:
        live = db.query(VehicleLiveStatus).filter(VehicleLiveStatus.vehicle_id == veh.id).first()
        if live:
            live.availability_status = "BUSY_ON_TRIP"
            live.location_label = f"Dispatched to {next_tok.destination}"
            live.updated_at = utcnow()

    dispatch_notification(
        db,
        title=f"Auto Ready: {next_tok.token_code}",
        message=f"Please board {veh.reg_number if veh else 'assigned auto'} at {next_tok.stand.name}.",
        recipient_phone=next_tok.passenger_phone,
        channels=("SMS", "WHATSAPP"),
    )
    log_audit(
        db,
        action="QUEUE_TOKEN_DISPATCHED",
        target_type="QUEUE_TOKEN",
        target_id=next_tok.token_code,
        details={"vehicle": veh.reg_number if veh else None},
        actor=actor,
    )
    db.commit()
    db.refresh(next_tok)
    return _serialize_token(next_tok, 0)


@router.patch("/token/{token_code}")
def update_queue_token_status(
    token_code: str,
    payload: QueueDispatchRequest,
    db: Session = Depends(get_db),
):
    tok = (
        db.query(StandQueueToken)
        .filter(StandQueueToken.token_code == token_code.strip().upper())
        .first()
    )
    if not tok:
        raise HTTPException(status_code=404, detail="Queue token not found")
    if payload.status not in ("BOARDED", "COMPLETED", "CANCELLED"):
        raise HTTPException(status_code=400, detail="Invalid status")

    tok.status = payload.status
    if payload.status == "BOARDED":
        tok.boarded_at = utcnow()
    db.commit()
    db.refresh(tok)
    return _serialize_token(tok, 0)
