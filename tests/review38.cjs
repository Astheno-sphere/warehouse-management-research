const assert=require('node:assert/strict');
const {screen38,audit38}=require('../docs/console-reliability.js');
const a=Array.from({length:21},(_,t)=>[t,62-1.6*t]);
const b=a.map(([t])=>[t,62-.1*t]);
const dip=b.map(([t,v])=>[t,t>=9&&t<=11?32:v]);
const l={floor:40,span:10,gap:1,loss:.5};
assert.equal(screen38(a,b,l).status,'Improved within limits');
const r=screen38(a,dip,l);
assert.equal(r.status,'Review required');
assert.equal(r.after.below,3);
assert.equal(r.after.min,32);
assert.equal(screen38(a,b,{...l,span:21}).status,'Insufficient data');
assert.equal(screen38(a,b,{...l,gap:.5}).status,'Insufficient data');
assert.equal(screen38(b,b,l).status,'No slope improvement');
assert.throws(()=>screen38(a,b,{...l,loss:NaN}));
assert.equal(audit38(null,[]).length,9);
const x={mode:'vacuum_loss',unit:'CP',end:'2026-01-01',measurements:[{review:r}]};
const audit=audit38(x,[{...x,ts:'2026-01-02'}]);
assert.equal(audit[7][2],'attention');assert.equal(audit[8][2],'attention');
const {initial,tick}=require('../docs/console-flow.js');
for(const travel of [true,false]){
 const s=initial(),dispatch=[],log=e=>dispatch.push(e);
 tick(s);if(!travel)for(let i=0;i<5;i++)tick(s);
 s.h={unit:s.units[0].id,mode:'vacuum_loss',ts:'stop1'};
 for(let i=0;i<80;i++)tick(s,log);
 if(travel){
  assert.deepEqual(dispatch.map(d=>d.action),['Queued','Assigned','Delivered']);
  assert.notEqual(dispatch[1].unit,s.h.unit);
  assert.match(audit38({dispatch},[])[3][1],/→.*Delivered/);
 }else{
  assert.deepEqual(dispatch.map(d=>d.action),['Retained']);
  s.h=null;for(let i=0;i<80;i++)tick(s,log);
  assert.equal(dispatch.at(-1).action,'Delivered');assert.equal(dispatch.at(-1).unit,s.units[0].id);
 }
}
