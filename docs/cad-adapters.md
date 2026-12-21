# CAD / CAE adapters — what each tool really allows

| Tool | Automation surface | This repo | Needs to fire live |
|---|---|---|---|
| Rhino | `rhino3dm` headless authoring; live Rhino 8 via MCP bridge plugin | generator writes `.3dm`, re-reads object count | nothing for headless; bridge machine for live Grasshopper |
| CadQuery | Python parametric CAD on OCCT, STEP export | named assembly, one solid per part, STEP re-read count/bbox/volume | `pip install cadquery`; fired 2026-12-21, 36/36 solids |
| Grasshopper | data trees: branch path `{a;b}` + item index; Python/C# components | spec exported as data-tree JSON (one branch per subsystem) + component script | Rhino 8 + Grasshopper on a real machine |
| Blender | headless Python (`blender -b -P script.py`) | build + render script generated from spec | Blender binary (free) |
| Onshape | REST API (OAuth / API keys) orchestrates; FeatureScript defines native parametric features; Onshape Labs FeatureScript MCP exists in early access | FeatureScript generator + REST client reading keys from env, never from repo | Onshape account + API keys |
| SolidWorks | Windows COM API, VBA macros | VBA macro generator from spec | Windows + SolidWorks licence |
| Ansys | APDL command files; PyAnsys / PyMechanical Python | APDL + PyAnsys generator (static structural, payload load case) | Ansys licence |

Design consequence: the MCP never pretends one interface fits all. It emits
the native artefact each tool actually consumes, from one spec, and the gate
report separates fired from generated.

Sources for the Onshape/Ansys/SolidWorks surfaces are in
`library/SOURCES.md`.

STEP is the interchange that closes the SolidWorks/Onshape loop without a licence seat: the same gated spec produces a STEP any CAD seat can open, while the VBA/FeatureScript generators remain for native parametric rebuilds.
