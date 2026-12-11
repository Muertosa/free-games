import '../visibility.js';
import {network,sourceOf} from '../domain/network.mjs';
import {screen,client} from './screen.mjs';
const {titleOf,keyOf,idsOf,origin:adminOrigin}=globalThis.ZDVisibility;
const site='https://muertosa.github.io';
const expiry=30*86400;
const maxBody=8192, maxFailures=5, cooldown=5*60*1000;
const adminSite='https://zerodrop.download';
const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'same-origin',
  'content-security-policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; frame-src "+adminSite+"; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'x-frame-options':'DENY','strict-transport-security':'max-age=31536000',
  'permissions-policy':'camera=(), microphone=(), geolocation=(), payment=()','x-robots-tag':'noindex, nofollow'};
const cookie=(value,age)=>'__Host-zd='+value+'; Path=/; Max-Age='+age+'; HttpOnly; Secure; SameSite=Lax';
const redirect=value=>new Response(null,{status:303,headers:{...headers,location:'/', 'set-cookie':cookie(value,value?expiry:0)}});
const html=(admin,error=false)=>new Response(screen(admin,error),{status:error?401:200,headers:{...headers,'content-type':'text/html; charset=utf-8'}});
const limited=(seconds,reason='Слишком много попыток входа.')=>new Response(reason+' Повторите через '+seconds+' с.',{
  status:429,headers:{...headers,'retry-after':String(seconds),'content-type':'text/plain; charset=utf-8'}
});
const error=status=>new Response(null,{status,headers});
const digest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),v=>v.toString(16).padStart(2,'0')).join('');
const publicView=state=>({revision:state.revision,rules:state.rules.map(({key,ids})=>({key,ids}))});
const sessionPattern=/(?:^|;\s*)__Host-zd=([a-f\d-]{72})(?:;|$)/;
// Bound streamed requests as well as requests with a declared Content-Length.
async function boundedBody(request){
  if(!request.body)return new Uint8Array();
  const reader=request.body.getReader(),bytes=new Uint8Array(maxBody);
  let used=0;
  for(;;){
    const {done,value}=await reader.read();
    if(done)return bytes.subarray(0,used);
    if(used+value.length>maxBody){void reader.cancel().catch(()=>{});return null}
    bytes.set(value,used);used+=value.length;
  }
}
export default {
  async fetch(request,env){
    const {pathname,origin,protocol,hostname}=new URL(request.url);
    if(hostname!==new URL(adminOrigin).hostname)return error(404);
    if(protocol!=='https:'){
      if(request.method!=='GET'&&request.method!=='HEAD')return error(403);
      return Response.redirect(adminOrigin+pathname,301);
    }
    if(pathname==='/admin.js'&&request.method==='GET')return new Response(client,{headers:{...headers,'content-type':'text/javascript; charset=utf-8'}});
    if(!['/','/rules','/login','/change','/session','/logout'].includes(pathname))return error(404);
    if(request.method!==(['/login','/change','/logout'].includes(pathname)?'POST':'GET'))return error(405);
    // Reject anonymous operations before reading their body or waking the catalog object.
    const hasSession=sessionPattern.test(request.headers.get('cookie')||'');
    if(pathname!=='/login'){
      const key=(pathname==='/rules'?'rules:':'admin:')+sourceOf(request);
      if(!(await env.ADMIN_LIMIT.limit({key})).success)return limited(60,'Слишком много запросов.');
      if(pathname==='/'&&!hasSession)return html(false);
      if(pathname==='/session'&&!hasSession)return error(401);
    }
    if(request.method==='POST'){
      if(Number(request.headers.get('content-length')||0)>maxBody)return error(413);
      const from=request.headers.get('origin');
      if(from!==origin&&!(pathname==='/login'&&from==='null'))return error(403);
      if(pathname==='/change'&&(request.headers.get('content-type')!=='application/json'||request.headers.get('x-zd-action')!=='moderate'))return error(403);
      if(pathname!=='/login'&&!hasSession)return error(401);
      const headers=new Headers(request.headers);
      if(pathname==='/login'){
        if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/x-www-form-urlencoded')return error(400);
        const ip=request.headers.get('cf-connecting-ip');
        if(!ip||!env.LOGIN_DIGEST)return error(503);
        const source=await digest(env.LOGIN_DIGEST+':login:'+network(ip));
        if(!(await env.LOGIN_LIMIT.limit({key:source})).success)return limited(60);
        headers.set('x-zd-source',source);
      }
      const body=await boundedBody(request);
      if(!body)return error(413);
      headers.delete('content-length');
      // The browser must receive the 303 and its Set-Cookie, including for the local shortcut.
      request=new Request(request.url,{method:'POST',headers,body,redirect:'manual'});
    }
    return env.CATALOG.get(env.CATALOG.idFromName('zero-drop')).fetch(request);
  }
};

