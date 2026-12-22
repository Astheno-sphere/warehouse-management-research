"""LLM bridge: field evidence -> theory/manual-grounded brief ->
MCP tool-call plan -> gated CAD firing. LLM proposes, gate disposes.
No model is trusted with numbers: every claim must pass spec_gate."""
import json
from warehouse_mcp.feedback import aggregate

MANUALS = {
 "gripper": ["FMEA handbook practice","poka-yoke","tribology of cardboard contact"],
 "mast": ["stiffness before strength","tolerance and metrology","fatigue design"],
 "drive": ["reliability/MTBF","motor thermal derating","bearing life L10"],
 "sensing": ["ISO 3691-4","EN ISO 12100 risk assessment"],
 "base": ["axiomatic design","DFM/DFA","frame fatigue"],
 "system": ["takt","Theory of Constraints","OEE","lean waste"],
}

def brief(events, spec_name="case-picker-30kg-v2"):
    agg = aggregate(events)
    top = agg["pareto"][:3]
    return {
      "role": "mechanical design engineer, warehouse robotics",
      "spec": spec_name,
      "evidence": top,
      "manuals_to_consult": sorted({m for t in top for m in MANUALS.get(t["subsystem"],[])}),
      "theory": sorted({th for t in top for th in t["theory"]}),
      "instructions": [
        "Propose single-lever changes only on named levers",
        "Cite theory or manual practice for every change",
        "No number without gate verification",
        "Grab geometry is patented, never propose copying it",
        "Output ECN draft for human approval, never auto-release"],
      "mcp_tool_plan": [
        {"tool":"feedback_pareto","why":"confirm vital few failure modes"},
        {"tool":"theory_lookup","why":"ground each lever in design/production theory"},
        {"tool":"sensitivity","why":"which lever actually moves the failing check"},
        {"tool":"suggest_improvements","goal":"safety","why":"ranked gated moves"},
        {"tool":"analyze_design","why":"coupling, contradictions, production view"},
        {"tool":"improve_design","why":"bounded search, Pareto front"},
        {"tool":"spec_gate","why":"verify every proposed number"},
        {"tool":"generate_cad","targets":["cadquery","rhino","solidworks","ansys","grasshopper","onshape"],
         "why":"STEP and .3dm fire here; SolidWorks VBA and Ansys APDL generated for licence seats"}],
      "verification": "gate PASS + FEA/test rig + human ECN approval before fleet rollout",
    }
