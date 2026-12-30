import os
import sys

# Ensure backend directory is on sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

os.environ["DATABASE_URL"] = "sqlite:///./test_shivamogga.db"

import pytest
from fastapi.testclient import TestClient

from app.database import Base, engine
from app.main import app


@pytest.fixture(scope="module")
def client():
    engine.dispose()
    if os.path.exists("test_shivamogga.db"):
        os.remove("test_shivamogga.db")
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as c:
        yield c
    Base.metadata.drop_all(bind=engine)
    engine.dispose()
    if os.path.exists("test_shivamogga.db"):
        try:
            os.remove("test_shivamogga.db")
        except PermissionError:
            pass


def _login(client: TestClient, email: str, password: str) -> str:
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    return res.json()["access_token"]


def test_seed_stands_and_fare_rules(client: TestClient):
    stands = client.get("/api/stands").json()
    assert len(stands) >= 6
    names = {s["name"] for s in stands}
    assert "Shivamogga Town Railway Station" in names
    assert "KSRTC Bus Stand" in names

    rule = client.get("/api/fares/rules").json()
    assert rule["base_fare"] == 40.0
    assert rule["base_km"] == 1.5
    assert rule["per_km_rate"] == 15.0
    assert rule["night_multiplier"] == 1.5


def test_dual_mode_qr_zero_pii_and_tamper_detection(client: TestClient):
    tokens = client.get("/api/verify/demo-tokens").json()
    compliant_tok = tokens["compliant"]["token"]
    expired_tok = tokens["expired_night"]["token"]

    # 1. Public scan of compliant auto -> zero PII
    pub = client.get(f"/api/verify/{compliant_tok}")
    assert pub.status_code == 200
    body = pub.json()
    assert body["valid_qr"] is True
    assert body["mode"] == "PUBLIC"
    assert body["status_badge"] == "VALID"
    assert body["night_duty_authorized"] is True
    assert "driver_phone" not in body
    assert "dl_number" not in body
    assert "past_violation_count" not in body

    # 2. Tampered QR token
    tampered = compliant_tok[:-4] + "ZZZZ"
    bad = client.get(f"/api/verify/{tampered}").json()
    assert bad["valid_qr"] is False
    assert bad["status_badge"] == "INVALID / TAMPERED QR"

    # 3. Police scan of expired night permit auto -> full details
    officer_jwt = _login(client, "inspector.devaraj@shivamoggapolice.gov.in", "officer123")
    pol = client.get(
        f"/api/verify/{expired_tok}",
        headers={"Authorization": f"Bearer {officer_jwt}"},
    )
    assert pol.status_code == 200
    pbody = pol.json()
    assert pbody["mode"] == "POLICE"
    assert pbody["night_duty_authorized"] is False
    assert pbody["night_duty_status"] == "EXPIRED"
    assert "dl_number" in pbody
    assert "driver_phone" in pbody
    assert pbody["recent_complaint_count"] >= 2


