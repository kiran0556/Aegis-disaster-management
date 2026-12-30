"""
AI Disaster Analysis & Recommendation Engine.

Extends existing rule-based impact scoring (impact_scorer.py) with:
  - Location & population exposure analysis (nearby GIS Zones + citizen estimates)
  - Depot proximity analysis (Haversine distance to active Depots)
  - Keyword risk extraction & duplicate report detection
  - Multi-item inventory allocation plan distributed across closest depots
  - Suitable Field Team ranking by distance, availability, specialization, and strength

All outputs are marked advisory until approved by an authorized Coordinator or Admin.
"""
from datetime import datetime, timedelta
from typing import List, Optional, Tuple
from sqlalchemy.orm import Session

from app.models.depot import Depot
from app.models.disaster import Disaster, DisasterStatus, DisasterType
from app.models.zone import Zone
from app.models.resource import Resource
from app.models.public_report import PublicDisasterReport, DisasterAnalysis, PublicReportStatus
from app.models.mission import FieldTeam, TeamAvailabilityStatus
from app.services.geo_utils import haversine_km
from app.services.impact_scorer import compute_impact_score


# Keyword risk boosts (zero-cost rule-based NLP)
RISK_KEYWORDS = {
    "trapped": (1.4, "People reported trapped — urgent extrication required"),
    "collapse": (1.5, "Structural collapse hazard reported"),
    "submerged": (1.3, "Submerged area / water-rescue conditions"),
    "drowning": (1.5, "Immediate drowning hazard"),
    "fire": (1.2, "Active fire / thermal spread risk"),
    "explosion": (1.6, "Secondary explosion / blast hazard"),
    "chemical": (1.6, "Potential hazardous material / chemical exposure"),
    "gas": (1.4, "Gas leak / toxic inhalation hazard"),
    "bleeding": (1.2, "Trauma / severe bleeding reported"),
    "unconscious": (1.3, "Unconscious casualties reported"),
    "hospital": (1.0, "Critical medical infrastructure nearby or affected"),
    "bridge": (0.8, "Access route / bridge disruption possible"),
    "children": (0.9, "Vulnerable children in affected area"),
    "elderly": (0.9, "Vulnerable elderly individuals in affected area"),
}

URBAN_HINTS = {
    "city": 2.2, "market": 2.0, "station": 2.0, "hospital": 2.0,
    "school": 1.8, "apartment": 1.8, "bridge": 1.4, "highway": 1.5,
    "town": 1.5, "village": 1.0,
}

TEAM_SPECIALIZATION_PREF = {
    DisasterType.FLOOD: "FLOOD_AND_LANDSLIDE",
    DisasterType.LANDSLIDE: "FLOOD_AND_LANDSLIDE",
    DisasterType.CYCLONE: "FLOOD_AND_LANDSLIDE",
    DisasterType.EARTHQUAKE: "URBAN_SAR_AND_COLLAPSE",
    DisasterType.BUILDING_COLLAPSE: "URBAN_SAR_AND_COLLAPSE",
    DisasterType.FIRE: "FIRE_AND_INDUSTRIAL",
    DisasterType.INDUSTRIAL_ACCIDENT: "FIRE_AND_INDUSTRIAL",
    DisasterType.ROAD_ACCIDENT: "MEDICAL_AND_TRAUMA",
    DisasterType.OTHER: "MEDICAL_AND_TRAUMA",
}

