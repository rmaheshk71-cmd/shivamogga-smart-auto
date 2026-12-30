from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.audit import log_audit
from app.database import get_db
from app.models import (
    AutoStand,
    Driver,
    NightDutyPermit,
    User,
    Vehicle,
    VehicleLiveStatus,
    utcnow,
)
from app.schemas import DriverAvailabilityUpdate, RouteRecommendRequest
from app.security import require_roles
from app.services.intelligence import evaluate_permit_state
from app.services.routing_engine import (
    SHIVAMOGGA_LANDMARKS,
    haversine_km,
    recommend_routes,
    resolve_landmark,
)

router = APIRouter(prefix="/api/availability", tags=["Live Auto Availability & Smart Routes"])


def ensure_live_status_seeded(db: Session) -> None:
    """Ensure every approved/seeded vehicle has a realistic live availability record."""
    if db.query(VehicleLiveStatus).count() > 0:
        return

    stands = db.query(AutoStand).order_by(AutoStand.id.asc()).all()
    vehicles = db.query(Vehicle).order_by(Vehicle.id.asc()).all()
    if not vehicles or not stands:
        return

    # Deterministic Shivamogga placements across stands & corridors
    placements = [
        ("AVAILABLE", 0, 0.0003, 0.0002, "Shivamogga Town Railway Station Bay 1"),
        ("AVAILABLE", 0, -0.0002, 0.0004, "Shivamogga Town Railway Station Bay 2"),
        ("AVAILABLE", 1, 0.0002, -0.0003, "KSRTC Bus Stand Prepaid Counter"),
        ("BUSY_ON_TRIP", 1, 0.0018, -0.0015, "En route via B.H. Road"),
        ("AVAILABLE", 2, 0.0003, 0.0001, "Private Bus Stand Gate"),
        ("AVAILABLE", 3, -0.0003, 0.0002, "McGann Hospital Main Gate"),
        ("AVAILABLE", 4, 0.0002, -0.0002, "Sahyadri College Stand"),
        ("OFF_DUTY", 5, 0.0001, 0.0003, "Vidyanagar Maintenance"),
        ("AVAILABLE", 3, 0.0004, -0.0002, "McGann Hospital Emergency Bay"),
    ]

    for idx, veh in enumerate(vehicles):
        status_val, stand_idx, dlat, dlng, label = placements[idx % len(placements)]
        if veh.approval_status != "APPROVED":
            status_val = "OFF_DUTY"
        stand = stands[stand_idx % len(stands)]
        db.add(
            VehicleLiveStatus(
                vehicle_id=veh.id,
                availability_status=status_val,
                current_stand_id=stand.id,
                current_lat=round(stand.lat + dlat, 5),
                current_lng=round(stand.lng + dlng, 5),
                location_label=label,
                updated_at=utcnow(),
            )
        )
    db.commit()


@router.get("/live")
def get_live_availability(
    lat: Optional[float] = None,
    lng: Optional[float] = None,
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """
    Public zero-PII endpoint showing live auto-rickshaw availability at every
    Shivamogga prepaid stand and street location without requiring booking.
    """
    ensure_live_status_seeded(db)
    stands = db.query(AutoStand).order_by(AutoStand.id.asc()).all()
    live_rows = db.query(VehicleLiveStatus).all()

    stand_stats = {
        s.id: {"AVAILABLE": 0, "BUSY_ON_TRIP": 0, "OFF_DUTY": 0}
        for s in stands
    }
    autos_out = []

    for row in live_rows:
        veh = row.vehicle
        if not veh or veh.approval_status != "APPROVED":
            continue
        if row.current_stand_id in stand_stats and row.availability_status in stand_stats[row.current_stand_id]:
            stand_stats[row.current_stand_id][row.availability_status] += 1

        if status_filter and row.availability_status != status_filter.upper():
            continue

        latest_permit = (
            db.query(NightDutyPermit)
            .filter(NightDutyPermit.vehicle_id == veh.id)
            .order_by(NightDutyPermit.created_at.desc())
            .first()
        )
        night_ok = False
        if latest_permit:
            eff, sig_ok = evaluate_permit_state(latest_permit, db=db)
            night_ok = eff == "ACTIVE" and sig_ok

        autos_out.append(
            {
                "vehicle_id": veh.id,
                "reg_number": veh.reg_number,
                "vehicle_type": veh.vehicle_type,
                "availability_status": row.availability_status,
                "stand_id": row.current_stand_id,
                "stand_name": row.stand.name if row.stand else None,
                "lat": row.current_lat,
                "lng": row.current_lng,
                "location_label": row.location_label,
                "night_duty_authorized": night_ok,
                "updated_at": row.updated_at,
            }
        )

    stands_out = []
    for s in stands:
        dist = haversine_km(lat, lng, s.lat, s.lng) if (lat is not None and lng is not None) else None
        st = stand_stats[s.id]
        stands_out.append(
            {
                "stand_id": s.id,
                "name": s.name,
                "area": s.area,
                "lat": s.lat,
                "lng": s.lng,
                "capacity": s.capacity,
                "status": s.status,
                "available_count": st["AVAILABLE"],
                "busy_count": st["BUSY_ON_TRIP"],
                "off_duty_count": st["OFF_DUTY"],
                "distance_km": dist,
            }
        )

    if lat is not None and lng is not None:
        stands_out.sort(key=lambda x: (x["status"] != "ACTIVE", x["distance_km"] or 999))

    db.commit()
    return {
        "summary": {
            "total_available": sum(s["available_count"] for s in stands_out),
            "total_busy": sum(s["busy_count"] for s in stands_out),
            "total_off_duty": sum(s["off_duty_count"] for s in stands_out),
        },
        "stands": stands_out,
        "autos": autos_out,
        "landmarks": [
            {"name": k, "lat": v[0], "lng": v[1]} for k, v in SHIVAMOGGA_LANDMARKS.items()
        ],
    }


@router.get("/driver/me")
def get_my_live_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("DRIVER", "OFFICER", "ADMIN")),
):
    ensure_live_status_seeded(db)
    if current_user.role == "DRIVER":
        driver = db.query(Driver).filter(Driver.user_id == current_user.id).first()
        if not driver or not driver.vehicles:
            raise HTTPException(status_code=404, detail="No registered vehicle found for driver")
        veh = driver.vehicles[0]
    else:
        veh = db.query(Vehicle).filter(Vehicle.approval_status == "APPROVED").first()
        if not veh:
            raise HTTPException(status_code=404, detail="No approved vehicle found")

    live = db.query(VehicleLiveStatus).filter(VehicleLiveStatus.vehicle_id == veh.id).first()
    if not live:
        stand = db.query(AutoStand).first()
        live = VehicleLiveStatus(
            vehicle_id=veh.id,
            availability_status="AVAILABLE",
            current_stand_id=stand.id if stand else None,
            current_lat=stand.lat if stand else 13.9299,
            current_lng=stand.lng if stand else 75.5681,
            location_label=stand.name if stand else "Shivamogga Central",
        )
        db.add(live)
        db.commit()
        db.refresh(live)

    return {
        "vehicle_id": veh.id,
        "reg_number": veh.reg_number,
        "availability_status": live.availability_status,
        "current_stand_id": live.current_stand_id,
        "current_lat": live.current_lat,
        "current_lng": live.current_lng,
        "location_label": live.location_label,
        "updated_at": live.updated_at,
    }


