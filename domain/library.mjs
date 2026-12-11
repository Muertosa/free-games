// Only the Telegram Login Widget verification digest belongs in this Worker.
// Keep bot credentials, Telegram profiles and the raw session cookie out of storage.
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
const error=status=>reply({error:status},status);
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
async function readBody(request,max){
  if(Number(request.headers.get('Content-Length'))>max)return null;
  const reader=request.body?.getReader();
  if(!reader)return {};
  const chunks=[];
  let size=0;
  while(true){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.byteLength;
    if(size>max){await reader.cancel();return null}
    chunks.push(value);
  }
  return JSON.parse(await new Blob(chunks).text());
}

export async function library(request,env){
  const url=new URL(request.url), action=url.pathname.slice('/api/library/'.length);
  if(!['login','session','sync','logout'].includes(action))return error(404);
  if(request.method!=='POST')return error(405);
  if(url.origin!==site||url.search||request.headers.get('Origin')!==site||
    request.headers.get('X-ZD-Action')!=='library'||request.headers.get('Content-Type')!=='application/json'||
    (request.headers.has('Sec-Fetch-Site')&&request.headers.get('Sec-Fetch-Site')!=='same-origin'))return error(403);
  const login=action==='login', space=env.LIBRARIES;
  if(login){
    if(!/^[a-f0-9]{64}$/.test(env.TELEGRAM_LOGIN_KEY||''))return error(503);
    const {success}=await env.TG_LIMIT.limit({key:request.headers.get('CF-Connecting-IP')||'unknown'});
    if(!success)return error(429);
  }
  let body;
  try{body=await readBody(request,action==='sync'?2*1024*1024:8192)}catch{return error(400)}
  if(body===null)return error(413);
  if(!object(body))return error(400);
  let id, token, payload={};
  if(login){
    if(!await verified(body.auth,env.TELEGRAM_LOGIN_KEY))return error(401);
    id=space.idFromName('tg:'+body.auth.id);
    token=hex(crypto.getRandomValues(new Uint8Array(32)));
    payload.date=body.auth.auth_date;
  }else{
    const cookie=request.headers.get('Cookie')?.split(/;\s*/).find(s=>s.startsWith(cookieName+'='));
    const pair=cookie?.slice(cookieName.length+1).match(/^([a-f0-9]{64})\.([a-f0-9]{64})$/);
    if(pair){try{id=space.idFromString(pair[1]);token=pair[2]}catch{}}
    if(!id)return action==='session'?reply({signedIn:false}):error(401);
    if(action==='sync'){
      payload.changes=normalize(body.changes);
      if(!payload.changes||!Number.isSafeInteger(body.revision))return error(400);
    }
    payload.revision=body.revision;
  }
  const session=await digest(token);
  // An old tab must not send one account's games to a newly signed-in account.
  if((action==='sync'||action==='logout')&&body.tag!==session.slice(0,32))return error(409);
  if(action==='session'&&body.tag!==session.slice(0,32))delete payload.revision;
  const result=await space.get(id).fetch('https://library.internal/'+action,{
    method:'POST',body:JSON.stringify({...payload,session})});
  const response=new Response(result.body,{status:result.status,headers:new Headers(result.headers)});
  if(login&&response.ok)return setSession(response,id.toString()+'.'+token);
  if(action==='logout'&&response.ok)return setSession(response,'');
  return response;
}

// One SQLite-backed Durable Object per verified Telegram account. No profile fields.
export class GameLibrary {
  constructor(ctx){
    this.storage=ctx.storage;
    const sql=this.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY, body TEXT NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS meta (id INTEGER PRIMARY KEY, last_login INTEGER, revision INTEGER)');
    sql.exec('INSERT OR IGNORE INTO meta VALUES (1,0,0)');
  }
  async fetch(request){
    const action=new URL(request.url).pathname, data=await request.json();
    const sql=this.storage.sql, now=Date.now(), tag=data.session.slice(0,32);
    const [meta]=sql.exec('SELECT last_login, revision FROM meta WHERE id=1');
    if(action==='/login'){
      if(data.date<=meta.last_login)return error(409);
      this.storage.transactionSync(()=>{
        sql.exec('UPDATE meta SET last_login=? WHERE id=1',data.date);
        sql.exec('DELETE FROM sessions WHERE expires<=?',now);
        sql.exec('INSERT INTO sessions VALUES (?,?)',data.session,now+lifetime*1000);
        sql.exec('DELETE FROM sessions WHERE digest IN (SELECT digest FROM sessions ORDER BY expires DESC LIMIT -1 OFFSET 20)');
      });
    }else{
      const [active]=sql.exec('SELECT expires FROM sessions WHERE digest=?',data.session);
      if(!active||active.expires<=now)return action==='/session'?reply({signedIn:false}):error(401);
      if(action==='/logout'){
        sql.exec('DELETE FROM sessions WHERE digest=?',data.session);
        return reply({signedIn:false});
      }
      if(action==='/session'&&data.revision===meta.revision)return reply({signedIn:true,tag,revision:meta.revision});
    }
    const games=Object.fromEntries(Array.from(sql.exec('SELECT id,body FROM games'),r=>[r.id,JSON.parse(r.body)]));
    if(action==='/sync'){
      if(data.revision!==meta.revision)return reply({signedIn:true,tag,revision:meta.revision,games},409);
      const entries=Object.entries(data.changes);
      for(const [id,g] of entries){if(g===null)delete games[id];else games[id]=g}
      if(Object.keys(games).length>2000||encoder.encode(JSON.stringify(games)).length>2*1024*1024)return error(413);
      this.storage.transactionSync(()=>{
        for(const [id,g] of entries){
          if(g===null)sql.exec('DELETE FROM games WHERE id=?',id);
          else sql.exec('INSERT OR REPLACE INTO games VALUES (?,?)',id,JSON.stringify(g));
        }
        sql.exec('UPDATE meta SET revision=revision+1 WHERE id=1');
      });
      meta.revision++;
    }
    return reply({signedIn:true,tag,revision:meta.revision,games});
  }
}
