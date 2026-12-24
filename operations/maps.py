"""Phase 4 map identity, pose replay, zone and traffic overlays (replay only).

Deterministic and fail-closed. A map version is immutable and content-addressed
by a SHA-256 digest. A pose carries the map identity it was observed against.
A pose that references an unknown map, an unknown or superseded version, a
mismatched digest or a position outside the map is rejected as a violation and
stays visible in ``quarantined_poses``. No wrong-map pose changes the projected
pose or zone occupancy.

Zone state is a presentation overlay only. It is never a certified safety
function. No wall clock, no network, no command plane.
"""
from __future__ import annotations

import math
from typing import Any, Mapping

from contracts.events import digest

MAX_MAP_ID = 64
MAX_VERSION = 32
MAX_AREA_ID = 64
MAX_ZONE_ID = 64
MAX_AREAS = 32
MAX_MAP_M = 1000.0

ZONE_KINDS = frozenset({
    "aisle", "staging", "charging", "cold_chain", "maintenance",
    "safety_boundary",
})
ZONE_STATES = frozenset({"clear", "congested", "maintenance", "restricted"})
SAFETY_NOTE = ("Zone state and traffic overlays are presentation data. "
               "They are not a certified safety function.")

_HEX = frozenset("0123456789abcdef")


def _finite(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if not math.isfinite(value):
        return None
    return float(value)


def _plain(value: Any, limit: int) -> bool:
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        return False
    return not any(ord(ch) < 32 or ord(ch) == 127 for ch in value)


def _sha256(value: Any) -> bool:
    return (isinstance(value, str) and len(value) == 64
            and all(ch in _HEX for ch in value))


def map_content_digest(map_id: str, version: str, width_m: float,
                        height_m: float, areas: list[str]) -> str:
    """Content address of one immutable map version metadata record."""
    return digest({
        "map_id": map_id, "version": version,
        "width_m": width_m, "height_m": height_m,
        "areas": sorted(areas),
    })


def new_map_state() -> dict[str, Any]:
    return {
        "maps": {},        # map_id -> {"versions": {version: record}, "active": version}
        "zones": {},       # (map_id, zone_id) -> world zone record
        "poses": {},       # asset_id -> current pose record with history
        "quarantined": [],
    }


def _active_map(state: Mapping[str, Any], map_id: str) -> dict[str, Any] | None:
    bucket = state["maps"].get(map_id)
    if bucket is None:
        return None
    return bucket["versions"][bucket["active"]]


def _identity_guard(state: Mapping[str, Any], event: Mapping[str, Any],
                    payload: Mapping[str, Any], what: str) -> dict[str, Any] | None:
    """Check an event's map_id/map_version/map_digest against the active map."""
    map_id = payload.get("map_id")
    version = payload.get("map_version")
    given_digest = payload.get("map_digest")
    if not _plain(map_id, MAX_MAP_ID):
        return None
    if not _plain(version, MAX_VERSION):
        return None
    bucket = state["maps"].get(map_id)
    if bucket is None:
        return None
    if version not in bucket["versions"]:
        return None
    if bucket["active"] != version:
        return None
    record = bucket["versions"][version]
    if given_digest != record["map_digest"]:
        return None
    return record


def _identity_reason(state: Mapping[str, Any], payload: Mapping[str, Any]) -> str:
    map_id = payload.get("map_id")
    version = payload.get("map_version")
    given_digest = payload.get("map_digest")
    if not _plain(map_id, MAX_MAP_ID):
        return "map identity needs payload.map_id"
    bucket = state["maps"].get(map_id)
    if bucket is None:
        return f"unknown map_id {map_id!r}; pose or zone cannot bind to an unpublished map"
    if not _plain(version, MAX_VERSION):
        return "map identity needs payload.map_version"
    if version not in bucket["versions"]:
        return f"unknown map version {version!r} for map {map_id!r}"
    if bucket["active"] != version:
        return (f"map version {version!r} is superseded by "
                f"{bucket['active']!r}; wrong-map reference rejected")
    if not _sha256(given_digest):
        return "map identity needs a lowercase hex payload.map_digest"
    if given_digest != bucket["versions"][version]["map_digest"]:
        return "map_digest does not match the published map version; wrong-map reference rejected"
    return "map identity mismatch"


def _quarantine_pose(event: Mapping[str, Any], map_state: dict[str, Any],
                     payload: Mapping[str, Any], reason: str) -> None:
    map_state["quarantined"].append({
        "event_id": event["event_id"], "asset_id": event["asset"]["id"],
        "at": event["occurred_at"], "state": "quarantined", "reason": reason,
        "map_id": payload.get("map_id") if isinstance(payload.get("map_id"), str) else None,
        "map_version": payload.get("map_version")
        if isinstance(payload.get("map_version"), str) else None,
        "map_digest": payload.get("map_digest")
        if isinstance(payload.get("map_digest"), str) else None,
        "x_m": payload.get("x_m") if _finite(payload.get("x_m")) is not None else None,
        "y_m": payload.get("y_m") if _finite(payload.get("y_m")) is not None else None,
        "evidence_status": event["evidence_status"],
    })


def handle_map_event(event: Mapping[str, Any], map_state: dict[str, Any],
                     violate) -> None:
    etype = event["event_type"]
    eid = event["event_id"]
    at = event["occurred_at"]
    payload = event.get("payload") or {}

    if etype == "map.published":
        map_id = payload.get("map_id")
        version = payload.get("version")
        given_digest = payload.get("map_digest")
        width = _finite(payload.get("width_m"))
        height = _finite(payload.get("height_m"))
        areas = payload.get("areas")
        if not _plain(map_id, MAX_MAP_ID):
            violate(event, "map.published needs payload.map_id (plain text up to 64 characters)")
            return
        if not _plain(version, MAX_VERSION):
            violate(event, "map.published needs payload.version (plain text up to 32 characters)")
            return
        if not _sha256(given_digest):
            violate(event, "map.published needs a lowercase hex payload.map_digest")
            return
        if width is None or height is None or not 0 < width <= MAX_MAP_M \
                or not 0 < height <= MAX_MAP_M:
            violate(event, "map.published needs finite width_m and height_m between 0 and 1000 m")
            return
        if not isinstance(areas, list) or not 1 <= len(areas) <= MAX_AREAS \
                or not all(_plain(a, MAX_AREA_ID) for a in areas) \
                or len(set(areas)) != len(areas):
            violate(event, "map.published needs 1 to 32 unique plain-text areas")
            return
        expected = map_content_digest(map_id, version, width, height, list(areas))
        if given_digest != expected:
            violate(event, "map_digest does not match the map metadata content; "
                           "map publish rejected")
            return
        bucket = map_state["maps"].setdefault(
            map_id, {"versions": {}, "active": None})
        prior = bucket["versions"].get(version)
        if prior is not None:
            if prior["map_digest"] != given_digest:
                violate(event, f"map {map_id!r} version {version!r} is immutable; "
                               "different content rejected")
            return
        record = {
            "map_id": map_id, "version": version, "map_digest": given_digest,
            "width_m": width, "height_m": height,
            "areas": sorted(areas),
            "location_id": event["context"].get("location_id"),
            "active": True, "superseded_by": None,
            "published_at": at, "event_id": eid,
            "evidence_status": event["evidence_status"],
        }
        previous = bucket["active"]
        if previous is not None:
            bucket["versions"][previous]["active"] = False
            bucket["versions"][previous]["superseded_by"] = version
        bucket["versions"][version] = record
        bucket["active"] = version
        return

    if etype == "map.zone.defined":
        record = _identity_guard(map_state, event, payload, "zone")
        if record is None:
            violate(event, _identity_reason(map_state, payload))
            return
        zone_id = payload.get("zone_id")
        area_id = payload.get("area_id")
        kind = payload.get("kind")
        x_min = _finite(payload.get("x_min_m"))
        y_min = _finite(payload.get("y_min_m"))
        x_max = _finite(payload.get("x_max_m"))
        y_max = _finite(payload.get("y_max_m"))
        if not _plain(zone_id, MAX_ZONE_ID):
            violate(event, "map.zone.defined needs payload.zone_id (plain text up to 64 characters)")
            return
        if not _plain(area_id, MAX_AREA_ID) or area_id not in record["areas"]:
            violate(event, f"map.zone.defined needs payload.area_id in the map areas "
                           f"{record['areas']}")
            return
        if kind not in ZONE_KINDS:
            violate(event, f"map.zone.defined payload.kind must be one of {sorted(ZONE_KINDS)}")
            return
        if x_min is None or y_min is None or x_max is None or y_max is None:
            violate(event, "map.zone.defined needs finite bounds x_min_m, y_min_m, "
                           "x_max_m, y_max_m")
            return
        if not (0 <= x_min < x_max <= record["width_m"]
                and 0 <= y_min < y_max <= record["height_m"]):
            violate(event, "map.zone.defined bounds must lie inside the map and have "
                           "x_min_m < x_max_m, y_min_m < y_max_m")
            return
        key = (record["map_id"], zone_id)
        bounds = {"x_min_m": x_min, "y_min_m": y_min,
                  "x_max_m": x_max, "y_max_m": y_max}
        content = {"map_id": record["map_id"], "map_version": record["version"],
                   "map_digest": record["map_digest"], "zone_id": zone_id,
                   "area_id": area_id, "kind": kind, **bounds}
        prior = map_state["zones"].get(key)
        if prior is not None:
            prior_content = {k: prior[k] for k in content}
            if prior_content != content:
                violate(event, f"zone {zone_id!r} on map {record['map_id']!r} is "
                               "immutable; different content rejected")
            return
        map_state["zones"][key] = {
            **content,
            "state": "clear", "state_history": [
                {"from": None, "to": "clear", "at": at, "event_id": eid}],
            "defined_at": at, "event_id": eid,
            "evidence_status": event["evidence_status"],
            "presentation_only": True, "certified_safety_function": False,
        }
        return

    if etype == "zone.state.changed":
        record = _identity_guard(map_state, event, payload, "zone state")
        if record is None:
            violate(event, _identity_reason(map_state, payload))
            return
        zone_id = payload.get("zone_id")
        target = payload.get("to")
        zone = map_state["zones"].get((record["map_id"], zone_id)) \
            if isinstance(zone_id, str) else None
        if zone is None or zone["map_version"] != record["version"] \
                or zone["map_digest"] != record["map_digest"]:
            violate(event, f"zone.state.changed references an unknown zone "
                           f"{zone_id!r} on active map version {record['version']!r}")
            return
        if target not in ZONE_STATES:
            violate(event, f"zone.state.changed payload.to must be one of {sorted(ZONE_STATES)}")
            return
        if_state = payload.get("if_state")
        if isinstance(if_state, str) and if_state != zone["state"]:
            violate(event, f"zone.state.changed compare-and-set mismatch: "
                           f"if_state={if_state!r}, current={zone['state']!r}")
            return
        if target == zone["state"]:
            return
        zone["state_history"].append({
            "from": zone["state"], "to": target, "at": at, "event_id": eid})
        zone["state"] = target
        return

    if etype == "pose.observed":
        map_id = payload.get("map_id")
        record = _identity_guard(map_state, event, payload, "pose")
        if record is None:
            reason = _identity_reason(map_state, payload)
            violate(event, f"wrong-map pose quarantined: {reason}")
            _quarantine_pose(event, map_state, payload, reason)
            return
        x = _finite(payload.get("x_m"))
        y = _finite(payload.get("y_m"))
        theta = _finite(payload.get("theta_rad", 0.0))
        if x is None or y is None or theta is None:
            reason = "pose needs finite x_m, y_m and theta_rad"
            violate(event, f"pose quarantined: {reason}")
            _quarantine_pose(event, map_state, payload, reason)
            return
        if not (0 <= x <= record["width_m"] and 0 <= y <= record["height_m"]):
            reason = (f"pose ({x:g}, {y:g}) is outside map {map_id!r} version "
                      f"{record['version']!r} bounds {record['width_m']:g} x "
                      f"{record['height_m']:g} m")
            violate(event, f"pose quarantined: {reason}")
            _quarantine_pose(event, map_state, payload, reason)
            return
        asset_id = event["asset"]["id"]
        pose = {
            "event_id": eid, "at": at, "map_id": record["map_id"],
            "map_version": record["version"], "map_digest": record["map_digest"],
            "x_m": x, "y_m": y, "theta_rad": theta,
            "evidence_status": event["evidence_status"],
        }
        current = map_state["poses"].get(asset_id)
        if current is None:
            map_state["poses"][asset_id] = {
                "asset_id": asset_id, **pose, "history": [dict(pose)]}
        else:
            current.update(pose)
            current["history"].append(dict(pose))
        return

    violate(event, f"no map handler for event_type {etype}")


def _contains(bounds: Mapping[str, float], x: float, y: float) -> bool:
    return (bounds["x_min_m"] <= x <= bounds["x_max_m"]
            and bounds["y_min_m"] <= y <= bounds["y_max_m"])


def finalize_maps(map_state: Mapping[str, Any], assets: Mapping[str, Any]) -> dict[str, Any]:
    """Assemble map, area, zone, pose and traffic views."""
    maps: list[dict[str, Any]] = []
    for map_id in sorted(map_state["maps"]):
        bucket = map_state["maps"][map_id]
        for version in sorted(bucket["versions"]):
            record = bucket["versions"][version]
            maps.append({
                "map_id": record["map_id"], "version": record["version"],
                "map_digest": record["map_digest"],
                "width_m": record["width_m"], "height_m": record["height_m"],
                "areas": list(record["areas"]),
                "location_id": record["location_id"],
                "active": record["version"] == bucket["active"],
                "superseded_by": record["superseded_by"],
                "published_at": record["published_at"],
                "event_id": record["event_id"],
                "evidence_status": record["evidence_status"],
            })

    active_by_map = {
        map_id: bucket["versions"][bucket["active"]]
        for map_id, bucket in map_state["maps"].items()
        if bucket["active"] is not None
    }

    poses: list[dict[str, Any]] = []
    occupancy: dict[tuple[str, str], list[str]] = {}
    for asset_id in sorted(map_state["poses"]):
        current = map_state["poses"][asset_id]
        record = active_by_map.get(current["map_id"])
        zone_id = None
        area_id = None
        active = (record is not None
                  and record["version"] == current["map_version"]
                  and record["map_digest"] == current["map_digest"])
        if active:
            for (z_map, z_id), zone in sorted(map_state["zones"].items()):
                if z_map != current["map_id"] or zone["map_version"] != record["version"] \
                        or zone["map_digest"] != record["map_digest"]:
                    continue
                if _contains(zone, current["x_m"], current["y_m"]):
                    zone_id = z_id
                    area_id = zone["area_id"]
                    occupancy.setdefault((z_map, z_id), []).append(asset_id)
                    break
        current["zone_id"] = zone_id
        current["area_id"] = area_id
        poses.append(current)

    zones: list[dict[str, Any]] = []
    zones_by_area: dict[tuple[str, str], list[str]] = {}
    for (map_id, zone_id) in sorted(map_state["zones"]):
        zone = map_state["zones"][(map_id, zone_id)]
        record = active_by_map.get(map_id)
        bound = (record is not None and zone["map_version"] == record["version"]
                 and zone["map_digest"] == record["map_digest"])
        occupied = sorted(occupancy.get((map_id, zone_id), [])) if bound else []
        view = {
            "map_id": zone["map_id"], "map_version": zone["map_version"],
            "map_digest": zone["map_digest"], "zone_id": zone["zone_id"],
            "area_id": zone["area_id"], "kind": zone["kind"],
            "bounds": {"x_min_m": zone["x_min_m"], "y_min_m": zone["y_min_m"],
                       "x_max_m": zone["x_max_m"], "y_max_m": zone["y_max_m"]},
            "state": zone["state"],
            "active_map_version": bound,
            "overlay": ("congestion" if zone["state"] == "congested"
                        else "maintenance" if zone["state"] == "maintenance"
                        else None),
            "occupancy": occupied,
            "occupancy_count": len(occupied),
            "state_history": list(zone["state_history"]),
            "defined_at": zone["defined_at"], "event_id": zone["event_id"],
            "evidence_status": zone["evidence_status"],
            "presentation_only": True,
            "certified_safety_function": False,
            "safety_note": SAFETY_NOTE,
        }
        if bound:
            zones_by_area.setdefault((map_id, zone["area_id"]), []).append(zone_id)
        zones.append(view)

    areas: list[dict[str, Any]] = []
    for map_id in sorted(active_by_map):
        record = active_by_map[map_id]
        for area_id in record["areas"]:
            zone_ids = sorted(zones_by_area.get((map_id, area_id), []))
            occupied = sorted({
                pose["asset_id"] for pose in poses
                if pose["map_id"] == map_id and pose["area_id"] == area_id
                and pose.get("zone_id") in zone_ids
            })
            areas.append({
                "area_id": area_id, "location_id": record["location_id"],
                "map_id": map_id, "map_version": record["version"],
                "map_digest": record["map_digest"],
                "zone_ids": zone_ids, "occupied_assets": occupied,
            })

    zone_assets: dict[str, list[str]] = {}
    for asset_id, asset in sorted(assets.items()):
        asset_zone = None
        for pose in poses:
            if pose["asset_id"] == asset_id:
                asset_zone = pose.get("zone_id")
                break
        asset["map_zone_id"] = asset_zone
        if asset_zone:
            zone_assets.setdefault(asset_zone, []).append(asset_id)

    overlays = [{
        "map_id": zone["map_id"], "zone_id": zone["zone_id"],
        "area_id": zone["area_id"], "overlay": zone["overlay"],
        "state": zone["state"], "occupancy": list(zone["occupancy"]),
        "active_map_version": zone["active_map_version"],
        "presentation_only": True,
        "certified_safety_function": False,
    } for zone in zones if zone["overlay"] is not None]

    quarantined = sorted(map_state["quarantined"],
                         key=lambda row: (row["at"], row["event_id"]))
    traffic = {
        "maturity": "REPLAY",
        "safety_function": False,
        "note": SAFETY_NOTE,
        "overlays": overlays,
        "congested_zones": sorted(z["zone_id"] for z in zones
                                  if z["state"] == "congested"),
        "maintenance_zones": sorted(z["zone_id"] for z in zones
                                    if z["state"] == "maintenance"),
        "quarantined_poses_total": len(quarantined),
    }
    return {
        "maps": maps,
        "areas": areas,
        "zones": zones,
        "poses": poses,
        "quarantined_poses": quarantined,
        "traffic": traffic,
    }
