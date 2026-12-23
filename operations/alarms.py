"""Sustained alarm rules and a deterministic notification outbox (replay only).

Alarm definitions are code (config-as-code style): signal, operator, threshold,
``sustained_for_sec``, severity, modes and notify roles. A rule fires only when
the condition holds continuously for the full hold time, which kills flapping.
No network delivery exists: notifications are outbox records only
(``delivered: false``) and never claim a channel was contacted.
"""
from __future__ import annotations

from datetime import datetime
from typing import Any, Mapping

from contracts.events import digest

ALARM_DEFINITIONS = (
    {
        "rule_id": "pad_friction_low",
        "signal": "pad_friction_coeff",
        "operator": "lt",
        "threshold": 0.2,
        "sustained_for_sec": 10,
        "severity": "WARNING",
        "modes": ("autonomous-pick", "queue"),
        "notify_roles": ("shift-lead",),
    },
    {
        "rule_id": "grip_sf_below_limit",
        "signal": "grip_safety_factor",
        "operator": "lt",
        "threshold": 1.5,
        "sustained_for_sec": 5,
        "severity": "ERROR",
        "modes": ("autonomous-pick",),
        "notify_roles": ("shift-lead", "reliability-engineer"),
    },
)

_RULES_BY_SIGNAL: dict[str, list[dict[str, Any]]] = {}
for _rule in ALARM_DEFINITIONS:
    _RULES_BY_SIGNAL.setdefault(_rule["signal"], []).append(_rule)

OUTBOX_CHANNEL = "in_app_outbox"


