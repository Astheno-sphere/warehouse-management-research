"""CAD mass verification vs design-loop lightweighting target.
Block-model volumes x stated densities. Estimate, not weighed hardware."""
import json, sys
sys.path.insert(0,".")
from generators.generate import parts as parts_for_spec
from warehouse_mcp.spec import RobotSpec
DENSITY={"base":2700,"mast":7850,"gripper":2700,"case":300,"sensing":1200,"drive":4500}
def mass(spec):
    rows=[]; total=0
    for part in parts_for_spec(spec):
        sx,sy,sz=part["size"]; vol=sx*sy*sz
        if part.get("kind")=="cylinder": vol*=0.785
        kg=vol*DENSITY.get(part["subsystem"],2700)
        # hollow structure factor: block model overstates solid volume
        kg*=0.18
        total+=kg; rows.append({"part":part["name"],"subsystem":part["subsystem"],"kg_est":round(kg,2)})
    return {"spec":spec.name,"mass_target_kg":spec.mass_kg,"cad_mass_est_kg":round(total,1),
      "assumptions":"block volumes x density x 0.18 hollow factor, stated estimate",
      "verdict":"within 25% band" if abs(total-spec.mass_kg)/spec.mass_kg<0.25 else "outside 25% band, investigate",
      "parts":rows}
if __name__=="__main__":
    for path in sys.argv[1:] or ["examples/case-picker-30kg/spec.json",
      "examples/case-picker-30kg/improved-balanced/spec.improved.json"]:
        print(json.dumps(mass(RobotSpec.from_json(open(path).read())),indent=1)[:700])
