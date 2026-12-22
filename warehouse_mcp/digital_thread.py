"""Traceable telemetry and CAD/CAE deployment contracts.

This module does not call SolidWorks or Ansys. It prepares a content-addressed
job for an isolated, licensed worker and verifies the worker receipt. AI may
propose a job; deterministic validation and human approval control execution.
"""
from __future__ import annotations

import hashlib
import json
import math
import sqlite3
from copy import deepcopy
from datetime import datetime, timezone
from typing import Any, Mapping

SCHEMA_VERSION = "warehouse.telemetry/1.0"
PACKAGE_VERSION = "warehouse.analysis-job/1.0"
TARGETS = {"solidworks", "ansys"}
QUALITIES = {"good", "uncertain", "bad", "missing"}
SOURCE_KINDS = {"ros2", "mqtt", "opcua", "http", "replay"}


class ContractError(ValueError):
    """Evidence cannot cross the engineering trust boundary."""


def canonical_json(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"),
                      ensure_ascii=False, allow_nan=False)


def digest(value: Any) -> str:
    return hashlib.sha256(canonical_json(value).encode("utf-8")).hexdigest()


def _required(obj: Mapping[str, Any], fields: tuple[str, ...], where: str) -> None:
    missing = [name for name in fields if obj.get(name) in (None, "")]
    if missing:
        raise ContractError(f"{where} missing required fields: {', '.join(missing)}")


def _timestamp(value: str, field: str) -> datetime:
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except (AttributeError, ValueError) as exc:
        raise ContractError(f"{field} must be an ISO-8601 timestamp") from exc
    if parsed.tzinfo is None:
        raise ContractError(f"{field} must include a timezone")
    return parsed.astimezone(timezone.utc)


def _bounded_text(value: Any, field: str, limit: int = 128) -> None:
    if not isinstance(value, str) or not value or len(value) > limit:
        raise ContractError(f"{field} must be a non-empty string up to {limit} characters")


def validate_telemetry(envelope: Mapping[str, Any]) -> dict[str, Any]:
    """Validate, normalize and content-address one live telemetry envelope."""
    if not isinstance(envelope, Mapping):
        raise ContractError("telemetry envelope must be an object")
    data = deepcopy(dict(envelope))
    _required(data, (
        "schema_version", "event_id", "occurred_at", "observed_at",
        "asset_id", "asset_class", "configuration_id", "mission_id",
        "operating_mode", "source", "measurements",
    ), "telemetry")
    if data["schema_version"] != SCHEMA_VERSION:
        raise ContractError(f"unsupported schema_version {data['schema_version']!r}")
    for field in ("event_id", "asset_id", "asset_class", "configuration_id",
                  "mission_id", "operating_mode"):
        _bounded_text(data[field], field)
    occurred = _timestamp(data["occurred_at"], "occurred_at")
    observed = _timestamp(data["observed_at"], "observed_at")
    if observed < occurred:
        raise ContractError("observed_at cannot precede occurred_at")
    source = data["source"]
    if not isinstance(source, Mapping):
        raise ContractError("source must be an object")
    _required(source, ("kind", "id"), "source")
    if source["kind"] not in SOURCE_KINDS:
        raise ContractError(f"source.kind must be one of {sorted(SOURCE_KINDS)}")
    _bounded_text(source["id"], "source.id", 256)
    measurements = data["measurements"]
    if not isinstance(measurements, list) or not 1 <= len(measurements) <= 1024:
        raise ContractError("measurements must contain 1 to 1024 entries")
    seen = set()
    for index, measurement in enumerate(measurements):
        if not isinstance(measurement, Mapping):
            raise ContractError(f"measurements[{index}] must be an object")
        _required(measurement, ("signal", "unit", "quality", "sequence"),
                  f"measurements[{index}]")
        if "value" not in measurement:
            raise ContractError(f"measurements[{index}] missing required field: value")
        _bounded_text(measurement["signal"], f"measurements[{index}].signal")
        _bounded_text(measurement["unit"], f"measurements[{index}].unit", 32)
        value = measurement["value"]
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ContractError(f"measurements[{index}].value must be numeric")
        if not math.isfinite(value):
            raise ContractError(f"measurements[{index}].value must be finite")
        if measurement["quality"] not in QUALITIES:
            raise ContractError(f"measurements[{index}].quality is not recognized")
        if (isinstance(measurement["sequence"], bool)
                or not isinstance(measurement["sequence"], int)
                or measurement["sequence"] < 0):
            raise ContractError(f"measurements[{index}].sequence must be a non-negative integer")
        key = (measurement["signal"], measurement["sequence"])
        if key in seen:
            raise ContractError(f"duplicate signal/sequence pair {key!r}")
        seen.add(key)
    data["occurred_at"] = occurred.isoformat().replace("+00:00", "Z")
    data["observed_at"] = observed.isoformat().replace("+00:00", "Z")
    data["evidence_digest"] = digest({k: v for k, v in data.items()
                                      if k != "evidence_digest"})
    return data


