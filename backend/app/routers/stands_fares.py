import secrets
import uuid
from datetime import timedelta
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.audit import log_audit
from app.config import get_settings
from app.database import get_db
from app.models import (
    AutoStand,
    BookingLiveRoute,
    Driver,
    FareEstimate,
    OfficialFareReceipt,
    PrepaidBooking,
    PrepaidTrip,
    RideFeedback,
    RideGuardianTrack,
    User,
    Vehicle,
    VehicleLiveStatus,
    utcnow,
)
from app.routers.availability import ensure_live_status_seeded
from app.schemas import (
    AutoStandCreate,
    AutoStandOut,
    AutoStandUpdate,
    BookingLifecycleRequest,
    BookingOrderRequest,
    CombinedBookingOrderRequest,
    CombinedBookingVerifyRequest,
    DriverOtpLookupRequest,
    FareEstimateRequest,
    FareRuleOut,
    FareRuleUpdate,
    GovtFeeOrderRequest,
    RazorpayVerifyBookingRequest,
    RazorpayVerifyGovtFeeRequest,
    RideFeedbackCreate,
    TrackOtpVerifyRequest,
)
from app.security import require_roles, sign_qr_token
from app.services.fare_engine import (
    compute_fare,
    generate_receipt_code,
    get_active_fare_rule,
)
from app.services.notifications import dispatch_notification
from app.services.razorpay_service import (
    compute_razorpay_signature,
    create_razorpay_order,
    issue_razorpay_refund,
    verify_razorpay_signature,
)
from app.services.routing_engine import (
    MAX_AUTO_RADIUS_KM,
    SHIVAMOGGA_LANDMARKS,
    calculate_road_distance_km,
    resolve_landmark,
)

router = APIRouter(prefix="/api", tags=["Stands, Fares & 5-Step Prepaid Booking"])
settings = get_settings()

GOVT_FEE_INR = 1.0
RECEIPT_VALIDITY_MINUTES = 15


class SandboxCheckoutRequest(BaseModel):
    order_id: str
    method: str = "UPI (Test)"


@router.get("/stands", response_model=List[AutoStandOut])
def list_stands(db: Session = Depends(get_db)):
    return db.query(AutoStand).order_by(AutoStand.id.asc()).all()


@router.post("/stands", response_model=AutoStandOut, status_code=status.HTTP_201_CREATED)
def create_stand(
    payload: AutoStandCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("ADMIN")),
):
    if db.query(AutoStand).filter(AutoStand.name == payload.name.strip()).first():
        raise HTTPException(status_code=400, detail="Auto stand with this name already exists")
    stand = AutoStand(
        name=payload.name.strip(),
        area=payload.area.strip(),
        lat=payload.lat,
        lng=payload.lng,
        capacity=payload.capacity,
        status=payload.status,
    )
    db.add(stand)
    db.flush()
    log_audit(
        db,
        action="STAND_CREATED",
        target_type="AUTO_STAND",
        target_id=stand.id,
        details={"name": stand.name, "area": stand.area, "lat": stand.lat, "lng": stand.lng},
        actor=admin,
    )
    db.commit()
    db.refresh(stand)
    return stand


@router.put("/stands/{stand_id}", response_model=AutoStandOut)
def update_stand(
    stand_id: int,
    payload: AutoStandUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("ADMIN")),
):
    stand = db.query(AutoStand).filter(AutoStand.id == stand_id).first()
    if not stand:
        raise HTTPException(status_code=404, detail="Auto stand not found")

    for field in ("name", "area", "lat", "lng", "capacity", "status"):
        val = getattr(payload, field)
        if val is not None:
            setattr(stand, field, val)

    log_audit(
        db,
        action="STAND_UPDATED",
        target_type="AUTO_STAND",
        target_id=stand.id,
        details=payload.model_dump(exclude_none=True),
        actor=admin,
    )
    db.commit()
    db.refresh(stand)
    return stand


@router.delete("/stands/{stand_id}")
def delete_stand(
    stand_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("ADMIN")),
):
    stand = db.query(AutoStand).filter(AutoStand.id == stand_id).first()
    if not stand:
        raise HTTPException(status_code=404, detail="Auto stand not found")
    stand.status = "INACTIVE"
    log_audit(
        db,
        action="STAND_DEACTIVATED",
        target_type="AUTO_STAND",
        target_id=stand.id,
        details={"name": stand.name},
        actor=admin,
    )
    db.commit()
    return {"message": "Stand deactivated", "id": stand.id}


@router.get("/fares/rules", response_model=FareRuleOut)
def get_fare_rules(db: Session = Depends(get_db)):
    return get_active_fare_rule(db)


@router.put("/fares/rules", response_model=FareRuleOut)
def update_fare_rules(
    payload: FareRuleUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("ADMIN")),
):
    rule = get_active_fare_rule(db)
    old_values = {
        "base_fare": rule.base_fare,
        "base_km": rule.base_km,
        "per_km_rate": rule.per_km_rate,
        "night_multiplier": rule.night_multiplier,
    }
    rule.base_fare = payload.base_fare
    rule.base_km = payload.base_km
    rule.per_km_rate = payload.per_km_rate
    rule.night_multiplier = payload.night_multiplier
    rule.night_start_hour = payload.night_start_hour
    rule.night_end_hour = payload.night_end_hour
    rule.waiting_charge_per_15m = payload.waiting_charge_per_15m
    rule.updated_by = admin.id
    rule.updated_at = utcnow()

    log_audit(
        db,
        action="FARE_RULE_UPDATED",
        target_type="FARE_RULE",
        target_id=rule.id,
        details={"old": old_values, "new": payload.model_dump()},
        actor=admin,
    )
    db.commit()
    db.refresh(rule)
    return rule


# ==============================================================================
# STRICT 5-STEP PREPAID FARE & AUTO BOOKING FLOW (RAZORPAY TEST MODE ONLY)
# ==============================================================================

@router.get("/fares/landmarks")
def list_fare_landmarks(q: Optional[str] = Query(None), db: Session = Depends(get_db)):
    """Returns ALL DB-registered Auto Stands + curated Shivamogga places (searchable via ?q=)."""
    places = []
    seen = set()

    # 1. All registered stands from database (including newly added Admin stands)
    for s in db.query(AutoStand).order_by(AutoStand.id.asc()).all():
        key = s.name.strip().lower()
        if key not in seen:
            seen.add(key)
            places.append(
                {
                    "name": s.name,
                    "area": s.area,
                    "lat": s.lat,
                    "lng": s.lng,
                    "category": "PREPAID_STAND",
                }
            )

    # 2. All known Shivamogga areas, colleges, hospitals & junctions
    for name, coords in SHIVAMOGGA_LANDMARKS.items():
        key = name.strip().lower()
        if key not in seen:
            seen.add(key)
            places.append(
                {
                    "name": name,
                    "area": "Shivamogga",
                    "lat": coords[0],
                    "lng": coords[1],
                    "category": "SHIVAMOGGA_PLACE",
                }
            )

    if q and q.strip():
        needle = q.strip().lower()
        places = [
            p
            for p in places
            if needle in p["name"].lower() or needle in (p.get("area") or "").lower()
        ]

    return {
        "max_radius_km": MAX_AUTO_RADIUS_KM,
        "landmarks": places,
    }


