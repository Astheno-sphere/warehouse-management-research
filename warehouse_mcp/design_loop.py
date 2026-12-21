"""Closed design loop: diagnose, search, verify, report.

Builds on warehouse_mcp.solvers (single-lever levers + gate). The loop:
gate -> diagnose (sensitivity matrix, axiomatic coupling, TRIZ
contradictions, BOM cost proxy, production view) -> bounded coordinate
search with the gate in the loop -> Pareto filter -> improved spec JSON
with a change trace. Rule-based and deterministic. "Sentient" here means
self-observation and feedback, not consciousness. Every number is a
design-study estimate, not certification.
"""
from __future__ import annotations

import json
import math
import re

from warehouse_mcp.solvers import LEVERS
from warehouse_mcp.spec import RobotSpec, gate

# --- tunable levers: payload is a requirement, never tuned ---------------
REL_BOUNDS = {"mass_kg": (0.80, 1.30), "battery_kwh": (0.5, 1.8)}
# friction_coeff is a material assumption, not a free lever: left out on purpose.
ABS_BOUNDS = {
    "reach_m": (0.05, 1.2),
    "max_speed_mps": (0.3, 1.5),
    "gripper.clamp_force_n": (300.0, 6000.0),
    "gripper.cup_diameter_m": (0.02, 0.3),
    "mast.section_depth_m": (0.08, 0.4),
    "mast.wall_m": (0.003, 0.02),
    "mast.lift_speed_mps": (0.05, 1.0),
    "drive_motors": (1, 6),
}
INT_PATHS = {"drive_motors"}
FIXED_PATHS = {"payload_kg"}

GOALS = {
    "balanced": {"cost": 0.30, "mass": 0.10, "runtime": 0.15, "throughput": 0.20, "margin": 0.25},
    "cost": {"cost": 0.55, "mass": 0.15, "runtime": 0.10, "throughput": 0.05, "margin": 0.15},
    "throughput": {"cost": 0.10, "mass": 0.05, "runtime": 0.15, "throughput": 0.55, "margin": 0.15},
    "runtime": {"cost": 0.10, "mass": 0.05, "runtime": 0.55, "throughput": 0.15, "margin": 0.15},
    "safety": {"cost": 0.10, "mass": 0.05, "runtime": 0.10, "throughput": 0.10, "margin": 0.65},
    "mass": {"cost": 0.15, "mass": 0.55, "runtime": 0.10, "throughput": 0.10, "margin": 0.10},
}

# functional requirements (FR) mapped to the gate check that measures them.
# sign +1: higher metric is better; -1: lower metric is better.
FRS = [
    ("FR1_hold", "clamp_hold_sf", +1),
    ("FR2_vacuum", "vacuum_assist_sf", +1),
    ("FR3_stability", "tip_over_factor", +1),
    ("FR4_stiffness", "mast_deflection_mm", -1),
    ("FR5_strength", "mast_bending_stress_mpa", -1),
    ("FR6_endurance", "battery_runtime_h", +1),
    ("FR7_mobility", "torque_per_motor_nm", -1),
    ("FR8_safety_stop", "stopping_distance_m", -1),
    ("FR9_cycle", "picks_per_hour_est", +1),
]

# TRIZ hints for the contradictions the sensitivity matrix finds.
TRIZ_HINTS = {
    "mass_kg": "counterweight vs energy: ballast low and inboard; segmentation of ballast",
    "reach_m": "reach vs stability: limit reach at height, add stabiliser; preliminary anti-action",
    "max_speed_mps": "speed vs stopping distance: zone speed control; feedback",
    "battery_kwh": "runtime vs cost/mass: battery swap, right-size pack; segmentation",
    "gripper.clamp_force_n": "grip force vs crush/actuator load: force feedback, compliant pads; flexible shells",
    "gripper.friction_coeff": "friction vs wear: replaceable high-friction pads; segmentation",
    "gripper.cup_diameter_m": "cup area vs case face/vacuum flow: distributed small cups; segmentation",
    "mast.section_depth_m": "stiffness vs mass: hollow or composite section; composite materials",
    "mast.wall_m": "buckling vs mass: local stiffeners; reinforcement",
    "mast.lift_speed_mps": "cycle time vs peak power: peak shaving, regenerative drive; periodic action",
    "drive_motors": "traction vs mass/cost: split torque across wheels; segmentation",
}


def _clone(spec: RobotSpec) -> RobotSpec:
    return RobotSpec.from_json(spec.to_json())


def _get(spec: RobotSpec, path: str):
    cur = spec.__dict__
    for key in path.split("."):
        cur = cur[key]
    return cur


def _set(spec: RobotSpec, path: str, value) -> None:
    keys = path.split(".")
    cur = spec.__dict__
    for key in keys[:-1]:
        cur = cur[key]
    cur[keys[-1]] = value


