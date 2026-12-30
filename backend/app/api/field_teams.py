from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, hash_password, require_roles
from app.models.mission import FieldTeam, FieldTeamMember, MissionStatus, TeamAvailabilityStatus
from app.models.public_report import PublicDisasterReport
from app.models.user import User, UserRole
from app.schemas.mission import (
    FieldTeamCreate,
    FieldTeamMemberCreate,
    FieldTeamMemberRead,
    FieldTeamMemberUpdate,
    FieldTeamRead,
    FieldTeamUpdate,
)
from app.services.ai_analysis import rank_field_teams
from app.services.operations_service import record_audit

router = APIRouter(prefix="/api/field-teams", tags=["Field Teams"])


def get_user_team(db: Session, user_id: int) -> Optional[FieldTeam]:
    team = db.query(FieldTeam).filter(FieldTeam.leader_user_id == user_id).first()
    if team:
        return team
    member = (
        db.query(FieldTeamMember)
        .filter(FieldTeamMember.user_id == user_id, FieldTeamMember.is_active == True)
        .first()
    )
    return member.team if member else None


def _serialize_team(team: FieldTeam, dist_km: Optional[float] = None, score: Optional[float] = None) -> FieldTeamRead:
    active_msn = next(
        (
            m.mission_id
            for m in team.missions
            if m.status not in (MissionStatus.COMPLETED, MissionStatus.REJECTED, MissionStatus.CANCELLED, MissionStatus.REASSIGNED)
        ),
        None,
    )
    data = FieldTeamRead.model_validate(team)
    data.distance_km = dist_km
    data.suitability_score = score
    data.active_mission_id = active_msn
    data.members = [
        FieldTeamMemberRead.model_validate(m)
        for m in sorted(team.members, key=lambda x: x.id)
    ]
    return data


