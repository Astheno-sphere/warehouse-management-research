"""Sustained alarms, notification outbox and replay-only alarm routes."""
import unittest

from adapters.replay import replay_file
from operations.alarms import ALARM_DEFINITIONS, OUTBOX_CHANNEL
from operations.api import ALARM_ROUTES, READ_ROUTES, ReadOnlyApi
from operations.projections import project
from tests.replay_helpers import (
    EQ, FIXTURE, ROOT, make_event, replay_events,
)

LIFECYCLE = ROOT / "examples" / "replay" / "incident-lifecycle.jsonl"


def base(with_mode=False):
    events = [
        make_event(0, "order.created", occurred="2026-12-23T10:00:00.000Z",
                   context={"order_id": "WMS-9", "mode": "queue"},
                   payload={"order_lines": 3}),
        make_event(1, "mission.created", occurred="2026-12-23T10:00:01.000Z",
                   context={"order_id": "WMS-9", "mission_id": "m-9", "mode": "queue"}),
    ]
    if with_mode:
        events.append(make_event(2, "asset.mode.changed",
                                 occurred="2026-12-23T10:00:02.000Z",
                                 payload={"if_state": "queue", "to": "autonomous-pick"}))
    return events


def telemetry(events, at, value, mode="queue"):
    events.append(make_event(
        len(events), "telemetry.observed", occurred=at,
        context={"order_id": "WMS-9", "mission_id": "m-9", "mode": mode},
        measurements=[{"signal": "pad_friction_coeff", "value": value,
                       "unit": "1", "quality": "good"}]))
    return events


def screen(events, at, sf, clamp):
    events.append(make_event(
        len(events), "screen.calculated", occurred=at, evidence="CALCULATED",
        context={"order_id": "WMS-9", "mission_id": "m-9", "mode": "autonomous-pick"},
        measurements=[{"signal": "grip_safety_factor", "value": sf,
                       "unit": "1", "quality": "good"}],
        payload={"equation": EQ, "inputs": {
            "clamp_force_n": clamp, "friction_coeff": 0.15,
            "payload_kg": 30, "g": 9.81}}))
    return events


def model_for(events):
    return project(replay_events(events))


class SustainedAlarmTests(unittest.TestCase):
    def test_rules_have_sustained_hold_and_severity(self):
        for rule in ALARM_DEFINITIONS:
            self.assertGreaterEqual(rule["sustained_for_sec"], 1)
            self.assertIn(rule["severity"], ("WARNING", "ERROR"))
            self.assertTrue(rule["notify_roles"])

    def test_single_low_sample_does_not_raise(self):
        events = telemetry(base(), "2026-12-23T10:00:05.000Z", 0.15)
        model = model_for(events)
        self.assertEqual(model["alarms"], [])
        self.assertEqual(model["notifications"], [])
        self.assertEqual(model["violations"], [])

    def test_sustained_threshold_raises_once_and_clears(self):
        events = telemetry(base(), "2026-12-23T10:00:01.000Z", 0.15)
        telemetry(events, "2026-12-23T10:00:05.000Z", 0.15)
        telemetry(events, "2026-12-23T10:00:11.000Z", 0.15)
        telemetry(events, "2026-12-23T10:00:12.000Z", 0.15)
        model = model_for(events)
        self.assertEqual(model["violations"], [])
        self.assertEqual(len(model["alarms"]), 1)
        alarm = model["alarms"][0]
        self.assertEqual(alarm["rule_id"], "pad_friction_low")
        self.assertEqual(alarm["state"], "active")
        self.assertEqual(alarm["severity"], "WARNING")
        self.assertEqual(alarm["started_at"], "2026-12-23T10:00:01.000Z")
        self.assertEqual(alarm["triggered_at"], "2026-12-23T10:00:11.000Z")
        self.assertEqual(alarm["sustained_for_sec"], 10)
        self.assertEqual(alarm["sample_count"], 3)
        self.assertEqual(alarm["evidence_status"], "SIMULATED")
        self.assertEqual(len(alarm["evidence_event_ids"]), 3)
        self.assertEqual(model["kpis"]["alarms_active"], 1)
        notes = [n for n in model["notifications"] if n["kind"] == "alarm.triggered"]
        self.assertEqual(len(notes), 1)
        self.assertFalse(notes[0]["delivered"])
        self.assertEqual(notes[0]["delivery_mode"], "outbox_only")
        self.assertEqual(notes[0]["channels"], [OUTBOX_CHANNEL])
        self.assertEqual(notes[0]["alarm_id"], alarm["alarm_id"])

        telemetry(events, "2026-12-23T10:00:20.000Z", 0.25)
        cleared = model_for(events)
        self.assertEqual(len(cleared["alarms"]), 1)
        self.assertEqual(cleared["alarms"][0]["state"], "cleared")
        self.assertEqual(cleared["alarms"][0]["cleared_at"],
                         "2026-12-23T10:00:20.000Z")
        self.assertEqual(cleared["kpis"]["alarms_active"], 0)

    def test_flapping_below_hold_time_never_raises(self):
        events = telemetry(base(), "2026-12-23T10:00:01.000Z", 0.15)
        telemetry(events, "2026-12-23T10:00:07.000Z", 0.15)
        telemetry(events, "2026-12-23T10:00:09.000Z", 0.25)
        telemetry(events, "2026-12-23T10:00:10.000Z", 0.15)
        telemetry(events, "2026-12-23T10:00:16.000Z", 0.15)
        telemetry(events, "2026-12-23T10:00:19.000Z", 0.15)
        model = model_for(events)
        self.assertEqual(model["alarms"], [])
        self.assertEqual(model["notifications"], [])

    def test_mode_scoped_rule_uses_asset_mode_at_sample(self):
        events = base(with_mode=False)
        screen(events, "2026-12-23T10:00:05.500Z", 1.22, 1200)
        screen(events, "2026-12-23T10:00:08.500Z", 1.22, 1200)
        screen(events, "2026-12-23T10:00:11.000Z", 1.22, 1200)
        queue_model = model_for(events)
        self.assertEqual(queue_model["alarms"], [])

        scoped = base(with_mode=True)
        screen(scoped, "2026-12-23T10:00:05.500Z", 1.22, 1200)
        screen(scoped, "2026-12-23T10:00:08.500Z", 1.22, 1200)
        screen(scoped, "2026-12-23T10:00:11.000Z", 1.22, 1200)
        model = model_for(scoped)
        self.assertEqual(model["violations"], [])
        self.assertEqual(len(model["alarms"]), 1)
        alarm = model["alarms"][0]
        self.assertEqual(alarm["rule_id"], "grip_sf_below_limit")
        self.assertEqual(alarm["severity"], "ERROR")
        self.assertEqual(alarm["mode"], "autonomous-pick")
        self.assertEqual(alarm["evidence_status"], "CALCULATED")
        self.assertEqual(sorted(model["notifications"][0]["roles"]),
                         ["reliability-engineer", "shift-lead"])


