process.chdir(require('node:path').resolve(__dirname,'..'));
const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const db={},storage={getItem:k=>db[k]??null,setItem:(k,v)=>db[k]=v,removeItem:k=>delete db[k]};
function page(name){
 let strip;const nodes={},html=fs.readFileSync('docs/'+name+'.html','utf8');
 function el(){return {style:{},hidden:false,value:'',dataset:{},classList:{add(){},remove(){},toggle(){}},setAttribute(){},addEventListener(k,v){this['on'+k]=v},querySelector:()=>el(),querySelectorAll:()=>[],prepend(){},append(){},appendChild(){},replaceChildren(...items){this.items=items},after(){},scrollIntoView(){}}}
 for(const [,tag,id] of html.matchAll(/(<[^>]*? id="([^"]+)"[^>]*>)/g))nodes[id]={...el(),id,value:tag.match(/value="([^"]*)"/)?.[1]||''};
 let timer;const c={crypto:require('crypto').webcrypto,TextEncoder,URLSearchParams,console,document:{addEventListener(){},getElementById:k=>nodes[k],querySelector:()=>({after:x=>strip=x}),querySelectorAll:()=>[],createElement:el},location:{hash:'',pathname:name+'.html'},Option:class{},structuredClone,setInterval:f=>timer=f,clearInterval(){},setTimeout(){},addEventListener(){},sessionStorage:storage,localStorage:storage};
 c.window=c;vm.createContext(c);
 for(const [,src] of html.matchAll(/<script src="([^"?]+)/g))vm.runInContext(fs.readFileSync('docs/'+src,'utf8'),c,{filename:src});
 return {nodes,c,strip,tick:()=>timer()};
}
(async()=>{
 let f=page('god-panel');f.nodes.loss31.value='2';f.nodes.rev34.value='A';f.nodes.outcome34.value=process.env.REPEAT_TEST?'leak':'stable';f.nodes.start31.onclick();for(let i=0;i<16;i++)f.tick();
 assert.equal(JSON.parse(db.warehouse_halt).mode,'vacuum_loss');
 const halt=db.warehouse_halt;f.tick();assert.equal(f.nodes.climate34.disabled,false);assert(f.nodes.start31.disabled);f.nodes.surface34.value="0";f.nodes.kg34.value="28";f.nodes.climate34.oninput();assert.match(f.nodes.preview35.innerHTML,/6 s earlier/);f.nodes.start31.onclick();assert.equal(db.warehouse_halt,halt);
 let r=page('console');r.nodes.btnRepair.onclick();assert(db.warehouse_halt);
 Object.assign(r.nodes.clamp,{value:'1800'});r.nodes.friction.value='60';r.nodes.payload.value='20';r.nodes.clamp.oninput();
 r.nodes.note.value='Simulation. Inspected seal and recorded the test.';await r.nodes.btnSaveNote.onclick();r.nodes.btnRepair.onclick();assert(!db.warehouse_halt);assert.match(r.strip.items[1].textContent,/Release recorded/);
 f=page('god-panel');for(let i=0;i<230;i++)f.tick();
 const entry=JSON.parse(db['warehouse.incident.v1'])[0];if(process.env.REPEAT_TEST){assert(entry.trace.parent);assert.equal(entry.trace.phase,'Held');assert.equal(JSON.parse(db['warehouse.incident.v1'])[1].trace.phase,'Recurred')}else assert.equal(entry.trace.phase,'Observed');console.log(entry.mode,entry.trace.completed??'new incident',entry.trace.phase)
})()