@router.get("", response_model=List[FieldTeamRead])
def list_field_teams(
    report_id: Optional[str] = Query(None, description="Optional report ID or numeric ID to rank by suitability"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if report_id:
        report = None
        if report_id.isdigit():
            report = db.query(PublicDisasterReport).filter(PublicDisasterReport.id == int(report_id)).first()
        if not report:
            report = db.query(PublicDisasterReport).filter(PublicDisasterReport.report_id == report_id).first()
        if report:
            return [_serialize_team(t, dist, score) for t, dist, score in rank_field_teams(db, report)]

    teams = db.query(FieldTeam).order_by(FieldTeam.team_code).all()
    return [_serialize_team(t) for t in teams]


@router.get("/available", response_model=List[FieldTeamRead])
def list_available_teams(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    teams = (
        db.query(FieldTeam)
        .filter(FieldTeam.availability_status == TeamAvailabilityStatus.AVAILABLE)
        .order_by(FieldTeam.team_code)
        .all()
    )
    return [_serialize_team(t) for t in teams]


@router.get("/my-team", response_model=FieldTeamRead)
def get_my_field_team(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    team = get_user_team(db, current_user.id)
    if not team:
        raise HTTPException(status_code=404, detail="No field team linked to current user")
    return _serialize_team(team)


@router.post("", response_model=FieldTeamRead, status_code=201)
def create_field_team(
    payload: FieldTeamCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    code = payload.team_code.strip().upper()
    if db.query(FieldTeam).filter(FieldTeam.team_code == code).first():
        raise HTTPException(status_code=400, detail="Team code already exists")
    data = payload.model_dump()
    data["team_code"] = code
    team = FieldTeam(**data)
    db.add(team)
    db.flush()
    record_audit(
        db,
        user_id=current_user.id,
        action="CREATE_FIELD_TEAM",
        entity_type="field_team",
        entity_id=team.team_code,
        details={"team_name": team.team_name, "contact_phone": team.contact_phone},
    )
    db.commit()
    db.refresh(team)
    return _serialize_team(team)


@router.patch("/{team_id}", response_model=FieldTeamRead)
def update_field_team(
    team_id: int,
    payload: FieldTeamUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    team = db.query(FieldTeam).filter(FieldTeam.id == team_id).first()
    if not team:
        raise HTTPException(status_code=404, detail=f"Field team {team_id} not found")
    updates = payload.model_dump(exclude_none=True)
    for k, v in updates.items():
        setattr(team, k, v)
    record_audit(
        db,
        user_id=current_user.id,
        action="UPDATE_FIELD_TEAM",
        entity_type="field_team",
        entity_id=team.team_code,
        details=updates,
    )
    db.commit()
    db.refresh(team)
    return _serialize_team(team)


@router.post("/{team_id}/members", response_model=FieldTeamMemberRead, status_code=201)
def add_field_team_member(
    team_id: int,
    payload: FieldTeamMemberCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    """Create a field team member and issue their separate login ID & passcode."""
    team = db.query(FieldTeam).filter(FieldTeam.id == team_id).first()
    if not team:
        raise HTTPException(status_code=404, detail=f"Field team {team_id} not found")

    login_id = payload.login_id.strip()
    if len(login_id) < 3:
        raise HTTPException(status_code=400, detail="Member login ID must be at least 3 characters")

    if db.query(User).filter(User.username == login_id).first() or db.query(FieldTeamMember).filter(FieldTeamMember.member_code == login_id).first():
        raise HTTPException(status_code=400, detail=f"Login ID '{login_id}' is already in use")

    raw_password = (payload.password or "field123").strip()
    if len(raw_password) < 4:
        raise HTTPException(status_code=400, detail="Passcode must be at least 4 characters")

    # Generate unique synthetic email for field account
    safe_local = "".join(ch.lower() if ch.isalnum() or ch in ("_", "-", ".") else "_" for ch in login_id)
    email = f"{safe_local}@field.aegis.local"
    suffix = 1
    while db.query(User).filter(User.email == email).first():
        email = f"{safe_local}_{suffix}@field.aegis.local"
        suffix += 1

    user = User(
        username=login_id,
        email=email,
        hashed_password=hash_password(raw_password),
        full_name=payload.full_name.strip(),
        role=UserRole.FIELD,
        is_active=True,
    )
    db.add(user)
    db.flush()

    member = FieldTeamMember(
        team_id=team.id,
        user_id=user.id,
        member_code=login_id,
        full_name=payload.full_name.strip(),
        role_in_team=(payload.role_in_team or "Responder").strip(),
        phone_number=payload.phone_number.strip() if payload.phone_number else None,
        is_active=True,
    )
    db.add(member)

    if not team.leader_user_id:
        team.leader_user_id = user.id
    if not team.contact_phone and member.phone_number:
        team.contact_phone = member.phone_number

    active_count = db.query(FieldTeamMember).filter(FieldTeamMember.team_id == team.id, FieldTeamMember.is_active == True).count() + 1
    if active_count > team.team_strength:
        team.team_strength = active_count

    record_audit(
        db,
        user_id=current_user.id,
        action="ADD_FIELD_MEMBER",
        entity_type="field_team",
        entity_id=team.team_code,
        details={"member_code": login_id, "full_name": member.full_name, "role_in_team": member.role_in_team},
    )
    db.commit()
    db.refresh(member)
    return FieldTeamMemberRead.model_validate(member)


@router.patch("/{team_id}/members/{member_id}", response_model=FieldTeamMemberRead)
def update_or_reset_member_login(
    team_id: int,
    member_id: int,
    payload: FieldTeamMemberUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    """Allow Coordinator/Admin to reset a member's Login ID, passcode, phone, or active status."""
    member = (
        db.query(FieldTeamMember)
        .filter(FieldTeamMember.id == member_id, FieldTeamMember.team_id == team_id)
        .first()
    )
    if not member:
        raise HTTPException(status_code=404, detail="Field team member not found")

    user = member.user
    changes = {}

    if payload.new_login_id is not None:
        new_id = payload.new_login_id.strip()
        if len(new_id) < 3:
            raise HTTPException(status_code=400, detail="New login ID must be at least 3 characters")
        if new_id != member.member_code:
            conflict_user = db.query(User).filter(User.username == new_id, User.id != member.user_id).first()
            conflict_mem = db.query(FieldTeamMember).filter(FieldTeamMember.member_code == new_id, FieldTeamMember.id != member.id).first()
            if conflict_user or conflict_mem:
                raise HTTPException(status_code=400, detail=f"Login ID '{new_id}' is already taken")
            changes["old_login_id"] = member.member_code
            changes["new_login_id"] = new_id
            member.member_code = new_id
            if user:
                user.username = new_id

    if payload.new_password is not None and payload.new_password.strip():
        pw = payload.new_password.strip()
        if len(pw) < 4:
            raise HTTPException(status_code=400, detail="Passcode must be at least 4 characters")
        if user:
            user.hashed_password = hash_password(pw)
        changes["password_reset"] = True

    if payload.full_name is not None:
        member.full_name = payload.full_name.strip()
        if user:
            user.full_name = member.full_name
        changes["full_name"] = member.full_name

    if payload.phone_number is not None:
        member.phone_number = payload.phone_number.strip() or None
        changes["phone_number"] = member.phone_number

    if payload.role_in_team is not None:
        member.role_in_team = payload.role_in_team.strip()
        changes["role_in_team"] = member.role_in_team

    if payload.is_active is not None:
        member.is_active = payload.is_active
        if user:
            user.is_active = payload.is_active
        changes["is_active"] = payload.is_active

    record_audit(
        db,
        user_id=current_user.id,
        action="RESET_MEMBER_LOGIN",
        entity_type="field_member",
        entity_id=str(member.id),
        details=changes,
    )
    db.commit()
    db.refresh(member)
    return FieldTeamMemberRead.model_validate(member)


@router.delete("/{team_id}/members/{member_id}")
def deactivate_member(
    team_id: int,
    member_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    member = (
        db.query(FieldTeamMember)
        .filter(FieldTeamMember.id == member_id, FieldTeamMember.team_id == team_id)
        .first()
    )
    if not member:
        raise HTTPException(status_code=404, detail="Field team member not found")
    member.is_active = False
    if member.user:
        member.user.is_active = False
    record_audit(
        db,
        user_id=current_user.id,
        action="DEACTIVATE_FIELD_MEMBER",
        entity_type="field_member",
        entity_id=str(member.id),
        details={"member_code": member.member_code},
    )
    db.commit()
    return {"status": "deactivated", "member_id": member_id}


@router.get("/{team_id}", response_model=FieldTeamRead)
def get_field_team(
    team_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    team = db.query(FieldTeam).filter(FieldTeam.id == team_id).first()
    if not team:
        raise HTTPException(status_code=404, detail=f"Field team {team_id} not found")
    return _serialize_team(team)


@router.get("/{team_id}/location")
def get_field_team_location(
    team_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    team = db.query(FieldTeam).filter(FieldTeam.id == team_id).first()
    if not team:
        raise HTTPException(status_code=404, detail=f"Field team {team_id} not found")
    return {
        "team_id": team.id,
        "team_code": team.team_code,
        "team_name": team.team_name,
        "availability_status": team.availability_status.value,
        "latitude": team.current_latitude,
        "longitude": team.current_longitude,
        "accuracy": team.location_accuracy,
        "last_location_update": team.last_location_update,
    }
