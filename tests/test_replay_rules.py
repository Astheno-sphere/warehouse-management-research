"""Release rules and semantic fail-closed tests for the replay slice."""
import unittest
from copy import deepcopy

from adapters.replay import ReplayAdapter
from operations.incidents import release_blockers
from operations.projections import project
from tests.replay_helpers import (
    EQ, INC_CTX, fixture_events, make_event, to_lines,
)


class ReleaseRuleTests(unittest.TestCase):
    PREFIX_CORRECTED = 15  # fixture indices 0..14 end at incident "corrected"

    def prefix(self):
        return deepcopy(fixture_events()[: self.PREFIX_CORRECTED])

    def test_note_alone_cannot_release_when_gate_fails(self):
        events = self.prefix()
        next_seq = len(events)
        events.append(make_event(next_seq, "verification.recorded", occurred="2026-12-23T10:02:10.000Z",
                                 context=INC_CTX,
                                 payload={"verification_id": "ver-x", "method": "replay",
                                          "result": "pass"}))
        events.append(make_event(next_seq + 1, "approval.recorded", occurred="2026-12-23T10:02:20.000Z",
                                 context=INC_CTX,
                                 payload={"approval_id": "appr-x", "approver": "demo-human",
                                          "role": "human engineering approver",
                                          "decision": "approved"}))
        events.append(make_event(next_seq + 2, "incident.transition", occurred="2026-12-23T10:02:30.000Z",
                                 context=INC_CTX,
                                 payload={"to": "verified", "if_state": "corrected"}))
        events.append(make_event(next_seq + 3, "incident.transition", occurred="2026-12-23T10:02:40.000Z",
                                 context=INC_CTX,
                                 payload={"to": "released", "if_state": "verified"}))
        model = project(self._replay(events))
        inc = model["incidents"]["incident-001"]
        self.assertEqual(inc["state"], "verified")
        self.assertEqual(len(inc["notes"]), 1)
        self.assertEqual(len(inc["gates"]), 1)
        self.assertFalse(inc["gates"][0]["pass"])
        reasons = " ".join(v["reason"] for v in model["violations"])
        self.assertIn("release blocked", reasons)
        self.assertIn("gate PASS after incident opened is missing", reasons)
        self.assertFalse(inc["release"]["allowed"])
        self.assertIn("gate PASS after incident opened is missing", inc["release"]["blockers"])
        self.assertFalse(inc["release"]["containment_closed"])

    def test_forged_gate_pass_claim_fails_closed(self):
        events = self.prefix()
        forged = make_event(len(events), "gate.evaluated", occurred="2026-12-23T10:02:00.000Z",
                            context=INC_CTX,
                            evidence="CALCULATED",
                            payload={"gate_id": "gate-forged", "pass": True, "sf": 1.53,
                                     "equation": EQ,
                                     "inputs": {"friction_coeff": 0.15,
                                                "clamp_force_n": 1200,
                                                "payload_kg": 30, "g": 9.81}})
        events.append(forged)
        model = project(self._replay(events))
        inc = model["incidents"]["incident-001"]
        self.assertEqual(inc["gate"]["pass"], False)
        self.assertEqual(inc["gate"]["sf"], 1.22)
        self.assertFalse(inc["gate"]["consistent"])
        self.assertEqual(inc["gate"]["claimed_pass"], True)
        reasons = " ".join(v["reason"] for v in model["violations"])
        self.assertIn("contradicts the recomputed grip screen", reasons)

    def test_release_blocked_without_human_approval(self):
        events = deepcopy(fixture_events())
        events[17]["payload"]["role"] = "automation-bot"
        model = self._model(events)
        inc = model["incidents"]["incident-001"]
        self.assertEqual(inc["state"], "verified")
        self.assertFalse(inc["approvals"][0]["human"])
        self.assertIn("human approval is missing", inc["release"]["blockers"])
        self.assertTrue(any("release blocked" in v["reason"] for v in model["violations"]))

    def test_release_blocked_with_failed_or_non_replay_verification(self):
        events = deepcopy(fixture_events())
        events[16]["payload"]["method"] = "test-rig"
        model = self._model(events)
        inc = model["incidents"]["incident-001"]
        self.assertEqual(inc["state"], "verified")
        self.assertIn("passing replayed verification is missing",
                      inc["release"]["blockers"])

    def test_release_blocked_when_gate_predates_incident(self):
        events = self.prefix()
        # A gate event stamped before the incident opened must not release.
        early = make_event(len(events), "gate.evaluated", occurred="2026-12-23T09:59:00.000Z",
                           context=INC_CTX, evidence="CALCULATED",
                           payload={"gate_id": "gate-early", "pass": True, "sf": 1.53,
                                    "equation": EQ,
                                    "inputs": {"friction_coeff": 0.15,
                                               "clamp_force_n": 1500,
                                               "payload_kg": 30, "g": 9.81}})
        # Separate source stream: the fixture stream rejects backwards time.
        early["source"] = {"kind": "manual", "id": "gate-bench", "sequence": 0}
        events.append(early)
        model = self._replay(events)
        projected = project(model)
        inc = projected["incidents"]["incident-001"]
        self.assertFalse(inc["gate"]["after_opened"])
        self.assertIn("gate PASS after incident opened is missing",
                      inc["release"]["blockers"])

    def test_verified_to_diagnosed_needs_failed_verification(self):
        events = self.prefix()
        base = len(events)
        events.append(make_event(base, "incident.transition",
                                 occurred="2026-12-23T10:02:30.000Z", context=INC_CTX,
                                 payload={"to": "verified", "if_state": "corrected"}))
        events.append(make_event(base + 1, "incident.transition",
                                 occurred="2026-12-23T10:02:40.000Z", context=INC_CTX,
                                 payload={"to": "diagnosed", "if_state": "verified"}))
        model = project(self._replay(events))
        inc = model["incidents"]["incident-001"]
        self.assertEqual(inc["state"], "verified")
        self.assertIn("failed verification",
                      " ".join(v["reason"] for v in model["violations"]))
        events.append(make_event(base + 2, "verification.recorded",
                                 occurred="2026-12-23T10:02:45.000Z", context=INC_CTX,
                                 payload={"method": "replay", "result": "fail"}))
        events.append(make_event(base + 3, "incident.transition",
                                 occurred="2026-12-23T10:02:50.000Z", context=INC_CTX,
                                 payload={"to": "diagnosed", "if_state": "verified"}))
        model = project(self._replay(events))
        self.assertEqual(model["incidents"]["incident-001"]["state"], "diagnosed")
        self.assertEqual(len(model["violations"]), 1)

    def test_release_blockers_function_directly(self):
        inc = {"opened_at": "2026-12-23T10:00:06.000Z"}
        note = [{"at": "2026-12-23T10:01:00.000Z", "text": "fixed"}]
        gate_fail = {"pass": False, "at": "2026-12-23T10:02:00.000Z"}
        gate_pass = {"pass": True, "at": "2026-12-23T10:02:00.000Z"}
        ver = [{"method": "replay", "result": "pass", "at": "2026-12-23T10:02:10.000Z"}]
        appr = [{"approver": "human", "role": "shift lead", "decision": "approved",
                 "at": "2026-12-23T10:02:20.000Z"}]
        self.assertEqual(len(release_blockers(inc, gate_fail, note, ver, appr)), 1)
        self.assertEqual(len(release_blockers(inc, gate_pass, note, [], [])), 2)
        self.assertEqual(release_blockers(inc, gate_pass, note, ver, appr), [])

    def _model(self, events):
        return project(self._replay(events))

    def _replay(self, events):
        adapter = ReplayAdapter()
        return adapter.replay_lines(to_lines(events))


