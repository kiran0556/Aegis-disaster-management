"""Tests for authentication endpoints."""
import pytest


def test_login_success(client, admin_token):
    token, user = admin_token
    resp = client.post("/api/auth/login", json={
        "username": "test_admin",
        "password": "testpass123",
    })
    assert resp.status_code == 200
    data = resp.json()
    assert "access_token" in data
    assert data["user"]["username"] == "test_admin"
    assert data["user"]["role"] == "ADMIN"


def test_login_wrong_password(client, admin_token):
    resp = client.post("/api/auth/login", json={
        "username": "test_admin",
        "password": "wrongpassword",
    })
    assert resp.status_code == 401
    assert "Invalid" in resp.json()["detail"]


def test_login_nonexistent_user(client):
    resp = client.post("/api/auth/login", json={
        "username": "nobody",
        "password": "anything",
    })
    assert resp.status_code == 401


def test_get_current_user(client, admin_token):
    token, user = admin_token
    resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    assert resp.json()["username"] == "test_admin"


def test_protected_route_without_token(client):
    resp = client.get("/api/auth/me")
    assert resp.status_code == 403  # HTTPBearer returns 403 on missing token


def test_register_user_by_admin(client, admin_token):
    token, _ = admin_token
    resp = client.post(
        "/api/auth/register",
        json={
            "username": "new_field",
            "email": "newfield@test.com",
            "password": "newpass123",
            "role": "FIELD",
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 201
    assert resp.json()["role"] == "FIELD"


def test_register_user_duplicate_username(client, admin_token):
    token, _ = admin_token
    resp = client.post(
        "/api/auth/register",
        json={
            "username": "test_admin",  # already exists
            "email": "different@test.com",
            "password": "newpass123",
            "role": "VIEWER",
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 400
    assert "already taken" in resp.json()["detail"]


def test_register_requires_admin(client, coordinator_token):
    token, _ = coordinator_token
    resp = client.post(
        "/api/auth/register",
        json={
            "username": "another_user",
            "email": "another@test.com",
            "password": "pass123",
            "role": "VIEWER",
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 403


def test_invalid_jwt_token(client):
    resp = client.get("/api/auth/me", headers={"Authorization": "Bearer invalidtoken"})
    assert resp.status_code == 401