def _time(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _condition(value: float, rule: Mapping[str, Any]) -> bool:
    if rule["operator"] == "lt":
        return value < rule["threshold"]
    return value > rule["threshold"]


def _mode_at(mode_rows: list[Mapping[str, Any]], at: str) -> str | None:
    mode = None
    for row in mode_rows:
        if row.get("at", "") <= at:
            mode = row.get("mode")
    return mode


def _notification(*, kind: str, at: str, subject_id: str, severity: str,
                  roles: tuple[str, ...] | list[str], event_id: str,
                  evidence_status: str, incident_id: str | None = None,
                  alarm_id: str | None = None, asset_id: str | None = None) -> dict[str, Any]:
    key = {"kind": kind, "subject_id": subject_id, "at": at, "event_id": event_id}
    body: dict[str, Any] = {
        "notification_id": "ntf-" + digest(key)[:12],
        "kind": kind, "subject_id": subject_id,
        "incident_id": incident_id, "alarm_id": alarm_id, "asset_id": asset_id,
        "created_at": at, "severity": severity, "roles": sorted(set(roles)),
        "channels": [OUTBOX_CHANNEL],
        "delivered": False, "delivery_mode": "outbox_only",
        "evidence_status": evidence_status, "maturity": "REPLAY",
    }
    body["dedupe_key"] = digest(key)[:16]
    return body


def evaluate_alarms(*, observations: Mapping[str, list[Mapping[str, Any]]],
                    screens: Mapping[str, list[Mapping[str, Any]]],
                    modes: Mapping[str, list[Mapping[str, Any]]],
                    incidents: Mapping[str, Mapping[str, Any]],
                    event_index: list[Mapping[str, Any]]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Evaluate sustained alarm rules over the accepted replay stream."""
    status_of = {row["event_id"]: row.get("evidence_status") for row in event_index}
    samples: list[dict[str, Any]] = []
    for asset_id in sorted(screens):
        for row in screens.get(asset_id, []):
            samples.append({
                "at": row["at"], "event_id": row["event_id"], "asset_id": asset_id,
                "signal": "grip_safety_factor", "value": float(row["sf"]),
                "mode": _mode_at(modes.get(asset_id, []), row["at"]),
                "evidence_status": row.get("evidence_status", "CALCULATED"),
            })
    for asset_id in sorted(observations):
        for row in observations.get(asset_id, []):
            mode = row.get("context", {}).get("mode") \
                or _mode_at(modes.get(asset_id, []), row["occurred_at"])
            for measurement in row.get("measurements", []):
                if measurement.get("signal") not in _RULES_BY_SIGNAL:
                    continue
                value = measurement.get("value")
                if isinstance(value, bool) or not isinstance(value, (int, float)):
                    continue
                samples.append({
                    "at": row["occurred_at"], "event_id": row["event_id"],
                    "asset_id": asset_id, "signal": measurement["signal"],
                    "value": float(value), "mode": mode,
                    "evidence_status": row.get("evidence_status", "SIMULATED"),
                })
    samples.sort(key=lambda s: (s["at"], s["event_id"]))

    alarms: list[dict[str, Any]] = []
    notifications: list[dict[str, Any]] = []
    episodes: dict[tuple[str, str], dict[str, Any]] = {}
    for sample in samples:
        for rule in _RULES_BY_SIGNAL.get(sample["signal"], []):
            if rule["modes"] and sample["mode"] not in rule["modes"]:
                continue
            key = (sample["asset_id"], rule["rule_id"])
            state = episodes.setdefault(key, {"episode": None, "raised": None})
            if not _condition(sample["value"], rule):
                if state["raised"] is not None:
                    state["raised"]["state"] = "cleared"
                    state["raised"]["cleared_at"] = sample["at"]
                    state["raised"]["cleared_by_event_id"] = sample["event_id"]
                state["episode"] = None
                state["raised"] = None
                continue
            episode = state["episode"]
            if episode is None:
                episode = {"started_at": sample["at"], "samples": []}
                state["episode"] = episode
            episode["samples"].append(sample["event_id"])
            if state["raised"] is not None:
                continue
            elapsed = (_time(sample["at"]) - _time(episode["started_at"])).total_seconds()
            if elapsed < rule["sustained_for_sec"]:
                continue
            alarm_id = "alarm-" + digest({
                "asset_id": sample["asset_id"], "rule_id": rule["rule_id"],
                "started_at": episode["started_at"],
            })[:12]
            alarm = {
                "alarm_id": alarm_id, "rule_id": rule["rule_id"],
                "asset_id": sample["asset_id"], "signal": rule["signal"],
                "operator": rule["operator"], "threshold": rule["threshold"],
                "observed_value": sample["value"], "mode": sample["mode"],
                "severity": rule["severity"],
                "sustained_for_sec": rule["sustained_for_sec"],
                "started_at": episode["started_at"],
                "triggered_at": sample["at"],
                "triggered_by_event_id": sample["event_id"],
                "sample_count": len(episode["samples"]),
                "evidence_event_ids": list(episode["samples"]),
                "evidence_status": sample["evidence_status"],
                "state": "active", "cleared_at": None, "cleared_by_event_id": None,
                "maturity": "REPLAY",
            }
            state["raised"] = alarm
            alarms.append(alarm)
            notifications.append(_notification(
                kind="alarm.triggered", at=sample["at"], subject_id=alarm_id,
                severity=rule["severity"], roles=rule["notify_roles"],
                event_id=sample["event_id"], evidence_status=sample["evidence_status"],
                alarm_id=alarm_id, asset_id=sample["asset_id"]))

    _incident_notifications(incidents, status_of, notifications)
    seen: set[str] = set()
    unique: list[dict[str, Any]] = []
    for item in notifications:
        if item["notification_id"] in seen:
            continue
        seen.add(item["notification_id"])
        unique.append(item)
    return alarms, unique


def _incident_notifications(incidents: Mapping[str, Mapping[str, Any]],
                            status_of: Mapping[str, str | None],
                            notifications: list[dict[str, Any]]) -> None:
    def status_of_event(event_id: str) -> str:
        label = status_of.get(event_id)
        return label if isinstance(label, str) else "UNKNOWN"

    for incident_id in sorted(incidents):
        incident = incidents[incident_id]
        asset_id = incident.get("asset_id")
        for row in incident.get("history", []):
            target = row.get("to")
            if target == "detected" and row.get("from") is None:
                notifications.append(_notification(
                    kind="incident.opened", at=row["at"], subject_id=incident_id,
                    severity="ERROR", roles=("shift-lead",),
                    event_id=row["event_id"],
                    evidence_status=status_of_event(row["event_id"]),
                    incident_id=incident_id, asset_id=asset_id))
            elif target == "released":
                notifications.append(_notification(
                    kind="incident.released", at=row["at"], subject_id=incident_id,
                    severity="INFO", roles=("shift-lead", "operator"),
                    event_id=row["event_id"],
                    evidence_status=status_of_event(row["event_id"]),
                    incident_id=incident_id, asset_id=asset_id))
            elif target == "closed":
                notifications.append(_notification(
                    kind="incident.closed", at=row["at"], subject_id=incident_id,
                    severity="INFO", roles=("shift-lead", "reliability-engineer"),
                    event_id=row["event_id"],
                    evidence_status=status_of_event(row["event_id"]),
                    incident_id=incident_id, asset_id=asset_id))
        for recurrence in incident.get("recurrences", []):
            event_id = recurrence.get("event_id", "")
            notifications.append(_notification(
                kind="incident.recurred", at=recurrence.get("at", ""),
                subject_id=incident_id, severity="ERROR",
                roles=("shift-lead", "reliability-engineer"),
                event_id=event_id, evidence_status=status_of_event(event_id),
                incident_id=incident_id, asset_id=asset_id))
