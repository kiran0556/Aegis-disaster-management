# Aegis AI — Disaster Reporting, AI Triage & Live Rescue Platform

An integrated full-stack disaster management and emergency response platform enabling **citizens** to report disasters without login, **AI triage** to analyze location/population impact and recommend depot resources, **Coordinators** to manage field teams and dispatch missions, **Field Responders** to execute rescues with live GPS telemetry, and **Admins** to monitor and audit operations in real time.

---

## Key Capabilities

- **Public Citizen Portal (`/`, `/report`, `/track`, `/awareness`):**
  - Account-free disaster reporting with GPS pin confirmation, reverse geocoding, and photo uploads.
  - Real-time ID-based rescue tracker showing stage timeline, team location-to-site map, road/estimated travel duration, team details, and clickable rescue phone numbers.
  - Disaster preparedness guides and emergency helplines.
- **AI Disaster Triage & Logistics Engine:**
  - Rule-based severity & priority scoring, duplicate report detection, location population exposure estimation, and closest-depot inventory matching with one-click Coordinator auto-fill.
- **Coordinator Operations Center (`/coordinator`):**
  - Incoming report queue (`Incoming`, `Team Sent`, `Closed`, `All`), public report statistics, transactional resource allocation, Field Team & Member creation with separate Login IDs & ID-reset controls, and live mission tracking.
- **Field Team Operations (`/field`):**
  - Real-time WebSocket dispatch notifications, mission accept/reject workflow, full assigned disaster details & site photos, step-by-step rescue lifecycle, and browser Geolocation live GPS sharing.
- **Admin Command & Analytics (`/dashboard`, `/admin/reports`, `/admin/monitoring`, `/disasters`, `/map`, `/resources`, `/analytics`):**
  - Live GIS tactical map (`4×4` impact zones, epicenters, relief depots), KPI telemetry, resource inventory requests, mission oversight, and audit logs.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, Vite, Tailwind CSS v4, React Router v7, Leaflet & React-Leaflet, Recharts, Lucide Icons |
| **Backend** | Python 3.12, FastAPI, Uvicorn, SQLAlchemy 2.x, Pydantic v2, WebSockets |
| **Database** | PostgreSQL 15 + PostGIS 3.3 (production) · SQLite fallback (local dev) |
| **Auth & Security** | JWT (`python-jose`), PBKDF2/bcrypt (`passlib`), RBAC (`ADMIN`, `COORDINATOR`, `FIELD`, `VIEWER`), rate limiting |
| **Testing & Lint** | Pytest, FastAPI `TestClient`, Oxlint |

---

## Quick Start (Local Development)

### 1. Environment Setup
```bash
cp .env.example .env
```
For local SQLite development without PostgreSQL, set `DATABASE_URL=sqlite:///./disaster_response.db` in `.env`.

### 2. Backend Setup
```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# Linux/Mac: source .venv/bin/activate

pip install -r requirements.txt
python seed_data.py
python app/main.py
```
Backend API & Swagger Docs: `http://localhost:8000/docs`

### 3. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
Frontend Portal: `http://localhost:5173`

### 4. Docker Compose (PostgreSQL + PostGIS)
```bash
docker compose up --build
```

---

## Running Tests & Verification

```bash
# Backend pytest suite (61 tests)
cd backend
.venv\Scripts\python.exe -m pytest tests/ -q

# Frontend lint & production build
cd frontend
npm run lint
npm run build
```

---

## Repository Structure

```
disaster-response/
├── backend/
│   ├── alembic/              # Database migrations
│   ├── app/
│   │   ├── api/              # FastAPI REST & WebSocket routers
│   │   ├── core/             # Config, DB engine, JWT security, rate limiting
│   │   ├── models/           # SQLAlchemy ORM models
│   │   ├── schemas/          # Pydantic request/response schemas
│   │   └── services/         # AI triage, geo routing, mission lifecycle, WS manager
│   ├── tests/                # Pytest test suite
│   ├── Dockerfile
│   ├── requirements.txt
│   └── seed_data.py
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/       # Layouts, Maps, UI system, Coordinator Field Teams Manager
│   │   ├── hooks/            # Auth context hook
│   │   ├── pages/            # Public & Staff dashboard views
│   │   ├── services/         # Axios & WebSocket helpers
│   │   └── utils/            # Public report statistics helpers
│   ├── Dockerfile
│   ├── package.json
│   └── vercel.json
├── docs/                     # Detailed architecture & workflow documentation
├── docker-compose.yml
├── .env.example
└── .gitignore
```
