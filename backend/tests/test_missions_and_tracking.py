"""Tests for Coordinator dispatch, Field Team execution, live GPS tracking, WebSockets, and Admin interventions."""
import pytest
from starlette.websockets import WebSocketDisconnect


def _setup_field_environment(db_session):
    from app.models.user import User, UserRole
    from app.models.mission import FieldTeam, TeamAvailabilityStatus
    from app.models.resource import Resource, ResourceType
    from app.core.security import hash_password, create_access_token

    field_user = User(
        username="field_tester",
        email="field_tester@test.com",
        hashed_password=hash_password("fieldpass123"),
        full_name="Field Tester",
        role=UserRole.FIELD,
    )
    db_session.add(field_user)
    db_session.commit()
    db_session.refresh(field_user)

    team1 = FieldTeam(
        team_code="FT-TEST-01",
        team_name="Alpha Test Unit",
        leader_name="Leader One",
        leader_user_id=field_user.id,
        team_strength=8,
        specialization="FLOOD_AND_LANDSLIDE",
        vehicle_type="Rescue Boat Truck",
        availability_status=TeamAvailabilityStatus.AVAILABLE,
        current_latitude=11.25,
        current_longitude=75.78,
    )
    team2 = FieldTeam(
        team_code="FT-TEST-02",
        team_name="Bravo Backup Unit",
        leader_name="Leader Two",
        team_strength=6,
        specialization="MEDICAL_AND_TRAUMA",
        vehicle_type="Ambulance",
        availability_status=TeamAvailabilityStatus.AVAILABLE,
        current_latitude=11.30,
        current_longitude=75.80,
    )
    res = Resource(
        resource_type=ResourceType.MEDICAL,
        name="Field Medical Kits",
        unit="kits",
        total_quantity=10,
        available_quantity=10,
        allocated_quantity=0,
    )
    res.update_status()
    db_session.add_all([team1, team2, res])
    db_session.commit()
    db_session.refresh(team1)
    db_session.refresh(team2)
    db_session.refresh(res)

    field_token = create_access_token({"sub": str(field_user.id), "role": field_user.role.value})
    return field_user, field_token, team1, team2, res


