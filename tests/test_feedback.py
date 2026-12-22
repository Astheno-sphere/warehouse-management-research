import unittest
from warehouse_mcp.feedback import aggregate, ecn_draft, ingest
EV=[{"failure_mode":"case_drop","severity":5,"asset_id":"G-014"},
    {"failure_mode":"case_drop","severity":4,"asset_id":"G-021"},
    {"failure_mode":"mast_flex","severity":3},
    {"failure_mode":"alien_mode","severity":1}]
class T(unittest.TestCase):
    def test_ingest_maps_mode_to_levers(self):
        r=ingest(EV[0]); self.assertTrue(r["accepted"]); self.assertIn("gripper.clamp_force_n",r["levers"])
    def test_unknown_mode_human_triage(self):
        self.assertFalse(ingest(EV[3])["accepted"])
    def test_pareto_top_is_case_drop(self):
        a=aggregate(EV); self.assertEqual(a["pareto"][0]["mode"],"case_drop"); self.assertEqual(a["accepted"],3)
    def test_ecn_draft_requires_approval(self):
        self.assertIn("Human engineering approval", ecn_draft(EV,"case-picker"))
if __name__=="__main__": unittest.main()
