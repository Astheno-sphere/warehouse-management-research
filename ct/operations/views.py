"""Final projection assembly: gate view, evidence window, release, KPIs."""
from __future__ import annotations

import math
from typing import Any, Mapping

from contracts.events import EVIDENCE_STATUS, digest
from operations.alarms import evaluate_alarms
from operations.incident_views import finalize_incident_product
from operations.incidents import gate_passes, release_blockers, screened_sf
from operations.maps import finalize_maps, new_map_state
from operations.missions import finalize_missions, new_mission_state
from operations.registry import (
    ACTIVE_INCIDENT_STATES, GATE_PASS_LIMIT, GRAVITY,
)

GATE_EQUATION = "SF_grip = 2 * mu * clamp_force / (mass * g)"


def _gate_view(gate: Mapping[str, Any] | None) -> dict[str, Any] | None:
    if not gate:
        return None
    return {
        "gate_id": gate["gate_id"], "pass": gate["pass"], "sf": gate["sf"],
        "limit": GATE_PASS_LIMIT, "inputs": gate["inputs"],
        "equation": gate["equation"], "at": gate["at"],
        "after_opened": gate["after_opened"],
        "evidence_status": gate["evidence_status"],
        "consistent": gate["consistent"],
        "claimed_pass": gate["claimed_pass"],
    }


def projection_stats(stats: Any) -> dict[str, Any]:
    """Batch-count metadata is excluded so batch size cannot change the digest."""
    if not isinstance(stats, Mapping):
        return {}
    keep = ("lines", "accepted", "duplicates", "rejected", "gaps", "truncated")
    return {key: stats[key] for key in keep if key in stats}


