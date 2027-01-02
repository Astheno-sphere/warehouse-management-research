"""Channel adapters: one canonical event -> MQTT/ROS2/OPCUA/VDA5050/WMS/telemetry.

Adapters build validated wire payloads. Network send happens only when a
caller supplies a live client/transport; nothing here invents a connection.
"""
from __future__ import annotations
import json, time
from collections import defaultdict

CHANNELS = ("mqtt", "ros2", "opcua", "vda5050", "wms", "telemetry", "otel")

def canonical(event: dict) -> dict:
    if not event.get("unit_id") or not event.get("kind"):
        raise ValueError("event needs unit_id and kind")
    return {"unit_id": str(event["unit_id"]), "kind": str(event["kind"]),
            "value": event.get("value"), "ts": event.get("ts", time.time()),
            "payload": event.get("payload", {})}

def emit(channel: str, event: dict) -> dict:
    e = canonical(event)
    if channel == "mqtt":
        return {"channel": channel, "topic": f"warehouse/{e['unit_id']}/{e['kind']}",
                "payload": json.dumps(e, sort_keys=True), "qos": 1}
    if channel == "ros2":
        return {"channel": channel, "topic": f"/warehouse/{e['unit_id']}/{e['kind']}",
                "msg_type": "std_msgs/msg/String", "data": json.dumps(e, sort_keys=True)}
    if channel == "opcua":
        return {"channel": channel, "node_id": f"ns=2;s=Warehouse.{e['unit_id']}.{e['kind']}",
                "value": e["value"], "source_timestamp": e["ts"]}
    if channel == "vda5050":
        return {"channel": channel, "topic": f"uagv/v2/solwr/{e['unit_id']}/state",
                "payload": {"headerId": int(e["ts"]), "timestamp": e["ts"],
                            "version": "2.0.0", "manufacturer": "solwr-study",
                            "serialNumber": e["unit_id"], "orderId": e["payload"].get("order_id", ""),
                            "lastNodeId": e["payload"].get("node_id", ""), "driving": bool(e["payload"].get("driving", False)),
                            "operatingMode": "AUTOMATIC", "errors": [], "safetyState": {"eStop": "NONE", "fieldViolation": False}}}
    if channel == "wms":
        return {"channel": channel, "method": "POST", "path": "/api/warehouse/events",
                "json": {"external_id": e["unit_id"], "event_type": e["kind"], "value": e["value"], "occurred_at": e["ts"], **e["payload"]}}
    if channel == "telemetry":
        return {"channel": channel, "udp_port": 47269, "line": f">{e['unit_id']}.{e['kind']}:{e['value']}"}
    if channel == "otel":
        return {"channel": channel, "span": f"warehouse.{e['kind']}",
                "attributes": {"unit.id": e["unit_id"], "event.value": str(e["value"])}}
    raise ValueError(f"unknown channel {channel}; choose {CHANNELS}")

class ChannelBus:
    """In-process bus fanning one event to every wired channel payload."""
    def __init__(self): self.subscribers = defaultdict(list)
    def subscribe(self, channel, fn): self.subscribers[channel].append(fn)
    def publish(self, event, channels=CHANNELS):
        out = {}
        for ch in channels:
            msg = emit(ch, event); out[ch] = msg
            for fn in self.subscribers[ch]: fn(msg)
        return out
