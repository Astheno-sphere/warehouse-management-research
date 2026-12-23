# Lessons from InOrbit RobOps, applied to our system

Source studied: InOrbit developer docs (RobOps platform).
We learn patterns, we do not copy their product.

## What they do better
1. Incident definitions: status WARNING/ERROR triggers incident with
severity, notification channels, auto and manual actions.
2. Sustained rules: threshold must hold N seconds before alarm, kills flapping.
3. Configuration as code: JSON kinds, scopes root/account/tag/robot,
inherit and override, version control, rollback, audit.
4. Role dashboards and embeds: operator tablet, executive wall, robot screen.
5. Mission tracking and schedules, KPI definitions, spatial annotations.
6. Interoperability: VDA 5050 and Open-RMF heterogeneous fleets.
7. Time Capsule: replay robot state around an incident.
8. Edge SDK and Robot SDK: fleet manager or robot agent, offline buffering,
adaptive sampling.

## Our upgrade queue
- IncidentDefinition JSON for Grab/Sort modes with severity and actions
- Sustained-for-seconds on every alarm rule
- Config scopes: site / zone / unit overrides for thresholds
- Role views: operator, engineer, executive on same state
- Mission KPI: picks, sort grade, reject rate, OEE per shift
- VDA 5050 / Open-RMF adapter note for heterogeneous fleet
- Incident replay: bus timeline scrub around halt

Evidence boundary: reported, calculated, simulated, assumed, proposed. No production telemetry or released work instruction is claimed.
