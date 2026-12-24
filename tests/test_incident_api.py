"""Phase 2 incident views: depths API, bundle, reconstruction, CLI and fixture."""
import json
import subprocess
import sys
import unittest

from adapters.replay import replay_file
from contracts.events import EVENT_TYPES
from operations.api import (
    COMMAND_DISABLED, INCIDENT_VIEW_ROUTES, READ_ROUTES, ReadOnlyApi,
)
from operations.projections import project
from tests.replay_helpers import FIXTURE, ROOT, replay_events

LIFECYCLE = ROOT / "examples" / "replay" / "incident-lifecycle.jsonl"


class IncidentProductFixtureTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.replay = replay_file(LIFECYCLE)
        cls.model = project(cls.replay)
        cls.incident = cls.model["incidents"]["i1"]

    def test_lifecycle_fixture_replays_clean_to_closed(self):
        stats = self.replay["stats"]
        self.assertEqual((stats["accepted"], stats["rejected"], stats["gaps"]), (27, 0, 0))
        self.assertEqual(stats["lines"], 27)
        self.assertEqual(self.model["violations"], [])
        self.assertEqual(self.model["maturity"], "REPLAY")
        inc = self.incident
        self.assertEqual(inc["state"], "closed")
        self.assertEqual(inc["closed_at"], "2026-12-23T11:05:00.000Z")
        self.assertEqual(inc["recurrence_count"], 0)
        self.assertEqual([a["alias_id"] for a in inc["aliases"]], ["IN-88"])
        self.assertEqual(inc["aliases"][0]["source_system"], "inorbit-fixture")
        self.assertEqual(len(inc["comments"]), 1)
        self.assertEqual(len(inc["attachments"]), 1)
        self.assertFalse(inc["attachments"][0]["content_stored"])
        self.assertEqual(len(inc["attachments"][0]["sha256"]), 64)
        self.assertEqual(len(inc["repair_actions"]), 1)
        self.assertEqual(inc["repair_actions"][0]["status"], "applied")
        self.assertEqual([g["pass"] for g in inc["gates"]], [False, True])
        self.assertTrue(inc["release"]["allowed"])
        self.assertTrue(inc["release"]["containment_closed"])
        self.assertTrue(inc["release"]["fracas_monitoring"])
        self.assertEqual(inc["config_snapshot"]["mode"], "autonomous-pick")
        self.assertEqual(inc["config_snapshot"]["zone_id"], "fresh-zone-cold")
        self.assertEqual(inc["evidence_window"]["evidence_count"], 2)
        self.assertEqual(len(inc["evidence_bundle"]["bundle_digest"]), 64)
        self.assertEqual(inc["evidence_bundle"]["counts"]["comments"], 1)
        self.assertEqual(inc["evidence_bundle"]["counts"]["attachments"], 1)
        self.assertEqual(inc["evidence_bundle"]["counts"]["repair_actions"], 1)

    def test_incident_is_reconstructed_from_evidence_without_browser_storage(self):
        inc = self.incident
        window = inc["evidence_window"]
        kept_ids = set(window["event_ids"]) | set(window["causal_event_ids"])
        kept = [{k: v for k, v in e.items() if k != "event_digest"}
                for e in self.replay["accepted"] if e["event_id"] in kept_ids]
        self.assertEqual(len(window["causal_event_ids"]), 5)
        self.assertEqual(len(kept), 27)
        rebuilt_model = project(replay_events(kept))
        rebuilt = rebuilt_model["incidents"]["i1"]
        for key in ("state", "fracas_id", "configuration_id", "failure_mode",
                    "release", "aliases", "comments", "attachments",
                    "repair_actions", "verifications", "approvals", "closed_at",
                    "recurrence_count", "config_snapshot", "evidence_window",
                    "evidence_bundle"):
            self.assertEqual(rebuilt[key], inc[key], key)
        self.assertEqual(rebuilt_model["violations"], [])
        dump = json.dumps(self.model)
        self.assertNotIn("localStorage", dump)
        self.assertNotIn("sessionStorage", dump)

    def test_frozen_condensation_fixture_gets_snapshot_and_views(self):
        model = project(replay_file(FIXTURE))
        inc = model["incidents"]["incident-001"]
        self.assertEqual(model["violations"], [])
        self.assertEqual(inc["state"], "monitoring")
        self.assertTrue(inc["release"]["allowed"])
        snap = inc["config_snapshot"]
        self.assertEqual(snap["configuration_id"], "cfg-cp-v2-004")
        self.assertEqual(snap["mode"], "autonomous-pick")
        self.assertEqual(inc["evidence_window"]["evidence_count"], 2)
        self.assertEqual(inc["aliases"], [])
        self.assertEqual(inc["comments"], [])
        self.assertEqual(inc["attachments"], [])
        self.assertEqual(inc["repair_actions"], [])
        self.assertEqual(inc["recurrence_count"], 0)
        self.assertIsNone(inc["closed_at"])
        self.assertEqual(sorted(inc["views"]), ["executive", "methods", "reliability"])
        methods = inc["views"]["methods"]
        self.assertEqual(methods["equation"],
                         "SF_grip = 2 * mu * clamp_force / (mass * g)")
        self.assertEqual([s["sf"] for s in methods["screens"]], [1.22])
        signals = {m["signal"] for row in methods["telemetry_window"]
                   for m in row["measurements"]}
        self.assertEqual(signals, {"pad_friction_coeff", "carton_surface_temp"})
        self.assertEqual(methods["missing_data_policy"].split(".")[0],
                         "No measured production loss")
        executive = inc["views"]["executive"]
        self.assertEqual(executive["business_exposure"]["status"], "ASSUMED")
        self.assertEqual(executive["business_exposure"]["value"], 270.0)
        self.assertFalse(executive["decision_required"])


class IncidentDepthsApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.model = project(replay_file(LIFECYCLE))
        cls.api = ReadOnlyApi(cls.model)

    def get(self, path):
        return self.api.handle("GET", path)

    def test_three_depths_and_bundle_routes(self):
        status, body = self.get("/v1/incidents/i1/executive")
        self.assertEqual(status, 200)
        self.assertEqual(body["maturity"], "REPLAY")
        self.assertEqual(body["depth"], "executive")
        view = body["view"]
        self.assertEqual(view["audience"], "Executive")
        self.assertEqual(view["state"], "closed")
        self.assertTrue(view["unit_released"])
        self.assertFalse(view["decision_required"])
        self.assertEqual(view["business_exposure"]["status"], "ASSUMED")
        self.assertEqual(view["business_exposure"]["value"], 80.0)
        self.assertIn("not a measured production loss",
                      view["business_exposure"]["note"])
        status, body = self.get("/v1/incidents/i1/reliability")
        self.assertEqual(status, 200)
        view = body["view"]
        self.assertEqual(view["audience"], "Reliability")
        self.assertEqual(view["failure_mode"], "frozen_condensation")
        self.assertEqual(view["config_snapshot"]["zone_id"], "fresh-zone-cold")
        self.assertEqual([g["pass"] for g in view["gates"]], [False, True])
        self.assertEqual(len(view["repair_actions"]), 1)
        self.assertEqual(len(view["aliases"]), 1)
        self.assertEqual(view["evidence_bundle_digest"],
                         self.model["incidents"]["i1"]["evidence_bundle"]["bundle_digest"])
        status, body = self.get("/v1/incidents/i1/methods")
        self.assertEqual(status, 200)
        view = body["view"]
        self.assertEqual(view["audience"], "Methods")
        self.assertEqual(view["equation"],
                         "SF_grip = 2 * mu * clamp_force / (mass * g)")
        self.assertEqual([s["sf"] for s in view["screens"]], [1.22])
        self.assertEqual(view["screens"][0]["inputs"]["friction_coeff"], 0.15)
        self.assertEqual(len(view["required_validation"]), 2)
        self.assertEqual(view["telemetry_window"][0]["source"]["kind"], "replay")
        self.assertIn("blocks release", view["missing_data_policy"])
        self.assertEqual(set(view["evidence_status_labels"]),
                         {"REPORTED", "SIMULATED", "CALCULATED"})
        status, body = self.get("/v1/incidents/i1/bundle")
        self.assertEqual(status, 200)
        self.assertEqual(body["bundle"]["bundle_digest"],
                         self.model["incidents"]["i1"]["evidence_bundle"]["bundle_digest"])
        self.assertEqual(body["bundle"]["aliases"], ["IN-88"])

    def test_depth_routes_fail_closed(self):
        for depth in ("executive", "reliability", "methods", "bundle"):
            status, body = self.get(f"/v1/incidents/nope/{depth}")
            self.assertEqual(status, 404)
            self.assertIn("not found", body["error"])
            self.assertEqual(body["maturity"], "REPLAY")
        for method, path in (("POST", "/v1/incidents/i1/comments"),
                             ("POST", "/v1/incidents/i1/attachments"),
                             ("POST", "/v1/incidents/i1/aliases"),
                             ("PUT", "/v1/incidents/i1/executive")):
            status, body = self.api.handle(method, path)
            self.assertEqual(status, 405, (method, path))
            self.assertEqual(body["error"], "commands disabled")
            self.assertEqual(body["detail"], COMMAND_DISABLED)
        status, body = self.get("/v1/incidents/i1/executive?maturity=PRODUCTION")
        self.assertEqual(body["maturity"], "REPLAY")
        self.assertEqual(len(READ_ROUTES), 9)
        self.assertEqual(len(INCIDENT_VIEW_ROUTES), 4)
        self.assertTrue(all(r.startswith("GET ") for r in INCIDENT_VIEW_ROUTES))
        self.assertFalse(hasattr(self.api, "dispatch"))
        self.assertFalse(hasattr(self.api, "execute"))

    def test_phase2_event_types_are_registered(self):
        for etype in ("incident.alias.bound", "incident.comment.recorded",
                      "incident.attachment.recorded", "repair.action.recorded"):
            self.assertIn(etype, EVENT_TYPES)
        schema = json.loads((ROOT / "contracts" / "events" /
                             "event-v2.schema.json").read_text(encoding="utf-8"))
        self.assertEqual(set(schema["properties"]["event_type"]["enum"]),
                         set(EVENT_TYPES))


