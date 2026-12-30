import enum
from datetime import datetime
from sqlalchemy import (
    Column, Integer, String, Float, DateTime, Text,
    Enum as SAEnum, ForeignKey
)
from sqlalchemy.orm import relationship
from geoalchemy2 import Geography
from app.core.database import Base


class DisasterType(str, enum.Enum):
    EARTHQUAKE = "EARTHQUAKE"
    FLOOD = "FLOOD"
    FIRE = "FIRE"
    CYCLONE = "CYCLONE"
    LANDSLIDE = "LANDSLIDE"
    BUILDING_COLLAPSE = "BUILDING_COLLAPSE"
    ROAD_ACCIDENT = "ROAD_ACCIDENT"
    INDUSTRIAL_ACCIDENT = "INDUSTRIAL_ACCIDENT"
    OTHER = "OTHER"


class DisasterStatus(str, enum.Enum):
    ACTIVE = "ACTIVE"
    MONITORING = "MONITORING"
    RESOLVED = "RESOLVED"


class DataSourceType(str, enum.Enum):
    LIVE = "LIVE"
    CACHED = "CACHED"
    DEMO = "DEMO"


class Disaster(Base):
    __tablename__ = "disasters"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False, index=True)
    disaster_type = Column(SAEnum(DisasterType), nullable=False)
    severity = Column(Float, nullable=False)  # 1.0 - 10.0
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    # PostGIS geography point for spatial queries
    location = Column(Geography(geometry_type="POINT", srid=4326), nullable=True)
    affected_radius_km = Column(Float, nullable=False, default=50.0)
    start_time = Column(DateTime, nullable=False, default=datetime.utcnow)
    end_time = Column(DateTime, nullable=True)
    source = Column(String(100), nullable=True)
    data_source_type = Column(SAEnum(DataSourceType), default=DataSourceType.DEMO)
    description = Column(Text, nullable=True)
    status = Column(SAEnum(DisasterStatus), default=DisasterStatus.ACTIVE)
    external_id = Column(String(100), nullable=True)  # ID from external APIs
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    zones = relationship("Zone", back_populates="disaster", cascade="all, delete-orphan")
