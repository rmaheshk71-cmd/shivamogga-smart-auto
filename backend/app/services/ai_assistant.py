import re
from typing import Any, Dict, List, Optional
import httpx
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import (
    AutoStand,
    Complaint,
    IntelligenceAlert,
    SOSAlert,
    StandQueueToken,
    User,
    VehicleLiveStatus,
)
from app.services.fare_engine import compute_fare, get_active_fare_rule, is_night_time

GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions"


def _build_live_context(db: Session, user: Optional[User]) -> str:
    rule = get_active_fare_rule(db)
    night_now = is_night_time(rule)
    stands = db.query(AutoStand).all()

    stand_lines = []
    for s in stands:
        wait_cnt = (
            db.query(StandQueueToken)
            .filter(StandQueueToken.stand_id == s.id, StandQueueToken.status == "WAITING")
            .count()
        )
        avail_cnt = (
            db.query(VehicleLiveStatus)
            .filter(
                VehicleLiveStatus.current_stand_id == s.id,
                VehicleLiveStatus.availability_status == "AVAILABLE",
            )
            .count()
        )
        est_mins = max(2, wait_cnt * 3) if s.status == "ACTIVE" else 0
        stand_lines.append(
            f"- {s.name} ({s.area}): status={s.status}, available_autos={avail_cnt}, capacity={s.capacity}, waiting_passengers={wait_cnt}, est_wait={est_mins} min"
        )

    lines = [
        "LIVE SHIVAMOGGA SMART AUTO SYSTEM DATA:",
        f"- Service Area Limit: Prepaid Auto-Rickshaw service operates strictly within 10 km radius from the pickup stand (max 10.0 km per trip).",
        f"- Approved Fare Rule: Base ₹{rule.base_fare} for first {rule.base_km} km, then ₹{rule.per_km_rate}/km. Waiting: ₹{rule.waiting_charge_per_15m}/15 min. Night surcharge: {rule.night_multiplier}x ({rule.night_start_hour}:00 to {rule.night_end_hour}:00). Night tariff active now: {night_now}.",
        "- Prepaid Stands, Live Available Autos & Queue Wait Times:",
        *stand_lines,
        "- Booking & Safety Flows: 1) Live Auto Radar (/availability) shows nearby available autos without booking. 2) Strict 5-step Staff-Escrow Booking (/fare-calculator, max 10 km): Estimate -> Pay ₹1 starting fee to Prepaid Staff -> 15-min Official Receipt -> Pay ride fare directly to Prepaid Staff (₹0 paid to rickshaw driver) -> Live Driver + QR + 4-digit OTP (staff settles verified driver after OTP ride completion). 3) Optional WhatsApp Guardian Live Tracking (/track/<token>, OTP-gated). 4) Virtual Stand Queue + Priority Safety Lane (/queue). 5) Zero-PII QR Verification (/verify) & One-Tap SOS.",
    ]

    if user and user.role in ("OFFICER", "ADMIN"):
        open_complaints = db.query(Complaint).filter(Complaint.status.in_(["OPEN", "IN_PROGRESS"])).count()
        pending_ai = db.query(IntelligenceAlert).filter(IntelligenceAlert.status == "PENDING_REVIEW").count()
        active_sos = db.query(SOSAlert).filter(SOSAlert.status != "RESOLVED").count()
        lines.append(
            f"- OFFICER BRIEFING ({user.role} {user.name}): active_sos_alerts={active_sos}, pending_human_in_loop_alerts={pending_ai}, open_grievances={open_complaints}."
        )
    elif user and user.role == "DRIVER":
        lines.append(
            f"- DRIVER CONTEXT: Logged in as {user.name}. Can toggle live availability, verify passenger Ride OTPs, view Fastest/Shortest/Alternative traffic routes (/driver/routes), and apply for Night-Duty Permits."
        )

    return "\n".join(lines)


