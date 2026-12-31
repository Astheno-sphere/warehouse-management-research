const assert=require('node:assert/strict');
const svc=require('../docs/service56.js');
const {start,advance,inject,repair,modes}=require('../docs/team.js');
const header='order,arrival_s,target_s\n';
assert.throws(()=>svc.orders(header+'a,1,20\na,2,20'));
assert.throws(()=>svc.orders(header+'b,0,65'));
const a=start();a.a.schedule=a.b.schedule=svc.orders(header+'late,44,20\nfirst,1,60\nsecond,1,60');
for(let j=0;j<200;j++)advance(a);
assert.deepEqual(a.a,a.b);assert.equal(a.a.created,3);assert.equal(a.a.shipped,3);
assert.equal(a.a.receipts[3].external,'late');
for(const [key,m] of Object.entries(modes)){
 const r=start(key);r.id='shift';
 const run=n=>{for(let j=0;j<n;j++)advance(r)};
 run(24);inject(r);run(17);assert.equal(r.phase,'Held');
 const csv=bad=>['asset,signal,unit,cycle,sample,value',...Array.from({length:36},(_,i)=>[m[1],key,m[2],1+Math.floor(i/12),1+i%12,bad&&i===32?m[4]+Math.sign(m[4]-m[3]):m[3]].join(','))].join('\n');
 const fields={owner:'Tech',revision:'A',note:'Check',outcome:'import',kit:true,text:csv(true)};
 for(const text of ['',csv(false).replace(m[1],'BAD'),csv(false).replace(',1,1,',',1,3,')]){
  assert.throws(()=>svc.submit(r,m,repair,{...fields,text}));assert.equal(r.stock56[key],2)
 }
 assert(!svc.submit(r,m,repair,fields));assert.equal(r.phase,'Held');assert.equal(r.stock56[key],1);
 assert(svc.submit(r,m,repair,{...fields,text:csv(false),revision:'B'}));run(31);
 assert.equal(svc.report(r)[1].observed,1);
 inject(r);run(18);assert.throws(()=>svc.submit(r,m,repair,fields));
 assert(svc.submit(r,m,repair,{...fields,outcome:'repeat',kit:false}));run(40);
 assert.equal(r.phase,'Held');assert.equal(r.incidents.at(-1).order.previous,r.incidents[1].id);
 assert.equal(r.incidents[1].order.status,'Recurred');assert.equal(svc.report(r)[0].failed,1)
}
console.log('Validated schedule, receipt matching, CSV checks, inventory, revisions and linked repeat faults across six modes')
