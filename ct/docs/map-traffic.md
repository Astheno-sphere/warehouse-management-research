# Map and traffic context (Phase 4, Buffy lane)

Fourth slice of the Buffy lane (`docs/robot-operations-control-plane.md`,
Phase 4). Builds on the Phase 0/1 slice and the Phase 2 and Phase 3 PR stack
(#17, #18, #19). Replay only; maturity stays `REPLAY`; no UI, command route,
live adapter or credential.

## What is added

- **Versioned map metadata** (`map.published`): `map_id`, `version`,
  `map_digest`, `width_m`, `height_m` and 1 to 32 unique area ids.
  `map_digest` is the SHA-256 of the canonical map metadata
  (`map_id`, `version`, `width_m`, `height_m`, sorted `areas`). A digest that
  does not match the content is rejected. A map version is immutable:
  re-sending the same content is idempotent; different content under the same
  `(map_id, version)` is a violation. Publishing a newer version marks the
  older version `active: false` and sets `superseded_by`.
- **Zones** (`map.zone.defined`): a zone binds to the active map identity
  (`map_id`, `map_version`, `map_digest`), an area of that map, a `kind`
  (`aisle`, `staging`, `charging`, `cold_chain`, `maintenance`,
  `safety_boundary`) and axis-aligned bounds inside the map. A zone is
  immutable; identical re-send is idempotent, different content is a
  violation.
- **Zone state** (`zone.state.changed`): `to` is one of `clear`, `congested`,
  `maintenance`, `restricted`. Optional `if_state` compare-and-set. A change
  against a superseded map version or a zone of another version is rejected.
  Every zone carries `presentation_only: true`,
  `certified_safety_function: false` and a safety note. The traffic view also
  carries `safety_function: false`. No zone or overlay is described as a
  certified safety function.
- **Pose replay** (`pose.observed`): each pose carries the map identity it was
  observed against (`map_id`, `map_version`, `map_digest`) plus `x_m`, `y_m`
  and `theta_rad` (default 0). Accepted poses update the current pose per
  asset and append to its history.
- **Map/hash mismatch guard**: a pose is rejected as a violation and kept
  visible in `quarantined_poses` (with `state: "quarantined"` and the reason)
  when it references:
  - an unknown `map_id`,
  - an unknown `map_version`,
  - a superseded version (wrong-map reference),
  - a `map_digest` that does not match the published map version,
  - a position outside the map bounds,
  - a non-finite or non-numeric position.
  A quarantined pose never changes the projected pose or zone occupancy.
- **Area and zone projections**: active map areas list their zones and
  occupied assets. Each zone lists its `occupancy` and `occupancy_count` from
  the current poses inside its bounds.
- **Congestion and maintenance overlays**: top-level `traffic` lists zone
  overlays (`overlay: "congestion"` for state `congested`, `"maintenance"`
  for state `maintenance`), `congested_zones`, `maintenance_zones` and
  `quarantined_poses_total`.

## New event types (additive, validator and schema updated)

`map.published`, `map.zone.defined`, `zone.state.changed`, `pose.observed`.
`warehouse.telemetry/1.0` is unchanged. `READ_ROUTES` stays 9.

## Routes added (read-only)

- `GET /v1/maps?location_id=&active=`
- `GET /v1/maps/{map_id}` (active map and all versions)
- `GET /v1/zones?map_id=&state=&kind=`
- `GET /v1/poses?asset_id=` (current poses and quarantined poses)
- `GET /v1/traffic?map_id=` (overlays and overlay zone ids)

All POST/PUT/PATCH/DELETE routes still return `405 commands disabled`.
Maturity stays `REPLAY` with a forged query.

## Fixture

`examples/replay/map-traffic.jsonl`: 12 events on map `wm-1` (40 x 20 m,
areas `fresh-zone` and `ambient-zone`). Covers map publish, three zone
definitions (`aisle`, `cold_chain`, `charging`), congestion and maintenance
states, three poses (`CP-007`, `SR-001`, `CP-014`), a restricted then clear
zone transition, and a later pose for `CP-007` outside all zones. It ends
with 0 violations and 0 quarantined poses.

## Boundaries

- The digest covers map metadata (identity, size, areas), not full occupancy
  grid bytes: no map raster or grid data enters the replay slice.
- Zone state is declared by events. There is no live localisation, traffic
  controller, fleet manager or collision checker.
- Not covered here: connected pilot (Phase 5), controlled commands
  (Phase 6), engineering worker (Phase 7).
