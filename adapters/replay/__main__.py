"""Replay one JSONL fixture and print a deterministic machine-readable summary.

Run: python3 -m adapters.replay examples/replay/frozen-condensation.jsonl
"""
from __future__ import annotations

import argparse
import json
import sys

from adapters.replay import replay_file
from operations.api import ReadOnlyApi
from operations.projections import project


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Deterministic JSONL replay")
    parser.add_argument("fixture", help="path to a warehouse.event/2.0 JSONL file")
    parser.add_argument("--batch-size", type=int, default=50)
    parser.add_argument("--get", action="append", default=[],
                        help="optional read-only API path to include, e.g. /v1/incidents/incident-001")
    args = parser.parse_args(argv)
    replay = replay_file(args.fixture, batch_size=args.batch_size)
    model = project(replay)
    api = ReadOnlyApi(model)
    summary = {
        "maturity": model["maturity"],
        "adapter": model["adapter"],
        "replay_digest": replay["replay_digest"],
        "projection_digest": model["projection_digest"],
        "ledger_head": replay["ledger"]["head"],
        "stats": replay["stats"],
        "violations": model["violations"],
        "kpis": model["kpis"],
        "incidents": {k: {"state": v["state"],
                          "release": v["release"]}
                      for k, v in model["incidents"].items()},
        "api": {path: api.handle("GET", path) for path in args.get},
    }
    sys.stdout.write(json.dumps(summary, indent=2, sort_keys=True) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
