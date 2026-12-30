from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.mission import (
    FieldTeam,
    FieldTeamMember,
    MissionResource,
    MissionStatus,
    MissionStatusHistory,
    RescueMission,
    TeamAvailabilityStatus,
    TeamLocationHistory,
)
from app.models.operations import ResourceRequest
from app.models.public_report import PublicDisasterReport, PublicReportStatus
from app.models.user import User, UserRole
from app.schemas.mission import (
    LocationUpdateRequest,
    MissionCompleteRequest,
    MissionCreate,
    MissionLocationRead,
    MissionRead,
    MissionReassignRequest,
    MissionRejectRequest,
    MissionResourceInput,
    MissionResourceRead,
    MissionStatusHistoryRead,
    MissionStatusUpdateRequest,
    ResourceRequestCreate,
    ResourceRequestRead,
    ResourceRequestReview,
)
from app.services.mission_service import (
    allocate_resources_transactionally,
    generate_mission_code,
    record_mission_transition,
    release_mission_resources,
)
from app.services.operations_service import create_notification, record_audit
from app.services.realtime import ws_manager

router = APIRouter(tags=["Rescue Missions & Resource Requests"])
missions_router = APIRouter(prefix="/api/missions")
requests_router = APIRouter(prefix="/api/resource-requests")


def _find_mission(db: Session, mission_ref: str) -> RescueMission:
    mission = None
    if mission_ref.isdigit():
        mission = db.query(RescueMission).filter(RescueMission.id == int(mission_ref)).first()
    if not mission:
        mission = db.query(RescueMission).filter(RescueMission.mission_id == mission_ref).first()
    if not mission:
        raise HTTPException(status_code=404, detail=f"Mission '{mission_ref}' not found")
    return mission


def _get_team_member_user_ids(team: Optional[FieldTeam]) -> List[int]:
    if not team:
        return []
    ids: List[int] = []
    if team.leader_user_id:
        ids.append(team.leader_user_id)
    for m in team.members or []:
        if m.is_active and m.user_id and m.user_id not in ids:
            ids.append(m.user_id)
    return ids


def _notify_team(
    db: Session,
    team: Optional[FieldTeam],
    notification_type: str,
    title: str,
    message: str,
    entity_id: str,
) -> List[int]:
    uids = _get_team_member_user_ids(team)
    for uid in uids:
        create_notification(
            db,
            recipient_id=uid,
            notification_type=notification_type,
            title=title,
            message=message,
            entity_type="mission",
            entity_id=entity_id,
        )
    return uids


def _ensure_mission_actor(mission: RescueMission, user: User) -> None:
    if user.role in (UserRole.ADMIN, UserRole.COORDINATOR):
        return
    if user.role == UserRole.FIELD and mission.team and user.id in _get_team_member_user_ids(mission.team):
        return
    raise HTTPException(status_code=403, detail="Not authorized to update this mission")


