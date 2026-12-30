"""
Seed script — loads realistic demo data so the application works immediately
without any external APIs.

Run: python seed_data.py
"""
import os
import sys
import logging
from datetime import datetime

# Ensure the backend directory is in path
sys.path.insert(0, os.path.dirname(__file__))

from app.core.database import engine, SessionLocal, Base
from app.core.security import hash_password
from app.models.user import User, UserRole
from app.models.disaster import Disaster, DisasterType, DisasterStatus, DataSourceType
from app.models.depot import Depot, DepotType
from app.models.resource import Resource, ResourceType
from app.models.mission import FieldTeam, FieldTeamMember, TeamAvailabilityStatus
from app.services.zone_generator import generate_zones_for_disaster

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def create_tables():
    """Create all tables (enable PostGIS extension when running on PostgreSQL)."""
    if engine.dialect.name != "sqlite":
        from sqlalchemy import text
        with engine.connect() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
            conn.commit()
    Base.metadata.create_all(bind=engine)
    logger.info("Database tables created.")


def seed_users(db):
    if db.query(User).count() > 0:
        logger.info("Users already seeded — skipping.")
        return

    users = [
        User(
            username="admin",
            email="admin@disasterresponse.in",
            hashed_password=hash_password("admin123"),
            full_name="System Administrator",
            role=UserRole.ADMIN,
        ),
        User(
            username="coordinator",
            email="coordinator@disasterresponse.in",
            hashed_password=hash_password("coord123"),
            full_name="Disaster Coordinator",
            role=UserRole.COORDINATOR,
        ),
        User(
            username="field_team1",
            email="field1@disasterresponse.in",
            hashed_password=hash_password("field123"),
            full_name="Field Team Alpha",
            role=UserRole.FIELD,
        ),
        User(
            username="viewer",
            email="viewer@disasterresponse.in",
            hashed_password=hash_password("view123"),
            full_name="Operations Viewer",
            role=UserRole.VIEWER,
        ),
    ]
    db.add_all(users)
    db.commit()
    logger.info(f"Seeded {len(users)} users.")


def seed_depots(db):
    if db.query(Depot).count() > 0:
        logger.info("Depots already seeded — skipping.")
        return

    depots = [
        # Kerala / Wayanad area
        Depot(name="Kozhikode Relief Warehouse", depot_type=DepotType.WAREHOUSE,
              latitude=11.2588, longitude=75.7804,
              location="SRID=4326;POINT(75.7804 11.2588)",
              address="NH 66, Kozhikode, Kerala", capacity=5000,
              contact_name="Ramesh Kumar", contact_phone="+91-495-2720000"),
        Depot(name="Kozhikode District Hospital", depot_type=DepotType.HOSPITAL,
              latitude=11.2679, longitude=75.7719,
              location="SRID=4326;POINT(75.7719 11.2679)",
              address="Medical College Road, Kozhikode", capacity=800,
              contact_name="Dr. Priya Nair", contact_phone="+91-495-2355100"),
        Depot(name="Wayanad Shelter Camp A", depot_type=DepotType.SHELTER,
              latitude=11.6100, longitude=76.0820,
              location="SRID=4326;POINT(76.0820 11.6100)",
              address="Kalpetta, Wayanad, Kerala", capacity=2000),
        Depot(name="Wayanad Relief Camp", depot_type=DepotType.RELIEF_CAMP,
              latitude=11.5100, longitude=76.0500,
              location="SRID=4326;POINT(76.0500 11.5100)",
              address="Mananthavady, Wayanad", capacity=1500),

        # Chennai area
        Depot(name="Chennai Central Warehouse", depot_type=DepotType.WAREHOUSE,
              latitude=13.0827, longitude=80.2707,
              location="SRID=4326;POINT(80.2707 13.0827)",
              address="Chennai Central, Tamil Nadu", capacity=8000,
              contact_name="Vijay Anand", contact_phone="+91-44-28410000"),
        Depot(name="Rajiv Gandhi Government Hospital", depot_type=DepotType.HOSPITAL,
              latitude=13.1085, longitude=80.2847,
              location="SRID=4326;POINT(80.2847 13.1085)",
              address="Park Town, Chennai", capacity=1200,
              contact_name="Dr. Meenakshi", contact_phone="+91-44-25305000"),
        Depot(name="Chennai Shelter Ground", depot_type=DepotType.SHELTER,
              latitude=12.9510, longitude=80.1440,
              location="SRID=4326;POINT(80.1440 12.9510)",
              address="Tambaram, Chennai", capacity=3000),

        # Uttarakhand area
        Depot(name="Dehradun Emergency Depot", depot_type=DepotType.WAREHOUSE,
              latitude=30.3165, longitude=78.0322,
              location="SRID=4326;POINT(78.0322 30.3165)",
              address="Dehradun, Uttarakhand", capacity=3000,
              contact_name="Anil Sharma", contact_phone="+91-135-2710000"),
        Depot(name="AIIMS Rishikesh", depot_type=DepotType.HOSPITAL,
              latitude=30.1290, longitude=78.3210,
              location="SRID=4326;POINT(78.3210 30.1290)",
              address="Rishikesh, Uttarakhand", capacity=600),
    ]
    db.add_all(depots)
    db.commit()
    logger.info(f"Seeded {len(depots)} depots.")
    return depots


