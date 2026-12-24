const assert=require('node:assert/strict');
const lib=require('../docs/console-study.js'),{initial,tick}=require('../docs/console-flow.js');
for(const k of Object.keys(lib.schema)){
 const p=lib.defaults();p[k]=Infinity;assert.deepEqual(lib.validate(p),lib.defaults())
}
for(const loss of [1,2,5]){
 const s=initial(),unit='CP-007';
 s.study=lib.start(s,unit,loss);
 let trip=false;
 while(!trip&&s.t<50){tick(s);trip=lib.sample(s)}
 assert(trip);assert.equal(s.t,Math.floor(22/loss)+3);
 s.study.ts='test';s.h={unit,mode:'vacuum_loss',ts:'test'};
 const before=s.units.map(u=>u.done);
 for(let i=0;i<100;i++)tick(s);
 assert.equal(s.units[0].done,before[0]);assert(s.units[1].done>before[1]);
 assert(!lib.release(s,{...s.h,end:'now'}));
 assert(!lib.release(s,{...s.h,ts:'foreign',end:'now',noteId:'F'}));
 const proof={...s.h,end:'now',noteId:'F'};
 s.h=null;assert(lib.release(s,proof));
 for(let i=0;i<300;i++){tick(s);lib.sample(s)}
 assert.equal(s.study.completed,3);assert.equal(s.study.phase,'Observed');
}
console.log('Three vacuum profiles, held-unit isolation, release matching and three subsequent deliveries passed');
