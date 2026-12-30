"""
Centralized Rescue Mission Lifecycle & Transactional Resource Allocation service.
"""
import hashlib
import hmac
from datetime import datetime, timedelta
from typing import Dict, List, Optional
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.mission import (
    FieldTeam, TeamAvailabilityStatus,
    RescueMission, MissionStatus,
    MissionResource, TeamLocationHistory, MissionStatusHistory,
)
from app.models.public_report import PublicDisasterReport, PublicReportStatus
from app.models.resource import Resource
from app.schemas.mission import MissionResourceInput
from app.schemas.public_report import PublicReportTrackResponse, PublicTeamSnapshot, TimelineStage
from app.services.geo_utils import fetch_route
from app.services.operations_service import create_notification, record_audit
from app.services.realtime import ws_manager


ALLOWED_TRANSITIONS: Dict[MissionStatus, set[MissionStatus]] = {
    MissionStatus.ASSIGNED: {MissionStatus.ACCEPTED, MissionStatus.REJECTED, MissionStatus.CANCELLED, MissionStatus.REASSIGNED},
    MissionStatus.ACCEPTED: {MissionStatus.DISPATCHED, MissionStatus.EN_ROUTE, MissionStatus.CANCELLED, MissionStatus.REASSIGNED},
    MissionStatus.DISPATCHED: {MissionStatus.EN_ROUTE, MissionStatus.ARRIVED, MissionStatus.CANCELLED, MissionStatus.REASSIGNED},
    MissionStatus.EN_ROUTE: {MissionStatus.ARRIVED, MissionStatus.CANCELLED, MissionStatus.REASSIGNED},
    MissionStatus.ARRIVED: {MissionStatus.RESCUE_IN_PROGRESS, MissionStatus.CANCELLED, MissionStatus.REASSIGNED},
    MissionStatus.RESCUE_IN_PROGRESS: {MissionStatus.COMPLETED, MissionStatus.CANCELLED, MissionStatus.REASSIGNED},
    MissionStatus.COMPLETED: set(),
    MissionStatus.REJECTED: set(),
    MissionStatus.CANCELLED: set(),
    MissionStatus.REASSIGNED: set(),
}


def hash_tracking_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def verify_tracking_token(raw_token: str, stored_hash: str) -> bool:
    return hmac.compare_digest(hash_tracking_token(raw_token), stored_hash)


def generate_report_code(db: Session) -> str:
    year = datetime.utcnow().year
    count = db.query(PublicDisasterReport).count() + 1
    while True:
        code = f"AEG-{year}-{count:06d}"
        if not db.query(PublicDisasterReport).filter(PublicDisasterReport.report_id == code).first():
            return code
        count += 1


def generate_mission_code(db: Session) -> str:
    year = datetime.utcnow().year
    count = db.query(RescueMission).count() + 1
    while True:
        code = f"MSN-{year}-{count:06d}"
        if not db.query(RescueMission).filter(RescueMission.mission_id == code).first():
            return code
        count += 1


