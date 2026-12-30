from datetime import datetime
from typing import Optional, List, Any
from pydantic import BaseModel, field_validator
from app.models.mission import MissionStatus, TeamAvailabilityStatus


class FieldTeamMemberCreate(BaseModel):
    login_id: str
    full_name: str
    phone_number: Optional[str] = None
    role_in_team: str = "Responder"
    password: str = "field123"


class FieldTeamMemberUpdate(BaseModel):
    new_login_id: Optional[str] = None
    new_password: Optional[str] = None
    full_name: Optional[str] = None
    phone_number: Optional[str] = None
    role_in_team: Optional[str] = None
    is_active: Optional[bool] = None


class FieldTeamMemberRead(BaseModel):
    id: int
    team_id: int
    user_id: int
    member_code: str
    full_name: str
    role_in_team: str
    phone_number: Optional[str] = None
    is_active: bool
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class FieldTeamCreate(BaseModel):
    team_code: str
    team_name: str
    leader_name: str
    leader_user_id: Optional[int] = None
    contact_phone: Optional[str] = None
    team_strength: int = 6
    specialization: str
    vehicle_type: Optional[str] = None
    available_equipment_json: List[str] = []
    current_latitude: Optional[float] = None
    current_longitude: Optional[float] = None


class FieldTeamUpdate(BaseModel):
    team_name: Optional[str] = None
    leader_name: Optional[str] = None
    contact_phone: Optional[str] = None
    team_strength: Optional[int] = None
    specialization: Optional[str] = None
    vehicle_type: Optional[str] = None
    availability_status: Optional[TeamAvailabilityStatus] = None
    current_latitude: Optional[float] = None
    current_longitude: Optional[float] = None


class FieldTeamRead(BaseModel):
    id: int
    team_code: str
    team_name: str
    leader_name: str
    leader_user_id: Optional[int] = None
    contact_phone: Optional[str] = None
    team_strength: int
    specialization: str
    vehicle_type: Optional[str] = None
    available_equipment_json: List[str] = []
    availability_status: TeamAvailabilityStatus
    current_latitude: Optional[float] = None
    current_longitude: Optional[float] = None
    location_accuracy: Optional[float] = None
    last_location_update: Optional[datetime] = None
    distance_km: Optional[float] = None
    suitability_score: Optional[float] = None
    active_mission_id: Optional[str] = None
    members: List[FieldTeamMemberRead] = []

    model_config = {"from_attributes": True}


class MissionResourceInput(BaseModel):
    resource_id: int
    quantity: float

    @field_validator("quantity")
    @classmethod
    def validate_qty(cls, v: float):
        if v <= 0:
            raise ValueError("Quantity must be positive")
        return v


class MissionResourceRead(BaseModel):
    id: int
    resource_id: int
    resource_name: Optional[str] = None
    resource_type: Optional[str] = None
    unit: Optional[str] = None
    allocated_quantity: float
    returned_quantity: float
    status: str
    notes: Optional[str] = None

    model_config = {"from_attributes": True}


class MissionStatusHistoryRead(BaseModel):
    id: int
    previous_status: Optional[str] = None
    new_status: str
    changed_by_id: Optional[int] = None
    changed_by_name: Optional[str] = None
    remarks: Optional[str] = None
    timestamp: datetime

    model_config = {"from_attributes": True}


class MissionLocationRead(BaseModel):
    id: int
    latitude: float
    longitude: float
    accuracy: Optional[float] = None
    recorded_at: datetime

    model_config = {"from_attributes": True}


class MissionCreate(BaseModel):
    report_id: int
    team_id: int
    instructions: Optional[str] = None
    resources: List[MissionResourceInput] = []
    precision_restricted: bool = False


class MissionRejectRequest(BaseModel):
    reason: str


class MissionStatusUpdateRequest(BaseModel):
    status: MissionStatus
    remarks: Optional[str] = None


class MissionCompleteRequest(BaseModel):
    completion_notes: Optional[str] = None
    returned_resources: List[MissionResourceInput] = []


class MissionReassignRequest(BaseModel):
    new_team_id: int
    reason: str
    instructions: Optional[str] = None


class LocationUpdateRequest(BaseModel):
    latitude: float
    longitude: float
    accuracy: Optional[float] = None

    @field_validator("latitude")
    @classmethod
    def validate_lat(cls, v: float):
        if not (-90 <= v <= 90):
            raise ValueError("Invalid latitude")
        return v

    @field_validator("longitude")
    @classmethod
    def validate_lon(cls, v: float):
        if not (-180 <= v <= 180):
            raise ValueError("Invalid longitude")
        return v


class MissionRead(BaseModel):
    id: int
    mission_id: str
    report_id: int
    report_code: Optional[str] = None
    disaster_type: Optional[str] = None
    disaster_latitude: Optional[float] = None
    disaster_longitude: Optional[float] = None
    disaster_address: Optional[str] = None
    disaster_description: Optional[str] = None
    severity: Optional[float] = None
    affected_people: Optional[int] = None
    injured_people: Optional[int] = None
    additional_info: Optional[str] = None
    reporter_name: Optional[str] = None
    reporter_contact: Optional[str] = None
    attachments_json: List[Any] = []
    team_id: int
    team_code: Optional[str] = None
    team_name: Optional[str] = None
    team_leader_name: Optional[str] = None
    team_contact_phone: Optional[str] = None
    team_strength: Optional[int] = None
    team_vehicle_type: Optional[str] = None
    team_latitude: Optional[float] = None
    team_longitude: Optional[float] = None
    team_last_location_update: Optional[datetime] = None
    assigned_by_id: int
    assigned_by_name: Optional[str] = None
    status: MissionStatus
    instructions: Optional[str] = None
    rejection_reason: Optional[str] = None
    completion_notes: Optional[str] = None
    is_live_tracking_active: bool
    precision_restricted: bool
    assigned_at: datetime
    accepted_at: Optional[datetime] = None
    dispatched_at: Optional[datetime] = None
    started_at: Optional[datetime] = None
    arrived_at: Optional[datetime] = None
    rescue_started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    updated_at: datetime
    resources: List[MissionResourceRead] = []
    status_history: List[MissionStatusHistoryRead] = []

    model_config = {"from_attributes": True}


class ResourceRequestCreate(BaseModel):
    resource_type: str
    resource_name: str
    requested_quantity: float
    reason: Optional[str] = None
    report_id: Optional[int] = None

    @field_validator("requested_quantity")
    @classmethod
    def validate_qty(cls, v: float):
        if v <= 0:
            raise ValueError("Requested quantity must be positive")
        return v


class ResourceRequestReview(BaseModel):
    status: str  # APPROVED | DENIED
    review_notes: Optional[str] = None


class ResourceRequestRead(BaseModel):
    id: int
    mission_id: Optional[int] = None
    report_id: Optional[int] = None
    requested_by_id: int
    requested_by_name: Optional[str] = None
    resource_type: str
    resource_name: str
    requested_quantity: float
    reason: Optional[str] = None
    status: str
    reviewed_by_id: Optional[int] = None
    review_notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class NotificationRead(BaseModel):
    id: int
    recipient_id: Optional[int] = None
    recipient_role: Optional[str] = None
    notification_type: str
    title: str
    message: str
    entity_type: Optional[str] = None
    entity_id: Optional[str] = None
    read_status: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class AuditLogRead(BaseModel):
    id: int
    user_id: Optional[int] = None
    username: Optional[str] = None
    action: str
    entity_type: str
    entity_id: str
    details_json: dict = {}
    timestamp: datetime

    model_config = {"from_attributes": True}
