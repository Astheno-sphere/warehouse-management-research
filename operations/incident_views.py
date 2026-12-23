"""Reader depths for one incident: bundle, executive, reliability, methods."""
from __future__ import annotations

from typing import Any, Mapping

from contracts.events import digest

MISSING_DATA_POLICY = (
    "No measured production loss. Recovery time and takt are assumptions. "
    "An absent telemetry or screen window blocks release."
)


def _status_labels(incident: Mapping[str, Any], observations: list[Mapping[str, Any]],
                   screens: list[Mapping[str, Any]]) -> list[str]:
    labels: set[str] = set()
    for key in ("notes", "verifications", "approvals", "comments", "attachments",
                "repair_actions", "gates", "aliases"):
        for row in incident.get(key, []):
            label = row.get("evidence_status")
            if isinstance(label, str):
                labels.add(label)
    for row in list(screens) + list(observations):
        label = row.get("evidence_status")
        if isinstance(label, str):
            labels.add(label)
    snapshot = incident.get("config_snapshot") or {}
    if isinstance(snapshot.get("evidence_status"), str):
        labels.add(snapshot["evidence_status"])
    return sorted(labels)


def finalize_incident_product(incident: dict[str, Any],
                              observations: list[Mapping[str, Any]] | None = None) -> None:
    """Attach bundle, recurrence summary and the three reader depths."""
    for key in ("aliases", "comments", "attachments", "repair_actions", "recurrences"):
        incident.setdefault(key, [])
    incident.setdefault("config_snapshot", None)
    closed = [h for h in incident["history"] if h.get("to") == "closed"]
    incident["closed_at"] = closed[-1]["at"] if closed else None
    incident["recurrence_count"] = len(incident["recurrences"])
    window = incident.get("evidence_window") or {}
    observations = list(observations or [])
    screens = list(incident.get("screens", []))
    labels = _status_labels(incident, observations, screens)
    counts = {
        "window_events": len(window.get("event_ids", [])),
        "comments": len(incident["comments"]),
        "attachments": len(incident["attachments"]),
        "repair_actions": len(incident["repair_actions"]),
        "verifications": len(incident["verifications"]),
        "approvals": len(incident["approvals"]),
        "recurrences": incident["recurrence_count"],
    }
    bundle = {
        "incident_id": incident["incident_id"], "fracas_id": incident["fracas_id"],
        "failure_mode": incident["failure_mode"], "state": incident["state"],
        "aliases": [a["alias_id"] for a in incident["aliases"]],
        "config_snapshot": incident["config_snapshot"],
        "evidence_window": window, "counts": counts,
        "evidence_status_labels": labels,
        "source": "replay evidence only; no browser storage",
    }
    bundle["bundle_digest"] = digest(bundle)
    incident["evidence_bundle"] = bundle

    assumptions = incident.get("assumptions", [])
    lost = 0.0
    lost_basis: list[str] = []
    for assumption in assumptions:
        if assumption.get("name") != "lost_picks_estimate":
            continue
        downtime = assumption.get("downtime_min")
        rate = assumption.get("picks_per_min")
        if isinstance(downtime, bool) or isinstance(rate, bool):
            continue
        if not isinstance(downtime, (int, float)) or not isinstance(rate, (int, float)):
            continue
        if downtime < 0 or rate < 0:
            continue
        lost += downtime * rate
        if isinstance(assumption.get("basis"), str) and assumption["basis"]:
            lost_basis.append(assumption["basis"])
    blockers = list(incident["release"]["blockers"])
    executive = {
        "audience": "Executive", "maturity": "REPLAY",
        "state": incident["state"],
        "asset_id": incident["asset_id"],
        "headline": f"{incident['failure_mode']} on {incident['asset_id']}",
        "unit_released": incident["state"] in ("released", "monitoring", "closed"),
        "decision_required": bool(blockers),
        "open_blockers": blockers,
        "business_exposure": {
            "value": round(lost, 2), "unit": "picks", "status": "ASSUMED",
            "basis": lost_basis,
            "note": "Assumed recovery time and takt; not a measured production loss.",
        },
        "next_evidence": list(incident.get("required_validation", [])),
        "recurrence_count": incident["recurrence_count"],
        "release_allowed": incident["release"]["allowed"],
    }
    reliability = {
        "audience": "Reliability", "maturity": "REPLAY",
        "incident_id": incident["incident_id"], "fracas_id": incident["fracas_id"],
        "failure_mode": incident["failure_mode"],
        "asset_id": incident["asset_id"], "configuration_id": incident["configuration_id"],
        "config_snapshot": incident["config_snapshot"],
        "state": incident["state"],
        "history": incident["history"],
        "screens": screens,
        "gates": [{"gate_id": g["gate_id"], "pass": g["pass"], "sf": g["sf"],
                   "at": g["at"], "after_opened": g["after_opened"],
                   "consistent": g["consistent"], "claimed_pass": g["claimed_pass"],
                   "evidence_status": g["evidence_status"]}
                  for g in incident["gates"]],
        "notes": incident["notes"], "comments": incident["comments"],
        "attachments": incident["attachments"],
        "repair_actions": incident["repair_actions"],
        "verifications": incident["verifications"], "approvals": incident["approvals"],
        "aliases": incident["aliases"], "recurrences": incident["recurrences"],
        "recurrence_count": incident["recurrence_count"],
        "opened_at": incident["opened_at"], "released_at": incident["released_at"],
        "closed_at": incident["closed_at"],
        "evidence_window": window, "release": incident["release"],
        "evidence_bundle_digest": bundle["bundle_digest"],
    }
    methods = {
        "audience": "Methods", "maturity": "REPLAY",
        "equation": incident["equation"],
        "screens": [{"event_id": s["event_id"], "at": s["at"], "sf": s["sf"],
                     "limit": s["limit"], "pass": s["pass"], "inputs": s["inputs"],
                     "consistent": s["consistent"],
                     "evidence_status": s["evidence_status"]} for s in screens],
        "assumptions": assumptions,
        "required_validation": list(incident.get("required_validation", [])),
        "telemetry_window": [{"event_id": o["event_id"],
                              "occurred_at": o["occurred_at"],
                              "source": o["source"],
                              "evidence_status": o["evidence_status"],
                              "measurements": o["measurements"]}
                             for o in observations],
        "missing_data_policy": MISSING_DATA_POLICY,
        "evidence_status_labels": labels,
    }
    incident["views"] = {"executive": executive, "reliability": reliability,
                         "methods": methods}
