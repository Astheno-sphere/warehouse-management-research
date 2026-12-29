const assert=require('node:assert/strict'),{clock,travel,step}=require('../docs/motion.js');
const c=clock();
step(c,5);c.hold='broken';c.reject=true;step(c,4);
assert.equal(c.sort,5);assert.equal(c.grab,9);
c.playing=false;c.hold='';step(c,10);assert.equal(c.sort,5);
c.playing=true;step(c,1);assert.equal(c.R,1);step(c,6);assert.equal(c.A,1);
assert.equal(c.R,1);assert.deepEqual([0,3,4,7,8].map(travel),[0,1,1,0,0]);
for(let i=1;i<=800;i++)assert(Math.abs(travel(i/100)-travel((i-1)/100))<.007);
assert.equal(clock().sort,0);
