import re
from datetime import date, datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


# ---- Auth & Users ----

class LoginRequest(BaseModel):
    email: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: "UserOut"


class UserCreate(BaseModel):
    name: str
    phone: str
    email: str
    password: str
    role: str = "DRIVER"
    badge_number: Optional[str] = None


class UserRoleUpdate(BaseModel):
    role: str
    badge_number: Optional[str] = None
    is_active: Optional[bool] = None


class UserOut(BaseModel):
    id: int
    name: str
    phone: str
    email: str
    role: str
    badge_number: Optional[str] = None
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ---- Driver & Vehicle Registration ----

class DriverRegisterRequest(BaseModel):
    name: str
    phone: str
    email: str
    password: str
    dl_number: str
    dl_expiry: date
    address: Optional[str] = None
    photo_url: Optional[str] = None
    # Optional initial vehicle in single onboarding flow
    vehicle_reg_number: Optional[str] = None
    vehicle_type: Optional[str] = "Three-Wheeler Auto (LPG/CNG)"
    rc_number: Optional[str] = None
    insurance_expiry: Optional[date] = None
    fitness_expiry: Optional[date] = None
    permit_expiry: Optional[date] = None


class VehicleCreateRequest(BaseModel):
    driver_id: Optional[int] = None
    reg_number: str
    vehicle_type: str = "Three-Wheeler Auto (LPG/CNG)"
    rc_number: str
    insurance_expiry: date
    fitness_expiry: date
    permit_expiry: date


class DocumentActionRequest(BaseModel):
    status: str  # APPROVED, REJECTED, RENEWAL_REQUESTED
    remarks: Optional[str] = None


class ApprovalActionRequest(BaseModel):
    status: str  # APPROVED, REJECTED, SUSPENDED
    remarks: Optional[str] = None


class DriverOut(BaseModel):
    id: int
    user_id: int
    reg_id: str
    photo_url: Optional[str] = None
    dl_number: str
    dl_expiry: date
    address: Optional[str] = None
    approval_status: str
    qr_token_id: str
    signed_qr_token: Optional[str] = None
    user_name: Optional[str] = None
    user_phone: Optional[str] = None
    user_email: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class VehicleOut(BaseModel):
    id: int
    driver_id: int
    reg_number: str
    vehicle_type: str
    rc_number: str
    insurance_expiry: date
    fitness_expiry: date
    permit_expiry: date
    approval_status: str
    qr_token_id: str
    signed_qr_token: Optional[str] = None
    driver_name: Optional[str] = None
    driver_reg_id: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DocumentOut(BaseModel):
    id: int
    entity_type: str
    entity_id: int
    doc_type: str
    file_url: str
    extracted_text: Optional[str] = None
    verified_by: Optional[int] = None
    status: str
    remarks: Optional[str] = None
    uploaded_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ---- Stands, Fare Rules & Prepaid Trips ----

class AutoStandCreate(BaseModel):
    name: str
    area: str
    lat: float
    lng: float
    capacity: int = 20
    status: str = "ACTIVE"


class AutoStandUpdate(BaseModel):
    name: Optional[str] = None
    area: Optional[str] = None
    lat: Optional[float] = None
    lng: Optional[float] = None
    capacity: Optional[int] = None
    status: Optional[str] = None


class AutoStandOut(BaseModel):
    id: int
    name: str
    area: str
    lat: float
    lng: float
    capacity: int
    status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class FareRuleUpdate(BaseModel):
    base_fare: float
    base_km: float
    per_km_rate: float
    night_multiplier: float = 1.5
    night_start_hour: int = 22
    night_end_hour: int = 5
    waiting_charge_per_15m: float = 10.0


class FareRuleOut(BaseModel):
    id: int
    base_fare: float
    base_km: float
    per_km_rate: float
    night_multiplier: float
    night_start_hour: int
    night_end_hour: int
    waiting_charge_per_15m: float
    updated_by: Optional[int] = None
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class FareCalculateRequest(BaseModel):
    stand_id: int
    destination: str
    distance_km: float = Field(..., gt=0, le=150)
    vehicle_reg_number: Optional[str] = None
    is_night: Optional[bool] = None
    waiting_minutes: int = Field(0, ge=0, le=240)
    generate_receipt: bool = True


class FareCalculateResponse(BaseModel):
    receipt_code: Optional[str] = None
    stand_name: str
    pickup: str
    destination: str
    distance_km: float
    is_night: bool
    waiting_minutes: int
    base_fare: float
    distance_fare: float
    waiting_fare: float
    night_surcharge: float
    estimated_fare: float
    vehicle_reg_number: Optional[str] = None
    created_at: datetime


# ---- Night Duty Permits ----

class NightPermitApplyRequest(BaseModel):
    vehicle_id: int
    valid_from: datetime
    valid_until: datetime
    operating_zone: str