def test_full_mission_lifecycle_and_live_tracking(client, db_session, coordinator_token, admin_token):
    coord_tok, _ = coordinator_token
    adm_tok, _ = admin_token
    _, field_tok, team1, team2, res = _setup_field_environment(db_session)

    # 1. Citizen submits report
    rep = client.post(
        "/api/public/reports",
        json={
            "disaster_type": "FLOOD",
            "description": "Flooding blocked main avenue, 12 citizens stranded.",
            "latitude": 11.68,
            "longitude": 76.13,
            "address": "Main Avenue",
            "reported_severity": 8.0,
            "affected_people": 12,
        },
    ).json()

    # 2. Coordinator verifies & modifies severity
    ver = client.patch(
        f"/api/reports/{rep['report_id']}/verify",
        json={"verified_severity": 9.0, "severity_reason": "Confirmed severe water level"},
        headers={"Authorization": f"Bearer {coord_tok}"},
    )
    assert ver.status_code == 200
    assert ver.json()["status"] == "VERIFIED"

    # 3. Prevent resource over-allocation
    over = client.post(
        "/api/missions",
        json={
            "report_id": rep["id"],
            "team_id": team1.id,
            "instructions": "Immediate water rescue",
            "resources": [{"resource_id": res.id, "quantity": 999}],
        },
        headers={"Authorization": f"Bearer {coord_tok}"},
    )
    assert over.status_code == 400

    # 4. Dispatch valid mission
    disp = client.post(
        "/api/missions",
        json={
            "report_id": rep["id"],
            "team_id": team1.id,
            "instructions": "Proceed via NH66",
            "resources": [{"resource_id": res.id, "quantity": 4}],
        },
        headers={"Authorization": f"Bearer {coord_tok}"},
    )
    assert disp.status_code == 201
    mission = disp.json()
    msn_id = mission["mission_id"]

    # Reject invalid transition directly to complete
    bad_complete = client.patch(
        f"/api/missions/{msn_id}/complete",
        json={"completion_notes": "Skipping steps"},
        headers={"Authorization": f"Bearer {field_tok}"},
    )
    assert bad_complete.status_code == 400

    # 5. Field team accepts & starts mission -> live GPS sharing begins
    assert client.patch(f"/api/missions/{msn_id}/accept", headers={"Authorization": f"Bearer {field_tok}"}).status_code == 200
    assert client.patch(f"/api/missions/{msn_id}/start", headers={"Authorization": f"Bearer {field_tok}"}).status_code == 200

    # 6. WebSocket security & live tracking test
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect(f"/api/ws/track/{rep['report_id']}?token=invalid"):
            pass

    with client.websocket_connect(f"/api/ws/track/{rep['report_id']}?token={rep['tracking_token']}") as ws:
        conn_msg = ws.receive_json()
        assert conn_msg["event"] == "connected"

        loc = client.post(
            f"/api/missions/{msn_id}/location",
            json={"latitude": 11.45, "longitude": 75.95, "accuracy": 10.0},
            headers={"Authorization": f"Bearer {field_tok}"},
        )
        assert loc.status_code == 200
        ws_msg = ws.receive_json()
        assert ws_msg["event"] == "team_location"
        assert ws_msg["data"]["latitude"] == 11.45

    # Public track shows active live GPS
    trk = client.get(f"/api/public/reports/track?report_id={rep['report_id']}&token={rep['tracking_token']}").json()
    assert trk["assigned_team"]["is_live_tracking_active"] is True
    assert trk["assigned_team"]["current_latitude"] == 11.45

    # 7. Arrive -> Start Rescue -> Complete (stops live tracking & reconciles inventory)
    assert client.patch(f"/api/missions/{msn_id}/arrive", headers={"Authorization": f"Bearer {field_tok}"}).status_code == 200
    assert client.patch(f"/api/missions/{msn_id}/start-rescue", headers={"Authorization": f"Bearer {field_tok}"}).status_code == 200
    comp = client.patch(
        f"/api/missions/{msn_id}/complete",
        json={"completion_notes": "All 12 citizens safely evacuated", "returned_resources": [{"resource_id": res.id, "quantity": 2}]},
        headers={"Authorization": f"Bearer {field_tok}"},
    )
    assert comp.status_code == 200
    assert comp.json()["is_live_tracking_active"] is False

    # Verify tracking stopped after completion
    trk_after = client.get(f"/api/public/reports/track?report_id={rep['report_id']}&token={rep['tracking_token']}").json()
    assert trk_after["status"] == "COMPLETED"
    assert trk_after["assigned_team"]["is_live_tracking_active"] is False
    assert trk_after["assigned_team"]["current_latitude"] is None

    # 8. Admin audit log check
    audits = client.get("/api/audit-logs", headers={"Authorization": f"Bearer {adm_tok}"})
    assert audits.status_code == 200
    assert len(audits.json()) >= 3


def test_field_rejection_and_admin_reassignment(client, db_session, coordinator_token, admin_token):
    coord_tok, _ = coordinator_token
    adm_tok, _ = admin_token
    _, field_tok, team1, team2, res = _setup_field_environment(db_session)

    rep = client.post(
        "/api/public/reports",
        json={
            "disaster_type": "FIRE",
            "description": "Warehouse electrical fire spreading rapidly.",
            "latitude": 11.6,
            "longitude": 76.1,
            "reported_severity": 8.0,
        },
    ).json()

    # Dispatch to team1, then team1 rejects -> resources released
    m1 = client.post(
        "/api/missions",
        json={"report_id": rep["id"], "team_id": team1.id, "resources": [{"resource_id": res.id, "quantity": 5}]},
        headers={"Authorization": f"Bearer {coord_tok}"},
    ).json()

    rej = client.patch(
        f"/api/missions/{m1['mission_id']}/reject",
        json={"reason": "Vehicle mechanical failure"},
        headers={"Authorization": f"Bearer {field_tok}"},
    )
    assert rej.status_code == 200
    assert rej.json()["status"] == "REJECTED"

    # Inventory restored to 10
    res_check = client.get(f"/api/resources/{res.id}", headers={"Authorization": f"Bearer {coord_tok}"}).json()
    assert res_check["available_quantity"] == 10.0

    # Dispatch to team1 again and have Admin reassign to team2
    m2 = client.post(
        "/api/missions",
        json={"report_id": rep["id"], "team_id": team1.id, "resources": [{"resource_id": res.id, "quantity": 3}]},
        headers={"Authorization": f"Bearer {coord_tok}"},
    ).json()

    reas = client.post(
        f"/api/missions/{m2['mission_id']}/reassign",
        json={"new_team_id": team2.id, "reason": "Escalated closer trauma team"},
        headers={"Authorization": f"Bearer {adm_tok}"},
    )
    assert reas.status_code == 200
    assert reas.json()["team_id"] == team2.id
    assert reas.json()["mission_id"] != m2["mission_id"]


