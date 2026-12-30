from pydantic_settings import BaseSettings
from functools import lru_cache
import os


class Settings(BaseSettings):
    # Database
    database_url: str = "postgresql://disaster_user:disaster_pass@localhost:5432/disaster_response_db"

    # JWT
    secret_key: str = "super-secret-jwt-key-change-in-production-12345678901234567890"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 1440

    # Backend
    backend_host: str = "0.0.0.0"
    backend_port: int = 8000
    cors_origins: str = "http://localhost:5173,http://localhost:5174,http://localhost:5175,http://127.0.0.1:5173,http://127.0.0.1:5174,http://localhost:3000,https://aegis-disaster-management.vercel.app"

    # External APIs (free / configurable)
    usgs_api_url: str = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary"
    gdacs_api_url: str = "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH"
    nominatim_url: str = "https://nominatim.openstreetmap.org/reverse"
    osrm_url: str = "https://router.project-osrm.org/route/v1/driving"

    # Security, uploads & tracking configuration
    public_report_rate_limit: int = 15
    public_report_rate_window_sec: int = 60
    max_upload_bytes: int = 5 * 1024 * 1024
    upload_dir: str = "uploads/reports"
    location_retention_days: int = 30
    gps_update_interval_sec: int = 10

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip().rstrip("/") for origin in self.cors_origins.split(",") if origin.strip()]

    model_config = {"env_file": ("../.env", ".env"), "extra": "ignore"}


@lru_cache()
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