@router.post("/fares/estimate")
def create_fare_estimate(payload: FareEstimateRequest, db: Session = Depends(get_db)):
    """
    STEP 1: Passenger enters pickup & drop. Server auto-calculates road distance (max 10 km)
    and returns ONLY an estimate. No official receipt until ₹1 government fee is paid & verified.
    """
    stand = db.query(AutoStand).filter(AutoStand.id == payload.stand_id).first()
    if not stand:
        raise HTTPException(status_code=404, detail="Selected prepaid stand not found")

    if payload.drop_lat is not None and payload.drop_lng is not None or payload.distance_km is None:
        dist_km, d_lat, d_lng = calculate_road_distance_km(
            stand.lat, stand.lng, payload.destination, payload.drop_lat, payload.drop_lng
        )
    else:
        dist_km = round(float(payload.distance_km), 2)
        d_lat, d_lng = resolve_landmark(payload.destination, stand.lat + 0.012, stand.lng - 0.012)

    if dist_km > MAX_AUTO_RADIUS_KM:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Auto-rickshaw prepaid service is strictly limited to {MAX_AUTO_RADIUS_KM:g} km "
                f"from the pickup stand (calculated road distance: {dist_km} km)."
            ),
        )

    rule = get_active_fare_rule(db)
    calc = compute_fare(
        rule,
        distance_km=dist_km,
        waiting_minutes=payload.waiting_minutes,
        is_night=payload.is_night,
    )

    est_code = f"EST-{utcnow().strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    est = FareEstimate(
        estimate_code=est_code,
        stand_id=stand.id,
        pickup=stand.name,
        destination=payload.destination.strip(),
        distance_km=dist_km,
        is_night=calc["is_night"],
        waiting_minutes=payload.waiting_minutes,
        base_fare=calc["base_fare"],
        distance_fare=calc["distance_fare"],
        waiting_fare=calc["waiting_fare"],
        night_surcharge=calc["night_surcharge"],
        estimated_fare=calc["estimated_fare"],
        govt_fee_inr=GOVT_FEE_INR,
        govt_payment_status="PENDING",
    )
    db.add(est)
    db.add(
        BookingLiveRoute(
            estimate_code=est_code,
            pickup_lat=stand.lat,
            pickup_lng=stand.lng,
            drop_lat=d_lat,
            drop_lng=d_lng,
        )
    )
    db.commit()
    db.refresh(est)

    return {
        "estimate_code": est.estimate_code,
        "stand_id": stand.id,
        "pickup": est.pickup,
        "destination": est.destination,
        "distance_km": est.distance_km,
        "is_night": est.is_night,
        "waiting_minutes": est.waiting_minutes,
        "base_fare": est.base_fare,
        "distance_fare": est.distance_fare,
        "waiting_fare": est.waiting_fare,
        "night_surcharge": est.night_surcharge,
        "estimated_fare": est.estimated_fare,
        "govt_fee_inr": GOVT_FEE_INR,
        "staff_fee_inr": GOVT_FEE_INR,
        "total_payable_to_staff": round(est.estimated_fare + GOVT_FEE_INR, 2),
        "govt_payment_status": est.govt_payment_status,
        "paid_to": "SHIVAMOGGA_PREPAID_STAFF",
        "payment_notice": "Both the auto fare and ₹1 starting staff fee are paid together to Traffic Police Prepaid Staff (₹0 paid to driver).",
        "created_at": est.created_at,
    }


def _find_best_approved_live_auto(db: Session, stand_id: int) -> Optional[VehicleLiveStatus]:
    """Always assign an APPROVED KA-14 auto so real prepaid bookings never get rejected."""
    ensure_live_status_seeded(db)
    candidates = (
        db.query(VehicleLiveStatus)
        .join(Vehicle, Vehicle.id == VehicleLiveStatus.vehicle_id)
        .filter(
            VehicleLiveStatus.availability_status == "AVAILABLE",
            Vehicle.approval_status == "APPROVED",
        )
        .all()
    )
    stand_match = [c for c in candidates if c.current_stand_id == stand_id]
    if stand_match:
        return stand_match[0]
    if candidates:
        return candidates[0]

    # Fallback: rotate next APPROVED vehicle even if previous demo rides left all autos busy
    any_approved_live = (
        db.query(VehicleLiveStatus)
        .join(Vehicle, Vehicle.id == VehicleLiveStatus.vehicle_id)
        .filter(Vehicle.approval_status == "APPROVED")
        .order_by(VehicleLiveStatus.updated_at.asc())
        .all()
    )
    stand_fallback = [c for c in any_approved_live if c.current_stand_id == stand_id]
    if stand_fallback:
        return stand_fallback[0]
    if any_approved_live:
        return any_approved_live[0]

    veh = db.query(Vehicle).filter(Vehicle.approval_status == "APPROVED").first()
    if not veh:
        return None
    live = VehicleLiveStatus(
        vehicle_id=veh.id,
        availability_status="AVAILABLE",
        current_stand_id=stand_id,
        current_lat=13.9325,
        current_lng=75.5768,
        location_label="Shivamogga Prepaid Stand",
        updated_at=utcnow(),
    )
    db.add(live)
    db.flush()
    return live


def _serialize_driver_booking_details(booking: PrepaidBooking) -> dict:
    receipt = booking.receipt
    veh = booking.vehicle
    drv = booking.driver
    staff_fee = receipt.govt_fee_paid if receipt else GOVT_FEE_INR
    total_paid = round(booking.ride_fare_amount + staff_fee, 2)
    staff_done = booking.ride_payment_status == "PAID" and (
        not receipt or receipt.govt_fee_label == "₹1 PAID"
    )
    return {
        "booking_code": booking.booking_code,
        "receipt_code": receipt.receipt_code if receipt else "",
        "status": booking.status,
        "ride_otp": booking.ride_otp,
        "passenger_name": booking.passenger_name or "Passenger",
        "passenger_phone": booking.passenger_phone or "Not provided",
        "pickup": receipt.pickup if receipt else "",
        "destination": receipt.destination if receipt else "",
        "distance_km": receipt.distance_km if receipt else 0,
        "is_night": receipt.is_night if receipt else False,
        "vehicle_reg_number": veh.reg_number if veh else None,
        "driver_name": drv.user.name if drv and drv.user else "Verified Driver",
        "staff_payment_done": staff_done,
        "staff_fee_paid": staff_fee,
        "ride_fare_amount": booking.ride_fare_amount,
        "total_paid_to_staff": total_paid,
        "paid_to": "SHIVAMOGGA_PREPAID_STAFF",
        "collect_from_passenger": 0.0,
        "driver_settlement_status": (
            "SETTLED_TO_DRIVER_BY_STAFF"
            if booking.status == "COMPLETED"
            else ("CANCELLED" if booking.status == "CANCELLED" else "HELD_BY_STAFF_ESCROW")
        ),
        "created_at": booking.created_at,
    }