def finalize_projection(replay_result: Mapping[str, Any], *, assets, modes, observations,
                        orders, missions, incidents, screens, event_index,
                        evidence_counts, violations, mission_state=None,
                        map_state=None) -> dict[str, Any]:
    # Post-pass: attach gate, screens, evidence window, release state.
    for incident in incidents.values():
        gate = incident["gates"][-1] if incident["gates"] else None
        incident["gate"] = _gate_view(gate)
        window_end = incident["released_at"]
        evidence_rows = [
            row for row in event_index
            if row["asset_id"] == incident["asset_id"]
            and row["event_type"] in ("telemetry.observed",
                                      "screen.calculated", "gate.evaluated")
            and (window_end is None or row["occurred_at"] <= window_end)
        ]
        matched_screens = [
            s for s in screens.get(incident["asset_id"], [])
            if window_end is None or s["at"] <= window_end
        ]
        incident["screens"] = matched_screens
        if matched_screens:
            incident["equation"] = matched_screens[0]["equation"]
        window_ids: list[str] = []
        for row in event_index:
            if row["incident_id"] == incident["incident_id"]:
                if row["event_id"] not in window_ids:
                    window_ids.append(row["event_id"])
                continue
            if row in evidence_rows:
                window_ids.append(row["event_id"])
        for row in incident["history"]:
            if row["event_id"] not in window_ids:
                window_ids.append(row["event_id"])
        starts = [row["occurred_at"] for row in evidence_rows]
        window_start = min(starts + [incident["opened_at"]])
        causal_ids = [
            row["event_id"] for row in event_index
            if row["asset_id"] == incident["asset_id"]
            and row.get("correlation_id") == incident["correlation_id"]
            and row["occurred_at"] < window_start
            and row["event_id"] not in window_ids
        ]
        incident["evidence_window"] = {
            "from": window_start,
            "to": incident["released_at"],
            "event_ids": window_ids,
            "causal_event_ids": causal_ids,
        }
        evidence_count = sum(
            1 for row in evidence_rows
            if row["event_type"] in ("telemetry.observed", "screen.calculated"))
        incident["evidence_window"]["evidence_count"] = evidence_count
        blockers = release_blockers(
            incident, incident["gates"][-1] if incident["gates"] else None,
            incident["notes"], incident["verifications"], incident["approvals"],
            evidence_count=evidence_count)
        incident["release"] = {
            "allowed": not blockers,
            "blockers": blockers,
            "containment_closed": incident["state"] in ("released", "monitoring", "closed"),
            "fracas_monitoring": incident["state"] in ("monitoring", "closed"),
        }
        finalize_incident_product(
            incident, [o for o in observations.get(incident["asset_id"], [])
                       if window_end is None or o["occurred_at"] <= window_end])

    # Asset availability: a paused mission or an active incident blocks dispatch.
    for asset_id, asset in assets.items():
        paused = [m["mission_id"] for m in missions.values()
                  if m["asset_id"] == asset_id and m["state"] == "paused"]
        active_inc = [i["incident_id"] for i in incidents.values()
                      if i["asset_id"] == asset_id
                      and i["state"] in ACTIVE_INCIDENT_STATES]
        reasons: list[str] = []
        if paused:
            reasons.append("mission paused: " + ", ".join(sorted(paused)))
        if active_inc:
            reasons.append("active incident: " + ", ".join(sorted(active_inc)))
        asset["available"] = not reasons
        asset["unavailable_reasons"] = reasons
        asset["active_incidents"] = sorted(active_inc)
        asset["missions"] = sorted(m["mission_id"] for m in missions.values()
                                   if m["asset_id"] == asset_id)

    alarms, notifications = evaluate_alarms(
        observations=observations, screens=screens, modes=modes,
        incidents=incidents, event_index=event_index)
    last_at = max((row["occurred_at"] for row in event_index), default=None)
    mission_summary = finalize_missions(
        missions, mission_state or new_mission_state(), last_at, event_index)
    completed_work = mission_summary["completed_work"]
    map_summary = finalize_maps(map_state or new_map_state(), assets)
    traffic = map_summary["traffic"]

    # KPIs. Lost picks are an assumption, never a measured production loss.
    lost_picks = 0.0
    lost_basis: list[str] = []
    for incident in incidents.values():
        for assumption in incident["assumptions"]:
            if assumption.get("name") != "lost_picks_estimate":
                continue
            downtime = assumption.get("downtime_min")
            rate = assumption.get("picks_per_min")
            if (isinstance(downtime, bool) or isinstance(rate, bool)
                    or not isinstance(downtime, (int, float))
                    or not isinstance(rate, (int, float))):
                continue
            if downtime < 0 or rate < 0:
                continue
            lost_picks += downtime * rate
            if isinstance(assumption.get("basis"), str) and assumption["basis"]:
                lost_basis.append(assumption["basis"])
    kpis = {
        "maturity": "REPLAY",
        "incidents_total": len(incidents),
        "open_incidents": sum(1 for i in incidents.values()
                              if i["state"] not in ("closed",)),
        "units_unavailable": sum(1 for a in assets.values() if not a["available"]),
        "engineer_notes": sum(len(i["notes"]) for i in incidents.values()),
        "alarms_total": len(alarms),
        "alarms_active": sum(1 for a in alarms if a["state"] == "active"),
        "notifications_total": len(notifications),
        "missions_completed": len(completed_work),
        "orders_completed": mission_summary["orders_completed"],
        "maps_total": len(map_summary["maps"]),
        "zones_total": len(map_summary["zones"]),
        "poses_quarantined": len(map_summary["quarantined_poses"]),
        "congested_zones": len(traffic["congested_zones"]),
        "maintenance_zones": len(traffic["maintenance_zones"]),
        "lost_picks_estimate": {
            "value": round(lost_picks, 2), "unit": "picks",
            "status": "ASSUMED",
            "basis": lost_basis,
            "note": "Assumed recovery time and takt from the fixture; "
                    "not a measured production loss.",
        },
        "evidence_counts": {label: evidence_counts.get(label, 0)
                            for label in sorted(EVIDENCE_STATUS)},
    }

    projection: dict[str, Any] = {
        "maturity": replay_result.get("maturity", "REPLAY"),
        "schema_version": replay_result.get("schema_version"),
        "adapter": replay_result.get("adapter"),
        "replay_digest": replay_result.get("replay_digest"),
        "ledger_head": (replay_result.get("ledger") or {}).get("head"),
        "stats": projection_stats(replay_result.get("stats")),
        "assets": assets,
        "orders": orders,
        "missions": missions,
        "incidents": incidents,
        "modes": modes,
        "observations": observations,
        "alarms": alarms,
        "notifications": notifications,
        "queues": mission_summary["queues"],
        "dispatches": mission_summary["dispatches"],
        "workflows": mission_summary["workflows"],
        "completed_work": completed_work,
        "maps": map_summary["maps"],
        "areas": map_summary["areas"],
        "zones": map_summary["zones"],
        "poses": map_summary["poses"],
        "quarantined_poses": map_summary["quarantined_poses"],
        "traffic": traffic,
        "kpis": kpis,
        "gaps": list(replay_result.get("gaps", [])),
        "violations": violations,
    }
    projection["projection_digest"] = digest(projection)
    return projection


