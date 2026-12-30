"""Tests for resource and depot CRUD operations."""
import pytest


def _headers(token):
    return {"Authorization": f"Bearer {token}"}


def _create_depot(client, admin_token):
    token, _ = admin_token
    return client.post(
        "/api/depots",
        json={
            "name": "Test Warehouse",
            "depot_type": "WAREHOUSE",
            "latitude": 12.9716,
            "longitude": 77.5946,
            "address": "Bangalore, Karnataka",
            "capacity": 5000,
        },
        headers=_headers(token),
    )


# ── Depot tests ─────────────────────────────────────────────────────────────

def test_create_depot(client, admin_token):
    resp = _create_depot(client, admin_token)
    assert resp.status_code == 201
    data = resp.json()
    assert data["name"] == "Test Warehouse"
    assert data["depot_type"] == "WAREHOUSE"


def test_list_depots(client, admin_token, coordinator_token):
    _create_depot(client, admin_token)
    token, _ = coordinator_token
    resp = client.get("/api/depots", headers=_headers(token))
    assert resp.status_code == 200
    assert len(resp.json()) >= 1


def test_get_depot_by_id(client, admin_token, coordinator_token):
    depot_resp = _create_depot(client, admin_token)
    depot_id = depot_resp.json()["id"]
    token, _ = coordinator_token
    resp = client.get(f"/api/depots/{depot_id}", headers=_headers(token))
    assert resp.status_code == 200
    assert resp.json()["id"] == depot_id


def test_depot_not_found(client, coordinator_token):
    token, _ = coordinator_token
    resp = client.get("/api/depots/99999", headers=_headers(token))
    assert resp.status_code == 404


def test_create_depot_invalid_coords(client, admin_token):
    token, _ = admin_token
    resp = client.post(
        "/api/depots",
        json={
            "name": "Bad Depot",
            "depot_type": "WAREHOUSE",
            "latitude": 200.0,  # invalid
            "longitude": 77.5,
        },
        headers=_headers(token),
    )
    assert resp.status_code == 422


# ── Resource tests ──────────────────────────────────────────────────────────

def test_create_resource(client, coordinator_token):
    token, _ = coordinator_token
    resp = client.post(
        "/api/resources",
        json={
            "resource_type": "FOOD",
            "name": "Test Food Packets",
            "unit": "packets",
            "total_quantity": 10000.0,
        },
        headers=_headers(token),
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["name"] == "Test Food Packets"
    assert data["total_quantity"] == 10000.0
    assert data["available_quantity"] == 10000.0  # defaults to total
    assert data["allocated_quantity"] == 0.0


def test_list_resources(client, coordinator_token):
    token, _ = coordinator_token
    client.post(
        "/api/resources",
        json={"resource_type": "WATER", "name": "Water Bottles", "unit": "bottles", "total_quantity": 5000.0},
        headers=_headers(token),
    )
    resp = client.get("/api/resources", headers=_headers(token))
    assert resp.status_code == 200
    assert len(resp.json()) >= 1


def test_resource_summary(client, coordinator_token):
    token, _ = coordinator_token
    client.post(
        "/api/resources",
        json={"resource_type": "MEDICAL", "name": "Med Kit", "unit": "kits", "total_quantity": 200.0},
        headers=_headers(token),
    )
    resp = client.get("/api/resources/summary", headers=_headers(token))
    assert resp.status_code == 200
    data = resp.json()
    assert "total_resources" in data
    assert "by_type" in data
    assert "utilization_pct" in data


def test_update_resource(client, coordinator_token):
    token, _ = coordinator_token
    create_resp = client.post(
        "/api/resources",
        json={"resource_type": "FOOD", "name": "Updatable Resource", "unit": "packets", "total_quantity": 1000.0},
        headers=_headers(token),
    )
    resource_id = create_resp.json()["id"]

    resp = client.put(
        f"/api/resources/{resource_id}",
        json={"available_quantity": 800.0, "allocated_quantity": 200.0},
        headers=_headers(token),
    )
    assert resp.status_code == 200
    assert resp.json()["available_quantity"] == 800.0
    assert resp.json()["allocated_quantity"] == 200.0


def test_delete_resource_as_admin(client, admin_token, coordinator_token):
    coord_token, _ = coordinator_token
    create_resp = client.post(
        "/api/resources",
        json={"resource_type": "VEHICLE", "name": "Truck", "unit": "vehicles", "total_quantity": 5.0},
        headers=_headers(coord_token),
    )
    resource_id = create_resp.json()["id"]

    admin_tok, _ = admin_token
    resp = client.delete(f"/api/resources/{resource_id}", headers=_headers(admin_tok))
    assert resp.status_code == 204


def test_delete_resource_as_coordinator_forbidden(client, coordinator_token):
    token, _ = coordinator_token
    create_resp = client.post(
        "/api/resources",
        json={"resource_type": "PERSONNEL", "name": "Staff", "unit": "persons", "total_quantity": 50.0},
        headers=_headers(token),
    )
    resource_id = create_resp.json()["id"]

    resp = client.delete(f"/api/resources/{resource_id}", headers=_headers(token))
    assert resp.status_code == 403


def test_negative_quantity_rejected(client, coordinator_token):
    token, _ = coordinator_token
    resp = client.post(
        "/api/resources",
        json={"resource_type": "FOOD", "name": "Negative", "unit": "packets", "total_quantity": -100.0},
        headers=_headers(token),
    )
    assert resp.status_code == 422


def test_filter_resources_by_type(client, coordinator_token):
    token, _ = coordinator_token
    client.post(
        "/api/resources",
        json={"resource_type": "WATER", "name": "Filter Water", "unit": "liters", "total_quantity": 1000.0},
        headers=_headers(token),
    )
    resp = client.get("/api/resources?resource_type=WATER", headers=_headers(token))
    assert resp.status_code == 200
    for r in resp.json():
        assert r["resource_type"] == "WATER"
