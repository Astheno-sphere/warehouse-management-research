# Incident-centred product (Phase 2, Buffy lane)

Second slice of the Buffy lane in `docs/robot-operations-control-plane.md`
(section 17 "Phase 2 - incident-centred product", section 12 evidence bundle).
It builds on the merged Phase 0 + Phase 1 slice in `docs/replay-slice.md`.
Replay only; maturity stays `REPLAY`; no UI, command, live adapter or credential.

## What is added

- One incident is assembled from replay evidence only. Browser `localStorage`
  is never read. `evidence_bundle` carries a stable `bundle_digest`.
- **Configuration snapshot** captured at `incident.opened` and frozen: asset
  class, configuration id, registry baseline match, mode, zone, location, area
  and evidence label. A later mode change does not rewrite the snapshot.
- **Alias binding / deduplication** with `incident.alias.bound`
  (`payload.alias_id`, `payload.source_system`). Re-binding the same alias to
  the same incident is idempotent. Binding an alias already owned by another
  incident is a violation and changes nothing. `incident.opened` still
  deduplicates an active incident on the same asset and failure mode.
- **Evidence window** with `from`, `to`, `event_ids`, `causal_event_ids`
  (order, mission and mode events before the window start for the same asset
  and correlation) and `evidence_count` (telemetry plus screen rows for the
  incident asset). The whole incident can be rebuilt from these ids alone.
- **Comments** (`incident.comment.recorded`): plain text up to 500 characters,
  named author, immutable. A duplicate `comment_id` with different text is a
  violation. Comment text is data: it never triggers a state change, a release
  or a command, even if it reads like an instruction.
- **Attachment metadata** (`incident.attachment.recorded`): no binary blob is
  stored (`content_stored: false`). Filename must be a plain basename (no
  `/`, `\`, `..`, leading dot). Media type must be in the allowed list
  (`image/png`, `image/jpeg`, `image/webp`, `application/pdf`, `text/plain`,
  `application/json`, `video/mp4`). Size 1 bytes to 10 MiB. `sha256` must be
  64 lowercase hex characters. If `declared_sha256` differs from `sha256`, the
  row is rejected as a content mismatch. Duplicate id with the same digest is
  idempotent; different digest or size is a conflict violation.
- **Repair actions** (`repair.action.recorded`): action text, author and status
  `proposed`, `applied` or `failed`. A repair action or note alone never
  releases the unit.
- **Recurrence monitoring**: `monitoring -> detected` needs `payload.reason`.
  It reopens the incident, clears `released_at`, increments `recurrence_count`
  and adds to `recurrences`. Release blockers then need new gate, note,
  verification and approval evidence after the latest recurrence.
- **Closure monitoring**: `monitoring -> closed` needs numeric
  `payload.effectiveness_window_min` between 60 and 1440 minutes and a release
  timestamp that is at least that many minutes old. A closure note alone
  fails.
- **Reader depths** on one incident, exposed by the read-only API:
  - `executive` - state, unit released, open blockers, decision required,
    business exposure labelled `ASSUMED`, next evidence.
  - `reliability` - snapshot, gates, screens, history, comments, attachments,
    repair actions, verifications, approvals, aliases, recurrences, release,
    evidence bundle digest.
  - `methods` - equation, screen inputs, assumptions, required validation,
    telemetry window with source provenance, missing-data policy, evidence
    labels.
- **Evidence gate**: release stays blocked when the evidence window has no
  telemetry or screen row for the incident asset (`BLOCKER_EVIDENCE`), in
  addition to gate PASS, engineer note, replayed verification pass and named
  human approval.

## New event types (additive, schema and validator updated)

`incident.alias.bound`, `incident.comment.recorded`,
`incident.attachment.recorded`, `repair.action.recorded`.
`warehouse.telemetry/1.0` is unchanged. Existing 12 event types keep their
meaning; `READ_ROUTES` stays at 9. Depth routes are in
`INCIDENT_VIEW_ROUTES` and stay GET-only.

## Routes added (read-only)

- `GET /v1/incidents/{incident_id}/executive|reliability|methods|bundle`

All POST/PUT routes, including comments and attachments, still return
`405 commands disabled`. Maturity stays `REPLAY` even with a forged query.

## Fixture

`examples/replay/incident-lifecycle.jsonl`: 27 events, order `W7`, mission
`m5`, incident `i1` / `FRACAS-101` on `CP-007`. It covers snapshot, alias
`IN-88`, comment, attachment metadata, repair action, gate FAIL 1.22 -> PASS
1.53, replayed verification, human approval, release, monitoring and closure
after 60 minutes. It ends `closed` with 0 violations.

## Run and observed results (2026-12-23, local on branch)

```bash
python3 -m adapters.replay examples/replay/incident-lifecycle.jsonl \
  --batch-size 7 --get /v1/incidents/i1/executive
python3 -m unittest tests.test_incident_events tests.test_incident_monitoring \
  tests.test_incident_api -v
python3 -m unittest discover -s tests
```

- Full suite: 158 tests OK, 4 skipped.
- New Phase 2 tests: 17 OK.
- Lifecycle replay: 27 accepted, 0 rejected, 0 gaps, 0 violations; incident
  `closed`; executive view 200. Same `replay_digest` and `projection_digest`
  for batch sizes 1 and 7.
- Existing frozen-condensation fixture still replays clean (22 accepted,
  0 violations, `monitoring`) and now also has a snapshot, views and bundle.

## Follow-up slice

Sustained alarm rules and the notification outbox are in `docs/alarms-notifications.md`.

## Not claimed / boundaries

- Replay only. Evidence labels are `REPORTED`, `SIMULATED`, `CALCULATED` or
  `ASSUMED`. No production Solwr or InOrbit data is connected.
- Attachment bytes are not stored or scanned; only bounded metadata and digest
  checks exist. No malware scanner, signed download link or access control.
- No comments/attachments command route, no UI wiring, no database, no
  identity, no locks, no CAD or solver run.
