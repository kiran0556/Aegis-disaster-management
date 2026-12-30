"""
Impact scoring service.

Transparent, documented formula for scoring disaster zones.
All inputs and weights are stored so the calculation can be
explained during project evaluation.

IMPACT SCORE formula (0–100):
  impact = (
      w_severity   * normalized_severity      +   # how bad is the disaster
      w_damage     * (damage_pct / 100)       +   # structural damage
      w_population * population_exposure_norm +   # people at risk
      w_flood      * flood_depth_norm             # flood depth (floods only)
  ) * 100

VULNERABILITY SCORE (0–100):
  vulnerability = (
      children_ratio * 0.35    +
      elderly_ratio  * 0.35    +
      medically_dep_ratio * 0.30
  ) * 100

Zone classification:
  impact_score >= 75  → CRITICAL
  impact_score >= 50  → HIGH
  impact_score >= 25  → MEDIUM
  else               → LOW
"""
from app.models.zone import ZonePriority

# Weight configuration — clearly documented for evaluation
IMPACT_WEIGHTS = {
    "severity": 0.35,
    "damage": 0.35,
    "population": 0.20,
    "flood_depth": 0.10,
}

# Normalisation reference values
SEVERITY_MAX = 10.0
POPULATION_DENSITY_REF = 5000.0  # people/sqkm — high density reference
FLOOD_DEPTH_REF = 3.0             # meters — severe flood reference


def compute_vulnerability_score(
    population: int,
    children_count: int,
    elderly_count: int,
    medically_dependent_count: int,
) -> float:
    """
    Returns vulnerability score 0–100.

    Groups at higher medical/evacuation risk receive higher weighting.
    """
    if population <= 0:
        return 0.0

    children_ratio = min(children_count / population, 1.0)
    elderly_ratio = min(elderly_count / population, 1.0)
    medical_ratio = min(medically_dependent_count / population, 1.0)

    score = (
        children_ratio * 0.35
        + elderly_ratio * 0.35
        + medical_ratio * 0.30
    ) * 100.0

    return round(min(score, 100.0), 2)


def compute_impact_score(
    disaster_severity: float,
    damage_pct: float,
    population_density: float,
    flood_depth_m: float = 0.0,
) -> float:
    """
    Returns impact score 0–100 using the documented weighted formula.

    Parameters
    ----------
    disaster_severity : 1.0–10.0 (from disaster record)
    damage_pct        : 0–100 (percentage of buildings damaged)
    population_density: people per square kilometre
    flood_depth_m     : flood depth in metres (0 for non-flood events)
    """
    sev_norm = min(disaster_severity / SEVERITY_MAX, 1.0)
    dam_norm = min(damage_pct / 100.0, 1.0)
    pop_norm = min(population_density / POPULATION_DENSITY_REF, 1.0)
    flood_norm = min(flood_depth_m / FLOOD_DEPTH_REF, 1.0)

    score = (
        IMPACT_WEIGHTS["severity"]   * sev_norm
        + IMPACT_WEIGHTS["damage"]   * dam_norm
        + IMPACT_WEIGHTS["population"] * pop_norm
        + IMPACT_WEIGHTS["flood_depth"] * flood_norm
    ) * 100.0

    return round(min(score, 100.0), 2)


def classify_zone(impact_score: float) -> ZonePriority:
    """Map impact score to a priority classification."""
    if impact_score >= 75:
        return ZonePriority.CRITICAL
    elif impact_score >= 50:
        return ZonePriority.HIGH
    elif impact_score >= 25:
        return ZonePriority.MEDIUM
    else:
        return ZonePriority.LOW