def seed_resources(db):
    if db.query(Resource).count() > 0:
        logger.info("Resources already seeded — skipping.")
        return

    depots = db.query(Depot).all()
    depot_map = {d.name: d.id for d in depots}

    resources = [
        # Kozhikode Warehouse
        Resource(depot_id=depot_map.get("Kozhikode Relief Warehouse"),
                 resource_type=ResourceType.FOOD, name="Food Packets (Ready-to-Eat)",
                 unit="packets", total_quantity=50000, available_quantity=45000, allocated_quantity=5000),
        Resource(depot_id=depot_map.get("Kozhikode Relief Warehouse"),
                 resource_type=ResourceType.WATER, name="Drinking Water (20L Cans)",
                 unit="cans", total_quantity=20000, available_quantity=18000, allocated_quantity=2000),
        Resource(depot_id=depot_map.get("Kozhikode Relief Warehouse"),
                 resource_type=ResourceType.MEDICAL, name="Basic Medical Kits",
                 unit="kits", total_quantity=5000, available_quantity=4200, allocated_quantity=800),
        Resource(depot_id=depot_map.get("Kozhikode Relief Warehouse"),
                 resource_type=ResourceType.VEHICLE, name="Relief Trucks",
                 unit="vehicles", total_quantity=20, available_quantity=15, allocated_quantity=5),
        Resource(depot_id=depot_map.get("Kozhikode Relief Warehouse"),
                 resource_type=ResourceType.PERSONNEL, name="Relief Workers",
                 unit="persons", total_quantity=200, available_quantity=150, allocated_quantity=50),

        # Wayanad Shelter
        Resource(depot_id=depot_map.get("Wayanad Shelter Camp A"),
                 resource_type=ResourceType.SHELTER, name="Tarpaulin Sheets",
                 unit="sheets", total_quantity=10000, available_quantity=8000, allocated_quantity=2000),
        Resource(depot_id=depot_map.get("Wayanad Shelter Camp A"),
                 resource_type=ResourceType.FOOD, name="Dry Rations (Family Pack)",
                 unit="packs", total_quantity=15000, available_quantity=12000, allocated_quantity=3000),

        # Chennai Warehouse
        Resource(depot_id=depot_map.get("Chennai Central Warehouse"),
                 resource_type=ResourceType.FOOD, name="Food Packets (Ready-to-Eat)",
                 unit="packets", total_quantity=80000, available_quantity=65000, allocated_quantity=15000),
        Resource(depot_id=depot_map.get("Chennai Central Warehouse"),
                 resource_type=ResourceType.WATER, name="Water Purification Tablets",
                 unit="strips", total_quantity=50000, available_quantity=40000, allocated_quantity=10000),
        Resource(depot_id=depot_map.get("Chennai Central Warehouse"),
                 resource_type=ResourceType.MEDICAL, name="Advanced Medical Kits",
                 unit="kits", total_quantity=8000, available_quantity=6500, allocated_quantity=1500),
        Resource(depot_id=depot_map.get("Chennai Central Warehouse"),
                 resource_type=ResourceType.VEHICLE, name="Rescue Boats",
                 unit="boats", total_quantity=50, available_quantity=35, allocated_quantity=15),

        # Dehradun
        Resource(depot_id=depot_map.get("Dehradun Emergency Depot"),
                 resource_type=ResourceType.FOOD, name="Mountain Rations",
                 unit="packs", total_quantity=20000, available_quantity=18000, allocated_quantity=2000),
        Resource(depot_id=depot_map.get("Dehradun Emergency Depot"),
                 resource_type=ResourceType.VEHICLE, name="4WD Rescue Vehicles",
                 unit="vehicles", total_quantity=15, available_quantity=10, allocated_quantity=5),
        Resource(depot_id=depot_map.get("Dehradun Emergency Depot"),
                 resource_type=ResourceType.PERSONNEL, name="NDRF Personnel",
                 unit="persons", total_quantity=300, available_quantity=250, allocated_quantity=50),
    ]

    for r in resources:
        r.update_status()
    db.add_all(resources)
    db.commit()
    logger.info(f"Seeded {len(resources)} resources.")


