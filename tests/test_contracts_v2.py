"""Contract tests for warehouse.event/2.0, state tables and cross-language digests."""
import json
import math
import shutil
import subprocess
import threading
import unittest
from copy import deepcopy
from pathlib import Path

from contracts.events import (
    ALLOWED_UNITS, EVIDENCE_STATUS, EVENT_TYPES, MATURITY_STATES,
    MAX_EVENT_BYTES, MAX_MEASUREMENTS, QUALITIES, SCHEMA_VERSION, SOURCE_KINDS,
    EventContractError, canonical_json, digest, validate_event,
)
from contracts.events import event_v2
from contracts.states import (
    CasState, TransitionConflict, TransitionError, allowed, initial,
    is_terminal, states, table, transition,
)
from warehouse_mcp.digital_thread import (
    SCHEMA_VERSION as V1_SCHEMA, ContractError, TelemetryStore,
    build_analysis_package, digest as v1_digest, validate_telemetry,
)

ROOT = Path(__file__).resolve().parents[1]
EVENTS_DIR = ROOT / "contracts" / "events"
SCHEMA = json.loads((EVENTS_DIR / "event-v2.schema.json").read_text(encoding="utf-8"))
FIXTURES = json.loads((EVENTS_DIR / "canonical-digest-fixtures.json").read_text(encoding="utf-8"))


def sample_event(**overrides):
    event = {
        "schema_version": SCHEMA_VERSION,
        "event_id": "evt-test-001",
        "event_type": "telemetry.observed",
        "correlation_id": "corr-test",
        "occurred_at": "2026-12-23T10:00:00Z",
        "observed_at": "2026-12-23T10:00:00.120Z",
        "asset": {"id": "CP-007", "class": "case-picker",
                  "configuration_id": "cfg-cp-v2-004"},
        "context": {"location_id": "warehouse-1", "area_id": "fresh-zone",
                    "order_id": "WMS-9823", "mission_id": "mission-044",
                    "mode": "autonomous-pick"},
        "source": {"kind": "mqtt", "id": "robot/CP-007/gripper", "sequence": 441},
        "evidence_status": "REPORTED",
        "measurements": [{"signal": "clamp_force", "value": 1310, "unit": "N",
                          "quality": "good"}],
    }
    event.update(overrides)
    return event


def v1_event():
    return {
        "schema_version": V1_SCHEMA,
        "event_id": "evt-v1-001",
        "occurred_at": "2026-12-22T10:00:00Z",
        "observed_at": "2026-12-22T10:00:00.250Z",
        "asset_id": "CP-001",
        "asset_class": "case-picker",
        "configuration_id": "cfg-v2-serial-001",
        "mission_id": "mission-044",
        "operating_mode": "autonomous-pick",
        "source": {"kind": "ros2", "id": "/gripper/telemetry"},
        "measurements": [{"signal": "clamp_force", "value": 1310.0, "unit": "N",
                          "quality": "good", "sequence": 44}],
    }


