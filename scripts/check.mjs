import fs from 'node:fs';
import assert from 'node:assert/strict';
import {origin,detail,steamKeys,epicCalendar} from './templates.mjs';
import {collect} from './collect.mjs';

const read=path=>fs.readFileSync(path,'utf8');
const {games,upcoming}=JSON.parse(read('catalog.json'));
const paths=['','games/','steam/','epic-games/','steam/keys/','epic-games/calendar/',...games.map(g=>'games/'+g.slug+'/')];
const actual=Array.from(read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g),m=>m[1]).sort();
assert.deepEqual(actual,paths.map(p=>origin+p).sort());
assert.equal((read('sitemap.xml').match(/<lastmod>\d{4}-\d\d-\d\d<\/lastmod>/g)||[]).length,paths.length);
const titles=new Set();
for(const p of paths){
  const html=read(p+'index.html');
  assert.equal((html.match(/gtag\('config', 'G-62LT5H19BP'\)/g)||[]).length,1,p);
  assert.equal((html.match(/'telegram_click'/g)||[]).length,1,p);
  assert(!/noindex/i.test(html.match(/<head>[\s\S]*?<\/head>/)[0]),p);
  const title=html.match(/<title>(.+?)<\/title>/)?.[1];
  assert(title&&!titles.has(title),'Duplicate or missing title '+p);titles.add(title);
  if(p)assert(html.includes('"@type":"BreadcrumbList"'),p);
  assert.equal((html.match(/<h1[ >]/g)||[]).length,1,p);
  assert(html.includes(`rel="canonical" href="${origin+p}"`),p);
  assert(html.includes('name="description" content="'),p);
  assert(html.includes('https://t.me/ZeroDropGames'),p);
  assert(!html.includes('data-video=')&&!html.includes('data-shot='),'Stale separate media control '+p);
  const payload=JSON.parse(html.match(/<script id="zd-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  const media=new Map([...payload.games,...(payload.media||[])].map(item=>[item.slug,item]));
  for(const [,slug] of html.matchAll(/data-gallery="([a-z0-9-]+)"/g)){
    const original=games.find(game=>game.slug===slug);
    assert(original&&media.has(slug),'Missing gallery data for '+slug);
    assert.equal(media.get(slug).video,original.video);
    assert.deepEqual(media.get(slug).shots,original.shots);
  }
  for(const name of ['favicon.svg','favicon.ico','favicon-96x96.png','apple-touch-icon.png','site.webmanifest']){
    assert(html.includes('href="/free-games/'+name+'?v=zd2"'),p+' missing '+name);
  }
  for(const m of html.matchAll(/<script[^>]*type="application\/(?:ld\+)?json"[^>]*>([\s\S]*?)<\/script>/g))JSON.parse(m[1]);
  for(const m of html.matchAll(/href="\/free-games\/([^"#?]*)/g)){
    const path=m[1];assert(fs.existsSync(!path||path.endsWith('/')?path+'index.html':path),path);
  }
}
const home=read('index.html');
const snapshot=home.split('<!--zd:list-->')[1].split('<!--/zd:list-->')[0];
const keys=read('steam/keys/index.html');
const epic=read('epic-games/calendar/index.html');
assert.equal((epic.match(/data-kind="start"/g)||[]).length,upcoming.filter(e=>e.store==='Epic Games').length);
assert(steamKeys([],'').includes('Сейчас нет подтверждённых раздач ключей'));
assert(epicCalendar([],[],'').includes('Новых анонсов пока нет'));
for(const g of games){
  assert.equal(snapshot.includes('/games/'+g.slug+'/'),!g.expired,g.slug);
  assert.equal(keys.includes('/games/'+g.slug+'/'),!!(g.store==='Steam'&&g.keys&&!g.expired),g.slug);
  const html=read(`games/${g.slug}/index.html`);
  assert(html.includes(`class="zd-shot" data-gallery="${g.slug}"`));
  if(!g.expired)assert(snapshot.includes(`data-gallery="${g.slug}"`));
  assert(!g.video||new URL(g.video).hostname.endsWith('.steamstatic.com'));
  assert.equal(html.includes('class="zd-btn grab"'),!g.expired,g.title);
  if(g.expired)assert(html.includes('Раздача завершена.'));
  assert(read('games/index.html').includes('/games/'+g.slug+'/'));
}
assert.equal((home.match(/data-kind="start"/g)||[]).length,upcoming.length);
console.log(`OK: ${paths.length} URLs with metadata and internal links, ${upcoming.length} upcoming giveaways.`);
const now=Date.parse('2026-01-07T12:00:00Z');
const day=86400000;
const fixture={id:998887,title:'Test <One> (Steam) Giveaway',status:'Active',type:'Game',platforms:'PC, Steam',worth:'$10',open_giveaway_url:'https://www.gamerpower.com/open/test',end_date:'2026-01-09 23:59:00'};
const mock=(items,discount,broken=false,revealed=false)=>async url=>{
  if(broken&&url.includes('gamerpower'))return {ok:false,status:503};
  const promo={startDate:'2026-01-11T16:00Z',endDate:'2026-01-18T16:00Z',discountSetting:{discountPercentage:discount}};
  const mystery={title:'Mystery Game',id:'test',price:{totalPrice:{originalPrice:0,discountPrice:0}},promotions:{upcomingPromotionalOffers:[{promotionalOffers:[promo]}]}};
  if(revealed)Object.assign(mystery,{title:'Revealed game',categories:[{path:'freegames/vaulted'}]});
  return {ok:true,json:async()=>url.includes('gamerpower')?items:url.includes('freeGamesPromotions')?{data:{Catalog:{searchStore:{elements:[mystery]}}}}:url.includes('catalog.gog')?{products:[]}:{items:[]}};
};
const fetchBefore=globalThis.fetch;
try{
  globalThis.fetch=mock([fixture],0);
  const first=await collect({}, {}, now);
  assert.equal(first.games.length,1);assert.equal(first.upcoming.length,1);
  const slug=first.games[0].slug;
  globalThis.fetch=mock([fixture],0,false,true);
  const reveal=await collect(structuredClone(first),{},now);
  assert.equal(reveal.upcoming[0].title,'Revealed game');
  assert.equal(reveal.upcoming[0].mystery,false);
  assert(!detail(first.games[0],'').includes('Test <One>'));
  globalThis.fetch=mock([fixture],20);
  const end=await collect(structuredClone(first),{},now+3*day);
  assert.equal(end.upcoming.length,0);
  assert.equal(end.games[0].expired,true);
  assert(!detail(end.games[0],'').includes('class="zd-btn grab"'));
  globalThis.fetch=mock([{...fixture,id:887787,end_date:'2026-01-19 23:59:00'}],20);
  const repeat=await collect(end,{},now+5*day);
  assert.equal(repeat.games[0].expired,false);assert.equal(repeat.games[0].slug,slug);
  globalThis.fetch=mock([],0,true);
  await assert.rejects(()=>collect(repeat,{},now+6*day),/No usable/);
  console.log('OK: offer → archive → repeated offer, escaped names, hidden Epic reveal, ordinary discounts excluded, outage protection.');
}finally{globalThis.fetch=fetchBefore}
