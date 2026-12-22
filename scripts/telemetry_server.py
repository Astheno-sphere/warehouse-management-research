import pathlib
"""Ingestion API, stdlib only. POST /events, GET /pareto, GET /health.
Run: python3 scripts/telemetry_server.py [port] [db]"""
import json, sys
from http.server import BaseHTTPRequestHandler, HTTPServer
sys.path.insert(0, ".")
from warehouse_mcp.event_store import EventStore
from warehouse_mcp.feedback import aggregate, ecn_draft
from warehouse_mcp.health import alerts, fleet_health
store = EventStore(sys.argv[2] if len(sys.argv) > 2 else "events.db")
import os, urllib.request
TOKEN = os.environ.get("TELEMETRY_TOKEN")  # env only, never repo/chat
WEBHOOK = os.environ.get("ALERT_WEBHOOK_URL")
def notify(alert_list):
    if not WEBHOOK or not alert_list: return
    req = urllib.request.Request(WEBHOOK, data=json.dumps({"alerts":alert_list}).encode(),
        headers={"Content-Type":"application/json"})
    try: urllib.request.urlopen(req, timeout=5)
    except Exception: pass  # alerting must never break ingestion
class H(BaseHTTPRequestHandler):
    def _send(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code); self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(body))); self.end_headers()
        self.wfile.write(body)
    def do_POST(self):
        if self.path != "/events": return self._send({"error":"not found"},404)
        if TOKEN and self.headers.get("X-Telemetry-Token") != TOKEN:
            return self._send({"error":"unauthorized"},401)
        data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        events = data if isinstance(data, list) else [data]
        results = [store.add(e) for e in events]
        crit = [a for a in alerts(store.accepted()) if a["status"]=="CRITICAL"]
        notify(crit)
        self._send({"stored": len(events), "accepted": sum(r["accepted"] for r in results),
                    "total_in_store": store.count(), "critical_alerts": len(crit)})
    def do_GET(self):
        if self.path == "/health": return self._send({"ok":True,"events":store.count()})
        if self.path == "/pareto": return self._send(aggregate(store.accepted()))
        if self.path == "/fleet": return self._send({"fleet": fleet_health(store.accepted())})
        if self.path == "/alerts": return self._send({"alerts": alerts(store.accepted())})
        if self.path in ("/", "/dashboard", "/telemetry.html"):
            page = "docs/telemetry.html" if self.path == "/telemetry.html" else "dashboard.html"
            body = pathlib.Path(page).read_bytes()
            self.send_response(200); self.send_header("Content-Type","text/html")
            self.send_header("Content-Length",str(len(body))); self.end_headers()
            return self.wfile.write(body)
        if self.path in ("/telemetry-viz.css", "/telemetry-viz.js"):
            body = pathlib.Path("docs" + self.path).read_bytes()
            ctype = "text/css" if self.path.endswith(".css") else "application/javascript"
            self.send_response(200); self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body))); self.end_headers()
            return self.wfile.write(body)
        if self.path == "/ecn":
            body = ecn_draft(store.accepted(), "case-picker-30kg-v2").encode()
            self.send_response(200); self.send_header("Content-Type","text/markdown")
            self.send_header("Content-Length",str(len(body))); self.end_headers()
            return self.wfile.write(body)
        self._send({"error":"not found"},404)
    def log_message(self, *a): pass
if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    print(f"telemetry ingestion on :{port} POST /events GET /pareto /ecn /health")
    HTTPServer(("127.0.0.1", port), H).serve_forever()
