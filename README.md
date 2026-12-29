# Warehouse Innovation System

**How long can picking continue when pallet sorting stops?**

[Run Grab and Sort together](https://astheno-sphere.github.io/warehouse-management-research/team.html?v=51). Inject a delayed PLC heartbeat or a vacuum leak. Compare deliveries against an unaffected run, record an intervention and test for recurrence. The chart shows each one-second reading alongside a trailing five-second mean. Only raw readings count toward a hold.

[Launch workspace](https://astheno-sphere.github.io/warehouse-management-research/) · [Fleet map](https://astheno-sphere.github.io/warehouse-management-research/god-panel.html) · [Canonical operations contracts](docs/operations-contracts.md)

Independent engineering research connecting warehouse demand, robot missions, physical failure evidence and verified design improvement. Public interfaces are simulation sandboxes, not connected production controllers.

A broad warehouse research and building system: frontier library,
robot MCP, CAD/CAE adapters, design loop, and a feedback-to-production
digital thread. **Solwr Robotics is the anchor case inside it**, Grab
and Sort studied in depth, not the boundary of the system.

## RobOps control plane

Robot operations, design and engineering change in one concordant system:
incident definitions with severity and actions, sustained alarm rules,
configuration scopes site/zone/unit, role depths Executive to Integration,
mission KPI, incident replay, VDA 5050 and Open-RMF interoperability path.
Blueprint: [robot operations control plane](docs/robot-operations-control-plane.md) ·
[information architecture](docs/information-architecture.md) ·
[InOrbit lessons](docs/inorbit-lessons.md)

## Start here in 30 seconds

Design a 30 kg case-picking robot, break it with production scenarios, watch telemetry predict failures, read the engineer repair and long-term assembly fix. One link: https://astheno-sphere.github.io/warehouse-management-research/

## Click and play, interconnected review surfaces
- **[1 · Test bench](https://astheno-sphere.github.io/warehouse-management-research/)** tune the robot, gate live, inject failures
- **[2 · Scientific engineering console](https://astheno-sphere.github.io/warehouse-management-research/console.html)** compare eight operating hypotheses at Executive, Reliability or Methods depth
- **[3 · Fleet telemetry](https://astheno-sphere.github.io/warehouse-management-research/telemetry.html)** mission state, duty signals, alarms, Pareto and engineer orders

The surfaces share one browser study state. The [robot operations control-plane blueprint](docs/robot-operations-control-plane.md) defines the next replay, incident, mission, integration and engineering slices without claiming a production connection.

![System map](docs/assets/system-map.svg)


> <img src="docs/assets/solwr-logo.svg" width="42" alt="Solwr logo"> Company studied: [Solwr Robotics](https://www.solwr-robotics.com/company/about-us), part of [WITRON Group](https://witron.de/en/solwr). Logo and product names belong to Solwr Robotics AS / WITRON; cited for identification in independent research, no affiliation claimed.

![Fleet telemetry console](docs/assets/telemetry-console.svg)

![Feedback to production architecture](docs/assets/architecture.svg)

**Play it live:** [test bench](https://astheno-sphere.github.io/warehouse-management-research/) · [telemetry console](https://astheno-sphere.github.io/warehouse-management-research/telemetry.html)


- **Play live:** [Test bench](https://astheno-sphere.github.io/warehouse-management-research/) · [Fleet telemetry](https://astheno-sphere.github.io/warehouse-management-research/telemetry.html) · [Repo](https://github.com/Astheno-sphere/warehouse-management-research)


Primary case: **Solwr Robotics, Ålesund** — Grab case picking and Sort
pallet handling, now inside WITRON. Around that anchor, a working library
of frontier warehousing research, and an MCP system that turns a warehouse
problem into a parametric robot spec, generates build scripts for Rhino,
Grasshopper (data trees), Blender, Onshape, SolidWorks and Ansys, improves
the design inside an engineering gate, and learns from field failure
feedback through an aerospace-shaped digital thread with explicit trust boundaries.
Grab is patented: studied as a problem, never copied as geometry.

Built by Arshad Abbasia — mechanical engineer, MSc Sustainable Energy
Logistics (HiMolde). The thesis of this repo: warehouse robots fail at the
seam between logistics pain and mechanical design. One person who can read
both sides, and automate the loop between them, designs better products.

## Live pages

- **Test bench:** https://astheno-sphere.github.io/warehouse-management-research/
- **Telemetry / fleet health:** https://astheno-sphere.github.io/warehouse-management-research/telemetry.html
- Local live API mode: `python3 scripts/telemetry_server.py 8765 events.db`
  then `python3 scripts/fleet_simulator.py` and open the dashboard.


## Team walkthrough

Start with the [interactive test bench](https://astheno-sphere.github.io/warehouse-management-research/),
then open the [fleet reliability view](https://astheno-sphere.github.io/warehouse-management-research/telemetry.html).
The [team demo guide](docs/team-demo.md) gives the eight-minute story, exact
run commands, what the team can do now, and the integration matrix for
licences, machines, environment values and future provider credentials.

The shortest honest description: the open-source gate, failure simulator,
telemetry contract, evidence store and CAD generators work here; commercial
CAD/CAE execution and production telemetry need the named external systems.

## Live test bench

People can test the gate and inject field failures in the browser:
`docs/index.html` (GitHub Pages source, docs folder). Tune payload,
clamp, friction, lift, mass and mast depth; gate verdict updates live;
inject pneumatics, hydraulics, motor, weight, stress and strain
failures and see subsystem, lever and theory named.

## The two goals

1. **Library** (`library/`) — 26 frontier systems across 6 architectures,
   24 curated problems, 119 scraped problem records (117 with DOI) and
   open-source repos, machine-readable JSON with a source on every entry.
   Problems are scraped by `scripts/scrape_problems.py` (OpenAlex keyless;
   Crossref fallback when OpenAlex rate-limited, tagged per record in
   `docs/library-method.md`), never invented. Diagrams/models are fetched as *metadata only* from permissively
   licensed repos; patented or proprietary designs (e.g. a vendor's picking
   mechanism) are studied as problems, never copied as geometry.
2. **Frontier MCP** (`warehouse_mcp/`) — problem → validated robot spec → engineering
   checks (tip-over, drive torque, battery) → generated build script per CAD
   tool → gate report stating what actually fired and what still needs a
   licence or a live machine.

## Case study that anchors the library: Solwr Robotics, Ålesund

Solwr (founded 2016, ~50 people, Ålesund/Trondheim/Oslo/Gothenburg) makes
**Grab**, a patented autonomous case-picking robot handling cases up to
30 kg in ambient and fresh-food grocery distribution, and **Sort**, an
empty-pallet sorter at 300 pallets/hour standard, scalable to 600+.
Customers named in reporting include ASKO and Coop. On 17 November 2026
WITRON acquired Solwr Robotics (Solwr Software AS excluded), pairing Grab
and Sort with its high-bay crane and conveyor systems for hybrid facilities.
Sources: `library/SOURCES.md`.

That is the exact intersection this repo works: case picking is a logistics
problem (slotting, store-friendly pallet sequence, ergonomics of 30 kg cases)
that becomes a mechanical problem (reach, grip, stability, drive, safety
around people) that becomes a software problem (fleet, WMS, perception).

## What actually fires today (honest status)

| Target | Path | Status |
|---|---|---|
| Rhino | headless `rhino3dm` authoring of `.3dm` | **fired** — example robot generated and re-read |
| Grasshopper | data-tree spec JSON + Python component script | **generated** — live run needs Rhino 8 bridge on a real machine |
| Blender | headless Python build + render script | **fired** — example rendered headless |
| Onshape | FeatureScript generator + REST client (env keys) | **generated** — live run needs Onshape API keys |
| SolidWorks | VBA macro generator (COM API) | **generated** — live run needs Windows + SolidWorks licence |
| Ansys | APDL + PyAnsys script generator | **generated** — live run needs Ansys licence |

No status is claimed beyond its evidence. See `docs/cad-adapters.md`.

## Quick start

```bash
python3 -m unittest discover -s tests -v
python3 scripts/scrape_problems.py --query "warehouse robot congestion" --limit 5
python3 -m warehouse_mcp.server   # stdio MCP server (needs `mcp` SDK)
```

Example: `examples/case-picker-30kg/` — a generic 30 kg case-picking AMR
spec (original parametric design, not any vendor's mechanism), its
engineering checks, and the generated script for every CAD target.
Robot v2 (`docs/robot-v2.md`): 36 parts, side-clamp + vacuum-assist gripper
(clamp hold SF 3.26), twin-rail mast (deflection 0.10 mm, honestly
over-designed on stress), differential drive + casters, safety scanners and
e-stops as geometry. Rhino fired 36/36 objects re-read, Blender rendered
with rack/pallet context.

## Layout

- `library/` — frontier systems, problems, open-source repos (JSON + sources)
- `warehouse_mcp/` — MCP server, robot spec, engineering checks
- `generators/` — one generator per CAD/CAE target, spec in, script out
- `scripts/` — OpenAlex problem scraper, GitHub open-repo fetcher (metadata)
- `docs/` — architecture, adapter status, IP and safety rules
- `tests/` — spec validation and generator gates

- Tools and images: `library/tools.json` (21 tools: WMS, fleet, robot software, modelling, simulation, vision) and `library/images.json` (8 licence-recorded Commons images, fetch via `scripts/fetch_images.py`). See `docs/tools-and-images.md`.

- Dynamic layer: `warehouse_mcp/solvers.py` + MCP tools suggest_improvements, sweep_parameter, sensitivity, system_health, theory_lookup. Design and production theory wired to levers in `library/theory.json`. Reader journey for improving the pallet robot in `docs/theory-and-solvers.md`; second example at `examples/pallet-robot/spec.json`.


## Feedback to production (field failure to gated fix)

FRACAS-lite loop in `warehouse_mcp/feedback.py`, architecture in
`docs/feedback-to-production.md`: telemetry events classified to
subsystem, spec levers and theory; severity-weighted Pareto; design
loop proposes; gate disposes; ECN draft for human approval; rollout
by serial number. MCP tools: `feedback_ingest`, `feedback_pareto`,
`feedback_ecn_draft`. Proof run on a labelled synthetic fleet month:
`scripts/synthetic_fleet_month.py` (20 robots, 197 events, case_drop
owns 33 percent of severity weight). Synthetic, not field data.

## Traceable telemetry to SolidWorks and Ansys

`warehouse_mcp/digital_thread.py` adds a strict versioned telemetry
envelope, transaction-safe idempotent SQLite collection, payload re-hashing,
a tamper-evident record chain and deterministic CAD/CAE job identity.

The public MCP exposes telemetry validation plus read-only SolidWorks or
prepare-only Ansys packages. It cannot accept caller identity or approval and
cannot authorize mutation or solve. Jobs remain `generated-not-executed`.
Production approval, trusted-worker attestation and released-result claims are
explicit future boundaries, documented with official references in
`docs/digital-thread-deployment.md`.

## Design loop proof

`examples/case-picker-30kg/improved-balanced/`: balanced goal moved
throughput 232 to 303 per hour, mass 420 to 336 kg, runtime 6.2 to
8.0 h, gate 14/14 green, CadQuery STEP fired 36 parts written and
re-read. Mass is a lightweighting target to verify in CAD, stated
in the report.


## Tags
warehouse-robotics, case-picking, pallet-handling, solwr, witron,
mcp, model-context-protocol, digital-thread, fracas, fleet-health,
ivhm, predictive-maintenance, rhino, grasshopper, blender,
solidworks, ansys, onshape, cadquery, design-loop, qfd, triz, fmea,
takt, oee, theory-of-constraints, logistics, supply-chain

## Platform capabilities

- **Fleet view:** units, health, state, top failure mode, KPI strip
- **Incident management:** severity, sustained rules, actions, FRACAS, ECN
- **Mission tracking:** picks, sort grade, reject rate, OEE per shift
- **Configuration as code:** site, zone and unit scopes, inherit and override
- **Role depths:** Executive, Operations, Reliability, Methods, Integration
- **Interoperability:** VDA 5050, Open-RMF, Edge SDK, Robot SDK path
- **Engineering loop:** gate, CAD adapters, design loop, human release
- **Evidence boundary:** reported, calculated, simulated, assumed, proposed

## Shift review

[Open Fleet](https://astheno-sphere.github.io/warehouse-management-research/god-panel.html?v=47) and choose **Plan changes**. Compare five or ten simulated minutes from the same backlog. The table counts deliveries, on-time completions, peak waiting jobs, cumulative queue job-seconds and open work. Apply a single change and resume. Undo restores the setting and preserves elapsed work. The service estimate extrapolates average job rate to a 20-job interval. Battery estimates use the configured drain per job.

[Operating limits](https://astheno-sphere.github.io/warehouse-management-research/index.html?v=47#parameters) uses the current bench inputs for travel, fit, energy and Sort calculations. These planning screens cannot authorize equipment movement.

For a repair study, start a vacuum trial in Fleet. After the hold, open Repair lab, inspect the cause, adjust the grip inputs and save the note. Simulate restart and return to Fleet in the same tab to observe three deliveries or a recurrence. The guided replay is independent.

### Team handoffs

Pages stores up to 50 shift notes locally. Use Export log for JSON. To retain notes across browsers on a local telemetry server, set SHIFT_TOKENS in the server environment to a JSON object mapping each operator name to a distinct random token. Keep the values outside the repository. Start the server from the repository root with `python scripts/telemetry_server.py 8765 events.db`. Open [the local fleet](http://127.0.0.1:8765/god-panel.html?team=1#shiftLog). Enter the token in the handoff panel. Read and append access are shared by authenticated operators. Notes are stored in SQLite with UTC timestamps and server-assigned authors. The latest 50 are displayed. This is a local research service, with no robot commands, external identity provider or production deployment. The ingestion API has a separate TELEMETRY_TOKEN.

**Bench to Fleet** carries the rounded pick cycle, seconds per inspection and diversion percentage into the comparison via the URL. The batch goes to review when confidence is below the selected threshold. Rejection rounds to five percentage points. The link is disabled when timings fall outside the fleet model. Apply proposal affects future work. Undo restores the three settings together. Earliest deadline prioritizes waiting missions and free exit slots while retaining an existing exit reservation.