export class CatalogAccess {
  constructor(ctx,env){
    this.ctx=ctx;this.env=env;
    const sql=ctx.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS login_failures (source TEXT PRIMARY KEY, failures INTEGER NOT NULL, expires INTEGER NOT NULL)');
    sql.exec('CREATE INDEX IF NOT EXISTS login_expiry ON login_failures(expires)');
  }
  // Synchronous SQL in the single catalog object serializes checks across edge locations.
  checkLogin(source,valid){
    const sql=this.ctx.storage.sql,now=Date.now();
    sql.exec('DELETE FROM login_failures WHERE expires <= ?',now);
    const [row]=sql.exec('SELECT failures, expires FROM login_failures WHERE source = ?',source);
    if(row?.failures>=maxFailures)return limited(Math.ceil((row.expires-now)/1000));
    if(valid){
      if(row)sql.exec('DELETE FROM login_failures WHERE source = ?',source);
      return null;
    }
    const failures=(row?.failures||0)+1;
    const expires=failures===maxFailures||!row?now+cooldown:row.expires;
    sql.exec('INSERT OR REPLACE INTO login_failures VALUES (?, ?, ?)',source,failures,expires);
    return html(false,true);
  }
  async fetch(req){
    const path=new URL(req.url).pathname;
    const db=this.ctx.storage;
    if(path==='/rules'){
      const state=await db.get('catalog')||{revision:0,rules:[]};
      return Response.json(publicView(state),{headers:{...headers,'access-control-allow-origin':site}});
    }
    if(path==='/login'){
      const source=req.headers.get('x-zd-source');
      if(!source)return error(403);
      const keys=new URLSearchParams(await req.text()).getAll('key');
      const key=keys.length===1?keys[0].trim():'';
      const valid=/^[A-Za-z0-9_-]{43}$/.test(key)&&await digest(key)===this.env.LOGIN_DIGEST;
      const denied=this.checkLogin(source,valid);
      if(denied)return denied;
      const token=crypto.randomUUID()+crypto.randomUUID(),id=await digest(token);
      await this.ctx.blockConcurrencyWhile(async()=>{
        const active=(await db.get('sessions')||[]).filter(s=>s.until>Date.now()).slice(-9);
        await db.put('sessions',[...active,{id,until:Date.now()+expiry*1000}]);
      });
      return redirect(token);
    }
    const session=req.headers.get('cookie')?.match(sessionPattern)?.[1];
    const id=session&&await digest(session);
    const allowed=id&&(await db.get('sessions')||[]).some(s=>s.id===id&&s.until>Date.now());
    if(path==='/')return html(!!allowed);
    if(!allowed)return error(401);
    if(path==='/logout'){
      await this.ctx.blockConcurrencyWhile(async()=>db.put('sessions',(await db.get('sessions')||[]).filter(s=>s.id!==id)));
      return redirect('');
    }
    if(path==='/session')return Response.json(await db.get('catalog')||{revision:0,rules:[]},{headers});
    let data;
    try{data=await req.json()}catch{return error(400)}
    if(!['hide','show'].includes(data?.action)||typeof data.title!=='string'||!data.title.trim()||data.title.length>256||
       /[\u0000-\u001f]/.test(data.title)||!Array.isArray(data.ids)||data.ids.length>32||!Number.isSafeInteger(data.revision))return error(400);
    const title=titleOf(data.title),ids=idsOf({ids:data.ids}),key=keyOf(title);
    if(!key||ids.length!==data.ids.length)return error(400);
    return this.ctx.blockConcurrencyWhile(async()=>{
      const state=await db.get('catalog')||{revision:0,rules:[]};
      if(data.revision!==state.revision)return Response.json(state,{status:409,headers});
      const existing=state.rules.findIndex(item=>item.key===key);
      if(data.action==='hide'&&existing<0){
        if(state.rules.length>=1500)return error(422);
        state.rules.push({key,title,ids});
      }else if(data.action==='show'&&existing>=0)state.rules.splice(existing,1);
      else return Response.json(state,{headers});
      state.revision++;
      await db.put('catalog',state);
      return Response.json(state,{headers});
    });
  }
}
