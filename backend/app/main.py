"""
AI-Based Disaster Response Management System — FastAPI Backend
Infosys Springboard Internship Project
"""
import logging
import os
import sys
from pathlib import Path

# Allow running `python app/main.py` directly from backend/ or repo root
_backend_dir = str(Path(__file__).resolve().parent.parent)
if _backend_dir not in sys.path:
    sys.path.insert(0, _backend_dir)

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import inspect, text

from app.core.config import settings
from app.core.database import engine, Base, SessionLocal, is_sqlite

# Import all models so Alembic/SQLAlchemy can discover them
from app.models import (  # noqa: F401
    User, Disaster, Zone, Depot, Resource,
    PublicDisasterReport, DisasterAnalysis,
    FieldTeam, FieldTeamMember, RescueMission, MissionResource, TeamLocationHistory, MissionStatusHistory,
    Notification, AuditLog, ResourceRequest,
)

# API routers
from app.api.auth import router as auth_router
from app.api.disasters import router as disasters_router
from app.api.zones import router as zones_router
from app.api.resources import resources_router, depots_router
from app.api.analytics import router as analytics_router
from app.api.public_reports import router as public_reports_router
from app.api.reports import router as reports_router
from app.api.field_teams import router as field_teams_router
from app.api.missions import missions_router, requests_router
from app.api.operations import router as operations_router
from app.api.ws import router as ws_router

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(
    title="AI Disaster Response Management System",
    description=(
        "A production-quality platform for disaster response coordination. "
        "Provides geospatial impact assessment, ML-based resource demand prediction, "
        "OR-Tools optimization, and an emergency command dashboard. "
        "Built for Infosys Springboard Internship evaluation."
    ),
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

# CORS — allow the React dev server (including alternate Vite ports like 5174) and configured origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$|^https://[a-zA-Z0-9-]+\.vercel\.app$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Global error handlers
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error(f"Unhandled exception on {request.url}: {exc}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"detail": f"Internal server error: {str(exc)}"},
    )


# Register all routers
app.include_router(auth_router)
app.include_router(disasters_router)
app.include_router(zones_router)
app.include_router(resources_router)
app.include_router(depots_router)
app.include_router(analytics_router)
app.include_router(public_reports_router)
app.include_router(reports_router)
app.include_router(field_teams_router)
app.include_router(missions_router)
app.include_router(requests_router)
app.include_router(operations_router)
app.include_router(ws_router)


import asyncio
from app.services.realtime import ws_manager


def ensure_schema_updates() -> None:
    """Safely create new tables, PostGIS extension (on Postgres), and seed initial demo data if DB is empty."""
    if not is_sqlite:
        try:
            with engine.begin() as conn:
                conn.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
        except Exception as exc:
            logger.warning("PostGIS extension notice: %s", exc)

    Base.metadata.create_all(bind=engine)
    inspector = inspect(engine)
    if "field_teams" in inspector.get_table_names():
        cols = {c["name"] for c in inspector.get_columns("field_teams")}
        if "contact_phone" not in cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE field_teams ADD COLUMN contact_phone VARCHAR(32)"))

    if not os.getenv("PYTEST_CURRENT_TEST"):
        db_seed = SessionLocal()
        try:
            if db_seed.query(User).count() == 0:
                from seed_data import (
                    seed_users, seed_depots, seed_resources,
                    seed_field_teams, seed_disasters, seed_zones,
                )
                seed_users(db_seed)
                seed_depots(db_seed)
                seed_resources(db_seed)
                seed_field_teams(db_seed)
                disasters = seed_disasters(db_seed)
                if disasters:
                    seed_zones(db_seed, disasters)
                logger.info("Auto-seeded initial Aegis AI data on empty database.")
        except Exception as exc:
            logger.warning("Auto-seed notice: %s", exc)
            db_seed.rollback()
        finally:
            db_seed.close()

    default_phones = {
        "FT-ALPHA-01": "+91-98450-11001",
        "FT-BRAVO-02": "+91-98450-11002",
        "FT-CHARLIE-03": "+91-98450-11003",
        "FT-DELTA-04": "+91-98450-11004",
    }
    db = SessionLocal()
    try:
        for team in db.query(FieldTeam).all():
            if not team.contact_phone and team.team_code in default_phones:
                team.contact_phone = default_phones[team.team_code]
            if team.leader_user_id:
                existing_mem = db.query(FieldTeamMember).filter(FieldTeamMember.user_id == team.leader_user_id).first()
                leader_user = db.query(User).filter(User.id == team.leader_user_id).first()
                if not existing_mem and leader_user:
                    db.add(
                        FieldTeamMember(
                            team_id=team.id,
                            user_id=leader_user.id,
                            member_code=leader_user.username,
                            full_name=leader_user.full_name or team.leader_name,
                            role_in_team="Team Leader",
                            phone_number=team.contact_phone or "+91-98450-11001",
                            is_active=True,
                        )
                    )
        db.commit()
    except Exception as exc:
        logger.warning("Schema sync notice: %s", exc)
        db.rollback()
    finally:
        db.close()


@app.on_event("startup")
async def on_startup():
    ws_manager.set_loop(asyncio.get_running_loop())
    ensure_schema_updates()


@app.get("/", tags=["Health"])
def root():
    return {
        "service": "AI Disaster Response Management System",
        "version": "1.0.0",
        "status": "running",
        "docs": "/docs",
        "milestone": "1 — Disaster Data Ingestion & Geospatial Impact Assessment",
    }


@app.get("/health", tags=["Health"])
def health():
    return {"status": "healthy"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "app.main:app",
        host=settings.backend_host,
        port=settings.backend_port,
        reload=False,
    )
