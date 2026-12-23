# Production architecture
Play live: https://astheno-sphere.github.io/warehouse-management-research/ and /telemetry.html

Layers: Sense (ROS2/MQTT/OPC UA collectors, Teleplot bench pattern)
-> Ingest (validated envelope, SHA-256 digest, auth token, webhook)
-> Aggregate (SQLite store, severity Pareto, IVHM health/RUL)
-> Diagnose (FRACAS states, theory: FMEA, poka-yoke, tribology,
stiffness, fatigue, reliability, takt, TOC, OEE, ISO 3691-4)
-> Propose (LLM brief, MCP prepare-only, design loop, Pareto)
-> Verify (14-check gate, mass verification, FEA/test receipt)
-> Release (human ECN approval, serial rollout, monitoring)

CAD adapters: CadQuery STEP and Rhino .3dm fired; Grasshopper data
tree + GhPython, SolidWorks VBA, Ansys APDL, Onshape FeatureScript
generated for licence seats. Dynamics: rAF trace scroll, eased
gauges, duty-cycle generator, reduced-motion support.
Solwr parameters: library/solwr.json, Grab patented studied never
copied, Sort 300/600 pallets per hour.

Evidence boundary: reported, calculated, simulated, assumed, proposed. No production telemetry or released work instruction is claimed.
