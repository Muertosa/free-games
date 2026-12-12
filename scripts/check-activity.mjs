import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const script=fs.readFileSync(new URL('../metrics.js',import.meta.url),'utf8');
function page({consent=true,bot=false,policy=false}={}){
 const listeners={},timeouts=new Map();
 let time=0,focus=true;
 const on=(k,f)=>(listeners[k]??=[]).push(f);
 const fire=(name,options={})=>{for(const fn of listeners[name]||[])fn({isTrusted:true,...options})};
 const advance=ms=>{time+=ms;for(const [f,due] of timeouts)if(time>=due){timeouts.delete(f);f()}};
 const el={dataset:{},addEventListener:on,querySelector:()=>el,elements:{analytics:{},marketing:{}},classList:{toggle(){}},hasAttribute:()=>policy};
 const doc={currentScript:{dataset:{analytics:'G-TEST'}},body:el,getElementById:()=>el,querySelectorAll:()=>[],addEventListener:on,head:{append(){}},createElement:()=>({}),hasFocus:()=>focus,cookie:''};
 const app={document:doc,performance:{now:()=>time},navigator:{webdriver:bot},location:{origin:'https://zerodrop.download',pathname:'/',reload(){}},localStorage:{getItem:()=>JSON.stringify({time:Date.now(),analytics:consent,marketing:false})},addEventListener:on,setTimeout(f,d){timeouts.set(f,time+d);return f},clearTimeout:f=>timeouts.delete(f)};
 app.self=app.top=app.window=app;
 vm.runInNewContext(script,app);
 return {advance,fire,blur(){focus=false;fire('blur')},revoke(){consent=false;fire('storage',{key:'zd.consent.v2'})},count:()=>app.dataLayer?.filter(a=>a[0]==='event'&&a[1]==='zd_activity').length||0};
}
const p=page();p.advance(9999);assert.equal(p.count(),0);p.advance(1);assert.equal(p.count(),1);
p.fire('wheel');p.fire('scroll');assert.equal(p.count(),1);
for(const options of [{consent:false},{bot:true},{policy:true},{blur:true},{revoke:true}]){
 const b=page(options);if(options.blur)b.blur();if(options.revoke)b.revoke();b.advance(12000);b.fire('wheel');b.fire('scroll');assert.equal(b.count(),0);
}
const s=page();s.fire('scroll');assert.equal(s.count(),0);s.fire('wheel');s.fire('scroll');assert.equal(s.count(),1);
for(const target of [{origin:'https://zerodrop.download',pathname:'/games/example/'},{hostname:'t.me',hasAttribute:()=>true},{origin:'https://example.com',matches:()=>true}]){
 const a=page(),link={protocol:'https:',matches:()=>false,closest:()=>null,...target};
 a.fire('click',{target:{closest:()=>link}});assert.equal(a.count(),1);
}
const vid=page();vid.fire('playing',{target:{matches:()=>true}});assert.equal(vid.count(),1);
console.log('Activity OK');