def _serialize_mission(m: RescueMission) -> MissionRead:
    report = m.report
    team = m.team
    res_list = [
        MissionResourceRead(
            id=mr.id,
            resource_id=mr.resource_id,
            resource_name=mr.resource.name if mr.resource else None,
            resource_type=mr.resource.resource_type.value if mr.resource else None,
            unit=mr.resource.unit if mr.resource else None,
            allocated_quantity=mr.allocated_quantity,
            returned_quantity=mr.returned_quantity,
            status=mr.status,
            notes=mr.notes,
        )
        for mr in m.resources
    ]
    hist_list = [
        MissionStatusHistoryRead(
            id=h.id,
            previous_status=h.previous_status,
            new_status=h.new_status,
            changed_by_id=h.changed_by_id,
            changed_by_name=(h.changed_by.full_name or h.changed_by.username) if h.changed_by else None,
            remarks=h.remarks,
            timestamp=h.timestamp,
        )
        for h in sorted(m.status_history, key=lambda x: x.timestamp)
    ]

    return MissionRead(
        id=m.id,
        mission_id=m.mission_id,
        report_id=m.report_id,
        report_code=report.report_id if report else None,
        disaster_type=report.disaster_type.value if report else None,
        disaster_latitude=report.latitude if report else None,
        disaster_longitude=report.longitude if report else None,
        disaster_address=report.address if report else None,
        disaster_description=report.description if report else None,
        severity=(report.verified_severity or report.reported_severity) if report else None,
        affected_people=report.affected_people if report else None,
        injured_people=report.injured_people if report else None,
        additional_info=report.additional_info if report else None,
        reporter_name=report.reporter_name if report else None,
        reporter_contact=report.reporter_contact if report else None,
        attachments_json=list(report.attachments_json or []) if report else [],
        team_id=m.team_id,
        team_code=team.team_code if team else None,
        team_name=team.team_name if team else None,
        team_leader_name=team.leader_name if team else None,
        team_contact_phone=team.contact_phone if team else None,
        team_strength=team.team_strength if team else None,
        team_vehicle_type=team.vehicle_type if team else None,
        team_latitude=team.current_latitude if team else None,
        team_longitude=team.current_longitude if team else None,
        team_last_location_update=team.last_location_update if team else None,
        assigned_by_id=m.assigned_by_id,
        assigned_by_name=(m.assigned_by.full_name or m.assigned_by.username) if m.assigned_by else None,
        status=m.status,
        instructions=m.instructions,
        rejection_reason=m.rejection_reason,
        completion_notes=m.completion_notes,
        is_live_tracking_active=m.is_live_tracking_active,
        precision_restricted=m.precision_restricted,
        assigned_at=m.assigned_at,
        accepted_at=m.accepted_at,
        dispatched_at=m.dispatched_at,
        started_at=m.started_at,
        arrived_at=m.arrived_at,
        rescue_started_at=m.rescue_started_at,
        completed_at=m.completed_at,
        updated_at=m.updated_at,
        resources=res_list,
        status_history=hist_list,
    )


