# Robot operations control plane

## Canonical product blueprint and multi-agent execution prompt

Status: architecture and delivery contract. This document does not claim a
connection to a Solwr fleet, InOrbit account, production WMS, licensed CAD/CAE
worker or certified safety controller.

The repository already proves important parts of the loop: an interactive
case-picker study, eight operating hypotheses, shared browser state, explicit
evidence labels, a strict telemetry envelope, idempotent storage, a
tamper-evident record chain, repair/release gates and deterministic SolidWorks
and Ansys preparation packages. The next product step is to organise those
parts as one robot-operations control plane.

The architecture borrows general product lessons from fleet-management APIs:
stable asset identity, time-bound operating modes, map-aware localisation,
mission and order lifecycles, idempotent workflow dispatch, incidents with
evidence, locks around commands, versioned configuration and aggregate KPIs.
It does not copy a vendor implementation or imply affiliation.

---

## 1. Product thesis

Warehouse automation fails at the seams between business demand, robot
missions, physical interaction, maintenance and engineering change. The
control plane makes those seams visible and traceable:

> order demand -> mission -> robot state -> telemetry -> incident -> repair ->
> verification -> engineering change -> controlled rollout -> measured result

The system must answer four audiences without creating four disconnected
products:

| Audience | Question | Default view |
| --- | --- | --- |
| CEO / operations leader | Where is value being lost and what decision is required? | Operations and business impact |
| Fleet / reliability engineer | Which asset, mode and configuration created the failure? | Reliability and incident evidence |
| Design / simulation engineer | Which hypothesis and physical parameter should be tested? | Methods and engineering change |
| Integrator / IT / OT owner | What is connected, simulated, replayed or unavailable? | Integration and trust status |

The product is not a remote-control toy and not a collection of dashboards.
It is a decision system with an explicit evidence boundary.

---

## 2. Non-negotiable product rules

1. **One domain model.** Every surface reads the same asset, configuration,
   order, mission, incident, observation and release concepts.
2. **Evidence before confidence.** Public values are labelled `REPORTED`,
   `CALCULATED`, `SIMULATED`, `ASSUMED` or `PROPOSED`.
3. **Transport is not truth.** MQTT, ROS 2, OPC UA, HTTP and replay adapters all
   emit the same canonical envelope.
4. **Commands are separate from observations.** Reading telemetry never grants
   authority to move a robot, change a configuration or run a solver.
5. **Idempotency everywhere.** Event IDs, dispatch keys and deterministic job
   IDs make retries safe.
6. **Configuration is part of every failure.** Hardware revision, firmware,
   mission definition and operating context travel with the evidence.
7. **Human release stays visible.** AI proposes; deterministic gates verify;
   authenticated workers execute; qualified people approve and release.
8. **No secret in the browser.** Provider credentials and service tokens stay
   in server-side adapters or local workers.
9. **Simulation never masquerades as production.** Demo, replay, connected
   pilot and released production are separate operating modes.
10. **No vendor clone.** Integrate through adapters; preserve a vendor-neutral
    canonical model.

---

## 3. Product maturity states

Every feature and screenshot must declare one of these states.

| State | Meaning | Permitted claim |
| --- | --- | --- |
| `DEMO` | Browser/local simulation with labelled study data | Interaction and architecture are demonstrated |
| `REPLAY` | Recorded, anonymised data passes through real contracts | Pipeline and analysis are validated on the supplied trace |
| `CONNECTED_PILOT` | Authenticated adapter receives or sends pilot data | Named integration worked in the stated pilot boundary |
| `PRODUCTION` | Monitored service with ownership, security and recovery | Only after operational acceptance |
| `RELEASED_ENGINEERING` | Approved CAD/CAE result and controlled change | Only after worker receipt, verification and human release |

Promotion between states is an auditable event; a UI toggle cannot promote a
claim.

---

## 4. System architecture

```mermaid
flowchart TD
    A[WMS, robot and facility adapters] --> B[Edge ingestion and replay]
    B --> C[Canonical event log]
    C --> D[Operational projections]
    D --> E[Orders, missions and fleet state]
    D --> F[Incidents and reliability]
    D --> G[Maps, zones and traffic]
    E --> H[Decision and workflow services]
    F --> H
    G --> H
    H --> I[Controlled command gateway]
    H --> J[Engineering change gateway]
    I --> A
    J --> K[CAD and CAE workers]
    E --> L[Executive, operations and methods UI]
    F --> L
    G --> L
    K --> L
```

