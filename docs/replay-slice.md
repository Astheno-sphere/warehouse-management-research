# Contracts and replay slice (Buffy lane)

First slice of the Buffy lane in `docs/robot-operations-control-plane.md`
(section 20 items 1-5, fixture from section 22). New packages only:
`contracts/`, `adapters/replay/`, `operations/`, `examples/replay/`.

## What is here

- `contracts/events/event_v2.py` - strict validator for the additive
  `warehouse.event/2.0` envelope. `warehouse.telemetry/1.0` is not changed.
  Latency bounds, controlled units, finite values, bounded payload/text,
  timezone-aware timestamps and content digest. Invalid evidence raises, it is
  never coerced to `good`.
- `contracts/events/event-v2.schema.json` - JSON Schema draft 2020-12 mirror.
- `contracts/events/canonical-digest-fixtures.json` + `canonical_digest.mjs` -
  cross-language canonical JSON and SHA-256 fixtures (Python and Node).
- `contracts/states/{mission,incident,engineering_job}.json` +
  `contracts/states/machine.py` - state tables, compare-and-set transitions and
  a lock-protected `CasState` cell.
- `adapters/replay/jsonl.py` - deterministic JSONL replay adapter. Bounded line
  size (16 KB), batch size (1-100), event limit (10,000). Explicit rows for
  rejected and quarantined events, sequence gaps, out-of-order time, duplicate
  id with same or different digest. Hash-chained ledger; no wall clock or file
  path in the result.
- `operations/projections.py` + `operations/views.py` - pure projections:
  assets, orders, missions, incidents, modes, observations, KPIs. Domain
  violations fail closed and are listed in `violations`.
- `operations/incidents.py` - grip screen `SF = 2 * mu * N / (m * g)` (round
  to 2 decimals, PASS at 1.5 or more) and release blockers.
- `operations/api.py` - read-only API model for the nine GET routes in
  blueprint section 9. All commands, locks and replay submission fail closed.
  Maturity is always `REPLAY`.
- `examples/replay/frozen-condensation.jsonl` - 22-event fixture for section 22:
  order `WMS-9823` -> mission `mission-044` on `CP-007`, mode change to
  autonomous pick, cold-chain measurement (friction 0.15), screen SF 1.22,
  incident `incident-001` (FRACAS-001), mission paused, note, gate FAIL 1.22,
  gate PASS 1.53 at clamp 1500 N, replayed verification pass, human approval,
  containment released, FRACAS in monitoring, mission resumed.

## Release rule in this slice

An incident cannot move to `released` unless all four are true:

1. a gate event after the incident opened recomputes to PASS (SF >= 1.5);
2. an engineer note for the incident exists;
3. a verification with method `replay` and result `pass` exists;
4. an approval with decision `approved` from a named human role exists.

Gate PASS flags in the payload are checked against the recomputed screen. A
claimed PASS that contradicts the inputs is recorded as FAIL and listed as a
violation. A note alone never releases.

## Run

```bash
python3 -m adapters.replay examples/replay/frozen-condensation.jsonl
python3 -m adapters.replay examples/replay/frozen-condensation.jsonl \
  --batch-size 7 --get /v1/incidents/incident-001 --get /v1/kpis
node contracts/events/canonical_digest.mjs contracts/events/canonical-digest-fixtures.json
python3 -m unittest tests.test_contracts_v2 tests.test_replay_slice \
  tests.test_replay_rules tests.test_replay_api -v
```

Observed on 2026-12-23: 58 new tests pass; full suite 141 tests OK, 4 skipped
(Blender and CAD libraries absent). Replay: 22 accepted, 0 rejected, 0 gaps,
0 violations; incident state `monitoring`; KPI `lost_picks_estimate` 270 picks
labelled `ASSUMED`; same `replay_digest` and `projection_digest` for batch
sizes 1, 7, 50 and 100; Node digests match the Python digests for all three
fixtures.

## Boundaries and what is not claimed

- Labelled replay only. Fixture evidence is `SIMULATED`, `CALCULATED` or
  `ASSUMED`; maturity is `REPLAY`. No production Solwr telemetry is connected.
- No command plane, identity, lock, idempotency-key store or receipt service.
  Command routes return `405 commands disabled`; `POST /v1/replay` returns 403.
- No MQTT, ROS 2, OPC UA, WMS, InOrbit or CAD/CAE connection. No CAD or solver
  was executed. v1 `warehouse_mcp/` behaviour and tests are unchanged.
- Browser surfaces (`docs/console*`, `docs/telemetry*`, `docs/index.html`) were
  not changed; wiring a UI to this model is a later slice.
- SQLite persistence for v2 is not added; the ledger is in the replay result.
