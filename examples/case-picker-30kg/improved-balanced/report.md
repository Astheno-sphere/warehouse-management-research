# Design loop report: case-picker-30kg-v2

Goal: **balanced**. Loop steps: **9**. Rule-based and deterministic; checks are design-study estimates, not certification.

## Initial vs improved (gate numbers)
| Metric | Initial | Improved |
| --- | --- | --- |
| Gate pass | True | True |
| Failing checks | none | none |
| Cost proxy (USD) | 5239 | 5053 |
| Robot mass (kg) | 420 | 336.0 |
| Battery runtime (h) | 6.2 | 8.0 |
| Throughput (/h) | 232 | 303 |
| Worst margin ratio | 1.033 | 1.333 |

## Changes made by the loop
| Step | Lever | From | To | Theory | Gate after |
| --- | --- | --- | --- | --- | --- |
| 1 | `mass_kg` | 420 | 336.0 | stability, DFM | True |
| 2 | `battery_kwh` | 3.2 | 3.84 | reliability, OEE | True |
| 3 | `mast.lift_speed_mps` | 0.5 | 0.6 | takt, OEE | True |
| 4 | `mast.lift_speed_mps` | 0.6 | 0.72 | takt, OEE | True |
| 5 | `mast.lift_speed_mps` | 0.72 | 0.864 | takt, OEE | True |
| 6 | `mast.lift_speed_mps` | 0.864 | 1.0 | takt, OEE | True |
| 7 | `gripper.clamp_force_n` | 1200 | 1104.0 | FMEA, poka-yoke | True |
| 8 | `gripper.clamp_force_n` | 1104.0 | 1015.68 | FMEA, poka-yoke | True |
| 9 | `gripper.clamp_force_n` | 1015.68 | 985.2096 | FMEA, poka-yoke | True |

## Diagnosis of the input spec
- Axiomatic independence ratio: **0.222** (1.0 = each function driven by one design parameter).
- Production bottleneck: **lift_up_down_s** (0.46 of cycle), cycle 15.52 s.
- Cost drivers: structure 2100, battery 1280, sensing_controls 900, assembly 432, gripper 338, drive 189
- Contradictions found by the sensitivity matrix:
  - `mass_kg` improves FR3_stability but worsens FR6_endurance, FR7_mobility. Hint: counterweight vs energy: ballast low and inboard; segmentation of ballast
  - `max_speed_mps` improves FR9_cycle but worsens FR6_endurance, FR8_safety_stop. Hint: speed vs stopping distance: zone speed control; feedback

## CAD / CAE artefacts written
| Target | Status | Path |
| --- | --- | --- |
| rhino | failed: No module named 'rhino3dm' | examples/case-picker-30kg/improved-balanced/generated/case-picker-30kg-v2.3dm |
| blender | generated: script only (not fired here) | examples/case-picker-30kg/improved-balanced/generated/build_blender.py |
| cadquery | generated: run build_cadquery.py with cadquery installed to export STEP | examples/case-picker-30kg/improved-balanced/generated/build_cadquery.py |
| grasshopper | generated: script only (not fired here) | examples/case-picker-30kg/improved-balanced/generated/datatree.json |
| onshape | generated: script only (not fired here) | examples/case-picker-30kg/improved-balanced/generated/robot_base.fs |
| solidworks | generated: script only (not fired here) | examples/case-picker-30kg/improved-balanced/generated/build_base.bas |
| ansys | generated: script only (not fired here) | examples/case-picker-30kg/improved-balanced/generated/mast_static.apdl |

## Notes and limits
- `mass_kg` moves are lightweighting targets; verify them with CAD mass properties.
- Rhino .3dm and CadQuery STEP are the fired geometry paths on this machine when their packages are installed.
- SolidWorks VBA, ANSYS APDL and Onshape FeatureScript here are generated scripts; they are not fired in this loop.
- ANSYS APDL now holds one block per box part of the part list; check contact/glue and mesh quality before trusting stress.