class V2SchemaTests(unittest.TestCase):
    def test_schema_matches_validator_constants(self):
        self.assertEqual(SCHEMA["properties"]["schema_version"]["const"], SCHEMA_VERSION)
        self.assertEqual(set(SCHEMA["required"]), set(event_v2._TOP_KEYS) - {"ingested_at", "payload"})
        self.assertEqual(set(SCHEMA["properties"]), set(event_v2._TOP_KEYS))
        self.assertEqual(set(SCHEMA["properties"]["event_type"]["enum"]), set(EVENT_TYPES))
        self.assertEqual(set(SCHEMA["properties"]["evidence_status"]["enum"]), set(EVIDENCE_STATUS))
        self.assertEqual(set(SCHEMA["properties"]["source"]["properties"]["kind"]["enum"]),
                         set(SOURCE_KINDS))
        unit_enum = set(SCHEMA["properties"]["measurements"]["items"]["properties"]["unit"]["enum"])
        self.assertEqual(unit_enum, set(ALLOWED_UNITS))
        quality_enum = set(SCHEMA["properties"]["measurements"]["items"]["properties"]["quality"]["enum"])
        self.assertEqual(quality_enum, set(QUALITIES))
        self.assertEqual(SCHEMA["properties"]["measurements"]["maxItems"], MAX_MEASUREMENTS)
        self.assertEqual(set(SCHEMA["properties"]["asset"]["required"]),
                         {"id", "class", "configuration_id"})
        self.assertEqual(set(SCHEMA["properties"]["context"]["required"]),
                         {"location_id", "area_id"})

    def test_canonical_digest_fixtures_python(self):
        self.assertGreaterEqual(len(FIXTURES["fixtures"]), 3)
        for fixture in FIXTURES["fixtures"]:
            self.assertEqual(len(fixture["sha256"]), 64, fixture["name"])
            self.assertEqual(digest(fixture["value"]), fixture["sha256"], fixture["name"])
        canonical = canonical_json({"b": 1, "a": [True, None, "på"]})
        self.assertEqual(canonical, '{"a":[true,null,"på"],"b":1}')

    def test_canonical_digest_fixtures_javascript(self):
        node = shutil.which("node")
        if not node:
            self.skipTest("node is not installed")
        proc = subprocess.run(
            [node, str(EVENTS_DIR / "canonical_digest.mjs"),
             str(EVENTS_DIR / "canonical-digest-fixtures.json")],
            capture_output=True, text=True, timeout=30)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        js = json.loads(proc.stdout)
        for fixture in FIXTURES["fixtures"]:
            self.assertEqual(js[fixture["name"]], fixture["sha256"], fixture["name"])

    def test_valid_event_is_normalized_and_content_addressed(self):
        checked = validate_event(sample_event())
        self.assertEqual(checked["occurred_at"], "2026-12-23T10:00:00.000Z")
        self.assertEqual(checked["observed_at"], "2026-12-23T10:00:00.120Z")
        self.assertEqual(len(checked["event_digest"]), 64)
        again = validate_event(sample_event())
        self.assertEqual(checked, again)
        self.assertEqual(checked["event_digest"],
                         digest({k: v for k, v in checked.items() if k != "event_digest"}))

    def test_evidence_labels_and_maturity_states_are_fixed(self):
        self.assertEqual(EVIDENCE_STATUS,
                         {"REPORTED", "CALCULATED", "SIMULATED", "ASSUMED", "PROPOSED"})
        self.assertEqual(MATURITY_STATES,
                         {"DEMO", "REPLAY", "CONNECTED_PILOT", "PRODUCTION",
                          "RELEASED_ENGINEERING"})

    def test_v1_envelope_is_preserved_not_relabelled(self):
        checked = validate_telemetry(v1_event())
        self.assertEqual(checked["schema_version"], "warehouse.telemetry/1.0")
        self.assertEqual(len(checked["evidence_digest"]), 64)
        with self.assertRaises(EventContractError) as ctx:
            validate_event(v1_event())
        self.assertIn("warehouse.telemetry/1.0 is a valid v1 envelope", str(ctx.exception))
        with self.assertRaises(ContractError):
            validate_telemetry(sample_event())
        package = build_analysis_package(v1_event(), {"name": "robot-v2"}, "ansys")
        self.assertEqual(package["status"], "generated-not-executed")
        self.assertEqual(package["operation"], "prepare_only")
        unsigned = {k: v for k, v in package.items() if k != "package_digest"}
        self.assertEqual(package["package_digest"], v1_digest(unsigned))
        self.assertNotIn("executed", json.dumps(package["worker_contract"]))

    def test_v1_store_still_works_next_to_v2(self):
        import os
        import tempfile
        fd, path = tempfile.mkstemp(suffix=".db")
        os.close(fd)
        try:
            store = TelemetryStore(path)
            first = store.add(v1_event())
            self.assertTrue(first["accepted"])
            self.assertFalse(first["duplicate"])
            self.assertTrue(store.add(v1_event())["duplicate"])
            self.assertTrue(store.verify_chain()["valid"])
            store.db.close()
        finally:
            os.unlink(path)

    def test_bad_envelopes_are_rejected(self):
        cases = []
        cases.append(("naive timestamp", sample_event(occurred_at="2026-12-23T10:00:00",
                                                      observed_at="2026-12-23T10:00:01")))
        cases.append(("observed before occurred", sample_event(
            observed_at="2026-12-23T09:59:59Z")))
        cases.append(("latency too long", sample_event(
            observed_at="2026-12-23T10:10:00Z")))
        cases.append(("unknown version", sample_event(schema_version="warehouse.event/3.0")))
        cases.append(("unknown event type", sample_event(event_type="telemetry.guessed")))
        cases.append(("unknown evidence label", sample_event(evidence_status="MEASURED")))
        cases.append(("unknown top field", sample_event(extra="x")))
        cases.append(("unknown source kind", sample_event(
            source={"kind": "carrier-pigeon", "id": "x", "sequence": 0})))
        cases.append(("negative sequence", sample_event(
            source={"kind": "mqtt", "id": "x", "sequence": -1})))
        cases.append(("missing area", sample_event(
            context={"location_id": "warehouse-1"})))
        cases.append(("empty telemetry", sample_event(measurements=[])))
        cases.append(("unknown unit", sample_event(measurements=[
            {"signal": "clamp_force", "value": 1310, "unit": "lbf", "quality": "good"}])))
        cases.append(("bad quality", sample_event(measurements=[
            {"signal": "clamp_force", "value": 1310, "unit": "N", "quality": "fine"}])))
        cases.append(("nan value", sample_event(measurements=[
            {"signal": "clamp_force", "value": float("nan"), "unit": "N", "quality": "good"}])))
        cases.append(("inf value", sample_event(measurements=[
            {"signal": "clamp_force", "value": float("inf"), "unit": "N", "quality": "good"}])))
        cases.append(("bool value", sample_event(measurements=[
            {"signal": "clamp_force", "value": True, "unit": "N", "quality": "good"}])))
        cases.append(("bool sequence", sample_event(
            source={"kind": "mqtt", "id": "x", "sequence": True})))
        cases.append(("duplicate signal", sample_event(measurements=[
            {"signal": "clamp_force", "value": 1310, "unit": "N", "quality": "good"},
            {"signal": "clamp_force", "value": 1300, "unit": "N", "quality": "good"}])))
        cases.append(("bad signal name", sample_event(measurements=[
            {"signal": "Clamp Force!", "value": 1310, "unit": "N", "quality": "good"}])))
        cases.append(("too many measurements", sample_event(measurements=[
            {"signal": f"s{i}", "value": i, "unit": "N", "quality": "good"}
            for i in range(MAX_MEASUREMENTS + 1)])))
        cases.append(("payload too large", sample_event(payload={
            "blob": "x" * 5000})))
        cases.append(("payload too deep", sample_event(payload={
            "a": {"b": {"c": {"d": {"e": {"f": 1}}}}}})))
        cases.append(("control char id", sample_event(event_id="evt-\x00bad")))
        cases.append(("not an object", ["not", "an", "event"]))
        for name, bad in cases:
            with self.subTest(name):
                with self.assertRaises(EventContractError):
                    validate_event(bad)

    def test_evidence_quality_is_never_coerced_to_good(self):
        checked = validate_event(sample_event(measurements=[
            {"signal": "clamp_force", "value": 1310, "unit": "N", "quality": "bad"}]))
        self.assertEqual(checked["measurements"][0]["quality"], "bad")
        checked = validate_event(sample_event(measurements=[
            {"signal": "clamp_force", "value": 1310, "unit": "N", "quality": "missing"}]))
        self.assertEqual(checked["measurements"][0]["quality"], "missing")

    def test_optional_ingested_at_bounds(self):
        ok = validate_event(sample_event(ingested_at="2026-12-23T10:00:30Z"))
        self.assertEqual(ok["ingested_at"], "2026-12-23T10:00:30.000Z")
        with self.assertRaises(EventContractError):
            validate_event(sample_event(ingested_at="2026-12-23T10:00:00.050Z"))
        with self.assertRaises(EventContractError):
            validate_event(sample_event(ingested_at="2026-12-23T10:15:00Z"))

    def test_event_size_bound(self):
        event = sample_event(payload={"text": "x" * 480})
        ok = validate_event(event)
        self.assertLessEqual(len(canonical_json(ok).encode("utf-8")), MAX_EVENT_BYTES)
        many = sample_event(payload={f"k{i}": "y" * 480 for i in range(12)})
        with self.assertRaises(EventContractError):
            validate_event(many)


