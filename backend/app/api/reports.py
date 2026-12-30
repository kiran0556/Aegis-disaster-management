from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.disaster import Disaster
from app.models.mission import MissionStatus
from app.models.operations import AuditLog
from app.models.public_report import PublicDisasterReport, PublicReportStatus
from app.models.user import User, UserRole
from app.schemas.public_report import (
    DisasterAnalysisRead,
    ReportAssignCoordinatorRequest,
    ReportPrecisionRequest,
    ReportRejectRequest,
    ReportVerifyRequest,
    StaffReportRead,
)
from app.services.ai_analysis import analyze_public_report, rank_field_teams
from app.services.operations_service import create_notification, record_audit
from app.services.realtime import ws_manager

router = APIRouter(prefix="/api/reports", tags=["Public Reports Management"])


def _find_report(db: Session, report_ref: str) -> PublicDisasterReport:
    report = None
    if report_ref.isdigit():
        report = db.query(PublicDisasterReport).filter(PublicDisasterReport.id == int(report_ref)).first()
    if not report:
        report = db.query(PublicDisasterReport).filter(PublicDisasterReport.report_id == report_ref).first()
    if not report:
        raise HTTPException(status_code=404, detail=f"Report '{report_ref}' not found")
    return report


def _serialize_report(report: PublicDisasterReport, mask_contact: bool = False) -> StaffReportRead:
    missions = sorted(report.missions, key=lambda m: m.assigned_at, reverse=True)
    active = next(
        (m for m in missions if m.status not in (MissionStatus.REJECTED, MissionStatus.REASSIGNED, MissionStatus.CANCELLED)),
        missions[0] if missions else None,
    )
    data = StaffReportRead.model_validate(report)
    if mask_contact:
        data.reporter_name = None
        data.reporter_contact = None
    data.assigned_coordinator_name = (
        report.assigned_coordinator.full_name or report.assigned_coordinator.username
        if report.assigned_coordinator
        else None
    )
    if active:
        data.active_mission_id = active.mission_id
        data.active_mission_status = active.status.value
        if active.team:
            data.assigned_team_name = active.team.team_name
    if report.analysis:
        data.analysis = DisasterAnalysisRead.model_validate(report.analysis)
    return data


