import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import worker from './worker.mjs';
import {storefronts} from '../scripts/storefronts.mjs';
import {publicText,publishedSource} from '../scripts/public-site.mjs';
const root='https://zerodrop.download/',old='https://muertosa.github.io/free-games/';
const map=readFileSync('sitemap.xml','utf8');
const paths=[...map.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>new URL(m[1]).pathname.replace(/^\/(free-games\/)?/,''));
let calls=[];
global.fetch=async (url,opts)=>{
  calls.push(String(url));
  assert.equal(opts.redirect,'manual');assert(!opts.headers);
  if(String(url)==='https://zerodrop-admin.losemuertos1.workers.dev/rules')return Response.json({revision:1,rules:[]});
  assert(String(url).startsWith(old));
  const file=url.pathname.slice('/free-games/'.length);
  try{return new Response(readFileSync(file+(file===''||file.endsWith('/')?'index.html':'')))}catch{return new Response(null,{status:404})}
};
const hits=[];
let block='';
const limiter=group=>({limit:async({key})=>{hits.push({group,key});return {success:group!==block}}});
const env={READ_LIMIT:limiter('read'),ASSET_LIMIT:limiter('asset')};
const get=(path='',init)=>worker.fetch(new Request(new URL(path,root),init),env);
for(const path of paths){
  const res=await get(path);assert.equal(res.status,200,path);
  const text=await res.text();assert(text.includes('rel="canonical" href="'+root+path+'"'),path);assert(!text.includes(old));
  assert(!text.includes('"/free-games/'),path);assert.equal((text.match(/src="\/moderate\.js\?v=/g)||[]).length,1);
  assert.equal(res.headers.get('strict-transport-security'),'max-age=31536000');
  const csp=res.headers.get('content-security-policy');
  assert(csp.includes('frame-ancestors https://zerodrop-admin.losemuertos1.workers.dev'));
  assert(csp.includes("script-src-attr 'none'")&&!csp.match(/script-src [^;]*'unsafe-/));
  assert(!/\son(?:click|error|load)=["']/i.test(text),path);
  if(!path){
    const nonce=csp.match(/'nonce-([^']+)'/)?.[1];
    assert(nonce&&nonce.length>=22);
    assert.equal(text.split('<script nonce="'+nonce+'">').length-1,2);
    assert(!text.includes('<script>'));
    const expected=publicText(readFileSync('index.html','utf8'));
    assert.equal(publishedSource(text,csp),expected);
    assert.notEqual(publishedSource(text.replace('function savedGame','function altered'),csp),expected);
    assert.notEqual(publishedSource(text,csp.replace(nonce,'invalid')),expected);
    assert.notEqual(publishedSource(text.replace('nonce=','bad='),csp),expected);
    assert(!(await get()).headers.get('content-security-policy').includes(nonce));
  }
  for(const [,address] of text.matchAll(/(?:src|href)="(\/[^"]{1,140})"/g)){
    assert(!address.startsWith('//'),address);assert.equal((await get(address)).status,200,address);
  }
}
const privacy=await get('privacy/');assert.equal(privacy.status,200);
const legal=await privacy.text();
assert(legal.includes('href="'+root+'privacy/"')&&legal.includes('data-privacy-page')&&!legal.includes('/free-games/'));
assert.equal((await get('privacy')).headers.get('location'),root+'privacy/');
for(const path of ['robots.txt','sitemap.xml','sitemap.txt','site.webmanifest','discovery.js','moderate.js']){
  const text=await (await get(path)).text();assert(!text.includes(old)&&!text.includes('/free-games/'),path);
  if(path==='sitemap.xml')assert.equal(text.split(root).length-1,paths.length);
  if(path==='site.webmanifest')assert.equal(JSON.parse(text).start_url,'/');
  if(path==='moderate.js')assert(text.includes("fetch('/api/rules',"));
}
const feed='https://zerodrop-admin.losemuertos1.workers.dev/rules';
calls=[];
assert.equal((await (await get('api/rules')).json()).revision,1);
assert.equal((await (await get('api/rules',{headers:{Cookie:'test=1'}})).json()).revision,1);
assert.deepEqual(calls,[feed]);
const normalClock=Date.now;
try{
  Date.now=()=>normalClock()+6000;
  const refresh=await get('api/rules');
  assert.match(refresh.headers.get('cache-control'),/no-store/);
  assert.deepEqual(calls,[feed,feed]);
}finally{Date.now=normalClock}
for(const url of ['http://www.zerodrop.download/free-games/steam/?q=a','http://zerodrop.download/steam/index.html?q=a','/steam?q=a']){
  const r=await get(url);assert.equal(r.status,301);assert.equal(r.headers.get('location'),root+'steam/?q=a');
}
calls=[];await get('?q=query&secret=123',{headers:{Cookie:'test=1',Authorization:'do-not-pass'}});assert.deepEqual(calls,[old]);
for(const url of ['//example.org/','/admin/','/api/change','/1/','/scripts/check.mjs','/free-games//example.org','/%2Fbad','/games/unknown/'])assert.equal((await get(url)).status,404,url);
assert.equal((await get('',{method:'POST'})).status,405);
calls=[];hits.length=0;
for(const path of ['.git/config','ghost.css','googleabc.html','art/unpublished.png','games/'+'a'.repeat(193)+'/']){
  assert.equal((await get(path)).status,404,path);
}
assert.equal(calls.length,0);assert.equal(hits.length,0);
block='read';
for(const p of ['','games/','api/rules']){
  const res=await get(p,{headers:{'CF-Connecting-IP':'2001:db8:0:0::a','X-Forwarded-For':'192.0.2.4'}});
  assert.equal(res.status,429);assert.equal(res.headers.get('retry-after'),'60');
  assert.match(res.headers.get('cache-control'),/no-store/);
}
block='asset';assert.equal((await get('metrics.js')).status,429);
assert.equal(calls.length,0);
assert.deepEqual(hits.map(x=>x.key),['page:2001:db8:0:0','page:2001:db8:0:0','rules:2001:db8:0:0','asset:unknown']);
block='';
for(const path of ['library.js?v=2','metrics.js?v=3','giveaways-sw.js','art/flags.svg','art/dragon-small.webp','vendor/hls.min.js']){
  assert.equal((await get(path)).status,200,path);
}
assert(calls.includes(old+'library.js?v=2'));
calls=[];await get('?v=foobar&zd-check=1-1000000000000');await get('metrics.js?v=totally-random');
assert.deepEqual(calls,[old,old+'metrics.js']);
const savedNow=Date.now,now=savedNow();
try{
  Date.now=()=>now;calls=[];
  await get('?zd-check=1-'+now);await get('?zd-check=2-'+(now-1));
  assert.equal(calls.length,2);assert.equal(calls[0],calls[1]);
}finally{Date.now=savedNow}
const cacheStore=new Map(),pending=[];
const stores={epic:{data:{Catalog:{searchStore:{elements:[]}}}},steam:{specials:{items:[]}},gog:{products:[]}};
const fetchPages=global.fetch;
globalThis.caches={default:{
  match:async key=>cacheStore.get(key)?.clone(),
  put:async(key,response)=>cacheStore.set(key,response)
}};
try{
  for(const [name,data] of Object.entries(stores)){
    let requests=0;
    global.fetch=async(url,options)=>{
      requests++;assert.equal(url,storefronts[name]);assert.equal(options.redirect,'manual');assert(!options.headers);
      return Response.json(data);
    };
    const path=root+'api/giveaways/'+name;
    const init={headers:{Cookie:'private',Authorization:'private'}};
    const res=await worker.fetch(new Request(path+'?utm_source=test',init),env,{waitUntil:p=>pending.push(p)});
    assert.equal(res.status,200);assert.deepEqual(await res.json(),data);
    assert.equal(res.headers.get('x-content-type-options'),'nosniff');await Promise.all(pending);
    const head=await get(path,{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');
    assert.equal(requests,1);assert.equal(cacheStore.size,Object.keys(stores).indexOf(name)+1);
  }
  cacheStore.clear();global.fetch=async()=>Response.json({error:'upstream'});
  const invalid=await get('api/giveaways/gog');assert.equal(invalid.status,503);assert.match(invalid.headers.get('cache-control'),/no-store/);
  assert.equal((await get('api/giveaways/other')).status,404);
  assert.equal((await get('api/giveaways/epic',{method:'POST'})).status,405);
  block='read';assert.equal((await get('api/giveaways/epic')).status,429);
}finally{block='';global.fetch=fetchPages;delete globalThis.caches}
const originalFetch=global.fetch;
try{global.fetch=async()=>{throw Error('upstream unavailable')};assert.equal((await get()).status,503)}
finally{global.fetch=originalFetch}
console.log('OK: early rejection, rate limits, IPv6 groups, upstream isolation, cache and outage handling');
console.log('OK: '+paths.length+' pages, internal links, metadata, assets, redirects, rules, request isolation');
