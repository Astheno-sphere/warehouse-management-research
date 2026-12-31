'use strict';
const $=id=>document.getElementById(id),query=new URLSearchParams(location.search);
const model=query.get('model')==='sort'?'sort':'grab',sort=model==='sort';
$(model).setAttribute('aria-current','page');
$('name').textContent=sort?'Sort · installation':'Grab · mobile picker';
if(query.has('preview'))document.body.className='preview';
const units=sort?['SR-001']:['CP-007','CP-014','CP-003'];
units.forEach(u=>$('unit').add(new Option(u,u)));
if(units.includes(query.get('unit')))$('unit').value=query.get('unit');
const cache={},base='cad46/';
let sources,tri,faces,center,extent,scale,views={},yaw,pitch,zoom,panX,panY,pinned=null,armed=false,drag,scheduled=false,transform;
const mesh=$('mesh'),drawing=$('drawing'),view=$('view');
async function get(path){
 const r=await fetch(base+path);if(!r.ok)throw Error('Cannot load '+path);return r
}
async function source(key){
 if(cache[key])return cache[key];
 const spec=sources[key],chunks=await Promise.all(spec.parts.map(async file=>Uint8Array.from(atob(await (await get(file)).text()),c=>c.charCodeAt(0))));
 const bytes=await new Response(new Blob(chunks).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(hash!==spec.sha)throw Error('Source checksum mismatch');
 cache[key]=bytes;return bytes;
}
function parseSTL(bytes){
 const data=new DataView(bytes);faces=data.getUint32(80,true);
 if(bytes.byteLength!==84+50*faces)throw Error('Invalid STL');
 tri=new Float32Array(faces*12);
 const lo=[Infinity,Infinity,Infinity],hi=lo.map(v=>-v);
 for(let i=0;i<faces;i++)for(let j=0;j<12;j++){
  const v=data.getFloat32(84+i*50+j*4,true),k=j%3;
  tri[i*12+j]=v;
  if(j>=3){lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v)}
 }
 center=lo.map((v,i)=>(hi[i]+v)/2);extent=lo.map((v,i)=>hi[i]-v);
 $('metrics').innerHTML=[...extent.map((v,i)=>'XYZ'[i]+' · mm<b>'+v.toFixed(1)+'</b>'),'Triangles<b>'+faces.toLocaleString('en')+'</b>'].map(v=>'<div>'+v+'</div>').join('');
}
function parseDrawing(bytes){
 const lines=new TextDecoder().decode(bytes).split(/\r?\n/);
 let active=false,layer,x,first;
 for(let i=0;i<lines.length;i+=2){
  const k=+lines[i],v=lines[i+1];
  if(k===0){active=v==='LWPOLYLINE';first=true;layer=null}
  if(!active)continue;
  if(k===8)layer=views[v]??={path:new Path2D(),a:Infinity,b:Infinity,c:-Infinity,d:-Infinity};
  if(k===10)x=+v;
  if(k===20&&layer){
   const y=+v;
   layer.path[first?'moveTo':'lineTo'](x,y);first=false;
   layer.a=Math.min(layer.a,x);layer.b=Math.min(layer.b,y);layer.c=Math.max(layer.c,x);layer.d=Math.max(layer.d,y)
  }
 }
 const {FRONT:f,TOP:t}=views;
 const dims=[f.c-f.a,t.d-t.b,f.d-f.b];
 $('compare').textContent='DXF envelope · '+dims.map(v=>v.toFixed(2)).join(' × ')+' mm. Height difference from STL · '+Math.abs(dims[2]-extent[2]).toFixed(2)+' mm. No rescaling applied.';
}
let zones=[],ids,spread=0,chosen=-1,solo=false,pinZone=-1;
const zone=$('zone55'),slider=$('spread55'),only=$('only55');
function configure(spec){
 if(spec.sha!==sources[model].sha)throw Error('Wrong revision');
 ids=new Uint8Array(faces);zones=spec.zones;
 let first=0;
 for(let i=0;i<spec.runs.length;i+=2){
  const end=spec.runs[i],id=spec.runs[i+1];
  if(end<=first||end>faces||!zones[id])throw Error('Invalid index');
  ids.fill(id,first,end);first=end;
 }
 if(first!==faces)throw Error('Incomplete model');
 zones.forEach((z,i)=>zone.add(new Option((i+1)+' · '+z.name,i)));
 slider.disabled=zone.disabled=false;
 zone.onchange=slider.oninput=only.onchange=()=>{
  chosen=Number(zone.value);only.disabled=chosen<0;
  if(chosen<0)only.checked=false;
  solo=only.checked;spread=Number(slider.value)/100;
  $('gap55').textContent=slider.value+'%';
  const z=zones[chosen];
  $('part55').textContent=z?z.faces.toLocaleString('en')+' triangles · XYZ bounds '+z.hi.map((x,i)=>(x-z.lo[i]).toFixed(0)).join(' × ')+' mm':'Six inferred zones · Select one to highlight its geometry.';
  view.value='3D';transform=null;panX=panY=0;zoom=1;queue()
 };
 $('reset55').onclick=()=>{zone.value=-1;slider.value=0;zone.onchange();fit()};
 if(query.has('explode'))slider.value=65;
 if(zones[Number(query.get('zone'))]&&query.has('zone'))zone.value=query.get('zone');
 zone.onchange()
}

