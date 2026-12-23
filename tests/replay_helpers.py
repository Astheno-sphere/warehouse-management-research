"""Shared helpers for replay slice tests."""
import json
from copy import deepcopy
from pathlib import Path

from adapters.replay import ReplayAdapter

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / "examples" / "replay" / "frozen-condensation.jsonl"
ASSET = {"id": "CP-007", "class": "case-picker", "configuration_id": "cfg-cp-v2-004"}
BASE_CTX = {"location_id": "warehouse-1", "area_id": "fresh-zone"}
INC_CTX = {"incident_id": "incident-001", "fracas_id": "FRACAS-001"}
EQ = "SF_grip = 2 * mu * clamp_force / (mass * g)"


def fixture_events():
    return [json.loads(line) for line in FIXTURE.read_text(encoding="utf-8").splitlines() if line.strip()]


def to_lines(events):
    return [json.dumps(e, sort_keys=True, ensure_ascii=False, separators=(",", ":")) for e in events]


def make_event(seq, etype, payload=None, occurred="2026-12-23T10:04:00.000Z",
               context=None, measurements=None, evidence="SIMULATED", event_id=None):
    context = {**BASE_CTX, **(context or {})}
    event = {
        "schema_version": "warehouse.event/2.0",
        "event_id": event_id or f"evt-extra-{seq:03d}",
        "event_type": etype,
        "correlation_id": "corr-order-9823",
        "occurred_at": occurred,
        "observed_at": occurred.replace("Z", "Z"),
        "asset": dict(ASSET),
        "context": context,
        "source": {"kind": "replay", "id": "frozen-condensation/WMS-9823", "sequence": seq},
        "evidence_status": evidence,
        "measurements": measurements or [],
    }
    if payload is not None:
        event["payload"] = payload
    return event


def replay_events(events, batch_size=50):
    return ReplayAdapter(batch_size=batch_size).replay_lines(to_lines(events))
