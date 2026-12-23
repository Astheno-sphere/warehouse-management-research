"""Technical registry for the replay slice: assets, failure modes, gate rules.

This is not a scenario registry. Scenario hypotheses and their narrative stay in
``docs/console-scenarios.js``. This file holds only the facts the backend needs
to fail closed.
"""
from __future__ import annotations

GATE_PASS_LIMIT = 1.5
GRAVITY = 9.81

KNOWN_FAILURE_MODES = frozenset({
    "frozen_condensation", "case_drop", "case_crush", "vacuum_loss",
    "mast_flex", "lift_stall", "wheel_slip", "battery_short",
    "scanner_false_stop", "tip_near_miss", "throughput_miss",
})

ASSET_REGISTRY = {
    "CP-007": {"class": "case-picker", "configuration_id": "cfg-cp-v2-004",
               "location_id": "warehouse-1", "area_id": "fresh-zone"},
    "CP-014": {"class": "case-picker", "configuration_id": "cfg-cp-v2-004",
               "location_id": "warehouse-1", "area_id": "fresh-zone"},
    "CP-003": {"class": "case-picker", "configuration_id": "cfg-cp-v2-003",
               "location_id": "warehouse-1", "area_id": "ambient-zone"},
    "SR-001": {"class": "pallet-sorter", "configuration_id": "cfg-sr-v1-002",
               "location_id": "warehouse-1", "area_id": "sort-zone"},
    "SR-002": {"class": "pallet-sorter", "configuration_id": "cfg-sr-v1-002",
               "location_id": "warehouse-1", "area_id": "sort-zone"},
}

HUMAN_APPROVER_ROLES = frozenset({
    "human engineering approver", "shift lead", "reliability engineer",
    "engineering manager", "human owner",
})

ACTIVE_INCIDENT_STATES = frozenset({
    "detected", "triaged", "contained", "diagnosed", "corrected", "verified",
    "released",
})
