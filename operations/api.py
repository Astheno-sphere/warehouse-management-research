"""Read-only API model over replay projections (blueprint section 9).

GET routes only. Command and replay-submission routes fail closed: this slice
has no identity, lock, idempotency-key store or receipt service. Maturity is
always ``REPLAY`` and cannot be changed by a query parameter or header.
"""
from __future__ import annotations

from typing import Any, Mapping
from urllib.parse import parse_qs

READ_ROUTES = (
    "GET /v1/assets",
    "GET /v1/assets/{asset_id}",
    "GET /v1/assets/{asset_id}/configuration",
    "GET /v1/assets/{asset_id}/observations?from=&to=&signals=",
    "GET /v1/assets/{asset_id}/modes?from=&to=",
    "GET /v1/orders/{order_id}",
    "GET /v1/missions/{mission_id}",
    "GET /v1/incidents/{incident_id}",
    "GET /v1/kpis",
)

INCIDENT_VIEW_ROUTES = (
    "GET /v1/incidents/{incident_id}/executive",
    "GET /v1/incidents/{incident_id}/reliability",
    "GET /v1/incidents/{incident_id}/methods",
    "GET /v1/incidents/{incident_id}/bundle",
)

ALARM_ROUTES = (
    "GET /v1/alarms?asset_id=&state=",
    "GET /v1/alarms/{alarm_id}",
    "GET /v1/notifications?kind=&incident_id=&severity=",
)

QUEUE_ROUTES = (
    "GET /v1/queues?queue_id=&state=",
    "GET /v1/dispatches/{dispatch_id}",
    "GET /v1/workflows/{workflow_id}",
)

MAP_ROUTES = (
    "GET /v1/maps?location_id=&active=",
    "GET /v1/maps/{map_id}",
    "GET /v1/zones?map_id=&state=&kind=",
    "GET /v1/poses?asset_id=",
    "GET /v1/traffic?map_id=",
)

COMMAND_DISABLED = (
    "Read-only replay model. Commands need scoped identity, lock, idempotency "
    "and an auditable receipt; none are connected in this slice."
)

_IGNORED_QUERY = frozenset({"maturity", "live", "production", "state", "connected"})


