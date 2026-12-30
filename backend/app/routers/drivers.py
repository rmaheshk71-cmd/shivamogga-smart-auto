import os
import uuid
from datetime import date
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.audit import log_audit
from app.config import get_settings
from app.database import get_db
from app.models import (
    Document,
    Driver,
    Inspection,
    NightDutyPermit,
    User,
    Vehicle,
    Violation,
)
from app.schemas import (
    ApprovalActionRequest,
    DocumentActionRequest,
    DocumentOut,
    DriverOut,
    DriverRegisterRequest,
    VehicleCreateRequest,
    VehicleOut,
)
from app.security import (
    create_access_token,
    get_current_user,
    hash_password,
    require_roles,
    sign_qr_token,
)
from app.services.notifications import dispatch_notification
from app.services.ocr_service import extract_document_fields

router = APIRouter(prefix="/api/drivers", tags=["Drivers, Vehicles & Documents"])
settings = get_settings()


def _save_upload(file: UploadFile, content: bytes) -> str:
    ext = os.path.splitext(file.filename or "")[1] or ".bin"
    safe_name = f"{uuid.uuid4().hex}{ext}"
    dest = os.path.join(settings.UPLOAD_DIR, safe_name)
    with open(dest, "wb") as f:
        f.write(content)
    return f"/uploads/{safe_name}"


def _serialize_driver(drv: Driver) -> DriverOut:
    return DriverOut(
        id=drv.id,
        user_id=drv.user_id,
        reg_id=drv.reg_id,
        photo_url=drv.photo_url,
        dl_number=drv.dl_number,
        dl_expiry=drv.dl_expiry,
        address=drv.address,
        approval_status=drv.approval_status,
        qr_token_id=drv.qr_token_id,
        signed_qr_token=sign_qr_token(drv.qr_token_id, "DRIVER"),
        user_name=drv.user.name if drv.user else None,
        user_phone=drv.user.phone if drv.user else None,
        user_email=drv.user.email if drv.user else None,
        created_at=drv.created_at,
    )


def _serialize_vehicle(veh: Vehicle) -> VehicleOut:
    return VehicleOut(
        id=veh.id,
        driver_id=veh.driver_id,
        reg_number=veh.reg_number,
        vehicle_type=veh.vehicle_type,
        rc_number=veh.rc_number,
        insurance_expiry=veh.insurance_expiry,
        fitness_expiry=veh.fitness_expiry,
        permit_expiry=veh.permit_expiry,
        approval_status=veh.approval_status,
        qr_token_id=veh.qr_token_id,
        signed_qr_token=sign_qr_token(veh.qr_token_id, "VEHICLE"),
        driver_name=veh.driver.user.name if veh.driver and veh.driver.user else None,
        driver_reg_id=veh.driver.reg_id if veh.driver else None,
        created_at=veh.created_at,
    )


@router.post("/upload-file")
async def upload_generic_file(file: UploadFile = File(...)):
    content = await file.read()
    file_url = _save_upload(file, content)
    return {"file_url": file_url, "filename": file.filename}


