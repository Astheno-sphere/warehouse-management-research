(function(){
'use strict';
const node=typeof module!=='undefined';
const study=node?require('./console-study.js'):window.RobStudy;
const flow=node?require('./console-flow.js'):{initial,tick};
const screen=node?require('./console-reliability.js').screen38:window.screenHold;
const limits={floor:40,loss:.5,span:10,gap:1};
function simulate(config,note=''){
 const {surface,rh,kg,outcome}=config;
 const env=study.conditions(18,surface,rh,kg,'A',outcome==='leak'?'leak':'stable');
 if(!env||!['stable','leak','dip'].includes(outcome))throw Error('Check conditions');
 const s=flow.initial(),unit=s.units[0].id,dispatch=[],frames=[],tests=[];
 const report=e=>dispatch.push(e);
 const trial=study.start(s,unit,2,env);
 s.study=trial;
 // Stage the first pallet two ticks before the hold to exercise travel handoff.
 s.stock=0;s.p.inspect=Math.floor(22/trial.loss)+2;s.p.reject=0;
 function record(v){
  frames.push({t:s.t,kPa:v,phase:trial.phase,waiting:s.queue.length,shipped:s.shipped,stock:s.stock,
   sort:s.status||"Ready",robots:s.units.map(u=>({id:u.id,job:u.job?.id,phase:s.h?.unit===u.id?'Held':u.phase,done:u.done}))});
 }
 record(62);
 while(s.t<30){
  flow.tick(s,report);
  const stop=study.sample(s);
  if(stop){
   trial.ts='T+'+s.t;s.h={unit,ts:trial.ts,mode:'vacuum_loss'};
  }
  record(trial.samples.at(-1)[1]);if(stop)break;
 }
 const incident={...s.h,trip:trial.trip,env,mission:s.units[0].job?.id,trace:trial.before};
 while(s.t<trial.trip+30){flow.tick(s,report);record(null)}
 const service=s.t;
 const result={source:'Independent synthetic replay',config,incident,dispatch,frames,service,tests,note:note.trim(),limits,decision:'Awaiting intervention'};
 if(!result.note)return result;
 // Matched bench cycles are separate from warehouse time.
 for(let cycle=1;cycle<=3;cycle++){
  const before=[],after=[];
  for(let t=0;t<=20;t++){
   const jitter=.15*Math.sin(t+cycle);
   before.push([t,62-(1.5+.05*cycle)*t+jitter]);
   after.push([t,outcome==='dip'&&cycle===2&&t>=9&&t<=11?32:62-(.06+.02*cycle)*t+jitter]);
  }
  tests.push({cycle,before,after,review:screen(before,after,limits)});
 }
 if(tests.some(t=>t.review.status!=='Improved within limits')){
  result.decision='Bench failure · hold retained';return result;
 }
 const proof={...s.h,noteId:'SIM-01',end:'T+'+service};
 if(!study.release(s,proof))throw Error('Missing matching intervention');
 s.h=null;
 while(s.t<service+300&&trial.phase==='Follow-up'){
  flow.tick(s,report);
  if(study.sample(s))s.h={unit,mode:'vacuum_loss',ts:'T+'+s.t};
  record(trial.samples.at(-1)[1]);
 }
 result.followUp={phase:trial.phase,completed:trial.completed,repeat:trial.repeatAt};
 result.decision=trial.phase==='Recurred'?'Leak returned · hold restored':trial.phase==='Observed'?'Three deliveries observed':'Observation incomplete';
 return result;
}
if(node){module.exports={simulate};return}
const $=id=>document.getElementById(id);
const names=['Vacuum loss','Detection','Conditions','Reassignment','Incident','Intervention','Seal revisions','Bench checks','Recurrence'];
let run,stage=0,time=0,timer,cycle=0;
const buttons=names.map((name,i)=>{
 const b=document.createElement('button');b.textContent='0'+(i+1)+'　'+name;b.onclick=()=>go(i);$('steps').append(b);return b;
});
function pause(){clearInterval(timer);timer=null;$('play').textContent='Play'}
function reset(){
 if(['surface','humidity','load'].some(id=>!$(id).value||!$(id).checkValidity())){$('error').textContent='Enter a surface from −10 to 50 °C, humidity 1–100% and payload 1–30 kg.';return}
 $('error').textContent='';$('note').value='';cycle=0;
 run=simulate({surface:+$('surface').value,rh:+$('humidity').value,kg:+$('load').value,outcome:$('outcome').value});go(0);
}
function go(i){
 pause();stage=i;const t=run.incident.trip;
 time=[Math.max(1,t-4),t,t,t+2,t,run.service,0,0,run.frames.length-1][i];
 buttons.forEach((b,j)=>{b.disabled=j>5&&!run.note;b.setAttribute('aria-current',j===i?'step':'false')});
 if($('steps').scrollWidth>$('steps').clientWidth)$('steps').scrollLeft=buttons[i].offsetLeft-buttons[0].offsetLeft;
 $('service').hidden=i!==5;$('prev').disabled=!i;$('next').hidden=i===5&&!run.note;
 $('next').textContent=i===8?'Restart replay':'Next · '+names[i+1];
 $('title').textContent='0'+(i+1)+' / '+names[i];
 const e=run.incident.env;
 $('explain').textContent=[
 'CP-007 starts at 62 kPa. The simulated loss is '+(2+e.extra)+' kPa/s. Drag the time cursor to inspect a sample.',
 'Three consecutive readings below 40 kPa trigger a hold at '+t+' s. The dashed line marks the threshold.',
 'Air 18 °C · dew point '+e.dew.toFixed(1)+' °C. '+(e.wet?'Condensation possible.':'Surface above dew point.')+' These are model assumptions, not a root cause diagnosis.',
 'The first pallet arrives during the final approach to the hold. Follow mission M1 from CP-007 to its replacement.',
 'The incident freezes the triggering samples and operating conditions. Export the run for the complete event sequence.',
 'Document the simulated intervention. The bench screen runs only after a note is recorded.',
 'Seal A and replacement B under matching synthetic inputs. Three paired cycles illustrate a comparison, not a fleet-wide revision effect.',
 'All three cycles must improve, stay at or above 40 kPa and lose at most 0.5 kPa/s. The screen also checks duration and sample gaps.',
 run.decision+'. '+(run.followUp?.repeat?'Reopen the investigation and inspect the operating conditions.':run.followUp?'A short observation cannot establish long-term reliability.':'No return to service. Investigate the failed cycle and retest.')
 ][i];
 if(i===6||i===7){cycle=i===7&&run.config.outcome==='dip'?1:0;time=10}
 draw();
}
function lanes43(){
 const frames=run.frames,scale=555/frames.length;
 const palette={Held:'#c64a32',Charging:'#426dc0',Travel:'#00897d',Pick:'#00897d',Stack:'#00897d',Transfer:'#00897d',Delivered:'#00897d',Inspecting:'#00897d'};
 const labels=[...frames[0].robots.map(u=>u.id),'SR-001'];
 const rows=labels.map((id,i)=>{
  const y=6+23*i;
  let row='<text x="0" y="'+(y+12)+'" font-size="14" fill="#263d55">'+id+'</text>';
  let start=0;
  const phase=j=>i===3?frames[j].sort:frames[j].robots[i].phase;
  for(let j=1;j<=frames.length;j++){
   if(j<frames.length&&phase(j)===phase(start))continue;
   row+='<rect x="'+(77+start*scale)+'" y="'+y+'" width="'+(j-start)*scale+'" height="15" fill="'+(palette[phase(start)]||'#dbe3eb')+'"><title>'+phase(start)+' · '+start+'–'+(j-1)+' s</title></rect>';
   start=j;
  }
  return row+'<text x="639" y="'+(y+12)+'" font-size="13" fill="#24405b">'+(i===3?frames[time].stock+' ready':frames[time].robots[i].job?'M'+frames[time].robots[i].job:'—')+'</text>';
 }).join('');
 const cursor=77+(time+.5)*scale;
 return '<svg viewBox="0 0 700 100" role="img" aria-label="Picker and Sort activity with shared time cursor">'+rows+'<path d="M'+cursor+' 2v95" stroke="#0d2038" stroke-width="2"/></svg>Teal · working　 Red · hold　 Blue · charge　 Grey · waiting';
}
function draw(){
 const bench=stage===6||stage===7;
 $('lanes43').innerHTML=bench?'':lanes43();
 const a=bench?run.tests[cycle].before:run.frames.map(f=>[f.t,f.kPa]);
 const last=a.length-1,f=run.frames[time];
 $('time').max=last;$('time').value=time;
 $('clock').textContent=(bench?'Cycle '+(cycle+1)+' · ':'T + ')+time+' s';
 const X=t=>50+620*t/last,Y=v=>205-2.72*v;
 const label=(x,y,v,c='#bbcedc')=>'<text x="'+x+'" y="'+y+'" fill="'+c+'" font-size="15">'+v+'</text>';
 const line=(d,c,w=1)=>'<path d="'+d+'" stroke="'+c+'" stroke-width="'+w+'" fill="none"/>';
 function curve(points,c){
  let d='',pen=false;
  for(const [t,v] of points){if(v===null){pen=false;continue}d+=(pen?'L':'M')+X(t)+' '+Y(v);pen=true}
  return line(d,c,3)
 }
 const b=bench?run.tests[cycle].after:null;
 let svg=label(12,20,'kPa')+label(72,20,bench?'A / before':'Vacuum magnitude',bench?'#ffc277':'#62dfce')+label(280,20,bench?'B / after':'', '#62dfce');
 for(const v of [0,20,40,60])svg+=label(15,Y(v)+5,v)+line('M50 '+Y(v)+'H670',v===40?'#eb8f74':'#324859');
 if(!bench){
  const x=X(run.incident.trip),end=X(run.service);
  svg+='<rect x="'+x+'" y="30" width="'+(end-x)+'" height="175" fill="#e5a654" opacity=".12"/>'+label(x+4,67,'Hold','#ffc277');
 }
 svg+=curve(a,bench?'#ffc277':'#62dfce')+(bench?curve(b,'#62dfce'):'');
 for(let i=0;i<=5;i++){const t=Math.round(i*last/5);svg+=label(X(t)-10,230,t+'s')}
 svg+=line('M'+X(time)+' 30V209','#f3fbff');
 for(const points of bench?[a,b]:[a])if(points[time][1]!==null)svg+='<circle cx="'+X(time)+'" cy="'+Y(points[time][1])+'" r="5" fill="#fff"/>';
 $('graph').innerHTML=svg;
 const val=v=>v===null?'No sample':v.toFixed(1)+' kPa';
 const cells=bench?[['Before',val(a[time][1])],['After',val(b[time][1])],['Below floor',run.tests[cycle].review.after.below]]:[['Vacuum',val(f.kPa)],['Waiting',f.waiting],['Delivered',f.shipped]];
 $('values').innerHTML=cells.map(([k,v])=>'<div>'+k+'<strong>'+v+'</strong></div>').join('');
 const table=(head,rows)=>'<table><thead><tr>'+head.map(k=>'<th>'+k+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
 const e=run.incident.env;
 let html=table(['Picker','Mission','State','Done'],f.robots.map(u=>[u.id,u.job?'M'+u.job:'—',u.phase,u.done]));
 if(stage===2)html=table(['Input','Value','Added loss'],[['Surface',e.surface+' °C',e.wet?'1 kPa/s':'0'],['Payload',e.kg+' kg',e.kg>25?'1 kPa/s':'0'],['Humidity',e.rh+'%','Via dew point']]);
 if(stage===3)html+=table(['Time','M1','Action'],run.dispatch.filter(d=>d.at<=time).map(d=>[d.at+' s',d.unit,d.action]));
 if(stage===4||stage===1)html=table(['Trigger window','Magnitude','Below floor'],run.incident.trace.slice(-4).map(([t,v])=>[t+' s',v+' kPa',v<40?'Yes':'No']));
 const activeCycle=cycle+1;
 if(bench)html=table(['Cycle','A · kPa/s','B · kPa/s','B minimum','Screen'],run.tests.map(({cycle,review:r})=>['<button aria-pressed="'+(cycle===activeCycle)+'" data-cycle="'+cycle+'">'+cycle+'</button>',r.before.loss.toFixed(2),r.after.loss.toFixed(2),r.after.min.toFixed(1),r.status]))+'<p>Choose a cycle to replay it. Least-squares loss over 20 s at 1 Hz. Synthetic bench time is separate from fleet time.</p>';
 $('context').innerHTML=html;
}
$('context').onclick=e=>{if(e.target.dataset.cycle){cycle=+e.target.dataset.cycle-1;draw()}};
$('play').onclick=()=>{
 if(timer){pause();return}
 if(time>=+$('time').max)time=0;
 $('play').textContent='Pause';timer=setInterval(()=>{time++;draw();if(time>=+$('time').max)pause()},1000/parseInt($('speed').value));
};
$('speed').onchange=()=>{if(timer){pause();$('play').click()}};
$('time').oninput=()=>{pause();time=+$('time').value;draw()};
$('prev').onclick=()=>go(stage-1);$('next').onclick=()=>stage===8?reset():go(stage+1);
$('reset').onclick=$('apply').onclick=reset;
$('example').onclick=()=>{$('note').value='Simulated seal A replaced with B. Inspected contact surface and reseated hose.'};
$('service').onsubmit=e=>{
 e.preventDefault();if(!$('note').value.trim())return;
 run=simulate(run.config,$('note').value);go(6);
};
$('save').onclick=()=>{
 const url=URL.createObjectURL(new Blob([JSON.stringify(run,null,2)],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download='CP-007-study.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
reset();
})();
