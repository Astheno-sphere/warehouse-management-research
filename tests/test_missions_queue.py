"""Phase 3: mission queue rank, TTL, cancellation, one dispatch, frozen workflow."""
import json
import unittest

from adapters.replay import replay_file
from contracts.events import EVENT_TYPES
from operations.api import QUEUE_ROUTES, READ_ROUTES, ReadOnlyApi
from operations.projections import project
from tests.replay_helpers import ROOT, make_event, replay_events

FIXTURE = ROOT / "examples" / "replay" / "missions-queue.jsonl"
STEPS = ["approach", "clamp", "lift", "place"]


def base():
    return [
        make_event(0, "order.created", occurred="2026-12-23T10:00:00.000Z",
                   context={"order_id": "W8", "mode": "queue"},
                   payload={"order_lines": 2}),
        make_event(1, "mission.created", occurred="2026-12-23T10:00:01.000Z",
                   context={"order_id": "W8", "mission_id": "m1", "mode": "queue"}),
    ]


def add(events, etype, at, ctx=None, payload=None):
    seq = len(events)
    events.append(make_event(seq, etype, occurred=at,
                             context={"order_id": "W8", **(ctx or {})},
                             payload=payload))
    return events


def queued(events, mission="m1", at="2026-12-23T10:00:02.000Z", queue="q-cp-007",
           rank=1, ttl=300):
    return add(events, "mission.queued", at, {"mission_id": mission},
               {"mission_id": mission, "queue_id": queue, "rank": rank,
                "ttl_sec": ttl})


def model_for(events):
    return project(replay_events(events))


def reasons(model):
    return " | ".join(v["reason"] for v in model["violations"])


class QueueFixtureTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.replay = replay_file(FIXTURE)
        cls.model = project(cls.replay)

    def test_fixture_replays_clean_with_completed_work(self):
        stats = self.replay["stats"]
        self.assertEqual((stats["accepted"], stats["rejected"], stats["gaps"]), (17, 0, 0))
        self.assertEqual(self.model["violations"], [])
        missions = self.model["missions"]
        self.assertEqual(missions["m1"]["state"], "completed")
        self.assertEqual(missions["m2"]["state"], "completed")
        self.assertEqual(missions["m3"]["state"], "cancelled")
        self.assertEqual(missions["m1"]["dispatch_id"], "d1")
        self.assertEqual(missions["m1"]["workflow"]["workflow_id"], "wf-pick-v1")
        self.assertEqual(len(missions["m1"]["workflow"]["digest"]), 64)
        states = [e["state"] for e in self.model["queues"]]
        self.assertEqual(states, ["dispatched", "dispatched", "cancelled"])
        self.assertEqual([d["dispatch_id"] for d in self.model["dispatches"]], ["d1", "d2"])
        self.assertEqual(len(self.model["workflows"]), 1)
        completed = self.model["completed_work"]
        self.assertEqual([c["mission_id"] for c in completed], ["m1", "m2"])
        self.assertEqual(completed[0]["queue_wait_sec"], 3.0)
        self.assertEqual(completed[0]["service_sec"], 4.0)
        self.assertEqual(completed[1]["queue_wait_sec"], 0.5)
        self.assertEqual(completed[1]["service_sec"], 3.0)
        self.assertEqual(self.model["kpis"]["missions_completed"], 2)
        self.assertEqual(self.model["kpis"]["orders_completed"], 1)

    def test_dispatch_retry_is_idempotent(self):
        m1 = self.model["missions"]["m1"]
        starting = [h for h in m1["history"] if h.get("to") == "starting"]
        self.assertEqual(len(starting), 1)
        self.assertEqual(len(self.model["dispatches"]), 2)
        self.assertEqual(self.model["queues"][0]["dispatch_id"], "d1")


