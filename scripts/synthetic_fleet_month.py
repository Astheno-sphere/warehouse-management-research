"""Synthetic fleet month: prove feedback loop end to end.
Seeded, labelled synthetic. Not field data, not Solwr data."""
import json, random, sys
sys.path.insert(0, ".")
from warehouse_mcp.feedback import aggregate, ecn_draft
rng = random.Random(42)
# rates per robot-month, design-study assumptions stated plainly
RATES = {"case_drop":2.1,"case_crush":0.7,"vacuum_loss":1.4,"mast_flex":0.4,
"lift_stall":0.3,"wheel_slip":0.9,"battery_short":0.5,"scanner_false_stop":3.2,
"tip_near_miss":0.05,"throughput_miss":1.8}
SEV = {"case_drop":5,"case_crush":4,"vacuum_loss":3,"mast_flex":3,"lift_stall":4,
"wheel_slip":2,"battery_short":3,"scanner_false_stop":2,"tip_near_miss":5,"throughput_miss":3}
events=[]
for robot in range(1,21):
    for mode,rate in RATES.items():
        n=sum(1 for _ in range(30) if rng.random() < rate/30)
        for _ in range(n):
            events.append({"failure_mode":mode,"severity":SEV[mode],
              "asset_id":f"CP-{robot:03d}","spec_version":"case-picker-30kg-v2",
              "synthetic":True})
agg=aggregate(events)
out={"label":"SYNTHETIC fleet month, 20 robots, seeded 42, assumed rates in script",
     "events":len(events),"aggregate":agg}
print(json.dumps(out,indent=2))
open("examples/case-picker-30kg/fleet-month-synthetic.json","w").write(json.dumps(out,indent=2))
open("examples/case-picker-30kg/fleet-month-ecn-draft.md","w").write(
  "# Synthetic fleet month ECN draft\n\nSYNTHETIC DATA. Proof of loop, not field evidence.\n\n"
  + ecn_draft(events,"case-picker-30kg-v2")+"\n")
