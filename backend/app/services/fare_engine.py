import math
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional
from sqlalchemy.orm import Session

from app.models import FareRule, utcnow


def get_ist_hour() -> int:
    ist = timezone(timedelta(hours=5, minutes=30))
    return datetime.now(ist).hour


def is_night_time(rule: FareRule, hour: Optional[int] = None) -> bool:
    h = hour if hour is not None else get_ist_hour()
    if rule.night_start_hour > rule.night_end_hour:
        return h >= rule.night_start_hour or h < rule.night_end_hour
    return rule.night_start_hour <= h < rule.night_end_hour


def compute_fare(
    rule: FareRule,
    distance_km: float,
    waiting_minutes: int = 0,
    is_night: Optional[bool] = None,
) -> Dict[str, Any]:
    night_flag = is_night if is_night is not None else is_night_time(rule)

    base_fare = float(rule.base_fare)
    extra_km = max(0.0, float(distance_km) - float(rule.base_km))
    distance_fare = round(extra_km * float(rule.per_km_rate), 2)

    waiting_blocks = math.ceil(waiting_minutes / 15.0) if waiting_minutes > 0 else 0
    waiting_fare = round(waiting_blocks * float(rule.waiting_charge_per_15m), 2)

    subtotal = base_fare + distance_fare + waiting_fare
    if night_flag:
        total = round(subtotal * float(rule.night_multiplier), 2)
        night_surcharge = round(total - subtotal, 2)
    else:
        total = round(subtotal, 2)
        night_surcharge = 0.0

    return {
        "is_night": night_flag,
        "base_fare": round(base_fare, 2),
        "distance_fare": distance_fare,
        "waiting_fare": waiting_fare,
        "night_surcharge": night_surcharge,
        "estimated_fare": total,
    }


def generate_receipt_code() -> str:
    stamp = utcnow().strftime("%Y%m%d")
    suffix = uuid.uuid4().hex[:6].upper()
    return f"SMG-RCP-{stamp}-{suffix}"


def get_active_fare_rule(db: Session) -> FareRule:
    rule = db.query(FareRule).order_by(FareRule.id.desc()).first()
    if not rule:
        rule = FareRule(
            base_fare=40.0,
            base_km=1.5,
            per_km_rate=15.0,
            night_multiplier=1.5,
            night_start_hour=22,
            night_end_hour=5,
            waiting_charge_per_15m=10.0,
        )
        db.add(rule)
        db.commit()
        db.refresh(rule)
    return rule
