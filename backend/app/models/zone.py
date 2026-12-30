import enum
from datetime import datetime
from sqlalchemy import (
    Column, Integer, String, Float, DateTime, Text,
    Enum as SAEnum, ForeignKey
)
from sqlalchemy.orm import relationship
from geoalchemy2 import Geometry
from app.core.database import Base


class ZonePriority(str, enum.Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class Zone(Base):
    __tablename__ = "zones"

    id = Column(Integer, primary_key=True, index=True)
    disaster_id = Column(Integer, ForeignKey("disasters.id"), nullable=False, index=True)
    zone_code = Column(String(20), nullable=False)  # e.g. Z001, Z002
    name = Column(String(100), nullable=True)

    # PostGIS geometry for the zone polygon
    geometry = Column(Geometry(geometry_type="POLYGON", srid=4326), nullable=True)
    centroid = Column(Geometry(geometry_type="POINT", srid=4326), nullable=True)

    # Bounding box center (always stored for easy access)
    centroid_lat = Column(Float, nullable=False)
    centroid_lon = Column(Float, nullable=False)
    area_sqkm = Column(Float, nullable=True)

    # Population metrics
    population = Column(Integer, default=0)
    population_density = Column(Float, default=0.0)  # people/sqkm
    building_count = Column(Integer, default=0)
    building_density = Column(Float, default=0.0)  # buildings/sqkm

    # Damage & disaster factors
    damage_pct = Column(Float, default=0.0)        # 0-100
    disaster_severity = Column(Float, default=0.0) # 1-10
    flood_depth_m = Column(Float, default=0.0)     # meters, 0 if not flood

    # Vulnerability demographics
    children_count = Column(Integer, default=0)
    elderly_count = Column(Integer, default=0)
    medically_dependent_count = Column(Integer, default=0)

    # Computed scores
    vulnerability_score = Column(Float, default=0.0)  # 0-100
    impact_score = Column(Float, default=0.0)          # 0-100
    priority = Column(SAEnum(ZonePriority), default=ZonePriority.MEDIUM)

    # Commander override
    commander_priority_override = Column(Float, nullable=True)  # null = no override

    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    disaster = relationship("Disaster", back_populates="zones")
