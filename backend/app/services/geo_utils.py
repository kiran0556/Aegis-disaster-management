"""
Geospatial helpers: Haversine distance, free Nominatim reverse geocoding,
and configurable OSRM road routing with honest straight-line fallback.
"""
import math
import logging
from typing import Optional
import requests
from app.core.config import settings

logger = logging.getLogger(__name__)


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in kilometers between two WGS84 points."""
    r = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(dlon / 2) ** 2
    )
    return r * 2 * math.asin(min(1.0, math.sqrt(a)))


def reverse_geocode(lat: float, lon: float) -> Optional[str]:
    """
    Attempt free reverse geocoding via configured Nominatim endpoint.
    Returns readable address or None if offline / unavailable.
    """
    try:
        resp = requests.get(
            settings.nominatim_url,
            params={"format": "jsonv2", "lat": lat, "lon": lon, "zoom": 16},
            headers={"User-Agent": "AegisAI-DisasterResponse/1.0"},
            timeout=3,
        )
        if resp.status_code == 200:
            data = resp.json()
            return data.get("display_name")
    except Exception as exc:
        logger.debug("Reverse geocode unavailable: %s", exc)
    return None


def fetch_route(lat1: float, lon1: float, lat2: float, lon2: float) -> dict:
    """
    Fetch driving route from configured OSRM server.
    If routing is unavailable, return straight-line distance without inventing
    a road route or fabricated ETA.
    """
    straight_km = round(haversine_km(lat1, lon1, lat2, lon2), 2)
    try:
        url = f"{settings.osrm_url}/{lon1},{lat1};{lon2},{lat2}"
        resp = requests.get(
            url,
            params={"overview": "full", "geometries": "geojson"},
            timeout=3,
        )
        if resp.status_code == 200:
            data = resp.json()
            routes = data.get("routes") or []
            if routes:
                route = routes[0]
                coords = route.get("geometry", {}).get("coordinates", [])
                latlon_path = [[c[1], c[0]] for c in coords]
                return {
                    "routing_mode": "ROAD",
                    "straight_line_distance_km": straight_km,
                    "route_distance_km": round(route.get("distance", 0) / 1000.0, 2),
                    "eta_minutes": round(route.get("duration", 0) / 60.0, 1),
                    "route_geometry": latlon_path,
                }
    except Exception as exc:
        logger.debug("OSRM routing unavailable, falling back to straight-line: %s", exc)

    estimated_minutes = 0.0 if straight_km <= 0.1 else max(1.0, round((straight_km / 40.0) * 60.0, 1))
    return {
        "routing_mode": "STRAIGHT_LINE",
        "straight_line_distance_km": straight_km,
        "route_distance_km": None,
        "eta_minutes": estimated_minutes,
        "route_geometry": None,
    }
