"""Smoke-run every CAD/CAE generator on the shipped example specs.

Targets that can fire on this machine are executed and re-read:
- Rhino: headless .3dm via rhino3dm, re-read object count, names, layers and units.
- CadQuery: generated standalone script writes a STEP file, re-read solids/bbox/volume.
- Blender: headless render when a ``blender`` binary is on PATH.

The other targets are generated here and checked as text only. They need a
licensed seat or machine that is not present in this environment:
- Grasshopper: data-tree JSON + GhPython component (compiles, branch counts match parts).
- Onshape: FeatureScript dimensions match the spec.
- SolidWorks: full VBA macro, one AddBox/AddCylinder call per part.
- Ansys: APDL with one BLOCK/CYL4 per part, payload load, solve and plot commands.

Run:
    python3 scripts/smoke_cad.py [--out DIR] [--spec NAME] [--generated-only] [--json]

Exit code 0 when every target is generated or fired and passes its checks.
The report never claims a target was executed unless it actually ran here.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from generators.generate import (  # noqa: E402
    EXT,
    GENERATORS,
    ansys_apdl,
    build_cadquery_step,
    build_rhino_3dm,
    generate_all,
    grasshopper_bundle,
    grasshopper_component,
    grasshopper_datatree,
    onshape_featurescript,
    parts,
    solidworks_vba,
)
from warehouse_mcp.spec import RobotSpec  # noqa: E402

GENERATED_ONLY = ("grasshopper", "onshape", "solidworks", "ansys")
TARGET_ORDER = ("grasshopper", "rhino", "cadquery", "solidworks", "ansys", "onshape", "blender")


def _problems_text(target: str, spec: RobotSpec, text: str) -> list[str]:
    """Text checks for a generated artefact. Empty list means it passed."""
    problems: list[str] = []
    ps = parts(spec)
    names = [p["name"] for p in ps]
    if target == "grasshopper":
        try:
            data = json.loads(grasshopper_datatree(spec))
        except ValueError as exc:
            return [f"data tree is not valid JSON: {exc}"]
        if data.get("format") != "grasshopper-datatree/1.0":
            problems.append("unexpected data-tree format")
        if sum(b["count"] for b in data["branches"]) != len(ps):
            problems.append("branch counts do not match part count")
        try:
            compile(grasshopper_component(spec), "gh_component.py", "exec")
        except SyntaxError as exc:
            problems.append(f"GhPython component does not compile: {exc}")
    elif target == "solidworks":
        calls = text.count("AddBox swModel") + text.count("AddCylinder swModel")
        if calls != len(ps):
            problems.append(f"expected {len(ps)} feature calls, found {calls}")
        if "Sub main()" not in text or "NOT fired" not in text:
            problems.append("missing main entry or generated-only status note")
        problems += [f"missing part {n}" for n in names if n not in text]
    elif target == "ansys":
        boxes = sum(1 for p in ps if p["kind"] == "box")
        cyls = len(ps) - boxes
        if text.count("BLOCK,") != boxes:
            problems.append(f"expected {boxes} BLOCK commands, found {text.count('BLOCK,')}")
        if text.count("CYL4,") != cyls:
            problems.append(f"expected {cyls} CYL4 commands, found {text.count('CYL4,')}")
        force = round(spec.payload_kg * 9.81)
        for token in (f"F,ALL,FZ,-{force}", "SOLVE", "PLNSOL,S,EQV", "NOT solved"):
            if token not in text:
                problems.append(f"missing {token}")
        problems += [f"missing part {n}" for n in names if n not in text]
    elif target == "onshape":
        if "FeatureScript" not in text:
            problems.append("missing FeatureScript header")
        for token in (f"{spec.base_length_m} * meter", f"{spec.base_width_m} * meter",
                      f"{spec.base_height_m} * meter"):
            if token not in text:
                problems.append(f"missing dimension {token}")
    elif target in ("blender", "cadquery"):
        try:
            compile(text, EXT[target], "exec")
        except SyntaxError as exc:
            problems.append(f"script does not compile: {exc}")
        problems += [f"missing part {n}" for n in names if n not in text]
    else:
        problems.append(f"unknown target {target}")
    return problems


def _fire_rhino(spec: RobotSpec, out_dir: Path) -> dict:
    try:
        import rhino3dm  # noqa: F401
    except ImportError:
        return {"status": "generated", "tool": "rhino3dm", "note": "rhino3dm not installed"}
    out = out_dir / f"{spec.name}.3dm"
    try:
        result = build_rhino_3dm(spec, str(out))
    except Exception as exc:  # report the real error, do not hide it
        return {"status": "failed", "tool": "rhino3dm", "note": f"{type(exc).__name__}: {exc}"}
    expected = len(parts(spec))
    problems = []
    for key in ("objects_written", "objects_reread", "names_reread"):
        if result.get(key) != expected:
            problems.append(f"{key}={result.get(key)} expected {expected}")
    if result.get("layers") != ["WH_base", "WH_mast", "WH_gripper", "WH_case", "WH_sensing", "WH_drive"]:
        problems.append(f"layers={result.get('layers')}")
    if "Meters" not in str(result.get("units")):
        problems.append(f"units={result.get('units')}")
    return {"status": "failed" if problems else "fired", "tool": "rhino3dm",
            "output": str(out), "result": result, "problems": problems}


def _fire_cadquery(spec: RobotSpec, out_dir: Path) -> dict:
    try:
        import cadquery  # noqa: F401
    except ImportError:
        return {"status": "generated", "tool": "cadquery", "note": "cadquery not installed"}
    out = out_dir / f"{spec.name}.step"
    try:
        result = build_cadquery_step(spec, str(out))
    except Exception as exc:
        return {"status": "failed", "tool": "cadquery", "note": f"{type(exc).__name__}: {exc}"}
    problems = []
    expected = len(parts(spec))
    if not result.get("fired"):
        problems.append(result.get("error") or "cadquery script did not run")
    if result.get("solids_reread") != expected:
        problems.append(f"solids_reread={result.get('solids_reread')} expected {expected}")
    if not result.get("bbox_mm") or not all(v > 0 for v in result["bbox_mm"]):
        problems.append(f"bbox_mm={result.get('bbox_mm')}")
    return {"status": "failed" if problems else "fired", "tool": "cadquery",
            "output": str(out), "result": result, "problems": problems}


def _fire_blender(spec: RobotSpec, out_dir: Path, script: str) -> dict:
    exe = shutil.which("blender")
    if not exe:
        return {"status": "generated", "tool": "blender", "note": "blender binary not on PATH"}
    png = out_dir / f"{spec.name}.png"
    try:
        proc = subprocess.run([exe, "-b", "--python", script, "--", str(png)],
                              capture_output=True, text=True, timeout=420)
    except Exception as exc:
        return {"status": "failed", "tool": "blender", "note": f"{type(exc).__name__}: {exc}"}
    if proc.returncode != 0 or not png.exists() or png.stat().st_size == 0:
        tail = (proc.stderr or proc.stdout or "").strip()[-300:]
        return {"status": "failed", "tool": "blender", "note": tail or "no render written"}
    return {"status": "fired", "tool": "blender", "output": str(png),
            "result": {"bytes": png.stat().st_size}}


def smoke_spec(spec: RobotSpec, out_dir: Path, generated_only: bool = False) -> dict[str, dict]:
    """Run every target for one spec and return {target: result}."""
    spec_dir = out_dir / spec.name
    spec_dir.mkdir(parents=True, exist_ok=True)
    generated = generate_all(spec, str(spec_dir))
    if not generated.get("gate", {}).get("pass"):
        return {t: {"status": "failed", "note": "gate failed"} for t in TARGET_ORDER}
    report: dict[str, dict] = {}
    for target in TARGET_ORDER:
        if target == "grasshopper":
            text = grasshopper_datatree(spec)
        elif target == "rhino":
            report[target] = ({"status": "generated", "tool": "rhino3dm",
                               "note": "skipped by --generated-only"}
                              if generated_only else _fire_rhino(spec, spec_dir))
            continue
        elif target == "cadquery":
            report[target] = ({"status": "generated", "tool": "cadquery",
                               "note": "skipped by --generated-only"}
                              if generated_only else _fire_cadquery(spec, spec_dir))
            continue
        elif target == "blender":
            script = str(spec_dir / EXT["blender"])
            report[target] = ({"status": "generated", "tool": "blender",
                               "note": "skipped by --generated-only"}
                              if generated_only else _fire_blender(spec, spec_dir, script))
            continue
        elif target == "onshape":
            text = onshape_featurescript(spec)
        elif target == "solidworks":
            text = solidworks_vba(spec)
        elif target == "ansys":
            text = ansys_apdl(spec)
        else:
            text = GENERATORS[target](spec)
        problems = _problems_text(target, spec, text)
        report[target] = {"status": "failed" if problems else "generated",
                          "tool": target, "problems": problems,
                          "note": "text checks only; needs its licensed machine"}
        if target == "grasshopper":
            # Both files are written by grasshopper_bundle inside generate_all.
            bundle = grasshopper_bundle(spec, spec_dir / "gh")
            report[target]["files"] = sorted(Path(p).name for p in bundle.values())
    return report


def run_smoke(spec_paths: list[Path], out_dir: Path, generated_only: bool = False) -> dict:
    specs = {}
    ok = True
    for path in spec_paths:
        spec = RobotSpec.from_json(path.read_text(encoding="utf-8"))
        result = smoke_spec(spec, out_dir, generated_only)
        specs[spec.name] = result
        for target in TARGET_ORDER:
            if result.get(target, {}).get("status") == "failed":
                ok = False
    return {"ok": ok, "out_dir": str(out_dir),
            "generated_only": generated_only, "specs": specs}


def _print_table(report: dict) -> None:
    print(f"CAD smoke run - out: {report['out_dir']}")
    for name, targets in report["specs"].items():
        print(f"\n{name}")
        for target in TARGET_ORDER:
            row = targets.get(target, {})
            status = row.get("status", "missing").upper()
            detail = row.get("note", "")
            res = row.get("result") or {}
            if row.get("status") == "fired" and res:
                if "objects_reread" in res:
                    detail = (f"{res['objects_reread']} objects, {res['names_reread']} names, "
                              f"{len(res.get('layers', []))} layers, {res.get('units')}")
                elif "solids_reread" in res:
                    detail = (f"{res['parts_written']} written, {res['solids_reread']} solids re-read, "
                              f"bbox {res['bbox_mm']} mm")
                elif "bytes" in res:
                    detail = f"{res['bytes']} bytes"
            if row.get("problems"):
                detail = "; ".join(row["problems"])
            print(f"  {target:<12} {status:<10} {detail}")
    print("\nRESULT:", "PASS" if report["ok"] else "FAIL")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Smoke-run all CAD/CAE generators.")
    parser.add_argument("--out", help="output directory (default: a temporary directory)")
    parser.add_argument("--spec", action="append", help="spec name under examples/ (repeatable)")
    parser.add_argument("--generated-only", action="store_true",
                        help="do not fire Rhino/CadQuery/Blender, check generated text only")
    parser.add_argument("--json", action="store_true", help="print JSON only")
    args = parser.parse_args(argv)

    all_specs = sorted((ROOT / "examples").glob("*/spec.json"))
    # The functional study describes two systems and is not a RobotSpec.
    all_specs = [p for p in all_specs if p.parent.name != "solwr-functional-study"]
    if args.spec:
        wanted = set(args.spec)
        all_specs = [p for p in all_specs if p.parent.name in wanted]
        if not all_specs:
            parser.error("no matching spec under examples/: " + ", ".join(sorted(wanted)))
    out_dir = Path(args.out) if args.out else Path(tempfile.mkdtemp(prefix="cad-smoke-"))
    out_dir.mkdir(parents=True, exist_ok=True)
    report = run_smoke(all_specs, out_dir, generated_only=args.generated_only)
    if args.json:
        print(json.dumps(report, indent=2))
    else:
        _print_table(report)
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
