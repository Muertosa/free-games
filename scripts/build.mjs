import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {withMove} from './public-site.mjs';
import {dirname} from 'node:path';
import {fillDescriptions} from './descriptions.mjs';
import {syncTransitions,expireTransitions} from './transitions.mjs';
import {collect,enrichCatalog} from './collect.mjs';
import {countries,updateRegions} from './regions.mjs';
import '../visibility.js';
const {origin:moderator,validate,testFor}=globalThis.ZDVisibility;
import {hasOfferWindow,telegramPage,latestNews,spotlight,hub,detail,json,hubLinks,origin,listing,steamKeys,epicCalendar,collection,ratingHtml} from './templates.mjs';

const now=Date.now();
const read=f=>fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');
const out=(f,text)=>{fs.mkdirSync(dirname(f),{recursive:true});if(!fs.existsSync(f)||read(f)!==text)fs.writeFileSync(f,text)};
const source=read('index.html');
const consent=source.match(/<link rel="stylesheet" href="\/free-games\/privacy\.css\?v=[\w.-]+">\s*<script defer src="\/free-games\/metrics\.js\?v=[\w.-]+" data-pixel="\d+" data-analytics="G-[A-Z0-9]+"><\/script>/)?.[0];
const footer=source.match(/<!--zd:footer-->[\s\S]*?<!--\/zd:footer-->/)?.[0];
if(!consent||!footer)throw Error('Missing consent controls or footer');
const accountHeader=source.match(/<!--zd:account-header-->[\s\S]*?<!--\/zd:account-header-->/)?.[0];
const accountScript=source.match(/<script src="\/free-games\/library\.js\?v=[\w.-]+"><\/script>/)?.[0];
if(!accountHeader||!accountScript)throw Error('Missing account controls');
const sharedPart=part=>part.replace(/<!--zd:home-only-->[\s\S]*?<!--\/zd:home-only-->\n?/g,'');
const shared=html=>html.replace('<!--zd:account-slot-->',()=>sharedPart(accountHeader))
  .replace('<meta charset="UTF-8">',tag=>html.includes('<!--zd:account-slot-->')?tag+'\n'+accountScript:tag)
  .replace('</head>',()=>consent+'\n</head>').replace('</main>',()=>'</main>\n'+sharedPart(footer));
