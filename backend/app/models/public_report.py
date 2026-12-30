import enum
from datetime import datetime
from sqlalchemy import (
    Column, Integer, String, Float, DateTime, Text, Boolean,
    Enum as SAEnum, ForeignKey, JSON
)
from sqlalchemy.orm import relationship
from app.core.database import Base
from app.models.disaster import DisasterType


class PublicReportStatus(str, enum.Enum):
    SUBMITTED = "SUBMITTED"
    UNDER_VERIFICATION = "UNDER_VERIFICATION"
    VERIFIED = "VERIFIED"
    TEAM_ASSIGNED = "TEAM_ASSIGNED"
    DISPATCHED = "DISPATCHED"
    EN_ROUTE = "EN_ROUTE"
    ARRIVED = "ARRIVED"
    RESCUE_IN_PROGRESS = "RESCUE_IN_PROGRESS"
    COMPLETED = "COMPLETED"
    DUPLICATE = "DUPLICATE"
    REJECTED = "REJECTED"
    CANCELLED = "CANCELLED"
    NEEDS_INFO = "NEEDS_INFO"


class PublicDisasterReport(Base):
    __tablename__ = "public_disaster_reports"

    id = Column(Integer, primary_key=True, index=True)
    report_id = Column(String(32), unique=True, index=True, nullable=False)
    tracking_token_hash = Column(String(128), nullable=False, index=True)

    disaster_type = Column(SAEnum(DisasterType), nullable=False, index=True)
    description = Column(Text, nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    address = Column(String(500), nullable=True)

    reported_severity = Column(Float, nullable=False)  # 1.0 - 10.0
    verified_severity = Column(Float, nullable=True)
    severity_reason = Column(Text, nullable=True)

    affected_people = Column(Integer, nullable=True)
    injured_people = Column(Integer, nullable=True)
    reporter_name = Column(String(120), nullable=True)
    reporter_contact = Column(String(60), nullable=True)
    additional_info = Column(Text, nullable=True)
    attachments_json = Column(JSON, default=list)

    status = Column(SAEnum(PublicReportStatus), default=PublicReportStatus.SUBMITTED, nullable=False, index=True)
    status_reason = Column(Text, nullable=True)
    priority_score = Column(Float, default=0.0, index=True)
    analysis_status = Column(String(20), default="PENDING", nullable=False)
    precision_restricted = Column(Boolean, default=False, nullable=False)

    linked_disaster_id = Column(Integer, ForeignKey("disasters.id"), nullable=True, index=True)
    duplicate_of_report_id = Column(Integer, ForeignKey("public_disaster_reports.id"), nullable=True)
    assigned_coordinator_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)

    verified_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False, index=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    analysis = relationship("DisasterAnalysis", back_populates="report", uselist=False, cascade="all, delete-orphan")
    missions = relationship("RescueMission", back_populates="report", cascade="all, delete-orphan")
    assigned_coordinator = relationship("User", foreign_keys=[assigned_coordinator_id])
    linked_disaster = relationship("Disaster", foreign_keys=[linked_disaster_id])


class DisasterAnalysis(Base):
    __tablename__ = "disaster_analyses"

    id = Column(Integer, primary_key=True, index=True)
    report_id = Column(Integer, ForeignKey("public_disaster_reports.id"), unique=True, nullable=False, index=True)

    suggested_severity = Column(Float, nullable=False, default=5.0)
    priority_score = Column(Float, nullable=False, default=50.0)
    recommended_resources_json = Column(JSON, default=list)
    recommended_personnel = Column(Integer, default=4)
    recommended_team_type = Column(String(100), nullable=True)
    risk_factors_json = Column(JSON, default=list)
    reasoning = Column(Text, nullable=True)
    potential_duplicates_json = Column(JSON, default=list)
    nearby_context_json = Column(JSON, default=dict)
    is_advisory = Column(Boolean, default=True, nullable=False)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    report = relationship("PublicDisasterReport", back_populates="analysis")
