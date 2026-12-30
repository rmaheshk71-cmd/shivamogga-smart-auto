import base64
import hashlib
import hmac
import json
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

import bcrypt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import User

settings = get_settings()

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


def hash_password(password: str) -> str:
    pw_bytes = password.encode("utf-8")[:72]
    return bcrypt.hashpw(pw_bytes, bcrypt.gensalt()).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        pw_bytes = plain_password.encode("utf-8")[:72]
        if bcrypt.checkpw(pw_bytes, hashed_password.encode("utf-8")):
            return True
    except Exception:
        pass
    try:
        return pwd_context.verify(plain_password, hashed_password)
    except Exception:
        return False


def create_access_token(data: Dict[str, Any], expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def decode_access_token(token: str) -> Optional[Dict[str, Any]]:
    try:
        return jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    except JWTError:
        return None


def get_optional_user(
    token: Optional[str] = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> Optional[User]:
    if not token:
        return None
    payload = decode_access_token(token)
    if not payload:
        return None
    user_id = payload.get("sub")
    if user_id is None:
        return None
    user = db.query(User).filter(User.id == int(user_id), User.is_active.is_(True)).first()
    return user


def get_current_user(
    user: Optional[User] = Depends(get_optional_user),
) -> User:
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def require_roles(*roles: str):
    def role_checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Requires one of roles: {', '.join(roles)}",
            )
        return user

    return role_checker


# ---- Cryptographic Opaque QR Token & Night-Duty Permit Signatures (HMAC-SHA256) ----

def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * (-len(encoded) % 4)
    return base64.urlsafe_b64decode(encoded + padding)


def sign_qr_token(qr_token_id: str, entity_type: str = "VEHICLE") -> str:
    """
    Create an opaque HMAC-SHA256 signed QR token containing zero PII.
    Format: <base64url(json_payload)>.<base64url(hmac_sha256_sig)>
    """
    payload_dict = {"v": 1, "t": entity_type, "qid": qr_token_id}
    payload_bytes = json.dumps(payload_dict, separators=(",", ":"), sort_keys=True).encode("utf-8")
    payload_b64 = _b64url_encode(payload_bytes)
    sig = hmac.new(
        settings.QR_HMAC_SECRET.encode("utf-8"),
        payload_b64.encode("ascii"),
        hashlib.sha256,
    ).digest()
    return f"{payload_b64}.{_b64url_encode(sig)}"


def verify_qr_token(signed_token: str) -> Optional[Dict[str, Any]]:
    """
    Verify HMAC-SHA256 signature of an opaque QR token.
    Also extracts token if a full URL (/verify/<token>) was pasted/scanned.
    Returns decoded payload dict or None if invalid/tampered.
    """
    if not signed_token:
        return None
    token = signed_token.strip()
    if "/verify/" in token:
        token = token.split("/verify/")[-1].strip().strip("/")
    if "." not in token:
        return None
    try:
        payload_b64, sig_b64 = token.split(".", 1)
        expected_sig = hmac.new(
            settings.QR_HMAC_SECRET.encode("utf-8"),
            payload_b64.encode("ascii"),
            hashlib.sha256,
        ).digest()
        provided_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, provided_sig):
            return None
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        if not isinstance(payload, dict) or "qid" not in payload:
            return None
        return payload
    except Exception:
        return None


def sign_night_permit(permit_number: str, driver_id: int, vehicle_id: int, valid_until_iso: str) -> str:
    msg = f"{permit_number}|{driver_id}|{vehicle_id}|{valid_until_iso}".encode("utf-8")
    return hmac.new(
        settings.QR_HMAC_SECRET.encode("utf-8"),
        msg,
        hashlib.sha256,
    ).hexdigest()


def verify_night_permit_signature(
    permit_number: str, driver_id: int, vehicle_id: int, valid_until_iso: str, signature: str
) -> bool:
    expected = sign_night_permit(permit_number, driver_id, vehicle_id, valid_until_iso)
    return hmac.compare_digest(expected, signature or "")
