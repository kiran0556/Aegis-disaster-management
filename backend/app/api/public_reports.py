import os
import secrets
import uuid
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import decode_token
from app.models.public_report import PublicDisasterReport, PublicReportStatus
from app.models.user import User
from app.schemas.public_report import (
    PublicReportCreate,
    PublicReportCreatedResponse,
    PublicReportTrackResponse,
)
from app.services.ai_analysis import analyze_public_report
from app.services.geo_utils import reverse_geocode
from app.services.mission_service import (
    build_public_track_response,
    generate_report_code,
    hash_tracking_token,
    verify_tracking_token,
)
from app.services.operations_service import (
    create_notification,
    public_report_limiter,
    record_audit,
)
from app.services.realtime import ws_manager

router = APIRouter(prefix="/api/public", tags=["Public Reporting & Tracking"])

BACKEND_ROOT = Path(__file__).resolve().parents[2]
ALLOWED_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def _upload_dir() -> Path:
    path = BACKEND_ROOT / settings.upload_dir
    path.mkdir(parents=True, exist_ok=True)
    return path


def _validate_image_bytes(data: bytes, ext: str) -> bool:
    if ext in (".jpg", ".jpeg"):
        return data.startswith(b"\xff\xd8\xff")
    if ext == ".png":
        return data.startswith(b"\x89PNG\r\n\x1a\n")
    if ext == ".webp":
        return data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    return False


@router.get("/geocode/reverse")
def public_reverse_geocode(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
):
    """Best-effort free reverse geocoding via OpenStreetMap Nominatim."""
    addr = reverse_geocode(lat, lon)
    return {
        "latitude": lat,
        "longitude": lon,
        "address": addr or f"{lat:.5f}, {lon:.5f}",
        "geocoded": addr is not None,
    }


@router.post("/reports", response_model=PublicReportCreatedResponse, status_code=201)
def submit_public_report(
    payload: PublicReportCreate,
    request: Request,
    db: Session = Depends(get_db),
):
    """Public citizen disaster reporting endpoint (rate-limited, no login required)."""
    client_ip = request.client.host if request.client else "unknown"
    if not public_report_limiter.allow(client_ip):
        raise HTTPException(
            status_code=429,
            detail="Too many disaster reports submitted from this connection. Please wait a minute and retry.",
        )

    raw_token = secrets.token_urlsafe(24)
    report_code = generate_report_code(db)

    resolved_address = payload.address.strip() if payload.address else None
    if not resolved_address:
        resolved_address = reverse_geocode(payload.latitude, payload.longitude) or f"{payload.latitude:.5f}, {payload.longitude:.5f}"

    report = PublicDisasterReport(
        report_id=report_code,
        tracking_token_hash=hash_tracking_token(raw_token),
        disaster_type=payload.disaster_type,
        description=payload.description.strip(),
        latitude=payload.latitude,
        longitude=payload.longitude,
        address=resolved_address,
        reported_severity=payload.reported_severity,
        affected_people=payload.affected_people,
        injured_people=payload.injured_people,
        reporter_name=payload.reporter_name.strip() if payload.reporter_name else None,
        reporter_contact=payload.reporter_contact.strip() if payload.reporter_contact else None,
        additional_info=payload.additional_info.strip() if payload.additional_info else None,
        status=PublicReportStatus.SUBMITTED,
        analysis_status="PENDING",
    )
    db.add(report)
    db.flush()

    # Run AI analysis safely — failure must never discard the citizen report
    try:
        analysis = analyze_public_report(db, report)
        if analysis.priority_score >= 75:
            create_notification(
                db,
                recipient_role="ADMIN",
                notification_type="CRITICAL_PUBLIC_REPORT",
                title=f"Critical Public Report: {report.report_id}",
                message=f"{report.disaster_type.value} reported near {report.address} (Priority {analysis.priority_score}/100).",
                entity_type="report",
                entity_id=report.report_id,
            )
    except Exception:
        report.analysis_status = "FAILED"

    create_notification(
        db,
        recipient_role="COORDINATOR",
        notification_type="NEW_PUBLIC_REPORT",
        title=f"New Citizen Report: {report.report_id}",
        message=f"{report.disaster_type.value} · Severity {report.reported_severity}/10 near {report.address}.",
        entity_type="report",
        entity_id=report.report_id,
    )
    record_audit(
        db,
        user_id=None,
        action="PUBLIC_REPORT_SUBMITTED",
        entity_type="report",
        entity_id=report.report_id,
        details={"disaster_type": report.disaster_type.value, "severity": report.reported_severity},
    )

    db.commit()
    db.refresh(report)

    ws_manager.emit_staff(
        "new_report",
        {
            "id": report.id,
            "report_id": report.report_id,
            "disaster_type": report.disaster_type.value,
            "priority_score": report.priority_score,
            "status": report.status.value,
        },
        roles=["ADMIN", "COORDINATOR"],
    )

    tracking_url = f"/track?report_id={report.report_id}"
    return PublicReportCreatedResponse(
        id=report.id,
        report_id=report.report_id,
        tracking_token=raw_token,
        tracking_url=tracking_url,
        disaster_type=report.disaster_type,
        address=report.address,
        latitude=report.latitude,
        longitude=report.longitude,
        reported_severity=report.reported_severity,
        status=report.status,
        created_at=report.created_at,
        message="Your disaster report has been submitted successfully. Use your tracking link to monitor rescue progress.",
    )


