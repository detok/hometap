/* Independent fixed-size RX-V677 control-center layout; no vendor scripts. */
(() => {
 let bank=0, selected=null, filterKey='', room='';
 const box=(x,y,w,h,cls='',content='',style='')=>`<div class="yo-pos ${cls}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${style}">${content}</div>`;
 const sprite=(x,y,w,h,sx,sy,img=9,content='',cls='')=>box(x,y,w,h,'yo-sprite '+cls,content,`--sx:${-sx}px;--sy:${-sy}px;--art:url('/theme-art/img${img}.jpg');`);
 const button=(x,y,w,h,sx,sy,label,attrs='',extra='')=>`<button type="button" class="yo-pos yo-button ${extra}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;--sx:${-sx}px;--sy:${-sy}px" ${attrs}>${e(label)}</button>`;
 const command=(i,k)=>`data-index="${i}" data-do="quick" data-key="${k}"`;
 const allowed=(r,k)=>r?.controls?.includes(k);
 const disabled=(v)=>v?' disabled':'';
 const status=r=>r.error?'Unavailable':r.state||'—';
 const value=r=>r.muted?'Muted':r.db!=null?Number(r.db).toFixed(1)+'dB':r.volume!=null?'Vol '+r.volume:r.brightness!=null?(r.on?r.brightness:0)+'%':r.minutes>0?r.minutes+' min':'—';
 const powerBtn=(r,i,x,y)=>button(x,y,56,43,56,r.on?277:320,r.on?'ON':'OFF',`data-index="${i}" data-do="power" aria-label="Power ${e(r.name)}"`+disabled(r.error||!power(r)),'yo-power');
 const pct=r=>r.error||r.on===false?0:r.db!=null?Math.min(100,Math.max(0,(r.db+80)/100*100)):r.volume!=null?Math.min(100,Math.max(0,r.volume)):r.brightness!=null?r.brightness:0;
 const meter=(r,x,y)=>box(x,y,180,15,'yo-meter',`<div class="yo-meter-fill" style="width:${pct(r)}%"></div>`);
 const bar=(x,y,w,label,sy)=>sprite(x,y,w,24,248,sy,9,`<span class="yo-barlabel">${e(label)}</span>`,'yo-bar');
 const text=(x,y,w,h,t,cls='')=>box(x,y,w,h,cls,e(t));
 const frame=(zone=-1)=> {
  let out=box(8,75,784,439,'yo-back','',`--back:url('/theme-art/img${zone<0?1:zone+2}.jpg')`);
  if(zone<0){
   for(let k=0;k<4;k++){out+=sprite(8+k*196,7,196,68,603,k*68);out+=sprite(8+k*196,514,196,80,603,272+k*80);}
  }else{
   out+=sprite(8,7,784,68,786,zone*150,0);
   out+=sprite(8,514,784,80,786,zone*150+68,0);
   // The original Main artwork contains scene labels; scenes are not exposed by HomeTap.
   if(zone===0)out+=box(252,7,300,68,'yo-scene-cover');
  }
  return out;
 };
 function right(r,i,detail=false){
  const pwr=!!r&&!r.error&&!!power(r);
  const can=k=>!!r&&!r.error&&allowed(r,k);
  let out=bar(512,77,254,detail?'POWER':'SYSTEM POWER',24)+sprite(512,101,254,181,248,126)
   +bar(512,295,254,detail?(r?.brightness!=null?'BRIGHTNESS':'VOLUME'):'MAIN VOLUME',48)+sprite(512,320,254,181,248,309);
  out+=text(551,144,80,49,detail?'POWER':'ALL ZONES','yo-all');
  for(const [on,y,sy] of [[true,116,277],[false,177,320]]){
   const attrs=detail?`data-index="${i}" data-do="quick" data-key="${on?'on':'off'}"`+disabled(!pwr||!allowed(r,on?'on':'off')):
     `data-yo="system" data-value="${on?'on':'off'}"`+disabled(!rows().some(d=>d.brand==='yamaha'&&!d.error&&allowed(d,on?'on':'off')));
   out+=button(655,y,56,43,56,sy,on?'ON':'OFF',attrs,'yo-power');
  }
  if(r){
   out+=text(558,381,124,22,value(r),'yo-mainvalue');
   out+=box(713,354,30,133,'yo-vertical',`<div class="yo-vertical-fill" style="height:${pct(r)}%"></div>`);
   if(detail&&allowed(r,'brightness')){
    out+=box(545,328,184,26,'yo-range',`<label>Brightness <output>${r.brightness||0}%</output><input data-index="${i}" data-quick="brightness" type="range" min="0" max="100" value="${r.on?r.brightness||0:0}" aria-label="Brightness"></label>`);
   }else{
    out+=text(545,328,185,15,'Volume Step     1.0','yo-step');
    out+=button(558,350,124,31,0,215,'UP',command(i,'louder')+disabled(!can('louder')),'yo-vol');
    out+=button(558,406,124,31,0,246,'DOWN',command(i,'quieter')+disabled(!can('quieter')),'yo-vol');
    out+=button(558,448,124,43,0,172,r.muted?'UNMUTE':'MUTE',command(i,'mute')+disabled(!can('mute')));
   }
  }
  return out;
 }
 function footer(detail,showing){
  let out=detail?button(57,529,124,43,0,172,'TOP MENU','data-yo="back"'):button(57,529,124,43,0,86,'SETTINGS','data-do="connections"','yo-settings');
  if(!detail&&showing.length>4){
   out+=button(201,529,124,43,0,172,'PREVIOUS','data-yo="prev"'+disabled(bank===0));
   out+=button(345,529,124,43,0,172,'NEXT','data-yo="next"'+disabled((bank+1)*4>=showing.length));
   out+=text(493,545,140,24,`Page ${bank+1} / ${Math.ceil(showing.length/4)}`,'yo-page');
  }
  if(detail)out+=button(201,529,124,43,0,172,'CONTROLS','data-yo="details"');
  out+=button(683,527,67,23,0,363,'RELOAD','data-yo="reload"','yo-reload');
  return out;
 }
 function top(showing){
  let out=frame()+box(41,101,435,400,'yo-left')+box(201,101,261,386,'yo-statusbg')
   +bar(41,77,149,'CONTROL',72)+bar(190,77,286,'STATUS',0)
   +text(218,123,56,18,'POWER','yo-caption')+text(290,123,97,18,'INPUT','yo-caption')
   +text(393,110,75,36,'VOLUME LEVEL','yo-caption');
  const chunk=showing.slice(bank*4,bank*4+4);
  chunk.forEach(([r,i],n)=>{
   const y=160+n*80, label=r.brand==='yamaha'?(r.uid==='Main_Zone'?'MAIN':r.uid==='Zone_2'?'ZONE 2':'ZONE '+(n+1)):r.kind==='receiver'?'MAIN':r.kind==='light'?'LIGHT':r.kind==='tv'?'TV':r.kind==='washer'?'WASHER':r.kind==='dryer'?'DRYER':'SWITCH';
   out+=box(43,y-17,429,77,'yo-row','',`background:${['#515156','#484848','#404040','#383838'][n]}`)
    +text(46,y-16,150,16,r.room?r.room+' · '+r.name:r.name,'yo-zonename')
    +button(58,y,124,43,0,172,label,`data-yo="open" data-index="${i}" aria-label="Open ${e(r.name)}"`)
    +powerBtn(r,i,209,y)+text(274,y,99,24,status(r),'yo-readout')
    +text(378,y,77,24,value(r),'yo-readout yo-right')+meter(r,275,y+30);
  });
  if(!chunk.length)out+=text(57,165,400,55,'No devices connected.','yo-empty')+button(58,220,124,43,0,172,'ADD DEVICE','data-do="add"')+button(201,220,124,43,0,172,'DEMO','data-do="demo"');
  const primary=showing.find(([r])=>r.brand==='yamaha'&&r.uid==='Main_Zone')||showing.find(([r])=>allowed(r,'louder'));
  return out+right(primary?.[0],primary?.[1])+footer(false,showing);
 }
 function zone(r,i){
  const zoneIndex=r.brand==='yamaha'&&r.uid==='Zone_2'?1:r.kind==='light'?2:['washer','dryer'].includes(r.kind)?3:0;
  let out=frame(zoneIndex)+text(15,50,200,17,r.name,'yo-zonename')
   +box(41,101,435,400,'yo-left')+bar(41,77,435,'CONTROL',72)
   +text(60,109,100,18,'INPUT','yo-caption')
   +text(60,160,400,40,status(r),'yo-device-status');
  if(r.sources&&allowed(r,'source')){
   out+=box(60,129,396,27,'yo-source',`<select aria-label="Input source" data-yo-source="${i}"><option value="">Choose input…</option>${Object.entries(r.sources).map(([k,v])=>`<option value="${e(k)}"${status(r)===v?' selected':''}>${e(v)}</option>`).join('')}</select>`);
  }
  out+=text(60,211,395,62,desc(r),'yo-description');
  if(allowed(r,'buttons'))out+=box(60,275,396,120,'yo-remote',`<div>${['BACK','UP','HOME','LEFT','ENTER','RIGHT','PLAY','DOWN','PAUSE'].map(k=>`<button data-yo="remote" data-index="${i}" data-value="${k}">${k}</button>`).join('')}</div>`);
  if(allowed(r,'color'))out+=box(60,275,396,52,'yo-colors',r.colors.map(c=>`<button style="background:${colors[c]||'#aaa'}" data-yo="color" data-index="${i}" data-value="${e(c)}" aria-label="${e(c)}" title="${e(c)}"></button>`).join(''));
  out+=button(58,448,124,43,0,172,'FAVORITE',`data-do="star" data-index="${i}" aria-pressed="${starred(r)}"`);
  if(allowed(r,'start'))out+=button(201,448,124,43,0,172,'START',`data-yo="remote" data-key="start" data-index="${i}"`);
  if(allowed(r,'pause'))out+=button(344,448,124,43,0,172,'PAUSE',`data-yo="remote" data-key="pause" data-index="${i}"`);
  return out+right(r,i,true)+footer(true,[]);
 }
 window.originalRender=(showing)=>{
  if(document.documentElement.dataset.theme!=='original')return false;
  if(filterKey!==filter+'|'+demo){filterKey=filter+'|'+demo;selected=null;bank=0;room='';}
  let roomPicker='';
  if(filter==='Lighting'){
   const rooms=[...new Set(showing.map(([r])=>r.room||'Unassigned'))].sort();
   if(!rooms.includes(room))room='';
   roomPicker='<label class="yo-room-picker">Room <select id="yo-room"><option value="">All rooms</option>'+rooms.map(n=>`<option value="${e(n)}"${n===room?' selected':''}>${e(n)}</option>`).join('')+'</select></label>';
   if(room)showing=showing.filter(([r])=>(r.room||'Unassigned')===room);
  }
  bank=Math.max(0,Math.min(bank,Math.ceil(showing.length/4)-1));
  const item=selected?showing.find(([r])=>uid(r)===selected):null;
  if(!item)selected=null;
  main.innerHTML=roomPicker+`<div class="yo-scroll"><div class="yo-panel" aria-label="Yamaha Original control center">${item?zone(...item):top(showing)}</div></div>`+
   (demo?'<div class="yo-outside"><button data-do="home">Exit demo</button> Sample devices — no real commands</div>':'');
  return true;
 };
 document.addEventListener('click',async ev=>{
  const b=ev.target.closest('[data-yo]');if(!b||busy||b.disabled)return;
  const op=b.dataset.yo,r=rows()[Number(b.dataset.index)];
  if(op==='open'&&r){selected=uid(r);render();}
  if(op==='back'){selected=null;render();}
  if(op==='prev'){bank--;render();}
  if(op==='next'){bank++;render();}
  if(op==='reload'){await poll();render();}
  if(op==='details'){const item=rows().find(r=>uid(r)===selected);if(item)openCard(item);}
  if(op==='remote'&&r)act(r,b.dataset.key||'buttons',b.dataset.value);
  if(op==='color'&&r)act(r,'color',b.dataset.value);
  if(op==='system'){
   const key=b.dataset.value, targets=rows().filter(r=>r.brand==='yamaha'&&!r.error&&allowed(r,key));
   if(!targets.length)return;
   if(!confirm((key==='on'?'Turn on':'Turn off')+' all connected Yamaha zones?'))return;
   for(const target of targets){
    const live=rows().find(r=>uid(r)===uid(target));
    if(!live||!allowed(live,key))continue;
    if(demo)act(live,key);else await perform({op:'act',id:live.id,uid:live.uid,action:key},render);
   }
  }
 });
 document.addEventListener('change',ev=>{
  const t=ev.target;
  if(t.id==='yo-room'){room=t.value;bank=0;selected=null;render();}
  if(t.hasAttribute('data-yo-source')&&t.value){const r=rows()[Number(t.dataset.yoSource)];if(r)act(r,'source',t.value);}
 });
})();
