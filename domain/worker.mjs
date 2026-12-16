import {dtfURL,dtfImage,dtfVideo} from '../news-clock/dtf.mjs';
import {picks} from '../news-clock/picks.mjs';
import {block} from '../news-clock/article.mjs';
import {gameLink} from '../news-clock/game-links.mjs';
// GitHub Pages remains the auto-updating origin. Never forward browser credentials.
import {sourceOf} from './network.mjs';
import {pushApi} from './push.mjs';
import {library} from './library.mjs';
import {telegramOidc} from './oidc.mjs';
export {GameLibrary} from './library.mjs';
import {origin,source,publicText} from '../scripts/public-site.mjs';
const {hostname:host,origin:site}=new URL(origin);
const rules='https://zerodrop-admin.losemuertos1.workers.dev/rules';
const folder=/^\/(?:news|privacy|games(?:\/[a-z0-9-]{1,192})?|steam(?:\/keys)?|epic-games(?:\/calendar)?)$/;
// GitHub Pages also contains project files. Only published assets belong to this origin.
const assets=new Set([
  'news.json','news/news.js','news/news.css','alerts.js','discovery.js','giveaways-sw.js','library.js','metrics.js','moderate.js',
  'regions.js','showcase.js','visibility.js','vendor/hls.min.js',
  'discovery.css','freegamer.css','privacy.css','apple-touch-icon.png','favicon-96x96.png',
  'favicon.ico','favicon.svg','site.webmanifest','web-app-manifest-192x192.png','web-app-manifest-512x512.png',
  'robots.txt','sitemap.xml','sitemap.txt','catalog.json','deals.json','catalog-revisions.json','catalog-live.js','google69c5305430dac52a.html','d6c3f0fd6d42469f8ecda80fd779e6c2.txt',
  'art/mimic-gold.webp','art/mimic-gold-small.webp','art/day-mimic.webp','art/day-mimic-small.webp','art/day-dragon.webp','art/day-dragon-small.webp',
  'art/dragon-small.webp','art/dragon.webp','art/pad-small.webp','art/pad.webp','art/rally-small.webp','art/rally.webp',
  'art/flags-more.svg','art/flags.svg','art/share.jpg','art/telegram.png','art/telegram.svg',
  'art/golostext-cyrillic.woff2','art/golostext-latin.woff2','art/sourceserif4-cyrillic.woff2','art/sourceserif4-latin.woff2'
].map(file=>'/'+file));
const versions=new Set(['1','2','3','4','5','6','7','zd2','controls3','regions1','dragon5','push1','push2','account5']);
const security={
  'Strict-Transport-Security':'max-age=31536000',
  'Cross-Origin-Opener-Policy':'same-origin-allow-popups',
  'X-Permitted-Cross-Domain-Policies':'none',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()',
  'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'
};
function pagePolicy(nonce,news){
  return [
    "default-src 'self'", "base-uri 'none'", "object-src 'none'", "form-action 'self'",
    "frame-ancestors "+new URL(rules).origin,
    "script-src 'self' https://www.googletagmanager.com https://connect.facebook.net"+(nonce?" 'nonce-"+nonce+"'":""),
    "script-src-attr 'none'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com", "img-src 'self' https: data: blob:",
    "connect-src 'self' https:", "media-src 'self' https: blob:", "worker-src 'self' blob:",
    "frame-src https://www.facebook.com https://www.googletagmanager.com"+(news?" https://www.youtube-nocookie.com":""), "upgrade-insecure-requests"
  ].join('; ');
}
// Cross-zone requests to the public moderation feed can share a Cloudflare address.
// Cache only its public data briefly in this isolate. Never cache a session or a catalog page.
let publicRules;
const missing=()=>new Response('Страница не найдена',{status:404,headers:{...security,'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(url.pathname==='/api/library/sync'&&request.headers.get('X-ZD-Action')==='push')return pushApi(request,env);
    if(url.pathname.startsWith('/api/library/oidc/'))return telegramOidc(request,env);
    if(url.pathname.startsWith('/api/library/'))return library(request,env);
    if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{...security,Allow:'GET, HEAD'}});
    if(url.hostname!==host&&url.hostname!=='www.'+host)return missing();
    let path=url.pathname.replace(/^\/free-games(?:\/|$)/,'/').replace(/\/index\.html$/,'/');
    if(folder.test(path))path+='/';
    const page=path==='/'||path.endsWith('/')&&folder.test(path.slice(0,-1));
    const moderation=path==='/api/rules';
    const sharedFeed=path==='/catalog-revisions.json'||path==='/deals.json';
    const newsFile=path.match(/^\/news\/media\/([a-f0-9]{32}\.(?:mp4|jpg))$/)?.[1];
    if(!page&&!moderation&&!newsFile&&!assets.has(path))return missing();
    const kind=moderation?'rules':page?'page':'asset';
    const limit=page||moderation?env.READ_LIMIT:env.ASSET_LIMIT;
    if(!(await limit.limit({key:kind+':'+sourceOf(request)})).success){
      return new Response('Слишком много запросов. Повторите через минуту.',{status:429,headers:{
        ...security,'Retry-After':'60','Cache-Control':'private, no-store','Content-Type':'text/plain; charset=utf-8'}});
    }
    if(url.hostname!==host||url.protocol!=='https:'||path!==url.pathname){
      return Response.redirect(site+path+url.search,301);
    }
    if(path==='/news.json')return newsResponse(env,request.method);
    if(newsFile)return newsMedia(env,request,newsFile);
    const upstream=new URL(moderation?rules:source+path.slice(1));
    const version=path==='/giveaways-sw.js'?'push2':url.searchParams.get('v');
    if(!sharedFeed&&!moderation&&!page&&versions.has(version))upstream.searchParams.set('v',version);
    // Collapse publication probes to one upstream URL per 10 s, even when a bot rotates parameters.
    const verify=url.searchParams.get('zd-check'), now=Date.now();
    if(!sharedFeed&&!moderation&&/^\d{1,2}-\d{13}$/.test(verify)&&Math.abs(now-Number(verify.split('-')[1]))<120000){
      upstream.search='?zd-check='+Math.floor(now/10000);
    }
    let response;
    try{
      if(moderation&&publicRules?.until>now){
        response=new Response(publicRules.json);
      }else{
        response=await fetch(upstream,{redirect:'manual',signal:AbortSignal.timeout(12000),
          ...(sharedFeed?{cf:{cacheEverything:true,cacheTtlByStatus:{'200-299':30,'400-599':0}}}:{})});
        if(moderation&&response.status===200){
          const data=await response.json();
          if(!Number.isSafeInteger(data.revision)||!Array.isArray(data.rules))throw Error('Invalid moderation feed');
          const json=JSON.stringify({revision:data.revision,rules:data.rules.map(({key,ids})=>({key,ids}))});
          publicRules={until:now+5000,json};
          response=new Response(json);
        }
      }
    }catch{
      return new Response('Сайт временно недоступен',{status:503,headers:{...security,'Retry-After':'30','Cache-Control':'no-store'}});
    }
    if(response.status===404)return missing();
    if(response.status!==200)return new Response('Сайт временно недоступен',{status:502,headers:{...security,'Retry-After':'30','Cache-Control':'no-store'}});
    const headers=new Headers({...security,'Content-Type':response.headers.get('Content-Type')||'application/octet-stream',
      'Cache-Control':sharedFeed?'public, max-age=30':moderation?'no-store':page||path==='/giveaways-sw.js'||path==='/catalog.json'||path.startsWith('/sitemap.')?'public, max-age=0, must-revalidate':'public, max-age=600'});
    if(moderation||sharedFeed)headers.set('Content-Type','application/json; charset=utf-8');
    if(path==='/site.webmanifest')headers.set('Content-Type','application/manifest+json; charset=utf-8');
    if(path==='/sitemap.xml')headers.set('Content-Type','application/xml; charset=utf-8');
    // Only the two explicitly marked homepage scripts need inline execution.
    const nonce=path==='/'?btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))):'';
    if(page)headers.set('Content-Security-Policy',pagePolicy(nonce,path==='/news/'));
    if(request.method==='HEAD')return new Response(null,{headers});
    if(page||/\.(?:webmanifest|xml|txt)$/.test(path)||path==='/discovery.js'||path==='/moderate.js'){
      let body=publicText(await response.text());
      if(nonce)body=body.replaceAll('<script data-zd-code>','<script nonce="'+nonce+'">');
      if(path==='/moderate.js')body=body.replace("fetch(origin+'/rules',","fetch('/api/rules',");
      return new Response(body,{headers});
    }
    return new Response(response.body,{headers});
  }
};

