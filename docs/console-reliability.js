// Browser-only study records. Imported signals stay in memory.
(function(){
function parseTrace(text){
 const lines=text.trim().replace(/^\uFEFF/,'').split(/\r?\n/);
 if(lines.shift()!=='time_s,value'||lines.length<2||lines.length>20000)throw Error('Use time_s,value with 2–20,000 samples.');
 let prev=-1;
 return lines.map((line,i)=>{
  const fields=line.split(',');
  const [t,v]=fields.map(Number);
  if(fields.length!==2||fields.some(x=>!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(x.trim()))||!Number.isFinite(t)||!Number.isFinite(v)||Math.abs(v)>1e12||t<0||t<=prev)throw Error('Check numeric values and increasing seconds at row '+(i+2));
  prev=t;return [t,v];
 });
}
function summarize(rows,limit){
 let peak=-Infinity,above=0,episodes=0,last=false;
 for(const [,v] of rows){peak=Math.max(peak,v);if(v>limit){above++;if(!last)episodes++}last=v>limit}
 return {peak,above,episodes};
}
function stats(list){
 const counts=new Map();let repeats=0,minutes=0,closed=0;
 for(const x of [...list].sort((a,b)=>Date.parse(a.ts)-Date.parse(b.ts))){
  const k=x.unit+' / '+x.mode;
  if(counts.get(k)?.closed)repeats++;
  counts.set(k,{n:(counts.get(k)?.n||0)+1,closed:!!x.end});
  if(x.end){minutes+=Math.max(0,Date.parse(x.end)-Date.parse(x.ts))/60000;closed++}
 }
 return {repeats,closed,mean:closed?minutes/closed:null,rank:[...counts].sort((a,b)=>b[1].n-a[1].n)};
}
function paired(a,b){
 if(a.length!==b.length||a.some(([t,v],i)=>t!==b[i][0]||v<0||v>110||b[i][1]<0||b[i][1]>110))throw Error('Use matching timestamps and 0–110 kPa magnitudes.');
 const decay=x=>(x[0][1]-x.at(-1)[1])/(x.at(-1)[0]-x[0][0]);
 const before=decay(a),after=decay(b);
 if(![before,after].every(Number.isFinite))throw Error('Check sample times.');
 return {before,after,delta:after-before};
}
function patterns(rows){
 const modes=new Map();
 for(const r of rows){
  const x=modes.get(r.mode)||{units:new Set(),n:0,A:0,B:0};
  x.units.add(r.unit);x.n++;
  const rev=r.trace?.env?.revision;if(rev==='A'||rev==='B')x[rev]++;
  modes.set(r.mode,x);
 }
 return [...modes].sort((a,b)=>b[1].units.size-a[1].units.size);
}
function screen38(a,b,limits){
 paired(a,b);
 const {floor,loss,span,gap}=limits;
 if(![floor,loss,span,gap].every(Number.isFinite)||floor<0||floor>110||loss<0||span<1||gap<=0)throw Error('Check all four screening limits.');
 const duration=a.at(-1)[0]-a[0][0];
 const maxGap=Math.max(...a.slice(1).map(([t],i)=>t-a[i][0]));
 function fit(series){
  const n=series.length,mean=series.reduce((sum,[t])=>sum+(t-series[0][0])/duration,0)/n;
  const avg=series.reduce((sum,[,v])=>sum+v,0)/n;
  let xx=0,xy=0;
  for(const [t,v] of series){
   const x=(t-series[0][0])/duration-mean;
   xx+=x*x;xy+=x*(v-avg);
  }
  return {loss:-xy/xx/duration,min:Math.min(...series.map(p=>p[1])),below:series.filter(p=>p[1]<floor).length};
 }
 const before=fit(a),after=fit(b),issues=[];
 if(a.length<5)issues.push('fewer than five samples');
 if(duration<span)issues.push('short recording');
 if(maxGap>gap)issues.push('sampling gap');
 const quality=issues.length===0;
 if(after.below)issues.push('below floor');
 if(after.loss>loss)issues.push('excess loss');
 const improved=after.loss<before.loss;
 const status=!quality?'Insufficient data':issues.length?'Review required':!improved?'No slope improvement':'Improved within limits';
 return {method:'OLS hold screen v1',limits,duration,maxGap,before,after,status,issues};
}
function dispatch39(x){
 const events=x?.dispatch||[],first=events[0];
 if(!first)return x?.frame?[x.frame.mission?'Snapshot only':'No mission at stop',true]:[null,false];
 const last=events.at(-1);
 const who=last.unit===first.from?last.unit:first.from+' → '+last.unit;
 return ['M'+first.mission+' · '+who+' · '+last.action+' · +'+(last.at-first.at)+' s',last.action==='Queued'];
}
function audit38(x,rows){
 const t=x?.trace,e=t?.env,points=t?.before||t?.samples||[];
 const repeat=x?.end&&rows.some(r=>r.unit===x.unit&&r.mode===x.mode&&Date.parse(r.ts)>Date.parse(x.end));
 const entry=x?.measurements?.at(-1),review=entry?.review;
 const item=(name,value,warn=false)=>[name,value||'No evidence',warn?'attention':value?'recorded':''];
 return [
 item('Degradation',points.length&&points.length>1?points.length+' simulated samples':null),
 item('Detection',t?.trip!=null?'Hold at '+t.trip+' s':null),
 item('Conditions',e&&e.rh!=null?e.rh+'% RH · '+e.kg+' kg':null),
 item('Dispatch',...dispatch39(x)),
 item('Incident',x?.id?'Local record':null),
 item('Intervention',x?.noteId?(x.gate?'Note + simulated gate':'Note only'):null),
 item('Revision',e?.revision?'Seal '+e.revision+' · no matched cohort':null,!!e?.revision),
 item('Repair screen',review?.status|| (entry?'Legacy endpoints only':null),!!entry&&review?.status!=='Improved within limits'),
 item('Recurrence',repeat?'Later same-unit fault':t?.phase==='Observed'?'3 simulated deliveries only':null,!!repeat)
 ];
}

function rates36(rows,hours){
 return ['A','B'].map(revision=>{
  const count=rows.filter(r=>r.mode==='vacuum_loss'&&r.trace?.env?.revision===revision).length;
  const h=hours[revision],rate=1000*count/h;
  return {revision,count,rate:h>0&&Number.isFinite(h)&&Number.isFinite(rate)?rate:null};
 });
}
function link36(rows,id,item){
 const row=rows.find(x=>x.id===id);
 if(!row||item.incident!==id)throw Error('Selection changed. Compare again.');
 const old=row.measurements||[];
 if(old.some(x=>x.beforeHash===item.beforeHash&&x.afterHash===item.afterHash))throw Error('Already attached.');
 row.measurements=[...old,item];
}
if(typeof module!=='undefined'){module.exports={screen38,audit38,rates36,link36,paired,patterns,stats,parseTrace,summarize};return}
if(document.getElementById('guided41')){window.screenHold=screen38;return}
const $=id=>document.getElementById(id),key='warehouse.incident.v1';
function read(k){try{return JSON.parse(localStorage.getItem(k))}catch{return null}}
function records(){const a=read(key);return Array.isArray(a)?a:[]}
window.recordDispatch39=function(event){
 const rows=records(),row=rows.find(x=>x.ts===event.ts&&x.unit===event.from&&x.mode===event.mode);
 if(!row||row.frame?.mission!==event.mission)return;
 const history=row.dispatch??=[];
 if(history.some(e=>e.at===event.at&&e.unit===event.unit&&e.action===event.action))return;
 history.push(event);
 try{localStorage.setItem(key,JSON.stringify(rows))}catch{if($('notice'))$('notice').textContent='Dispatch evidence could not be saved'}
};
window.captureStudy=function(h,proof,frame){
 if(!proof)window.RobStudy?.context();
 if(!h?.unit||!h.mode||!Number.isFinite(Date.parse(h.ts)))return;
 const rows=records(),id=[h.ts,h.unit,h.mode].join('|');
 let item=rows.find(x=>x.id===id);
 if(!item){item={id,unit:h.unit,mode:h.mode,ts:h.ts};rows.unshift(item)}
 else if(!proof&&(!frame||item.frame))return;
 if(frame&&!item.frame)item.frame=frame;
 if(proof&&!item.end){
  const g=read('warehouse_gate');
  item.end=new Date().toISOString();item.noteId=proof.id;
  if(g?.haltTs===h.ts&&g.unit===h.unit)item.gate={sf:g.sf,payload:g.payload,clamp:g.clamp,friction:g.friction,lift:g.lift};
 }
 try{localStorage.setItem(key,JSON.stringify(rows.slice(0,100)));if(proof)window.RobStudy?.context()}catch{if($('notice'))$('notice').textContent='Incident storage unavailable'}
};
const current=()=>read('warehouse_halt');
window.captureStudy(current());
if(!$('reliability'))return;
const view=$('reliability');
let data=[],chosen=null;
function download(name,text,type){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
function draw(){
 const limit=Number($('threshold').value);
 if(!data.length)return;
 if(!$('threshold').value.trim()||!Number.isFinite(limit)||Math.abs(limit)>1e12){$('result').textContent='Enter a numeric upper limit.';$('signal').replaceChildren();return}
 const {peak,episodes,above}=summarize(data,limit);
 const lo=Math.min(limit,...data.map(p=>p[1])),hi=Math.max(limit,peak);
 const y=v=>155-(v-lo)*130/(hi-lo||1);
 const pts=data.map(([t,v])=>[(t-data[0][0])/(data.at(-1)[0]-data[0][0])*680+10,y(v)].join(',')).join(' ');
 $('signal').innerHTML='<rect width="700" height="'+y(limit)+'" fill="#ff806a14"/><path d="M0 '+y(limit)+'h700" stroke="#ffaf78" stroke-dasharray="5 5"/><polyline points="'+pts+'" stroke="#64dcc7" stroke-width="2" fill="none"/>';
 $('result').textContent=data[0][0]+'–'+data.at(-1)[0]+' s · peak '+peak+' · '+above+' of '+data.length+' samples above limit · '+episodes+' excursions';
}
$('threshold').oninput=draw;
$('example').onclick=()=>download('signal-template.csv','time_s,value\n0,12\n1,18\n2,22\n3,14\n','text/csv');
$('upload').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;
 data=[];$('signal').replaceChildren();
 try{
  if(file.size>1000000)throw Error('Maximum file size is 1 MB.');
  const parsed=parseTrace(await file.text());if(file!==e.target.files[0])return;
  data=parsed;draw()
 }catch(err){$('result').textContent=err.message}
};
function draw38(a,b,source){
 const n=id=>$(id+'38').value===''?NaN:Number($(id+'38').value);
 const limits={floor:n('floor'),loss:n('loss'),span:n('span'),gap:n('gap')};
 const r=screen38(a,b,limits),svg=$('overlay34');
 const x=t=>44+526*(t-a[0][0])/r.duration,y=v=>176-v*1.4;
 const text=(u,v,str)=>'<text x="'+u+'" y="'+v+'" fill="#cedae4" font-size="14">'+str+'</text>';
 svg.innerHTML=[0,25,50,75,100].map(v=>text(9,y(v)+4,v)+'<path d="M44 '+y(v)+'H570" stroke="#304354"/>').join('')+
 text(7,16,'kPa')+text(48,201,'0 s')+text(478,201,r.duration.toFixed(1)+' s')+
 '<path d="M44 '+y(limits.floor)+'H570" stroke="#fa8585" stroke-dasharray="5 4"/>'+
 [a,b].map((series,i)=>'<polyline fill="none" stroke="'+(i?'#60e0ce':'#ffc26b')+'" stroke-width="2.5" points="'+series.map(([t,v])=>x(t)+','+y(v)).join(' ')+'"/>').join('');
 svg.removeAttribute('hidden');
 $('screen38').textContent=source+' · '+r.status+' · '+(r.issues.length?r.issues.join(', ')+' · ':'')+'Loss (amber → teal) '+r.before.loss.toFixed(2)+' → '+r.after.loss.toFixed(2)+' kPa/s · Post minimum '+r.after.min.toFixed(1)+' kPa · '+r.after.below+' below floor';
 return r;
}
for(const id of ['floor38','loss38','span38','gap38'])$(id).oninput=clear36;
for(const id of ['stable38','dip38'])$(id).onclick=()=>{
 clear36();
 const a=Array.from({length:21},(_,t)=>[t,62-1.6*t]);
 const b=a.map(([t])=>[t,id==='dip38'&&t>=9&&t<=11?32:62-.1*t]);
 try{draw38(a,b,'Synthetic example')}catch(e){$('screen38').textContent=e.message}
};

let target36=null,pending36=null,version36=0;
function clear36(){
 version36++;pending36=null;$('screen38').textContent='';$('attach36').disabled=true;
 $('overlay34').setAttribute('hidden','');$('comparison34').textContent='';$('link36').textContent='';
}
for(const id of ['pre34','post34'])$(id).onchange=clear36;
$('attach36').onclick=()=>{
 if(!pending36)return;
 try{
  const rows=records();
  link36(rows,target36,pending36);
  localStorage.setItem(key,JSON.stringify(rows));
  clear36();report();$('link36').textContent='Summary saved. Export the incident JSON to keep a copy.';
 }catch(e){$('link36').textContent=e.message}
};
function renderRates36(){
 const rows=rates36(records(),{A:+$('hoursA').value,B:+$('hoursB').value});
 const max=Math.max(0,...rows.map(x=>x.rate));
 $('rates36').replaceChildren(...rows.map(x=>{
  const line=document.createElement('p');
  line.textContent=x.revision+' · '+x.count+' stops · '+(x.rate===null?'Enter positive hours':x.rate.toFixed(2)+' / 1,000 h');
  if(x.rate!==null){const bar=document.createElement('progress');bar.max=max||1;bar.value=x.rate;bar.style.width='100%';line.append(bar)}
  return line;
 }));
}
$('hoursA').oninput=$('hoursB').oninput=renderRates36;
$('compare34').onclick=async()=>{
 clear36();const version=version36;

 const svg=$('overlay34'),out=$('comparison34');
 svg.setAttribute('hidden','');svg.replaceChildren();
 try{
  const files=[$('pre34').files[0],$('post34').files[0]];
  if(files.some(x=>!x||x.size>1000000))throw Error('Choose two files of up to 1 MB each.');
  const [a,b]=await Promise.all(files.map(async f=>parseTrace(await f.text())));
  if(version!==version36)return;
  const m=paired(a,b),review=draw38(a,b,"Imported CSV");
  if(target36&&records().some(r=>r.id===target36&&r.mode==='vacuum_loss')&&window.crypto?.subtle){
   const [beforeHash,afterHash]=await Promise.all(files.map(async file=>{
    const bytes=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
    return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
   }));
   if(version!==version36)return;
   pending36={review,incident:target36,source:'Operator-linked CSV, unverified',at:new Date().toISOString(),beforeHash,afterHash,samplesPerFile:a.length,startSeconds:a[0][0],endSeconds:a.at(-1)[0],lossKPaPerSecond:m};
   $('attach36').disabled=false;
   $('link36').textContent='Confirm match with '+target36.split('|').join(' · ')+(beforeHash===afterHash?' · Files are identical.':'');
  }else $('link36').textContent='Attachment requires a selected vacuum incident and browser hashing support.';

  out.textContent='Mean net loss · before (amber) '+m.before.toFixed(3)+' · after (teal) '+m.after.toFixed(3)+' · change '+m.delta.toFixed(3)+' kPa/s. Endpoints only, no automatic release.';
 }catch(e){if(version===version36)out.textContent=e.message}
};
let timer42;
function stop42(){clearInterval(timer42);timer42=null;$('play42').textContent='Replay samples'}
function replay42(row){
 stop42();
 const signal=row?.trace,points=window.RobStudy.timeline(signal);
 $('scrub42').hidden=!points.length;
 if(!points.length){$('archivedTrace').replaceChildren();return}
 const slider=$('cursor42');
 slider.max=slider.value=points.length-1;
 function show(){
  const i=+slider.value,t=points[i][0];
  const event=(row.dispatch||[]).filter(d=>d.at<=t).at(-1);
  $('at42').textContent='T + '+t+' s · '+points[i][1]+' kPa'+(event?' · M'+event.mission+' '+event.action+' '+event.unit:'');
  const phase=t===signal.trip?'Hold':t===signal.repeatAt?'Recurrence':t>signal.resume?'Follow-up':'Monitoring';
  window.RobStudy.renderTrace({unit:signal.unit,phase,env:signal.env,samples:points.slice(0,i+1)},$('archivedTrace'));
 }
 slider.oninput=()=>{stop42();show()};
 $('play42').onclick=()=>{
  if(timer42){stop42();return}
  if(+slider.value>=points.length-1)slider.value=0;
  show();$('play42').textContent='Pause replay';
  timer42=setInterval(()=>{
   if(+slider.value>=points.length-1){stop42();return}
   slider.value=+slider.value+1;show();
  },250);
 };
 show();
}
function report(){
 window.captureStudy(current());
 const rows=records(),a=stats(rows);
 const selected=rows.find(r=>r.id===chosen)||rows[0];
 if(target36!==(selected?.id||null)){clear36();target36=selected?.id||null}
 renderRates36();
 $('metrics').replaceChildren(...[['Recorded stops',rows.length],['Released',a.closed],['Repeat stops',a.repeats],['Mean to release',a.mean===null?'—':a.mean.toFixed(1)+' min']].map(([k,v])=>{
  const d=document.createElement('div'),n=document.createElement('strong');n.textContent=v;d.append(k,n);return d
 }));
 $('patterns34').replaceChildren(...patterns(rows).map(([mode,v])=>{
  const d=document.createElement('p');d.textContent=mode.replaceAll('_',' ')+' · '+v.units.size+' units · '+v.n+' stops · seal A '+v.A+' / B '+v.B;return d
 }));
 $('rank').replaceChildren(...a.rank.slice(0,6).map(([k,v])=>{
  const d=document.createElement('div'),bar=document.createElement('progress');bar.max=rows.length;bar.value=v.n;d.append(k.replaceAll('_',' ')+' · '+v.n,bar);return d
 }));
 $('cases').replaceChildren(...rows.map(x=>{
  const b=document.createElement('button');b.textContent=x.unit+' · '+x.mode.replaceAll('_',' ')+' · '+new Date(x.ts).toLocaleString();
  b.setAttribute('aria-pressed',String(x===selected));b.onclick=()=>{chosen=x.id;report()};return b
 }));
 replay42(selected);
 $('bundle').disabled=!selected;
 const audit=audit38(selected,rows);
 $('steps38').replaceChildren(...audit.map(([name,value,state],i)=>{
  const d=document.createElement('div'),title=document.createElement('strong');
  title.textContent='0'+(i+1)+'  '+name;d.className=state;d.append(title,value);return d
 }));
 $('next38').textContent=selected?selected.unit+' · '+selected.mode.replaceAll('_',' ')+' · '+selected.ts+' · '+(selected.mode!=='vacuum_loss'?'Choose a vacuum incident for the full study.':!selected.end?'Record the intervention in Repair lab.':!selected.measurements?.length?'Compare matched traces below.':'Review the attached screen and recurrence history.'):'Run a vacuum trial in Fleet or explore the examples below.';
 if(!selected){$('proof').textContent='No stops recorded yet. Open Fleet, choose a robot and simulate a halt.';return}
 const x=selected,f=x.frame,g=x.gate;
 const active=current(),open=active?.ts===x.ts&&active.unit===x.unit&&active.mode===x.mode;
 const again=rows.slice().sort((a,b)=>Date.parse(a.ts)-Date.parse(b.ts)).find(r=>x.end&&r.unit===x.unit&&r.mode===x.mode&&Date.parse(r.ts)>Date.parse(x.end));
 $('proof').textContent=[x.unit+' / '+x.mode.replaceAll('_',' '),'Reported  '+x.ts,
 f?'Fleet snapshot  '+f.t+' s · '+f.waiting+' waiting · '+f.shipped+' delivered · '+f.stock+' pallets':'Fleet snapshot unavailable',
 ...(x.dispatch||[]).map(d=>d.at+' s  M'+d.mission+' · '+d.unit+' · '+d.action),
 g?'Study gate  SF '+g.sf+' · '+g.payload+' kg · clamp '+g.clamp+' N · friction '+g.friction:'No matching gate recorded',
 ...(x.measurements||[]).map(m=>'CSV · '+m.samplesPerFile+' pairs · change '+Number(m.lossKPaPerSecond?.delta).toFixed(3)+' kPa/s · operator linked'),
 x.noteId?'Repair note  '+x.noteId:'No release evidence',
 x.end?'Released  '+x.end:open?'Active halt':'Release unconfirmed',
 x.end?(again?'Same fault reported again':'No later match in retained history. Effectiveness unknown.'):''].join('\n');
 $('bundle').onclick=()=>download('incident-study.json',JSON.stringify({source:'browser simulation',incident:x,evidenceReview:audit,repeat:again?.ts||null},null,2),'application/json');
}
function route(){
 const repair=location.hash==='#repair',show=repair||location.hash==='#reliability';
 view.hidden=!show;$('operations').hidden=show;
 for(const a of document.querySelectorAll('.robops-shell a[href^="god-panel"]')){
  if(a.hash===(show?'#reliability':''))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')
 }
 if(show)report();else stop42();
 if(repair){if(!$('screen38').textContent)$('dip38').onclick();$('paired34').scrollIntoView()}
}
window.addEventListener('hashchange',route);
window.addEventListener('storage',e=>{if(!view.hidden&&[key,'warehouse_halt'].includes(e.key))report()});
window.addEventListener('pageshow',route);route();
})();

