from datetime import datetime
from typing import Optional, List, Any
from pydantic import BaseModel, field_validator
from app.models.disaster import DisasterType
from app.models.public_report import PublicReportStatus


class PublicReportCreate(BaseModel):
    disaster_type: DisasterType
    description: str
    latitude: float
    longitude: float
    address: Optional[str] = None
    reported_severity: float
    affected_people: Optional[int] = None
    injured_people: Optional[int] = None
    reporter_name: Optional[str] = None
    reporter_contact: Optional[str] = None
    additional_info: Optional[str] = None

    @field_validator("description")
    @classmethod
    def validate_description(cls, v: str):
        v = v.strip()
        if len(v) < 10:
            raise ValueError("Description must be at least 10 characters")
        return v

    @field_validator("latitude")
    @classmethod
    def validate_lat(cls, v: float):
        if not (-90 <= v <= 90):
            raise ValueError("Latitude must be between -90 and 90")
        return v

    @field_validator("longitude")
    @classmethod
    def validate_lon(cls, v: float):
        if not (-180 <= v <= 180):
            raise ValueError("Longitude must be between -180 and 180")
        return v

    @field_validator("reported_severity")
    @classmethod
    def validate_severity(cls, v: float):
        if not (1.0 <= v <= 10.0):
            raise ValueError("Severity must be between 1.0 and 10.0")
        return v

    @field_validator("affected_people", "injured_people")
    @classmethod
    def validate_non_negative(cls, v: Optional[int]):
        if v is not None and v < 0:
            raise ValueError("Counts cannot be negative")
        return v


class PublicReportCreatedResponse(BaseModel):
    id: int
    report_id: str
    tracking_token: str
    tracking_url: str
    disaster_type: DisasterType
    address: Optional[str] = None
    latitude: float
    longitude: float
    reported_severity: float
    status: PublicReportStatus
    created_at: datetime
    message: str


class TimelineStage(BaseModel):
    key: str
    label: str
    state: str  # completed | current | pending | alternative
    timestamp: Optional[datetime] = None


class PublicTeamSnapshot(BaseModel):
    team_code: str
    team_name: str
    leader_name: Optional[str] = None
    contact_phone: Optional[str] = None
    member_contacts: List[Any] = []
    team_type: str
    team_strength: int
    vehicle_type: Optional[str] = None
    mission_id: str
    mission_status: str
    is_live_tracking_active: bool
    precision_restricted: bool
    current_latitude: Optional[float] = None
    current_longitude: Optional[float] = None
    last_location_update: Optional[datetime] = None
    straight_line_distance_km: Optional[float] = None
    route_distance_km: Optional[float] = None
    eta_minutes: Optional[float] = None
    routing_mode: str = "UNAVAILABLE"
    route_geometry: Optional[List[List[float]]] = None
    location_stale: bool = False


class PublicReportTrackResponse(BaseModel):
    report_id: str
    disaster_type: DisasterType
    description: str
    latitude: float
    longitude: float
    address: Optional[str] = None
    reported_severity: float
    verified_severity: Optional[float] = None
    status: PublicReportStatus
    status_reason: Optional[str] = None
    status_banner: str
    created_at: datetime
    updated_at: datetime
    timeline: List[TimelineStage]
    assigned_team: Optional[PublicTeamSnapshot] = None


class DisasterAnalysisRead(BaseModel):
    id: int
    suggested_severity: float
    priority_score: float
    recommended_resources_json: List[Any] = []
    recommended_personnel: int
    recommended_team_type: Optional[str] = None
    risk_factors_json: List[str] = []
    reasoning: Optional[str] = None
    potential_duplicates_json: List[Any] = []
    nearby_context_json: dict = {}
    is_advisory: bool = True
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class StaffReportRead(BaseModel):
    id: int
    report_id: str
    disaster_type: DisasterType
    description: str
    latitude: float
    longitude: float
    address: Optional[str] = None
    reported_severity: float
    verified_severity: Optional[float] = None
    severity_reason: Optional[str] = None
    affected_people: Optional[int] = None
    injured_people: Optional[int] = None
    reporter_name: Optional[str] = None
    reporter_contact: Optional[str] = None
    additional_info: Optional[str] = None
    attachments_json: List[Any] = []
    status: PublicReportStatus
    status_reason: Optional[str] = None
    priority_score: float
    analysis_status: str
    precision_restricted: bool
    linked_disaster_id: Optional[int] = None
    duplicate_of_report_id: Optional[int] = None
    assigned_coordinator_id: Optional[int] = None
    assigned_coordinator_name: Optional[str] = None
    verified_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    analysis: Optional[DisasterAnalysisRead] = None
    active_mission_id: Optional[str] = None
    active_mission_status: Optional[str] = None
    assigned_team_name: Optional[str] = None

    model_config = {"from_attributes": True}


class ReportVerifyRequest(BaseModel):
    verified_severity: Optional[float] = None
    severity_reason: Optional[str] = None
    linked_disaster_id: Optional[int] = None
    notes: Optional[str] = None

    @field_validator("verified_severity")
    @classmethod
    def validate_ver_sev(cls, v: Optional[float]):
        if v is not None and not (1.0 <= v <= 10.0):
            raise ValueError("Verified severity must be between 1.0 and 10.0")
        return v


class ReportRejectRequest(BaseModel):
    reason: str
    outcome: str = "REJECTED"  # REJECTED | DUPLICATE | NEEDS_INFO
    duplicate_of_report_id: Optional[int] = None


class ReportAssignCoordinatorRequest(BaseModel):
    coordinator_id: int


class ReportPrecisionRequest(BaseModel):
    precision_restricted: bool
