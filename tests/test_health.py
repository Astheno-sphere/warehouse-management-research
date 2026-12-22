import unittest
from warehouse_mcp.health import alerts, fleet_health
EV=[{"asset_id":"CP-001","failure_mode":"case_drop","severity":5}]*12+[{"asset_id":"CP-002","failure_mode":"wheel_slip","severity":2}]
class T(unittest.TestCase):
    def test_worst_first_and_alert(self):
        f=fleet_health(EV); self.assertEqual(f[0]["asset_id"],"CP-001")
        self.assertTrue(alerts(EV))
if __name__=="__main__": unittest.main()