@missions_router.post("", response_model=MissionRead, status_code=201)
def create_and_dispatch_mission(
    payload: MissionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    report = db.query(PublicDisasterReport).filter(PublicDisasterReport.id == payload.report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail=f"Report {payload.report_id} not found")
    if report.status in (PublicReportStatus.REJECTED, PublicReportStatus.DUPLICATE, PublicReportStatus.COMPLETED):
        raise HTTPException(status_code=400, detail=f"Cannot dispatch mission for report in status {report.status.value}")

    team = db.query(FieldTeam).filter(FieldTeam.id == payload.team_id).first()
    if not team:
        raise HTTPException(status_code=404, detail=f"Field team {payload.team_id} not found")
    if team.availability_status != TeamAvailabilityStatus.AVAILABLE:
        raise HTTPException(
            status_code=400,
            detail=f"Team '{team.team_name}' is currently {team.availability_status.value}",
        )

    mission = RescueMission(
        mission_id=generate_mission_code(db),
        report_id=report.id,
        team_id=team.id,
        assigned_by_id=current_user.id,
        status=MissionStatus.ASSIGNED,
        instructions=payload.instructions,
        precision_restricted=payload.precision_restricted,
        dispatched_at=datetime.utcnow(),
    )
    db.add(mission)
    db.flush()

    if payload.resources:
        allocate_resources_transactionally(db, mission, payload.resources, current_user.id)

    team.availability_status = TeamAvailabilityStatus.ON_MISSION
    report.status = PublicReportStatus.TEAM_ASSIGNED
    report.status_reason = f"Assigned to {team.team_name} ({team.team_code})"

    db.add(
        MissionStatusHistory(
            mission_id=mission.id,
            previous_status=None,
            new_status=MissionStatus.ASSIGNED.value,
            changed_by_id=current_user.id,
            remarks=payload.instructions or "Mission dispatched by coordinator.",
        )
    )

    team_recipient_ids = _notify_team(
        db,
        team,
        notification_type="MISSION_ASSIGNED",
        title=f"New Mission Assigned: {mission.mission_id}",
        message=f"{report.disaster_type.value} (Severity {(report.verified_severity or report.reported_severity)}/10) at {report.address or 'reported coordinates'}. Review and accept to view full field brief.",
        entity_id=mission.mission_id,
    )
    create_notification(
        db,
        recipient_role="ADMIN",
        notification_type="MISSION_DISPATCHED",
        title=f"Mission Dispatched: {mission.mission_id}",
        message=f"{team.team_name} assigned to {report.report_id}.",
        entity_type="mission",
        entity_id=mission.mission_id,
    )
    record_audit(
        db,
        user_id=current_user.id,
        action="DISPATCH_MISSION",
        entity_type="mission",
        entity_id=mission.mission_id,
        details={"report_id": report.report_id, "team_id": team.id, "team_code": team.team_code},
    )

    db.commit()
    db.refresh(mission)

    ws_manager.emit_staff(
        "mission_updated",
        {"mission_id": mission.mission_id, "report_id": report.report_id, "status": mission.status.value},
    )
    if team_recipient_ids:
        ws_manager.emit_staff(
            "notification",
            {"mission_id": mission.mission_id, "title": f"New Mission Assigned: {mission.mission_id}"},
            user_ids=team_recipient_ids,
        )
    ws_manager.emit_tracker(
        report.report_id,
        "mission_status",
        {"report_id": report.report_id, "report_status": report.status.value, "mission_status": mission.status.value},
    )
    return _serialize_mission(mission)


@missions_router.get("", response_model=List[MissionRead])
def list_missions(
    status: Optional[str] = Query(None),
    team_id: Optional[int] = Query(None),
    report_id: Optional[int] = Query(None),
    my_missions: bool = Query(False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(RescueMission)
    if status:
        try:
            q = q.filter(RescueMission.status == MissionStatus[status.upper()])
        except KeyError:
            raise HTTPException(status_code=400, detail=f"Invalid mission status '{status}'")
    if team_id is not None:
        q = q.filter(RescueMission.team_id == team_id)
    if report_id is not None:
        q = q.filter(RescueMission.report_id == report_id)
    if my_missions or current_user.role == UserRole.FIELD:
        my_team = db.query(FieldTeam).filter(FieldTeam.leader_user_id == current_user.id).first()
        if not my_team:
            mem = (
                db.query(FieldTeamMember)
                .filter(FieldTeamMember.user_id == current_user.id, FieldTeamMember.is_active == True)
                .first()
            )
            my_team = mem.team if mem else None
        if not my_team:
            return []
        q = q.filter(RescueMission.team_id == my_team.id)

    missions = q.order_by(RescueMission.assigned_at.desc()).all()
    return [_serialize_mission(m) for m in missions]


@missions_router.get("/{mission_ref}", response_model=MissionRead)
def get_mission(
    mission_ref: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    mission = _find_mission(db, mission_ref)
    return _serialize_mission(mission)


@missions_router.get("/{mission_ref}/locations", response_model=List[MissionLocationRead])
def get_mission_location_history(
    mission_ref: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    mission = _find_mission(db, mission_ref)
    pts = (
        db.query(TeamLocationHistory)
        .filter(TeamLocationHistory.mission_id == mission.id)
        .order_by(TeamLocationHistory.recorded_at.asc())
        .all()
    )
    return [MissionLocationRead.model_validate(p) for p in pts]


@missions_router.patch("/{mission_ref}/accept", response_model=MissionRead)
def accept_mission(
    mission_ref: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.FIELD, UserRole.ADMIN, UserRole.COORDINATOR)),
):
    mission = _find_mission(db, mission_ref)
    _ensure_mission_actor(mission, current_user)
    record_mission_transition(db, mission, MissionStatus.ACCEPTED, current_user.id, "Mission accepted by field team.")
    if mission.report:
        mission.report.status = PublicReportStatus.DISPATCHED
        mission.report.status_reason = f"{mission.team.team_name} accepted dispatch."

    create_notification(
        db,
        recipient_role="COORDINATOR",
        notification_type="MISSION_ACCEPTED",
        title=f"Mission Accepted: {mission.mission_id}",
        message=f"{mission.team.team_name} accepted mission {mission.mission_id}.",
        entity_type="mission",
        entity_id=mission.mission_id,
    )
    record_audit(
        db,
        user_id=current_user.id,
        action="ACCEPT_MISSION",
        entity_type="mission",
        entity_id=mission.mission_id,
    )
    db.commit()
    db.refresh(mission)
    return _serialize_mission(mission)


@missions_router.patch("/{mission_ref}/reject", response_model=MissionRead)
def reject_mission(
    mission_ref: str,
    payload: MissionRejectRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.FIELD, UserRole.ADMIN, UserRole.COORDINATOR)),
):
    mission = _find_mission(db, mission_ref)
    _ensure_mission_actor(mission, current_user)
    mission.rejection_reason = payload.reason
    record_mission_transition(db, mission, MissionStatus.REJECTED, current_user.id, payload.reason)
    release_mission_resources(db, mission, current_user.id)

    for role in ("COORDINATOR", "ADMIN"):
        create_notification(
            db,
            recipient_role=role,
            notification_type="MISSION_REJECTED",
            title=f"Mission Rejected: {mission.mission_id}",
            message=f"{mission.team.team_name} rejected mission: {payload.reason}",
            entity_type="mission",
            entity_id=mission.mission_id,
        )
    record_audit(
        db,
        user_id=current_user.id,
        action="REJECT_MISSION",
        entity_type="mission",
        entity_id=mission.mission_id,
        details={"reason": payload.reason},
    )
    db.commit()
    db.refresh(mission)
    return _serialize_mission(mission)


@missions_router.patch("/{mission_ref}/start", response_model=MissionRead)
def start_mission(
    mission_ref: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.FIELD, UserRole.ADMIN, UserRole.COORDINATOR)),
):
    mission = _find_mission(db, mission_ref)
    _ensure_mission_actor(mission, current_user)
    record_mission_transition(db, mission, MissionStatus.EN_ROUTE, current_user.id, "Field team started travelling.")

    create_notification(
        db,
        recipient_role="COORDINATOR",
        notification_type="TEAM_EN_ROUTE",
        title=f"Team En Route: {mission.mission_id}",
        message=f"{mission.team.team_name} is now travelling to the disaster site.",
        entity_type="mission",
        entity_id=mission.mission_id,
    )
    record_audit(
        db,
        user_id=current_user.id,
        action="START_MISSION",
        entity_type="mission",
        entity_id=mission.mission_id,
    )
    db.commit()
    db.refresh(mission)
    return _serialize_mission(mission)


