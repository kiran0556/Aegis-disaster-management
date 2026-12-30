"""Tests for impact scorer and zone-related logic."""
import pytest
from app.services.impact_scorer import (
    compute_impact_score,
    compute_vulnerability_score,
    classify_zone,
)
from app.models.zone import ZonePriority


# ── Impact score tests ──────────────────────────────────────────────────────

def test_impact_score_high_severity_high_damage():
    score = compute_impact_score(
        disaster_severity=9.0,
        damage_pct=90.0,
        population_density=4000.0,
        flood_depth_m=2.5,
    )
    assert score >= 75.0, "Severe disaster with high damage should be CRITICAL"


def test_impact_score_low_severity_low_damage():
    score = compute_impact_score(
        disaster_severity=2.0,
        damage_pct=10.0,
        population_density=100.0,
        flood_depth_m=0.0,
    )
    assert score < 30.0, "Minor event should score LOW"


def test_impact_score_capped_at_100():
    score = compute_impact_score(
        disaster_severity=10.0,
        damage_pct=100.0,
        population_density=10000.0,
        flood_depth_m=10.0,
    )
    assert score <= 100.0


def test_impact_score_non_negative():
    score = compute_impact_score(0.0, 0.0, 0.0, 0.0)
    assert score >= 0.0


# ── Vulnerability score tests ───────────────────────────────────────────────

def test_vulnerability_score_high_vulnerable_population():
    score = compute_vulnerability_score(
        population=1000,
        children_count=300,
        elderly_count=200,
        medically_dependent_count=100,
    )
    assert score >= 20.0


def test_vulnerability_score_zero_population():
    score = compute_vulnerability_score(0, 0, 0, 0)
    assert score == 0.0


def test_vulnerability_score_capped_at_100():
    score = compute_vulnerability_score(
        population=100,
        children_count=100,
        elderly_count=100,
        medically_dependent_count=100,
    )
    assert score <= 100.0


def test_vulnerability_score_range():
    score = compute_vulnerability_score(
        population=1000,
        children_count=100,
        elderly_count=80,
        medically_dependent_count=30,
    )
    assert 0.0 <= score <= 100.0


# ── Zone classification tests ───────────────────────────────────────────────

def test_classify_critical():
    assert classify_zone(80.0) == ZonePriority.CRITICAL


def test_classify_high():
    assert classify_zone(60.0) == ZonePriority.HIGH


def test_classify_medium():
    assert classify_zone(35.0) == ZonePriority.MEDIUM


def test_classify_low():
    assert classify_zone(10.0) == ZonePriority.LOW


def test_classify_boundary_critical():
    assert classify_zone(75.0) == ZonePriority.CRITICAL


def test_classify_boundary_high():
    assert classify_zone(50.0) == ZonePriority.HIGH


def test_classify_boundary_medium():
    assert classify_zone(25.0) == ZonePriority.MEDIUM


# ── Zone API tests ──────────────────────────────────────────────────────────

def _headers(token):
    return {"Authorization": f"Bearer {token}"}


def test_zones_list_requires_auth(client):
    resp = client.get("/api/zones")
    assert resp.status_code == 403


def test_zones_list_returns_list(client, coordinator_token):
    token, _ = coordinator_token
    resp = client.get("/api/zones", headers=_headers(token))
    assert resp.status_code == 200
    assert isinstance(resp.json(), list)


def test_zones_geojson_endpoint(client, coordinator_token):
    token, _ = coordinator_token
    resp = client.get("/api/zones/geojson", headers=_headers(token))
    assert resp.status_code == 200
    data = resp.json()
    assert data["type"] == "FeatureCollection"
    assert "features" in data


def test_zone_not_found(client, coordinator_token):
    token, _ = coordinator_token
    resp = client.get("/api/zones/99999", headers=_headers(token))
    assert resp.status_code == 404


def test_priority_override_valid(client, coordinator_token, db_session):
    """Create a zone directly and test priority override."""
    from app.models.zone import Zone, ZonePriority
    from app.models.disaster import Disaster, DisasterType, DisasterStatus, DataSourceType
    import datetime

    token, user = coordinator_token

    # Create a disaster
    disaster = Disaster(
        name="Test Override Disaster",
        disaster_type=DisasterType.FLOOD,
        severity=7.0,
        latitude=10.0,
        longitude=77.0,
        affected_radius_km=30.0,
        data_source_type=DataSourceType.DEMO,
        status=DisasterStatus.ACTIVE,
        start_time=datetime.datetime.utcnow(),
    )
    db_session.add(disaster)
    db_session.flush()

    zone = Zone(
        disaster_id=disaster.id,
        zone_code="Z001",
        name="Test Zone",
        centroid_lat=10.0,
        centroid_lon=77.0,
        population=5000,
        impact_score=60.0,
        priority=ZonePriority.HIGH,
    )
    db_session.add(zone)
    db_session.commit()
    db_session.refresh(zone)

    resp = client.post(
        f"/api/zones/{zone.id}/priority",
        json={"priority_override": 95.0},
        headers=_headers(token),
    )
    assert resp.status_code == 200
    assert resp.json()["commander_priority_override"] == 95.0


def test_priority_override_out_of_range(client, coordinator_token, db_session):
    from app.models.zone import Zone, ZonePriority
    from app.models.disaster import Disaster, DisasterType, DisasterStatus, DataSourceType
    import datetime

    token, _ = coordinator_token

    disaster = Disaster(
        name="Override Range Test",
        disaster_type=DisasterType.EARTHQUAKE,
        severity=5.0,
        latitude=20.0,
        longitude=80.0,
        affected_radius_km=30.0,
        data_source_type=DataSourceType.DEMO,
        status=DisasterStatus.ACTIVE,
        start_time=datetime.datetime.utcnow(),
    )
    db_session.add(disaster)
    db_session.flush()

    zone = Zone(
        disaster_id=disaster.id,
        zone_code="Z002",
        name="Range Zone",
        centroid_lat=20.0,
        centroid_lon=80.0,
        population=1000,
        impact_score=40.0,
        priority=ZonePriority.MEDIUM,
    )
    db_session.add(zone)
    db_session.commit()
    db_session.refresh(zone)

    resp = client.post(
        f"/api/zones/{zone.id}/priority",
        json={"priority_override": 150.0},  # invalid
        headers=_headers(token),
    )
    assert resp.status_code == 422
