// GitHub Pages remains the auto-updating origin. Never forward browser credentials.
import {origin,source,publicText} from '../scripts/public-site.mjs';
const {hostname:host,origin:site}=new URL(origin);
const rules='https://zerodrop-admin.losemuertos1.workers.dev/rules';
const folder=/^\/(?:privacy|games(?:\/[a-z0-9-]+)?|steam(?:\/keys)?|epic-games(?:\/calendar)?)$/;
const publicFile=/^\/(?:[a-z0-9-]+\.(?:css|js|webmanifest|ico|png|svg)|catalog\.json|sitemap\.(?:xml|txt)|robots\.txt|[a-f0-9]{32}\.txt|google[a-f0-9]+\.html|vendor\/hls\.min\.js|art\/[a-z0-9-]+\.(?:webp|woff2|png|jpg|svg))$/;
const missing=()=>new Response('Страница не найдена',{status:404,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
export default {
  async fetch(request){
    if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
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
    if(response.status!==200)return new Response('Сайт временно недоступен',{status:502,headers:{'Retry-After':'30','Cache-Control':'no-store'}});
    const headers=new Headers({'Content-Type':response.headers.get('Content-Type')||'application/octet-stream',
      'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin',
      'Cache-Control':moderation?'no-store':page||path==='/catalog.json'||path.startsWith('/sitemap.')?'public, max-age=0, must-revalidate':'public, max-age=600'});
    if(moderation)headers.set('Content-Type','application/json; charset=utf-8');
    if(path==='/site.webmanifest')headers.set('Content-Type','application/manifest+json; charset=utf-8');
    if(path==='/sitemap.xml')headers.set('Content-Type','application/xml; charset=utf-8');
    if(request.method==='HEAD')return new Response(null,{headers});
    if(page||/\.(?:webmanifest|xml|txt)$/.test(path)||path==='/discovery.js'||path==='/moderate.js'){
      let body=publicText(await response.text());
      if(path==='/moderate.js')body=body.replace("fetch(origin+'/rules',","fetch('/api/rules',");
      return new Response(body,{headers});
    }
    return new Response(response.body,{headers});
  }
};
