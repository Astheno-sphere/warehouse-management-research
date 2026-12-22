import unittest
from warehouse_mcp.llm_bridge import brief
EV=[{"failure_mode":"case_drop","severity":5},{"failure_mode":"motor_overheat","severity":4}]
class T(unittest.TestCase):
    def test_brief_has_plan_and_guardrails(self):
        b=brief(EV)
        tools=[t["tool"] for t in b["mcp_tool_plan"]]
        self.assertIn("generate_cad",tools); self.assertIn("spec_gate",tools)
        self.assertTrue(any("patented" in i for i in b["instructions"]))
        self.assertTrue(b["manuals_to_consult"])
if __name__=="__main__": unittest.main()
