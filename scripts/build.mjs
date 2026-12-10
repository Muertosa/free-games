import fs from 'node:fs';
import {dirname} from 'node:path';
import {collect} from './collect.mjs';
import {spotlight,hub,detail,json,modal,hubLinks,origin} from './templates.mjs';

const now=Date.now();
const read=f=>fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');
const out=(f,text)=>{fs.mkdirSync(dirname(f),{recursive:true});if(!fs.existsSync(f)||read(f)!==text)fs.writeFileSync(f,text)};
const source=read('index.html');
const symbols=source.match(/<svg[^>]+class="symbols"[\s\S]*?<\/svg>/)?.[0];
if(!symbols)throw Error('Brand symbols missing');
const old=JSON.parse(read('catalog.json'));
const data=process.argv.includes('--refresh')?await collect(old,JSON.parse(read('scripts/editorial.json')),now):old;
const {games,upcoming}=data;
if(!games.length||new Set(games.map(g=>g.slug)).size!==games.length)throw Error('Empty or duplicate catalog');
for(const g of games)if(!/^[a-z0-9-]+$/.test(g.slug)||!g.title||!g.url.startsWith('https://'))throw Error('Invalid game');
const stamp=spotlight(games,upcoming,now);
let root=source;
for(const [k,content] of Object.entries({feature:`<div class="frame zd-discover" id="today">${stamp.featured}</div>`,calendar:`<div class="frame zd-discover">${stamp.calendar}${hubLinks}</div>`,payload:`${modal}<script id="zd-data" type="application/json">${json(stamp.data)}</script><script src="discovery.js"></script>`})){
  const block=new RegExp('<!--zd:'+k+'-->[\\s\\S]*?<!--/zd:'+k+'-->');
  if(!block.test(root))throw Error('Missing slot '+k);
  root=root.replace(block,()=>`<!--zd:${k}-->\n${content}\n<!--/zd:${k}-->`);
}
const pages=new Map([['',root],['steam/',hub('Steam',games,symbols)],['epic-games/',hub('Epic Games',games,symbols)],['games/',hub('',games,symbols)]]);
for(const g of games)pages.set('games/'+g.slug+'/',detail(g,symbols));
const sitemap=['<?xml version="1.0" encoding="UTF-8"?>','<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'];
for(const [path,html] of pages){
  if(!html.includes(`rel="canonical" href="${origin+path}"`))throw Error('Bad canonical for '+path);
  out(path+'index.html',html.replace(/[ \t]+$/gm,''));
  sitemap.push(`  <url><loc>${origin+path}</loc></url>`);
}
out('catalog.json',JSON.stringify(data,null,2)+'\n');
out('sitemap.xml',sitemap.join('\n')+'\n</urlset>\n');
console.log(`${pages.size} pages, ${games.filter(g=>!g.expired).length} active games, ${games.filter(g=>g.video).length} trailers, ${upcoming.length} announcements`);
