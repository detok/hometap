/* Node smoke test for the independent renderer, with fake browser globals. */
const vm=require('node:vm'), fs=require('node:fs'), assert=require('node:assert/strict');
const lamp={id:'bridge',uid:'1',brand:'hue',name:'Lamp',room:'Den',roomId:'r1',kind:'light',state:'On',on:true,brightness:70,controls:['off','brightness','color'],colors:['Warm']};
const other={...lamp,id:'bridge2',uid:'2',name:'Other',room:'Den',on:false,controls:['on','brightness']};
const tv={id:'tv',uid:'1',brand:'webos',name:'TV',kind:'tv',state:'HDMI 1',volume:18,on:true,controls:['off','louder','quieter','buttons','source'],sources:{HDMI1:'HDMI 1'}};
const washer={id:'wash',uid:'1',brand:'thinq',name:'Washer',kind:'washer',state:'Rinsing',minutes:18,controls:[]};
const sw={id:'sw',uid:'1',brand:'samsung',name:'Switch',kind:'switch',on:false,state:'Off',controls:['on']};
const sameRoom={...lamp,uid:'3',name:'Second lamp',controls:['off','brightness']};
const calls=[], messages=[], listeners={};
const data=[lamp,other,sameRoom,tv,washer,sw], main={innerHTML:''}, nav={innerHTML:''};
const ctx={window:{},document:{documentElement:{dataset:{theme:'command'},style:{setProperty(){}}},addEventListener(type,fn){listeners[type]=fn;}},$:()=>nav,main,rows:()=>data,links:{bridge:{name:'Bridge A'},bridge2:{name:'Bridge B'}},group:r=>({light:'Lighting',tv:'TV & audio',washer:'Laundry',switch:'Switches'})[r.kind],e:s=>String(s??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;'),uid:r=>JSON.stringify([r.id,r.uid]),starred:r=>r===lamp,desc:r=>r.state,providers:{hue:['Hue'],webos:['LG'],thinq:['LG'],samsung:['Samsung']},colors:{Warm:'#ffe9bc'},page:'home',filter:'All',demo:false,busy:false,confirm:()=>true,api:async x=>{calls.push(x)},act:(r,k,v)=>{calls.push({demo:true,uid:r.uid,action:k,value:v})},render:()=>ctx.window.commandRender(),message:s=>messages.push(s),btn:()=>'<button>test</button>'};
vm.createContext(ctx);vm.runInContext(fs.readFileSync('web/command.js','utf8'),ctx);
for(const [mode,expected] of [['All','House systems'],['Lighting','Room control'],['TV & audio','TV remote'],['Laundry','00:18'],['Switches','Power distribution'],['Favorites','Favorite devices']]){
 ctx.filter=mode;assert.equal(ctx.window.commandRender(),true);assert.ok(main.innerHTML.includes(expected),mode);
 if(mode==='Lighting'){assert.ok(main.innerHTML.includes('Den / Bridge A'));assert.ok(main.innerHTML.includes('Den / Bridge B'));assert.ok(main.innerHTML.includes('data-cc-range="batch"'));}
}
ctx.page='connections';ctx.links={};assert.equal(ctx.window.commandRender(),true);assert.ok(main.innerHTML.includes('System interfaces'));
ctx.document.documentElement.dataset.theme='modern';assert.equal(ctx.window.commandRender(),false);
async function testActions(){
 ctx.document.documentElement.dataset.theme='command';ctx.page='home';ctx.filter='Lighting';
 ctx.window.commandRender();
 const scope=JSON.stringify(['bridge','r1']);
 const click=(dataset)=>listeners.click({target:{closest:()=>({dataset,disabled:false})}});
 const room=(key,value='')=>click({cc:'batch',scope,key,value});
 const check=(expected)=>{assert.deepEqual(calls.splice(0).map(x=>[x.id,x.uid,x.action,x.value]),expected);};
 await room('off');check([['bridge','1','off',''],['bridge','3','off','']]);
 await listeners.change({target:{dataset:{ccRange:'batch',scope},value:'42'}});
 check([['bridge','1','brightness',42],['bridge','3','brightness',42]]);
 await room('color','Warm');check([['bridge','1','color','Warm']]);
 await click({cc:'batch',scope:JSON.stringify(['bridge2','r1']),key:'on',value:''});
 check([['bridge2','2','on','']]);
 await click({cc:'batch',scope:'all',key:'brightness',value:'60'});
 check([['bridge','1','brightness','60'],['bridge2','2','brightness','60'],['bridge','3','brightness','60']]);
 ctx.confirm=()=>false;await click({cc:'batch',scope:'all',key:'off',value:''});check([]);
 ctx.demo=true;await room('off');assert.deepEqual(calls.splice(0).map(x=>[x.demo,x.uid,x.action]),[[true,'1','off'],[true,'3','off']]);
 assert.equal(ctx.busy,false);assert.ok(messages.some(s=>s.includes('2 lights updated')));
 console.log('Command Center rendering and lighting action tests passed');
}
testActions().catch(err=>{console.error(err);process.exitCode=1;});
