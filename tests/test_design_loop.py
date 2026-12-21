import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from warehouse_mcp.design_loop import (  # noqa: E402
    GOALS, analyze_design, bounds, cost_model, coupling_analysis, improve_design,
    margins, pareto_front, production_analysis,
)
from warehouse_mcp.spec import RobotSpec, gate  # noqa: E402

CASE = RobotSpec.from_json((ROOT / "examples/case-picker-30kg/spec.json").read_text())
PALLET = RobotSpec.from_json((ROOT / "examples/pallet-robot/spec.json").read_text())


class TestDiagnosis(unittest.TestCase):
    def test_cost_model_is_positive_and_has_drivers(self):
        c = cost_model(PALLET)
        self.assertGreater(c["estimate"], 1000)
        for key in ("structure", "battery", "drive", "gripper", "sensing_controls", "assembly"):
            self.assertGreater(c["bom"][key], 0)

    def test_margins_reported(self):
        m = margins(PALLET)
        self.assertTrue(m["gate_pass"])
        self.assertGreaterEqual(m["worst_margin"], 1.0)
        self.assertIn("tip_over_factor", m["ratios"])

    def test_coupling_analysis_finds_dominant_dps(self):
        c = coupling_analysis(CASE)
        self.assertIsNotNone(c["independence_ratio"])
        self.assertGreaterEqual(c["independence_ratio"], 0.0)
        self.assertLessEqual(c["independence_ratio"], 1.0)
        rows = {r["metric"]: r for r in c["functional_requirements"]}
        self.assertIn("clamp_hold_sf", rows)
        self.assertIn("gripper.clamp_force_n", c["matrix"])
        for con in c["contradictions"]:
            self.assertTrue(con["triz"])

    def test_production_view(self):
        p = production_analysis(CASE, demand_per_hour=100)
        self.assertIn(p["bottleneck"], ("travel_s", "lift_up_down_s", "grip_place_s"))
        self.assertAlmostEqual(sum(p["cycle_model_s"].values()), p["cycle_s"], places=1)
        self.assertIn(p["takt_vs_cycle"], ("pass", "fail: demand above nominal capacity"))
        self.assertGreaterEqual(p["robots_needed_at_oee"], 1)
        self.assertGreater(p["little_law_wip"], 0)

    def test_analyze_design_shape(self):
        out = analyze_design(PALLET)
        for key in ("margins", "cost", "production", "coupling", "failing_now"):
            self.assertIn(key, out)


class TestImproveLoop(unittest.TestCase):
    def test_improve_pallet_robot(self):
        r = improve_design(PALLET, "cost", 15)
        self.assertTrue(r["improved"]["gate_pass"], r["improved"])
        self.assertLessEqual(r["improved"]["cost_usd"], r["initial"]["cost_usd"])
        self.assertGreaterEqual(r["steps"], 1)
        spec = RobotSpec.from_json(json.dumps(r["improved_spec"]))
        self.assertTrue(gate(spec)["pass"])
        for change in r["changes"]:
            self.assertTrue(change["theory"], change)
            self.assertTrue(change["gate_pass_after"], change)

    def test_improve_case_picker_throughput(self):
        r = improve_design(CASE, "throughput", 10)
        self.assertTrue(r["improved"]["gate_pass"])
        self.assertGreaterEqual(r["improved"]["throughput_per_hour"], r["initial"]["throughput_per_hour"])

    def test_loop_is_deterministic(self):
        a = improve_design(CASE, "balanced", 8)
        b = improve_design(CASE, "balanced", 8)
        self.assertEqual(a["improved_spec"], b["improved_spec"])
        self.assertEqual(a["changes"], b["changes"])

    def test_goals_and_bounds(self):
        self.assertIn("balanced", GOALS)
        b = bounds(CASE)
        for path, (lo, hi) in b.items():
            self.assertLess(lo, hi, path)
        self.assertNotIn("payload_kg", b)  # requirement, never tuned
        self.assertNotIn("gripper.friction_coeff", b)  # assumption, not a free lever
        self.assertGreaterEqual(b["drive_motors"][0], 2)  # differential drive

    def test_unknown_goal_rejected(self):
        with self.assertRaises(ValueError):
            improve_design(CASE, "moon", 1)

    def test_pareto_front(self):
        p = pareto_front(PALLET)
        self.assertGreater(p["passing"], 0)
        self.assertTrue(p["front"])
        costs = [r["cost_usd"] for r in p["front"]]
        self.assertEqual(costs, sorted(costs))
        self.assertTrue(all(gate(RobotSpec.from_json(json.dumps(r["spec"])))["pass"] for r in p["front"]))


class TestCliAndSources(unittest.TestCase):
    def test_cli_writes_outputs(self):
        with tempfile.TemporaryDirectory() as td:
            proc = subprocess.run(
                [sys.executable, str(ROOT / "scripts/improve_design.py"),
                 str(ROOT / "examples/pallet-robot/spec.json"),
                 "--goal", "balanced", "--out", td, "--targets", "rhino,ansys,solidworks",
                 "--max-steps", "8"],
                capture_output=True, text=True, timeout=120)
            self.assertEqual(proc.returncode, 0, proc.stderr)
            out = Path(td)
            for name in ("spec.improved.json", "report.md", "report.json"):
                self.assertTrue((out / name).exists(), name)
            apdl = (out / "generated/mast_static.apdl").read_text()
            self.assertIn("BLOCK,", apdl)
            self.assertRegex(apdl, r"F,ALL,FZ,-\d+")
            self.assertGreaterEqual(apdl.count("BLOCK,"), 20)
            vba = (out / "generated/build_base.bas").read_text()
            self.assertIn("SolidWorks", vba)
            self.assertIn("generated", proc.stdout)

    def test_rhino_3dm_fires_for_pallet_robot(self):
        try:
            import rhino3dm  # noqa: F401
        except ImportError:
            self.skipTest("rhino3dm not installed in this python")
        from generators.generate import build_rhino_3dm, parts
        with tempfile.TemporaryDirectory() as td:
            info = build_rhino_3dm(PALLET, f"{td}/pallet.3dm")
        self.assertEqual(info["objects_written"], len(parts(PALLET)))
        self.assertEqual(info["objects_reread"], len(parts(PALLET)))

    def test_mcp_server_registers_design_loop_tools(self):
        try:
            import mcp  # noqa: F401
        except ImportError:
            self.skipTest("mcp SDK not installed in this python")
        import asyncio
        from warehouse_mcp.server import mcp as server
        names = {t.name for t in asyncio.run(server.list_tools())}
        self.assertTrue({"analyze_design", "improve_design", "pareto_front"} <= names, names)
        self.assertTrue({"spec_gate", "generate_cad", "theory_lookup"} <= names, names)

    def test_theory_sources_cover_theory_json(self):
        theory = json.loads((ROOT / "library/theory.json").read_text())["theory"]
        sources = json.loads((ROOT / "library/theory-sources.json").read_text())["sources"]
        ids = {t["id"] for t in theory}
        src_ids = {s["id"] for s in sources}
        self.assertEqual(ids, src_ids)
        for s in sources:
            self.assertGreater(len(s["source"]), 20, s["id"])
            self.assertGreater(len(s["core_idea"]), 20, s["id"])
            self.assertIn(s["field"], ("design theory", "production theory", "safety standard"))


if __name__ == "__main__":
    unittest.main()