def test_fare_calculator_and_rbac(client: TestClient):
    from datetime import timedelta
    from app.database import SessionLocal
    from app.models import OfficialFareReceipt, utcnow

    stands = client.get("/api/stands").json()
    stand_id = stands[0]["id"]

    # Step 1: Estimate ONLY (no receipt issued)
    day_est = client.post(
        "/api/fares/estimate",
        json={
            "stand_id": stand_id,
            "destination": "McGann Hospital",
            "distance_km": 3.5,
            "is_night": False,
            "waiting_minutes": 0,
        },
    )
    assert day_est.status_code == 200
    edata = day_est.json()
    assert edata["estimated_fare"] == 70.0
    assert "receipt_code" not in edata
    assert edata["govt_fee_inr"] == 1.0

    # Night estimate: 70 * 1.5 = 105.0
    night_est = client.post(
        "/api/fares/estimate",
        json={
            "stand_id": stand_id,
            "destination": "McGann Hospital",
            "distance_km": 3.5,
            "is_night": True,
            "waiting_minutes": 0,
        },
    )
    assert night_est.status_code == 200
    assert night_est.json()["estimated_fare"] == 105.0

    # Rule: Cannot book without a receipt
    no_receipt_book = client.post(
        "/api/fares/booking/create-order",
        json={"receipt_code": "SMG-RCP-INVALID"},
    )
    assert no_receipt_book.status_code == 404

    # Step 2: Create ₹1 Razorpay TEST order
    order_res = client.post(
        "/api/fares/govt-fee/create-order",
        json={"estimate_code": edata["estimate_code"]},
    )
    assert order_res.status_code == 200
    order_id = order_res.json()["order_id"]
    assert order_res.json()["amount_paise"] == 100

    # Rule: Tampered signature cannot issue receipt
    bad_verify = client.post(
        "/api/fares/govt-fee/verify",
        json={
            "estimate_code": edata["estimate_code"],
            "razorpay_order_id": order_id,
            "razorpay_payment_id": "pay_test_fake123",
            "razorpay_signature": "bad_sig_000",
        },
    )
    assert bad_verify.status_code == 402

    # Step 3: Valid ₹1 payment verification -> Official Receipt
    sim_govt = client.post(
        "/api/fares/razorpay-test/simulate-checkout",
        json={"order_id": order_id},
    ).json()
    rcp_res = client.post(
        "/api/fares/govt-fee/verify",
        json={
            "estimate_code": edata["estimate_code"],
            "razorpay_order_id": sim_govt["razorpay_order_id"],
            "razorpay_payment_id": sim_govt["razorpay_payment_id"],
            "razorpay_signature": sim_govt["razorpay_signature"],
        },
    )
    assert rcp_res.status_code == 200
    rcp = rcp_res.json()
    assert rcp["receipt_code"].startswith("SMG-RCP-")
    assert rcp["govt_fee_label"] == "₹1 PAID"
    assert rcp["govt_transaction_id"] == sim_govt["razorpay_payment_id"]
    assert rcp["can_book"] is True

    # Step 4 & 5: Book Prepaid Auto (Online ride fare -> assign driver + QR + OTP)
    bk_order = client.post(
        "/api/fares/booking/create-order",
        json={"receipt_code": rcp["receipt_code"]},
    ).json()
    assert bk_order["amount_inr"] == 70.0
    sim_ride = client.post(
        "/api/fares/razorpay-test/simulate-checkout",
        json={"order_id": bk_order["order_id"]},
    ).json()
    bk_res = client.post(
        "/api/fares/booking/verify-and-assign",
        json={
            "receipt_code": rcp["receipt_code"],
            "razorpay_order_id": sim_ride["razorpay_order_id"],
            "razorpay_payment_id": sim_ride["razorpay_payment_id"],
            "razorpay_signature": sim_ride["razorpay_signature"],
            "passenger_name": "Test Rider",
        },
    )
    assert bk_res.status_code == 200
    bdata = bk_res.json()
    assert bdata["status"] == "CONFIRMED"
    assert bdata["vehicle_reg_number"].startswith("KA-14-")
    assert len(bdata["ride_otp"]) == 4
    assert bdata["verification_qr_token"]

    # Rule: Single-use receipt cannot be reused
    reuse = client.post(
        "/api/fares/booking/create-order",
        json={"receipt_code": rcp["receipt_code"]},
    )
    assert reuse.status_code == 400

    # Test Auto-Refund if no driver is assigned + Expired 15-min check
    est2 = client.post(
        "/api/fares/estimate",
        json={"stand_id": stand_id, "destination": "Sahyadri College", "distance_km": 4.0, "is_night": False},
    ).json()
    ord2 = client.post("/api/fares/govt-fee/create-order", json={"estimate_code": est2["estimate_code"]}).json()
    sim2 = client.post("/api/fares/razorpay-test/simulate-checkout", json={"order_id": ord2["order_id"]}).json()
    rcp2 = client.post(
        "/api/fares/govt-fee/verify",
        json={
            "estimate_code": est2["estimate_code"],
            "razorpay_order_id": sim2["razorpay_order_id"],
            "razorpay_payment_id": sim2["razorpay_payment_id"],
            "razorpay_signature": sim2["razorpay_signature"],
        },
    ).json()
    bk2_ord = client.post("/api/fares/booking/create-order", json={"receipt_code": rcp2["receipt_code"]}).json()
    bk2_sim = client.post("/api/fares/razorpay-test/simulate-checkout", json={"order_id": bk2_ord["order_id"]}).json()
    refund_res = client.post(
        "/api/fares/booking/verify-and-assign",
        json={
            "receipt_code": rcp2["receipt_code"],
            "razorpay_order_id": bk2_sim["razorpay_order_id"],
            "razorpay_payment_id": bk2_sim["razorpay_payment_id"],
            "razorpay_signature": bk2_sim["razorpay_signature"],
            "simulate_no_driver": True,
        },
    )
    assert refund_res.status_code == 200
    assert refund_res.json()["status"] == "NO_DRIVER_REFUNDED"
    assert refund_res.json()["ride_payment_status"] == "REFUNDED"
    assert refund_res.json()["refund_id"].startswith("rfnd_test_")

    # Test 15-minute receipt expiration
    est3 = client.post(
        "/api/fares/estimate",
        json={"stand_id": stand_id, "destination": "Vidyanagar", "distance_km": 2.5, "is_night": False},
    ).json()
    ord3 = client.post("/api/fares/govt-fee/create-order", json={"estimate_code": est3["estimate_code"]}).json()
    sim3 = client.post("/api/fares/razorpay-test/simulate-checkout", json={"order_id": ord3["order_id"]}).json()
    rcp3 = client.post(
        "/api/fares/govt-fee/verify",
        json={
            "estimate_code": est3["estimate_code"],
            "razorpay_order_id": sim3["razorpay_order_id"],
            "razorpay_payment_id": sim3["razorpay_payment_id"],
            "razorpay_signature": sim3["razorpay_signature"],
        },
    ).json()
    db = SessionLocal()
    try:
        row = db.query(OfficialFareReceipt).filter(OfficialFareReceipt.receipt_code == rcp3["receipt_code"]).first()
        row.expires_at = utcnow() - timedelta(minutes=1)
        db.commit()
    finally:
        db.close()

    expired_bk = client.post("/api/fares/booking/create-order", json={"receipt_code": rcp3["receipt_code"]})
    assert expired_bk.status_code == 400

    # Officer cannot update fare rules (Admin-only)
    officer_jwt = _login(client, "inspector.devaraj@shivamoggapolice.gov.in", "officer123")
    forbidden = client.put(
        "/api/fares/rules",
        json={"base_fare": 35, "base_km": 1.5, "per_km_rate": 16, "night_multiplier": 1.5},
        headers={"Authorization": f"Bearer {officer_jwt}"},
    )
    assert forbidden.status_code == 403


