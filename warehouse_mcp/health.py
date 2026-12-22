"""Fleet health: Lockheed IVHM pattern at warehouse scale.
Per-asset health score, anomaly flag, RUL proxy. Rules, not ML claims."""
from collections import Counter, defaultdict
def fleet_health(events):
    by=defaultdict(list)
    for e in events: by[e.get("asset_id","unknown")].append(e)
    fleet=[]
    for asset, evs in sorted(by.items()):
        sev=sum(e.get("severity",3) for e in evs)
        modes=Counter(e["failure_mode"] for e in evs)
        score=max(0,round(100-sev*0.8))
        rul=max(0, 90-sev)  # days proxy until service, stated assumption
        fleet.append({"asset_id":asset,"events":len(evs),"severity_sum":sev,
          "health_score":score,"rul_days_proxy":rul,
          "top_mode":modes.most_common(1)[0][0] if modes else None,
          "status":"CRITICAL" if score<50 else "WATCH" if score<75 else "HEALTHY"})
    return sorted(fleet,key=lambda x:x["health_score"])
def alerts(events):
    out=[]
    for f in fleet_health(events):
        if f["status"]!="HEALTHY":
            out.append({"asset_id":f["asset_id"],"status":f["status"],
              "health_score":f["health_score"],"rul_days_proxy":f["rul_days_proxy"],
              "action":f"inspect {f['top_mode']} subsystem, schedule service within {f['rul_days_proxy']}d proxy"})
    return out
