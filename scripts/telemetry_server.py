import pathlib
"""Ingestion API, stdlib only. POST /events, GET /pareto, GET /health.
Run: python3 scripts/telemetry_server.py [port] [db]"""
import json, sys, sqlite3, hmac
from http.server import BaseHTTPRequestHandler, HTTPServer
sys.path.insert(0, ".")
from warehouse_mcp.event_store import EventStore
from warehouse_mcp.feedback import aggregate, ecn_draft
from warehouse_mcp.health import alerts, fleet_health
store = EventStore(sys.argv[2] if len(sys.argv) > 2 else "events.db")
import os, urllib.request
TOKEN = os.environ.get("TELEMETRY_TOKEN")  # env only, never repo/chat
WEBHOOK = os.environ.get("ALERT_WEBHOOK_URL")
ASSET_TYPES = {".svg": "image/svg+xml", ".png": "image/png",
               ".jpg": "image/jpeg", ".webp": "image/webp"}
PAGES = {"/replay.html":"docs/replay.html", "/machine.html":"docs/machine.html", "/god-panel.html":"docs/god-panel.html", "/index.html":"docs/index.html", "/dashboard": "dashboard.html", "/telemetry.html": "docs/telemetry.html",
         "/console.html": "docs/console.html", "/preview-merged.html": "docs/preview-merged.html"}
def notify(alert_list):
    if not WEBHOOK or not alert_list: return
    req = urllib.request.Request(WEBHOOK, data=json.dumps({"alerts":alert_list}).encode(),
        headers={"Content-Type":"application/json"})
    try: urllib.request.urlopen(req, timeout=5)
    except Exception: pass  # alerting must never break ingestion
class H(BaseHTTPRequestHandler):
    def _send(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code); self.send_header("Cache-Control","no-store"); self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(body))); self.end_headers()
        self.wfile.write(body)
    def _send_file(self, path, ctype):
        body = path.read_bytes()
        self.send_response(200); self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body))); self.end_headers()
        self.wfile.write(body)
    def handoff(self, write=False):
        # Isolate team access from event ingestion. Disabled unless explicitly configured.
        keys = json.loads(os.environ.get("SHIFT_TOKENS", "{}"))
        if not keys:
            return self._send({"error": "team log disabled"}, 503)
        supplied = self.headers.get("X-Shift-Token", "").encode()
        actor = next((name for name, key in keys.items() if key and
                      hmac.compare_digest(key.encode(), supplied)), None)
        if not actor:
            return self._send({"error": "unauthorized"}, 401)
        if write:
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= 8192:
                    raise ValueError()
                data = json.loads(self.rfile.read(length))
                if (not isinstance(data, dict) or not isinstance(data.get("note"), str)
                        or not 1 <= len(data["note"].strip()) <= 500
                        or data.get("unit") not in ("CP-007","CP-014","CP-003","SR-001")
                        or any(type(data.get(k)) is not int or data[k] < 0
                               for k in ("t","waiting","delivered"))
                        or not isinstance(data.get("status"),str) or len(data["status"])>120):
                    raise ValueError()
                record = {k:data[k] for k in ("note","unit","t","waiting","delivered","status")}
            except (ValueError, UnicodeError):
                return self._send({"error":"invalid shift record"},400)
        with sqlite3.connect(sys.argv[2] if len(sys.argv)>2 else "events.db") as db:
            db.execute("""CREATE TABLE IF NOT EXISTS shift_notes
                (id INTEGER PRIMARY KEY, at TEXT DEFAULT CURRENT_TIMESTAMP,
                 actor TEXT NOT NULL, record TEXT NOT NULL)""")
            if write:
                db.execute("INSERT INTO shift_notes(actor,record) VALUES (?,?)",
                           (actor,json.dumps(record)))
            rows = db.execute("SELECT id,at,actor,record FROM shift_notes ORDER BY id DESC LIMIT 50")
            result = [dict(id=i, at=at, actor=a, **json.loads(r)) for i,at,a,r in rows]
        return self._send({"notes":result},201 if write else 200)

    def do_POST(self):
        if self.path == "/shift-notes":
            return self.handoff(True)
        if self.path.split("?", 1)[0] != "/events": return self._send({"error":"not found"},404)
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
        if self.path == "/shift-notes":
            return self.handoff()
        path = self.path.split("?", 1)[0]  # query strings are cache-busters, not routes
        if path == "/health": return self._send({"ok":True,"events":store.count()})
        if path == "/pareto": return self._send(aggregate(store.accepted()))
        if path == "/fleet": return self._send({"fleet": fleet_health(store.accepted())})
        if path == "/alerts": return self._send({"alerts": alerts(store.accepted())})
        if path == "/" or path in PAGES:
            page = pathlib.Path(PAGES.get(path, "dashboard.html"))
            if not page.is_file(): return self._send({"error":"not found"},404)
            return self._send_file(page, "text/html")
        if (path.startswith(("/telemetry-", "/console-")) or path.startswith("/science-") or path in ("/console.css", "/console.js") or path in ("/operations.js", "/replay.js", "/robops-shell.css", "/concordance.js", "/pick-cycle.js")) and path.endswith((".css", ".js")):
            name = pathlib.Path(path).name
            target = pathlib.Path("docs") / name
            if path == "/" + name and target.is_file():
                ctype = "text/css" if path.endswith(".css") else "application/javascript"
                return self._send_file(target, ctype)
            return self._send({"error":"not found"},404)
        if path.startswith("/assets/"):
            # Whitelisted docs assets only: basename + known image suffix, no traversal.
            name = pathlib.Path(path).name
            target = pathlib.Path("docs/assets") / name
            ctype = ASSET_TYPES.get(target.suffix.lower())
            if ctype and path == "/assets/" + name and target.is_file():
                return self._send_file(target, ctype)
            return self._send({"error":"not found"},404)
        if path == "/ecn":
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
