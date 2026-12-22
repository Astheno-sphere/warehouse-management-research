"""Feedback-to-production loop (FRACAS-lite).

Field failure events -> classify -> aggregate -> propose gated fix.
Deterministic rules; AI proposes, gate disposes, human approves ECN.
Grab is patented: events describe failure modes, never its geometry.
"""
from collections import Counter

MODES = {
 "case_drop": ("gripper", ["gripper.clamp_force_n","gripper.friction_coeff"], ["FMEA","poka-yoke","tribology"]),
 "case_crush": ("gripper", ["gripper.clamp_force_n"], ["FMEA","TRIZ"]),
 "vacuum_loss": ("gripper", ["gripper.cup_diameter_m"], ["FMEA","SPC"]),
 "mast_flex": ("mast", ["mast.section_depth_m","mast.wall_m"], ["stiffness","tolerance"]),
 "lift_stall": ("mast", ["mast.lift_speed_mps"], ["reliability","OEE"]),
 "wheel_slip": ("drive", ["mass_kg","max_speed_mps"], ["tribology","lean"]),
 "battery_short": ("base", ["battery_kwh"], ["reliability","OEE","SMED"]),
 "scanner_false_stop": ("sensing", ["safety.speed_near_people_mps"], ["safety-ISO3691","poka-yoke"]),
 "tip_near_miss": ("base", ["reach_m","mass_kg"], ["axiomatic-design","stability"]),
 "throughput_miss": ("system", ["mast.lift_speed_mps","max_speed_mps"], ["takt","TOC","OEE"]),
 "pneumatic_pressure_loss": ("gripper", ["gripper.clamp_force_n"], ["FMEA","reliability"]),
 "hydraulic_leak": ("mast", ["mast.lift_speed_mps"], ["FMEA","reliability","SPC"]),
 "motor_overheat": ("drive", ["drive_motors","max_speed_mps"], ["reliability","OEE"]),
 "motor_torque_saturation": ("drive", ["drive_motors","mass_kg"], ["reliability","TOC"]),
 "overweight_case": ("gripper", ["payload_kg","gripper.clamp_force_n"], ["QFD","poka-yoke"]),
 "mast_stress_high": ("mast", ["mast.section_depth_m","mast.wall_m"], ["stiffness","FMEA"]),
 "mast_strain_drift": ("mast", ["mast.section_depth_m"], ["tolerance","SPC"]),
 "frame_fatigue_crack": ("base", ["mass_kg","mast.wall_m"], ["reliability","FMEA"]),
 "bearing_wear": ("drive", ["drive_motors"], ["reliability","SPC"]),
 "encoder_drift": ("sensing", ["safety.speed_near_people_mps"], ["tolerance","poka-yoke"]),
}


def ingest(event):
    mode = event.get("failure_mode")
    if mode not in MODES:
        return {"accepted": False, "reason": f"unknown failure_mode {mode!r}, route to human triage"}
    sub, levers, theory = MODES[mode]
    return {"accepted": True, "subsystem": sub, "levers": levers, "theory": theory,
            "severity": event.get("severity", 3), "asset_id": event.get("asset_id"),
            "spec_version": event.get("spec_version"), "mode": mode}

def aggregate(events):
    ok = [ingest(e) for e in events]
    ok = [e for e in ok if e["accepted"]]
    counts = Counter(e["mode"] for e in ok)
    weighted = Counter()
    for e in ok: weighted[e["mode"]] += e["severity"]
    total = sum(weighted.values()) or 1
    pareto, run = [], 0
    for mode, w in weighted.most_common():
        run += w
        pareto.append({"mode": mode, "events": counts[mode], "severity_weight": w,
                       "cumulative_share": round(run/total, 3),
                       "subsystem": MODES[mode][0], "levers": MODES[mode][1],
                       "theory": MODES[mode][2]})
    return {"events_in": len(events), "accepted": len(ok), "pareto": pareto}

def ecn_draft(events, spec_name):
    agg = aggregate(events)
    top = agg["pareto"][:3]
    lines = [f"# ECN draft: {spec_name}", "",
             "Status: DRAFT. Human engineering approval required before release.",
             f"Evidence: {agg['accepted']} accepted field events.", ""]
    for t in top:
        lines.append(f"- {t['mode']} ({t['events']} events, subsystem {t['subsystem']}): "
                     f"investigate levers {', '.join(t['levers'])}; theory {', '.join(t['theory'])}")
    lines += ["", "Next: run suggest_improvements / design loop on named levers,",
              "regenerate CAD (Rhino/STEP/SolidWorks/ANSYS), re-gate,",
              "validate on test rig, then fleet rollout by serial number."]
    return "\n".join(lines)