def test_ocr_fallback_and_complaint_ai(client: TestClient):
    # OCR extract via text-like file
    ocr_res = client.post(
        "/api/drivers/ocr-extract",
        data={"doc_type": "DL"},
        files={"file": ("dl_sample.txt", b"DL No: KA14-2022-0099881 Valid Till: 2029-05-15", "text/plain")},
    )
    assert ocr_res.status_code == 200
    assert ocr_res.json()["dl_number"] == "KA14-2022-0099881"
    assert ocr_res.json()["expiry_date"] == "2029-05-15"

    # Public grievance AI categorization & night priority
    comp = client.post(
        "/api/complaints/",
        json={
            "citizen_name": "Test Citizen",
            "citizen_phone": "9900001111",
            "vehicle_reg_number": "KA-14-A-4821",
            "description": "Driver demanded double fare Rs 200 late night at 11 pm",
            "incident_hour": 23,
        },
    )
    assert comp.status_code == 201
    cdata = comp.json()
    assert cdata["auto_category"] == "Overcharging"
    assert cdata["priority"] == "HIGH"

    track = client.get(f"/api/complaints/track/{cdata['ticket_number']}")
    assert track.status_code == 200
    assert "citizen_phone" not in track.json()


def test_audit_log_records_actions(client: TestClient):
    admin_jwt = _login(client, "admin@shivamoggapolice.gov.in", "admin123")
    logs = client.get("/api/analytics/audit-logs", headers={"Authorization": f"Bearer {admin_jwt}"})
    assert logs.status_code == 200
    actions = {item["action"] for item in logs.json()}
    assert "SYSTEM_SEED_INITIALIZED" in actions
    assert "POLICE_QR_VERIFICATION" in actions


