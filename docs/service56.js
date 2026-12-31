(function(){
'use strict';
const parts={vacuum:'Seal kit',rail:'Power module',thermal:'Cooling kit',vision:'Optics kit',sensor:'Sensor kit',plc:'I/O module'};
function csv(text,header,max){
 if(typeof text!=='string'||text.length>32000)throw Error('Use a CSV smaller than 32,000 characters.');
 const lines=text.trim().split(/\r?\n/);
 if(lines.shift()!==header||!lines.length||lines.length>max)throw Error('Expected '+header+' and 1–'+max+' data rows.');
 return lines.map(x=>x.split(',').map(y=>y.trim()))
}
function orders(text){
 const seen=new Set();
 return csv(text,'order,arrival_s,target_s',200).map((row,i)=>{
  const [id,t,d]=row;
  if(row.length!==3||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/.test(id)||seen.has(id)||!/^\d+$/.test(t)||!/^\d+$/.test(d)||+t<1||+t>3600||+d<20||+d>300)throw Error('Check order ID, arrival (1–3600 s) and target (20–300 s) on row '+(i+2));
  seen.add(id);return {id,start:+t,target:+d}
 }).sort((a,b)=>a.start-b.start)
}
function readings(text,mode,m){
 const rows=csv(text,'asset,signal,unit,cycle,sample,value',36);
 if(rows.length!==36)throw Error('Provide 3 consecutive cycles of 12 readings each.');
 return rows.map((row,i)=>{
  const [asset,key,unit,c,j,v]=row;
  if(row.length!==6||asset!==m[1]||key!==mode||unit!==m[2]||c!==String(1+Math.floor(i/12))||j!==String(i%12+1)||!/^\-?\d+(\.\d+)?$/.test(v)||!Number.isFinite(+v)||Math.abs(+v)>1e6||(mode!=='thermal'&&+v<0)||(mode==='vision'&&+v>100))throw Error('Check channel, units, cycle, sample number and value at row '+(i+2));
  return +v
 })
}
function init(r){
 r.stock56??=Object.fromEntries(Object.keys(parts).map(k=>[k,2]));
 for(const [i,e] of r.incidents.entries()){
  e.id??=r.id+'-'+e.at;
  e.order??={number:'WO-'+String(i+1).padStart(3,'0'),status:'Open',kit:parts[e.mode],issued:0};
 }
}
function open(r){
 init(r);
 const e=r.incidents.at(-1),old=r.incidents.slice(0,-1).filter(a=>a.unit===e.unit&&a.mode===e.mode).at(-1);
 if(old){
  old.order.recurredAt=e.at;
  e.order.previous=old.id;
  if(old.order.status==='Observing')old.order.status='Recurred';
 }
}
function submit(r,m,repair,data){
 if(r.phase!=='Held')throw Error('No active hold.');
 const {note,owner,revision,kit,outcome,text}=data;
 if(!note.trim()||!owner.trim()||!revision.trim())throw Error('Record technician, component revision and intervention.');
 if(kit&&!r.stock56[r.key])throw Error('No kits left. Record receipt before issuing another kit.');
 const values=outcome==='import'?readings(text,r.key,m):null;
 if(!['stable','dip','repeat','import'].includes(outcome))throw Error('Unknown test.');
 const e=r.incidents.at(-1);
 const passed=repair(r,note,outcome,values);
 if(kit){r.stock56[r.key]--;e.order.issued++}
 Object.assign(e.repairs.at(-1),{owner:owner.trim(),revision:revision.trim(),kit:kit?parts[r.key]:null,source:values?'Imported CSV · provenance unverified':'Simulation'});
 e.order.status=passed?'Observing':'Retest required';
 if(passed)e.order.releasedAt=r.a.t;
 return passed
}
function report(r){
 const rows=new Map();
 for(const e of r.incidents)for(const t of e.repairs){
  const fields=[e.unit,e.mode,t.revision||'Unknown',t.source||'Simulation'];
  const id=JSON.stringify(fields);
  const row=rows.get(id)||{fields,attempts:0,failed:0,observed:0,returned:0};
  row.attempts++;if(!t.checks.every(x=>x.pass))row.failed++;
  else if(e.order.status==='Observed')row.observed++;
  if(t===e.repairs.at(-1)&&e.order.recurredAt)row.returned++;
  rows.set(id,row)
 }
 return [...rows.values()]
}
const api={orders,readings,init,open,submit,report,parts};
if(typeof module!=='undefined')module.exports=api;else window.Service56=api;
})();