def _smart_local_fallback(message: str, language: str, db: Session) -> str:
    """Comprehensive intent-aware local responder using live DB data if Groq is unreachable."""
    rule = get_active_fare_rule(db)
    lower = (message or "").lower()
    km_match = re.search(r"(\d+(?:\.\d+)?)\s*(?:km|kms|kilometer|ಕಿ\.?ಮೀ)", lower)
    km = float(km_match.group(1)) if km_match else 4.0
    is_night = any(w in lower for w in ("night", "ರಾತ್ರಿ", "10 pm", "11 pm", "midnight"))

    if km > 10.0 or any(w in lower for w in ("limit", "max", "radius", "range", "10 km", "10km", "outstation", "ಮಿತಿ", "ದೂರ")):
        if km > 10.0:
            if language == "kn":
                return (
                    f"ಕ್ಷಮಿಸಿ, ಶಿವಮೊಗ್ಗ ಪ್ರಿಪೇಯ್ಡ್ ಆಟೋ ಸೇವೆ ಪಿಕಪ್ ನಿಲ್ದಾಣದಿಂದ ಗರಿಷ್ಠ 10 ಕಿ.ಮೀ ವ್ಯಾಪ್ತಿಗೆ ಮಾತ್ರ ಸೀಮಿತವಾಗಿದೆ ({km} ಕಿ.ಮೀ ಅನುಮತಿ ಇಲ್ಲ). "
                    f"10 ಕಿ.ಮೀ ಒಳಗಿನ ಸ್ಥಳವನ್ನು ಆಯ್ಕೆ ಮಾಡಿ."
                )
            return (
                f"Prepaid auto-rickshaw service is strictly limited to a 10 km radius from the pickup stand ({km} km exceeds the 10 km limit). "
                "Please choose a drop location within 10 km."
            )
        if any(w in lower for w in ("limit", "max", "radius", "range", "10 km", "10km", "outstation", "ಮಿತಿ")):
            if language == "kn":
                return "ಶಿವಮೊಗ್ಗ ಪ್ರಿಪೇಯ್ಡ್ ಆಟೋ-ರಿಕ್ಷಾ ಸೇವೆ ಪಿಕಪ್ ನಿಲ್ದಾಣದಿಂದ ಗರಿಷ್ಠ 10 ಕಿ.ಮೀ ವ್ಯಾಪ್ತಿಯೊಳಗೆ ಮಾತ್ರ ಲಭ್ಯವಿದೆ."
            return "Every Shivamogga prepaid auto-rickshaw ride is capped at a 10 km service radius from the starting stand."

    calc = compute_fare(rule, distance_km=min(10.0, km), is_night=is_night)

    if any(w in lower for w in ("fare", "price", "cost", "rate", "rupee", "rs", "calculate", "ದರ", "ಎಷ್ಟು", "ಬಾಡಿಗೆ")):
        if language == "kn":
            return (
                f"ಶಿವಮೊಗ್ಗ ಅಧಿಕೃತ ದರ (ಗರಿಷ್ಠ 10 ಕಿ.ಮೀ): ಮೊದಲ {rule.base_km} ಕಿ.ಮೀ ಗೆ ₹{rule.base_fare}, ನಂತರ ₹{rule.per_km_rate}/ಕಿ.ಮೀ. "
                f"{km} ಕಿ.ಮೀ ({'ರಾತ್ರಿ 1.5x' if is_night else 'ಹಗಲು'}) ಅಂದಾಜು ದರ: ₹{calc['estimated_fare']}."
            )
        return (
            f"Official Shivamogga Tariff (max 10 km): Base ₹{rule.base_fare} (first {rule.base_km} km) + ₹{rule.per_km_rate}/km. "
            f"For {km} km ({'Night 1.5x' if is_night else 'Day'}), estimated fare is ₹{calc['estimated_fare']}."
        )

    if any(w in lower for w in ("book", "receipt", "razorpay", "otp", "pay", "1 rupee", "₹1", "staff", "ಬುಕ್", "ಪಾವತಿ", "ರಸೀದಿ")):
        if language == "kn":
            return (
                "ಸ್ಟಾಫ್-ಎಸ್ಕ್ರೋ 5-ಹಂತದ ಬುಕಿಂಗ್: 1) ನಿಲ್ದಾಣ ಮತ್ತು ಡ್ರಾಪ್ ಆಯ್ಕೆ (ಗರಿಷ್ಠ 10 ಕಿ.ಮೀ), 2) ₹1 ಆರಂಭಿಕ ಶುಲ್ಕವನ್ನು ಪ್ರಿಪೇಯ್ಡ್ ಸಿಬ್ಬಂದಿಗೆ (Staff) ಪಾವತಿಸಿ, "
                "3) ಅಧಿಕೃತ ರಸೀದಿ ಪಡೆಯಿರಿ, 4) ಆಟೋ ಬಾಡಿಗೆಯನ್ನೂ ನೇರವಾಗಿ ಸಿಬ್ಬಂದಿಗೇ ಪಾವತಿಸಿ (ಚಾಲಕರಿಗೆ ₹0 ಪಾವತಿ), 5) ಲೈವ್ ಆಟೋ, QR ಮತ್ತು 4-ಅಂಕಿಯ OTP ಪಡೆಯಿರಿ."
            )
        return (
            "Staff-Escrow Booking (₹0 paid to driver): 1) Pick stand & drop (max 10 km), 2) Pay ₹1 starting fee to Prepaid Staff online, "
            "3) Get 15-min Official Staff Receipt, 4) Pay ride fare directly to Prepaid Staff (never pay the driver), 5) Get Driver Auto + QR + 4-digit OTP."
        )

    if any(w in lower for w in ("guardian", "whatsapp", "track", "parent", "family", "ಟ್ರ್ಯಾಕ್", "ಪೋಷಕ")):
        return (
            "You can add an optional 10-digit Guardian mobile number with consent before booking. After confirmation, tap 'Share with Guardian on WhatsApp' "
            "to send a tracking link where your guardian unlocks live GPS location using your 4-digit Ride OTP."
        )

    if any(w in lower for w in ("permit", "night", "qr", "verify", "sos", "police", "emergency", "ಪರ್ಮಿಟ್", "ತುರ್ತು", "ಪೊಲೀಸ್")):
        if language == "kn":
            return (
                "ಸುರಕ್ಷತೆ: QR ಸ್ಕ್ಯಾನ್ ಮಾಡಿ ಚಾಲಕರ ಅಧಿಕೃತ ಸ್ಥಿತಿ ಮತ್ತು ರಾತ್ರಿ ಪರ್ಮಿಟ್ (10 PM–5 AM) ಪರಿಶೀಲಿಸಿ. ತುರ್ತು ಸಂದರ್ಭದಲ್ಲಿ SOS ಬಟನ್ ಒತ್ತಿ ಶಿವಮೊಗ್ಗ ಪೊಲೀಸರಿಗೆ ತಕ್ಷಣ ಮಾಹಿತಿ ನೀಡಿ."
            )
        return (
            "Safety Tools: Use QR Verification (/verify) before boarding to check driver compliance and Night-Duty Permit (10 PM–5 AM) without exposing PII, "
            "or press SOS Emergency for instant live police dispatch."
        )

    stands = db.query(AutoStand).filter(AutoStand.status == "ACTIVE").all()
    if any(w in lower for w in ("stand", "queue", "wait", "available", "auto", "ನಿಲ್ದಾಣ", "ಕಾಯುವ", "ಲಭ್ಯ")):
        parts = []
        for s in stands[:5]:
            avail = (
                db.query(VehicleLiveStatus)
                .filter(VehicleLiveStatus.current_stand_id == s.id, VehicleLiveStatus.availability_status == "AVAILABLE")
                .count()
            )
            parts.append(f"{s.name}: {avail} autos")
        joined = ", ".join(parts)
        if language == "kn":
            return f"ಸಕ್ರಿಯ ನಿಲ್ದಾಣಗಳಲ್ಲಿ ಲಭ್ಯವಿರುವ ಆಟೋಗಳು — {joined}. ಹೆಚ್ಚಿನ ಮಾಹಿತಿಗಾಗಿ 'ಲೈವ್ ಆಟೋ ನಕ್ಷೆ' ನೋಡಿ."
        return f"Live available autos at active stands — {joined}. Open Live Auto Radar (/availability) to view all stands."

    if language == "kn":
        return (
            f"ನಮಸ್ಕಾರ! ಶಿವಮೊಗ್ಗ ಸ್ಮಾರ್ಟ್ ಆಟೋ (ಗರಿಷ್ಠ 10 ಕಿ.ಮೀ ಸೇವೆ): ಮೂಲ ದರ ಮೊದಲ {rule.base_km} ಕಿ.ಮೀ ಗೆ ₹{rule.base_fare} "
            f"(ರಾತ್ರಿ {rule.night_multiplier}x). ದರ, ಲಭ್ಯವಿರುವ ಆಟೋ, ಬುಕಿಂಗ್ ಅಥವಾ ಸುರಕ್ಷತೆ ಬಗ್ಗೆ ಕೇಳಿ."
        )
    return (
        f"Shivamogga Smart Auto (Max 10 km radius): Base fare ₹{rule.base_fare} ({rule.base_km} km) + ₹{rule.per_km_rate}/km "
        f"({rule.night_multiplier}x night). Ask me about exact fares, live available autos, 5-step booking, guardian tracking, or SOS!"
    )


