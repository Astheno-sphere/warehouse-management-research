(()=>{
const q=id=>document.getElementById(id),clips=inspectionData.clips;
let i=7,timer,rows=clips['incident-lifecycle'];
function stop(){clearInterval(timer);timer=null;q('run').textContent='Play'}
function show(n){
 i=Math.max(0,Math.min(n,rows.length-1));
 const e=rows[i],p=e.payload||{},prev=rows.slice(0,i+1),last=type=>prev.filter(r=>r.event_type===type).at(-1)?.payload;
 const gate={...(last('gate.evaluated')||last('screen.calculated'))};
 if(gate?.inputs && gate.sf==null){
   const a=gate.inputs, sf=2*a.friction_coeff*a.clamp_force_n/(a.payload_kg*a.g);
   gate.sf=sf.toFixed(2);gate.pass=sf>=gate.pass_limit;
 }
 q('stage').textContent=(p.to||p.failure_mode||e.event_type).replace(/[_.]/g,' ');
 q('meta').textContent=[e.asset?.id,e.context?.mission_id,e.context?.order_id,e.occurred_at.slice(11,19)+' UTC',e.evidence_status].filter(Boolean).join(' · ');
 q('step').textContent=(i+1)+' / '+rows.length;
 q('back').disabled=!i;q('next').disabled=i===rows.length-1;
 q('finding').textContent=[p.summary||p.action||p.text||p.closure_note||p.note||e.event_type.replace(/[_.]/g,' '),gate?.sf!=null?'Grip SF '+gate.sf+' · '+(gate.pass?'PASS':'FAIL'):'',p.if_state?'From '+p.if_state+' to '+p.to:''].filter(Boolean).join(' · ');
 q('event').textContent=JSON.stringify(e,null,2);
 q('ticks').replaceChildren(...rows.map((r,j)=>{
   const b=document.createElement('button');b.title=(j+1)+' '+r.event_type;b.setAttribute('aria-label',b.title);
   b.className=j===i?'current':r.payload?.pass===false?'failed':j<i?'past':'';
   b.style.height=(j===i?44:r.event_type.includes('transition')?32:20)+'px';b.onclick=()=>{stop();show(j)};return b;
 }));
 const route=q('route');route.replaceChildren();
 if(rows===clips['map-traffic']){
   const map=document.createElement('canvas');map.width=800;map.height=400;map.style.width='100%';const c=map.getContext('2d');
   for(const r of prev){const a=r.payload;
     if(r.event_type==='map.zone.defined'){
       const x=a.x_min_m*19,y=390-a.y_max_m*19;
       c.strokeStyle='#72b6c3';c.strokeRect(x,y,(a.x_max_m-a.x_min_m)*19,(a.y_max_m-a.y_min_m)*19);c.fillStyle='#dae6f1';c.font='14px system-ui';c.fillText(a.zone_id,x+8,y+20);
     }
     if(r.event_type==='pose.observed'){c.fillStyle=r===e?'#ffbd61':'#69cebf';c.beginPath();c.arc(a.x_m*19,390-a.y_m*19,6,0,7);c.fill()}
   }
   map.setAttribute('aria-label','Zone boundaries and recorded poses in metres');route.append(map);
 }
 if(i===rows.length-1)stop();
}
q('clip').onchange=()=>{stop();rows=clips[q('clip').value];show(0)};
q('next').onclick=()=>{stop();show(i+1)};q('back').onclick=()=>{stop();show(i-1)};
q('run').onclick=()=>{if(timer)return stop();if(i===rows.length-1)show(0);q('run').textContent='Pause';timer=setInterval(()=>show(i+1),1450)};
show(i);
})();