### 4.1 Plane separation

| Plane | Responsibility | Must not do |
| --- | --- | --- |
| Evidence plane | Receive, validate, timestamp, deduplicate and retain observations | Issue robot commands |
| Operational plane | Project current fleet, orders, missions, modes, zones and incidents | Rewrite historical evidence |
| Decision plane | Rank constraints, calculate KPIs, evaluate rules and propose actions | Claim an assumption is measured |
| Command plane | Lock, authorise, dispatch, cancel and audit actions | Accept browser-held provider keys |
| Engineering plane | Bind evidence to hypotheses, CAD/CAE jobs, tests and changes | Mutate or solve without promotion |
| Experience plane | Explain status and decisions at the right depth | Maintain a separate hidden truth model |

---

## 5. Bounded contexts and ownership

### Fleet registry

Owns assets, models, capabilities, tags, locations and current configuration.
Tags are controlled groupings such as `warehouse`, `robot-model`, `firmware`,
`temperature-zone` and `maintenance-class`; they are not free-form metric
labels.

### Telemetry and mode history

Owns canonical observations and contiguous operating-mode segments. Raw
signals remain immutable; projections may be rebuilt. Mode segments make it
possible to compare failures during `autonomous-pick`, `manual-recovery`,
`charge`, `queue-wait` and `maintenance` rather than averaging them together.

### Orders and missions

An order is a business request from WMS/ERP. A mission is robot work used to
fulfil part of that order. One order may create several missions; one mission
belongs to at most one order. Priority is recorded, while scheduling policy is
owned by the dispatcher.

### Workflow runs

A workflow coordinates robot, operator, facility and engineering tasks. The
run stores a frozen copy of the definition used at dispatch so future edits do
not change historical meaning.

### Incidents and FRACAS

An incident is an operational occurrence; a FRACAS case is the reliability
record that investigates recurrence, cause, correction and effectiveness.
Incident aliasing deduplicates repeated alerts. Evidence may include telemetry
windows, configuration snapshots, images, operator comments, repair actions,
verification results and engineering-change links.

### Maps, localisation and traffic

Owns areas, map versions, poses, paths and zones. Map identity includes a data
hash so a pose cannot silently render against the wrong map. Zone state can
represent congestion, maintenance, cold-chain exposure or a safety boundary,
but a presentation state is never treated as a certified safety function.

### Commands, locks and approvals

Owns short-lived locks, action definitions, executions and receipts. Commands
must be scoped to an asset/location and operation. A lock prevents competing
operators; it does not replace robot-side safety logic.

### Engineering change

Owns hypothesis, evidence set, test plan, analysis package, worker receipt,
verification, approval and release. It extends the existing deterministic
SolidWorks/Ansys package without weakening the current trust boundary.

---

## 6. Canonical identifiers and correlations

All identifiers are opaque strings. Display names can change; identifiers do
not.

Required correlations:

- `event_id` — idempotent observation identity
- `correlation_id` — one trace across adapters and services
- `asset_id` and `asset_class`
- `configuration_id` — immutable effective baseline
- `location_id`, `area_id`, `map_id` and optional `zone_id`
- `order_id`, `mission_id`, optional `workflow_run_id`
- optional `incident_id`, `fracas_id`, `change_id` and `analysis_job_id`
- `source.kind`, `source.id`, `source.sequence`
- `occurred_at`, `observed_at`, `ingested_at`

Cardinality rules and indexes must be written before storage code. Asset IDs,
order IDs and failure descriptions must not become unbounded metric labels.

---

## 7. Canonical event envelope v2

The existing `warehouse.telemetry/1.0` remains valid. Version 2 should extend,
not silently change, that contract.