class NightPermitActionRequest(BaseModel):
    status: str  # ACTIVE, REJECTED, SUSPENDED, CANCELLED
    remarks: Optional[str] = None
    valid_until: Optional[datetime] = None


class NightPermitOut(BaseModel):
    id: int
    permit_number: str
    driver_id: int
    vehicle_id: int
    valid_from: datetime
    valid_until: datetime
    operating_zone: str
    status: str
    effective_status: str
    signature_valid: bool
    qr_signature: str
    approved_by: Optional[int] = None
    remarks: Optional[str] = None
    driver_name: Optional[str] = None
    driver_reg_id: Optional[str] = None
    vehicle_reg_number: Optional[str] = None
    created_at: datetime


# ---- Dual-Mode QR Verification ----

class PublicVerificationOut(BaseModel):
    """STRICT ZERO-PII PUBLIC SCHEMA."""
    valid_qr: bool
    mode: str = "PUBLIC"
    status_badge: str  # VALID, EXPIRED, SUSPENDED, UNAUTHORISED, INVALID / TAMPERED QR
    message: str
    driver_name: Optional[str] = None
    driver_photo_url: Optional[str] = None
    driver_reg_id: Optional[str] = None
    vehicle_reg_number: Optional[str] = None
    vehicle_type: Optional[str] = None
    night_duty_authorized: bool = False
    night_duty_status: str = "NONE"
    operating_zone: Optional[str] = None
    trust_score: int = 100
    trust_badge: str = "GOLD_VERIFIED"


class PoliceVerificationOut(PublicVerificationOut):
    """EXTENDED AUTHENTICATED TRAFFIC POLICE SCHEMA."""
    mode: str = "POLICE"
    driver_id: Optional[int] = None
    vehicle_id: Optional[int] = None
    driver_phone: Optional[str] = None
    dl_number: Optional[str] = None
    dl_expiry: Optional[date] = None
    dl_expired: bool = False
    rc_number: Optional[str] = None
    insurance_expiry: Optional[date] = None
    insurance_expired: bool = False
    fitness_expiry: Optional[date] = None
    fitness_expired: bool = False
    permit_expiry: Optional[date] = None
    permit_expired: bool = False
    night_permit_number: Optional[str] = None
    night_permit_valid_until: Optional[datetime] = None
    past_violation_count: int = 0
    recent_complaint_count: int = 0
    recent_violations: List[Dict[str, Any]] = []
    pending_alerts_count: int = 0


# ---- Inspections & Violations ----

class InspectionCreateRequest(BaseModel):
    driver_id: int
    vehicle_id: int
    location_text: str
    lat: Optional[float] = 13.9299
    lng: Optional[float] = 75.5681
    permit_verified: bool = True
    docs_verified: bool = True
    remarks: Optional[str] = None
    evidence_photo_url: Optional[str] = None
    # Optional immediate violation recorded during inspection
    violation_type: Optional[str] = None
    severity: str = "MEDIUM"
    action_taken: Optional[str] = None  # WARNING, NOTICE, FINE, SUSPENSION
    fine_amount: float = 0.0


class ViolationCreateRequest(BaseModel):
    driver_id: int
    vehicle_id: int
    inspection_id: Optional[int] = None
    violation_type: str
    severity: str = "MEDIUM"
    action_taken: str = "NOTICE"
    fine_amount: float = 0.0


class AlertReviewRequest(BaseModel):
    status: str  # CONFIRMED, DISMISSED
    review_notes: Optional[str] = None
    # If confirmed and officer chooses enforcement action:
    action_taken: Optional[str] = None  # WARNING, NOTICE, FINE, SUSPENSION
    fine_amount: float = 0.0


# ---- Complaints / Public Grievance ----

class ComplaintCreateRequest(BaseModel):
    citizen_name: str
    citizen_phone: str
    vehicle_reg_number: Optional[str] = None
    trip_receipt_code: Optional[str] = None
    description: str
    evidence_url: Optional[str] = None
    incident_hour: Optional[int] = None


class ComplaintUpdateRequest(BaseModel):
    status: str  # OPEN, IN_PROGRESS, RESOLVED, CLOSED
    assigned_officer_id: Optional[int] = None
    resolution_notes: Optional[str] = None


class ComplaintPublicOut(BaseModel):
    ticket_number: str
    vehicle_reg_number: Optional[str] = None
    auto_category: str
    priority: str
    status: str
    resolution_notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime


# ---- Passenger Queue Management ----

class QueueJoinRequest(BaseModel):
    stand_id: int
    passenger_name: str
    passenger_phone: str
    destination: str
    distance_km: Optional[float] = Field(None, gt=0.2, le=10.0)
    drop_lat: Optional[float] = None
    drop_lng: Optional[float] = None
    passengers_count: int = Field(1, ge=1, le=4)
    is_priority_lane: bool = False
    priority_reason: Optional[str] = None


