from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship
from app.database import Base


def utcnow() -> datetime:
    """Return naive UTC datetime for clean SQLite & PostgreSQL compatibility."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    phone = Column(String(20), nullable=False, index=True)
    email = Column(String(150), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, default="DRIVER")  # ADMIN, OFFICER, DRIVER
    badge_number = Column(String(50), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)

    driver_profile = relationship("Driver", back_populates="user", uselist=False)


class Driver(Base):
    __tablename__ = "drivers"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), unique=True, nullable=False)
    reg_id = Column(String(40), unique=True, nullable=False, index=True)  # e.g., SMG-DRV-1001
    photo_url = Column(String(500), nullable=True)
    dl_number = Column(String(50), nullable=False, index=True)
    dl_expiry = Column(Date, nullable=False)
    address = Column(String(300), nullable=True)
    approval_status = Column(
        String(20), nullable=False, default="PENDING"
    )  # PENDING, APPROVED, SUSPENDED, REJECTED
    qr_token_id = Column(String(64), unique=True, nullable=False, index=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)

    user = relationship("User", back_populates="driver_profile")
    vehicles = relationship("Vehicle", back_populates="driver")
    night_permits = relationship("NightDutyPermit", back_populates="driver")
    inspections = relationship("Inspection", back_populates="driver")
    violations = relationship("Violation", back_populates="driver")


class Vehicle(Base):
    __tablename__ = "vehicles"

    id = Column(Integer, primary_key=True, index=True)
    driver_id = Column(Integer, ForeignKey("drivers.id"), nullable=False)
    reg_number = Column(String(30), unique=True, nullable=False, index=True)  # e.g., KA-14-A-4821
    vehicle_type = Column(String(50), nullable=False, default="Three-Wheeler Auto (LPG/CNG)")
    rc_number = Column(String(60), nullable=False)
    insurance_expiry = Column(Date, nullable=False)
    fitness_expiry = Column(Date, nullable=False)
    permit_expiry = Column(Date, nullable=False)
    approval_status = Column(
        String(20), nullable=False, default="PENDING"
    )  # PENDING, APPROVED, SUSPENDED, REJECTED
    qr_token_id = Column(String(64), unique=True, nullable=False, index=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)

    driver = relationship("Driver", back_populates="vehicles")
    night_permits = relationship("NightDutyPermit", back_populates="vehicle")
    inspections = relationship("Inspection", back_populates="vehicle")
    violations = relationship("Violation", back_populates="vehicle")
    prepaid_trips = relationship("PrepaidTrip", back_populates="vehicle")


class Document(Base):
    __tablename__ = "documents"

    id = Column(Integer, primary_key=True, index=True)
    entity_type = Column(String(20), nullable=False)  # DRIVER, VEHICLE
    entity_id = Column(Integer, nullable=False, index=True)
    doc_type = Column(
        String(30), nullable=False
    )  # DL, RC, INSURANCE, FITNESS, PERMIT
    file_url = Column(String(500), nullable=False)
    extracted_text = Column(Text, nullable=True)
    verified_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    status = Column(
        String(25), nullable=False, default="PENDING"
    )  # PENDING, APPROVED, REJECTED, RENEWAL_REQUESTED
    remarks = Column(String(300), nullable=True)
    uploaded_at = Column(DateTime, default=utcnow, nullable=False)


class AutoStand(Base):
    __tablename__ = "auto_stands"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(150), unique=True, nullable=False)
    area = Column(String(120), nullable=False)
    lat = Column(Float, nullable=False)
    lng = Column(Float, nullable=False)
    capacity = Column(Integer, nullable=False, default=20)
    status = Column(
        String(20), nullable=False, default="ACTIVE"
    )  # ACTIVE, INACTIVE, MAINTENANCE
    created_at = Column(DateTime, default=utcnow, nullable=False)


class FareRule(Base):
    __tablename__ = "fare_rules"

    id = Column(Integer, primary_key=True, index=True)
    base_fare = Column(Float, nullable=False, default=40.0)
    base_km = Column(Float, nullable=False, default=1.5)
    per_km_rate = Column(Float, nullable=False, default=15.0)
    night_multiplier = Column(Float, nullable=False, default=1.5)
    night_start_hour = Column(Integer, nullable=False, default=22)
    night_end_hour = Column(Integer, nullable=False, default=5)
    waiting_charge_per_15m = Column(Float, nullable=False, default=10.0)
    updated_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    updated_at = Column(DateTime, default=utcnow, nullable=False)


class PrepaidTrip(Base):
    __tablename__ = "prepaid_trips"

    id = Column(Integer, primary_key=True, index=True)
    receipt_code = Column(String(40), unique=True, nullable=False, index=True)
    stand_id = Column(Integer, ForeignKey("auto_stands.id"), nullable=False)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=True)
    pickup = Column(String(150), nullable=False)
    destination = Column(String(150), nullable=False)
    distance_km = Column(Float, nullable=False)
    is_night = Column(Boolean, nullable=False, default=False)
    waiting_minutes = Column(Integer, nullable=False, default=0)
    estimated_fare = Column(Float, nullable=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)

    stand = relationship("AutoStand")
    vehicle = relationship("Vehicle", back_populates="prepaid_trips")


class NightDutyPermit(Base):
    __tablename__ = "night_duty_permits"

    id = Column(Integer, primary_key=True, index=True)
    permit_number = Column(
        String(40), unique=True, nullable=False, index=True
    )  # e.g., SMG-NDP-2026-001
    driver_id = Column(Integer, ForeignKey("drivers.id"), nullable=False)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=False)
    valid_from = Column(DateTime, nullable=False)
    valid_until = Column(DateTime, nullable=False)
    operating_zone = Column(String(150), nullable=False)
    status = Column(
        String(20), nullable=False, default="PENDING"
    )  # PENDING, ACTIVE, EXPIRED, SUSPENDED, CANCELLED, REJECTED
    qr_signature = Column(String(128), nullable=False)
    approved_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    remarks = Column(String(300), nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)

    driver = relationship("Driver", back_populates="night_permits")
    vehicle = relationship("Vehicle", back_populates="night_permits")


class Inspection(Base):
    __tablename__ = "inspections"

    id = Column(Integer, primary_key=True, index=True)
    officer_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    driver_id = Column(Integer, ForeignKey("drivers.id"), nullable=False)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=False)
    location_text = Column(String(200), nullable=False)
    lat = Column(Float, nullable=True)
    lng = Column(Float, nullable=True)
    permit_verified = Column(Boolean, nullable=False, default=True)
    docs_verified = Column(Boolean, nullable=False, default=True)
    remarks = Column(Text, nullable=True)
    evidence_photo_url = Column(String(500), nullable=True)
    inspected_at = Column(DateTime, default=utcnow, nullable=False)

    officer = relationship("User")
    driver = relationship("Driver", back_populates="inspections")
    vehicle = relationship("Vehicle", back_populates="inspections")
    violations = relationship("Violation", back_populates="inspection")


class Violation(Base):
    __tablename__ = "violations"

    id = Column(Integer, primary_key=True, index=True)
    inspection_id = Column(Integer, ForeignKey("inspections.id"), nullable=True)
    driver_id = Column(Integer, ForeignKey("drivers.id"), nullable=False)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=False)
    violation_type = Column(String(100), nullable=False)
    severity = Column(String(20), nullable=False, default="MEDIUM")  # LOW, MEDIUM, HIGH
    action_taken = Column(
        String(30), nullable=False, default="WARNING"
    )  # WARNING, NOTICE, FINE, SUSPENSION
    fine_amount = Column(Float, nullable=False, default=0.0)
    verified_by_officer = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)

    inspection = relationship("Inspection", back_populates="violations")
    driver = relationship("Driver", back_populates="violations")
    vehicle = relationship("Vehicle", back_populates="violations")


class Complaint(Base):
    __tablename__ = "complaints"

    id = Column(Integer, primary_key=True, index=True)
    ticket_number = Column(String(40), unique=True, nullable=False, index=True)
    citizen_name = Column(String(120), nullable=False)
    citizen_phone = Column(String(20), nullable=False)
    vehicle_reg_number = Column(String(30), nullable=True, index=True)
    trip_receipt_code = Column(String(40), nullable=True)
    description = Column(Text, nullable=False)
    auto_category = Column(String(60), nullable=False)
    priority = Column(String(20), nullable=False, default="MEDIUM")  # LOW, MEDIUM, HIGH
    evidence_url = Column(String(500), nullable=True)
    status = Column(
        String(25), nullable=False, default="OPEN"
    )  # OPEN, IN_PROGRESS, RESOLVED, CLOSED
    assigned_officer_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    resolution_notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)


class AuditLog(Base):
    """Append-only immutable audit trail."""

    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    actor_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    actor_role = Column(String(30), nullable=False, default="PUBLIC")
    action = Column(String(100), nullable=False, index=True)
    target_type = Column(String(50), nullable=False)
    target_id = Column(String(60), nullable=False)
    details_json = Column(Text, nullable=True)
    timestamp = Column(DateTime, default=utcnow, nullable=False, index=True)


class IntelligenceAlert(Base):
    """Human-in-the-Loop automated compliance flags requiring Officer review."""

    __tablename__ = "intelligence_alerts"

    id = Column(Integer, primary_key=True, index=True)
    alert_type = Column(
        String(50), nullable=False
    )  # REPEAT_OFFENDER, EXPIRING_PERMIT, EXPIRING_DOCUMENT
    driver_id = Column(Integer, ForeignKey("drivers.id"), nullable=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=True)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=False)
    severity = Column(String(20), nullable=False, default="HIGH")
    status = Column(
        String(25), nullable=False, default="PENDING_REVIEW"
    )  # PENDING_REVIEW, CONFIRMED, DISMISSED
    reviewed_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    review_notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)
    reviewed_at = Column(DateTime, nullable=True)


class Notification(Base):
    """In-app notifications + simulated SMS/WhatsApp webhook dispatch log."""

    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    recipient_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    channel = Column(String(20), nullable=False, default="IN_APP")  # IN_APP, SMS, WHATSAPP
    recipient_phone = Column(String(20), nullable=True)
    title = Column(String(160), nullable=False)
    message = Column(Text, nullable=False)
    is_read = Column(Boolean, default=False, nullable=False)
    webhook_status = Column(String(40), nullable=False, default="DELIVERED_SIMULATED")
    created_at = Column(DateTime, default=utcnow, nullable=False)


class StandQueueToken(Base):
    """Passenger-facing virtual queue & smart dispatch at prepaid auto stands."""

    __tablename__ = "stand_queue_tokens"

    id = Column(Integer, primary_key=True, index=True)
    token_code = Column(String(30), unique=True, nullable=False, index=True)  # e.g., Q-RLY-001
    stand_id = Column(Integer, ForeignKey("auto_stands.id"), nullable=False)
    passenger_name = Column(String(120), nullable=False)
    passenger_phone = Column(String(20), nullable=False)
    destination = Column(String(150), nullable=False)
    distance_km = Column(Float, nullable=False, default=3.0)
    passengers_count = Column(Integer, nullable=False, default=1)
    is_priority_lane = Column(Boolean, nullable=False, default=False)  # Women/Elderly/Medical
    priority_reason = Column(String(80), nullable=True)
    assigned_vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=True)
    estimated_fare = Column(Float, nullable=False, default=52.5)
    estimated_wait_mins = Column(Integer, nullable=False, default=4)
    status = Column(
        String(25), nullable=False, default="WAITING"
    )  # WAITING, DISPATCHED, BOARDED, COMPLETED, CANCELLED
    created_at = Column(DateTime, default=utcnow, nullable=False)
    boarded_at = Column(DateTime, nullable=True)

    stand = relationship("AutoStand")
    assigned_vehicle = relationship("Vehicle")


class SOSAlert(Base):
    """One-Tap Passenger SOS & Night Safety Guardian Emergency Alerts."""

    __tablename__ = "sos_alerts"

    id = Column(Integer, primary_key=True, index=True)
    alert_code = Column(String(30), unique=True, nullable=False, index=True)  # SOS-SMG-001
    citizen_name = Column(String(120), nullable=False)
    citizen_phone = Column(String(20), nullable=False)
    vehicle_reg_number = Column(String(30), nullable=True)
    trip_receipt_code = Column(String(40), nullable=True)
    lat = Column(Float, nullable=False, default=13.9299)
    lng = Column(Float, nullable=False, default=75.5681)
    trigger_type = Column(String(40), nullable=False, default="PANIC_BUTTON")
    notes = Column(Text, nullable=True)
    status = Column(
        String(30), nullable=False, default="ACTIVE_EMERGENCY"
    )  # ACTIVE_EMERGENCY, OFFICER_RESPONDING, RESOLVED
    responding_officer_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)
    resolved_at = Column(DateTime, nullable=True)


class VehicleLiveStatus(Base):
    """Real-time availability and GPS location tracking for registered KA-14 autos."""

    __tablename__ = "vehicle_live_status"

    id = Column(Integer, primary_key=True, index=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), unique=True, nullable=False)
    availability_status = Column(
        String(25), nullable=False, default="AVAILABLE"
    )  # AVAILABLE, BUSY_ON_TRIP, OFF_DUTY
    current_stand_id = Column(Integer, ForeignKey("auto_stands.id"), nullable=True)
    current_lat = Column(Float, nullable=False, default=13.9299)
    current_lng = Column(Float, nullable=False, default=75.5681)
    location_label = Column(String(150), nullable=False, default="Shivamogga Central")
    updated_at = Column(DateTime, default=utcnow, nullable=False)

    vehicle = relationship("Vehicle")
    stand = relationship("AutoStand")


class FareEstimate(Base):
    """Step 1: Unpaid fare estimate before ₹1 government fee payment."""

    __tablename__ = "fare_estimates"

    id = Column(Integer, primary_key=True, index=True)
    estimate_code = Column(String(40), unique=True, nullable=False, index=True)
    stand_id = Column(Integer, ForeignKey("auto_stands.id"), nullable=False)
    pickup = Column(String(150), nullable=False)
    destination = Column(String(150), nullable=False)
    distance_km = Column(Float, nullable=False)
    is_night = Column(Boolean, nullable=False, default=False)
    waiting_minutes = Column(Integer, nullable=False, default=0)
    base_fare = Column(Float, nullable=False)
    distance_fare = Column(Float, nullable=False)
    waiting_fare = Column(Float, nullable=False)
    night_surcharge = Column(Float, nullable=False)
    estimated_fare = Column(Float, nullable=False)
    govt_fee_inr = Column(Float, nullable=False, default=1.0)
    govt_order_id = Column(String(80), nullable=True)
    govt_payment_status = Column(String(20), nullable=False, default="PENDING")  # PENDING, PAID
    created_at = Column(DateTime, default=utcnow, nullable=False)

    stand = relationship("AutoStand")


class OfficialFareReceipt(Base):
    """Step 3: Official receipt issued ONLY after verified ₹1 online government fee payment."""

    __tablename__ = "official_fare_receipts"

    id = Column(Integer, primary_key=True, index=True)
    receipt_code = Column(String(40), unique=True, nullable=False, index=True)
    estimate_id = Column(Integer, ForeignKey("fare_estimates.id"), unique=True, nullable=False)
    stand_id = Column(Integer, ForeignKey("auto_stands.id"), nullable=False)
    pickup = Column(String(150), nullable=False)
    destination = Column(String(150), nullable=False)
    distance_km = Column(Float, nullable=False)
    is_night = Column(Boolean, nullable=False, default=False)
    official_fare = Column(Float, nullable=False)
    govt_fee_paid = Column(Float, nullable=False, default=1.0)
    govt_fee_label = Column(String(30), nullable=False, default="₹1 PAID")
    govt_order_id = Column(String(80), nullable=False)
    govt_transaction_id = Column(String(80), nullable=False)
    govt_signature = Column(String(128), nullable=False)
    ride_order_id = Column(String(80), nullable=True)
    booking_used = Column(Boolean, nullable=False, default=False)
    expires_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)

    estimate = relationship("FareEstimate")
    stand = relationship("AutoStand")


class PrepaidBooking(Base):
    """Step 5: Driver assignment & OTP generated ONLY after verified online ride-fare payment."""

    __tablename__ = "prepaid_bookings"

    id = Column(Integer, primary_key=True, index=True)
    booking_code = Column(String(40), unique=True, nullable=False, index=True)
    receipt_id = Column(Integer, ForeignKey("official_fare_receipts.id"), unique=True, nullable=False)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=True)
    driver_id = Column(Integer, ForeignKey("drivers.id"), nullable=True)
    passenger_name = Column(String(120), nullable=True)
    passenger_phone = Column(String(20), nullable=True)
    ride_fare_amount = Column(Float, nullable=False)
    ride_order_id = Column(String(80), nullable=False)
    ride_transaction_id = Column(String(80), nullable=False)
    ride_payment_status = Column(String(20), nullable=False, default="PAID")  # PAID, REFUNDED
    refund_id = Column(String(80), nullable=True)
    ride_otp = Column(String(10), nullable=True)
    status = Column(String(30), nullable=False, default="CONFIRMED")  # CONFIRMED, NO_DRIVER_REFUNDED
    created_at = Column(DateTime, default=utcnow, nullable=False)

    receipt = relationship("OfficialFareReceipt")
    vehicle = relationship("Vehicle")
    driver = relationship("Driver")


class RideGuardianTrack(Base):
    """Public guardian live-tracking token for a confirmed prepaid ride."""

    __tablename__ = "ride_guardian_tracks"

    id = Column(Integer, primary_key=True, index=True)
    booking_id = Column(Integer, ForeignKey("prepaid_bookings.id"), unique=True, nullable=False)
    tracking_token = Column(String(96), unique=True, nullable=False, index=True)
    guardian_phone = Column(String(15), nullable=False)  # 10-digit Indian number
    guardian_consent = Column(Boolean, nullable=False, default=True)
    otp_verified_at = Column(DateTime, nullable=True)
    tracking_stopped_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)

    booking = relationship("PrepaidBooking")


class BookingLiveRoute(Base):
    """Stores resolved pickup/drop GPS coordinates & OTP verification timestamp for live Uber/Ola style tracking."""

    __tablename__ = "booking_live_routes"

    id = Column(Integer, primary_key=True, index=True)
    estimate_code = Column(String(40), nullable=True, index=True)
    booking_id = Column(Integer, ForeignKey("prepaid_bookings.id"), unique=True, nullable=True)
    pickup_lat = Column(Float, nullable=False)
    pickup_lng = Column(Float, nullable=False)
    drop_lat = Column(Float, nullable=False)
    drop_lng = Column(Float, nullable=False)
    otp_verified_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)

    booking = relationship("PrepaidBooking")


class RideFeedback(Base):
    """Passenger star rating & feedback after prepaid auto ride."""

    __tablename__ = "ride_feedbacks"

    id = Column(Integer, primary_key=True, index=True)
    booking_id = Column(Integer, ForeignKey("prepaid_bookings.id"), unique=True, nullable=False)
    driver_id = Column(Integer, ForeignKey("drivers.id"), nullable=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=True)
    passenger_name = Column(String(120), nullable=False, default="Passenger")
    rating = Column(Integer, nullable=False)  # 1 to 5
    tags = Column(String(200), nullable=True)
    comment = Column(Text, nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)

    booking = relationship("PrepaidBooking")
    driver = relationship("Driver")
    vehicle = relationship("Vehicle")