@router.post("/ocr-extract")
async def ocr_extract_document(
    doc_type: str = Form("DL"),
    file: UploadFile = File(...),
):
    content = await file.read()
    file_url = _save_upload(file, content)
    parsed = extract_document_fields(content, file.filename or "document.jpg", doc_type=doc_type)
    return {**parsed, "file_url": file_url}


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_driver_and_vehicle(payload: DriverRegisterRequest, db: Session = Depends(get_db)):
    email_norm = payload.email.strip().lower()
    if db.query(User).filter(User.email == email_norm).first():
        raise HTTPException(status_code=400, detail="Email is already registered")

    if payload.vehicle_reg_number:
        reg_norm = payload.vehicle_reg_number.strip().upper()
        if db.query(Vehicle).filter(Vehicle.reg_number == reg_norm).first():
            raise HTTPException(status_code=400, detail="Vehicle registration number already exists")

    user = User(
        name=payload.name.strip(),
        phone=payload.phone.strip(),
        email=email_norm,
        password_hash=hash_password(payload.password),
        role="DRIVER",
        is_active=True,
    )
    db.add(user)
    db.flush()

    next_num = 1001 + db.query(Driver).count()
    reg_id = f"SMG-DRV-{next_num}"
    while db.query(Driver).filter(Driver.reg_id == reg_id).first():
        next_num += 1
        reg_id = f"SMG-DRV-{next_num}"

    driver = Driver(
        user_id=user.id,
        reg_id=reg_id,
        photo_url=payload.photo_url
        or f"https://api.dicebear.com/7.x/initials/svg?seed={payload.name.strip()}&backgroundColor=0f766e",
        dl_number=payload.dl_number.strip().upper(),
        dl_expiry=payload.dl_expiry,
        address=payload.address,
        approval_status="PENDING",
        qr_token_id=f"QR-DRV-{uuid.uuid4().hex[:12].upper()}",
    )
    db.add(driver)
    db.flush()

    db.add(
        Document(
            entity_type="DRIVER",
            entity_id=driver.id,
            doc_type="DL",
            file_url="/uploads/submitted_dl_record.pdf",
            extracted_text=f"DL No: {driver.dl_number} Expiry: {driver.dl_expiry}",
            status="PENDING",
        )
    )

    vehicle_out = None
    if payload.vehicle_reg_number:
        reg_norm = payload.vehicle_reg_number.strip().upper()
        vehicle = Vehicle(
            driver_id=driver.id,
            reg_number=reg_norm,
            vehicle_type=payload.vehicle_type or "Three-Wheeler Auto (LPG/CNG)",
            rc_number=(payload.rc_number or f"RC-{reg_norm}").strip().upper(),
            insurance_expiry=payload.insurance_expiry or date(2027, 12, 31),
            fitness_expiry=payload.fitness_expiry or date(2027, 12, 31),
            permit_expiry=payload.permit_expiry or date(2028, 6, 30),
            approval_status="PENDING",
            qr_token_id=f"QR-VEH-{uuid.uuid4().hex[:12].upper()}",
        )
        db.add(vehicle)
        db.flush()
        db.add_all([
            Document(
                entity_type="VEHICLE",
                entity_id=vehicle.id,
                doc_type="RC",
                file_url="/uploads/submitted_rc_record.pdf",
                extracted_text=f"RC No: {vehicle.rc_number} Reg: {vehicle.reg_number}",
                status="PENDING",
            ),
            Document(
                entity_type="VEHICLE",
                entity_id=vehicle.id,
                doc_type="INSURANCE",
                file_url="/uploads/submitted_insurance_record.pdf",
                extracted_text=f"Insurance Valid Till: {vehicle.insurance_expiry}",
                status="PENDING",
            ),
        ])
        vehicle_out = _serialize_vehicle(vehicle)

    dispatch_notification(
        db,
        title="Registration Received",
        message=f"Your registration {driver.reg_id} is pending Traffic Police verification.",
        recipient_user_id=user.id,
        recipient_phone=user.phone,
    )
    log_audit(
        db,
        action="DRIVER_REGISTERED",
        target_type="DRIVER",
        target_id=driver.reg_id,
        details={"dl_number": driver.dl_number, "vehicle_reg": payload.vehicle_reg_number},
        actor=user,
    )
    db.commit()
    db.refresh(driver)

    token = create_access_token({"sub": str(user.id), "role": user.role})
    return {
        "access_token": token,
        "token_type": "bearer",
        "driver": _serialize_driver(driver),
        "vehicle": vehicle_out,
    }