def bounds(spec: RobotSpec) -> dict:
    """Tuning bounds per lever: absolute for hardware, relative for targets."""
    out = {}
    for path, (lo, hi) in ABS_BOUNDS.items():
        try:
            _get(spec, path)
        except (KeyError, TypeError):
            continue
        if path == "drive_motors" and "differential" in str(spec.drive.get("layout", "")).lower():
            lo = max(lo, 2)  # differential drive needs one motor per driven wheel
        out[path] = (lo, hi)
    for path, (f_lo, f_hi) in REL_BOUNDS.items():
        try:
            v0 = _get(spec, path)
        except (KeyError, TypeError):
            continue
        if isinstance(v0, (int, float)) and v0 > 0:
            out[path] = (round(v0 * f_lo, 6), round(v0 * f_hi, 6))
    return out


# --- cost proxy and margins ------------------------------------------------
def cost_model(spec: RobotSpec) -> dict:
    """Rough BOM proxy to give the loop a cost signal. Not a quote."""
    from generators.generate import parts  # lazy: generators imports spec only
    checks = gate(spec)["checks"]
    torque = checks.get("torque_per_motor_nm", {}).get("value", 0.0) or 0.0
    bom = {
        "structure": round(5.0 * spec.mass_kg),
        "battery": round(400.0 * spec.battery_kwh),
        "drive": round(spec.drive_motors * (60.0 + 2.0 * torque)),
        "gripper": round(spec.gripper["clamp_force_n"] * 0.04
                         + spec.gripper["vacuum_cups"] * 35.0
                         * (spec.gripper["cup_diameter_m"] / 0.08) ** 2 + 150.0),
        "sensing_controls": 900,
        "assembly": 12 * len(parts(spec)),
    }
    return {"currency": "USD", "estimate": int(round(sum(bom.values()))), "bom": bom,
            "note": "rough proxy (structure 5 USD/kg, battery 400 USD/kWh, assembly 12 USD/part); not a quote"}


_LIMIT = re.compile(r"^\s*(>=|<=|<|>)\s*([0-9.]+)")


def _ratio(check: dict):
    match = _LIMIT.match(str(check.get("limit", "")))
    value = check.get("value")
    if not match or not isinstance(value, (int, float)):
        return None
    limit = float(match.group(2))
    if limit == 0 or value <= 0:
        return None
    return value / limit if match.group(1) in (">=", ">") else limit / value


def _ratios(checks: dict) -> dict:
    rows = {}
    for name, check in checks.items():
        ratio = _ratio(check)
        if ratio is not None:
            rows[name] = round(ratio, 3)
    return rows


def margins(spec: RobotSpec) -> dict:
    """Normalised headroom on every numeric-pass check; 1.0 is the limit."""
    report = gate(spec)
    rows = _ratios(report["checks"])
    worst = min(rows.values()) if rows else None
    return {"gate_pass": report["pass"], "worst_margin": worst, "ratios": rows}


# --- diagnosis: sensitivity, axiomatic coupling, TRIZ contradictions -------
def sensitivity_matrix(spec: RobotSpec, delta: float = 0.1) -> dict:
    """Effect of +delta on each lever on each FR. Positive = FR improves."""
    base = gate(spec)["checks"]
    matrix = {}
    for path in sorted(set(LEVERS) - FIXED_PATHS):
        try:
            v0 = _get(spec, path)
        except (KeyError, TypeError):
            continue
        if not isinstance(v0, (int, float)) or isinstance(v0, bool) or v0 == 0:
            continue
        trial = _clone(spec)
        _set(trial, path, v0 * (1 + delta))
        after = gate(trial)["checks"]
        effects = {}
        for _, metric, sign in FRS:
            before_v = base.get(metric, {}).get("value")
            after_v = after.get(metric, {}).get("value")
            if not before_v or after_v is None:
                continue
            rel = ((after_v - before_v) / abs(before_v)) / delta
            effect = sign * rel
            if abs(effect) >= 0.05:
                effects[metric] = round(effect, 3)
        if effects:
            matrix[path] = effects
    return matrix


