from pydantic import BaseModel, field_validator
from datetime import datetime
from typing import Optional, List
from app.models.disaster import DisasterType, DisasterStatus, DataSourceType


class DisasterCreate(BaseModel):
    name: str
    disaster_type: DisasterType
    severity: float
    latitude: float
    longitude: float
    affected_radius_km: float = 50.0
    start_time: Optional[datetime] = None
    end_time: Optional[datetime] = None
    source: Optional[str] = None
    description: Optional[str] = None
    status: DisasterStatus = DisasterStatus.ACTIVE

    @field_validator("severity")
    @classmethod
    def validate_severity(cls, v):
        if not (1.0 <= v <= 10.0):
            raise ValueError("Severity must be between 1.0 and 10.0")
        return v

    @field_validator("latitude")
    @classmethod
    def validate_latitude(cls, v):
        if not (-90 <= v <= 90):
            raise ValueError("Latitude must be between -90 and 90")
        return v

    @field_validator("longitude")
    @classmethod
    def validate_longitude(cls, v):
        if not (-180 <= v <= 180):
            raise ValueError("Longitude must be between -180 and 180")
        return v

    @field_validator("affected_radius_km")
    @classmethod
    def validate_radius(cls, v):
        if v <= 0:
            raise ValueError("Affected radius must be positive")
        return v


class DisasterUpdate(BaseModel):
    name: Optional[str] = None
    severity: Optional[float] = None
    affected_radius_km: Optional[float] = None
    end_time: Optional[datetime] = None
    description: Optional[str] = None
    status: Optional[DisasterStatus] = None


class DisasterRead(BaseModel):
    id: int
    name: str
    disaster_type: DisasterType
    severity: float
    latitude: float
    longitude: float
    affected_radius_km: float
    start_time: datetime
    end_time: Optional[datetime] = None
    source: Optional[str] = None
    data_source_type: DataSourceType
    description: Optional[str] = None
    status: DisasterStatus
    external_id: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    zone_count: Optional[int] = 0

    model_config = {"from_attributes": True}


class DisasterIngestRequest(BaseModel):
    """Request body for triggering external API ingestion."""
    source: str = "USGS"  # USGS, GDACS, DEMO
    disaster_type: Optional[DisasterType] = None
    days_back: int = 7  # fetch events from last N days
