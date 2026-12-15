// Public HTTP checks only. Index coverage and ranking require Search Console.
import {appendFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {origin} from './public-site.mjs';

const issues=[],seen=new Set(),titles=new Map(),descriptions=new Map(),edges=new Map();
async function read(path){
  const url=new URL(path,origin);
  if(!url.href.startsWith(origin))throw Error('Unexpected origin');
  for(let attempt=0;attempt<3;attempt++){
    await delay(550);
    try{
      const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw Error('HTTP '+response.status);
      if(/noindex|\bnone\b/i.test(response.headers.get('x-robots-tag')||''))issues.push(path+' X-Robots-Tag');
      return await response.text();
    }catch(error){
      if(attempt===2)throw error;
      await delay(error.message==='HTTP 429'?61000:2500);
    }
  }
}
const robots=await read('robots.txt');
if(!robots.includes('Sitemap: '+origin+'sitemap.xml')||!/^User-agent:\s*\*\s*Allow:\s*\/$/im.test(robots)||/^Disallow:\s*\//im.test(robots))issues.push('Review robots.txt');
const xml=await read('sitemap.xml');
const urls=Array.from(xml.matchAll(/<loc>(.*?)<\/loc>/g),m=>m[1]);
if(!urls.length||urls.some(url=>!url.startsWith(origin)||!/^([a-z0-9-]+\/)*$/.test(url.slice(origin.length))))throw Error('Invalid sitemap');
const paths=new Set(urls.map(url=>new URL(url).pathname));
if(paths.size!==urls.length)issues.push('Duplicate URLs');
const txt=new Set((await read('sitemap.txt')).trim().split(/\s+/));
if(txt.size!==paths.size||urls.some(url=>!txt.has(url)))issues.push('XML and text sitemaps differ');
for(const path of ['/','/steam/','/steam/keys/','/epic-games/','/epic-games/calendar/','/games/','/games/telegram/','/news/']){
  if(!paths.has(path))issues.push(path+' missing from sitemap');
}
const stories=[...paths].filter(p=>p.startsWith('/news/')&&p!=='/news/');
if(!stories.length)issues.push('No article URLs');
for(const path of paths){
  try{
    const html=await read(path);
    const head=html.split('</head>')[0];
    if(!head.includes('rel="canonical" href="'+new URL(path,origin).href+'"'))issues.push(path+' canonical');
    if(/<meta[^>]+(?:robots|googlebot)[^>]+(?:noindex|\bnone\b)/i.test(head))issues.push(path+' noindex');
    if((html.match(/<h1(?:\s|>)/gi)||[]).length!==1)issues.push(path+' H1');
    for(const [label,value,index] of [
      ['title',head.match(/<title>([^<]+)<\/title>/i)?.[1],titles],
      ['description',head.match(/name="description" content="([^"]+)"/i)?.[1],descriptions]
    ]){
      if(!value?.trim())issues.push(path+' missing '+label);
      else if(index.has(value))issues.push(path+' same '+label+' as '+index.get(value));
      else index.set(value,path);
    }
    const schemas=[...head.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1]));
    if(stories.includes(path)&&!schemas.some(s=>s['@type']==='NewsArticle'))issues.push(path+' NewsArticle');
    const page=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
    const links=new Set();
    for(const [,href] of page.matchAll(/<a\b[^>]*?\bhref="([^"]+)"/gi)){
      const target=new URL(href,new URL(path,origin));
      if(target.href.startsWith(origin))links.add(target.pathname);
    }
    edges.set(path,links);
  }catch(e){issues.push(path+' '+e.message)}
}
const queue=['/'];
for(const p of queue){
  if(seen.has(p))continue;
  seen.add(p);
  for(const next of edges.get(p)||[])if(paths.has(next)&&!seen.has(next))queue.push(next);
}
for(const p of paths)if(!seen.has(p))issues.push(p+' unreachable from homepage');
for(const p of stories)if(!edges.get('/news/')?.has(p))issues.push(p+' missing from news');
if(stories.length&&![...edges.get('/')||[]].some(p=>stories.includes(p)))issues.push('Missing article links on homepage');
const summary=['## Zero Drop · техническая проверка SEO',new Date().toISOString(),
  'Адресов в карте — '+paths.size+', из них новостей — '+stories.length+'. Прочитано страниц — '+edges.size+'.',
  'Проверены HTTP, robots, карты сайта, canonical, заголовки, описания, ссылки и разметка новостей.',
  'Фактические позиции и индекс Google проверяются отдельно в Search Console.',
  'Замечаний — '+issues.length,...issues.map(x=>'- '+x)].join('\n\n');
console.log(summary);
if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary+'\n');
if(issues.length)process.exitCode=1;