@missions_router.patch("/{mission_ref}/arrive", response_model=MissionRead)
def arrive_at_site(
    mission_ref: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.FIELD, UserRole.ADMIN, UserRole.COORDINATOR)),
):
    mission = _find_mission(db, mission_ref)
    _ensure_mission_actor(mission, current_user)
    record_mission_transition(db, mission, MissionStatus.ARRIVED, current_user.id, "Field team arrived at disaster site.")

    create_notification(
        db,
        recipient_role="COORDINATOR",
        notification_type="TEAM_ARRIVED",
        title=f"Team Arrived: {mission.mission_id}",
        message=f"{mission.team.team_name} arrived on site.",
        entity_type="mission",
        entity_id=mission.mission_id,
    )
    record_audit(
        db,
        user_id=current_user.id,
        action="ARRIVE_MISSION",
        entity_type="mission",
        entity_id=mission.mission_id,
    )
    db.commit()
    db.refresh(mission)
    return _serialize_mission(mission)


@missions_router.patch("/{mission_ref}/start-rescue", response_model=MissionRead)
def start_rescue_operation(
    mission_ref: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.FIELD, UserRole.ADMIN, UserRole.COORDINATOR)),
):
    mission = _find_mission(db, mission_ref)
    _ensure_mission_actor(mission, current_user)
    record_mission_transition(
        db, mission, MissionStatus.RESCUE_IN_PROGRESS, current_user.id, "Active rescue operations started."
    )
    record_audit(
        db,
        user_id=current_user.id,
        action="START_RESCUE_OPERATION",
        entity_type="mission",
        entity_id=mission.mission_id,
    )
    db.commit()
    db.refresh(mission)
    return _serialize_mission(mission)


@missions_router.patch("/{mission_ref}/status", response_model=MissionRead)
def update_mission_status(
    mission_ref: str,
    payload: MissionStatusUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.FIELD, UserRole.ADMIN, UserRole.COORDINATOR)),
):
    mission = _find_mission(db, mission_ref)
    _ensure_mission_actor(mission, current_user)
    record_mission_transition(db, mission, payload.status, current_user.id, payload.remarks)
    record_audit(
        db,
        user_id=current_user.id,
        action="UPDATE_MISSION_STATUS",
        entity_type="mission",
        entity_id=mission.mission_id,
        details={"new_status": payload.status.value, "remarks": payload.remarks},
    )
    db.commit()
    db.refresh(mission)
    return _serialize_mission(mission)


