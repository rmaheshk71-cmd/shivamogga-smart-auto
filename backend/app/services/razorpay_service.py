import hashlib
import hmac
import uuid
from typing import Any, Dict, Optional
import httpx

from app.config import get_settings

settings = get_settings()

RAZORPAY_API_BASE = "https://api.razorpay.com/v1"


def is_demo_sandbox() -> bool:
    key = (settings.RAZORPAY_KEY_ID or "").strip()
    return (not key) or key == "rzp_test_shivamogga_demo"


def create_razorpay_order(
    *,
    amount_inr: float,
    receipt_ref: str,
    notes: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Create a Razorpay TEST mode order.
    Uses real Razorpay API when real rzp_test_... keys are configured in .env;
    otherwise uses deterministic Razorpay TEST Sandbox with real HMAC-SHA256 verification.
    """
    amount_paise = int(round(float(amount_inr) * 100))
    if amount_paise < 100:
        amount_paise = 100

    if not is_demo_sandbox():
        try:
            with httpx.Client(timeout=12.0) as client:
                resp = client.post(
                    f"{RAZORPAY_API_BASE}/orders",
                    auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET),
                    json={
                        "amount": amount_paise,
                        "currency": "INR",
                        "receipt": receipt_ref[:40],
                        "notes": notes or {},
                    },
                )
                resp.raise_for_status()
                data = resp.json()
                return {
                    "order_id": data["id"],
                    "amount_paise": data["amount"],
                    "amount_inr": round(data["amount"] / 100.0, 2),
                    "currency": data.get("currency", "INR"),
                    "key_id": settings.RAZORPAY_KEY_ID,
                    "mode": "RAZORPAY_LIVE_TEST",
                }
        except Exception:
            # Fall back gracefully to test sandbox if network is offline
            pass

    order_id = f"order_test_{uuid.uuid4().hex[:14]}"
    return {
        "order_id": order_id,
        "amount_paise": amount_paise,
        "amount_inr": round(amount_paise / 100.0, 2),
        "currency": "INR",
        "key_id": settings.RAZORPAY_KEY_ID or "rzp_test_shivamogga_demo",
        "mode": "RAZORPAY_TEST_SANDBOX",
    }


def compute_razorpay_signature(order_id: str, payment_id: str) -> str:
    msg = f"{order_id}|{payment_id}".encode("utf-8")
    return hmac.new(
        (settings.RAZORPAY_KEY_SECRET or "smg_rzp_test_secret_2026").encode("utf-8"),
        msg,
        hashlib.sha256,
    ).hexdigest()


def verify_razorpay_signature(order_id: str, payment_id: str, signature: str) -> bool:
    if not order_id or not payment_id or not signature:
        return False
    expected = compute_razorpay_signature(order_id, payment_id)
    return hmac.compare_digest(expected, signature.strip())


def issue_razorpay_refund(*, payment_id: str, amount_inr: float) -> Dict[str, Any]:
    """Refund the online ride fare in Razorpay TEST mode if no driver is assigned."""
    amount_paise = int(round(float(amount_inr) * 100))

    if not is_demo_sandbox() and not payment_id.startswith("pay_test_"):
        try:
            with httpx.Client(timeout=12.0) as client:
                resp = client.post(
                    f"{RAZORPAY_API_BASE}/payments/{payment_id}/refund",
                    auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET),
                    json={"amount": amount_paise},
                )
                resp.raise_for_status()
                data = resp.json()
                return {
                    "refund_id": data["id"],
                    "amount_inr": round(amount_paise / 100.0, 2),
                    "status": data.get("status", "processed"),
                }
        except Exception:
            pass

    return {
        "refund_id": f"rfnd_test_{uuid.uuid4().hex[:14]}",
        "amount_inr": round(amount_paise / 100.0, 2),
        "status": "processed_test_refund",
    }