def test_passenger_queue_priority_and_dispatch(client: TestClient):
    stands = client.get("/api/stands").json()
    rly_id = stands[0]["id"]

    # Join normal + priority lane
    normal = client.post(
        "/api/queue/join",
        json={
            "stand_id": rly_id,
            "passenger_name": "Ravi K",
            "passenger_phone": "9900112200",
            "destination": "Vidyanagar",
            "distance_km": 4.0,
            "is_priority_lane": False,
        },
    )
    assert normal.status_code == 201

    prio = client.post(
        "/api/queue/join",
        json={
            "stand_id": rly_id,
            "passenger_name": "Anita S",
            "passenger_phone": "9900112201",
            "destination": "McGann Hospital",
            "distance_km": 3.2,
            "is_priority_lane": True,
            "priority_reason": "Women Night Safety",
        },
    )
    assert prio.status_code == 201
    assert prio.json()["is_priority_lane"] is True

    # Officer dispatches next -> should prioritize seeded/new priority token first
    officer_jwt = _login(client, "inspector.devaraj@shivamoggapolice.gov.in", "officer123")
    disp = client.post(
        f"/api/queue/stands/{rly_id}/dispatch-next",
        json={},
        headers={"Authorization": f"Bearer {officer_jwt}"},
    )
    assert disp.status_code == 200
    assert disp.json()["status"] == "DISPATCHED"
    assert disp.json()["is_priority_lane"] is True
    assert disp.json()["assigned_vehicle_reg"] is not None


def test_passenger_sos_and_ai_assistant(client: TestClient):
    sos = client.post(
        "/api/safety/sos",
        json={
            "citizen_name": "Priya",
            "citizen_phone": "9988776655",
            "vehicle_reg_number": "KA-14-B-7732",
            "lat": 13.931,
            "lng": 75.571,
        },
    )
    assert sos.status_code == 201
    code = sos.json()["alert_code"]
    assert code.startswith("SOS-SMG-")

    officer_jwt = _login(client, "inspector.devaraj@shivamoggapolice.gov.in", "officer123")
    resolved = client.patch(
        f"/api/safety/sos/{sos.json()['id']}",
        json={"status": "RESOLVED", "notes": "Verified safe"},
        headers={"Authorization": f"Bearer {officer_jwt}"},
    )
    assert resolved.status_code == 200
    assert resolved.json()["status"] == "RESOLVED"

    # AI chat endpoint (works via Groq or deterministic fallback offline)
    ai_kn = client.post(
        "/api/ai/chat",
        json={"message": "What is the night fare?", "language": "kn", "history": []},
    )
    assert ai_kn.status_code == 200
    assert len(ai_kn.json()["reply"]) > 10

    # Trust score present on public QR verify
    tokens = client.get("/api/verify/demo-tokens").json()
    pub = client.get(f"/api/verify/{tokens['compliant']['token']}").json()
    assert pub["trust_score"] == 100
    assert pub["trust_badge"] == "GOLD_VERIFIED"


def test_passenger_account_and_history(client: TestClient):
    p_jwt = _login(client, "ananya.passenger@citizen.in", "passenger123")
    hist = client.get("/api/auth/passenger/history", headers={"Authorization": f"Bearer {p_jwt}"})
    assert hist.status_code == 200
    data = hist.json()
    assert data["user"]["role"] == "PASSENGER"
    assert len(data["complaints"]) >= 1

    # Self-signup passenger
    reg = client.post(
        "/api/auth/register-passenger",
        json={
            "name": "Kiran Shetty",
            "phone": "+91-9845009911",
            "email": "kiran.citizen@example.com",
            "password": "mypassword123",
        },
    )
    assert reg.status_code == 201
    assert reg.json()["user"]["role"] == "PASSENGER"


def test_live_auto_availability_and_smart_routes(client: TestClient):
    # 1. Public live availability with user coordinates (Railway Station nearby)
    live = client.get("/api/availability/live?lat=13.9324&lng=75.5767")
    assert live.status_code == 200
    ldata = live.json()
    assert ldata["summary"]["total_available"] >= 1
    assert len(ldata["stands"]) >= 6
    assert ldata["stands"][0]["distance_km"] is not None

    # 2. Driver updates own availability status
    drv_jwt = _login(client, "ramesh.driver@auto.in", "driver123")
    upd = client.patch(
        "/api/availability/driver/status",
        json={
            "availability_status": "BUSY_ON_TRIP",
            "location_label": "En route to McGann Hospital",
        },
        headers={"Authorization": f"Bearer {drv_jwt}"},
    )
    assert upd.status_code == 200
    assert upd.json()["availability_status"] == "BUSY_ON_TRIP"

    # Restore AVAILABLE
    upd2 = client.patch(
        "/api/availability/driver/status",
        json={"availability_status": "AVAILABLE"},
        headers={"Authorization": f"Bearer {drv_jwt}"},
    )
    assert upd2.status_code == 200

    # 3. Smart route recommendation (Fastest, Shortest, Alternative)
    routes_res = client.post(
        "/api/availability/routes/recommend",
        json={
            "origin_name": "Shivamogga Town Railway Station",
            "destination_name": "McGann District Hospital",
            "traffic_mode": "HEAVY",
        },
    )
    assert routes_res.status_code == 200
    rdata = routes_res.json()
    assert rdata["traffic_condition"] == "HEAVY"
    types = [r["route_type"] for r in rdata["routes"]]
    assert types == ["FASTEST", "SHORTEST", "ALTERNATIVE"]
    fastest = rdata["routes"][0]
    shortest = rdata["routes"][1]
    assert fastest["estimated_mins"] <= shortest["estimated_mins"]


