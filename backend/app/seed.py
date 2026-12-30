from datetime import date, timedelta
from sqlalchemy.orm import Session

from app.audit import log_audit
from app.models import (
    AutoStand,
    Complaint,
    Document,
    Driver,
    FareEstimate,
    FareRule,
    Inspection,
    IntelligenceAlert,
    NightDutyPermit,
    OfficialFareReceipt,
    PrepaidBooking,
    PrepaidTrip,
    SOSAlert,
    StandQueueToken,
    User,
    Vehicle,
    Violation,
    utcnow,
)
from app.security import hash_password, sign_night_permit
from app.services.notifications import dispatch_notification


def seed_database(db: Session) -> None:
    """Seed realistic Shivamogga (KA-14) data if the database is empty."""
    if db.query(User).count() > 0:
        return

    now = utcnow()
    today = date.today()

    # 1. Users (Admin, Officers, 9 Drivers)
    admin = User(
        name="SP Traffic Admin - Shivamogga",
        phone="+91-9448001001",
        email="admin@shivamoggapolice.gov.in",
        password_hash=hash_password("admin123"),
        role="ADMIN",
        badge_number="SMG-SP-01",
    )
    officer1 = User(
        name="Inspector Devaraj K.",
        phone="+91-9448001104",
        email="inspector.devaraj@shivamoggapolice.gov.in",
        password_hash=hash_password("officer123"),
        role="OFFICER",
        badge_number="SMG-TP-104",
    )
    officer2 = User(
        name="SI Kavitha Rao",
        phone="+91-9448001118",
        email="si.kavitha@shivamoggapolice.gov.in",
        password_hash=hash_password("officer123"),
        role="OFFICER",
        badge_number="SMG-TP-118",
    )
    passenger1 = User(
        name="Ananya Rao",
        phone="+91-9900112233",
        email="ananya.passenger@citizen.in",
        password_hash=hash_password("passenger123"),
        role="PASSENGER",
    )
    db.add_all([admin, officer1, officer2, passenger1])
    db.flush()

    # 2. Prepaid Auto Stands in Shivamogga
    stands_data = [
        ("Shivamogga Town Railway Station", "Station Road, Gandhi Bazar", 13.9325, 75.5768, 35, "ACTIVE"),
        ("KSRTC Bus Stand", "B.H. Road, Central", 13.9308, 75.5715, 40, "ACTIVE"),
        ("Private Bus Stand", "Savlanga Road", 13.9281, 75.5698, 30, "ACTIVE"),
        ("McGann District Hospital", "Sagar Road", 13.9344, 75.5656, 25, "ACTIVE"),
        ("Sahyadri College", "B.H. Road, Vidyanagar Border", 13.9197, 75.5744, 20, "ACTIVE"),
        ("Vidyanagar Circle", "Vidyanagar Main Road", 13.9412, 75.5588, 18, "MAINTENANCE"),
    ]
    stands = []
    for name, area, lat, lng, cap, status in stands_data:
        s = AutoStand(name=name, area=area, lat=lat, lng=lng, capacity=cap, status=status)
        db.add(s)
        stands.append(s)
    db.flush()

    # 3. Default Approved Fare Structure
    fare_rule = FareRule(
        base_fare=40.0,
        base_km=1.5,
        per_km_rate=15.0,
        night_multiplier=1.5,
        night_start_hour=22,
        night_end_hour=5,
        waiting_charge_per_15m=10.0,
        updated_by=admin.id,
        updated_at=now,
    )
    db.add(fare_rule)

    # 4. Seed 9 Drivers & Vehicles
    driver_specs = [
        {
            "name": "Ramesh Gowda",
            "phone": "+91-9845104821",
            "email": "ramesh.driver@auto.in",
            "reg_id": "SMG-DRV-1001",
            "dl_number": "KA14-2018-0048210",
            "dl_expiry": today + timedelta(days=900),
            "address": "House 14, Gopala Extension, Shivamogga",
            "approval_status": "APPROVED",
            "qr_driver": "QR-DRV-SMG-1001",
            "reg_number": "KA-14-A-4821",
            "rc_number": "RC-KA14-2020-4821",
            "ins_exp": today + timedelta(days=240),
            "fit_exp": today + timedelta(days=300),
            "perm_exp": today + timedelta(days=400),
            "qr_vehicle": "QR-VEH-KA14A4821",
            "photo": "https://api.dicebear.com/7.x/initials/svg?seed=Ramesh%20Gowda&backgroundColor=0f766e",
        },
        {
            "name": "Suresh Naik",
            "phone": "+91-9845107732",
            "email": "suresh.naik@auto.in",
            "reg_id": "SMG-DRV-1002",
            "dl_number": "KA14-2017-0077321",
            "dl_expiry": today + timedelta(days=450),
            "address": "2nd Cross, Vinoba Nagar, Shivamogga",
            "approval_status": "APPROVED",
            "qr_driver": "QR-DRV-SMG-1002",
            "reg_number": "KA-14-B-7732",
            "rc_number": "RC-KA14-2019-7732",
            "ins_exp": today + timedelta(days=120),
            "fit_exp": today + timedelta(days=180),
            "perm_exp": today + timedelta(days=220),
            "qr_vehicle": "QR-VEH-KA14B7732",
            "photo": "https://api.dicebear.com/7.x/initials/svg?seed=Suresh%20Naik&backgroundColor=b45309",
        },
        {
            "name": "Mahesh Shetty",
            "phone": "+91-9845101190",
            "email": "mahesh.shetty@auto.in",
            "reg_id": "SMG-DRV-1003",
            "dl_number": "KA14-2021-0011905",
            "dl_expiry": today + timedelta(days=700),
            "address": "3rd Main, Durgigudi, Shivamogga",
            "approval_status": "PENDING",
            "qr_driver": "QR-DRV-SMG-1003",
            "reg_number": "KA-14-C-1190",
            "rc_number": "RC-KA14-2022-1190",
            "ins_exp": today + timedelta(days=310),
            "fit_exp": today + timedelta(days=360),
            "perm_exp": today + timedelta(days=410),
            "qr_vehicle": "QR-VEH-KA14C1190",
            "photo": "https://api.dicebear.com/7.x/initials/svg?seed=Mahesh%20Shetty&backgroundColor=1d4ed8",
        },
        {
            "name": "Prakash Poojary",
            "phone": "+91-9845103345",
            "email": "prakash.poojary@auto.in",
            "reg_id": "SMG-DRV-1004",
            "dl_number": "KA14-2019-0033458",
            "dl_expiry": today + timedelta(days=610),
            "address": "Near Bus Stand, Sagar Road, Shivamogga",
            "approval_status": "APPROVED",
            "qr_driver": "QR-DRV-SMG-1004",
            "reg_number": "KA-14-D-3345",
            "rc_number": "RC-KA14-2021-3345",
            "ins_exp": today + timedelta(days=280),
            "fit_exp": today + timedelta(days=290),
            "perm_exp": today + timedelta(days=350),
            "qr_vehicle": "QR-VEH-KA14D3345",
            "photo": "https://api.dicebear.com/7.x/initials/svg?seed=Prakash%20Poojary&backgroundColor=0369a1",
        },
        {
            "name": "Imran Khan",
            "phone": "+91-9845105512",
            "email": "imran.khan@auto.in",
            "reg_id": "SMG-DRV-1005",
            "dl_number": "KA14-2020-0055122",
            "dl_expiry": today + timedelta(days=820),
            "address": "Tipu Nagar, Shivamogga",
            "approval_status": "APPROVED",
            "qr_driver": "QR-DRV-SMG-1005",
            "reg_number": "KA-14-A-5512",
            "rc_number": "RC-KA14-2021-5512",
            "ins_exp": today + timedelta(days=200),
            "fit_exp": today + timedelta(days=260),
            "perm_exp": today + timedelta(days=310),
            "qr_vehicle": "QR-VEH-KA14A5512",
            "photo": "https://api.dicebear.com/7.x/initials/svg?seed=Imran%20Khan&backgroundColor=047857",
        },
        {
            "name": "Manjunath Acharya",
            "phone": "+91-9845106620",
            "email": "manjunath.a@auto.in",
            "reg_id": "SMG-DRV-1006",
            "dl_number": "KA14-2016-0066204",
            "dl_expiry": today + timedelta(days=500),
            "address": "Gandhi Bazar, Shivamogga",
            "approval_status": "APPROVED",
            "qr_driver": "QR-DRV-SMG-1006",
            "reg_number": "KA-14-B-6620",
            "rc_number": "RC-KA14-2018-6620",
            "ins_exp": today + timedelta(days=190),
            "fit_exp": today + timedelta(days=210),
            "perm_exp": today + timedelta(days=270),
            "qr_vehicle": "QR-VEH-KA14B6620",
            "photo": "https://api.dicebear.com/7.x/initials/svg?seed=Manjunath%20Acharya&backgroundColor=4338ca",
        },
        {
            "name": "Vinay Kulkarni",
            "phone": "+91-9845108801",
            "email": "vinay.k@auto.in",
            "reg_id": "SMG-DRV-1007",
            "dl_number": "KA14-2019-0088011",
            "dl_expiry": today + timedelta(days=400),
            "address": "Vidyanagar 1st Stage, Shivamogga",
            "approval_status": "APPROVED",
            "qr_driver": "QR-DRV-SMG-1007",
            "reg_number": "KA-14-E-8801",
            "rc_number": "RC-KA14-2020-8801",
            "ins_exp": today + timedelta(days=8),  # Expiring soon alert!
            "fit_exp": today + timedelta(days=150),
            "perm_exp": today + timedelta(days=200),
            "qr_vehicle": "QR-VEH-KA14E8801",
            "photo": "https://api.dicebear.com/7.x/initials/svg?seed=Vinay%20Kulkarni&backgroundColor=6d28d9",
        },
        {
            "name": "Santhosh Hegde",
            "phone": "+91-9845109044",
            "email": "santhosh.h@auto.in",
            "reg_id": "SMG-DRV-1008",
            "dl_number": "KA14-2015-0090443",
            "dl_expiry": today + timedelta(days=330),
            "address": "Nehru Nagar, Shivamogga",
            "approval_status": "SUSPENDED",
            "qr_driver": "QR-DRV-SMG-1008",
            "reg_number": "KA-14-F-9044",
            "rc_number": "RC-KA14-2017-9044",
            "ins_exp": today - timedelta(days=10),  # Expired
            "fit_exp": today + timedelta(days=90),
            "perm_exp": today + timedelta(days=110),
            "qr_vehicle": "QR-VEH-KA14F9044",
            "photo": "https://api.dicebear.com/7.x/initials/svg?seed=Santhosh%20Hegde&backgroundColor=b91c1c",
        },
        {
            "name": "Basavarajappa M.",
            "phone": "+91-9845102156",
            "email": "basava.m@auto.in",
            "reg_id": "SMG-DRV-1009",
            "dl_number": "KA14-2020-0021569",
            "dl_expiry": today + timedelta(days=750),
            "address": "Alkola Circle, Shivamogga",
            "approval_status": "APPROVED",
            "qr_driver": "QR-DRV-SMG-1009",
            "reg_number": "KA-14-G-2156",
            "rc_number": "RC-KA14-2021-2156",
            "ins_exp": today + timedelta(days=260),
            "fit_exp": today + timedelta(days=310),
            "perm_exp": today + timedelta(days=365),
            "qr_vehicle": "QR-VEH-KA14G2156",
            "photo": "https://api.dicebear.com/7.x/initials/svg?seed=Basavarajappa%20M&backgroundColor=0f766e",
        },
    ]

    drivers = []
    vehicles = []
    for spec in driver_specs:
        du = User(
            name=spec["name"],
            phone=spec["phone"],
            email=spec["email"],
            password_hash=hash_password("driver123"),
            role="DRIVER",
        )
        db.add(du)
        db.flush()

        drv = Driver(
            user_id=du.id,
            reg_id=spec["reg_id"],
            photo_url=spec["photo"],
            dl_number=spec["dl_number"],
            dl_expiry=spec["dl_expiry"],
            address=spec["address"],
            approval_status=spec["approval_status"],
            qr_token_id=spec["qr_driver"],
        )
        db.add(drv)
        db.flush()

        veh = Vehicle(
            driver_id=drv.id,
            reg_number=spec["reg_number"],
            vehicle_type="Three-Wheeler Auto (LPG/CNG)",
            rc_number=spec["rc_number"],
            insurance_expiry=spec["ins_exp"],
            fitness_expiry=spec["fit_exp"],
            permit_expiry=spec["perm_exp"],
            approval_status=spec["approval_status"],
            qr_token_id=spec["qr_vehicle"],
        )
        db.add(veh)
        db.flush()

        doc_status = "PENDING" if spec["approval_status"] == "PENDING" else "APPROVED"
        verifier = None if doc_status == "PENDING" else officer1.id
        db.add_all([
            Document(
                entity_type="DRIVER",
                entity_id=drv.id,
                doc_type="DL",
                file_url=f"/uploads/demo_{spec['reg_id']}_dl.pdf",
                extracted_text=f"DL No: {spec['dl_number']} Valid Till: {spec['dl_expiry'].isoformat()}",
                verified_by=verifier,
                status=doc_status,
            ),
            Document(
                entity_type="VEHICLE",
                entity_id=veh.id,
                doc_type="RC",
                file_url=f"/uploads/demo_{spec['reg_number']}_rc.pdf",
                extracted_text=f"RC No: {spec['rc_number']} Reg: {spec['reg_number']}",
                verified_by=verifier,
                status=doc_status,
            ),
            Document(
                entity_type="VEHICLE",
                entity_id=veh.id,
                doc_type="INSURANCE",
                file_url=f"/uploads/demo_{spec['reg_number']}_ins.pdf",
                extracted_text=f"Insurance Valid Till: {spec['ins_exp'].isoformat()}",
                verified_by=verifier,
                status=doc_status,
            ),
        ])
        drivers.append(drv)
        vehicles.append(veh)

    # 5. Night-Duty Permits
    # #1 Compliant KA-14-A-4821 -> ACTIVE
    p1_until = now + timedelta(days=60)
    p1 = NightDutyPermit(
        permit_number="SMG-NDP-2026-001",
        driver_id=drivers[0].id,
        vehicle_id=vehicles[0].id,
        valid_from=now - timedelta(days=30),
        valid_until=p1_until,
        operating_zone="Railway Station - KSRTC - McGann Corridor",
        status="ACTIVE",
        qr_signature=sign_night_permit("SMG-NDP-2026-001", drivers[0].id, vehicles[0].id, p1_until.isoformat()),
        approved_by=officer1.id,
        remarks="Verified clean record. Approved for night shift (22:00 - 05:00).",
    )
    # #2 Non-Compliant KA-14-B-7732 -> EXPIRED
    p2_until = now - timedelta(days=12)
    p2 = NightDutyPermit(
        permit_number="SMG-NDP-2026-002",
        driver_id=drivers[1].id,
        vehicle_id=vehicles[1].id,
        valid_from=now - timedelta(days=102),
        valid_until=p2_until,
        operating_zone="Private Bus Stand - Savlanga Road",
        status="EXPIRED",
        qr_signature=sign_night_permit("SMG-NDP-2026-002", drivers[1].id, vehicles[1].id, p2_until.isoformat()),
        approved_by=officer1.id,
        remarks="Permit validity elapsed; renewal pending.",
    )
    # #3 Pending Night-Duty Permit for KA-14-D-3345
    p3_until = now + timedelta(days=90)
    p3 = NightDutyPermit(
        permit_number="SMG-NDP-2026-003",
        driver_id=drivers[3].id,
        vehicle_id=vehicles[3].id,
        valid_from=now,
        valid_until=p3_until,
        operating_zone="McGann Hospital - Vidyanagar",
        status="PENDING",
        qr_signature=sign_night_permit("SMG-NDP-2026-003", drivers[3].id, vehicles[3].id, p3_until.isoformat()),
        remarks="Awaiting officer verification.",
    )
    # #4 Imran Khan KA-14-A-5512 -> ACTIVE
    p4_until = now + timedelta(days=45)
    p4 = NightDutyPermit(
        permit_number="SMG-NDP-2026-004",
        driver_id=drivers[4].id,
        vehicle_id=vehicles[4].id,
        valid_from=now - timedelta(days=15),
        valid_until=p4_until,
        operating_zone="KSRTC Bus Stand - Sahyadri College",
        status="ACTIVE",
        qr_signature=sign_night_permit("SMG-NDP-2026-004", drivers[4].id, vehicles[4].id, p4_until.isoformat()),
        approved_by=officer2.id,
    )
    # #5 Basavarajappa KA-14-G-2156 -> ACTIVE
    p5_until = now + timedelta(days=75)
    p5 = NightDutyPermit(
        permit_number="SMG-NDP-2026-005",
        driver_id=drivers[8].id,
        vehicle_id=vehicles[8].id,
        valid_from=now - timedelta(days=10),
        valid_until=p5_until,
        operating_zone="Railway Station - Vidyanagar",
        status="ACTIVE",
        qr_signature=sign_night_permit("SMG-NDP-2026-005", drivers[8].id, vehicles[8].id, p5_until.isoformat()),
        approved_by=officer1.id,
    )
    db.add_all([p1, p2, p3, p4, p5])

    # 6. Sample Prepaid Trips
    trips = [
        PrepaidTrip(
            receipt_code="SMG-RCP-20261229-A101",
            stand_id=stands[0].id,
            vehicle_id=vehicles[0].id,
            pickup="Shivamogga Town Railway Station",
            destination="McGann District Hospital",
            distance_km=3.2,
            is_night=False,
            waiting_minutes=0,
            estimated_fare=65.5,
            created_at=now - timedelta(hours=4),
        ),
        PrepaidTrip(
            receipt_code="SMG-RCP-20261229-B202",
            stand_id=stands[1].id,
            vehicle_id=vehicles[4].id,
            pickup="KSRTC Bus Stand",
            destination="Vidyanagar Circle",
            distance_km=4.5,
            is_night=True,
            waiting_minutes=0,
            estimated_fare=127.5,
            created_at=now - timedelta(hours=14),
        ),
        PrepaidTrip(
            receipt_code="SMG-RCP-20261228-C303",
            stand_id=stands[2].id,
            vehicle_id=vehicles[1].id,
            pickup="Private Bus Stand",
            destination="Sahyadri College",
            distance_km=3.8,
            is_night=True,
            waiting_minutes=0,
            estimated_fare=111.75,
            created_at=now - timedelta(days=1),
        ),
    ]
    db.add_all(trips)

    # 7. Sample Inspections & Violations
    insp1 = Inspection(
        officer_id=officer1.id,
        driver_id=drivers[0].id,
        vehicle_id=vehicles[0].id,
        location_text="Shivamogga Town Railway Station Booth",
        lat=13.9325,
        lng=75.5768,
        permit_verified=True,
        docs_verified=True,
        remarks="Routine night-check passed. All documents and QR valid.",
        inspected_at=now - timedelta(hours=3),
    )
    insp2 = Inspection(
        officer_id=officer2.id,
        driver_id=drivers[1].id,
        vehicle_id=vehicles[1].id,
        location_text="Savlanga Road Checkpost",
        lat=13.9288,
        lng=75.5701,
        permit_verified=False,
        docs_verified=True,
        remarks="Operating at 11:30 PM with expired night-duty permit.",
        inspected_at=now - timedelta(days=2),
    )
    insp3 = Inspection(
        officer_id=officer1.id,
        driver_id=drivers[7].id,
        vehicle_id=vehicles[7].id,
        location_text="Nehru Nagar Main Junction",
        lat=13.9362,
        lng=75.5625,
        permit_verified=False,
        docs_verified=False,
        remarks="Expired insurance and repeated refusal complaints.",
        inspected_at=now - timedelta(days=5),
    )
    db.add_all([insp1, insp2, insp3])
    db.flush()

    v1 = Violation(
        inspection_id=insp2.id,
        driver_id=drivers[1].id,
        vehicle_id=vehicles[1].id,
        violation_type="Expired Night-Duty Permit",
        severity="HIGH",
        action_taken="NOTICE",
        fine_amount=500.0,
        verified_by_officer=True,
        created_at=now - timedelta(days=2),
    )
    v2 = Violation(
        inspection_id=insp3.id,
        driver_id=drivers[7].id,
        vehicle_id=vehicles[7].id,
        violation_type="Expired Insurance & Misconduct",
        severity="HIGH",
        action_taken="SUSPENSION",
        fine_amount=1500.0,
        verified_by_officer=True,
        created_at=now - timedelta(days=5),
    )
    db.add_all([v1, v2])

    # 8. Sample Complaints (including 2 prior fare complaints on KA-14-B-7732!)
    complaints = [
        Complaint(
            ticket_number="SMG-CMP-2026-001",
            citizen_name="Ananya Rao",
            citizen_phone="+91-9900112233",
            vehicle_reg_number="KA-14-B-7732",
            trip_receipt_code="SMG-RCP-20261228-C303",
            description="Driver demanded Rs 180 instead of prepaid Rs 97 from Private Bus Stand to Sahyadri College at 11 PM.",
            auto_category="Overcharging",
            priority="HIGH",
            status="OPEN",
            assigned_officer_id=officer1.id,
            created_at=now - timedelta(days=1),
            updated_at=now - timedelta(days=1),
        ),
        Complaint(
            ticket_number="SMG-CMP-2026-002",
            citizen_name="Karthik S.",
            citizen_phone="+91-9900445566",
            vehicle_reg_number="KA-14-B-7732",
            description="Auto driver overcharged and refused to honor prepaid booth tariff near KSRTC stand.",
            auto_category="Overcharging",
            priority="MEDIUM",
            status="IN_PROGRESS",
            assigned_officer_id=officer2.id,
            created_at=now - timedelta(days=3),
            updated_at=now - timedelta(days=2),
        ),
        Complaint(
            ticket_number="SMG-CMP-2026-003",
            citizen_name="Meera Bhat",
            citizen_phone="+91-9900778899",
            vehicle_reg_number="KA-14-F-9044",
            description="Rude behaviour and refused short ride near McGann Hospital at night.",
            auto_category="Misconduct",
            priority="HIGH",
            status="RESOLVED",
            assigned_officer_id=officer1.id,
            resolution_notes="Vehicle inspected and driver suspended pending compliance renewal.",
            created_at=now - timedelta(days=6),
            updated_at=now - timedelta(days=5),
        ),
    ]
    db.add_all(complaints)

    # 9. Human-in-the-Loop Intelligence Alerts
    alerts = [
        IntelligenceAlert(
            alert_type="REPEAT_OFFENDER",
            driver_id=drivers[1].id,
            vehicle_id=vehicles[1].id,
            title="Repeat Offender Flagged: KA-14-B-7732",
            description="Vehicle KA-14-B-7732 has 2 fare complaints and an expired Night-Duty Permit (SMG-NDP-2026-002). Requires Officer verification before enforcement action.",
            severity="HIGH",
            status="PENDING_REVIEW",
            created_at=now - timedelta(hours=6),
        ),
        IntelligenceAlert(
            alert_type="EXPIRING_DOCUMENT",
            driver_id=drivers[6].id,
            vehicle_id=vehicles[6].id,
            title="Insurance expiring soon: KA-14-E-8801",
            description=f"Insurance for KA-14-E-8801 expires on {(today + timedelta(days=8)).isoformat()}. Notify driver for renewal.",
            severity="MEDIUM",
            status="PENDING_REVIEW",
            created_at=now - timedelta(hours=5),
        ),
    ]
    db.add_all(alerts)

    # 10. Passenger Queue Tokens & Sample SOS Safety Record
    q1 = StandQueueToken(
        token_code="Q-SHI-001",
        stand_id=stands[0].id,
        passenger_name="Deepa Hegde",
        passenger_phone="+91-9845501122",
        destination="McGann District Hospital",
        distance_km=3.2,
        passengers_count=2,
        is_priority_lane=True,
        priority_reason="Medical / Senior Citizen Priority",
        estimated_fare=65.5,
        estimated_wait_mins=2,
        status="WAITING",
        created_at=now - timedelta(minutes=6),
    )
    q2 = StandQueueToken(
        token_code="Q-SHI-002",
        stand_id=stands[0].id,
        passenger_name="Harish Kumar",
        passenger_phone="+91-9845503344",
        destination="Vidyanagar Circle",
        distance_km=4.8,
        passengers_count=1,
        is_priority_lane=False,
        estimated_fare=89.5,
        estimated_wait_mins=5,
        status="WAITING",
        created_at=now - timedelta(minutes=3),
    )
    q3 = StandQueueToken(
        token_code="Q-KSR-003",
        stand_id=stands[1].id,
        passenger_name="Lakshmi N.",
        passenger_phone="+91-9845507788",
        destination="Sahyadri College",
        distance_km=4.1,
        passengers_count=1,
        is_priority_lane=False,
        assigned_vehicle_id=vehicles[0].id,
        estimated_fare=79.0,
        estimated_wait_mins=2,
        status="DISPATCHED",
        created_at=now - timedelta(minutes=10),
        boarded_at=now - timedelta(minutes=2),
    )
    db.add_all([q1, q2, q3])

    sos1 = SOSAlert(
        alert_code="SOS-SMG-001",
        citizen_name="Shreya M.",
        citizen_phone="+91-9900887766",
        vehicle_reg_number="KA-14-B-7732",
        lat=13.9285,
        lng=75.5702,
        trigger_type="NIGHT_SAFETY_CHECK",
        notes="Resolved demo SOS check near Private Bus Stand.",
        status="RESOLVED",
        responding_officer_id=officer1.id,
        created_at=now - timedelta(days=1),
        resolved_at=now - timedelta(days=1) + timedelta(minutes=12),
    )
    db.add(sos1)

    # 11. Notifications & Audit Trail
    dispatch_notification(
        db,
        title="Night-Duty Permit Active",
        message="Your Night-Duty Permit SMG-NDP-2026-001 for KA-14-A-4821 is active.",
        recipient_user_id=drivers[0].user_id,
        recipient_phone=drivers[0].user.phone,
    )
    dispatch_notification(
        db,
        title="Night-Duty Permit Expired",
        message="Permit SMG-NDP-2026-002 for KA-14-B-7732 has expired. Renew online immediately.",
        recipient_user_id=drivers[1].user_id,
        recipient_phone=drivers[1].user.phone,
    )

    log_audit(
        db,
        action="SYSTEM_SEED_INITIALIZED",
        target_type="DATABASE",
        target_id="SHIVAMOGGA_KA14",
        details={"stands": len(stands), "drivers": len(drivers), "permits": 5},
        actor=admin,
    )
    db.commit()
    ensure_demo_passengers_seeded(db)


