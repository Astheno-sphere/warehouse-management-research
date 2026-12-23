# Grasshopper data tree — comparison and upgrade (B1)

Status: the Grasshopper export is **generated**, not fired. This machine has no
Rhino 8 + Grasshopper seat, so the component script was syntax-checked and its
contents matched to the part list, not run inside Grasshopper.

## What the old export did

`generators/generate.py` already exported a valid Grasshopper-shaped tree:

- six branches, keyed by subsystem index `{0}` base, `{1}` mast, `{2}` gripper,
  `{3}` case, `{4}` sensing, `{5}` drive;
- 36 items total, one part dictionary per item with `name`, `subsystem`, `kind`,
  centre and size in metres;
- one file only: `datatree.json`.

`docs/cad-adapters.md` promised a "data-tree JSON + component script", but no
component script existed. The export also had no branch metadata, no item
paths, and no layer/name mapping for Rhino objects.

## What the upgraded export does

`generate_cad(target="grasshopper")` and `generate_all` now write two files:

1. `datatree.json` — `format: "grasshopper-datatree/1.0"`, `units: "m"`, the
   original `tree` (unchanged keys and items, so old consumers still work),
   plus a `branches` list with path, subsystem, count and item paths.
2. `gh_component.py` — GhPython component script embedding the same payload.
   It creates one named object per part on a `WH_<subsystem>` layer with a
   subsystem colour, adds `subsystem` and `branch` user strings, and rotates
   wheels and casters so their axle is across the base. Boxes use
   `Rhino.Geometry.Brep.CreateFromBox`, cylinders use
   `Cylinder.ToBrep(True, True)`.

Branch counts on the case-picker example: base 4, mast 6, gripper 11, case 1,
sensing 6, drive 8 = 36 parts.

## Findings and decisions

- The existing tree layout is correct and kept, so this is an extension, not a
  different tree. No duplicate exporter was added.
- The real gap was the missing component script and lost identity (names,
  layers, user strings). Both are now generated from the same part list.
- `EXT["grasshopper"]` stays `datatree.json`; the component is an extra file
  (`gh_component.py`), created by `grasshopper_bundle`.

## Checks run

- `python3 -m unittest discover -s tests` on this branch.
- JSON branch set, branch counts, item paths and part names checked.
- `compile(script, "gh_component.py", "exec")` passes in Python 3.
- Not tested: opening `gh_component.py` in Rhino 8 + GhPython, Grasshopper
  graft/flatten wiring, layer display and the wheel rotation in Rhino.

Evidence boundary: reported, calculated, simulated, assumed, proposed. No production telemetry or released work instruction is claimed.
