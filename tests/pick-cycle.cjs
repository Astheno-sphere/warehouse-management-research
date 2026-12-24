const assert=require('node:assert/strict'),study=require('../docs/pick-cycle.js');
const sim=study(),job={mass:24};
assert.match(sim.step(1,{mass:32}),/rejected/);
assert.equal(sim.state().active,null);
sim.step(6,job);
sim.step(1,{...job,block:true});
assert.equal(sim.state().t,6);
for(let i=6;i<40;i++)sim.step(1,job);
assert.equal(sim.state().total,48);
assert(sim.units[1].charge);
for(let i=0;i<120;i++){
 sim.step(1,job);
 const all=[...sim.queue,...sim.units.filter(u=>u.charge),sim.state().active].filter(Boolean);
 assert.equal(all.length,3);assert.equal(new Set(all).size,3);
}
assert(sim.units[1].loads>1);
console.log('Queue, hold, mass limit, charging and return passed');
