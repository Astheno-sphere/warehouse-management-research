"""Phase 3 mission queue, frozen workflow and single-dispatch rules (replay only).

Deterministic and fail-closed: queue rank order, TTL expiry, late cancellation,
idempotent dispatch retry and frozen workflow definitions. No wall clock, no
network, no command plane.
"""
from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any, Mapping

from contracts.events import digest
from contracts.states import TransitionError, transition as state_transition

DEFAULT_TTL_SEC = 900
MIN_TTL_SEC = 1
MAX_TTL_SEC = 24 * 60 * 60
MAX_QUEUE_ID = 64
MAX_WORKFLOW_STEPS = 20
MAX_STEP_CHARS = 128
TERMINAL_MISSION_STATES = frozenset({"completed", "failed", "cancelled"})


def _time(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _z(moment: datetime) -> str:
    return moment.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _plain(value: Any, limit: int) -> bool:
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        return False
    return not any(ord(ch) < 32 or ord(ch) == 127 for ch in value)


def new_mission_state() -> dict[str, Any]:
    return {"entries": [], "by_mission": {}, "dispatches": {}, "workflows": {}}


def expire_queues(state: dict[str, Any], now: str) -> None:
    """Mark queued entries expired when ``now`` reaches their TTL boundary."""
    for entry in state["entries"]:
        if entry["state"] == "queued" and entry["expires_at"] <= now:
            entry["state"] = "expired"
            entry["expired_at"] = entry["expires_at"]
            entry["expired_detected_at"] = now


def _live_in_queue(state: Mapping[str, Any], queue_id: str) -> list[dict[str, Any]]:
    return [e for e in state["entries"]
            if e["queue_id"] == queue_id and e["state"] == "queued"]


def _mission_id(event: Mapping[str, Any], payload: Mapping[str, Any]) -> str | None:
    value = payload.get("mission_id") or event["context"].get("mission_id")
    return value if isinstance(value, str) else None


def handle_mission_event(event: Mapping[str, Any], missions: dict[str, dict[str, Any]],
                         state: dict[str, Any], violate) -> None:
    etype = event["event_type"]
    eid = event["event_id"]
    at = event["occurred_at"]
    payload = event.get("payload") or {}
    mission_id = _mission_id(event, payload)
    mission = missions.get(mission_id) if mission_id else None
    if mission is None:
        violate(event, f"{etype} references an unknown mission")
        return

    if etype == "mission.queued":
        queue_id = payload.get("queue_id")
        rank = payload.get("rank")
        ttl_sec = payload.get("ttl_sec", DEFAULT_TTL_SEC)
        if not _plain(queue_id, MAX_QUEUE_ID):
            violate(event, "mission.queued needs payload.queue_id (plain text up to 64 characters)")
            return
        if isinstance(rank, bool) or not isinstance(rank, int) or rank < 1:
            violate(event, "mission.queued needs a positive integer payload.rank")
            return
        if isinstance(ttl_sec, bool) or not isinstance(ttl_sec, int) \
                or not MIN_TTL_SEC <= ttl_sec <= MAX_TTL_SEC:
            violate(event, f"mission.queued payload.ttl_sec must be an integer between "
                           f"{MIN_TTL_SEC} and {MAX_TTL_SEC}")
            return
        if mission["state"] != "queued":
            violate(event, "mission.queued requires a mission in state queued")
            return
        prior = state["by_mission"].get(mission_id)
        if prior is not None:
            if (prior["queue_id"], prior["rank"], prior["ttl_sec"]) != (queue_id, rank, ttl_sec):
                violate(event, "mission already has a different queue entry; conflict rejected")
            return
        for other in _live_in_queue(state, queue_id):
            if other["rank"] == rank:
                violate(event, f"queue rank {rank} in {queue_id!r} is already held by "
                               f"mission {other['mission_id']!r}")
                return
        expires_at = _z(_time(at) + timedelta(seconds=ttl_sec))
        entry = {
            "queue_id": queue_id, "mission_id": mission_id,
            "order_id": mission["order_id"], "asset_id": mission["asset_id"],
            "rank": rank, "ttl_sec": ttl_sec,
            "enqueued_at": at, "expires_at": expires_at,
            "state": "queued", "dispatched_at": None, "dispatch_id": None,
            "cancelled_at": None, "expired_at": None, "expired_detected_at": None,
            "evidence_status": event["evidence_status"],
        }
        state["entries"].append(entry)
        state["by_mission"][mission_id] = entry
        return

    if etype == "mission.workflow.frozen":
        workflow_id = payload.get("workflow_id")
        version = payload.get("version")
        steps = payload.get("steps")
        if not _plain(workflow_id, MAX_QUEUE_ID):
            violate(event, "mission.workflow.frozen needs payload.workflow_id")
            return
        if not _plain(version, 32):
            violate(event, "mission.workflow.frozen needs payload.version")
            return
        if not isinstance(steps, list) or not 1 <= len(steps) <= MAX_WORKFLOW_STEPS \
                or not all(_plain(step, MAX_STEP_CHARS) for step in steps):
            violate(event, "mission.workflow.frozen needs 1 to 20 plain-text steps")
            return
        definition = {"workflow_id": workflow_id, "version": version,
                      "steps": list(steps)}
        definition_digest = digest(definition)
        prior = state["workflows"].get(workflow_id)
        if prior is not None:
            if prior["digest"] != definition_digest:
                violate(event, "workflow definition is frozen; different content rejected")
                return
        else:
            state["workflows"][workflow_id] = {
                **definition, "digest": definition_digest,
                "frozen_at": at, "event_id": eid,
                "evidence_status": event["evidence_status"],
            }
        current = mission.get("workflow")
        if current is not None:
            if current["digest"] != definition_digest:
                violate(event, "mission workflow is already frozen with a different definition")
            return
        mission["workflow"] = {"workflow_id": workflow_id, "version": version,
                               "digest": definition_digest, "frozen_at": at}
        return

    if etype == "dispatch.requested":
        dispatch_id = payload.get("dispatch_id")
        if not _plain(dispatch_id, 64):
            violate(event, "dispatch.requested needs payload.dispatch_id")
            return
        prior = state["dispatches"].get(dispatch_id)
        if prior is not None:
            if prior["mission_id"] != mission_id:
                violate(event, f"dispatch_id {dispatch_id!r} is already used for mission "
                               f"{prior['mission_id']!r}; conflict rejected")
            return
        if mission["state"] != "queued":
            violate(event, "mission is not queued; one dispatch only")
            return
        entry = state["by_mission"].get(mission_id)
        if entry is not None:
            if entry["state"] == "expired":
                violate(event, f"queue entry expired at {entry['expires_at']}; dispatch rejected")
                return
            if entry["state"] == "cancelled":
                violate(event, "queue entry was cancelled; dispatch rejected")
                return
            if entry["state"] == "dispatched":
                violate(event, "mission already dispatched; one dispatch only")
                return
            ahead = [e for e in _live_in_queue(state, entry["queue_id"])
                     if e["rank"] < entry["rank"]]
            if ahead:
                first = min(ahead, key=lambda e: (e["rank"], e["mission_id"]))
                violate(event, f"queue rank order violated: mission {first['mission_id']!r} "
                               f"(rank {first['rank']}) is ahead of rank {entry['rank']}")
                return
        if_state = payload.get("if_state")
        try:
            state_transition("mission", mission["state"], "starting",
                             if_state if isinstance(if_state, str) else None)
        except TransitionError as exc:
            violate(event, str(exc))
            return
        mission["history"].append({"from": "queued", "to": "starting",
                                   "at": at, "event_id": eid})
        mission["state"] = "starting"
        mission["dispatch_id"] = dispatch_id
        if entry is not None:
            entry["state"] = "dispatched"
            entry["dispatched_at"] = at
            entry["dispatch_id"] = dispatch_id
        state["dispatches"][dispatch_id] = {
            "dispatch_id": dispatch_id, "mission_id": mission_id,
            "order_id": mission["order_id"], "asset_id": mission["asset_id"],
            "queue_id": entry["queue_id"] if entry else None,
            "rank": entry["rank"] if entry else None,
            "at": at, "event_id": eid, "evidence_status": event["evidence_status"],
        }
        return


def mission_transition_guard(mission: Mapping[str, Any], target: str, at: str,
                             state: Mapping[str, Any]) -> str | None:
    entry = state["by_mission"].get(mission["mission_id"])
    if entry is None:
        return None
    if target == "cancelled" and entry["state"] == "expired":
        return (f"late cancellation rejected: queue entry expired at "
                f"{entry['expires_at']} before {at}")
    if target == "starting" and entry["state"] == "expired":
        return f"queue entry expired at {entry['expires_at']}; dispatch rejected"
    return None


def after_mission_transition(mission: dict[str, Any], target: str, at: str,
                             event_id: str, payload: Mapping[str, Any],
                             state: dict[str, Any]) -> None:
    entry = state["by_mission"].get(mission["mission_id"])
    if entry is None:
        return
    if target == "starting" and entry["state"] == "queued":
        entry["state"] = "dispatched"
        entry["dispatched_at"] = at
        entry["dispatch_id"] = payload.get("dispatch_id")
    if target == "cancelled" and entry["state"] == "queued":
        entry["state"] = "cancelled"
        entry["cancelled_at"] = at
        entry["cancelled_event_id"] = event_id


def finalize_missions(missions: Mapping[str, Mapping[str, Any]],
                      state: dict[str, Any], last_at: str | None,
                      event_index: list[Mapping[str, Any]]) -> dict[str, Any]:
    if last_at is not None:
        expire_queues(state, last_at)
    status_of = {row["event_id"]: row.get("evidence_status") for row in event_index}
    for mission in missions.values():
        mission["queue_entry"] = state["by_mission"].get(mission["mission_id"])
        mission.setdefault("workflow", None)
        mission.setdefault("dispatch_id", None)

    completed: list[dict[str, Any]] = []
    for mission_id in sorted(missions):
        mission = missions[mission_id]
        if mission["state"] != "completed":
            continue
        history = mission.get("history", [])
        completed_at = history[-1]["at"] if history else None
        completed_event = history[-1]["event_id"] if history else None
        entry = state["by_mission"].get(mission_id)
        dispatched_at = entry["dispatched_at"] if entry else None
        queue_wait = None
        if entry and dispatched_at:
            queue_wait = round((_time(dispatched_at) - _time(entry["enqueued_at"])).total_seconds(), 3)
        service = None
        if dispatched_at and completed_at:
            service = round((_time(completed_at) - _time(dispatched_at)).total_seconds(), 3)
        completed.append({
            "mission_id": mission_id, "order_id": mission["order_id"],
            "asset_id": mission["asset_id"], "completed_at": completed_at,
            "queue_wait_sec": queue_wait, "service_sec": service,
            "evidence_status": status_of.get(completed_event, "UNKNOWN"),
        })

    orders_completed = 0
    for order in {m["order_id"] for m in missions.values()}:
        rows = [m for m in missions.values() if m["order_id"] == order]
        if rows and all(m["state"] in TERMINAL_MISSION_STATES for m in rows) \
                and any(m["state"] == "completed" for m in rows):
            orders_completed += 1

    return {
        "queues": sorted(state["entries"],
                         key=lambda e: (e["queue_id"], e["rank"], e["mission_id"])),
        "dispatches": sorted(state["dispatches"].values(),
                             key=lambda d: (d["at"], d["dispatch_id"])),
        "workflows": [state["workflows"][k] for k in sorted(state["workflows"])],
        "completed_work": completed,
        "orders_completed": orders_completed,
    }
