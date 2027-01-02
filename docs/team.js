(function(){
'use strict';
const node=typeof module!=='undefined',engine=node?require('./console-flow.js'):{initial,tick};
const service=node?require('./service56.js'):window.Service56;
const modes={
 vision:['Sort · vision confidence','SR-001','%',98,80,3,'Camera / lighting','Compare image quality with classification confidence. Check for glare, occlusion and a change in pallet type.','Review the optical setup and retest with labelled pallets.'],
 plc:['Sort · PLC heartbeat age','SR-001','ms',12,100,16,'PLC / communications','Compare scan time, packet timestamps and heartbeat sequence. A stale value cannot distinguish a slow task from a network interruption.','Review the task timing and communications trace in an offline controller test.'],
 sensor:['Sort · sensor disagreement','SR-001','mm',1,8,1,'Photoeye / encoder','Compare edge timing with encoder position over repeat passes. Check reference alignment before attributing drift to a sensor.','Repeat the reference-target test and record the residual offset.'],
 vacuum:['Grab · vacuum magnitude','CP-007','kPa',62,40,3,'Gripper / vacuum circuit','Compare decay under a matched load. Distinguish seal leakage from a porous surface or transducer offset.','Compare matched holds before and after the simulated seal change.'],
 rail:['Grab · supply voltage','CP-007','V',24,21,.5,'Electronics / DC supply','Compare supply and load-side readings during actuator demand. A voltage drop alone cannot identify a failed board.','Review the supply trace against load in a bench simulation.'],
 thermal:['Grab · drive temperature','CP-007','°C',44,78,4,'Drive / thermal sensing','Compare duty cycle and ambient conditions against a reference sensor. Check whether heating follows throughput.','Repeat a matched duty cycle and observe cooling after load removal.']
};
const sign=m=>Math.sign(m[4]-m[3]);
const bad=(m,v)=>(v-m[4])*sign(m)>0;
function start(key='vision',params={arrival:9,inspect:10,pick:16,reject:5,capacity:5,crew:3},dwell=3){
 const a=engine.initial(),b=engine.initial();
 Object.assign(a.p,params);Object.assign(b.p,params);
 return {key,a,b,dwell,phase:'Normal',series:[],audit:[],incidents:[],count:0,drift:0,checks:[],dispatch:[]}
}
function log(r,msg){r.audit.unshift({t:r.a.t,msg})}
function inject(r){
 if(r.phase!=='Normal'&&r.phase!=='Observed')return;
 r.phase='Degrading';r.drift=0;r.count=0;log(r,'Injected '+modes[r.key][0])
}
function advance(r){
 const m=modes[r.key],t=r.a.t+1;
 if(r.phase==='Observing'&&t-r.resumed>=12&&r.repeat){r.phase='Degrading';r.drift=0;log(r,'Fault returned during observation')}
 const noise=Math.sin(t*1.1)*m[5]*.12;
 if(r.phase==='Degrading')r.drift++;
 const v=m[3]+noise+sign(m)*m[5]*r.drift;
 r.count=bad(m,v)?r.count+1:0;
 if(r.phase==='Degrading'&&r.count>=r.dwell){
  r.phase='Held';r.a.h={unit:m[1],mode:r.key,ts:'T+'+t};
  log(r,'Hold · '+m[1]+' · '+r.count+' violations');
  r.incidents.push({...r.a.h,at:t,modeLabel:m[0],queue:r.a.queue.length,stock:r.a.stock,limit:m[4],readings:[...r.series.slice(-15).map(s=>[s.t,s.v]),[t,v]],repairs:[]});
  service.open(r);r.checks=[];
 }
 engine.tick(r.a,e=>{r.dispatch.push(e);log(r,e.unit+' · M'+e.mission+' '+e.action)});
 engine.tick(r.b);
 if(r.phase==='Observing'&&t-r.resumed>=30){
  r.phase='Observed';r.incidents.at(-1).order.status='Observed';log(r,'30 s without recurrence · continue monitoring')
 }
 r.series.push({t,v,queue:r.a.queue.length,stock:r.a.stock,delivered:r.a.shipped,reference:r.b.shipped,phase:r.phase});
 if(r.series.length>600)r.series.shift();
}
function repair(r,note,outcome,values56=null){
 if(r.phase!=='Held'||!note.trim()||(!['stable','dip','repeat'].includes(outcome)&&!(outcome==='import'&&values56?.length===36&&values56.every(Number.isFinite))))return false;
 const m=modes[r.key];
 r.checks=[0,1,2].map(i=>{
  const values=outcome==='import'?values56.slice(i*12,i*12+12):Array.from({length:12},(_,j)=>m[3]+m[5]*.15*Math.sin(i+j)+(outcome==='dip'&&i===1&&j===6?m[4]-m[3]+sign(m)*m[5]:0));
  return {values,worst:sign(m)>0?Math.max(...values):Math.min(...values),pass:!values.some(v=>bad(m,v))}
 });
 r.incidents.at(-1).repairs.push({at:r.a.t,note:note.trim(),outcome,checks:r.checks});
 if(!r.checks.every(x=>x.pass)){log(r,'Verification failed · hold retained');return false}
 r.a.h=null;r.phase='Observing';r.drift=0;r.count=0;r.resumed=r.a.t;r.repeat=outcome==='repeat';log(r,'Three cycles passed · simulated release');return true
}
function forecast(r){
 const m=modes[r.key],a=r.series.slice(-5);
 if(a.length<5||r.phase!=='Degrading'||a.some(x=>x.phase!=='Degrading'))return null;
 const slope=a.reduce((sum,p,i)=>sum+(i-2)*p.v,0)/10;
 if(slope*sign(m)<=0)return null;
 return Math.max(0,Math.ceil((m[4]-a[4].v)/slope))
}
function scenario55(s,delay){
 const a=structuredClone(s),history=[0],initial=a.shipped;
 const late=new Set();let starve=null;
 for(let i=0;i<120;i++){
  if(i===delay)a.h=null;
  engine.tick(a);
  if(starve===null&&a.units.some(u=>u.phase==='Await pallet'))starve=i+1;
  for(const job of [...a.queue,...a.units.map(u=>u.job)])if(job&&a.t>=job.start+(job.target??60)-1)late.add(job.id);
  if((i+1)%5===0)history.push(a.shipped-initial);
 }
 return {history,delivered:a.shipped-initial,late:late.size,starve};
}
function impact55(r){
 const unit=modes[r.key][1],copy=structuredClone(r.a);
 const active=!!copy.h;
 if(!active)copy.h={unit,mode:r.key,ts:'forecast'};
 const held=scenario55(copy,Infinity),restored=scenario55(copy,active?30:0);
 return {unit,active,held,restored,gap:restored.delivered-held.delivered}
}
function summary55(r){
 const {unit,active,held,restored,gap}=impact55(r);
 const top=Math.max(1,held.delivered,restored.delivered);
 const line=(run,color,dash)=>{
  const points=run.history.map((n,i)=>[30+i*14,88-n*74/top]);
  const steps=points.map(([x,y],i)=>i?'H'+x+'V'+y:'M'+x+' '+y).join('');
  return '<path d="'+steps+'" stroke="'+color+'" stroke-width="2.1" stroke-dasharray="'+dash+'" fill="none"/><circle cx="366" cy="'+points.at(-1)[1]+'" r="3" fill="'+color+'"/>';
 };
 $('impactTitle').textContent=(active?'Current hold · ':'What if we pause ')+unit+(active?'':'?');
 $('estimate55').textContent=(gap>=0?gap+' fewer':-gap+' more')+' deliveries with a sustained hold';
 $('desc55').textContent='Projected over 120 s · '+held.delivered+' delivered if held, '+restored.delivered+(active?' if restored at 30 s.':' if available.')+' '+held.late+' orders still open at or beyond deadline during hold.'+(held.starve?' First picker waits for a pallet at +'+held.starve+' s.':'');
 $('trend55').innerHTML='<g fill="#c0d1de" font-size="12"><path d="M30 14H366M30 88H366M114 14V88M198 14V88M282 14V88" stroke="#344e61"/><text x="5" y="18">'+top+'</text><text x="9" y="91">0</text><text x="30" y="106">Now</text><text x="183" y="106">+60 s</text><text x="332" y="106">+120 s</text></g>'+line(restored,'#8de4ce','none')+line(held,'#ffc482','5 4');
 $('inspect55').href='machine.html?v=58&explode=1&model='+(unit==='SR-001'?'sort':'grab')+'&unit='+unit;
 $('respond55').textContent=active?'Review hold':'Choose a fault';
}

if(node){module.exports={impact55,start,advance,inject,repair,modes,forecast,trace};return}
const $=id=>document.getElementById(id);
let r=start(),running=true,timer;
for(const [k,m] of Object.entries(modes))$('mode').add(new Option(m[0],k));
const limits={arrival:['Job interval · s',4,30],inspect:['Sort cycle · s',4,35],pick:['Pick cycle · s',10,45],reject:['Reject · %',0,100],capacity:['Pallet slots',2,12],crew:['Pickers',1,3],transfer:['Exit transfer · s',2,15],reserve:['Charge threshold · %',15,50],charge:['Charge rate · %/s',1,5],drain:['Drain · %/job',1,15],dwell:['Trip readings',1,6]};
$('params').innerHTML=Object.entries(limits).map(([k,[name,min,max]])=>'<label>'+name+'<input required type="number" min="'+min+'" max="'+max+'" id="p-'+k+'" value="'+(r.a.p[k]??r.dwell)+'"></label>').join('');
function trace(series,m,incidents){
 const rows=series.slice(-60),last=rows.at(-1);
 const min=Math.min(m[3],m[4],...rows.map(x=>x.v))-m[5];
 const max=Math.max(m[3],m[4],...rows.map(x=>x.v))+m[5];
 const y=v=>154-132*(v-min)/(max-min),x=i=>54+564*i/Math.max(12,rows.length-1);
 const limit=y(m[4]);
 let svg='<g fill="#486075" font-size="13" style="font-variant-numeric:tabular-nums">';
 svg+='<rect x="54" width="564" y="'+(sign(m)>0?22:limit)+'" height="'+(sign(m)>0?limit-22:154-limit)+'" fill="#fff2e9"/>';
 for(let i=0;i<=4;i++){
  const v=min+(max-min)*i/4;
  svg+='<path d="M54 '+y(v)+'H618" stroke="#dce4eb"/><text text-anchor="end" x="46" y="'+(y(v)+4)+'">'+v.toFixed(1)+'</text>'
 }
 const ticks=Math.min(5,Math.floor((rows.length-1)/3));
 for(let j=0;j<=ticks;j++){
  const i=ticks?Math.round(j*(rows.length-1)/ticks):0;
  svg+='<path d="M'+x(i)+' 22V154" stroke="#768fa3" opacity=".13"/><text text-anchor="middle" x="'+x(i)+'" y="175">'+rows[i].t+'s</text>'
 }
 svg+='<path d="M54 '+limit+'H618" stroke="#b34b16" stroke-width="1.6" stroke-dasharray="6 4"/>';
 const raw=[],mean=[];
 rows.forEach((p,i)=>{
  raw.push(x(i)+','+y(p.v));
  const k=series.length-rows.length+i;
  if(k>=4)mean.push(x(i)+','+y(series.slice(k-4,k+1).reduce((sum,a)=>sum+a.v,0)/5));
 });
 svg+='<polyline stroke="#7693ab" stroke-width="1.4" fill="none" points="'+raw.join(' ')+'"/>';
 if(mean.length>1)svg+='<polyline stroke="#00776b" stroke-linejoin="round" stroke-linecap="round" stroke-width="2.4" fill="none" points="'+mean.join(' ')+'"/>';
 for(const e of incidents){
  const i=rows.findIndex(p=>p.t===e.at);
  if(i>=0)svg+='<path d="M'+x(i)+' 18V154" stroke="#b13724"/><text fill="#a53320" text-anchor="middle" x="'+x(i)+'" y="14">Hold</text>'
 }
 rows.forEach((p,i)=>{
  const trip=bad(m,p.v);
  svg+='<circle cx="'+x(i)+'" cy="'+y(p.v)+'" r="'+(i===rows.length-1?4.5:trip?2.8:0.85)+'" fill="'+(trip?'#b13724':'#315e81')+'"><title>'+p.t+' s · '+p.v.toFixed(2)+' '+m[2]+'</title></circle>'
 });
 return svg+'</g>';
}
function graph(m){
 const last=r.series.at(-1);
 $('chart').innerHTML=trace(r.series,m,r.incidents);
 const margin=(m[4]-last.v)*sign(m);
 $('margin61').textContent=(margin<0?'Beyond limit by ':margin===0?'At limit · ':'Inside limit by ')+Math.abs(margin).toFixed(2)+' '+m[2];
 $('margin61').dataset.breach=margin<0;
 $('sample').textContent=last.v.toFixed(1)+' '+m[2];
 const eta=forecast(r);$('forecast').textContent=eta===null?'Limit '+m[4]+' '+m[2]:'5-sample trend · '+eta+' s to limit';
}
function table56(id,rows){
 const out=$(id);out.replaceChildren();
 for(const fields of rows){
  const tr=out.insertRow();for(const value of fields)tr.insertCell().textContent=value
 }
 if(!rows.length){const cell=out.insertRow().insertCell();cell.colSpan=8;cell.textContent='No records in this shift yet.'}
}
function pins56(){
 try{
  const ids=new Set(r.incidents.map(e=>e.id));
  return JSON.parse(localStorage.getItem('cad.findings.v1')||'[]').filter(p=>ids.has(p.incident))
 }catch{return []}
}
function ledger56(){
 const records=r.incidents;
 $('manifest56').hidden=!r.a.schedule;
 if(r.a.schedule&&$('manifest56').open){
 const rows=r.a.schedule.map((j,i)=>{
 const due=j.start+j.target-1;
 const state=s=>{
 const receipt=s.receipts?.[i+1];
 if(receipt)return receipt.at+' s · '+(receipt.at<=due?'On time':'Late');
 if(s.t<j.start)return 'Scheduled';
 return (s.units.find(u=>u.job?.id===i+1)?.phase||'Queued')+(s.t>=due?' · Overdue':'')
 };
 return [j.id,due+' s',r.a.receipts?.[i+1]?.unit||r.a.units.find(u=>u.job?.id===i+1)?.id||'—',state(r.a),state(r.b)]
 });
 table56('rows56',rows)
 }
 table56('log56',records.slice().reverse().map(e=>[e.order.number,e.unit+' / '+e.mode,e.order.status,((e.order.releasedAt??r.a.t)-e.at)+' s',e.repairs.at(-1)?.owner||'Unassigned',e.order.issued+' × '+e.order.kit,records.find(x=>x.id===e.order.previous)?.order.number||'—']));
 table56('revs56',service.report(r).map(x=>[...x.fields,x.attempts,x.failed,x.observed,x.returned]));
 $('recommend56').textContent=records.some(e=>e.order.recurredAt)?'Repeat detected. Review the previous intervention, operating conditions and pinned geometry before comparing revisions.':'A short observation window cannot establish component lifetime. Imported tests and generated tests are grouped separately.';
 $('pins56').textContent=pins56().length+' linked CAD findings';
}
function guide56(){
 service.init(r);
 const e=r.incidents.at(-1),m=modes[r.key],hold=r.phase==='Held',retry=hold&&e.repairs.length>0;
 const states={
  Normal:[0,'Trace a fault from signal to repair','Select a scenario in Incident or run the selected fault to its first hold.','Run to hold'],
  Degrading:[0,'Signal drifting · '+m[0],'Watch the raw readings cross the limit. Consecutive breaches trigger the hold.','Advance to hold'],
  Held:[retry?2:1,e?.order.number+' · '+(retry?'Verification failed':'Service required'),'Record the intervention, then test three cycles. The simulation stays on hold if any reading fails.',retry?'Review and retest':'Open work order'],
  Observing:[3,'Monitoring after simulated release',Math.max(0,30-r.a.t+r.resumed)+' s left in the simulated observation window. A repeat opens a linked work order.','Finish observation'],
  Observed:[4,'Observation complete · 30 simulated seconds','Compare attempts and revisions, or export the incident history and linked CAD findings.','Review handoff']
 };
 const [stage,title,detail,action]=states[r.phase];
 document.querySelectorAll('.step56 span').forEach((x,i)=>{x.classList.toggle('active56',i===stage);x.classList.toggle('done57',i<stage);if(i===stage)x.setAttribute('aria-current','step');else x.removeAttribute('aria-current')});
 $('headline56').textContent=title;$('next56').textContent=detail;$('action56').textContent=action;
 $('stock56').textContent=service.parts[r.key]+' · '+r.stock56[r.key]+' in stock';
 $('jobs56').textContent=r.a.schedule?'Imported orders · '+r.a.created+'/'+r.a.schedule.length:'Periodic jobs · '+r.a.created+' received';
 const o=r.a.ops;
 $('due56').textContent='On time · '+o.onTime+'/'+o.completed+' delivered';
 if(hold){
  $('wo56').textContent=e.order.number+' · '+e.unit;
  $('part56').textContent='Issue one '+e.order.kit.toLowerCase()+' on test';
  $('format56').textContent='asset,signal,unit,cycle,sample,value\n'+e.unit+','+e.mode+','+m[2]+',1,1,'+m[3];
 }
 const out=$('checks56'),key=e?.id+'-'+e?.repairs.length+'-'+r.key;
 if(out.dataset.key!==key){
  out.dataset.key=key;out.replaceChildren();
  r.checks.forEach((test,i)=>{
   const row=document.createElement('div');row.textContent='C'+(i+1);
   test.values.forEach((v,j)=>{const mark=document.createElement('i');mark.className=bad(m,v)?'fail56':'';mark.title='Sample '+(j+1)+' · '+v.toFixed(2)+' '+m[2];row.append(mark)});
   row.append(test.pass?'Pass':'Fail');out.append(row)
  })
 }
 if(!$('ledger56').hidden)ledger56()
}
function focus56(id){tab('fault');$(id).scrollIntoView({block:'center'});$(id).focus({preventScroll:true})}
function review56(open){$('ledger56').hidden=!open;$('review56').textContent=open?'Hide work orders':'Work orders & revisions';if(open)ledger56()}
$('manifest56').ontoggle=()=>{if($('manifest56').open)ledger56()};
$('review56').onclick=()=>review56($('ledger56').hidden);
$('action56').onclick=()=>{
 if(r.phase==='Held'){focus56('owner56');return}
 if(r.phase==='Observed'){review56(true);return}
 play(false);
 if(r.phase==='Normal')inject(r);
 for(let n=0;n<60&&['Degrading','Observing'].includes(r.phase);n++)advance(r);
 draw();if(r.phase==='Observed')review56(true);
};
$('import56').onclick=()=>{tab('setup');$('orders56').open=true;$('schedule56').focus()};
$('sample56').onclick=()=>{$('schedule56').value='order,arrival_s,target_s\n'+Array.from({length:30},(_,i)=>'JOB-'+(i+1)+','+(1+i*5)+',60').join('\n')};
$('clear56').onclick=()=>{$('schedule56').value=''};
$('receive56').onclick=()=>{if(r.phase==='Held'){r.stock56[r.key]++;log(r,'Received one '+service.parts[r.key]);draw()}};
$('outcome').onchange=()=>{$('imported56').hidden=$('outcome').value!=='import'};
$('template56').onclick=()=>{
 const m=modes[r.key],a=document.createElement('a');
 const lines=['asset,signal,unit,cycle,sample,value',...Array.from({length:36},(_,i)=>[m[1],r.key,m[2],1+Math.floor(i/12),i%12+1,''].join(','))];
 a.href=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/csv'}));a.download=r.key+'-blank.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
};
$('file56').onchange=async()=>{
 const f=$('file56').files[0];if(!f)return;
 if(f.size>32000){$('err56').textContent='File too large.';$('readings56').value='';return}
 $('readings56').value=await f.text()
};
$('bundle56').onclick=()=>{
 const a=document.createElement('a'),payload={schema:'shift-handoff/1',source:'Simulation with explicitly labelled test evidence',run:r.id,at:r.a.t,settings:r.a.p,workOrders:r.incidents,inventory:r.stock56,comparisons:service.report(r),pins:pins56(),dispatch:r.dispatch,receipts:r.a.receipts,referenceReceipts:r.b.receipts,missions:r.a.schedule||null,deliveries:r.a.shipped,baseline:r.b.shipped};
 a.href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));a.download='shift-handoff.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
};

