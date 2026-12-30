# Aegis AI — Public Disaster Reporting, Live Rescue Management & Command Platform
### Complete Project Documentation (Infosys Springboard Internship Project)

---

## 1. Project Overview

**Aegis AI** is a full-stack disaster reporting, AI impact triage, resource allocation, rescue mission dispatch, and live GPS tracking platform built for the **Infosys Springboard Internship Project**.

It combines two integrated portals in a single application:
1. **Public Citizen Portal (No Login Required):**
   - Citizens can submit disaster reports (`Earthquake`, `Flood`, `Fire`, `Cyclone`, `Landslide`, `Building Collapse`, `Road Accident`, `Industrial Accident`, `Other`) with browser GPS detection, draggable map pin confirmation, reverse-geocoded addresses, and optional photo uploads.
   - Citizens receive a unique Report ID (`AEG-YYYY-NNNNNN`) and a cryptographically random **tracking token** to track verification progress, the 9-stage mission timeline, non-sensitive rescue team details, and live team movement via WebSockets.
   - Includes a dedicated **Disaster Awareness** preparedness guide.
2. **Staff Command & Operations Platform (JWT + RBAC):**
   - **Admin:** Full monitoring (`Public Reports`, `Live Rescue Monitoring`), Coordinator assignment, team reassignment, precision restriction, resource request approvals, and audit log inspection.
   - **Coordinator:** Incoming public report triage, duplicate detection review, severity verification, AI resource/team recommendations, transactional inventory allocation, mission dispatch, and live mission tracking.
   - **Field Team:** Assigned mission review (accept / reject with reason), strict lifecycle execution (`Start` -> `Arrived` -> `Start Rescue` -> `Complete`), browser Geolocation live GPS sharing, and notifications.
   - **Viewer & Shared Modules:** Real-time Command Dashboard, Disasters CRUD & USGS ingestion, 4×4 GIS zone impact/vulnerability analysis, Resource & Depot Inventory, and Recharts Analytics.

---

## 2. End-to-End Architecture

```mermaid
flowchart LR
    Citizen["Public Citizen\n(/report, /track)"] -->|REST + Token WS| API["FastAPI Backend\n(Python 3.12 + SQLAlchemy)"]
    Staff["Staff Portal\n(Admin / Coord / Field / Viewer)"] -->|JWT Auth + Staff WS| API
    USGS["External Feeds\n(USGS / Nominatim / OSRM)"] --> API
    API <--> DB["Database\n(PostgreSQL+PostGIS or SQLite)"]
    API --> AI["AI Triage & Scorer\n(Priority, Resources, Duplicates, Teams)"]
    API --> MSN["Mission & Transactional\nInventory Engine"]
    AI --> DB
    MSN --> DB
```

---

## 3. Technology Stack

- **Frontend:** React 19, Vite 8, Tailwind CSS 4, React Router v7, Leaflet & React-Leaflet 5, Recharts 3, Axios, Lucide React, Oxlint.
- **Backend:** Python 3.12 (3.11 in Docker), FastAPI 0.111, Uvicorn 0.29, SQLAlchemy 2.0, Alembic 1.13, GeoAlchemy2, Shapely, Pydantic v2, `python-jose`, `passlib` + `bcrypt 4.0.1`, WebSockets, Pytest.
- **Database:** PostgreSQL 15 + PostGIS 3.3 (Docker Compose) or local SQLite (`backend/disaster_response.db`) via automatic dialect compatibility.
- **Free / Configurable External Providers:** USGS Earthquake Feed, OpenStreetMap Nominatim reverse geocoding, OSRM road routing (with honest straight-line distance fallback when unavailable), Browser Geolocation API.

---

## 4. Roles, Logins & Permissions

