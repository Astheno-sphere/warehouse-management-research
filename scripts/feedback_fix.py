"""ECN top mode -> gated fix proposal. AI proposes, gate disposes.
Usage: feedback_fix.py [db] [spec] [out.md]"""
import json, sys
sys.path.insert(0,".")
from warehouse_mcp.event_store import EventStore
from warehouse_mcp.feedback import aggregate
from warehouse_mcp.solvers import suggest_improvements
from warehouse_mcp.spec import RobotSpec, gate
db = sys.argv[1] if len(sys.argv)>1 else "/tmp/events.db"
spec_path = sys.argv[2] if len(sys.argv)>2 else "examples/case-picker-30kg/spec.json"
out = sys.argv[3] if len(sys.argv)>3 else "examples/case-picker-30kg/feedback-fix-proposal.md"
agg = aggregate(EventStore(db).all())
top = agg["pareto"][0]
spec = RobotSpec.from_json(open(spec_path).read())
sug = suggest_improvements(spec, "safety")
relevant = [s for s in sug["suggestions"] if s["change"].split(" ")[0] in top["levers"]]
lines = [f"# Feedback fix proposal: {top['mode']}", "",
 f"Evidence: {top['events']} events, {round(top['cumulative_share']*100)}% cumulative severity share, subsystem {top['subsystem']}.",
 f"Theory: {', '.join(top['theory'])}. Gate before: {'PASS' if gate(spec)['pass'] else 'FAIL'}.", "",
 "## Gated lever moves on the named levers"]
for s in relevant[:5]:
    lines.append(f"- {s['change']}, gate after {'PASS' if s['gate_pass_after'] else 'FAIL'}, clamp SF gain {s['gain']['clamp_hold_sf']}, theory {', '.join(s['theory'])}")
if not relevant:
    lines.append("- No single-lever safety move passed the gate; escalate to design loop search.")
lines += ["", "Status: PROPOSAL. Human engineering approval, FEA/test-rig validation,",
 "then CAD regeneration (STEP/Rhino/SolidWorks/ANSYS) and serial rollout."]
open(out,"w").write("\n".join(lines)+"\n")
print("\n".join(lines))
