import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from generators.generate import GENERATORS, build_cadquery_step, build_rhino_3dm, grasshopper_datatree, parts  # noqa: E402
from warehouse_mcp.solvers import sensitivity, suggest_improvements, sweep
from warehouse_mcp.spec import RobotSpec, gate  # noqa: E402

SPEC = RobotSpec.from_json(
    (ROOT / "examples/case-picker-30kg/spec.json").read_text())


class TestGate(unittest.TestCase):
    def test_example_passes_gate(self):
        report = gate(SPEC)
        self.assertTrue(report["pass"], report)

    def test_tippy_spec_fails(self):
        bad = RobotSpec.from_json(SPEC.to_json())
        bad.mass_kg, bad.reach_m, bad.lift_height_m = 80, 1.6, 3.0
        self.assertFalse(gate(bad)["pass"])

    def test_v2_checks_present_and_pass(self):
        checks = gate(SPEC)["checks"]
        for key in ("clamp_hold_sf", "vacuum_assist_sf", "mast_deflection_mm",
                    "mast_bending_stress_mpa", "lift_power_w",
                    "drive_wheel_load_kg", "picks_per_hour_est"):
            self.assertIn(key, checks)
            self.assertTrue(checks[key]["pass"], (key, checks[key]))

    def test_weak_clamp_fails_gate(self):
        bad = RobotSpec.from_json(SPEC.to_json())
        bad.gripper = {**bad.gripper, "clamp_force_n": 200}
        self.assertFalse(gate(bad)["pass"])

    def test_unknown_field_rejected(self):
        with self.assertRaises(ValueError):
            RobotSpec.from_json('{"name": "x", "warp_drive": true}')


class TestGenerators(unittest.TestCase):
    def test_every_generator_emits_spec_numbers(self):
        for target, fn in GENERATORS.items():
            text = fn(SPEC)
            self.assertIn("case-picker-30kg", text, target)
            self.assertGreater(len(text), 200, target)

    def test_datatree_branches(self):
        tree = json.loads(grasshopper_datatree(SPEC))["tree"]
        self.assertEqual(set(tree), {"{0}", "{1}", "{2}", "{3}", "{4}", "{5}"})
        self.assertEqual(sum(len(v) for v in tree.values()), len(parts(SPEC)))

    def test_cadquery_script_carries_all_parts(self):
        text = GENERATORS["cadquery"](SPEC)
        for part in parts(SPEC):
            self.assertIn(part["name"], text)

    def test_cadquery_step_fires_and_rereads(self):
        try:
            import cadquery  # noqa: F401
        except ImportError:
            self.skipTest("cadquery not installed in this python")
        import tempfile
        with tempfile.TemporaryDirectory() as td:
            r = build_cadquery_step(SPEC, f"{td}/robot.step")
        self.assertTrue(r["fired"], r)
        self.assertEqual(r["parts_written"], len(parts(SPEC)))
        self.assertEqual(r["solids_reread"], len(parts(SPEC)))

    def test_rhino_3dm_fires_and_rereads(self):
        try:
            import rhino3dm  # noqa: F401
        except ImportError:
            self.skipTest("rhino3dm not installed in this python")
        import tempfile
        with tempfile.TemporaryDirectory() as td:
            r = build_rhino_3dm(SPEC, f"{td}/robot.3dm")
        self.assertEqual(r["objects_written"], len(parts(SPEC)))
        self.assertEqual(r["objects_reread"], len(parts(SPEC)))

    def test_solver_suggestions_pass_gate(self):
        out = suggest_improvements(SPEC, "throughput")
        self.assertTrue(out["suggestions"])
        self.assertTrue(all(x["gate_pass_after"] for x in out["suggestions"]))
        self.assertTrue(all(x["theory"] for x in out["suggestions"]))

    def test_sweep_and_sensitivity(self):
        rows = sweep(SPEC, "mast.lift_speed_mps", [0.3, 0.5, 0.8])["rows"]
        picks = [r["checks"]["picks_per_hour_est"] for r in rows]
        self.assertEqual(picks, sorted(picks))
        self.assertIn("gripper.clamp_force_n", sensitivity(SPEC)["sensitivity"])

    def test_pallet_robot_example_gates(self):
        pallet = RobotSpec.from_json(
            (ROOT / "examples/pallet-robot/spec.json").read_text())
        self.assertTrue(gate(pallet)["pass"], gate(pallet))

    def test_library_entries_have_sources(self):
        systems = json.loads((ROOT / "library/frontier-systems.json").read_text())
        for s in systems["systems"]:
            self.assertTrue(s["source"].startswith("http"), s["name"])


if __name__ == "__main__":
    unittest.main()
