"""
Pytest configuration — uses SQLite for tests (no PostGIS required).
GeoAlchemy2 geometry columns are replaced with String for SQLite.
"""
import pytest
import os

# Set test database before any app imports
os.environ["DATABASE_URL"] = "sqlite:///./test_disaster.db"


@pytest.fixture(scope="session")
def db_engine():
    from sqlalchemy import create_engine

    from app.core.database import Base, patch_metadata_for_sqlite
    import app.models  # noqa: F401

    if os.path.exists("test_disaster.db"):
        os.remove("test_disaster.db")

    engine = create_engine(
        "sqlite:///./test_disaster.db",
        connect_args={"check_same_thread": False},
    )

    patch_metadata_for_sqlite(Base.metadata)

    Base.metadata.create_all(bind=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)
    engine.dispose()
    try:
        from app.core.database import engine as app_engine
        app_engine.dispose()
    except Exception:
        pass
    if os.path.exists("test_disaster.db"):
        try:
            os.remove("test_disaster.db")
        except PermissionError:
            pass


@pytest.fixture(scope="function")
def db_session(db_engine):
    from sqlalchemy.orm import sessionmaker
    from app.core.database import Base

    TestSession = sessionmaker(autocommit=False, autoflush=False, bind=db_engine)
    session = TestSession()
    yield session
    session.rollback()
    for table in reversed(Base.metadata.sorted_tables):
        session.execute(table.delete())
    session.commit()
    session.close()


@pytest.fixture(scope="function")
def client(db_session):
    from app.main import app
    from app.core.database import get_db
    from fastapi.testclient import TestClient

    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture(scope="function")
def admin_token(client, db_session):
    from app.models.user import User, UserRole
    from app.core.security import hash_password, create_access_token

    user = User(
        username="test_admin",
        email="admin@test.com",
        hashed_password=hash_password("testpass123"),
        full_name="Test Admin",
        role=UserRole.ADMIN,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    token = create_access_token({"sub": str(user.id), "role": user.role.value})
    return token, user


@pytest.fixture(scope="function")
def coordinator_token(client, db_session):
    from app.models.user import User, UserRole
    from app.core.security import hash_password, create_access_token

    user = User(
        username="test_coord",
        email="coord@test.com",
        hashed_password=hash_password("testpass123"),
        full_name="Test Coordinator",
        role=UserRole.COORDINATOR,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    token = create_access_token({"sub": str(user.id), "role": user.role.value})
    return token, user
