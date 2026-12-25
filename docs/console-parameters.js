// Illustrative capacity screens only. Never write to the incident or release gate.
function estimate(p) {
  const speed = Math.min(p.speed, p.limit);
  const stop = speed*p.delay + speed**2/(2*p.brake);
  const torque = (p.mass+p.payload)*p.accel*p.radius/2;
  const cycle = 6/speed + 2*p.height/p.lift + 4;
  const watts = 420 + 350*speed + .08*p.payload*9.81*p.lift/.85;
  const runtime = p.battery*1000/watts;
  const downtime = p.swap + 60*p.battery/p.charge;
  const picks = 3600/cycle * Math.min(p.duty/100, runtime/(runtime+downtime/60));
  const inspected = Math.min(p.arrivals,p.capacity);
  const accepted = p.vision >= p.grade ? inspected*(1-p.reject/100) : 0;
  return {cycle,stop, torque, runtime, downtime, picks, accepted,
    review: inspected-accepted, queue:p.arrivals-inspected,
    clearance:(p.aisle-Math.max(p.width,p.carton))/2,
    opening:p.rack-p.carton, margin:Math.min(p.zone,p.scanner)-stop};
}
if (typeof module !== 'undefined') module.exports = estimate;
else (() => {
  const groups = [
    ['Travel', [
      ['limit','Local speed cap','m/s',.2,2.2,.1,1.4],
      ['delay','Response delay','s',0,1,.05,.2],
      ['brake','Deceleration','m/s²',.2,2,.05,.8],
      ['scanner','Scanner range','m',.5,6,.1,3],
      ['zone','Zone radius','m',.5,5,.1,2],
      ['accel','Acceleration','m/s²',.2,1.2,.05,.55],
      ['radius','Wheel radius','m',.05,.3,.01,.12]]],
    ['Fit & energy', [
      ['width','Base width','m',.6,2,.05,1],
      ['aisle','Aisle width','m',1.2,4,.1,2.6],
      ['carton','Case width','m',.2,1.5,.05,.6],
      ['rack','Rack opening','m',.4,2,.05,.9],
      ['height','Pick height','m',.3,5,.1,1.8],
      ['charge','Charge power','kW',1,20,.5,7],
      ['swap','Battery handling','min',0,60,1,5],
      ['duty','Target duty','%',10,100,1,90]]],
    ['Sort lane', [
      ['arrivals','Inbound','/h',10,600,10,240],
      ['capacity','Lane capacity','/h',10,600,10,270],
      ['vision','Batch confidence','%',50,100,.5,96],
      ['grade','Minimum confidence','%',50,100,.5,90],
      ['reject','Reject rate','%',0,100,1,6]]]
  ];
  const root=document.getElementById('parameters');
  root.innerHTML='<header><div><h2>Operating envelope</h2>Simulation · uses speed, mass, payload, lift and battery from the bench</div><button type="button">Reset these inputs</button></header>'+
    '<div class="screens">'+groups.map(([name,fields],i)=>`
    <section><h3>${name}</h3><div class="readout" aria-live="polite"></div>
    ${fields.map(([key,label,unit,min,max,step,value])=>`
      <label for="op-${key}">${label} <output for="op-${key}"></output></label>
      <input type="range" id="op-${key}" data-unit="${unit}" min="${min}" max="${max}" step="${step}" value="${value}">`).join('')}</section>`).join('')+
    '</div><div class="quick"><a id="test47">Compare in Fleet<span id="transfer47"></span></a></div><p>Planning estimates only. Travel assumes constant braking after delay and two driven wheels without losses. Fit assumes centered loads. Picks use 6 m travel, a round trip lift, 4 s handling and full charging plus handling time. Below minimum confidence the entire inspected batch goes to review. These estimates cannot release a hold.</p>';
  const sliders=[...root.querySelectorAll('input')];
  const panels=root.querySelectorAll('.readout');
  const bench=['speed','mass','payload','lift','battery'].map(k=>document.getElementById(k));
  function render(){
    const p={};
    for(const el of bench) p[el.id]=+el.value;
    for(const el of sliders){
      p[el.id.slice(3)]=+el.value;
      el.previousElementSibling.querySelector('output').textContent=el.value+' '+el.dataset.unit;
    }
    const r=estimate(p);
    const proposal={pick:Math.round(r.cycle),inspect:Math.round(3600/p.capacity),
      reject:p.vision<p.grade?100:Math.round(p.reject/5)*5};
    const outside=proposal.pick>45||proposal.pick<10||proposal.inspect>35||proposal.inspect<4;
    const link=document.getElementById('test47');
    if(outside)link.removeAttribute('href');
    else link.href='god-panel.html?v=47&'+new URLSearchParams(proposal)+'#plans';
    document.getElementById('transfer47').textContent=outside?
      'Outside fleet model · pick must be 10–45 s and inspection 4–35 s.':
      'Preview only · '+proposal.pick+' s pick, '+proposal.inspect+' s inspection, '+proposal.reject+'% diverted. Rounded to fleet increments.';
    function show(i,title,value,detail,ratio,warn){
      panels[i].classList.toggle('warning',warn);
      panels[i].innerHTML=`<small>${title}</small><strong>${value}</strong><div><i style="width:${Math.min(100,100*ratio)}%"></i></div>${detail}`;
    }
    show(0,'Stopping distance',r.stop.toFixed(2)+' m',
      'Range margin '+r.margin.toFixed(2)+' m · '+r.torque.toFixed(1)+' N·m per wheel',
      r.stop/Math.min(p.zone,p.scanner),r.margin<=0);
    show(1,'Potential picks / h',Math.round(r.picks),
      r.clearance.toFixed(2)+' m per side · rack gap '+r.opening.toFixed(2)+' m<br>'+r.runtime.toFixed(1)+' h active · '+Math.round(r.downtime)+' min recharge & handling',
      r.runtime/(r.runtime+r.downtime/60),r.clearance<=0||r.opening<=0);
    show(2,'Accepted pallets / h',r.accepted.toFixed(1),
      r.review.toFixed(1)+' /h review or reject · '+r.queue+' /h backlog growth',
      r.accepted/p.arrivals,r.queue>0||p.vision<p.grade);
  }
  [...sliders,...bench].forEach(el=>el.addEventListener('input',render));
  root.querySelector('button').onclick=()=>{sliders.forEach(el=>el.value=el.defaultValue);render()};
  render();
})();
