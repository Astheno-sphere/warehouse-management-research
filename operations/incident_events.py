"""Incident event pass: snapshot, aliases, comments, attachments, repair, guards.

Deterministic and replay-only. Text from comments or filenames is data and is
never executed or treated as an instruction. No attachment blob is stored.
"""
from __future__ import annotations

import math
import re
from datetime import datetime
from typing import Any, Mapping

from contracts.events import digest
from operations.registry import ASSET_REGISTRY

MIN_EFFECTIVENESS_WINDOW_MIN = 60
MAX_EFFECTIVENESS_WINDOW_MIN = 24 * 60
MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024
MAX_COMMENT_CHARS = 500
MAX_TEXT_CHARS = 128

ALLOWED_MEDIA_TYPES = frozenset({
    "image/png", "image/jpeg", "image/webp", "application/pdf",
    "text/plain", "application/json", "video/mp4",
})
REPAIR_STATUSES = frozenset({"proposed", "applied", "failed"})
_SHA256 = re.compile(r"^[0-9a-f]{64}$")


def _time(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _plain(value: Any) -> bool:
    if not isinstance(value, str):
        return False
    for ch in value:
        if ord(ch) == 127:
            return False
        if ord(ch) < 32 and ch not in ("\t", "\n"):
            return False
    return True


def _bounded(value: Any, limit: int) -> bool:
    return _plain(value) and 0 < len(value.strip()) and len(value) <= limit


def _ids(event: Mapping[str, Any], payload: Mapping[str, Any]) -> str | None:
    value = event["context"].get("incident_id") or payload.get("incident_id")
    return value if isinstance(value, str) else None


def transition_guard(incident: Mapping[str, Any], current: str, target: str,
                     payload: Mapping[str, Any], at: str) -> str | None:
    """Extra deterministic guards for recurrence reopen and FRACAS closure."""
    if current == "monitoring" and target == "detected":
        reason = payload.get("reason")
        if not _bounded(reason, 300):
            return ("recurrence reopen needs payload.reason (plain text up to "
                    "300 characters)")
        return None
    if current == "monitoring" and target == "closed":
        window = payload.get("effectiveness_window_min")
        if isinstance(window, bool) or not isinstance(window, (int, float)) \
                or not math.isfinite(window):
            return ("closure needs numeric payload.effectiveness_window_min; "
                    "a repair note alone cannot close an incident")
        if not MIN_EFFECTIVENESS_WINDOW_MIN <= window <= MAX_EFFECTIVENESS_WINDOW_MIN:
            return (f"closure effectiveness_window_min must be between "
                    f"{MIN_EFFECTIVENESS_WINDOW_MIN} and "
                    f"{MAX_EFFECTIVENESS_WINDOW_MIN} minutes")
        released_at = incident.get("released_at")
        if not released_at:
            return "closure needs a prior release timestamp"
        elapsed = (_time(at) - _time(released_at)).total_seconds() / 60.0
        if elapsed < window:
            return (f"closure effectiveness window not elapsed: {elapsed:g} min "
                    f"since release is less than {window:g} min")
        return None
    return None


def after_transition(incident: dict[str, Any], current: str, target: str,
                     at: str, event_id: str, payload: Mapping[str, Any]) -> None:
    """Update release and recurrence bookkeeping after a legal transition."""
    if target == "monitoring" and current == "released":
        incident["released_at"] = at
    if target == "detected" and current == "monitoring":
        incident.setdefault("recurrences", []).append(
            {"at": at, "event_id": event_id, "reason": payload.get("reason")})
        incident["released_at"] = None


def evidence_count(event_index: list[Mapping[str, Any]],
                   incident: Mapping[str, Any]) -> int:
    """Count telemetry and screen rows for the incident asset in the window."""
    return sum(
        1 for row in event_index
        if row["asset_id"] == incident["asset_id"]
        and row["event_type"] in ("telemetry.observed", "screen.calculated"))


def apply_incident_events(accepted: list[Mapping[str, Any]],
                          incidents: dict[str, dict[str, Any]],
                          violate) -> dict[str, str]:
    """Second ordered pass for alias, comment, attachment and repair events.

    Returns the alias map ``alias_id -> incident_id``.
    """
    aliases: dict[str, str] = {}
    for incident in incidents.values():
        for key in ("aliases", "comments", "attachments", "repair_actions",
                    "recurrences"):
            incident.setdefault(key, [])
    for event in accepted:
        etype = event["event_type"]
        eid = event["event_id"]
        at = event["occurred_at"]
        context = event.get("context", {})
        payload = event.get("payload") or {}

        if etype == "incident.opened":
            incident = next((inc for inc in incidents.values()
                             if inc["history"] and inc["history"][0]["event_id"] == eid),
                            None)
            if incident is None:
                continue
            given = event["asset"]
            registry = ASSET_REGISTRY.get(given["id"], {})
            snapshot = {
                "asset_id": given["id"], "asset_class": given["class"],
                "configuration_id": given["configuration_id"],
                "registry_configuration_id": registry.get("configuration_id"),
                "registry_match": (not registry or registry.get("configuration_id")
                                   == given["configuration_id"]),
                "mode": context.get("mode", "unknown"),
                "zone_id": context.get("zone_id"),
                "location_id": context.get("location_id"),
                "area_id": context.get("area_id"),
                "captured_at": at,
                "evidence_status": event["evidence_status"],
            }
            snapshot["snapshot_digest"] = digest(snapshot)
            incident["config_snapshot"] = snapshot
            continue

        if etype not in ("incident.alias.bound", "incident.comment.recorded",
                         "incident.attachment.recorded", "repair.action.recorded"):
            continue
        incident_id = _ids(event, payload)
        incident = incidents.get(incident_id) if incident_id else None
        if incident is None:
            violate(event, f"{etype} references an unknown incident")
            continue

        if etype == "incident.alias.bound":
            alias_id = payload.get("alias_id")
            source_system = payload.get("source_system")
            if not _bounded(alias_id, MAX_TEXT_CHARS):
                violate(event, "alias binding needs payload.alias_id (plain text "
                               "up to 128 characters)")
                continue
            if not _bounded(source_system, MAX_TEXT_CHARS):
                violate(event, "alias binding needs payload.source_system")
                continue
            prior = aliases.get(alias_id)
            if prior is not None:
                if prior != incident_id:
                    violate(event, f"alias {alias_id!r} is already bound to "
                                   f"{prior!r}; alias conflict rejected")
                continue
            aliases[alias_id] = incident_id
            incident["aliases"].append({
                "alias_id": alias_id, "source_system": source_system,
                "at": at, "event_id": eid, "evidence_status": event["evidence_status"],
            })
            continue

        if etype == "incident.comment.recorded":
            comment_id = payload.get("comment_id") or eid
            text = payload.get("text")
            author = payload.get("author")
            if not _bounded(comment_id, MAX_TEXT_CHARS):
                violate(event, "comment needs a bounded comment_id")
                continue
            if not _bounded(text, MAX_COMMENT_CHARS):
                violate(event, f"comment text must be plain text up to "
                               f"{MAX_COMMENT_CHARS} characters")
                continue
            if not _bounded(author, MAX_TEXT_CHARS):
                violate(event, "comment needs a bounded payload.author")
                continue
            prior = next((c for c in incident["comments"]
                          if c["comment_id"] == comment_id), None)
            if prior is not None:
                if prior["text"] != text or prior["author"] != author:
                    violate(event, "comment_id already exists with different text; "
                                   "comments are immutable")
                continue
            incident["comments"].append({
                "comment_id": comment_id, "text": text, "author": author,
                "at": at, "event_id": eid, "evidence_status": event["evidence_status"],
            })
            continue

        if etype == "incident.attachment.recorded":
            attachment_id = payload.get("attachment_id") or eid
            filename = payload.get("filename")
            media_type = payload.get("media_type")
            size_bytes = payload.get("size_bytes")
            sha256 = payload.get("sha256")
            declared = payload.get("declared_sha256")
            if not _bounded(attachment_id, MAX_TEXT_CHARS):
                violate(event, "attachment needs a bounded attachment_id")
                continue
            if (not isinstance(filename, str) or not filename
                    or len(filename) > MAX_TEXT_CHARS or not _plain(filename)
                    or "/" in filename or "\\" in filename or ".." in filename
                    or filename.startswith(".")):
                violate(event, "attachment filename must be a plain basename without "
                               "path separators or traversal")
                continue
            if media_type not in ALLOWED_MEDIA_TYPES:
                violate(event, "attachment media_type is not in the allowed list")
                continue
            if isinstance(size_bytes, bool) or not isinstance(size_bytes, int) \
                    or not 1 <= size_bytes <= MAX_ATTACHMENT_BYTES:
                violate(event, f"attachment size_bytes must be an integer between 1 "
                               f"and {MAX_ATTACHMENT_BYTES}")
                continue
            if not isinstance(sha256, str) or not _SHA256.match(sha256):
                violate(event, "attachment needs a lowercase hex sha256 digest")
                continue
            if declared is not None and declared != sha256:
                violate(event, "attachment sha256 does not match declared_sha256; "
                               "content mismatch rejected")
                continue
            prior = next((a for a in incident["attachments"]
                          if a["attachment_id"] == attachment_id), None)
            if prior is not None:
                if prior["sha256"] != sha256 or prior["size_bytes"] != size_bytes:
                    violate(event, "attachment_id already exists with different "
                                   "digest or size; conflict rejected")
                continue
            incident["attachments"].append({
                "attachment_id": attachment_id, "filename": filename,
                "media_type": media_type, "size_bytes": size_bytes,
                "sha256": sha256, "content_stored": False,
                "at": at, "event_id": eid, "evidence_status": event["evidence_status"],
            })
            continue

        if etype == "repair.action.recorded":
            action_id = payload.get("action_id") or eid
            action = payload.get("action")
            author = payload.get("author")
            status = payload.get("status", "applied")
            if not _bounded(action_id, MAX_TEXT_CHARS):
                violate(event, "repair action needs a bounded action_id")
                continue
            if not _bounded(action, MAX_COMMENT_CHARS):
                violate(event, "repair action needs payload.action up to "
                               f"{MAX_COMMENT_CHARS} characters")
                continue
            if not _bounded(author, MAX_TEXT_CHARS):
                violate(event, "repair action needs a bounded payload.author")
                continue
            if status not in REPAIR_STATUSES:
                violate(event, "repair action status must be proposed, applied or failed")
                continue
            prior = next((r for r in incident["repair_actions"]
                          if r["action_id"] == action_id), None)
            if prior is not None:
                if prior["action"] != action or prior["status"] != status:
                    violate(event, "action_id already exists with different content")
                continue
            incident["repair_actions"].append({
                "action_id": action_id, "action": action, "author": author,
                "status": status, "at": at, "event_id": eid,
                "evidence_status": event["evidence_status"],
            })
            continue

    return aliases
