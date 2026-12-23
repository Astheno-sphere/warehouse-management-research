# Traceable telemetry to SolidWorks and Ansys

This is an aerospace-shaped reliability contract for a warehouse robot. It is
not a claim of Lockheed Martin certification, ISO 14224 compliance or a live
connection to a production fleet. The implemented boundary is smaller and
testable: telemetry evidence is validated, versioned and hashed; AI/MCP may
prepare only a read-only CAD inspection or CAE input package. Mutation, solve,
release and receipt attestation deliberately remain outside the public MCP.

## Trust boundary

1. A ROS 2, MQTT or OPC UA collector emits the same canonical telemetry
   envelope. Transport-specific credentials and retry logic stay at the edge.
2. `validate_telemetry` rejects missing identity, naïve timestamps, reversed
   observation time, unknown quality or duplicate signal/sequence pairs.
3. The normalized envelope receives a canonical SHA-256 evidence digest.
4. `build_analysis_package` binds the telemetry digest, asset configuration and
   robot-spec digest to a SolidWorks or Ansys worker contract.
5. Identical evidence, spec and target produce the same job ID, so a retry does
   not create duplicate licensed work.
6. The public MCP can only emit read-only SolidWorks inspection or Ansys
   prepare-only work. It cannot accept caller-supplied identity or approval.
7. A future identity-aware approval service must promote a package for write or
   solve, and a trusted worker registry must attest returned artefacts. Until
   those exist, this repository makes no fired, verified or released claim.

## Telemetry envelope

Required envelope fields:

- schema version, event ID, occurred and observed timestamps
- asset ID/class, configuration ID, mission ID and operating mode
- source kind and source ID
- one or more measurements with signal, value, unit, quality and sequence

Values must be finite numbers; IDs and arrays are bounded; sources and quality
states use controlled vocabularies. This keeps high-rate measurements compact while preserving the configuration
baseline needed for root cause and recurrence analysis. Firmware, component,
warehouse, shift, correlation and failure-classification fields can be added
without discarding the raw envelope.

The present digest uses a documented repository-local sorted JSON encoding.
Cross-language collectors must use shared digest fixtures or a future RFC 8785
implementation before the digest is treated as interoperable attestation.

## Worker contracts

SolidWorks workers use the supported COM/IDispatch automation boundary on an
isolated Windows machine. Read jobs inspect configurations, references, custom
properties, mass properties and BOM. Approved write jobs use a working copy,
backup and rollback, then export neutral geometry and evidence.

Ansys workers prepare a parameterized case from approved geometry, material and
load manifests. An approved solver job has resource limits and returns mesh
quality, convergence and result summaries. Generated APDL or Python is still
`generated-not-executed` until a licensed worker receipt is verified.

MCP client tokens never pass to either worker. A production approval service
must derive identity from authenticated context, bind approval to immutable job
inputs and operation, enforce separation of duties, expiry and scopes, and
persist the authoritative FRACAS case. Deployments should give read,
write, prepare and solve separate scopes, validate token audience, restrict
filesystem/network access, and log correlation IDs at every hop.

## Standards and official implementation references

- IEC 60812 FMEA/FMECA: https://webstore.iec.ch/en/publication/26359
- ISO 3691-4 driverless industrial trucks: https://www.iso.org/standard/83545.html
- ISO 14224 reliability data model: https://www.iso.org/standard/64076.html
  Used as vocabulary inspiration only; its petroleum/process scope does not
  make this warehouse implementation compliant.
- NASA closed-loop PRACAS lesson: https://llis.nasa.gov/lesson/738
- ROS 2 quality of service: https://github.com/ros2/ros2_documentation/blob/rolling/source/ROS-Framework/interfaces/topics/About-Quality-of-Service-Settings.rst
- OPC UA PubSub: https://reference.opcfoundation.org/specs/OPC-10000-14/full
- MQTT 5: https://docs.oasis-open.org/mqtt/mqtt/v5.0/mqtt-v5.0.html
- OpenTelemetry semantic conventions: https://opentelemetry.io/docs/concepts/semantic-conventions/
- SolidWorks API: https://help.solidworks.com/2026/english/api/sldworksapiprogguide/Welcome.htm
- Ansys Workbench scripting: https://ansyshelp.ansys.com/public/Views/Secured/corp/v271/en/wb2_js/wb2js_scripting.html
- MCP security practices: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices

## Next production slices

- Add explicit migrations and FRACAS/audit projections around the implemented
  event-ID idempotency, WAL storage and tamper-evident record chain. Keep the
  current permissive event store for legacy examples.
- Sign and anchor periodic chain-head checkpoints outside SQLite. The verifier
  re-hashes stored payloads and detects local alteration, but an administrator
  could otherwise rewrite and re-hash the complete database.
- Add ROS 2/MQTT/OPC UA adapters with bounded queues and offline replay.
- Add OpenTelemetry spans for missions, pick cycles, CAD export and solver runs;
  keep asset IDs out of metric labels.
- Implement an authenticated approval service and trusted worker-key registry,
  then mock workers. Receipt verification must fetch and hash actual artefact
  bytes, enforce the expected-artefact set and distinguish prepared, executed,
  verified and released states before any real licensed worker is connected.

Evidence boundary: reported, calculated, simulated, assumed, proposed. No production telemetry or released work instruction is claimed.
