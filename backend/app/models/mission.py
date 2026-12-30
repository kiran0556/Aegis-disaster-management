import enum
from datetime import datetime
from sqlalchemy import (
    Column, Integer, String, Float, DateTime, Text, Boolean,
    Enum as SAEnum, ForeignKey, JSON
)
from sqlalchemy.orm import relationship
from app.core.database import Base


class TeamAvailabilityStatus(str, enum.Enum):
    AVAILABLE = "AVAILABLE"
    ON_MISSION = "ON_MISSION"
    BUSY = "BUSY"
    OFF_DUTY = "OFF_DUTY"


class MissionStatus(str, enum.Enum):
    ASSIGNED = "ASSIGNED"
    ACCEPTED = "ACCEPTED"
    REJECTED = "REJECTED"
    DISPATCHED = "DISPATCHED"
    EN_ROUTE = "EN_ROUTE"
    ARRIVED = "ARRIVED"
    RESCUE_IN_PROGRESS = "RESCUE_IN_PROGRESS"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"
    REASSIGNED = "REASSIGNED"


class FieldTeam(Base):
    __tablename__ = "field_teams"

    id = Column(Integer, primary_key=True, index=True)
    team_code = Column(String(32), unique=True, index=True, nullable=False)
    team_name = Column(String(120), nullable=False)
    leader_name = Column(String(120), nullable=False)
    leader_user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    contact_phone = Column(String(32), nullable=True)

    team_strength = Column(Integer, nullable=False, default=6)
    specialization = Column(String(120), nullable=False)  # e.g. FLOOD_RESCUE, MEDICAL, URBAN_SAR, FIRE
    vehicle_type = Column(String(100), nullable=True)
    available_equipment_json = Column(JSON, default=list)

    availability_status = Column(
        SAEnum(TeamAvailabilityStatus),
        default=TeamAvailabilityStatus.AVAILABLE,
        nullable=False,
        index=True,
    )
    current_latitude = Column(Float, nullable=True)
    current_longitude = Column(Float, nullable=True)
    location_accuracy = Column(Float, nullable=True)
    last_location_update = Column(DateTime, nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    leader_user = relationship("User", foreign_keys=[leader_user_id])
    missions = relationship("RescueMission", back_populates="team")
    members = relationship("FieldTeamMember", back_populates="team", cascade="all, delete-orphan")


class FieldTeamMember(Base):
    __tablename__ = "field_team_members"

    id = Column(Integer, primary_key=True, index=True)
    team_id = Column(Integer, ForeignKey("field_teams.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), unique=True, nullable=False, index=True)
    member_code = Column(String(40), unique=True, index=True, nullable=False)
    full_name = Column(String(120), nullable=False)
    role_in_team = Column(String(80), nullable=False, default="Responder")
    phone_number = Column(String(32), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    team = relationship("FieldTeam", back_populates="members")
    user = relationship("User", foreign_keys=[user_id])


class RescueMission(Base):
    __tablename__ = "rescue_missions"

    id = Column(Integer, primary_key=True, index=True)
    mission_id = Column(String(32), unique=True, index=True, nullable=False)
    report_id = Column(Integer, ForeignKey("public_disaster_reports.id"), nullable=False, index=True)
    team_id = Column(Integer, ForeignKey("field_teams.id"), nullable=False, index=True)
    assigned_by_id = Column(Integer, ForeignKey("users.id"), nullable=False)

    status = Column(SAEnum(MissionStatus), default=MissionStatus.ASSIGNED, nullable=False, index=True)
    instructions = Column(Text, nullable=True)
    rejection_reason = Column(Text, nullable=True)
    completion_notes = Column(Text, nullable=True)

    is_live_tracking_active = Column(Boolean, default=False, nullable=False)
    precision_restricted = Column(Boolean, default=False, nullable=False)

    assigned_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    accepted_at = Column(DateTime, nullable=True)
    dispatched_at = Column(DateTime, nullable=True)
    started_at = Column(DateTime, nullable=True)
    arrived_at = Column(DateTime, nullable=True)
    rescue_started_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    report = relationship("PublicDisasterReport", back_populates="missions")
    team = relationship("FieldTeam", back_populates="missions")
    assigned_by = relationship("User", foreign_keys=[assigned_by_id])
    resources = relationship("MissionResource", back_populates="mission", cascade="all, delete-orphan")
    location_history = relationship("TeamLocationHistory", back_populates="mission", cascade="all, delete-orphan")
    status_history = relationship("MissionStatusHistory", back_populates="mission", cascade="all, delete-orphan")


class MissionResource(Base):
    __tablename__ = "mission_resources"

    id = Column(Integer, primary_key=True, index=True)
    mission_id = Column(Integer, ForeignKey("rescue_missions.id"), nullable=False, index=True)
    resource_id = Column(Integer, ForeignKey("resources.id"), nullable=False, index=True)
    allocated_quantity = Column(Float, nullable=False, default=0.0)
    returned_quantity = Column(Float, nullable=False, default=0.0)
    status = Column(String(32), default="ALLOCATED", nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    mission = relationship("RescueMission", back_populates="resources")
    resource = relationship("Resource")


class TeamLocationHistory(Base):
    __tablename__ = "team_location_history"

    id = Column(Integer, primary_key=True, index=True)
    mission_id = Column(Integer, ForeignKey("rescue_missions.id"), nullable=False, index=True)
    team_id = Column(Integer, ForeignKey("field_teams.id"), nullable=False, index=True)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    accuracy = Column(Float, nullable=True)
    recorded_at = Column(DateTime, default=datetime.utcnow, nullable=False, index=True)

    mission = relationship("RescueMission", back_populates="location_history")


class MissionStatusHistory(Base):
    __tablename__ = "mission_status_history"

    id = Column(Integer, primary_key=True, index=True)
    mission_id = Column(Integer, ForeignKey("rescue_missions.id"), nullable=False, index=True)
    previous_status = Column(String(32), nullable=True)
    new_status = Column(String(32), nullable=False)
    changed_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    remarks = Column(Text, nullable=True)
    timestamp = Column(DateTime, default=datetime.utcnow, nullable=False, index=True)

    mission = relationship("RescueMission", back_populates="status_history")
    changed_by = relationship("User", foreign_keys=[changed_by_id])
