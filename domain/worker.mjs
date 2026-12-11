// GitHub Pages remains the auto-updating origin. Never forward browser credentials.
import {storefronts} from '../scripts/storefronts.mjs';
import {sourceOf} from './network.mjs';
import {library} from './library.mjs';
export {GameLibrary} from './library.mjs';
import {origin,source,publicText} from '../scripts/public-site.mjs';
const {hostname:host,origin:site}=new URL(origin);
const rules='https://zerodrop-admin.losemuertos1.workers.dev/rules';
const folder=/^\/(?:privacy|games(?:\/[a-z0-9-]{1,192})?|steam(?:\/keys)?|epic-games(?:\/calendar)?)$/;
// GitHub Pages also contains project files. Only published assets belong to this origin.
const assets=new Set([
  'alerts.js','discovery.js','giveaways-sw.js','library.js','metrics.js','moderate.js',
  'regions.js','showcase.js','visibility.js','vendor/hls.min.js',
  'discovery.css','freegamer.css','privacy.css','apple-touch-icon.png','favicon-96x96.png',
  'favicon.ico','favicon.svg','site.webmanifest','web-app-manifest-192x192.png','web-app-manifest-512x512.png',
  'robots.txt','sitemap.xml','sitemap.txt','catalog.json','google69c5305430dac52a.html','d6c3f0fd6d42469f8ecda80fd779e6c2.txt',
  'art/dragon-small.webp','art/dragon.webp','art/pad-small.webp','art/pad.webp','art/rally-small.webp','art/rally.webp',
  'art/flags-more.svg','art/flags.svg','art/share.jpg','art/telegram.png','art/telegram.svg',
  'art/golostext-cyrillic.woff2','art/golostext-latin.woff2','art/sourceserif4-cyrillic.woff2','art/sourceserif4-latin.woff2'
].map(file=>'/'+file));
const feedPaths=new Map(Object.entries(storefronts).map(([name,url])=>['/api/giveaways/'+name,url]));
const versions=new Set(['1','2','3','zd2','controls3','regions1','dragon5']);
const security={
  'Strict-Transport-Security':'max-age=31536000',
  'Cross-Origin-Opener-Policy':'same-origin-allow-popups',
  'X-Permitted-Cross-Domain-Policies':'none',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()',
  'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'
};
function pagePolicy(nonce){
  return [
    "default-src 'self'", "base-uri 'none'", "object-src 'none'", "form-action 'self'",
    "frame-ancestors "+new URL(rules).origin,
    "script-src 'self' https://www.googletagmanager.com https://connect.facebook.net"+(nonce?" 'nonce-"+nonce+"'":""),
    "script-src-attr 'none'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com", "img-src 'self' https: data: blob:",
    "connect-src 'self' https:", "media-src 'self' https: blob:", "worker-src 'self' blob:",
    "frame-src https://www.facebook.com https://www.googletagmanager.com", "upgrade-insecure-requests"
  ].join('; ');
}
// Cross-zone requests to the public moderation feed can share a Cloudflare address.
// Cache only its public data briefly in this isolate. Never cache a session or a catalog page.
let publicRules;
const missing=()=>new Response('Страница не найдена',{status:404,headers:{...security,'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
export default {
  async fetch(request,env,ctx){
    const url=new URL(request.url);
    if(url.pathname.startsWith('/api/library/'))return library(request,env);
    if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{...security,Allow:'GET, HEAD'}});
    if(url.hostname!==host&&url.hostname!=='www.'+host)return missing();
    let path=url.pathname.replace(/^\/free-games(?:\/|$)/,'/').replace(/\/index\.html$/,'/');
    if(folder.test(path))path+='/';
    const page=path==='/'||path.endsWith('/')&&folder.test(path.slice(0,-1));
    const moderation=path==='/api/rules';
    const feed=feedPaths.get(path);
    if(!page&&!moderation&&!feed&&!assets.has(path))return missing();
    const kind=feed?'giveaways':moderation?'rules':page?'page':'asset';
    const limit=page||moderation||feed?env.READ_LIMIT:env.ASSET_LIMIT;
    if(!(await limit.limit({key:kind+':'+sourceOf(request)})).success){
      return new Response('Слишком много запросов. Повторите через минуту.',{status:429,headers:{
        ...security,'Retry-After':'60','Cache-Control':'private, no-store','Content-Type':'text/plain; charset=utf-8'}});
    }
    if(url.hostname!==host||url.protocol!=='https:'||path!==url.pathname){
      return Response.redirect(site+path+url.search,301);
    }
    if(feed){
      const cache=globalThis.caches?.default;
      const key=site+path;
      try{
        let result=cache&&await cache.match(key);
        if(!result){
          const res=await fetch(feed,{redirect:'manual',signal:AbortSignal.timeout(8000)});
          if(res.status!==200)throw Error('Storefront unavailable');
          const data=await res.json();
          const valid=feed===storefronts.epic?Array.isArray(data?.data?.Catalog?.searchStore?.elements):
            feed===storefronts.gog?Array.isArray(data?.products):Object.values(data||{}).some(section=>Array.isArray(section?.items));
          if(!valid)throw Error('Invalid storefront response');
          result=Response.json(data,{headers:{...security,'Cache-Control':'public, max-age=60, s-maxage=300'}});
          if(cache&&ctx)ctx.waitUntil(cache.put(key,result.clone()).catch(()=>{}));
        }
        return request.method==='HEAD'?new Response(null,{headers:result.headers}):result;
      }catch{
        return new Response(null,{status:503,headers:{...security,'Retry-After':'60','Cache-Control':'no-store'}});
      }
    }
    const upstream=new URL(moderation?rules:source+path.slice(1));
    const version=url.searchParams.get('v');
    if(!moderation&&!page&&versions.has(version))upstream.searchParams.set('v',version);
    // Collapse publication probes to one upstream URL per 10 s, even when a bot rotates parameters.
    const verify=url.searchParams.get('zd-check'), now=Date.now();
    if(!moderation&&/^\d{1,2}-\d{13}$/.test(verify)&&Math.abs(now-Number(verify.split('-')[1]))<120000){
      upstream.search='?zd-check='+Math.floor(now/10000);
    }
    let response;
    try{
      if(moderation&&publicRules?.until>now){
        response=new Response(publicRules.json);
      }else{
        response=await fetch(upstream,{redirect:'manual',signal:AbortSignal.timeout(12000)});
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
      'Cache-Control':moderation?'no-store':page||path==='/catalog.json'||path.startsWith('/sitemap.')?'public, max-age=0, must-revalidate':'public, max-age=600'});
    if(moderation)headers.set('Content-Type','application/json; charset=utf-8');
    if(path==='/site.webmanifest')headers.set('Content-Type','application/manifest+json; charset=utf-8');
    if(path==='/sitemap.xml')headers.set('Content-Type','application/xml; charset=utf-8');
    // Only the two explicitly marked homepage scripts need inline execution.
    const nonce=path==='/'?btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))):'';
    if(page)headers.set('Content-Security-Policy',pagePolicy(nonce));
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
