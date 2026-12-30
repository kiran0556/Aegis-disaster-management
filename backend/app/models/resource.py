import enum
from datetime import datetime
from sqlalchemy import (
    Column, Integer, String, Float, DateTime,
    Enum as SAEnum, ForeignKey
)
from sqlalchemy.orm import relationship
from app.core.database import Base


class ResourceType(str, enum.Enum):
    FOOD = "FOOD"
    WATER = "WATER"
    MEDICAL = "MEDICAL"
    SHELTER = "SHELTER"
    VEHICLE = "VEHICLE"
    PERSONNEL = "PERSONNEL"


class ResourceStatus(str, enum.Enum):
    AVAILABLE = "AVAILABLE"
    LOW = "LOW"
    CRITICAL = "CRITICAL"
    DEPLETED = "DEPLETED"


class Resource(Base):
    __tablename__ = "resources"

    id = Column(Integer, primary_key=True, index=True)
    depot_id = Column(Integer, ForeignKey("depots.id"), nullable=True, index=True)
    resource_type = Column(SAEnum(ResourceType), nullable=False)
    name = Column(String(200), nullable=False)
    unit = Column(String(50), nullable=False, default="units")  # packets, liters, kits, etc.
    total_quantity = Column(Float, nullable=False, default=0.0)
    available_quantity = Column(Float, nullable=False, default=0.0)
    allocated_quantity = Column(Float, nullable=False, default=0.0)
    status = Column(SAEnum(ResourceStatus), default=ResourceStatus.AVAILABLE)
    last_updated = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)

    depot = relationship("Depot", foreign_keys=[depot_id])

    def update_status(self):
        """Auto-compute status based on available quantity ratio."""
        if self.total_quantity == 0:
            self.status = ResourceStatus.DEPLETED
            return
        ratio = self.available_quantity / self.total_quantity
        if ratio <= 0:
            self.status = ResourceStatus.DEPLETED
        elif ratio <= 0.2:
            self.status = ResourceStatus.CRITICAL
        elif ratio <= 0.4:
            self.status = ResourceStatus.LOW
        else:
            self.status = ResourceStatus.AVAILABLE
