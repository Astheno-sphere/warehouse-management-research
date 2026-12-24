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
if(typeof module!=='undefined'){module.exports={paired,patterns,stats,parseTrace,summarize};return}
const $=id=>document.getElementById(id),key='warehouse.incident.v1';
function read(k){try{return JSON.parse(localStorage.getItem(k))}catch{return null}}
function records(){const a=read(key);return Array.isArray(a)?a:[]}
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
$('compare34').onclick=async()=>{
 const svg=$('overlay34'),out=$('comparison34');
 svg.setAttribute('hidden','');svg.replaceChildren();
 try{
  const files=[$('pre34').files[0],$('post34').files[0]];
  if(files.some(x=>!x||x.size>1000000))throw Error('Choose two files of up to 1 MB each.');
  const [a,b]=await Promise.all(files.map(async f=>parseTrace(await f.text())));
  const m=paired(a,b);
  out.textContent='Mean net loss · before (amber) '+m.before.toFixed(3)+' · after (teal) '+m.after.toFixed(3)+' · change '+m.delta.toFixed(3)+' kPa/s. Endpoints only, no automatic release.';
  svg.removeAttribute('hidden');
  svg.innerHTML=[a,b].map((x,i)=>'<polyline fill="none" stroke="'+(i?'#60e0ce':'#ffc26b')+'" stroke-width="2" points="'+x.map(([t,v])=>[5+590*((t-x[0][0])/(x.at(-1)[0]-x[0][0])),144-v*1.23].join(',')).join(' ')+'"/>').join('');
 }catch(e){out.textContent=e.message}
};
function report(){
 window.captureStudy(current());
 const rows=records(),a=stats(rows);
 const selected=rows.find(r=>r.id===chosen)||rows[0];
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
 window.RobStudy?.renderTrace(selected?.trace,$('archivedTrace'));
 $('bundle').disabled=!selected;
 if(!selected){$('proof').textContent='No stops recorded yet. Open Fleet, choose a robot and simulate a halt.';return}
 const x=selected,f=x.frame,g=x.gate;
 const active=current(),open=active?.ts===x.ts&&active.unit===x.unit&&active.mode===x.mode;
 const again=rows.find(r=>x.end&&r.unit===x.unit&&r.mode===x.mode&&Date.parse(r.ts)>Date.parse(x.end));
 $('proof').textContent=[x.unit+' / '+x.mode.replaceAll('_',' '),'Reported  '+x.ts,
 f?'Fleet snapshot  '+f.t+' s · '+f.waiting+' waiting · '+f.shipped+' delivered · '+f.stock+' pallets':'Fleet snapshot unavailable',
 g?'Study gate  SF '+g.sf+' · '+g.payload+' kg · clamp '+g.clamp+' N · friction '+g.friction:'No matching gate recorded',
 x.noteId?'Repair note  '+x.noteId:'No release evidence',
 x.end?'Released  '+x.end:open?'Active halt':'Release unconfirmed',
 x.end?(again?'Same fault reported again':'No later match in retained history. Effectiveness unknown.'):''].join('\n');
 $('bundle').onclick=()=>download('incident-study.json',JSON.stringify({source:'browser simulation',incident:x,repeat:again?.ts||null},null,2),'application/json');
}
function route(){
 const show=location.hash==='#reliability';
 view.hidden=!show;$('operations').hidden=show;
 for(const a of document.querySelectorAll('.robops-shell a[href^="god-panel"]')){
  if(a.hash===(show?'#reliability':''))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')
 }
 if(show)report();
}
window.addEventListener('hashchange',route);
window.addEventListener('storage',e=>{if(!view.hidden&&[key,'warehouse_halt'].includes(e.key))report()});
window.addEventListener('pageshow',route);route();
})();

