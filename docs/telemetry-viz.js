const esc=v=>String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const $=id=>document.getElementById(id);
const C={ok:"#67ce88",watch:"#e3b751",crit:"#ef7469",text:"#f5f2eb",muted:"#a8adb5",line:"#34383e",panel:"#15171a",grid:"#24272c"};
/* ---------- reliability snapshot (labelled synthetic fallback) ---------- */
const fallback={events:237,assets:20,pareto:[
 {mode:"case_drop",events:43,cumulative_share:.30},{mode:"scanner_false_stop",events:74,cumulative_share:.50},{mode:"vacuum_loss",events:35,cumulative_share:.65},{mode:"throughput_miss",events:33,cumulative_share:.78}],
 alerts:[{asset_id:"CP-007",status:"CRITICAL",health_score:62,rul_days_proxy:18,top_mode:"vacuum_loss"},{asset_id:"CP-014",status:"WATCH",health_score:66,rul_days_proxy:24,top_mode:"throughput_miss"}],
 fleet:[{asset_id:"CP-007",health_score:62,status:"CRITICAL",top_mode:"vacuum_loss"},{asset_id:"CP-014",health_score:66,status:"WATCH",top_mode:"throughput_miss"},{asset_id:"CP-003",health_score:83,status:"OK",top_mode:"case_drop"}]};