# Category demand formulas covering all 6 inventory types per disaster type:
# (resource_type, label, base_qty, per_person_exposed, per_injured)
RESOURCE_RULES = {
    DisasterType.FLOOD: [
        ("FOOD", "Food & Dry Rations", 25, 2.0, 0.0),
        ("WATER", "Drinking Water & Purification", 30, 2.5, 0.5),
        ("MEDICAL", "Medical & Waterborne Kits", 5, 0.25, 1.5),
        ("SHELTER", "Tarpaulins & Shelter Kits", 10, 0.4, 0.0),
        ("VEHICLE", "Rescue Boats & 4WD Vehicles", 2, 0.03, 0.05),
        ("PERSONNEL", "Rescue & Relief Personnel", 8, 0.15, 0.4),
    ],
    DisasterType.EARTHQUAKE: [
        ("FOOD", "Ready-to-Eat Rations", 30, 2.0, 0.0),
        ("WATER", "Drinking Water", 35, 2.5, 0.5),
        ("MEDICAL", "Trauma & Medical Kits", 8, 0.3, 2.0),
        ("SHELTER", "Emergency Shelter Kits", 15, 0.5, 0.0),
        ("VEHICLE", "Heavy Rescue / 4WD Vehicles", 2, 0.02, 0.05),
        ("PERSONNEL", "SAR & Medical Personnel", 10, 0.2, 0.5),
    ],
    DisasterType.FIRE: [
        ("FOOD", "Emergency Food Rations", 15, 1.0, 0.0),
        ("WATER", "Drinking & Cooling Water", 25, 1.5, 0.5),
        ("MEDICAL", "Burn & Trauma Medical Kits", 6, 0.3, 2.0),
        ("SHELTER", "Temporary Evacuation Shelter", 8, 0.35, 0.0),
        ("VEHICLE", "Fire & Rescue Vehicles", 2, 0.02, 0.05),
        ("PERSONNEL", "Fire & Trauma Personnel", 10, 0.15, 0.5),
    ],
    DisasterType.LANDSLIDE: [
        ("FOOD", "Mountain & Dry Rations", 25, 2.0, 0.0),
        ("WATER", "Drinking Water", 25, 2.0, 0.5),
        ("MEDICAL", "Trauma & First-Aid Kits", 6, 0.3, 1.8),
        ("SHELTER", "Tarpaulins & Slope Shelters", 12, 0.45, 0.0),
        ("VEHICLE", "4WD Rescue Vehicles", 2, 0.03, 0.05),
        ("PERSONNEL", "Mountain & NDRF Rescue Team", 10, 0.2, 0.5),
    ],
    DisasterType.CYCLONE: [
        ("FOOD", "Dry Rations & Food Packets", 35, 2.5, 0.0),
        ("WATER", "Purification Tablets & Water", 40, 3.0, 0.5),
        ("MEDICAL", "Medical Kits", 8, 0.25, 1.5),
        ("SHELTER", "Storm Shelter Tarpaulins", 20, 0.6, 0.0),
        ("VEHICLE", "Rescue Boats & Trucks", 3, 0.03, 0.05),
        ("PERSONNEL", "Cyclone Relief Personnel", 12, 0.18, 0.4),
    ],
    DisasterType.BUILDING_COLLAPSE: [
        ("FOOD", "Responder & Survivor Rations", 15, 1.0, 0.0),
        ("WATER", "Drinking Water", 20, 1.5, 0.5),
        ("MEDICAL", "Trauma Medical Kits", 8, 0.35, 2.0),
        ("SHELTER", "Temporary Shelter Kits", 8, 0.35, 0.0),
        ("VEHICLE", "Heavy SAR Vehicles", 2, 0.03, 0.05),
        ("PERSONNEL", "Urban SAR & Medical Squad", 12, 0.25, 0.6),
    ],
    DisasterType.ROAD_ACCIDENT: [
        ("FOOD", "Emergency Food Packs", 5, 0.5, 0.0),
        ("WATER", "Drinking Water", 10, 1.0, 0.5),
        ("MEDICAL", "Trauma & First-Aid Kits", 5, 0.35, 2.0),
        ("SHELTER", "Emergency Triage Tarpaulins", 2, 0.1, 0.0),
        ("VEHICLE", "Rescue & Ambulance Vehicles", 2, 0.04, 0.1),
        ("PERSONNEL", "Trauma & Extraction Crew", 6, 0.15, 0.5),
    ],
    DisasterType.INDUSTRIAL_ACCIDENT: [
        ("FOOD", "Emergency Rations", 15, 1.0, 0.0),
        ("WATER", "Decontamination & Drinking Water", 30, 2.0, 1.0),
        ("MEDICAL", "Hazmat & Trauma Medical Kits", 8, 0.35, 2.0),
        ("SHELTER", "Evacuation Shelter Kits", 10, 0.4, 0.0),
        ("VEHICLE", "Hazmat & Rescue Vehicles", 2, 0.03, 0.05),
        ("PERSONNEL", "Hazmat & NDRF Personnel", 12, 0.2, 0.5),
    ],
    DisasterType.OTHER: [
        ("FOOD", "Food Packets", 20, 1.5, 0.0),
        ("WATER", "Drinking Water", 20, 1.5, 0.5),
        ("MEDICAL", "Medical Kits", 5, 0.25, 1.5),
        ("SHELTER", "Shelter Tarpaulins", 6, 0.3, 0.0),
        ("VEHICLE", "Rescue Vehicles", 1, 0.02, 0.04),
        ("PERSONNEL", "Relief Personnel", 6, 0.12, 0.3),
    ],
}