def _finite(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if not math.isfinite(value):
        return None
    return float(value)


def _inputs(payload: Mapping[str, Any]) -> dict[str, float] | None:
    inputs = payload.get("inputs")
    if not isinstance(inputs, Mapping):
        return None
    friction = _finite(inputs.get("friction_coeff"))
    clamp = _finite(inputs.get("clamp_force_n"))
    payload_kg = _finite(inputs.get("payload_kg"))
    g = _finite(inputs.get("g", GRAVITY))
    if friction is None or clamp is None or payload_kg is None or g is None:
        return None
    if friction < 0 or friction > 2 or clamp <= 0 or payload_kg <= 0 or g <= 0:
        return None
    return {"friction_coeff": friction, "clamp_force_n": clamp,
            "payload_kg": payload_kg, "g": g}


def _event_parts(event):
    return (event["event_id"], event["occurred_at"], event.get("context", {}),
            event.get("payload") or {})


def apply_screen(event, asset, screens, violate):
    eid, at, context, payload = _event_parts(event)
    inputs = _inputs(payload)
    if inputs is None:
        violate(event, "screen.calculated needs bounded numeric inputs "
                       "(friction_coeff, clamp_force_n, payload_kg)")
        return
    measured = [m for m in event["measurements"]
                if m["signal"] == "grip_safety_factor"]
    if not measured:
        violate(event, "screen.calculated needs a grip_safety_factor measurement")
        return
    reported = float(measured[0]["value"])
    recomputed = screened_sf(inputs["friction_coeff"], inputs["clamp_force_n"],
                             inputs["payload_kg"], inputs["g"])
    if abs(reported - recomputed) > 0.005:
        violate(event, f"reported screen SF {reported} contradicts inputs "
                       f"(recomputed {recomputed})")
        return
    screens.setdefault(asset["asset_id"], []).append({
        "event_id": eid, "at": at,
        "equation": payload.get("equation") or GATE_EQUATION,
        "inputs": inputs, "sf": recomputed, "limit": GATE_PASS_LIMIT,
        "pass": gate_passes(recomputed), "consistent": True,
        "quality": measured[0]["quality"],
        "evidence_status": event["evidence_status"],
        "incident_id": context.get("incident_id"),
    })


def apply_gate(event, incident, violate):
    eid, at, context, payload = _event_parts(event)
    if event["asset"]["id"] != incident["asset_id"]:
        violate(event, "gate.evaluated asset does not match the incident asset")
        return
    inputs = _inputs(payload)
    if inputs is None:
        violate(event, "gate.evaluated needs bounded numeric inputs "
                       "(friction_coeff, clamp_force_n, payload_kg)")
        return
    recomputed = screened_sf(inputs["friction_coeff"], inputs["clamp_force_n"],
                             inputs["payload_kg"], inputs["g"])
    actual_pass = gate_passes(recomputed)
    claimed = payload.get("pass")
    consistent = True
    if isinstance(claimed, bool) and claimed != actual_pass:
        consistent = False
        violate(event, "gate pass claim contradicts the recomputed grip "
                       "screen; gate recorded as FAIL (fail closed)")
    incident["gates"].append({
        "gate_id": payload.get("gate_id") or eid,
        "pass": actual_pass,
        "sf": recomputed, "inputs": inputs,
        "equation": payload.get("equation") or GATE_EQUATION,
        "at": at, "event_id": eid,
        "after_opened": at >= incident["opened_at"],
        "claimed_pass": claimed if isinstance(claimed, bool) else None,
        "consistent": consistent,
        "evidence_status": event["evidence_status"],
    })
