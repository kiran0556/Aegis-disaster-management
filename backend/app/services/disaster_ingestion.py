"""
Disaster data ingestion service.

Priority chain:
  1. Live external API (USGS, GDACS)
  2. Cached/stored data in DB
  3. Demo/synthetic data

All ingested disasters are tagged with their data_source_type so the UI
can display LIVE / CACHED / DEMO badges.
"""
import logging
import requests
from datetime import datetime, timedelta
from typing import List, Optional
from sqlalchemy.orm import Session
from app.models.disaster import Disaster, DisasterType, DisasterStatus, DataSourceType

logger = logging.getLogger(__name__)

DEMO_DISASTERS = [
    {
        "name": "Kerala Floods 2018 (Demo)",
        "disaster_type": DisasterType.FLOOD,
        "severity": 8.5,
        "latitude": 9.9312,
        "longitude": 76.2673,
        "affected_radius_km": 120.0,
        "source": "NDMA Demo Dataset",
        "description": (
            "Severe floods caused by unusually high rainfall across Kerala. "
            "14 districts affected, over 5.4 million people displaced. "
            "Synthetic data for demonstration purposes."
        ),
        "status": DisasterStatus.RESOLVED,
        "data_source_type": DataSourceType.DEMO,
        "start_time": datetime(2018, 8, 1),
        "end_time": datetime(2018, 9, 15),
    },
    {
        "name": "Chennai Floods 2015 (Demo)",
        "disaster_type": DisasterType.FLOOD,
        "severity": 7.8,
        "latitude": 13.0827,
        "longitude": 80.2707,
        "affected_radius_km": 80.0,
        "source": "NDMA Demo Dataset",
        "description": (
            "Extreme rainfall caused catastrophic flooding in Chennai. "
            "Over 1.8 million people affected. "
            "Synthetic data for demonstration purposes."
        ),
        "status": DisasterStatus.RESOLVED,
        "data_source_type": DataSourceType.DEMO,
        "start_time": datetime(2015, 11, 1),
        "end_time": datetime(2015, 12, 31),
    },
    {
        "name": "Uttarakhand Earthquake 2024 (Demo)",
        "disaster_type": DisasterType.EARTHQUAKE,
        "severity": 6.2,
        "latitude": 30.3165,
        "longitude": 78.0322,
        "affected_radius_km": 60.0,
        "source": "USGS Demo Dataset",
        "description": (
            "Magnitude 6.2 earthquake struck Uttarakhand region. "
            "Multiple villages affected, landslides triggered. "
            "Synthetic data for demonstration purposes."
        ),
        "status": DisasterStatus.ACTIVE,
        "data_source_type": DataSourceType.DEMO,
        "start_time": datetime(2024, 1, 15),
        "end_time": None,
    },
    {
        "name": "Cyclone Biparjoy 2023 (Demo)",
        "disaster_type": DisasterType.CYCLONE,
        "severity": 7.0,
        "latitude": 22.6918,
        "longitude": 69.8597,
        "affected_radius_km": 200.0,
        "source": "IMD Demo Dataset",
        "description": (
            "Very severe cyclonic storm Biparjoy affected Gujarat coast. "
            "1 million people evacuated. "
            "Synthetic data for demonstration purposes."
        ),
        "status": DisasterStatus.RESOLVED,
        "data_source_type": DataSourceType.DEMO,
        "start_time": datetime(2023, 6, 10),
        "end_time": datetime(2023, 6, 20),
    },
    {
        "name": "Wayanad Landslide 2024 (Demo)",
        "disaster_type": DisasterType.LANDSLIDE,
        "severity": 8.0,
        "latitude": 11.6854,
        "longitude": 76.1320,
        "affected_radius_km": 30.0,
        "source": "NDMA Demo Dataset",
        "description": (
            "Devastating landslide in Wayanad district, Kerala, following extreme rainfall. "
            "Multiple villages buried. "
            "Synthetic data for demonstration purposes."
        ),
        "status": DisasterStatus.ACTIVE,
        "data_source_type": DataSourceType.DEMO,
        "start_time": datetime(2024, 7, 30),
        "end_time": None,
    },
]


