"""Frontier warehouse MCP server (stdio, FastMCP).

Tools: library_search, problem_search, adapter_status, spec_gate,
generate_cad, suggest_improvements, sweep_parameter, sensitivity,
system_health, theory_lookup, analyze_design, improve_design,
pareto_front. Run: python3 -m warehouse_mcp.server
Requires the `mcp` SDK (pip install mcp). Library/spec logic is stdlib.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from generators.generate import EXT, GENERATORS, build_cadquery_step, build_rhino_3dm  # noqa: E402
from warehouse_mcp.feedback import aggregate, ecn_draft, ingest
from warehouse_mcp.digital_thread import (
    build_analysis_package, transition_fracas, validate_telemetry,
    verify_execution_receipt,
)
from warehouse_mcp.design_loop import analyze_design, improve_design, pareto_front  # noqa: E402
from warehouse_mcp.solvers import sensitivity, suggest_improvements, sweep, system_health
from warehouse_mcp.spec import RobotSpec, gate  # noqa: E402

try:
    from mcp.server.fastmcp import FastMCP  # mcp 1.x
except ImportError:
    try:
        from mcp.server.mcpserver import MCPServer as FastMCP  # mcp 2.x
    except ImportError:  # clear failure, not a silent stub
        raise SystemExit("mcp SDK missing: pip install mcp")

mcp = FastMCP("warehouse-frontier")


def _load(name: str) -> dict:
    return json.loads((ROOT / "library" / name).read_text())


@mcp.tool()
def library_search(query: str) -> str:
    """Search frontier warehouse systems by name, company or task."""
    q = query.lower()
    hits = [s for s in _load("frontier-systems.json")["systems"]
            if q in json.dumps(s).lower()]
    return json.dumps(hits, indent=2)


@mcp.tool()
def problem_search(query: str) -> str:
    """Search curated warehouse problems; each maps pain to design question."""
    q = query.lower()
    hits = [p for p in _load("problems.json")["problems"]
            if q in json.dumps(p).lower()]
    return json.dumps(hits, indent=2)


@mcp.tool()
def adapter_status() -> str:
    """Honest per-tool status: fired here vs generated, needs licence/machine."""
    return json.dumps({
        "rhino": "fired: headless rhino3dm .3dm authoring + re-read",
        "blender": "fired: headless build + render script",
        "cadquery": "fired: STEP assembly export + re-read (needs cadquery installed)",
        "grasshopper": "generated: data-tree JSON + component; live run needs Rhino 8 bridge",
        "onshape": "generated: FeatureScript; live run needs Onshape API keys",
        "solidworks": "generated: VBA macro; live run needs Windows + licence",
        "ansys": "generated: APDL; live run needs Ansys licence"}, indent=2)


@mcp.tool()
def spec_gate(spec_json: str) -> str:
    """Validate a robot spec and run engineering checks before any CAD."""
    return json.dumps(gate(RobotSpec.from_json(spec_json)), indent=2)


@mcp.tool()
def generate_cad(spec_json: str, target: str, out_dir: str) -> str:
    """Generate the native artefact for one target from a gated spec.
    target: rhino|cadquery|grasshopper|blender|onshape|solidworks|ansys"""
    spec = RobotSpec.from_json(spec_json)
    report = gate(spec)
    if not report["pass"]:
        return json.dumps({"gate": report, "generated": None,
                           "note": "gate failed, nothing generated"}, indent=2)
    out = Path(out_dir); out.mkdir(parents=True, exist_ok=True)
    if target == "cadquery":
        result = build_cadquery_step(spec, str(out / f"{spec.name}.step"))
        return json.dumps({"gate": report, "cadquery": result}, indent=2)
    if target == "rhino":
        result = build_rhino_3dm(spec, str(out / f"{spec.name}.3dm"))
        return json.dumps({"gate": report, "rhino": result}, indent=2)
    if target not in GENERATORS:
        return json.dumps({"error": f"unknown target {target}",
                           "targets": ["rhino", "cadquery", *GENERATORS]})
    path = out / EXT[target]
    path.write_text(GENERATORS[target](spec))
    return json.dumps({"gate": report, "generated": str(path)}, indent=2)


@mcp.tool(name="suggest_improvements")
def suggest_improvements_tool(spec_json: str, goal: str = "balanced") -> str:
    """Ranked single-lever improvements, computed by re-running the gate.
    goal: throughput|runtime|safety|balanced"""
    return json.dumps(suggest_improvements(RobotSpec.from_json(spec_json), goal), indent=2)

@mcp.tool()
def sweep_parameter(spec_json: str, path: str, values_json: str) -> str:
    """Sweep one spec lever over values; pass/fail and checks per row."""
    return json.dumps(sweep(RobotSpec.from_json(spec_json), path, json.loads(values_json)), indent=2)

@mcp.tool(name="sensitivity")
def sensitivity_tool(spec_json: str) -> str:
    """Plus-10-percent on every lever: which checks move (TOC view)."""
    return json.dumps(sensitivity(RobotSpec.from_json(spec_json)), indent=2)

@mcp.tool(name="system_health")
def system_health_tool(spec_json: str) -> str:
    """Self-observation: gate state, margins, weakest checks, loop."""
    return json.dumps(system_health(RobotSpec.from_json(spec_json)), indent=2)

@mcp.tool()
def theory_lookup(query: str) -> str:
    """Design/production theory wired to the lever and check it decides."""
    q = query.lower()
    hits = [t for t in _load("theory.json")["theory"] if q in json.dumps(t).lower()]
    return json.dumps(hits, indent=2)


@mcp.tool(name="analyze_design")
def analyze_design_tool(spec_json: str, demand_per_hour: float = 0.0) -> str:
    """Closed-loop diagnosis: margins, cost proxy, production view (cycle,
    bottleneck, takt, Little's law), axiomatic coupling and TRIZ contradictions."""
    return json.dumps(analyze_design(RobotSpec.from_json(spec_json), demand_per_hour), indent=2)


@mcp.tool(name="improve_design")
def improve_design_tool(spec_json: str, goal: str = "balanced", max_steps: int = 25) -> str:
    """Run the closed improvement loop and return improved spec JSON plus a
    change trace. goal: balanced|cost|throughput|runtime|safety|mass"""
    return json.dumps(improve_design(RobotSpec.from_json(spec_json), goal, max_steps), indent=2)


@mcp.tool(name="pareto_front")
def pareto_front_tool(spec_json: str) -> str:
    """Gate-passing one-lever variants on the cost vs throughput Pareto front."""
    return json.dumps(pareto_front(RobotSpec.from_json(spec_json)), indent=2)


@mcp.tool(name="feedback_ingest")
def feedback_ingest_tool(event_json: str) -> str:
    """Classify one field failure event to subsystem, levers, theory."""
    return json.dumps(ingest(json.loads(event_json)), indent=2)

@mcp.tool(name="feedback_pareto")
def feedback_pareto_tool(events_json: str) -> str:
    """Severity-weighted Pareto of field failure events (FRACAS-lite)."""
    return json.dumps(aggregate(json.loads(events_json)), indent=2)

@mcp.tool(name="feedback_ecn_draft")
def feedback_ecn_tool(events_json: str, spec_name: str) -> str:
    """Draft engineering change note from field evidence. Human approves."""
    return ecn_draft(json.loads(events_json), spec_name)


@mcp.tool(name="telemetry_validate")
def telemetry_validate_tool(envelope_json: str) -> str:
    """Validate and hash a versioned live-telemetry envelope."""
    return json.dumps(validate_telemetry(json.loads(envelope_json)), indent=2)


@mcp.tool(name="fracas_transition")
def fracas_transition_tool(record_json: str, to_state: str, actor: str,
                           reason: str, approval_ref: str = "") -> str:
    """Advance one controlled FRACAS state; closure needs evidence and approval."""
    return json.dumps(transition_fracas(
        json.loads(record_json), to_state, actor, reason, approval_ref or None
    ), indent=2)


@mcp.tool(name="analysis_package")
def analysis_package_tool(telemetry_json: str, spec_json: str, target: str,
                          requested_by: str, approval_ref: str = "") -> str:
    """Build a traceable SolidWorks or Ansys worker package. Does not execute it."""
    return json.dumps(build_analysis_package(
        json.loads(telemetry_json), json.loads(spec_json), target,
        requested_by, approval_ref or None
    ), indent=2)


@mcp.tool(name="execution_receipt_verify")
def execution_receipt_verify_tool(package_json: str, receipt_json: str) -> str:
    """Verify worker identity, package binding and output checksums."""
    return json.dumps(verify_execution_receipt(
        json.loads(package_json), json.loads(receipt_json)
    ), indent=2)


if __name__ == "__main__":
    mcp.run()