def test_coordinator_team_members_login_reset_and_public_eta_phones(client, db_session, coordinator_token):
    coord_tok, _ = coordinator_token

    # 1. Coordinator creates a field team with contact phone and base coordinates
    team_resp = client.post(
        "/api/field-teams",
        json={
            "team_code": "FT-COAST-99",
            "team_name": "Coastal Rapid Squad",
            "leader_name": "Capt. Priya Verma",
            "contact_phone": "+91-98450-99001",
            "specialization": "FLOOD_AND_LANDSLIDE",
            "team_strength": 5,
            "vehicle_type": "Rescue Boat & 4WD",
            "current_latitude": 11.40,
            "current_longitude": 75.90,
        },
        headers={"Authorization": f"Bearer {coord_tok}"},
    )
    assert team_resp.status_code == 201
    team = team_resp.json()

    # 2. Coordinator adds a field team member with separate Login ID and phone
    mem_resp = client.post(
        f"/api/field-teams/{team['id']}/members",
        json={
            "login_id": "FT-MEM-101",
            "full_name": "Ravi Kumar",
            "phone_number": "+91-98450-99002",
            "role_in_team": "Boat Operator",
            "password": "pass1234",
        },
        headers={"Authorization": f"Bearer {coord_tok}"},
    )
    assert mem_resp.status_code == 201
    member = mem_resp.json()
    assert member["member_code"] == "FT-MEM-101"

    # Member logs in with issued Login ID
    login1 = client.post("/api/auth/login", json={"username": "FT-MEM-101", "password": "pass1234"})
    assert login1.status_code == 200
    assert login1.json()["user"]["role"] == "FIELD"

    # 3. Coordinator changes/resets member Login ID
    reset_resp = client.patch(
        f"/api/field-teams/{team['id']}/members/{member['id']}",
        json={"new_login_id": "FT-MEM-999"},
        headers={"Authorization": f"Bearer {coord_tok}"},
    )
    assert reset_resp.status_code == 200
    assert reset_resp.json()["member_code"] == "FT-MEM-999"

    # Old Login ID no longer works; new Login ID works
    assert client.post("/api/auth/login", json={"username": "FT-MEM-101", "password": "pass1234"}).status_code == 401
    login2 = client.post("/api/auth/login", json={"username": "FT-MEM-999", "password": "pass1234"})
    assert login2.status_code == 200
    mem_tok = login2.json()["access_token"]

    # 4. Citizen reports emergency -> Coordinator dispatches team -> Member gets notification & full details
    rep = client.post(
        "/api/public/reports",
        json={
            "disaster_type": "FLOOD",
            "description": "Bridge washed out near coastal road with 8 people stranded.",
            "latitude": 11.55,
            "longitude": 76.02,
            "address": "Coastal Bridge",
            "reported_severity": 8.0,
            "affected_people": 8,
            "injured_people": 1,
            "reporter_name": "Citizen A",
            "reporter_contact": "+91-9000011111",
        },
    ).json()

    msn = client.post(
        "/api/missions",
        json={"report_id": rep["id"], "team_id": team["id"], "instructions": "Take boat carrier"},
        headers={"Authorization": f"Bearer {coord_tok}"},
    )
    assert msn.status_code == 201
    msn_id = msn.json()["mission_id"]

    # Field member receives notification & accepts mission with disaster details
    notifs = client.get("/api/notifications", headers={"Authorization": f"Bearer {mem_tok}"}).json()
    assert any(n["entity_id"] == msn_id for n in notifs)

    my_msns = client.get("/api/missions?my_missions=true", headers={"Authorization": f"Bearer {mem_tok}"}).json()
    assert len(my_msns) == 1
    assert my_msns[0]["affected_people"] == 8
    assert my_msns[0]["disaster_description"] == "Bridge washed out near coastal road with 8 people stranded."
    assert my_msns[0]["reporter_contact"] == "+91-9000011111"

    acc = client.patch(f"/api/missions/{msn_id}/accept", headers={"Authorization": f"Bearer {mem_tok}"})
    assert acc.status_code == 200

    # 5. Public ID-only tracker immediately returns team location, distance, ETA duration, and phone numbers
    trk = client.get(f"/api/public/reports/track?report_id={rep['report_id']}").json()
    snap = trk["assigned_team"]
    assert snap is not None
    assert snap["current_latitude"] == 11.40
    assert snap["current_longitude"] == 75.90
    assert snap["eta_minutes"] is not None
    assert snap["contact_phone"] == "+91-98450-99001"
    assert len(snap["member_contacts"]) == 1
    assert snap["member_contacts"][0]["phone"] == "+91-98450-99002"