def allocate_resources_transactionally(
    db: Session,
    mission: RescueMission,
    items: List[MissionResourceInput],
    user_id: int,
) -> List[MissionResource]:
    """
    Atomically allocate resources from inventory, preventing overselling or
    concurrent double-allocation.
    """
    allocated: List[MissionResource] = []
    if not items:
        return allocated

    is_sqlite = db.bind is not None and db.bind.dialect.name == "sqlite"

    for item in items:
        query = db.query(Resource).filter(Resource.id == item.resource_id)
        if not is_sqlite:
            query = query.with_for_update()
        resource = query.first()
        if not resource:
            raise HTTPException(status_code=404, detail=f"Resource {item.resource_id} not found")

        if not is_sqlite:
            if resource.available_quantity < item.quantity:
                raise HTTPException(
                    status_code=400,
                    detail=f"Insufficient stock for '{resource.name}': available {resource.available_quantity}, requested {item.quantity}",
                )
            resource.available_quantity -= item.quantity
            resource.allocated_quantity += item.quantity
        else:
            # Atomic conditional UPDATE on SQLite prevents race conditions between threads/connections
            updated_rows = (
                db.query(Resource)
                .filter(Resource.id == item.resource_id, Resource.available_quantity >= item.quantity)
                .update(
                    {
                        Resource.available_quantity: Resource.available_quantity - item.quantity,
                        Resource.allocated_quantity: Resource.allocated_quantity + item.quantity,
                    },
                    synchronize_session="fetch",
                )
            )
            if updated_rows == 0:
                db.refresh(resource)
                raise HTTPException(
                    status_code=400,
                    detail=f"Insufficient stock for '{resource.name}': available {resource.available_quantity}, requested {item.quantity}",
                )
            db.refresh(resource)

        resource.update_status()

        existing_mr = (
            db.query(MissionResource)
            .filter(MissionResource.mission_id == mission.id, MissionResource.resource_id == resource.id)
            .first()
        )
        if existing_mr:
            existing_mr.allocated_quantity += item.quantity
            existing_mr.status = "ALLOCATED"
            allocated.append(existing_mr)
        else:
            mr = MissionResource(
                mission_id=mission.id,
                resource_id=resource.id,
                allocated_quantity=item.quantity,
                returned_quantity=0.0,
                status="ALLOCATED",
            )
            db.add(mr)
            allocated.append(mr)

        if resource.status.value in ("CRITICAL", "DEPLETED"):
            create_notification(
                db,
                recipient_role="ADMIN",
                notification_type="RESOURCE_SHORTAGE",
                title=f"Low Stock Alert: {resource.name}",
                message=f"{resource.name} is now {resource.status.value} ({resource.available_quantity} {resource.unit} remaining).",
                entity_type="resource",
                entity_id=str(resource.id),
            )

    record_audit(
        db,
        user_id=user_id,
        action="ALLOCATE_MISSION_RESOURCES",
        entity_type="mission",
        entity_id=mission.mission_id,
        details={"items": [{"resource_id": i.resource_id, "quantity": i.quantity} for i in items]},
    )
    return allocated


def release_mission_resources(db: Session, mission: RescueMission, user_id: int) -> None:
    """Return all unreturned allocated resources back to inventory (on reject/cancel/reassign)."""
    for mr in mission.resources:
        unreturned = max(0.0, mr.allocated_quantity - mr.returned_quantity)
        if unreturned > 0 and mr.resource:
            mr.resource.available_quantity = min(
                mr.resource.total_quantity,
                mr.resource.available_quantity + unreturned,
            )
            mr.resource.allocated_quantity = max(0.0, mr.resource.allocated_quantity - unreturned)
            mr.resource.update_status()
            mr.returned_quantity += unreturned
            mr.status = "RETURNED"

    record_audit(
        db,
        user_id=user_id,
        action="RELEASE_MISSION_RESOURCES",
        entity_type="mission",
        entity_id=mission.mission_id,
        details={"reason": "Mission closed or reassigned"},
    )


def record_mission_transition(
    db: Session,
    mission: RescueMission,
    new_status: MissionStatus,
    user_id: int,
    remarks: Optional[str] = None,
) -> None:
    prev = mission.status
    if new_status != prev and new_status not in ALLOWED_TRANSITIONS.get(prev, set()):
        raise HTTPException(
            status_code=400,
            detail=f"Invalid mission status transition from {prev.value} to {new_status.value}",
        )

    mission.status = new_status
    hist = MissionStatusHistory(
        mission_id=mission.id,
        previous_status=prev.value if prev else None,
        new_status=new_status.value,
        changed_by_id=user_id,
        remarks=remarks,
    )
    db.add(hist)

    now = datetime.utcnow()
    report = mission.report

    if new_status == MissionStatus.ACCEPTED:
        mission.accepted_at = now
        if report:
            report.status = PublicReportStatus.TEAM_ASSIGNED
    elif new_status == MissionStatus.DISPATCHED:
        mission.dispatched_at = mission.dispatched_at or now
        if report:
            report.status = PublicReportStatus.DISPATCHED
    elif new_status == MissionStatus.EN_ROUTE:
        mission.dispatched_at = mission.dispatched_at or now
        mission.started_at = now
        mission.is_live_tracking_active = True
        if report:
            report.status = PublicReportStatus.EN_ROUTE
    elif new_status == MissionStatus.ARRIVED:
        mission.arrived_at = now
        if report:
            report.status = PublicReportStatus.ARRIVED
    elif new_status == MissionStatus.RESCUE_IN_PROGRESS:
        mission.rescue_started_at = now
        if report:
            report.status = PublicReportStatus.RESCUE_IN_PROGRESS
    elif new_status == MissionStatus.COMPLETED:
        mission.completed_at = now
        mission.is_live_tracking_active = False
        if mission.team:
            mission.team.availability_status = TeamAvailabilityStatus.AVAILABLE
        if report:
            report.status = PublicReportStatus.COMPLETED
    elif new_status in (MissionStatus.REJECTED, MissionStatus.CANCELLED, MissionStatus.REASSIGNED):
        mission.is_live_tracking_active = False
        if mission.team:
            mission.team.availability_status = TeamAvailabilityStatus.AVAILABLE
        if report and new_status == MissionStatus.REJECTED:
            report.status = PublicReportStatus.VERIFIED
            report.status_reason = "Previous team rejected assignment — reassigning another unit."
        elif report and new_status == MissionStatus.CANCELLED:
            report.status = PublicReportStatus.CANCELLED
            report.status_reason = remarks or "Mission cancelled by command."

    ws_manager.emit_staff(
        "mission_updated",
        {
            "mission_id": mission.mission_id,
            "report_id": report.report_id if report else None,
            "status": new_status.value,
            "team_id": mission.team_id,
        },
    )
    if report:
        ws_manager.emit_tracker(
            report.report_id,
            "mission_status",
            {
                "report_id": report.report_id,
                "report_status": report.status.value,
                "mission_status": new_status.value,
                "is_live_tracking_active": mission.is_live_tracking_active,
            },
        )