```json
{
  "schema_version": "warehouse.event/2.0",
  "event_id": "evt-01J...",
  "event_type": "telemetry.observed",
  "correlation_id": "corr-order-9823",
  "occurred_at": "2026-12-23T10:00:00.000Z",
  "observed_at": "2026-12-23T10:00:00.120Z",
  "asset": {
    "id": "CP-007",
    "class": "case-picker",
    "configuration_id": "cfg-cp-v2-004"
  },
  "context": {
    "location_id": "warehouse-1",
    "area_id": "fresh-zone",
    "order_id": "WMS-9823",
    "mission_id": "mission-044",
    "mode": "autonomous-pick"
  },
  "source": {
    "kind": "mqtt",
    "id": "robot/CP-007/gripper",
    "sequence": 441
  },
  "evidence_status": "REPORTED",
  "measurements": [
    {
      "signal": "clamp_force",
      "value": 1310.0,
      "unit": "N",
      "quality": "good"
    }
  ]
}
```

Validation requirements:

- timezone-aware timestamps and bounded observation latency
- finite numeric values and controlled units
- monotonic sequence checking per source, with explicit gap events
- quality state and adapter provenance on every measurement group
- schema compatibility tests and canonical digest fixtures across languages
- quarantine for invalid data; never coerce invalid evidence into `good`
- bounded batch sizes, payload sizes and text lengths
- event-ID duplicate accepted only when its content digest is identical

---

## 8. State machines

### 8.1 Mission

```mermaid
stateDiagram-v2
    [*] --> queued
    queued --> starting
    starting --> running
    running --> paused
    paused --> running
    running --> completed
    running --> failed
    queued --> cancelled
    starting --> cancelled
    paused --> cancelled
    failed --> [*]
    completed --> [*]
    cancelled --> [*]
```

Use compare-and-set transitions (`if_state`) to prevent two concurrent
starters. Queue entries have TTLs and an explicit cancellation reason.

### 8.2 Incident / FRACAS

```mermaid
stateDiagram-v2
    [*] --> detected
    detected --> triaged
    triaged --> contained
    contained --> diagnosed
    diagnosed --> corrected
    corrected --> verified
    verified --> released
    verified --> diagnosed: verification failed
    released --> monitoring
    monitoring --> closed
    monitoring --> detected: recurrence
```

An operational incident may resolve before the FRACAS case closes. Closure
requires a measurable effectiveness window, not merely a repair note.

### 8.3 Engineering job

`generated -> approved -> dispatched -> executed -> receipt-verified ->
result-verified -> released`, with explicit terminal failure and cancellation
states. Current public MCP packages remain `generated` only.

---

## 9. API surface: minimal vendor-neutral contract

The first API is read/replay oriented. Command endpoints remain disabled until
identity and locks exist.

### Read and evidence

- `GET /v1/assets` and `GET /v1/assets/{asset_id}`
- `GET /v1/assets/{asset_id}/configuration`
- `GET /v1/assets/{asset_id}/observations?from=&to=&signals=`
- `GET /v1/assets/{asset_id}/modes?from=&to=`
- `GET /v1/locations/{location_id}/map`
- `GET /v1/locations/{location_id}/zones`
- `GET /v1/orders/{order_id}`
- `GET /v1/missions/{mission_id}`
- `GET /v1/incidents/{incident_id}`
- `GET /v1/kpis?...`
- `POST /v1/replay` for an authorised trace package

### Workflow and command, later promotion

- `POST /v1/missions:dispatch` with `Idempotency-Key`
- `POST /v1/missions/{id}:pause|resume|cancel`
- `POST /v1/assets/{id}/locks`, `DELETE /v1/assets/{id}/locks/{lock_id}`
- `POST /v1/assets/{id}/actions` with lock and approval references
- `POST /v1/incidents/{id}/comments|attachments`
- `POST /v1/engineering/jobs` and `POST /v1/engineering/jobs/{id}:promote`

Every mutating response returns request identity, accepted state and a link to
the eventual resource. HTTP success means the request was accepted; the domain
state determines whether it acted.

---

## 10. Adapter architecture

Each adapter implements the same boundary:

```text
discover_capabilities()
health()
read(cursor, limit) -> canonical events
ack(checkpoint)
command_capabilities() -> disabled or scoped definitions
execute(command, idempotency_key, lock, approval) -> receipt
```

Priority adapters:

| Adapter | Initial mode | Credentials / dependency | Output |
| --- | --- | --- | --- |
| Synthetic scenario engine | `DEMO` | none | deterministic events |
| JSONL/CSV trace replay | `REPLAY` | approved trace file | canonical events |
| MQTT 5 | pilot receive | broker URL and client credentials/certificates | observations and poses |
| ROS 2 | local edge | ROS graph and QoS policy | observations and mission state |
| OPC UA | pilot receive | endpoint, trust list and client identity | equipment and facility signals |
| WMS/ERP HTTP | replay then pilot | server-side API client | orders and status |
| InOrbit REST/push | optional pilot | app key or configured server-side stream | fleet, missions, incidents, maps and KPIs |
| SolidWorks worker | prepare/read first | Windows, licence, COM worker identity | BOM, mass properties, STEP and receipt |
| Ansys worker | prepare first | licence, isolated solver and worker identity | model, convergence and result receipt |

The InOrbit adapter is optional. It translates their resources into this
domain; the canonical model must still work without that provider. Never place
an app key in GitHub Pages or commit it to the repository.

---

## 11. Storage and projections

### Evidence store

Keep the append-only event record, idempotency and digest chain already
implemented. Add explicit migrations and periodic signed chain-head anchors.
SQLite is acceptable for a single-node demo and replay; a connected deployment
needs a documented durability, backup and recovery target.

### Operational projections

Rebuildable tables/views:

- current asset and connectivity state
- current effective configuration
- mission and order state with queue position
- mode segments and dwell time
- incident status and evidence completeness
- map pose, zone occupancy and congestion
- current engineering-job state

### Analytical projections

- failure Pareto by severity, asset class, configuration and mode
- MTBF, MTTR and recurrence window
- availability, performance and quality components of OEE
- queue wait, cycle-time distribution and takt miss
- energy per completed pick/mission and charge interruption
- false-stop rate and recovery duration
- incident cost proxy with its assumption label
- before/after effectiveness of a released change

Never calculate one fleet health score without exposing its components,
window, missing-data policy and evidence state.

---

## 12. Incident evidence bundle

The incident page is the centre of the product. It must assemble, rather than
duplicate, the underlying records:

1. stable incident and alias/deduplication key
2. detected and highest severity
3. asset, location, mode, mission, order and configuration
4. pre-event and post-event telemetry windows
5. map/zone context and optional camera evidence
6. automatic hypotheses with confidence and evidence class
7. operator observations and immutable comment history
8. containment and repair actions
9. deterministic gate results and failed requirements
10. engineering-change and analysis-job links
11. verification evidence and human approval
12. monitoring window, recurrence status and quantified outcome

Attachments are content-checked, size-limited, hashed and access-controlled.
Signed download links are short-lived. Camera images may contain people or
customer information and require a separate retention/privacy policy.

---

## 13. Solwr-centred operating hypotheses

The existing eight scenarios become reusable hypothesis templates, not claims
about field failure rates.

| Hypothesis | Operational signal | Engineering question | Required validation |
| --- | --- | --- | --- |
| Peak surge | arrival rate, queue and cycle phases | Which constrained phase prevents takt? | anonymised shift replay |
| Frozen condensation | friction, force, temperature and optics | Does grip margin hold across the cold/wet envelope? | instrumented wet/dry pull rig |
| Case crush | force and carton strength | Is the grip envelope below compression damage? | representative compression and grip tests |
| Pallet reject | vision confidence and defect truth | Which defect classes escape detection? | labelled confusion matrix and timing replay |
| Scanner occlusion | stops, zone and stopping distance | Can nuisance stops fall without weakening protection? | safety-engineering validation |
| Battery swap | energy/pick and mission reserve | Which charging policy protects availability? | one-shift power trace replay |
| Mixed pallet | type confidence, lane and queue | Where should uncertainty route? | labelled mixed-stream replay |
| Fresh-chain drift | zone temperature, door dwell and mission time | When must work reroute to protect quality? | customer limits and joined facility trace |

Each template defines required measurements, screening model, assumptions,
proposed containment, long-term change, verification and release boundary.

---

## 14. Experience architecture

The public site should have one canonical entry and progressive disclosure.

### Executive view

- demand, completed work and constrained flow
- stopped/degraded assets and business exposure
- top three incidents or recurring modes
- decision required, owner and next evidence
- before/after change outcome

No equations by default; no unexplained health score.

### Operations view

- warehouse map and area/zone status
- asset state, mode, mission and queue
- order-to-mission progress
- alerts and acknowledgement state
- controlled actions only when connected and authorised

### Reliability view