class TelemetryStore:
    """Idempotent append-only SQLite store with a tamper-evident hash chain."""

    def __init__(self, path: str = "telemetry.db") -> None:
        self.db = sqlite3.connect(path, timeout=5.0)
        self.db.execute("PRAGMA busy_timeout=5000")
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("PRAGMA synchronous=FULL")
        self.db.execute("""CREATE TABLE IF NOT EXISTS telemetry_events(
            id INTEGER PRIMARY KEY,
            event_id TEXT NOT NULL UNIQUE,
            occurred_at TEXT NOT NULL,
            observed_at TEXT NOT NULL,
            asset_id TEXT NOT NULL,
            configuration_id TEXT NOT NULL,
            evidence_digest TEXT NOT NULL,
            previous_record_digest TEXT,
            record_digest TEXT NOT NULL UNIQUE,
            payload TEXT NOT NULL
        )""")
        self.db.commit()

    def add(self, envelope: Mapping[str, Any]) -> dict[str, Any]:
        event = validate_telemetry(envelope)
        try:
            self.db.execute("BEGIN IMMEDIATE")
            prior = self.db.execute(
                "SELECT evidence_digest, record_digest FROM telemetry_events WHERE event_id=?",
                (event["event_id"],),
            ).fetchone()
            if prior:
                if prior[0] != event["evidence_digest"]:
                    raise ContractError("event_id already exists with different evidence")
                self.db.commit()
                return {"accepted": True, "duplicate": True,
                        "event_id": event["event_id"], "evidence_digest": prior[0],
                        "record_digest": prior[1]}
            tail = self.db.execute(
                "SELECT record_digest FROM telemetry_events ORDER BY id DESC LIMIT 1"
            ).fetchone()
            previous = tail[0] if tail else None
            record_digest = digest({"event_id": event["event_id"],
                                    "evidence_digest": event["evidence_digest"],
                                    "previous_record_digest": previous})
            self.db.execute("""INSERT INTO telemetry_events(
                event_id, occurred_at, observed_at, asset_id, configuration_id,
                evidence_digest, previous_record_digest, record_digest, payload
            ) VALUES(?,?,?,?,?,?,?,?,?)""", (
                event["event_id"], event["occurred_at"], event["observed_at"],
                event["asset_id"], event["configuration_id"], event["evidence_digest"],
                previous, record_digest, canonical_json(event),
            ))
            self.db.commit()
            return {"accepted": True, "duplicate": False,
                    "event_id": event["event_id"],
                    "evidence_digest": event["evidence_digest"],
                    "record_digest": record_digest}
        except Exception:
            self.db.rollback()
            raise

    def verify_chain(self) -> dict[str, Any]:
        rows = self.db.execute("""SELECT event_id, occurred_at, observed_at,
            asset_id, configuration_id, evidence_digest, previous_record_digest,
            record_digest, payload FROM telemetry_events ORDER BY id""").fetchall()
        previous = None
        for row in rows:
            (event_id, occurred_at, observed_at, asset_id, configuration_id,
             evidence_digest, claimed_previous, claimed_record, payload) = row
            try:
                stored = json.loads(payload)
                checked = validate_telemetry(stored)
            except (ContractError, TypeError, ValueError, json.JSONDecodeError):
                return {"valid": False, "events": len(rows),
                        "failed_event_id": event_id, "reason": "invalid stored payload"}
            indexed = (event_id, occurred_at, observed_at, asset_id, configuration_id,
                       evidence_digest)
            actual = (checked["event_id"], checked["occurred_at"], checked["observed_at"],
                      checked["asset_id"], checked["configuration_id"],
                      checked["evidence_digest"])
            if indexed != actual:
                return {"valid": False, "events": len(rows),
                        "failed_event_id": event_id, "reason": "payload/index mismatch"}
            expected = digest({"event_id": event_id, "evidence_digest": evidence_digest,
                               "previous_record_digest": previous})
            if claimed_previous != previous or claimed_record != expected:
                return {"valid": False, "events": len(rows),
                        "failed_event_id": event_id, "reason": "record-chain mismatch"}
            previous = claimed_record
        return {"valid": True, "events": len(rows), "head": previous,
                "checkpoint_note": "Sign and anchor this head outside SQLite for rewrite resistance."}


def build_analysis_package(telemetry: Mapping[str, Any], spec: Mapping[str, Any],
                           target: str) -> dict[str, Any]:
    """Create a deterministic read/prepare contract for a CAD/CAE worker."""
    if target not in TARGETS:
        raise ContractError(f"target must be one of {sorted(TARGETS)}")
    event = validate_telemetry(telemetry)
    if not isinstance(spec, Mapping) or not spec.get("name"):
        raise ContractError("spec.name is required")
    if target == "solidworks":
        operation = "inspect_only"
        required_scope = "cad:inspect"
        expected = ["mass-properties.json", "bom.json", "geometry.step"]
    else:
        operation = "prepare_only"
        required_scope = "cae:prepare"
        expected = ["mesh-quality.json", "convergence.json", "results.json"]
    core = {
        "package_version": PACKAGE_VERSION,
        "target": target,
        "operation": operation,
        "authorization": {"required_scope": required_scope,
                          "worker_must_not_receive_client_token": True},
        "inputs": {
            "asset_id": event["asset_id"],
            "configuration_id": event["configuration_id"],
            "telemetry_event_id": event["event_id"],
            "telemetry_digest": event["evidence_digest"],
            "spec_name": spec["name"],
            "spec_digest": digest(spec),
        },
        "worker_contract": {
            "isolated_working_copy": True,
            "backup_and_rollback": target == "solidworks",
            "resource_limits_required": target == "ansys",
            "expected_artifacts": expected,
            "checksums_required": True,
        },
        "trust_boundary": "AI proposes; deterministic gates verify; licensed worker executes; human releases.",
    }
    package = dict(core)
    package["job_id"] = digest(core)
    package["package_digest"] = package["job_id"]
    package["created_at"] = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    package["status"] = "generated-not-executed"
    package["authorization_note"] = (
        "This public MCP cannot authorize CAD mutation or solver execution. "
        "An identity-aware approval service must create a separate promoted package."
    )
    return package