class DispatchTests(unittest.TestCase):
    def test_second_dispatch_id_is_rejected(self):
        events = queued(base())
        add(events, "dispatch.requested", "2026-12-23T10:00:05.000Z",
            {"mission_id": "m1"}, {"dispatch_id": "d1", "mission_id": "m1"})
        add(events, "dispatch.requested", "2026-12-23T10:00:06.000Z",
            {"mission_id": "m1"}, {"dispatch_id": "d2", "mission_id": "m1"})
        model = model_for(events)
        self.assertEqual(model["missions"]["m1"]["state"], "starting")
        self.assertEqual(len(model["dispatches"]), 1)
        self.assertEqual(model["dispatches"][0]["dispatch_id"], "d1")
        self.assertIn("mission is not queued; one dispatch only", reasons(model))

    def test_dispatch_id_reused_for_other_mission_is_rejected(self):
        events = queued(base())
        add(events, "mission.created", "2026-12-23T10:00:02.500Z",
            {"mission_id": "m2", "mode": "queue"})
        queued(events, mission="m2", at="2026-12-23T10:00:02.600Z", rank=2)
        add(events, "dispatch.requested", "2026-12-23T10:00:05.000Z",
            {"mission_id": "m1"}, {"dispatch_id": "d1", "mission_id": "m1"})
        add(events, "dispatch.requested", "2026-12-23T10:00:06.000Z",
            {"mission_id": "m2"}, {"dispatch_id": "d1", "mission_id": "m2"})
        model = model_for(events)
        self.assertEqual(model["missions"]["m2"]["state"], "queued")
        self.assertEqual(len(model["dispatches"]), 1)
        self.assertIn("conflict rejected", reasons(model))

    def test_queue_rank_order_blocks_later_rank(self):
        events = queued(base())
        add(events, "mission.created", "2026-12-23T10:00:02.500Z",
            {"mission_id": "m2", "mode": "queue"})
        queued(events, mission="m2", at="2026-12-23T10:00:02.600Z", rank=2)
        add(events, "dispatch.requested", "2026-12-23T10:00:05.000Z",
            {"mission_id": "m2"}, {"dispatch_id": "d2", "mission_id": "m2"})
        model = model_for(events)
        self.assertEqual(model["missions"]["m2"]["state"], "queued")
        self.assertEqual(model["dispatches"], [])
        self.assertIn("queue rank order violated", reasons(model))
        add(events, "dispatch.requested", "2026-12-23T10:00:06.000Z",
            {"mission_id": "m1"}, {"dispatch_id": "d1", "mission_id": "m1"})
        add(events, "dispatch.requested", "2026-12-23T10:00:07.000Z",
            {"mission_id": "m2"}, {"dispatch_id": "d2", "mission_id": "m2"})
        later = model_for(events)
        self.assertEqual(later["missions"]["m1"]["state"], "starting")
        self.assertEqual(later["missions"]["m2"]["state"], "starting")
        self.assertEqual([d["dispatch_id"] for d in later["dispatches"]], ["d1", "d2"])

    def test_duplicate_queue_rank_is_rejected(self):
        events = queued(base())
        add(events, "mission.created", "2026-12-23T10:00:02.500Z",
            {"mission_id": "m2", "mode": "queue"})
        queued(events, mission="m2", at="2026-12-23T10:00:02.600Z", rank=1)
        model = model_for(events)
        self.assertEqual(len(model["queues"]), 1)
        self.assertIn("queue rank 1", reasons(model))


class ExpiryCancellationTests(unittest.TestCase):
    def test_expired_entry_blocks_dispatch_and_late_cancel(self):
        events = queued(base(), ttl=60)
        add(events, "dispatch.requested", "2026-12-23T10:01:02.000Z",
            {"mission_id": "m1"}, {"dispatch_id": "d1", "mission_id": "m1"})
        add(events, "mission.transition", "2026-12-23T10:01:05.000Z",
            {"mission_id": "m1", "mode": "queue"},
            {"if_state": "queued", "to": "cancelled"})
        model = model_for(events)
        entry = model["queues"][0]
        self.assertEqual(entry["state"], "expired")
        self.assertEqual(entry["expired_at"], "2026-12-23T10:01:02.000Z")
        self.assertEqual(model["missions"]["m1"]["state"], "queued")
        self.assertEqual(model["dispatches"], [])
        self.assertIn("queue entry expired at 2026-12-23T10:01:02.000Z; dispatch rejected",
                      reasons(model))
        self.assertIn("late cancellation rejected", reasons(model))

    def test_cancel_before_expiry_marks_entry_cancelled(self):
        events = queued(base(), ttl=60)
        add(events, "mission.transition", "2026-12-23T10:00:30.000Z",
            {"mission_id": "m1", "mode": "queue"},
            {"if_state": "queued", "to": "cancelled"})
        add(events, "dispatch.requested", "2026-12-23T10:00:40.000Z",
            {"mission_id": "m1"}, {"dispatch_id": "d1", "mission_id": "m1"})
        model = model_for(events)
        self.assertEqual(model["violations"][0]["reason"], "mission is not queued; one dispatch only")
        self.assertEqual(model["queues"][0]["state"], "cancelled")
        self.assertEqual(model["queues"][0]["cancelled_at"], "2026-12-23T10:00:30.000Z")
        self.assertEqual(model["missions"]["m1"]["state"], "cancelled")
        self.assertEqual(model["dispatches"], [])

    def test_cancel_after_dispatch_is_rejected_by_state_machine(self):
        events = queued(base())
        add(events, "dispatch.requested", "2026-12-23T10:00:05.000Z",
            {"mission_id": "m1"}, {"dispatch_id": "d1", "mission_id": "m1"})
        add(events, "mission.transition", "2026-12-23T10:00:06.000Z",
            {"mission_id": "m1"}, {"if_state": "queued", "to": "cancelled"})
        model = model_for(events)
        self.assertEqual(model["missions"]["m1"]["state"], "starting")
        self.assertIn("compare-and-set", reasons(model))