def seed_disasters(db):
    if db.query(Disaster).count() > 0:
        logger.info("Disasters already seeded — skipping.")
        return

    disasters_data = [
        {
            "name": "Wayanad Landslide 2024 [DEMO]",
            "disaster_type": DisasterType.LANDSLIDE,
            "severity": 8.5,
            "latitude": 11.6854,
            "longitude": 76.1320,
            "affected_radius_km": 35.0,
            "source": "NDMA Demo Dataset",
            "description": (
                "Catastrophic landslide in Mundakkai and Chooralmala villages, "
                "Wayanad district following record rainfall. Hundreds of houses buried. "
                "DEMO data — synthetic representation of real 2024 event."
            ),
            "status": DisasterStatus.ACTIVE,
            "data_source_type": DataSourceType.DEMO,
            "start_time": datetime(2024, 7, 30),
        },
        {
            "name": "Kerala Floods Simulation [DEMO]",
            "disaster_type": DisasterType.FLOOD,
            "severity": 8.0,
            "latitude": 9.9312,
            "longitude": 76.2673,
            "affected_radius_km": 100.0,
            "source": "NDMA Demo Dataset",
            "description": (
                "Simulated scenario based on Kerala Floods 2018 pattern. "
                "Used for training and evaluation. "
                "DEMO data — not a real current event."
            ),
            "status": DisasterStatus.MONITORING,
            "data_source_type": DataSourceType.DEMO,
            "start_time": datetime(2024, 8, 1),
        },
        {
            "name": "Uttarakhand Earthquake [DEMO]",
            "disaster_type": DisasterType.EARTHQUAKE,
            "severity": 6.2,
            "latitude": 30.3165,
            "longitude": 78.0322,
            "affected_radius_km": 60.0,
            "source": "USGS Demo Dataset",
            "description": (
                "M6.2 earthquake simulation for Uttarakhand region. "
                "DEMO data — synthetic data for evaluation."
            ),
            "status": DisasterStatus.ACTIVE,
            "data_source_type": DataSourceType.DEMO,
            "start_time": datetime(2024, 9, 1),
        },
        {
            "name": "Chennai Floods Scenario [DEMO]",
            "disaster_type": DisasterType.FLOOD,
            "severity": 7.5,
            "latitude": 13.0827,
            "longitude": 80.2707,
            "affected_radius_km": 75.0,
            "source": "NDMA Demo Dataset",
            "description": (
                "Scenario based on Chennai Floods 2015 historical pattern. "
                "DEMO data for project evaluation."
            ),
            "status": DisasterStatus.RESOLVED,
            "data_source_type": DataSourceType.DEMO,
            "start_time": datetime(2015, 11, 1),
            "end_time": datetime(2015, 12, 31),
        },
    ]

    created_disasters = []
    for d in disasters_data:
        lat, lon = d["latitude"], d["longitude"]
        disaster = Disaster(
            name=d["name"],
            disaster_type=d["disaster_type"],
            severity=d["severity"],
            latitude=lat,
            longitude=lon,
            location=f"SRID=4326;POINT({lon} {lat})",
            affected_radius_km=d["affected_radius_km"],
            source=d["source"],
            description=d["description"],
            status=d["status"],
            data_source_type=d["data_source_type"],
            start_time=d["start_time"],
            end_time=d.get("end_time"),
        )
        db.add(disaster)
        db.flush()  # get ID without committing
        created_disasters.append(disaster)

    db.commit()
    logger.info(f"Seeded {len(created_disasters)} disasters.")
    return created_disasters


