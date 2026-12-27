/* Live local telemetry. Only redraw instrument fields, not appliance controls. */
(() => {
 let sys=null,net=null,errors={},fetching=false,chosen='',history=[],lastStamp=0;
 const fmt=n=>Number.isFinite(n)?(n/1073741824).toFixed(1)+' GiB':'—';
 const pct=n=>Number.isFinite(n)?Math.round(n)+'%':'—';
 const rate=n=>Number.isFinite(n)?n>=1048576?(n/1048576).toFixed(1)+' MiB/s':(n/1024).toFixed(1)+' KiB/s':'—';
 const elapsed=n=>Number.isFinite(n)?Math.floor(n/86400)+'d '+Math.floor(n%86400/3600)+'h '+Math.floor(n%3600/60)+'m':'—';
 const num=n=>Number.isFinite(n)?Math.max(0,Math.min(100,n)):0;
 const bar=n=>`<div class="ops-meter"><i style="width:${num(n)}%"></i></div>`;
 const read=(l,v,sub='')=>`<div class="ops-read"><small>${e(l)}</small><strong>${e(v)}</strong><span>${e(sub)}</span></div>`;
 const panel=(l,s)=>`<section class="ops-panel"><h2><span>${e(l)}</span><i></i></h2><div class="ops-inner">${s}</div></section>`;
 const button=(t,op,attr='')=>`<button type="button" class="cc-button" data-ops-action="${op}" ${attr}>${e(t)}</button>`;
 const blank=t=>`<p class="ops-note">${e(t)}</p>`;
 const line=(label,n,tail='')=>`<div class="ops-line"><span>${e(label)}</span>${bar(n)}<b>${e(tail||pct(n))}</b></div>`;
 function spark(){
  if(history.length<2)return blank('Collecting CPU history…');
  const points=history.map((n,i)=>`${i*300/Math.max(1,history.length-1)},${72-num(n)*.68}`).join(' ');
  return `<svg class="ops-trace" viewBox="0 0 300 76" role="img" aria-label="Recent CPU usage"><path d="M0 18H300M0 36H300M0 54H300M0 72H300" stroke="#343447" stroke-width="1" fill="none"/><polyline points="${points}" fill="none" stroke="#a0b9ff" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>`;
 }
 function system(){
  if(!sys)return panel('Computer telemetry',blank(errors.system||'Acquiring local instrumentation…'));
  const c=sys.cpu,m=sys.memory;
  return panel('Computer / '+sys.host,`<div class="ops-top">${read('Processor',pct(c.percent),(c.physical??'—')+' physical / '+(c.logical??'—')+' logical cores')}${read('Memory',pct(m.percent),fmt(m.used)+' / '+fmt(m.total))}${read('Uptime',elapsed(sys.uptime),sys.os)}</div>`)+
   panel('Processor activity',bar(c.percent)+spark()+`<div class="ops-cores">${c.cores.map((n,i)=>line('CORE '+String(i+1).padStart(2,'0'),n)).join('')}</div>`+read('Reported CPU clock',c.mhz==null?'—':(c.mhz/1000).toFixed(2)+' GHz','OS-reported frequency'))+
   panel('Memory banks',bar(m.percent)+`<div class="ops-top">${read('Used',fmt(m.used))}${read('Available',fmt(m.available))}${read('Installed',fmt(m.total))}</div>`)+
   panel('Storage arrays',sys.disks.length?sys.disks.map(d=>`<div class="ops-disk"><div><b>${e(d.name)}</b><small>${e(d.filesystem)}</small></div>${bar(d.percent)}<strong>${e(fmt(d.free))} FREE</strong><small>${e(fmt(d.used))} / ${e(fmt(d.total))} · ${pct(d.percent)}</small></div>`).join(''):blank('No mounted volume data.'))+
   panel('Graphics processors',sys.gpus.length?sys.gpus.map(g=>`<div class="ops-gpu"><b>${e(g.name)}</b>${line('GPU LOAD',g.load)}${line('VRAM',g.totalMiB>0&&g.usedMiB!=null?100*g.usedMiB/g.totalMiB:null,g.usedMiB!=null&&g.totalMiB!=null?Math.round(g.usedMiB)+' / '+Math.round(g.totalMiB)+' MiB':'—')}${read('Temperature',g.tempC==null?'—':g.tempC+' °C')}</div>`).join(''):blank('NVIDIA telemetry unavailable. No readings are estimated.'))+
   panel('Network throughput',sys.interfaces.length?sys.interfaces.map(i=>`<div class="ops-adapter"><b>${e(i.name)}</b><small>${i.speedMbps?e(i.speedMbps+' Mb/s link'):'Link speed unavailable'}</small><div class="ops-top">${read('Receive',rate(i.rx))}${read('Transmit',rate(i.tx))}</div></div>`).join(''):blank('No active interfaces.'))+
   panel('System configuration',`<div class="ops-top">${read('Start at sign-in',sys.startup===true?'ENABLED':sys.startup===false?'DISABLED':'—','Change in Windows tray')}${read('Engine',sys.core,'Compiled version')}${read('Interface',String(sys.interface),'UI revision')}</div>`)+
   blank((errors.system?errors.system+' · Last sample: ':'Local measurement · ')+new Date(sys.timestamp*1000).toLocaleTimeString());
 }
 function network(){
  if(!net)return panel('Network operations',blank(errors.network||'Acquiring network interfaces…'));
  const n=net.scan||{},adapters=net.adapters||[],scopes=[...new Set(adapters.map(x=>x.scan))];
  if(!scopes.includes(chosen))chosen=scopes[0]||'';
  const map=new Map();
  for(const r of net.neighbors||[])map.set(r.ip,{...r});
  for(const r of n.devices||[])map.set(r.ip,{...map.get(r.ip),...r,source:r.source==='ICMP reply'?'Reply in last sweep':r.source});
  for(const r of net.known||[])map.set(r.ip,{...map.get(r.ip),...r,source:map.get(r.ip)?.source||'Configured device'});
  const list=[...map.values()].sort((a,b)=>a.ip.localeCompare(b.ip,undefined,{numeric:true}));
  return panel('Network overview',`<div class="ops-top">${read('Private adapters',String(adapters.length))}${read('Known endpoints',String(list.length),'Cache, sweep and configured devices')}${read('Discovery',String(n.state||'idle').toUpperCase())}</div>`)+
   panel('Local interfaces',adapters.length?adapters.map(a=>`<div class="ops-netif"><b>${e(a.name)}</b><div><small>LOCAL ADDRESS</small><strong>${e(a.ip)}</strong></div><div><small>CONNECTED SUBNET</small><strong>${e(a.network)}</strong></div></div>`).join(''):blank('No active private IPv4 network detected.'))+
   panel('Discovery sweep',blank('On-demand ICMP discovery, restricted to a directly connected private subnet (up to 254 addresses). No port scans. Cache entries do not prove a device is online.')+
    (scopes.length?`<div class="ops-scan"><label>Subnet<select id="ops-scope" ${n.state==='running'?'disabled':''}>${scopes.map(s=>`<option value="${e(s)}" ${s===chosen?'selected':''}>${e(s)}</option>`).join('')}</select></label>${button(n.state==='running'?'Sweeping…':'Discover devices','scan',n.state==='running'||demo?'disabled':'')}</div>`:'')+
    (demo?blank('Discovery is disabled in demo mode.'):'')+
    (n.total?line('CHECKED',100*n.checked/n.total,n.checked+' / '+n.total):'')+
    (n.finished?blank('Last sweep: '+new Date(n.finished*1000).toLocaleTimeString()):''))+
   panel('Endpoint registry',list.length?`<div class="ops-table"><table><thead><tr><th>IP address</th><th>Device / MAC</th><th>Evidence</th></tr></thead><tbody>${list.map(r=>`<tr><td>${e(r.ip)}</td><td>${e(r.name||r.mac||'Unidentified')}${r.name&&r.mac?'<small>'+e(r.mac)+'</small>':''}</td><td>${e(r.source)}${r.error?' · Connection alert':''}</td></tr>`).join('')}</tbody></table></div>`:blank('No neighbors discovered. Run a sweep or connect devices.'))+
   (errors.network?blank(errors.network+' · Showing last successful sample.'):'');
 }
 function home(){
  return panel('Computer telemetry',sys?`<div class="ops-top">${read('CPU',pct(sys.cpu.percent))}${read('RAM',pct(sys.memory.percent))}</div>${bar(sys.cpu.percent)}${button('Computer station','computer')}`:blank('Acquiring local telemetry…')+button('Computer station','computer'))+
    panel('Network telemetry',net?`<div class="ops-top">${read('Private links',String(net.adapters.length))}${read('Cached neighbors',String(net.neighbors.length))}</div>${button('Network station','network')}`:button('Network station','network'));
 }
 function markup(mode){return mode==='Computer'?system():mode==='Network'?network():home();}
 window.opsView=mode=>`<div class="ops-station" data-ops="${e(mode)}">${markup(mode)}</div>`;
 function paint(){
  const node=document.querySelector('[data-ops]');
  if(!node||node.contains(document.activeElement)&&document.activeElement?.tagName==='SELECT')return;
  node.innerHTML=markup(node.dataset.ops);
 }
 async function get(path){
  try{
   const r=await fetch('/'+path,{headers:{'X-HomeTap':'1'}});
   if(!r.ok)throw Error('Telemetry request failed');
   const data=await r.json();delete errors[path];
   if(path==='system'){
    sys=data;if(data.timestamp!==lastStamp){lastStamp=data.timestamp;if(Number.isFinite(data.cpu.percent)){history.push(data.cpu.percent);history=history.slice(-45);}}
   }else net=data;
  }catch(err){errors[path]=err.message||'Telemetry unavailable';}
 }
 window.opsRefresh=async()=>{
  const node=document.querySelector('[data-ops]');
  if(!node||fetching)return;
  fetching=true;
  try{
   const mode=node.dataset.ops;
   await Promise.all([...(mode!=='Network'?[get('system')]:[]),...(mode!=='Computer'?[get('network')]:[])]);
   paint();
  }finally{fetching=false;}
 };
 document.addEventListener('change',ev=>{if(ev.target.id==='ops-scope')chosen=ev.target.value;});
 document.addEventListener('click',async ev=>{
  const b=ev.target.closest('[data-ops-action]');if(!b||b.disabled||busy)return;
  const op=b.dataset.opsAction;
  if(op==='computer'||op==='network'){page='home';filter=op==='computer'?'Computer':'Network';render();return;}
  if(op==='scan'&&!demo&&chosen){
   if(!confirm('Discover devices on '+chosen+'?'))return;
   b.disabled=true;
   try{
    const r=await fetch('/network',{method:'POST',headers:{'X-HomeTap':'1','Content-Type':'application/json'},body:JSON.stringify({scope:chosen})});
    const data=await r.json();if(!r.ok)throw Error(data.message||'Discovery failed');
    net=data;paint();
   }catch(err){message(err.message);b.disabled=false;}
  }
 });
 setInterval(()=>window.opsRefresh(),3000);
})();
