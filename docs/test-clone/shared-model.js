(function(){
const KEY='robops-operational-model-v1';
const seed={version:1,selected:{robot:'CP-007',mission:'M-1042',incident:'INC-007',window:'last 60 min'},cursor:8,scenario:'frozen-condensation',design:{clampN:1200,friction:.15,payloadKg:24},units:[{id:'CP-007',type:'Grab',state:'halted',health:41,battery:68,mission:'M-1042',revision:'G2'},{id:'CP-008',type:'Grab',state:'running',health:86,battery:74,mission:'M-1043',revision:'G3'},{id:'SR-001',type:'Sort',state:'watch',health:72,battery:91,mission:'P-221',revision:'S2'}],missions:[{id:'M-1042',unit:'CP-007',state:'blocked',etaMin:18},{id:'M-1043',unit:'CP-008',state:'running',etaMin:9},{id:'P-221',unit:'SR-001',state:'queued',etaMin:6}],incidents:[{id:'INC-007',unit:'CP-007',mode:'grip slip',severity:'high',owner:'unassigned',confidence:82,recurrence:3}],events:[{t:'-12m',text:'Vacuum decay rises'},{t:'-8m',text:'Grip SF crosses 1.50'},{t:'-5m',text:'CP-007 halted'},{t:'0m',text:'ECN draft opened'}]};
let model;try{model=JSON.parse(localStorage.getItem(KEY))||seed}catch(e){model=seed}
const save=()=>localStorage.setItem(KEY,JSON.stringify(model));
const gate=()=>{const sf=(model.design.clampN*model.design.friction)/(model.design.payloadKg*9.81);return{sf,pass:sf>=1.5,eligible:sf>=1.5}};
const render=()=>{
 const g=gate();const avail=model.units.filter(u=>u.state==='running').length;
 document.querySelectorAll('[data-model-out]').forEach(el=>{el.innerHTML=`<div class="clone-grid">
 <div class="clone-card"><b>Shared selection</b><p>${model.selected.robot} · ${model.selected.mission} · ${model.selected.incident} · ${model.selected.window}</p></div>
 <div class="clone-card"><b>Design → fleet</b><p>Clamp ${model.design.clampN} N · friction ${model.design.friction} · payload ${model.design.payloadKg} kg</p><p class="${g.pass?'clone-status':'clone-fault'}">Grip SF ${g.sf.toFixed(2)} · gate ${g.pass?'PASS':'FAIL'} · mission ${g.eligible?'eligible':'blocked'}</p></div>
 <div class="clone-card"><b>Fleet availability</b><p>${avail}/${model.units.length} running · scenario ${model.scenario}</p><p>${model.units.map(u=>`${u.id} ${u.state} health ${u.health} rev ${u.revision}`).join('<br>')}</p></div>
 <div class="clone-card"><b>Incident replay</b><p>Cursor ${model.cursor}/27 · ${model.events.map(e=>e.t+' '+e.text).join('<br>')}</p></div>
 <div class="clone-card"><b>Repair effectiveness</b><p>Recurrence ${model.incidents[0].recurrence} · confidence ${model.incidents[0].confidence}% · owner ${model.incidents[0].owner}</p><p>Verify after ECN revision before release.</p></div>
 </div>`});
};
const s=document.createElement('section');s.className='clone-section';s.id='shared-model';
s.innerHTML=`<h2>One shared operational data model</h2><p>Clone-one wiring: scenario, design parameters, gate, mission eligibility, fleet availability, incident replay and repair effectiveness read the same state.</p>
<div class="clone-grid">
<label class="clone-card"><b>Scenario</b><select id="sm-scenario">${['frozen-condensation','suction-loss','sort-reject-cascade','charging-contention','aisle-obstruction','sensor-disagreement','wms-loss','peak-degraded'].map(x=>`<option ${x===model.scenario?'selected':''}>${x}</option>`).join('')}</select></label>
<label class="clone-card"><b>Clamp force N</b><input id="sm-clamp" type="range" min="600" max="2200" step="50" value="${model.design.clampN}"><output>${model.design.clampN}</output></label>
<label class="clone-card"><b>Friction</b><input id="sm-friction" type="range" min=".05" max=".8" step=".01" value="${model.design.friction}"><output>${model.design.friction}</output></label>
<label class="clone-card"><b>Replay cursor</b><input id="sm-cursor" type="range" min="1" max="27" value="${model.cursor}"><output>${model.cursor}/27</output></label>
</div><div data-model-out aria-live="polite"></div>`;
const f=document.querySelector('footer');f?f.parentNode.insertBefore(s,f):document.body.appendChild(s);
s.querySelector('#sm-scenario').addEventListener('change',e=>{model.scenario=e.target.value;model.events.push({t:'now',text:'Scenario '+model.scenario});save();render()});
s.querySelector('#sm-clamp').addEventListener('input',e=>{model.design.clampN=+e.target.value;e.target.nextElementSibling.textContent=e.target.value;save();render()});
s.querySelector('#sm-friction').addEventListener('input',e=>{model.design.friction=+e.target.value;e.target.nextElementSibling.textContent=e.target.value;save();render()});
s.querySelector('#sm-cursor').addEventListener('input',e=>{model.cursor=+e.target.value;e.target.nextElementSibling.textContent=e.target.value+'/27';save();render()});
save();render();
})();
