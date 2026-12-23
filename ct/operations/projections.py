"""Pure, deterministic projections over accepted ``warehouse.event/2.0`` rows.

The projector never runs commands and never reads browser state. Domain
violations (illegal transition, forged gate PASS, blocked release, stale
configuration) fail closed: the event is listed in ``violations`` and does not
change projected state.
"""
from __future__ import annotations

from collections import Counter
from typing import Any, Mapping

from contracts.events import digest
from contracts.states import TransitionError, transition as state_transition
from operations.incident_events import apply_incident_events, evidence_count, after_transition, transition_guard
from operations.maps import handle_map_event, new_map_state
from operations.missions import (
    after_mission_transition, expire_queues, handle_mission_event,
    mission_transition_guard, new_mission_state,
)
from operations.incidents import release_blockers
from operations.registry import ASSET_REGISTRY, HUMAN_APPROVER_ROLES, KNOWN_FAILURE_MODES
from operations.views import (
    GATE_EQUATION, apply_gate, apply_screen, finalize_projection,
)


def project(replay_result: Mapping[str, Any]) -> dict[str, Any]:
    """Turn a replay result into read-only projections with a stable digest."""
    accepted = list(replay_result.get("accepted", []))
    violations: list[dict[str, Any]] = []
    assets: dict[str, dict[str, Any]] = {}
    modes: dict[str, list[dict[str, Any]]] = {}
    observations: dict[str, list[dict[str, Any]]] = {}
    screens: dict[str, list[dict[str, Any]]] = {}
    orders: dict[str, dict[str, Any]] = {}
    missions: dict[str, dict[str, Any]] = {}
    incidents: dict[str, dict[str, Any]] = {}
    evidence_counts: Counter[str] = Counter()
    event_index: list[dict[str, Any]] = []
    mission_state = new_mission_state()
    map_state = new_map_state()

    def violate(event: Mapping[str, Any], reason: str) -> None:
        violations.append({"event_id": event.get("event_id"),
                           "event_type": event.get("event_type"),
                           "reason": reason})

    def asset_of(event: Mapping[str, Any]) -> dict[str, Any] | None:
        given = event["asset"]
        aid = given["id"]
        record = assets.get(aid)
        if record is not None:
            if given["configuration_id"] != record["configuration_id"]:
                violate(event, "asset configuration_id does not match the registered "
                               "baseline; stale configuration event rejected")
                return None
            if event["occurred_at"] > record["last_seen"]:
                record["last_seen"] = event["occurred_at"]
            return record
        registry = ASSET_REGISTRY.get(aid, {})
        record = {
            "asset_id": aid, "class": given["class"],
            "configuration_id": given["configuration_id"],
            "location_id": event["context"].get("location_id"),
            "area_id": event["context"].get("area_id"),
            "registry_match": (not registry
                               or registry.get("configuration_id") == given["configuration_id"]),
            "current_mode": event["context"].get("mode", "unknown"),
            "first_seen": event["occurred_at"], "last_seen": event["occurred_at"],
        }
        assets[aid] = record
        modes.setdefault(aid, [])
        observations.setdefault(aid, [])
        screens.setdefault(aid, [])
        return record

    for event in accepted:
        etype = event["event_type"]
        eid = event["event_id"]
        at = event["occurred_at"]
        context = event.get("context", {})
        payload = event.get("payload") or {}
        expire_queues(mission_state, at)
        evidence_counts[event["evidence_status"]] += 1
        event_index.append({
            "event_id": eid, "event_type": etype, "occurred_at": at,
            "asset_id": event["asset"]["id"],
            "correlation_id": event["correlation_id"],
            "incident_id": context.get("incident_id"),
            "evidence_status": event["evidence_status"],
        })

        if etype == "order.created":
            order_id = context.get("order_id")
            if not order_id:
                violate(event, "order.created requires context.order_id")
                continue
            if order_id in orders:
                violate(event, "duplicate order.created for the same order_id")
                continue
            orders[order_id] = {
                "order_id": order_id, "correlation_id": event["correlation_id"],
                "created_at": at, "location_id": context.get("location_id"),
                "area_id": context.get("area_id"), "mission_ids": [],
                "state": "queued",
            }
            continue

        if etype == "mission.created":
            asset = asset_of(event)
            if asset is None:
                continue
            mission_id = context.get("mission_id")
            order_id = context.get("order_id")
            if not mission_id or not order_id:
                violate(event, "mission.created requires context.mission_id and order_id")
                continue
            if mission_id in missions:
                violate(event, "duplicate mission.created for the same mission_id")
                continue
            if order_id not in orders:
                violate(event, "mission references an unknown order")
                continue
            missions[mission_id] = {
                "mission_id": mission_id, "order_id": order_id,
                "asset_id": asset["asset_id"],
                "configuration_id": asset["configuration_id"],
                "state": "queued", "created_at": at,
                "history": [{"to": "queued", "at": at, "event_id": eid}],
            }
            orders[order_id]["mission_ids"].append(mission_id)
            continue

        if etype == "mission.transition":
            asset = asset_of(event)
            if asset is None:
                continue
            mission_id = context.get("mission_id") or payload.get("mission_id")
            mission = missions.get(mission_id) if isinstance(mission_id, str) else None
            if mission is None:
                violate(event, "mission.transition references an unknown mission")
                continue
            target = payload.get("to")
            if_state = payload.get("if_state")
            if not isinstance(target, str):
                violate(event, "mission.transition requires payload.to")
                continue
            try:
                state_transition("mission", mission["state"], target,
                                 if_state if isinstance(if_state, str) else None)
            except TransitionError as exc:
                violate(event, str(exc))
                continue
            guard = mission_transition_guard(mission, target, at, mission_state)
            if guard:
                violate(event, guard)
                continue
            mission["history"].append({
                "from": mission["state"], "to": target, "at": at, "event_id": eid,
            })
            mission["state"] = target
            after_mission_transition(mission, target, at, eid, payload, mission_state)
            continue

        if etype == "asset.mode.changed":
            asset = asset_of(event)
            if asset is None:
                continue
            target = payload.get("to")
            if not isinstance(target, str) or not target:
                violate(event, "asset.mode.changed requires payload.to")
                continue
            if_state = payload.get("if_state")
            if isinstance(if_state, str) and if_state != asset["current_mode"]:
                violate(event, f"asset.mode.changed compare-and-set mismatch: "
                               f"if_state={if_state!r}, current={asset['current_mode']!r}")
                continue
            asset["current_mode"] = target
            modes.setdefault(asset["asset_id"], []).append({
                "mode": target, "at": at, "event_id": eid,
                "evidence_status": event["evidence_status"],
            })
            continue

        if etype == "telemetry.observed":
            asset = asset_of(event)
            if asset is None:
                continue
            observations.setdefault(asset["asset_id"], []).append({
                "event_id": eid, "occurred_at": at,
                "observed_at": event["observed_at"],
                "evidence_status": event["evidence_status"],
                "source": event["source"],
                "context": {k: v for k, v in context.items()
                            if k in ("order_id", "mission_id", "mode", "zone_id")},
                "measurements": event["measurements"],
            })
            continue

        if etype == "screen.calculated":
            asset = asset_of(event)
            if asset is not None:
                apply_screen(event, asset, screens, violate)
            continue

        if etype == "incident.opened":
            asset = asset_of(event)
            if asset is None:
                continue
            incident_id = context.get("incident_id")
            failure_mode = payload.get("failure_mode")
            if not incident_id:
                violate(event, "incident.opened requires context.incident_id")
                continue
            if failure_mode not in KNOWN_FAILURE_MODES:
                violate(event, f"unknown failure_mode {failure_mode!r}; route to human triage")
                continue
            active = [inc for inc in incidents.values()
                      if inc["asset_id"] == asset["asset_id"]
                      and inc["failure_mode"] == failure_mode
                      and inc["state"] not in ("monitoring", "closed")]
            if active:
                active[0]["deduplicated_events"].append(eid)
                continue
            if incident_id in incidents:
                violate(event, "incident_id already exists")
                continue
            assumptions = payload.get("assumptions", [])
            required = payload.get("required_validation", [])
            if not isinstance(assumptions, list) or not isinstance(required, list):
                violate(event, "assumptions and required_validation must be lists")
                continue
            incidents[incident_id] = {
                "incident_id": incident_id,
                "fracas_id": context.get("fracas_id") or payload.get("fracas_id"),
                "failure_mode": failure_mode,
                "asset_id": asset["asset_id"], "asset_class": asset["class"],
                "configuration_id": asset["configuration_id"],
                "location_id": context.get("location_id"),
                "area_id": context.get("area_id"),
                "correlation_id": event["correlation_id"],
                "state": "detected", "opened_at": at,
                "history": [{"to": "detected", "at": at, "event_id": eid}],
                "notes": [], "verifications": [], "approvals": [], "gates": [],
                "deduplicated_events": [],
                "assumptions": [a for a in assumptions if isinstance(a, Mapping)],
                "required_validation": [str(r) for r in required],
                "gate": None, "screens": [], "evidence_window": None,
                "equation": GATE_EQUATION,
                "released_at": None,
            }
            continue

        if etype == "engineering.note":
            incident_id = context.get("incident_id") or payload.get("incident_id")
            incident = incidents.get(incident_id) if isinstance(incident_id, str) else None
            if incident is None:
                violate(event, "engineering.note references an unknown incident")
                continue
            text = payload.get("text")
            if not isinstance(text, str) or not text.strip():
                violate(event, "engineering.note requires non-empty payload.text")
                continue
            incident["notes"].append({
                "note_id": payload.get("note_id") or eid,
                "text": text, "author": str(payload.get("author", "")),
                "at": at, "event_id": eid,
                "evidence_status": event["evidence_status"],
            })
            continue

        if etype == "gate.evaluated":
            incident_id = context.get("incident_id") or payload.get("incident_id")
            incident = incidents.get(incident_id) if isinstance(incident_id, str) else None
            if incident is None:
                violate(event, "gate.evaluated references an unknown incident")
            else:
                apply_gate(event, incident, violate)
            continue

        if etype == "verification.recorded":
            incident_id = context.get("incident_id") or payload.get("incident_id")
            incident = incidents.get(incident_id) if isinstance(incident_id, str) else None
            if incident is None:
                violate(event, "verification.recorded references an unknown incident")
                continue
            method = payload.get("method")
            result = payload.get("result")
            if not isinstance(method, str) or not method:
                violate(event, "verification.recorded requires payload.method")
                continue
            if result not in ("pass", "fail"):
                violate(event, "verification.recorded payload.result must be pass or fail")
                continue
            incident["verifications"].append({
                "verification_id": payload.get("verification_id") or eid,
                "method": method, "result": result, "at": at,
                "event_id": eid,
                "artifact_digest": str(payload.get("artifact_digest", "")),
                "evidence_status": event["evidence_status"],
            })
            continue

        if etype == "approval.recorded":
            incident_id = context.get("incident_id") or payload.get("incident_id")
            incident = incidents.get(incident_id) if isinstance(incident_id, str) else None
            if incident is None:
                violate(event, "approval.recorded references an unknown incident")
                continue
            approver = payload.get("approver")
            role = payload.get("role")
            decision = payload.get("decision")
            if not isinstance(approver, str) or not approver:
                violate(event, "approval.recorded requires payload.approver")
                continue
            if not isinstance(role, str) or not role:
                violate(event, "approval.recorded requires payload.role")
                continue
            if decision not in ("approved", "rejected"):
                violate(event, "approval.recorded payload.decision must be approved or rejected")
                continue
            incident["approvals"].append({
                "approval_id": payload.get("approval_id") or eid,
                "approver": approver, "role": role, "decision": decision,
                "human": role in HUMAN_APPROVER_ROLES, "at": at,
                "event_id": eid, "evidence_status": event["evidence_status"],
            })
            continue

        if etype == "incident.transition":
            incident_id = context.get("incident_id") or payload.get("incident_id")
            incident = incidents.get(incident_id) if isinstance(incident_id, str) else None
            if incident is None:
                violate(event, "incident.transition references an unknown incident")
                continue
            target = payload.get("to")
            if_state = payload.get("if_state")
            if not isinstance(target, str):
                violate(event, "incident.transition requires payload.to")
                continue
            current = incident["state"]
            try:
                state_transition("incident", current, target,
                                 if_state if isinstance(if_state, str) else None)
            except TransitionError as exc:
                violate(event, str(exc))
                continue
            if target == "diagnosed" and current == "verified":
                last = incident["verifications"][-1] if incident["verifications"] else None
                if not last or last["result"] != "fail":
                    violate(event, "verified -> diagnosed needs a failed verification")
                    continue
            guard = transition_guard(incident, current, target, payload, at)
            if guard:
                violate(event, guard)
                continue
            if target == "released":
                blockers = release_blockers(
                    incident, incident["gates"][-1] if incident["gates"] else None,
                    incident["notes"], incident["verifications"],
                    incident["approvals"], evidence_count=evidence_count(event_index, incident))
                if blockers:
                    violate(event, "release blocked: " + "; ".join(blockers))
                    continue
            incident["history"].append({
                "from": current, "to": target, "at": at, "event_id": eid,
            })
            incident["state"] = target
            after_transition(incident, current, target, at, eid, payload)
            continue

        if etype in ("incident.alias.bound", "incident.comment.recorded",
                     "incident.attachment.recorded", "repair.action.recorded"):
            continue
        if etype in ("mission.queued", "mission.workflow.frozen", "dispatch.requested"):
            handle_mission_event(event, missions, mission_state, violate)
            continue
        if etype in ("map.published", "map.zone.defined", "zone.state.changed"):
            handle_map_event(event, map_state, violate)
            continue
        if etype == "pose.observed":
            if asset_of(event) is None:
                continue
            handle_map_event(event, map_state, violate)
            continue
        violate(event, f"no projection handler for event_type {etype}")
    apply_incident_events(accepted, incidents, violate)
    return finalize_projection(
        replay_result, assets=assets, modes=modes, observations=observations,
        orders=orders, missions=missions, incidents=incidents, screens=screens,
        event_index=event_index, evidence_counts=evidence_counts,
        mission_state=mission_state, map_state=map_state, violations=violations)
