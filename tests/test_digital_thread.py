import os
import tempfile
import unittest

from warehouse_mcp.digital_thread import (
    ContractError, PACKAGE_VERSION, RECEIPT_VERSION, SCHEMA_VERSION,
    TelemetryStore, build_analysis_package, transition_fracas, validate_telemetry,
    verify_execution_receipt,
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
        finally:
            os.unlink(path)
        bad = event(); bad["measurements"].append(dict(bad["measurements"][0]))
        with self.assertRaises(ContractError): validate_telemetry(bad)

    def test_unapproved_jobs_cannot_mutate_or_solve(self):
        sw = build_analysis_package(event(), {"name": "robot-v2"},
                                    "solidworks", "codex")
        ansys = build_analysis_package(event(), {"name": "robot-v2"},
                                       "ansys", "codex")
        self.assertEqual(sw["package_version"], PACKAGE_VERSION)
        self.assertEqual(sw["operation"], "inspect_only")
        self.assertEqual(ansys["operation"], "prepare_only")
        self.assertEqual(sw["status"], "generated-not-executed")

    def test_approval_reference_cannot_self_authorize_worker_operation(self):
        job = build_analysis_package(event(), {"name": "robot-v2"},
                                     "ansys", "codex", "ECR-2026-004")
        self.assertEqual(job["operation"], "prepare_only")
        self.assertEqual(job["authorization"]["required_scope"], "cae:prepare")
        self.assertEqual(job["authorization"]["requested_scope"], "cae:solve")
        self.assertFalse(job["approval"]["approved_for_execution"])
        self.assertEqual(job["approval"]["status"], "pending-external-verification")

    def test_receipt_must_bind_package_and_prove_artifact(self):
        job = build_analysis_package(event(), {"name": "robot-v2"},
                                     "ansys", "codex", "ECR-2026-004")
        receipt = {
            "receipt_version": RECEIPT_VERSION,
            "package_digest": job["package_digest"],
            "worker_id": "ansys-worker-01",
            "worker_version": "2026R2-contract-1",
            "started_at": "2026-12-22T10:01:00Z",
            "finished_at": "2026-12-22T10:02:00Z",
            "status": "succeeded",
            "artifacts": [{"name": "results.json", "sha256": "a" * 64,
                           "bytes": 2112}],
        }
        checked = verify_execution_receipt(job, receipt)
        self.assertEqual(checked["execution_claim"], "fired-with-verified-receipt")
        receipt["package_digest"] = "0" * 64
        with self.assertRaises(ContractError): verify_execution_receipt(job, receipt)

    def test_fracas_cannot_skip_states_or_close_without_evidence(self):
        record = {"fracas_id": "F-1", "state": "detected", "history": []}
        with self.assertRaises(ContractError):
            transition_fracas(record, "investigated", "engineer", "skip")
        triaged = transition_fracas(record, "triaged", "engineer", "classified")
        self.assertEqual(triaged["state"], "triaged")
        closing = {"fracas_id": "F-2", "state": "verification", "history": []}
        with self.assertRaises(ContractError):
            transition_fracas(closing, "closed", "approver", "done")
        closing["verification_evidence"] = ["test-rig-run-19"]
        closed = transition_fracas(closing, "closed", "approver", "verified", "QA-17")
        self.assertEqual(closed["state"], "closed")


if __name__ == "__main__":
    unittest.main()
