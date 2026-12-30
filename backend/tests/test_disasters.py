"""Tests for disaster API endpoints."""
import pytest
from datetime import datetime


def _headers(token):
    return {"Authorization": f"Bearer {token}"}


def _create_disaster(client, token):
    return client.post(
        "/api/disasters",
        json={
            "name": "Test Earthquake",
            "disaster_type": "EARTHQUAKE",
            "severity": 7.5,
            "latitude": 28.6,
            "longitude": 77.2,
            "affected_radius_km": 50.0,
            "description": "Test earthquake event",
        },
        headers=_headers(token),
    )


def test_create_disaster_as_coordinator(client, coordinator_token):
    token, _ = coordinator_token
    resp = _create_disaster(client, token)
    assert resp.status_code == 201
    data = resp.json()
    assert data["name"] == "Test Earthquake"
    assert data["disaster_type"] == "EARTHQUAKE"
    assert data["severity"] == 7.5


def test_create_disaster_as_viewer_forbidden(client, db_session):
    from app.models.user import User, UserRole
    from app.core.security import hash_password, create_access_token

    viewer = User(
        username="viewer_test",
        email="viewer@test.com",
        hashed_password=hash_password("view123"),
        role=UserRole.VIEWER,
    )
    db_session.add(viewer)
    db_session.commit()
    db_session.refresh(viewer)
    token = create_access_token({"sub": str(viewer.id), "role": viewer.role.value})

    resp = client.post(
        "/api/disasters",
        json={
            "name": "Viewer Disaster",
            "disaster_type": "FLOOD",
            "severity": 5.0,
            "latitude": 20.0,
            "longitude": 80.0,
        },
        headers=_headers(token),
    )
    assert resp.status_code == 403


def test_list_disasters(client, coordinator_token):
    token, _ = coordinator_token
    _create_disaster(client, token)
    resp = client.get("/api/disasters", headers=_headers(token))
    assert resp.status_code == 200
    assert isinstance(resp.json(), list)
    assert len(resp.json()) >= 1


def test_get_disaster_by_id(client, coordinator_token):
    token, _ = coordinator_token
    create_resp = _create_disaster(client, token)
    disaster_id = create_resp.json()["id"]

    resp = client.get(f"/api/disasters/{disaster_id}", headers=_headers(token))
    assert resp.status_code == 200
    assert resp.json()["id"] == disaster_id


def test_get_nonexistent_disaster(client, coordinator_token):
    token, _ = coordinator_token
    resp = client.get("/api/disasters/99999", headers=_headers(token))
    assert resp.status_code == 404


def test_update_disaster(client, coordinator_token):
    token, _ = coordinator_token
    create_resp = _create_disaster(client, token)
    disaster_id = create_resp.json()["id"]

    resp = client.put(
        f"/api/disasters/{disaster_id}",
        json={"severity": 8.0, "status": "MONITORING"},
        headers=_headers(token),
    )
    assert resp.status_code == 200
    assert resp.json()["severity"] == 8.0
    assert resp.json()["status"] == "MONITORING"


def test_delete_disaster_as_admin(client, admin_token, coordinator_token):
    coord_token, _ = coordinator_token
    admin_tok, _ = admin_token

    create_resp = _create_disaster(client, coord_token)
    disaster_id = create_resp.json()["id"]

    resp = client.delete(f"/api/disasters/{disaster_id}", headers=_headers(admin_tok))
    assert resp.status_code == 204


def test_invalid_severity_raises_422(client, coordinator_token):
    token, _ = coordinator_token
    resp = client.post(
        "/api/disasters",
        json={
            "name": "Bad Severity",
            "disaster_type": "FLOOD",
            "severity": 15.0,  # out of range
            "latitude": 20.0,
            "longitude": 80.0,
        },
        headers=_headers(token),
    )
    assert resp.status_code == 422


def test_invalid_coordinates_raise_422(client, coordinator_token):
    token, _ = coordinator_token
    resp = client.post(
        "/api/disasters",
        json={
            "name": "Bad Coords",
            "disaster_type": "FLOOD",
            "severity": 5.0,
            "latitude": 200.0,  # invalid
            "longitude": 80.0,
        },
        headers=_headers(token),
    )
    assert resp.status_code == 422


def test_filter_by_status(client, coordinator_token):
    token, _ = coordinator_token
    _create_disaster(client, token)
    resp = client.get("/api/disasters?status=ACTIVE", headers=_headers(token))
    assert resp.status_code == 200
    for d in resp.json():
        assert d["status"] == "ACTIVE"