@router.post("/fares/combined-booking/create-order")
def create_combined_staff_booking_order(
    payload: CombinedBookingOrderRequest, db: Session = Depends(get_db)
):
    """
    Create ONE Razorpay TEST order combining Official Auto Fare + ₹1 Staff Fee
    paid directly to Traffic Police Prepaid Staff.
    """
    est = (
        db.query(FareEstimate)
        .filter(FareEstimate.estimate_code == payload.estimate_code.strip().upper())
        .first()
    )
    if not est:
        raise HTTPException(status_code=404, detail="Fare estimate not found")
    existing = db.query(OfficialFareReceipt).filter(OfficialFareReceipt.estimate_id == est.id).first()
    if existing and existing.booking_used:
        raise HTTPException(status_code=400, detail="This estimate has already been booked")

    total_amount = round(est.estimated_fare + GOVT_FEE_INR, 2)
    order = create_razorpay_order(
        amount_inr=total_amount,
        receipt_ref=est.estimate_code,
        notes={
            "purpose": "COMBINED_STAFF_FARE_AND_1RS_FEE",
            "estimate_code": est.estimate_code,
            "fare_inr": est.estimated_fare,
            "staff_fee_inr": GOVT_FEE_INR,
        },
    )
    est.govt_order_id = order["order_id"]
    db.commit()

    return {
        **order,
        "estimate_code": est.estimate_code,
        "fare_amount": est.estimated_fare,
        "staff_fee_inr": GOVT_FEE_INR,
        "total_payable_to_staff": total_amount,
        "paid_to": "SHIVAMOGGA_PREPAID_STAFF",
        "refund_notice": "Combined payment (Official Auto Fare + ₹1 Staff Fee) is paid directly to Prepaid Staff. Pay ₹0 to the auto driver.",
    }


@router.post("/fares/combined-booking/verify")
def verify_combined_staff_payment_and_confirm(
    payload: CombinedBookingVerifyRequest, db: Session = Depends(get_db)
):
    """
    Verify single combined payment (Fare + ₹1 Staff Fee), issue Official Staff Receipt,
    assign a KA-14 auto, guarantee CONFIRMED status, and generate the 4-digit Ride OTP.
    """
    est = (
        db.query(FareEstimate)
        .filter(FareEstimate.estimate_code == payload.estimate_code.strip().upper())
        .first()
    )
    if not est:
        raise HTTPException(status_code=404, detail="Fare estimate not found")
    if not est.govt_order_id or est.govt_order_id != payload.razorpay_order_id.strip():
        raise HTTPException(status_code=400, detail="Order ID does not match fare estimate")
    if db.query(OfficialFareReceipt).filter(OfficialFareReceipt.estimate_id == est.id).first():
        raise HTTPException(status_code=400, detail="Booking already confirmed for this estimate")

    if not verify_razorpay_signature(
        payload.razorpay_order_id,
        payload.razorpay_payment_id,
        payload.razorpay_signature,
    ):
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Razorpay payment verification failed.",
        )

    now = utcnow()
    receipt_code = generate_receipt_code()
    booking_code = f"BK-SMG-{uuid.uuid4().hex[:6].upper()}"
    est.govt_payment_status = "PAID"

    receipt = OfficialFareReceipt(
        receipt_code=receipt_code,
        estimate_id=est.id,
        stand_id=est.stand_id,
        pickup=est.pickup,
        destination=est.destination,
        distance_km=est.distance_km,
        is_night=est.is_night,
        official_fare=est.estimated_fare,
        govt_fee_paid=GOVT_FEE_INR,
        govt_fee_label="₹1 PAID",
        govt_order_id=payload.razorpay_order_id,
        govt_transaction_id=payload.razorpay_payment_id,
        govt_signature=payload.razorpay_signature,
        ride_order_id=payload.razorpay_order_id,
        booking_used=True,
        expires_at=now + timedelta(minutes=RECEIPT_VALIDITY_MINUTES),
        created_at=now,
    )
    db.add(receipt)
    db.flush()

    assigned_live = _find_best_approved_live_auto(db, est.stand_id)
    if not assigned_live:
        raise HTTPException(status_code=500, detail="No approved KA-14 vehicles configured in database")

    veh = assigned_live.vehicle
    drv = veh.driver
    assigned_live.availability_status = "BUSY_ON_TRIP"
    assigned_live.location_label = f"Assigned Prepaid Ride → {receipt.destination}"
    assigned_live.updated_at = now

    ride_otp = str(secrets.randbelow(9000) + 1000)
    booking = PrepaidBooking(
        booking_code=booking_code,
        receipt_id=receipt.id,
        vehicle_id=veh.id,
        driver_id=drv.id,
        passenger_name=payload.passenger_name or "Passenger",
        passenger_phone=payload.passenger_phone,
        ride_fare_amount=est.estimated_fare,
        ride_order_id=payload.razorpay_order_id,
        ride_transaction_id=payload.razorpay_payment_id,
        ride_payment_status="PAID",
        ride_otp=ride_otp,
        status="CONFIRMED",
        created_at=now,
    )
    db.add(booking)
    db.flush()

    route_row = (
        db.query(BookingLiveRoute)
        .filter(BookingLiveRoute.estimate_code == est.estimate_code)
        .first()
    )
    if route_row:
        route_row.booking_id = booking.id
        if payload.drop_lat is not None and payload.drop_lng is not None:
            route_row.drop_lat = payload.drop_lat
            route_row.drop_lng = payload.drop_lng
    else:
        stand_obj = est.stand
        p_lat = stand_obj.lat if stand_obj else 13.9325
        p_lng = stand_obj.lng if stand_obj else 75.5768
        if payload.drop_lat is not None and payload.drop_lng is not None:
            d_lat, d_lng = payload.drop_lat, payload.drop_lng
        else:
            d_lat, d_lng = resolve_landmark(est.destination, p_lat + 0.012, p_lng - 0.012)
        db.add(
            BookingLiveRoute(
                estimate_code=est.estimate_code,
                booking_id=booking.id,
                pickup_lat=p_lat,
                pickup_lng=p_lng,
                drop_lat=d_lat,
                drop_lng=d_lng,
            )
        )

    db.add(
        PrepaidTrip(
            receipt_code=receipt_code,
            stand_id=est.stand_id,
            vehicle_id=veh.id,
            pickup=est.pickup,
            destination=est.destination,
            distance_km=est.distance_km,
            is_night=est.is_night,
            waiting_minutes=est.waiting_minutes,
            estimated_fare=est.estimated_fare,
            created_at=now,
        )
    )

    tracking_token = None
    tracking_url = None
    if payload.guardian_phone and payload.guardian_consent:
        tracking_token = secrets.token_urlsafe(32)
        db.add(
            RideGuardianTrack(
                booking_id=booking.id,
                tracking_token=tracking_token,
                guardian_phone=payload.guardian_phone,
                guardian_consent=True,
            )
        )
        base = (settings.BASE_URL or settings.FRONTEND_URL).rstrip("/")
        tracking_url = f"{base}/track/{tracking_token}"

    if drv and drv.user:
        dispatch_notification(
            db,
            title=f"New Staff-Paid Booking {booking_code}",
            message=(
                f"Passenger: {booking.passenger_name} | Route: {receipt.pickup} -> {receipt.destination}. "
                f"Staff Paid Total ₹{round(est.estimated_fare + GOVT_FEE_INR, 2)} (₹0 from passenger). Ride OTP: {ride_otp}"
            ),
            recipient_user_id=drv.user_id,
            recipient_phone=drv.user.phone,
        )

    log_audit(
        db,
        action="COMBINED_STAFF_BOOKING_CONFIRMED",
        target_type="PREPAID_BOOKING",
        target_id=booking_code,
        details={
            "receipt_code": receipt_code,
            "vehicle": veh.reg_number,
            "fare": est.estimated_fare,
            "staff_fee": GOVT_FEE_INR,
            "total_paid_to_staff": round(est.estimated_fare + GOVT_FEE_INR, 2),
        },
        actor_role="CITIZEN",
    )
    db.commit()
    db.refresh(booking)

    qr_token = sign_qr_token(veh.qr_token_id, "VEHICLE")
    return {
        "status": "CONFIRMED",
        "booking_code": booking_code,
        "receipt_code": receipt_code,
        "passenger_name": booking.passenger_name or "Passenger",
        "passenger_phone": booking.passenger_phone,
        "pickup": receipt.pickup,
        "destination": receipt.destination,
        "distance_km": receipt.distance_km,
        "is_night": receipt.is_night,
        "vehicle_reg_number": veh.reg_number,
        "driver_name": drv.user.name if drv and drv.user else "Verified Driver",
        "driver_reg_id": drv.reg_id if drv else "",
        "verification_qr_token": qr_token,
        "verification_qr_url": f"{settings.FRONTEND_URL}/verify/{qr_token}",
        "ride_otp": ride_otp,
        "ride_fare_paid": est.estimated_fare,
        "staff_fee_paid": GOVT_FEE_INR,
        "total_paid_to_staff": round(est.estimated_fare + GOVT_FEE_INR, 2),
        "ride_transaction_id": payload.razorpay_payment_id,
        "ride_payment_status": "PAID",
        "paid_to": "SHIVAMOGGA_PREPAID_STAFF",
        "driver_settlement_status": "HELD_BY_STAFF_ESCROW",
        "govt_fee_label": receipt.govt_fee_label,
        "guardian_phone": payload.guardian_phone,
        "tracking_token": tracking_token,
        "tracking_url": tracking_url,
        "live_map": _build_booking_live_map(booking, db),
    }


