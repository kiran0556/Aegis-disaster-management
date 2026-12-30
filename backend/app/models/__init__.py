from app.core.database import Base, engine, patch_metadata_for_sqlite
from app.models.user import User, UserRole
from app.models.disaster import Disaster, DisasterType, DisasterStatus, DataSourceType
from app.models.zone import Zone, ZonePriority
from app.models.depot import Depot, DepotType
from app.models.resource import Resource, ResourceType, ResourceStatus
from app.models.public_report import PublicDisasterReport, PublicReportStatus, DisasterAnalysis
from app.models.mission import (
    FieldTeam, FieldTeamMember, TeamAvailabilityStatus,
    RescueMission, MissionStatus,
    MissionResource, TeamLocationHistory, MissionStatusHistory,
)
from app.models.operations import Notification, AuditLog, ResourceRequest

if engine.dialect.name == "sqlite":
    patch_metadata_for_sqlite(Base.metadata)

__all__ = [
    "User", "UserRole",
    "Disaster", "DisasterType", "DisasterStatus", "DataSourceType",
    "Zone", "ZonePriority",
    "Depot", "DepotType",
    "Resource", "ResourceType", "ResourceStatus",
    "PublicDisasterReport", "PublicReportStatus", "DisasterAnalysis",
    "FieldTeam", "FieldTeamMember", "TeamAvailabilityStatus",
    "RescueMission", "MissionStatus",
    "MissionResource", "TeamLocationHistory", "MissionStatusHistory",
    "Notification", "AuditLog", "ResourceRequest",
]
