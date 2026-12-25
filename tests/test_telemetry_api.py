"""Live HTTP tests for scripts/telemetry_server.py.

Starts the real stdlib server as a subprocess on a free port with a temporary
SQLite database. Also starts a local webhook receiver so ALERT_WEBHOOK_URL is
exercised without external network access.
"""
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / "scripts" / "telemetry_server.py"


def _free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class _Hook(BaseHTTPRequestHandler):
    received = []

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(length)
        try:
            _Hook.received.append(json.loads(body))
        except ValueError:
            _Hook.received.append({"invalid": body.decode("utf-8", "replace")})
        self.send_response(200)
        self.send_header("Content-Length", "2")
        self.end_headers()
        self.wfile.write(b"{}")

    def log_message(self, *args):
        pass


class TestTelemetryApi(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db = os.path.join(self.tmp.name, "events.db")
        self.proc = None
        self.hook = None
        self.hook_thread = None

    def tearDown(self):
        if self.proc:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait(timeout=5)
            if self.proc.stdout:
                self.proc.stdout.close()
            if self.proc.stderr:
                self.proc.stderr.close()
        if self.hook:
            self.hook.shutdown()
            self.hook.server_close()
        if self.hook_thread:
            self.hook_thread.join(timeout=5)
        self.tmp.cleanup()

    def _start_server(self, token=None, webhook=None, shift=None):
        self.port = _free_port()
        env = {k: v for k, v in os.environ.items()
               if k not in ("TELEMETRY_TOKEN", "ALERT_WEBHOOK_URL")}
        env["SHIFT_TOKENS"] = json.dumps(shift or {})
        if token:
            env["TELEMETRY_TOKEN"] = token
        if webhook:
            env["ALERT_WEBHOOK_URL"] = webhook
        self.proc = subprocess.Popen(
            [sys.executable, str(SERVER), str(self.port), self.db],
            cwd=str(ROOT), env=env, stdout=subprocess.PIPE,
            stderr=subprocess.PIPE, text=True)
        deadline = time.time() + 8
        last = None
        while time.time() < deadline:
            if self.proc.poll() is not None:
                self.fail("server exited early: " + (self.proc.stderr.read() or ""))
            try:
                status, _, _ = self._request("GET", "/health")
                if status == 200:
                    return
            except OSError as exc:
                last = exc
                time.sleep(0.1)
        self.fail(f"server did not become healthy on port {self.port}: {last}")

    def _start_hook(self):
        _Hook.received = []
        self.hook = ThreadingHTTPServer(("127.0.0.1", 0), _Hook)
        self.hook_thread = threading.Thread(target=self.hook.serve_forever, daemon=True)
        self.hook_thread.start()
        return f"http://127.0.0.1:{self.hook.server_address[1]}/alerts"

    def _request(self, method, path, payload=None, token=None):
        data = None
        headers = {}
        if payload is not None:
            data = json.dumps(payload).encode("utf-8")
            headers["Content-Type"] = "application/json"
        if token is not None:
            headers["X-Shift-Token" if path == "/shift-notes" else "X-Telemetry-Token"] = token
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}{path}", data=data,
            headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                return resp.status, dict(resp.headers), resp.read()
        except urllib.error.HTTPError as err:
            return err.code, dict(err.headers), err.read()

    def _json(self, method, path, payload=None, token=None):
        status, headers, body = self._request(method, path, payload, token)
        return status, headers, json.loads(body.decode("utf-8"))

    def test_team_handoff(self):
        self._start_server(shift={"planner":"test-key"})
        row=dict(unit="CP-007", note="Check the filter", t=5, waiting=1,
                 delivered=0, status="Held", actor="wrong")
        self.assertEqual(self._json("GET","/shift-notes")[0],401)
        self.assertEqual(self._json("POST","/shift-notes",row,"bad")[0],401)
        self.assertEqual(self._json("POST","/shift-notes",{},"test-key")[0],400)
        self.assertEqual(self._json("POST","/shift-notes",row,"test-key")[0],201)
        self.proc.terminate()
        self.proc.wait(timeout=5)
        self.proc.stdout.close()
        self.proc.stderr.close()
        self._start_server(shift={"reviewer":"read-key"})
        log=self._json("GET","/shift-notes",token="read-key")[2]["notes"]
        self.assertEqual(log[0]["actor"],"planner")
        self.assertEqual(log[0]["note"],row["note"])
        for page in ("/replay.html","/replay.js","/operations.js","/console-shift.js?v=46","/console-parameters.css"):
            self.assertEqual(self._request("GET",page)[0],200)

    def test_health_read_endpoints_and_pages(self):
        self._start_server()
        status, _, health = self._json("GET", "/health")
        self.assertEqual(status, 200)
        self.assertEqual(health, {"ok": True, "events": 0})
        self.assertEqual(self._json("GET", "/pareto")[2]["accepted"], 0)
        self.assertEqual(self._json("GET", "/fleet")[2], {"fleet": []})
        self.assertEqual(self._json("GET", "/alerts")[2], {"alerts": []})
        for path, text in (("/", "FLEET HEALTH"), ("/telemetry.html", "Fleet reliability")):
            status, headers, body = self._request("GET", path)
            self.assertEqual(status, 200, path)
            self.assertIn("text/html", headers.get("Content-Type", ""))
            self.assertIn(text, body.decode("utf-8"))
        status, _, missing = self._json("GET", "/not-a-route")
        self.assertEqual(status, 404)
        self.assertEqual(missing, {"error": "not found"})

    def test_query_strings_assets_and_asset_traversal_guard(self):
        self._start_server()
        for path, text in (("/telemetry.html?v=3", "Fleet reliability"),
                           ("/dashboard?x=1", "FLEET HEALTH")):
            status, headers, body = self._request("GET", path)
            self.assertEqual(status, 200, path)
            self.assertIn("text/html", headers.get("Content-Type", ""))
            self.assertIn(text, body.decode("utf-8"))
        for asset, ctype in (("/telemetry-viz.css?v=2", "text/css"),
                             ("/telemetry-viz.js?v=2", "application/javascript"),
                             ("/telemetry-data.js?v=2", "application/javascript"),
                             ("/console.css?v=2", "text/css"),
                             ("/console.js?v=2", "application/javascript"),
                             ("/console-data.js?v=2", "application/javascript"),
                             ("/assets/architecture.svg", "image/svg+xml"),
                             ("/assets/solwr-logo.svg", "image/svg+xml")):
            status, headers, body = self._request("GET", asset)
            self.assertEqual(status, 200, asset)
            self.assertEqual(headers.get("Content-Type"), ctype, asset)
            self.assertGreater(len(body), 100, asset)
        for page, text in (("/console.html?v=2", "Merged console | Warehouse engineering system"),
                           ("/preview-merged.html", "MERGED PREVIEW")):
            status, headers, body = self._request("GET", page)
            self.assertEqual(status, 200, page)
            self.assertIn("text/html", headers.get("Content-Type", ""))
            self.assertIn(text, body.decode("utf-8"))
        for bad in ("/assets/%2e%2e/telemetry.html", "/assets/nope.svg", "/assets/events.db"):
            status, _, body = self._request("GET", bad)
            self.assertEqual(status, 404, bad)
            self.assertEqual(json.loads(body.decode("utf-8")), {"error": "not found"})

    def test_token_auth_and_single_event_ingest(self):
        self._start_server(token="live-api-test-token")
        event = {"failure_mode": "case_drop", "severity": 5, "asset_id": "CP-001",
                 "spec_version": "case-picker-30kg-v2"}
        self.assertEqual(self._json("POST", "/events", event)[0], 401)
        self.assertEqual(self._json("POST", "/events", event, token="wrong")[0], 401)
        status, _, body = self._json("POST", "/events", event, token="live-api-test-token")
        self.assertEqual(status, 200)
        self.assertEqual(body, {"stored": 1, "accepted": 1,
                                "total_in_store": 1, "critical_alerts": 0})
        self.assertEqual(self._json("GET", "/health")[2]["events"], 1)
        pareto = self._json("GET", "/pareto")[2]
        self.assertEqual(pareto["accepted"], 1)
        self.assertEqual(pareto["pareto"][0]["mode"], "case_drop")
        self.assertEqual(pareto["pareto"][0]["levers"],
                         ["gripper.clamp_force_n", "gripper.friction_coeff"])

    def test_batch_pareto_fleet_alerts_and_ecn(self):
        self._start_server()
        batch = ([{"failure_mode": "case_drop", "severity": 5, "asset_id": "CP-007",
                   "spec_version": "case-picker-30kg-v2"}] * 13
                 + [{"failure_mode": "vacuum_loss", "severity": 4, "asset_id": "CP-014",
                     "spec_version": "case-picker-30kg-v2"}] * 10
                 + [{"failure_mode": "unknown_mode", "severity": 3, "asset_id": "CP-099"}])
        status, _, body = self._json("POST", "/events", batch)
        self.assertEqual(status, 200)
        self.assertEqual(body["stored"], 24)
        self.assertEqual(body["accepted"], 23)
        self.assertEqual(body["total_in_store"], 24)
        self.assertEqual(body["critical_alerts"], 1)

        status, _, health = self._json("GET", "/health")
        self.assertEqual((status, health["events"]), (200, 24))

        pareto = self._json("GET", "/pareto")[2]
        self.assertEqual(pareto["events_in"], 23)
        self.assertEqual(pareto["accepted"], 23)
        top = pareto["pareto"][0]
        self.assertEqual((top["mode"], top["events"], top["severity_weight"]),
                         ("case_drop", 13, 65))
        self.assertEqual(pareto["pareto"][1]["mode"], "vacuum_loss")

        fleet = self._json("GET", "/fleet")[2]["fleet"]
        self.assertEqual([row["asset_id"] for row in fleet], ["CP-007", "CP-014"])
        self.assertEqual((fleet[0]["status"], fleet[0]["health_score"]), ("CRITICAL", 48))
        self.assertEqual((fleet[1]["status"], fleet[1]["health_score"]), ("WATCH", 68))

        alerts = self._json("GET", "/alerts")[2]["alerts"]
        self.assertEqual([(a["asset_id"], a["status"]) for a in alerts],
                         [("CP-007", "CRITICAL"), ("CP-014", "WATCH")])

        status, headers, body = self._request("GET", "/ecn")
        self.assertEqual(status, 200)
        self.assertIn("text/markdown", headers.get("Content-Type", ""))
        text = body.decode("utf-8")
        self.assertIn("# ECN draft", text)
        self.assertIn("Status: DRAFT", text)
        self.assertIn("case_drop", text)

    def test_webhook_fires_only_when_critical_alert_exists(self):
        hook_url = self._start_hook()
        self._start_server(webhook=hook_url)
        single = {"failure_mode": "case_drop", "severity": 5, "asset_id": "CP-003"}
        self._json("POST", "/events", single)
        time.sleep(0.4)
        self.assertEqual(_Hook.received, [], "webhook should not fire for non-critical fleet")
        batch = [{"failure_mode": "case_drop", "severity": 5, "asset_id": "CP-007"}] * 13
        self._json("POST", "/events", batch)
        deadline = time.time() + 5
        while time.time() < deadline and not _Hook.received:
            time.sleep(0.05)
        self.assertEqual(len(_Hook.received), 1)
        alerts = _Hook.received[0]["alerts"]
        self.assertEqual([(a["asset_id"], a["status"]) for a in alerts],
                         [("CP-007", "CRITICAL")])
        self.assertIn("health_score", alerts[0])

    def test_unknown_routes_and_rejected_modes(self):
        self._start_server()
        self.assertEqual(self._json("POST", "/nope", {"failure_mode": "case_drop"})[0], 404)
        self.assertEqual(self._json("GET", "/events")[0], 404)
        status, _, body = self._json("POST", "/events", {"failure_mode": "unknown_x",
                                                         "severity": 1, "asset_id": "CP-099"})
        self.assertEqual(status, 200)
        self.assertEqual((body["stored"], body["accepted"], body["total_in_store"]), (1, 0, 1))
        self.assertEqual(self._json("GET", "/pareto")[2]["accepted"], 0)
        self.assertEqual(self._json("GET", "/fleet")[2]["fleet"], [])
        self.assertEqual(self._json("GET", "/alerts")[2]["alerts"], [])


if __name__ == "__main__":
    unittest.main()
