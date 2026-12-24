"""Local, append-only snapshots of simulation exports. No robot connectivity."""
import argparse
import json
import sqlite3
from datetime import datetime
from pathlib import Path

def timestamp(raw):
    dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise ValueError("missing timestamp offset")
    return dt

def validate(bundle):
    if not isinstance(bundle, dict) or bundle.get("source") != "browser simulation":
        raise ValueError("expected browser simulation export")
    row = bundle.get("incident")
    if not isinstance(row, dict):
        raise ValueError("incident missing")
    for k in ("id", "ts", "mode", "unit"):
        if not isinstance(row.get(k), str) or not 0 < len(row[k]) < 200:
            raise ValueError("invalid " + k)
    if row["id"] != "|".join(row[k] for k in ("ts", "unit", "mode")):
        raise ValueError("inconsistent incident identity")
    start = timestamp(row["ts"])
    if "end" in row:
        if not isinstance(row["end"], str) or timestamp(row["end"]) < start or not row.get("noteId"):
            raise ValueError("invalid release evidence")
    if "trace" in row:
        trace = row["trace"]
        if not isinstance(trace, dict) or trace.get("ts") != row["ts"] or trace.get("unit") != row["unit"]:
            raise ValueError("trace mismatch")
        if trace.get("phase") in ("Observed", "Follow-up"):
            if not row.get("end") or trace.get("noteId") != row["noteId"]:
                raise ValueError("unlinked follow-up")
        if trace.get("phase") == "Observed" and trace.get("completed") != 3:
            raise ValueError("incomplete follow-up")
        samples = trace.get("samples")
        if not isinstance(samples, list) or not 1 <= len(samples) <= 120:
            raise ValueError("invalid sample count")
        last = -1
        for sample in samples:
            if not isinstance(sample, list) or len(sample) != 2 or any(type(v) is not int for v in sample):
                raise ValueError("invalid sample")
            if not last < sample[0] or not 0 <= sample[1] <= 100:
                raise ValueError("sample outside study bounds")
            last = sample[0]
    return row

def archive(db, bundles):
    rows = [validate(b) for b in bundles]
    with db:
        db.execute("""CREATE TABLE IF NOT EXISTS study_history(
            revision INTEGER PRIMARY KEY, imported TEXT DEFAULT CURRENT_TIMESTAMP,
            incident TEXT NOT NULL, unit TEXT NOT NULL, mode TEXT NOT NULL,
            snapshot TEXT NOT NULL UNIQUE)""")
        before = db.total_changes
        for row in rows:
            payload = json.dumps(row, allow_nan=False, sort_keys=True, separators=(",", ":"))
            db.execute("""INSERT INTO study_history(incident,unit,mode,snapshot)
                VALUES(?,?,?,?) ON CONFLICT(snapshot) DO NOTHING""",
                (row["id"], row["unit"], row["mode"], payload))
        return db.total_changes - before

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="*", type=Path)
    parser.add_argument("--db", required=True, type=Path)
    args = parser.parse_args()
    records = []
    for path in args.files:
        if path.stat().st_size > 1000000:
            parser.error("export exceeds 1 MB")
        records.append(json.loads(path.read_text(encoding="utf-8")))
    db = sqlite3.connect(args.db)
    try:
        count = archive(db, records)
        groups = db.execute("""SELECT unit, mode, count(DISTINCT incident), count(*)
            FROM study_history GROUP BY unit, mode ORDER BY 3 DESC, unit, mode""")
        print(json.dumps({"source":"browser simulation", "added":count,
            "groups":[dict(unit=u, mode=m, stops=n, versions=v) for u,m,n,v in groups]}, indent=2))
    finally:
        db.close()

if __name__ == "__main__":
    main()
