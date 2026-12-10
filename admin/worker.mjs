import '../visibility.js';
import {screen,client} from './screen.mjs';
const {titleOf,keyOf,idsOf}=globalThis.ZDVisibility;
const site='https://muertosa.github.io';
const expiry=30*86400;
const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'same-origin',
  'content-security-policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; frame-src https://muertosa.github.io/free-games/; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'x-frame-options':'DENY'};
const cookie=(value,age)=>'__Host-zd='+value+'; Path=/; Max-Age='+age+'; HttpOnly; Secure; SameSite=Lax';
const redirect=value=>new Response(null,{status:303,headers:{...headers,location:'/', 'set-cookie':cookie(value,value?expiry:0)}});
const html=(admin,error=false)=>new Response(screen(admin,error),{status:error?401:200,headers:{...headers,'content-type':'text/html; charset=utf-8'}});
const error=status=>new Response(null,{status,headers});
const digest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),v=>v.toString(16).padStart(2,'0')).join('');
const publicView=state=>({revision:state.revision,rules:state.rules.map(({key,ids})=>({key,ids}))});
export default {
  async fetch(request,env){
    const {pathname,origin}=new URL(request.url);
    if(pathname==='/admin.js'&&request.method==='GET')return new Response(client,{headers:{...headers,'content-type':'text/javascript; charset=utf-8'}});
    if(!['/','/rules','/login','/change','/session','/logout'].includes(pathname))return error(404);
    if(request.method!==(['/login','/change','/logout'].includes(pathname)?'POST':'GET'))return error(405);
    if(request.method==='POST'){
      if(Number(request.headers.get('content-length')||0)>8192)return error(413);
      const from=request.headers.get('origin');
      if(from!==origin&&!(pathname==='/login'&&from==='null'))return error(403);
      if(pathname==='/change'&&(request.headers.get('content-type')!=='application/json'||request.headers.get('x-zd-action')!=='moderate'))return error(403);
    }
    return env.CATALOG.get(env.CATALOG.idFromName('zero-drop')).fetch(request);
  }
};

export class CatalogAccess {
  constructor(ctx,env){this.ctx=ctx;this.env=env}
  async fetch(req){
    const path=new URL(req.url).pathname;
    const db=this.ctx.storage;
    if(path==='/rules'){
      const state=await db.get('catalog')||{revision:0,rules:[]};
      return Response.json(publicView(state),{headers:{...headers,'access-control-allow-origin':site}});
    }
    if(path==='/login'){
      if(!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return error(400);
      const key=new URLSearchParams(await req.text()).get('key')?.trim()||'';
      if(!/^[A-Za-z0-9_-]{43}$/.test(key)||await digest(key)!==this.env.LOGIN_DIGEST)return html(false,true);
      const token=crypto.randomUUID()+crypto.randomUUID(),id=await digest(token);
      await this.ctx.blockConcurrencyWhile(async()=>{
        const active=(await db.get('sessions')||[]).filter(s=>s.until>Date.now()).slice(-9);
        await db.put('sessions',[...active,{id,until:Date.now()+expiry*1000}]);
      });
      return redirect(token);
    }
    const session=req.headers.get('cookie')?.match(/(?:^|;\s*)__Host-zd=([a-f\d-]{72})(?:;|$)/)?.[1];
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
