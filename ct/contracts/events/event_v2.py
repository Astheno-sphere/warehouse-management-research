"""Strict validator for the additive ``warehouse.event/2.0`` envelope.

v1 (``warehouse.telemetry/1.0``) stays in ``warehouse_mcp.digital_thread`` and
is not changed here. This module only adds the v2 contract. Invalid evidence is
rejected with ``EventContractError``; nothing is coerced into ``good``.
"""
from __future__ import annotations

import hashlib
import json
import math
import re
from copy import deepcopy
from datetime import datetime, timezone
from typing import Any, Mapping

SCHEMA_VERSION = "warehouse.event/2.0"
V1_SCHEMA_VERSION = "warehouse.telemetry/1.0"

EVIDENCE_STATUS = frozenset({"REPORTED", "CALCULATED", "SIMULATED", "ASSUMED", "PROPOSED"})
MATURITY_STATES = frozenset({
    "DEMO", "REPLAY", "CONNECTED_PILOT", "PRODUCTION", "RELEASED_ENGINEERING",
})
QUALITIES = frozenset({"good", "uncertain", "bad", "missing"})
SOURCE_KINDS = frozenset({"mqtt", "ros2", "opcua", "http", "replay", "wms", "manual"})
ALLOWED_UNITS = frozenset({
    "N", "mm", "m", "m/s", "C", "K", "%", "Pa", "bar", "kg", "V", "A",
    "s", "h", "count", "1",
})
EVENT_TYPES = frozenset({
    "order.created",
    "mission.created",
    "mission.transition",
    "asset.mode.changed",
    "telemetry.observed",
    "screen.calculated",
    "incident.opened",
    "incident.transition",
    "engineering.note",
    "gate.evaluated",
    "verification.recorded",
    "approval.recorded",
    "incident.alias.bound",
    "incident.comment.recorded",
    "incident.attachment.recorded",
    "repair.action.recorded",
    "mission.queued",
    "mission.workflow.frozen",
    "dispatch.requested",
    "map.published",
    "map.zone.defined",
    "zone.state.changed",
    "pose.observed",
})

MAX_EVENT_BYTES = 32768
MAX_LATENCY_SECONDS = 5.0
MAX_INGEST_DELAY_SECONDS = 120.0
MAX_MEASUREMENTS = 256
MAX_PAYLOAD_BYTES = 4096
MAX_TEXT = 128
MAX_SOURCE_ID = 256
MAX_PAYLOAD_TEXT = 512
MAX_PAYLOAD_DEPTH = 4
MAX_PAYLOAD_ITEMS = 64

_SIGNAL = re.compile(r"^[a-z][a-z0-9_]{0,63}$")
_TOP_KEYS = frozenset({
    "schema_version", "event_id", "event_type", "correlation_id", "occurred_at",
    "observed_at", "ingested_at", "asset", "context", "source", "evidence_status",
    "measurements", "payload",
})
_ASSET_KEYS = frozenset({"id", "class", "configuration_id"})
_CONTEXT_KEYS = frozenset({
    "location_id", "area_id", "map_id", "zone_id", "order_id", "mission_id",
    "workflow_run_id", "mode", "incident_id", "fracas_id", "change_id",
    "analysis_job_id",
})
_CONTEXT_REQUIRED = ("location_id", "area_id")
_SOURCE_KEYS = frozenset({"kind", "id", "sequence"})
_MEASUREMENT_KEYS = frozenset({"signal", "value", "unit", "quality"})


class EventContractError(ValueError):
    """The event cannot cross the control-plane trust boundary."""


def canonical_json(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"),
                      ensure_ascii=False, allow_nan=False)


def digest(value: Any) -> str:
    return hashlib.sha256(canonical_json(value).encode("utf-8")).hexdigest()


def event_digest(event: Mapping[str, Any]) -> str:
    """Content digest of a normalized event (excludes ``event_digest``)."""
    return digest({k: v for k, v in event.items() if k != "event_digest"})


def _required(obj: Mapping[str, Any], fields: tuple[str, ...], where: str) -> None:
    missing = [name for name in fields if obj.get(name) in (None, "")]
    if missing:
        raise EventContractError(f"{where} missing required fields: {', '.join(missing)}")


def _bounded_text(value: Any, field: str, limit: int = MAX_TEXT) -> str:
    if not isinstance(value, str) or not value or len(value) > limit:
        raise EventContractError(f"{field} must be a non-empty string up to {limit} characters")
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in value):
        raise EventContractError(f"{field} must not contain control characters")
    return value


