const {simulate}=require('../docs/replay.js'),assert=require('node:assert/strict');
for(const surface of [-5,24])for(const kg of [10,28])for(const outcome of ['stable','leak','dip']){
 const config={surface,rh:70,kg,outcome};
 const pending=simulate(config,' ');
 assert.equal(pending.tests.length,0);
 const r=simulate(config,'Replaced seal');
 assert.deepEqual(r.dispatch.map(x=>x.action),['Queued','Assigned','Delivered']);
 assert.equal(r.dispatch[1].unit,'CP-014');
 assert.equal(r.tests.length,3);
 assert.deepEqual(r.frames.slice(0,pending.frames.length),pending.frames);
 if(outcome==='dip'){
  assert.equal(r.tests[1].review.after.below,3);
  assert(!r.followUp);assert.equal(r.frames.at(-1).robots[0].phase,'Held');
 }else if(outcome==='leak'){
  assert.equal(r.followUp.phase,'Recurred');assert.equal(r.frames.at(-1).robots[0].phase,'Held');
 }else assert.equal(r.followUp.completed,3);
}
console.log('12 configurations with and without intervention passed');
const {timeline}=require('../docs/console-study.js');
assert.deepEqual(timeline({before:[[1,62],[2,58]],samples:[[2,58],[70,61]]}),[[1,62],[2,58],[70,61]]);
assert.deepEqual(timeline(null),[]);