class ReadOnlyApi:
    def __init__(self, model: Mapping[str, Any]) -> None:
        self.model = model
        self.maturity = "REPLAY"

    @staticmethod
    def _error(status: int, error: str, **extra: Any) -> tuple[int, dict[str, Any]]:
        body = {"error": error, "maturity": "REPLAY"}
        body.update(extra)
        return status, body

    def handle(self, method: str, raw_path: str,
               query: Mapping[str, Any] | str | None = None) -> tuple[int, dict[str, Any]]:
        method = method.upper()
        path, _, inline_query = raw_path.partition("?")
        params: dict[str, list[str]] = {}
        for source in (inline_query, query):
            if not source:
                continue
            if isinstance(source, str):
                parsed = parse_qs(source, keep_blank_values=False)
            elif isinstance(source, Mapping):
                parsed = {str(k): [str(v)] for k, v in source.items() if v is not None}
            else:
                continue
            for key, values in parsed.items():
                params.setdefault(key.lower(), []).extend(values)

        if method == "POST" and path.rstrip("/") == "/v1/replay":
            return self._error(
                403, "replay submission is not authorised in this slice",
                detail="Run adapters.replay locally from a versioned fixture. "
                       "No credentials or command plane exist here.")
        if method != "GET":
            return self._error(405, "commands disabled", detail=COMMAND_DISABLED)

        parts = [p for p in path.split("/") if p]
        try:
            if parts == ["v1", "assets"]:
                return 200, self._envelope({
                    "assets": [self.model["assets"][k]
                               for k in sorted(self.model["assets"])]})
            if len(parts) == 3 and parts[:2] == ["v1", "assets"]:
                asset = self.model["assets"].get(parts[2])
                if asset is None:
                    return self._error(404, "asset not found")
                return 200, self._envelope({"asset": asset})
            if len(parts) == 4 and parts[:2] == ["v1", "assets"] \
                    and parts[3] == "configuration":
                asset = self.model["assets"].get(parts[2])
                if asset is None:
                    return self._error(404, "asset not found")
                return 200, self._envelope({"configuration": {
                    "asset_id": asset["asset_id"], "asset_class": asset["class"],
                    "configuration_id": asset["configuration_id"],
                }})
            if len(parts) == 4 and parts[:2] == ["v1", "assets"] \
                    and parts[3] in ("observations", "modes"):
                asset_id = parts[2]
                if asset_id not in self.model["assets"]:
                    return self._error(404, "asset not found")
                start = self._first(params, "from")
                end = self._first(params, "to")
                if parts[3] == "observations":
                    rows = list(self.model["observations"].get(asset_id, []))
                    signals_raw = self._first(params, "signals")
                    if signals_raw:
                        wanted = {s.strip() for s in signals_raw.split(",") if s.strip()}
                        rows = [row for row in rows
                                if any(m["signal"] in wanted
                                       for m in row["measurements"])]
                    rows = [row for row in rows
                            if self._in_range(row["occurred_at"], start, end)]
                    return 200, self._envelope({"asset_id": asset_id,
                                                "observations": rows})
                rows = [row for row in self.model["modes"].get(asset_id, [])
                        if self._in_range(row["at"], start, end)]
                return 200, self._envelope({"asset_id": asset_id, "modes": rows})
            if len(parts) == 4 and parts[:2] == ["v1", "incidents"] \
                    and parts[3] in ("executive", "reliability", "methods", "bundle"):
                incident = self.model["incidents"].get(parts[2])
                if incident is None:
                    return self._error(404, "incident not found")
                if parts[3] == "bundle":
                    return 200, self._envelope({"bundle": incident["evidence_bundle"]})
                return 200, self._envelope({
                    "incident_id": incident["incident_id"],
                    "depth": parts[3],
                    "view": incident["views"][parts[3]],
                })
            if parts == ["v1", "alarms"]:
                rows = list(self.model.get("alarms", []))
                asset_id = self._first(params, "asset_id")
                state = self._first(params, "state")
                if asset_id:
                    rows = [row for row in rows if row["asset_id"] == asset_id]
                if state:
                    rows = [row for row in rows if row["state"] == state]
                return 200, self._envelope({"alarms": rows})
            if len(parts) == 3 and parts[:2] == ["v1", "alarms"]:
                row = next((a for a in self.model.get("alarms", [])
                            if a["alarm_id"] == parts[2]), None)
                if row is None:
                    return self._error(404, "alarm not found")
                return 200, self._envelope({"alarm": row})
            if parts == ["v1", "notifications"]:
                rows = list(self.model.get("notifications", []))
                kind = self._first(params, "kind")
                incident_id = self._first(params, "incident_id")
                severity = self._first(params, "severity")
                if kind:
                    rows = [row for row in rows if row["kind"] == kind]
                if incident_id:
                    rows = [row for row in rows if row["incident_id"] == incident_id]
                if severity:
                    rows = [row for row in rows if row["severity"] == severity]
                return 200, self._envelope({"notifications": rows})
            if parts == ["v1", "queues"]:
                rows = list(self.model.get("queues", []))
                queue_id = self._first(params, "queue_id")
                state = self._first(params, "state")
                if queue_id:
                    rows = [row for row in rows if row["queue_id"] == queue_id]
                if state:
                    rows = [row for row in rows if row["state"] == state]
                return 200, self._envelope({"queues": rows})
            if len(parts) == 3 and parts[:2] == ["v1", "dispatches"]:
                row = next((d for d in self.model.get("dispatches", [])
                            if d["dispatch_id"] == parts[2]), None)
                if row is None:
                    return self._error(404, "dispatch not found")
                return 200, self._envelope({"dispatch": row})
            if len(parts) == 3 and parts[:2] == ["v1", "workflows"]:
                row = next((w for w in self.model.get("workflows", [])
                            if w["workflow_id"] == parts[2]), None)
                if row is None:
                    return self._error(404, "workflow not found")
                return 200, self._envelope({"workflow": row})
            if len(parts) == 3 and parts[0] == "v1":
                collection = {"orders": "orders", "missions": "missions",
                              "incidents": "incidents"}.get(parts[1])
                if collection:
                    record = self.model[collection].get(parts[2])
                    if record is None:
                        return self._error(404, f"{parts[1][:-1]} not found")
                    return 200, self._envelope({parts[1][:-1]: record})
            if parts == ["v1", "maps"]:
                rows = list(self.model.get("maps", []))
                location_id = self._first(params, "location_id")
                active = self._first(params, "active")
                if location_id:
                    rows = [row for row in rows if row["location_id"] == location_id]
                if active in ("true", "false"):
                    wanted = active == "true"
                    rows = [row for row in rows if row["active"] is wanted]
                return 200, self._envelope({"maps": rows})
            if len(parts) == 3 and parts[:2] == ["v1", "maps"]:
                rows = [row for row in self.model.get("maps", [])
                        if row["map_id"] == parts[2]]
                if not rows:
                    return self._error(404, "map not found")
                active = next((row for row in rows if row["active"]), None)
                return 200, self._envelope({"map_id": parts[2],
                                            "active": active, "versions": rows})
            if parts == ["v1", "zones"]:
                rows = list(self.model.get("zones", []))
                map_id = self._first(params, "map_id")
                state = self._first(params, "state")
                kind = self._first(params, "kind")
                if map_id:
                    rows = [row for row in rows if row["map_id"] == map_id]
                if state:
                    rows = [row for row in rows if row["state"] == state]
                if kind:
                    rows = [row for row in rows if row["kind"] == kind]
                return 200, self._envelope({"zones": rows})
            if parts == ["v1", "poses"]:
                poses = list(self.model.get("poses", []))
                quarantined = list(self.model.get("quarantined_poses", []))
                asset_id = self._first(params, "asset_id")
                if asset_id:
                    poses = [row for row in poses if row["asset_id"] == asset_id]
                    quarantined = [row for row in quarantined
                                   if row["asset_id"] == asset_id]
                return 200, self._envelope({"poses": poses,
                                            "quarantined_poses": quarantined})
            if parts == ["v1", "traffic"]:
                traffic = dict(self.model.get("traffic", {}))
                map_id = self._first(params, "map_id")
                if map_id:
                    zones = [z for z in self.model.get("zones", [])
                             if z["map_id"] == map_id]
                    traffic["overlays"] = [o for o in traffic.get("overlays", [])
                                           if o["map_id"] == map_id]
                    traffic["congested_zones"] = sorted(
                        z["zone_id"] for z in zones if z["state"] == "congested")
                    traffic["maintenance_zones"] = sorted(
                        z["zone_id"] for z in zones if z["state"] == "maintenance")
                return 200, self._envelope({"traffic": traffic})
            if parts == ["v1", "kpis"]:
                return 200, self._envelope({"kpis": self.model["kpis"]})
        except (KeyError, TypeError, ValueError):
            return self._error(400, "invalid request")
        return self._error(404, "not found")

    def _envelope(self, body: dict[str, Any]) -> dict[str, Any]:
        # Maturity is fixed by the adapter. Ignored query keys are never read.
        body = dict(body)
        body["maturity"] = self.maturity
        body["evidence_note"] = ("Replay of a labelled fixture. Evidence labels "
                                 "are carried per event and per projection.")
        return body

    @staticmethod
    def _first(params: Mapping[str, list[str]], key: str) -> str | None:
        values = params.get(key)
        return values[0] if values else None

    @staticmethod
    def _in_range(value: str, start: str | None, end: str | None) -> bool:
        if start and value < start:
            return False
        if end and value > end:
            return False
        return True