@router.get("/reports/track", response_model=PublicReportTrackResponse)
def track_public_report(
    report_id: str = Query(..., min_length=1),
    token: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Look up a public report by Report ID or numeric ID and return sanitized tracking details."""
    ref = report_id.strip()
    report = None
    if ref.isdigit():
        report = db.query(PublicDisasterReport).filter(PublicDisasterReport.id == int(ref)).first()
    if not report:
        report = (
            db.query(PublicDisasterReport)
            .filter(PublicDisasterReport.report_id.ilike(ref))
            .first()
        )
    if not report:
        raise HTTPException(
            status_code=404,
            detail=f"Report '{ref}' not found. Check your Report ID and try again.",
        )
    if token is not None and not verify_tracking_token(token.strip(), report.tracking_token_hash):
        raise HTTPException(
            status_code=403,
            detail="Invalid tracking token. Access denied.",
        )
    return build_public_track_response(db, report)


@router.post("/reports/{report_id}/attachments", status_code=201)
async def upload_report_attachment(
    report_id: str,
    token: str = Query(..., min_length=10),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    """Upload optional photo evidence for a newly submitted report (requires tracking token)."""
    report = (
        db.query(PublicDisasterReport)
        .filter(PublicDisasterReport.report_id == report_id.strip())
        .first()
    )
    if not report or not verify_tracking_token(token.strip(), report.tracking_token_hash):
        raise HTTPException(status_code=403, detail="Invalid Report ID or tracking token")

    existing = list(report.attachments_json or [])
    if len(existing) >= 4:
        raise HTTPException(status_code=400, detail="Maximum of 4 images allowed per report")

    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_IMAGE_EXTS:
        raise HTTPException(status_code=400, detail="Only JPG, PNG, and WEBP images are allowed")

    data = await file.read()
    if len(data) == 0 or len(data) > settings.max_upload_bytes:
        raise HTTPException(status_code=400, detail="File must be non-empty and under 5 MB")

    if not _validate_image_bytes(data, ext):
        raise HTTPException(status_code=400, detail="Invalid image file contents")

    safe_name = f"{report.report_id}_{uuid.uuid4().hex[:10]}{ext}"
    dest = _upload_dir() / safe_name
    dest.write_bytes(data)

    existing.append(
        {
            "filename": safe_name,
            "original_name": (file.filename or "image")[:80],
            "size_bytes": len(data),
            "url": f"/api/public/reports/attachments/{safe_name}",
        }
    )
    report.attachments_json = existing
    db.commit()
    return {"filename": safe_name, "url": f"/api/public/reports/attachments/{safe_name}"}


@router.get("/reports/attachments/{filename}")
def get_report_attachment(
    filename: str,
    request: Request,
    report_id: Optional[str] = Query(None),
    token: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Serve uploaded report attachment to authenticated staff or token-verified tracker."""
    safe_base = os.path.basename(filename)
    if safe_base != filename or ".." in filename:
        raise HTTPException(status_code=400, detail="Invalid filename")

    authorized = False
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        try:
            payload = decode_token(auth_header.split(" ", 1)[1])
            uid = payload.get("sub")
            if uid and db.query(User).filter(User.id == int(uid), User.is_active == True).first():
                authorized = True
        except Exception:
            authorized = False

    if not authorized and report_id and token:
        report = db.query(PublicDisasterReport).filter(PublicDisasterReport.report_id == report_id).first()
        if report and verify_tracking_token(token, report.tracking_token_hash):
            if any(att.get("filename") == safe_base for att in (report.attachments_json or [])):
                authorized = True

    if not authorized:
        raise HTTPException(status_code=403, detail="Authentication or valid tracking token required")

    file_path = _upload_dir() / safe_base
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Attachment not found")
    return FileResponse(str(file_path))
