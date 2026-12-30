import csv
import io
from collections import Counter
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import (
    AuditLog,
    AutoStand,
    Complaint,
    Driver,
    Inspection,
    IntelligenceAlert,
    NightDutyPermit,
    Notification,
    OfficialFareReceipt,
    PrepaidBooking,
    PrepaidTrip,
    RideFeedback,
    SOSAlert,
    StandQueueToken,
    User,
    Vehicle,
    VehicleLiveStatus,
    Violation,
)
from app.security import get_current_user, require_roles
from app.services.intelligence import evaluate_permit_state

router = APIRouter(prefix="/api/analytics", tags=["Analytics, Reports, Notifications & Audit Logs"])


@router.get("/dashboard")
def get_dashboard_analytics(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    today = date.today()
    drivers = db.query(Driver).all()
    vehicles = db.query(Vehicle).all()
    stands = db.query(AutoStand).all()
    permits = db.query(NightDutyPermit).all()
    inspections = db.query(Inspection).all()
    violations = db.query(Violation).all()
    complaints = db.query(Complaint).all()
    trips = db.query(PrepaidTrip).all()
    active_sos = db.query(SOSAlert).filter(SOSAlert.status != "RESOLVED").all()
    queue_waiting_total = db.query(StandQueueToken).filter(StandQueueToken.status == "WAITING").count()
    available_autos_live = db.query(VehicleLiveStatus).filter(VehicleLiveStatus.availability_status == "AVAILABLE").count()
    official_receipts_count = db.query(OfficialFareReceipt).count()
    paid_bookings = db.query(PrepaidBooking).filter(PrepaidBooking.ride_payment_status == "PAID").all()
    prepaid_revenue_inr = round(sum(b.ride_fare_amount for b in paid_bookings), 2)
    feedbacks = db.query(RideFeedback).all()
    avg_ride_rating = round(sum(f.rating for f in feedbacks) / len(feedbacks), 2) if feedbacks else 5.0
    pending_alerts = (
        db.query(IntelligenceAlert)
        .filter(IntelligenceAlert.status == "PENDING_REVIEW")
        .order_by(IntelligenceAlert.created_at.desc())
        .all()
    )

    active_permits = 0
    expired_permits = 0
    pending_permits = 0
    for p in permits:
        eff, _ = evaluate_permit_state(p, db=db)
        if eff == "ACTIVE":
            active_permits += 1
        elif eff == "EXPIRED":
            expired_permits += 1
        elif eff == "PENDING":
            pending_permits += 1
    db.commit()

    inspections_today = sum(1 for i in inspections if i.inspected_at.date() == today)
    open_complaints = sum(1 for c in complaints if c.status in ("OPEN", "IN_PROGRESS"))
    resolved_complaints = sum(1 for c in complaints if c.status in ("RESOLVED", "CLOSED"))

    # Category charts
    comp_cats = Counter(c.auto_category for c in complaints)
    viol_cats = Counter(v.violation_type for v in violations)
    stand_trips = Counter(t.pickup for t in trips)

    # GIS Hotspots from Inspections + Violations + Complaints
    hotspots = []
    for i in inspections:
        if i.lat and i.lng:
            hotspots.append(
                {
                    "type": "INSPECTION" if (i.permit_verified and i.docs_verified) else "VIOLATION_HOTSPOT",
                    "label": i.location_text,
                    "vehicle": i.vehicle.reg_number if i.vehicle else "",
                    "lat": i.lat,
                    "lng": i.lng,
                    "permit_verified": i.permit_verified,
                }
            )

    # Suggested new stand demand areas in Shivamogga
    suggested_zones = [
        {"name": "Gopala Bus Stop (High Demand)", "lat": 13.9445, "lng": 75.5522, "demand_score": 88},
        {"name": "Kuvempu University Transit Point", "lat": 13.9128, "lng": 75.5812, "demand_score": 76},
    ]

    return {
        "kpis": {
            "total_drivers": len(drivers),
            "approved_drivers": sum(1 for d in drivers if d.approval_status == "APPROVED"),
            "pending_drivers": sum(1 for d in drivers if d.approval_status == "PENDING"),
            "approved_vehicles": sum(1 for v in vehicles if v.approval_status == "APPROVED"),
            "total_vehicles": len(vehicles),
            "active_night_permits": active_permits,
            "expired_night_permits": expired_permits,
            "pending_night_permits": pending_permits,
            "operational_stands": sum(1 for s in stands if s.status == "ACTIVE"),
            "total_stands": len(stands),
            "inspections_today": inspections_today,
            "total_inspections": len(inspections),
            "total_violations": len(violations),
            "open_complaints": open_complaints,
            "resolved_complaints": resolved_complaints,
            "total_prepaid_trips": len(trips),
            "pending_ai_alerts": len(pending_alerts),
            "active_sos_alerts": len(active_sos),
            "queue_waiting_total": queue_waiting_total,
            "available_autos_live": available_autos_live,
            "official_receipts_count": official_receipts_count,
            "prepaid_bookings_count": len(paid_bookings),
            "prepaid_revenue_inr": prepaid_revenue_inr,
            "avg_ride_rating": avg_ride_rating,
            "feedback_count": len(feedbacks),
        },
        "charts": {
            "complaints_by_category": [{"name": k, "count": v} for k, v in comp_cats.items()],
            "violations_by_type": [{"name": k, "count": v} for k, v in viol_cats.items()],
            "trips_by_stand": [{"name": k, "trips": v} for k, v in stand_trips.items()],
            "permit_breakdown": [
                {"name": "Active", "value": active_permits},
                {"name": "Expired", "value": expired_permits},
                {"name": "Pending", "value": pending_permits},
            ],
        },
        "gis": {
            "stands": [
                {
                    "id": s.id,
                    "name": s.name,
                    "area": s.area,
                    "lat": s.lat,
                    "lng": s.lng,
                    "capacity": s.capacity,
                    "status": s.status,
                }
                for s in stands
            ],
            "hotspots": hotspots,
            "suggested_zones": suggested_zones,
            "sos_pins": [
                {
                    "alert_code": s.alert_code,
                    "vehicle": s.vehicle_reg_number or "Unknown",
                    "lat": s.lat,
                    "lng": s.lng,
                    "status": s.status,
                }
                for s in active_sos
            ],
        },
        "pending_alerts": [
            {
                "id": a.id,
                "alert_type": a.alert_type,
                "title": a.title,
                "description": a.description,
                "severity": a.severity,
                "status": a.status,
                "driver_id": a.driver_id,
                "vehicle_id": a.vehicle_id,
                "created_at": a.created_at,
            }
            for a in pending_alerts
        ],
    }


@router.get("/reports/{report_type}")
def get_compliance_report(
    report_type: str,
    format: str = "json",
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    rtype = report_type.lower()
    rows = []

    if rtype == "drivers":
        for d in db.query(Driver).all():
            rows.append(
                {
                    "reg_id": d.reg_id,
                    "name": d.user.name if d.user else "",
                    "phone": d.user.phone if d.user else "",
                    "dl_number": d.dl_number,
                    "dl_expiry": d.dl_expiry.isoformat(),
                    "approval_status": d.approval_status,
                    "violations": len(d.violations),
                }
            )
    elif rtype == "vehicles":
        for v in db.query(Vehicle).all():
            rows.append(
                {
                    "reg_number": v.reg_number,
                    "driver_reg_id": v.driver.reg_id if v.driver else "",
                    "driver_name": v.driver.user.name if v.driver and v.driver.user else "",
                    "rc_number": v.rc_number,
                    "insurance_expiry": v.insurance_expiry.isoformat(),
                    "fitness_expiry": v.fitness_expiry.isoformat(),
                    "permit_expiry": v.permit_expiry.isoformat(),
                    "approval_status": v.approval_status,
                    "violations": len(v.violations),
                }
            )
    elif rtype == "stands":
        trips = db.query(PrepaidTrip).all()
        for s in db.query(AutoStand).all():
            s_trips = [t for t in trips if t.stand_id == s.id]
            rows.append(
                {
                    "id": s.id,
                    "name": s.name,
                    "area": s.area,
                    "capacity": s.capacity,
                    "status": s.status,
                    "total_trips": len(s_trips),
                    "total_fare_volume": round(sum(t.estimated_fare for t in s_trips), 2),
                }
            )
    elif rtype == "permits":
        for p in db.query(NightDutyPermit).all():
            eff, sig_ok = evaluate_permit_state(p, db=db)
            rows.append(
                {
                    "permit_number": p.permit_number,
                    "vehicle_reg_number": p.vehicle.reg_number if p.vehicle else "",
                    "driver_reg_id": p.driver.reg_id if p.driver else "",
                    "operating_zone": p.operating_zone,
                    "valid_from": p.valid_from.strftime("%Y-%m-%d"),
                    "valid_until": p.valid_until.strftime("%Y-%m-%d"),
                    "effective_status": eff,
                    "signature_valid": sig_ok,
                }
            )
        db.commit()
    else:
        raise HTTPException(status_code=400, detail="Unsupported report type. Use drivers, vehicles, stands, or permits.")

    if format.lower() == "csv":
        output = io.StringIO()
        if rows:
            writer = csv.DictWriter(output, fieldnames=list(rows[0].keys()))
            writer.writeheader()
            writer.writerows(rows)
        return Response(
            content=output.getvalue(),
            media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename=shivamogga_{rtype}_report.csv"},
        )

    return {"report_type": rtype, "count": len(rows), "rows": rows}


@router.get("/audit-logs")
def list_audit_logs(
    limit: int = 150,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("ADMIN", "OFFICER")),
):
    logs = db.query(AuditLog).order_by(AuditLog.timestamp.desc()).limit(limit).all()
    return [
        {
            "id": l.id,
            "actor_id": l.actor_id,
            "actor_role": l.actor_role,
            "action": l.action,
            "target_type": l.target_type,
            "target_id": l.target_id,
            "details_json": l.details_json,
            "timestamp": l.timestamp,
        }
        for l in logs
    ]


@router.get("/notifications")
def list_notifications(
    channel: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(Notification)
    if current_user.role == "DRIVER":
        q = q.filter(Notification.recipient_user_id == current_user.id)
    if channel:
        q = q.filter(Notification.channel == channel.upper())
    items = q.order_by(Notification.created_at.desc()).limit(80).all()
    return [
        {
            "id": n.id,
            "recipient_user_id": n.recipient_user_id,
            "channel": n.channel,
            "recipient_phone": n.recipient_phone,
            "title": n.title,
            "message": n.message,
            "is_read": n.is_read,
            "webhook_status": n.webhook_status,
            "created_at": n.created_at,
        }
        for n in items
    ]


@router.patch("/notifications/{notif_id}/read")
def mark_notification_read(
    notif_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    notif = db.query(Notification).filter(Notification.id == notif_id).first()
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    notif.is_read = True
    db.commit()
    return {"id": notif.id, "is_read": True}
