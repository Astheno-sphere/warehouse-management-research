# Feedback to production: field failure to gated fix

Research-grade closed loop for a Grab-class case picker, modelled on
how Dassault and Lockheed Martin actually run it, scaled to a
warehouse robot fleet. Grab geometry is patented and never copied;
events describe failure modes of our own design study.

## How the giants do it
- Dassault 3DEXPERIENCE: one data foundation across design,
  manufacturing, quality and service; virtual twin compared against
  live operations; nonconformities flagged at earliest stage;
  parameter-driven design changes with revision structure. The
  digital thread runs design to production to service and back.
- Lockheed Martin: integrated vehicle health management, sensors
  streaming platform health, anomaly detection predicting failure
  hours ahead, digital thread from sensor to supplier production
  line, condition-based maintenance replacing fix-when-broken.
- Aerospace FRACAS discipline underneath both: every failure gets
  a record, root cause, corrective action, verification, closure.
  No record, no fix. No verification, no closure.

## The system, seven layers
1. Sense. Robot telemetry: clamp force, vacuum pressure, lift
   current, wheel slip, scanner stops, cycle time, case mass,
   drops and crush events, each stamped asset serial, spec
   version, firmware, warehouse, shift.
2. Ingest. Event schema with failure_mode taxonomy
   (warehouse_mcp/feedback.py): case_drop, case_crush,
   vacuum_loss, mast_flex, lift_stall, wheel_slip, battery_short,
   scanner_false_stop, tip_near_miss, throughput_miss.
   Unknown modes route to human triage, never auto-classified.
3. Aggregate. Severity-weighted Pareto. The vital few failure
   modes own the engineering week, TOC applied to reliability.
4. Diagnose. Each mode maps to subsystem, spec levers and theory:
   case_drop to clamp force and friction, FMEA and poka-yoke;
   mast_flex to section depth, stiffness before strength.
   Literature check: theory-sources citations plus problem
   library search before proposing.
5. Propose. Design loop searches named levers with the gate in
   the loop; Pareto front of cost, mass, throughput, margin.
   AI proposes, gate disposes.
6. Verify. Regenerate Rhino, STEP, SolidWorks VBA, ANSYS APDL
   from the improved spec; FEA and test-rig validation; safety
   assessment per ISO 3691-4 by humans.
7. Release. ECN draft auto-written from evidence, human
   engineering approval, rollout by serial number, field events
   after rollout close or reopen the FRACAS record.

## Why it is useful for Solwr-class machines
A case picker lives or dies on drops, crush, uptime and takt.
Fleet feedback turns every warehouse into a test lab: which case
types slip, which floors flex the mast, which shifts miss takt.
Fixes arrive as gated spec changes with evidence attached, not
opinions. That is the difference between a robot company and a
learning robot company, and it is exactly the frontier MCP story:
feedback in, theory-checked fix out, human approves.

## Honest limits
Telemetry here is a schema and rules engine, not a live fleet.
Severity weights are judgement until field data calibrates them.
No fix auto-deploys to a safety-relevant machine; ECN approval
and validation stay human. Cost and throughput remain proxies.

## LLM bridge: which model, which tools, what trust
Collection is Lockheed-shaped: IVHM health, RUL proxy, FRACAS
records, severity Pareto, serial-number rollout. Feeding an LLM
raw telemetry is wrong; feed it the aggregated evidence brief
(warehouse_mcp/llm_bridge.py): top failure modes, named levers,
theory tags, manuals to consult, guardrails, and an MCP tool plan.
Model choice: any frontier LLM with tool calling (GPT, Muse,
Gemini class) as proposer; deterministic solvers and the gate as
verifier; SolidWorks and Ansys seats as physics check; human as
release authority. Swap the LLM freely, the trust boundary does
not move: LLM proposes, gate disposes, FEA validates, human approves.
Manuals/practice mapped per subsystem: FMEA, poka-yoke, tribology,
stiffness, tolerance, fatigue, reliability/MTBF, bearing L10,
ISO 3691-4, EN ISO 12100, takt, TOC, OEE.

Evidence boundary: reported, calculated, simulated, assumed, proposed. No production telemetry or released work instruction is claimed.
