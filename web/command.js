/* HomeTap Command Center: original scalable LCARS-inspired instrument layouts. */
(() => {
 const modes=[['All','Home','01'],['Lighting','Lighting','02'],['TV & audio','TV / Audio','03'],['Laundry','Laundry','04'],['Switches','Switches','05'],['Computer','Computer','06'],['Network','Network','07'],['Favorites','Favorites','08'],['connections','Settings','09']];
 const accent={'All':'#ffb568','Lighting':'#ffc16f','TV & audio':'#9faef5','Laundry':'#a5d7e9','Switches':'#a7cda8','Computer':'#a0b9ff','Network':'#e7a5d7','Favorites':'#c4a1e1','connections':'#eea0a1'};
 let mode='', selected='', selectedGroup='', expanded=false, batch=false;
 const available=r=>!r.error&&!/unavailable/i.test(r.state||'');
 const can=(r,k)=>available(r)&&r.controls.includes(k);
 const on=r=>available(r)&&!!r.on;
 const active=r=>available(r)&&(r.on||r.minutes>0||Date.parse(r.finish)>Date.now()||/running|washing|rinsing|spinning|drying|cooling|paused/i.test(r.state||''));
 const clamp=n=>Math.max(0,Math.min(100,Number(n)||0));
 const level=r=>on(r)?clamp(r.brightness):0;
 const avg=rs=>{const d=rs.filter(r=>available(r)&&r.brightness!=null);return d.length?Math.round(d.reduce((s,r)=>s+level(r),0)/d.length):null};
 const byId=id=>rows().find(r=>uid(r)===id);
 const index=r=>rows().findIndex(d=>uid(d)===uid(r));
 const keyFor=r=>r.roomId?JSON.stringify([r.id,r.roomId]):JSON.stringify(['unassigned']);
 function rooms(rs){
  const map=new Map();
  for(const r of rs){const k=keyFor(r);if(!map.has(k))map.set(k,{key:k,name:r.room||'Unassigned',items:[],bridge:links[r.id]?.name});map.get(k).items.push(r);}
  const list=[...map.values()];
  for(const g of list)if(list.some(h=>h!==g&&h.name===g.name)&&g.bridge)g.label=g.name+' / '+g.bridge;
  return list.sort((a,b)=>Number(a.name==='Unassigned')-Number(b.name==='Unassigned')||a.name.localeCompare(b.name));
 }
 const button=(label,op,attrs='',cls='')=>`<button type="button" class="cc-button ${cls}" data-cc="${op}" ${attrs}>${e(label)}</button>`;
 const action=(r,k,label,v='',cls='')=>can(r,k)?button(label,'action',`data-index="${index(r)}" data-key="${k}" data-value="${e(v)}"`,cls):'';
 const pick=(r,label=r.name)=>button(label,'select',`data-index="${index(r)}" aria-pressed="${selected===uid(r)}"`,'cc-select');
 const star=r=>button(starred(r)?'★':'☆','star',`data-index="${index(r)}" aria-label="Favorite ${e(r.name)}" aria-pressed="${starred(r)}"`,'cc-star');
 const powerKey=r=>can(r,'off')?'off':can(r,'on')?'on':'';
 const powerBtn=r=>powerKey(r)?action(r,powerKey(r),on(r)?'ON':'OFF','','cc-power '+(on(r)?'is-on':'is-off')):`<span class="cc-read cc-static">${e(available(r)?r.on===true?'ON':r.on===false?'OFF':'STATUS':'OFFLINE')}</span>`;
 const meter=(n,cls='')=>`<div class="cc-meter ${cls}" aria-hidden="true"><i style="--level:${clamp(n)}%"></i></div>`;
 const display=(label,value,sub='')=>`<div class="cc-display"><small>${e(label)}</small><strong>${e(value)}</strong>${sub?`<span>${e(sub)}</span>`:''}</div>`;
 const panel=(title,content,extra='')=>`<section class="cc-panel ${extra}"><h2><span>${e(title)}</span><i></i></h2><div class="cc-panel-body">${content}</div></section>`;
 const empty=t=>`<div class="cc-empty">${e(t)}</div>`;
 const batchButton=(key,label,rs,k,v='')=>rs.some(r=>can(r,k)&&(k!=='color'||r.colors?.includes(v)))?button(label,'batch',`data-scope="${e(key)}" data-key="${k}" data-value="${e(v)}"`,k==='off'?'cc-off':''):'';
 const range=(label,n,attrs,vertical=false)=>`<label class="cc-range ${vertical?'cc-vertical':''}"><span>${e(label)}</span><input type="range" min="1" max="100" value="${Math.max(1,clamp(n))}" ${attrs} aria-label="${e(label)}"><output>${n==null?'—':n+'%'}</output></label>`;
 function navConsole(all){
  $('#nav').innerHTML=modes.map(([k,name,num])=>{
   const n=k==='All'?all.length:k==='Favorites'?all.filter(starred).length:all.filter(r=>group(r)===k).length;
   return `<button data-cc="mode" data-mode="${e(k)}" class="${mode===k?'selected':''}" aria-current="${mode===k?'page':'false'}" style="--mode-color:${accent[k]}"><i>${num}</i><span>${e(name)}</span>${!['connections','Computer','Network'].includes(k)?'<small>'+n+'</small>':''}</button>`;
  }).join('');
 }
 function overview(all){
  const sections=modes.slice(1,5).map(([k,name,num])=>{
   const rs=all.filter(r=>group(r)===k), live=rs.filter(active).length, unavailable=rs.filter(r=>!available(r)).length;
   let detail=k==='Laundry'?(rs.find(r=>r.minutes>0)?.minutes??null):null;
   return `<div class="cc-system" style="--system-color:${accent[k]}"><button class="cc-system-name" data-cc="mode" data-mode="${e(k)}"><small>${num} / SYSTEM</small><b>${e(name)}</b></button><div class="cc-system-status"><strong>${detail!=null?detail+' MIN':live+' / '+rs.length}</strong><small>${detail!=null?'REMAINING': 'ACTIVE DEVICES'}${unavailable?' / '+unavailable+' OFFLINE':''}</small></div><div class="cc-system-lines">${rs.slice(0,3).map(r=>`<div><span>${e(r.room||r.name)}</span><b>${e(desc(r))}</b></div>`).join('')||'<span>No devices linked</span>'}</div></div>`;
  }).join('');
  const fav=all.filter(starred), issues=Object.values(links).filter(x=>x.error);
  return [panel('House systems',sections),panel('System status',display('Linked devices',String(all.length),all.filter(active).length+' active')+display('Connection alerts',String(issues.length),issues.length?'Check system settings':'No connection errors')+button('Connections','mode','data-mode="connections"')+button('Add device','add')+(demo?button('Exit demo','exit'):button('Explore demo','demo')))+panel('Quick access',fav.length?fav.map(r=>`<div class="cc-mini">${pick(r)}${powerBtn(r)}</div>`).join(''):empty('Star devices in their control sections to pin them here.'))];
 }
 function lightingView(all){
  const groups=rooms(all), g=groups.find(r=>r.key===selectedGroup)||groups[0];selectedGroup=g?.key||'';
  if(!g)return [panel('Room control',empty('No lights linked. Add a lighting connection in Settings.')),panel('Lighting master',button('Add device','add'))];
  const rs=g.items, n=avg(rs);
  const rowHtml=groups.map(room=>{
   const a=avg(room.items), count=room.items.filter(on).length, key=e(room.key);
   return `<div class="cc-room ${room.key===g.key?'selected':''}"><div class="cc-room-name">${button(room.label||room.name,'room',`data-room="${key}" aria-pressed="${room.key===g.key}"`,'cc-room-pick')}<small>${count} / ${room.items.length} ON · ${room.items.filter(r=>!available(r)).length} OFFLINE</small></div><div class="cc-room-power">${batchButton(room.key,'ON',room.items,'on')}${batchButton(room.key,'OFF',room.items,'off')}</div><div class="cc-room-level">${meter(a??0)}<div class="cc-level-label"><span>AVERAGE LEVEL</span><b>${a==null?'—':a+'%'}</b></div>${room.items.some(r=>can(r,'brightness'))?range('Set room level',a??1,`data-cc-range="batch" data-scope="${key}"`):''}</div></div>`;
  }).join('');
  const strips=rs.map(r=>`<div class="cc-channel ${selected===uid(r)?'selected':''}"><div class="cc-channel-head">${pick(r)}${star(r)}</div>${display('Level',r.brightness==null?'—':level(r)+'%',available(r)?r.state:'Unavailable')}<div class="cc-fader-area">${can(r,'brightness')?range(r.name,level(r),`data-cc-range="single" data-index="${index(r)}"`,true):'<span class="cc-static">FIXED LEVEL</span>'}<div class="cc-vmeter" style="--level:${level(r)}%;--lamp-color:${colors[r.color]||'var(--cc-accent)'}"><i></i></div></div>${r.color&&colors[r.color]?`<span class="cc-color-current" style="--lamp-color:${colors[r.color]}">${e(r.color)}</span>`:''}${powerBtn(r)}</div>`).join('');
  const chosen=rs.find(r=>uid(r)===selected);
  const colorTargets=chosen?[chosen]:rs, scope=chosen?'device:'+uid(chosen):g.key;
  const swatches=Object.entries(colors).filter(([k])=>colorTargets.some(r=>can(r,'color')&&r.colors?.includes(k))).map(([k,c])=>`<button type="button" class="cc-swatch" style="--swatch:${c}" data-cc="batch" data-scope="${e(scope)}" data-key="color" data-value="${e(k)}">${e(k)}</button>`).join('');
  const left=panel('Room control',rowHtml)+panel((g.label||g.name)+' / channels',`<div class="cc-channels">${strips}</div>`);
  const right=panel('Lighting master',display('Selected room',g.label||g.name,rs.filter(on).length+' of '+rs.length+' on')+display('Average level',n==null?'—':n+'%','Includes dimmable lights that are off')+`<div class="cc-actions">${batchButton(g.key,'Room on',rs,'on')}${batchButton(g.key,'Room off',rs,'off')}</div>`+(rs.some(r=>can(r,'brightness'))?range('Room level',n??1,`data-cc-range="batch" data-scope="${e(g.key)}"`):''))+
   panel(chosen?'Color / '+chosen.name:'Room color presets',swatches?`<div class="cc-swatches">${swatches}</div>`:empty('No supported color controls.')+(chosen?button('Return to room color','clear'):''))+
   panel('All lighting',`<div class="cc-actions">${batchButton('all','All lights on',all,'on')}${batchButton('all','All lights off',all,'off')}</div>`);
  return [left,right];
 }
 function selectOptions(r,k,label){
  if(!can(r,k)||!r[k+'s'])return '';
  return `<div class="cc-bank"><h3>${e(label)}</h3><div class="cc-keybank">${Object.entries(r[k+'s']).map(([v,t])=>action(r,k,t,v,r.state===t?'cc-active':'')).join('')}</div></div>`;
 }
 function entertainment(rs){
  const r=rs.find(r=>uid(r)===selected)||rs[0];selected=r?uid(r):'';
  const value=d=>d.muted?'MUTED':d.db!=null?Number(d.db).toFixed(1)+' dB':d.volume!=null?String(d.volume):'—';
  const lvl=d=>d.db!=null?clamp((Number(d.db)+80)*1.25):clamp(d.volume);
  const left=panel('Entertainment zones',rs.length?rs.map(d=>`<div class="cc-avrow ${uid(d)===selected?'selected':''}"><div>${pick(d)}<small>${e(providers[d.brand]?.[0]||d.kind)}</small></div>${powerBtn(d)}<div class="cc-av-status"><b>${e(d.error?'Unavailable':d.state)}</b>${meter(on(d)?lvl(d):0)}</div><strong>${e(value(d))}</strong>${star(d)}</div>`).join(''):empty('No TV or audio devices linked.'));
  if(!r)return [left,panel('Zone controls',button('Add device','add'))];
  const right=panel('Selected zone',display(r.name,value(r),r.error?'Unavailable':r.state)+`<div class="cc-actions">${powerBtn(r)}${action(r,'mute',r.muted?'Unmute':'Mute')}</div><div class="cc-volume">${action(r,'quieter','−')}${meter(on(r)?lvl(r):0)}${action(r,'louder','+')}</div>`+selectOptions(r,'source','Input selection')+selectOptions(r,'app','Applications'));
  const remote=can(r,'buttons')?panel('TV remote',`<div class="cc-remote">${[['BACK','Back'],['UP','▲'],['HOME','Home'],['LEFT','◀'],['ENTER','OK'],['RIGHT','▶'],['PLAY','Play'],['DOWN','▼'],['PAUSE','Pause']].map(([k,t])=>action(r,'buttons',t,k,k==='ENTER'?'cc-active':'')).join('')}</div>`):'';
  return [left,right+remote];
 }
 function laundry(rs){
  const timer=r=>r.minutes>0?r.minutes:Date.parse(r.finish)>Date.now()?Math.ceil((Date.parse(r.finish)-Date.now())/60000):null;
  const time=r=>{const m=timer(r);return m==null?'--:--':String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')};
  const left=panel('Appliance cycle monitor',rs.length?rs.map(r=>`<div class="cc-laundry"><div class="cc-cycle-dial ${active(r)?'is-active':''}"><span>${e(time(r))}</span><small>${timer(r)==null?'TIME NOT AVAILABLE':'HOURS / MINUTES'}</small></div><div>${pick(r)}${display('Cycle status',r.error?'Unavailable':r.state,r.remote?'Remote Start enabled':'Remote Start not enabled or not supported')}<div class="cc-actions">${action(r,'start','Start cycle')}${action(r,'pause','Pause cycle')}${star(r)}</div></div></div>`).join(''):empty('No laundry appliances linked.'));
  const tvs=Object.values(links).filter(x=>x.kind==='webos'&&x.alerts);
  return [left,panel('Cycle status',display('Active cycles',String(rs.filter(active).length))+display('TV notifications',tvs.length?tvs.map(t=>t.name).join(', '):'Not enabled')+button('Alert settings','mode','data-mode="connections"'))];
 }
 function switches(rs){
  return [panel('Power distribution',rs.length?rs.map((r,i)=>`<div class="cc-switchrow"><span>${String(i+1).padStart(2,'0')}</span>${pick(r)}<b>${available(r)?on(r)?'ENERGIZED':r.on===false?'STANDBY':e(r.state):'UNAVAILABLE'}</b>${powerBtn(r)}${star(r)}</div>`).join(''):empty('No switches linked.')),panel('Distribution status',display('Active channels',String(rs.filter(on).length),rs.length+' total')+display('Unavailable',String(rs.filter(r=>!available(r)).length)))];
 }
 function favoritesView(rs){
  return [panel('Favorite devices',rs.length?rs.map(r=>`<div class="cc-mini">${pick(r)}<span>${e(desc(r))}</span>${powerBtn(r)}${star(r)}</div>`).join(''):empty('Star a device in any operating mode to add it here.')),panel('Function bank',empty('Saved multi-device scenes are not implemented yet. Device favorites work now.'))];
 }
 function config(){
  const rows=Object.entries(links).map(([id,x])=>`<div class="cc-configrow" data-id="${e(id)}"><div><b>${e(x.name)}</b><small>${e(providers[x.kind]?.[0]||x.kind)} · ${x.rows.length} devices</small></div><span class="cc-status ${x.error?'bad':''}">${x.error?'ATTENTION':'CONNECTED'}</span><div class="cc-actions">${btn('Refresh','refresh','cc-button')}${['samsung','thinq'].includes(x.kind)?btn('Replace token','link','cc-button','data-kind="'+x.kind+'"'):''}${btn('Remove','remove','cc-button cc-off')}</div>${x.error?'<p>'+e(x.error)+'</p>':''}${x.kind==='webos'?'<label><input type="checkbox" data-alert '+(x.alerts?'checked':'')+'> Laundry notifications</label>':''}</div>`).join('');
  return [panel('System interfaces',rows||empty('No devices connected.') ),panel('Configuration',button('Add device','add')+button('Explore demo','demo')+empty('Appearance and hub status are on the left console rail. Automatic updates remain in the Windows tray menu.'))];
 }
 window.commandRender=()=>{
  if(document.documentElement.dataset.theme!=='command')return false;
  const next=page==='connections'?'connections':filter;
  if(mode!==next){mode=next;selected='';selectedGroup='';expanded=false;}
  const all=rows(), rs=mode==='Favorites'?all.filter(starred):all.filter(r=>group(r)===mode);
  navConsole(all);
  document.documentElement.style.setProperty('--cc-accent',accent[mode]||accent.All);
  const contents=['Computer','Network'].includes(mode)?[window.opsView?.(mode)||empty('Telemetry unavailable.'),'']:mode==='connections'?config():mode==='Lighting'?lightingView(rs):mode==='TV & audio'?entertainment(rs):mode==='Laundry'?laundry(rs):mode==='Switches'?switches(rs):mode==='Favorites'?favoritesView(rs):overview(all);
  if(mode==='All'&&window.opsView)contents[1]+=window.opsView('Home');
  const name=modes.find(x=>x[0]===mode)?.[1]||'Home';
  main.innerHTML=`<div class="cc-shell"><header class="cc-header"><div class="cc-elbow"></div><div><small>HOMETAP / COMMAND CENTER</small><h1>${e(name)}</h1></div><div class="cc-header-tail"><span>${demo?'DEMO / NO COMMANDS SENT':'LOCAL CONTROL'}</span><i></i></div></header><div class="cc-workspace"><div class="cc-primary">${contents[0]}</div><div class="cc-secondary">${contents.slice(1).join('')}</div></div><footer class="cc-footer"><i></i><span>${demo?'SIMULATION MODE':'HOMETAP / LOCAL SYSTEM'}</span>${button(demo?'Exit demo':'Refresh',''+(demo?'exit':'refresh'))}<i></i></footer></div>`;
  window.opsRefresh?.();
  return true;
 };
 // A FIFO buffer with adjacent last-value coalescing. A room write never
 // overtakes a subsequent individual write (or vice versa).
 const lightQueue=[];
 let draining=false, editing=false, redrawPending=false;
 window.lightPending=()=>draining||lightQueue.length>0;
 window.lightEditing=()=>editing;
 function settle(){
  if(editing){redrawPending=true;return;}
  redrawPending=false;
  render();
  if(typeof dialog!=='undefined'&&dialog.open&&typeof current!=='undefined'&&current){
   const r=byId(uid(current));if(r)openCard(r);
  }
 }
 document.addEventListener('pointerdown',ev=>{
  if(ev.target.matches?.('input[type=range]'))editing=true;
 },true);
 function endEdit(){editing=false;setTimeout(()=>{if(redrawPending&&!editing&&!window.lightPending())settle();},0);}
 document.addEventListener('pointerup',endEdit,true);
 document.addEventListener('pointercancel',endEdit,true);
 window.addEventListener?.('blur',endEdit);
 function enqueue(scope,k,v,requests){
  return new Promise(resolve=>{
   const last=lightQueue[lightQueue.length-1];
   // Do not merge across power, other targets, or other action types.
   if(last&&last.scope===scope&&last.k===k&&['brightness','color'].includes(k)){
    last.requests=requests;last.waiters.push(resolve);
   }else lightQueue.push({scope,k,requests,waiters:[resolve]});
   drain();
  });
 }
 async function drain(){
  if(draining)return;
  draining=true;
  let errors=[], count=0;
  try{
   while(lightQueue.length){
    const job=lightQueue.shift();
    for(const request of job.requests){
     try{await api(request);count++;}
     catch(err){errors.push(err.message||'Lighting command failed');}
    }
    job.waiters.forEach(done=>done());
   }
  }finally{
   draining=false;
   settle();
   if(errors.length)message(errors.join(' / '));
  }
 }
 window.queueLightAction=(r,k,v)=>{
  if(busy||!can(r,k))return;
  return enqueue('device:'+uid(r),k,v,[{op:'act',id:r.id,uid:r.uid,action:k,value:v}]);
 };
 async function runBatch(scope,k,v){
  if(busy)return;
  const lamps=rows().filter(r=>group(r)==='Lighting'), scopedLights=scope==='all'?lamps:scope.startsWith('device:')?lamps.filter(r=>uid(r)===scope.slice(7)):lamps.filter(r=>keyFor(r)===scope);
  const targets=scopedLights.filter(r=>can(r,k)&&(k!=='color'||r.colors?.includes(v)));
  if(!targets.length)return;
  if(scope==='all'&&['on','off'].includes(k)&&!confirm((k==='on'?'Turn on':'Turn off')+' all '+targets.length+' controllable lights?'))return;
  if(demo){for(const r of targets)act(r,k,v);message(targets.length+' lights updated.');return;}
  if(scope.startsWith('device:'))return window.queueLightAction(targets[0],k,v);
  const requests=new Map();
  for(const r of targets){
   const roomId=r.roomId||null,key=JSON.stringify([r.id,roomId]);
   requests.set(key,{op:'light_group',id:r.id,roomId,action:k,value:v});
  }
  return enqueue(scope,k,v,[...requests.values()]);
 }
 document.addEventListener('click',ev=>{
  const b=ev.target.closest('[data-cc]');if(!b||busy||batch||b.disabled||document.documentElement.dataset.theme!=='command')return;
  const op=b.dataset.cc,r=rows()[Number(b.dataset.index)];
  if(op==='mode'){dialog.close();page=b.dataset.mode==='connections'?'connections':'home';filter=page==='connections'?'All':b.dataset.mode;render();}
  else if(op==='room'){selectedGroup=b.dataset.room;selected='';render();}
  else if(op==='select'&&r){if(mode==='Lighting'||mode==='TV & audio'){selected=uid(r);render();}else if(mode==='All'){filter=group(r);page='home';render();selected=uid(r);render();}else openCard(r);}
  else if(op==='star'&&r){const id=uid(r);if(favorites.has(id))favorites.delete(id);else favorites.add(id);localStorage.setItem('hometap.stars',JSON.stringify([...favorites]));render();}
  else if(op==='action'&&r)act(r,b.dataset.key,b.dataset.value);
  else if(op==='batch')return runBatch(b.dataset.scope,b.dataset.key,b.dataset.value);
  else if(op==='clear'){selected='';render();}
  else if(op==='add')add();
  else if(op==='demo'){page='home';filter='All';demo=true;render();}
  else if(op==='exit'){page='home';filter='All';demo=false;render();}
  else if(op==='refresh')poll();
 });
 document.addEventListener('change',ev=>{
  const t=ev.target;if(!t.dataset.ccRange||busy||batch||document.documentElement.dataset.theme!=='command')return;
  const v=Math.round(clamp(t.value));
  if(t.dataset.ccRange==='batch')return runBatch(t.dataset.scope,'brightness',v);
  else{const r=rows()[Number(t.dataset.index)];if(r&&can(r,'brightness'))return demo?act(r,'brightness',v):window.queueLightAction(r,'brightness',v);}
 });
})();
