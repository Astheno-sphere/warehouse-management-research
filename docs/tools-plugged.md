# Tools plugged, wired, honest status

Registry: `library/tool-registry.json` (46 tools). Probe: `python -m tools_registry.probe --json`. MCP: `tool_registry`, `channel_emit_tool`. Channels: MQTT, ROS2, OPC UA, VDA5050, WMS, telemetry/Teleplot UDP, OTel.

Lightweight CI/local: `infra/tools/requirements-tools.txt`, `infra/tools/package.json`. Heavy: `infra/tools/docker-compose.tools.yml` profiles. Workflow: `.github/workflows/tools.yml` (note: GitHub App may lack workflows permission; if push rejects it, workflow file needs owner push).

| Tool | Category | Licence | Channel | Status ceiling | Blocker |
|---|---|---|---|---|---|
| OpenWMS.org | wms | Apache-2.0/GPL parts | wms+opcua | GENERATED | microservices; per-service commits/images |
| InvenTree | wms | MIT | wms-rest | GENERATED | needs DB/Redis stack |
| OpenBoxes | wms | EPL-1.0 | wms-rest | GENERATED | heavy Java stack |
| ERPNext | wms | GPL-3.0 | wms-rest | GENERATED | MariaDB/Redis/site creation |
| Odoo Community | wms | LGPL-3.0 | wms-rest | GENERATED | Postgres stack |
| Open-RMF | fleet | Apache-2.0 | ros2+vda5050 | GENERATED | ROS workspace, nightly images |
| ROS 2 Jazzy | robot | Apache-2.0 | ros2 | GENERATED | container runtime |
| Nav2 | robot | Apache-2.0 | ros2 | GENERATED | TF/scan/map fixture |
| MoveIt 2 | robot | BSD-3-Clause | ros2 | GENERATED | heavy ROS closure |
| slam_toolbox | robot | LGPL-2.1 | ros2 | GENERATED | scan/TF bag |
| FreeCAD | cad | LGPL-2.1 | cad-file | GENERATED | large AppImage/headless |
| OpenSCAD | cad | GPL | cad-file | GENERATED | container/Xvfb render |
| MuJoCo | simulation | Apache-2.0 | physics | FIRED |  |
| MuJoCo Menagerie | simulation | per-model | physics | GENERATED | model download/per-model licence |
| Gazebo Harmonic | simulation | Apache-2.0 | ros2 | GENERATED | GPU/headless server only |
| OpenCV | vision | Apache-2.0 | vision | FIRED |  |
| Dex-Net | vision | research-only | vision | UNAVAILABLE | non-commercial licence, TF1/Python3.5 era |
| Teleplot | telemetry | MIT | telemetry-udp | GENERATED | VSCode/serial local |
| Web Serial Plotter | telemetry | GPL-3.0 | telemetry-serial | GENERATED | Chromium Web Serial hardware |
| OpenAMRobot UI | telemetry | MIT | ros2 | GENERATED | young source project |
| ros-opentelemetry | telemetry | Apache-2.0 | otel | GENERATED | source-only/heavy demo |
| ArrowPoint Telemetry | telemetry | MIT? | telemetry | UNAVAILABLE | identity/domain unconfirmed |
| ECharts | dashboard | Apache-2.0 | dashboard | GENERATED | browser bundle |
| uPlot | dashboard | MIT | dashboard | GENERATED | browser bundle |
| MapLibre GL | dashboard | BSD-3-Clause | dashboard | GENERATED | browser/WebGL |
| React Flow | dashboard | MIT | dashboard | GENERATED | React app |
| Cytoscape.js | dashboard | MIT | dashboard | GENERATED | browser bundle |
| DuckDB-Wasm | data | MIT | data | GENERATED | browser Wasm |
| DuckDB | data | MIT | data | FIRED |  |
| OpenTelemetry | telemetry | Apache-2.0 | otel | FIRED |  |
| MQTT / Mosquitto | channel | EPL/EDL | mqtt | FIRED | broker via compose |
| River | ml | BSD-3-Clause | telemetry-ml | FIRED |  |
| TimescaleDB | data | Apache-2.0/TSL | data | GENERATED | Postgres stack/TSL features |
| VDA 5050 | channel | spec | vda5050-mqtt | FIRED | contract only, no vendor robot |
| OPC UA | channel | LGPL/MPL libs | opcua | FIRED | server/client local probe |
| CadQuery | cad | Apache-2.0 | cad-file | FIRED |  |
| rhino3dm | cad | MIT | cad-file | FIRED |  |
| Blender | cad | GPL-3.0 | cad-file | FIRED |  |
| build123d | cad | Apache-2.0 | cad-file | FIRED |  |
| Playwright | qa | Apache-2.0 | browser-qa | GENERATED | browser binaries |
| OR-Tools | solver | Apache-2.0 | solver | FIRED |  |
| SimPy | simulation | MIT | simulation | FIRED |  |
| Grasshopper | cad | proprietary | cad-file | GENERATED | Rhino 8 machine |
| Onshape | cad | proprietary | cad-api | GENERATED | account/API keys |
| SolidWorks | cad | proprietary | cad-file | GENERATED | Windows licence |
| Ansys | cae | proprietary | cae | GENERATED | licence seat |

FIRED means executed smoke operation in probe environment. GENERATED means adapter/compose/contract present, runtime not executed here. UNAVAILABLE: Dex-Net licence/toolchain, ArrowPoint identity. Grasshopper/Onshape/SolidWorks/Ansys remain GENERATED, no fake fired, no secrets.
