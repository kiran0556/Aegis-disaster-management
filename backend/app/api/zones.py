import json
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.zone import Zone, ZonePriority
from app.models.disaster import Disaster
from app.models.user import User, UserRole
from app.schemas.zone import ZoneRead, ZonePriorityOverride

router = APIRouter(prefix="/api/zones", tags=["Zones"])


@router.get("", response_model=List[ZoneRead])
def list_zones(
    disaster_id: Optional[int] = Query(None, description="Filter by disaster ID"),
    priority: Optional[str] = Query(None, description="Filter by priority: LOW, MEDIUM, HIGH, CRITICAL"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(Zone)
    if disaster_id:
        q = q.filter(Zone.disaster_id == disaster_id)
    if priority:
        try:
            q = q.filter(Zone.priority == ZonePriority[priority.upper()])
        except KeyError:
            raise HTTPException(status_code=400, detail=f"Invalid priority '{priority}'")
    return [ZoneRead.model_validate(z) for z in q.order_by(Zone.impact_score.desc()).all()]


@router.get("/geojson")
def zones_geojson(
    disaster_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return zones as a GeoJSON FeatureCollection for the Leaflet map."""
    q = db.query(Zone)
    if disaster_id:
        q = q.filter(Zone.disaster_id == disaster_id)

    features = []
    for zone in q.all():
        # Build GeoJSON polygon from centroid if full geometry not available
        lat, lon = zone.centroid_lat, zone.centroid_lon
        half = 0.02  # approx bounding box for display
        geom = {
            "type": "Polygon",
            "coordinates": [[
                [lon - half, lat - half],
                [lon + half, lat - half],
                [lon + half, lat + half],
                [lon - half, lat + half],
                [lon - half, lat - half],
            ]],
        }

        feature = {
            "type": "Feature",
            "geometry": geom,
            "properties": {
                "id": zone.id,
                "zone_code": zone.zone_code,
                "name": zone.name,
                "disaster_id": zone.disaster_id,
                "priority": zone.priority.value,
                "impact_score": zone.impact_score,
                "vulnerability_score": zone.vulnerability_score,
                "population": zone.population,
                "damage_pct": zone.damage_pct,
                "disaster_severity": zone.disaster_severity,
                "flood_depth_m": zone.flood_depth_m,
                "children_count": zone.children_count,
                "elderly_count": zone.elderly_count,
                "medically_dependent_count": zone.medically_dependent_count,
                "centroid_lat": zone.centroid_lat,
                "centroid_lon": zone.centroid_lon,
            },
        }
        features.append(feature)

    return {"type": "FeatureCollection", "features": features}


@router.get("/{zone_id}", response_model=ZoneRead)
def get_zone(
    zone_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    zone = db.query(Zone).filter(Zone.id == zone_id).first()
    if not zone:
        raise HTTPException(status_code=404, detail=f"Zone {zone_id} not found")
    return ZoneRead.model_validate(zone)


@router.post("/{zone_id}/priority", response_model=ZoneRead)
def override_priority(
    zone_id: int,
    payload: ZonePriorityOverride,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    """Commander priority override — stored separately from AI-computed impact score."""
    zone = db.query(Zone).filter(Zone.id == zone_id).first()
    if not zone:
        raise HTTPException(status_code=404, detail=f"Zone {zone_id} not found")
    zone.commander_priority_override = payload.priority_override
    db.commit()
    db.refresh(zone)
    return ZoneRead.model_validate(zone)
