const {initial,tick}=require('../docs/console-flow.js'),assert=require('node:assert/strict');
function run(s,n){
 for(let i=0;i<n;i++){
  tick(s);
  const busy=s.units.filter(u=>u.job).length;
  assert.equal(s.created,s.shipped+busy+s.queue.length);
  assert.equal(2+s.good,s.stock+s.shipped+busy);
  assert(s.stock>=0&&s.stock<=5);
  assert(s.units.filter(u=>u.phase==='Transfer').length<=1);
 }
 return s;
}
const s=initial();s.p.blocked=true;run(s,100);assert.equal(s.shipped,0);
s.p.blocked=false;tick(s);s.h={unit:s.owner};run(s,20);assert.equal(s.shipped,0);
s.h=null;run(s,500);assert(s.shipped>20);
const r=initial();r.p.reject=100;run(r,300);assert.equal(r.shipped,2);
const h=initial();h.h={unit:'SR-001'};run(h,120);assert.equal(h.good,0);
assert.deepEqual(run(initial(),1000),run(initial(),1000));
console.log('Flow tests passed');

const counts=run(initial(),600).units.map(u=>u.done);
assert(Math.max(...counts)-Math.min(...counts)<=1);

const {floorView,outlook}=require('../docs/console-flow.js');
const model=run(initial(),90);
const frame={...model,waiting:model.queue.length,queue:null};
const before=JSON.stringify(frame);
assert.equal(outlook(frame),run(structuredClone(model),120).shipped-model.shipped);
assert.equal(before,JSON.stringify(frame));
assert.equal(outlook({...frame,p:{...frame.p,blocked:true}}),0);
const svg=floorView(frame,frame.units,frame.status,'CP-007',true,true);
assert(!/NaN|undefined/.test(svg));
assert.equal(svg.match(/data-unit=/g).length,4);

const results=require('../docs/console-flow.js').compare(frame);
assert.equal(results[0].done,run(structuredClone(model),600).shipped-model.shipped);
assert.equal(JSON.stringify(frame),before);
const constrained=initial();Object.assign(constrained.p,{capacity:2,reserve:45,transfer:13});run(constrained,600);assert(constrained.shipped>0);

const study=require('../docs/console-flow.js').sensitivity(frame);
assert.equal(study.length,25);
assert.equal(study.find(x=>x.inspect===12&&x.pick===16).delivered,results[0].done);
assert.equal(JSON.stringify(frame),before);
const solo=initial();Object.assign(solo.p,{crew:1,charge:1,drain:15});
run(solo,900);assert(solo.shipped>0);assert.equal(solo.units[1].done,0);