class IncidentCliTests(unittest.TestCase):
    def test_cli_serves_incident_depth(self):
        proc = subprocess.run(
            [sys.executable, "-m", "adapters.replay", str(LIFECYCLE),
             "--batch-size", "7", "--get", "/v1/incidents/i1/executive",
             "--get", "/v1/incidents/i1/methods"],
            cwd=str(ROOT), capture_output=True, text=True, timeout=60)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        summary = json.loads(proc.stdout)
        self.assertEqual(summary["maturity"], "REPLAY")
        self.assertEqual(summary["stats"]["accepted"], 27)
        self.assertEqual(summary["violations"], [])
        self.assertEqual(summary["incidents"]["i1"]["state"], "closed")
        status, body = summary["api"]["/v1/incidents/i1/executive"]
        self.assertEqual((status, body["view"]["audience"]), (200, "Executive"))
        status, body = summary["api"]["/v1/incidents/i1/methods"]
        self.assertEqual((status, body["view"]["audience"]), (200, "Methods"))
        self.assertEqual(summary["replay_digest"],
                         replay_file(LIFECYCLE, batch_size=1)["replay_digest"])
        self.assertEqual(summary["projection_digest"],
                         project(replay_file(LIFECYCLE, batch_size=1))["projection_digest"])


if __name__ == "__main__":
    unittest.main()
