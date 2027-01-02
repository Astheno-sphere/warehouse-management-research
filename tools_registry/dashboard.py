"""Run python -m tools_registry.dashboard to refresh public diagnostic evidence."""
import json
from .registry import ROOT, probe_all
from .channels import emit, CHANNELS

def build():
    report = probe_all()
    checks = {}
    for t in report['tools']:
        if t['status'] == 'FIRED':
            checks[t['id']] = {'contract':'Payload test only','cli':'Executable detected'}.get(t['probe_kind'], t['evidence'].split('=/',1)[0])
    event = dict(unit_id='SR-001', kind='hold', value=74, ts=15, payload={'order_id':'WO-001'})
    return dict(checks=checks, examples={ch:emit(ch,event) for ch in CHANNELS})

if __name__ == '__main__':
    (ROOT/'docs'/'checks60.json').write_text(json.dumps(build(),indent=2)+'\n')