def _jaccard_similarity(text_a: str, text_b: str) -> float:
    tokens_a = {w.strip(".,!?;:\"'()") for w in text_a.lower().split() if len(w) > 3}
    tokens_b = {w.strip(".,!?;:\"'()") for w in text_b.lower().split() if len(w) > 3}
    if not tokens_a or not tokens_b:
        return 0.0
    return len(tokens_a & tokens_b) / len(tokens_a | tokens_b)


def detect_potential_duplicates(db: Session, report: PublicDisasterReport) -> List[dict]:
    """Identify recent reports nearby of the same type or with similar descriptions."""
    cutoff = (report.created_at or datetime.utcnow()) - timedelta(hours=48)
    candidates = (
        db.query(PublicDisasterReport)
        .filter(
            PublicDisasterReport.id != report.id,
            PublicDisasterReport.created_at >= cutoff,
            PublicDisasterReport.status.notin_(
                [PublicReportStatus.REJECTED, PublicReportStatus.DUPLICATE]
            ),
        )
        .all()
    )
    matches = []
    for cand in candidates:
        dist_km = haversine_km(report.latitude, report.longitude, cand.latitude, cand.longitude)
        sim = _jaccard_similarity(report.description, cand.description)
        same_type = cand.disaster_type == report.disaster_type
        if (same_type and dist_km <= 20.0) or (dist_km <= 5.0 and sim >= 0.25) or sim >= 0.55:
            matches.append(
                {
                    "id": cand.id,
                    "report_id": cand.report_id,
                    "disaster_type": cand.disaster_type.value,
                    "distance_km": round(dist_km, 2),
                    "text_similarity": round(sim, 2),
                    "status": cand.status.value,
                    "created_at": cand.created_at.isoformat() if cand.created_at else None,
                }
            )
    matches.sort(key=lambda m: (m["distance_km"], -m["text_similarity"]))
    return matches[:5]


def rank_field_teams(db: Session, report: PublicDisasterReport) -> List[Tuple[FieldTeam, float, float]]:
    """
    Score and rank FieldTeams for a report based on availability, distance,
    specialization match, and strength.
    """
    preferred_spec = TEAM_SPECIALIZATION_PREF.get(report.disaster_type, "MEDICAL_AND_TRAUMA")
    teams = db.query(FieldTeam).all()
    ranked = []
    for team in teams:
        if team.current_latitude is not None and team.current_longitude is not None:
            dist_km = haversine_km(
                report.latitude, report.longitude,
                team.current_latitude, team.current_longitude,
            )
        else:
            dist_km = 250.0

        avail_score = 40.0 if team.availability_status == TeamAvailabilityStatus.AVAILABLE else 5.0
        spec_score = 25.0 if team.specialization == preferred_spec else 10.0
        dist_score = max(0.0, 25.0 * (1.0 - min(dist_km, 200.0) / 200.0))
        strength_score = min(10.0, (team.team_strength or 4) * 0.8)

        suitability = round(avail_score + spec_score + dist_score + strength_score, 1)
        ranked.append((team, round(dist_km, 2), suitability))

    ranked.sort(key=lambda item: (-item[2], item[1]))
    return ranked