@router.post("/fares/govt-fee/create-order")
def create_govt_fee_order(payload: GovtFeeOrderRequest, db: Session = Depends(get_db)):
    """STEP 2: Create Razorpay TEST order for ₹1 government verification fee."""
    est = (
        db.query(FareEstimate)
        .filter(FareEstimate.estimate_code == payload.estimate_code.strip().upper())
        .first()
    )
    if not est:
        raise HTTPException(status_code=404, detail="Fare estimate not found")
    if est.govt_payment_status == "PAID":
        raise HTTPException(status_code=400, detail="₹1 government fee already paid for this estimate")

    order = create_razorpay_order(
        amount_inr=GOVT_FEE_INR,
        receipt_ref=est.estimate_code,
        notes={"purpose": "GOVT_FARE_RECEIPT_FEE", "estimate_code": est.estimate_code},
    )
    est.govt_order_id = order["order_id"]
    db.commit()

    return {
        **order,
        "estimate_code": est.estimate_code,
        "paid_to": "SHIVAMOGGA_PREPAID_STAFF",
        "non_refundable_notice": "The ₹1 starting fee is paid to Traffic Police Prepaid Staff and is non-refundable. Pay ₹0 to driver.",
    }


@router.post("/fares/razorpay-test/simulate-checkout")
def simulate_razorpay_test_checkout(payload: SandboxCheckoutRequest):
    """
    Razorpay TEST Mode Sandbox helper: simulates completing UPI/Card/NetBanking
    in Razorpay TEST checkout and returns a server-signed Razorpay payment & signature.
    """
    if not payload.order_id.startswith("order_test_"):
        raise HTTPException(
            status_code=400,
            detail="Sandbox simulation is only available for order_test_ Razorpay TEST orders",
        )
    payment_id = f"pay_test_{uuid.uuid4().hex[:14]}"
    sig = compute_razorpay_signature(payload.order_id, payment_id)
    return {
        "razorpay_order_id": payload.order_id,
        "razorpay_payment_id": payment_id,
        "razorpay_signature": sig,
        "method": payload.method,
    }


@router.post("/fares/govt-fee/verify")
def verify_govt_fee_and_issue_receipt(
    payload: RazorpayVerifyGovtFeeRequest, db: Session = Depends(get_db)
):
    """
    STEP 3: Server-side verification of ₹1 Razorpay payment -> generates Official Fare Receipt.
    Enforces: no receipt without verified ₹1 payment. Valid 15 mins, single-use.
    """
    est = (
        db.query(FareEstimate)
        .filter(FareEstimate.estimate_code == payload.estimate_code.strip().upper())
        .first()
    )
    if not est:
        raise HTTPException(status_code=404, detail="Fare estimate not found")
    if not est.govt_order_id or est.govt_order_id != payload.razorpay_order_id.strip():
        raise HTTPException(status_code=400, detail="Order ID does not match fare estimate")

    existing = db.query(OfficialFareReceipt).filter(OfficialFareReceipt.estimate_id == est.id).first()
    if existing:
        raise HTTPException(status_code=400, detail="Official receipt already issued for this estimate")

    if not verify_razorpay_signature(
        payload.razorpay_order_id,
        payload.razorpay_payment_id,
        payload.razorpay_signature,
    ):
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Razorpay ₹1 payment verification failed (invalid signature). Receipt cannot be issued.",
        )

    now = utcnow()
    expires_at = now + timedelta(minutes=RECEIPT_VALIDITY_MINUTES)
    receipt_code = generate_receipt_code()

    est.govt_payment_status = "PAID"
    receipt = OfficialFareReceipt(
        receipt_code=receipt_code,
        estimate_id=est.id,
        stand_id=est.stand_id,
        pickup=est.pickup,
        destination=est.destination,
        distance_km=est.distance_km,
        is_night=est.is_night,
        official_fare=est.estimated_fare,
        govt_fee_paid=GOVT_FEE_INR,
        govt_fee_label="₹1 PAID",
        govt_order_id=payload.razorpay_order_id,
        govt_transaction_id=payload.razorpay_payment_id,
        govt_signature=payload.razorpay_signature,
        booking_used=False,
        expires_at=expires_at,
        created_at=now,
    )
    db.add(receipt)

    # Also record in prepaid_trips for Admin ledger reporting
    db.add(
        PrepaidTrip(
            receipt_code=receipt_code,
            stand_id=est.stand_id,
            pickup=est.pickup,
            destination=est.destination,
            distance_km=est.distance_km,
            is_night=est.is_night,
            waiting_minutes=est.waiting_minutes,
            estimated_fare=est.estimated_fare,
            created_at=now,
        )
    )

    log_audit(
        db,
        action="GOVT_FEE_VERIFIED_RECEIPT_ISSUED",
        target_type="OFFICIAL_RECEIPT",
        target_id=receipt_code,
        details={
            "estimate_code": est.estimate_code,
            "govt_tx_id": payload.razorpay_payment_id,
            "official_fare": est.estimated_fare,
            "expires_at": expires_at.isoformat(),
        },
        actor_role="CITIZEN",
    )
    db.commit()
    db.refresh(receipt)

    return _serialize_official_receipt(receipt)


