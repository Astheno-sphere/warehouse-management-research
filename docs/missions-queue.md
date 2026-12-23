# Missions, orders and queues (Phase 3, Buffy lane)

Third slice of the Buffy lane (`docs/robot-operations-control-plane.md`,
Phase 3). Builds on the merged Phase 0/1 slice and the Phase 2 PR stack
(#17 + #18). Replay only; maturity stays `REPLAY`; no UI, command route,
live adapter or credential.

## What is added

- **Queue entries** (`mission.queued`): `payload.queue_id`, positive integer
  `payload.rank`, optional `payload.ttl_sec` (default 900, 1 to 86400 s).
  A mission must be in state `queued`. Ranks are unique among live entries in
  one queue. Re-sending the same entry is idempotent; different content is a
  conflict violation.
- **TTL expiry**: at each accepted event timestamp, and at the end of the
  stream, live entries with `expires_at <= now` become `expired`. Expiry is
  deterministic and has no wall clock.
- **Frozen workflow** (`mission.workflow.frozen`): `workflow_id`, `version`
  and 1 to 20 plain-text steps. The first frozen record wins. Re-sending the
  same definition is idempotent. A changed definition is a violation.
  The mission keeps the workflow digest.
- **Single dispatch** (`dispatch.requested`): `dispatch_id` and `mission_id`.
  One dispatch moves the mission `queued -> starting` with the existing state
  machine. Retry with the same `dispatch_id` and mission is idempotent.
  A second dispatch id, a dispatch id reused for another mission, a dispatch
  for a mission that is not queued, an expired or cancelled entry, and a
  dispatch that jumps ahead of a lower live rank all fail closed as violations.
- **Cancellation**: `mission.transition` `queued -> cancelled` marks a live
  entry `cancelled`. A cancellation after TTL expiry is rejected as "late
  cancellation". Cancelling after dispatch fails the state machine.
- **Business KPIs tied to completed work**: top-level `completed_work` lists
  each completed mission with order, asset, completion time, queue wait time,
  service time and evidence label. `kpis.missions_completed` and
  `kpis.orders_completed` count them. An order counts as completed when all its
  missions are terminal and at least one is completed.

## New event types (additive, validator and schema updated)

`mission.queued`, `mission.workflow.frozen`, `dispatch.requested`.
`warehouse.telemetry/1.0` is unchanged. `READ_ROUTES` stays 9.

## Routes added (read-only)

- `GET /v1/queues?queue_id=&state=`
- `GET /v1/dispatches/{dispatch_id}`
- `GET /v1/workflows/{workflow_id}`

All POST/PUT routes still return `405 commands disabled`. Maturity stays
`REPLAY` with a forged query.

## Fixture

`examples/replay/missions-queue.jsonl`: 17 events, order `W8`, missions `m1`,
`m2`, `m3` on `CP-007`. Covers enqueue with rank and TTL, frozen workflow,
dispatch, idempotent dispatch retry, completion of `m1` and `m2`, rank reuse
after dispatch, and cancellation of `m3` before expiry. It ends with 0
violations.

## Boundaries

- Queue rank, TTL and workflow are replay rules. There is no live scheduler,
  queue service, lock or dispatch command.
- Not covered here: map and traffic context (Phase 4), connected pilot
  (Phase 5), controlled commands (Phase 6), engineering worker (Phase 7).
