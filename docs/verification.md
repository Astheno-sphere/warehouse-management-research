# Solwr study verification log

**Team station** · [Grab + Sort](team.html?v=50) pairs two CAD views with one deterministic shift and a fault-free reference. Six synthetic signals drive holds. The 5-point slope is for screening. Three 12-reading bench cycles and a 30-second observation distinguish failed checks from recurrence. Export before resetting. The PLC logic is illustrative. This run is separate from the browser incident ledger. Run node tests/team.cjs.

**29 December · Uploaded geometry** — [Grab](machine.html?v=48) and [Sort](machine.html?v=48&model=sort). Run python tests/cad46.py to reconstruct and verify the lossless gzip/base64 chunks. The STL files are unitless. DXF front and top spans support a millimetre interpretation. Sort mesh height is 5280.076 versus drawing 5282.5 mm. Surface findings reference mesh SHA-256 and model coordinates, not named component IDs. Incident joins use simulated asset IDs and browser storage. No CAD kinematics, manufacturer approval or calibrated prediction is implied.

Last checked 25 December 2026. Independent simulation. No manufacturer telemetry or equipment connection. Retain this file as the handoff between sessions. Record the date, test environment, failures, and open items whenever a status changes.

**Telemetry 44** · Time since last channel reading, recent gaps and freeze state are separate from signal alarms. GitHub Pages does not poll for a local fleet API. Fleet settings exports include dispatch priority and new job deadline. Closed holds and cumulative simulated discharge are per picker. These are not hardware MTTR or battery state-of-health measurements.

**Fleet operations 43** · Fleet → Dispatch and service supports three picker priorities, per-job timing targets, charging, kit reservations, maintenance orders and run-local action history. A job keeps its original target. Off-shift and held units defer service. The guided demo now synchronizes the three pickers and Sort with the vacuum trace. Run node tests/operations.cjs. No device connection, authenticated audit, true battery ageing model or real inventory integration.

**Saved replay** · In Reliability select an incident with a stored vacuum trace. Scrub or play the recorded samples. The plot leaves gaps over missing seconds and matches available dispatch events by simulation time. Records without a trace have no playback controls.

**P0 replay** · Open [Guided demo](replay.html). Follow the nine stages, record a simulated note and inspect the three paired cycles. Repeat with a returning leak and failed bench cycle. Default mission M1 goes to CP-014 at 9 s and arrives at 29 s. The replay deliberately schedules the first pallet near the trip. All records are synthetic. JSON export includes the frames, intervention, model inputs, simulated dispatch events, bench traces, criteria and decision. No persistent incident is altered. Run node tests/replay.cjs for twelve configurations.

**Release 38** · Incident review displays nine evidence checks and exports them with the record. A paired hold screen checks recording span, largest gap, sample count, least-squares loss and all post-test samples against the floor. Synthetic examples cannot be attached. A recovered three-sample dip must trigger review. Limits are illustrative. Pending signed interventions, calibrated criteria and repeated matched tests.

**Reliability release 36** · Nine Node test files, repeat lifecycle and 22 Python tests passed. A separate mock browser run attached two CSV blobs to a simulated hold, checked a −3 kPa/s change and a 64-character SHA-256 digest. Input hours are session-only. Source identity remains unverified.

**Floor release 35** · Moved the trial below fleet positions. Check the stock denominator against capacity and use Compare vacuum while a hold is open. At 2 kPa/s the baseline trips at 14 s. At 18 °C air, 0 °C surface, 80% RH and 28 kg the hypothetical model trips at 8 s. Neither preview writes to the ledger. All staged Node suites, recurrence replay and 22 Python tests passed locally. Narrow-screen zoom needs device verification.

## Nine-step demonstration

| Step | Evidence checked | Remaining |
|---|---|---|
| 1. Vacuum degradation | Simulated loss at 1, 2 and 5 kPa/s | Sensor calibration and physical traces |
| 2. Detection | Three consecutive low samples trigger a simulated hold | Estimate false alarms and missed faults |
| 3. Conditions | Recorded air and surface temperature, RH, payload and calculated dew point. Sensitivities are hypothetical | Fit associations against measured data |
| 4. Dispatch | Mission-linked queue, assignment and delivery events. Mid-pick retention and completion by original picker tested | Route planning, transfer permissions and physical interlocks |
| 5. Evidence | Browser ledger and incident JSON include fleet snapshot and trial trace. Operator-linked CSV summaries retain sample counts, deltas and SHA-256 fingerprints | Durable authenticated shared event store |
| 6. Repair | Mock DOM test checks blocked restart, note and matching mechanical gate | Identity, sign-off and equipment-specific acceptance checks |
| 7. Revisions | Counts by mode and seal plus vacuum stops per 1,000 manually entered simulated hours | Serial history, revision exposure hours and comparable cohorts |
| 8. Follow-up | Stable recovery and recurring leak branches exercised. Paired CSV net decay calculation tested with synthetic inputs | Validate with matched real traces. Verify sensor identity and matched test conditions |
| 9. Recurrence | Same-unit recurrence and cross-unit grouping tested | Longitudinal fleet rates, confidence intervals and alerting |

## Reproduce locally

From the repository root, run these checks before promoting a change.

```sh
for suite in evidence flow inspection lifecycle pick-cycle reliability study; do
  node "tests/$suite.cjs" || exit 1
done
REPEAT_TEST=1 node tests/lifecycle.cjs
python3 -m unittest discover -s tests
```

Local staged subset passed all seven Node suites, the additional recurring leak branch and 22 Python checks. The lifecycle harness executes the page scripts with mock browser objects. Full repository CI, field data and physical safety checks remain unverified.

## Next session

1. Read this page and issue #1, then compare current main with the last verified release. Do not infer a live deployment from a merge.
2. Start with the [trial](https://astheno-sphere.github.io/warehouse-management-research/god-panel.html#trial). Keep prior holds intact. Check controls, fleet state, repair evidence, [Reliability](https://astheno-sphere.github.io/warehouse-management-research/god-panel.html#reliability) and saved exports. See the [archive procedure](study-archive.md).
3. Verify exposure from machine counters and source identity from signed trace metadata. Test attachment and zoom on physical phones. Follow with read-only robot/WMS adapters, access control, audited storage, synchronized measured signals, routing, CAD worker validation and visual checks on narrow screens.
4. Record exactly which tests ran. Keep simulated results, imported measurements and verified equipment behavior separate.