let apiLive=false,frozen=false;
function paintMode(){const m=$("mode");m.classList.toggle("live",apiLive);$("modeText").textContent=(apiLive?"Local API connected":"Browser demo data")+(frozen?" · frozen":"");}
/* ---------- signal model ---------- */
const SIGNALS=[
 {key:"clamp",label:"Clamp force",unit:"N",color:"#d3a23e",alias:["clamp","clamp_n","clamp_force","grip_force"],gaugeMin:900,gaugeMax:1500,direction:"low",watch:1050,crit:950,decimals:0,valueId:"gClamp"},
 {key:"temp",label:"Motor temp",unit:"°C",color:"#6fa8ff",alias:["temp","motor_temp","temperature","motor_temperature"],gaugeMin:20,gaugeMax:110,direction:"high",watch:72,crit:85,decimals:1,valueId:"gTemp"},
 {key:"batt",label:"Battery",unit:"%",color:"#42b8aa",alias:["batt","battery","battery_pct","soc","battery_state"],gaugeMin:0,gaugeMax:100,direction:"low",watch:30,crit:15,decimals:0,valueId:"gBatt"},
 {key:"picks",label:"Throughput",unit:"picks/h",color:"#9d8df1",alias:["picks","picks_h","picks_per_h","throughput"],gaugeMin:0,gaugeMax:400,direction:"low",watch:150,crit:100,decimals:0,valueId:"gPick"}
];
const byKey=Object.fromEntries(SIGNALS.map(s=>[s.key,s]));
SIGNALS.forEach(s=>{s.visible=true;s.current=NaN;s.currentT=null;s.lastState=null;s.shown=NaN;});
const ALIAS={};SIGNALS.forEach(s=>{ALIAS[s.key]=s.key;s.alias.forEach(a=>ALIAS[a]=s.key);ALIAS[s.label.toLowerCase().replace(/\s+/g,"_")]=s.key;});
const EMPTY="off";
const RANK={ok:0,watch:1,crit:2,off:-1};
function stateOf(sig,v,prev){
 if(!Number.isFinite(v))return EMPTY;
 const band=(sig.gaugeMax-sig.gaugeMin)*0.02;
 if(sig.direction==="low"){
  if(v<=sig.crit)return "crit";
  if(prev==="crit"||prev==="watch")return v>sig.watch+band?"ok":"watch";
  return v<=sig.watch?"watch":"ok";
 }
 if(v>=sig.crit)return "crit";
 if(prev==="crit"||prev==="watch")return v<sig.watch-band?"ok":"watch";
 return v>=sig.watch?"watch":"ok";
}
function fmt(v,d){return Number.isFinite(v)?Number(v).toFixed(d==null?1:d):"–";}
function rgba(hex,a){const n=parseInt(hex.slice(1),16);return `rgba(${(n>>16)&255},${(n>>8)&255},${n&255},${a})`;}
function limitText(s){return (s.direction==="low"?"min":"max")+" "+s.watch+" "+s.unit}
/* ---------- ring buffers, markers, console ---------- */
const MAX_POINTS=900;
const buffers=new Map(SIGNALS.map(s=>[s.key,[]]));
const markers=[];
const wallStart=Date.now()-performance.now();
const logs=[];
const seenAlerts=new Set();
function pushLog(msg,level){
 logs.push({t:((performance.now())/1000).toFixed(1),msg,level:level||"info"});
 if(logs.length>60)logs.shift();
 const el=$("console");
 if(!el)return;
 el.innerHTML=logs.slice(-30).map(l=>`<div class="${esc(l.level)}">[${esc(l.t)}s] ${esc(l.msg)}</div>`).join("");
 el.scrollTop=el.scrollHeight;
}
function pushSample(key,v,t,smooth){
 const s=byKey[key];if(!s||!Number.isFinite(v))return false;
 const arr=buffers.get(key);
 arr.push({t,v});if(arr.length>MAX_POINTS)arr.shift();
 s.current=v;s.currentT=t;
 if(!smooth||!Number.isFinite(s.shown))s.shown=v;
 const st=stateOf(s,v,s.lastState);
 if(st!==s.lastState){
  if(s.lastState!==null&&s.lastState!==EMPTY){
   if(st==="ok")pushLog(`${s.label} back to OK (${fmt(v,s.decimals)} ${s.unit})`,"ok");
   else pushLog(`${s.label} ${st.toUpperCase()}: ${fmt(v,s.decimals)} ${s.unit} · ${limitText(s)}`,st);
   if(st!=="ok"){markers.push({t,label:s.label.split(" ")[0],state:st});if(markers.length>40)markers.shift();}
  }
 }
 s.lastState=st;
 return true;
}
/* ---------- telemetry input: Teleplot text + CSV header rows ---------- */
let pendingHeader=null;
function tokensOf(line){return line.trim().replace(/^#+\s*/,"").split(/[,\s\t]+/).filter(Boolean);}
function ingestLine(rawLine){
 const trimmed=String(rawLine||"").trim();if(!trimmed)return "";
 if(trimmed.startsWith("#")){pendingHeader=tokensOf(trimmed);pushLog("Header set: "+pendingHeader.join(", "),"info");return "header: "+pendingHeader.join(", ");}
 const now=performance.now();let count=0;const unknown=[];
 const parsePairs=text=>{
  for(const part of text.replace(/^>\s*/,"").split(",")){
   const m=part.trim().match(/^([A-Za-z_][\w \-]*)\s*:\s*([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/);
   if(!m)continue;
   const key=ALIAS[m[1].trim().toLowerCase().replace(/\s+/g,"_")];
   if(!key){unknown.push(m[1]);continue;}
   if(pushSample(key,Number(m[2]),now))count++;
  }
 };
 const numericTokens=trimmed.replace(/^>\s*/,"").split(/[,\s\t]+/).filter(x=>x!=="");
 const numeric=numericTokens.map(Number);
 const looksNumeric=numeric.length>0&&numeric.every(Number.isFinite);
 if(looksNumeric&&(pendingHeader||!/^>?\s*[A-Za-z_]/.test(trimmed))){
  const cols=pendingHeader||["clamp","temp","batt","picks"];
  let start=0;
  if(/^(t|time|time_ms|time\(ms\)|ms)$/i.test(String(cols[0])))start=1;
  for(let i=start;i<cols.length&&i<numeric.length;i++){
   const cname=String(cols[i]).toLowerCase().replace(/[^a-z0-9_]/g,"");
   const key=ALIAS[cname];
   if(!key){unknown.push(cols[i]);continue;}
   if(pushSample(key,numeric[i],now))count++;
  }
 }else if(/^>?\s*[A-Za-z_][\w \-]*\s*:/.test(trimmed)){
  parsePairs(trimmed);
 }else{
  pushLog("Could not parse line: "+trimmed.slice(0,80),"watch");return "";
 }
 if(!count){pushLog("No known signal in line: "+trimmed.slice(0,80),"watch");return "";}
 const msg=`Parsed ${count} value${count===1?"":"s"}${unknown.length?" · ignored: "+unknown.join(", "):""}`;
 pushLog(msg,unknown.length?"watch":"ok");
 return msg;
}
/* ---------- gauges ---------- */
const gaugeEls={};
function arcPoint(frac){const a=Math.PI+Math.PI*Math.min(1,Math.max(0,frac));return {x:60+46*Math.cos(a),y:58+46*Math.sin(a)};}
function gaugeTicks(){return [0.2,0.4,0.6,0.8].map(f=>{const a=Math.PI+Math.PI*f,x1=60+38*Math.cos(a),y1=58+38*Math.sin(a),x2=60+42*Math.cos(a),y2=58+42*Math.sin(a);return `M${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}`;}).join(" ");}
function motionReduced(){return !!(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches);}
function buildGauges(){
 const wrap=$("gauges");wrap.innerHTML="";
 for(const s of SIGNALS){
  const el=document.createElement("div");el.className="gauge";
  el.innerHTML=`<div class="g-head"><span class="g-name">${esc(s.label)}</span><span class="g-state" data-state>–</span></div>`+
   `<svg viewBox="0 0 120 70" aria-hidden="true"><path class="g-track" d="M14 58 A46 46 0 0 1 106 58"/><path class="g-ticks" d="${gaugeTicks()}"/><path class="g-fill" data-fill d=""/><line data-limit stroke="${C.muted}" stroke-width="2" stroke-linecap="round"/></svg>`+
   `<div class="g-val"><b id="${s.valueId}">–</b><span>${esc(s.unit)}</span></div>`+
   `<div class="g-lim">${esc(limitText(s))}</div>`;
  wrap.appendChild(el);
  const lim=el.querySelector("[data-limit]");
  const lf=Math.min(1,Math.max(0,(s.watch-s.gaugeMin)/(s.gaugeMax-s.gaugeMin)));
  const a=Math.PI+Math.PI*lf,x1=60+36*Math.cos(a),y1=58+36*Math.sin(a),x2=60+54*Math.cos(a),y2=58+54*Math.sin(a);
  lim.setAttribute("x1",x1.toFixed(1));lim.setAttribute("y1",y1.toFixed(1));lim.setAttribute("x2",x2.toFixed(1));lim.setAttribute("y2",y2.toFixed(1));
  gaugeEls[s.key]={fill:el.querySelector("[data-fill]"),state:el.querySelector("[data-state]"),val:el.querySelector("b")};
 }
}
function updateGauges(dt){
 const reduce=motionReduced();
 for(const s of SIGNALS){
  const g=gaugeEls[s.key],v=s.current,st=s.lastState||stateOf(s,v);
  if(Number.isFinite(v)){
   if(!Number.isFinite(s.shown)||reduce||!dt)s.shown=v;
   else s.shown+=(v-s.shown)*(1-Math.exp(-dt/130));
  }
  const sv=Number.isFinite(s.shown)?s.shown:v;
  const frac=Number.isFinite(sv)?(sv-s.gaugeMin)/(s.gaugeMax-s.gaugeMin):0;
  if(frac<=0.001){g.fill.setAttribute("d","M14 58");}
  else{const p=arcPoint(frac);g.fill.setAttribute("d",`M14 58 A46 46 0 ${frac>0.999?1:0} 1 ${p.x.toFixed(2)} ${p.y.toFixed(2)}`);}
  g.fill.style.stroke=st==="crit"?C.crit:st==="watch"?C.watch:s.color;
  g.state.textContent=Number.isFinite(v)?(st===EMPTY?"–":st.toUpperCase()):"–";
  g.state.className="g-state "+(st===EMPTY?"":st);
  g.val.textContent=fmt(sv,s.decimals);
 }
}
/* ---------- chart: stacked tracks, pan, zoom, hover ---------- */
const cv=$("liveChart"),ctx=cv.getContext("2d"),tip=$("chartTip");
const PAD_L=56,PAD_R=14,PAD_T=8,PAD_B=24;
const DEFAULT_SPAN=24000,MIN_SPAN=3000,MAX_SPAN=180000;
let viewSpan=DEFAULT_SPAN,viewEnd=performance.now(),follow=true,autoscale=true;
let hover=null,drag=null;
function plotSize(){const w=cv.clientWidth||900,h=cv.clientHeight||380;return {w,h,plotW:Math.max(50,w-PAD_L-PAD_R),plotH:Math.max(60,h-PAD_T-PAD_B)};}
function lowerBound(arr,t){let lo=0,hi=arr.length;while(lo<hi){const mid=(lo+hi)>>1;if(arr[mid].t<t)lo=mid+1;else hi=mid;}return lo;}
function clampView(){
 const now=performance.now();
 if(viewEnd>now)viewEnd=now;
 let earliest=Infinity;for(const arr of buffers.values())if(arr.length)earliest=Math.min(earliest,arr[0].t);
 if(earliest!==Infinity&&viewEnd-viewSpan<earliest-2000)viewEnd=earliest-2000+viewSpan;
 viewSpan=Math.min(MAX_SPAN,Math.max(MIN_SPAN,viewSpan));
}
function resizeChart(){
 const dpr=Math.min(window.devicePixelRatio||1,2);
 const w=cv.clientWidth||900,h=cv.clientHeight||380;
 const cw=Math.round(w*dpr),ch=Math.round(h*dpr);
 if(cv.width!==cw||cv.height!==ch){cv.width=cw;cv.height=ch;}
 ctx.setTransform(dpr,0,0,dpr,0,0);
 return {w,h};
}
function drawChart(){
 const {w,h}=resizeChart();
 const {plotW,plotH}=plotSize();
 const now=performance.now();
 if(follow)viewEnd=now;
 clampView();
 const t1=viewEnd,t0=t1-viewSpan;
 ctx.clearRect(0,0,w,h);ctx.fillStyle=C.panel;ctx.fillRect(0,0,w,h);
 const vis=SIGNALS.filter(s=>s.visible);
 // vertical time grid across all tracks
 ctx.font="10px ui-sans-serif,system-ui,sans-serif";ctx.lineWidth=1;
 for(let k=0;k<=4;k++){
  const tt=t0+viewSpan*k/4,x=PAD_L+plotW*k/4;
  ctx.strokeStyle=C.grid;ctx.beginPath();ctx.moveTo(x,PAD_T);ctx.lineTo(x,PAD_T+plotH);ctx.stroke();
  ctx.fillStyle=C.muted;ctx.textAlign=k===0?"left":k===4?"right":"center";
  ctx.fillText(k===4&&follow?"now":Math.round((tt-t1)/1000)+" s",x,h-8);
 }
 if(!vis.length){
  ctx.fillStyle=C.muted;ctx.textAlign="center";ctx.font="13px ui-sans-serif,system-ui,sans-serif";
  ctx.fillText("No signals selected. Turn one on in the legend.",w/2,h/2);
  if(tip)tip.hidden=true;
  return;
 }
 const trackH=plotH/vis.length;
 const tips=[];
 vis.forEach((s,idx)=>{
  const top=PAD_T+idx*trackH+16,bot=PAD_T+(idx+1)*trackH-6,rowH=bot-top;
  const arr=buffers.get(s.key);
  const i0=lowerBound(arr,t0),inView=arr.slice(i0);
  let lo=Infinity,hi=-Infinity;
  for(const p of inView){if(p.t>t1)break;if(p.v<lo)lo=p.v;if(p.v>hi)hi=p.v;}
  if(!Number.isFinite(lo)){lo=autoscale?s.gaugeMin:0;hi=autoscale?s.gaugeMax:1;}
  if(autoscale){
   lo=Math.min(lo,s.watch);hi=Math.max(hi,s.watch);
   const span=Math.max(hi-lo,1e-6),pad=span*0.08;lo-=pad;hi+=pad;
  }else{lo=s.gaugeMin;hi=s.gaugeMax;}
  const yOf=v=>bot-(Math.min(hi,Math.max(lo,v))-lo)/(hi-lo)*rowH;
  const xOf=t=>PAD_L+(t-t0)/viewSpan*plotW;
  // track separator + labels
  ctx.strokeStyle=C.grid;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,PAD_T+idx*trackH);ctx.lineTo(w,PAD_T+idx*trackH);ctx.stroke();
  ctx.fillStyle=s.color;ctx.textAlign="left";ctx.font="700 11px ui-sans-serif,system-ui,sans-serif";
  ctx.fillText(s.label+" · "+s.unit,PAD_L+2,PAD_T+idx*trackH+11);
  ctx.fillStyle=C.muted;ctx.textAlign="right";ctx.font="10px ui-sans-serif,system-ui,sans-serif";
  ctx.fillText(fmt(s.current,s.decimals)+" "+s.unit,w-PAD_R,PAD_T+idx*trackH+11);
  // y axis ticks
  ctx.textAlign="right";ctx.fillStyle=C.muted;
  ctx.fillText(fmt(hi,s.decimals),PAD_L-8,top+8);
  ctx.fillText(fmt(lo,s.decimals),PAD_L-8,bot);
  // limit line
  if(s.watch>=lo&&s.watch<=hi){
   const ly=yOf(s.watch);
   ctx.save();ctx.strokeStyle=C.watch;ctx.globalAlpha=.55;ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(PAD_L,ly);ctx.lineTo(w-PAD_R,ly);ctx.stroke();ctx.restore();
  }
  // series
  const pts=[];
  for(const p of inView){if(p.t>t1)break;pts.push({x:xOf(p.t),y:yOf(p.v),t:p.t,v:p.v});}
  if(pts.length>1){
   const last=pts[pts.length-1];
   ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);
   for(let i=1;i<pts.length-1;i++){
    const p=pts[i],n=pts[i+1],mx=(p.x+n.x)/2,my=(p.y+n.y)/2;
    ctx.quadraticCurveTo(p.x,p.y,mx,my);
   }
   ctx.lineTo(last.x,last.y);
   ctx.strokeStyle=s.color;ctx.lineWidth=1.6;ctx.lineJoin="round";ctx.lineCap="round";ctx.stroke();
   ctx.lineTo(last.x,bot);ctx.lineTo(pts[0].x,bot);ctx.closePath();
   const grad=ctx.createLinearGradient?ctx.createLinearGradient(0,top,0,bot):null;
   if(grad){grad.addColorStop(0,rgba(s.color,.13));grad.addColorStop(1,rgba(s.color,0));ctx.fillStyle=grad;}
   else{ctx.globalAlpha=.08;ctx.fillStyle=s.color;}
   ctx.fill();ctx.globalAlpha=1;
  }
  if(pts.length){const last=pts[pts.length-1];ctx.beginPath();ctx.arc(last.x,last.y,3,0,Math.PI*2);ctx.fillStyle=s.color;ctx.fill();}
  if(hover){
   const ht=hover.time;let pick=null;
   if(ht>=t0&&ht<=t1){
    const j=lowerBound(arr,ht);
    const a=arr[j-1],b=arr[j];
    if(a&&b)pick=Math.abs(a.t-ht)<=Math.abs(b.t-ht)?a:b;else pick=a||b;
   }
   if(pick&&pick.t>=t0&&pick.t<=t1){
    const px=xOf(pick.t),py=yOf(pick.v);
    ctx.beginPath();ctx.arc(px,py,3.5,0,Math.PI*2);ctx.fillStyle=s.color;ctx.fill();
    ctx.beginPath();ctx.arc(px,py,7,0,Math.PI*2);ctx.strokeStyle=s.color;ctx.globalAlpha=.35;ctx.stroke();ctx.globalAlpha=1;
    tips.push({s,v:pick.v,t:pick.t,st:stateOf(s,pick.v)});
   }
  }
 });
 const shownMarkers=markers.filter(m=>m.t>=t0&&m.t<=t1).slice(-6);
 for(const m of shownMarkers){
  const mx=PAD_L+(m.t-t0)/viewSpan*plotW;
  ctx.save();ctx.strokeStyle=m.state==="crit"?C.crit:C.watch;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(mx,PAD_T);ctx.lineTo(mx,PAD_T+7);ctx.stroke();ctx.restore();
 }
 if(hover&&tips.length){
  const hx=PAD_L+(hover.time-t0)/viewSpan*plotW;
  ctx.strokeStyle="#c9ccd1";ctx.globalAlpha=.5;ctx.beginPath();ctx.moveTo(hx,PAD_T);ctx.lineTo(hx,PAD_T+plotH);ctx.stroke();ctx.globalAlpha=1;
  tip.hidden=false;
  tip.innerHTML=`<div><b>${esc(new Date(wallStart+hover.time).toLocaleTimeString())}</b> · ${((hover.time-t1)/1000).toFixed(1)} s</div>`+
   `<table>${tips.map(x=>`<tr><td><span style="color:${x.s.color}">●</span> ${esc(x.s.label)}</td><td>${fmt(x.v,x.s.decimals)} ${esc(x.s.unit)} <span class="${x.st}">${x.st.toUpperCase()}</span></td></tr>`).join("")}</table>`;
  const wrap=cv.parentElement.getBoundingClientRect();
  const tw=tip.offsetWidth||200;
  tip.style.left=Math.min(Math.max(8,hx+12),Math.max(8,wrap.width-tw-8))+"px";
  tip.style.top="12px";
 }else if(tip){tip.hidden=true;}
}
/* ---------- state timeline ---------- */
const strip=$("stateStrip"),sctx=strip.getContext("2d");
let lastStripKey="";
function drawStrip(){
 const dpr=Math.min(window.devicePixelRatio||1,2),w=strip.clientWidth||600,h=24;
 if(strip.width!==Math.round(w*dpr)||strip.height!==Math.round(h*dpr)){strip.width=Math.round(w*dpr);strip.height=Math.round(h*dpr);}
 sctx.setTransform(dpr,0,0,dpr,0,0);sctx.clearRect(0,0,w,h);
 const now=performance.now(),span=24000,t0=now-span,cols=120;
 const sample=cols;
 const bucket=new Array(cols).fill("off");
 for(const s of SIGNALS){
  const arr=buffers.get(s.key);const i0=lowerBound(arr,t0);
  for(let i=i0;i<arr.length;i++){
   const p=arr[i];if(p.t>now)break;
   const b=Math.min(cols-1,Math.max(0,Math.floor((p.t-t0)/span*cols)));
   const st=stateOf(s,p.v);
   if(RANK[st]>RANK[bucket[b]])bucket[b]=st;
  }
 }
 const bw=w/cols;
 for(let b=0;b<cols;b++){
  const st=bucket[b];
  sctx.fillStyle=st==="crit"?C.crit:st==="watch"?C.watch:st==="ok"?"#2f6f5f":"#2b2e33";
  sctx.fillRect(b*bw,0,Math.ceil(bw)+0.5,h);
 }
 const counts={ok:0,watch:0,crit:0};
 bucket.forEach(st=>{if(st==="ok")counts.ok++;else if(st==="watch")counts.watch++;else if(st==="crit")counts.crit++;});
 const note=`State timeline, last 24 s · OK ${counts.ok}/${sample} · WATCH ${counts.watch} · CRITICAL ${counts.crit}`;
 if(note!==lastStripKey){$("stripNote").textContent=note;lastStripKey=note;}
}
/* ---------- statistics + histograms ---------- */
function statsOf(arr){
 const vals=arr.map(p=>p.v).filter(Number.isFinite);if(!vals.length)return null;
 const sorted=vals.slice().sort((a,b)=>a-b),n=vals.length;
 const mean=vals.reduce((a,b)=>a+b,0)/n;
 const mid=Math.floor(n/2),median=n%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
 const std=Math.sqrt(vals.reduce((a,b)=>a+(b-mean)*(b-mean),0)/Math.max(1,n));
 return {now:vals[n-1],min:sorted[0],max:sorted[n-1],mean,median,std,n};
}
function updateStats(){
 const rows=SIGNALS.map(s=>{const st=statsOf(buffers.get(s.key));const d=s.decimals;
  return `<tr><td><span style="color:${s.color}">●</span> ${esc(s.label)}</td>`+
   (st?[st.now,st.min,st.max,st.mean,st.median,st.std].map(v=>`<td>${fmt(v,d)}</td>`).join(""):`<td colspan="6" class="small">waiting</td>`)+`</tr>`;
 }).join("");
 $("stats").innerHTML=`<table class="stats"><thead><tr><th>Signal</th><th>Now</th><th>Min</th><th>Max</th><th>Mean</th><th>Median</th><th>Std</th></tr></thead><tbody>${rows}</tbody></table>`;
 const html=SIGNALS.map(s=>{
  const arr=buffers.get(s.key).map(p=>p.v).filter(Number.isFinite);
  let lo=s.gaugeMin,hi=s.gaugeMax;if(arr.length){lo=Math.min(...arr);hi=Math.max(...arr);}
  if(hi<=lo)hi=lo+1;
  const bins=new Array(20).fill(0);
  for(const v of arr){const b=Math.min(19,Math.max(0,Math.floor((v-lo)/(hi-lo)*20)));bins[b]++;}
  const peak=Math.max(1,...bins);
  return `<div class="hist-row"><span>${esc(s.label)}</span><span>${fmt(lo,s.decimals)} – ${fmt(hi,s.decimals)} ${esc(s.unit)}</span></div>`+
   `<div class="hist" aria-hidden="true">${bins.map(n=>`<i class="${n?"on":""}" style="height:${Math.max(2,Math.round(n/peak*100))}%"></i>`).join("")}</div>`;
 }).join("");
 $("hists").innerHTML=html;
}
/* ---------- render loop ---------- */
let raf=null,lastHeavy=-1000,lastFrame=0;
function shouldAnimate(){return !motionReduced()&&!frozen&&!document.hidden&&follow;}
function scheduleRender(){
 if(raf)return;
 raf=requestAnimationFrame(frame);
}
function frame(ts){
 raf=null;
 const dt=lastFrame?Math.min(80,Math.max(8,ts-lastFrame)):16;lastFrame=ts;
 drawChart();updateGauges(dt);drawStrip();
 if(ts-lastHeavy>500){lastHeavy=ts;updateStats();}
 if(shouldAnimate())scheduleRender();else lastFrame=0;
}
/* ---------- synthetic signal generator (labelled demo, duty-cycle pick model) ---------- */
function gauss(){let u=0,v=0;while(!u)u=Math.random();while(!v)v=Math.random();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);}
const sim={clock:0,temp:61,batt:78,picks:318,cycle:11.2,phase:3.4};
function simStep(dt,t){
 sim.clock+=dt;sim.phase+=dt;
 if(sim.phase>=sim.cycle){sim.phase-=sim.cycle;sim.cycle=10.8+Math.random()*0.9;}
 const lifting=sim.phase>1.2&&sim.phase<6.2;
 const releasing=sim.phase>sim.cycle-1.0;
 let clampTarget=1240+18*Math.sin(sim.clock/55);
 if(releasing)clampTarget=1140+12*Math.sin(sim.clock*0.4);
 else if(sim.phase<0.7)clampTarget=1280;
 pushSample("clamp",clampTarget+gauss()*6,t,true);
 const tempTarget=58+11*(lifting?1:0)+0.7*Math.sin(sim.clock/43);
 sim.temp+=(tempTarget-sim.temp)*Math.min(1,dt/26)+gauss()*0.12;
 pushSample("temp",sim.temp,t,true);
 sim.batt-=dt*0.028;if(sim.batt<20)sim.batt=92;
 pushSample("batt",sim.batt-(lifting?0.7:0)+gauss()*0.08,t,true);
 const pickTarget=3600/sim.cycle+8*Math.sin(sim.clock/19);
 sim.picks+=(pickTarget-sim.picks)*Math.min(1,dt/3)+gauss()*1.2;
 pushSample("picks",sim.picks,t,true);
}
function genTick(){
 if(frozen||document.hidden)return;
 simStep(0.2,performance.now());
 scheduleRender();
}
/* ---------- console + legend + controls ---------- */
function buildLegend(){
 const wrap=$("legend");wrap.innerHTML="";
 for(const s of SIGNALS){
  const b=document.createElement("button");b.type="button";b.setAttribute("aria-pressed","true");
  b.innerHTML=`<i style="background:${s.color}"></i>${esc(s.label)}`;
  b.addEventListener("click",()=>{s.visible=!s.visible;b.setAttribute("aria-pressed",String(s.visible));scheduleRender();});
  wrap.appendChild(b);
 }
}
function setFrozen(next){
 frozen=next;
 $("btnFreeze").setAttribute("aria-pressed",String(frozen));
 $("btnFreeze").textContent=frozen?"Resume":"Freeze";
 paintMode();pushLog(frozen?"View frozen · feed paused":"Live feed resumed",frozen?"watch":"ok");scheduleRender();
}
function resetView(){
 viewSpan=DEFAULT_SPAN;follow=true;autoscale=true;hover=null;
 $("btnAuto").setAttribute("aria-pressed","true");
 pushLog("View reset · live window, autoscale on","info");scheduleRender();
}
function exportCsv(){
 const times=new Set();
 for(const arr of buffers.values())for(const p of arr)times.add(p.t);
 const sorted=[...times].sort((a,b)=>a-b);
 const lookup=new Map(SIGNALS.map(s=>[s.key,new Map(buffers.get(s.key).map(p=>[p.t,p.v]))]));
 const cols=SIGNALS.map(s=>`${s.key}_${s.unit.replace(/[^A-Za-z0-9]/g,"")}`);
 const lines=["time_ms,time_iso,"+cols.join(",")];
 for(const t of sorted){
  const vals=SIGNALS.map(s=>{const v=lookup.get(s.key).get(t);return v==null?"":fmt(v,s.decimals);});
  lines.push([t.toFixed(0),new Date(wallStart+t).toISOString(),...vals].join(","));
 }
 const blob=new Blob(["\ufeff"+lines.join("\n")+"\n"],{type:"text/csv;charset=utf-8"});
 download("fleet-signals-"+new Date().toISOString().slice(0,19).replace(/[:T]/g,"-")+".csv",blob);
 pushLog(`CSV export: ${sorted.length} rows, ${SIGNALS.length} signals`,"ok");
}
function download(name,blob){
 const url=URL.createObjectURL(blob),a=document.createElement("a");
 a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function savePng(){
 if(cv.toBlob)cv.toBlob(blob=>{if(!blob){pushLog("PNG export failed: empty canvas","watch");return;}download("fleet-signals-"+new Date().toISOString().slice(0,19).replace(/[:T]/g,"-")+".png",blob);pushLog("PNG export: "+Math.round(blob.size/1024)+" KB","ok");},"image/png");
}
function wireChart(){
 const rect=()=>cv.getBoundingClientRect();
 const localX=e=>e.clientX-rect().left;
 const timeAt=x=>{const {plotW}=plotSize();const ratio=Math.min(1,Math.max(0,(x-PAD_L)/plotW));return (viewEnd-viewSpan)+ratio*viewSpan;};
 cv.addEventListener("pointermove",e=>{
  const {w}=plotSize(),x=localX(e),y=e.clientY-rect().top;
  if(drag){
   const dx=x-drag.x;drag.x=x;
   if(Math.abs(dx)>0){viewEnd-=dx/(plotSize().plotW)*viewSpan;follow=false;hover=null;}
   scheduleRender();return;
  }
  if(x>=PAD_L&&x<=w-PAD_R&&y>=PAD_T){hover={x,y,time:timeAt(x)};scheduleRender();}
  else if(hover){hover=null;scheduleRender();}
 });
 cv.addEventListener("pointerdown",e=>{
  if(e.button!==0&&e.pointerType==="mouse")return;
  drag={x:localX(e),time:timeAt(localX(e))};
  cv.setPointerCapture(e.pointerId);cv.style.cursor="grabbing";hover=null;scheduleRender();
 });
 const endDrag=e=>{if(!drag)return;drag=null;cv.style.cursor="crosshair";try{cv.releasePointerCapture(e.pointerId);}catch(_){}scheduleRender();};
 cv.addEventListener("pointerup",endDrag);cv.addEventListener("pointercancel",endDrag);
 cv.addEventListener("pointerleave",()=>{if(!drag){hover=null;scheduleRender();}});
 cv.addEventListener("wheel",e=>{
  e.preventDefault();
  const {plotW,w}=plotSize(),x=localX(e);
  if(x<PAD_L||x>w-PAD_R)return;
  const rectW=plotW,ratio=(x-PAD_L)/rectW;
  const t1=viewEnd,t0=t1-viewSpan,anchor=t0+ratio*viewSpan;
  const factor=e.deltaY>0?1.15:1/1.15;
  const ns=Math.min(MAX_SPAN,Math.max(MIN_SPAN,viewSpan*factor));
  viewEnd=anchor+(1-ratio)*ns;viewSpan=ns;follow=false;hover=null;
  clampView();scheduleRender();
 },{passive:false});
 cv.addEventListener("dblclick",()=>resetView());
 cv.addEventListener("keydown",e=>{
  let used=true;
  if(e.key==="ArrowLeft"){viewEnd-=viewSpan*0.12;follow=false;}
  else if(e.key==="ArrowRight"){viewEnd+=viewSpan*0.12;follow=false;}
  else if(e.key==="+"||e.key==="="){viewSpan/=1.25;}
  else if(e.key==="-"){viewSpan*=1.25;}
  else if(e.key==="Home"){resetView();return;}
  else if(e.key===" "){e.preventDefault();setFrozen(!frozen);return;}
  else used=false;
  if(used){e.preventDefault();clampView();scheduleRender();}
 });
}
function wireControls(){
 $("btnFreeze").addEventListener("click",()=>setFrozen(!frozen));
 $("btnAuto").addEventListener("click",()=>{autoscale=!autoscale;$("btnAuto").setAttribute("aria-pressed",String(autoscale));pushLog(autoscale?"Autoscale on · Y fits the visible samples":"Autoscale off · fixed gauge ranges","info");scheduleRender();});
 $("btnLive").addEventListener("click",()=>{follow=true;hover=null;scheduleRender();pushLog("Back to live window","info");});
 $("btnReset").addEventListener("click",resetView);
 $("btnCsv").addEventListener("click",exportCsv);
 $("btnPng").addEventListener("click",savePng);
 $("sendForm").addEventListener("submit",e=>{
  e.preventDefault();
  const el=$("sendLine");
  if(ingestLine(el.value)){el.value="";scheduleRender();}
 });
 if(window.ResizeObserver)new ResizeObserver(()=>scheduleRender()).observe(cv);
 window.addEventListener("resize",()=>scheduleRender());
}
/* ---------- reliability snapshot polling (unchanged contract) ---------- */
function render(data,live){
 apiLive=live;paintMode();
 $("count").textContent=data.events;$("assets").textContent=data.assets;
 $("accepted").textContent=live?"Polling the local SQLite event API every 2 seconds":"Labelled synthetic fallback snapshot";
 $("pareto").innerHTML=data.pareto.slice(0,6).map(x=>`<div class="row"><span>${esc(x.mode)}</span><b>${Number(x.events)||0} events · cum ${Math.round((Number(x.cumulative_share)||0)*100)}%</b></div><div class="bar"><i style="width:${Math.min(100,Math.max(0,(Number(x.cumulative_share)||0)*100))}%"></i></div>`).join("");
 $("alerts").innerHTML=data.alerts.length?data.alerts.slice(0,8).map(x=>`<div class="row"><span class="${x.status==="CRITICAL"?"crit":"watch"}">${esc(x.asset_id)} · ${esc(x.status)}</span><span>health ${Number(x.health_score)||0} · ${esc(x.top_mode||"")}</span></div>`).join(""):"<div class='ok'>No current alerts</div>";
 $("fleet").innerHTML=data.fleet.slice(0,10).map(x=>`<div class="row"><span>${esc(x.asset_id)}</span><span class="${x.status==="CRITICAL"?"crit":x.status==="WATCH"?"watch":"ok"}">${Number(x.health_score)||0} · ${esc(x.top_mode||"")}</span></div>`).join("");
 if(live){
  for(const a of data.alerts){
   const key=a.asset_id+"|"+a.status;if(seenAlerts.has(key))continue;seenAlerts.add(key);
   if(a.status==="OK")continue;
   const level=a.status==="CRITICAL"?"crit":"watch";
   pushLog(`Fleet alert ${a.asset_id}: ${a.status} · health ${a.health_score} · ${a.top_mode||""}`,level);
   markers.push({t:performance.now(),label:a.asset_id,state:level});
   if(markers.length>40)markers.shift();
  }
 }
}
async function tick(){
 try{
  const responses=await Promise.all(["/health","/pareto","/fleet","/alerts"].map(u=>fetch(u,{cache:"no-store"})));
  if(responses.some(r=>!r.ok||!(r.headers.get("content-type")||"").includes("application/json")))throw new Error("API unavailable");
  const [h,p,f,a]=await Promise.all(responses.map(r=>r.json()));
  const fleet=Array.isArray(f.fleet)?f.fleet:[];
  const wasLive=apiLive;
  render({events:Number(h.events)||0,assets:new Set(fleet.map(x=>x.asset_id)).size,pareto:p.pareto||[],alerts:a.alerts||[],fleet},true);
  if(!wasLive)pushLog("Local API connected · polling every 2 s","ok");
 }catch(_){
  if(apiLive)pushLog("Local API lost · falling back to labelled synthetic snapshot","watch");
  render(fallback,false);
 }
}
/* ---------- boot ---------- */
buildGauges();buildLegend();wireControls();wireChart();
pushLog("Browser demo · synthetic signal generator, 5 Hz duty-cycle pick model · no production telemetry","info");
render(fallback,false);tick();setInterval(tick,2000);
const boot=performance.now();
for(let i=0;i<70;i++)simStep(0.2,boot-(70-i)*200);
setInterval(genTick,200);
scheduleRender();
if(globalThis.crypto&&crypto.subtle){crypto.subtle.digest("SHA-256",new TextEncoder().encode("browser-demo|CP-007|case_drop|synthetic")).then(b=>{$("digest").textContent="Digest demonstration only · sha256:"+[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");});}
