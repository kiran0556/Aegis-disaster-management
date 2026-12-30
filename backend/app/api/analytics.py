from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.core.database import get_db
from app.core.security import get_current_user
from app.models.disaster import Disaster, DisasterStatus
from app.models.zone import Zone, ZonePriority
from app.models.resource import Resource
from app.models.mission import RescueMission, MissionStatus
from app.models.public_report import PublicDisasterReport
from app.models.user import User

router = APIRouter(prefix="/api/analytics", tags=["Analytics"])


@router.get("/summary")
def analytics_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """KPI summary for the main command dashboard."""
    active_disasters = db.query(Disaster).filter(
        Disaster.status == DisasterStatus.ACTIVE
    ).count()

    total_affected_pop = db.query(func.sum(Zone.population)).scalar() or 0
    critical_zones = db.query(Zone).filter(Zone.priority == ZonePriority.CRITICAL).count()
    high_zones = db.query(Zone).filter(Zone.priority == ZonePriority.HIGH).count()

    resources = db.query(Resource).all()
    total_available = sum(r.available_quantity for r in resources)
    total_allocated = sum(r.allocated_quantity for r in resources)
    total_qty = sum(r.total_quantity for r in resources)
    utilization = (total_allocated / total_qty * 100) if total_qty > 0 else 0

    # Disaster breakdown
    disasters = db.query(Disaster).filter(Disaster.status == DisasterStatus.ACTIVE).all()
    disaster_summary = [
        {
            "id": d.id,
            "name": d.name,
            "type": d.disaster_type.value,
            "severity": d.severity,
            "status": d.status.value,
            "data_source_type": d.data_source_type.value,
            "latitude": d.latitude,
            "longitude": d.longitude,
        }
        for d in disasters
    ]

    active_missions = db.query(RescueMission).filter(
        RescueMission.status.notin_([
            MissionStatus.COMPLETED,
            MissionStatus.CANCELLED,
            MissionStatus.REJECTED,
            MissionStatus.REASSIGNED,
        ])
    ).count()
    completed_missions = db.query(RescueMission).filter(
        RescueMission.status == MissionStatus.COMPLETED
    ).count()
    public_reports_count = db.query(PublicDisasterReport).count()

    return {
        "active_disasters": active_disasters,
        "total_affected_population": int(total_affected_pop),
        "critical_zones": critical_zones,
        "high_zones": high_zones,
        "total_zones": db.query(Zone).count(),
        "available_resources": round(total_available, 1),
        "allocated_resources": round(total_allocated, 1),
        "resource_utilization_pct": round(utilization, 1),
        "active_missions": active_missions,
        "completed_missions": completed_missions,
        "public_reports_count": public_reports_count,
        "unmet_demand": 0,
        "active_disasters_detail": disaster_summary,
    }