async def chat_with_groq(
    *,
    db: Session,
    message: str,
    language: str = "en",
    history: Optional[List[Dict[str, str]]] = None,
    user: Optional[User] = None,
) -> Dict[str, Any]:
    settings = get_settings()
    live_ctx = _build_live_context(db, user)
    lang_instruction = (
        "Respond clearly in natural Kannada (ಕನ್ನಡ script) unless the user explicitly asks in English."
        if language == "kn"
        else "Respond concisely in English (or Kannada if the user writes in Kannada script)."
    )

    system_prompt = (
        "You are 'Namma Shivamogga AI Sahayaka', the official digital voice & chat assistant for Shivamogga Traffic Police's "
        "Prepaid Auto-Rickshaw System (KA-14). Be accurate, helpful, safety-focused, and concise (under 120 words, plain text without heavy markdown so it reads naturally aloud via voice). "
        "Always quote exact numbers from the live system data below. Never invent fake driver phone numbers or PII.\n\n"
        f"{lang_instruction}\n\n{live_ctx}"
    )

    api_key = (settings.GROQ_API_KEY or "").strip()
    if not api_key:
        return {
            "reply": _smart_local_fallback(message, language, db),
            "provider": "deterministic-fallback",
            "model": "local",
            "error_detail": "GROQ_API_KEY missing in settings",
        }

    msgs: List[Dict[str, str]] = [{"role": "system", "content": system_prompt}]
    for h in (history or [])[-6:]:
        if h.get("role") in ("user", "assistant") and h.get("content"):
            msgs.append({"role": h["role"], "content": h["content"][:800]})
    msgs.append({"role": "user", "content": message[:1000]})

    candidate_models = []
    for m in (settings.GROQ_MODEL, "llama-3.3-70b-versatile", "llama-3.1-8b-instant", "gemma2-9b-it"):
        if m and m not in candidate_models:
            candidate_models.append(m)

    last_error = ""
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) ShivamoggaSmartAuto/1.0",
    }

    async with httpx.AsyncClient(timeout=20.0, follow_redirects=True) as client:
        for model_name in candidate_models:
            try:
                resp = await client.post(
                    GROQ_ENDPOINT,
                    headers=headers,
                    json={
                        "model": model_name,
                        "messages": msgs,
                        "temperature": 0.3,
                        "max_tokens": 320,
                    },
                )
                if resp.status_code == 200:
                    data = resp.json()
                    reply = data["choices"][0]["message"]["content"].strip()
                    return {
                        "reply": reply,
                        "provider": "groq",
                        "model": data.get("model", model_name),
                    }
                last_error = f"HTTP {resp.status_code}: {resp.text[:200]}"
            except Exception as exc:
                last_error = str(exc)

    return {
        "reply": _smart_local_fallback(message, language, db),
        "provider": "deterministic-fallback",
        "model": "local",
        "error_detail": last_error,
    }