def _timestamp(value: Any, field: str) -> datetime:
    if not isinstance(value, str):
        raise EventContractError(f"{field} must be an ISO-8601 timestamp string")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise EventContractError(f"{field} must be an ISO-8601 timestamp") from exc
    if parsed.tzinfo is None:
        raise EventContractError(f"{field} must include a timezone")
    return parsed.astimezone(timezone.utc)


def _z(moment: datetime) -> str:
    # Fixed millisecond precision keeps ISO-8601 strings sortable as text.
    return moment.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _check_payload(value: Any, where: str = "payload", depth: int = 0) -> None:
    if depth > MAX_PAYLOAD_DEPTH:
        raise EventContractError(f"{where} is nested too deep")
    if value is None or isinstance(value, bool):
        return
    if isinstance(value, (int, float)):
        if isinstance(value, float) and not math.isfinite(value):
            raise EventContractError(f"{where} must be a finite number")
        return
    if isinstance(value, str):
        if len(value) > MAX_PAYLOAD_TEXT:
            raise EventContractError(f"{where} text is longer than {MAX_PAYLOAD_TEXT} characters")
        return
    if isinstance(value, list):
        if len(value) > MAX_PAYLOAD_ITEMS:
            raise EventContractError(f"{where} has more than {MAX_PAYLOAD_ITEMS} items")
        for index, item in enumerate(value):
            _check_payload(item, f"{where}[{index}]", depth + 1)
        return
    if isinstance(value, Mapping):
        if len(value) > MAX_PAYLOAD_ITEMS:
            raise EventContractError(f"{where} has more than {MAX_PAYLOAD_ITEMS} keys")
        for key, item in value.items():
            if not isinstance(key, str) or not key or len(key) > 64:
                raise EventContractError(f"{where} keys must be short strings")
            _check_payload(item, f"{where}.{key}", depth + 1)
        return
    raise EventContractError(f"{where} has an unsupported type")