const symbols=source.match(/<svg[^>]+class="symbols"[\s\S]*?<\/svg>/)?.[0];
if(!symbols)throw Error('Brand symbols missing');
const old=JSON.parse(read('catalog.json'));
// This file is tracked by the hourly job alongside the generated game pages.
// Keep these records out of the public feed, including push and moderation restores.
const pendingPath='games/_undated.json';
if(fs.existsSync(pendingPath))old.games.push(...JSON.parse(read(pendingPath)));
const refresh=process.argv.includes('--refresh');
const data=refresh?await collect(old,JSON.parse(read('scripts/editorial.json')),now):old;
if(refresh||process.argv.includes('--transitions')){
  const added=await syncTransitions(data,old,JSON.parse(read('deals.json')),now);
  if(added.length)await enrichCatalog(added,now);
}
expireTransitions(data.games,now);
if(refresh)fillDescriptions(data.games);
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
const upcoming=data.upcoming.filter(g=>!blocked(g));
if(!data.games.length||new Set(data.games.map(g=>g.slug)).size!==data.games.length)throw Error('Empty or duplicate catalog');
for(const g of data.games)if(!/^[a-z0-9-]+$/.test(g.slug)||!g.title||!g.url.startsWith('https://'))throw Error('Invalid game');
if(refresh||process.argv.includes('--regions'))await updateRegions(data.games.filter(g=>!blocked(g)),now);
for(const g of data.games)delete g.longRunning;
const undated=data.games.filter(g=>!hasOfferWindow(g));
data.games=data.games.filter(hasOfferWindow);
const games=data.games.filter(g=>!blocked(g));
const controls='<script defer src="/free-games/regions.js?v=controls6" data-countries="'+countries.join(' ')+'"></script><script id="zd-visibility" type="application/json">'+json(moderation)+'</script><script src="/free-games/visibility.js?v=1"></script><script src="/free-games/moderate.js?v=4"></script>';
const stamp=spotlight(games,upcoming,now);
let root=source;
// Only link to published articles. Catalog refreshes must work during a news outage.
if(refresh||process.argv.includes('--headlines')){
  try{
    const response=await fetch(origin+'news/',{redirect:'error',signal:AbortSignal.timeout(9000)});
    if(!response.ok)throw Error('HTTP '+response.status);
    const headlines=latestNews(await response.text());
    root=root.replace(/<!--zd:headlines-->[\s\S]*?<!--\/zd:headlines-->/,()=>'<!--zd:headlines-->'+headlines+'<!--/zd:headlines-->');
  }catch(e){console.warn('Keeping previous headlines:',e.message)}
}
for(const [k,content] of Object.entries({collection:`<script type="application/ld+json">${json({'@context':'https://schema.org',...collection(stamp.data.games,origin,'Раздачи игр на ПК сегодня')})}</script>`,list:listing(stamp.data.games),feature:`<div class="frame zd-discover" id="today">${stamp.featured}</div>`,calendar:`<div class="frame zd-discover">${stamp.calendar}${hubLinks}</div>`,payload:`<script id="zd-data" type="application/json">${json(stamp.data)}</script><script src="discovery.js?v=dealmedia1"></script><script data-zd-code>${ratingHtml.toString()}</script>`})){
  const block=new RegExp('<!--zd:'+k+'-->[\\s\\S]*?<!--/zd:'+k+'-->');
  if(!block.test(root))throw Error('Missing slot '+k);
  root=root.replace(block,()=>`<!--zd:${k}-->\n${content}\n<!--/zd:${k}-->`);
}
const pages=new Map([['',root],['steam/',hub('Steam',games,symbols,[],now)],['epic-games/',hub('Epic Games',games,symbols,upcoming,now)],['games/',hub('',games,symbols,[],now)]]);
if(data.games.some(g=>g.slug==='telegram'))throw Error('Reserved channel path');
pages.set('games/telegram/',telegramPage(symbols));
pages.set('steam/keys/',steamKeys(games,symbols));
pages.set('epic-games/calendar/',epicCalendar(games,upcoming,symbols));
for(const g of games)pages.set('games/'+g.slug+'/',detail(g,symbols,games));
const lastmod=new Map(Array.from((fs.existsSync('sitemap.xml')?read('sitemap.xml'):'').matchAll(/<loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g),m=>[m[1],m[2]]));
const revisions={};
const sitemap=['<?xml version="1.0" encoding="UTF-8"?>','<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'];
for(const [path,html] of pages){
  if(!html.includes(`rel="canonical" href="${origin+path}"`))throw Error('Bad canonical for '+path);
  const file=path+'index.html';
  let rendered=withMove(path?shared(html):html,path)
    .replace(/<script src="(?:\/free-games\/)?discovery\.js\?v=/,tag=>(path?controls:controls.replace('regions.js?v=controls6','regions.js?v=controls7'))+tag).replace(/[ \t]+$/gm,'');
  if(!path||['games/','steam/','steam/keys/','epic-games/','epic-games/calendar/'].includes(path)){
    // The homepage is also the build template. Replace its previous marker before hashing.
    rendered=rendered.replace(/<meta name="zd-publication"[^>]+><script defer src="[^"]*catalog-live\.js[^"]*"><\/script>\n?/,'');
    const revision=createHash('sha256').update(rendered).digest('hex').slice(0,20);
    revisions['/'+path]=revision;
    const marker='<meta name="zd-publication" content="'+revision+'" data-page="/'+path+'"><script defer src="/free-games/catalog-live.js?v=1"></script>';
    rendered=rendered.replace('</head>',()=>marker+'\n</head>');
  }
  const previous=lastmod.get(origin+path);
  const modified=previous&&fs.existsSync(file)&&read(file)===rendered?previous:new Date(now).toISOString().slice(0,10);
  out(file,rendered);
  sitemap.push(`  <url><loc>${origin+path}</loc><lastmod>${modified}</lastmod></url>`);
}
// The legal page is always readable and never loads optional services.
const legal=shared(`<!doctype html>
<html lang="ru"><head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Политика конфиденциальности и cookie | Zero Drop</title>
<meta name="description" content="Как Zero Drop хранит список игр, какие данные нужны для показа раздач и как настроить аналитику и рекламные cookie.">
<link rel="canonical" href="${origin}privacy/">
<meta name="robots" content="noindex,follow">
<meta name="theme-color" content="#060c17">
<link rel="icon" href="/free-games/favicon.svg?v=zd2" type="image/svg+xml">
<link rel="stylesheet" href="/free-games/freegamer.css?v=controls3">
<link rel="stylesheet" href="/free-games/discovery.css?v=regions1">
</head>
<body class="zd-inside" data-privacy-page>
${symbols}
<header class="frame top">
  <a class="brand" href="/free-games/"><svg aria-hidden="true"><use href="#logo"/></svg>Zero Drop</a>
  <nav><a href="/free-games/#games">Раздачи</a><a href="/free-games/#calendar">Календарь</a></nav>
  <a class="telegram" href="https://t.me/+eai5H1pXvK44YmJi" data-channel-link target="_blank" rel="noopener noreferrer"><i class="tg-plane" aria-hidden="true"></i>Telegram</a>
</header>
${read('scripts/privacy.html').trim()}
</body></html>
`);
out('privacy/index.html',withMove(legal,'privacy/'));
// Replace any previous public copy, including the direct URL, without deleting source records.
for(const g of [...undated,...data.games.filter(blocked)])out('games/'+g.slug+'/index.html',
  '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="robots" content="noindex,follow"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="0;url=/free-games/#games"><title>Раздачи Zero Drop</title></head><body><a href="/free-games/#games">К раздачам</a></body></html>\n');
out('catalog-revisions.json',JSON.stringify(revisions)+'\n');
out(pendingPath,JSON.stringify(undated,null,2)+'\n');
out('catalog.json',JSON.stringify(data,null,2)+'\n');
out('sitemap.txt',[...pages.keys()].map(path=>origin+path).join('\n')+'\n');
out('sitemap.xml',sitemap.join('\n')+'\n</urlset>\n');
console.log(`${pages.size} pages, ${games.filter(g=>!g.expired).length} active games, ${games.filter(g=>g.video).length} trailers, ${upcoming.length} announcements`);
