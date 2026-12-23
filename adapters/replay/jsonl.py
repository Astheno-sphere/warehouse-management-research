"""Deterministic JSONL replay adapter for ``warehouse.event/2.0``.

Rules:
- bounded batch size, line size and event count
- corrupt JSON, invalid UTF-8 and contract errors are quarantined explicitly
- duplicate ``event_id`` with the same digest is an idempotent duplicate
- duplicate ``event_id`` with a different digest is a conflict and is rejected
- per-source sequence must increase by exactly one; gaps emit explicit gap rows
- per-source ``occurred_at`` must not go backwards; such rows are rejected
- nothing is coerced to ``good``; nothing is dropped silently

The replay result contains no wall-clock time and no file paths, so the same
input produces the same result and digests on every run.
"""
from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any, Iterable

from contracts.events import EventContractError, SCHEMA_VERSION, digest, validate_event

MAX_BATCH_SIZE = 100
MAX_LINE_BYTES = 16384
MAX_EVENTS = 10000
MAX_REJECTED = 1000

ADAPTER = "replay/jsonl"


class Maturity:
    """Maturity label for this adapter's output. Never read from input or UI."""

    REPLAY = "REPLAY"


def _parse_time(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _reject(rejected: list[dict[str, Any]], line: int | None, kind: str,
            reason: str, event_id: str | None = None) -> None:
    if len(rejected) >= MAX_REJECTED:
        return
    row: dict[str, Any] = {"line": line, "kind": kind, "reason": reason[:300]}
    if event_id:
        row["event_id"] = event_id
    rejected.append(row)


class ReplayAdapter:
    """Replay a JSONL stream through the strict v2 validator into a ledger."""

    def __init__(self, batch_size: int = 50) -> None:
        if isinstance(batch_size, bool) or not isinstance(batch_size, int):
            raise ValueError("batch_size must be an integer")
        if not 1 <= batch_size <= MAX_BATCH_SIZE:
            raise ValueError(f"batch_size must be between 1 and {MAX_BATCH_SIZE}")
        self.batch_size = batch_size

    def replay_lines(self, lines: Iterable[str]) -> dict[str, Any]:
        accepted: list[dict[str, Any]] = []
        rejected: list[dict[str, Any]] = []
        gaps: list[dict[str, Any]] = []
        records: list[dict[str, Any]] = []
        seen: dict[str, str] = {}
        last_sequence: dict[tuple[str, str], int] = {}
        last_time: dict[tuple[str, str], str] = {}
        duplicates = 0
        batches = 0
        lines_seen = 0
        truncated = False
        previous_record: str | None = None

        batch: list[tuple[int, str]] = []

        def process(line_no: int, text: str) -> None:
            nonlocal duplicates, previous_record
            if len(text.encode("utf-8")) > MAX_LINE_BYTES:
                _reject(rejected, line_no, "invalid",
                        f"line exceeds {MAX_LINE_BYTES} bytes")
                return
            try:
                raw = json.loads(text)
            except (ValueError, json.JSONDecodeError) as exc:
                _reject(rejected, line_no, "invalid", f"invalid JSON: {exc}")
                return
            try:
                event = validate_event(raw)
            except EventContractError as exc:
                event_id = raw.get("event_id") if isinstance(raw, dict) else None
                _reject(rejected, line_no, "quarantined", str(exc),
                        event_id if isinstance(event_id, str) else None)
                return
            event_id = event["event_id"]
            prior = seen.get(event_id)
            if prior is not None:
                if prior == event["event_digest"]:
                    duplicates += 1
                    return
                _reject(rejected, line_no, "conflict",
                        "event_id already exists with a different content digest",
                        event_id)
                return
            key = (event["source"]["kind"], event["source"]["id"])
            sequence = event["source"]["sequence"]
            expected = 0 if key not in last_sequence else last_sequence[key] + 1
            if sequence < expected:
                _reject(rejected, line_no, "sequence",
                        f"source sequence {sequence} is not greater than last "
                        f"{last_sequence[key]}; duplicate or reordered event",
                        event_id)
                return
            if sequence > expected:
                gaps.append({
                    "source_kind": key[0], "source_id": key[1],
                    "expected_sequence": expected, "received_sequence": sequence,
                    "before_event_id": event_id,
                })
            if key in last_time and event["occurred_at"] < last_time[key]:
                _reject(rejected, line_no, "out_of_order",
                        f"occurred_at {event['occurred_at']} precedes last source "
                        f"event {last_time[key]}", event_id)
                return
            record_digest = digest({
                "event_id": event_id,
                "event_digest": event["event_digest"],
                "previous_record_digest": previous_record,
            })
            records.append({
                "event_id": event_id,
                "event_digest": event["event_digest"],
                "previous_record_digest": previous_record,
                "record_digest": record_digest,
            })
            previous_record = record_digest
            seen[event_id] = event["event_digest"]
            last_sequence[key] = sequence
            last_time[key] = event["occurred_at"]
            accepted.append(event)

        for line_no, raw_line in enumerate(lines, start=1):
            if lines_seen >= MAX_EVENTS:
                truncated = True
                _reject(rejected, line_no, "limit",
                        f"replay event limit {MAX_EVENTS} exceeded")
                break
            text = raw_line.rstrip("\r\n")
            if not text.strip():
                continue
            lines_seen += 1
            batch.append((line_no, text))
            if len(batch) >= self.batch_size:
                batches += 1
                for item in batch:
                    process(*item)
                batch = []
        if batch:
            batches += 1
            for item in batch:
                process(*item)

        result: dict[str, Any] = {
            "maturity": Maturity.REPLAY,
            "adapter": ADAPTER,
            "schema_version": SCHEMA_VERSION,
            "batch_size": self.batch_size,
            "stats": {
                "lines": lines_seen,
                "batches": batches,
                "accepted": len(accepted),
                "duplicates": duplicates,
                "rejected": len(rejected),
                "gaps": len(gaps),
                "truncated": truncated,
            },
            "accepted": accepted,
            "rejected": rejected,
            "gaps": gaps,
            "ledger": {
                "records": records,
                "head": previous_record,
                "rule": "record_digest = sha256(canonical_json({event_id, event_digest, previous_record_digest}))",
            },
        }
        result["replay_digest"] = digest({
            "schema_version": SCHEMA_VERSION,
            "accepted": [[e["event_id"], e["event_digest"]] for e in accepted],
            "rejected": rejected,
            "gaps": gaps,
            "ledger_head": previous_record,
        })
        return result


def replay_file(path: str | Path, batch_size: int = 50) -> dict[str, Any]:
    """Replay a UTF-8 JSONL file. Invalid UTF-8 lines are quarantined, not fatal."""
    adapter = ReplayAdapter(batch_size=batch_size)
    lines: list[str] = []
    rejected_utf8: list[tuple[int, str]] = []
    with open(path, "rb") as handle:
        for line_no, raw in enumerate(handle, start=1):
            try:
                lines.append(raw.decode("utf-8"))
            except UnicodeDecodeError:
                rejected_utf8.append((line_no, "invalid UTF-8"))
    result = adapter.replay_lines(lines)
    for line_no, reason in rejected_utf8:
        _reject(result["rejected"], line_no, "invalid", reason)
    result["stats"]["rejected"] = len(result["rejected"])
    result["replay_digest"] = digest({
        "schema_version": SCHEMA_VERSION,
        "accepted": [[e["event_id"], e["event_digest"]] for e in result["accepted"]],
        "rejected": result["rejected"],
        "gaps": result["gaps"],
        "ledger_head": result["ledger"]["head"],
    })
    return result


__all__ = [
    "MAX_BATCH_SIZE", "MAX_EVENTS", "MAX_LINE_BYTES", "Maturity",
    "ReplayAdapter", "replay_file",
]