class QueueDispatchRequest(BaseModel):
    vehicle_reg_number: Optional[str] = None
    status: Optional[str] = None  # DISPATCHED, BOARDED, COMPLETED, CANCELLED


# ---- Passenger SOS Safety Guardian ----

class SOSTriggerRequest(BaseModel):
    citizen_name: str = "Passenger"
    citizen_phone: str
    vehicle_reg_number: Optional[str] = None
    trip_receipt_code: Optional[str] = None
    lat: float = 13.9299
    lng: float = 75.5681
    trigger_type: str = "PANIC_BUTTON"
    notes: Optional[str] = None


class SOSActionRequest(BaseModel):
    status: str  # OFFICER_RESPONDING, RESOLVED
    notes: Optional[str] = None


# ---- Groq AI Assistant ----

class AIChatMessage(BaseModel):
    role: str
    content: str


class AIChatRequest(BaseModel):
    message: str
    language: str = "en"  # "en" or "kn"
    history: List[AIChatMessage] = []


# ---- Live Auto Availability & Smart Route Recommendation ----

class DriverAvailabilityUpdate(BaseModel):
    availability_status: str  # AVAILABLE, BUSY_ON_TRIP, OFF_DUTY
    current_stand_id: Optional[int] = None
    current_lat: Optional[float] = None
    current_lng: Optional[float] = None
    location_label: Optional[str] = None
    vehicle_id: Optional[int] = None


class RouteRecommendRequest(BaseModel):
    origin_stand_id: Optional[int] = None
    origin_name: Optional[str] = None
    origin_lat: Optional[float] = None
    origin_lng: Optional[float] = None
    destination_name: str
    destination_lat: Optional[float] = None
    destination_lng: Optional[float] = None
    traffic_mode: str = "AUTO"  # AUTO, LOW, MODERATE, HEAVY


# ---- 5-Step Prepaid Fare Estimate -> ₹1 Govt Fee -> Receipt -> Ride Payment -> Booking ----

class FareEstimateRequest(BaseModel):
    stand_id: int
    destination: str
    distance_km: Optional[float] = Field(None, gt=0, le=10.0)
    drop_lat: Optional[float] = None
    drop_lng: Optional[float] = None
    is_night: Optional[bool] = None
    waiting_minutes: int = Field(0, ge=0, le=240)


class GovtFeeOrderRequest(BaseModel):
    estimate_code: str


class RazorpayVerifyGovtFeeRequest(BaseModel):
    estimate_code: str
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


class BookingOrderRequest(BaseModel):
    receipt_code: str


class RazorpayVerifyBookingRequest(BaseModel):
    receipt_code: str
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str
    passenger_name: Optional[str] = "Passenger"
    passenger_phone: Optional[str] = None
    guardian_phone: Optional[str] = None
    guardian_consent: bool = False
    simulate_no_driver: bool = False

    @field_validator("guardian_phone")
    @classmethod
    def validate_guardian_phone(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        cleaned = v.strip()
        if not re.fullmatch(r"[6-9]\d{9}", cleaned):
            raise ValueError("Parent/Guardian mobile number must be a valid 10-digit Indian number starting with 6-9")
        return cleaned

    @model_validator(mode="after")
    def validate_guardian_consent(self):
        if self.guardian_phone and not self.guardian_consent:
            raise ValueError("Guardian consent checkbox must be checked to share ride details")
        return self


class TrackOtpVerifyRequest(BaseModel):
    ride_otp: str = Field(..., min_length=4, max_length=10)


class CombinedBookingOrderRequest(BaseModel):
    estimate_code: str


class CombinedBookingVerifyRequest(BaseModel):
    estimate_code: str
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str
    passenger_name: Optional[str] = "Passenger"
    passenger_phone: Optional[str] = None
    drop_lat: Optional[float] = None
    drop_lng: Optional[float] = None
    guardian_phone: Optional[str] = None
    guardian_consent: bool = False

    @field_validator("guardian_phone")
    @classmethod
    def validate_combined_guardian_phone(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        cleaned = v.strip()
        if not re.fullmatch(r"[6-9]\d{9}", cleaned):
            raise ValueError("Parent/Guardian mobile number must be a valid 10-digit Indian number starting with 6-9")
        return cleaned

    @model_validator(mode="after")
    def validate_combined_guardian_consent(self):
        if self.guardian_phone and not self.guardian_consent:
            raise ValueError("Guardian consent checkbox must be checked to share ride details")
        return self


class DriverOtpLookupRequest(BaseModel):
    ride_otp: str = Field(..., min_length=4, max_length=10)
    booking_code: Optional[str] = None


class BookingLifecycleRequest(BaseModel):
    action: str  # COMPLETE, CANCEL


class RideFeedbackCreate(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    tags: Optional[str] = None
    comment: Optional[str] = None
    passenger_name: Optional[str] = None