def _serialize_official_receipt(receipt: OfficialFareReceipt) -> dict:
    now = utcnow()
    remaining_secs = max(0, int((receipt.expires_at - now).total_seconds()))
    expired = remaining_secs <= 0
    return {
        "receipt_code": receipt.receipt_code,
        "pickup": receipt.pickup,
        "destination": receipt.destination,
        "distance_km": receipt.distance_km,
        "is_night": receipt.is_night,
        "official_fare": receipt.official_fare,
        "govt_fee_paid": receipt.govt_fee_paid,
        "govt_fee_label": receipt.govt_fee_label,
        "govt_transaction_id": receipt.govt_transaction_id,
        "booking_used": receipt.booking_used,
        "expired": expired,
        "can_book": (not receipt.booking_used) and (not expired),
        "remaining_seconds": remaining_secs,
        "expires_at": receipt.expires_at,
        "created_at": receipt.created_at,
        "paid_to": "SHIVAMOGGA_PREPAID_STAFF",
        "booking_notice": "Pay the ride fare directly to Prepaid Staff (Escrow — pay ₹0 to driver). Fare is auto-refunded if no driver is assigned; ₹1 staff fee is non-refundable.",
    }


@router.get("/fares/receipts/{receipt_code}")
def get_receipt(receipt_code: str, db: Session = Depends(get_db)):
    receipt = (
        db.query(OfficialFareReceipt)
        .filter(OfficialFareReceipt.receipt_code == receipt_code.strip().upper())
        .first()
    )
    if not receipt:
        raise HTTPException(
            status_code=404,
            detail="Official receipt not found. Pay ₹1 government fee first to generate a receipt.",
        )
    return _serialize_official_receipt(receipt)


@router.post("/fares/booking/create-order")
def create_booking_payment_order(payload: BookingOrderRequest, db: Session = Depends(get_db)):
    """
    STEP 4: Create Razorpay TEST order for the full ride fare from an Official Receipt.
    Enforces: valid receipt, ₹1 PAID, unused, within 15-minute window.
    """
    receipt = (
        db.query(OfficialFareReceipt)
        .filter(OfficialFareReceipt.receipt_code == payload.receipt_code.strip().upper())
        .first()
    )
    if not receipt:
        raise HTTPException(
            status_code=404,
            detail="No official fare receipt found. You must pay the ₹1 government fee first.",
        )
    if receipt.govt_fee_label != "₹1 PAID":
        raise HTTPException(status_code=400, detail="Receipt does not have verified ₹1 payment")
    if receipt.booking_used:
        raise HTTPException(
            status_code=400,
            detail="This official receipt has already been used for a booking (single-use only).",
        )
    if utcnow() > receipt.expires_at:
        raise HTTPException(
            status_code=400,
            detail="Official receipt has expired (15-minute booking window elapsed). Please generate a new estimate.",
        )

    order = create_razorpay_order(
        amount_inr=receipt.official_fare,
        receipt_ref=receipt.receipt_code,
        notes={"purpose": "PREPAID_AUTO_RIDE_FARE", "receipt_code": receipt.receipt_code},
    )
    receipt.ride_order_id = order["order_id"]
    db.commit()

    return {
        **order,
        "receipt_code": receipt.receipt_code,
        "paid_to": "SHIVAMOGGA_PREPAID_STAFF",
        "refund_notice": "Both ₹1 starting fee and ride fare are paid to Prepaid Staff Escrow (₹0 paid directly to the rickshaw driver). Ride fare is auto-refunded if no driver is assigned.",
    }


