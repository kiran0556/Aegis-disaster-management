from app.api.auth import router as auth_router
from app.api.disasters import router as disasters_router
from app.api.zones import router as zones_router
from app.api.resources import resources_router, depots_router
from app.api.analytics import router as analytics_router

__all__ = [
    "auth_router",
    "disasters_router",
    "zones_router",
    "resources_router",
    "depots_router",
    "analytics_router",
]
