(()=>{
if(window!==top&&new URLSearchParams(location.search).has('preview'))return;
const routes=[
 ['P0 · Core capabilities','Telemetry, mesh inspection and repair evidence','team.html?v=61#p0'],
 ['P1 · Integration','Missions, work orders, revision evidence and CAD','team.html?v=61#p1'],
 ['Paired shift','Inject a fault and compare deliveries with an unaffected run','team.html?v=61'],
 ['Assembly breakdown','Separate mesh zones, isolate a group and record a finding','cad-playbox.html?v=61'],
 ['Fleet operations','Jobs, dispatch, charging and exit capacity','god-panel.html?v=61#operations'],
 ['Simulation settings','Demand, energy, buffer and staffing','god-panel.html?v=61#conditions'],
 ['Incident review','Compare stops, recurrence and repair evidence','god-panel.html?v=61#reliability'],
 ['Telemetry','Inspect channels, freeze data and export CSV','telemetry.html?v=61#operatorPanel'],
 ['Repair lab','Test load, friction, clamp force and lift','console.html?v=61#designTitle'],
 ['Replay','Review a vacuum incident under different conditions','replay.html?v=61'],
 ['CAD inspection','Orbit a mesh and record a finding','machine.html?v=61'],
 ['Engineering bench','Design limits and failure scenarios','index.html?v=61#bench']
];
const adapters=[
 ['Order schedule','CSV · paired demand replay, due times and delivery receipts','team.html?v=61#setup'],
 ['Repair evidence','CSV · three cycles of twelve samples per channel','team.html?v=61#guide56'],
 ['Telemetry input','Browser · paste Teleplot text or a CSV row','telemetry.html?v=61#sendLine'],
 ['Fleet settings','Browser · import or export settings JSON','god-panel.html?v=61#conditions'],
 ['Run evidence','Browser · export the paired simulation as JSON','team.html?v=61#save'],
 ['STL and DXF','Browser · supplied meshes and drawing views','machine.html?v=61'],
 ['CadQuery and Rhino','Offline · STEP and 3DM generation'],
 ['SolidWorks and Ansys','Disconnected · requires workstation integration'],
 ['ROS 2, MQTT and OPC UA','Planned collectors · no robot feed'],
 ['WMS','Disconnected · simulated jobs only'],
 ...['health','fleet','alerts','pareto'].map((p,i)=>['GET /'+p,'Local HTTP · '+['event count','asset reports','alert list','fault ranking'][i]+' · requires the same-origin service','telemetry.html?v=61#endpoint55'])
];
const panel=document.createElement('dialog');panel.id='directory53';panel.setAttribute('aria-label','Workspace directory');
panel.innerHTML='<div class="bar53"><strong>Workspace directory</strong><button type="button">Close</button></div><input type="search" aria-label="Search workspace" placeholder="Find a setting, tool or API"><div class="rows53"></div>';
document.body.append(panel);
const strip=document.createElement('div');strip.id='strip53';
strip.innerHTML='<button type="button">Explore</button><button type="button">Find controls</button><button type="button">Adapters &amp; APIs</button><button type="button">Tool library</button>';
const nav=document.querySelector('.robops-shell');
if(nav){
 nav.after(strip);
 const sync57=()=>{
  const rel=['#repair','#reliability'].includes(location.hash);
  for(const link of nav.querySelectorAll('a')){
   const u=new URL(link.href);
   if(u.pathname===location.pathname&&(!u.pathname.endsWith('god-panel.html')||rel===(u.hash==='#reliability')))link.setAttribute('aria-current','page');
   else link.removeAttribute('aria-current')
  }
 };
 sync57();window.addEventListener('hashchange',sync57)
}else document.body.prepend(strip);
const box=panel.querySelector('input'),list=panel.querySelector('.rows53');
panel.querySelector('button').onclick=()=>panel.close();
function activate(el){
 panel.close();
 if(el.closest('#shift57[hidden]'))document.getElementById('shiftTab').click();
 const section=el.closest('#setup,#fault,#system');
 if(section)document.querySelector('[data-tab="'+section.id+'"]')?.click();
 const page=el.closest('main[hidden]');
 if(page)location.hash=page.id;
 for(let p=el;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
 requestAnimationFrame(()=>{el.scrollIntoView({block:'center'});el.focus({preventScroll:true})})
}
function controls(){
 return [...document.querySelectorAll('input,select,textarea')].filter(e=>!e.closest('dialog')&&!['hidden','password'].includes(e.type)).map(e=>{
 const label=e.labels?.[0]?.cloneNode(true);
 label?.querySelectorAll('input,select,textarea,output,button').forEach(n=>n.remove());
 const aliases={mode:'Fault scenario',outcome:'Verification outcome',unitSel:'Telemetry asset',investCursor:'Signal history',unit:'Machine',case:'Inspection case',clip:'Replay trace'};
 const name=e.getAttribute('aria-label')||label?.textContent.trim()||aliases[e.id]||e.placeholder||e.id.replace(/([A-Z])/g,' $1').replace(/[-_]/g,' ').replace(/[0-9]+$/,'')||'Control';
 const value=e.type==='checkbox'?(e.checked?'On':'Off'):e.tagName==='SELECT'?e.selectedOptions[0]?.textContent:['number','range'].includes(e.type)?e.value:'';
 const locked=e.disabled||e.closest('form[hidden],[hidden]:not(#setup,#system,#fault,main,section)');
 return [name,[value,e.min!==''&&e.min!=null&&e.max?'Range '+e.min+'–'+e.max:'',locked?'Needs active workflow':''].filter(Boolean).join(' · ')||'Open control',locked?null:()=>activate(e)]
 })
}
const use61={
 wms:'Track orders, inventory and service parts',fleet:'Coordinate routes and fleet tasks',robot:'Test navigation and robot control',simulation:'Reproduce operating conditions',solver:'Compare scheduling decisions',vision:'Inspect image quality and grasp detection',cad:'Inspect geometry and assemblies',cae:'Evaluate engineering loads',dashboard:'Explore time series and operational views',data:'Query event history',channel:'Exchange machine events',telemetry:'Capture and inspect signals',qa:'Verify behaviour and regressions',ml:'Investigate patterns in fault data'
};
const scope61={
 team:['Shift','wms solver simulation dashboard'],
 'god-panel':['Fleet','fleet robot solver wms'],
 telemetry:['Telemetry','channel telemetry data dashboard ml'],
 machine:['Inspection','cad cae vision'],
 'cad-playbox':['Assembly','cad cae robot'],
 console:['Repair','qa vision data ml'],
 index:['Design','cad cae solver'],
 replay:['Replay','simulation telemetry qa']
}[location.pathname.split('/').pop().replace('.html','')||'index']||['Workspace','dashboard'];
let group=0,tools=[],registry=[],near61=[];
const trigger61=strip.lastElementChild;
trigger61.textContent=scope61[0]+' tools';
const pick61=document.createElement('div');pick61.id='scope61';pick61.hidden=true;
box.after(pick61);
let all61=false;
function filter61(){
 pick61.hidden=group!==3;
 if(pick61.hidden)return;
 pick61.replaceChildren();
 for(const [flag,title] of [[false,scope61[0]+' · '+near61.length],[true,'All tools · '+registry.length]]){
  const b=document.createElement('button');b.textContent=title;b.setAttribute('aria-pressed',flag===all61);
  b.onclick=()=>{all61=flag;box.value='';render()};pick61.append(b)
 }
}
Promise.all([fetch('tool-registry.json').then(r=>r.json()),fetch('checks60.json').then(r=>r.json()).catch(()=>({checks:{}}))]).then(([d,report])=>{
 const cats=scope61[1].split(' ');
 registry=d.tools.map(t=>{
  const state=t.id==='uplot'?'Chart on Shift':report.checks[t.id]?'Recorded check':t.status_ceiling==='UNAVAILABLE'?'Unavailable':'Setup required';
  return [t.name,(use61[t.category]||t.category)+' · '+t.channel+' · '+state,'team.html?v=61&tool='+encodeURIComponent(t.id)+'#connected-tools']
 });
 near61=registry.filter((_,i)=>cats.includes(d.tools[i].category));
 trigger61.textContent=scope61[0]+' tools · '+near61.length;
 if(panel.open)render()
}).catch(()=>{trigger61.textContent='Tool library'});
function render(){
 filter61();
 const query=box.value.toLowerCase().trim(),groups=[['Tasks',routes],['Controls on this page',controls()],['Integration status',adapters],['Tool diagnostics',[['Open tool diagnostics','Runtime checks · incident chart · adapter payloads','team.html?v=61#connected-tools'],...(query||all61?registry:near61)]],['Research references · separate projects',tools]];
 list.replaceChildren();
 let count=0;
 groups.forEach(([label,items],idx)=>{
 const heading=document.createElement('h3');heading.textContent=label;
 for(const [name,desc,target] of items){
 if(query&&group===3&&idx!==3)continue;
 if(query?![name,desc].join(' ').toLowerCase().includes(query):idx!==group&&!(group===3&&idx===4&&all61))continue;
 if(!heading.parentNode)list.append(heading);
 const row=document.createElement(typeof target==='function'?'button':target?'a':'div');
 if(typeof target==='function')row.onclick=target;else if(target)row.href=target;
 const detail=document.createElement('span');detail.textContent=desc;
 row.append(name,detail);list.append(row);count++
 }
 });
 if(!count)list.textContent=query?'No matches. Try “fleet” or “CSV”.':'Library unavailable.';
}
strip.querySelectorAll('button').forEach((btn,i)=>btn.onclick=()=>{
 group=i;all61=false;box.value='';render();panel.showModal();box.focus();panel.scrollTop=0;
 
});
box.oninput=render;
fetch('catalog53.json').then(r=>r.json()).then(data=>{tools=data.tools.map(t=>[t.name,t.category+' · '+t.what,t.repo]);if(panel.open)render()}).catch(()=>{});
})();


(()=>{
 const target=document.querySelector('#operatorPanel');
 if(!target)return;
 const details=document.createElement('details');details.id='endpoint55';
 details.innerHTML='<summary>Telemetry API · connection checks</summary><p>Read-only checks for the local fleet service. These report response shape and round-trip time. A valid response alone does not establish a live machine feed.</p><button type="button" class="btn">Check local service</button><output aria-live="polite"></output>';
 target.prepend(details);
 const button=details.querySelector('button'),out=details.querySelector('output');
 const paths=['health','fleet','alerts','pareto'];
 if(location.hostname.endsWith('.github.io')){
  button.remove();out.textContent=paths.map(p=>'GET /'+p+'   ·   offline on GitHub Pages').join('\n');return
 }
 button.onclick=async()=>{
  button.disabled=true;out.textContent='Checking…';
  const rows=await Promise.all(paths.map(async p=>{
   const begin=performance.now(),key=p==='health'?'events':p;
   try{
    const res=await fetch('/'+p,{cache:'no-store',signal:AbortSignal.timeout(4000)});
    if(!res.ok)return '/'+p+' · HTTP '+res.status;
    const obj=await res.json(),ok=p==='health'?Number.isFinite(obj[key]):Array.isArray(obj[key]);
    return '/'+p+' · '+(ok?'Valid shape':'Unexpected payload')+' · '+Math.round(performance.now()-begin)+' ms'
   }catch{return '/'+p+' · No valid JSON response'}
  }));
  out.textContent=rows.join('\n');button.disabled=false
 }
})();


(()=>{
'use strict';
if(new URLSearchParams(location.search).has('preview'))return;
if(document.body.classList.contains('preview'))return;
const by=id=>document.getElementById(id),body=document.body,strip=by('strip53');
const page=location.pathname.split('/').pop().replace('.html','')||'index';
body.classList.add('workspace58','screen-'+page);
const nav=document.querySelector('.robops-shell')||document.createElement('nav');
nav.className='robops-shell';nav.id='rail58';nav.setAttribute('aria-label','Warehouse workspace');
const links=[
 ['Operate','Shift','team','M3 4h7v7H3zM14 4h7v4h-7zM3 15h7v5H3zM14 12h7v8h-7z'],
 ['','Fleet','god-panel','M4 6h16M4 12h16M4 18h16M8 3v6M16 9v6M11 15v6'],
 ['','Telemetry','telemetry','M2 12h5l3-8 4 16 3-8h5'],
 ['Investigate','Incidents','god-panel#reliability','M12 3 2 21h20L12 3ZM12 10v4m0 3v1'],
 ['','CAD inspection','machine','M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5m-9 5v10'],
 ['','Assemblies','cad-playbox','m2 7 10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5'],
 ['Engineering','Repair lab','console','M14 4l-2 5 3 3 5-2q1 6-7 6l-6 6-4-4 6-6Q7 4 14 4Z'],
 ['','Design bench','index#bench','M3 20 20 3v17ZM10 17h7v-7Z'],
 ['','Guided replay','replay','M5 3v18l15-9Z']
];
nav.innerHTML='<div class="brand58"><b>W</b><span>Warehouse<small>OPERATIONS LAB</small></span></div>';
for(const [group,title,key,d] of links){
 if(group){const t=document.createElement('small');t.textContent=group;nav.append(t)}
 const a=document.createElement('a'),[path,hash]=key.split('#');
 a.href=path+'.html?v=61'+(hash?'#'+hash:'');a.dataset.screen=key;
 a.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="'+d+'"/></svg>'+title;
 nav.append(a)
}
nav.insertAdjacentHTML('beforeend','<small>Readiness</small><div class="priorities58"><a href="team.html?v=61#p0">P0 · Core</a><a href="team.html?v=61#p1">P1 · Systems</a></div>');
body.prepend(nav);
const bar=document.createElement('div');bar.id='bar58';
bar.innerHTML='<button id="menu58" aria-expanded="false" aria-controls="rail58">☰ Menu</button><strong id="title58"></strong><span class="badge58">Simulation</span>';
nav.after(bar);if(strip)bar.append(strip);
const theme=by('theme57')||document.createElement('button');
theme.id='theme57';bar.append(theme);
function setTheme(dark){
 body.classList.toggle('night57',dark);
 theme.textContent=dark?'☀ Light':'☾ Dark';theme.setAttribute('aria-label','Dark theme');theme.setAttribute('aria-pressed',dark);
 try{localStorage.setItem('shift.theme',dark?'night':'day')}catch{}
}
let dark=false;try{dark=localStorage.getItem('shift.theme')==='night'}catch{}
setTheme(dark);theme.onclick=()=>setTheme(!body.classList.contains('night57'));
function toggle(open){body.classList.toggle('menu58',open);by('menu58').setAttribute('aria-expanded',open)}
by('menu58').onclick=()=>toggle(!body.classList.contains('menu58'));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&body.classList.contains('menu58')){toggle(false);by('menu58').focus()}});
document.addEventListener('click',e=>{if(!e.target.closest('#menu58')&&(!nav.contains(e.target)||e.target.closest('a')))toggle(false)});
function highlight(){
 const key=page==='god-panel'&&['#reliability','#repair'].includes(location.hash)?'god-panel#reliability':page==='index'?'index#bench':page;
 for(const a of nav.querySelectorAll('a')){
  if(a.dataset.screen===key){a.setAttribute('aria-current','page');by('title58').textContent=a.textContent}
  else a.removeAttribute('aria-current')
 }
}
highlight();window.addEventListener('hashchange',highlight);
const context=document.createElement('div');context.id='context58';bar.after(context);
context.innerHTML='<div class="line58"><span id="state58"></span><strong id="asset58"></strong><span id="detail58"></span><button id="trace58" aria-expanded="false" aria-controls="drawer58">Shift evidence</button><a id="cad58">Locate in CAD →</a><a id="back58" href="team.html?v=61#fault">Return to shift →</a></div><div id="drawer58" hidden><div><b id="caption58"></b><svg viewBox="0 0 460 110" id="plot58" role="img" aria-label="Pre-hold readings with dashed threshold"></svg><input aria-label="Inspect incident sample" type="range" min="0" id="cursor58"><output id="sample58"></output></div><div><b>Evidence trail</b><p id="trail58"></p><p id="findings58"></p><a href="team.html?v=61#handoff">Open shift handoff →</a></div></div>';
const read=(store,key)=>{try{return JSON.parse(store.getItem(key))}catch{return null}};
let active;
function plot(){
 const rows=active?.readings;if(!rows?.length)return;
 const n=+by('cursor58').value,vs=rows.map(r=>r[1]),lo=Math.min(...vs,active.limit),hi=Math.max(...vs,active.limit);
 const x=i=>52+390*i/Math.max(1,rows.length-1),y=v=>88-(v-lo)*74/(hi-lo||1);
 const ly=y(active.limit);
 const svg=by('plot58');
 svg.innerHTML=`<g fill="currentColor" font-size="11" style="font-variant-numeric:tabular-nums">
 ${[lo,(lo+hi)/2,hi].map(v=>`<path d="M52 ${y(v)}H442" stroke="currentColor" opacity=".15"/><text text-anchor="end" x="45" y="${y(v)+4}">${v.toFixed(1)}</text>`).join('')}
 <text x="52" y="105">${rows[0][0]} s</text><text text-anchor="end" x="442" y="105">${rows.at(-1)[0]} s</text>
 <path d="M52 ${ly}H442" stroke="#da8136" stroke-width="1.5" stroke-dasharray="5 4"/>
 <polyline fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2.2" points="${vs.map((v,i)=>x(i)+','+y(v)).join(' ')}"/>
 <path d="M${x(n)} 6V91" stroke="currentColor" opacity=".55"/><circle cx="${x(n)}" cy="${y(vs[n])}" r="5" stroke="var(--wash58)" stroke-width="2"/></g>`;
 by('sample58').textContent='T + '+rows[n][0]+' s · '+vs[n].toFixed(2)+' '+active.measure+' · Limit '+active.limit+' '+active.measure;
}
function refresh(){
 const item=active?.id;
 active=read(sessionStorage,'shift58');
 const ready=!!active?.readings?.length;
 const model=active?.unit==='SR-001'?'sort':'grab';
 by('state58').textContent=active?.phase||'No shift';
 by('state58').dataset.phase=active?.phase||'';
 by('asset58').textContent=active?[active.unit,active.order,active.label].filter(Boolean).join('  /  '):'Start a paired shift';
 by('detail58').textContent=page==='team'?'Current shift':ready?'Shift snapshot · separate from this page’s data':'No shift evidence selected';
 by('back58').hidden=page==='team';by('trace58').hidden=!ready;by('cad58').hidden=!ready;
 if(!ready){nav.querySelector('[data-screen=machine]').href='machine.html?v=61';by('drawer58').hidden=true;by('trace58').setAttribute('aria-expanded','false');return}
 const url='machine.html?v=61&model='+model+'&unit='+encodeURIComponent(active.unit)+'&case='+encodeURIComponent(active.id);
 by('cad58').href=url;
 nav.querySelector('[data-screen=machine]').href=url;
 if(by('inspect55'))by('inspect55').href=url+'&explode=1';
 if(item!==active.id)by('cursor58').value=by('cursor58').max=active.readings.length-1;
 by('caption58').textContent=active.label+' · simulated hold at '+active.at+' s';
 by('trail58').textContent=active.summary;
 const pins=(read(localStorage,'cad.findings.v1')||[]).filter(x=>x.incident===active.id);
 by('findings58').textContent=pins.length?pins.length+' CAD finding(s) · '+(pins[0].zoneName||'Surface')+' · '+pins[0].finding:'No CAD findings pinned to this incident.';
 if(!by('drawer58').hidden)plot()
}
by('cursor58').oninput=plot;
by('plot58').addEventListener('pointermove',e=>{
 const matrix=e.currentTarget.getScreenCTM();
 if(!matrix||!active?.readings?.length)return;
 const px=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse()).x;
 const range=by('cursor58');
 range.value=Math.round((px-52)*range.max/390);plot()
});
by('trace58').onclick=()=>{const d=by('drawer58');d.hidden=!d.hidden;by('trace58').setAttribute('aria-expanded',!d.hidden);refresh()};
window.addEventListener('shift58',refresh);
window.addEventListener('pageshow',()=>{refresh();highlight()});
if(page==='machine')by('save')?.addEventListener('click',()=>setTimeout(refresh,0));
refresh();
})();
