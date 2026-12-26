const $=s=>document.querySelector(s), main=$('#main'), dialog=$('#details'), body=$('#body');
const providers={
 yamaha:['Yamaha AV','receiver','Main room and Zone 2 controls','Local','Turn on your receiver. Enable Network Standby if you want to wake it from HomeTap.'],
 hue:['Philips Hue','light','Lights, brightness and color','Local','Press the round button on your Hue Bridge, then connect within 30 seconds. Requires a v2 bridge.'],
 webos:['LG webOS','tv','TV remote, inputs and apps','Local','Turn on your TV and accept the pairing prompt on its screen.'],
 thinq:['LG ThinQ','washer','Washers, dryers and cycle alerts','Cloud','Use your LG account country and a ThinQ personal token with device list, profile, state and control access.','https://connect-pat.lgthinq.com/'],
 samsung:['Samsung SmartThings','switch','TVs, lights, switches and laundry','Cloud','Generate a personal token with device read and execute permissions. New tokens expire after 24 hours. Reconnect here to replace it.','https://account.smartthings.com/tokens'],
 denon:['Denon / Marantz','receiver','Main zone, volume and mute','Local','For AV receivers with Denon IP control enabled on port 23. Close other remote apps before connecting.']
};
const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const e=escapeHtml;
let links={}, demo=false,page=location.hash==='#connections'?'connections':'home',filter='All',current=null,active=false,busy=false,notice,version=0;
let sample=[
 {name:'Living room',kind:'receiver',state:'AirPlay',db:-36,on:true,controls:['off','quieter','mute','louder','source'],sources:{AirPlay:'AirPlay',HDMI1:'Console'}},
 {name:'Reading lamp',room:'Living room',roomId:'living',kind:'light',on:true,state:'On',brightness:72,controls:['off','brightness','color'],colors:['Warm','Daylight','Amber','Rose','Violet','Blue','Mint']},
 {name:'Living room TV',kind:'tv',on:true,state:'HDMI 1',volume:18,controls:['off','quieter','mute','louder','buttons','source'],sources:{HDMI1:'HDMI 1',HDMI2:'HDMI 2'}},
 {name:'Washer',kind:'washer',state:'Rinsing',minutes:18,remote:false,controls:[]},
 {name:'Dryer',kind:'dryer',state:'Idle',remote:false,controls:[]},
 {name:'Patio lights',kind:'switch',on:false,state:'Off',controls:['on']}
].map((r,i)=>({...r,id:'sample',uid:String(i),brand:['yamaha','hue','webos','thinq','samsung','samsung'][i]}));
const rows=()=>demo?sample:Object.entries(links).flatMap(([id,x])=>x.rows.map(r=>({...r,id,brand:x.kind,error:x.error})));
const group=r=>({light:'Lighting',tv:'TV & audio',receiver:'TV & audio',washer:'Laundry',dryer:'Laundry',switch:'Switches'})[r.kind];
const power=r=>r.controls.includes('off')?'off':r.controls.includes('on')?'on':null;
function desc(r){
 if(r.error)return 'Unavailable';
 let parts=[r.state];
 if(r.on&&r.brightness!=null)parts.push(r.brightness+'%');
 if(r.on&&r.muted)parts.push('Muted');
 else if(r.on&&r.db!=null)parts.push(r.db+' dB');
 else if(r.on&&r.volume!=null)parts.push('Vol '+r.volume);
 if(r.minutes>0)parts.push(r.minutes+' min left');
 if(r.finish&&Date.parse(r.finish)>Date.now())parts.push('Until '+new Date(r.finish).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}));
 if(r.color)parts.push(r.color);
 return parts.join(' · ');
}
const icon=k=>`<svg class="ico" aria-hidden="true"><use href="/icons.svg#${k}"/></svg>`;
const art=k=>`<div class="art ${k}">${icon(k)}</div>`;
const btn=(text,op,cls='',extra='')=>`<button type="button" class="${cls}" data-do="${op}" ${extra}>${e(text)}</button>`;
const section=(title,sub,action='')=>`<div class="between lead"><div><div class="date">${new Date().toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})}</div><h1>${e(title)}</h1><p>${e(sub)}</p></div>${action}</div>`;
const favorites=new Set(JSON.parse(localStorage.getItem('hometap.stars')||'[]'));
const uid=r=>JSON.stringify([r.id,r.uid]);
const starred=r=>favorites.has(uid(r));
const counts=(n,noun)=>n+' '+noun+(n===1?'':'s');
const groupIcons={'TV & audio':'audio',Lighting:'light',Laundry:'washer',Switches:'switch'};
function nav(all){
 const item=(k,name,ic,n)=>`<button data-do="${k==='connections'?'connections':'filter'}" data-filter="${e(k)}" class="${(page==='connections'?k==='connections':filter===k)?'selected':''}">${icon(ic)}<span>${name}</span>${n!=null?'<small>'+n+'</small>':''}</button>`;
 $('#nav').innerHTML=item('All','Overview','grid',all.length)+(all.length?item('Favorites','Favorites','star',all.filter(starred).length):'')+
 item('connections','Connections','link')+
 (all.length?'<div class="eyebrow">Devices</div>'+Object.entries(groupIcons).map(([k,i])=>{const n=all.filter(r=>group(r)===k).length;return n?item(k,k,i,n):''}).join(''):'');
}
function provider(k,full=false){
 const [name,kind,info,mode]=providers[k];
 return `<button class="provider" data-do="link" data-kind="${k}" aria-label="Connect ${name}">${art(kind)}<span><b>${name}</b><small>${info}</small></span>${full?'<em>'+mode+'</em>':''}${icon('chev')}</button>`;
}
function device(r,i){
 const has=k=>r.controls.includes(k);
 const label=e(r.name), fav=starred(r);
 const vol=r.db!=null?r.db+' dB':r.volume!=null?r.volume:'—';
 const muted=r.muted;
 const key=(k,v,ic='')=>has(k)?`<button data-do="quick" data-key="${k}" aria-label="${e(v)} ${label}" class="${k==='mute'&&muted?'muted':''}">${ic?icon(ic):v}</button>`:'';
 let controls='',state=r.state;
 const enabled=r.on||r.minutes>0||Date.parse(r.finish)>Date.now();
 if(r.error){state='Unavailable';controls=btn('Check connection','connections','sub')}
 else if(has('brightness')){
  const v=r.on?Math.round(r.brightness||0):0;
  controls=`<label class="dimmer"><span>Brightness</span><output>${v}%</output><input aria-label="${label} brightness" type="range" min="0" max="100" value="${v}" style="--pct:${v}%" data-quick="brightness"></label>`;
 }else if(has('louder')||has('mute')){
  controls=`<div class="volume">${key('mute',muted?'Unmute':'Mute',muted?'mute':'sound')}${key('quieter','−')}<strong>${muted?'Muted':e(vol)}</strong>${key('louder','+')}</div>`;
 }else if(group(r)==='Laundry'){
  controls=`<div class="cycle">${r.minutes>0?'<strong>'+e(r.minutes)+' <small>min left</small></strong>':r.finish&&Date.parse(r.finish)>Date.now()?'Until '+e(new Date(r.finish).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})):'No active timer'}${enabled?'<i></i>':''}</div>`;
 }else controls=`<div class="quiet">${r.on===false?'Power off':'Device details'}${icon('chev')}</div>`;
 return `<article class="tile ${r.kind} ${enabled&&!r.error?'enabled':''}" data-index="${i}">
 <div class="top">${art(r.kind)}<button class="fav ${fav?'lit':''}" data-do="star" aria-pressed="${fav}" aria-label="Favorite ${label}">${icon('star')}</button>
 ${!r.error&&power(r)?`<button class="toggle ${r.on?'on':''}" role="switch" aria-checked="${r.on}" aria-label="Power ${label}" data-do="power"><i></i></button>`:''}</div>
 <button data-do="open" class="name" aria-label="Open ${label}"><small>${providers[r.brand][0]}${r.room?' · '+e(r.room):''}</small><b>${label}</b><span>${e(state)}${icon('chev')}</span></button>
 <div class="quick">${controls}</div></article>`;
}
let selectedRoom='';
const deviceGrid=items=>'<div class="grid">'+items.map(([r,i])=>device(r,i)).join('')+'</div>';
function lighting(items){
 const groups=new Map();
 for(const item of items){
  const [r]=item;
  const key=r.roomId?r.id+':'+r.roomId:'unknown';
  if(!groups.has(key))groups.set(key,{key,name:r.room||'Unassigned',items:[],bridge:links[r.id]?.name});
  groups.get(key).items.push(item);
 }
 const rooms=[...groups.values()].sort((a,b)=>Number(a.key==='unknown')-Number(b.key==='unknown')||a.name.localeCompare(b.name,undefined,{numeric:true}));
 if(!groups.has(selectedRoom))selectedRoom='';
 const title=g=>rooms.some(other=>other!==g&&other.name===g.name)&&g.bridge?g.name+' · '+g.bridge:g.name;
 const chip=(k,name)=>`<button data-do="room" data-room="${e(k)}" aria-pressed="${k===selectedRoom}">${e(name)}</button>`;
 const picker=rooms.length>1?'<div class="rooms" role="group" aria-label="Filter by room">'+chip('','All rooms')+rooms.map(g=>chip(g.key,title(g))).join('')+'</div>':'';
 return picker+rooms.filter(g=>!selectedRoom||selectedRoom===g.key).map(g=>{
  const on=g.items.filter(([r])=>r.on&&!r.error).length;
  const offline=g.items.filter(([r])=>r.error||r.state==='Unavailable').length;
  return `<section class="room"><header><h2>${e(title(g))}</h2><small>${on} of ${g.items.length} on${offline?' · '+offline+' unavailable':''}</small></header>${deviceGrid(g.items)}</section>`;
 }).join('');
}
function render(){
 const all=rows(),count=Object.keys(links).length;
 if(document.documentElement.dataset.theme!=='command'&&!['All','Favorites'].includes(filter)&&!all.some(r=>group(r)===filter))filter='All';
 if(window.commandRender?.())return;
 nav(all);
 const addButton=btn('＋  Add device','add','primary');
 if(page==='connections'){
  main.innerHTML=section('Connections','Manage linked devices, access and alerts.',addButton)+
  (count?'':'<div class="note">No connections yet. Choose Add device to get started.</div>')+
  Object.entries(links).map(([id,x])=>`<div class="link between" data-id="${id}"><div class="row">${art(providers[x.kind][1])}<div><h3>${e(x.name)}</h3><small>${e(x.host||providers[x.kind][0])} · ${counts(x.rows.length,'device')} · ${x.updated?'Updated '+new Date(x.updated*1000).toLocaleTimeString():'Waiting'}</small>${x.error?`<p class="danger">${e(x.error)}</p>`:''}${x.kind==='webos'?'<label><input type="checkbox" data-alert '+(x.alerts?'checked':'')+'> Show laundry alerts on this TV</label>':''}</div></div><div class="actions">${btn('Refresh','refresh','secondary')}${x.kind==='samsung'||x.kind==='thinq'?btn('Replace token','link','secondary','data-kind="'+x.kind+'"'):''}${btn('Remove','remove','danger')}</div></div>`).join('');
  return;
 }
 if(!count&&!demo&&document.documentElement.dataset.theme!=='original'){
  main.innerHTML=section('Welcome home','Connect your first device or explore a sample setup.',btn('Explore demo','demo','secondary'))+
  '<div class="intro"><div class="introMark">'+icon('home')+'</div><div><h2>Add a device</h2><p>Local devices use your home network. Cloud devices use a linked account.</p></div></div>'+
  '<div class="providers">'+Object.keys(providers).map(k=>provider(k,true)).join('')+'</div>';
  return;
 }
 const issues=Object.values(links).filter(x=>x.error).length;
 const showing=all.map((r,i)=>[r,i]).filter(([r])=>filter==='All'||filter===group(r)||(filter==='Favorites'&&starred(r))).sort(([a],[b])=>Number(starred(b))-Number(starred(a)));
 if(window.originalRender?.(showing))return;
 const title=filter==='All'?(demo?'Demo home':'My home'):filter;
 const activeCount=showing.filter(([r])=>!r.error&&(r.on||r.minutes>0||Date.parse(r.finish)>Date.now())).length;
 main.innerHTML=section(title,demo?'Sample devices · No commands are sent':counts(showing.length,'device')+'  ·  '+activeCount+' active',demo?btn('Exit demo','home','secondary'):addButton)+
 (issues&&!demo?`<div class="note between"><span>${counts(issues,'connection')} need attention</span>${btn('Review','connections','secondary')}</div>`:'')+
 (showing.length?(filter==='Lighting'?lighting(showing):deviceGrid(showing)):'<div class="note">'+(filter==='Favorites'?'Select the star on a device to pin it here.':'Checking devices…')+'</div>');
}
function popup(title,content){
 body.innerHTML=`<div class="between"><h2>${e(title)}</h2>${btn('×','close','close','aria-label="Close"')}</div>${content}<div class="msg" role="alert"></div>`;
 if(!dialog.open)dialog.showModal();
}
function message(s){
 if(dialog.open){$('.msg').textContent=s;return}
 $('#toast').textContent=s;$('#toast').classList.add('show');
 clearTimeout(notice);notice=setTimeout(()=>$('#toast').classList.remove('show'),5200);
}
function add(){
 popup('Add a device',Object.keys(providers).map(k=>provider(k)).join(''));
}
function link(k,id){
 const [name,icon,info,mode,tip,url]=providers[k],cloud=mode==='Cloud',prev=links[id];
 popup(name,`<p>${e(tip)} ${url?`<a target="_blank" rel="noreferrer" href="${url}">Get a token ↗</a>`:''}</p>
 <form id="setup"><input type="hidden" name="kind" value="${k}">
 <label>Connection name<input required name="name" maxlength="56" value="${e(prev?.name||name)}"></label>
 ${cloud?'<label>Personal access token<input name="secret" type="password" required autocomplete="off"></label>':'<label>Local IP address<input required name="host" placeholder="192.168.1.25" autocomplete="off"></label>'}
 ${k==='thinq'?'<label>Country code<input name="country" required maxlength="2" pattern="[A-Za-z]{2}" value="'+e(prev?.country||'US')+'"></label>':''}
 ${k==='yamaha'?'<label><input name="zone2" type="checkbox" checked> Include Zone 2</label>':''}
 <button class="primary">${prev?'Replace token':'Connect'}</button></form>`);
}
const colors={Warm:'#ffe9bc',Daylight:'#e1f5ff',Amber:'#ffb745',Rose:'#fa7298',Violet:'#a790fa',Blue:'#659df8',Mint:'#7ce2bc'};
function openCard(r){
 current=r;
 const has=k=>r.controls.includes(k);
 const action=(k,t,v='',cls='')=>btn(t,'act',cls,`data-key="${k}" data-value="${v}"`);
 const options=(k,label)=>has(k)?`<label>${label}<select data-key="${k}"><option value="">Choose…</option>${Object.entries(r[k+'s']).map(([id,name])=>`<option value="${e(id)}">${e(name)}</option>`).join('')}</select></label>`:'';
 let html=`<div class="readout"><small>${demo?'DEMO · ':''}${providers[r.brand][0]}${r.room?' · '+e(r.room):''}</small>${e(desc(r))}</div>`;
 if(r.error)return popup(r.name,html+'<p>'+e(r.error)+'</p>'+btn('Connections','connections','primary'));
 if(has('brightness'))html+=`<label>Brightness · <output>${r.brightness??0}%</output><input type="range" data-key="brightness" min="1" max="100" value="${r.brightness||1}"></label>`;
 if(has('color'))html+='<div class="colors">'+r.colors.map(c=>`<button aria-label="${c}" title="${c}" style="background:${colors[c]}" data-do="act" data-key="color" data-value="${c}"></button>`).join('')+'</div>';
 if(has('louder')||has('mute'))html+='<div class="controls">'+[['quieter','Vol −'],['mute',r.muted?'Unmute':'Mute'],['louder','Vol +']].map(([k,t])=>has(k)?action(k,t):'<span></span>').join('')+'</div>';
 if(has('buttons'))html+='<div class="controls">'+['BACK','UP','HOME','LEFT','ENTER','RIGHT','PLAY','DOWN','PAUSE'].map((k,i)=>action('buttons',['Back','↑','Home','←','OK','→','Play','↓','Pause'][i],k,i===4?'center':'')).join('')+'</div>';
 html+=options('source','Input source')+options('app','Launch app');
 if(has('toast'))html+=action('toast','Test TV notification','','secondary');
 if(group(r)==='Laundry')html+='<p>'+(r.remote?'Remote Start enabled':r.brand==='thinq'?'Status only. Remote Start must be supported and enabled at the machine.':'Cycle monitoring only.')+'</p>';
 for(const k of ['start','pause',power(r)])if(k)html+=action(k,({start:'Start cycle',pause:'Pause cycle',off:'Turn off',on:'Turn on'})[k],'','primary');
 popup(r.name,html);
}
async function api(data){
 const rev=++version;
 const res=await fetch('/api',{method:data?'POST':'GET',headers:{'X-HomeTap':'1','Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});
 const out=await res.json();
 if(!res.ok)throw new Error(out.message||'Request failed');
 if(rev===version){
  const changed=JSON.stringify(links)!==JSON.stringify(out);
  links=out;
  if((!active||changed&&!demo)&&!window.lightPending?.()&&!window.lightEditing?.())render();
  if(changed&&dialog.open&&current&&!demo&&!busy&&!window.lightPending?.()&&!window.lightEditing?.()&&!body.contains(document.activeElement)){
   const updated=rows().find(d=>d.id===current.id&&d.uid===current.uid);
   if(updated)openCard(updated);
  }
  active=true;$('#online').textContent='Hub online';$('#online').className='online';
 }
}
async function perform(data,after){
 if(busy||window.lightPending?.()){if(!busy)message('Lighting commands are still being sent.');return;}
 busy=true;const locked=[...document.querySelectorAll('button,input,select')].filter(b=>!b.disabled);locked.forEach(b=>b.disabled=true);
 if(dialog.open)message(data.op==='connect'?'Connecting…':'Updating…');
 try{await api(data);after?.()}
 catch(err){message(err.message)}
 finally{busy=false;locked.forEach(b=>b.disabled=false)}
}
function act(r,key,value){
 if(!r||!r.controls.includes(key))return;
 if(key==='start'&&!confirm('Start '+r.name+' now?'))return;
 if(demo){
  if(['off','on'].includes(key)){r.controls=r.controls.filter(c=>!['off','on'].includes(c));r.on=key==='on';r.controls.push(r.on?'off':'on');r.state=r.on?'On':'Off'}
  if(key==='mute')r.muted=!r.muted;
  if(key==='quieter'||key==='louder'){const k=r.db!=null?'db':'volume';r[k]+=key==='louder'?1:-1}
  if(key==='brightness'){r.brightness=Number(value);if(!r.on)act(r,'on')}
  if(key==='source')r.state=r.sources[value];
  if(key==='color')r.color=value;
  render();if(dialog.open)openCard(r);if(key==='buttons')message('Demo key · '+value);return;
 }
 if(r.kind==='light'&&['on','off','brightness','color'].includes(key)&&window.queueLightAction)return window.queueLightAction(r,key,value);
 perform({op:'act',id:r.id,uid:r.uid,action:key,value},()=>{
  const fresh=rows().find(d=>d.uid===r.uid&&r.id===d.id);
  if(dialog.open&&fresh)openCard(fresh);
 });
}
document.addEventListener('click',ev=>{
 const b=ev.target.closest('button[data-do]');if(!b||busy)return;
 const op=b.dataset.do,id=b.closest('[data-id]')?.dataset.id,r=rows()[Number(b.closest('[data-index]')?.dataset.index)];
 if(['home','connections','demo'].includes(op)){dialog.close();page=op==='connections'?op:'home';filter='All';demo=op==='demo';render()}
 if(op==='add')add();
 if(op==='link')link(b.dataset.kind,id);
 if(op==='close')dialog.close();
 if(op==='room'){selectedRoom=b.dataset.room;render()}
 if(op==='filter'){selectedRoom='';page='home';filter=b.dataset.filter;render()}
 if(op==='star'&&r){const k=uid(r);if(starred(r))favorites.delete(k);else favorites.add(k);localStorage.setItem('hometap.stars',JSON.stringify([...favorites]));render()}
 if(op==='quick'&&r)act(r,b.dataset.key);
 if(op==='open')openCard(r);
 if(op==='power')act(r,power(r));
 if(op==='act')act(current,b.dataset.key,b.dataset.value);
 if(op==='refresh'||op==='remove'&&confirm('Remove this connection and its saved credentials?'))perform({op,id},render);
});
document.addEventListener('input',ev=>{const b=ev.target;if(b.type==='range'){b.closest('label').querySelector('output').textContent=b.value+'%';b.style.setProperty('--pct',b.value+'%')}});
document.addEventListener('change',ev=>{
 const b=ev.target;
 if(b.dataset.quick){const r=rows()[Number(b.closest('[data-index]').dataset.index)];act(r,b.value==='0'?'off':b.dataset.quick,b.value);return}
 if(b.dataset.key&&b.value)act(current,b.dataset.key,b.value);
 if(b.hasAttribute('data-alert'))perform({op:'alerts',id:b.closest('[data-id]').dataset.id,value:b.checked},render);
});
document.addEventListener('submit',ev=>{
 ev.preventDefault();if(busy)return;
 const data=Object.fromEntries(new FormData(ev.target));
 perform({op:'connect',...data},()=>{dialog.close();page='home';demo=false;filter='All';render()});
});
async function poll(){
 if(busy||window.lightPending?.()||window.lightEditing?.()||document.querySelector('input[type=range]:active'))return;
 try{await api()}
 catch{active=false;$('#online').textContent='Hub offline';$('#online').className='online bad';if(!main.children.length)main.textContent='Waiting for the HomeTap service…'}
}
function clock(){$('#time').textContent=new Date().toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}
clock();setInterval(clock,15000);
dialog.addEventListener('close',()=>{current=null});
window.addEventListener('hashchange',()=>{dialog.close();demo=false;filter='All';page=location.hash==='#connections'?'connections':'home';render()});
poll();setInterval(poll,5000);
