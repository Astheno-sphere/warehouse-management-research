"""Read-only API and CLI boundary tests for the replay slice."""
import json
import subprocess
import sys
import unittest

from adapters.replay import replay_file
from operations.api import COMMAND_DISABLED, READ_ROUTES, ReadOnlyApi
from operations.projections import project
from tests.replay_helpers import FIXTURE, ROOT


class ReadOnlyApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.model = project(replay_file(FIXTURE))
        cls.api = ReadOnlyApi(cls.model)

    def get(self, path):
        return self.api.handle("GET", path)

    def test_read_routes_return_projected_state(self):
        status, body = self.get("/v1/assets")
        self.assertEqual(status, 200)
        self.assertEqual([a["asset_id"] for a in body["assets"]], ["CP-007"])
        self.assertEqual(body["maturity"], "REPLAY")
        status, body = self.get("/v1/assets/CP-007")
        self.assertEqual(status, 200)
        self.assertEqual(body["asset"]["configuration_id"], "cfg-cp-v2-004")
        self.assertTrue(body["asset"]["available"])
        status, body = self.get("/v1/assets/CP-007/configuration")
        self.assertEqual(status, 200)
        self.assertEqual(body["configuration"]["configuration_id"], "cfg-cp-v2-004")
        status, body = self.get("/v1/assets/CP-007/observations")
        self.assertEqual((status, len(body["observations"])), (200, 1))
        status, body = self.get(
            "/v1/assets/CP-007/observations?signals=pad_friction_coeff")
        self.assertEqual((status, len(body["observations"])), (200, 1))
        status, body = self.get(
            "/v1/assets/CP-007/observations?signals=clamp_force")
        self.assertEqual((status, len(body["observations"])), (200, 0))
        status, body = self.get(
            "/v1/assets/CP-007/observations?from=2026-12-23T10:01:00.000Z")
        self.assertEqual((status, len(body["observations"])), (200, 0))
        status, body = self.get("/v1/assets/CP-007/modes")
        self.assertEqual((status, [m["mode"] for m in body["modes"]]),
                         (200, ["autonomous-pick"]))
        status, body = self.get("/v1/orders/WMS-9823")
        self.assertEqual((status, body["order"]["mission_ids"]),
                         (200, ["mission-044"]))
        status, body = self.get("/v1/missions/mission-044")
        self.assertEqual((status, body["mission"]["state"]), (200, "running"))
        status, body = self.get("/v1/incidents/incident-001")
        self.assertEqual(status, 200)
        incident = body["incident"]
        self.assertEqual(incident["state"], "monitoring")
        self.assertEqual(incident["fracas_id"], "FRACAS-001")
        self.assertEqual(incident["configuration_id"], "cfg-cp-v2-004")
        self.assertEqual(incident["equation"],
                         "SF_grip = 2 * mu * clamp_force / (mass * g)")
        self.assertEqual(len(incident["required_validation"]), 3)
        self.assertTrue(incident["release"]["containment_closed"])
        status, body = self.get("/v1/kpis")
        self.assertEqual(status, 200)
        self.assertEqual(body["kpis"]["lost_picks_estimate"]["status"], "ASSUMED")

    def test_missing_resources_and_bad_paths_return_404(self):
        for path in ("/v1/assets/CP-999", "/v1/assets/CP-999/observations",
                     "/v1/orders/WMS-0000", "/v1/missions/mission-999",
                     "/v1/incidents/incident-999", "/v1/unknown",
                     "/v1/assets/../kpis", "/v1", "/"):
            status, body = self.get(path)
            self.assertEqual(status, 404, path)
            self.assertIn("not found", body["error"])
            self.assertEqual(body["maturity"], "REPLAY")

    def test_commands_and_replay_submission_fail_closed(self):
        for method, path in (("POST", "/v1/missions:dispatch"),
                             ("POST", "/v1/missions/mission-044:pause"),
                             ("POST", "/v1/assets/CP-007/actions"),
                             ("POST", "/v1/assets/CP-007/locks"),
                             ("DELETE", "/v1/assets/CP-007/locks/lock-1"),
                             ("POST", "/v1/engineering/jobs"),
                             ("PUT", "/v1/kpis")):
            status, body = self.api.handle(method, path)
            self.assertEqual(status, 405, (method, path))
            self.assertEqual(body["error"], "commands disabled")
            self.assertEqual(body["detail"], COMMAND_DISABLED)
            self.assertEqual(body["maturity"], "REPLAY")
        status, body = self.api.handle("POST", "/v1/replay",
                                       {"events": [{"event_type": "telemetry.observed"}]})
        self.assertEqual(status, 403)
        self.assertIn("not authorised", body["error"])

    def test_forged_query_or_header_cannot_promote_maturity(self):
        status, body = self.get(
            "/v1/kpis?maturity=PRODUCTION&live=true&state=CONNECTED_PILOT")
        self.assertEqual(status, 200)
        self.assertEqual(body["maturity"], "REPLAY")
        self.assertEqual(body["kpis"]["maturity"], "REPLAY")
        self.assertEqual(self.api.maturity, "REPLAY")
        status, body = self.get("/v1/assets/CP-007?maturity=RELEASED_ENGINEERING")
        self.assertEqual(body["maturity"], "REPLAY")

    def test_route_contract_is_read_only(self):
        self.assertEqual(len(READ_ROUTES), 9)
        self.assertTrue(all(route.startswith("GET ") for route in READ_ROUTES))
        self.assertFalse(hasattr(self.api, "dispatch"))
        self.assertFalse(hasattr(self.api, "execute"))


class CliAndBoundaryTests(unittest.TestCase):
    def test_cli_prints_machine_readable_summary(self):
        proc = subprocess.run(
            [sys.executable, "-m", "adapters.replay",
             str(FIXTURE), "--get", "/v1/kpis"],
            cwd=str(ROOT), capture_output=True, text=True, timeout=60)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        summary = json.loads(proc.stdout)
        self.assertEqual(summary["maturity"], "REPLAY")
        self.assertEqual(summary["stats"]["accepted"], 22)
        self.assertEqual(summary["violations"], [])
        self.assertEqual(summary["incidents"]["incident-001"]["state"], "monitoring")
        status, body = summary["api"]["/v1/kpis"]
        self.assertEqual(status, 200)
        self.assertEqual(body["maturity"], "REPLAY")
        self.assertEqual(body["kpis"]["lost_picks_estimate"]["value"], 270.0)

    def test_no_secrets_or_command_claims_in_new_code(self):
        roots = [ROOT / "contracts", ROOT / "adapters", ROOT / "operations",
                 ROOT / "examples" / "replay"]
        banned = ("TELEMETRY_TOKEN", "BEGIN PRIVATE KEY", "ghp_", "xoxb-",
                  "sk-live", "password=")
        for base in roots:
            for path in base.rglob("*"):
                if path.is_dir() or path.suffix not in (".py", ".json", ".jsonl", ".mjs"):
                    continue
                text = path.read_text(encoding="utf-8")
                for token in banned:
                    self.assertNotIn(token, text, (path.name, token))

    def test_existing_v1_modules_are_untouched_by_slice(self):
        # The replay slice adds packages only; v1 contracts keep their versions.
        from warehouse_mcp import digital_thread
        self.assertEqual(digital_thread.SCHEMA_VERSION, "warehouse.telemetry/1.0")
        self.assertEqual(digital_thread.PACKAGE_VERSION, "warehouse.analysis-job/1.0")
        self.assertNotIn("warehouse.event/2.0", digital_thread.__file__)


if __name__ == "__main__":
    unittest.main()