function fit(){
 yaw=sort?-.36:-.63;pitch=sort?.53:.36;panX=panY=0;zoom=1;queue()
}
function queue(){if(!scheduled){scheduled=true;requestAnimationFrame(()=>{scheduled=false;render()})}}
function render(){
 if(!tri)return;
 const flat=view.value!=='3D',canvas=flat?drawing:mesh;
 drawing.hidden=!flat;mesh.hidden=flat;$('mark').hidden=true;$('pin').disabled=flat;
 const ratio=Math.min(devicePixelRatio,drag?0.7:1.65),w=canvas.width=Math.round(canvas.clientWidth*ratio),h=canvas.height=Math.round(canvas.clientHeight*ratio);
 if(!w||!h)return;
 const ctx=canvas.getContext('2d'),cx=w/2+panX*ratio,cy=h/2+panY*ratio;
 if(flat){
  const d=views[view.value];if(!d)return;
  const z=.92*zoom*Math.min(w/(d.c-d.a),h/(d.d-d.b));
  ctx.setTransform(z,0,0,-z,cx-z*(d.a+d.c)/2,cy+z*(d.b+d.d)/2);
  ctx.lineWidth=ratio*.82/z;ctx.strokeStyle='#c2e4ee';ctx.stroke(d.path);
  $('status').textContent='DXF · '+view.value+' · Drag to pan · Wheel to zoom';return;
 }
 const a=Math.cos(yaw),b=Math.sin(yaw),c=Math.cos(pitch),d=Math.sin(pitch);
 const offsets=zones.map(z=>z.offset.map(t=>t*spread));
 const mid=solo?zones[chosen].lo.map((x,i)=>(x+zones[chosen].hi[i])/2+offsets[chosen][i]):center;
 const [X,Y,Z]=solo?zones[chosen].lo.map((x,i)=>zones[chosen].hi[i]-x):extent.map((x,i)=>x+2*Math.max(0,...offsets.map(v=>Math.abs(v[i]))));
 const mask=new Uint8Array(w*h);
 let shift=[0,0,0];
 scale=.92*zoom*Math.min(w/(Math.abs(a)*X+Math.abs(b)*Y),h/((Math.abs(b)*X+Math.abs(a)*Y)*Math.abs(d)+Math.abs(c)*Z));
 const pixels=ctx.createImageData(w,h),rgba=new Uint32Array(pixels.data.buffer),depth=new Float32Array(w*h).fill(-Infinity);
 const A=new Float64Array(9);
 function project(x,y,z,j){
  x+=shift[0]-mid[0];y+=shift[1]-mid[1];z+=shift[2]-mid[2];
  const v=b*x+a*y;
  A[j]=cx+scale*(a*x-b*y);A[j+1]=cy-scale*(d*v+c*z);A[j+2]=d*z-c*v;
 }
 for(let i=0;i<tri.length;i+=12){
  const group=ids?ids[i/12]:0;
  if(solo&&group!==chosen)continue;
  if(offsets.length)shift=offsets[group];
  for(let j=0;j<9;j+=3)project(tri[i+j+3],tri[i+j+4],tri[i+j+5],j);
  const x=A[0],y=A[1],dx=A[3]-x,dy=A[4]-y,ex=A[6]-x,ey=A[7]-y,det=dx*ey-dy*ex;
  if(Math.abs(det)<.0001)continue;
  const left=Math.max(0,Math.ceil(Math.min(x,A[3],A[6]))),right=Math.min(w-1,Math.floor(Math.max(x,A[3],A[6]))),top=Math.max(0,Math.ceil(Math.min(y,A[4],A[7]))),bottom=Math.min(h-1,Math.floor(Math.max(y,A[4],A[7])));
  const light=Math.max(0,-.41*tri[i]-.48*tri[i+1]+.77*tri[i+2]),lum=Math.round(75+151*light);
  const color=group===chosen?0xff000000|((lum-40)<<16)|((lum-10)<<8)|Math.min(255,lum+60):0xff000000|((lum+15)<<16)|((lum+6)<<8)|(lum-12);
  for(let py=top;py<=bottom;py++)for(let px=left;px<=right;px++){
   const u=((px-x)*ey-(py-y)*ex)/det,v=((py-y)*dx-(px-x)*dy)/det;
   if(u<0||v<0||u+v>1)continue;
   const at=py*w+px,z=A[2]+u*(A[5]-A[2])+v*(A[8]-A[2]);
   if(z>depth[at]){depth[at]=z;mask[at]=group;rgba[at]=color}
  }
 }
 ctx.putImageData(pixels,0,0);
 transform=(mx,my)=>{
  const px=Math.round(mx*ratio),py=Math.round(my*ratio),z=depth[py*w+px];
  if(!Number.isFinite(z))return null;
  pinZone=ids?mask[py*w+px]:-1;
  const off=offsets[pinZone]||[0,0,0];
  const x=(px-cx)/scale,y=(cy-py)/scale,v=d*y-c*z;
  return [a*x+b*v,-b*x+a*v,c*y+d*z].map((value,k)=>value+mid[k]-off[k])
 };
 if(pinned&&(!solo||chosen===pinZone)&&(pinZone>=0||spread===0)){
  shift=offsets[pinZone]||[0,0,0];
  project(...pinned,0);const m=$('mark');m.style.left=A[0]/ratio+'px';m.style.top=A[1]/ratio+'px';
  m.hidden=depth[Math.round(A[1])*w+Math.round(A[0])]>A[2]+3/scale;
 }
 $('status').textContent=armed?'Click a visible surface to pin a finding.':'Drag to rotate · Shift-drag to pan · Wheel to zoom · Source mesh';
}
function selectPoint(p){
 pinned=p;$('point').textContent=p?(zones[pinZone]?.name||'Surface')+' · STL X / Y / Z · '+p.map(x=>x.toFixed(1)).join(' / ')+' mm':'Choose Pin surface and click the mesh to locate an observation.';queue()
}
const viewport=$('viewport');
viewport.onpointerdown=e=>{
 if(armed&&view.value==='3D'&&transform){
  const p=transform(e.offsetX,e.offsetY);if(p){selectPoint(p);$('pin').click()}return
 }
 viewport.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY];
};
viewport.onpointermove=e=>{
 if(!drag)return;const dx=e.clientX-drag[0],dy=e.clientY-drag[1];drag=[e.clientX,e.clientY];
 if(view.value!=='3D'||e.shiftKey){panX+=dx;panY+=dy}else{yaw+=dx*.01;pitch=Math.max(-1.57,Math.min(1.57,pitch+dy*.01))}
 queue()
};
viewport.onlostpointercapture=viewport.onpointercancel=()=>{drag=null;queue()};
function magnify(n){zoom=Math.min(20,Math.max(.25,zoom*n));queue()}
viewport.onwheel=e=>{e.preventDefault();magnify(e.deltaY<0?1.15:1/1.15)};
$('plus').onclick=()=>magnify(1.4);$('minus').onclick=()=>magnify(1/1.4);
$('fit').onclick=fit;view.onchange=()=>{if(armed)$('pin').click();fit()};
$('pin').onclick=()=>{armed=!armed;$('pin').setAttribute('aria-pressed',String(armed));queue()};
new ResizeObserver(queue).observe(viewport);
const key='cad.findings.v1';
function read(k){try{const v=JSON.parse(localStorage.getItem(k));if(Array.isArray(v))return v}catch{}return []}
function list(){
 let recent=[];
 try{recent=JSON.parse(sessionStorage.getItem('cad.team.v1')||'[]')}catch{}
 return [...(Array.isArray(recent)?recent:[]),...read('warehouse.incident.v1')].filter(x=>x.unit===$('unit').value)}
