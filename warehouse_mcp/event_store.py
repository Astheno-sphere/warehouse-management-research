"""Event store: SQLite, append-only FRACAS records."""
import json, sqlite3, time
from warehouse_mcp.feedback import ingest

SCHEMA = """CREATE TABLE IF NOT EXISTS events(
 id INTEGER PRIMARY KEY, ts REAL, asset_id TEXT, spec_version TEXT,
 failure_mode TEXT, severity INTEGER, subsystem TEXT, accepted INTEGER,
 payload TEXT)"""

class EventStore:
    def __init__(self, path="events.db"):
        self.db = sqlite3.connect(path); self.db.execute(SCHEMA)
    def add(self, event):
        r = ingest(event)
        self.db.execute("INSERT INTO events(ts,asset_id,spec_version,failure_mode,severity,subsystem,accepted,payload) VALUES(?,?,?,?,?,?,?,?)",
            (event.get("ts", time.time()), event.get("asset_id"), event.get("spec_version"),
             event.get("failure_mode"), event.get("severity",3), r.get("subsystem"),
             1 if r["accepted"] else 0, json.dumps(event)))
        self.db.commit(); return r
    def all(self):
        rows = self.db.execute("SELECT payload FROM events ORDER BY id").fetchall()
        return [json.loads(r[0]) for r in rows]
    def accepted(self):
        """Only events that classified into a known failure mode.

        Rejected rows stay in the raw store for audit, but must not affect
        Pareto, fleet health, alerts or ECN drafts.
        """
        rows = self.db.execute("SELECT payload FROM events WHERE accepted=1 ORDER BY id").fetchall()
        return [json.loads(r[0]) for r in rows]
    def count(self):
        return self.db.execute("SELECT COUNT(*) FROM events").fetchone()[0]
