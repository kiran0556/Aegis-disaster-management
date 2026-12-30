"""Tests for public disaster reporting, secure tracking, duplicate detection, and AI analysis."""
import pytest


def test_submit_public_report_and_secure_track(client):
    resp = client.post(
        "/api/public/reports",
        json={
            "disaster_type": "FLOOD",
            "description": "Severe flash flooding near river bridge with 15 people trapped on rooftops.",
            "latitude": 11.6854,
            "longitude": 76.1320,
            "address": "Wayanad Bridge Road",
            "reported_severity": 8.5,
            "affected_people": 45,
            "injured_people": 4,
            "reporter_name": "Citizen One",
            "reporter_contact": "+91-9999999999",
        },
    )
    assert resp.status_code == 201
    created = resp.json()
    assert created["report_id"].startswith("AEG-")
    assert len(created["tracking_token"]) >= 20
    assert created["status"] == "SUBMITTED"

    # Reject tracking with wrong token
    bad_track = client.get(f"/api/public/reports/track?report_id={created['report_id']}&token=wrongtoken12345")
    assert bad_track.status_code == 403

    # Valid tracking returns sanitized payload (no private reporter contact)
    good_track = client.get(
        f"/api/public/reports/track?report_id={created['report_id']}&token={created['tracking_token']}"
    )
    assert good_track.status_code == 200
    tdata = good_track.json()
    assert tdata["report_id"] == created["report_id"]
    assert "reporter_contact" not in tdata
    assert "reporter_name" not in tdata
    assert len(tdata["timeline"]) == 9
    assert tdata["assigned_team"] is None

    # ID-only tracking (without token) works for both Report ID and numeric ID
    assert client.get(f"/api/public/reports/track?report_id={created['report_id']}").status_code == 200
    assert client.get(f"/api/public/reports/track?report_id={created['id']}").status_code == 200
    assert client.get("/api/public/reports/track?report_id=999999").status_code == 404


def test_submit_public_report_rejects_invalid_fields(client):
    resp = client.post(
        "/api/public/reports",
        json={
            "disaster_type": "FIRE",
            "description": "short",
            "latitude": 120.0,
            "longitude": 77.0,
            "reported_severity": 15.0,
        },
    )
    assert resp.status_code == 422


def test_duplicate_detection_and_ai_recommendations(client, db_session, coordinator_token):
    from app.models.depot import Depot, DepotType
    from app.models.resource import Resource, ResourceType

    depot_near = Depot(
        name="Near Relief Depot",
        depot_type=DepotType.WAREHOUSE,
        latitude=10.05,
        longitude=76.32,
        capacity=2000,
    )
    db_session.add(depot_near)
    db_session.commit()
    db_session.refresh(depot_near)

    res1 = Resource(
        depot_id=depot_near.id,
        resource_type=ResourceType.MEDICAL,
        name="Emergency Trauma Kits",
        unit="kits",
        total_quantity=50,
        available_quantity=50,
        allocated_quantity=0,
    )
    res2 = Resource(
        depot_id=depot_near.id,
        resource_type=ResourceType.FOOD,
        name="Ready-to-Eat Food Packs",
        unit="packs",
        total_quantity=500,
        available_quantity=500,
        allocated_quantity=0,
    )
    res1.update_status()
    res2.update_status()
    db_session.add_all([res1, res2])
    db_session.commit()

    payload = {
        "disaster_type": "FLOOD",
        "description": "Heavy flood waters submerged residential houses and people are trapped.",
        "latitude": 10.0001,
        "longitude": 76.3001,
        "address": "Aluva Main Street",
        "reported_severity": 8.0,
        "affected_people": 30,
        "injured_people": 3,
    }
    r1 = client.post("/api/public/reports", json=payload).json()
    r2 = client.post("/api/public/reports", json={**payload, "latitude": 10.0020, "longitude": 76.3020}).json()

    coord_tok, _ = coordinator_token
    rec = client.get(
        f"/api/reports/{r2['report_id']}/recommendations",
        headers={"Authorization": f"Bearer {coord_tok}"},
    )
    assert rec.status_code == 200
    body = rec.json()
    assert body["analysis"]["is_advisory"] is True
    assert body["analysis"]["priority_score"] > 0
    recs = body["analysis"]["recommended_resources_json"]
    assert len(recs) >= 2
    assert any(r["resource_id"] == res2.id and r["recommended_quantity"] > 0 for r in recs)
    loc_pop = body["analysis"]["nearby_context_json"]["location_population"]
    assert loc_pop["estimated_exposed_population"] >= 30
    assert body["analysis"]["nearby_context_json"]["nearest_depots"][0]["name"] == "Near Relief Depot"
    dup_ids = [d["report_id"] for d in body["analysis"]["potential_duplicates_json"]]
    assert r1["report_id"] in dup_ids


def test_ai_analysis_failure_preserves_report(client, monkeypatch):
    def boom(*args, **kwargs):
        raise RuntimeError("Simulated AI failure")

    monkeypatch.setattr("app.api.public_reports.analyze_public_report", boom)
    resp = client.post(
        "/api/public/reports",
        json={
            "disaster_type": "EARTHQUAKE",
            "description": "Building walls cracked after tremor near market square.",
            "latitude": 30.3165,
            "longitude": 78.0322,
            "address": "Dehradun Market",
            "reported_severity": 6.5,
        },
    )
    assert resp.status_code == 201


def test_attachment_upload_validation(client):
    created = client.post(
        "/api/public/reports",
        json={
            "disaster_type": "LANDSLIDE",
            "description": "Road blocked by landslide debris near hill pass.",
            "latitude": 11.6,
            "longitude": 76.1,
            "address": "Hill Pass",
            "reported_severity": 7.0,
        },
    ).json()

    # Reject invalid extension
    bad = client.post(
        f"/api/public/reports/{created['report_id']}/attachments?token={created['tracking_token']}",
        files={"file": ("evil.txt", b"hello", "text/plain")},
    )
    assert bad.status_code == 400

    # Accept valid PNG header
    png_bytes = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
    ok = client.post(
        f"/api/public/reports/{created['report_id']}/attachments?token={created['tracking_token']}",
        files={"file": ("photo.png", png_bytes, "image/png")},
    )
    assert ok.status_code == 201
