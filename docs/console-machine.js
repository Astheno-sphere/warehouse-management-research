(()=>{
const $=id=>document.getElementById(id), val=id=>+$(id).value, svg=$('model'), {parts,sha}=inspectionData;
$('sha').textContent='case-picker-30kg-v2.step · SHA-256 '+sha;
const title=i=>parts[i][0].split('__')[1].replaceAll('_',' ');
parts.forEach((p,i)=>$('part').add(new Option(String(i+1).padStart(2,'0')+' / '+title(i),i)));
const guide={base:'Check battery access and deck clearance.',mast:'Inspect guide alignment and carriage clearance.',gripper:'Compare pad condition, clamp force and vacuum decay.',case:'Check carton compression and surface condition.',sensing:'Review optical obstruction and stop logs.',drive:'Compare wheel wear and motor current under equal duty.'};
function readHalt(){
 let h;try{h=JSON.parse(localStorage.getItem('warehouse_halt'))}catch{}
 $('halt').textContent=h?.mode?'Demo halt · '+h.unit+' / '+h.mode.replaceAll('_',' '):'Demo · no active halt';
 return h;
}
const h=readHalt();
if(h?.unit==='CP-007')$('part').value=({frozen_condensation:13,case_drop:13,vacuum_loss:17,battery_swap:2,scanner_occlusion:23,motor_overheat:29,case_crush:21})[h.mode]??-1;
window.addEventListener('storage',readHalt);
const meshes=parts.map(([name,b,axis])=>{
 const mid=b.slice(0,3).map((x,k)=>(x+b[k+3])/2), half=mid.map((x,k)=>x-b[k]);
 const a=axis??2,u=(a+1)%3,v=(a+2)%3,n=axis===null?4:40;
 const ring=sign=>Array.from({length:n},(_,i)=>{
   const p=mid.slice(),t=(i+(n===4?.5:0))*2*Math.PI/n,r=n===4?Math.SQRT2:1;
   p[a]+=sign*half[a]; p[u]+=r*half[u]*Math.cos(t); p[v]+=r*half[v]*Math.sin(t);return p;
 });
 const lo=ring(-1),hi=ring(1);
 return {mid,half,faces:[lo.slice().reverse(),hi,...lo.map((p,i)=>[p,lo[(i+1)%n],hi[(i+1)%n],hi[i]])]};
});
function draw(){
 if($("drawing").innerHTML)$("drawing").innerHTML=sheet();
 const pick=val('part'),solo=pick>=0&&$('solo').checked, center=solo?meshes[pick].mid:[0,0,1125],
 rad=Math.PI/180,y=val('yaw')*rad,e=val('pitch')*rad,cy=Math.cos(y),sy=Math.sin(y),ce=Math.cos(e),se=Math.sin(e),
 scale=val('zoom')/100*(solo?212/Math.hypot(...meshes[pick].half):.185)/(1+val('explode')*.004);
 const proj=([x,y,z])=>[380+scale*(sy*x+cy*y),282+scale*(se*(cy*x-sy*y)-ce*z),ce*(cy*x-sy*y)+se*z];
 let shapes=[];
 meshes.forEach(({mid,faces},i)=>{
   if(solo&&i!==pick)return;
   const shift=mid.map((x,k)=>-center[k]+(solo?0:(x-[0,0,1125][k])*val('explode')*.007+(k===2&&i>=10&&i<=21?-val('travel'):0)));
   const base=proj(mid.map((x,k)=>x+shift[k]))[2];
   faces.forEach((face,j)=>{
    const pts=face.map(p=>proj(p.map((x,k)=>x+shift[k]))),[a,b,c]=pts;
    const cross=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    if(cross>=-1e-6)return;
    const edge=$('edges').checked&&(j<2||faces.length===6);
    const bright=40+26*(-cross/Math.hypot(cross,scale*((b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1])),scale*((b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]))));
    const color=i===pick?'#4be4d2':i===21?'hsl(37,63%,'+bright+'%)':'hsl(209,19%,'+(bright+(i<4||i>=28?-21:8))+'%)';
    shapes.push([base, '<polygon data-i="'+i+'" points="'+pts.map(p=>p[0].toFixed(2)+','+p[1].toFixed(2)).join(' ')+'" fill="'+color+'" stroke="'+(edge?'#0b1722':color)+'" stroke-width=".75" opacity="'+($('ghost').checked&&i!==pick?.22:1)+'"/>']);
   });
 });
 const dims=pick<0?[1400,950,2250]:meshes[pick].half.map(x=>x*2);
 const label=pick<0?'Assembly':title(pick);
 $('name').textContent=label;$('size').textContent=dims.join(' × ')+' mm · X / Y / Z';
 $('inspect').textContent=pick<0?'Select a solid to inspect its dimensions and service checks.':guide[parts[pick][0].split('__')[0]];
 $('mm').textContent=val('travel')+' mm down';
 const length=scale*100>150?10:100;
 svg.innerHTML='<defs><pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" fill="none" stroke="#273643"/></pattern></defs><rect width="760" height="580" fill="#0a121c"/><rect width="760" height="580" fill="url(#grid)"/>'+shapes.sort((a,b)=>a[0]-b[0]).map(x=>x[1]).join('')+
 '<g font-family="monospace" fill="#bcd0df" font-size="16"><text x="22" y="30">CP–V2 / '+label+' · '+dims.join(' × ')+' mm</text><path stroke="#55d9cb" stroke-width="3" d="M24 535h'+length*scale+'"/><text x="24" y="560">'+length+' mm</text><text x="530" y="560">STUDY / ORTHOGRAPHIC</text></g>';
}
let timer=0,drag;
function stop(){cancelAnimationFrame(timer);timer=0;$('play').textContent='Play lift'}
function view(y,p){$('yaw').value=y;$('pitch').value=p;draw()}
for(const [key,y,p] of [['front',0,0],['side',90,0],['plan',0,90],['iso',35,23]])$(key).onclick=()=>view(y,p);
$('fit').onclick=()=>{stop();$('solo').checked=false;$('part').value=-1;$('zoom').value=100;$('explode').value=0;$('travel').value=0;view(35,23)};
document.querySelectorAll('input,select').forEach(el=>el.oninput=()=>{if(el.id==='travel')stop();draw()});
svg.onpointerdown=ev=>{drag=[ev.clientX,ev.clientY,val('yaw'),val('pitch'),ev.target.dataset.i];svg.setPointerCapture(ev.pointerId)};
svg.onpointermove=ev=>{if(drag)view(drag[2]+(ev.clientX-drag[0])*.5,drag[3]+(ev.clientY-drag[1])*.5)};
svg.onpointerup=ev=>{if(drag&&drag[4]!=null&&Math.hypot(ev.clientX-drag[0],ev.clientY-drag[1])<4){$('part').value=drag[4];draw()}drag=null};
svg.onpointercancel=()=>drag=null;
$('play').onclick=()=>{
 if(timer)return stop();
 $('solo').checked=false;
 const start=performance.now()-Math.acos(1-val('travel')/300)*950;
 $('play').textContent='Pause';
 function frame(t){$('travel').value=Math.round(300*(1-Math.cos((t-start)/950)));draw();timer=requestAnimationFrame(frame)}
 timer=requestAnimationFrame(frame);
};
function save(name,body,type){const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([body],{type}));link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)}
$('export').onclick=()=>save('CP-v2.svg',svg.outerHTML,'image/svg+xml');
$('bom').onclick=()=>save('CP-v2.csv',['component,x_mm,y_mm,z_mm,volume_cm3',...parts.map(([name,b,a,v],i)=>[name,...meshes[i].half.map(x=>2*x),v].join(','))].join('\n'),'text/csv');
function sheet(){
 const i=val('part'), chosen=i<0?meshes:[meshes[i]];
 const low=[0,1,2].map(k=>Math.min(...chosen.map(m=>m.mid[k]-m.half[k])));
 const span=low.map((x,k)=>Math.max(...chosen.map(m=>m.mid[k]+m.half[k]))-x);
 const scale=260/Math.max(...span);
 const views=[[1,2,0,1,'FRONT'],[0,2,1,1,'RIGHT'],[1,0,2,1,'PLAN']];
 const panels=views.map(([a,b,d,sign,label],j)=>{
  const w=span[a]*scale,h=span[b]*scale;
  const outlines=chosen.slice().sort((p,q)=>sign*(p.mid[d]-q.mid[d])).map(m=>{
   const x=(m.mid[a]-low[a])*scale,y=label==='PLAN'?(m.mid[b]-low[b])*scale:h-(m.mid[b]-low[b])*scale;
   const u=m.half[a]*scale,v=m.half[b]*scale;
   return parts[meshes.indexOf(m)][2]===d?
    `<ellipse cx="${x}" cy="${y}" rx="${u}" ry="${v}"/>`:
    `<rect x="${x-u}" y="${y-v}" width="${2*u}" height="${2*v}"/>`;
  }).join('');
  return `<g transform="translate(${180+380*j} 80)"><text text-anchor="middle">${label}</text>
  <g transform="translate(${-w/2} ${166-h/2})"><g fill="#f3f6f8" stroke="#162d40" stroke-width="1.4">${outlines}</g>
  <path d="M0 ${h+6}v26m0 -9h${w}m0 9v-26M-6 0h-26m9 0v${h}m-9 0h26" stroke="#08746d" fill="none"/>
  <text x="${w/2}" y="${h+49}" text-anchor="middle">${+span[a].toFixed(2)}</text>
  <text transform="translate(-31 ${h/2}) rotate(-90)" text-anchor="middle">${+span[b].toFixed(2)}</text></g></g>`;
 }).join('');
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1140 520" width="100%" font-family="monospace" font-size="17" fill="#183249"><rect width="1140" height="520" fill="white"/><path d="M20 52H1120M20 456H1120" stroke="#36546a"/><text x="26" y="35">CP–V2 / ${i<0?'ASSEMBLY':title(i)} · NOMINAL EXTENTS / mm</text>${panels}<text x="26" y="490">STUDY ONLY · REST POSITION · NTS · STEP ${sha.slice(0,12)}</text></svg>`;
}
$('makeSheet').onclick=()=>{
 $('drawing').innerHTML=sheet();$('drawing').scrollIntoView({block:'nearest'});
};
$('saveSheet').onclick=()=>save('CP-v2-views.svg',sheet(),'image/svg+xml');
if(typeof location!=='undefined'){
 const index=new URLSearchParams(location.search).get('solid');
 if(index!==null&&parts[+index])$('part').value=+index;
}
draw();
})();