def test_whatsapp_guardian_sharing_and_privacy_lifecycle(client: TestClient):
    stands = client.get("/api/stands").json()
    stand_id = stands[0]["id"]

    # Step 1 -> 2 -> 3
    est = client.post(
        "/api/fares/estimate",
        json={"stand_id": stand_id, "destination": "McGann Hospital", "distance_km": 3.0, "is_night": False},
    ).json()
    ord_g = client.post("/api/fares/govt-fee/create-order", json={"estimate_code": est["estimate_code"]}).json()
    sim_g = client.post("/api/fares/razorpay-test/simulate-checkout", json={"order_id": ord_g["order_id"]}).json()
    rcp = client.post(
        "/api/fares/govt-fee/verify",
        json={
            "estimate_code": est["estimate_code"],
            "razorpay_order_id": sim_g["razorpay_order_id"],
            "razorpay_payment_id": sim_g["razorpay_payment_id"],
            "razorpay_signature": sim_g["razorpay_signature"],
        },
    ).json()

    bk_ord = client.post("/api/fares/booking/create-order", json={"receipt_code": rcp["receipt_code"]}).json()
    bk_sim = client.post("/api/fares/razorpay-test/simulate-checkout", json={"order_id": bk_ord["order_id"]}).json()

    # Invalid guardian phone rejected (422)
    bad_phone = client.post(
        "/api/fares/booking/verify-and-assign",
        json={
            "receipt_code": rcp["receipt_code"],
            "razorpay_order_id": bk_sim["razorpay_order_id"],
            "razorpay_payment_id": bk_sim["razorpay_payment_id"],
            "razorpay_signature": bk_sim["razorpay_signature"],
            "guardian_phone": "12345",
            "guardian_consent": True,
        },
    )
    assert bad_phone.status_code == 422

    # Valid guardian phone without consent rejected (422)
    no_consent = client.post(
        "/api/fares/booking/verify-and-assign",
        json={
            "receipt_code": rcp["receipt_code"],
            "razorpay_order_id": bk_sim["razorpay_order_id"],
            "razorpay_payment_id": bk_sim["razorpay_payment_id"],
            "razorpay_signature": bk_sim["razorpay_signature"],
            "guardian_phone": "9845123456",
            "guardian_consent": False,
        },
    )
    assert no_consent.status_code == 422

    # Valid guardian phone + consent -> confirmed with tracking token
    ok_bk = client.post(
        "/api/fares/booking/verify-and-assign",
        json={
            "receipt_code": rcp["receipt_code"],
            "razorpay_order_id": bk_sim["razorpay_order_id"],
            "razorpay_payment_id": bk_sim["razorpay_payment_id"],
            "razorpay_signature": bk_sim["razorpay_signature"],
            "passenger_name": "Kavya",
            "guardian_phone": "9845123456",
            "guardian_consent": True,
        },
    )
    assert ok_bk.status_code == 200
    bdata = ok_bk.json()
    tok = bdata["tracking_token"]
    assert tok and len(tok) >= 32
    assert bdata["tracking_url"].endswith(f"/track/{tok}")

    # Public /track/{token} without login: no address, no payment details, no live GPS before OTP
    trk = client.get(f"/api/track/{tok}")
    assert trk.status_code == 200
    tdata = trk.json()
    assert tdata["tracking_active"] is True
    assert tdata["otp_verified"] is False
    assert tdata["live_location"] is None
    assert "address" not in tdata
    assert "ride_fare_paid" not in tdata
    assert "ride_transaction_id" not in tdata

    # Wrong OTP fails
    bad_otp = client.post(f"/api/track/{tok}/verify-otp", json={"ride_otp": "0000"})
    assert bad_otp.status_code == 400

    # Correct OTP unlocks live location
    good_otp = client.post(f"/api/track/{tok}/verify-otp", json={"ride_otp": bdata["ride_otp"]})
    assert good_otp.status_code == 200
    assert good_otp.json()["otp_verified"] is True
    assert good_otp.json()["live_location"]["lat"] is not None

    # Complete ride -> stops tracking & link shows ONLY "Ride completed"
    end_res = client.post(
        f"/api/fares/booking/{bdata['booking_code']}/lifecycle",
        json={"action": "COMPLETE"},
    )
    assert end_res.status_code == 200

    stopped = client.get(f"/api/track/{tok}").json()
    assert stopped["tracking_active"] is False
    assert stopped["message"] == "Ride completed"
    assert "live_location" not in stopped
    assert "vehicle_reg_number" not in stopped


