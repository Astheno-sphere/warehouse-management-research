import os
import tempfile
import threading
import unittest

from warehouse_mcp.digital_thread import (
    ContractError, PACKAGE_VERSION, SCHEMA_VERSION, TelemetryStore,
    build_analysis_package, digest, validate_telemetry,
)


def event():
    return {
        "schema_version": SCHEMA_VERSION,
        "event_id": "evt-001",
        "occurred_at": "2026-12-22T10:00:00Z",
        "observed_at": "2026-12-22T10:00:00.250Z",
        "asset_id": "CP-001",
        "asset_class": "case-picker",
        "configuration_id": "cfg-v2-serial-001",
        "mission_id": "mission-044",
        "operating_mode": "autonomous-pick",
        "source": {"kind": "ros2", "id": "/gripper/telemetry"},
        "measurements": [
            {"signal": "clamp_force", "value": 1310.0, "unit": "N",
             "quality": "good", "sequence": 44},
        ],
    }


class DigitalThreadTests(unittest.TestCase):
    def test_telemetry_is_normalized_and_content_addressed(self):
        checked = validate_telemetry(event())
        self.assertEqual(len(checked["evidence_digest"]), 64)
        self.assertEqual(checked["occurred_at"], "2026-12-22T10:00:00Z")

    def test_bad_time_and_duplicate_sequence_are_rejected(self):
        bad = event(); bad["observed_at"] = "2026-12-22T09:59:00Z"
        with self.assertRaises(ContractError): validate_telemetry(bad)
        bad = event(); bad["measurements"][0]["value"] = float("nan")
        with self.assertRaises(ContractError): validate_telemetry(bad)

    def test_store_is_idempotent_and_hash_chained(self):
        fd, path = tempfile.mkstemp(suffix=".db"); os.close(fd)
        try:
            store = TelemetryStore(path)
            first = store.add(event())
            duplicate = store.add(event())
            self.assertFalse(first["duplicate"])
            self.assertTrue(duplicate["duplicate"])
            self.assertEqual(store.verify_chain()["events"], 1)
            changed = event(); changed["measurements"][0]["value"] = 999
            with self.assertRaises(ContractError): store.add(changed)
            store.db.execute("UPDATE telemetry_events SET payload='{}'")
            store.db.commit()
            self.assertFalse(store.verify_chain()["valid"])
        finally:
            os.unlink(path)
        bad = event(); bad["measurements"].append(dict(bad["measurements"][0]))
        with self.assertRaises(ContractError): validate_telemetry(bad)

    def test_concurrent_writers_form_one_chain(self):
        fd, path = tempfile.mkstemp(suffix=".db"); os.close(fd)
        bootstrap = TelemetryStore(path)
        bootstrap.db.close()
        barrier = threading.Barrier(2)
        errors = []

        def write(number):
            try:
                barrier.wait()
                store = TelemetryStore(path)
                item = event()
                item["event_id"] = f"evt-{number}"
                item["measurements"][0]["sequence"] = number
                store.add(item)
                store.db.close()
            except Exception as exc:  # captured for assertion in main thread
                errors.append(exc)

        threads = [threading.Thread(target=write, args=(n,)) for n in (2, 3)]
        try:
            for thread in threads: thread.start()
            for thread in threads: thread.join()
            self.assertEqual(errors, [])
            store = TelemetryStore(path)
            self.assertEqual(store.verify_chain()["events"], 2)
            self.assertTrue(store.verify_chain()["valid"])
            store.db.close()
        finally:
            os.unlink(path)

    def test_unapproved_jobs_cannot_mutate_or_solve(self):
        sw = build_analysis_package(event(), {"name": "robot-v2"}, "solidworks")
        ansys = build_analysis_package(event(), {"name": "robot-v2"}, "ansys")
        self.assertEqual(sw["package_version"], PACKAGE_VERSION)
        self.assertEqual(sw["operation"], "inspect_only")
        self.assertEqual(ansys["operation"], "prepare_only")
        self.assertEqual(sw["status"], "generated-not-executed")

    def test_job_identity_is_deterministic_across_retries(self):
        first = build_analysis_package(event(), {"name": "robot-v2"}, "ansys")
        second = build_analysis_package(event(), {"name": "robot-v2"}, "ansys")
        self.assertEqual(first["job_id"], second["job_id"])
        unsigned = {k: v for k, v in first.items() if k != "package_digest"}
        self.assertEqual(first["package_digest"], digest(unsigned))
        self.assertEqual(first["worker_contract"]["expected_artifacts"],
                         ["analysis-input.json", "model.apdl", "input-validation.json"])
        self.assertIn("cannot authorize", first["authorization_note"])


if __name__ == "__main__":
    unittest.main()
