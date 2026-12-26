/* Yamaha Classic theme. Only graphics come from the receiver; HomeTap owns controls. */
(() => {
 const root=document.documentElement, select=document.getElementById('theme-choice'),
 status=document.getElementById('theme-status'), refresh=document.getElementById('theme-refresh'),
 source=document.getElementById('theme-source');
 const headers={'X-HomeTap':'1','Content-Type':'application/json'};
 let ready=false, pending=false;
 const needsArtwork=()=>['classic','original'].includes(select.value);
 function apply(){
  const classic=needsArtwork(), previous=root.dataset.theme;
  root.dataset.theme=select.value;
  if(previous!==root.dataset.theme&&typeof render==='function')render();
  root.dataset.artwork=ready?'ready':'missing';
  refresh.hidden=!classic; source.hidden=!classic||source.options.length<2; status.hidden=!classic;
 }
 function say(s){status.textContent=s;}
 async function inspect(){
  const r=await fetch('/theme',{headers});
  if(!r.ok)throw Error('Cannot reach theme service');
  const data=await r.json(), prior=source.value;
  ready=data.ready;
  source.replaceChildren(...data.sources.map(s=>new Option(s.name,s.id)));
  if([...source.options].some(o=>o.value===prior))source.value=prior;
  apply();
  return data;
 }
 async function load(force=false){
  if(pending||!needsArtwork())return;
  pending=true; refresh.disabled=true; say('Checking receiver artwork…');
  try{
   const info=await inspect();
   if(!ready||force){
    if(!info.sources.length)throw Error('Connect your Yamaha in Connections, then retry.');
    say('Caching original Yamaha graphics…');
    const r=await fetch('/theme',{method:'POST',headers,body:JSON.stringify({id:source.value,refresh:force})});
    const data=await r.json();ready=!!data.ready;apply();
    if(!r.ok)throw Error(data.message||'Could not cache artwork');
   }
   say('Original Yamaha graphics cached locally.');
  }catch(e){say((ready?'Using cached artwork. ':'')+e.message);}
  finally{pending=false;refresh.disabled=false;apply();}
 }
 try{const stored=localStorage.getItem('hometap.theme');select.value=['classic','original','command'].includes(stored)?stored:'modern';}catch{}
 apply();
 select.addEventListener('change',()=>{try{localStorage.setItem('hometap.theme',select.value)}catch{}apply();load();});
 refresh.addEventListener('click',()=>load(true));
 source.addEventListener('change',()=>load(true));
 if(needsArtwork())load();
})();
