// Discrete, deterministic teaching model. One lane per picker and one shared exit.
function initial(){
 return {t:0,stock:2,good:0,reject:0,sort:0,shipped:0,created:0,queue:[],owner:null,
  h:null,events:[],p:{arrival:9,inspect:12,reject:10,pick:16,blocked:false},
  units:['CP-007','CP-014','CP-003'].map(id=>({id,age:0,done:0,soc:90,wait:0,job:null,phase:'Idle'}))};
}
function event(s,id,msg){s.events.unshift([s.t,id,msg]);s.events.length=Math.min(60,s.events.length)}
function tick(s){
 const {p,units}=s;
 if(s.t++%p.arrival===0)s.queue.push({id:++s.created,start:s.t});
 if(s.h?.unit==='SR-001')s.status='Held';
 else if(s.stock>=5)s.status='Buffer full';
 else{
  s.status='Inspecting';
  if(++s.sort>=p.inspect){
   s.sort=0;
   const fail=((s.good+s.reject)*37+13)%100<p.reject;
   if(fail)s.reject++;else{s.good++;s.stock++}
   event(s,'SR-001',fail?'Pallet diverted':'Pallet accepted');
  }
 }
 for(const u of [...units].sort((a,b)=>a.done-b.done)){
  if(s.h?.unit===u.id){u.phase='Held';continue}
  if(!u.job){
   if(u.soc<=25||u.charging){
    u.phase='Charging';u.soc+=2;u.charging=u.soc<89;continue;
   }
   if(!s.queue.length){u.phase='Idle';continue}
   if(!s.stock){u.phase='Await pallet';u.wait++;continue}
   s.stock--;u.job=s.queue.shift();u.duration=p.pick;u.age=0;
   event(s,u.id,'Assigned M'+u.job.id);
  }
  if(u.age<u.duration){
   u.phase=u.age<4?'Travel':u.age<u.duration-3?'Pick':'Stack';u.age++;
   if(u.age===u.duration)u.ready=s.t;
  }else u.phase='Queue exit';
 }
 const candidates=units.filter(u=>u.phase==='Queue exit').sort((a,b)=>a.ready-b.ready);
 if(!s.owner&&candidates.length&&!p.blocked)s.owner=candidates[0].id;
 for(const u of candidates){
  if(s.owner!==u.id||p.blocked){u.wait++;u.phase=p.blocked?'Exit closed':'Queue exit';continue}
  u.phase='Transfer';
  if(++u.age>=u.duration+5){
   event(s,u.id,'M'+u.job.id+' delivered · '+(s.t-u.job.start+1)+' s');
   s.shipped++;u.done++;u.soc-=8;u.job=null;u.age=0;u.phase='Delivered';s.owner=null;
  }
 }
}
if(typeof module!=='undefined')module.exports={initial,tick};
else{
 const $=id=>document.getElementById(id),key='warehouse.flow.1';
 let s=initial(),frames=[],index=-1,run=true,selected='CP-007';
 try{const saved=JSON.parse(sessionStorage.getItem(key));if(saved){s=saved.s;frames=saved.frames}}catch{}
 const held=()=>{try{return JSON.parse(localStorage.getItem('warehouse_halt'))}catch{return null}};
 function sync(){
  const h=held();
  if(JSON.stringify(h)===JSON.stringify(s.h))return;
  event(s,h?.unit||s.h?.unit,h?'Halt · '+h.mode:'Shared halt cleared');
  s.h=h;if(h)selected=h.unit;
  index=-1;record();
 }
 function record(){
  const snapshot=structuredClone({...s,queue:null,waiting:s.queue.length,events:s.events.slice(0,8)});
  frames.push(snapshot);if(frames.length>181)frames.shift();
  try{sessionStorage.setItem(key,JSON.stringify({s,frames}))}catch{$('notice').textContent='Session storage unavailable'}
  paint();
 }
 function paint(){
  const f=index<0?frames.at(-1):frames[index];
  const units=f.units.map(u=>({...u,phase:f.h?.unit===u.id?'Held':u.phase}));
  const sort=f.h?.unit==='SR-001'?'Held':f.status||'Ready';
  const focus=units.find(u=>u.id===selected);
  const locked=index>=0;
  $('time').textContent=(locked?'History':'Simulation')+' · '+f.t+' s';
  $('play').textContent=locked?'Return to current':run?'Pause':'Run';
  $('reset').disabled=locked;$('step').disabled=locked;$('params').disabled=locked;
  $('cursor').max=frames.length-1;$('cursor').value=locked?index:frames.length-1;
  $('stats').innerHTML=[['Delivered',f.shipped],['Open jobs',f.created-f.shipped],['Ready pallets',f.stock+' / 5'],['Diverted',f.reject],['Exit',f.p.blocked?'Closed':f.owner||'Free']].map(([l,v])=>'<div>'+l+'<strong>'+v+'</strong></div>').join('');
  const color=u=>u.phase==='Held'?'#ff806a':/Queue|closed|Await/.test(u.phase)?'#ffc26b':'#60e0ce';
  $('lanes').innerHTML=units.map(u=>{
   const x=!u.job?3:u.age<4?3+u.age*11:u.age<=u.duration?47:47+(u.age-u.duration)*10;
   return '<button data-unit="'+u.id+'" aria-pressed="'+(selected===u.id)+'" style="--ink:'+color(u)+'"><b>'+u.id+'</b><span class="rail"><i style="left:'+x+'%"></i></span><span>'+u.phase+'</span></button>'
  }).join('')+'<button data-unit="SR-001" aria-pressed="'+(selected==='SR-001')+'"><b>SR-001</b><progress max="'+f.p.inspect+'" value="'+f.sort+'"></progress><span>'+sort+'</span></button>';
  $('detail').textContent=selected+' / '+(focus?(focus.job?'M'+focus.job.id+' · ':'')+focus.phase+' · '+focus.soc+'% battery · '+focus.done+' delivered · '+focus.wait+' s waiting':sort+' · '+f.good+' accepted · '+f.reject+' diverted');
  $('fault').disabled=locked||!!s.h||(!focus&&selected!=='SR-001');
  $('fault').textContent=focus?'Simulate vacuum loss':'Simulate pallet reject';
  $('halt').textContent=f.h?f.h.unit+' · '+f.h.mode+' · held':'No open halt';
  $('why').textContent=f.p.blocked?'Exit closed. Transfers pause and work accumulates.':f.owner&&f.owner===f.h?.unit?'Held unit retains the exit reservation.':units.some(u=>u.phase==='Await pallet')?'Pickers are waiting for accepted pallets. Compare inspection time and reject rate.':f.waiting?f.waiting+' jobs waiting for a free picker.':'All arriving jobs allocated.';
  $('events').replaceChildren(...f.events.map(([t,id,m])=>{const row=document.createElement('div');row.textContent=t+'s  ·  '+id+'  /  '+m;return row}));
  for(const [k,v] of Object.entries(f.p)){
   if(k==='blocked')$(k).checked=v;
   else{$(k).value=v;$(k+'Out').textContent=v+(k==='reject'?'%':' s')}
  }
  const history=frames.slice(0,locked?index+1:frames.length).slice(-90);
  const max=Math.max(5,...history.map(a=>a.waiting));
  $('trend').innerHTML=['waiting','stock'].map((k,i)=>'<polyline fill="none" stroke="'+(i?'#60e0ce':'#ffc26b')+'" stroke-width="2.5" points="'+history.map((a,j)=>[j*7,92-a[k]*84/max].join(',')).join(' ')+'"/>').join('');
  $('scale').textContent='0–'+max+' · '+history[0].t+'–'+f.t+' s';
 }
 function advance(){sync();tick(s);record()}
 $('play').onclick=()=>{if(index>=0){index=-1;run=false}else run=!run;paint()};
 $('step').onclick=()=>{run=false;advance()};
 $('cursor').oninput=e=>{run=false;index=+e.target.value;paint()};
 $('lanes').onclick=e=>{const b=e.target.closest('button');if(b){selected=b.dataset.unit;paint()}};
 $('params').onchange=e=>{const a=e.target;if(!(a.id in s.p))return;s.p[a.id]=a.id==='blocked'?a.checked:+a.value;event(s,'Study',a.id+' → '+s.p[a.id]);record()};
 $('fault').onclick=()=>{
  if(index>=0||held())return;
  try{localStorage.setItem('warehouse_halt',JSON.stringify({unit:selected,mode:selected==='SR-001'?'pallet_reject':'vacuum_loss',state:'HALTED',ts:new Date().toISOString()}));sync()}
  catch{$('notice').textContent='Cannot share halt with repair lab'}
 };
 $('download').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({source:'simulation',frames},null,2)],{type:'application/json'}));a.download='fleet-history.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
 $('reset').onclick=()=>{if(index>=0)return;s=initial();frames=[];s.h=held();record()};
 window.addEventListener('storage',sync);window.addEventListener('pageshow',sync);
 sync();record();setInterval(()=>{if(run&&!document.hidden)advance()},500);
}