@router.get("/me")
def get_my_driver_workspace(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("DRIVER")),
):
    driver = db.query(Driver).filter(Driver.user_id == current_user.id).first()
    if not driver:
        raise HTTPException(status_code=404, detail="Driver profile not found")

    vehicles = db.query(Vehicle).filter(Vehicle.driver_id == driver.id).all()
    vehicle_ids = [v.id for v in vehicles]
    docs = (
        db.query(Document)
        .filter(
            ((Document.entity_type == "DRIVER") & (Document.entity_id == driver.id))
            | ((Document.entity_type == "VEHICLE") & (Document.entity_id.in_(vehicle_ids or [-1])))
        )
        .order_by(Document.uploaded_at.desc())
        .all()
    )
    permits = (
        db.query(NightDutyPermit)
        .filter(NightDutyPermit.driver_id == driver.id)
        .order_by(NightDutyPermit.created_at.desc())
        .all()
    )
    violations = (
        db.query(Violation)
        .filter(Violation.driver_id == driver.id)
        .order_by(Violation.created_at.desc())
        .all()
    )
    inspections = (
        db.query(Inspection)
        .filter(Inspection.driver_id == driver.id)
        .order_by(Inspection.inspected_at.desc())
        .all()
    )

    return {
        "driver": _serialize_driver(driver),
        "vehicles": [_serialize_vehicle(v) for v in vehicles],
        "documents": [DocumentOut.model_validate(d) for d in docs],
        "permits": [
            {
                "id": p.id,
                "permit_number": p.permit_number,
                "valid_from": p.valid_from,
                "valid_until": p.valid_until,
                "operating_zone": p.operating_zone,
                "status": p.status,
                "qr_signature": p.qr_signature,
                "vehicle_id": p.vehicle_id,
            }
            for p in permits
        ],
        "violations": [
            {
                "id": v.id,
                "violation_type": v.violation_type,
                "severity": v.severity,
                "action_taken": v.action_taken,
                "fine_amount": v.fine_amount,
                "created_at": v.created_at,
            }
            for v in violations
        ],
        "inspections": [
            {
                "id": i.id,
                "location_text": i.location_text,
                "permit_verified": i.permit_verified,
                "docs_verified": i.docs_verified,
                "remarks": i.remarks,
                "inspected_at": i.inspected_at,
            }
            for i in inspections
        ],
    }


@router.post("/vehicles", response_model=VehicleOut, status_code=status.HTTP_201_CREATED)
def add_vehicle(
    payload: VehicleCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("DRIVER", "OFFICER", "ADMIN")),
):
    reg_norm = payload.reg_number.strip().upper()
    if db.query(Vehicle).filter(Vehicle.reg_number == reg_norm).first():
        raise HTTPException(status_code=400, detail="Vehicle registration number already exists")

    if current_user.role == "DRIVER":
        driver = db.query(Driver).filter(Driver.user_id == current_user.id).first()
        if not driver:
            raise HTTPException(status_code=404, detail="Driver profile not found")
    else:
        if not payload.driver_id:
            raise HTTPException(status_code=400, detail="driver_id is required")
        driver = db.query(Driver).filter(Driver.id == payload.driver_id).first()
        if not driver:
            raise HTTPException(status_code=404, detail="Driver not found")

    vehicle = Vehicle(
        driver_id=driver.id,
        reg_number=reg_norm,
        vehicle_type=payload.vehicle_type,
        rc_number=payload.rc_number.strip().upper(),
        insurance_expiry=payload.insurance_expiry,
        fitness_expiry=payload.fitness_expiry,
        permit_expiry=payload.permit_expiry,
        approval_status="PENDING",
        qr_token_id=f"QR-VEH-{uuid.uuid4().hex[:12].upper()}",
    )
    db.add(vehicle)
    db.flush()

    db.add(
        Document(
            entity_type="VEHICLE",
            entity_id=vehicle.id,
            doc_type="RC",
            file_url="/uploads/submitted_rc_record.pdf",
            extracted_text=f"RC No: {vehicle.rc_number} Reg: {vehicle.reg_number}",
            status="PENDING",
        )
    )
    log_audit(
        db,
        action="VEHICLE_REGISTERED",
        target_type="VEHICLE",
        target_id=vehicle.reg_number,
        details={"driver_reg_id": driver.reg_id, "rc_number": vehicle.rc_number},
        actor=current_user,
    )
    db.commit()
    db.refresh(vehicle)
    return _serialize_vehicle(vehicle)