@missions_router.patch("/{mission_ref}/complete", response_model=MissionRead)
def complete_mission(
    mission_ref: str,
    payload: MissionCompleteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.FIELD, UserRole.ADMIN, UserRole.COORDINATOR)),
):
    mission = _find_mission(db, mission_ref)
    _ensure_mission_actor(mission, current_user)
    mission.completion_notes = payload.completion_notes
    record_mission_transition(
        db,
        mission,
        MissionStatus.COMPLETED,
        current_user.id,
        payload.completion_notes or "Rescue operation completed.",
    )

    # Reconcile returned resources or mark consumed
    returned_map = {r.resource_id: r.quantity for r in payload.returned_resources}
    for mr in mission.resources:
        ret_qty = min(mr.allocated_quantity - mr.returned_quantity, returned_map.get(mr.resource_id, 0.0))
        if ret_qty > 0 and mr.resource:
            mr.resource.available_quantity = min(mr.resource.total_quantity, mr.resource.available_quantity + ret_qty)
            mr.resource.allocated_quantity = max(0.0, mr.resource.allocated_quantity - ret_qty)
            mr.resource.update_status()
            mr.returned_quantity += ret_qty
            mr.status = "PARTIAL_RETURNED" if mr.returned_quantity < mr.allocated_quantity else "RETURNED"
        elif mr.status == "ALLOCATED":
            if mr.resource:
                # Consumed during operation: reduce total & allocated
                unreturned = max(0.0, mr.allocated_quantity - mr.returned_quantity)
                mr.resource.allocated_quantity = max(0.0, mr.resource.allocated_quantity - unreturned)
                mr.resource.total_quantity = max(mr.resource.available_quantity, mr.resource.total_quantity - unreturned)
                mr.resource.update_status()
            mr.status = "CONSUMED"

    create_notification(
        db,
        recipient_role="COORDINATOR",
        notification_type="MISSION_COMPLETED",
        title=f"Mission Completed: {mission.mission_id}",
        message=f"{mission.team.team_name} completed rescue operations.",
        entity_type="mission",
        entity_id=mission.mission_id,
    )
    record_audit(
        db,
        user_id=current_user.id,
        action="COMPLETE_MISSION",
        entity_type="mission",
        entity_id=mission.mission_id,
        details={"completion_notes": payload.completion_notes},
    )
    db.commit()
    db.refresh(mission)
    return _serialize_mission(mission)


