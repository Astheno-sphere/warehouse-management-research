"""Traceable telemetry and CAD/CAE deployment contracts.

This module does not call SolidWorks or Ansys. It prepares a content-addressed
job for an isolated, licensed worker and verifies the worker receipt. AI may
propose a job; deterministic validation and human approval control execution.
"""
from __future__ import annotations

import hashlib
import json
import re
import sqlite3
from copy import deepcopy
from datetime import datetime, timezone
from typing import Any, Mapping

SCHEMA_VERSION = "warehouse.telemetry/1.0"
PACKAGE_VERSION = "warehouse.analysis-job/1.0"
RECEIPT_VERSION = "warehouse.execution-receipt/1.0"
TARGETS = {"solidworks", "ansys"}
QUALITIES = {"good", "uncertain", "bad", "missing"}
FRACAS_STATES = (
    "detected", "triaged", "contained", "investigated",
    "corrective_action", "verification", "closed",
)
_SHA256 = re.compile(r"^[0-9a-f]{64}$")


class ContractError(ValueError):
    """Evidence cannot cross the engineering trust boundary."""


def canonical_json(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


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
    occurred = _timestamp(data["occurred_at"], "occurred_at")
    observed = _timestamp(data["observed_at"], "observed_at")
    if observed < occurred:
        raise ContractError("observed_at cannot precede occurred_at")
    source = data["source"]
    if not isinstance(source, Mapping):
        raise ContractError("source must be an object")
    _required(source, ("kind", "id"), "source")
    measurements = data["measurements"]
    if not isinstance(measurements, list) or not measurements:
        raise ContractError("measurements must be a non-empty list")
    seen = set()
    for index, measurement in enumerate(measurements):
        if not isinstance(measurement, Mapping):
            raise ContractError(f"measurements[{index}] must be an object")
        _required(measurement, ("signal", "unit", "quality", "sequence"),
                  f"measurements[{index}]")
        if "value" not in measurement:
            raise ContractError(f"measurements[{index}] missing required field: value")
        if measurement["quality"] not in QUALITIES:
            raise ContractError(f"measurements[{index}].quality is not recognized")
        if not isinstance(measurement["sequence"], int) or measurement["sequence"] < 0:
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
        self.db = sqlite3.connect(path)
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
        prior = self.db.execute(
            "SELECT evidence_digest, record_digest FROM telemetry_events WHERE event_id=?",
            (event["event_id"],),
        ).fetchone()
        if prior:
            if prior[0] != event["evidence_digest"]:
                raise ContractError("event_id already exists with different evidence")
            return {"accepted": True, "duplicate": True, "event_id": event["event_id"],
                    "evidence_digest": prior[0], "record_digest": prior[1]}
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
        return {"accepted": True, "duplicate": False, "event_id": event["event_id"],
                "evidence_digest": event["evidence_digest"],
                "record_digest": record_digest}

    def verify_chain(self) -> dict[str, Any]:
        rows = self.db.execute("""SELECT event_id, evidence_digest,
            previous_record_digest, record_digest FROM telemetry_events ORDER BY id""").fetchall()
        previous = None
        for event_id, evidence_digest, claimed_previous, claimed_record in rows:
            expected = digest({"event_id": event_id, "evidence_digest": evidence_digest,
                               "previous_record_digest": previous})
            if claimed_previous != previous or claimed_record != expected:
                return {"valid": False, "events": len(rows), "failed_event_id": event_id}
            previous = claimed_record
        return {"valid": True, "events": len(rows), "head": previous}


def transition_fracas(record: Mapping[str, Any], to_state: str, actor: str,
                      reason: str, approval_ref: str | None = None) -> dict[str, Any]:
    """Advance a closed-loop FRACAS record by one controlled state."""
    if to_state not in FRACAS_STATES:
        raise ContractError(f"unknown FRACAS state {to_state!r}")
    updated = deepcopy(dict(record))
    _required(updated, ("fracas_id", "state", "history"), "FRACAS record")
    current = updated["state"]
    if current not in FRACAS_STATES:
        raise ContractError(f"unknown current FRACAS state {current!r}")
    if FRACAS_STATES.index(to_state) != FRACAS_STATES.index(current) + 1:
        raise ContractError(f"invalid FRACAS transition {current!r} -> {to_state!r}")
    if not actor or not reason:
        raise ContractError("actor and reason are required")
    if to_state == "closed":
        if not updated.get("verification_evidence"):
            raise ContractError("closure requires verification_evidence")
        if not approval_ref:
            raise ContractError("closure requires an independent approval_ref")
    entry = {
        "from": current, "to": to_state, "actor": actor, "reason": reason,
        "at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }
    if approval_ref:
        entry["approval_ref"] = approval_ref
    updated["history"] = [*updated["history"], entry]
    updated["state"] = to_state
    updated["record_digest"] = digest({k: v for k, v in updated.items()
                                       if k != "record_digest"})
    return updated


def build_analysis_package(telemetry: Mapping[str, Any], spec: Mapping[str, Any],
                           target: str, requested_by: str,
                           approval_ref: str | None = None) -> dict[str, Any]:
    """Create an immutable handoff contract for a licensed CAD/CAE worker."""
    if target not in TARGETS:
        raise ContractError(f"target must be one of {sorted(TARGETS)}")
    if not requested_by:
        raise ContractError("requested_by is required")
    event = validate_telemetry(telemetry)
    if not isinstance(spec, Mapping) or not spec.get("name"):
        raise ContractError("spec.name is required")
    approval_submitted = bool(approval_ref)
    if target == "solidworks":
        operation = "inspect_only"
        requested_operation = "execute_change" if approval_submitted else operation
        required_scope = "cad:inspect"
        requested_scope = "cad:write" if approval_submitted else required_scope
        expected = ["mass-properties.json", "bom.json", "geometry.step"]
    else:
        operation = "prepare_only"
        requested_operation = "solve" if approval_submitted else operation
        required_scope = "cae:prepare"
        requested_scope = "cae:solve" if approval_submitted else required_scope
        expected = ["mesh-quality.json", "convergence.json", "results.json"]
    package = {
        "package_version": PACKAGE_VERSION,
        "target": target,
        "operation": operation,
        "status": "generated-not-executed",
        "requested_by": requested_by,
        "created_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "approval": {
            "human_required": True,
            "approval_ref": approval_ref,
            "status": "pending-external-verification" if approval_submitted else "not-submitted",
            "approved_for_execution": False,
        },
        "authorization": {"required_scope": required_scope,
                          "requested_scope": requested_scope,
                          "requested_operation": requested_operation,
                          "approval_service_must_promote_package": approval_submitted,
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
    package["package_digest"] = digest(package)
    return package


def verify_execution_receipt(package: Mapping[str, Any],
                             receipt: Mapping[str, Any]) -> dict[str, Any]:
    """Verify a worker receipt is bound to a package and proves outputs."""
    if not isinstance(package, Mapping) or not isinstance(receipt, Mapping):
        raise ContractError("package and receipt must be objects")
    expected_digest = digest({k: v for k, v in package.items()
                              if k != "package_digest"})
    if package.get("package_digest") != expected_digest:
        raise ContractError("analysis package digest mismatch")
    _required(receipt, ("receipt_version", "package_digest", "worker_id",
              "worker_version", "started_at", "finished_at", "status", "artifacts"),
              "execution receipt")
    if receipt["receipt_version"] != RECEIPT_VERSION:
        raise ContractError("unsupported execution receipt version")
    if receipt["package_digest"] != expected_digest:
        raise ContractError("receipt is not bound to this analysis package")
    started = _timestamp(receipt["started_at"], "started_at")
    finished = _timestamp(receipt["finished_at"], "finished_at")
    if finished < started:
        raise ContractError("finished_at cannot precede started_at")
    if receipt["status"] not in {"succeeded", "failed"}:
        raise ContractError("receipt status must be succeeded or failed")
    artifacts = receipt["artifacts"]
    if not isinstance(artifacts, list):
        raise ContractError("receipt artifacts must be a list")
    if receipt["status"] == "succeeded" and not artifacts:
        raise ContractError("successful execution requires checked artifacts")
    for index, artifact in enumerate(artifacts):
        if not isinstance(artifact, Mapping):
            raise ContractError(f"artifacts[{index}] must be an object")
        _required(artifact, ("name", "sha256", "bytes"), f"artifacts[{index}]")
        if not _SHA256.fullmatch(str(artifact["sha256"])):
            raise ContractError(f"artifacts[{index}].sha256 must be 64 lowercase hex characters")
        if not isinstance(artifact["bytes"], int) or artifact["bytes"] < 0:
            raise ContractError(f"artifacts[{index}].bytes must be a non-negative integer")
    normalized = deepcopy(dict(receipt))
    normalized["verified"] = True
    normalized["execution_claim"] = (
        "fired-with-verified-receipt" if receipt["status"] == "succeeded"
        else "fired-failed-with-verified-receipt"
    )
    normalized["receipt_digest"] = digest(receipt)
    return normalized
