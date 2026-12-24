import sqlite3
import unittest
from scripts.study_archive import archive

class ArchiveTest(unittest.TestCase):
    def test_versions(self):
        db = sqlite3.connect(":memory:")
        row = dict(unit="CP-007", ts="2026-12-25T08:00:00Z", mode="vacuum_loss")
        row["id"] = row["ts"] + "|CP-007|vacuum_loss"
        bundle = dict(source="browser simulation", incident=row)
        self.assertEqual(archive(db, [bundle, bundle]), 1)
        row.update(end="2026-12-25T08:05:00Z", noteId="F1")
        row["trace"] = dict(unit=row["unit"], ts=row["ts"], phase="Observed",
                            completed=3, noteId="F1", samples=[[1,62],[2,60]])
        self.assertEqual(archive(db, [bundle]), 1)
        row["trace"]["samples"].append([2,55])
        with self.assertRaises(ValueError):
            archive(db, [bundle])
        self.assertEqual(db.execute("SELECT COUNT(*) FROM study_history").fetchone()[0], 2)
        db.close()