def coupling_analysis(spec: RobotSpec) -> dict:
    """Axiomatic design view: which design parameter drives which FR."""
    matrix = sensitivity_matrix(spec)
    rows = []
    independent = measured = 0
    for fr, metric, _ in FRS:
        contributors = sorted(((p, e[metric]) for p, e in matrix.items() if metric in e),
                              key=lambda item: -abs(item[1]))
        if not contributors:
            continue
        measured += 1
        dom_path, dom_effect = contributors[0]
        second = abs(contributors[1][1]) if len(contributors) > 1 else 0.0
        is_independent = abs(dom_effect) >= 0.2 and second < 0.5 * abs(dom_effect)
        independent += 1 if is_independent else 0
        rows.append({"fr": fr, "metric": metric, "dominant_dp": dom_path,
                     "effect": dom_effect, "other_dps": [p for p, _ in contributors[1:]],
                     "independent": is_independent})
    contradictions = []
    for path, effects in matrix.items():
        improves = [fr for fr, metric, _ in FRS if effects.get(metric, 0) >= 0.1]
        worsens = [fr for fr, metric, _ in FRS if effects.get(metric, 0) <= -0.1]
        if improves and worsens:
            contradictions.append({
                "dp": path, "improves": improves, "worsens": worsens,
                "triz": TRIZ_HINTS.get(path, "find the physical contradiction; separate in time or space")})
    return {
        "independence_ratio": round(independent / measured, 3) if measured else None,
        "ideal": "axiomatic design: each FR driven by one DP (ratio 1.0)",
        "functional_requirements": rows,
        "contradictions": contradictions,
        "matrix": matrix,
        "lever_theory": {p: LEVERS[p][0] for p in matrix},
    }


def production_analysis(spec: RobotSpec, demand_per_hour: float = 0.0) -> dict:
    """Production theory view of the same checks: cycle, bottleneck, takt, WIP."""
    checks = gate(spec)["checks"]
    capacity = checks["picks_per_hour_est"]["value"]
    cycle_s = 3600.0 / capacity
    lift_speed = spec.mast["lift_speed_mps"]
    legs = {"travel_s": 6.0 / spec.max_speed_mps,
            "lift_up_down_s": 2 * spec.lift_height_m / lift_speed,
            "grip_place_s": 4.0}
    bottleneck = max(legs, key=legs.get)
    out = {
        "cycle_model_s": {k: round(v, 2) for k, v in legs.items()},
        "cycle_s": round(cycle_s, 2),
        "capacity_per_hour": capacity,
        "bottleneck": bottleneck,
        "bottleneck_share": round(legs[bottleneck] / cycle_s, 2),
        "oee_note": "assumed 0.90 availability x 0.95 performance x 0.99 quality = 0.846; adjust per site",
        "capacity_oee_per_hour": round(capacity * 0.846, 1),
    }
    if demand_per_hour and demand_per_hour > 0:
        takt_s = 3600.0 / demand_per_hour
        out.update({
            "demand_per_hour": demand_per_hour,
            "takt_s": round(takt_s, 2),
            "takt_vs_cycle": "pass" if takt_s >= cycle_s else "fail: demand above nominal capacity",
            "robots_needed_at_oee": math.ceil(demand_per_hour / (capacity * 0.846)),
            "little_law_wip": round(demand_per_hour * cycle_s / 3600.0, 2),
            "little_law_note": "WIP = throughput x cycle time (Little 1961); units in process at the cell",
        })
    return out


# --- objective and closed improvement loop ---------------------------------
def _metrics(spec: RobotSpec) -> dict:
    report = gate(spec)
    checks = report["checks"]
    ratios = _ratios(checks)
    worst = min(ratios.values()) if ratios else 1.0
    return {
        "gate_pass": report["pass"],
        "failing": [k for k, c in checks.items() if not c["pass"]],
        "cost_usd": cost_model(spec)["estimate"],
        "mass_kg": spec.mass_kg,
        "runtime_h": checks["battery_runtime_h"]["value"],
        "throughput_per_hour": checks["picks_per_hour_est"]["value"],
        "worst_margin": worst,
    }


SHIFT_H = 8.0  # runtime above one shift is not rewarded: no point buying battery for it


def _loss(metrics: dict, base: dict, goal: str) -> float:
    w = GOALS[goal]
    margin_norm = min(metrics["worst_margin"] / max(base["worst_margin"], 0.5), 1.3)
    runtime_norm = (min(metrics["runtime_h"], SHIFT_H)
                    / max(min(base["runtime_h"], SHIFT_H), 0.1))
    objective = (w["cost"] * metrics["cost_usd"] / base["cost_usd"]
                 + w["mass"] * metrics["mass_kg"] / base["mass_kg"]
                 - w["runtime"] * runtime_norm
                 - w["throughput"] * metrics["throughput_per_hour"] / base["throughput_per_hour"]
                 - w["margin"] * margin_norm)
    return round(100.0 * len(metrics["failing"]) + objective, 6)


def _candidate_values(path: str, v0, lo, hi, fracs) -> list:
    if path in INT_PATHS:
        return [v for v in (int(round(v0)) - 1, int(round(v0)) + 1) if lo <= v <= hi]
    values = set()
    for f in fracs:
        for v in (v0 * (1 + f), v0 * (1 - f)):
            v = round(min(max(v, lo), hi), 6)
            if v != v0:
                values.add(v)
    return sorted(values)


