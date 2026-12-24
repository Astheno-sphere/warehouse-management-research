const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=name=>fs.readFileSync(require.resolve('../docs/'+name),'utf8');
const nodes={};
function element(){
 return {value:0,style:{},options:[],add(o){this.options.push(o)},setAttribute(){},
 replaceChildren(...c){this.children=c},append(){},getContext(){return {beginPath(){},arc(){},fill(){},fillText(){},strokeRect(){}}}};
}
const get=id=>nodes[id]??=element();
const ctx=vm.createContext({document:{getElementById:get,querySelectorAll:()=>[],createElement:element},
 window:{addEventListener(){}},Option:class{},localStorage:{getItem:()=>null},clearInterval(){},cancelAnimationFrame(){}});
vm.runInContext(read('console-inspection.js'),ctx);
for(const [id,v] of Object.entries({part:-1,yaw:35,pitch:23,zoom:100}))get(id).value=v;
vm.runInContext(read('console-machine.js'),ctx);
assert.equal(get('part').options.length,36);
for(const view of ['front','side','plan','iso']){
 get(view).onclick();
 assert.match(get('model').innerHTML,/<polygon/);
 assert.doesNotMatch(get('model').innerHTML,/NaN|Infinity/);
}
get('solo').checked=true;
for(let i=0;i<36;i++){
 get('part').value=i;get('iso').onclick();
 assert.match(get('model').innerHTML,new RegExp('data-i="'+i+'"'));
}
vm.runInContext(read('console-review.js'),ctx);
for(const [name,count] of Object.entries({'incident-lifecycle':27,'missions-queue':17,'map-traffic':12})){
 get('clip').value=name;get('clip').onchange();
 for(let i=1;i<count;i++)get('next').onclick();
 assert.equal(get('step').textContent,count+' / '+count);
 assert.ok(get('next').disabled);
}
console.log('36 parts, four projections and 56 replay events passed');