def fetch_usgs_earthquakes(days_back: int = 7) -> List[dict]:
    """
    Fetch recent earthquakes from the USGS Earthquake Hazards Program API.
    Returns normalized disaster dicts or raises an exception on failure.
    """
    url = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/significant_week.geojson"
    logger.info(f"Fetching USGS earthquake data from {url}")
    resp = requests.get(url, timeout=10)
    resp.raise_for_status()
    data = resp.json()

    results = []
    for feature in data.get("features", []):
        props = feature.get("properties", {})
        coords = feature.get("geometry", {}).get("coordinates", [None, None])
        if coords[0] is None or coords[1] is None:
            continue
        mag = props.get("mag", 0) or 0
        # Map USGS magnitude to our 1-10 severity scale
        severity = min(10.0, max(1.0, float(mag)))
        results.append({
            "name": props.get("title", "USGS Earthquake"),
            "disaster_type": DisasterType.EARTHQUAKE,
            "severity": severity,
            "latitude": float(coords[1]),
            "longitude": float(coords[0]),
            "affected_radius_km": max(20.0, severity * 15),
            "source": "USGS",
            "description": props.get("place", ""),
            "status": DisasterStatus.ACTIVE,
            "data_source_type": DataSourceType.LIVE,
            "start_time": datetime.utcfromtimestamp(props["time"] / 1000)
            if props.get("time")
            else datetime.utcnow(),
            "end_time": None,
            "external_id": feature.get("id", ""),
        })
    return results


def ingest_disasters(
    db: Session,
    source: str = "USGS",
    skip_existing: bool = True,
) -> dict:
    """
    Main ingestion entry point.

    Tries live API → falls back to demo data on any failure.
    Returns a summary dict.
    """
    created = 0
    skipped = 0
    data_source = DataSourceType.LIVE

    raw_disasters = []

    if source == "USGS":
        try:
            raw_disasters = fetch_usgs_earthquakes()
            data_source = DataSourceType.LIVE
            logger.info(f"Fetched {len(raw_disasters)} events from USGS")
        except Exception as exc:
            logger.warning(f"USGS fetch failed ({exc}); falling back to DEMO data")
            raw_disasters = [d for d in DEMO_DISASTERS if d["disaster_type"] == DisasterType.EARTHQUAKE]
            data_source = DataSourceType.DEMO
    else:
        # Any other source → use DEMO data
        raw_disasters = DEMO_DISASTERS
        data_source = DataSourceType.DEMO

    for item in raw_disasters:
        ext_id = item.get("external_id", "")
        if ext_id and skip_existing:
            existing = db.query(Disaster).filter(Disaster.external_id == ext_id).first()
            if existing:
                skipped += 1
                continue

        lat = item["latitude"]
        lon = item["longitude"]
        disaster = Disaster(
            name=item["name"],
            disaster_type=item["disaster_type"],
            severity=item["severity"],
            latitude=lat,
            longitude=lon,
            location=f"SRID=4326;POINT({lon} {lat})",
            affected_radius_km=item.get("affected_radius_km", 50.0),
            start_time=item.get("start_time", datetime.utcnow()),
            end_time=item.get("end_time"),
            source=item.get("source", source),
            data_source_type=item.get("data_source_type", data_source),
            description=item.get("description", ""),
            status=item.get("status", DisasterStatus.ACTIVE),
            external_id=ext_id or None,
        )
        db.add(disaster)
        created += 1

    db.commit()
    return {
        "source": source,
        "data_source_type": data_source.value,
        "total_fetched": len(raw_disasters),
        "created": created,
        "skipped": skipped,
    }
