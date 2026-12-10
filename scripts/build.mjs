import fs from 'node:fs';
import {dirname} from 'node:path';
import {collect} from './collect.mjs';
import {spotlight,hub,detail,json,hubLinks,origin,listing,steamKeys,epicCalendar,collection,ratingHtml} from './templates.mjs';

const now=Date.now();
const read=f=>fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');
const out=(f,text)=>{fs.mkdirSync(dirname(f),{recursive:true});if(!fs.existsSync(f)||read(f)!==text)fs.writeFileSync(f,text)};
const source=read('index.html');
const analytics=source.match(/<!-- Google tag \(gtag.js\) -->[\s\S]*?<\/script>\s*<script>[\s\S]*?<\/script>/)?.[0];
if(!analytics?.includes('telegram_click'))throw Error('Google tag missing');
const symbols=source.match(/<svg[^>]+class="symbols"[\s\S]*?<\/svg>/)?.[0];
if(!symbols)throw Error('Brand symbols missing');
const old=JSON.parse(read('catalog.json'));
const data=process.argv.includes('--refresh')?await collect(old,JSON.parse(read('scripts/editorial.json')),now):old;
const {games,upcoming}=data;
if(!games.length||new Set(games.map(g=>g.slug)).size!==games.length)throw Error('Empty or duplicate catalog');
for(const g of games)if(!/^[a-z0-9-]+$/.test(g.slug)||!g.title||!g.url.startsWith('https://'))throw Error('Invalid game');
const stamp=spotlight(games,upcoming,now);
let root=source;
for(const [k,content] of Object.entries({collection:`<script type="application/ld+json">${json({'@context':'https://schema.org',...collection(stamp.data.games,origin,'Раздачи игр на ПК сегодня')})}</script>`,list:listing(stamp.data.games),feature:`<div class="frame zd-discover" id="today">${stamp.featured}</div>`,calendar:`<div class="frame zd-discover">${stamp.calendar}${hubLinks}</div>`,payload:`<script id="zd-data" type="application/json">${json(stamp.data)}</script><script src="discovery.js?v=ratings1"></script><script>${ratingHtml.toString()}</script>`})){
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
  const rendered=(path?html.replace('</head>',()=>analytics+'\n</head>'):html).replace(/[ \t]+$/gm,'');
  const previous=lastmod.get(origin+path);
  const modified=previous&&fs.existsSync(file)&&read(file)===rendered?previous:new Date(now).toISOString().slice(0,10);
  out(file,rendered);
  sitemap.push(`  <url><loc>${origin+path}</loc><lastmod>${modified}</lastmod></url>`);
}
out('catalog.json',JSON.stringify(data,null,2)+'\n');
out('sitemap.txt',[...pages.keys()].map(path=>origin+path).join('\n')+'\n');
out('sitemap.xml',sitemap.join('\n')+'\n</urlset>\n');
console.log(`${pages.size} pages, ${games.filter(g=>!g.expired).length} active games, ${games.filter(g=>g.video).length} trailers, ${upcoming.length} announcements`);