- incident list and evidence completeness
- mode/configuration comparison
- telemetry window and event timeline
- repair history, recurrence and spares
- FRACAS state and verification gate

### Methods view

- equation and assumptions
- input provenance and missing-data policy
- sensitivity/uncertainty
- test plan and acceptance criteria
- primary references and standards boundary

### Integration view

For every connector show `not configured`, `configured`, `healthy`,
`degraded` or `disabled`, plus the last successful observation. Name required
secrets without showing their values. Keep provider wiring out of marketing
copy.

### Visual design rules

- dark neutral canvas; colour communicates state, not decoration
- one dominant decision per viewport
- status plus text/icon, never colour alone
- fixed unit formatting and aligned numerical columns
- small multiples for configuration/mode comparison
- timeline for causality; map only when spatial context matters
- responsive cards collapse to one column; tables gain labelled stacked rows
- motion is optional, short and never required to understand state
- `prefers-reduced-motion`, keyboard navigation and visible focus are mandatory

---

## 15. Security and trust model

### Identity and scopes

Use service identities for adapters and worker identities for execution. Human
approval comes from authenticated user context, never a caller-supplied name.
Separate scopes such as:

- `fleet:read`, `telemetry:ingest`, `orders:operate`
- `missions:dispatch`, `missions:control`
- `incidents:operate`, `attachments:write`
- `cad:inspect`, `cad:mutate`
- `cae:prepare`, `cae:solve`
- `engineering:verify`, `engineering:release`

### Command safeguards

- short-lived asset/location lock
- idempotency key and replay protection
- operation allowlist and bounded parameters
- explicit audience, expiry and correlation ID
- robot-side safety remains authoritative
- immutable request/decision/receipt audit
- emergency stop is never implemented through this web control plane

### Data safeguards

- secrets from environment/secret manager only
- TLS and certificate validation at adapters
- retention by data class
- attachment malware/content checks
- privacy review for imagery, people and customer order data
- restore exercise and incident response runbook

---

## 16. Observability and reliability

Trace one correlation ID from WMS request through dispatch, robot events,
incident, repair and engineering job. Emit:

- adapter lag, gaps, rejects and reconnects
- event-store commit latency and duplicate rate
- projection lag and rebuild status
- request state and workflow/mission transition latency
- incident detection and acknowledgement latency
- command acceptance and receipt mismatch
- worker queue, execution time and verification failure

Use bounded-cardinality metrics; put asset/order IDs in logs and traces, not
metric labels. Define service objectives only for connected services, never for
the static GitHub Pages study.

---

## 17. Delivery plan

### Phase 0 — freeze language and contracts

Deliver:

- glossary, IDs, maturity states and evidence labels
- event v2 draft and compatibility fixtures
- mission, incident and engineering state machines
- API error and idempotency conventions

Exit gate: schemas and transition tests pass; existing v1 tests stay green.

### Phase 1 — replayable vertical slice

Deliver:

- JSONL replay adapter using the strict validator/store
- projections for assets, modes, missions and incidents
- one end-to-end frozen-condensation trace
- API endpoints for read-only fleet, mission, incident and KPI views
- UI clearly switches between `DEMO` and `REPLAY`

Exit gate: deterministic replay produces the same digests and projections on
two runs; corrupted, reordered and duplicate events are tested.

### Phase 2 — incident-centred product

Deliver:

- incident alias/deduplication
- evidence window and configuration snapshot
- comments, bounded attachments and repair actions
- verification and recurrence monitoring
- executive, reliability and methods depths on one incident

Exit gate: an incident can be reconstructed from evidence without browser
localStorage; release stays blocked when gate, evidence or approval is absent.

### Phase 3 — missions, orders and queues

Deliver:

- order-to-mission relation
- queue rank, TTL and cancellation
- compare-and-set state transitions
- workflow frozen-definition record
- business KPIs tied to completed work

Exit gate: concurrency and retry tests prove one dispatch; queue expiry and
late cancellation have deterministic outcomes.

### Phase 4 — map and traffic context

Deliver:

- versioned map metadata and pose replay
- area and zone projections
- congestion and maintenance-zone overlays
- map/hash mismatch guard

Exit gate: wrong-map poses are rejected or visibly quarantined; no UI-only
zone is described as a safety function.

### Phase 5 — first connected pilot

