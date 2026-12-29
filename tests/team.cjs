const assert=require('node:assert/strict'),{start,advance,inject,repair,modes,forecast}=require('../docs/team.js');
for(const key in modes)for(const outcome of ['dip','repeat','stable']){
 const r=start(key);const run=n=>{for(let i=0;i<n;i++)advance(r)};
 run(24);assert.deepEqual(r.a,r.b);inject(r);run(5);assert.notEqual(forecast(r),null);run(14);
 assert.equal(r.a.h.unit,modes[key][1]);assert.equal(r.incidents.length,1);assert(!repair(r,' ','stable'));
 assert.equal(repair(r,'Test',outcome),outcome!=='dip');run(40);
 assert.equal(r.phase,outcome==='stable'?'Observed':'Held');
 assert.equal(r.incidents.length,outcome==='repeat'?2:1);
 assert.equal(r.a.created,r.a.shipped+r.a.queue.length+r.a.units.filter(u=>u.job).length);
}
console.log('18 incident / repair combinations passed')