class WorkflowTests(unittest.TestCase):
    def test_frozen_workflow_rejects_changed_definition(self):
        events = base()
        add(events, "mission.workflow.frozen", "2026-12-23T10:00:02.000Z",
            {"mission_id": "m1"}, {"mission_id": "m1", "workflow_id": "wf-1",
                                   "version": "1", "steps": STEPS})
        add(events, "mission.workflow.frozen", "2026-12-23T10:00:03.000Z",
            {"mission_id": "m1"}, {"mission_id": "m1", "workflow_id": "wf-1",
                                   "version": "1", "steps": STEPS})
        add(events, "mission.workflow.frozen", "2026-12-23T10:00:04.000Z",
            {"mission_id": "m1"}, {"mission_id": "m1", "workflow_id": "wf-1",
                                   "version": "2", "steps": STEPS + ["scan"]})
        model = model_for(events)
        self.assertEqual(model["missions"]["m1"]["workflow"]["version"], "1")
        self.assertEqual(len(model["workflows"]), 1)
        self.assertEqual(
            [v["reason"] for v in model["violations"]],
            ["workflow definition is frozen; different content rejected"])

    def test_bad_workflow_and_queue_payloads_are_rejected(self):
        events = queued(base(), rank=0, ttl=300)
        queued(events, at="2026-12-23T10:00:02.500Z", rank=1, ttl=0)
        add(events, "mission.workflow.frozen", "2026-12-23T10:00:03.000Z",
            {"mission_id": "m1"}, {"mission_id": "m1", "workflow_id": "wf-1",
                                   "version": "1", "steps": []})
        model = model_for(events)
        self.assertEqual(model["queues"], [])
        self.assertEqual(model["workflows"], [])
        text = reasons(model)
        self.assertIn("positive integer payload.rank", text)
        self.assertIn("payload.ttl_sec", text)
        self.assertIn("1 to 20 plain-text steps", text)


class QueueApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.model = project(replay_file(FIXTURE))
        cls.api = ReadOnlyApi(cls.model)

    def test_queue_routes_are_read_only(self):
        self.assertEqual(len(READ_ROUTES), 9)
        self.assertTrue(all(r.startswith("GET ") for r in QUEUE_ROUTES))

    def test_queue_dispatch_workflow_reads(self):
        status, body = self.api.handle("GET", "/v1/queues")
        self.assertEqual((status, body["maturity"], len(body["queues"])), (200, "REPLAY", 3))
        status, body = self.api.handle("GET", "/v1/queues", {"state": "cancelled"})
        self.assertEqual((status, len(body["queues"])), (200, 1))
        status, body = self.api.handle("GET", "/v1/queues", {"queue_id": "other"})
        self.assertEqual((status, body["queues"]), (200, []))
        status, body = self.api.handle("GET", "/v1/dispatches/d1")
        self.assertEqual(status, 200)
        self.assertEqual(body["dispatch"]["mission_id"], "m1")
        status, body = self.api.handle("GET", "/v1/dispatches/missing")
        self.assertEqual(status, 404)
        status, body = self.api.handle("GET", "/v1/workflows/wf-pick-v1")
        self.assertEqual(status, 200)
        self.assertEqual(body["workflow"]["steps"], STEPS)
        status, body = self.api.handle("GET", "/v1/workflows/missing")
        self.assertEqual(status, 404)

    def test_commands_and_forged_maturity_fail_closed(self):
        for method in ("POST", "PUT", "PATCH", "DELETE"):
            for path in ("/v1/queues", "/v1/dispatches/d1", "/v1/workflows/wf-pick-v1"):
                status, body = self.api.handle(method, path)
                self.assertEqual(status, 405, (method, path))
                self.assertEqual(body["maturity"], "REPLAY")
        status, body = self.api.handle(
            "GET", "/v1/queues?maturity=PRODUCTION&live=true&connected=true")
        self.assertEqual((status, body["maturity"], len(body["queues"])), (200, "REPLAY", 3))

    def test_phase3_event_types_are_registered(self):
        for etype in ("mission.queued", "mission.workflow.frozen", "dispatch.requested"):
            self.assertIn(etype, EVENT_TYPES)
        schema = json.loads((ROOT / "contracts" / "events" /
                             "event-v2.schema.json").read_text(encoding="utf-8"))
        self.assertEqual(set(schema["properties"]["event_type"]["enum"]),
                         set(EVENT_TYPES))


if __name__ == "__main__":
    unittest.main()