@router.get("", response_model=List[StaffReportRead])
def list_reports(
    disaster_type: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    min_severity: Optional[float] = Query(None),
    max_severity: Optional[float] = Query(None),
    date_from: Optional[datetime] = Query(None),
    date_to: Optional[datetime] = Query(None),
    team_id: Optional[int] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(PublicDisasterReport)
    if disaster_type:
        q = q.filter(PublicDisasterReport.disaster_type == disaster_type.upper())
    if status:
        try:
            q = q.filter(PublicDisasterReport.status == PublicReportStatus[status.upper()])
        except KeyError:
            raise HTTPException(status_code=400, detail=f"Invalid report status '{status}'")
    if min_severity is not None:
        q = q.filter(PublicDisasterReport.reported_severity >= min_severity)
    if max_severity is not None:
        q = q.filter(PublicDisasterReport.reported_severity <= max_severity)
    if date_from is not None:
        q = q.filter(PublicDisasterReport.created_at >= date_from)
    if date_to is not None:
        q = q.filter(PublicDisasterReport.created_at <= date_to)
    if search:
        term = f"%{search.strip()}%"
        q = q.filter(
            (PublicDisasterReport.report_id.ilike(term))
            | (PublicDisasterReport.address.ilike(term))
            | (PublicDisasterReport.description.ilike(term))
        )

    reports = q.order_by(PublicDisasterReport.priority_score.desc(), PublicDisasterReport.created_at.desc()).all()
    if team_id is not None:
        reports = [r for r in reports if any(m.team_id == team_id for m in r.missions)]

    mask_contact = current_user.role == UserRole.VIEWER
    return [_serialize_report(r, mask_contact=mask_contact) for r in reports]


@router.get("/{report_ref}")
def get_report_details(
    report_ref: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    report = _find_report(db, report_ref)
    mask_contact = current_user.role == UserRole.VIEWER
    serialized = _serialize_report(report, mask_contact=mask_contact)

    audits = (
        db.query(AuditLog)
        .filter(AuditLog.entity_type == "report", AuditLog.entity_id == report.report_id)
        .order_by(AuditLog.timestamp.desc())
        .all()
    )
    ranked = rank_field_teams(db, report)
    recommended_teams = [
        {
            "id": t.id,
            "team_code": t.team_code,
            "team_name": t.team_name,
            "leader_name": t.leader_name,
            "team_strength": t.team_strength,
            "specialization": t.specialization,
            "vehicle_type": t.vehicle_type,
            "availability_status": t.availability_status.value,
            "distance_km": dist,
            "suitability_score": score,
            "current_latitude": t.current_latitude,
            "current_longitude": t.current_longitude,
        }
        for t, dist, score in ranked
    ]

    missions_summary = [
        {
            "id": m.id,
            "mission_id": m.mission_id,
            "status": m.status.value,
            "team_id": m.team_id,
            "team_name": m.team.team_name if m.team else None,
            "team_code": m.team.team_code if m.team else None,
            "team_latitude": m.team.current_latitude if m.team else None,
            "team_longitude": m.team.current_longitude if m.team else None,
            "is_live_tracking_active": m.is_live_tracking_active,
            "assigned_at": m.assigned_at,
            "dispatched_at": m.dispatched_at,
            "arrived_at": m.arrived_at,
            "completed_at": m.completed_at,
            "completion_notes": m.completion_notes,
            "resources": [
                {
                    "resource_id": mr.resource_id,
                    "name": mr.resource.name if mr.resource else None,
                    "allocated_quantity": mr.allocated_quantity,
                    "returned_quantity": mr.returned_quantity,
                    "status": mr.status,
                }
                for mr in m.resources
            ],
            "status_history": [
                {
                    "previous_status": sh.previous_status,
                    "new_status": sh.new_status,
                    "remarks": sh.remarks,
                    "timestamp": sh.timestamp,
                }
                for sh in sorted(m.status_history, key=lambda s: s.timestamp)
            ],
        }
        for m in sorted(report.missions, key=lambda x: x.assigned_at, reverse=True)
    ]

    return {
        "report": serialized,
        "recommended_teams": recommended_teams,
        "missions": missions_summary,
        "audit_history": [
            {
                "id": a.id,
                "action": a.action,
                "user_id": a.user_id,
                "details": a.details_json,
                "timestamp": a.timestamp,
            }
            for a in audits
        ],
    }


@router.patch("/{report_ref}/verify", response_model=StaffReportRead)
def verify_report(
    report_ref: str,
    payload: ReportVerifyRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    report = _find_report(db, report_ref)
    if payload.linked_disaster_id is not None:
        disaster = db.query(Disaster).filter(Disaster.id == payload.linked_disaster_id).first()
        if not disaster:
            raise HTTPException(status_code=404, detail="Linked disaster not found")
        report.linked_disaster_id = disaster.id

    if payload.verified_severity is not None:
        report.verified_severity = payload.verified_severity
        report.severity_reason = payload.severity_reason or "Verified by coordinator"
    elif report.verified_severity is None:
        report.verified_severity = report.reported_severity

    report.status = PublicReportStatus.VERIFIED
    report.status_reason = payload.notes or "Incident verified by emergency operations."
    report.verified_at = datetime.utcnow()
    if report.assigned_coordinator_id is None and current_user.role == UserRole.COORDINATOR:
        report.assigned_coordinator_id = current_user.id

    record_audit(
        db,
        user_id=current_user.id,
        action="VERIFY_PUBLIC_REPORT",
        entity_type="report",
        entity_id=report.report_id,
        details={
            "verified_severity": report.verified_severity,
            "severity_reason": report.severity_reason,
            "linked_disaster_id": report.linked_disaster_id,
        },
    )
    db.commit()
    db.refresh(report)

    ws_manager.emit_tracker(
        report.report_id,
        "report_status",
        {"report_id": report.report_id, "status": report.status.value},
    )
    return _serialize_report(report)


@router.patch("/{report_ref}/reject", response_model=StaffReportRead)
def reject_or_mark_report(
    report_ref: str,
    payload: ReportRejectRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    report = _find_report(db, report_ref)
    outcome = payload.outcome.upper()
    status_map = {
        "REJECTED": PublicReportStatus.REJECTED,
        "DUPLICATE": PublicReportStatus.DUPLICATE,
        "NEEDS_INFO": PublicReportStatus.NEEDS_INFO,
    }
    if outcome not in status_map:
        raise HTTPException(status_code=400, detail="Outcome must be REJECTED, DUPLICATE, or NEEDS_INFO")

    if outcome == "DUPLICATE" and payload.duplicate_of_report_id:
        report.duplicate_of_report_id = payload.duplicate_of_report_id

    report.status = status_map[outcome]
    report.status_reason = payload.reason

    record_audit(
        db,
        user_id=current_user.id,
        action=f"MARK_REPORT_{outcome}",
        entity_type="report",
        entity_id=report.report_id,
        details={"reason": payload.reason, "duplicate_of": payload.duplicate_of_report_id},
    )
    db.commit()
    db.refresh(report)

    ws_manager.emit_tracker(
        report.report_id,
        "report_status",
        {"report_id": report.report_id, "status": report.status.value, "reason": report.status_reason},
    )
    return _serialize_report(report)


@router.patch("/{report_ref}/assign-coordinator", response_model=StaffReportRead)
def assign_coordinator(
    report_ref: str,
    payload: ReportAssignCoordinatorRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
):
    report = _find_report(db, report_ref)
    coord = db.query(User).filter(
        User.id == payload.coordinator_id,
        User.role.in_([UserRole.COORDINATOR, UserRole.ADMIN]),
    ).first()
    if not coord:
        raise HTTPException(status_code=404, detail="Coordinator user not found")

    report.assigned_coordinator_id = coord.id
    if report.status == PublicReportStatus.SUBMITTED:
        report.status = PublicReportStatus.UNDER_VERIFICATION

    create_notification(
        db,
        recipient_id=coord.id,
        notification_type="COORDINATOR_ASSIGNED",
        title=f"Assigned to Report {report.report_id}",
        message=f"Admin assigned you to coordinate {report.disaster_type.value} ({report.report_id}).",
        entity_type="report",
        entity_id=report.report_id,
    )
    record_audit(
        db,
        user_id=current_user.id,
        action="ASSIGN_COORDINATOR",
        entity_type="report",
        entity_id=report.report_id,
        details={"coordinator_id": coord.id, "coordinator_username": coord.username},
    )
    db.commit()
    db.refresh(report)
    return _serialize_report(report)


@router.patch("/{report_ref}/precision", response_model=StaffReportRead)
def update_public_precision(
    report_ref: str,
    payload: ReportPrecisionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    report = _find_report(db, report_ref)
    report.precision_restricted = payload.precision_restricted
    record_audit(
        db,
        user_id=current_user.id,
        action="SET_PUBLIC_LOCATION_PRECISION",
        entity_type="report",
        entity_id=report.report_id,
        details={"precision_restricted": payload.precision_restricted},
    )
    db.commit()
    db.refresh(report)
    return _serialize_report(report)


@router.post("/{report_ref}/analyze", response_model=DisasterAnalysisRead)
def run_report_analysis(
    report_ref: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    report = _find_report(db, report_ref)
    analysis = analyze_public_report(db, report)
    create_notification(
        db,
        recipient_role="COORDINATOR",
        notification_type="AI_ANALYSIS_COMPLETE",
        title=f"AI Analysis Updated: {report.report_id}",
        message=f"Priority {analysis.priority_score}/100 · Suggested Severity {analysis.suggested_severity}/10.",
        entity_type="report",
        entity_id=report.report_id,
    )
    record_audit(
        db,
        user_id=current_user.id,
        action="RUN_AI_ANALYSIS",
        entity_type="report",
        entity_id=report.report_id,
        details={"priority_score": analysis.priority_score},
    )
    db.commit()
    db.refresh(analysis)
    return DisasterAnalysisRead.model_validate(analysis)


@router.get("/{report_ref}/recommendations")
def get_report_recommendations(
    report_ref: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.FIELD)),
):
    report = _find_report(db, report_ref)
    analysis = report.analysis or analyze_public_report(db, report)
    db.commit()
    ranked_teams = rank_field_teams(db, report)
    return {
        "report_id": report.report_id,
        "analysis": DisasterAnalysisRead.model_validate(analysis),
        "recommended_teams": [
            {
                "id": t.id,
                "team_code": t.team_code,
                "team_name": t.team_name,
                "leader_name": t.leader_name,
                "team_strength": t.team_strength,
                "specialization": t.specialization,
                "vehicle_type": t.vehicle_type,
                "availability_status": t.availability_status.value,
                "distance_km": dist,
                "suitability_score": score,
            }
            for t, dist, score in ranked_teams
        ],
    }
