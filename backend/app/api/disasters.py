from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.disaster import Disaster, DisasterStatus
from app.models.user import User, UserRole
from app.models.zone import Zone
from app.schemas.disaster import DisasterCreate, DisasterUpdate, DisasterRead, DisasterIngestRequest
from app.services.disaster_ingestion import ingest_disasters
from app.services.zone_generator import generate_zones_for_disaster

router = APIRouter(prefix="/api/disasters", tags=["Disasters"])


def _enrich(disaster: Disaster, db: Session) -> DisasterRead:
    zone_count = db.query(Zone).filter(Zone.disaster_id == disaster.id).count()
    data = DisasterRead.model_validate(disaster)
    data.zone_count = zone_count
    return data


@router.get("", response_model=List[DisasterRead])
def list_disasters(
    status: Optional[str] = Query(None, description="Filter by status: ACTIVE, MONITORING, RESOLVED"),
    disaster_type: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(Disaster)
    if status:
        try:
            q = q.filter(Disaster.status == DisasterStatus[status.upper()])
        except KeyError:
            raise HTTPException(status_code=400, detail=f"Invalid status '{status}'")
    if disaster_type:
        q = q.filter(Disaster.disaster_type == disaster_type.upper())
    return [_enrich(d, db) for d in q.order_by(Disaster.created_at.desc()).all()]


@router.post("", response_model=DisasterRead, status_code=201)
def create_disaster(
    payload: DisasterCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    from app.models.disaster import DataSourceType
    lat, lon = payload.latitude, payload.longitude
    disaster = Disaster(
        name=payload.name,
        disaster_type=payload.disaster_type,
        severity=payload.severity,
        latitude=lat,
        longitude=lon,
        location=f"SRID=4326;POINT({lon} {lat})",
        affected_radius_km=payload.affected_radius_km,
        start_time=payload.start_time or __import__("datetime").datetime.utcnow(),
        end_time=payload.end_time,
        source=payload.source or "Manual",
        data_source_type=DataSourceType.DEMO,
        description=payload.description,
        status=payload.status,
    )
    db.add(disaster)
    db.commit()
    db.refresh(disaster)
    return _enrich(disaster, db)


@router.get("/{disaster_id}", response_model=DisasterRead)
def get_disaster(
    disaster_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    disaster = db.query(Disaster).filter(Disaster.id == disaster_id).first()
    if not disaster:
        raise HTTPException(status_code=404, detail=f"Disaster {disaster_id} not found")
    return _enrich(disaster, db)


@router.put("/{disaster_id}", response_model=DisasterRead)
def update_disaster(
    disaster_id: int,
    payload: DisasterUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    disaster = db.query(Disaster).filter(Disaster.id == disaster_id).first()
    if not disaster:
        raise HTTPException(status_code=404, detail=f"Disaster {disaster_id} not found")
    for field, value in payload.model_dump(exclude_none=True).items():
        setattr(disaster, field, value)
    db.commit()
    db.refresh(disaster)
    return _enrich(disaster, db)


@router.delete("/{disaster_id}", status_code=204)
def delete_disaster(
    disaster_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
):
    disaster = db.query(Disaster).filter(Disaster.id == disaster_id).first()
    if not disaster:
        raise HTTPException(status_code=404, detail=f"Disaster {disaster_id} not found")
    db.delete(disaster)
    db.commit()


@router.post("/{disaster_id}/ingest", status_code=200)
def ingest_external(
    disaster_id: int,
    payload: DisasterIngestRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    """Trigger external API ingestion (USGS/GDACS). Falls back to demo data on failure."""
    result = ingest_disasters(db, source=payload.source)
    return {"message": "Ingestion complete", **result}


@router.post("/{disaster_id}/generate-zones", status_code=201)
def generate_zones(
    disaster_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    """Generate grid zones for the given disaster. Deletes existing zones first."""
    disaster = db.query(Disaster).filter(Disaster.id == disaster_id).first()
    if not disaster:
        raise HTTPException(status_code=404, detail=f"Disaster {disaster_id} not found")

    # Remove old zones
    db.query(Zone).filter(Zone.disaster_id == disaster_id).delete()
    db.commit()

    zones = generate_zones_for_disaster(db, disaster)
    return {
        "message": f"Generated {len(zones)} zones for disaster '{disaster.name}'",
        "zone_count": len(zones),
        "disaster_id": disaster_id,
    }
