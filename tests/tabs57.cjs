const fs=require('fs'),vm=require('vm'),assert=require('assert');
const ids={},html=fs.readFileSync('docs/team.html','utf8');
function element(id){return ids[id]={id,style:{},dataset:{},children:[],hidden:false,checked:false,value:'',add(o){if(!this.value)this.value=o.value},reset(){ids.outcome.value='stable'},classList:{toggle(){}},append(){},insertRow(){return {insertCell(){return {}}}},replaceChildren(){},setAttribute(){},scrollIntoView(){},focus(){}}}
for(const m of html.matchAll(/id="([^"]+)"/g))element(m[1]);
ids.tabs.children=['fault','system','setup'].map(tab=>({dataset:{tab},setAttribute(){}}));
ids.speed.value='4';ids.ledger56.hidden=true;
for(const [k,v] of Object.entries({...require(process.cwd()+'/docs/console-study.js').defaults(),dwell:3}))element('p-'+k).value=v;
const window={addEventListener(){}},store={},sessionStorage={getItem:k=>store[k],setItem:(k,v)=>store[k]=v};
const theme=new Set();
ids.modes57.children=['shift57','p0','p1'].map(key=>({getAttribute:()=>key,setAttribute(){},focus(){}}));
const c=vm.createContext({window,history:{replaceState(){}}, location:{hash:''},document:{body:{classList:{contains:key=>theme.has(key),toggle:(key,on)=>on?theme.add(key):theme.delete(key)}},getElementById:k=>ids[k],querySelectorAll:()=>[],createElement:element},Option:class {constructor(t,v){this.value=v}},crypto:require('crypto'),setInterval(){},clearInterval(){},structuredClone,sessionStorage,localStorage:sessionStorage,...require(process.cwd()+'/docs/console-flow.js')});
for(let src of ['service56','team'])vm.runInContext(fs.readFileSync('docs/'+src+'.js','utf8'),c);
const [shift,core,integration]=ids.modes57.children;
ids.modes57.onkeydown({target:shift,key:'ArrowRight',preventDefault(){}});
assert(!ids.p0.hidden&&ids.shift57.hidden&&ids.p1.hidden);
ids.modes57.onclick({target:integration});assert(!ids.p1.hidden&&ids.p0.hidden);
ids.modes57.onclick({target:shift});assert(!ids.shift57.hidden);
ids.tabs.onclick({target:ids.tabs.children[2]});assert(!ids.setup.hidden);
ids.tabs.onclick({target:ids.tabs.children[0]});assert(!ids.fault.hidden);
ids.theme57.onclick();assert(theme.has('night57'));
ids.action56.onclick();assert.equal(ids.repair.hidden,false);
ids.modes57.onclick({target:core});ids.modes57.onclick({target:shift});assert(!ids.repair.hidden);
ids.owner56.value='Shift';ids.rev56.value='B';ids.note.value='Test';ids.outcome.value='stable';ids.issue56.checked=true;ids.repair.onsubmit({preventDefault(){}});
assert.equal(ids.err56.textContent,'');ids.action56.onclick();assert.equal(ids.ledger56.hidden,false);
console.log(ids.headline56.textContent, ids.stock56.textContent)
