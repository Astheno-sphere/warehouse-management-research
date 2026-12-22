# CAD / CAE adapters — what each tool really allows

| Tool | Automation surface | This repo | Needs to fire live |
|---|---|---|---|
| Rhino | `rhino3dm` headless authoring; live Rhino 8 via MCP bridge plugin | generator writes `.3dm` with named objects, `WH_<subsystem>` layers, user strings, metres; re-reads count, names, layers and units | nothing for headless; bridge machine for live Grasshopper |
| CadQuery | Python parametric CAD on OCCT, STEP export | named assembly, one solid per part, STEP re-read count/bbox/volume | `pip install cadquery`; fired 2026-12-21, 36/36 solids |
| Grasshopper | data trees: branch path `{a;b}` + item index; Python/C# components | data-tree JSON (`grasshopper-datatree/1.0`, branch metadata, 36 items) + `gh_component.py` (layers, names, user strings). Comparison in `docs/grasshopper-datatree.md` | Rhino 8 + Grasshopper on a real machine; component generated and syntax-checked only |
| Blender | headless Python (`blender -b -P script.py`) | build + render script generated from spec | Blender binary (free) |
| Onshape | REST API (OAuth / API keys) orchestrates; FeatureScript defines native parametric features; Onshape Labs FeatureScript MCP exists in early access | FeatureScript generator + REST client reading keys from env, never from repo | Onshape account + API keys |
| SolidWorks | Windows COM API, VBA macros | full part-list VBA macro (`build_base.bas`, legacy file name): one named feature per box or cylinder via `AddBox`/`AddCylinder`, mapping and units in the header | Windows + SolidWorks licence; generated, not fired, check body positions on first run |
| Ansys | APDL command files; PyAnsys / PyMechanical Python | APDL for all 36 parts: boxes `BLOCK`, cylinders `CYL4` (axle cylinders on a local coordinate system), payload force, fixed floor, static solve and stress/displacement plots | Ansys licence; generated, not solved, check glue/contact and axle orientation on first run |

Design consequence: the MCP never pretends one interface fits all. It emits
the native artefact each tool actually consumes, from one spec, and the gate
report separates fired from generated. Rhino is fired headless here; Grasshopper,
SolidWorks and Ansys remain generated until their real machine or licence seat
runs them. Live HTTP API checks live in `tests/test_telemetry_api.py`.

Sources for the Onshape/Ansys/SolidWorks surfaces are in
`library/SOURCES.md`.

STEP is the interchange that closes the SolidWorks/Onshape loop without a licence seat: the same gated spec produces a STEP any CAD seat can open, while the VBA/FeatureScript generators remain for native parametric rebuilds.
