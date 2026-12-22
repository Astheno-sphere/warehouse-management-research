"""Smoke checks for scripts/smoke_cad.py (generated-text pass, no licences)."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "smoke_cad.py"


class TestSmokeCad(unittest.TestCase):
    def test_generated_only_smoke_passes_for_both_specs(self):
        with tempfile.TemporaryDirectory() as td:
            proc = subprocess.run(
                [sys.executable, str(SCRIPT), "--generated-only", "--json", "--out", td],
                cwd=str(ROOT), capture_output=True, text=True, timeout=120)
        self.assertEqual(proc.returncode, 0, proc.stderr or proc.stdout)
        report = json.loads(proc.stdout)
        self.assertTrue(report["ok"])
        self.assertTrue(report["generated_only"])
        self.assertEqual(sorted(report["specs"]), ["case-picker-30kg-v2", "pallet-robot-v1"])
        for name, targets in report["specs"].items():
            self.assertEqual(sorted(targets), ["ansys", "blender", "cadquery", "grasshopper",
                                               "onshape", "rhino", "solidworks"], name)
            for target, row in targets.items():
                self.assertIn(row["status"], ("generated", "fired"), (name, target, row))
                self.assertEqual(row.get("problems", []), [], (name, target, row))
            self.assertEqual(targets["rhino"]["status"], "generated")
            self.assertEqual(targets["grasshopper"]["files"], ["datatree.json", "gh_component.py"])

    def test_bad_text_is_reported(self):
        sys.path.insert(0, str(ROOT))
        from scripts.smoke_cad import _problems_text
        from warehouse_mcp.spec import RobotSpec
        spec = RobotSpec.from_json((ROOT / "examples/case-picker-30kg/spec.json").read_text())
        # Truncated solidworks macro loses feature calls and part names.
        problems = _problems_text("solidworks", spec, "Sub main()\nEnd Sub\n")
        self.assertTrue(any("feature calls" in p for p in problems))
        self.assertTrue(any("missing part" in p for p in problems))
        # Valid fresh generated text passes every text-only target.
        from generators.generate import ansys_apdl, onshape_featurescript, solidworks_vba
        self.assertEqual(_problems_text("ansys", spec, ansys_apdl(spec)), [])
        self.assertEqual(_problems_text("solidworks", spec, solidworks_vba(spec)), [])
        self.assertEqual(_problems_text("onshape", spec, onshape_featurescript(spec)), [])


if __name__ == "__main__":
    unittest.main()
