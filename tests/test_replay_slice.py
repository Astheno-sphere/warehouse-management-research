"""End-to-end tests for the replay slice: adapter, ledger, projections."""
import json
import subprocess
import sys
import threading
import unittest
from copy import deepcopy
from pathlib import Path
from unittest import mock

from adapters.replay import ReplayAdapter, replay_file
from adapters.replay import jsonl as replay_module
from operations.incidents import screened_sf
from operations.projections import project
from tests.replay_helpers import (
    ASSET, BASE_CTX, EQ, FIXTURE, INC_CTX, ROOT, fixture_events, make_event,
    replay_events, to_lines,
)


class FixtureReplayTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.events = fixture_events()
        cls.replay = replay_file(FIXTURE)
        cls.model = project(cls.replay)
        cls.incident = cls.model["incidents"]["incident-001"]

    def test_fixture_has_no_rejections_or_violations(self):
        self.assertEqual(len(self.events), 22)
        self.assertEqual(self.replay["maturity"], "REPLAY")
        self.assertEqual(self.replay["stats"]["accepted"], 22)
        self.assertEqual(self.replay["stats"]["rejected"], 0)
        self.assertEqual(self.replay["stats"]["duplicates"], 0)
        self.assertEqual(self.replay["stats"]["gaps"], 0)
        self.assertEqual(self.replay["stats"]["truncated"], False)
        self.assertEqual(self.model["violations"], [])
        self.assertEqual(self.model["maturity"], "REPLAY")
        self.assertEqual(len(self.model["ledger_head"]), 64)
        self.assertEqual(len(self.model["replay_digest"]), 64)
        self.assertEqual(len(self.model["projection_digest"]), 64)

    def test_order_to_mission_to_mode(self):
        order = self.model["orders"]["WMS-9823"]
        self.assertEqual(order["mission_ids"], ["mission-044"])
        mission = self.model["missions"]["mission-044"]
        self.assertEqual(mission["order_id"], "WMS-9823")
        self.assertEqual(mission["asset_id"], "CP-007")
        self.assertEqual(mission["state"], "running")
        states = [h["to"] for h in mission["history"]]
        self.assertEqual(states, ["queued", "starting", "running", "paused", "running"])
        asset = self.model["assets"]["CP-007"]
        self.assertEqual(asset["current_mode"], "autonomous-pick")
        self.assertEqual(asset["configuration_id"], "cfg-cp-v2-004")
        self.assertEqual([m["mode"] for m in self.model["modes"]["CP-007"]],
                         ["autonomous-pick"])
        self.assertTrue(asset["available"])
        self.assertEqual(asset["unavailable_reasons"], [])

    def test_incident_evidence_labels_equation_and_validation(self):
        inc = self.incident
        self.assertEqual(inc["failure_mode"], "frozen_condensation")
        self.assertEqual(inc["fracas_id"], "FRACAS-001")
        self.assertEqual(inc["configuration_id"], "cfg-cp-v2-004")
        self.assertEqual(inc["asset_class"], "case-picker")
        self.assertEqual(inc["equation"], EQ)
        self.assertEqual(len(inc["required_validation"]), 3)
        self.assertIn("Pull-rig test", inc["required_validation"][0])
        self.assertEqual(inc["assumptions"][0]["status"], "ASSUMED")
        self.assertEqual(inc["assumptions"][0]["name"], "lost_picks_estimate")
        self.assertEqual(inc["screens"][0]["sf"], 1.22)
        self.assertFalse(inc["screens"][0]["pass"])
        self.assertEqual(inc["screens"][0]["evidence_status"], "CALCULATED")
        self.assertEqual(inc["screens"][0]["inputs"]["friction_coeff"], 0.15)
        self.assertEqual(screened_sf(0.15, 1200, 30), 1.22)
        self.assertEqual(screened_sf(0.15, 1500, 30), 1.53)
        window = inc["evidence_window"]
        self.assertEqual(window["from"], "2026-12-23T10:00:05.000Z")
        self.assertEqual(window["to"], "2026-12-23T10:02:50.000Z")
        self.assertIn("evt-01J00000000000000000000005", window["event_ids"])  # telemetry
        self.assertIn("evt-01J00000000000000000000013", window["event_ids"])  # gate fail
        self.assertEqual(len(inc["notes"]), 1)
        self.assertIn("Pull-rig validation still pending", inc["notes"][0]["text"])

    def test_gate_fail_cannot_release_and_full_path_reaches_monitoring(self):
        inc = self.incident
        self.assertEqual([g["pass"] for g in inc["gates"]], [False, True])
        self.assertEqual([g["sf"] for g in inc["gates"]], [1.22, 1.53])
        self.assertTrue(all(g["after_opened"] for g in inc["gates"]))
        self.assertEqual(inc["gate"]["pass"], True)
        self.assertEqual(inc["gate"]["gate_id"], "gate-002")
        self.assertEqual(inc["verifications"][0]["method"], "replay")
        self.assertEqual(inc["verifications"][0]["result"], "pass")
        self.assertEqual(inc["approvals"][0]["approver"], "demo-human-approver")
        self.assertTrue(inc["approvals"][0]["human"])
        self.assertEqual(inc["state"], "monitoring")
        self.assertEqual(inc["fracas_id"], "FRACAS-001")
        self.assertEqual(inc["release"],
                         {"allowed": True, "blockers": [], "containment_closed": True,
                          "fracas_monitoring": True})
        self.assertEqual(inc["evidence_window"]["to"], "2026-12-23T10:02:50.000Z")

    def test_kpis_lost_picks_is_an_assumption(self):
        kpis = self.model["kpis"]
        self.assertEqual(kpis["maturity"], "REPLAY")
        lost = kpis["lost_picks_estimate"]
        self.assertEqual(lost["value"], 270.0)
        self.assertEqual(lost["unit"], "picks")
        self.assertEqual(lost["status"], "ASSUMED")
        self.assertIn("not a measured production loss", lost["note"])
        self.assertEqual(kpis["incidents_total"], 1)
        self.assertEqual(kpis["engineer_notes"], 1)
        self.assertEqual(kpis["units_unavailable"], 0)
        self.assertEqual(kpis["evidence_counts"]["SIMULATED"], 19)
        self.assertEqual(kpis["evidence_counts"]["CALCULATED"], 3)
        self.assertEqual(kpis["evidence_counts"]["REPORTED"], 0)

    def test_telemetry_quality_and_source_provenance_are_kept(self):
        observations = self.model["observations"]["CP-007"]
        self.assertEqual(len(observations), 1)
        obs = observations[0]
        self.assertEqual(obs["evidence_status"], "SIMULATED")
        self.assertEqual(obs["source"], {"kind": "replay",
                                         "id": "frozen-condensation/WMS-9823",
                                         "sequence": 5})
        signals = {m["signal"]: m for m in obs["measurements"]}
        self.assertEqual(signals["pad_friction_coeff"]["value"], 0.15)
        self.assertEqual(signals["pad_friction_coeff"]["quality"], "good")
        self.assertEqual(signals["carton_surface_temp"]["unit"], "C")

    def test_unit_is_unavailable_while_incident_is_active(self):
        events = self.events[:9]  # through mission paused
        model = project(replay_events(events))
        asset = model["assets"]["CP-007"]
        self.assertFalse(asset["available"])
        self.assertEqual(asset["active_incidents"], ["incident-001"])
        reasons = " ".join(asset["unavailable_reasons"])
        self.assertIn("mission paused: mission-044", reasons)
        self.assertIn("active incident: incident-001", reasons)
        inc = model["incidents"]["incident-001"]
        self.assertEqual(inc["state"], "detected")
        self.assertFalse(inc["release"]["allowed"])
        self.assertEqual(len(inc["release"]["blockers"]), 4)
        self.assertEqual(model["kpis"]["units_unavailable"], 1)


