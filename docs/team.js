(function(){
'use strict';
const node=typeof module!=='undefined',engine=node?require('./console-flow.js'):{initial,tick};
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
  r.checks=[];
 }
 engine.tick(r.a,e=>{r.dispatch.push(e);log(r,e.unit+' · M'+e.mission+' '+e.action)});
 engine.tick(r.b);
 if(r.phase==='Observing'&&t-r.resumed>=30){
  r.phase='Observed';log(r,'30 s without recurrence · continue monitoring')
 }
 r.series.push({t,v,queue:r.a.queue.length,stock:r.a.stock,delivered:r.a.shipped,reference:r.b.shipped,phase:r.phase});
 if(r.series.length>600)r.series.shift();
}
function repair(r,note,outcome){
 if(r.phase!=='Held'||!note.trim()||!['stable','dip','repeat'].includes(outcome))return false;
 const m=modes[r.key];
 r.checks=[0,1,2].map(i=>{
  const values=Array.from({length:12},(_,j)=>m[3]+m[5]*.15*Math.sin(i+j)+(outcome==='dip'&&i===1&&j===6?m[4]-m[3]+sign(m)*m[5]:0));
  return {values,worst:sign(m)>0?Math.max(...values):Math.min(...values),pass:!values.some(v=>bad(m,v))}
 });
 r.incidents.at(-1).repairs.push({at:r.a.t,note:note.trim(),outcome,checks:r.checks});
 if(!r.checks.every(x=>x.pass)){log(r,'Cycle 2 failed · hold retained');return false}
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
 const line=(x,color,dash)=>'<polyline stroke="'+color+'" stroke-width="2.6" stroke-dasharray="'+dash+'" fill="none" points="'+x.history.map((n,i)=>(30+i*14)+','+(88-n*74/top)).join(' ')+'"/>';
 $('impactTitle').textContent=(active?'Current hold · ':'What if we lose ')+unit+(active?'':'?');
 $('estimate55').textContent=(gap>=0?gap+' fewer':-gap+' more')+' deliveries with a sustained hold';
 $('desc55').textContent='Next 120 s · '+held.delivered+' delivered if held, '+restored.delivered+(active?' if restored at 30 s.':' if available.')+' '+held.late+' orders still open at or beyond deadline during hold.'+(held.starve?' First picker waits for a pallet at +'+held.starve+' s.':'');
 $('trend55').innerHTML='<g fill="#c0d1de" font-size="12"><path d="M30 14H366M30 51H366M30 88H366" stroke="#395068"/><text x="5" y="18">'+top+'</text><text x="9" y="91">0</text><text x="30" y="106">Now</text><text x="183" y="106">+60 s</text><text x="332" y="106">+120 s</text></g>'+line(restored,'#8de4ce','none')+line(held,'#ffc482','5 4');
 $('inspect55').href='machine.html?v=55&explode=1&model='+(unit==='SR-001'?'sort':'grab')+'&unit='+unit;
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
 svg+='<rect x="54" width="564" y="'+(sign(m)>0?22:limit)+'" height="'+(sign(m)>0?limit-22:154-limit)+'" fill="#fff0e6"/>';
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
 svg+='<polyline stroke="#517c9c" stroke-width="1.7" fill="none" points="'+raw.join(' ')+'"/>';
 if(mean.length>1)svg+='<polyline stroke="#00776b" stroke-linejoin="round" stroke-linecap="round" stroke-width="3" fill="none" points="'+mean.join(' ')+'"/>';
 for(const e of incidents){
  const i=rows.findIndex(p=>p.t===e.at);
  if(i>=0)svg+='<path d="M'+x(i)+' 18V154" stroke="#b13724"/><text fill="#a53320" text-anchor="middle" x="'+x(i)+'" y="14">Hold</text>'
 }
 rows.forEach((p,i)=>{
  const trip=bad(m,p.v);
  svg+='<circle cx="'+x(i)+'" cy="'+y(p.v)+'" r="'+(i===rows.length-1?4.5:trip?2.8:1.5)+'" fill="'+(trip?'#b13724':'#315e81')+'"><title>'+p.t+' s · '+p.v.toFixed(2)+' '+m[2]+'</title></circle>'
 });
 return svg+'</g>';
}
function graph(m){
 const last=r.series.at(-1);
 $('chart').innerHTML=trace(r.series,m,r.incidents);
 $('sample').textContent=last.v.toFixed(1)+' '+m[2];
 const eta=forecast(r);$('forecast').textContent=eta===null?'Limit '+m[4]+' '+m[2]:'5-sample trend · '+eta+' s to limit';
}
function draw(){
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
 $('state').className=held||r.phase==='Degrading'?'warn':'';
 $('effect').textContent=held?(m[1]==='SR-001'?'Sort stopped. Pickers can finish work using remaining pallets.':'CP-007 stopped. Other pickers can take queued jobs. A load already picked stays assigned.'):'Hold after '+r.dwell+' readings '+(sign(m)>0?'above ':'below ')+m[4]+' '+m[2]+'. Illustrative limit at 1 Hz.';
 $('repair').hidden=!held;$('inject').hidden=held;$('inject').disabled=!['Normal','Observed'].includes(r.phase);
 $('mode').disabled=['Degrading','Held','Observing'].includes(r.phase);
 const match=incident?.mode===r.key?incident:null;
 if(match){
  match.id=r.id+'-'+match.at;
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
 $('diagnosis').innerHTML='<h2>'+m[6]+'</h2><p>'+m[7]+'</p><p>'+m[8]+'</p><a href="machine.html?v=50&case='+(match?.id||'')+'&model='+(m[1]==='SR-001'?'sort':'grab')+'">Inspect this mesh ↗</a>';
 }
 $('logic').textContent='IF sample '+(sign(m)>0?'>':'<')+' '+m[4]+' THEN\n  count := count + 1;\nELSE count := 0; END_IF;\ntrip := count >= '+r.dwell+';\nStudy pseudocode only.';
 $('proof').textContent=r.checks.length?'Worst of 12 synthetic readings per cycle\n'+r.checks.map((a,i)=>(i+1)+'　'+a.worst.toFixed(2)+' '+m[2]+'　'+(a.pass?'Pass':'Failed')).join('\n')+'\n'+(held?'Review failed evidence before retesting.':'Observation window · 30 simulated seconds.'):'';
 $('audit').innerHTML=r.audit.slice(0,12).map(x=>'<div>'+x.t+' s　'+x.msg+'</div>').join('')||'Inject a fault to capture a trace.';
 const arrivals=3600/s.p.arrival,supply=3600*(1-s.p.reject/100)/s.p.inspect,picking=3600*s.p.crew/s.p.pick,exit=s.p.blocked?0:3600/s.p.transfer;
 const bottleneck=Math.min(supply,picking,exit);
 $('capacity53').textContent='Nominal demand '+Math.round(arrivals)+'/h · Sort '+Math.round(supply)+'/h · Picking '+Math.round(picking)+'/h · Exit '+Math.round(exit)+'/h. '+(s.p.blocked?'Exit closed.':arrivals>bottleneck?'Demand exceeds '+(supply===bottleneck?'sorting':picking===bottleneck?'picking':'exit')+' capacity.':'Demand fits nominal capacity.')+' Estimate excludes travel, charging and holds.';
 $('activity').innerHTML=s.units.map(x=>'<div><b>'+x.id+'</b><span>'+x.phase+(x.job?' · M'+x.job.id:'')+'</span><meter min="0" max="100" value="'+x.soc+'"></meter>'+x.soc+'%</div>').join('');
 $('events').innerHTML=s.events.slice(0,4).map(([t,id,msg])=>'<div>'+t+' s　'+id+'　'+msg+'</div>').join('');
}
function play(next){
 running=next;clearInterval(timer);$('pause').textContent=next?'Pause':'Play';
 if(next)timer=setInterval(()=>{if(!document.hidden){advance(r);draw()}},1000/parseInt($('speed').value))
}
function reset(){
 const params={};for(const k of Object.keys(limits))params[k]=+$('p-'+k).value;
 params.blocked=$('p-blocked').checked;
 const dwell=params.dwell;delete params.dwell;
 r=start($('mode').value,params,dwell);r.id=crypto.randomUUID();for(let i=0;i<24;i++)advance(r);
 $('note').value='';draw();play(true)
}
function tab(id){
 for(const b of $('tabs').children){$(b.dataset.tab).hidden=b.dataset.tab!==id;b.setAttribute('aria-current',b.dataset.tab===id)}
}
$('respond55').onclick=()=>{tab('fault');$('fault').scrollIntoView({block:'center'});$(r.phase==='Held'?'note':'mode').focus()};
$('tabs').onclick=e=>{if(e.target.dataset.tab)tab(e.target.dataset.tab)};
$('pause').onclick=()=>play(!running);$('speed').onchange=()=>play(running);
$('mode').onchange=()=>{r.key=$('mode').value;r.series=[];r.checks=[];r.phase='Normal';advance(r);draw()};
$('settings').onsubmit=e=>{e.preventDefault();reset();tab('fault')};
$('inject').onclick=()=>{inject(r);draw();play(true)};
$('repair').onsubmit=e=>{e.preventDefault();if(!$('note').value.trim())return;repair(r,$('note').value,$('outcome').value);$('note').value='';draw();play(true)};
$('csv53').onclick=()=>{
 const a=document.createElement('a');
 const lines=['simulation_s,signal,unit,value,limit,phase,queue,ready,delivered,reference',...r.series.map(p=>[p.t,r.key,modes[r.key][2],p.v,modes[r.key][4],p.phase,p.queue,p.stock,p.delivered,p.reference].join(','))];
 a.href=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/csv'}));a.download='simulation-'+r.key+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
$('save').onclick=()=>{
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({source:'Independent simulation',...r},null,2)],{type:'application/json'}));a.download='warehouse-shift.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
};
window.addEventListener('pagehide',()=>{try{sessionStorage.setItem('team.run.50',JSON.stringify(r))}catch{}});
tab(['#setup','#system'].includes(location.hash)?location.hash.slice(1):'fault');
let previous;try{previous=JSON.parse(sessionStorage.getItem('team.run.50'))}catch{}
if(previous?.id&&previous.series?.length&&modes[previous.key]){r=previous;$('p-blocked').checked=!!r.a.p.blocked;$('mode').value=r.key;for(const k in limits)$('p-'+k).value=r.a.p[k]??r.dwell;draw();play(false)}else reset()
})();



