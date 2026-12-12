// Only the Telegram Login Widget verification digest belongs in this Worker.
// Keep bot credentials, Telegram profiles and the raw session cookie out of storage.
import {register} from './backup.mjs';
import {sourceOf} from './network.mjs';
const site='https://zerodrop.download';
const cookieName='__Host-zd-library', lifetime=30*86400;
const encoder=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
const bytes=hex=>Uint8Array.from(hex.match(/../g),s=>parseInt(s,16));
const digest=async text=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(text)));
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const gameId=/^(?:gp|st|ep|gog)-[a-zA-Z0-9_-]{1,100}$/;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
  'Strict-Transport-Security':'max-age=31536000','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"};
const reply=(body,status=200)=>Response.json(body,{status,headers});
function error(status){
  const result=reply({error:status},status);
  if(status===429)result.headers.set('Retry-After','60');
  return result;
}
function setSession(response,value){
  response.headers.set('Set-Cookie',cookieName+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+(value?lifetime:0));
  return response;
}

async function verified(auth,key){
  if(!object(auth)||typeof auth.hash!=='string'||!/^[0-9a-f]{64}$/.test(auth.hash)||!Number.isSafeInteger(auth.id)||auth.id<=0||
     !Number.isSafeInteger(auth.auth_date)||!Number.isSafeInteger(auth.auth_date*1000))return false;
  const age=Date.now()-auth.auth_date*1000;
  if(age>300000||age< -30000)return false;
  const fields=Object.keys(auth).filter(k=>k!=='hash').sort();
  if(fields.some(k=>!['id','auth_date','first_name','last_name','username','photo_url'].includes(k)||
     (!['id','auth_date'].includes(k)&&(typeof auth[k]!=='string'||/[\r\n]/.test(auth[k])))))return false;
  const input=fields.map(k=>k+'='+auth[k]).join('\n');
  const secret=await crypto.subtle.importKey('raw',bytes(key),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  return crypto.subtle.verify('HMAC',secret,bytes(auth.hash),encoder.encode(input));
}
function link(value,fallback){
  if(typeof value!=='string'||value.length>2048||!/^https:\/\//i.test(value))return fallback;
  try{const u=new URL(value);if(!u.username&&!u.password)return u.href}catch{}
  return fallback;
}
function normalize(changes){
  if(!object(changes)||Object.keys(changes).length>2000)return null;
  const result={};
  for(const [id,g] of Object.entries(changes)){
    if(!gameId.test(id))return null;
    if(g===null){result[id]=null;continue}
    if(!object(g)||typeof g.title!=='string'||!Number.isFinite(g.w)||g.w<0||g.w>1000000||
       !Number.isSafeInteger(g.ts)||g.ts<0)return null;
    result[id]={ts:g.ts,w:Math.round(g.w*100)/100,title:g.title.slice(0,300),
      desc:typeof g.desc==='string'?g.desc.slice(0,1600):'',img:link(g.img,''),url:link(g.url,'#'),
      store:typeof g.store==='string'&&/^[a-z0-9_-]{1,32}$/.test(g.store)?g.store:'other'};
  }
  return result;
}
const maxChanges=2*1024*1024;
async function readBody(request,max){
  if(Number(request.headers.get('Content-Length'))>max)return null;
  const reader=request.body?.getReader();
  if(!reader)return {};
  // Grow by bytes actually read. Do not keep an unbounded array of tiny stream chunks.
  let data=new Uint8Array(8192),used=0;
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    const end=used+value.byteLength;
    if(end>max){void reader.cancel().catch(()=>{});return null}
    if(end>data.length){
      const next=new Uint8Array(Math.min(max,Math.max(end,data.length*2)));
      next.set(data.subarray(0,used));data=next;
    }
    data.set(value,used);used=end;
  }
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data.subarray(0,used)));
}

