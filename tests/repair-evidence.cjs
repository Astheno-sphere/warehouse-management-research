const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ctx = {};
vm.runInNewContext(fs.readFileSync(require.resolve("../docs/console-data.js"),"utf8"),ctx);
const h = {mode:"frozen_condensation", unit:"CP-007", ts:"2026-12-23T12:00:00Z"};
const g = {...h, haltTs:h.ts, payload:30, clamp:1500, friction:.15, lift:.5, pass:true};
const n = {...h, note:"Verified simulated settings", gate:"PASS",repairKey:ctx.repairKey(h,g)};
assert.equal(ctx.verifiedRepair(h,g,[n]),n);
for(const change of [{clamp:1200},{clamp:1600},{friction:.3},{lift:.4},{payload:28},{unit:"CP-014"},{mode:"other"},{ts:"invalid"},{pass:false},{haltTs:null}])
  assert.ok(!ctx.verifiedRepair(h,{...g,...change},[n]));
for(const change of [{gate:"FAIL"},{repairKey:null},{ts:"invalid"},{note:""}])
  assert.ok(!ctx.verifiedRepair(h,g,[{...n,...change}]));
assert.ok(!ctx.verifiedRepair({...h,ts:"2026-12-23T12:01:00Z"},g,[n]));