def ensure_demo_passengers_seeded(db: Session) -> None:
    """Idempotently seed 4 demo passenger accounts and mock ride/queue/grievance records."""
    now = utcnow()
    passenger_specs = [
        ("Ananya Rao", "+91-9900112233", "ananya.passenger@citizen.in"),
        ("Deepa Hegde", "+91-9845501122", "deepa.passenger@citizen.in"),
        ("Harish Kumar", "+91-9845503344", "harish.passenger@citizen.in"),
        ("Lakshmi N.", "+91-9845507788", "lakshmi.passenger@citizen.in"),
        ("Kavya Murthy", "9845123401", "kavya.citizen@shivamogga.in"),
        ("Prashanth Shetty", "9845123402", "prashanth.citizen@shivamogga.in"),
        ("Meena Kumari", "9845123403", "meena.citizen@shivamogga.in"),
        ("Darshan Gowda", "9845123404", "darshan.citizen@shivamogga.in"),
    ]
    created_any = False
    for name, phone, email in passenger_specs:
        if not db.query(User).filter(User.email == email).first():
            db.add(
                User(
                    name=name,
                    phone=phone,
                    email=email,
                    password_hash=hash_password("passenger123"),
                    role="PASSENGER",
                    is_active=True,
                )
            )
            created_any = True
    if created_any:
        db.flush()

    stands = db.query(AutoStand).order_by(AutoStand.id.asc()).all()
    veh = db.query(Vehicle).filter(Vehicle.approval_status == "APPROVED").order_by(Vehicle.id.asc()).first()
    if (
        stands
        and veh
        and not db.query(PrepaidBooking).filter(PrepaidBooking.booking_code == "BK-SMG-1001").first()
        and not db.query(FareEstimate).filter(FareEstimate.estimate_code == "EST-DEMO-1001").first()
        and not db.query(OfficialFareReceipt).filter(OfficialFareReceipt.receipt_code == "RCP-SMG-DEMO1").first()
    ):
        stand0 = stands[0]
        est1 = FareEstimate(
            estimate_code="EST-DEMO-1001",
            stand_id=stand0.id,
            pickup=stand0.name,
            destination="McGann District Hospital",
            distance_km=1.6,
            is_night=False,
            waiting_minutes=0,
            base_fare=40.0,
            distance_fare=1.5,
            waiting_fare=0.0,
            night_surcharge=0.0,
            estimated_fare=41.5,
            govt_fee_inr=1.0,
            govt_order_id="order_demo_g1001",
            govt_payment_status="PAID",
            created_at=now - timedelta(days=1),
        )
        db.add(est1)
        db.flush()
        rcp1 = OfficialFareReceipt(
            receipt_code="RCP-SMG-DEMO1",
            estimate_id=est1.id,
            stand_id=stand0.id,
            pickup=stand0.name,
            destination="McGann District Hospital",
            distance_km=1.6,
            is_night=False,
            official_fare=41.5,
            govt_fee_paid=1.0,
            govt_fee_label="₹1 PAID",
            govt_order_id="order_demo_g1001",
            govt_transaction_id="pay_demo_g1001",
            govt_signature="demo-seed-sig-1001",
            ride_order_id="order_demo_r1001",
            booking_used=True,
            expires_at=now + timedelta(minutes=15),
            created_at=now - timedelta(days=1),
        )
        db.add(rcp1)
        db.flush()
        db.add(
            PrepaidBooking(
                booking_code="BK-SMG-1001",
                receipt_id=rcp1.id,
                vehicle_id=veh.id,
                driver_id=veh.driver_id,
                passenger_name="Ananya Rao",
                passenger_phone="+91-9900112233",
                ride_fare_amount=41.5,
                ride_order_id="order_demo_r1001",
                ride_transaction_id="pay_demo_r1001",
                ride_payment_status="PAID",
                ride_otp="4821",
                status="COMPLETED",
                created_at=now - timedelta(days=1),
            )
        )

    if (
        stands
        and veh
        and not db.query(PrepaidBooking).filter(PrepaidBooking.booking_code == "BK-SMG-1002").first()
        and not db.query(FareEstimate).filter(FareEstimate.estimate_code == "EST-DEMO-1002").first()
        and not db.query(OfficialFareReceipt).filter(OfficialFareReceipt.receipt_code == "RCP-SMG-DEMO2").first()
    ):
        stand1 = stands[1] if len(stands) > 1 else stands[0]
        est2 = FareEstimate(
            estimate_code="EST-DEMO-1002",
            stand_id=stand1.id,
            pickup=stand1.name,
            destination="Sahyadri College",
            distance_km=2.8,
            is_night=False,
            waiting_minutes=0,
            base_fare=40.0,
            distance_fare=19.5,
            waiting_fare=0.0,
            night_surcharge=0.0,
            estimated_fare=59.5,
            govt_fee_inr=1.0,
            govt_order_id="order_demo_g1002",
            govt_payment_status="PAID",
            created_at=now - timedelta(hours=3),
        )
        db.add(est2)
        db.flush()
        rcp2 = OfficialFareReceipt(
            receipt_code="RCP-SMG-DEMO2",
            estimate_id=est2.id,
            stand_id=stand1.id,
            pickup=stand1.name,
            destination="Sahyadri College",
            distance_km=2.8,
            is_night=False,
            official_fare=59.5,
            govt_fee_paid=1.0,
            govt_fee_label="₹1 PAID",
            govt_order_id="order_demo_g1002",
            govt_transaction_id="pay_demo_g1002",
            govt_signature="demo-seed-sig-1002",
            ride_order_id="order_demo_r1002",
            booking_used=True,
            expires_at=now + timedelta(minutes=15),
            created_at=now - timedelta(hours=3),
        )
        db.add(rcp2)
        db.flush()
        db.add(
            PrepaidBooking(
                booking_code="BK-SMG-1002",
                receipt_id=rcp2.id,
                vehicle_id=veh.id,
                driver_id=veh.driver_id,
                passenger_name="Harish Kumar",
                passenger_phone="+91-9845503344",
                ride_fare_amount=59.5,
                ride_order_id="order_demo_r1002",
                ride_transaction_id="pay_demo_r1002",
                ride_payment_status="PAID",
                ride_otp="7392",
                status="CONFIRMED",
                created_at=now - timedelta(hours=3),
            )
        )

    if not db.query(Complaint).filter(Complaint.ticket_number == "CMP-SMG-2026-099").first():
        db.add(
            Complaint(
                ticket_number="CMP-SMG-2026-099",
                citizen_name="Deepa Hegde",
                citizen_phone="+91-9845501122",
                vehicle_reg_number="KA-14-B-7732",
                description="Requested ₹150 instead of prepaid ₹65.50 near Railway Station.",
                auto_category="Overcharging",
                priority="HIGH",
                status="IN_PROGRESS",
                created_at=now - timedelta(hours=12),
                updated_at=now - timedelta(hours=10),
            )
        )

    db.commit()