def improve_design(spec: RobotSpec, goal: str = "balanced", max_steps: int = 25) -> dict:
    """Run the closed loop: evaluate, diagnose, move, re-gate, repeat."""
    if goal not in GOALS:
        raise ValueError(f"unknown goal {goal}; choose from {sorted(GOALS)}")
    base = _metrics(spec)
    current = _clone(spec)
    cur_m, cur_loss = dict(base), _loss(base, base, goal)
    box = bounds(current)
    trace = []
    fracs = (0.2, 0.08, 0.03)
    for _ in range(max_steps):
        best = None
        for path, (lo, hi) in box.items():
            v0 = _get(current, path)
            for value in _candidate_values(path, v0, lo, hi, fracs):
                trial = _clone(current)
                _set(trial, path, value)
                tm = _metrics(trial)
                tl = _loss(tm, base, goal)
                if tl < cur_loss - 1e-9 and (best is None or tl < best[0]):
                    best = (tl, path, v0, value, tm, trial)
        if best is None:
            break
        tl, path, v0, value, tm, trial = best
        trace.append({
            "step": len(trace) + 1, "lever": path, "from": v0, "to": value,
            "theory": LEVERS.get(path, ([], ""))[0],
            "gate_pass_after": tm["gate_pass"], "failing_after": tm["failing"],
            "cost_usd_after": tm["cost_usd"], "throughput_after": tm["throughput_per_hour"],
            "loss_before": round(cur_loss, 4), "loss_after": round(tl, 4),
        })
        current, cur_m, cur_loss = trial, tm, tl
    diagnosis = coupling_analysis(spec)
    return {
        "spec": spec.name, "goal": goal, "steps": len(trace),
        "initial": base, "improved": cur_m,
        "improved_spec": json.loads(current.to_json()),
        "changes": trace,
        "pareto": [{k: v for k, v in row.items() if k != "spec"}
                   for row in pareto_front(current)["front"]],
        "diagnosis": {
            "independence_ratio": diagnosis["independence_ratio"],
            "contradictions": diagnosis["contradictions"],
        },
        "notes": [
            "Rule-based and deterministic; no AI or certification claim.",
            "mass_kg moves are lightweighting targets to verify with CAD mass properties.",
            "Gate formulas are design-study estimates; confirm in Rhino/SolidWorks and FEA before metal.",
            "The loop accepts only moves that lower the weighted loss; a failing gate costs +100 per check.",
        ],
    }


def pareto_front(spec: RobotSpec) -> dict:
    """Gate-passing one-lever variants: min cost USD vs max throughput/hour."""
    candidates = [("base", _clone(spec))]
    for path, (lo, hi) in bounds(spec).items():
        v0 = _get(spec, path)
        values = [v for v in _candidate_values(path, v0, lo, hi, (0.25, 0.1)) if v != v0]
        for value in values:
            trial = _clone(spec)
            _set(trial, path, value)
            candidates.append((f"{path} {v0} -> {value}", trial))
    rows = []
    for label, trial in candidates:
        m = _metrics(trial)
        if not m["gate_pass"]:
            continue
        rows.append({"label": label, "cost_usd": m["cost_usd"], "mass_kg": m["mass_kg"],
                     "throughput_per_hour": m["throughput_per_hour"],
                     "worst_margin": m["worst_margin"], "spec": json.loads(trial.to_json())})
    front = []
    for row in rows:
        dominated = any(
            o["cost_usd"] <= row["cost_usd"] and o["throughput_per_hour"] >= row["throughput_per_hour"]
            and (o["cost_usd"] < row["cost_usd"] or o["throughput_per_hour"] > row["throughput_per_hour"])
            for o in rows)
        if not dominated:
            front.append(row)
    front.sort(key=lambda r: (r["cost_usd"], -r["throughput_per_hour"]))
    return {"objective": "min cost USD, max throughput per hour; gate-passing one-lever variants only",
            "candidates_evaluated": len(candidates), "passing": len(rows),
            "front": front[:8],
            "note": "single-lever variants; combine moves with improve_design and verify in CAD/FEA"}


def analyze_design(spec: RobotSpec, demand_per_hour: float = 0.0) -> dict:
    """Full diagnosis used by the loop and the MCP tool."""
    report = gate(spec)
    return {
        "spec": spec.name, "gate_pass": report["pass"],
        "failing_now": [k for k, c in report["checks"].items() if not c["pass"]],
        "margins": margins(spec),
        "cost": cost_model(spec),
        "production": production_analysis(spec, demand_per_hour),
        "coupling": coupling_analysis(spec),
        "goals": sorted(GOALS),
        "loop": "gate -> diagnose -> bounded move -> re-gate -> repeat -> pareto -> improved spec",
    }
