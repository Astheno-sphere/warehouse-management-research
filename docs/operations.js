// Discrete fleet accounting. Counters start on the first instrumented tick.
(function(){
function state(s){
 return s.ops??={since:s.t,policy:'balanced',target:60,kits:3,actions:[],orders:[],completed:0,onTime:0,elapsed:0,available:0,planned:0,working:0,sortTime:0,sortHeld:0};
}
function audit(s,unit,action){
 const o=state(s);
 o.actions.unshift({at:s.t,unit,action});
 o.actions.length=Math.min(60,o.actions.length);
}
function command(s,id,action,value){
 const o=state(s),u=s.units.find(x=>x.id===id);
 if(action==='policy'&&['balanced','energy','leastWait','deadline'].includes(value)){
  o.policy=value;audit(s,'Fleet','Dispatch · '+value);return true;
 }
 if(action==='target'&&Number.isInteger(value)&&value>=20&&value<=300){
  o.target=value;audit(s,'Fleet','New orders · '+value+' s');return true;
 }
 if(!u)return false;
 if(action==='service'&&!u.service&&o.kits>0){
  u.service={id:'WO-'+(o.orders.length+1),unit:id,requested:s.t,remaining:30};
  o.kits--;o.orders.push(u.service);audit(s,id,u.service.id+' · filter kit reserved');return true;
 }
 if(action==='charge'&&!u.topup&&!u.charging&&u.soc<100){
  u.topup=true;audit(s,id,'Charge after current mission');return true;
 }
 if(action==='restock'&&o.kits<10){o.kits++;audit(s,'Stores','Received one filter kit');return true}
 return false;
}
function standby(s,u){
 if(u.service){
  const order=u.service;
  if(order.started==null){order.started=s.t;audit(s,u.id,order.id+' · service started')}
  u.phase='Service';
  if(--order.remaining===0){
   order.end=s.t;u.lastService=u.done;
   Object.assign(s.ops.orders.find(x=>x.id===order.id),order);
   audit(s,u.id,order.id+' · simulated service complete');u.service=null;
  }else Object.assign(s.ops.orders.find(x=>x.id===order.id),order);
  return true;
 }
 if(u.topup){
  u.phase='Charging';u.soc=Math.min(100,u.soc+s.p.charge);
  if(u.soc>=100){u.topup=false;u.charging=false;audit(s,u.id,'Charge complete')}
  return true;
 }
 return false;
}
function compare(s,a,b){
 const policy=s.ops.policy;
 if(policy==='energy')return b.soc-a.soc||a.done-b.done;
 if(policy==='leastWait')return a.wait-b.wait||a.done-b.done;
 return a.done-b.done;
}
function configuration(data){
 const policy=data?.policy,target=data?.target;
 if(!['balanced','energy','leastWait','deadline'].includes(policy)||![30,60,120,180].includes(target))throw Error('Invalid dispatch settings');
 return {policy,target};
}
function account(s){
 const o=s.ops;
 o.sortTime++;if(s.status==='Held')o.sortHeld++;
 s.units.forEach((u,i)=>{
  if(i>=s.p.crew&&!u.job)return;
  o.planned++;
  if(!['Held','Service','Charging','Off shift'].includes(u.phase))o.available++;
  if(['Travel','Pick','Stack','Transfer','Delivered'].includes(u.phase))o.working++;
  if(u.phase==='Charging')u.chargeSeconds=(u.chargeSeconds||0)+1;
  if(u.phase==='Held'){
   u.holdSeconds=(u.holdSeconds||0)+1;
   if(!u.activeStop)u.activeStop=s.t;
  }else if(u.activeStop){
   u.closedSeconds=(u.closedSeconds||0)+s.t-u.activeStop;
   u.closures=(u.closures||0)+1;u.activeStop=null;
  }
  if(u.phase==='Delivered')u.discharge=(u.discharge||0)+s.p.drain;
 });
}
function delivered(s,u){
 const o=s.ops,age=s.t-u.job.start+1;
 if(u.job.target){
  o.completed++;o.elapsed+=age;if(age<=u.job.target)o.onTime++;
 }
}
function summary(s){
 const jobs=[...s.queue,...s.units.map(u=>u.job).filter(Boolean)];
 return {late:jobs.filter(j=>j.target&&s.t-j.start+1>j.target).length,
 oldest:jobs.length?s.t-jobs.reduce((v,j)=>Math.min(v,j.start),s.t)+1:0};
}
const api={configuration,state,command,standby,compare,account,delivered,summary};
if(typeof module!=='undefined'){module.exports=api;return}
window.Ops43=api;
const $=id=>document.getElementById(id);
const pct=(a,b)=>b?Math.round(a*100/b)+'%':'—';
api.paint=(f,locked,issue)=>{
 const o=f.ops||state({t:f.t}),q=f.demand||{};
 const rows=f.units.map(u=>{
  const phase=f.h?.unit===u.id?'Held':u.phase;
  const flag=phase==='Held'?'Stop':u.service?'Service':u.soc<=f.p.reserve?'Low charge':u.done-(u.lastService||0)>=20?'Filter due':phase;
  return '<tr><th>'+u.id+'</th><td><meter value="'+u.soc+'" min="0" max="100" low="'+f.p.reserve+'" optimum="100"></meter> '+Math.round(u.soc)+'%</td><td>'+flag+'</td><td>'+u.done+'</td></tr>';
 });
 $('robots43').innerHTML=rows.join('');
 $('kpi43').innerHTML=[['On time',pct(o.onTime,o.completed)],['Available',pct(o.available,o.planned)],['Working',pct(o.working,o.planned)],['Sort uptime',pct(o.sortTime-o.sortHeld,o.sortTime)]].map(([k,v])=>'<div>'+k+'<b>'+v+'</b></div>').join('');
 $('alerts43').textContent=[f.h?'Stop · '+f.h.unit:'',f.p.blocked?'Exit closed':'',q.late?q.late+' overdue':'',!o.kits?'No kits left':''].filter(Boolean).join('  /  ')||'No active exceptions';
 $('alerts43').className=f.h||f.p.blocked||q.late||!o.kits?'attention':'';
 $('ages43').textContent='Oldest open '+(q.oldest||0)+' s · Mean delivery '+(o.completed?(o.elapsed/o.completed).toFixed(1)+' s':'—')+' · '+o.completed+' timed jobs';
 const unit=f.units.find(u=>u.id===$('unit43').value)||f.units[0];
 $('detail43').textContent=unit.id+' · '+(unit.chargeSeconds||0)+' s charging · '+(unit.holdSeconds||0)+' s held · '+(unit.done-(unit.lastService||0))+'/20 jobs since service';
 $('reliability44').textContent='Mean closed hold '+(unit.closures?(unit.closedSeconds/unit.closures).toFixed(1)+' s':'—')+' · '+(unit.closures||0)+' closed · '+((unit.discharge||0)/100).toFixed(2)+' equivalent battery cycles';
 $('supplies43').textContent=o.kits+' kits left';
 $('order43').textContent=unit.service?unit.service.id+' · '+unit.service.remaining+' s left':'Schedule service';
 $('charge43').textContent=unit.topup?'Charge requested':'Charge to 100%';
 $('policy43').value=o.policy;$('target43').value=String(o.target);
 for(const id of ['order43','charge43','supply43','policy43','target43'])$(id).disabled=locked;
 $('order43').disabled=locked||!!unit.service||!o.kits;
 $('charge43').disabled=locked||!!unit.topup||unit.charging||unit.soc>=100;
 $('supply43').disabled=locked||o.kits>=10;
 $('log43').textContent=o.actions.slice(0,6).map(a=>a.at+' s · '+a.unit+' · '+a.action).join('\n')||'No interventions recorded.';
 $('order43').onclick=()=>issue(unit.id,'service');
 $('charge43').onclick=()=>issue(unit.id,'charge');
 $('supply43').onclick=()=>issue(unit.id,'restock');
 $('policy43').onchange=()=>issue(null,'policy',$('policy43').value);
 $('target43').onchange=()=>issue(null,'target',+$('target43').value);
};
})();