function findings(){return read(key).filter(x=>x.unit===$('unit').value&&x.sha===sources[model].sha)}
function refresh(){
 const old=$('case').value||query.get('case');
 $('case').replaceChildren(new Option('Independent inspection',''));
 for(const row of list())$('case').add(new Option(row.mode+' · '+row.ts,row.id));
 if(list().some(x=>x.id===old))$('case').value=old;
 show()
}
function show(){
 const rows=list(),x=rows.find(r=>r.id===$('case').value);
 const signal=$('signal');
 signal.textContent=rows.length+' local incidents · '+$('unit').value;
 if(x){
  const same=rows.filter(r=>r.mode===x.mode);
  const samples=x.trace?.before||x.trace?.samples||[];
  signal.textContent+='\n'+x.mode+' · '+same.length+' recorded\n'+(x.end?'Release recorded':'Release unconfirmed');
  if(samples.length)signal.textContent+='\nSimulated minimum '+Math.min(...samples.map(p=>p[1])).toFixed(1)+' kPa';
  if(x.readings){
   signal.textContent+='\n'+x.modeLabel+' · '+x.readings.at(-1)[1].toFixed(2)+' at hold · limit '+x.limit+' · '+x.phase;
   if(x.repairs?.length)signal.textContent+='\nLast simulated cycles · '+x.repairs.at(-1).checks.map(t=>t.pass?'pass':'fail').join(' / ');
  }
  if(x.noteId)signal.textContent+='\nRepair note '+x.noteId;
  signal.textContent+='\n'+(x.measurements?.at(-1)?.review?.status||'No linked measurement screen');
  const history=same.filter(r=>Date.parse(r.ts)<=Date.parse(x.ts)).sort((a,b)=>Date.parse(a.ts)-Date.parse(b.ts));
  const loss=history.map(r=>r.measurements?.at(-1)?.review?.after?.loss).filter(Number.isFinite).slice(-3);
  if(loss.length===3){
   signal.textContent+='\nLast three post-test losses · '+loss.map(v=>v.toFixed(2)).join(' → ')+' kPa/s';
   if(loss[2]>loss[1]&&loss[1]>loss[0])signal.textContent+='\nRising loss · check test conditions and review seal history. Screening only.';
  }
  if(same.length>1)signal.textContent+='\nRepeated mode · review prior interventions';
 }
 $('history').replaceChildren(...findings().filter(f=>f.incident===(x?.id||null)).map(f=>{
  const b=document.createElement('button');b.textContent=(f.zoneName?f.zoneName+' · ':'')+f.finding+' · '+f.at.slice(0,10);
  b.onclick=()=>{view.value='3D';pinZone=f.zone??-1;$('reset55').click();fit();yaw=f.yaw;pitch=f.pitch;selectPoint(f.point)};return b;
 }))
}
function download(name,bytes){
 const url=URL.createObjectURL(new Blob([bytes]));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),15000)
}
$('unit').onchange=()=>{selectPoint(null);refresh()};
$('case').onchange=()=>{selectPoint(null);show()};
$('save').onclick=()=>{
 const finding=$('finding').value.trim();
 if(!pinned||!finding||view.value!=='3D'){$('notice').textContent='Pin a mesh point and enter a finding first.';return}
 const x=list().find(r=>r.id===$('case').value);
 if($('case').value&&!x){$('notice').textContent='Incident changed. Reload before saving.';return}
 const row={model,sha:sources[model].sha,unit:$('unit').value,incident:x?.id||null,repair:x?.noteId||null,point:pinned,zone:pinZone,zoneName:zones[pinZone]?.name,yaw,pitch,finding,at:new Date().toISOString()};
 try{localStorage.setItem(key,JSON.stringify([row,...read(key)]));$('finding').value='';$('notice').textContent='Saved in this browser. Select a finding to return to its location.';show()}catch{$('notice').textContent='Local storage unavailable.'}
};
$('export').onclick=()=>download(model+'-inspection.json',JSON.stringify({source:sources[model],unit:$('unit').value,findings:findings(),incidents:list()},null,2));
for(const [id,k] of [['stl',model],['dxf',model+'2d']])$(id).onclick=async()=>download(sources[k].name,await source(k));
(async()=>{
 sources=await (await get('sources.json')).json();refresh();
 parseSTL(await source(model));fit();
 if(!query.has('preview')||query.has('explode')){
  try{configure(await (await get(model+'55.json')).json())}
  catch{$('part55').textContent='Zone data unavailable. Showing original assembly.'}
 }
 parseDrawing(await source(model+'2d'));queue();
})().catch(e=>$('status').textContent=e.message);