@router.patch("/driver/status")
def update_driver_availability(
    payload: DriverAvailabilityUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("DRIVER", "OFFICER", "ADMIN")),
):
    ensure_live_status_seeded(db)
    if payload.availability_status not in ("AVAILABLE", "BUSY_ON_TRIP", "OFF_DUTY"):
        raise HTTPException(status_code=400, detail="Status must be AVAILABLE, BUSY_ON_TRIP, or OFF_DUTY")

    if current_user.role == "DRIVER":
        driver = db.query(Driver).filter(Driver.user_id == current_user.id).first()
        if not driver or not driver.vehicles:
            raise HTTPException(status_code=404, detail="Driver vehicle not found")
        veh = (
            db.query(Vehicle)
            .filter(Vehicle.id == payload.vehicle_id, Vehicle.driver_id == driver.id)
            .first()
            if payload.vehicle_id
            else driver.vehicles[0]
        )
    else:
        veh = (
            db.query(Vehicle).filter(Vehicle.id == payload.vehicle_id).first()
            if payload.vehicle_id
            else db.query(Vehicle).filter(Vehicle.approval_status == "APPROVED").first()
        )

    if not veh:
        raise HTTPException(status_code=404, detail="Vehicle not found")

    live = db.query(VehicleLiveStatus).filter(VehicleLiveStatus.vehicle_id == veh.id).first()
    if not live:
        live = VehicleLiveStatus(vehicle_id=veh.id)
        db.add(live)

    live.availability_status = payload.availability_status
    if payload.current_stand_id is not None:
        stand = db.query(AutoStand).filter(AutoStand.id == payload.current_stand_id).first()
        if not stand:
            raise HTTPException(status_code=404, detail="Stand not found")
        live.current_stand_id = stand.id
        if payload.current_lat is None or payload.current_lng is None:
            live.current_lat = stand.lat
            live.current_lng = stand.lng
        if not payload.location_label:
            live.location_label = stand.name

    if payload.current_lat is not None and payload.current_lng is not None:
        live.current_lat = payload.current_lat
        live.current_lng = payload.current_lng
    if payload.location_label:
        live.location_label = payload.location_label.strip()
    live.updated_at = utcnow()

    log_audit(
        db,
        action="DRIVER_AVAILABILITY_UPDATED",
        target_type="VEHICLE",
        target_id=veh.reg_number,
        details={
            "availability_status": live.availability_status,
            "stand_id": live.current_stand_id,
            "location": live.location_label,
        },
        actor=current_user,
    )
    db.commit()
    db.refresh(live)
    return {
        "vehicle_id": veh.id,
        "reg_number": veh.reg_number,
        "availability_status": live.availability_status,
        "current_stand_id": live.current_stand_id,
        "current_lat": live.current_lat,
        "current_lng": live.current_lng,
        "location_label": live.location_label,
        "updated_at": live.updated_at,
    }


@router.post("/routes/recommend")
def get_smart_route_recommendations(payload: RouteRecommendRequest, db: Session = Depends(get_db)):
    """Recommend Fastest, Shortest, and Alternative routes in Shivamogga based on traffic."""
    if payload.origin_stand_id:
        stand = db.query(AutoStand).filter(AutoStand.id == payload.origin_stand_id).first()
        if not stand:
            raise HTTPException(status_code=404, detail="Origin stand not found")
        origin_name = stand.name
        o_lat, o_lng = stand.lat, stand.lng
    elif payload.origin_lat is not None and payload.origin_lng is not None:
        origin_name = payload.origin_name or "Current Location"
        o_lat, o_lng = payload.origin_lat, payload.origin_lng
    else:
        origin_name = payload.origin_name or "Shivamogga Town Railway Station"
        o_lat, o_lng = resolve_landmark(origin_name, 13.9325, 75.5768)

    return recommend_routes(
        origin_name=origin_name,
        origin_lat=o_lat,
        origin_lng=o_lng,
        destination_name=payload.destination_name.strip(),
        destination_lat=payload.destination_lat,
        destination_lng=payload.destination_lng,
        traffic_mode=payload.traffic_mode,
    )
