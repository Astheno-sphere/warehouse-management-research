const assert=require('node:assert/strict');
const {start,advance,inject,modes,impact55}=require('../docs/team.js');
for(const name of ['grab','sort']){
 const {sha,runs,zones}=require('../docs/cad46/'+name+'55.json');
 assert.equal(sha,require('../docs/cad46/sources.json')[name].sha);
 const counts=Array(6).fill(0);let prev=0;
 for(let i=0;i<runs.length;i+=2){assert(runs[i]>prev);counts[runs[i+1]]+=runs[i]-prev;prev=runs[i]}
 assert.deepEqual(counts,zones.map(x=>x.faces));
 assert.equal(prev,name==='grab'?172772:123792)
}
for(const key of Object.keys(modes)){
 const r=start(key);inject(r);for(let i=0;i<24;i++)advance(r);
 const copy=structuredClone(r),p=impact55(r);
 assert(p.active);assert.deepEqual(r,copy);
 assert.equal(p.held.history.length,25);
 for(let i=0;i<120;i++)advance(r);
 assert.equal(r.a.shipped-copy.a.shipped,p.held.delivered)
}
console.log('Both meshes and six 120-second projections verified')