### Demo Credentials (`backend/seed_data.py`)
| Role | Username | Password | Default Landing Route | Access Scope |
|---|---|---|---|---|
| **ADMIN** | `admin` | `admin123` | `/dashboard` | Full system access, Live Monitoring, Coordinator/Team reassignment, Resource Request approvals, Audit Logs |
| **COORDINATOR** | `coordinator` | `coord123` | `/coordinator` | Verify/reject reports, review duplicates & AI recommendations, allocate resources, dispatch missions |
| **FIELD** | `field_team1` | `field123` | `/field` | Linked to `FT-ALPHA-01`; accept/reject missions, execute rescue stages, share live GPS |
| **VIEWER** | `viewer` | `view123` | `/dashboard` | Read-only dashboards, maps, disasters, resources, analytics |

---

## 5. Database Schema (Core + Rescue Management)

### Existing Tables (Preserved)
- `users`, `disasters` (extended with `FIRE`, `BUILDING_COLLAPSE`, `ROAD_ACCIDENT`, `INDUSTRIAL_ACCIDENT`), `zones`, `depots`, `resources`.

### New Tables (`alembic/versions/0001_public_rescue.py`)
- **`public_disaster_reports`:** `report_id` (`AEG-YYYY-NNNNNN`), `tracking_token_hash` (SHA-256), disaster type, description, coordinates, address, reported/verified severity, affected/injured counts, private reporter info, `attachments_json`, `status`, `priority_score`, `analysis_status`, `precision_restricted`, coordinator/disaster/duplicate links.
- **`disaster_analyses`:** Advisory `suggested_severity`, `priority_score`, `recommended_resources_json`, `recommended_personnel`, `recommended_team_type`, `risk_factors_json`, `potential_duplicates_json`, `nearby_context_json`, `reasoning`, `is_advisory`.
- **`field_teams`:** `team_code`, `team_name`, `leader_name`, `leader_user_id`, `team_strength`, `specialization`, `vehicle_type`, `available_equipment_json`, `availability_status`, live coordinates & `last_location_update`.
- **`rescue_missions`:** `mission_id` (`MSN-YYYY-NNNNNN`), `report_id`, `team_id`, `assigned_by_id`, `status`, `instructions`, `rejection_reason`, `completion_notes`, `is_live_tracking_active`, `precision_restricted`, stage timestamps.
- **`mission_resources`:** Tracks transactional `allocated_quantity`, `returned_quantity`, and `status` (`ALLOCATED`, `PARTIAL_RETURNED`, `RETURNED`, `CONSUMED`).
- **`team_location_history`:** Historical GPS breadcrumbs per mission/team (subject to `location_retention_days` policy).
- **`mission_status_history`:** Immutable audit trail of every mission status transition.
- **`notifications`:** In-app notifications scoped by `recipient_id` or `recipient_role`.
- **`audit_logs`:** Security & intervention audit log (`user_id`, `action`, `entity_type`, `entity_id`, `details_json`, `timestamp`).
- **`resource_requests`:** Additional stock escalation requests reviewed by Admin.

---

## 6. Mission Lifecycle & Security Mechanisms

### Mission State Machine
`ASSIGNED` → `ACCEPTED` → `EN_ROUTE` (or `DISPATCHED` → `EN_ROUTE`) → `ARRIVED` → `RESCUE_IN_PROGRESS` → `COMPLETED`
Alternative outcomes: `REJECTED`, `CANCELLED`, `REASSIGNED` (invalid jumps like `ASSIGNED` → `COMPLETED` return HTTP `400`).

### Security & Privacy Controls
- **Tracking Protection:** Citizens must supply both `report_id` and unguessable `tracking_token`; tokens are stored only as SHA-256 hashes and verified with constant-time `hmac.compare_digest`.
- **Privacy Filtering:** Public tracking endpoints never expose `reporter_name`, `reporter_contact`, staff phone numbers, logins, or internal notes. Admins/Coordinators can toggle `precision_restricted` to round public team coordinates (`~1.1 km`).
- **Rate Limiting & Upload Validation:** Sliding-window IP rate limiter (`15 req / 60s`) on public submissions; image uploads verify extension (`.jpg`, `.jpeg`, `.png`, `.webp`), magic bytes, and `5 MB` cap.
- **WebSocket Auth:** `/api/ws/staff` requires valid JWT; `/api/ws/track/{report_id}` requires valid tracking token (rejects with `1008` otherwise).
- **Live Tracking Lifecycle:** GPS sharing is permitted only during active missions (`DISPATCHED`/`EN_ROUTE`/`ARRIVED`/`RESCUE_IN_PROGRESS`) and stops immediately on `COMPLETED`, `CANCELLED`, `REJECTED`, or `REASSIGNED`.