export async function openLibrarySession(space,telegramId,widgetDate){
  const id=space.idFromName('tg:'+telegramId);
  const token=hex(crypto.getRandomValues(new Uint8Array(32)));
  const session=await digest(token);
  const path=widgetDate===undefined?'oidc-login':'login';
  const result=await space.get(id).fetch('https://library.internal/'+path,{
    method:'POST',body:JSON.stringify({session,date:widgetDate})});
  const response=new Response(result.body,{status:result.status,headers:new Headers(result.headers)});
  if(response.ok)setSession(response,id.toString()+'.'+token);
  return response;
}

export async function library(request,env){
  const url=new URL(request.url), action=url.pathname.slice('/api/library/'.length);
  if(!['login','session','sync','logout'].includes(action))return error(404);
  if(request.method!=='POST')return error(405);
  if(url.origin!==site||url.search||request.headers.get('Origin')!==site||
    request.headers.get('X-ZD-Action')!=='library'||request.headers.get('Content-Type')!=='application/json'||
    (request.headers.has('Sec-Fetch-Site')&&request.headers.get('Sec-Fetch-Site')!=='same-origin'))return error(403);
  const login=action==='login', space=env.LIBRARIES;
  const ip=sourceOf(request), limit=login?env.TG_LIMIT:env.LIBRARY_LIMIT;
  if(!(await limit.limit({key:action+':'+ip})).success)return error(429);
  let id, token;
  if(login){
    if(!/^[a-f0-9]{64}$/.test(env.TELEGRAM_LOGIN_KEY||''))return error(503);
  }else{
    const cookie=request.headers.get('Cookie')?.split(/;\s*/).find(s=>s.startsWith(cookieName+'='));
    const pair=cookie?.slice(cookieName.length+1).match(/^([a-f0-9]{64})\.([a-f0-9]{64})$/);
    if(pair){try{id=space.idFromString(pair[1]);token=pair[2]}catch{}}
    if(!id)return action==='session'?reply({signedIn:false}):error(401);
    if(action==='sync'){
      if(Number(request.headers.get('Content-Length'))>maxChanges)return error(413);
      // The account object verifies the actual session before buffering or decoding a list.
      return space.get(id).fetch('https://library.internal/sync',{method:'POST',
        headers:{'X-ZD-Session':await digest(token)},body:request.body,duplex:'half'});
    }
  }
  let body;
  try{body=await readBody(request,8192)}catch{return error(400)}
  if(body===null)return error(413);
  if(!object(body))return error(400);
  const payload={};
  if(login){
    if(!await verified(body.auth,env.TELEGRAM_LOGIN_KEY))return error(401);
    return openLibrarySession(space,body.auth.id,body.auth.auth_date);
  }else if(Number.isSafeInteger(body.revision))payload.revision=body.revision;
  const session=await digest(token);
  if(action==='logout'&&body.tag!==session.slice(0,32))return error(409);
  if(action==='session'&&body.tag!==session.slice(0,32))delete payload.revision;
  const result=await space.get(id).fetch('https://library.internal/'+action,{
    method:'POST',body:JSON.stringify({...payload,session})});
  const response=new Response(result.body,{status:result.status,headers:new Headers(result.headers)});
  if(action==='logout'&&response.ok)return setSession(response,'');
  return response;
}

