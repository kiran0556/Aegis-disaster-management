from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.resource import Resource, ResourceType, ResourceStatus
from app.models.depot import Depot, DepotType
from app.models.user import User, UserRole
from app.schemas.resource import (
    ResourceCreate, ResourceUpdate, ResourceRead, ResourceSummary,
    DepotCreate, DepotRead,
)

router = APIRouter(tags=["Resources & Depots"])


# ── Resources ──────────────────────────────────────────────────────────────

resources_router = APIRouter(prefix="/api/resources")


@resources_router.get("", response_model=List[ResourceRead])
def list_resources(
    resource_type: Optional[str] = Query(None),
    depot_id: Optional[int] = Query(None),
    status: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(Resource)
    if resource_type:
        q = q.filter(Resource.resource_type == resource_type.upper())
    if depot_id:
        q = q.filter(Resource.depot_id == depot_id)
    if status:
        q = q.filter(Resource.status == status.upper())
    if search:
        q = q.filter(Resource.name.ilike(f"%{search}%"))

    resources = q.order_by(Resource.resource_type).all()
    result = []
    for r in resources:
        rd = ResourceRead.model_validate(r)
        if r.depot:
            rd.depot_name = r.depot.name
        result.append(rd)
    return result


@resources_router.post("", response_model=ResourceRead, status_code=201)
def create_resource(
    payload: ResourceCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    if payload.depot_id:
        depot = db.query(Depot).filter(Depot.id == payload.depot_id).first()
        if not depot:
            raise HTTPException(status_code=404, detail=f"Depot {payload.depot_id} not found")

    avail = payload.available_quantity if payload.available_quantity is not None else payload.total_quantity
    if avail > payload.total_quantity:
        raise HTTPException(status_code=400, detail="Available quantity cannot exceed total quantity")

    resource = Resource(
        depot_id=payload.depot_id,
        resource_type=payload.resource_type,
        name=payload.name,
        unit=payload.unit,
        total_quantity=payload.total_quantity,
        available_quantity=avail,
        allocated_quantity=0.0,
    )
    resource.update_status()
    db.add(resource)
    db.commit()
    db.refresh(resource)
    rd = ResourceRead.model_validate(resource)
    if resource.depot:
        rd.depot_name = resource.depot.name
    return rd


@resources_router.get("/summary", response_model=ResourceSummary)
def resource_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    resources = db.query(Resource).all()
    by_type: dict = {}
    total_avail = 0.0
    total_alloc = 0.0
    total_qty = 0.0

    for r in resources:
        rtype = r.resource_type.value
        if rtype not in by_type:
            by_type[rtype] = {"total": 0.0, "available": 0.0, "allocated": 0.0, "count": 0}
        by_type[rtype]["total"] += r.total_quantity
        by_type[rtype]["available"] += r.available_quantity
        by_type[rtype]["allocated"] += r.allocated_quantity
        by_type[rtype]["count"] += 1
        total_avail += r.available_quantity
        total_alloc += r.allocated_quantity
        total_qty += r.total_quantity

    utilization = (total_alloc / total_qty * 100) if total_qty > 0 else 0.0

    return ResourceSummary(
        total_resources=len(resources),
        by_type=by_type,
        total_available=total_avail,
        total_allocated=total_alloc,
        utilization_pct=round(utilization, 1),
    )


@resources_router.get("/available", response_model=List[ResourceRead])
def list_available_resources(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    resources = (
        db.query(Resource)
        .filter(Resource.available_quantity > 0)
        .order_by(Resource.resource_type, Resource.name)
        .all()
    )
    result = []
    for r in resources:
        rd = ResourceRead.model_validate(r)
        if r.depot:
            rd.depot_name = r.depot.name
        result.append(rd)
    return result


@resources_router.get("/{resource_id}", response_model=ResourceRead)
def get_resource(
    resource_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    resource = db.query(Resource).filter(Resource.id == resource_id).first()
    if not resource:
        raise HTTPException(status_code=404, detail=f"Resource {resource_id} not found")
    rd = ResourceRead.model_validate(resource)
    if resource.depot:
        rd.depot_name = resource.depot.name
    return rd


@resources_router.put("/{resource_id}", response_model=ResourceRead)
def update_resource(
    resource_id: int,
    payload: ResourceUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.COORDINATOR)),
):
    resource = db.query(Resource).filter(Resource.id == resource_id).first()
    if not resource:
        raise HTTPException(status_code=404, detail=f"Resource {resource_id} not found")

    for field, value in payload.model_dump(exclude_none=True).items():
        setattr(resource, field, value)

    # Validate consistency
    if resource.available_quantity + resource.allocated_quantity > resource.total_quantity + 0.01:
        raise HTTPException(
            status_code=400,
            detail=f"available ({resource.available_quantity}) + allocated ({resource.allocated_quantity}) exceeds total ({resource.total_quantity})",
        )

    resource.update_status()
    db.commit()
    db.refresh(resource)
    rd = ResourceRead.model_validate(resource)
    if resource.depot:
        rd.depot_name = resource.depot.name
    return rd


@resources_router.delete("/{resource_id}", status_code=204)
def delete_resource(
    resource_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
):
    resource = db.query(Resource).filter(Resource.id == resource_id).first()
    if not resource:
        raise HTTPException(status_code=404, detail=f"Resource {resource_id} not found")
    db.delete(resource)
    db.commit()


# ── Depots ──────────────────────────────────────────────────────────────

depots_router = APIRouter(prefix="/api/depots")


@depots_router.get("", response_model=List[DepotRead])
def list_depots(
    depot_type: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(Depot)
    if depot_type:
        q = q.filter(Depot.depot_type == depot_type.upper())
    return [DepotRead.model_validate(d) for d in q.filter(Depot.is_active == True).all()]


@depots_router.post("", response_model=DepotRead, status_code=201)
def create_depot(
    payload: DepotCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
):
    lat, lon = payload.latitude, payload.longitude
    depot = Depot(
        name=payload.name,
        depot_type=payload.depot_type,
        latitude=lat,
        longitude=lon,
        location=f"SRID=4326;POINT({lon} {lat})",
        address=payload.address,
        capacity=payload.capacity,
        contact_name=payload.contact_name,
        contact_phone=payload.contact_phone,
    )
    db.add(depot)
    db.commit()
    db.refresh(depot)
    return DepotRead.model_validate(depot)


@depots_router.get("/{depot_id}", response_model=DepotRead)
def get_depot(
    depot_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    depot = db.query(Depot).filter(Depot.id == depot_id).first()
    if not depot:
        raise HTTPException(status_code=404, detail=f"Depot {depot_id} not found")
    return DepotRead.model_validate(depot)


@depots_router.put("/{depot_id}", response_model=DepotRead)
def update_depot(
    depot_id: int,
    payload: DepotCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
):
    depot = db.query(Depot).filter(Depot.id == depot_id).first()
    if not depot:
        raise HTTPException(status_code=404, detail=f"Depot {depot_id} not found")
    lat, lon = payload.latitude, payload.longitude
    depot.name = payload.name
    depot.depot_type = payload.depot_type
    depot.latitude = lat
    depot.longitude = lon
    depot.location = f"SRID=4326;POINT({lon} {lat})"
    depot.address = payload.address
    depot.capacity = payload.capacity
    db.commit()
    db.refresh(depot)
    return DepotRead.model_validate(depot)


@depots_router.delete("/{depot_id}", status_code=204)
def delete_depot(
    depot_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
):
    depot = db.query(Depot).filter(Depot.id == depot_id).first()
    if not depot:
        raise HTTPException(status_code=404, detail=f"Depot {depot_id} not found")
    depot.is_active = False  # soft delete
    db.commit()
