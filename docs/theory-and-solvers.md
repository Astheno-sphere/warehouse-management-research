# Dynamic system: solvers, theory, reader loop

## Sentient, honestly
This repo does not claim consciousness. Dynamic and sentient here
means the engineering loop Arshad directed on 19 Dec 2026:
observability, self-checks, refusal of bad numbers, recursive
improvement. The system observes its own gate, perturbs its spec,
ranks improvements, and regenerates CAD. A human picks.

Loop: observe gate -> sweep levers -> suggest improvements tagged
with theory -> human picks -> regenerate Rhino/Blender/STEP/
SolidWorks/Ansys artefacts -> re-gate -> record.

## MCP tools added
- `suggest_improvements(spec_json, goal)` goal: throughput, runtime,
  safety, balanced. Computed by re-running the gate on perturbed
  specs; only gate-passing moves survive when the base passes.
- `sweep_parameter(spec_json, path, values_json)` one lever, many
  values, pass/fail and check values per row.
- `sensitivity(spec_json)` plus-10-percent on every lever, which
  checks move. This is the TOC view: find the bottleneck lever.
- `system_health(spec_json)` self-observation snapshot.
- `theory_lookup(query)` design and production theory wired to the
  lever and check it decides (`library/theory.json`, 18 entries).

## Theory wired in
Design: QFD, axiomatic design, DFM, DFA, FMEA, poka-yoke, TRIZ,
tolerance/metrology, stiffness-before-strength.
Production: takt, OEE, Theory of Constraints, lean waste, SMED,
SPC variation, reliability/MTBF, design to cost.
Safety: ISO 3691-4 and EN ISO 12100 as assessment duties, never as
a claim this gate certifies anything.

Example the solver already teaches: on the case-picker, throughput
suggestions rank lift speed first (takt/OEE), not travel speed,
because lift up+down dominates the cycle model. On the pallet
robot, the gate first failed vacuum assist, forcing the honest
answer: fork primary, vacuum only assists on the top board.

## Reader journey: improve a pallet robot yourself
1. Clone the repo. `pip install mcp` for the server;
   `pip install cadquery rhino3dm` for fired STEP and .3dm.
2. Read `examples/pallet-robot/spec.json`. Change one lever, say
   payload or lift speed.
3. Gate it: MCP `spec_gate`, or in Python
   `gate(RobotSpec.from_json(open(spec).read()))`.
4. Ask the system: `suggest_improvements` with your goal,
   `sensitivity` to see which lever actually matters.
5. Generate: `generate_cad` targets rhino, cadquery, blender fire
   here; solidworks writes a VBA macro for a Windows seat, ansys
   writes APDL for a licensed seat, onshape writes FeatureScript,
   grasshopper writes the data tree for Rhino 8.
6. Test in your seat: open the STEP in SolidWorks, the .3dm in
   Rhino, run the APDL in Ansys, compare stress/deflection against
   the gate numbers, then feed the discrepancy back as a spec or
   formula change with a test. That feedback is the contribution.

## Limits
Gate formulas are design-study estimates with stated assumptions.
No fatigue, weld, thermal, or certification claim. Solver gains
inherit the cycle model; change the model when your warehouse
differs, and say so in the commit.

Evidence boundary: reported, calculated, simulated, assumed, proposed. No production telemetry or released work instruction is claimed.
