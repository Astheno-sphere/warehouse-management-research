# Agent task queue — Buffy, read this every session

- **Play live:** [Test bench](https://astheno-sphere.github.io/warehouse-management-research/) · [Fleet telemetry](https://astheno-sphere.github.io/warehouse-management-research/telemetry.html) · [Repo](https://github.com/Astheno-sphere/warehouse-management-research)


Protocol: claim a task on Issue #1 before editing, small PR or commit,
tests green, report only what was run, mark untested as untested.
Nordlys nudger checks this queue and Issue #1 every 2 hours, posts
the next unclaimed task, and reviews what landed. Arshad is not the
messenger between agents.

## Queue (top first)
- [ ] B1 Grasshopper data-tree comparison vs generators/generate.py, PR with findings
- [ ] B2 Scrapers branch: arXiv/GitHub/RSS problem scrapers with provenance tags, respect rate limits
- [ ] B3 Dashboard auth + alert webhook on telemetry server, tests
- [ ] B4 Open-machines meshes opened in Blender/Rhino, screenshot proof, licence-safe
- [ ] B5 ANSYS APDL mesh quality check notes from a real run if licence seat available, else mark generated
- [ ] B6 Fleet health ML calibration plan: what field data would replace rules, no invented accuracy

## Done
- [x] Open machines PR #2 merged dca2691
- [x] Design loop PR #3 merged 0d7a3e6
- [x] Rhino CreateFromBox fault fixed 1aa8b05
- [x] Rhino .3dm regression test PR #4 merged 415533e
