# Team demo: what this warehouse engineering system does

Use this page as the speaking guide. The system is a research and engineering
prototype, not a production robot controller and not a certified safety system.

## The 60-second explanation

This repository connects four jobs that are usually separated:

1. A warehouse problem becomes measurable requirements and a robot specification.
2. Deterministic engineering gates reject unsafe or internally inconsistent inputs.
3. One accepted specification produces CAD/CAE artefacts for open and commercial tools.
4. Synthetic fleet failures return as traceable evidence for the next design decision.

The AI/MCP layer helps find evidence, prepare alternatives and package work. It
does not approve a safety decision, change production CAD, run a licensed solver
or release an engineering change by itself.

## What the team can do now

- Open the [test bench](https://astheno-sphere.github.io/warehouse-management-research/), change eleven design parameters and watch the simplified gate respond.
- Inject labelled synthetic failure modes and see the affected subsystem, design lever and engineering theory.
- Open the [fleet reliability view](https://astheno-sphere.github.io/warehouse-management-research/telemetry.html) and distinguish browser-demo data from a locally connected API.
- Run a deterministic fleet month, build a severity-weighted Pareto and draft an ECN for human review.
- Validate strict telemetry envelopes, reject duplicate/conflicting events and verify the local evidence chain.
- Generate and verify Rhino `.3dm` and CadQuery STEP output on an open-source machine.
- Generate Grasshopper, Onshape, SolidWorks and Ansys inputs for execution on the correct licensed machine.
- Compare design alternatives using sensitivity, bounded improvement and a gate-preserving Pareto front.

## Eight-minute walkthrough

1. **Problem:** explain case drops, crush, throughput and access around people.
2. **Tune:** move payload, clamp, friction, lift, mass, mast, reach, vacuum, cup, battery and speed.
3. **Gate:** deliberately fail clamp hold, vacuum hold, stability or runtime; show that geometry is not generated after a failed gate in the Python workflow.
4. **Failure:** inject `case_drop`, `motor_overheat` or `mast_strain_drift`; read subsystem, lever and theory.
5. **Fleet:** open the reliability view. Point to the data-mode badge first. Static Pages uses labelled fallback data; the local server enables API polling.
6. **Digital thread:** show event identity and configuration, evidence digest, deterministic job ID and inspect/prepare-only CAD/CAE package.
7. **Honesty:** Rhino/CadQuery/Blender have fired. Grasshopper/Onshape/SolidWorks/Ansys are generated until their real machine or licensed seat runs them.
8. **Team decision:** choose one real telemetry source and one licensed worker for the next integration sprint.

## Integration and credential matrix

| Tool or boundary | What works now | Needed to connect | Secret or key handling |
|---|---|---|---|
| Browser test bench | Static GitHub Pages sandbox | Nothing | No secret |
| Python MCP server | Stdio tools for library, gate, solvers, feedback and packaging | Python plus the `mcp` SDK | Provider credentials stay in the MCP client, not this repo |
| Telemetry API | Local HTTP ingest and read endpoints | Run `scripts/telemetry_server.py` | Optional `TELEMETRY_TOKEN` env value; send as `X-Telemetry-Token` |
| Critical alert webhook | Posts critical alert JSON | HTTPS webhook endpoint | `ALERT_WEBHOOK_URL` env value |
| Fleet simulator | Labelled deterministic synthetic events | Local telemetry API | Automatically forwards `TELEMETRY_TOKEN` when set |
| Rhino headless | `.3dm` write and re-read | `rhino3dm` Python package | No secret or Rhino licence for headless file authoring |
| Grasshopper live | Data-tree JSON and component generated | Rhino 8, Grasshopper and a controlled bridge machine | Machine access; no credential committed |
| CadQuery | STEP export and re-read | `cadquery` Python package | No secret |
| Blender | Headless build/render script | Blender binary | No secret |
| Onshape | FeatureScript generated | Onshape account and a separate REST worker | OAuth/API credentials supplied to the worker environment only; exact variable contract is not yet implemented |
| SolidWorks | VBA input and inspect-only job contract | Windows worker plus SolidWorks licence | Licence/machine identity outside the repo; no write authorization in public MCP |
| Ansys | APDL/Python input and prepare-only job contract | Licensed Ansys worker | Licence and worker identity outside the repo; no solve authorization in public MCP |
| OpenAlex/Crossref research | Keyless metadata collection with tagged fallback | Internet access | No secret for present scripts; respect rate limits |
| GitHub open assets | Pinned manifest, licence and hashes | Network access; optional authenticated fetcher later | Never commit a GitHub token |

## Run the local reliability demo

Terminal 1:

```bash
export TELEMETRY_TOKEN="choose-a-local-demo-token"
export ALERT_WEBHOOK_URL="https://your-controlled-endpoint.example/alerts"  # optional
python3 scripts/telemetry_server.py 8765 events.db
```

Terminal 2:

```bash
export TELEMETRY_TOKEN="choose-the-same-local-demo-token"
python3 scripts/fleet_simulator.py http://127.0.0.1:8765/events 20 30
```

Then open `http://127.0.0.1:8765/telemetry.html` for the enhanced API-connected view, or `/` for the compact legacy dashboard. The static GitHub Pages telemetry page
cannot call a server on another person's computer; it intentionally falls back
to a labelled synthetic snapshot.

## What is not connected yet

- No production Solwr/WITRON telemetry or proprietary geometry.
- No ROS 2, MQTT or OPC UA collector process; the strict envelope is ready for one.
- No authenticated approval service or authoritative persisted FRACAS workflow.
- No trusted SolidWorks/Ansys worker attestation or released-result claim.
- No safety certification. ISO/IEC references guide the architecture only.

## Best next sprint

Connect one real but non-safety-critical signal set: cycle time, motor
temperature, battery state of charge, vacuum pressure and clamp force from a
test rig or ROS 2 bag. Replay it through the strict envelope, anchor evidence,
then choose either a SolidWorks inspection worker or an Ansys prepare worker.
That creates one complete, honest thread before adding more integrations.

Evidence boundary: reported, calculated, simulated, assumed, proposed. No production telemetry or released work instruction is claimed.
