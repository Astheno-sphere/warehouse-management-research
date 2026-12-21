"""Dynamic layer: sweep, sensitivity, Pareto and improvement suggestions.

The system observes its own gate, perturbs the spec, and proposes
ranked changes tagged with the design/production theory behind each.
Suggestions are computed from the same checks that gate CAD, never
free-text opinion. Sentient here means observability + self-check +
feedback loop, not a claim of consciousness.
"""
from __future__ import annotations
import copy, json
from warehouse_mcp.spec import RobotSpec, gate

# parameter path -> (theory tags, plain-language lever)
LEVERS = {
 "mass_kg": (["stability", "DFM"], "ballast / mass distribution"),
 "reach_m": (["axiomatic-design", "stability"], "reach envelope"),
 "payload_kg": (["QFD", "takt"], "rated payload"),
 "max_speed_mps": (["safety-ISO3691", "OEE"], "travel speed"),
 "battery_kwh": (["reliability", "OEE"], "battery capacity"),
 "gripper.clamp_force_n": (["FMEA", "poka-yoke"], "clamp force"),
 "gripper.friction_coeff": (["tribology", "DFM"], "pad material friction"),
 "gripper.cup_diameter_m": (["FMEA"], "vacuum cup diameter"),
 "mast.section_depth_m": (["stiffness", "DFM"], "mast section depth"),
 "mast.wall_m": (["DFM", "cost"], "mast wall thickness"),
 "mast.lift_speed_mps": (["takt", "OEE"], "lift speed"),
 "drive_motors": (["reliability", "TOC"], "drive motor count"),
}
def _get(spec, path):
    cur = spec.__dict__
    for k in path.split("."): cur = cur[k]
    return cur
def _set(spec, path, value):
    parts = path.split("."); cur = spec.__dict__
    for k in parts[:-1]: cur = cur[k]
    cur[parts[-1]] = value
def _clone(spec): return RobotSpec.from_json(spec.to_json())
def _score(report):
    """Margin score: sum of normalised headroom on passing checks, penalty on fails."""
    s = 0.0
    for name, c in report["checks"].items():
        s += 1.0 if c["pass"] else -3.0
    return s
def sweep(spec: RobotSpec, path: str, values: list) -> dict:
    rows = []
    for v in values:
        trial = _clone(spec); _set(trial, path, v)
        r = gate(trial)
        rows.append({"value": v, "pass": r["pass"],
                     "failing": [k for k, c in r["checks"].items() if not c["pass"]],
                     "checks": {k: c["value"] for k, c in r["checks"].items()}})
    return {"parameter": path, "theory": LEVERS.get(path, ([], ""))[0], "rows": rows}
def sensitivity(spec: RobotSpec, delta: float = 0.1) -> dict:
    base = gate(spec); out = {}
    for path in LEVERS:
        try: v0 = _get(spec, path)
        except Exception: continue
        if not isinstance(v0, (int, float)) or v0 == 0: continue
        trial = _clone(spec); _set(trial, path, v0 * (1 + delta))
        r = gate(trial)
        changed = {k: [base["checks"][k]["value"], r["checks"][k]["value"]]
                   for k in r["checks"] if r["checks"][k]["value"] != base["checks"][k]["value"]}
        out[path] = {"theory": LEVERS[path][0], "lever": LEVERS[path][1],
                     "plus_10pct_pass": r["pass"], "changed_checks": changed}
    return {"spec": spec.name, "base_pass": base["pass"], "sensitivity": out}
def suggest_improvements(spec: RobotSpec, goal: str = "balanced") -> dict:
    """Try single-lever moves, keep gate-passing ones, rank by goal."""
    base = gate(spec); cands = []
    moves = [(p, f) for p in LEVERS for f in (0.8, 0.9, 1.1, 1.25)]
    for path, factor in moves:
        v0 = _get(spec, path)
        if not isinstance(v0, (int, float)) or v0 == 0: continue
        trial = _clone(spec); _set(trial, path, round(v0 * factor, 6))
        r = gate(trial)
        if base["pass"] and not r["pass"]: continue
        gain = {}
        for k in ("picks_per_hour_est", "battery_runtime_h", "clamp_hold_sf", "tip_over_factor"):
            gain[k] = round(r["checks"][k]["value"] - base["checks"][k]["value"], 3)
        weight = {"throughput": gain["picks_per_hour_est"],
                  "runtime": gain["battery_runtime_h"] * 10,
                  "safety": gain["clamp_hold_sf"] * 5 + gain["tip_over_factor"] * 5,
                  "balanced": gain["picks_per_hour_est"] / 10 + gain["battery_runtime_h"] + gain["clamp_hold_sf"]}[goal]
        if weight <= 0 and base["pass"]: continue
        cands.append({"change": f"{path} {v0} -> {round(v0*factor,4)}",
                      "lever": LEVERS[path][1], "theory": LEVERS[path][0],
                      "gate_pass_after": r["pass"], "gain": gain,
                      "score": round(weight, 3),
                      "watch": [k for k, c in r["checks"].items() if not c["pass"]]})
    cands.sort(key=lambda c: -c["score"])
    return {"spec": spec.name, "goal": goal, "base_pass": base["pass"],
            "failing_now": [k for k, c in base["checks"].items() if not c["pass"]],
            "suggestions": cands[:8],
            "note": "Computed by re-running the gate on perturbed specs. Verify in CAD/FEA before metal."}
def system_health(spec: RobotSpec) -> dict:
    """Self-observation: what the system knows about itself right now."""
    r = gate(spec)
    margins = {k: c["value"] for k, c in r["checks"].items()}
    return {"spec": spec.name, "gate_pass": r["pass"], "checks": margins,
            "weakest": [k for k, c in r["checks"].items() if not c["pass"]] or
                       ["none failing; see sensitivity for thinnest margins"],
            "loop": "observe gate -> sweep levers -> suggest -> human picks -> regenerate CAD -> re-gate"}