// One SQLite-backed Durable Object per verified Telegram account. No profile fields.
export class GameLibrary {
  constructor(ctx,env){
    this.ctx=ctx;
    this.backups=env?.BACKUPS;
    this.storage=ctx.storage;
    const sql=this.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS sync_budget (id INTEGER PRIMARY KEY, used INTEGER, expires INTEGER)');
    sql.exec('CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY, body TEXT NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS meta (id INTEGER PRIMARY KEY, last_login INTEGER, revision INTEGER)');
    sql.exec('INSERT OR IGNORE INTO meta VALUES (1,0,0)');
  }
  async alarm(){
    await register(this.ctx,this.backups);
  }
  async fetch(request){
    const action=new URL(request.url).pathname, sql=this.storage.sql;
    // Internal Durable Object binding only. The site accepts four named actions.
    if(action==='/backup'&&request.method==='POST'&&new URL(request.url).hostname==='library.internal'){
      const [{revision}]=sql.exec('SELECT revision FROM meta WHERE id=1');
      const games=Object.fromEntries(Array.from(sql.exec('SELECT id,body FROM games'),r=>[r.id,JSON.parse(r.body)]));
      return reply({format:1,created:Date.now(),revision,games});
    }
    const active=session=>{
      const [row]=sql.exec('SELECT expires FROM sessions WHERE digest=?',session);
      return row&&row.expires>Date.now();
    };
    let data;
    if(action==='/sync'){
      const session=request.headers.get('X-ZD-Session');
      if(!session||!active(session))return error(401);
      let body;
      try{body=await readBody(request,maxChanges)}catch{return error(400)}
      if(body===null)return error(413);
      if(!object(body)||!Number.isSafeInteger(body.revision))return error(400);
      if(body.tag!==session.slice(0,32))return error(409);
      const changes=normalize(body.changes);
      if(!changes)return error(400);
      data={changes,session,revision:body.revision};
    }else data=await request.json();
    // Check expiry and revocation again after reading a possibly slow request stream.
    const now=Date.now(), tag=data.session.slice(0,32);
    const [meta]=sql.exec('SELECT last_login, revision FROM meta WHERE id=1');
    if(action==='/login'||action==='/oidc-login'){
      if(action==='/login'&&data.date<=meta.last_login)return error(409);
      this.storage.transactionSync(()=>{
        if(action==='/login')sql.exec('UPDATE meta SET last_login=? WHERE id=1',data.date);
        sql.exec('DELETE FROM sessions WHERE expires<=?',now);
        sql.exec('INSERT INTO sessions VALUES (?,?)',data.session,now+lifetime*1000);
        sql.exec('DELETE FROM sessions WHERE digest IN (SELECT digest FROM sessions ORDER BY expires DESC LIMIT -1 OFFSET 20)');
      });
      if(action==='/oidc-login')return reply({signedIn:true,tag,revision:meta.revision});
    }else{
      if(!active(data.session))return action==='/session'?reply({signedIn:false}):error(401);
      if(action==='/logout'){
        sql.exec('DELETE FROM sessions WHERE digest=?',data.session);
        return reply({signedIn:false});
      }
      if(action==='/session'&&data.revision===meta.revision)return reply({signedIn:true,tag,revision:meta.revision});
    }
    const games=Object.fromEntries(Array.from(sql.exec('SELECT id,body FROM games'),r=>[r.id,JSON.parse(r.body)]));
    if(action==='/sync'){
      if(data.revision!==meta.revision)return reply({signedIn:true,tag,revision:meta.revision,games},409);
      const entries=Object.entries(data.changes).filter(([id,g])=>
        g===null?Object.hasOwn(games,id):JSON.stringify(games[id])!==JSON.stringify(g));
      if(!entries.length)return reply({signedIn:true,tag,revision:meta.revision,games});
      // Count real changes, including those batched into one request, across all sessions.
      const [bucket]=sql.exec('SELECT used,expires FROM sync_budget WHERE id=1');
      const current=bucket?.expires>now?bucket:{used:0,expires:now+60000};
      if(current.used+entries.length>2500)return error(429);
      for(const [id,g] of entries){if(g===null)delete games[id];else games[id]=g}
      if(Object.keys(games).length>2000||encoder.encode(JSON.stringify(games)).length>maxChanges)return error(413);
      this.storage.transactionSync(()=>{
        sql.exec('INSERT OR REPLACE INTO sync_budget VALUES (1,?,?)',current.used+entries.length,current.expires);
        for(const [id,g] of entries){
          if(g===null)sql.exec('DELETE FROM games WHERE id=?',id);
          else sql.exec('INSERT OR REPLACE INTO games VALUES (?,?)',id,JSON.stringify(g));
        }
        sql.exec('UPDATE meta SET revision=revision+1 WHERE id=1');
      });
      meta.revision++;
      if(this.backups)this.ctx.waitUntil(register(this.ctx,this.backups).catch(()=>
        this.storage.setAlarm(Date.now()+15*60*1000)));
    }
    return reply({signedIn:true,tag,revision:meta.revision,games});
  }
}
