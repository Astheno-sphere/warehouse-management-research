# Synthetic fleet month ECN draft

SYNTHETIC DATA. Proof of loop, not field evidence.

# ECN draft: case-picker-30kg-v2

Status: DRAFT. Human engineering approval required before release.
Evidence: 197 accepted field events.

- case_drop (40 events, subsystem gripper): investigate levers gripper.clamp_force_n, gripper.friction_coeff; theory FMEA, poka-yoke, tribology
- scanner_false_stop (65 events, subsystem sensing): investigate levers safety.speed_near_people_mps; theory safety-ISO3691, poka-yoke
- throughput_miss (22 events, subsystem system): investigate levers mast.lift_speed_mps, max_speed_mps; theory takt, TOC, OEE

Next: run suggest_improvements / design loop on named levers,
regenerate CAD (Rhino/STEP/SolidWorks/ANSYS), re-gate,
validate on test rig, then fleet rollout by serial number.