// Cache only public stories, never the processing state or reader credentials.
async function newsMedia(env,request,file){
  const cache=globalThis.caches?.default;
  const key=new Request(site+'/news/media/'+file);
  const hit=await cache?.match(new Request(key,{headers:request.headers.has('Range')?{Range:request.headers.get('Range')}:{}}));
  if(hit)return request.method==='HEAD'?new Response(null,hit):hit;
  const bytes=await env.NEWS.get('media:'+file,{type:'arrayBuffer',cacheTtl:3600});
  if(!bytes)return missing();
  const size=bytes.byteLength;
  const headers={...security,'Content-Type':file.endsWith('.mp4')?'video/mp4':'image/jpeg',
    'Content-Length':String(size),'Accept-Ranges':'bytes','Cache-Control':'public, max-age=86400, immutable'};
  if(request.method==='HEAD')return new Response(null,{headers});
  const full=new Response(bytes,{headers});
  if(cache)await cache.put(key,full.clone()).catch(()=>{});
  const range=request.headers.get('Range')?.match(/^bytes=(\d*)-(\d*)$/);
  if(!range||!(range[1]||range[2]))return full;
  const start=range[1]?Number(range[1]):Math.max(0,size-Number(range[2]));
  const end=range[1]&&range[2]?Math.min(size-1,Number(range[2])):size-1;
  if(start>end)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
  return new Response(bytes.slice(start,end+1),{status:206,headers:{...headers,
    'Content-Length':String(end-start+1),'Content-Range':'bytes '+start+'-'+end+'/'+size}});
}
let latest;
async function newsResponse(env,method){
  if(!latest||latest.until<Date.now()){
    try{
      const feeds=await Promise.all(['steam','xbox','ps'].map(k=>env.NEWS.get(k,{type:'json',cacheTtl:120})));
      const seen=new Set();
      const stories=[...picks,...feeds.flatMap(f=>f?.stories||[])].sort((a,b)=>b.date-a.date).filter(s=>{
        if(/^editorial:\d+$/.test(s.u)){
          if(Date.now()-s.date>15*86400000||!s.images?.length||!s.mp4||s.vid?.length||
            ![...s.images,...s.mp4].every(u=>/^\/news\/media\/[a-f0-9]{32}\.(jpg|mp4)$/.test(u)))return false;
        }else if(dtfURL.test(s.u)){
          if(s.source!=='DTF'||!s.images?.length||!s.images.every(u=>dtfImage.test(u))||
            !Array.isArray(s.mp4)||s.mp4.length>2||!s.mp4.every(u=>dtfVideo.test(u))||
            !Array.isArray(s.vid)||s.vid.some(id=>!/^[\w-]{11}$/.test(id)))return false;
        }else if(!picks.includes(s)&&!/^https:\/\/store\.steampowered\.com\/news\/app\/\d+\/view\/\d+$/.test(s.u)&&!/^https:\/\/(?:news\.xbox\.com\/en-us|blog\.playstation\.com)\/20\d\d\//.test(s.u))return false;
        const key=s.vid[0]||s.u;
        if(seen.has(key)||seen.has(s.u))return false;
        seen.add(key);seen.add(s.u);
        return true;
      }).slice(0,18).map(s=>{
        const {title,body,date,images,mp4,label}=s;
        // Keep the YouTube id for internal deduplication, not a second play button.
        const vid=dtfURL.test(s.u)&&mp4.length?[]:s.vid;
        // Keep upstream identifiers for validation and deduplication only.
        const credit={source:'ZeroDrop',u:origin};
        // Keep plain paragraphs for previews and readers with a cached script.
        const blocks=body.map(line=>block(line)||{kind:'paragraph',parts:[line]});
        const plain=blocks.map(b=>b.parts.join(''));
        const links=(s.links?.length?s.links:[s.u]).slice(0,3).map(gameLink).filter(Boolean);
        if(s.modName&&links[0]?.label==='Скачать на CurseForge')
          links[0].label='Скачать '+s.modName+' на CurseForge';
        return {title,body:plain,blocks,links,date,images,mp4,vid,label,...credit};
      });
      if(stories.length)latest={until:Date.now()+120000,json:JSON.stringify(stories)};
    }catch{ /* Keep the last complete response on transient KV errors. */ }
  }
  if(!latest)return new Response(null,{status:503,headers:{...security,'Retry-After':'60','Cache-Control':'no-store'}});
  return new Response(method==='HEAD'?null:latest.json,{headers:{...security,
    'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=120, stale-if-error=86400'}});
}
