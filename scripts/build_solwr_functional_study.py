"""Parametric Grab/Sort functional CAD study from public features.

Evidence discipline borrowed from REA's public method: target, question,
observations, unknowns, reconstruction, verification. No REA code is used.
Geometry is an original design-around study, never OEM or patented geometry.
"""
from __future__ import annotations
import argparse, json
from pathlib import Path

def parts():
    p=[]
    def add(name, system, centre, size, evidence="assumed"):
        p.append(dict(name=name, system=system, centre=centre, size=size, evidence=evidence))
    # Grab v2 from public page imagery: tower at one end, low carrier deck,
    # mast cable-chain arch, lateral arm, rotary wrist, twin-prong interface.
    add("grab_low_plinth","grab",[0,0,.18],[2.25,.95,.30],"image-inferred")
    add("grab_tower_cabinet","grab",[-.82,0,1.35],[.55,.78,2.05],"image-visible")
    add("grab_display","grab",[-.53,0,1.92],[.04,.42,.30],"image-visible")
    add("grab_tablet_interface","grab",[-.82,.43,1.62],[.38,.04,.28],"image-visible")
    add("grab_estop_top","grab",[-.82,.24,2.43],[.11,.11,.08],"image-visible")
    add("grab_load_deck","grab",[.48,0,.36],[1.30,.90,.10],"image-visible")
    add("grab_pallet","grab",[.48,0,.48],[1.20,.80,.144],"image-visible")
    add("grab_case_stack","grab",[.48,0,.82],[1.05,.68,.55],"image-visible")
    for sy in (-1,1):
        add(f"grab_mast_rail_{sy}","grab",[-.38,sy*.28,1.35],[.14,.12,2.0],"image-visible")
        add(f"grab_cable_chain_{sy}","grab",[-.38,sy*.28,2.38],[.16,.10,.14],"image-visible")
        add(f"grab_scanner_low_{sy}","grab",[1.10,sy*.34,.24],[.06,.18,.14],"image-visible")
        add(f"grab_wheel_{sy}","grab",[-.55,sy*.50,.16],[.32,.09,.32],"assumed")
    add("grab_cable_chain_arch","grab",[-.38,0,2.45],[.16,.66,.12],"image-visible")
    add("grab_arm_carriage","grab",[-.38,0,1.72],[.24,.66,.42],"image-inferred")
    add("grab_slew_platform","grab",[-.18,0,1.72],[.42,.42,.16],"image-visible")
    add("grab_lateral_arm","grab",[.28,.58,1.78],[.22,1.05,.14],"image-visible")
    add("grab_rotary_wrist","grab",[.28,1.12,1.66],[.30,.30,.24],"image-visible")
    for dx in (-.14,.14):
        add(f"grab_twin_prong_{dx}","grab",[.28+dx,1.38,1.48],[.07,.55,.05],"image-visible")
    add("grab_case_30kg","grab",[.28,1.38,1.68],[.60,.40,.35],"reported-payload")
    add("grab_blue_edge_light","grab",[0,.49,.08],[2.1,.03,.04],"image-visible")
    add("grab_wireless_charge_receiver","grab",[-.55,0,.035],[.70,.55,.03],"reported-function")
    # Sort: infeed, 360 vision gantry, transfer, grade lanes, reject.
    ox=3.4
    add("sort_infeed","sort",[ox-1.7,0,.45],[1.4,1.0,.18])
    add("sort_pallet_in","sort",[ox-1.7,0,.62],[1.2,.8,.144],"reported-function")
    for x in (-.55,.55):
        for y in (-.85,.85):
            add(f"sort_gantry_post_{x}_{y}","sort",[ox+x,y,1.1],[.10,.10,2.2])
    add("sort_gantry_beam","sort",[ox,0,2.2],[1.3,1.9,.12])
    for i,(x,y) in enumerate([(-.45,-.65),(-.45,.65),(.45,-.65),(.45,.65)]):
        add(f"sort_vision_camera_{i}","sort",[ox+x,y,2.05],[.16,.16,.16],"reported-function")
    add("sort_transfer","sort",[ox+.15,0,.50],[1.1,1.0,.16])
    for i,y in enumerate((-0.85,0,0.85)):
        add(f"sort_lane_{i}","sort",[ox+1.65,y,.42],[1.5,.72,.14])
        add(f"sort_stack_{i}","sort",[ox+1.85,y,.68],[1.2,.62,.36])
    add("sort_reject_gate","sort",[ox+.85,-.85,.85],[.08,.72,.70])
    add("sort_control_cabinet","sort",[ox-.2,1.25,.85],[.7,.35,1.7])
    return p

def main():
    ap=argparse.ArgumentParser(); ap.add_argument("--out",default="/tmp/solwr-functional-study.step"); a=ap.parse_args()
    ps=parts(); print(json.dumps({"parts":len(ps),"grab":sum(x["system"]=="grab" for x in ps),"sort":sum(x["system"]=="sort" for x in ps)},indent=2))
    try:
        import cadquery as cq
    except ImportError:
        print("CadQuery absent: part list only"); return
    solids=[]
    for x in ps:
        solids.append(cq.Workplane("XY").box(*x["size"]).translate(x["centre"]).val())
    compound=cq.Compound.makeCompound(solids)
    cq.exporters.export(cq.Workplane(obj=compound),a.out)
    reread=cq.importers.importStep(a.out).val().Solids()
    bb=compound.BoundingBox()
    print(f"STEP {a.out}: solids={len(reread)} bbox_mm={bb.xlen*1000:.0f}x{bb.ylen*1000:.0f}x{bb.zlen*1000:.0f}")
if __name__=="__main__": main()
