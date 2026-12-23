"""Phase 2 monitoring rules: recurrence, closure and evidence-gated release."""
import unittest
from copy import deepcopy

from operations.incident_events import evidence_count  # noqa: F401
from operations.incidents import BLOCKER_EVIDENCE
from operations.projections import project
from tests.test_incident_events import EQ, add, base_events, model_for, reasons


class MonitoringTests(unittest.TestCase):
    def _to_monitoring(self):
        events = base_events()
        add(events, "incident.transition", "2026-12-23T10:00:10.000Z",
            payload={"if_state": "detected", "to": "triaged"})
        add(events, "incident.transition", "2026-12-23T10:00:20.000Z",
            payload={"if_state": "triaged", "to": "contained"})
        add(events, "incident.transition", "2026-12-23T10:00:30.000Z",
            payload={"if_state": "contained", "to": "diagnosed"})
        add(events, "engineering.note", "2026-12-23T10:00:40.000Z",
            payload={"note_id": "n-1", "author": "eng", "text": "Evidence saved."})
        add(events, "gate.evaluated", "2026-12-23T10:00:50.000Z", evidence="CALCULATED",
            payload={"gate_id": "g-1", "equation": EQ, "pass": True, "sf": 1.53,
                     "inputs": {"clamp_force_n": 1500, "friction_coeff": 0.15,
                                "payload_kg": 30, "g": 9.82}})
        add(events, "incident.transition", "2026-12-23T10:01:00.000Z",
            payload={"if_state": "diagnosed", "to": "corrected"})
        add(events, "verification.recorded", "2026-12-23T10:01:10.000Z",
            payload={"verification_id": "v-1", "method": "replay", "result": "pass"})
        add(events, "approval.recorded", "2026-12-23T10:01:20.000Z",
            payload={"approval_id": "a-1", "approver": "human-approver",
                     "role": "human engineering approver", "decision": "approved"})
        add(events, "incident.transition", "2026-12-23T10:01:30.000Z",
            payload={"if_state": "corrected", "to": "verified"})
        add(events, "incident.transition", "2026-12-23T10:01:40.000Z",
            payload={"if_state": "verified", "to": "released"})
        add(events, "incident.transition", "2026-12-23T10:01:50.000Z",
            payload={"if_state": "released", "to": "monitoring"})
        return events

    def test_recurrence_needs_reason_and_reopens(self):
        events = self._to_monitoring()
        add(events, "incident.transition", "2026-12-23T10:10:00.000Z",
            payload={"if_state": "monitoring", "to": "detected"})
        model = model_for(events)
        inc = model["incidents"]["incident-001"]
        self.assertEqual(inc["state"], "monitoring")
        self.assertEqual(inc["recurrence_count"], 0)
        self.assertIn("recurrence reopen needs payload.reason", reasons(model))
        add(events, "incident.transition", "2026-12-23T10:20:00.000Z",
            payload={"if_state": "monitoring", "to": "detected",
                     "reason": "Wet pads seen again after dock move."})
        model = model_for(events)
        inc = model["incidents"]["incident-001"]
        self.assertEqual(inc["state"], "detected")
        self.assertEqual(inc["recurrence_count"], 1)
        self.assertEqual(inc["recurrences"][0]["reason"],
                         "Wet pads seen again after dock move.")
        self.assertIsNone(inc["released_at"])
        self.assertFalse(inc["release"]["allowed"])

    def test_closure_needs_elapsed_effectiveness_window(self):
        base = self._to_monitoring()
        cases = [
            ("2026-12-23T10:30:00.000Z", {"closure_note": "Looks fine."},
             "closure needs numeric payload.effectiveness_window_min"),
            ("2026-12-23T10:30:00.000Z", {"effectiveness_window_min": 60},
             "not elapsed"),
            ("2026-12-23T11:05:00.000Z", {"effectiveness_window_min": 30},
             "must be between 60 and 1440"),
            ("2026-12-23T11:05:00.000Z", {"effectiveness_window_min": 100000},
             "must be between 60 and 1440"),
        ]
        for at, extra, expected in cases:
            events = deepcopy(base)
            add(events, "incident.transition", at,
                payload={"if_state": "monitoring", "to": "closed", **extra})
            model = model_for(events)
            inc = model["incidents"]["incident-001"]
            self.assertEqual(inc["state"], "monitoring", expected)
            self.assertIn(expected, reasons(model))
        events = deepcopy(base)
        add(events, "incident.transition", "2026-12-23T11:05:00.000Z",
            payload={"if_state": "monitoring", "to": "closed",
                     "effectiveness_window_min": 60,
                     "closure_note": "60 min with no recurrence."})
        model = model_for(events)
        self.assertEqual(model["violations"], [])
        inc = model["incidents"]["incident-001"]
        self.assertEqual(inc["state"], "closed")
        self.assertEqual(inc["closed_at"], "2026-12-23T11:05:00.000Z")
        self.assertFalse(inc["release"]["allowed"] is False)
        self.assertEqual(inc["evidence_bundle"]["state"], "closed")


class EvidenceGateTests(unittest.TestCase):
    def test_release_blocked_when_evidence_is_absent(self):
        events = base_events(with_evidence=False)
        add(events, "incident.transition", "2026-12-23T10:00:10.000Z",
            payload={"if_state": "detected", "to": "triaged"})
        add(events, "incident.transition", "2026-12-23T10:00:20.000Z",
            payload={"if_state": "triaged", "to": "contained"})
        add(events, "incident.transition", "2026-12-23T10:00:30.000Z",
            payload={"if_state": "contained", "to": "diagnosed"})
        add(events, "engineering.note", "2026-12-23T10:00:40.000Z",
            payload={"note_id": "n-1", "author": "eng", "text": "Evidence saved."})
        add(events, "gate.evaluated", "2026-12-23T10:00:50.000Z", evidence="CALCULATED",
            payload={"gate_id": "g-1", "equation": EQ, "pass": True, "sf": 1.53,
                     "inputs": {"clamp_force_n": 1500, "friction_coeff": 0.15,
                                "payload_kg": 30, "g": 9.81}})
        add(events, "incident.transition", "2026-12-23T10:01:00.000Z",
            payload={"if_state": "diagnosed", "to": "corrected"})
        add(events, "verification.recorded", "2026-12-23T10:01:10.000Z",
            payload={"verification_id": "v-1", "method": "replay", "result": "pass"})
        add(events, "approval.recorded", "2026-12-23T10:01:20.000Z",
            payload={"approval_id": "a-1", "approver": "human-approver",
                     "role": "human engineering approver", "decision": "approved"})
        add(events, "incident.transition", "2026-12-23T10:01:30.000Z",
            payload={"if_state": "corrected", "to": "verified"})
        add(events, "incident.transition", "2026-12-23T10:01:40.000Z",
            payload={"if_state": "verified", "to": "released"})
        model = model_for(events)
        inc = model["incidents"]["incident-001"]
        self.assertEqual(inc["state"], "verified")
        self.assertFalse(inc["release"]["allowed"])
        self.assertEqual(inc["evidence_window"]["evidence_count"], 0)
        self.assertIn(BLOCKER_EVIDENCE, inc["release"]["blockers"])
        self.assertIn("release blocked", reasons(model))
        self.assertIn(BLOCKER_EVIDENCE, reasons(model))


if __name__ == "__main__":
    unittest.main()