def seed_field_teams(db):
    if db.query(FieldTeam).count() > 0:
        logger.info("Field teams already seeded — skipping.")
        return

    field_user = db.query(User).filter(User.username == "field_team1").first()
    teams = [
        FieldTeam(
            team_code="FT-ALPHA-01",
            team_name="Alpha Rapid Rescue Unit",
            leader_name="Capt. Arjun Menon",
            leader_user_id=field_user.id if field_user else None,
            contact_phone="+91-98450-11001",
            team_strength=12,
            specialization="FLOOD_AND_LANDSLIDE",
            vehicle_type="4WD Rescue Truck & Inflatable Boats",
            available_equipment_json=["Rescue Boats", "Medical Kits", "Life Jackets", "Hydraulic Cutters"],
            availability_status=TeamAvailabilityStatus.AVAILABLE,
            current_latitude=11.2588,
            current_longitude=75.7804,
            location_accuracy=12.0,
            last_location_update=datetime.utcnow(),
        ),
        FieldTeam(
            team_code="FT-BRAVO-02",
            team_name="Bravo Urban Search & Rescue",
            leader_name="Maj. Kavita Rao",
            contact_phone="+91-98450-11002",
            team_strength=10,
            specialization="URBAN_SAR_AND_COLLAPSE",
            vehicle_type="Heavy Rescue Tender",
            available_equipment_json=["Thermal Cameras", "Concrete Breakers", "Stretcher Rigs", "Oxygen Cylinders"],
            availability_status=TeamAvailabilityStatus.AVAILABLE,
            current_latitude=13.0827,
            current_longitude=80.2707,
            location_accuracy=15.0,
            last_location_update=datetime.utcnow(),
        ),
        FieldTeam(
            team_code="FT-CHARLIE-03",
            team_name="Charlie Medical Trauma Squad",
            leader_name="Dr. Vikram Desai",
            contact_phone="+91-98450-11003",
            team_strength=8,
            specialization="MEDICAL_AND_TRAUMA",
            vehicle_type="Advanced Life Support Ambulance",
            available_equipment_json=["ALS Stretchers", "Defibrillators", "Trauma Kits", "IV Fluids"],
            availability_status=TeamAvailabilityStatus.AVAILABLE,
            current_latitude=30.3165,
            current_longitude=78.0322,
            location_accuracy=10.0,
            last_location_update=datetime.utcnow(),
        ),
        FieldTeam(
            team_code="FT-DELTA-04",
            team_name="Delta Fire & Hazmat Response",
            leader_name="Cmdr. Suresh Nair",
            contact_phone="+91-98450-11004",
            team_strength=14,
            specialization="FIRE_AND_INDUSTRIAL",
            vehicle_type="Foam Fire Tender & Hazmat Van",
            available_equipment_json=["Foam Monitors", "SCBA Suits", "Gas Detectors", "Fire Hoses"],
            availability_status=TeamAvailabilityStatus.AVAILABLE,
            current_latitude=12.9716,
            current_longitude=77.5946,
            location_accuracy=14.0,
            last_location_update=datetime.utcnow(),
        ),
    ]
    db.add_all(teams)
    db.commit()
    if field_user:
        alpha = db.query(FieldTeam).filter(FieldTeam.team_code == "FT-ALPHA-01").first()
        if alpha and not db.query(FieldTeamMember).filter(FieldTeamMember.user_id == field_user.id).first():
            db.add(
                FieldTeamMember(
                    team_id=alpha.id,
                    user_id=field_user.id,
                    member_code=field_user.username,
                    full_name=field_user.full_name or "Capt. Arjun Menon",
                    role_in_team="Team Leader",
                    phone_number="+91-98450-11001",
                    is_active=True,
                )
            )
            db.commit()
    logger.info(f"Seeded {len(teams)} field teams.")


def seed_zones(db, disasters):
    """Generate zones for ACTIVE/MONITORING disasters."""
    for disaster in disasters:
        existing = db.query(__import__("app.models.zone", fromlist=["Zone"]).Zone).filter_by(disaster_id=disaster.id).count()
        if existing > 0:
            logger.info(f"Zones for disaster {disaster.id} already exist — skipping.")
            continue
        if disaster.status in (DisasterStatus.ACTIVE, DisasterStatus.MONITORING):
            zones = generate_zones_for_disaster(db, disaster)
            logger.info(f"Generated {len(zones)} zones for disaster '{disaster.name}'")


def main():
    logger.info("=" * 60)
    logger.info("AI Disaster Response — Seed Data Loader")
    logger.info("=" * 60)

    create_tables()

    db = SessionLocal()
    try:
        seed_users(db)
        seed_depots(db)
        seed_resources(db)
        seed_field_teams(db)
        disasters = seed_disasters(db)
        if disasters:
            seed_zones(db, disasters)
        logger.info("=" * 60)
        logger.info("Seed complete! Demo credentials:")
        logger.info("  admin       / admin123")
        logger.info("  coordinator / coord123")
        logger.info("  field_team1 / field123")
        logger.info("  viewer      / view123")
        logger.info("=" * 60)
    finally:
        db.close()


if __name__ == "__main__":
    main()