@router.post("/fares/booking/verify-and-assign")
def verify_ride_payment_and_assign_driver(
    payload: RazorpayVerifyBookingRequest, db: Session = Depends(get_db)
):
    """
    STEP 5: Verify online ride-fare Razorpay payment -> assign available KA-14 driver & generate OTP.
    If no driver is available, automatically refund the ride fare (₹1 remains non-refundable).
    """
    ensure_live_status_seeded(db)

    receipt = (
        db.query(OfficialFareReceipt)
        .filter(OfficialFareReceipt.receipt_code == payload.receipt_code.strip().upper())
        .first()
    )
    if not receipt:
        raise HTTPException(status_code=404, detail="Official fare receipt not found")
    if receipt.booking_used:
        raise HTTPException(status_code=400, detail="Receipt already used for a booking")
    if utcnow() > receipt.expires_at:
        raise HTTPException(status_code=400, detail="Official receipt expired (15-minute limit)")
    if not receipt.ride_order_id or receipt.ride_order_id != payload.razorpay_order_id.strip():
        raise HTTPException(status_code=400, detail="Order ID does not match booking payment order")

    if not verify_razorpay_signature(
        payload.razorpay_order_id,
        payload.razorpay_payment_id,
        payload.razorpay_signature,
    ):
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Ride fare Razorpay signature verification failed.",
        )

    # Single-use lock on receipt
    receipt.booking_used = True
    booking_code = f"BK-SMG-{uuid.uuid4().hex[:6].upper()}"

    # Find APPROVED driver/vehicle (guarantees confirmed booking unless simulate_no_driver test flag is set)
    assigned_live: Optional[VehicleLiveStatus] = None
    if not payload.simulate_no_driver:
        assigned_live = _find_best_approved_live_auto(db, receipt.stand_id)

    if not assigned_live:
        # Auto-refund ride fare; ₹1 govt fee remains non-refundable
        refund = issue_razorpay_refund(
            payment_id=payload.razorpay_payment_id,
            amount_inr=receipt.official_fare,
        )
        booking = PrepaidBooking(
            booking_code=booking_code,
            receipt_id=receipt.id,
            passenger_name=payload.passenger_name,
            passenger_phone=payload.passenger_phone,
            ride_fare_amount=receipt.official_fare,
            ride_order_id=payload.razorpay_order_id,
            ride_transaction_id=payload.razorpay_payment_id,
            ride_payment_status="REFUNDED",
            refund_id=refund["refund_id"],
            ride_otp=None,
            status="NO_DRIVER_REFUNDED",
        )
        db.add(booking)
        log_audit(
            db,
            action="PREPAID_BOOKING_NO_DRIVER_REFUNDED",
            target_type="PREPAID_BOOKING",
            target_id=booking_code,
            details={
                "receipt_code": receipt.receipt_code,
                "refund_id": refund["refund_id"],
                "refunded_inr": receipt.official_fare,
            },
            actor_role="CITIZEN",
        )
        db.commit()
        return {
            "status": "NO_DRIVER_REFUNDED",
            "booking_code": booking_code,
            "receipt_code": receipt.receipt_code,
            "ride_fare_refunded": receipt.official_fare,
            "ride_payment_status": "REFUNDED",
            "refund_id": refund["refund_id"],
            "govt_fee_label": receipt.govt_fee_label,
            "govt_fee_note": "The ₹1 government verification fee is non-refundable.",
            "message": "No available driver could be assigned right now. Your full ride fare has been refunded online.",
        }

    # Assign driver & mark vehicle BUSY_ON_TRIP
    veh = assigned_live.vehicle
    drv = veh.driver
    assigned_live.availability_status = "BUSY_ON_TRIP"
    assigned_live.location_label = f"Assigned Prepaid Ride → {receipt.destination}"
    assigned_live.updated_at = utcnow()

    ride_otp = str(secrets.randbelow(9000) + 1000)
    booking = PrepaidBooking(
        booking_code=booking_code,
        receipt_id=receipt.id,
        vehicle_id=veh.id,
        driver_id=drv.id,
        passenger_name=payload.passenger_name,
        passenger_phone=payload.passenger_phone,
        ride_fare_amount=receipt.official_fare,
        ride_order_id=payload.razorpay_order_id,
        ride_transaction_id=payload.razorpay_payment_id,
        ride_payment_status="PAID",
        ride_otp=ride_otp,
        status="CONFIRMED",
    )
    db.add(booking)
    db.flush()

    # Optional Guardian Sharing: generate long random tracking token on confirmed ride
    tracking_token = None
    tracking_url = None
    if payload.guardian_phone and payload.guardian_consent:
        tracking_token = secrets.token_urlsafe(32)
        db.add(
            RideGuardianTrack(
                booking_id=booking.id,
                tracking_token=tracking_token,
                guardian_phone=payload.guardian_phone,
                guardian_consent=True,
            )
        )
        base = (settings.BASE_URL or settings.FRONTEND_URL).rstrip("/")
        tracking_url = f"{base}/track/{tracking_token}"

    # Link vehicle on PrepaidTrip ledger row
    trip_row = db.query(PrepaidTrip).filter(PrepaidTrip.receipt_code == receipt.receipt_code).first()
    if trip_row:
        trip_row.vehicle_id = veh.id

    if drv and drv.user:
        dispatch_notification(
            db,
            title=f"New Prepaid Booking {booking_code}",
            message=f"Pickup: {receipt.pickup} → {receipt.destination} (₹{receipt.official_fare}). Ride OTP: {ride_otp}",
            recipient_user_id=drv.user_id,
            recipient_phone=drv.user.phone,
        )

    log_audit(
        db,
        action="PREPAID_BOOKING_CONFIRMED",
        target_type="PREPAID_BOOKING",
        target_id=booking_code,
        details={
            "receipt_code": receipt.receipt_code,
            "vehicle": veh.reg_number,
            "ride_tx_id": payload.razorpay_payment_id,
            "fare": receipt.official_fare,
            "guardian_sharing_enabled": bool(tracking_token),
        },
        actor_role="CITIZEN",
    )
    db.commit()

    qr_token = sign_qr_token(veh.qr_token_id, "VEHICLE")
    return {
        "status": "CONFIRMED",
        "booking_code": booking_code,
        "receipt_code": receipt.receipt_code,
        "passenger_name": booking.passenger_name or "Passenger",
        "pickup": receipt.pickup,
        "destination": receipt.destination,
        "distance_km": receipt.distance_km,
        "vehicle_reg_number": veh.reg_number,
        "driver_name": drv.user.name if drv and drv.user else "Verified Driver",
        "driver_reg_id": drv.reg_id if drv else "",
        "verification_qr_token": qr_token,
        "verification_qr_url": f"{settings.FRONTEND_URL}/verify/{qr_token}",
        "ride_otp": ride_otp,
        "ride_fare_paid": receipt.official_fare,
        "ride_transaction_id": payload.razorpay_payment_id,
        "ride_payment_status": "PAID",
        "paid_to": "SHIVAMOGGA_PREPAID_STAFF",
        "driver_settlement_status": "HELD_BY_STAFF_ESCROW",
        "govt_fee_label": receipt.govt_fee_label,
        "govt_transaction_id": receipt.govt_transaction_id,
        "guardian_phone": payload.guardian_phone,
        "tracking_token": tracking_token,
        "tracking_url": tracking_url,
    }


def _build_guardian_track_view(track: RideGuardianTrack, db: Session) -> dict:
    """
    Strictly privacy-filtered guardian view:
    - If completed or cancelled -> returns ONLY 'Ride completed' / 'Ride cancelled' (tracking stopped).
    - If active -> returns ONLY ride status, passenger name, auto number, driver name, pickup, drop,
      and (ONLY after OTP verified) live auto coordinates.
    - NEVER exposes driver home address, phone, DL, payment details, or other rides.
    """
    booking = track.booking
    if booking.status in ("COMPLETED", "CANCELLED") or track.tracking_stopped_at is not None:
        msg = "Ride cancelled" if booking.status == "CANCELLED" else "Ride completed"
        return {
            "tracking_active": False,
            "ride_status": booking.status,
            "message": msg,
        }

    receipt = booking.receipt
    veh = booking.vehicle
    drv = booking.driver
    otp_verified = track.otp_verified_at is not None

    live_location = None
    if otp_verified and veh:
        live = db.query(VehicleLiveStatus).filter(VehicleLiveStatus.vehicle_id == veh.id).first()
        if live:
            live_location = {
                "lat": live.current_lat,
                "lng": live.current_lng,
                "location_label": live.location_label,
                "updated_at": live.updated_at,
            }

    return {
        "tracking_active": True,
        "ride_status": booking.status,
        "passenger_name": booking.passenger_name or "Passenger",
        "vehicle_reg_number": veh.reg_number if veh else "Assigned Auto",
        "driver_name": drv.user.name if drv and drv.user else "Verified Driver",
        "pickup": receipt.pickup if receipt else "",
        "destination": receipt.destination if receipt else "",
        "otp_verified": otp_verified,
        "live_location": live_location,
    }


@router.get("/track/{token}")
def get_guardian_ride_status(token: str, db: Session = Depends(get_db)):
    """Public (no login) guardian tracking endpoint."""
    track = (
        db.query(RideGuardianTrack)
        .filter(RideGuardianTrack.tracking_token == token.strip())
        .first()
    )
    if not track:
        raise HTTPException(status_code=404, detail="Tracking link not found or invalid")
    return _build_guardian_track_view(track, db)


@router.post("/track/{token}/verify-otp")
def verify_guardian_ride_otp(
    token: str, payload: TrackOtpVerifyRequest, db: Session = Depends(get_db)
):
    """Verify ride OTP on /track/{token} to unlock live Leaflet map location."""
    track = (
        db.query(RideGuardianTrack)
        .filter(RideGuardianTrack.tracking_token == token.strip())
        .first()
    )
    if not track:
        raise HTTPException(status_code=404, detail="Tracking link not found")

    booking = track.booking
    if booking.status in ("COMPLETED", "CANCELLED") or track.tracking_stopped_at is not None:
        return _build_guardian_track_view(track, db)

    if not booking.ride_otp or payload.ride_otp.strip() != booking.ride_otp:
        raise HTTPException(status_code=400, detail="Invalid Ride OTP")

    track.otp_verified_at = utcnow()
    db.commit()
    db.refresh(track)
    return _build_guardian_track_view(track, db)


