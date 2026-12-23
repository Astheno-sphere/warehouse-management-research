# Robot v2 — gripper, mast, drive detail

Generic original design study for the 30 kg grocery case-picking problem.
Not any vendor's mechanism. Spec: `examples/case-picker-30kg/spec.json`.
36 parametric parts across six subsystems, which are also the Grasshopper
data-tree branches: base {0}, mast {1}, gripper {2}, case {3},
sensing/safety {4}, drive {5}.

## Design choices and why

- **Gripper: side clamp primary, vacuum assist, fork plate under.** Cardboard
  cases are porous and crushable, so vacuum alone is a weak primary hold and
  a pure clamp can damage the case. Clamp pads carry the load by friction,
  vacuum cups stabilise the top face, the fork plate catches a slip.
- **Mast: twin box rails with cross braces.** Twin rails resist the carriage
  torsion a single central mast would twist under; braces keep the rails
  acting together. Lift drive housing low, keeping mass near the base.
- **Drive: differential drive + 4 casters.** Zero-turn in the aisle
  (sweep radius 0.83 m), simple kinematics, casters carry corner loads.
- **Safety as geometry:** front/rear safety scanners, two e-stops, status
  light tower and lidar are parts in the model, not annotations. Speed near
  people is a spec field (0.6 m/s), stopping distance is a gate check.

## Gate numbers (computed in `warehouse_mcp/spec.py`, estimates stated)

| Check | Value | Limit |
|---|---|---|
| Tip-over factor, payload at full reach + lift | 10.86 | >= 1.5 |
| Clamp friction hold safety factor | 3.26 | >= 2.0 |
| Vacuum assist safety factor (0.5 porous derate) | 1.37 | >= 1.0, assist only |
| Mast deflection at top | 0.10 mm | <= 9 mm (L/200) |
| Mast bending stress | 1.1 MPa | <= 120 MPa |
| Lift power at 0.5 m/s | 315 W | size drive x1.5 |
| Drive torque per motor | 17.2 Nm | size motor x1.5 |
| Drive wheel load | 135 kg | wheel rating must exceed |
| Battery runtime estimate | 6.2 h | >= 6 h |
| Stopping distance at 1.4 m/s | 2.05 m | fit safety field |
| Picks/hour estimate (6 m travel cycle) | 232 | informational, not a claim |

Honest reading: the mast is heavily over-designed on stress and deflection
for a 30 kg case — it is sized by robustness, impact and carriage guidance,
not by bending. That invites a weight-reduction iteration: slimmer rails,
mass saved, battery runtime and floor pressure improve. The gate makes that
trade visible instead of hiding it.

## What fired

- Rhino headless: 36 objects written to `.3dm`, 36 re-read.
- Blender headless: build + Cycles render with rack/pallet context
  (context is scenery, labelled as such in the generator).
- Grasshopper data tree, Onshape FeatureScript, SolidWorks VBA, Ansys APDL:
  generated from the same spec, awaiting licence/machine to fire.
- Tests: 8/8, including weak-clamp and tippy-spec gate failures.

Evidence boundary: reported, calculated, simulated, assumed, proposed. No production telemetry or released work instruction is claimed.
