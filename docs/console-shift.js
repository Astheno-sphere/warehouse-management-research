// Branch from the exact queue, holds, work orders and charge state at the cursor.
(function(){
'use strict';
const flow=typeof module==='undefined'?null:require('./console-flow.js');
function benchInputs(search){
 const query=new URLSearchParams(search);
 const read=k=>query.has(k)?Number(query.get(k)):NaN;
 const pick=read('pick'),inspect=read('inspect'),reject=read('reject');
 if(![pick,inspect,reject].every(Number.isInteger)||pick<10||pick>45||
    inspect<4||inspect>35||reject<0||reject>100||reject%5)return null;
 return {pick,inspect,reject};
}
function comparePlans(s,seconds=300,bench=null){
 const advance=flow?flow.tick:tick;
 const cases=[
  ['Current settings',{}],
  ...(bench?[[ 'Bench proposal',bench ]]:[]),
  ['Inspect faster',{inspect:Math.max(4,s.p.inspect-4)}],
  ['Reduce rejects',{reject:Math.max(0,s.p.reject-10)}],
  ['Shorten pick',{pick:Math.max(10,s.p.pick-4)}],
  ['Shorten transfer',{transfer:Math.max(2,s.p.transfer-3)}],
  ['Add picker',{crew:Math.min(3,s.p.crew+1)}],
  ['Reopen exit',{blocked:false}],
  ['Charge sooner',{reserve:Math.min(50,s.p.reserve+10)}]
 ];
 return cases.filter(([,patch],i)=>!i||Object.keys(patch).some(k=>patch[k]!==s.p[k])).map(([name,patch])=>{
  const n=structuredClone(s);
  Object.assign(n.p,patch);
  const onTime=n.ops?.onTime||0;
  let peak=n.queue.length,waiting=0;
  for(let i=0;i<seconds;i++){
   advance(n);
   peak=Math.max(peak,n.queue.length);
   waiting+=n.queue.length;
  }
  return {name,patch,done:n.shipped-s.shipped,onTime:n.ops.onTime-onTime,
   peak,open:n.created-n.shipped,waiting};
 });
}
function serviceForecast(f,u){
 const jobs=Math.max(0,20-u.done+(u.lastService||0));
 const untilCharge=Math.max(0,Math.ceil((u.soc-f.p.reserve)/f.p.drain));
 return {jobs,untilCharge,eta:u.done?Math.ceil(f.t*jobs/u.done):null};
}
function signal(f){
 const q=f.demand||{};
 if(f.h)return ['Held · '+f.h.unit,String(f.h.mode).replaceAll('_',' ')+' · inspect evidence before restart','console.html#wbTitle','Review repair'];
 if(f.p.blocked)return ['Exit closed','No outbound transfers. Compare reopening against the current queue.','#plans','Compare changes'];
 if(f.study?.phase==='Follow-up')return ['Verification · '+f.study.unit,(f.study.completed||0)+' of 3 deliveries observed. Monitor for recurrence.','#trial','View trace'];
 if(['Monitoring','Watch'].includes(f.study?.phase))return ['Vacuum trial · '+f.study.unit,'Watch for three consecutive samples below 40 kPa.','#trial','Inspect signal'];
 if(f.study?.phase==='Observed')return ['Verification complete','Three deliveries observed since the simulated repair.','#reliability','Review evidence'];
 if(f.units.some(u=>u.phase==='Await pallet'))return ['Pallet shortage',f.waiting+' waiting · compare inspection time and reject rate.','#plans','Test supply'];
 if(q.late)return [q.late+' overdue','Oldest open job '+q.oldest+' s · check staffing and transfer time.','#plans','Test capacity'];
 if(f.units.some(u=>u.done-(u.lastService||0)>=20&&!u.service))return ['Service due','A picker reached the 20-job filter interval.','#desk43','Plan service'];
 return ['Flow running',f.waiting+' waiting · '+(f.owner?f.owner+' owns the exit':'exit available'),'#trial','Run vacuum trial'];
}
if(flow){module.exports={benchInputs,comparePlans,serviceForecast,signal};return}
const $=id=>document.getElementById(id);
const labels={inspect:'Inspection s',pick:'Pick s',reject:'Reject %',transfer:'Transfer s',blocked:'Closed',reserve:'Reserve %',crew:'Crew'};
function graph(history,review){
 const chart=$('trend');
 const last=history.at(-1),start=history[0].t;
 const max=Math.max(4,...history.flatMap(f=>[f.waiting,f.stock]));
 const x=t=>48+560*(t-start)/Math.max(1,last.t-start);
 const y=v=>145-122*v/max;
 let svg='';
 for(const v of new Set([0,Math.round(max/2),max])){
  svg+='<path d="M48 '+y(v)+'H608" stroke="#34495d"/><text x="12" y="'+(y(v)+5)+'">'+v+'</text>';
 }
 for(let i=0;i<=4;i++){
  const t=Math.round(start+(last.t-start)*i/4);
  if(i&&last.t-start<4)break;
  svg+='<text x="'+x(t)+'" y="171" text-anchor="middle">'+t+'s</text>';
 }
 history.forEach((f,i)=>{
  if(i&&f.h)svg+='<rect x="'+x(history[i-1].t)+'" y="23" width="'+(x(f.t)-x(history[i-1].t))+'" height="122" fill="#ed7257" opacity=".18"/>';
 });
 for(const [k,c] of [['waiting','#ffbe69'],['stock','#61e3ce']]){
  let d='M48 '+y(history[0][k]);
  for(const f of history.slice(1))d+='H'+x(f.t)+'V'+y(f[k]);
  svg+='<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="2.6"/><circle cx="'+x(last.t)+'" cy="'+y(last[k])+'" r="4" fill="'+c+'"/>';
 }
 chart.innerHTML='<g fill="#c5d7e5" font-size="14">'+svg+'</g>';
 $('scale').textContent=last.waiting+' waiting · '+last.stock+' ready';
 chart.onclick=e=>{
  const pt=chart.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;
  const at=pt.matrixTransform(chart.getScreenCTM().inverse()).x;
  let best=0;
  history.forEach((f,i)=>{if(Math.abs(x(f.t)-at)<=Math.abs(x(history[best].t)-at))best=i});
  review(best);
 };
}
const shared=location.pathname==='/god-panel.html' && new URLSearchParams(location.search).get('team')==='1' &&
 (location.hostname==='localhost'||location.hostname==='127.0.0.1');
let log=[],snapshot;
const key='warehouse.shift.v1';
function list(){
 $('notes46').replaceChildren(...log.map(row=>{
  const li=document.createElement('li');
  li.textContent=row.at+' UTC · '+row.actor+' · '+row.unit+' / '+row.t+' s · '+row.status+' · '+row.waiting+' waiting · '+row.delivered+' delivered — '+row.note;
  return li;
 }));
}
if(shared){
 $('scope46').textContent='Local API · authenticated simulation notes · latest 50. Token required for reading and writing.';
 $('token46').hidden=$('refresh46').hidden=false;
}else{
 try{log=JSON.parse(localStorage.getItem(key)||'[]');list()}catch{log=[];$('result46').textContent='Local log unavailable.'}
}
async function submit(write){
 const note=$('memo46').value.trim();
 if(write&&(!note||$('post46').disabled))return;
 const data={...snapshot,note};
 try{
  if(shared){
   const token=$('key46').value;
   if(!token)throw Error();
   const response=await fetch('/shift-notes',{method:write?'POST':'GET',redirect:'error',
    headers:{'X-Shift-Token':token,'Content-Type':'application/json'},body:write?JSON.stringify(data):undefined});
   if(!response.ok)throw Error();
   log=(await response.json()).notes;
  }else{
   const rows=JSON.parse(localStorage.getItem(key)||'[]');
   const next=[{...data,at:new Date().toISOString().slice(0,19),actor:'Local'},...rows].slice(0,50);
   localStorage.setItem(key,JSON.stringify(next));log=next;
  }
  list();if(write&&$('memo46').value.trim()===note)$('memo46').value='';
  $('result46').textContent=write?'Saved at simulation second '+data.t:'Team log updated';
 }catch{$('result46').textContent=shared?'Request failed. Check the local server and token.':'Storage unavailable. Note not saved.'}
}
$('post46').onclick=()=>submit(true);
$('refresh46').onclick=()=>submit(false);
$('export46').onclick=()=>{
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({simulation:true,log},null,2)],{type:'application/json'}));
 a.download='shift-handoff.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