class NotificationOutboxTests(unittest.TestCase):
    def test_lifecycle_fixture_creates_outbox_records_only(self):
        model = project(replay_file(LIFECYCLE))
        self.assertEqual(model["violations"], [])
        self.assertEqual(model["alarms"], [])
        kinds = [n["kind"] for n in model["notifications"]]
        self.assertEqual(kinds, ["incident.opened", "incident.released", "incident.closed"])
        for note in model["notifications"]:
            self.assertFalse(note["delivered"])
            self.assertEqual(note["delivery_mode"], "outbox_only")
            self.assertEqual(note["incident_id"], "i1")
            self.assertEqual(note["channels"], [OUTBOX_CHANNEL])
            self.assertIn(note["evidence_status"],
                          ("REPORTED", "CALCULATED", "SIMULATED", "ASSUMED", "PROPOSED"))
        ids = [n["notification_id"] for n in model["notifications"]]
        self.assertEqual(len(ids), len(set(ids)))

    def test_frozen_fixture_still_clean_with_no_alarm(self):
        model = project(replay_file(FIXTURE))
        self.assertEqual(model["violations"], [])
        self.assertEqual(model["alarms"], [])
        kinds = [n["kind"] for n in model["notifications"]]
        self.assertEqual(kinds, ["incident.opened", "incident.released"])
        self.assertEqual(model["incidents"]["incident-001"]["state"], "monitoring")


class AlarmApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        events = telemetry(base(), "2026-12-23T10:00:01.000Z", 0.15)
        telemetry(events, "2026-12-23T10:00:05.000Z", 0.15)
        telemetry(events, "2026-12-23T10:00:11.000Z", 0.15)
        cls.model = model_for(events)
        cls.api = ReadOnlyApi(cls.model)
        cls.alarm_id = cls.model["alarms"][0]["alarm_id"]

    def test_alarm_routes_are_read_only_and_separate_from_base_routes(self):
        self.assertEqual(len(READ_ROUTES), 9)
        self.assertTrue(all(route.startswith("GET ") for route in ALARM_ROUTES))

    def test_list_get_and_filters(self):
        status, body = self.api.handle("GET", "/v1/alarms")
        self.assertEqual(status, 200)
        self.assertEqual(body["maturity"], "REPLAY")
        self.assertEqual(len(body["alarms"]), 1)
        status, body = self.api.handle("GET", "/v1/alarms", {"asset_id": "CP-007"})
        self.assertEqual(status, 200)
        self.assertEqual(len(body["alarms"]), 1)
        status, body = self.api.handle("GET", "/v1/alarms", {"asset_id": "SR-001"})
        self.assertEqual((status, body["alarms"]), (200, []))
        status, body = self.api.handle("GET", "/v1/alarms", {"state": "cleared"})
        self.assertEqual((status, body["alarms"]), (200, []))
        status, body = self.api.handle("GET", f"/v1/alarms/{self.alarm_id}")
        self.assertEqual(status, 200)
        self.assertEqual(body["alarm"]["alarm_id"], self.alarm_id)
        status, body = self.api.handle("GET", "/v1/alarms/alarm-missing")
        self.assertEqual(status, 404)
        status, body = self.api.handle("GET", "/v1/notifications")
        self.assertEqual(status, 200)
        self.assertEqual(len(body["notifications"]), 1)
        self.assertEqual(body["notifications"][0]["kind"], "alarm.triggered")
        status, body = self.api.handle("GET", "/v1/notifications", {"severity": "INFO"})
        self.assertEqual((status, body["notifications"]), (200, []))

    def test_alarm_routes_reject_commands_and_forged_maturity(self):
        for method in ("POST", "PUT", "PATCH", "DELETE"):
            for path in ("/v1/alarms", "/v1/notifications", f"/v1/alarms/{self.alarm_id}"):
                status, body = self.api.handle(method, path)
                self.assertEqual(status, 405, (method, path))
                self.assertEqual(body["maturity"], "REPLAY")
        status, body = self.api.handle(
            "GET", "/v1/alarms?maturity=PRODUCTION&live=true&connected=true")
        self.assertEqual(status, 200)
        self.assertEqual(body["maturity"], "REPLAY")
        self.assertEqual(len(body["alarms"]), 1)
        status, body = self.api.handle("GET", "/v1/alarms?state=CONNECTED_PILOT")
        self.assertEqual((status, body["maturity"], body["alarms"]),
                         (200, "REPLAY", []))


if __name__ == "__main__":
    unittest.main()