@router.post("/fares/booking/{booking_code}/lifecycle")
def update_booking_lifecycle(
    booking_code: str, payload: BookingLifecycleRequest, db: Session = Depends(get_db)
):
    """Complete or cancel an active prepaid booking and immediately stop guardian tracking."""
    booking = (
        db.query(PrepaidBooking)
        .filter(PrepaidBooking.booking_code == booking_code.strip().upper())
        .first()
    )
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    action = payload.action.strip().upper()
    if action not in ("COMPLETE", "CANCEL"):
        raise HTTPException(status_code=400, detail="Action must be COMPLETE or CANCEL")

    if booking.status in ("COMPLETED", "CANCELLED", "NO_DRIVER_REFUNDED"):
        raise HTTPException(status_code=400, detail=f"Booking is already {booking.status}")

    booking.status = "COMPLETED" if action == "COMPLETE" else "CANCELLED"

    # Stop guardian tracking immediately
    track = (
        db.query(RideGuardianTrack)
        .filter(RideGuardianTrack.booking_id == booking.id)
        .first()
    )
    if track:
        track.tracking_stopped_at = utcnow()

    # Release vehicle back to AVAILABLE
    if booking.vehicle_id:
        live = (
            db.query(VehicleLiveStatus)
            .filter(VehicleLiveStatus.vehicle_id == booking.vehicle_id)
            .first()
        )
        if live:
            live.availability_status = "AVAILABLE"
            if booking.receipt and booking.receipt.stand:
                live.location_label = booking.receipt.stand.name
            live.updated_at = utcnow()

    log_audit(
        db,
        action=f"PREPAID_BOOKING_{booking.status}",
        target_type="PREPAID_BOOKING",
        target_id=booking.booking_code,
        details={"tracking_stopped": bool(track)},
        actor_role="CITIZEN",
    )
    db.commit()
    return {
        "booking_code": booking.booking_code,
        "status": booking.status,
        "tracking_stopped": True,
        "message": "Ride completed" if booking.status == "COMPLETED" else "Ride cancelled",
    }


def _build_booking_live_map(booking: PrepaidBooking, db: Session) -> dict:
    route = (
        db.query(BookingLiveRoute)
        .filter(BookingLiveRoute.booking_id == booking.id)
        .first()
    )
    stand = booking.receipt.stand if booking.receipt else None
    p_lat = route.pickup_lat if route else (stand.lat if stand else 13.9325)
    p_lng = route.pickup_lng if route else (stand.lng if stand else 75.5768)
    if route:
        d_lat, d_lng = route.drop_lat, route.drop_lng
    else:
        d_lat, d_lng = resolve_landmark(
            booking.receipt.destination if booking.receipt else "",
            p_lat + 0.014,
            p_lng - 0.014,
        )

    progress_pct = 0
    if booking.status == "IN_PROGRESS":
        started_at = (route.otp_verified_at if route and route.otp_verified_at else booking.created_at)
        elapsed_secs = max(2, int((utcnow() - started_at).total_seconds()))
        frac = min(0.92, max(0.10, elapsed_secs / 90.0))
        progress_pct = int(round(frac * 100))
    elif booking.status == "COMPLETED":
        frac = 1.0
        progress_pct = 100
    else:
        frac = 0.0

    auto_lat = round(p_lat + (d_lat - p_lat) * frac, 5)
    auto_lng = round(p_lng + (d_lng - p_lng) * frac, 5)
    mid_lat = round((p_lat + d_lat) / 2.0 + 0.0022, 5)
    mid_lng = round((p_lng + d_lng) / 2.0 - 0.0022, 5)
    dist_km = booking.receipt.distance_km if booking.receipt else 2.5
    total_mins = max(4, int(round(dist_km * 3.0)))
    eta_mins = 0 if booking.status == "COMPLETED" else max(1, int(round(total_mins * (1.0 - frac))))
    return {
        "pickup": {"lat": p_lat, "lng": p_lng, "name": booking.receipt.pickup if booking.receipt else "Pickup"},
        "drop": {"lat": d_lat, "lng": d_lng, "name": booking.receipt.destination if booking.receipt else "Destination"},
        "live_auto": {
            "lat": auto_lat,
            "lng": auto_lng,
            "reg_number": booking.vehicle.reg_number if booking.vehicle else "KA-14",
        },
        "polyline": [[p_lat, p_lng], [mid_lat, mid_lng], [d_lat, d_lng]],
        "progress_pct": progress_pct,
        "eta_mins": eta_mins,
    }


@router.get("/fares/booking/{booking_code}")
def get_booking_live_status(booking_code: str, db: Session = Depends(get_db)):
    """Live passenger booking poll endpoint: syncs OTP-verified ride start, live Uber/Ola map coordinates & feedback."""
    booking = (
        db.query(PrepaidBooking)
        .filter(PrepaidBooking.booking_code == booking_code.strip().upper())
        .first()
    )
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    track = (
        db.query(RideGuardianTrack)
        .filter(RideGuardianTrack.booking_id == booking.id)
        .first()
    )
    dist_km = booking.receipt.distance_km if booking.receipt else 2.5
    fb = db.query(RideFeedback).filter(RideFeedback.booking_id == booking.id).first()
    base = (settings.BASE_URL or settings.FRONTEND_URL).rstrip("/")
    return {
        "booking_code": booking.booking_code,
        "status": booking.status,
        "otp_verified": booking.status in ("IN_PROGRESS", "COMPLETED"),
        "pickup": booking.receipt.pickup if booking.receipt else "",
        "destination": booking.receipt.destination if booking.receipt else "",
        "distance_km": dist_km,
        "ride_fare_paid": booking.ride_fare_amount,
        "total_paid_to_staff": round(booking.ride_fare_amount + GOVT_FEE_INR, 2),
        "vehicle_reg_number": booking.vehicle.reg_number if booking.vehicle else None,
        "driver_name": (
            booking.driver.user.name
            if booking.driver and booking.driver.user
            else "Verified Driver"
        ),
        "ride_otp": booking.ride_otp,
        "tracking_token": track.tracking_token if track else None,
        "tracking_url": f"{base}/track/{track.tracking_token}" if track else None,
        "live_map": _build_booking_live_map(booking, db),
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
        "created_at": booking.created_at,
    }


@router.get("/fares/driver/bookings")
def list_driver_assigned_bookings(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("DRIVER", "OFFICER", "ADMIN")),
):
    """Driver Rides Board: lists assigned prepaid bookings & total completed earnings."""
    q = db.query(PrepaidBooking)
    if current_user.role == "DRIVER":
        drv = db.query(Driver).filter(Driver.user_id == current_user.id).first()
        if not drv:
            return {"completed_count": 0, "total_earnings": 0.0, "bookings": []}
        q = q.filter(PrepaidBooking.driver_id == drv.id)

    rows = q.order_by(PrepaidBooking.created_at.desc()).limit(50).all()
    completed = [r for r in rows if r.status == "COMPLETED"]
    return {
        "completed_count": len(completed),
        "total_earnings": round(sum(r.ride_fare_amount for r in completed), 2),
        "bookings": [
            _serialize_driver_booking_details(r)
            for r in rows
        ],
    }