@missions_router.patch("/{mission_ref}/cancel", response_model=MissionRead)
def cancel_mission(
    mission_ref: str,
    payload: MissionRejectRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    mission = _find_mission(db, mission_ref)
    record_mission_transition(db, mission, MissionStatus.CANCELLED, current_user.id, payload.reason)
    release_mission_resources(db, mission, current_user.id)

    _notify_team(
        db,
        mission.team,
        notification_type="MISSION_CANCELLED",
        title=f"Mission Cancelled: {mission.mission_id}",
        message=f"Mission cancelled: {payload.reason}",
        entity_id=mission.mission_id,
    )
    record_audit(
        db,
        user_id=current_user.id,
        action="CANCEL_MISSION",
        entity_type="mission",
        entity_id=mission.mission_id,
        details={"reason": payload.reason},
    )
    db.commit()
    db.refresh(mission)
    return _serialize_mission(mission)


@missions_router.post("/{mission_ref}/reassign", response_model=MissionRead)
def reassign_mission(
    mission_ref: str,
    payload: MissionReassignRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    """Stop previous team tracking, release resources, preserve history, and assign a new team."""
    old_mission = _find_mission(db, mission_ref)
    if old_mission.status in (MissionStatus.COMPLETED, MissionStatus.CANCELLED, MissionStatus.REASSIGNED):
        raise HTTPException(status_code=400, detail=f"Cannot reassign mission in status {old_mission.status.value}")

    new_team = db.query(FieldTeam).filter(FieldTeam.id == payload.new_team_id).first()
    if not new_team:
        raise HTTPException(status_code=404, detail="New field team not found")
    if new_team.availability_status != TeamAvailabilityStatus.AVAILABLE:
        raise HTTPException(status_code=400, detail=f"Team '{new_team.team_name}' is not available")

    # Capture unreturned resources to transfer cleanly
    transfer_items: List[MissionResourceInput] = []
    for mr in old_mission.resources:
        unreturned = max(0.0, mr.allocated_quantity - mr.returned_quantity)
        if unreturned > 0:
            transfer_items.append(MissionResourceInput(resource_id=mr.resource_id, quantity=unreturned))

    old_team = old_mission.team
    record_mission_transition(db, old_mission, MissionStatus.REASSIGNED, current_user.id, payload.reason)
    release_mission_resources(db, old_mission, current_user.id)

    _notify_team(
        db,
        old_team,
        notification_type="MISSION_REASSIGNED",
        title=f"Mission Reassigned: {old_mission.mission_id}",
        message=f"You have been stood down from {old_mission.mission_id}: {payload.reason}",
        entity_id=old_mission.mission_id,
    )

    new_mission = RescueMission(
        mission_id=generate_mission_code(db),
        report_id=old_mission.report_id,
        team_id=new_team.id,
        assigned_by_id=current_user.id,
        status=MissionStatus.ASSIGNED,
        instructions=payload.instructions or old_mission.instructions,
        precision_restricted=old_mission.precision_restricted,
        dispatched_at=datetime.utcnow(),
    )
    db.add(new_mission)
    db.flush()

    if transfer_items:
        allocate_resources_transactionally(db, new_mission, transfer_items, current_user.id)

    new_team.availability_status = TeamAvailabilityStatus.ON_MISSION
    if old_mission.report:
        old_mission.report.status = PublicReportStatus.TEAM_ASSIGNED
        old_mission.report.status_reason = f"Reassigned to {new_team.team_name} ({new_team.team_code})"

    db.add(
        MissionStatusHistory(
            mission_id=new_mission.id,
            previous_status=None,
            new_status=MissionStatus.ASSIGNED.value,
            changed_by_id=current_user.id,
            remarks=f"Reassigned from {old_mission.mission_id}: {payload.reason}",
        )
    )

    _notify_team(
        db,
        new_team,
        notification_type="MISSION_ASSIGNED",
        title=f"Reassigned Mission: {new_mission.mission_id}",
        message=f"Assigned to report {old_mission.report.report_id if old_mission.report else ''}.",
        entity_id=new_mission.mission_id,
    )
    record_audit(
        db,
        user_id=current_user.id,
        action="REASSIGN_MISSION",
        entity_type="mission",
        entity_id=old_mission.mission_id,
        details={"new_mission_id": new_mission.mission_id, "new_team_id": new_team.id, "reason": payload.reason},
    )

    db.commit()
    db.refresh(new_mission)
    return _serialize_mission(new_mission)


@missions_router.post("/{mission_ref}/location")
def post_mission_location(
    mission_ref: str,
    payload: LocationUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.FIELD, UserRole.ADMIN, UserRole.COORDINATOR)),
):
    """Receive live GPS update from authorized field team for an active mission."""
    mission = _find_mission(db, mission_ref)
    _ensure_mission_actor(mission, current_user)

    if mission.status not in (
        MissionStatus.DISPATCHED,
        MissionStatus.EN_ROUTE,
        MissionStatus.ARRIVED,
        MissionStatus.RESCUE_IN_PROGRESS,
    ):
        raise HTTPException(
            status_code=400,
            detail=f"Live location updates are only accepted during active missions (current: {mission.status.value})",
        )

    now = datetime.utcnow()
    team = mission.team
    team.current_latitude = payload.latitude
    team.current_longitude = payload.longitude
    team.location_accuracy = payload.accuracy
    team.last_location_update = now

    hist = TeamLocationHistory(
        mission_id=mission.id,
        team_id=team.id,
        latitude=payload.latitude,
        longitude=payload.longitude,
        accuracy=payload.accuracy,
        recorded_at=now,
    )
    db.add(hist)
    db.commit()

    ws_manager.emit_staff(
        "team_location",
        {
            "mission_id": mission.mission_id,
            "team_id": team.id,
            "team_code": team.team_code,
            "latitude": payload.latitude,
            "longitude": payload.longitude,
            "accuracy": payload.accuracy,
            "recorded_at": now.isoformat(),
        },
        roles=["ADMIN", "COORDINATOR"],
    )

    if mission.report and mission.is_live_tracking_active:
        restricted = bool(mission.report.precision_restricted or mission.precision_restricted)
        pub_lat = round(payload.latitude, 2) if restricted else payload.latitude
        pub_lon = round(payload.longitude, 2) if restricted else payload.longitude
        ws_manager.emit_tracker(
            mission.report.report_id,
            "team_location",
            {
                "report_id": mission.report.report_id,
                "mission_id": mission.mission_id,
                "latitude": pub_lat,
                "longitude": pub_lon,
                "precision_restricted": restricted,
                "recorded_at": now.isoformat(),
            },
        )

    return {"status": "ok", "recorded_at": now}


