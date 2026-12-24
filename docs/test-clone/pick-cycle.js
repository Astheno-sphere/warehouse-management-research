/* One reserved aisle. Units queue at the entrance and exit at the far end. */
function fleetStudy(){
 const units=['CP-007','CP-008','CP-009'].map((id,i)=>({id,soc:[62,22,45][i],loads:0}));
 const queue=units.slice(), log=[];
 let active=null,t=0,clock=0,kg=24,total=0;
 function record(action){
  log.unshift({second:clock,unit:active?.id,action,kg});
  log.length=Math.min(100,log.length);
 }
 function step(dt,input){
  clock+=dt;
  if(input.block)return 'Protected field occupied';
  units.forEach(u=>{if(u.charge&&(u.soc=Math.min(90,u.soc+dt*2))>=90){u.charge=false;queue.push(u)}});
  if(!active){
   if(input.mass>30)return 'Over 30 kg · job rejected';
   if(!queue.length)return 'Charging';
   active=queue.shift();kg=input.mass;record('Reserve aisle');
  }
  t=Math.min(20,t+dt);
  if(t===20){
   total+=kg;active.loads++;active.soc-=6;record('Exit with load');
   if(active.soc<20){active.charge=true;record('Charge')}else queue.push(active);
   active=null;t=0;
  }
  return '';
 }
 return {step,units,queue,log,state:()=>({active,t,kg,total,clock})};
}
if(typeof module!=='undefined')module.exports=fleetStudy;
else if(document.body.id!=='preview'){
 const host=document.getElementById('cycle');
 host.innerHTML=`<small>01 / SHARED AISLE · SIMULATION</small>
 <div class="bar"><h2 id="phase" aria-live="polite"></h2><button id="goCycle">Run fleet</button><button id="oneSec">+1 s</button><button id="rewind">Reset</button></div>
 <div class="deck"><div><svg viewBox="0 0 660 365" width="100%" role="img" aria-label="Front section of a two-level aisle and a plan of the reserved lane">
 <defs><linearGradient id="steel"><stop stop-color="#5a748a"/><stop offset=".45" stop-color="#d1dee7"/><stop offset="1" stop-color="#68859b"/></linearGradient>
 <pattern id="mesh" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M22 0H0V22" stroke="#16293b" fill="none"/></pattern>
 <g id="rack"><path d="M10 256V36H158V256M16 36L152 256M152 36L16 256" stroke="#415b70" stroke-width="5" fill="none"/>
 <path d="M5 95H165M5 189H165" stroke="#8aa3b6" stroke-width="7"/>
 <path d="M20 91V52H85V91ZM20 185V146H85V185Z" fill="#334e63" stroke="#658196"/></g></defs>
 <rect width="660" height="365" fill="#09131e"/><rect width="660" height="256" fill="url(#mesh)"/>
 <use href="#rack"/><use href="#rack" transform="translate(660) scale(-1 1)"/>
 <path d="M0 257H660" stroke="#627989"/><g id="motion"></g></svg>
 <div class="bar"><label>Next job <select id="jobMass"><option>12</option><option selected>24</option><option>30</option><option>32</option></select> kg</label><label><input type="checkbox" id="fieldStop"> Occupy safety field</label></div></div>
 <div><small>AISLE RESERVATION / FIFO</small><div id="dispatch"></div><p id="moved"></p><small>EVENT HISTORY</small><div id="historyList"></div><p><a id="focusPart" href="machine.html#model">Inspect assembly →</a></p></div></div>
 <details><summary>Study assumptions and sources</summary><p>One case per trip. Side and level alternate by job. The section projects rear placement onto the centreline. Timing, battery drain, charging, queue and field stops are illustrative. No safety validation or hardware connection. The CAD study below is independent. Reset clears this session.</p>
 <a href="https://www.solwr-robotics.com/products/grab">Grab capabilities ↗</a> · <a href="https://www.solwr-robotics.com/customer-case">H.I. Giørtz case handling ↗</a></details>`;
 const el=id=>document.getElementById(id);
 let sim=fleetStudy(),running=false,last=0;
 const ramp=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)};
 function render(dt){
  const hold=sim.step(dt,{block:el('fieldStop').checked,mass:+el('jobMass').value});
  const {active,t,kg,total,clock}=sim.state(),n=sim.units.reduce((v,u)=>v+u.loads,0);
  const side=n%2?1:-1,level=n%4<2?2:1,y=level===2?52:146;
  const reach=side*202,arm=reach*(ramp((t-4)/3)-ramp((t-9)/3));
  const z=52+(y-52)*ramp((t-2)/2)-18*ramp(t-8)+(190-y)*ramp((t-12)/3)-120*ramp(t-16);
  const cx=t<8?reach:arm,cy=t<8?y:t>=16?172:z;
  const phase=['Approach','Align','Extend','Grip','Lift','Retract','Lower','Release','Depart','Exit'][[2,4,7,8,9,12,15,16,18,21].findIndex(v=>t<v)];
  el('phase').textContent=hold||(active?phase+' · '+(side<0?'Left':'Right')+' / L'+level:'Aisle clear');
  const pos=28+300*ramp(t/2)+300*ramp((t-18)/2);
  el('motion').innerHTML=`<g font-family="monospace" font-size="15" fill="#acc6dc">
  <text x="12" y="22">L2</text><text x="498" y="22">L2</text><text x="12" y="125">L1</text><text x="498" y="125">L1</text>
  <text x="330" y="22" text-anchor="middle">SECTION / ${active?.id||'STANDBY'}</text>
  <path d="M12 315H648" stroke="#20394e" stroke-width="32"/><path d="M12 315H648" stroke="#839bad" stroke-dasharray="8 8"/>
  <text x="12" y="290">ENTRY</text><text x="597" y="290">EXIT</text><text x="12" y="355">PLAN / ${clock.toFixed(1)} s</text>
  ${active?`<rect x="${pos-20}" y="302" width="40" height="26" rx="5" fill="${hold?'#ff9266':'#55e0c6'}"/>
  <g opacity="${.65+.35*(ramp(t/2)-ramp((t-18)/2))}">
  <path d="M285 223V32H375V223" stroke="url(#steel)" stroke-width="12" fill="none"/>
  <rect x="252" y="216" width="156" height="33" rx="7" fill="url(#steel)"/>
  <path d="M268 214H392" stroke="#ce965c" stroke-width="7"/>
  <path d="M271 248H295M365 248H389" stroke="#334358" stroke-width="16"/>
  <rect x="264" y="225" width="132" height="5" fill="${hold?'#ff9266':'#55e0c6'}"/>
  <path d="M330 ${z-10}h${arm}" stroke="#94afc2" stroke-width="12"/>
  <rect x="${303+arm}" y="${z-7}" width="54" height="7" fill="#57e1ce"/>
  </g><g transform="translate(${330+cx} ${cy})"><rect x="-30" width="60" height="39" fill="#deb179"/><path d="M0 0V10" stroke="#ffda98" stroke-width="9"/><text y="29" text-anchor="middle" fill="#152031">${kg}kg</text></g>`:''}</g>`;
  el('dispatch').innerHTML=sim.units.map(u=>`<p style="padding:9px;border-left:3px solid ${active===u?'#55dec9':'#354960'}">${u.id} · ${u.charge?'Charging':active===u?hold?'Held':'Reserved':'Queue '+(sim.queue.indexOf(u)+1)} · ${Math.floor(u.soc)}%</p>`).join('');
  el('moved').textContent=n+' cases delivered · '+total+' kg';
  el('historyList').innerHTML=sim.log.slice(0,3).map(e=>`<div>${e.second.toFixed(1)} s · ${e.unit} · ${e.action}</div>`).join('');
  const i=t<2||t>=18?29:t>=4&&t<12?13:10;
  el('focusPart').href='machine.html?solid='+i+'#model';
  el('focusPart').textContent='Inspect '+(i===29?'drive':i===13?'gripper':'lift')+' in CAD →';
 }
 function run(on){running=on;el('goCycle').textContent=on?'Pause':'Run fleet';last=performance.now()}
 setInterval(()=>{if(running){const now=performance.now();render(Math.min(.1,(now-last)/1000));last=now}},50);
 el('goCycle').onclick=()=>run(!running);
 el('oneSec').onclick=()=>{run(false);render(1)};
 el('rewind').onclick=()=>{run(false);sim=fleetStudy();el('fieldStop').checked=false;render(0)};
 el('fieldStop').onchange=el('jobMass').onchange=()=>render(0);
 render(0);
}
