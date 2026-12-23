# Handoff for GPT (and any next builder) — read this first

![Architecture](docs/assets/architecture.svg)

- **Play live:** [Test bench](https://astheno-sphere.github.io/warehouse-management-research/) · [Fleet telemetry](https://astheno-sphere.github.io/warehouse-management-research/telemetry.html) · [Repo](https://github.com/Astheno-sphere/warehouse-management-research)


Owner: Arshad Abbasia, mechanical engineer, MSc Sustainable Energy
Logistics HiMolde, Molde Norway. Applying to Solwr Robotics Ålesund
(FINN 483066996, Mechanical Engineer, deadline snarest). This repo is
his proof of work. Centre everything on Solwr primary, warehouse
research around it.

## Arshad's requirements, verbatim intent
- Build a warehouse innovation GitHub assembling frontier developments
  in warehousing, scrape problems, push to library.
- Build a frontier MCP automating warehouse robot building: fetch
  diagrams/models from online repos, automate building with Rhino,
  Grasshopper data trees, Blender, Ansys, SolidWorks, Onshape.
- Work closer to Solwr: world-class open-source repos, images, CAD
  connected to his story. Grab is patented: study as problem, never
  copy geometry. STARZZ-only rule applies ONLY to Solwr hiring material (CV, portfolio, søknad), per Arshad in the CV chat 21 Dec. It does not restrict this GitHub repo or its research content.
- Make code/MCPs/solvers/builders dynamic and "sentient": honest
  framing is observability, self-checks, refusal of bad numbers,
  recursive improvement. Never claim consciousness.
- Reader must be able to clone, improve a pallet/case robot, test in
  SolidWorks/Rhino/Ansys, get improvement suggestions. Wire design
  theory and production theory into levers, not decoration.
- Research-grade feedback-to-production like Dassault/Lockheed:
  field failure collection, FRACAS, digital thread, AI proposes
  fixes with theory and literature, gate disposes, human approves.
- Live page where people can test. Integrate parameters and failures:
  pneumatics, hydraulics, motors, weights, stress, strain.
- Buffy (Freebuff) works via Issue #1 + AGENT_TASKS.md queue;
  Nordlys nudger checks every 2 minutes, nudges max every 30 min.
- Honesty rules: fired = executed and read back; generated = script
  exists, needs licence/machine. No invented numbers or citations.
  Estimates labelled. No em dashes in hiring material. Secrets never
  in chat, files or commits.

## Done so far (main, verified)
- Library: 26 frontier systems, 24 curated problems, 119 scraped
  records (117 DOI), 21 tools, 8 licence-recorded images, 11 open
  machines with 44 pinned assets (sha256, SPDX, Solwr mapping).
- Robots: case-picker 30 kg v2, 36 parts, 6 subsystems; pallet robot
  120 kg. Engineering gate 14 checks in warehouse_mcp/spec.py.
- MCP server 16 tools: library, problems, adapters, gate, CAD
  generation, solvers, sensitivity, health, theory, design loop,
  Pareto, feedback ingest/Pareto/ECN.
- CAD fired here: Rhino .3dm, Blender render, CadQuery STEP 36/36.
  Generated: Grasshopper, Onshape, SolidWorks VBA, Ansys APDL.
- Design loop run: throughput 232 to 303/h, mass 420 to 336 kg
  (lightweighting target, verify in CAD), gate 14/14, STEP fired.
- Feedback loop: 20-mode taxonomy incl pneumatics, hydraulics,
  motors, overweight, stress, strain, fatigue; SQLite event store;
  ingestion API POST /events GET /pareto /fleet /alerts /ecn;
  fleet simulator streamed 237 synthetic events; IVHM health/RUL;
  ECN draft; feedback_fix gated proposals. Synthetic labelled.
- Live test bench: https://astheno-sphere.github.io/warehouse-management-research/
  (docs/index.html, Pages main /docs). Dashboard: dashboard.html.
- Showcase plate whipster PASS round 6; design-loop plate PASS r2.
- Tests green (34, 3 skipped without optional packages).

## Next steps for GPT, in order
1. Read README, AGENT_TASKS.md, docs/feedback-to-production.md,
   docs/design-loop.md, Issue #1. Claim work on Issue #1 first.
2. Dashboard: auth token on ingestion, alert webhook, live fleet
   table polish, screenshot proof. (Nordlys building auth+webhook.)
3. Realistic warehouse robot model, ANSYS/SolidWorks-grade figurines,
   parametric isometric views. Arshad rejected toy/charcoal grades.
4. Grasshopper data-tree comparison (Buffy B1), scrapers (B2).
5. Mass verification: CAD mass properties vs 336 kg target.
6. Solwr tailoring: CV/portfolio/søknad already in parallel chat;
   repo story must match: mechanical + product + logistics,
   frontier MCP future-proofing, honest Onshape/PLC learning stance.
7. Never break: gate before geometry, licence per asset, human
   approval on ECN and anything public under Arshad's name.

## Update 22 Dec evening: collection, LLM bridge, live page
- Live test bench public: https://astheno-sphere.github.io/warehouse-management-research/
  docs/index.html, Pages main /docs, HTTPS. Sliders tune payload,
  clamp, friction, lift, mass, mast depth; gate live; inject 20
  failure modes incl pneumatics, hydraulics, motors, overweight,
  stress, strain, fatigue.
- Collection layer fired: SQLite event store, ingestion API with
  env-token auth (401 verified) and critical-alert webhook, fleet
  simulator streamed 237 synthetic events, IVHM health/RUL/alerts,
  dashboard.html polling live.
- LLM bridge warehouse_mcp/llm_bridge.py: evidence brief, manuals
  per subsystem, MCP tool plan, trust boundary. Any frontier LLM
  proposes; solvers and gate verify; SolidWorks/Ansys seats check
  physics; human approves ECN.
- Buffy: PR #4 Rhino regression merged 415533e by nudger review.
  Nudger checks every 2 minutes, nudges max every 30 minutes,
  queue AGENT_TASKS.md B1 Grasshopper comparison next.
- Main at 599cbdb at this update. Tests green.

## GPT start sequence, first hour
1. Clone, run tests: python3 -m unittest discover -s tests
2. Read README, this file, AGENT_TASKS.md, Issue #1. Claim on issue.
3. Run telemetry server + simulator, open dashboard, inject failures.
4. Pick top queue item not claimed by Buffy. Small PR, tests, proof.
5. Report on Issue #1 with fired vs generated honesty.


Canonical blueprint: docs/robot-operations-control-plane.md. Muse lane IA five depths, Buffy contracts/backend, Codex integration gates.