function draw(){
 guide56();
 summary55(r);
 const incident=r.incidents.at(-1);
 const s=r.a,m=modes[r.key],held=r.phase==='Held',u=s.units[0],delta=r.b.shipped-s.shipped;
 $('time').textContent='T + '+s.t+' s';
 $('sortState').textContent=s.status+' · SR-001';$('grabState').textContent=u.phase+' · '+u.id;
 $('slots').innerHTML=Array.from({length:s.p.capacity},(_,i)=>'<i class="'+(i<s.stock?'full':'')+'"></i>').join('');
 $('inspected').textContent=s.good+' accepted / '+s.reject+' diverted';$('ready').textContent=s.stock+' ready pallets';$('shipped').textContent=s.shipped+' delivered';
 $('metrics').innerHTML=[['Queued',s.queue.length],['In progress',s.units.filter(x=>x.job).length],['Fault-free deliveries',r.b.shipped],['Delivery gap',delta]].map(([k,v])=>'<div>'+k+'<b>'+v+'</b></div>').join('');
 $('signal').textContent=m[0];graph(m);
 $('state').textContent=m[1]+' · '+r.phase+' · '+Math.min(r.count,r.dwell)+' / '+r.dwell+' violations';
 $('guide56').dataset.phase=r.phase; $('state').dataset.phase=r.phase;
 $('state').className=held||r.phase==='Degrading'?'warn':'';
 $('effect').textContent=held?(m[1]==='SR-001'?'Sort stopped. Pickers can finish work using remaining pallets.':'CP-007 stopped. Other pickers can take queued jobs. A load already picked stays assigned.'):'Hold after '+r.dwell+' readings '+(sign(m)>0?'above ':'below ')+m[4]+' '+m[2]+'. Illustrative limit at 1 Hz.';
 $('repair').hidden=!held;$('inject').hidden=held;$('inject').disabled=!['Normal','Observed'].includes(r.phase);
 $('mode').disabled=['Degrading','Held','Observing'].includes(r.phase);
 const match=incident?.mode===r.key?incident:null;
 if(match){
  match.id??=r.id+'-'+match.at;
  const latest=match.repairs.at(-1);
  const key=match.id+'-'+match.repairs.length+'-'+r.phase;
  if(r.saved!==key){
   try{
    const history=JSON.parse(sessionStorage.getItem('cad.team.v1')||'[]');
    const record={...match,ts:match.ts+' s · simulation',noteId:latest?.note,end:latest?.checks.every(x=>x.pass)?'simulated':null,phase:r.phase};
    sessionStorage.setItem('cad.team.v1',JSON.stringify([record,...history.filter(x=>x.id!==match.id)].slice(0,30)));r.saved=key
   }catch{$('storage').textContent='Session storage unavailable. Export this run.'}
  }
 }
 if($('diagnosis').dataset.key!==r.key+match?.id){
 $('diagnosis').dataset.key=r.key+match?.id;
 $('diagnosis').innerHTML='<h2>'+m[6]+'</h2><p>'+m[7]+'</p><p>'+m[8]+'</p><a href="machine.html?v=58&case='+(match?.id||'')+'&model='+(m[1]==='SR-001'?'sort':'grab')+'">Inspect this mesh ↗</a>';
 }
 $('logic').textContent='IF sample '+(sign(m)>0?'>':'<')+' '+m[4]+' THEN\n  count := count + 1;\nELSE count := 0; END_IF;\ntrip := count >= '+r.dwell+';\nStudy pseudocode only.';
 $('proof').textContent=r.checks.length?(match?.repairs.at(-1)?.source||'Simulation')+' · Worst of 12 readings per cycle\n'+r.checks.map((a,i)=>(i+1)+'　'+a.worst.toFixed(2)+' '+m[2]+'　'+(a.pass?'Pass':'Failed')).join('\n')+'\n'+(held?'Review failed evidence before retesting.':'Observation window · 30 simulated seconds.'):'';
 $('audit').innerHTML=r.audit.slice(0,12).map(x=>'<div>'+x.t+' s　'+x.msg+'</div>').join('')||'Inject a fault to capture a trace.';
 const arrivals=s.schedule?s.schedule.filter(j=>j.start>s.t&&j.start<=s.t+120).length*30:3600/s.p.arrival,supply=3600*(1-s.p.reject/100)/s.p.inspect,picking=3600*s.p.crew/s.p.pick,exit=s.p.blocked?0:3600/s.p.transfer;
 const bottleneck=Math.min(supply,picking,exit);
 $('capacity53').textContent=(s.schedule?'Upcoming 120 s equivalent demand ':'Nominal demand ')+Math.round(arrivals)+'/h · Sort '+Math.round(supply)+'/h · Picking '+Math.round(picking)+'/h · Exit '+Math.round(exit)+'/h. '+(s.p.blocked?'Exit closed.':arrivals>bottleneck?'Demand exceeds '+(supply===bottleneck?'sorting':picking===bottleneck?'picking':'exit')+' capacity.':'Demand fits nominal capacity.')+' Estimate excludes travel, charging and holds.';
 $('activity').innerHTML=s.units.map(x=>'<div><b>'+x.id+'</b><span>'+x.phase+(x.job?' · M'+x.job.id:'')+'</span><meter min="0" max="100" value="'+x.soc+'"></meter>'+x.soc+'%</div>').join('');
 $('events').innerHTML=s.events.slice(0,4).map(([t,id,msg])=>'<div>'+t+' s　'+id+'　'+msg+'</div>').join('');
 const attempt=match?.repairs.at(-1);
 const snapshot={phase:r.phase,unit:m[1],label:m[0],measure:m[2],limit:m[4],order:match?.order?.number,id:match?.id,at:match?.at,readings:match?.readings,
 summary:attempt?[attempt.owner,attempt.revision,attempt.note,attempt.source,attempt.checks.filter(x=>x.pass).length+'/'+attempt.checks.length+' cycles passed',r.phase].filter(Boolean).join(' · '):'Hold recorded · '+(match?.queue??0)+' jobs queued · awaiting intervention'};
 try{
  sessionStorage.setItem('shift58',JSON.stringify(snapshot));
  window.dispatchEvent(new Event('shift58'))
 }catch{}
}
function play(next){
 running=next;clearInterval(timer);$('pause').textContent=next?'Pause':'Play';
 if(next)timer=setInterval(()=>{if(!document.hidden){advance(r);draw()}},1000/parseInt($('speed').value))
}
function reset(schedule=null){
 const params={};for(const k of Object.keys(limits))params[k]=+$('p-'+k).value;
 params.blocked=$('p-blocked').checked;
 const dwell=params.dwell;delete params.dwell;
 r=start($('mode').value,params,dwell);r.id=crypto.randomUUID();if(schedule){r.a.schedule=schedule;r.b.schedule=schedule}for(let i=0;i<24;i++)advance(r);
 $('repair').reset();$('outcome').onchange();$('err56').textContent='';draw();play(true)
}
function bind57(list,activate){
 const buttons=[...list.children];
 list.onkeydown=e=>{
  const idx=buttons.indexOf(e.target);
  if(idx<0||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();
  const n=e.key==='Home'?0:e.key==='End'?buttons.length-1:(idx+(e.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length;
  buttons[n].focus();activate(buttons[n])
 };
 list.onclick=e=>{if(buttons.includes(e.target))activate(e.target)}
}
function tab(id){
 for(const b of $('tabs').children){
  const active=b.dataset.tab===id,p=$(b.dataset.tab);
  p.hidden=!active;b.id=b.dataset.tab+'Tab';b.tabIndex=active?0:-1;
  b.setAttribute('role','tab');b.setAttribute('aria-controls',p.id);b.setAttribute('aria-selected',active);
  p.setAttribute('role','tabpanel');p.setAttribute('aria-labelledby',b.id)
 }
}
function sheet57(id,write=true){
 for(const b of $('modes57').children){
  const key=b.getAttribute('aria-controls'),active=key===id;
  b.tabIndex=active?0:-1;b.setAttribute('aria-selected',active);$(key).hidden=!active
 }
 if(write)history.replaceState(null,'','#'+id);
}
bind57($('modes57'),b=>sheet57(b.getAttribute('aria-controls')));
bind57($('tabs'),b=>{sheet57('shift57',false);tab(b.dataset.tab);history.replaceState(null,'','#'+b.dataset.tab)});
function route57(){
 const key=location.hash.slice(1);
 sheet57(['p0','p1'].includes(key)?key:'shift57',false);
 if(['fault','system','setup'].includes(key))tab(key);
 if(key==='handoff'){review56(true);$('ledger56').scrollIntoView()}
 if(key==='fault'&&r?.phase==='Held')$('owner56').focus()
}
window.addEventListener('hashchange',route57);
document.querySelectorAll('[data-go]').forEach(btn=>btn.onclick=()=>{
 sheet57('shift57');const go=btn.dataset.go;
 if(go==='orders')return $('import56').click();
 if(go==='fault')return focus56(r.phase==='Held'?'outcome':'mode');
 review56(true);
 const el=go==='ledger'?$('ledger56'):$('revs56').closest('table');
 el.tabIndex=-1;el.focus({preventScroll:true});el.scrollIntoView({block:'center'})
});
function theme57(dark){
 document.body.classList.toggle('night57',dark);
 $('theme57').setAttribute('aria-pressed',dark);
 $('theme57').textContent=dark?'Light theme':'Dark theme'
}
try{theme57(localStorage.getItem('shift.theme')==='night')}catch{theme57(false)}
$('theme57').onclick=()=>{
 const dark=!document.body.classList.contains('night57');theme57(dark);
 try{localStorage.setItem('shift.theme',dark?'night':'day')}catch{}
};
$('respond55').onclick=()=>{tab('fault');$('fault').scrollIntoView({block:'center'});$(r.phase==='Held'?'note':'mode').focus()};

$('pause').onclick=()=>play(!running);$('speed').onchange=()=>play(running);
$('mode').onchange=()=>{r.key=$('mode').value;r.drift=0;r.count=0;r.repeat=false;r.series=[];r.checks=[];r.phase='Normal';advance(r);draw()};
$('settings').onsubmit=e=>{
 e.preventDefault();$('errOrders56').textContent='';
 let schedule;
 try{schedule=$('schedule56').value.trim()?service.orders($('schedule56').value):null}
 catch(err){$('orders56').open=true;$('errOrders56').textContent=err.message;return}
 reset(schedule);tab('fault')
};
$('inject').onclick=()=>{inject(r);draw();play(true)};
$('repair').onsubmit=e=>{
 e.preventDefault();$('err56').textContent='';
 try{
 const pass=service.submit(r,modes[r.key],repair,{note:$('note').value,owner:$('owner56').value,revision:$('rev56').value,kit:$('issue56').checked,outcome:$('outcome').value,text:$('readings56').value});
 $('note').value='';$('issue56').checked=false;$('readings56').value='';$('file56').value='';
 if(pass){$('repair').reset();$('outcome').onchange()}
 draw();play(pass);$('guide56').scrollIntoView({block:'start'})
 }catch(err){$('err56').textContent=err.message}
};
$('csv53').onclick=()=>{
 const a=document.createElement('a');
 const lines=['simulation_s,signal,unit,value,limit,phase,queue,ready,delivered,reference',...r.series.map(p=>[p.t,r.key,modes[r.key][2],p.v,modes[r.key][4],p.phase,p.queue,p.stock,p.delivered,p.reference].join(','))];
 a.href=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/csv'}));a.download='simulation-'+r.key+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
$('save').onclick=()=>{
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({source:'Independent simulation',...r},null,2)],{type:'application/json'}));a.download='warehouse-shift.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
};
window.addEventListener('pagehide',()=>{try{sessionStorage.setItem('team.run.50',JSON.stringify(r))}catch{}});
tab('fault');route57();
let previous;try{previous=JSON.parse(sessionStorage.getItem('team.run.50'))}catch{}
if(previous?.id&&previous.series?.length&&modes[previous.key]){r=previous;service.init(r);if(r.a.schedule)$('schedule56').value='order,arrival_s,target_s\n'+r.a.schedule.map(x=>[x.id,x.start,x.target].join(',')).join('\n');$('p-blocked').checked=!!r.a.p.blocked;$('mode').value=r.key;for(const k in limits)$('p-'+k).value=r.a.p[k]??r.dwell;draw();play(false);route57()}else reset()
})();