class SemanticFailClosedTests(unittest.TestCase):
    def test_deduplicated_incident_open(self):
        events = deepcopy(fixture_events()[:8])  # through incident.opened
        dup = make_event(len(events), "incident.opened",
                         occurred="2026-12-23T10:00:10.000Z",
                         context={"order_id": "WMS-9823", "mission_id": "mission-044",
                                  "incident_id": "incident-002",
                                  "fracas_id": "FRACAS-002"},
                         payload={"failure_mode": "frozen_condensation"})
        events.append(dup)
        model = project(ReplayAdapter().replay_lines(to_lines(events)))
        self.assertEqual(sorted(model["incidents"]), ["incident-001"])
        inc = model["incidents"]["incident-001"]
        self.assertEqual(inc["deduplicated_events"], [dup["event_id"]])
        self.assertIsNone(inc["fracas_id"] and None)  # FRACAS-002 not attached
        self.assertEqual(inc["fracas_id"], "FRACAS-001")

    def test_stale_configuration_event_is_rejected(self):
        events = deepcopy(fixture_events()[:8])
        stale = make_event(len(events), "telemetry.observed",
                           occurred="2026-12-23T10:00:20.000Z",
                           context={"order_id": "WMS-9823", "mission_id": "mission-044"},
                           measurements=[{"signal": "clamp_force", "value": 1310,
                                          "unit": "N", "quality": "good"}])
        stale["asset"]["configuration_id"] = "cfg-cp-v2-002"
        events.append(stale)
        model = project(ReplayAdapter().replay_lines(to_lines(events)))
        self.assertEqual(len(model["observations"]["CP-007"]), 1)
        self.assertIn("stale configuration", " ".join(v["reason"] for v in model["violations"]))

    def test_illegal_and_cas_mismatch_transitions_are_violations(self):
        events = deepcopy(fixture_events()[:8])
        base = len(events)
        events.append(make_event(base, "incident.transition",
                                 occurred="2026-12-23T10:00:30.000Z", context=INC_CTX,
                                 payload={"to": "triaged", "if_state": "contained"}))
        events.append(make_event(base + 1, "incident.transition",
                                 occurred="2026-12-23T10:00:40.000Z", context=INC_CTX,
                                 payload={"to": "released", "if_state": "detected"}))
        model = project(ReplayAdapter().replay_lines(to_lines(events)))
        inc = model["incidents"]["incident-001"]
        self.assertEqual(inc["state"], "detected")
        reasons = " ".join(v["reason"] for v in model["violations"])
        self.assertIn("compare-and-set mismatch", reasons)
        self.assertIn("illegal incident transition", reasons)

    def test_unknown_failure_mode_routes_to_violation(self):
        events = deepcopy(fixture_events()[:8])[:7]
        opened = make_event(len(events), "incident.opened",
                            occurred="2026-12-23T10:00:06.000Z", context=INC_CTX,
                            payload={"failure_mode": "made_up_mode"})
        events.append(opened)
        model = project(ReplayAdapter().replay_lines(to_lines(events)))
        self.assertEqual(model["incidents"], {})
        self.assertIn("unknown failure_mode", " ".join(v["reason"] for v in model["violations"]))


if __name__ == "__main__":
    unittest.main()
