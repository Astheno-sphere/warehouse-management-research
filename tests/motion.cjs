const assert=require('node:assert/strict'),{clock,travel,step}=require('../docs/motion.js');
const c=clock();
step(c,5);c.hold='broken';c.reject=true;step(c,4);
assert.equal(c.sort,5);assert.equal(c.grab,9);
c.playing=false;c.hold='';step(c,10);assert.equal(c.sort,5);
c.playing=true;step(c,1);assert.equal(c.R,1);step(c,6);assert.equal(c.A,1);
assert.equal(c.R,1);assert.deepEqual([0,3,4,7,8].map(travel),[0,1,1,0,0]);
for(let i=1;i<=800;i++)assert(Math.abs(travel(i/100)-travel((i-1)/100))<.007);
assert.equal(clock().sort,0);

const timed=clock();step(timed,9,.6);assert.equal(timed.A,0);step(timed,1.01,.6);assert.equal(timed.A,1);
const els={};
global.window={};
global.document={getElementById:id=>els[id]??={style:{},setAttribute(k,v){this[k]=v}}};
require('../docs/cycle53.js');
for(let i=0;i<800;i++){
 window.paint53(i/100,i/100%6,'A');
 const [x,y,a,b,u,v]=els.links53.d.match(/-?[0-9.]+/g).map(Number);
 assert(Math.abs(Math.hypot(x-a,y-b)-82)<1e-6);
 assert(Math.abs(Math.hypot(u-a,v-b)-82)<1e-6);
}
