/* Node smoke test for the independent renderer, with fake browser globals. */
const vm=require('node:vm'), fs=require('node:fs'), assert=require('node:assert/strict');
const lamp={id:'bridge',uid:'1',brand:'hue',name:'Lamp',room:'Den',roomId:'r1',kind:'light',state:'On',on:true,brightness:70,controls:['off','brightness','color'],colors:['Warm']};
const other={...lamp,id:'bridge2',uid:'2',name:'Other',room:'Den',on:false,controls:['on','brightness']};
const tv={id:'tv',uid:'1',brand:'webos',name:'TV',kind:'tv',state:'HDMI 1',volume:18,on:true,controls:['off','louder','quieter','buttons','source'],sources:{HDMI1:'HDMI 1'}};
const washer={id:'wash',uid:'1',brand:'thinq',name:'Washer',kind:'washer',state:'Rinsing',minutes:18,controls:[]};
const sw={id:'sw',uid:'1',brand:'samsung',name:'Switch',kind:'switch',on:false,state:'Off',controls:['on']};
const data=[lamp,other,tv,washer,sw], main={innerHTML:''}, nav={innerHTML:''};
const ctx={window:{},document:{documentElement:{dataset:{theme:'command'},style:{setProperty(){}}},addEventListener(){}},$:()=>nav,main,rows:()=>data,links:{bridge:{name:'Bridge A'},bridge2:{name:'Bridge B'}},group:r=>({light:'Lighting',tv:'TV & audio',washer:'Laundry',switch:'Switches'})[r.kind],e:s=>String(s??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;'),uid:r=>JSON.stringify([r.id,r.uid]),starred:r=>r===lamp,desc:r=>r.state,providers:{hue:['Hue'],webos:['LG'],thinq:['LG'],samsung:['Samsung']},colors:{Warm:'#ffe9bc'},page:'home',filter:'All',demo:false,btn:()=>'<button>test</button>'};
vm.createContext(ctx);vm.runInContext(fs.readFileSync('web/command.js','utf8'),ctx);
for(const [mode,expected] of [['All','House systems'],['Lighting','Room control'],['TV & audio','TV remote'],['Laundry','00:18'],['Switches','Power distribution'],['Favorites','Favorite devices']]){
 ctx.filter=mode;assert.equal(ctx.window.commandRender(),true);assert.ok(main.innerHTML.includes(expected),mode);
 if(mode==='Lighting'){assert.ok(main.innerHTML.includes('Den / Bridge A'));assert.ok(main.innerHTML.includes('Den / Bridge B'));assert.ok(main.innerHTML.includes('data-cc-range="batch"'));}
}
ctx.page='connections';ctx.links={};assert.equal(ctx.window.commandRender(),true);assert.ok(main.innerHTML.includes('System interfaces'));
ctx.document.documentElement.dataset.theme='modern';assert.equal(ctx.window.commandRender(),false);
console.log('Command Center render smoke tests passed');
