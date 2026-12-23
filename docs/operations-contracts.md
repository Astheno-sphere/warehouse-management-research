# Canonical RobOps contracts — proposed production baseline

Extends [control plane](robot-operations-control-plane.md) and [digital thread](digital-thread-deployment.md). This is a design contract, not a deployed InOrbit integration.

## Ownership and consistency

| Aggregate | Authoritative writer | Identity | Consistency |
|---|---|---|---|
| Asset configuration | registry | asset + immutable revision | compare-and-set |
| Observation | edge collector | source + event ID | append-only, digest checked |
| Mission | dispatcher | mission ID + revision | optimistic concurrency |
| Incident | rule engine / investigator | incident ID + rule version | deduplicated transitions |
| Engineering release | authorised reviewer | change ID + evidence digest | immutable approval |

```mermaid
flowchart LR
 Edge --> Journal --> Projection --> UI
 Journal --> Rules --> Incident --> FRACAS
 FRACAS --> Hypothesis --> Gate --> Package
 Package --> Worker --> Verification --> Approval
 Approval -. proposed rollout .-> Edge
```

## Event ordering and replay

Use event time for analysis and ingestion time for pipeline health. Maintain per-source sequence watermarks; record gaps and late arrivals. A replay has a distinct run ID and never dispatches commands. Checkpoints bind projection version, journal offset and input digest. Rebuilding a projection from identical inputs must produce identical results.

## Incident semantics

Rules are versioned and scoped to site, zone, model or asset. Resolve precedence from most specific scope; reject ambiguous overrides. Each rule defines units, threshold, sustain duration, hysteresis, clear duration, severity and missing-data behavior. Missing or stale measurements are unknown, never healthy. Deduplicate by asset, rule version and active episode. Acknowledgement is not resolution; closure requires verification and a recurrence observation window.

## Operational metrics

| Metric | Definition | Required context |
|---|---|---|
| Availability | productive-ready time / scheduled time | shift calendar, exclusions |
| Mission success | completed / terminal missions | cancelled separately |
| Throughput | accepted units / elapsed operating hours | product mix, window |
| MTTR | sum restoration durations / restored incidents | open incidents excluded and reported |
| MTBF | operating exposure / qualifying failures | configuration and failure taxonomy |
| Data freshness | now minus latest observation time | clock quality, source |

Display denominator, window, sample size and evidence status alongside each metric. Zero denominator yields unavailable. Never aggregate incompatible units or configurations silently.

## Experience contract

A persistent navigation shell links fleet, engineering, telemetry and documentation. Every screen declares data mode and separates simulation from connected operation. Asset selection, time range and incident correlation should be URL-addressable in future implementations. Tables need keyboard access, empty/error/stale states, and textual alternatives to colour. Commands remain disabled in demo; simulated actions must be explicitly labelled.

## Production acceptance gates

1. Replay: duplicate, late, malformed and missing events; deterministic projection hashes.
2. Reliability: sustained threshold, hysteresis, stale feed, recurrence and configuration change fixtures.
3. Security: scoped identities, expiring locks, idempotent dispatch, audit receipts and secret isolation.
4. Recovery: backup restore, journal replay, edge disconnection and bounded queue backpressure.
5. Engineering: signed worker receipts, artifact-byte verification and human release bound to input digest.
6. UX: keyboard navigation, mobile layout, contrast, explicit data provenance and no simulated production claims.

Pilot targets (proposed, not measured): p95 ingest-to-projection latency under 2 s at agreed load; no silent event loss; recovery-point and recovery-time objectives negotiated with the site owner. Safety functions remain on certified equipment, outside this platform.
