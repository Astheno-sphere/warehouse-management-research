# Feedback fix proposal: case_drop

Evidence: 43 events, 30% cumulative severity share, subsystem gripper.
Theory: FMEA, poka-yoke, tribology. Gate before: PASS.

## Gated lever moves on the named levers
- gripper.clamp_force_n 1200 -> 1500.0, gate after PASS, clamp SF gain 0.82, theory FMEA, poka-yoke
- gripper.friction_coeff 0.4 -> 0.5, gate after PASS, clamp SF gain 0.82, theory tribology, DFM
- gripper.clamp_force_n 1200 -> 1320.0, gate after PASS, clamp SF gain 0.33, theory FMEA, poka-yoke
- gripper.friction_coeff 0.4 -> 0.44, gate after PASS, clamp SF gain 0.33, theory tribology, DFM

Status: PROPOSAL. Human engineering approval, FEA/test-rig validation,
then CAD regeneration (STEP/Rhino/SolidWorks/ANSYS) and serial rollout.