class DeterminismTests(unittest.TestCase):
    def test_two_runs_and_all_batch_sizes_give_same_digests(self):
        results = [replay_file(FIXTURE, batch_size=size) for size in (1, 7, 50, 100)]
        first, second = results[0], results[1]
        self.assertEqual(first["replay_digest"], second["replay_digest"])
        self.assertEqual(first["ledger"]["head"], second["ledger"]["head"])
        self.assertEqual(first["ledger"], second["ledger"])
        model_a, model_b = project(first), project(second)
        self.assertEqual(model_a["projection_digest"], model_b["projection_digest"])
        self.assertEqual(model_a, model_b)
        self.assertEqual([r["stats"]["batches"] for r in results], [22, 4, 1, 1])
        self.assertTrue(all(r["stats"]["lines"] == 22 for r in results))
        self.assertEqual(len(results[2]["ledger"]["records"]), 22)

    def test_projection_is_reproducible_across_threads(self):
        digests = []
        lock = threading.Lock()
        barrier = threading.Barrier(4)

        def worker():
            barrier.wait()
            value = project(replay_file(FIXTURE))["projection_digest"]
            with lock:
                digests.append(value)

        threads = [threading.Thread(target=worker) for _ in range(4)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(len(digests), 4)
        self.assertEqual(len(set(digests)), 1)
        self.assertEqual(digests[0], project(replay_file(FIXTURE))["projection_digest"])

    def test_ledger_records_chain(self):
        replay = replay_file(FIXTURE)
        previous = None
        from contracts.events import digest
        for record in replay["ledger"]["records"]:
            self.assertEqual(record["previous_record_digest"], previous)
            expected = digest({"event_id": record["event_id"],
                               "event_digest": record["event_digest"],
                               "previous_record_digest": previous})
            self.assertEqual(record["record_digest"], expected)
            previous = record["record_digest"]
        self.assertEqual(previous, replay["ledger"]["head"])

    def test_replay_digest_changes_when_evidence_changes(self):
        events = fixture_events()
        events[6]["measurements"][0]["value"] = 1.30
        changed = project(replay_events(events))
        original = project(replay_file(FIXTURE))
        self.assertNotEqual(changed["projection_digest"], original["projection_digest"])
        self.assertIn("contradicts inputs",
                      " ".join(v["reason"] for v in changed["violations"]))


class AdversarialReplayTests(unittest.TestCase):
    def setUp(self):
        self.events = fixture_events()
        self.lines = to_lines(self.events)

    def test_identical_duplicate_is_idempotent(self):
        replay = ReplayAdapter().replay_lines(self.lines + [self.lines[0]])
        self.assertEqual(replay["stats"]["accepted"], 22)
        self.assertEqual(replay["stats"]["duplicates"], 1)
        self.assertEqual(replay["stats"]["rejected"], 0)
        self.assertEqual(replay["replay_digest"], replay_file(FIXTURE)["replay_digest"])

    def test_same_event_id_different_content_is_a_conflict(self):
        changed = deepcopy(self.events[0])
        changed["payload"]["order_lines"] = 99
        replay = ReplayAdapter().replay_lines(self.lines + [to_lines([changed])[0]])
        self.assertEqual(replay["stats"]["accepted"], 22)
        self.assertEqual(replay["stats"]["rejected"], 1)
        self.assertEqual(replay["rejected"][0]["kind"], "conflict")
        self.assertEqual(replay["rejected"][0]["event_id"], self.events[0]["event_id"])

    def test_corrupt_json_and_bad_utf8_are_quarantined(self):
        replay = ReplayAdapter().replay_lines(self.lines + ["{not json"])
        self.assertEqual(replay["stats"]["accepted"], 22)
        self.assertEqual(replay["rejected"][0]["kind"], "invalid")
        self.assertIn("invalid JSON", replay["rejected"][0]["reason"])
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "bad.jsonl"
            path.write_bytes(FIXTURE.read_bytes() + b"\xff\xfe\n")
            result = replay_file(path)
            self.assertEqual(result["stats"]["accepted"], 22)
            self.assertEqual(result["stats"]["rejected"], 1)
            self.assertEqual(result["rejected"][0]["reason"], "invalid UTF-8")

    def test_invalid_envelope_is_quarantined_not_coerced(self):
        bad = make_event(22, "telemetry.observed", event_id="evt-bad-unit",
                         occurred="2026-12-23T10:04:00.000Z",
                         measurements=[{"signal": "clamp_force", "value": 1310,
                                        "unit": "lbf", "quality": "good"}])
        replay = ReplayAdapter().replay_lines(self.lines + to_lines([bad]))
        self.assertEqual(replay["stats"]["accepted"], 22)
        self.assertEqual(replay["stats"]["rejected"], 1)
        self.assertEqual(replay["rejected"][0]["kind"], "quarantined")
        self.assertEqual(replay["rejected"][0]["event_id"], "evt-bad-unit")
        self.assertIn("not controlled", replay["rejected"][0]["reason"])

    def test_bad_quality_stays_bad_in_projection(self):
        bad = make_event(22, "telemetry.observed", event_id="evt-bad-quality",
                         context={"order_id": "WMS-9823", "mission_id": "mission-044"},
                         measurements=[{"signal": "clamp_force", "value": 900,
                                        "unit": "N", "quality": "bad"}])
        replay = ReplayAdapter().replay_lines(self.lines + to_lines([bad]))
        model = project(replay)
        self.assertEqual(model["violations"], [])
        obs = model["observations"]["CP-007"][-1]
        self.assertEqual(obs["measurements"][0]["quality"], "bad")

    def test_sequence_gap_emits_explicit_gap_row(self):
        events = [e for e in self.events if e["source"]["sequence"] != 2]
        replay = ReplayAdapter().replay_lines(to_lines(events))
        self.assertEqual(replay["stats"]["accepted"], 21)
        self.assertEqual(replay["stats"]["gaps"], 1)
        gap = replay["gaps"][0]
        self.assertEqual(gap["expected_sequence"], 2)
        self.assertEqual(gap["received_sequence"], 3)
        self.assertEqual(gap["source_id"], "frozen-condensation/WMS-9823")
        self.assertEqual(gap["before_event_id"], self.events[3]["event_id"])

    def test_repeated_or_reordered_sequence_is_rejected(self):
        repeated = deepcopy(self.events[-1])
        repeated["event_id"] = "evt-seq-repeat"
        replay = ReplayAdapter().replay_lines(self.lines + to_lines([repeated]))
        self.assertEqual(replay["stats"]["accepted"], 22)
        self.assertEqual(replay["stats"]["rejected"], 1)
        self.assertEqual(replay["rejected"][0]["kind"], "sequence")

    def test_out_of_order_time_is_rejected(self):
        late = deepcopy(self.events[5])
        late["event_id"] = "evt-late-source"
        late["source"]["sequence"] = 22
        late["occurred_at"] = "2026-12-23T10:00:01.000Z"
        late["observed_at"] = "2026-12-23T10:00:01.100Z"
        replay = ReplayAdapter().replay_lines(self.lines + to_lines([late]))
        self.assertEqual(replay["stats"]["accepted"], 22)
        self.assertEqual(replay["stats"]["rejected"], 1)
        self.assertEqual(replay["rejected"][0]["kind"], "out_of_order")

    def test_line_size_batch_and_event_limits(self):
        too_long = '{"x":"' + "a" * 20000 + '"}'
        replay = ReplayAdapter().replay_lines(self.lines + [too_long])
        self.assertEqual(replay["stats"]["accepted"], 22)
        self.assertEqual(replay["rejected"][0]["kind"], "invalid")
        self.assertIn("exceeds", replay["rejected"][0]["reason"])
        for bad_size in (0, -1, 101, "5", True):
            with self.assertRaises(ValueError):
                ReplayAdapter(batch_size=bad_size)
        with mock.patch.object(replay_module, "MAX_EVENTS", 5):
            limited = ReplayAdapter().replay_lines(self.lines)
        self.assertTrue(limited["stats"]["truncated"])
        self.assertEqual(limited["stats"]["accepted"], 5)
        self.assertEqual(limited["rejected"][0]["kind"], "limit")

    def test_blank_lines_are_skipped_not_counted(self):
        replay = ReplayAdapter().replay_lines(["", *self.lines[:3], "   ", *self.lines[3:]])
        self.assertEqual(replay["stats"]["lines"], 22)
        self.assertEqual(replay["stats"]["accepted"], 22)

    def test_extra_line_keeps_projection_deterministic(self):
        first = ReplayAdapter().replay_lines(self.lines + ["{bad"] + self.lines[:1])
        second = ReplayAdapter().replay_lines(self.lines + ["{bad"] + self.lines[:1])
        self.assertEqual(first["replay_digest"], second["replay_digest"])
        self.assertEqual(first["stats"]["rejected"], 1)
        self.assertEqual(first["stats"]["duplicates"], 1)


if __name__ == "__main__":
    unittest.main()
