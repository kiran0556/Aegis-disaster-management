from pydantic import BaseModel, field_validator
from datetime import datetime
from typing import Optional
from app.models.resource import ResourceType, ResourceStatus
from app.models.depot import DepotType


class ResourceCreate(BaseModel):
    depot_id: Optional[int] = None
    resource_type: ResourceType
    name: str
    unit: str = "units"
    total_quantity: float
    available_quantity: Optional[float] = None  # defaults to total_quantity

    @field_validator("total_quantity")
    @classmethod
    def validate_quantity(cls, v):
        if v < 0:
            raise ValueError("Quantity cannot be negative")
        return v


class ResourceUpdate(BaseModel):
    name: Optional[str] = None
    total_quantity: Optional[float] = None
    available_quantity: Optional[float] = None
    allocated_quantity: Optional[float] = None
    depot_id: Optional[int] = None


class ResourceRead(BaseModel):
    id: int
    depot_id: Optional[int] = None
    resource_type: ResourceType
    name: str
    unit: str
    total_quantity: float
    available_quantity: float
    allocated_quantity: float
    status: ResourceStatus
    last_updated: datetime
    created_at: datetime
    depot_name: Optional[str] = None

    model_config = {"from_attributes": True}


class ResourceSummary(BaseModel):
    """Aggregated inventory statistics."""
    total_resources: int
    by_type: dict
    total_available: float
    total_allocated: float
    utilization_pct: float


# --- Depot schemas ---

class DepotCreate(BaseModel):
    name: str
    depot_type: DepotType
    latitude: float
    longitude: float
    address: Optional[str] = None
    capacity: int = 0
    contact_name: Optional[str] = None
    contact_phone: Optional[str] = None

    @field_validator("latitude")
    @classmethod
    def validate_lat(cls, v):
        if not (-90 <= v <= 90):
            raise ValueError("Invalid latitude")
        return v

    @field_validator("longitude")
    @classmethod
    def validate_lon(cls, v):
        if not (-180 <= v <= 180):
            raise ValueError("Invalid longitude")
        return v


class DepotRead(BaseModel):
    id: int
    name: str
    depot_type: DepotType
    latitude: float
    longitude: float
    address: Optional[str] = None
    capacity: int
    is_active: bool
    contact_name: Optional[str] = None
    contact_phone: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}
