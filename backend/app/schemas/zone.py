from pydantic import BaseModel, field_validator
from datetime import datetime
from typing import Optional, List, Any
from app.models.zone import ZonePriority


class ZoneRead(BaseModel):
    id: int
    disaster_id: int
    zone_code: str
    name: Optional[str] = None
    centroid_lat: float
    centroid_lon: float
    area_sqkm: Optional[float] = None
    population: int
    population_density: float
    building_count: int
    building_density: float
    damage_pct: float
    disaster_severity: float
    flood_depth_m: float
    children_count: int
    elderly_count: int
    medically_dependent_count: int
    vulnerability_score: float
    impact_score: float
    priority: ZonePriority
    commander_priority_override: Optional[float] = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ZoneGeoJSON(BaseModel):
    """GeoJSON FeatureCollection of zones for the Leaflet map."""
    type: str = "FeatureCollection"
    features: List[Any]


class ZonePriorityOverride(BaseModel):
    priority_override: float

    @field_validator("priority_override")
    @classmethod
    def validate_priority(cls, v):
        if not (0 <= v <= 100):
            raise ValueError("Priority override must be between 0 and 100")
        return v
