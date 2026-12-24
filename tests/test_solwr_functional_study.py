import json, unittest
from pathlib import Path
from scripts.build_solwr_functional_study import parts
class TestSolwrStudy(unittest.TestCase):
    def test_evidence_boundary_and_systems(self):
        spec=json.loads(Path("examples/solwr-functional-study/spec.json").read_text())
        self.assertEqual(spec["grab"]["reported"]["payload_kg"],30)
        self.assertLess(spec["grab"]["assumed_m"]["slim_arm_width"],spec["grab"]["reported"]["narrow_opening_m"])
        ps=parts(); self.assertGreaterEqual(len(ps),40)
        self.assertEqual({x["system"] for x in ps},{"grab","sort"})
        self.assertIn("patented arm kinematics",Path("docs/solwr-cad-reverse-engineering.md").read_text())
if __name__=="__main__": unittest.main()