def _distribute_category_demand(
    candidates: List[Tuple[Resource, Optional[Depot], float]],
    total_needed: int,
    rtype: str,
    label: str,
    exposed_pop: int,
) -> List[dict]:
    """
    Distribute category resource demand across ALL matching inventory items,
    prioritizing items stored at the closest depots to the disaster site.
    """
    if not candidates:
        return [
            {
                "resource_id": None,
                "resource_type": rtype,
                "name": label,
                "unit": "units",
                "depot_name": None,
                "depot_distance_km": None,
                "recommended_quantity": total_needed,
                "available_quantity": 0.0,
                "shortfall": total_needed,
                "allocation_reason": f"No stock in inventory (estimated for {exposed_pop} exposed)",
            }
        ]

    # Weight candidates inversely by depot distance so closer depots supply primary stock
    # while still allocating reserve support across available depots/items.
    weights = []
    for res, _, dist_km in candidates:
        prox_weight = 1.0 / (1.0 + dist_km / 60.0)
        stock_factor = 1.0 if res.available_quantity > 0 else 0.0
        weights.append(prox_weight * stock_factor)

    total_w = sum(weights)
    results = []
    remaining = total_needed

    for idx, (res, depot, dist_km) in enumerate(candidates):
        avail = res.available_quantity
        if avail <= 0 or total_w <= 0:
            rec_qty = 0
        elif idx == len(candidates) - 1:
            rec_qty = min(int(avail), max(1, remaining)) if remaining > 0 else 0
        else:
            share = round(total_needed * (weights[idx] / total_w))
            rec_qty = min(int(avail), max(1, share)) if remaining > 0 else 0

        # Ensure every available matching item gets an appropriate share if demand exists
        remaining = max(0, remaining - rec_qty)
        results.append(
            {
                "resource_id": res.id,
                "resource_type": rtype,
                "name": res.name,
                "unit": res.unit,
                "depot_name": depot.name if depot else "Unassigned Depot",
                "depot_distance_km": round(dist_km, 1) if depot else None,
                "recommended_quantity": rec_qty,
                "available_quantity": round(avail, 1),
                "shortfall": max(0, round(rec_qty - avail, 1)),
                "allocation_reason": (
                    f"{depot.name} ({dist_km:.1f} km away) · scaled for ~{exposed_pop} exposed"
                    if depot
                    else f"Scaled for ~{exposed_pop} exposed"
                ),
            }
        )

    return results


