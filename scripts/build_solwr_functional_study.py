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
    # Grab: mobile base, load carrier, mast, slim two-side arm, safety.
    add("grab_base","grab",[0,0,.27],[1.55,.95,.45])
    add("grab_load_carrier","grab",[.12,0,.55],[1.2,.8,.08],"reported-function")
    for i,(x,y) in enumerate([(-.42,-.32),(-.42,.32),(.66,-.32),(.66,.32)]):
        add(f"grab_pallet_foot_{i}","grab",[x,y,.63],[.12,.12,.08])
    add("grab_pallet_deck","grab",[.12,0,.70],[1.2,.8,.05])
    for s in (-1,1):
        add(f"grab_mast_{s}","grab",[-.62,s*.30,1.38],[.18,.12,1.85])
        add(f"grab_estop_{s}","grab",[.72,s*.50,.62],[.08,.05,.08],"reported")
        add(f"grab_scanner_{s}","grab",[.80,s*.34,.28],[.06,.18,.14],"reported-function")
        add(f"grab_wheel_{s}","grab",[0,s*.50,.16],[.32,.09,.32])
    add("grab_carriage","grab",[-.45,0,1.55],[.16,.66,.48])
    add("grab_slim_arm","grab",[-.02,0,1.62],[.75,.22,.12],"reported-constraint")
    add("grab_fork","grab",[.42,0,1.38],[.62,.34,.04])
    for s in (-1,1):
        add(f"grab_clamp_{s}","grab",[.42,s*.23,1.58],[.55,.05,.34])
    add("grab_case_30kg","grab",[.42,0,1.58],[.60,.40,.35],"reported-payload")
    add("grab_wireless_charge_receiver","grab",[0,0,.035],[.70,.55,.03],"reported-function")
    add("grab_status_tower","grab",[-.68,-.38,2.48],[.06,.06,.34])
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
