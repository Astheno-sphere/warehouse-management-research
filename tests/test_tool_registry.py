import unittest
from tools_registry import load_registry, probe_all, emit, ChannelBus
class T(unittest.TestCase):
 def test_registry_covers_all_named(self):
  ids={t['id'] for t in load_registry()['tools']}
  for x in 'openwms inventree openboxes erpnext odoo open-rmf ros2 nav2 moveit2 slam-toolbox freecad openscad mujoco gazebo opencv dex-net teleplot echarts maplibre duckdb-wasm opentelemetry mqtt river timescaledb vda5050 opcua grasshopper onshape solidworks ansys'.split(): self.assertIn(x,ids)
 def test_status_honest(self):
  r=probe_all(); self.assertEqual(sum(r['counts'].values()),len(r['tools']))
  for t in r['tools']:
   if t['id'] in ('dex-net','arrowpoint'): self.assertEqual(t['status'],'UNAVAILABLE')
   if t['id'] in ('grasshopper','onshape','solidworks','ansys'): self.assertEqual(t['status'],'GENERATED')
 def test_channels(self):
  e={'unit_id':'CP-007','kind':'grip_sf','value':3.1,'ts':1}
  for ch in ('mqtt','ros2','opcua','vda5050','wms','telemetry','otel'): self.assertEqual(emit(ch,e)['channel'],ch)
  self.assertEqual(len(ChannelBus().publish(e)),7)
if __name__=='__main__': unittest.main()