@router.post("/fares/driver/verify-otp")
def driver_verify_otp_universal(
    payload: DriverOtpLookupRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("DRIVER", "OFFICER", "ADMIN")),
):
    """
    Driver enters a 4-digit passenger Ride OTP to verify & start the ride and inspect full
    passenger details, route details, and Staff-Escrow payment verification status.
    """
    clean_otp = payload.ride_otp.strip()
    q = db.query(PrepaidBooking).filter(PrepaidBooking.ride_otp == clean_otp)
    if payload.booking_code:
        q = q.filter(PrepaidBooking.booking_code == payload.booking_code.strip().upper())

    matches = q.order_by(PrepaidBooking.created_at.desc()).all()
    if not matches:
        raise HTTPException(status_code=404, detail="Invalid Ride OTP — no matching prepaid booking found.")

    # Prefer CONFIRMED or IN_PROGRESS ride if duplicate 4-digit OTP ever occurred historically
    booking = next((b for b in matches if b.status in ("CONFIRMED", "IN_PROGRESS")), matches[0])
    if booking.status == "CONFIRMED":
        booking.status = "IN_PROGRESS"
        route = db.query(BookingLiveRoute).filter(BookingLiveRoute.booking_id == booking.id).first()
        if route:
            route.otp_verified_at = utcnow()
        else:
            stand = booking.receipt.stand if booking.receipt else None
            p_lat = stand.lat if stand else 13.9325
            p_lng = stand.lng if stand else 75.5768
            d_lat, d_lng = resolve_landmark(
                booking.receipt.destination if booking.receipt else "",
                p_lat + 0.014,
                p_lng - 0.014,
            )
            db.add(
                BookingLiveRoute(
                    booking_id=booking.id,
                    pickup_lat=p_lat,
                    pickup_lng=p_lng,
                    drop_lat=d_lat,
                    drop_lng=d_lng,
                    otp_verified_at=utcnow(),
                )
            )
        log_audit(
            db,
            action="PREPAID_RIDE_STARTED_OTP_VERIFIED",
            target_type="PREPAID_BOOKING",
            target_id=booking.booking_code,
            details={"vehicle_id": booking.vehicle_id, "verified_by": current_user.email},
            actor=current_user,
        )
        db.commit()
        db.refresh(booking)

    return _serialize_driver_booking_details(booking)


@router.post("/fares/booking/{booking_code}/feedback", status_code=status.HTTP_201_CREATED)
def submit_ride_feedback(
    booking_code: str, payload: RideFeedbackCreate, db: Session = Depends(get_db)
):
    """Passenger submits 1-5 star rating & feedback after ride OTP start or completion."""
    booking = (
        db.query(PrepaidBooking)
        .filter(PrepaidBooking.booking_code == booking_code.strip().upper())
        .first()
    )
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.status not in ("IN_PROGRESS", "COMPLETED", "CONFIRMED"):
        raise HTTPException(status_code=400, detail="Cannot submit feedback for this booking")

    existing = db.query(RideFeedback).filter(RideFeedback.booking_id == booking.id).first()
    if existing:
        existing.rating = payload.rating
        existing.tags = payload.tags
        existing.comment = payload.comment
        fb = existing
    else:
        fb = RideFeedback(
            booking_id=booking.id,
            driver_id=booking.driver_id,
            vehicle_id=booking.vehicle_id,
            passenger_name=(payload.passenger_name or booking.passenger_name or "Passenger").strip(),
            rating=payload.rating,
            tags=payload.tags,
            comment=payload.comment,
        )
        db.add(fb)

    log_audit(
        db,
        action="RIDE_FEEDBACK_SUBMITTED",
        target_type="PREPAID_BOOKING",
        target_id=booking.booking_code,
        details={"rating": payload.rating, "tags": payload.tags},
        actor_role="CITIZEN",
    )
    db.commit()
    db.refresh(fb)
    return {
        "booking_code": booking.booking_code,
        "rating": fb.rating,
        "tags": fb.tags,
        "comment": fb.comment,
        "created_at": fb.created_at,
    }


@router.get("/fares/driver/feedback")
def get_driver_feedback(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("DRIVER", "OFFICER", "ADMIN")),
):
    """Returns average star rating and recent passenger reviews for Driver / Officer."""
    q = db.query(RideFeedback)
    if current_user.role == "DRIVER":
        drv = db.query(Driver).filter(Driver.user_id == current_user.id).first()
        if not drv:
            return {"avg_rating": 5.0, "total_reviews": 0, "reviews": []}
        q = q.filter(RideFeedback.driver_id == drv.id)

    rows = q.order_by(RideFeedback.created_at.desc()).limit(30).all()
    avg = round(sum(r.rating for r in rows) / len(rows), 2) if rows else 5.0
    return {
        "avg_rating": avg,
        "total_reviews": len(rows),
        "reviews": [
            {
                "booking_code": r.booking.booking_code if r.booking else "",
                "passenger_name": r.passenger_name,
                "rating": r.rating,
                "tags": r.tags,
                "comment": r.comment,
                "created_at": r.created_at,
            }
            for r in rows
        ],
    }


@router.post("/fares/booking/{booking_code}/verify-start")
def verify_otp_and_start_ride(
    booking_code: str,
    payload: TrackOtpVerifyRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("DRIVER", "OFFICER", "ADMIN")),
):
    """Driver verifies passenger's 4-digit Ride OTP to start the prepaid trip."""
    booking = (
        db.query(PrepaidBooking)
        .filter(PrepaidBooking.booking_code == booking_code.strip().upper())
        .first()
    )
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.status not in ("CONFIRMED", "IN_PROGRESS"):
        raise HTTPException(status_code=400, detail=f"Booking is {booking.status}, cannot start")
    if not booking.ride_otp or payload.ride_otp.strip() != booking.ride_otp:
        raise HTTPException(status_code=400, detail="Invalid passenger Ride OTP")

    if booking.status == "CONFIRMED":
        booking.status = "IN_PROGRESS"
        log_audit(
            db,
            action="PREPAID_RIDE_STARTED_OTP_VERIFIED",
            target_type="PREPAID_BOOKING",
            target_id=booking.booking_code,
            details={"vehicle_id": booking.vehicle_id},
            actor=current_user,
        )
        db.commit()
        db.refresh(booking)

    return _serialize_driver_booking_details(booking)


@router.get("/fares/trips")
def list_recent_trips(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    trips = db.query(PrepaidTrip).order_by(PrepaidTrip.created_at.desc()).limit(100).all()
    return [
        {
            "id": t.id,
            "receipt_code": t.receipt_code,
            "pickup": t.pickup,
            "destination": t.destination,
            "distance_km": t.distance_km,
            "is_night": t.is_night,
            "estimated_fare": t.estimated_fare,
            "vehicle_reg_number": t.vehicle.reg_number if t.vehicle else None,
            "created_at": t.created_at,
        }
        for t in trips
    ]