function paint(f,locked,selected,history,review){
 snapshot={unit:selected,t:f.t,waiting:f.waiting,delivered:f.shipped,status:signal(f)[0]};
 $('post46').disabled=locked;$('post46').textContent='Save for '+selected;
 const [title,detail,url,action]=signal(f);
 $('decision').textContent=(locked?'History / ':'')+title;
 $('reason46').textContent=detail;
 $('action46').href=url;$('action46').textContent=action;
 const u=f.units.find(u=>u.id===selected);
 if(u){
  const p=serviceForecast(f,u);
  $('forecast46').textContent=u.id+' · '+p.untilCharge+' jobs to reserve · '+p.jobs+' to service'+(p.eta!==null?' (~'+p.eta+' s at run average)':'');
 }else $('forecast46').textContent='Sort · '+f.good+' passed / '+f.reject+' diverted';
 const phases=['Detect','Hold','Intervene','Observe','Verified'];
 const step=f.h?1:({Monitoring:0,Watch:0,'Follow-up':3,Observed:4,'Release unconfirmed':2}[f.study?.phase]??-1);
 $('path46').innerHTML=phases.map((name,i)=>'<span class="'+(i===step?'now':i<step?'past':'')+'">'+name+'</span>').join('');
 graph(history,review);
 $('horizon47').disabled=locked;
 $('plan46').disabled=locked||['Monitoring','Watch','Follow-up'].includes(f.study?.phase);
}
const bench=benchInputs(location.search);
if(bench)$('proposal47').textContent='Bench proposal · '+bench.pick+' s pick, '+bench.inspect+' s inspection, '+bench.reject+'% diverted. This row combines all three settings. Matching settings are omitted.';
window.Shift46={paint,comparePlans,labels,bench};
})();
