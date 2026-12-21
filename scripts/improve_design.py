#!/usr/bin/env python3
"""Run the closed design loop on a spec; write improved spec, report and CAD artefacts.

Usage:
  python3 scripts/improve_design.py examples/pallet-robot/spec.json --goal balanced
  python3 scripts/improve_design.py spec.json --out out --targets rhino,ansys,solidworks
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from generators.generate import EXT, GENERATORS, build_rhino_3dm  # noqa: E402
from warehouse_mcp.design_loop import analyze_design, improve_design  # noqa: E402
from warehouse_mcp.spec import RobotSpec  # noqa: E402

DEFAULT_TARGETS = "rhino,blender,cadquery,grasshopper,onshape,solidworks,ansys"


def markdown_report(result: dict, diagnosis_before: dict, artefacts: dict) -> str:
    a, b = result["initial"], result["improved"]
    lines = [
        f"# Design loop report: {result['spec']}",
        "",
        f"Goal: **{result['goal']}**. Loop steps: **{result['steps']}**. "
        "Rule-based and deterministic; checks are design-study estimates, not certification.",
        "",
        "## Initial vs improved (gate numbers)",
        "| Metric | Initial | Improved |",
        "| --- | --- | --- |",
        f"| Gate pass | {a['gate_pass']} | {b['gate_pass']} |",
        f"| Failing checks | {', '.join(a['failing']) or 'none'} | {', '.join(b['failing']) or 'none'} |",
        f"| Cost proxy (USD) | {a['cost_usd']} | {b['cost_usd']} |",
        f"| Robot mass (kg) | {a['mass_kg']} | {b['mass_kg']} |",
        f"| Battery runtime (h) | {a['runtime_h']} | {b['runtime_h']} |",
        f"| Throughput (/h) | {a['throughput_per_hour']} | {b['throughput_per_hour']} |",
        f"| Worst margin ratio | {a['worst_margin']} | {b['worst_margin']} |",
        "",
        "## Changes made by the loop",
    ]
    if result["changes"]:
        lines += ["| Step | Lever | From | To | Theory | Gate after |", "| --- | --- | --- | --- | --- | --- |"]
        for c in result["changes"]:
            lines.append(f"| {c['step']} | `{c['lever']}` | {c['from']} | {c['to']} | "
                         f"{', '.join(c['theory'])} | {c['gate_pass_after']} |")
    else:
        lines.append("No move lowered the loss inside the bounds; the spec is already at a local optimum.")
    lines += ["", "## Diagnosis of the input spec"]
    coupling = diagnosis_before["coupling"]
    lines.append(f"- Axiomatic independence ratio: **{coupling['independence_ratio']}** "
                 "(1.0 = each function driven by one design parameter).")
    lines.append(f"- Production bottleneck: **{diagnosis_before['production']['bottleneck']}** "
                 f"({diagnosis_before['production']['bottleneck_share']} of cycle), "
                 f"cycle {diagnosis_before['production']['cycle_s']} s.")
    lines.append("- Cost drivers: " + ", ".join(
        f"{k} {v}" for k, v in sorted(diagnosis_before["cost"]["bom"].items(), key=lambda kv: -kv[1])))
    if coupling["contradictions"]:
        lines.append("- Contradictions found by the sensitivity matrix:")
        for con in coupling["contradictions"]:
            lines.append(f"  - `{con['dp']}` improves {', '.join(con['improves'])} "
                         f"but worsens {', '.join(con['worsens'])}. Hint: {con['triz']}")
    else:
        lines.append("- No strong contradiction in the current sensitivity matrix.")
    lines += ["", "## CAD / CAE artefacts written", "| Target | Status | Path |", "| --- | --- | --- |"]
    for target, info in artefacts.items():
        lines.append(f"| {target} | {info['status']} | {info.get('path', '')} |")
    lines += [
        "",
        "## Notes and limits",
        "- `mass_kg` moves are lightweighting targets; verify them with CAD mass properties.",
        "- Rhino .3dm and CadQuery STEP are the fired geometry paths on this machine when their packages are installed.",
        "- SolidWorks VBA, ANSYS APDL and Onshape FeatureScript here are generated scripts; they are not fired in this loop.",
        "- ANSYS APDL now holds one block per box part of the part list; check contact/glue and mesh quality before trusting stress.",
    ]
    return "\n".join(lines) + "\n"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Closed design loop on a robot spec")
    ap.add_argument("spec", help="path to spec.json")
    ap.add_argument("--goal", default="balanced", help="balanced|cost|throughput|runtime|safety|mass")
    ap.add_argument("--out", default=None, help="output folder (default: next to spec, improved-<goal>)")
    ap.add_argument("--targets", default=DEFAULT_TARGETS, help="comma list of CAD targets")
    ap.add_argument("--max-steps", type=int, default=25)
    ap.add_argument("--demand-per-hour", type=float, default=0.0,
                    help="optional demand for takt and Little's law in the diagnosis")
    args = ap.parse_args(argv)

    spec_path = Path(args.spec)
    spec = RobotSpec.from_json(spec_path.read_text())
    out = Path(args.out) if args.out else spec_path.parent / f"improved-{args.goal}"
    gen_dir = out / "generated"
    gen_dir.mkdir(parents=True, exist_ok=True)

    diagnosis_before = analyze_design(spec, args.demand_per_hour)
    result = improve_design(spec, args.goal, args.max_steps)
    improved = RobotSpec.from_json(json.dumps(result["improved_spec"]))
    result["diagnosis_full"] = diagnosis_before

    (out / "spec.improved.json").write_text(improved.to_json())
    (out / "report.json").write_text(json.dumps(result, indent=2))

    artefacts = {}
    for target in [t.strip() for t in args.targets.split(",") if t.strip()]:
        if target == "rhino":
            path = gen_dir / f"{improved.name}.3dm"
            try:
                info = build_rhino_3dm(improved, str(path))
                artefacts[target] = {"status": "fired: .3dm written and re-read",
                                     "path": str(path), "objects": info["objects_reread"]}
            except Exception as exc:  # honest failure, keep going
                artefacts[target] = {"status": f"failed: {exc}", "path": str(path)}
        elif target in GENERATORS:
            path = gen_dir / EXT[target]
            path.write_text(GENERATORS[target](improved))
            status = "generated: script only (not fired here)"
            if target == "cadquery":
                status = "generated: run build_cadquery.py with cadquery installed to export STEP"
            artefacts[target] = {"status": status, "path": str(path)}
        else:
            artefacts[target] = {"status": "unknown target", "path": ""}

    (out / "report.md").write_text(markdown_report(result, diagnosis_before, artefacts))
    summary = {"out": str(out), "goal": args.goal, "steps": result["steps"],
               "initial_pass": result["initial"]["gate_pass"],
               "improved_pass": result["improved"]["gate_pass"],
               "cost_before": result["initial"]["cost_usd"],
               "cost_after": result["improved"]["cost_usd"],
               "artefacts": {k: v["status"] for k, v in artefacts.items()}}
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