def test_driver_otp_ride_board_and_admin_revenue(client: TestClient):
    stands = client.get("/api/stands").json()
    stand_id = stands[0]["id"]

    est = client.post(
        "/api/fares/estimate",
        json={"stand_id": stand_id, "destination": "Sahyadri College", "distance_km": 4.0, "is_night": False},
    ).json()
    ord_g = client.post("/api/fares/govt-fee/create-order", json={"estimate_code": est["estimate_code"]}).json()
    sim_g = client.post("/api/fares/razorpay-test/simulate-checkout", json={"order_id": ord_g["order_id"]}).json()
    rcp = client.post(
        "/api/fares/govt-fee/verify",
        json={
            "estimate_code": est["estimate_code"],
            "razorpay_order_id": sim_g["razorpay_order_id"],
            "razorpay_payment_id": sim_g["razorpay_payment_id"],
            "razorpay_signature": sim_g["razorpay_signature"],
        },
    ).json()
    bk_ord = client.post("/api/fares/booking/create-order", json={"receipt_code": rcp["receipt_code"]}).json()
    bk_sim = client.post("/api/fares/razorpay-test/simulate-checkout", json={"order_id": bk_ord["order_id"]}).json()
    bk = client.post(
        "/api/fares/booking/verify-and-assign",
        json={
            "receipt_code": rcp["receipt_code"],
            "razorpay_order_id": bk_sim["razorpay_order_id"],
            "razorpay_payment_id": bk_sim["razorpay_payment_id"],
            "razorpay_signature": bk_sim["razorpay_signature"],
            "passenger_name": "Ananya Rao",
            "passenger_phone": "+91-9900112233",
        },
    ).json()

    # Driver board & OTP start
    drv_jwt = _login(client, "ramesh.driver@auto.in", "driver123")
    board = client.get("/api/fares/driver/bookings", headers={"Authorization": f"Bearer {drv_jwt}"})
    assert board.status_code == 200
    assert any(b["booking_code"] == bk["booking_code"] for b in board.json()["bookings"])

    start = client.post(
        f"/api/fares/booking/{bk['booking_code']}/verify-start",
        json={"ride_otp": bk["ride_otp"]},
        headers={"Authorization": f"Bearer {drv_jwt}"},
    )
    assert start.status_code == 200
    assert start.json()["status"] == "IN_PROGRESS"

    # Complete ride -> reflects in driver earnings
    client.post(f"/api/fares/booking/{bk['booking_code']}/lifecycle", json={"action": "COMPLETE"})
    board_after = client.get("/api/fares/driver/bookings", headers={"Authorization": f"Bearer {drv_jwt}"}).json()
    assert board_after["completed_count"] >= 1
    assert board_after["total_earnings"] >= bk["ride_fare_paid"]

    # Passenger history includes prepaid_bookings
    p_jwt = _login(client, "ananya.passenger@citizen.in", "passenger123")
    phist = client.get("/api/auth/passenger/history", headers={"Authorization": f"Bearer {p_jwt}"}).json()
    assert any(x["booking_code"] == bk["booking_code"] for x in phist["prepaid_bookings"])

    # Admin dashboard KPIs include prepaid revenue
    admin_jwt = _login(client, "admin@shivamoggapolice.gov.in", "admin123")
    dash = client.get("/api/analytics/dashboard", headers={"Authorization": f"Bearer {admin_jwt}"}).json()
    assert dash["kpis"]["prepaid_bookings_count"] >= 1
    assert dash["kpis"]["prepaid_revenue_inr"] > 0

    # AI status confirms Groq key loaded from backend/.env & voice ready
    ai_st = client.get("/api/ai/status")
    assert ai_st.status_code == 200
    assert ai_st.json()["groq_configured"] is True
    assert ai_st.json()["voice_supported"] is True

    # Accepted-always demo QR token works regardless of DB registrations & keeps zero PII
    acc_tok = client.get("/api/verify/demo-tokens").json()["accepted_always"]["token"]
    acc_pub = client.get(f"/api/verify/{acc_tok}").json()
    assert acc_pub["valid_qr"] is True
    assert acc_pub["status_badge"] == "VALID"
    assert acc_pub["night_duty_authorized"] is True