---

## 7. API Reference (New & Existing)

### Public APIs (No Auth Required)
- `POST /api/public/reports` — Submit disaster report + trigger AI analysis
- `GET /api/public/reports/track?report_id=...&token=...` — Sanitized live tracking & 9-stage timeline
- `POST /api/public/reports/{report_id}/attachments?token=...` — Upload photo evidence
- `GET /api/public/reports/attachments/{filename}` — Serve attachment (JWT or valid token)
- `GET /api/public/geocode/reverse?lat=...&lon=...` — Nominatim reverse geocode

### Staff Report, Team, Mission & Ops APIs
- `GET /api/reports`, `GET /api/reports/{ref}`, `PATCH /api/reports/{ref}/verify`, `PATCH /api/reports/{ref}/reject`, `PATCH /api/reports/{ref}/assign-coordinator`, `PATCH /api/reports/{ref}/precision`, `POST /api/reports/{ref}/analyze`, `GET /api/reports/{ref}/recommendations`
- `GET /api/field-teams`, `GET /api/field-teams/available`, `GET /api/field-teams/my-team`, `POST /api/field-teams`, `GET /api/field-teams/{id}`, `GET /api/field-teams/{id}/location`
- `POST /api/missions`, `GET /api/missions`, `GET /api/missions/{ref}`, `GET /api/missions/{ref}/locations`, `PATCH /api/missions/{ref}/accept`, `PATCH /api/missions/{ref}/reject`, `PATCH /api/missions/{ref}/start`, `PATCH /api/missions/{ref}/arrive`, `PATCH /api/missions/{ref}/start-rescue`, `PATCH /api/missions/{ref}/status`, `PATCH /api/missions/{ref}/complete`, `PATCH /api/missions/{ref}/cancel`, `POST /api/missions/{ref}/reassign`, `POST /api/missions/{ref}/location`, `POST /api/missions/{ref}/resources`, `POST /api/missions/{ref}/resource-request`
- `GET /api/resource-requests`, `PATCH /api/resource-requests/{id}/review`, `GET /api/resources/available`
- `GET /api/notifications`, `PATCH /api/notifications/{id}/read`, `PATCH /api/notifications/read-all`, `GET /api/audit-logs`
- `WS /api/ws/staff?token=<JWT>`, `WS /api/ws/track/{report_id}?token=<TOKEN>`

*(All original `/api/auth/*`, `/api/disasters/*`, `/api/zones/*`, `/api/resources/*`, `/api/depots/*`, and `/api/analytics/summary` endpoints remain unchanged.)*

---

## 8. Running & Testing Guide

```powershell
# 1. Seed database (from backend/)
cd backend
.\.venv\Scripts\python.exe seed_data.py

# 2. Run automated tests (60 tests)
.\.venv\Scripts\python.exe -m pytest tests/ -v

# 3. Start FastAPI backend (port 8000)
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000

# 4. Start React frontend (separate terminal, from frontend/)
cd frontend
npm run dev -- --host 0.0.0.0

# 5. Lint & production build
npm run lint
npm run build
```

### Known Limitations
- **Browser Geolocation:** Field Team live GPS depends on the browser remaining open and granted location permission; background tracking when a browser/tab is suspended or closed is not supported by standard web APIs.
- **Free Geocoding / Routing:** Nominatim and OSRM are free public endpoints subject to availability and rate limits; when unavailable, the system gracefully falls back to coordinates and clearly labeled straight-line distance without inventing road routes or ETAs.
- **AI Analysis:** Uses deterministic rule-based scoring, spatial zone context, keyword extraction, and inventory matching (no paid external LLM APIs).