def build_public_track_response(db: Session, report: PublicDisasterReport) -> PublicReportTrackResponse:
    """Build sanitized, privacy-safe tracking payload for citizens."""
    missions = sorted(report.missions, key=lambda m: m.assigned_at, reverse=True)
    # Prefer non-rejected/non-reassigned mission, else latest
    active_mission = next(
        (m for m in missions if m.status not in (MissionStatus.REJECTED, MissionStatus.REASSIGNED)),
        missions[0] if missions else None,
    )

    stage_defs = [
        ("SUBMITTED", "Report Submitted", report.created_at),
        ("UNDER_VERIFICATION", "Under Verification", report.created_at if report.status != PublicReportStatus.SUBMITTED else None),
        ("VERIFIED", "Report Verified", report.verified_at),
        ("TEAM_ASSIGNED", "Rescue Team Assigned", active_mission.assigned_at if active_mission else None),
        ("DISPATCHED", "Mission Dispatched", active_mission.dispatched_at if active_mission else None),
        ("EN_ROUTE", "Team On the Way", active_mission.started_at if active_mission else None),
        ("ARRIVED", "Team Arrived", active_mission.arrived_at if active_mission else None),
        ("RESCUE_IN_PROGRESS", "Rescue in Progress", active_mission.rescue_started_at if active_mission else None),
        ("COMPLETED", "Rescue Completed", active_mission.completed_at if active_mission else None),
    ]

    order_map = {key: idx for idx, (key, _, _) in enumerate(stage_defs)}
    current_key = report.status.value
    alt_outcomes = {"DUPLICATE", "REJECTED", "CANCELLED", "NEEDS_INFO"}

    timeline: List[TimelineStage] = []
    if current_key in alt_outcomes:
        for key, label, ts in stage_defs:
            state = "completed" if ts is not None else "pending"
            timeline.append(TimelineStage(key=key, label=label, state=state, timestamp=ts))
        alt_labels = {
            "DUPLICATE": "Marked as Duplicate Report",
            "REJECTED": "Report Closed / Rejected",
            "CANCELLED": "Mission Cancelled",
            "NEEDS_INFO": "Additional Information Required",
        }
        timeline.append(
            TimelineStage(
                key=current_key,
                label=alt_labels[current_key],
                state="alternative",
                timestamp=report.updated_at,
            )
        )
    else:
        curr_idx = order_map.get(current_key, 0)
        for idx, (key, label, ts) in enumerate(stage_defs):
            if idx < curr_idx:
                state = "completed"
            elif idx == curr_idx:
                state = "current" if current_key != "COMPLETED" else "completed"
            else:
                state = "pending"
            timeline.append(TimelineStage(key=key, label=label, state=state, timestamp=ts))

    banner_map = {
        PublicReportStatus.SUBMITTED: "Your report has been submitted and is awaiting review by our emergency coordinator.",
        PublicReportStatus.UNDER_VERIFICATION: "Your report is being reviewed. A rescue team has not yet been assigned.",
        PublicReportStatus.VERIFIED: "Your report has been verified. Coordinating rescue team and resource dispatch.",
        PublicReportStatus.TEAM_ASSIGNED: "A rescue team has been assigned and is preparing for dispatch.",
        PublicReportStatus.DISPATCHED: "A rescue team has been dispatched to your reported location.",
        PublicReportStatus.EN_ROUTE: "Your rescue team is on the way.",
        PublicReportStatus.ARRIVED: "Your rescue team has arrived at the reported location.",
        PublicReportStatus.RESCUE_IN_PROGRESS: "Rescue operations are currently underway.",
        PublicReportStatus.COMPLETED: "Rescue operation has been completed.",
        PublicReportStatus.DUPLICATE: "This report has been linked to an existing verified incident in your area.",
        PublicReportStatus.REJECTED: "This report could not be verified for dispatch.",
        PublicReportStatus.CANCELLED: "The active rescue mission for this report was cancelled.",
        PublicReportStatus.NEEDS_INFO: "Coordinators have requested additional clarification on this report.",
    }

    team_snapshot: Optional[PublicTeamSnapshot] = None
    if active_mission and active_mission.team and active_mission.status not in (
        MissionStatus.REJECTED,
        MissionStatus.REASSIGNED,
        MissionStatus.CANCELLED,
    ):
        team = active_mission.team
        precision_restricted = bool(report.precision_restricted or active_mission.precision_restricted)
        active_stages = (
            MissionStatus.ASSIGNED,
            MissionStatus.ACCEPTED,
            MissionStatus.DISPATCHED,
            MissionStatus.EN_ROUTE,
            MissionStatus.ARRIVED,
            MissionStatus.RESCUE_IN_PROGRESS,
        )
        can_share_location = active_mission.status in active_stages

        lat = team.current_latitude if can_share_location else None
        lon = team.current_longitude if can_share_location else None
        last_upd = team.last_location_update if can_share_location else None

        if precision_restricted and lat is not None and lon is not None:
            lat = round(lat, 2)
            lon = round(lon, 2)

        location_stale = False
        if active_mission.is_live_tracking_active and last_upd and datetime.utcnow() - last_upd > timedelta(minutes=5):
            location_stale = True
        elif active_mission.status == MissionStatus.EN_ROUTE and lat is None:
            location_stale = True

        route_info = {
            "routing_mode": "UNAVAILABLE",
            "straight_line_distance_km": None,
            "route_distance_km": None,
            "eta_minutes": None,
            "route_geometry": None,
        }
        if lat is not None and lon is not None and not precision_restricted:
            route_info = fetch_route(lat, lon, report.latitude, report.longitude)
        elif lat is not None and lon is not None:
            # Restricted precision: compute straight-line only without leaking exact path
            route_info = fetch_route(lat, lon, report.latitude, report.longitude)
            route_info["route_geometry"] = None

        member_contacts = [
            {
                "name": m.full_name,
                "role": m.role_in_team,
                "phone": m.phone_number,
            }
            for m in sorted(team.members, key=lambda x: x.id)
            if m.is_active and m.phone_number
        ]

        team_snapshot = PublicTeamSnapshot(
            team_code=team.team_code,
            team_name=team.team_name,
            leader_name=team.leader_name,
            contact_phone=team.contact_phone,
            member_contacts=member_contacts,
            team_type=team.specialization,
            team_strength=team.team_strength,
            vehicle_type=team.vehicle_type,
            mission_id=active_mission.mission_id,
            mission_status=active_mission.status.value,
            is_live_tracking_active=active_mission.is_live_tracking_active,
            precision_restricted=precision_restricted,
            current_latitude=lat,
            current_longitude=lon,
            last_location_update=last_upd,
            straight_line_distance_km=route_info["straight_line_distance_km"],
            route_distance_km=route_info["route_distance_km"],
            eta_minutes=route_info["eta_minutes"],
            routing_mode=route_info["routing_mode"],
            route_geometry=route_info["route_geometry"],
            location_stale=location_stale,
        )

    return PublicReportTrackResponse(
        report_id=report.report_id,
        disaster_type=report.disaster_type,
        description=report.description,
        latitude=report.latitude,
        longitude=report.longitude,
        address=report.address,
        reported_severity=report.reported_severity,
        verified_severity=report.verified_severity,
        status=report.status,
        status_reason=report.status_reason,
        status_banner=banner_map.get(report.status, "Report status updated."),
        created_at=report.created_at,
        updated_at=report.updated_at,
        timeline=timeline,
        assigned_team=team_snapshot,
    )