Deliver one receive-only adapter first, preferably MQTT or an approved provider
API. Add bounded queue, checkpoint, reconnect, backoff, offline spool and
adapter health.

Exit gate: secrets stay server-side; disconnect/reconnect and duplicate replay
tests pass; live status cannot be spoofed by a query parameter.

### Phase 6 — controlled commands

Deliver locks, role scopes, idempotent requests, approval and receipts. Start
with a harmless pilot action or simulated command service.

Exit gate: unauthorised, expired, conflicting-lock, duplicate and out-of-state
commands fail closed and remain auditable.

### Phase 7 — engineering worker promotion

Deliver authenticated worker registry, signed receipts, artefact hashing,
expected-set validation and separation of prepare/execute/verify/release.

Exit gate: no result becomes `executed`, `verified` or `released` without the
corresponding cryptographic receipt, deterministic checks and human approval.

---

## 18. Test strategy

### Contract tests

- schema versions, timestamps, unit/quality rules and payload bounds
- duplicate ID with same/different digest
- canonical digest fixtures in Python and JavaScript
- backward compatibility for `warehouse.telemetry/1.0`

### State and concurrency tests

- every legal and illegal transition
- compare-and-set conflict
- idempotent dispatch and action retry
- mission queue ordering, expiry and cancellation race
- incident deduplication and recurrence reopening

### Adapter tests

- pagination/cursors and rate limits
- reconnect/backoff, partial batch and poison event
- sequence gaps, out-of-order time and offline spool
- credential absence and redaction
- provider contract fixtures, not live production calls in CI

### Engineering tests

- evidence-to-job deterministic identity
- worker cannot receive client token
- expected artefact set and digest verification
- resource limit and timeout
- promotion/approval expiry and separation of duties

### Experience tests

- eight hypotheses remain available
- evidence status remains visible at every depth
- gate failure blocks release
- connected mode requires an authenticated health response
- responsive 360, 768, 1024 and 1440 px layouts
- keyboard navigation, focus order, contrast and reduced motion
- browser has no console errors

### Red-team cases

- forged production/live flag
- prompt injection inside telemetry text, comments or filenames
- attachment path traversal/content mismatch
- stale configuration attached to an incident
- replayed command/approval token
- malicious or incomplete worker receipt
- data exfiltration through generated CAD/CAE scripts
- unbounded metric labels or log secrets

---

## 19. Repository structure target

```text
contracts/
  events/
  states/
  api/
adapters/
  replay/
  mqtt/
  ros2/
  opcua/
  wms/
  inorbit/
operations/
  registry.py
  projections.py
  missions.py
  incidents.py
  zones.py
engineering/
  jobs.py
  approvals.py
  receipts.py
warehouse_mcp/
  digital_thread.py
docs/
  robot-operations-control-plane.md
  integration-status.md
tests/
  contracts/
  adapters/
  operations/
  engineering/
```

Do not reorganise existing files in a single PR. New modules are introduced by
vertical slice and old imports remain supported until a documented migration.

---

## 20. Multi-agent work split

### Buffy — contracts, backend and verification

First claimed slice after reading issue #1:

1. event v2 schema and cross-language fixtures
2. mission and incident state-transition tables
3. deterministic JSONL replay adapter with bounded batches
4. read-only projections and API model, not command execution
5. unit, concurrency, property and adversarial tests

Buffy must preserve `warehouse.telemetry/1.0`, the current digital-thread
tests and the no-execution CAD/CAE boundary.

### Muse — narrative, UX and review surfaces

First claimed slice after reading issue #1:

1. one-page information architecture for Executive, Operations, Reliability,
   Methods and Integration depths
2. incident-centred wireframe using existing design tokens
3. responsive hierarchy and accessibility acceptance checks
4. public copy that explains maturity/evidence states without inflating claims
5. exact handoff to current console/telemetry surfaces; no orphan page

Muse must not redesign domain truth or introduce a second scenario registry.

### Codex — integration architecture and gates

1. maintain this canonical blueprint and resolve architecture conflicts
2. review PRs against contracts, evidence boundaries and issue #1 claims
3. keep adapter/provider boundaries vendor-neutral
4. validate the end-to-end vertical slice and deployed public entry
5. merge only after reported checks are reproducible

### Human owner

