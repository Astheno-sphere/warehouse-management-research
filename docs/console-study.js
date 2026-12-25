// One registry for the simulated fleet. No control connection to equipment.
(function(){
'use strict';
const schema={
 arrival:['Job interval','s',4,30,9,'Demand'],pick:['Pick cycle','s',10,45,16,'Picking'],
 inspect:['Sort inspection','s',4,35,12,'Supply'],reject:['Target rejection','%',0,100,10,'Supply',5],
 capacity:['Pallet capacity','pallets',2,12,5,'Buffer'],transfer:['Exit transfer','s',2,15,5,'Dispatch'],
 reserve:['Charge threshold','%',15,50,25,'Energy'],crew:['Pickers on shift','units',1,3,3,'Dispatch'],
 charge:['Charge rate','%/s',1,5,2,'Energy'],drain:['Job drain','%/job',1,15,8,'Energy']
};
const defaults=()=>({...Object.fromEntries(Object.entries(schema).map(([key,row])=>[key,row[4]])),blocked:false});
function validate(p){
 const q=defaults();
 for(const [k,[,,lo,hi,,,step=1]] of Object.entries(schema)){
  const v=p?.[k];if(Number.isInteger(v)&&v>=lo&&v<=hi&&(v-lo)%step===0)q[k]=v;
 }
 q.blocked=p?.blocked===true;return q;
}
function conditions(air,surface,rh,kg,revision,outcome){
 if(![air,surface,rh,kg].every(Number.isFinite)||air<0||air>40||surface< -10||surface>50||rh<1||rh>100||kg<1||kg>30||!['A','B'].includes(revision)||!['stable','leak'].includes(outcome))return null;
 const gamma=Math.log(rh/100)+17.62*air/(243.12+air);
 const dew=243.12*gamma/(17.62-gamma);
 return {air,surface,rh,kg,revision,outcome,dew,wet:surface<=dew,extra:Number(surface<=dew)+Number(kg>25)};
}
function start(s,unit,loss,env){
 const u=s.units.find(x=>x.id===unit);
 if(!u||s.h||!Number.isInteger(loss)||loss<1||loss>5||s.units.indexOf(u)>=s.p.crew)return null;
 return {unit,env,loss:loss+(env?.extra||0),start:s.t,phase:'Monitoring',samples:[[s.t,62]],low:0};
}
function sample(s){
 const x=s.study;if(!x||!['Monitoring','Watch','Follow-up'].includes(x.phase))return false;
 const u=s.units.find(v=>v.id===x.unit);
 if(!u||s.h?.unit===x.unit)return false;
 const follow=x.phase==='Follow-up';
 const value=follow?(x.env?.outcome==='leak'?Math.max(0,62-4*(s.t-x.resume)):62+(s.t%3)-1):Math.max(0,62-x.loss*(s.t-x.start));
 x.samples.push([s.t,value]);if(x.samples.length>120)x.samples.shift();
 if(follow){
  x.low=value<40?x.low+1:0;
  if(x.low>=3){x.phase='Recurred';x.repeatAt=s.t;return true}
  x.completed=u.done-x.baseline;
  if(x.completed>=3)x.phase='Observed';
  return false;
 }
 x.low=value<40?x.low+1:0;x.phase=value<50?'Watch':'Monitoring';
 if(x.low<3)return false;
 x.before=x.samples.slice();x.phase='Held';x.trip=s.t;return true;
}
function release(s,proof){
 const x=s.study;
 if(!x||x.phase!=='Held'||!x.ts||proof?.ts!==x.ts||proof.unit!==x.unit||proof.mode!=='vacuum_loss'||!proof.end||!proof.noteId)return false;
 x.low=0;x.phase='Follow-up';x.baseline=s.units.find(u=>u.id===x.unit).done;x.completed=0;x.noteId=proof.noteId;x.resume=s.t;
 return true;
}
function timeline(x){
 const values=new Map([...(x?.before||[]),...(x?.samples||[])]);
 return Array.from(values).filter(([t,v])=>Number.isFinite(t)&&Number.isFinite(v)).sort((a,b)=>a[0]-b[0]);
}
if(typeof module!=='undefined'){module.exports={timeline,conditions,schema,defaults,validate,start,sample,release};return}
if(document.getElementById('guided41')){window.RobStudy={conditions,start,sample,release,defaults};return}
const get=id=>document.getElementById(id);
function read(storage,key){try{return JSON.parse(storage.getItem(key))}catch{return null}}
const recent=()=>read(sessionStorage,'warehouse.flow.1')?.s;
const ledger=()=>{const a=read(localStorage,'warehouse.incident.v1');return Array.isArray(a)?a:[]};
function persist(x){
 if(!x?.ts)return;
 const list=ledger(),row=list.find(r=>r.ts===x.ts&&r.unit===x.unit&&r.mode==='vacuum_loss');
 if(!row)return;
 row.trace=structuredClone(x);
 try{localStorage.setItem('warehouse.incident.v1',JSON.stringify(list))}catch{get('notice').textContent='Incident history could not be updated'}
}
function renderTrace(x,node){
 if(!node)return;
 if(!x){node.replaceChildren();return}
 const a=x.samples,first=a[0][0],last=a.at(-1)[0];
 const X=t=>42+Math.round(632*(t-first)/Math.max(1,last-first)),Y=v=>149-v*1.85;
 const lines=[20,40,60].map(v=>'<path stroke="'+(v===40?'#ed9762':'#304257')+'" stroke-dasharray="4 4" d="M42 '+Y(v)+'H674"/><text x="10" y="'+(Y(v)+4)+'">'+v+'</text>').join('');
 const trace=a.map(([t,v],i)=>(!i||t-a[i-1][0]>1?'M':'L')+X(t)+' '+Y(v)).join('');
 const marker='<circle cx="'+X(last)+'" cy="'+Y(a.at(-1)[1])+'" r="4" fill="#fff"/>';
 node.innerHTML='<svg viewBox="0 0 700 175" width="100%" role="img" aria-label="Illustrative vacuum magnitude in kilopascals against simulated seconds" fill="#bfd2e5" font-family="monospace" font-size="13"><rect width="700" height="175" rx="4" fill="#101c29"/>'+lines+'<path d="'+trace+'" fill="none" stroke="#6ae6cf" stroke-width="2.5"/>'+marker+'<text x="42" y="164">'+first+' s</text><text x="617" y="164">'+last+' s</text><text x="42" y="19">VACUUM MAGNITUDE / kPa</text></svg>';
 const p=document.createElement('p');
 p.textContent=x.unit+' · '+x.phase+' · '+a.at(-1)[1]+' kPa'+(x.env?' · Seal '+x.env.revision+' · '+x.env.kg+' kg · '+x.env.rh+'% RH · dew point '+x.env.dew.toFixed(1)+' °C · '+(x.env.wet?'condensation possible':'above dew point'):'')+(x.trip!=null?' · trip at '+x.trip+' s':'')+(x.resume!=null?' · '+x.completed+'/3 subsequent deliveries · simulated recovery':'');
 node.prepend(p);
}
const shell=document.querySelector('.robops-shell');
const strip=document.createElement('div');strip.className='study-strip';
if(shell)shell.after(strip);
function context(){
 const h=read(localStorage,'warehouse_halt'),s=recent(),x=s?.study;
 const line=document.createElement('span');
 const released=x?.phase==='Held'&&ledger().some(r=>r.ts===x.ts&&r.unit===x.unit&&r.noteId&&r.end);
 line.textContent=h?'HOLD  /  '+h.unit+' · '+String(h.mode).replaceAll('_',' '):released?'Release recorded · return to Fleet for follow-up':x?x.unit+'  /  '+x.phase:'No active stop';
 const link=document.createElement('a');link.href='god-panel.html#trial';link.textContent='Vacuum trial';
 const history=document.createElement('a');history.href='god-panel.html#reliability';history.textContent='Incident history';
 const origin=document.createElement('small');origin.textContent='SIMULATION';
 strip.replaceChildren(origin,line,link,history);
 if(get('studyTrace'))renderTrace(x,get('studyTrace'));
}
function controls(){
 for(const [key,[name,unit,min,max,,group,step=1]] of Object.entries(schema)){
  const input=get(key);if(!input)continue;
  Object.assign(input,{min,max,step});input.title=group+' · '+name+' ('+unit+')';
 }
}
window.RobStudy={timeline,conditions,schema,defaults,validate,start,sample,release,persist,renderTrace,context,ledger};
if(!get('operations')&&/telemetry\.html|console\.html/.test(location.pathname)){
 const box=document.createElement('section');box.className='study-signal';box.id='studyTrace';strip.after(box)
}
window.addEventListener('storage',context);window.addEventListener('pageshow',context);
controls();context();
})();
