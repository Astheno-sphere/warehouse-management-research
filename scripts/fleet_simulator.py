"""Stream synthetic telemetry into the ingestion API.
Labelled synthetic. Usage: fleet_simulator.py [url] [robots] [days]"""
import json, os, random, sys, urllib.request
url = sys.argv[1] if len(sys.argv)>1 else "http://127.0.0.1:8765/events"
robots = int(sys.argv[2]) if len(sys.argv)>2 else 20
days = int(sys.argv[3]) if len(sys.argv)>3 else 30
rng = random.Random(7)
RATES = {"case_drop":2.1,"case_crush":0.7,"vacuum_loss":1.4,"mast_flex":0.4,
"lift_stall":0.3,"wheel_slip":0.9,"battery_short":0.5,"scanner_false_stop":3.2,
"tip_near_miss":0.05,"throughput_miss":1.8}
SEV = {"case_drop":5,"case_crush":4,"vacuum_loss":3,"mast_flex":3,"lift_stall":4,
"wheel_slip":2,"battery_short":3,"scanner_false_stop":2,"tip_near_miss":5,"throughput_miss":3}
sent=0
for day in range(days):
    batch=[]
    for robot in range(1,robots+1):
        for mode,rate in RATES.items():
            if rng.random() < rate/30:
                batch.append({"failure_mode":mode,"severity":SEV[mode],
                  "asset_id":f"CP-{robot:03d}","spec_version":"case-picker-30kg-v2",
                  "day":day,"synthetic":True})
    headers={"Content-Type":"application/json"}
    token=os.environ.get("TELEMETRY_TOKEN")
    if token: headers["X-Telemetry-Token"]=token
    req=urllib.request.Request(url,data=json.dumps(batch).encode(),headers=headers)
    with urllib.request.urlopen(req) as r: sent+=json.load(r)["stored"]
print(f"streamed {sent} synthetic events, {robots} robots x {days} days -> {url}")
