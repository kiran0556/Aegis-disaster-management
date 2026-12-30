import enum
from datetime import datetime
from sqlalchemy import Column, Integer, String, Float, DateTime, Boolean, Text, Enum as SAEnum
from geoalchemy2 import Geography
from app.core.database import Base


class DepotType(str, enum.Enum):
    WAREHOUSE = "WAREHOUSE"
    HOSPITAL = "HOSPITAL"
    SHELTER = "SHELTER"
    RELIEF_CAMP = "RELIEF_CAMP"


class Depot(Base):
    __tablename__ = "depots"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    depot_type = Column(SAEnum(DepotType), nullable=False, default=DepotType.WAREHOUSE)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    location = Column(Geography(geometry_type="POINT", srid=4326), nullable=True)
    address = Column(Text, nullable=True)
    capacity = Column(Integer, default=0)  # general capacity metric
    is_active = Column(Boolean, default=True)
    contact_name = Column(String(100), nullable=True)
    contact_phone = Column(String(20), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
