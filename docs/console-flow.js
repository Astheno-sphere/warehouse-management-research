const Ops43=typeof module!=='undefined'?require('./operations.js'):window.Ops43;
const Study31=typeof module!=="undefined"?require("./console-study.js"):window.RobStudy;
// Discrete, deterministic teaching model. One lane per picker and one shared exit.
function initial(){
 return {t:0,stock:2,good:0,reject:0,sort:0,shipped:0,created:0,queue:[],owner:null,
  h:null,events:[],p:Study31.defaults(),
  units:['CP-007','CP-014','CP-003'].map(id=>({id,age:0,done:0,soc:90,wait:0,job:null,phase:'Idle'}))};
}
function event(s,id,msg){s.events.unshift([s.t,id,msg]);s.events.length=Math.min(60,s.events.length)}
function due(job){return job.start+(job.target??60)-1}
function tick(s,report=()=>{}){
 function log(u,action){
  for(const stop of u.job.stops||[])report({...stop,action,unit:u.id,at:s.t});
 }
 const {p,units}=s;Ops43.state(s);
 s.t++;
 if(s.schedule){
  while(s.schedule[s.created]?.start===s.t){
   const order=s.schedule[s.created++];
   s.queue.push({id:s.created,external:order.id,start:s.t,target:order.target})
  }
 }else if((s.t-1)%p.arrival===0)s.queue.push({id:++s.created,start:s.t,target:s.ops.target});
 if(s.h?.unit==='SR-001')s.status='Held';
 else if(s.stock>=p.capacity)s.status='Buffer full';
 else{
  s.status='Inspecting';
  if(++s.sort>=p.inspect){
   s.sort=0;
   const fail=((s.good+s.reject)*37+13)%100<p.reject;
   if(fail)s.reject++;else{s.good++;s.stock++}
   event(s,'SR-001',fail?'Pallet diverted':'Pallet accepted');
  }
 }
 if(s.ops.policy==='deadline')s.queue.sort((a,b)=>due(a)-due(b)||a.id-b.id);
 for(const u of [...units].sort((a,b)=>Ops43.compare(s,a,b))){
  if(s.h?.unit===u.id){
   const returnable=u.phase==='Travel'&&s.owner!==u.id;
   if(u.job&&s.h.ts&&!(u.job.stops||[]).some(x=>x.ts===s.h.ts&&x.from===u.id)){
    const stop={ts:s.h.ts,from:u.id,mission:u.job.id,mode:s.h.mode};
    (u.job.stops??=[]).push(stop);
    report({...stop,unit:u.id,at:s.t,action:returnable?'Queued':'Retained'});
   }
   if(u.job&&returnable){
    event(s,u.id,'Returned unpicked M'+u.job.id+' to queue');
    s.queue.unshift(u.job);s.stock++;u.job=null;u.age=0;
   }
   u.phase='Held';continue
  }
  if(!u.job){
   if(units.indexOf(u)>=p.crew){u.phase="Off shift";continue}
   if(Ops43.standby(s,u))continue;
   if(u.soc<=p.reserve||u.charging){
    u.phase='Charging';u.soc=Math.min(100,u.soc+p.charge);u.charging=u.soc<89;continue;
   }
   if(!s.queue.length){u.phase='Idle';continue}
   if(!s.stock){u.phase='Await pallet';u.wait++;continue}
   s.stock--;u.job=s.queue.shift();u.duration=p.pick;u.age=0;
   log(u,'Assigned');
   event(s,u.id,'Assigned M'+u.job.id);
  }
  if(u.age<u.duration){
   u.phase=u.age<4?'Travel':u.age<u.duration-3?'Pick':'Stack';u.age++;
   if(u.age===u.duration)u.ready=s.t;
  }else u.phase='Queue exit';
 }
 const candidates=units.filter(u=>u.phase==='Queue exit').sort((a,b)=>
  (s.ops.policy==='deadline'?due(a.job)-due(b.job):0)||a.ready-b.ready);
 if(!s.owner&&candidates.length&&!p.blocked)s.owner=candidates[0].id;
 for(const u of candidates){
  if(s.owner!==u.id||p.blocked){u.wait++;u.phase=p.blocked?'Exit closed':'Queue exit';continue}
  u.phase='Transfer';u.transfer??=p.transfer;
  if(++u.age>=u.duration+(u.transfer||p.transfer)){
   event(s,u.id,'M'+u.job.id+' delivered · '+(s.t-u.job.start+1)+' s');
   log(u,"Delivered");Ops43.delivered(s,u);
   if(u.job.external)(s.receipts??={})[u.job.id]={at:s.t,unit:u.id,external:u.job.external};
   s.shipped++;u.done++;u.transfer=null;u.soc-=p.drain;u.job=null;u.age=0;u.phase='Delivered';s.owner=null;
  }
 }
 Ops43.account(s);
}
function floorView(f,units,sort,selected,routes,heat){
 const mint='#60e0ce',amber='#ffc26b',red='#ff806a';
 const label=(x,y,t,c='#a4bacb',size=15)=>'<text x="'+x+'" y="'+y+'" fill="'+c+'" font-size="'+size+'">'+t+'</text>';
 const box=(x,y,w,h,fill,stroke='none',r=4)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'" stroke="'+stroke+'"/>';
 const path=(d,c,w,dash='')=>'<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="'+w+'" stroke-dasharray="'+dash+'"/>';
 let svg='<defs><pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#233648"/></pattern></defs>'+box(0,0,800,370,'url(#dots)');
 svg+=label(20,28,'SORT / INFEED')+label(186,28,'GRAB / BATTERY')+label(374,28,'PICK FACES')+label(671,28,'DISPATCH');
 const sc=sort==='Held'?red:sort==='Buffer full'?amber:mint;
 svg+='<g data-unit="SR-001">'+box(16,72,148,219,'#132332',selected==='SR-001'?mint:'#34495c',9)+label(30,100,'SR-001',sc,19)+label(30,116,sort,sc,13);
 for(let i=0;i<f.p.capacity;i++)svg+=box(31+i*120/f.p.capacity,169,120/f.p.capacity-3,26,i<f.stock?mint:'#304357');
 svg+=label(31,223,f.stock+' / '+f.p.capacity+' ready')+box(31,246,117,6,'#314355')+box(31,246,117*Math.min(1,f.sort/f.p.inspect),6,sc)+'</g>';
 svg+='<image href="sort-plan.svg" x="24" y="119" width="132" height="40" pointer-events="none"/>';
 const exit=f.p.blocked?red:f.owner?mint:'#52697b';
 svg+=box(689,143,93,76,'#122535',exit)+label(701,173,'GATE',exit)+label(701,198,f.p.blocked?'Closed':f.owner||'Free','#fff');
 let markers='';
 units.forEach((u,i)=>{
  const y=86+i*98, ink=u.phase==='Held'?red:/Queue|closed|Await/.test(u.phase)?amber:mint;
  const transfer=Math.max(0,u.age-(u.duration||0))/(u.transfer||f.p.transfer);
  const x=!u.job?235:u.age<=4?235+u.age*50:u.age<=u.duration?435+Math.max(0,u.age-u.duration+3)*48:579+Math.min(1,transfer)*83;
  const cy=y+(181-y)*Math.min(1,transfer*1.06);
  const d='M184 '+y+'H579L666 181H690';
  svg+=path(d,'#1c3040',27);
  if(routes)svg+=path(d,selected===u.id?ink:'#607887',1.6,'7 6');
  for(let j=0;j<9;j++){
   const left=315+j*30;
   for(const top of [y-42,y+23]){
    svg+=box(left,top,27,18,'#243748','#486074',1)+box(left+3,top+3,10,12,'#40586c')+box(left+15,top+3,9,12,'#334b60');
   }
  }
  if(u.job)svg+=label(697,y===184?246:y+5,'M'+u.job.id,ink,16);
  if(heat)svg+='<g opacity="'+Math.min(.85,u.wait/Math.max(1,f.t))+'">'+box(184,y-16,410,32,amber)+'</g>';
  svg+=label(184,y-24,u.id,ink,16)+label(253,y-24,Math.round(u.soc)+'%', '#c8d7e4',14)+label(186,y+38,heat?u.wait+' s wait':u.phase,'#dce6ef',13);
  markers+='<g data-unit="'+u.id+'" transform="translate('+x+' '+cy+')"><title>'+u.id+' · '+u.phase+'</title>'+box(-24,-16,48,32,'#0f2030',ink,3)+'<image href="grab-plan.svg" x="-13" y="-20" width="26" height="40" transform="rotate(90)"/>'+(selected===u.id?path('M-25 20H25',ink,3):'')+'</g>';
 });
 return svg+markers+label(20,351,'SIM / '+f.t+' s')+label(200,351,'Queue  '+(f.waiting??f.queue.length),amber)+label(407,351,'Delivered  '+f.shipped,mint)+label(641,351,'Diverted  '+f.reject);
}
function sensitivity(f){
 const rows=[];
 for(const inspect of [5,9,12,18,30])for(const pick of [10,16,22,30,45]){
  const n=structuredClone(f);
  n.queue=Array.from({length:Math.min(f.waiting,600)},(_,i)=>({id:-i,start:f.t}));
  Object.assign(n.p,{inspect,pick});
  for(let i=0;i<600;i++)tick(n);
  rows.push({inspect,pick,delivered:n.shipped-f.shipped,open:n.created-n.shipped});
 }
 return rows;
}
function compare(f){
 return [['Current',{}],['Faster Sort',{inspect:Math.max(4,f.p.inspect-5)}],['Faster pick',{pick:Math.max(10,f.p.pick-5)}],['Fewer rejects',{reject:Math.max(0,f.p.reject-10)}],['Clear exit',{blocked:false}],['Faster transfer',{transfer:Math.max(2,f.p.transfer-2)}]].map(([name,overrides])=>{
 const n=structuredClone(f);n.p={...n.p,...overrides};
 n.queue=Array.from({length:Math.min(f.waiting,600)},(_,i)=>({id:-i,start:f.t}));
 for(let j=0;j<600;j++)tick(n);
 return {name,done:n.shipped-f.shipped,open:n.created-n.shipped};
 });
}
function outlook(f){
 const n=structuredClone(f);n.queue=Array.from({length:Math.min(120,f.waiting)},(_,i)=>({id:-i,start:f.t}));
 const base=n.shipped;
 for(let i=0;i<120;i++)tick(n);
 return n.shipped-base;
}
// Isolated replay uses the same detector without persisting or releasing a hold.
function preview35(loss,env){
 const model=initial();
 model.study=Study31.start(model,model.units[0].id,loss,env);
 if(!model.study)return null;
 while(model.t<30){model.t++;if(Study31.sample(model))break}
 return model.study;
}
function chart35(loss,env){
 const ref=preview35(loss,null),run=preview35(loss,env);
 if(!ref||!run)return '';
 const end=Math.max(ref.trip,run.trip,1),x=t=>50+520*t/end,y=v=>16+(65-v)*2.2;
 const line=(r,color,dash)=>'<polyline fill="none" stroke="'+color+'" stroke-linejoin="round" stroke-width="2.4" stroke-dasharray="'+dash+'" points="'+r.samples.map(([t,v])=>x(t)+','+y(v)).join(' ')+'"/><circle cx="'+x(r.trip)+'" cy="'+y(r.samples.at(-1)[1])+'" r="3.6" fill="'+color+'"/>';
 return '<strong>Vacuum loss</strong> · Time to simulated hold'+
 '<svg class="loss61" viewBox="0 0 600 182" role="img" aria-label="Vacuum magnitude versus elapsed seconds"><g fill="#c4d4e5" font-size="15">'+
 [60,50,40,30,20,10].map(v=>'<path d="M50 '+y(v)+'H570" stroke="'+(v===40?'#efaa55':'#344758')+'"/><text x="14" y="'+(y(v)+5)+'">'+v+'</text>').join('')+
 '<text x="10" y="14">kPa</text><text x="415" y="65" fill="#ffc476">40 kPa threshold</text>'+
 [0,Math.floor(end/2),end].map(t=>'<text text-anchor="middle" x="'+x(t)+'" y="175">'+t+' s</text>').join('')+
 line(ref,'#a7bed0','6 5')+line(run,'#70e3cc','0')+'</g></svg>'+
 '<span style="color:#55dfc6">━ Selected conditions '+run.trip+' s</span>　┄ Base loss '+ref.trip+' s · '+(ref.trip===run.trip?'Traces overlap':Math.abs(ref.trip-run.trip)+(run.trip<ref.trip?' s earlier':' s later'));
}
if(typeof module!=='undefined')module.exports={initial,tick,outlook,compare,floorView,sensitivity,preview35,chart35};
else if(!document.getElementById('guided41')){
 const $=id=>document.getElementById(id),key='warehouse.flow.1';
 let routes=true,heat=false,rollback=null;
 let s=initial(),frames=[],index=-1,run=true,selected='CP-007';
 try{const saved=JSON.parse(sessionStorage.getItem(key));if(saved){s=saved.s;frames=saved.frames;if(s.units.some(u=>u.id===saved.selected)||saved.selected==="SR-001")selected=saved.selected}}catch{}
 for(const state of [s,...frames])state.p=Study31.validate(state.p);
 const held=()=>{try{return JSON.parse(localStorage.getItem('warehouse_halt'))}catch{return null}};
 function sync(){
  const h=held();
  if(h&&h.ts!==s.h?.ts)window.captureStudy?.(h,null,{t:s.t,waiting:s.queue.length,stock:s.stock,shipped:s.shipped,parameters:{...s.p},mission:s.units.find(u=>u.id===h.unit)?.job?.id||null});
  if(JSON.stringify(h)===JSON.stringify(s.h))return;
  if(s.study?.phase==='Held'&&!h){
   const proof=Study31.ledger().find(r=>r.ts===s.study.ts&&r.unit===s.study.unit);
   if(Study31.release(s,proof))event(s,s.study.unit,'Release recorded · observe 3 deliveries');
   else s.study.phase='Release unconfirmed';
   Study31.persist(s.study);
  }else if(h&&s.study&&h.ts!==s.study.ts&&['Monitoring','Watch','Follow-up','Held'].includes(s.study.phase)){
   s.study.phase='Interrupted';Study31.persist(s.study);
  }
  event(s,h?.unit||s.h?.unit,h?'Halt · '+h.mode:'Shared halt cleared');
  s.h=h;if(h)selected=h.unit;
  index=-1;record();Study31.context();
 }
 function record(){
  const snapshot=structuredClone({...s,demand:Ops43.summary(s),queue:null,head:s.queue.slice(0,4).map(({id,start,target})=>({id,start,target})),waiting:s.queue.length,events:s.events.slice(0,8)});
  frames.push(snapshot);if(frames.length>181)frames.shift();
  try{sessionStorage.setItem(key,JSON.stringify({s,frames,selected}))}catch{$('notice').textContent='Session storage unavailable'}
  paint();
 }
 function paint(){
  $('sensitivity').hidden=true;
  const f=index<0?frames.at(-1):frames[index];
  const units=f.units.map(u=>({...u,phase:f.h?.unit===u.id?'Held':u.phase}));
  const sort=f.h?.unit==='SR-001'?'Held':f.status||'Ready';
  const focus=units.find(u=>u.id===selected);
  const locked=index>=0;
  if(focus)$('unit43').value=selected;
  Ops43.paint(f,locked,(id,action,value)=>{
   if(index>=0)return;
   if(Ops43.command(s,id,action,value)){event(s,id||'Fleet',s.ops.actions[0].action);record()}
  });
  $('unit43').onchange=()=>{selected=$('unit43').value;paint()};
  const testing=['Monitoring','Watch','Follow-up'].includes(f.study?.phase);
  $('start31').disabled=locked||!!s.h||!focus||testing||units.indexOf(focus)>=f.p.crew;
  $('load31').disabled=locked||testing;
  $('climate34').disabled=locked||testing;
  $('loss31').disabled=locked||testing;
  $('start31').textContent=focus?'Start trial · '+selected:'Select a picker';
  $('trialState').textContent=locked?'Historical sample · controls locked':f.h?'Preview only during a stop. Adjust the conditions below to compare hold times. In Repair lab, review the checks, save a study note and use Simulate restart after PASS.':testing?'Monitoring '+f.study.unit+' · watch the trace and mission status.':f.study?.phase==='Observed'?'Three deliveries observed. Review the incident history.':'Simulate a falling vacuum signal on an on-shift picker.';
  Study31.renderTrace(f.study,$('liveTrace'));
  $('export31').onclick=()=>{
   const file=document.createElement('a');
   file.href=URL.createObjectURL(new Blob([JSON.stringify({schema:'fleet-study/1',parameters:f.p,dispatch:{policy:f.ops?.policy||'balanced',target:f.ops?.target||60}},null,2)],{type:'application/json'}));
   file.download='fleet-settings.json';file.click();setTimeout(()=>URL.revokeObjectURL(file.href),1000)
  };
  const work=[...(f.head||[]).map(j=>[j,'Waiting']),...units.filter(u=>u.job).map(u=>[u.job,u.id])];
  $('open47').replaceChildren(...work.sort(([a],[b])=>due(a)-due(b)).map(([job,who])=>{
   const item=document.createElement('div'),age=due(job)-f.t;
   item.className=age<0?'late':'';
   item.textContent='M'+job.id+' · '+who+' · '+(age<0?-age+' s overdue':age+' s left');
   return item;
  }));
  if(f.waiting>4)$('open47').append('Plus '+(f.waiting-4)+' further waiting jobs');
  $('time').textContent=(locked?'History':'Simulation')+' · '+f.t+' s';
  $('play').textContent=locked?'Return to current':run?'Pause':'Run';
  $('reset').disabled=locked||!!s.h;
  $('sweep').disabled=['Monitoring','Watch'].includes(f.study?.phase);$('step').disabled=locked;$('params').disabled=locked;
  $('cursor').max=frames.length-1;$('cursor').value=locked?index:frames.length-1;
  $('stats').innerHTML=[['Delivered',f.shipped],['Open jobs',f.created-f.shipped],['Ready pallets',f.stock+' / '+f.p.capacity],['Diverted',f.reject],['Exit',f.p.blocked?'Closed':f.owner||'Free']].map(([l,v])=>'<div>'+l+'<strong>'+v+'</strong></div>').join('');
  const color=u=>u.phase==='Held'?'#ff806a':/Queue|closed|Await/.test(u.phase)?'#ffc26b':'#60e0ce';
  $('lanes').innerHTML=units.map(u=>{
   const x=!u.job?3:u.age<4?3+u.age*11:u.age<=u.duration?47:47+(u.age-u.duration)*50/(u.transfer||f.p.transfer);
   return '<button data-unit="'+u.id+'" aria-pressed="'+(selected===u.id)+'" style="--ink:'+color(u)+'"><b>'+u.id+'</b><span class="rail"><i style="left:'+x+'%"></i></span><span>'+u.phase+'</span></button>'
  }).join('')+'<button data-unit="SR-001" aria-pressed="'+(selected==='SR-001')+'"><b>SR-001</b><progress max="'+f.p.inspect+'" value="'+f.sort+'"></progress><span>'+sort+'</span></button>';
  $('detail').textContent=selected+' / '+(focus?(focus.job?'M'+focus.job.id+' · ':'')+focus.phase+' · '+focus.soc+'% battery · '+focus.done+' delivered · '+focus.wait+' s waiting':sort+' · '+f.good+' accepted · '+f.reject+' diverted');
  $('fault').disabled=locked||!!s.h||(!focus&&selected!=='SR-001');
  $('fault').textContent=focus?'Simulate vacuum loss':'Simulate pallet reject';
  $('halt').textContent=f.h?f.h.unit+' · '+f.h.mode+' · held':'No open halt';
  $('why').textContent=f.p.blocked?'Exit closed. Transfers pause and work accumulates.':f.owner&&f.owner===f.h?.unit?'Held unit retains the exit reservation.':units.some(u=>u.phase==='Await pallet')?'Pickers are waiting for accepted pallets. Compare inspection time and reject rate.':f.waiting?f.waiting+' jobs waiting for a free picker.':'All arriving jobs allocated.';
  const end=locked?index:frames.length-1;
  $('floor').innerHTML=floorView(f,units,sort,selected,routes,heat);
  $('assetList').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.unit===selected));
  $('reason').textContent=f.h?f.h.unit+' held · '+String(f.h.mode).replaceAll('_',' '):$('why').textContent;
  $('stamp').textContent=f.t+' s';
  $('mission').textContent=focus?.job?'Assigned job M'+focus.job.id+' · '+(f.t-focus.job.start+1)+' s since arrival · '+focus.duration+' s planned pick cycle':focus?'No active job':'Observed diversion rate · '+(f.good+f.reject?(100*f.reject/(f.good+f.reject)).toFixed(1)+'%':'No samples');
  $('sweep').onclick=()=>{
   run=false;paint();
   const rows=sensitivity(f),max=Math.max(...rows.map(r=>r.delivered)),min=Math.min(...rows.map(r=>r.delivered));
   $('origin30').textContent='From '+f.t+' s · deliveries in 10 simulated minutes. Rows show Sort seconds, columns show pick seconds. Darker cells mean more deliveries. Holds and current jobs carry over.';
   $('matrix30').innerHTML=['Sort / Pick',10,16,22,30,45].map(x=>'<b>'+x+'</b>').join('')+rows.map(r=>{
    const v=(r.delivered-min)/Math.max(1,max-min);
    return (r.pick===10?'<b>'+r.inspect+' s</b>':'')+'<span title="'+r.open+' open jobs" style="background:hsl(222 68% '+(96-61*v)+'%);color:'+(v>.57?'white':'#0d203e')+'">'+r.delivered+'</span>';
   }).join('');
   $('csv30').onclick=()=>{
    const a=document.createElement('a');
    const csv=['sort_seconds,pick_seconds,delivered,open_jobs',...rows.map(r=>[r.inspect,r.pick,r.delivered,r.open].join(','))].join('\n');
    a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='capacity-simulation.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
   };
   $('sensitivity').hidden=false;$('sensitivity').scrollIntoView({block:'start'});
  };
  $('forecast').innerHTML='<small>IF CONDITIONS CONTINUE / 120 s</small><br><b>'+outlook(f)+' deliveries</b>';
  if(['Monitoring','Watch'].includes(f.study?.phase))$('forecast').textContent='Forecast paused during fault injection.';
  $('incident').textContent=f.h?'Review the active fault and record repair evidence before releasing the unit.':'Select a unit and test how a fault affects dispatch.';
  $('context').textContent=locked?'Historical snapshot. Links open the current study.':'Current shared study · no hardware control';
  $('mode').disabled=locked||!!s.h;
  $('presets').querySelectorAll('button').forEach(b=>b.disabled=locked);
  const family=focus?'grab':'sort';
  if($('mode').dataset.family!==family){
   $('mode').dataset.family=family;
   $('mode').replaceChildren(...(focus?['vacuum_loss','case_drop','motor_overheat','scanner_occlusion','scanner_false_stop','throughput_miss','peak_surge','fresh_chain_drift','frozen_condensation','case_crush','battery_swap']:['pallet_reject','mixed_pallet']).map(k=>new Option(k.replaceAll('_',' '),k)));
  }
  const faultLabel=()=>$('fault').textContent='Halt '+selected+' · '+$('mode').value.replaceAll('_',' ');
  $('mode').onchange=faultLabel;faultLabel();
  const last=frames.findLastIndex((a,i)=>i<=end&&a.h&&(!i||frames[i-1].h?.ts!==a.h.ts));
  $('jump').disabled=last<0;$('jump').onclick=()=>review(last);
  $('events').replaceChildren(...f.events.map(([t,id,m])=>{
   const row=document.createElement('button');row.textContent=t+'s  ·  '+id+'  /  '+m;
   const j=frames.findLastIndex((a,i)=>i<=end&&a.t===t&&a.events.some(e=>e[1]===id&&e[2]===m&&e[0]===t));
   row.disabled=j<0;row.onclick=()=>{if(units.some(u=>u.id===id)||id==='SR-001')selected=id;review(j)};return row;
  }));
  for(const [k,v] of Object.entries(f.p)){
   if(k==='blocked')$(k).checked=v;
   else{$(k).value=v;$(k+'Out').textContent=v+(['capacity','crew','charge','drain'].includes(k)?'':['reject','reserve'].includes(k)?'%':' s')}
  }
  const history=frames.slice(0,locked?index+1:frames.length).slice(-90);
  window.Shift46.paint(f,locked,selected,history,j=>review(end-history.length+1+j));
  $('planRows').replaceChildren();
  $('undo46').hidden=!rollback;
  $('undo46').disabled=locked||$('plan46').disabled||!!rollback&&Object.keys(rollback.to).some(k=>s.p[k]!==rollback.to[k]);
 }
 function change(to,undo=false){
  if(index>=0||$('plan46').disabled)return;
  const keys=Object.keys(to);
  const from=Object.fromEntries(keys.map(k=>[k,s.p[k]]));
  rollback=undo?null:{from,to};
  Object.assign(s.p,to);
  const text=(undo?'Reverted ':'Applied ')+keys.map(k=>k+' '+from[k]+' → '+to[k]).join(', ')+' at '+s.t+' s';
  event(s,'Planning',text);$('planNote').textContent=text;record();
 }
 $('undo46').onclick=()=>{if(rollback)change(rollback.from,true)};
 $('horizon47').onchange=()=>{$('planRows').replaceChildren();$('planNote').textContent='Run the comparison for the new horizon.'};
 $('plan46').onclick=()=>{
  if(index>=0)return;
  run=false;paint();
  const {comparePlans,labels}=window.Shift46;
  const rows=comparePlans(s,+$('horizon47').value,window.Shift46.bench);
  const peak=Math.max(1,...rows.map(r=>r.done));
  $('planNote').textContent='Starting at '+s.t+' s · projection only. Apply a setting and resume to observe the result.';
  $('planRows').innerHTML='<table><thead><tr><th>Change</th><th>Delivered</th><th>On time</th><th>Peak queue</th><th>Queue job·s</th><th>Open</th><th>Simulation</th></tr></thead><tbody>'+
   rows.map((r,i)=>{
    const key=Object.keys(r.patch)[0];
    return '<tr><th>'+r.name+'</th><td><progress max="'+peak+'" value="'+r.done+'"></progress>'+r.done+'</td><td>'+r.onTime+'</td><td>'+r.peak+'</td><td>'+r.waiting+'</td><td>'+r.open+'</td><td>'+(i?'<button data-i="'+i+'">'+(r.name==='Bench proposal'?'Apply proposal':labels[key]+' '+s.p[key]+' → '+r.patch[key])+'</button>':'Baseline')+'</td></tr>';
   }).join('')+'</tbody></table>';
  $('planRows').onclick=e=>{
   const r=rows[e.target.dataset.i];if(!r||run)return;
   change(r.patch);
  };
 };
 function advance(){
  sync();tick(s,window.recordDispatch39);
  const before=s.study?.completed;
  if(Study31.sample(s)){
   let x=s.study;
   if(x.phase==='Recurred'){
    Study31.persist(x);
    x=s.study={unit:x.unit,phase:'Held',parent:x.ts,trip:s.t,env:{...x.env,outcome:"stable"},samples:x.samples.filter(p=>p[0]>x.resume),low:0};
   }
   x.ts=new Date().toISOString();
   try{
    if(held())throw Error('Concurrent stop');
    localStorage.setItem('warehouse_halt',JSON.stringify({unit:x.unit,mode:'vacuum_loss',state:'HALTED',ts:x.ts}));
   }catch{x.phase='Interrupted';run=false;$('notice').textContent='Could not save hold. Trial paused.';record();return}
   sync();Study31.persist(x);return
  }
  if(before!==s.study?.completed){Study31.persist(s.study);Study31.context()}
  record()
 }
 $('load31').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
   if(file.size>4096)throw Error();
   const data=JSON.parse(await file.text()),p=data.parameters,q=Study31.validate(p);
   if(data.schema!=='fleet-study/1'||Object.keys(q).length!==Object.keys(p).length||Object.keys(q).some(k=>p[k]!==q[k])||$('load31').disabled)throw Error();
   const dispatch=data.dispatch===undefined?null:Ops43.configuration(data.dispatch);
   if(dispatch)Object.assign(Ops43.state(s),dispatch);
   s.p=q;event(s,'Study','Loaded validated settings');record();$('notice').textContent='Study settings loaded';
  }catch{$('notice').textContent='Settings rejected. Use a complete fleet-study/1 export within the slider limits.'}
  e.target.value='';
 };
 let zoom35=false;
 $('zoom35').onclick=()=>{
  zoom35=!zoom35;
  $('floor').classList.toggle('zoom35',zoom35);
  $('zoom35').setAttribute('aria-pressed',zoom35);
 };
 function climate34(){
  const num=id=>$(id).value===''?NaN:Number($(id).value);
  const env=Study31.conditions(num('air34'),num('surface34'),num('rh34'),num('kg34'),$('rev34').value,$('outcome34').value);
  $('preview35').innerHTML=env?chart35(+$('loss31').value,env):'';
  $('risk34').textContent=env?'Dew point '+env.dew.toFixed(1)+' °C · '+(env.wet?'Condensation possible':'Surface above dew point')+' · modelled loss '+(+$('loss31').value+env.extra)+' kPa/s':'Enter values inside the listed ranges.';
  return env
 }
 $('climate34').oninput=climate34;$('loss31').onchange=climate34;climate34();
 $('start31').onclick=()=>{
  if(index>=0||held()||$('start31').disabled)return;
  const env=climate34();
  if(!env)return;
  const trial=Study31.start(s,selected,+$('loss31').value,env);if(!trial)return;
  s.study=trial;run=true;event(s,selected,'Vacuum trial started');record();Study31.context();
 };
 $('play').onclick=()=>{if(index>=0){index=-1;run=false}else run=!run;paint()};
 $('step').onclick=()=>{run=false;advance()};
 $('cursor').oninput=e=>{run=false;index=+e.target.value;paint()};
 $('lanes').onclick=e=>{const b=e.target.closest('button');if(b){selected=b.dataset.unit;paint()}};
 $('params').oninput=e=>{
  const a=e.target;if(a.type!=='range')return;
  s.p[a.id]=+a.value;record();
 };
 $('params').onchange=e=>{const a=e.target;if(!(a.id in s.p))return;s.p[a.id]=a.id==='blocked'?a.checked:+a.value;event(s,'Study',a.id+' → '+s.p[a.id]);record()};
 $('fault').onclick=()=>{
  if(index>=0||held())return;
  try{localStorage.setItem('warehouse_halt',JSON.stringify({unit:selected,mode:$('mode').value,state:'HALTED',ts:new Date().toISOString()}));sync()}
  catch{$('notice').textContent='Cannot share halt with repair lab'}
 };
 $('download').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({source:'simulation',frames},null,2)],{type:'application/json'}));a.download='fleet-history.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
 $('reset').onclick=()=>{if(index>=0)return;s=initial();frames=[];rollback=null;$('planNote').textContent='';s.h=held();record();Study31.context()};
 window.addEventListener('storage',sync);window.addEventListener('pageshow',sync);
 function review(i){if(i<0)return;run=false;index=i;paint()}
 $('assetList').innerHTML=[...s.units.map(u=>u.id),'SR-001'].map(id=>'<button data-unit="'+id+'">'+id+'</button>').join('');
 $('assetList').onclick=$('floor').onclick=e=>{const a=e.target.closest('[data-unit]');if(a){selected=a.dataset.unit;if(selected!=='SR-001')$('unit43').value=selected;paint()}};
 $('routes').onclick=()=>{$('routes').setAttribute('aria-pressed',routes=!routes);paint()};
 $('heat').onclick=()=>{$('heat').setAttribute('aria-pressed',heat=!heat);paint()};
 $('presets').onclick=e=>{
  const k=e.target.dataset.p;if(!k||index>=0)return;
  s.p={...initial().p,...({rush:{arrival:4},sort:{inspect:30,reject:35},exit:{blocked:true}}[k]||{})};
  event(s,'Study','Preset · '+k);record()
 };
 let timer;
 function speed(){clearInterval(timer);timer=setInterval(()=>{if(run&&!document.hidden&&!$('operations').hidden)advance()},1000/parseInt($('rate').value))}
 $('rate').onchange=speed;
 $('close30').onclick=()=>{$('sensitivity').hidden=true;$('sweep').focus()};
 $('traceLink').onclick=()=>setTimeout(()=>$('trace30').scrollIntoView(),80);
 document.querySelector('a[href="#sweep"]').onclick=e=>{e.preventDefault();$('sweep').click()};
 sync();record();speed();
 if(window.Shift46.bench&&location.hash==='#plans')$('plan46').click();
}
