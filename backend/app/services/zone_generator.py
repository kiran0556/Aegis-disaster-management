"""
Zone generation service.

Divides the affected radius of a disaster into a grid of zones.
Each zone gets realistic synthetic demographic and damage data
based on distance from epicentre and disaster parameters.

Grid layout:
  - The affected circle is divided into GRID_ROWS x GRID_COLS cells.
  - Each cell is approximately (2*radius / GRID_ROWS) km wide.
  - Distance from the disaster epicentre drives damage and severity.
"""
import math
import random
from datetime import datetime
from typing import List
from sqlalchemy.orm import Session

from app.models.disaster import Disaster, DisasterType
from app.models.zone import Zone
from app.services.impact_scorer import (
    compute_impact_score,
    compute_vulnerability_score,
    classify_zone,
)

GRID_ROWS = 4
GRID_COLS = 4
# Approx degrees per km at mid-latitudes
KM_PER_DEG_LAT = 111.0


def _km_to_deg_lat(km: float) -> float:
    return km / KM_PER_DEG_LAT


def _km_to_deg_lon(km: float, lat: float) -> float:
    return km / (KM_PER_DEG_LAT * math.cos(math.radians(lat)))


def _distance_km(lat1, lon1, lat2, lon2) -> float:
    """Haversine distance between two points in kilometres."""
    R = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = math.sin(dlat / 2) ** 2 + math.cos(math.radians(lat1)) * math.cos(
        math.radians(lat2)
    ) * math.sin(dlon / 2) ** 2
    return R * 2 * math.asin(math.sqrt(a))


def _build_polygon_wkt(lat_min, lon_min, lat_max, lon_max) -> str:
    """Return a WKT polygon string for a grid cell."""
    return (
        f"SRID=4326;POLYGON(("
        f"{lon_min} {lat_min},"
        f"{lon_max} {lat_min},"
        f"{lon_max} {lat_max},"
        f"{lon_min} {lat_max},"
        f"{lon_min} {lat_min}"
        f"))"
    )


def _synthetic_demographics(
    population: int, disaster_type: DisasterType, rng: random.Random
) -> dict:
    """
    Generate realistic demographic proportions for a zone.
    Children: 20–30%, Elderly: 8–15%, Medically dependent: 3–8%.
    """
    children_pct = rng.uniform(0.20, 0.30)
    elderly_pct = rng.uniform(0.08, 0.15)
    medical_pct = rng.uniform(0.03, 0.08)

    return {
        "children_count": int(population * children_pct),
        "elderly_count": int(population * elderly_pct),
        "medically_dependent_count": int(population * medical_pct),
    }


def generate_zones_for_disaster(
    db: Session, disaster: Disaster, seed: int = 42
) -> List[Zone]:
    """
    Generate GRID_ROWS x GRID_COLS zones covering the disaster's affected radius.
    Returns the list of created Zone objects.
    """
    rng = random.Random(seed + disaster.id)  # reproducible but disaster-specific

    radius_km = disaster.affected_radius_km
    lat_c = disaster.latitude
    lon_c = disaster.longitude

    half_lat = _km_to_deg_lat(radius_km)
    half_lon = _km_to_deg_lon(radius_km, lat_c)

    cell_lat = (2 * half_lat) / GRID_ROWS
    cell_lon = (2 * half_lon) / GRID_COLS

    lat_start = lat_c - half_lat
    lon_start = lon_c - half_lon

    zones: List[Zone] = []
    zone_idx = 0

    for row in range(GRID_ROWS):
        for col in range(GRID_COLS):
            lat_min = lat_start + row * cell_lat
            lat_max = lat_min + cell_lat
            lon_min = lon_start + col * cell_lon
            lon_max = lon_min + cell_lon

            c_lat = (lat_min + lat_max) / 2
            c_lon = (lon_min + lon_max) / 2

            dist_km = _distance_km(lat_c, lon_c, c_lat, c_lon)
            dist_factor = max(0.0, 1.0 - (dist_km / radius_km))  # 1 at centre, 0 at edge

            # Damage decreases with distance from epicentre
            base_damage = rng.uniform(30, 95) * dist_factor
            damage_pct = round(min(100.0, max(0.0, base_damage)), 1)

            # Population — urban cores have higher density
            pop_density = rng.uniform(200, 4500) * (0.5 + 0.5 * dist_factor)
            area_sqkm = cell_lat * KM_PER_DEG_LAT * cell_lon * KM_PER_DEG_LAT
            population = int(pop_density * area_sqkm)

            building_density = rng.uniform(20, 800) * (0.5 + 0.5 * dist_factor)
            building_count = int(building_density * area_sqkm)

            # Flood depth only for flood/cyclone disasters
            flood_depth = 0.0
            if disaster.disaster_type in (DisasterType.FLOOD, DisasterType.CYCLONE):
                flood_depth = round(rng.uniform(0.3, 4.0) * dist_factor, 2)

            # Zone severity inherits disaster severity, attenuated by distance
            zone_severity = round(
                disaster.severity * (0.6 + 0.4 * dist_factor), 2
            )

            demographics = _synthetic_demographics(population, disaster.disaster_type, rng)

            vuln_score = compute_vulnerability_score(
                population,
                demographics["children_count"],
                demographics["elderly_count"],
                demographics["medically_dependent_count"],
            )

            impact_score = compute_impact_score(
                disaster_severity=zone_severity,
                damage_pct=damage_pct,
                population_density=pop_density,
                flood_depth_m=flood_depth,
            )

            priority = classify_zone(impact_score)

            zone_code = f"Z{zone_idx + 1:03d}"
            zone_name = f"Zone {zone_code} — {disaster.name[:30]}"

            polygon_wkt = _build_polygon_wkt(lat_min, lon_min, lat_max, lon_max)
            centroid_wkt = f"SRID=4326;POINT({c_lon} {c_lat})"

            zone = Zone(
                disaster_id=disaster.id,
                zone_code=zone_code,
                name=zone_name,
                geometry=polygon_wkt,
                centroid=centroid_wkt,
                centroid_lat=c_lat,
                centroid_lon=c_lon,
                area_sqkm=round(area_sqkm, 4),
                population=population,
                population_density=round(pop_density, 2),
                building_count=building_count,
                building_density=round(building_density, 2),
                damage_pct=damage_pct,
                disaster_severity=zone_severity,
                flood_depth_m=flood_depth,
                children_count=demographics["children_count"],
                elderly_count=demographics["elderly_count"],
                medically_dependent_count=demographics["medically_dependent_count"],
                vulnerability_score=vuln_score,
                impact_score=impact_score,
                priority=priority,
            )
            db.add(zone)
            zones.append(zone)
            zone_idx += 1

    db.commit()
    for z in zones:
        db.refresh(z)

    return zones