def test_10km_limit_auto_distance_and_live_booking_poll(client: TestClient):
    stands = client.get("/api/stands").json()
    stand_id = stands[0]["id"]

    # Curated landmarks list exposes 10 km limit
    lm = client.get("/api/fares/landmarks")
    assert lm.status_code == 200
    assert lm.json()["max_radius_km"] == 10.0

    # Auto-calculated road distance (no manual distance_km provided)
    auto_est = client.post(
        "/api/fares/estimate",
        json={
            "stand_id": stand_id,
            "destination": "McGann District Hospital",
            "drop_lat": 13.9344,
            "drop_lng": 75.5656,
            "is_night": False,
        },
    )
    assert auto_est.status_code == 200
    assert 0.8 <= auto_est.json()["distance_km"] <= 10.0

    # Reject > 10 km manually or via outstation coordinates
    over_schema = client.post(
        "/api/fares/estimate",
        json={"stand_id": stand_id, "destination": "Far Town", "distance_km": 12.5},
    )
    assert over_schema.status_code == 422

    over_geo = client.post(
        "/api/fares/estimate",
        json={
            "stand_id": stand_id,
            "destination": "Kuvempu University (Shankarghatta - Outstation >10km)",
            "drop_lat": 13.7380,
            "drop_lng": 75.6310,
        },
    )
    assert over_geo.status_code == 400
    assert "10 km" in over_geo.json()["detail"]

    # Complete quick 5-step flow and verify GET /api/fares/booking/{booking_code} live poll endpoint
    est_code = auto_est.json()["estimate_code"]
    ord_g = client.post("/api/fares/govt-fee/create-order", json={"estimate_code": est_code}).json()
    sim_g = client.post("/api/fares/razorpay-test/simulate-checkout", json={"order_id": ord_g["order_id"]}).json()
    rcp = client.post(
        "/api/fares/govt-fee/verify",
        json={
            "estimate_code": est_code,
            "razorpay_order_id": sim_g["razorpay_order_id"],
            "razorpay_payment_id": sim_g["razorpay_payment_id"],
            "razorpay_signature": sim_g["razorpay_signature"],
        },
    ).json()
    bk_ord = client.post("/api/fares/booking/create-order", json={"receipt_code": rcp["receipt_code"]}).json()
    bk_sim = client.post("/api/fares/razorpay-test/simulate-checkout", json={"order_id": bk_ord["order_id"]}).json()
    bk = client.post(
        "/api/fares/booking/verify-and-assign",
        json={
            "receipt_code": rcp["receipt_code"],
            "razorpay_order_id": bk_sim["razorpay_order_id"],
            "razorpay_payment_id": bk_sim["razorpay_payment_id"],
            "razorpay_signature": bk_sim["razorpay_signature"],
            "passenger_name": "Kiran Shetty",
        },
    ).json()

    poll_1 = client.get(f"/api/fares/booking/{bk['booking_code']}")
    assert poll_1.status_code == 200
    assert poll_1.json()["status"] == "CONFIRMED"

    # Cleanup vehicle availability back via lifecycle COMPLETE
    client.post(f"/api/fares/booking/{bk['booking_code']}/lifecycle", json={"action": "COMPLETE"})
    poll_2 = client.get(f"/api/fares/booking/{bk['booking_code']}")
    assert poll_2.json()["status"] == "COMPLETED"

    # AI chat responds accurately on 10 km limit
    ai_res = client.post("/api/ai/chat", json={"message": "What is the max km limit for auto rides?", "language": "en"})
    assert ai_res.status_code == 200
    assert "10" in ai_res.json()["reply"]

    # All 4 seeded mock passenger accounts can authenticate & load history
    for p_email in (
        "ananya.passenger@citizen.in",
        "deepa.passenger@citizen.in",
        "harish.passenger@citizen.in",
        "lakshmi.passenger@citizen.in",
    ):
        tok = _login(client, p_email, "passenger123")
        hist = client.get("/api/auth/passenger/history", headers={"Authorization": f"Bearer {tok}"})
        assert hist.status_code == 200


