from typing import Optional
from sqlalchemy.orm import Session
from app.models import Notification, utcnow


def dispatch_notification(
    db: Session,
    *,
    title: str,
    message: str,
    recipient_user_id: Optional[int] = None,
    recipient_phone: Optional[str] = None,
    channels: tuple = ("IN_APP", "SMS", "WHATSAPP"),
) -> None:
    """
    Create in-app notification plus simulated SMS/WhatsApp webhook log records.
    """
    for ch in channels:
        if ch in ("SMS", "WHATSAPP") and not recipient_phone:
            continue
        notif = Notification(
            recipient_user_id=recipient_user_id,
            channel=ch,
            recipient_phone=recipient_phone,
            title=title,
            message=message,
            is_read=False,
            webhook_status="DELIVERED_SIMULATED" if ch in ("SMS", "WHATSAPP") else "UNREAD",
            created_at=utcnow(),
        )
        db.add(notif)