class StateTableTests(unittest.TestCase):
    def test_tables_are_complete_and_consistent(self):
        for name in ("mission", "incident", "engineering_job"):
            data = table(name)
            listed = set(data["transitions"])
            for state, targets in data["transitions"].items():
                for target in targets:
                    self.assertIn(target, listed, (name, state, target))
            self.assertIn(data["initial"], listed, name)
            for terminal in data["terminal"]:
                self.assertEqual(data["transitions"][terminal], [], (name, terminal))
            self.assertIn("compare_and_set", data, name)
        self.assertEqual(initial("mission"), "queued")
        self.assertEqual(initial("incident"), "detected")
        self.assertEqual(initial("engineering_job"), "generated")
        self.assertTrue(is_terminal("engineering_job", "failed"))
        self.assertFalse(is_terminal("incident", "monitoring"))
        self.assertEqual(states("mission"), list(table("mission")["transitions"]))

    def test_legal_mission_path(self):
        self.assertEqual(transition("mission", None, "queued"), "queued")
        self.assertEqual(transition("mission", "queued", "starting", "queued"), "starting")
        self.assertEqual(transition("mission", "starting", "running", "starting"), "running")
        self.assertEqual(transition("mission", "running", "paused", "running"), "paused")
        self.assertEqual(transition("mission", "paused", "running", "paused"), "running")
        self.assertEqual(transition("mission", "running", "completed"), "completed")
        self.assertIn("cancelled", allowed("mission", "paused"))

    def test_incident_path_with_guards(self):
        path = [("detected", "triaged"), ("triaged", "contained"),
                ("contained", "diagnosed"), ("diagnosed", "corrected"),
                ("corrected", "verified"), ("verified", "released"),
                ("released", "monitoring"), ("monitoring", "closed")]
        for current, target in path:
            self.assertEqual(transition("incident", current, target, current), target)
        self.assertEqual(transition("incident", "verified", "diagnosed"), "diagnosed")
        self.assertEqual(transition("incident", "monitoring", "detected"), "detected")
        with self.assertRaises(TransitionError):
            transition("incident", "detected", "released")
        with self.assertRaises(TransitionError):
            transition("incident", "closed", "triaged")

    def test_engineering_job_cannot_skip_states(self):
        with self.assertRaises(TransitionError):
            transition("engineering_job", "generated", "executed")
        self.assertEqual(
            transition("engineering_job", "result-verified", "released"), "released")
        with self.assertRaises(TransitionError):
            transition("mission", None, "running")

    def test_compare_and_set_conflict(self):
        with self.assertRaises(TransitionConflict):
            transition("incident", "detected", "triaged", "triaged")
        with self.assertRaises(TransitionConflict):
            transition("mission", None, "queued", "running")
        with self.assertRaises(TransitionError):
            transition("unknown_table", None, "x")

    def test_cas_concurrent_retries_have_one_winner(self):
        state = CasState("mission", start=True)
        self.assertEqual(state.state, "queued")
        barrier = threading.Barrier(4)
        winners = []
        conflicts = []
        lock = threading.Lock()

        def attempt(n):
            try:
                barrier.wait()
                state.advance("starting", if_state="queued")
                with lock:
                    winners.append(n)
            except TransitionConflict:
                with lock:
                    conflicts.append(n)

        threads = [threading.Thread(target=attempt, args=(n,)) for n in range(4)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(len(winners), 1)
        self.assertEqual(len(conflicts), 3)
        self.assertEqual(state.state, "starting")


if __name__ == "__main__":
    unittest.main()
