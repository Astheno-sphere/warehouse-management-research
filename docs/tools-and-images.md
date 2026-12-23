# Tools and images pull

Arshad direction 2026-12-21: pull tools for images, WMS, robots and
systems to build robot modelling, closer to Solwr.

## What landed
- `library/tools.json`: 21 tools in 6 categories (WMS, fleet,
  robot software, modelling, simulation, vision), each with repo,
  licence, what it does, and the Solwr story it connects to.
- `library/images.json`: 8 Wikimedia Commons images, licence and
  author recorded per image, story mapping per image.
- `scripts/fetch_images.py`: downloads the images to
  `library/assets/images/` (gitignored binaries, manifest in git).
  Fired 2026-12-21: 8/8 downloaded, sizes and sha256 printed.

## Reading the stack as one system
WMS (OpenWMS/InvenTree/OpenBoxes/ERPNext/Odoo) decides what moves.
Fleet layer (Open-RMF) decides who moves it when vendors mix.
Robot software (ROS 2, Nav2, MoveIt 2, slam_toolbox) moves the
machine. Modelling (CadQuery, build123d, FreeCAD, rhino3dm, Blender)
builds the machine in code. Simulation (MuJoCo, Gazebo) breaks it
safely. Vision (OpenCV, Dex-Net) sees the case.

Our MCP sits across modelling and the gate: one spec, engineering
checks, then Rhino/Blender/Grasshopper/Onshape/SolidWorks/Ansys
outputs. CadQuery/build123d are the next modelling adapters to wire,
because STEP export from the same spec closes the SolidWorks loop
without a Windows seat.

## Licence honesty
Copyleft entries (ERPNext GPL-3.0, Odoo LGPL-3.0, OpenSCAD GPL-2.0,
Blender GPL-3.0) are study/integration references, not code to vendor
into a product without obligations. Images are CC BY / CC BY-SA with
attribution as recorded in the manifest; the WITRON Parkstein image
is company context only and does not show Grab.

Evidence boundary: reported, calculated, simulated, assumed, proposed. No production telemetry or released work instruction is claimed.
