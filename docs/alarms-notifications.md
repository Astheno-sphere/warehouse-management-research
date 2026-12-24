# Sustained alarms and notification outbox (Phase 2 remainder, Buffy lane)

Adds two items named in the GPT Phase 2 line that were still missing:
sustained alarm rules and notification records. Replay only (`REPLAY`).
No network delivery, no email, no webhook, no vendor account.

## Sustained alarm rules

`operations/alarms.py` holds `ALARM_DEFINITIONS`, code-defined rules:

| Rule | Signal | Condition | Hold time | Severity | Modes |
|---|---|---|---|---|---|
| `pad_friction_low` | `pad_friction_coeff` | `< 0.2` | 10 s | WARNING | `queue`, `autonomous-pick` |
| `grip_sf_below_limit` | `grip_safety_factor` | `< 1.5` | 5 s | ERROR | `autonomous-pick` |

Rules run over accepted replay samples: telemetry measurements and screen
rows, ordered by time then event id. A rule raises one alarm only when the
condition holds continuously for the full `sustained_for_sec`. A healthy
sample resets the timer, so brief dips (flapping) never raise an alarm. The
alarm records the start time, trigger time, sample count and evidence event
ids. A healthy sample clears an active alarm (`state: cleared`). Mode-scoped
rules use the asset mode at sample time.

## Notification outbox

Every raised alarm and each incident lifecycle step creates an outbox record:
`alarm.triggered`, `incident.opened`, `incident.recurred`,
`incident.released`, `incident.closed`.

Each record has a stable `notification_id`, `dedupe_key`, severity, roles,
`channels: ["in_app_outbox"]`, `delivered: false`, `delivery_mode:
"outbox_only"` and the `evidence_status` of the source event. Nothing is sent
anywhere; records are projections only.

## Routes added (read-only)

- `GET /v1/alarms?asset_id=&state=`
- `GET /v1/alarms/{alarm_id}`
- `GET /v1/notifications?kind=&incident_id=&severity=`

`READ_ROUTES` stays 9; the new routes are in `ALARM_ROUTES`. Commands still
return `405 commands disabled`; maturity stays `REPLAY` even with a forged
query.

## Boundaries

- Rule thresholds are fixed code, not yet operator-editable config with
  scopes, version history or rollback.
- No delivery worker, retry, acknowledgement or escalation timer.
- No production telemetry. Fixtures stay labelled `SIMULATED`, `CALCULATED`
  or `REPORTED`.
