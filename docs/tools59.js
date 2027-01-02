(()=>{
 const el=id=>document.getElementById(id), host=el('tools59');
 if(!host)return;
 host.innerHTML=`<div id="read60"></div><div id="chart60"></div>
 <div class="filters60"><strong>Adapter preview</strong><select id="channel60" aria-label="Adapter channel"></select><button id="export60">Download JSON</button></div>
 <div id="wire60"></div><pre id="packet60"></pre>
 <strong>Runtime inventory</strong>
 <div>Checks were recorded in a separate Python environment. Expand a tool for its evidence and setup requirements.</div>
 <div class="filters60"><input type="search" id="find60" placeholder="Search tools or channels" aria-label="Search tools or channels"><select id="cat60" aria-label="Tool category"><option value="">All categories</option></select><select id="status60" aria-label="Check status"><option value="">All checks</option><option>Browser</option><option>Recorded</option><option>Setup</option><option>Unavailable</option></select><output id="count60"></output></div>
 <div id="list60"></div><a href="https://github.com/Astheno-sphere/warehouse-management-research/tree/main/infra/tools">Installation files on GitHub ↗</a>`;
 const get=async path=>{const r=await fetch(path);if(!r.ok)throw Error(path);return r.json()};
 let plot,prev,examples,shift;
 const chart=el('chart60');
 function packet(){
  if(!examples)return;
  const channel=el('channel60').value, rows=shift?.readings;
  let p=examples[channel],demo=true;
  if(rows?.length){
   const e={unit_id:shift.unit,kind:'hold',value:rows.at(-1)[1],ts:shift.at,payload:{order_id:shift.order}};
   const topic='warehouse/'+e.unit_id+'/hold';
   const map={
    mqtt:{topic,payload:JSON.stringify(e)},ros2:{topic:'/'+topic,data:JSON.stringify(e)},
    opcua:{node_id:'ns=2;s=Warehouse.'+e.unit_id+'.hold',value:e.value,source_timestamp:e.ts},
    wms:{json:{external_id:e.unit_id,event_type:e.kind,value:e.value,occurred_at:e.ts,...e.payload}},
    telemetry:{line:'>'+e.unit_id+'.hold:'+e.value},
    otel:{attributes:{'unit.id':e.unit_id,'event.value':String(e.value)}}
   };
   if(map[channel]){p={...p,...map[channel]};demo=false}
  }
  el('wire60').textContent=(demo?'Fixed Python example':shift.unit+' · '+shift.order+' · '+shift.measure+' · simulated seconds')+' · Preview only. No network transmission.';
  el('packet60').textContent=JSON.stringify(p,null,2)
 }
 function refresh(){
  try{shift=JSON.parse(sessionStorage.getItem('shift58'))}catch{}
  const key=shift?.id||'empty';
  if(prev===key)return;
  prev=key;packet();plot?.destroy();plot=null;
  const rows=shift?.readings;
  if(!rows?.length){el('read60').innerHTML='<a href="#guide56">Run to hold ↑</a> to chart the captured readings and preview messages from your shift.';return}
  const v=rows.map(r=>r[1]);
  el('read60').textContent=shift.unit+' / '+shift.label+' · '+v.length+' samples · Range '+Math.min(...v).toFixed(2)+'–'+Math.max(...v).toFixed(2)+' '+shift.measure;
  if(!window.uPlot)return;
  plot=new uPlot({width:Math.max(chart.clientWidth,260),height:210,scales:{x:{time:false}},
   axes:[{stroke:'#415667',values:(_,ticks)=>ticks.map(t=>t+' s')},{stroke:'#415667'}],
   series:[{label:'Seconds'},{label:shift.measure,stroke:'#006e68',width:2,points:{size:5}},{label:'Limit',stroke:'#b45820',dash:[5,4],points:{show:false}}]},
   [rows.map(r=>r[0]),v,v.map(()=>shift.limit)],chart)
 }
 new ResizeObserver(()=>{if(plot&&chart.clientWidth&&plot.width!==chart.clientWidth)plot.setSize({width:chart.clientWidth,height:210})}).observe(chart);
 window.addEventListener('shift58',refresh);refresh();
 el('export60').disabled=true;
 Promise.all([get('tool-registry.json'),get('checks60.json')]).then(([data,report])=>{
  examples=report.examples;
  for(const ch of Object.keys(examples))el('channel60').add(new Option(ch.toUpperCase(),ch));
  el('channel60').onchange=packet;packet();
  el('export60').disabled=false;
  el('export60').onclick=()=>{
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([el('packet60').textContent],{type:'application/json'}));
   a.download='preview-'+el('channel60').value+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
  };
  const tools=data.tools,find=el('find60'),cat=el('cat60'),status=el('status60'),list=el('list60');
  for(const c of [...new Set(tools.map(t=>t.category))].sort())cat.add(new Option(c,c));
  const selected=tools.find(t=>t.id===new URLSearchParams(location.search).get('tool'));
  if(selected)find.value=selected.name;
  function render(){
   list.replaceChildren();
   for(const t of tools){
    const evidence=report.checks[t.id],browser=t.id==='uplot'&&window.uPlot;
    const state=browser?'Browser':evidence?'Recorded':t.status_ceiling==='UNAVAILABLE'?'Unavailable':'Setup';
    if(cat.value&&cat.value!==t.category||status.value&&status.value!==state||![t.name,t.id,t.category,t.channel,t.install].join(' ').toLowerCase().includes(find.value.trim().toLowerCase()))continue;
    const d=document.createElement('details'),title=document.createElement('summary'),badge=document.createElement('span'),info=document.createElement('div');
    badge.textContent=state;title.append('› '+t.name+' · '+t.category,badge);
    info.textContent=[browser?'uPlot 1.6.32 loaded for shift traces':evidence||t.blocker||'Runtime unverified',t.channel,t.install,t.licence].filter(Boolean).join(' · ');
    d.append(title,info);d.open=t===selected;list.append(d)
   }
   el('count60').textContent=list.childElementCount+' / '+tools.length+' tools'
  }
  find.oninput=cat.onchange=status.onchange=render;render()
 }).catch(()=>{el('list60').textContent='Tool inventory could not load. Reload to retry.'})
})();