def validate_event(envelope: Mapping[str, Any]) -> dict[str, Any]:
    """Validate, normalize and content-address one ``warehouse.event/2.0``."""
    if not isinstance(envelope, Mapping):
        raise EventContractError("event envelope must be an object")
    data = deepcopy(dict(envelope))
    version = data.get("schema_version")
    if version == V1_SCHEMA_VERSION:
        raise EventContractError(
            "warehouse.telemetry/1.0 is a valid v1 envelope; validate it with "
            "warehouse_mcp.digital_thread.validate_telemetry, do not relabel it")
    unexpected = set(data) - _TOP_KEYS
    if unexpected:
        raise EventContractError(f"unknown envelope fields: {', '.join(sorted(unexpected))}")
    _required(data, (
        "schema_version", "event_id", "event_type", "correlation_id",
        "occurred_at", "observed_at", "asset", "context", "source",
        "evidence_status", "measurements",
    ), "event")
    if version != SCHEMA_VERSION:
        raise EventContractError(f"unsupported schema_version {version!r}")

    _bounded_text(data["event_id"], "event_id")
    _bounded_text(data["correlation_id"], "correlation_id")
    if data["event_type"] not in EVENT_TYPES:
        raise EventContractError(f"unknown event_type {data['event_type']!r}")
    if data["evidence_status"] not in EVIDENCE_STATUS:
        raise EventContractError(
            f"evidence_status must be one of {sorted(EVIDENCE_STATUS)}")

    occurred = _timestamp(data["occurred_at"], "occurred_at")
    observed = _timestamp(data["observed_at"], "observed_at")
    if observed < occurred:
        raise EventContractError("observed_at cannot precede occurred_at")
    if (observed - occurred).total_seconds() > MAX_LATENCY_SECONDS:
        raise EventContractError(
            f"observation latency exceeds {MAX_LATENCY_SECONDS:g} seconds")
    data["occurred_at"] = _z(occurred)
    data["observed_at"] = _z(observed)
    if "ingested_at" in data and data["ingested_at"] is not None:
        ingested = _timestamp(data["ingested_at"], "ingested_at")
        if ingested < observed:
            raise EventContractError("ingested_at cannot precede observed_at")
        if (ingested - observed).total_seconds() > MAX_INGEST_DELAY_SECONDS:
            raise EventContractError(
                f"ingest delay exceeds {MAX_INGEST_DELAY_SECONDS:g} seconds")
        data["ingested_at"] = _z(ingested)
    else:
        data.pop("ingested_at", None)

    asset = data["asset"]
    if not isinstance(asset, Mapping):
        raise EventContractError("asset must be an object")
    if set(asset) - _ASSET_KEYS:
        raise EventContractError("asset has unknown fields")
    _required(asset, ("id", "class", "configuration_id"), "asset")
    for field in ("id", "class", "configuration_id"):
        _bounded_text(asset[field], f"asset.{field}")
    data["asset"] = {field: asset[field] for field in ("id", "class", "configuration_id")}

    context = data["context"]
    if not isinstance(context, Mapping):
        raise EventContractError("context must be an object")
    if set(context) - _CONTEXT_KEYS:
        raise EventContractError("context has unknown fields")
    _required(context, _CONTEXT_REQUIRED, "context")
    clean_context: dict[str, str] = {}
    for key, value in context.items():
        if value is None:
            continue
        clean_context[key] = _bounded_text(value, f"context.{key}")
    data["context"] = clean_context

    source = data["source"]
    if not isinstance(source, Mapping):
        raise EventContractError("source must be an object")
    if set(source) - _SOURCE_KEYS:
        raise EventContractError("source has unknown fields")
    _required(source, ("kind", "id", "sequence"), "source")
    if source["kind"] not in SOURCE_KINDS:
        raise EventContractError(f"source.kind must be one of {sorted(SOURCE_KINDS)}")
    _bounded_text(source["id"], "source.id", MAX_SOURCE_ID)
    sequence = source["sequence"]
    if isinstance(sequence, bool) or not isinstance(sequence, int) or sequence < 0:
        raise EventContractError("source.sequence must be a non-negative integer")
    data["source"] = {"kind": source["kind"], "id": source["id"], "sequence": sequence}

    measurements = data["measurements"]
    if not isinstance(measurements, list) or len(measurements) > MAX_MEASUREMENTS:
        raise EventContractError(f"measurements must be a list of at most {MAX_MEASUREMENTS}")
    if data["event_type"] == "telemetry.observed" and not measurements:
        raise EventContractError("telemetry.observed requires at least one measurement")
    seen_signals: set[str] = set()
    clean_measurements: list[dict[str, Any]] = []
    for index, measurement in enumerate(measurements):
        where = f"measurements[{index}]"
        if not isinstance(measurement, Mapping):
            raise EventContractError(f"{where} must be an object")
        if set(measurement) - _MEASUREMENT_KEYS:
            raise EventContractError(f"{where} has unknown fields")
        _required(measurement, ("signal", "unit", "quality"), where)
        if "value" not in measurement:
            raise EventContractError(f"{where} missing required field: value")
        signal = measurement["signal"]
        if not isinstance(signal, str) or not _SIGNAL.match(signal):
            raise EventContractError(f"{where}.signal must be lower snake_case up to 64 characters")
        if signal in seen_signals:
            raise EventContractError(f"{where}.signal {signal!r} appears twice in one event")
        seen_signals.add(signal)
        value = measurement["value"]
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise EventContractError(f"{where}.value must be numeric")
        if isinstance(value, float) and not math.isfinite(value):
            raise EventContractError(f"{where}.value must be finite")
        if measurement["unit"] not in ALLOWED_UNITS:
            raise EventContractError(f"{where}.unit {measurement['unit']!r} is not controlled")
        if measurement["quality"] not in QUALITIES:
            raise EventContractError(f"{where}.quality is not recognized")
        clean_measurements.append({
            "signal": signal, "value": value,
            "unit": measurement["unit"], "quality": measurement["quality"],
        })
    data["measurements"] = clean_measurements

    if "payload" in data and data["payload"] is not None:
        payload = data["payload"]
        if not isinstance(payload, Mapping):
            raise EventContractError("payload must be an object")
        _check_payload(payload)
        if len(canonical_json(payload).encode("utf-8")) > MAX_PAYLOAD_BYTES:
            raise EventContractError(f"payload is larger than {MAX_PAYLOAD_BYTES} bytes")
        data["payload"] = deepcopy(dict(payload))
    else:
        data.pop("payload", None)

    if len(canonical_json(data).encode("utf-8")) > MAX_EVENT_BYTES:
        raise EventContractError(f"event is larger than {MAX_EVENT_BYTES} bytes")
    data["event_digest"] = event_digest(data)
    return data