def analyze_public_report(db: Session, report: PublicDisasterReport) -> DisasterAnalysis:
    """
    Run deterministic rule-based + location/population AI analysis on a citizen report.
    Stores / updates DisasterAnalysis and updates report.priority_score & analysis_status.
    """
    desc_lower = (report.description or "").lower()
    addr_lower = (report.address or "").lower()
    combined_text = f"{desc_lower} {addr_lower}"
    risk_factors: List[str] = []
    keyword_boost = 0.0

    for kw, (boost, explanation) in RISK_KEYWORDS.items():
        if kw in desc_lower:
            keyword_boost += boost
            risk_factors.append(explanation)

    affected = report.affected_people or 0
    injured = report.injured_people or 0
    if injured > 0:
        risk_factors.append(f"{injured} injured individual(s) reported — medical triage needed")
    if affected >= 50:
        risk_factors.append(f"High crowd/population exposure ({affected} affected)")

    # 1. Location & GIS Zone population analysis
    all_zones = db.query(Zone).all()
    nearby_zone_pops = []
    nearby_zone_densities = []
    closest_zone_impact = 0.0
    closest_zone_vuln = 0.0
    nearby_zone_count = 0

    for z in all_zones:
        d = haversine_km(report.latitude, report.longitude, z.centroid_lat, z.centroid_lon)
        if d <= 50.0:
            nearby_zone_count += 1
            if z.population:
                nearby_zone_pops.append(z.population)
            if z.population_density:
                nearby_zone_densities.append(z.population_density)
            closest_zone_impact = max(closest_zone_impact, z.impact_score or 0.0)
            closest_zone_vuln = max(closest_zone_vuln, z.vulnerability_score or 0.0)

    avg_zone_pop = sum(nearby_zone_pops) / len(nearby_zone_pops) if nearby_zone_pops else 0.0
    avg_zone_density = sum(nearby_zone_densities) / len(nearby_zone_densities) if nearby_zone_densities else 0.0

    urban_multiplier = 1.0
    for hint, mult in URBAN_HINTS.items():
        if hint in combined_text:
            urban_multiplier = max(urban_multiplier, mult)

    active_disasters = db.query(Disaster).filter(Disaster.status != DisasterStatus.RESOLVED).all()
    nearby_disasters = []
    for dis in active_disasters:
        d = haversine_km(report.latitude, report.longitude, dis.latitude, dis.longitude)
        if d <= max(dis.affected_radius_km, 75.0):
            nearby_disasters.append({"id": dis.id, "name": dis.name, "distance_km": round(d, 2), "severity": dis.severity})

    # Suggested severity (1.0 - 10.0)
    casualty_boost = min(2.0, injured * 0.15 + affected * 0.02)
    suggested_severity = round(
        min(10.0, max(1.0, report.reported_severity * 0.75 + min(2.5, keyword_boost * 0.5) + casualty_boost)),
        1,
    )

    # Estimate local exposed population from GIS zones, citizen count, and area cues
    if avg_zone_pop > 0:
        zone_based_exposure = int(round(avg_zone_pop * (0.04 + 0.03 * (suggested_severity / 10.0))))
        estimated_exposed_pop = max(affected, min(5000, zone_based_exposure))
        population_basis = f"Derived from {nearby_zone_count} nearby GIS zone(s) (avg pop {int(avg_zone_pop):,})"
    elif affected > 0:
        estimated_exposed_pop = affected
        population_basis = f"Citizen reported ({affected} affected)"
    else:
        estimated_exposed_pop = int(round(12 * suggested_severity * urban_multiplier))
        population_basis = f"Estimated from severity {suggested_severity}/10 and local area density cues"

    vuln_ratio = (closest_zone_vuln / 100.0) if closest_zone_vuln > 0 else 0.35
    estimated_vulnerable_pop = max(injured, int(round(estimated_exposed_pop * vuln_ratio)))

    # Reuse existing impact_scorer logic for priority score
    est_damage_pct = min(100.0, suggested_severity * 8.5 + (15.0 if "collapse" in desc_lower else 0.0))
    est_pop_density = max(avg_zone_density, estimated_exposed_pop * 35.0, 300.0)
    est_flood_depth = 2.0 if report.disaster_type == DisasterType.FLOOD else 0.0
    base_impact = compute_impact_score(suggested_severity, est_damage_pct, est_pop_density, est_flood_depth)

    injury_bonus = min(15.0, injured * 1.2)
    zone_context_bonus = min(10.0, closest_zone_vuln * 0.1)
    priority_score = round(min(100.0, base_impact * 0.8 + injury_bonus + zone_context_bonus), 1)

    # 2. Depot proximity analysis
    depots = db.query(Depot).filter(Depot.is_active == True).all()
    depot_by_id = {d.id: d for d in depots}
    depot_distances = {
        d.id: haversine_km(report.latitude, report.longitude, d.latitude, d.longitude)
        for d in depots
    }
    nearest_depots = sorted(
        [
            {
                "id": d.id,
                "name": d.name,
                "depot_type": d.depot_type.value,
                "distance_km": round(depot_distances[d.id], 1),
            }
            for d in depots
        ],
        key=lambda x: x["distance_km"],
    )[:3]

    # 3. Full multi-item resource allocation plan across closest depots
    rules = RESOURCE_RULES.get(report.disaster_type, RESOURCE_RULES[DisasterType.OTHER])
    severity_scale = max(0.6, suggested_severity / 6.0)

    inventory = db.query(Resource).all()
    inv_by_type: dict[str, List[Tuple[Resource, Optional[Depot], float]]] = {}
    for res in inventory:
        depot = depot_by_id.get(res.depot_id)
        dist_km = depot_distances.get(res.depot_id, 500.0) if res.depot_id else 500.0
        inv_by_type.setdefault(res.resource_type.value, []).append((res, depot, dist_km))

    for rtype_list in inv_by_type.values():
        rtype_list.sort(key=lambda item: (item[2], -item[0].available_quantity))

    recommended_resources: List[dict] = []
    for rtype, label, base_qty, per_person, per_injured in rules:
        total_needed = max(
            1,
            round(
                base_qty * severity_scale
                + estimated_exposed_pop * per_person
                + injured * per_injured
            ),
        )
        items = _distribute_category_demand(
            inv_by_type.get(rtype, []),
            total_needed=total_needed,
            rtype=rtype,
            label=label,
            exposed_pop=estimated_exposed_pop,
        )
        recommended_resources.extend(items)

    recommended_personnel = max(
        4,
        min(60, round(4 + suggested_severity * 1.2 + injured * 0.5 + estimated_exposed_pop * 0.08)),
    )
    recommended_team_type = TEAM_SPECIALIZATION_PREF.get(report.disaster_type, "MEDICAL_AND_TRAUMA")
    duplicates = detect_potential_duplicates(db, report)
    if duplicates:
        risk_factors.append(f"{len(duplicates)} potential duplicate/nearby report(s) detected")

    if nearby_zone_count > 0:
        risk_factors.append(
            f"Overlaps {nearby_zone_count} monitored GIS zone(s) (max impact {closest_zone_impact:.1f})"
        )

    nearest_depot_note = (
        f"Nearest depot: {nearest_depots[0]['name']} ({nearest_depots[0]['distance_km']} km)."
        if nearest_depots
        else "No active depots registered."
    )
    reasoning = (
        f"Advisory assessment for {report.disaster_type.value}: estimated {estimated_exposed_pop:,} exposed "
        f"({estimated_vulnerable_pop:,} vulnerable) and {injured} injured ({population_basis}). "
        f"Suggested severity {suggested_severity}/10, priority {priority_score}/100. {nearest_depot_note} "
        f"Resources arranged across closest depots; requires Coordinator/Admin approval."
    )

    nearby_context = {
        "nearby_zone_count": nearby_zone_count,
        "max_nearby_zone_impact": round(closest_zone_impact, 1),
        "max_nearby_zone_vulnerability": round(closest_zone_vuln, 1),
        "nearby_active_disasters": nearby_disasters,
        "location_population": {
            "estimated_exposed_population": estimated_exposed_pop,
            "estimated_vulnerable_population": estimated_vulnerable_pop,
            "avg_zone_population_density": round(avg_zone_density, 1),
            "population_basis": population_basis,
        },
        "nearest_depots": nearest_depots,
    }

    existing = db.query(DisasterAnalysis).filter(DisasterAnalysis.report_id == report.id).first()
    if existing:
        existing.suggested_severity = suggested_severity
        existing.priority_score = priority_score
        existing.recommended_resources_json = recommended_resources
        existing.recommended_personnel = recommended_personnel
        existing.recommended_team_type = recommended_team_type
        existing.risk_factors_json = risk_factors
        existing.reasoning = reasoning
        existing.potential_duplicates_json = duplicates
        existing.nearby_context_json = nearby_context
        existing.is_advisory = True
        analysis = existing
    else:
        analysis = DisasterAnalysis(
            report_id=report.id,
            suggested_severity=suggested_severity,
            priority_score=priority_score,
            recommended_resources_json=recommended_resources,
            recommended_personnel=recommended_personnel,
            recommended_team_type=recommended_team_type,
            risk_factors_json=risk_factors,
            reasoning=reasoning,
            potential_duplicates_json=duplicates,
            nearby_context_json=nearby_context,
            is_advisory=True,
        )
        db.add(analysis)

    report.priority_score = priority_score
    report.analysis_status = "COMPLETED"
    db.flush()
    return analysis
