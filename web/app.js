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
const art=k=>`<div class="art ${k}"><svg aria-hidden="true"><use href="/icons.svg#${k==='dryer'?'washer':k}"/></svg></div>`;
const btn=(text,op,cls='',extra='')=>`<button type="button" class="${cls}" data-do="${op}" ${extra}>${e(text)}</button>`;
const section=(title,sub,action='')=>`<div class="between lead"><div><h1>${e(title)}</h1><p>${e(sub)}</p></div>${action}</div>`;
let links={}, demo=false,page='home',filter='All',current=null,active=false,busy=false,notice,version=0;
let sample=[
 {name:'Living room',kind:'receiver',state:'AirPlay',db:-36,on:true,controls:['off','quieter','mute','louder','source'],sources:{AirPlay:'AirPlay',HDMI1:'Console'}},
 {name:'Reading lamp',kind:'light',on:true,state:'On',brightness:72,controls:['off','brightness','color'],colors:['Warm','Daylight','Amber','Rose','Violet','Blue','Mint']},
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
function render(){
 const all=rows(), count=Object.keys(links).length;
 document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('selected',b.dataset.do===page));
 if(page==='connections'){
  main.innerHTML=section('Connections','Manage devices and account access.',btn('+ Add connection','add','primary'))+
  (count?'':'<div class="note">No connections yet. Add a device to start.</div>')+
  Object.entries(links).map(([id,x])=>`<div class="link between" data-id="${id}"><div class="row">${art(providers[x.kind][1])}<div><h3>${e(x.name)}</h3><small>${e(x.host||providers[x.kind][0])} · ${x.rows.length} devices · ${x.updated?'Updated '+new Date(x.updated*1000).toLocaleTimeString():'Waiting'}</small>${x.error?`<p class="danger">${e(x.error)}</p>`:''}${x.kind==='webos'?'<label><input type="checkbox" data-alert '+(x.alerts?'checked':'')+'> Show laundry alerts on this TV</label>':''}</div></div><div class="actions">${btn('Refresh','refresh','secondary')}${x.kind==='samsung'||x.kind==='thinq'?btn('Replace token','link','secondary','data-kind="'+x.kind+'"'):''}${btn('Remove','remove','danger')}</div></div>`).join('');
  return;
 }
 if(!count&&!demo){
  main.innerHTML=section('Connect your home','Choose a device or service to get started.',btn('Explore demo','demo','secondary'))+
  '<div class="grid">'+Object.entries(providers).map(([k,[name,icon,info,mode]])=>`<article class="card">${art(icon)}<div><h3>${name}</h3><p>${info}</p></div><div class="between"><span class="pill">${mode}</span>${btn('Connect','link','go','data-kind="'+k+'" aria-label="Connect '+name+'"')}</div></article>`).join('')+'</div>';
  return;
 }
 const groups=['All',...new Set(all.map(group))];
 if(!groups.includes(filter))filter='All';
 const issues=Object.values(links).filter(x=>x.error).length;
 main.innerHTML=section(demo?'Demo home':'My home',demo?'Simulated devices only. Nothing here controls your home.':all.length+' devices across '+count+' connections',demo?btn('Exit demo','home','primary'):btn('+ Add connection','add','primary'))+
 (issues&&!demo?`<div class="note between"><span>${issues} connection(s) need attention.</span>${btn('Review','connections','secondary')}</div>`:'')+
 '<div class="filters">'+groups.map(k=>btn(k,'filter',filter===k?'selected':'','data-filter="'+e(k)+'"')).join('')+'</div><div class="grid">'+all.map((r,i)=>filter!=='All'&&group(r)!==filter?'':`<article class="card" data-index="${i}">${art(r.kind)}<div><small>${providers[r.brand][0]}</small><h3>${e(r.name)}</h3><p>${e(desc(r))}</p></div><div class="between">${btn('Open','open','go','aria-label="Open '+e(r.name)+'"')}${!r.error&&power(r)?btn(r.on?'On':'Off','power','toggle '+(r.on?'on':'off'),'aria-label="Turn '+power(r)+' '+e(r.name)+'"'):'<span class="pill">'+e(group(r))+'</span>'}</div></article>`).join('')+'</div>';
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
 popup('Add a connection',Object.entries(providers).map(([k,[name,icon,info]])=>`<button class="choice" data-do="link" data-kind="${k}">${art(icon)}<span>${name}<small>${info}</small></span>→</button>`).join(''));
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
 let html=`<div class="readout"><small>${demo?'DEMO · ':''}${providers[r.brand][0]}</small>${e(desc(r))}</div>`;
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
  if(!active||changed&&!demo)render();
  active=true;$('#online').textContent='Local hub';$('#online').className='online';
 }
}
async function perform(data,after){
 if(busy)return;
 busy=true;document.querySelectorAll('button,input,select').forEach(b=>b.disabled=true);
 if(dialog.open)message(data.op==='connect'?'Connecting…':'Updating…');
 try{await api(data);after?.()}
 catch(err){message(err.message)}
 finally{busy=false;document.querySelectorAll('button,input,select').forEach(b=>b.disabled=false)}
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
 if(op==='filter'){filter=b.dataset.filter;render()}
 if(op==='open')openCard(r);
 if(op==='power')act(r,power(r));
 if(op==='act')act(current,b.dataset.key,b.dataset.value);
 if(op==='refresh'||op==='remove'&&confirm('Remove this connection and its saved credentials?'))perform({op,id},render);
});
document.addEventListener('input',ev=>{if(ev.target.type==='range')$('output').textContent=ev.target.value+'%'});
document.addEventListener('change',ev=>{
 const b=ev.target;
 if(b.dataset.key&&b.value)act(current,b.dataset.key,b.value);
 if(b.hasAttribute('data-alert'))perform({op:'alerts',id:b.closest('[data-id]').dataset.id,value:b.checked},render);
});
document.addEventListener('submit',ev=>{
 ev.preventDefault();if(busy)return;
 const data=Object.fromEntries(new FormData(ev.target));
 perform({op:'connect',...data},()=>{dialog.close();page='home';demo=false;filter='All';render()});
});
async function poll(){
 if(busy)return;
 try{await api()}
 catch{active=false;$('#online').textContent='Hub offline';$('#online').className='online bad';if(!main.children.length)main.textContent='Waiting for the HomeTap service…'}
}
poll();setInterval(poll,5000);
