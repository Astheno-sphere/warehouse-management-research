(()=>{
if(window!==top&&new URLSearchParams(location.search).has('preview'))return;
const routes=[
 ['P0 · Core capabilities','Telemetry, mesh inspection and repair evidence','team.html?v=57#p0'],
 ['P1 · Integration','Missions, work orders, revision evidence and CAD','team.html?v=57#p1'],
 ['Paired shift','Inject a fault and compare deliveries with an unaffected run','team.html?v=57'],
 ['Assembly breakdown','Separate mesh zones, isolate a group and record a finding','cad-playbox.html?v=55'],
 ['Fleet operations','Jobs, dispatch, charging and exit capacity','god-panel.html?v=55#operations'],
 ['Simulation settings','Demand, energy, buffer and staffing','god-panel.html?v=55#conditions'],
 ['Incident review','Compare stops, recurrence and repair evidence','god-panel.html?v=55#reliability'],
 ['Telemetry','Inspect channels, freeze data and export CSV','telemetry.html?v=55#operatorPanel'],
 ['Repair lab','Test load, friction, clamp force and lift','console.html?v=55#designTitle'],
 ['Replay','Review a vacuum incident under different conditions','replay.html?v=55'],
 ['CAD inspection','Orbit a mesh and record a finding','machine.html?v=55'],
 ['Engineering bench','Design limits and failure scenarios','index.html?v=55#bench']
];
const adapters=[
 ['Order schedule','CSV · paired demand replay, due times and delivery receipts','team.html?v=57#setup'],
 ['Repair evidence','CSV · three cycles of twelve samples per channel','team.html?v=57#guide56'],
 ['Telemetry input','Browser · paste Teleplot text or a CSV row','telemetry.html?v=55#sendLine'],
 ['Fleet settings','Browser · import or export settings JSON','god-panel.html?v=55#conditions'],
 ['Run evidence','Browser · export the paired simulation as JSON','team.html?v=57#save'],
 ['STL and DXF','Browser · supplied meshes and drawing views','machine.html?v=55'],
 ['CadQuery and Rhino','Offline · STEP and 3DM generation'],
 ['SolidWorks and Ansys','Disconnected · requires workstation integration'],
 ['ROS 2, MQTT and OPC UA','Planned collectors · no robot feed'],
 ['WMS','Disconnected · simulated jobs only'],
 ...['health','fleet','alerts','pareto'].map((p,i)=>['GET /'+p,'Local HTTP · '+['event count','asset reports','alert list','fault ranking'][i]+' · requires the same-origin service','telemetry.html?v=55#endpoint55'])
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
let group=0,tools=[];
function render(){
 const query=box.value.toLowerCase().trim(),groups=[['Tasks',routes],['Controls on this page',controls()],['Integration status',adapters],['Research references · separate projects',tools]];
 list.replaceChildren();
 let count=0;
 groups.forEach(([label,items],idx)=>{
 const heading=document.createElement('h3');heading.textContent=label;
 for(const [name,desc,target] of items){
 if(query?![name,desc].join(' ').toLowerCase().includes(query):idx!==group)continue;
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
 group=i;box.value='';render();panel.showModal();box.focus();panel.scrollTop=0;
 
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

