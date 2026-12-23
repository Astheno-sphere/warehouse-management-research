# Closed design loop: theories wired to solvers and builders

This is the second dynamic layer. `warehouse_mcp/solvers.py` proposes one-lever
moves and lets a human pick. `warehouse_mcp/design_loop.py` closes the loop:
diagnose, search many steps, verify every step through the gate, keep a Pareto
front, write an improved spec and regenerate the CAD/CAE artefacts.

"Sentient" here means self-observation and feedback, not consciousness. The
loop is rule-based and deterministic: the same spec and goal give the same
result every time. Every formula is a design-study estimate, not certification.

## Loop

1. **Gate** the spec (same checks that guard CAD; a failing spec never reaches a
   generator).
2. **Diagnose**:
   - finite-difference sensitivity matrix: +10 percent on every lever, effect on
     each functional requirement (FR);
   - axiomatic design (Suh): which design parameter (DP) drives which FR, an
     independence ratio (1.0 = one FR per DP), and where the design is coupled;
   - TRIZ: levers that improve one FR and worsen another, with a principle hint
     (segmentation, feedback, composite, preliminary anti-action);
   - DFM/DFA and design-to-cost: rough BOM proxy (structure USD/kg, battery
     USD/kWh, drive, gripper with cup area, sensing, USD per part for assembly;
     not a quote);
   - production theory: cycle legs, bottleneck, takt (optional demand), Little's
     law WIP, OEE-adjusted capacity, all labelled estimates.
3. **Search**: bounded coordinate descent over the levers. Bounds are physical
   (for example wall thickness 3 to 20 mm, clamp force 300 to 6000 N, speed 0.3
   to 1.5 m/s). Payload is a requirement and is never tuned. Friction
   coefficient is a material assumption and is never a free lever. A
   differential-drive robot keeps at least two drive motors. Runtime above one
   8 h shift earns no reward, so the loop does not buy battery for nothing.
4. **Verify**: every accepted move re-runs the gate. A failing check costs +100
   in the loss, so a failing input is repaired first, then the objective is
   optimised.
5. **Pareto**: gate-passing one-lever variants on cost vs throughput.
6. **Write**: improved spec JSON, report JSON, report Markdown, regenerated
   artefacts.

## Goals

`balanced`, `cost`, `throughput`, `runtime`, `safety`, `mass`. Weights live in
`GOALS` in `warehouse_mcp/design_loop.py`.

## Theory sources

`library/theory.json` (Nordlys) holds the 18 theory ids and the lever/check each
touches. `library/theory-sources.json` adds a real citation per id (books and
standards: Suh, Akao, Altshuller, Shingo, Ohno, Nakajima, Goldratt, Shewhart,
ISO 3691-4, IEC 60812, ASME Y14.5, ...). No invented links.

## Use it

```bash
# CLI: improved spec + report + artefacts (fires Rhino .3dm when rhino3dm is present)
python3 scripts/improve_design.py examples/pallet-robot/spec.json --goal balanced --targets rhino,ansys,solidworks

# optional demand for takt and Little's law in the report
python3 scripts/improve_design.py examples/case-picker-30kg/spec.json --goal throughput --demand-per-hour 100
```

MCP tools (same stdio server, now also starts on `mcp` 2.x):
- `analyze_design(spec_json, demand_per_hour=0)` — margins, cost, production,
  coupling, contradictions.
- `improve_design(spec_json, goal="balanced", max_steps=25)` — improved spec
  JSON and change trace.
- `pareto_front(spec_json)` — cost vs throughput non-dominated variants.

## What was run on 2026-12-21 (Buffy's machine)

- `python3 -m unittest discover -s tests -v`: 28 tests, 27 pass, 1 skip
  (cadquery package is not installed here).
- Pallet robot, goal `balanced`: gate stays passing; cost proxy 8524 -> 7517
  USD, throughput 227 -> 308 /h, mass 650 -> 520 kg, worst margin 1.19 -> 1.55.
- Case picker, goal `balanced`: cost proxy 5239 -> 5053 USD, throughput
  232 -> 303 /h, mass 420 -> 336 kg; drive motors stay at 2 after the
  differential-drive bound.
- Rhino .3dm fired for both examples (objects written = objects re-read).
  `rhino3dm` 9.2 renamed `Brep.CreateFromBoundingBox` to `Brep.CreateFromBox`;
  the generator now supports both.
- MCP server imported with `mcp` 2.4 and registered 13 tools.

Not run here: SolidWorks (Windows + licence), ANSYS (licence), Onshape API,
Blender binary, CadQuery STEP (package not installed in this venv). Their
generated scripts were written and checked as text only.

## Answer to "can a reader improve a pallet robot and test it in SolidWorks, Rhino and ANSYS?"

- **Improve the model**: yes. The reader edits `spec.json` or runs the loop,
  gets an improved spec, a trace and a diagnosis. The gate checks are design
  estimates, so the improved spec is a better starting point, not a proven
  design.
- **Rhino**: yes, headless `.3dm` fires on a plain Linux box with the free
  `rhino3dm` package; open the `.3dm` in Rhino for live work. Grasshopper gets
  the data tree JSON.
- **SolidWorks**: not directly verified here. The full-geometry path is STEP:
  install the free `cadquery`, run `build_cadquery.py` (generated from the same
  spec) and open the STEP in SolidWorks. The VBA macro generator writes a base
  starter body only; it was never run on a Windows seat.
- **ANSYS**: the APDL generator now writes one BLOCK per box part of the part
  list, fixes the floor nodes and loads the top face of the load part, so it is
  a real starting model rather than two boxes. It was not run in ANSYS here.
  Blocks touch or overlap: check contact/glue and mesh quality before trusting
  stress. Cylinders (wheels, cups, lidar) are not meshed in the APDL.
- **Feedback path**: compare FEA stress/deflection with the gate numbers
  (mast bending stress, mast deflection), then change the spec or the formula
  and its test. That closes the loop with physics the repo cannot run itself.

Evidence boundary: reported, calculated, simulated, assumed, proposed. No production telemetry or released work instruction is claimed.
