from pathlib import Path
from sqlalchemy import create_engine, String
from sqlalchemy.orm import declarative_base, sessionmaker
from app.core.config import settings

BACKEND_DIR = Path(__file__).resolve().parents[2]
is_sqlite = settings.database_url.startswith("sqlite")

if is_sqlite:
    db_url = settings.database_url
    if db_url.startswith("sqlite:///./"):
        rel_path = db_url.removeprefix("sqlite:///./")
        db_url = f"sqlite:///{(BACKEND_DIR / rel_path).as_posix()}"
    engine = create_engine(
        db_url,
        connect_args={"check_same_thread": False},
        pool_pre_ping=True,
    )
else:
    engine = create_engine(
        settings.database_url,
        pool_pre_ping=True,
        pool_size=10,
        max_overflow=20,
    )

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def patch_metadata_for_sqlite(metadata) -> None:
    """Replace GeoAlchemy2 Geometry/Geography column types with String for SQLite."""
    from geoalchemy2.types import _GISType

    for table in metadata.tables.values():
        for column in table.columns:
            if isinstance(column.type, _GISType):
                column.type = String()


def get_db():
    """FastAPI dependency that provides a database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
