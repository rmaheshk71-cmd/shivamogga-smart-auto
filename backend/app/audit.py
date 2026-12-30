import json
from typing import Any, Optional
from sqlalchemy.orm import Session
from app.models import AuditLog, User, utcnow


def log_audit(
    db: Session,
    *,
    action: str,
    target_type: str,
    target_id: Any,
    details: Optional[dict] = None,
    actor: Optional[User] = None,
    actor_role: Optional[str] = None,
) -> AuditLog:
    """Append an immutable entry to audit_logs."""
    entry = AuditLog(
        actor_id=actor.id if actor else None,
        actor_role=actor.role if actor else (actor_role or "PUBLIC"),
        action=action,
        target_type=target_type,
        target_id=str(target_id),
        details_json=json.dumps(details or {}, default=str),
        timestamp=utcnow(),
    )
    db.add(entry)
    return entry
