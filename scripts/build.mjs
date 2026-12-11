import fs from 'node:fs';
import {withMove} from './public-site.mjs';
import {dirname} from 'node:path';
import {collect} from './collect.mjs';
import {countries,updateRegions} from './regions.mjs';
import '../visibility.js';
const {origin:moderator,validate,testFor}=globalThis.ZDVisibility;
import {spotlight,hub,detail,json,hubLinks,origin,listing,steamKeys,epicCalendar,collection,ratingHtml} from './templates.mjs';

const now=Date.now();
const read=f=>fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');
const out=(f,text)=>{fs.mkdirSync(dirname(f),{recursive:true});if(!fs.existsSync(f)||read(f)!==text)fs.writeFileSync(f,text)};
const source=read('index.html');
const analytics=source.match(/<!-- Google tag \(gtag.js\) -->[\s\S]*?<\/script>\s*<script>[\s\S]*?<\/script>/)?.[0];
if(!analytics?.includes('telegram_click'))throw Error('Google tag missing');
const pixel=source.match(/<script defer src="\/free-games\/metrics\.js\?v=[\w.-]+" data-pixel="\d+"><\/script>/)?.[0];
if(!pixel)throw Error('Meta Pixel tag missing');
const symbols=source.match(/<svg[^>]+class="symbols"[\s\S]*?<\/svg>/)?.[0];
if(!symbols)throw Error('Brand symbols missing');
const old=JSON.parse(read('catalog.json'));
const refresh=process.argv.includes('--refresh');
const data=refresh?await collect(old,JSON.parse(read('scripts/editorial.json')),now):old;
// Keep the source records for restores. Only public pages and notifications are filtered.
let moderation=validate(old.moderation||{revision:0,rules:[]});
if(refresh||process.argv.includes('--sync-visibility')){
  try{
    const r=await fetch(moderator+'/rules',{signal:AbortSignal.timeout(8000),redirect:'error'});
    if(!r.ok)throw Error('HTTP '+r.status);
    const latest=validate(await r.json());
    if(latest.revision>=moderation.revision)moderation=latest;
  }catch(e){console.warn('Keeping last known visibility rules:',e.message)}
}
if(moderation.revision)data.moderation=moderation;
const blocked=testFor(moderation.rules);
const games=data.games.filter(g=>!blocked(g)),upcoming=data.upcoming.filter(g=>!blocked(g));
if(!data.games.length||new Set(data.games.map(g=>g.slug)).size!==data.games.length)throw Error('Empty or duplicate catalog');
for(const g of data.games)if(!/^[a-z0-9-]+$/.test(g.slug)||!g.title||!g.url.startsWith('https://'))throw Error('Invalid game');
if(refresh||process.argv.includes('--regions'))await updateRegions(games,now);
const controls='<script defer src="/free-games/regions.js?v=1" data-countries="'+countries.join(' ')+'"></script><script id="zd-visibility" type="application/json">'+json(moderation)+'</script><script src="/free-games/visibility.js?v=1"></script><script src="/free-games/moderate.js?v=1"></script>';
const stamp=spotlight(games,upcoming,now);
let root=source;
for(const [k,content] of Object.entries({collection:`<script type="application/ld+json">${json({'@context':'https://schema.org',...collection(stamp.data.games,origin,'Раздачи игр на ПК сегодня')})}</script>`,list:listing(stamp.data.games),feature:`<div class="frame zd-discover" id="today">${stamp.featured}</div>`,calendar:`<div class="frame zd-discover">${stamp.calendar}${hubLinks}</div>`,payload:`<script id="zd-data" type="application/json">${json(stamp.data)}</script><script src="discovery.js?v=regions1"></script><script>${ratingHtml.toString()}</script>`})){
  const block=new RegExp('<!--zd:'+k+'-->[\\s\\S]*?<!--/zd:'+k+'-->');
  if(!block.test(root))throw Error('Missing slot '+k);
  root=root.replace(block,()=>`<!--zd:${k}-->\n${content}\n<!--/zd:${k}-->`);
}
const pages=new Map([['',root],['steam/',hub('Steam',games,symbols)],['epic-games/',hub('Epic Games',games,symbols,upcoming)],['games/',hub('',games,symbols)]]);
pages.set('steam/keys/',steamKeys(games,symbols));
pages.set('epic-games/calendar/',epicCalendar(games,upcoming,symbols));
for(const g of games)pages.set('games/'+g.slug+'/',detail(g,symbols,games));
const lastmod=new Map(Array.from((fs.existsSync('sitemap.xml')?read('sitemap.xml'):'').matchAll(/<loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g),m=>[m[1],m[2]]));
const sitemap=['<?xml version="1.0" encoding="UTF-8"?>','<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'];
for(const [path,html] of pages){
  if(!html.includes(`rel="canonical" href="${origin+path}"`))throw Error('Bad canonical for '+path);
  const file=path+'index.html';
  const rendered=withMove(path?html.replace('</head>',()=>analytics+'\n'+pixel+'\n</head>'):html,path)
    .replace(/<script src="(?:\/free-games\/)?discovery\.js\?v=/,tag=>controls+tag).replace(/[ \t]+$/gm,'');
  const previous=lastmod.get(origin+path);
  const modified=previous&&fs.existsSync(file)&&read(file)===rendered?previous:new Date(now).toISOString().slice(0,10);
  out(file,rendered);
  sitemap.push(`  <url><loc>${origin+path}</loc><lastmod>${modified}</lastmod></url>`);
}
// Replace any previous public copy, including the direct URL, without deleting source records.
for(const g of data.games.filter(blocked))out('games/'+g.slug+'/index.html',
  '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="robots" content="noindex,follow"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="0;url=/free-games/#games"><title>Раздачи Zero Drop</title></head><body><a href="/free-games/#games">К раздачам</a></body></html>\n');
out('catalog.json',JSON.stringify(data,null,2)+'\n');
out('sitemap.txt',[...pages.keys()].map(path=>origin+path).join('\n')+'\n');
out('sitemap.xml',sitemap.join('\n')+'\n</urlset>\n');
console.log(`${pages.size} pages, ${games.filter(g=>!g.expired).length} active games, ${games.filter(g=>g.video).length} trailers, ${upcoming.length} announcements`);