def test_combined_staff_payment_always_confirmed_and_driver_otp_details(client: TestClient):
    stands = client.get("/api/stands").json()
    stand_id = stands[0]["id"]

    # Step 1: Estimate includes Fare + ₹1 Staff Fee
    est = client.post(
        "/api/fares/estimate",
        json={"stand_id": stand_id, "destination": "McGann District Hospital", "distance_km": 2.5, "is_night": False},
    ).json()
    assert est["staff_fee_inr"] == 1.0
    assert est["total_payable_to_staff"] == round(est["estimated_fare"] + 1.0, 2)

    # Step 2: Single combined Razorpay order (Fare + ₹1 Staff Fee)
    ord_c = client.post("/api/fares/combined-booking/create-order", json={"estimate_code": est["estimate_code"]}).json()
    assert ord_c["amount_inr"] == est["total_payable_to_staff"]
    sim_c = client.post("/api/fares/razorpay-test/simulate-checkout", json={"order_id": ord_c["order_id"]}).json()

    # Step 3: Verify once -> Always CONFIRMED + OTP
    bk = client.post(
        "/api/fares/combined-booking/verify",
        json={
            "estimate_code": est["estimate_code"],
            "razorpay_order_id": sim_c["razorpay_order_id"],
            "razorpay_payment_id": sim_c["razorpay_payment_id"],
            "razorpay_signature": sim_c["razorpay_signature"],
            "passenger_name": "Deepa Hegde",
            "passenger_phone": "9845501122",
        },
    ).json()
    assert bk["status"] == "CONFIRMED"
    assert bk["ride_otp"] and len(bk["ride_otp"]) == 4
    assert bk["total_paid_to_staff"] == est["total_payable_to_staff"]
    assert bk["paid_to"] == "SHIVAMOGGA_PREPAID_STAFF"

    # Driver enters 4-digit OTP -> gets passenger, route & staff payment status
    drv_jwt = _login(client, "ramesh.driver@auto.in", "driver123")
    otp_res = client.post(
        "/api/fares/driver/verify-otp",
        json={"ride_otp": bk["ride_otp"]},
        headers={"Authorization": f"Bearer {drv_jwt}"},
    )
    assert otp_res.status_code == 200
    ddata = otp_res.json()
    assert ddata["status"] == "IN_PROGRESS"
    assert ddata["passenger_name"] == "Deepa Hegde"
    assert ddata["passenger_phone"] == "9845501122"
    assert ddata["destination"] == "McGann District Hospital"
    assert ddata["staff_payment_done"] is True
    assert ddata["collect_from_passenger"] == 0.0
    assert ddata["total_paid_to_staff"] == est["total_payable_to_staff"]

    # Live Uber/Ola tracking map becomes active once Driver verifies OTP
    live_poll = client.get(f"/api/fares/booking/{bk['booking_code']}").json()
    assert live_poll["otp_verified"] is True
    assert live_poll["live_map"]["live_auto"]["reg_number"] == bk["vehicle_reg_number"]
    assert len(live_poll["live_map"]["polyline"]) >= 2

    # Passenger submits 5-star ride feedback -> Driver & Admin KPIs see it
    fb_res = client.post(
        f"/api/fares/booking/{bk['booking_code']}/feedback",
        json={"rating": 5, "tags": "Polite Driver, Staff-Escrow Followed", "comment": "Smooth ride!"},
    )
    assert fb_res.status_code == 201
    assert fb_res.json()["rating"] == 5

    drv_fb = client.get("/api/fares/driver/feedback", headers={"Authorization": f"Bearer {drv_jwt}"})
    assert drv_fb.status_code == 200
    assert drv_fb.json()["total_reviews"] >= 1

    # Complete trip
    client.post(f"/api/fares/booking/{bk['booking_code']}/lifecycle", json={"action": "COMPLETE"})

    # Searchable registered places endpoint returns stands + Shivamogga locations
    lm_search = client.get("/api/fares/landmarks?q=gopi")
    assert lm_search.status_code == 200
    assert len(lm_search.json()["landmarks"]) >= 1

    # Former sign-up passengers are also signed-in ready
    for email in ("kavya.citizen@shivamogga.in", "prashanth.citizen@shivamogga.in"):
        _login(client, email, "passenger123")