@missions_router.post("/{mission_ref}/resources", response_model=MissionRead)
def add_mission_resources(
    mission_ref: str,
    items: List[MissionResourceInput],
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    mission = _find_mission(db, mission_ref)
    if mission.status in (MissionStatus.COMPLETED, MissionStatus.CANCELLED, MissionStatus.REASSIGNED, MissionStatus.REJECTED):
        raise HTTPException(status_code=400, detail="Cannot allocate resources to closed mission")

    allocate_resources_transactionally(db, mission, items, current_user.id)
    _notify_team(
        db,
        mission.team,
        notification_type="MISSION_RESOURCES_UPDATED",
        title=f"Resources Updated: {mission.mission_id}",
        message="Additional relief resources have been allocated to your mission.",
        entity_id=mission.mission_id,
    )
    db.commit()
    db.refresh(mission)
    return _serialize_mission(mission)


@missions_router.post("/{mission_ref}/resource-request", response_model=ResourceRequestRead, status_code=201)
def create_resource_request(
    mission_ref: str,
    payload: ResourceRequestCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.FIELD)),
):
    mission = _find_mission(db, mission_ref)
    req = ResourceRequest(
        mission_id=mission.id,
        report_id=payload.report_id or mission.report_id,
        requested_by_id=current_user.id,
        resource_type=payload.resource_type,
        resource_name=payload.resource_name,
        requested_quantity=payload.requested_quantity,
        reason=payload.reason,
        status="PENDING",
    )
    db.add(req)
    create_notification(
        db,
        recipient_role="ADMIN",
        notification_type="ADDITIONAL_RESOURCE_REQUEST",
        title=f"Resource Request: {payload.resource_name}",
        message=f"Requested {payload.requested_quantity} units for {mission.mission_id}.",
        entity_type="mission",
        entity_id=mission.mission_id,
    )
    record_audit(
        db,
        user_id=current_user.id,
        action="REQUEST_ADDITIONAL_RESOURCES",
        entity_type="mission",
        entity_id=mission.mission_id,
        details={"resource_name": payload.resource_name, "quantity": payload.requested_quantity},
    )
    db.commit()
    db.refresh(req)
    out = ResourceRequestRead.model_validate(req)
    out.requested_by_name = current_user.full_name or current_user.username
    return out


@requests_router.get("", response_model=List[ResourceRequestRead])
def list_resource_requests(
    status: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.FIELD)),
):
    q = db.query(ResourceRequest)
    if status:
        q = q.filter(ResourceRequest.status == status.upper())
    reqs = q.order_by(ResourceRequest.created_at.desc()).all()
    result = []
    for r in reqs:
        item = ResourceRequestRead.model_validate(r)
        if r.requested_by:
            item.requested_by_name = r.requested_by.full_name or r.requested_by.username
        result.append(item)
    return result


@requests_router.patch("/{req_id}/review", response_model=ResourceRequestRead)
def review_resource_request(
    req_id: int,
    payload: ResourceRequestReview,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
):
    req = db.query(ResourceRequest).filter(ResourceRequest.id == req_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Resource request not found")
    decision = payload.status.upper()
    if decision not in ("APPROVED", "DENIED"):
        raise HTTPException(status_code=400, detail="Status must be APPROVED or DENIED")
    req.status = decision
    req.reviewed_by_id = current_user.id
    req.review_notes = payload.review_notes

    create_notification(
        db,
        recipient_id=req.requested_by_id,
        notification_type="RESOURCE_REQUEST_REVIEWED",
        title=f"Resource Request {decision}",
        message=f"Admin {decision.lower()} request for {req.requested_quantity} {req.resource_name}.",
        entity_type="resource_request",
        entity_id=str(req.id),
    )
    record_audit(
        db,
        user_id=current_user.id,
        action=f"RESOURCE_REQUEST_{decision}",
        entity_type="resource_request",
        entity_id=str(req.id),
        details={"notes": payload.review_notes},
    )
    db.commit()
    db.refresh(req)
    out = ResourceRequestRead.model_validate(req)
    if req.requested_by:
        out.requested_by_name = req.requested_by.full_name or req.requested_by.username
    return out
