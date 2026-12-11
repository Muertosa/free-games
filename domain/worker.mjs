// GitHub Pages remains the auto-updating origin. Never forward browser credentials.
import {library} from './library.mjs';
export {GameLibrary} from './library.mjs';
import {origin,source,publicText} from '../scripts/public-site.mjs';
const {hostname:host,origin:site}=new URL(origin);
const rules='https://zerodrop-admin.losemuertos1.workers.dev/rules';
const folder=/^\/(?:privacy|games(?:\/[a-z0-9-]+)?|steam(?:\/keys)?|epic-games(?:\/calendar)?)$/;
const publicFile=/^\/(?:[a-z0-9-]+\.(?:css|js|webmanifest|ico|png|svg)|catalog\.json|sitemap\.(?:xml|txt)|robots\.txt|[a-f0-9]{32}\.txt|google[a-f0-9]+\.html|vendor\/hls\.min\.js|art\/[a-z0-9-]+\.(?:webp|woff2|png|jpg|svg))$/;
const security={
  'Strict-Transport-Security':'max-age=31536000',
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
const missing=()=>new Response('Страница не найдена',{status:404,headers:{...security,'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
export default {
  async fetch(request,env){
    if(new URL(request.url).pathname.startsWith('/api/library/'))return library(request,env);
    if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{...security,Allow:'GET, HEAD'}});
    const url=new URL(request.url);
    if(url.hostname!==host&&url.hostname!=='www.'+host)return missing();
    let path=url.pathname.replace(/^\/free-games(?:\/|$)/,'/').replace(/\/index\.html$/,'/');
    if(folder.test(path))path+='/';
    const page=path==='/'||path.endsWith('/')&&folder.test(path.slice(0,-1));
    const moderation=path==='/api/rules';
    if(!page&&!moderation&&!publicFile.test(path))return missing();
    if(url.hostname!==host||url.protocol!=='https:'||path!==url.pathname){
      return Response.redirect(site+path+url.search,301);
    }
    const upstream=new URL(moderation?rules:source+path.slice(1));
    const version=url.searchParams.get('v');
    if(!moderation&&version&&/^[\w.-]{1,48}$/.test(version))upstream.searchParams.set('v',version);
    const verify=url.searchParams.get('zd-check');
    if(!moderation&&verify&&/^\d+-\d{10,15}$/.test(verify))upstream.searchParams.set('zd-check',verify);
    const response=await fetch(upstream,{redirect:'manual',signal:AbortSignal.timeout(12000)});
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
