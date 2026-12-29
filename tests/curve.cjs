const assert=require('node:assert/strict');
const {trace,modes}=require('../docs/team.js');
for(const m of Object.values(modes)){
 const rows=Array.from({length:65},(_,t)=>({t,v:m[3]}));
 rows[64].v=m[4]+Math.sign(m[4]-m[3])*m[5];
 const svg=trace(rows,m,[{at:64}]);
 assert.doesNotMatch(svg,/NaN|undefined|Infinity/);
 assert.equal(svg.match(/<circle/g).length,60);
 assert.equal(svg.match(/<polyline/g).length,2);
 assert.equal(svg.match(/fill="#b13724"/g).length,1);
 assert.match(svg,/>Hold</);
 assert.equal(trace(rows.slice(0,4),m,[]).match(/<polyline/g).length,1);
}