Chooses pilot provider, supplies authorised credentials/data outside the
repository, names approval/release roles and decides which operational claims
may become public.

---

## 21. Canonical agent execution prompt

Copy the prompt below into implementation tasks. Replace only the assigned
slice and branch name; do not delete its evidence and safety constraints.

```text
You are extending Astheno-sphere/warehouse-management-research into a
vendor-neutral robot-operations control plane for a Solwr-centred warehouse
engineering study.

Read, in order:
1. AGENTS.md
2. GitHub issue #1 and its latest comments
3. docs/robot-operations-control-plane.md
4. docs/digital-thread-deployment.md
5. the tests and files in your assigned slice

Before editing, post a claim in issue #1 with branch, files and exclusions.
Use branch agent/<name>/<topic>. Never force-push or edit another agent's
claimed files. Keep commits small and mention Refs #1 for coordination.

Product goal:
Trace order demand through mission, robot state, telemetry, incident, repair,
verification, engineering change and measured outcome. Provide progressive
Executive, Operations, Reliability, Methods and Integration views over one
domain model.

Assigned slice:
[INSERT ONE VERTICAL SLICE]

Hard constraints:
- Preserve warehouse.telemetry/1.0 and existing tests.
- Label evidence REPORTED, CALCULATED, SIMULATED, ASSUMED or PROPOSED.
- Keep DEMO, REPLAY, CONNECTED_PILOT, PRODUCTION and RELEASED_ENGINEERING
  states explicit; never promote a state from browser UI.
- No production Solwr telemetry, proprietary geometry, certification or
  vendor affiliation may be claimed.
- No secret, app key or service token may enter Git, browser code, logs or
  fixtures.
- Observations do not authorise commands. Commands require scoped identity,
  lock, idempotency, state validation and an auditable receipt.
- Public MCP may validate evidence and prepare read-only/prepare-only packages;
  it may not mutate CAD, run a solver or release engineering.
- Every retry is idempotent. Every failure is explicit. Invalid evidence is
  rejected or quarantined, never silently repaired.
- Use provider adapters; do not reproduce a vendor product or leak provider
  concepts into the canonical model.
- Do not create a new orphan dashboard or duplicate scenario registry.

Deliver:
- implementation and migration/compatibility note
- tests for success, invalid input, concurrency/retry and security boundaries
- updated documentation and honest integration status
- exact commands run and observed results
- PR linked in issue #1, including what is still simulated, unconnected,
  generated or untested

Definition of done:
1. Existing and new tests pass.
2. The vertical slice works end to end from input fixture to user-visible or
   machine-readable result.
3. Replay produces deterministic state and digests.
4. A failed gate, missing approval or absent evidence fails closed.
5. No credential or production claim is present.
6. The PR is small enough to review and does not cross file claims.
```

---

## 22. First surgical implementation slice

Do not start with a broad MQTT, InOrbit or CAD connection. Start with a frozen
replay fixture for one incident:

1. WMS order `WMS-9823` creates mission `mission-044` for `CP-007`.
2. Mode changes from queue to autonomous pick.
3. Cold/wet measurements lower the calculated grip screen to SF 1.22.
4. The system opens one deduplicated frozen-condensation incident.
5. The mission pauses and the unit is unavailable to dispatch.
6. The incident shows configuration, telemetry window, assumptions and the
   required pull-rig validation.
7. A repair note alone cannot release the unit because the gate still fails.
8. A passing replayed verification plus a human approval closes containment,
   while the FRACAS case enters monitoring.
9. The executive view shows lost picks/time as an assumption, not a measured
   production loss.
10. The methods view exposes the equation, inputs and sources.

This one slice proves the architecture without requiring production secrets or
pretending that a commercial integration already exists.

---

## 23. Decision log

- Canonical model remains vendor-neutral; InOrbit is an optional adapter.
- Existing scenario engine remains the single demo hypothesis registry.
- Browser localStorage is demonstration state, not authoritative FRACAS.
- Static GitHub Pages remains a review surface, not a command plane.
- First production-shaped improvement is deterministic replay and an
  incident-centred projection, not more animation.
- Commands and licensed engineering execution remain later, separately
  authorised promotions.

Evidence boundary: reported, calculated, simulated, assumed, proposed. No production telemetry or released work instruction is claimed.