@router.post("/documents", response_model=DocumentOut, status_code=status.HTTP_201_CREATED)
async def upload_document(
    entity_type: str = Form(...),
    entity_id: int = Form(...),
    doc_type: str = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    content = await file.read()
    file_url = _save_upload(file, content)
    parsed = extract_document_fields(content, file.filename or "doc.jpg", doc_type=doc_type)

    doc = Document(
        entity_type=entity_type.upper(),
        entity_id=entity_id,
        doc_type=doc_type.upper(),
        file_url=file_url,
        extracted_text=parsed["extracted_text"],
        status="PENDING",
    )
    db.add(doc)
    db.flush()
    log_audit(
        db,
        action="DOCUMENT_UPLOADED",
        target_type="DOCUMENT",
        target_id=doc.id,
        details={"entity_type": doc.entity_type, "entity_id": doc.entity_id, "doc_type": doc.doc_type},
        actor=current_user,
    )
    db.commit()
    db.refresh(doc)
    return doc


@router.get("/", response_model=List[DriverOut])
def list_drivers(
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    q = db.query(Driver)
    if status_filter:
        q = q.filter(Driver.approval_status == status_filter.upper())
    drivers = q.order_by(Driver.id.desc()).all()
    return [_serialize_driver(d) for d in drivers]


@router.get("/vehicles", response_model=List[VehicleOut])
def list_vehicles(
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    q = db.query(Vehicle)
    if status_filter:
        q = q.filter(Vehicle.approval_status == status_filter.upper())
    vehicles = q.order_by(Vehicle.id.desc()).all()
    return [_serialize_vehicle(v) for v in vehicles]


@router.get("/documents/queue")
def list_document_queue(
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    q = db.query(Document)
    if status_filter:
        q = q.filter(Document.status == status_filter.upper())
    docs = q.order_by(Document.uploaded_at.desc()).all()
    results: List[Dict[str, Any]] = []
    for d in docs:
        entity_label = f"{d.entity_type} #{d.entity_id}"
        owner_name = ""
        if d.entity_type == "DRIVER":
            drv = db.query(Driver).filter(Driver.id == d.entity_id).first()
            if drv:
                entity_label = drv.reg_id
                owner_name = drv.user.name if drv.user else ""
        elif d.entity_type == "VEHICLE":
            veh = db.query(Vehicle).filter(Vehicle.id == d.entity_id).first()
            if veh:
                entity_label = veh.reg_number
                owner_name = veh.driver.user.name if veh.driver and veh.driver.user else ""
        results.append(
            {
                "id": d.id,
                "entity_type": d.entity_type,
                "entity_id": d.entity_id,
                "entity_label": entity_label,
                "owner_name": owner_name,
                "doc_type": d.doc_type,
                "file_url": d.file_url,
                "extracted_text": d.extracted_text,
                "verified_by": d.verified_by,
                "status": d.status,
                "remarks": d.remarks,
                "uploaded_at": d.uploaded_at,
            }
        )
    return results


@router.patch("/documents/{doc_id}", response_model=DocumentOut)
def verify_document(
    doc_id: int,
    payload: DocumentActionRequest,
    db: Session = Depends(get_db),
    officer: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    doc = db.query(Document).filter(Document.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if payload.status not in ("APPROVED", "REJECTED", "RENEWAL_REQUESTED"):
        raise HTTPException(status_code=400, detail="Invalid document status")

    doc.status = payload.status
    doc.verified_by = officer.id
    doc.remarks = payload.remarks
    log_audit(
        db,
        action=f"DOCUMENT_{payload.status}",
        target_type="DOCUMENT",
        target_id=doc.id,
        details={"doc_type": doc.doc_type, "entity_type": doc.entity_type, "entity_id": doc.entity_id, "remarks": payload.remarks},
        actor=officer,
    )
    db.commit()
    db.refresh(doc)
    return doc


@router.patch("/{driver_id}/approval", response_model=DriverOut)
def approve_or_reject_driver(
    driver_id: int,
    payload: ApprovalActionRequest,
    db: Session = Depends(get_db),
    officer: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    driver = db.query(Driver).filter(Driver.id == driver_id).first()
    if not driver:
        raise HTTPException(status_code=404, detail="Driver not found")
    if payload.status not in ("APPROVED", "REJECTED", "SUSPENDED"):
        raise HTTPException(status_code=400, detail="Invalid status")

    prev = driver.approval_status
    driver.approval_status = payload.status

    # Also update driver's pending vehicles & documents when approving/rejecting
    for v in driver.vehicles:
        if payload.status == "APPROVED" and v.approval_status == "PENDING":
            v.approval_status = "APPROVED"
        elif payload.status in ("SUSPENDED", "REJECTED"):
            v.approval_status = payload.status

    if payload.status == "APPROVED":
        pending_docs = (
            db.query(Document)
            .filter(Document.entity_type == "DRIVER", Document.entity_id == driver.id, Document.status == "PENDING")
            .all()
        )
        for pd in pending_docs:
            pd.status = "APPROVED"
            pd.verified_by = officer.id

    if driver.user:
        dispatch_notification(
            db,
            title=f"Driver Registration {payload.status}",
            message=f"Registration {driver.reg_id} status updated to {payload.status}. {payload.remarks or ''}".strip(),
            recipient_user_id=driver.user_id,
            recipient_phone=driver.user.phone,
        )

    log_audit(
        db,
        action=f"DRIVER_{payload.status}",
        target_type="DRIVER",
        target_id=driver.reg_id,
        details={"previous": prev, "new": payload.status, "remarks": payload.remarks},
        actor=officer,
    )
    db.commit()
    db.refresh(driver)
    return _serialize_driver(driver)


@router.patch("/vehicles/{vehicle_id}/approval", response_model=VehicleOut)
def approve_or_reject_vehicle(
    vehicle_id: int,
    payload: ApprovalActionRequest,
    db: Session = Depends(get_db),
    officer: User = Depends(require_roles("OFFICER", "ADMIN")),
):
    vehicle = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    if payload.status not in ("APPROVED", "REJECTED", "SUSPENDED"):
        raise HTTPException(status_code=400, detail="Invalid status")

    prev = vehicle.approval_status
    vehicle.approval_status = payload.status
    log_audit(
        db,
        action=f"VEHICLE_{payload.status}",
        target_type="VEHICLE",
        target_id=vehicle.reg_number,
        details={"previous": prev, "new": payload.status, "remarks": payload.remarks},
        actor=officer,
    )
    db.commit()
    db.refresh(vehicle)
    return _serialize_vehicle(vehicle)


@router.post("/vehicles/{vehicle_id}/regenerate-qr", response_model=VehicleOut)
def regenerate_vehicle_qr(
    vehicle_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("ADMIN")),
):
    vehicle = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found")

    old_qid = vehicle.qr_token_id
    vehicle.qr_token_id = f"QR-VEH-{uuid.uuid4().hex[:12].upper()}"
    log_audit(
        db,
        action="QR_TOKEN_REGENERATED",
        target_type="VEHICLE",
        target_id=vehicle.reg_number,
        details={"old_qr_token_id": old_qid, "new_qr_token_id": vehicle.qr_token_id},
        actor=admin,
    )
    db.commit()
    db.refresh(vehicle)
    return _serialize_vehicle(vehicle)
