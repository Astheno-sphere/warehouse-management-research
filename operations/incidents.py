"""Incident rules for the replay slice: grip screen and release blockers."""
from __future__ import annotations

from typing import Any, Mapping

from operations.registry import (
    GATE_PASS_LIMIT, GRAVITY, HUMAN_APPROVER_ROLES,
)

BLOCKER_GATE = "gate PASS after incident opened is missing"
BLOCKER_NOTE = "engineer note for this incident is missing"
BLOCKER_VERIFICATION = "passing replayed verification is missing"
BLOCKER_APPROVAL = "human approval is missing"
BLOCKER_EVIDENCE = "evidence window has no telemetry or screen for this incident asset"


def grip_sf(friction_coeff: float, clamp_force_n: float, payload_kg: float,
            g: float = GRAVITY) -> float:
    """Grip safety factor used by the console: SF = 2 * mu * N / (m * g)."""
    if payload_kg <= 0 or g <= 0:
        raise ValueError("payload_kg and g must be positive")
    return 2.0 * friction_coeff * clamp_force_n / (payload_kg * g)


def screened_sf(friction_coeff: float, clamp_force_n: float, payload_kg: float,
                g: float = GRAVITY) -> float:
    """Rounded to two decimals, the same resolution the console displays."""
    return round(grip_sf(friction_coeff, clamp_force_n, payload_kg, g) + 1e-12, 2)


def gate_passes(sf: float) -> bool:
    return sf >= GATE_PASS_LIMIT


def release_blockers(incident: Mapping[str, Any],
                     gate: Mapping[str, Any] | None,
                     notes: list[Mapping[str, Any]],
                     verifications: list[Mapping[str, Any]],
                     approvals: list[Mapping[str, Any]],
                     evidence_count: int | None = None) -> list[str]:
    """Return the list of missing conditions. Empty list means release is allowed.

    A repair note alone never releases a unit. The gate must PASS, the
    verification must come from replay and pass, and the approval must come from
    a named human role.
    """
    blockers: list[str] = []
    opened_at = incident.get("opened_at", "")
    reopened = [r.get("at", "") for r in (incident.get("recurrences") or [])]
    if reopened and max(reopened) > opened_at:
        opened_at = max(reopened)
    if not gate or not gate.get("pass") or gate.get("at", "") < opened_at:
        blockers.append(BLOCKER_GATE)
    if not any(note.get("at", "") >= opened_at and note.get("text")
               for note in notes):
        blockers.append(BLOCKER_NOTE)
    if not any(v.get("result") == "pass" and v.get("method") == "replay"
               and v.get("at", "") >= opened_at for v in verifications):
        blockers.append(BLOCKER_VERIFICATION)
    if not any(a.get("decision") == "approved"
               and a.get("role") in HUMAN_APPROVER_ROLES
               and bool(a.get("approver"))
               and a.get("at", "") >= opened_at for a in approvals):
        blockers.append(BLOCKER_APPROVAL)
    if evidence_count is not None and evidence_count <= 0:
        blockers.append(BLOCKER_EVIDENCE)
    return blockers
