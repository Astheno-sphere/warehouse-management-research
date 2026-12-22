import os, tempfile, unittest
from warehouse_mcp.event_store import EventStore
class T(unittest.TestCase):
    def test_store_roundtrip(self):
        fd,path=tempfile.mkstemp(suffix=".db"); os.close(fd)
        s=EventStore(path)
        s.add({"failure_mode":"case_drop","severity":5,"asset_id":"CP-001"})
        s.add({"failure_mode":"unknown_x","severity":1})
        self.assertEqual(s.count(),2); self.assertEqual(len(s.all()),2)
        os.unlink(path)
if __name__=="__main__": unittest.main()
