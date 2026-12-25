const assert = require('node:assert/strict');
const estimate = require('../docs/console-parameters.js');
const base = {speed:1.4,limit:1.4,delay:.2,brake:.8,zone:2,scanner:3,
  mass:420,payload:30,accel:.55,radius:.12,lift:.5,height:1.8,
  battery:8,charge:7,swap:5,duty:90,arrivals:240,capacity:270,
  vision:96,grade:90,reject:6,aisle:2.6,width:1,carton:.6,rack:.9};
const run = overrides => estimate({...base,...overrides});
const ref = run();
assert(Math.abs(ref.stop-1.505)<1e-9);
assert(run({speed:.4}).stop<ref.stop);
assert(run({scanner:1}).margin<0);
assert(run({charge:1}).picks<ref.picks);
assert(run({height:3}).picks<ref.picks);
assert(run({aisle:1.2,carton:1.4}).clearance<0);
assert.equal(run({vision:89}).accepted,0);
assert.equal(run({capacity:100}).queue,140);
assert.equal(ref.accepted+ref.review+ref.queue,base.arrivals);
