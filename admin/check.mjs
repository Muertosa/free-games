// Run with Node 24. Synthetic credentials and in-memory SQLite only.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomBytes} from 'node:crypto';
import worker,{CatalogAccess} from './worker.mjs';

const origin='https://zerodrop-admin.losemuertos1.workers.dev';
const key=randomBytes(32).toString('base64url'),bad='x'.repeat(43);
const sql=new DatabaseSync(':memory:'),rows=new Map();
const ctx={
  storage:{
    sql:{exec:(query,...args)=>sql.prepare(query).all(...args)},
    get:async k=>structuredClone(rows.get(k)),put:async(k,v)=>rows.set(k,structuredClone(v))
  },
  blockConcurrencyWhile:fn=>fn()
};
let throttle=false,blockReads=false,catalogCalls=0,object;
const env={
  ADMIN_LIMIT:{limit:async()=>({success:!blockReads})},
  LOGIN_DIGEST:createHash('sha256').update(key).digest('hex'),
  LOGIN_LIMIT:{limit:async({key})=>{assert.match(key,/^[a-f0-9]{64}$/);return {success:!throttle}}},
  CATALOG:{idFromName:name=>name,get:name=>{assert.equal(name,'zero-drop');return {fetch:req=>{
    catalogCalls++;
    if(req.method==='POST')assert.equal(req.redirect,'manual');
    return object.fetch(req);
  }}}}
};
object=new CatalogAccess(ctx,env);
const send=(path,init)=>worker.fetch(new Request(origin+path,init),env);
const ip='192.0.2.1';
const login=(value,addr=ip,more={})=>send('/login',{method:'POST',body:new URLSearchParams({key:value}),
  headers:{origin,'cf-connecting-ip':addr,...more}});
const auth=(cookie,from=origin)=>({cookie,origin:from,'content-type':'application/json','x-zd-action':'moderate'});
const change=(cookie,action,revision,from)=>send('/change',{method:'POST',headers:auth(cookie,from),
  body:JSON.stringify({action,revision,title:'Example',ids:['st-123']})});
const check=async(p,status)=>{const r=await p;assert.equal(r.status,status);return r};
const realNow=Date.now;
let now=realNow();
Date.now=()=>now;
try{
  const http=origin.replace('https:','http:');
  const upgrade=await check(worker.fetch(new Request(http+'/'),env),301);
  assert.equal(upgrade.headers.get('location'),origin+'/');
  await check(worker.fetch(new Request(http+'/login',{method:'POST'}),env),403);
  await check(send('/session'),401);
  await check(change('','hide',0),401);
  await check(send('/'),200);
  await check(worker.fetch(new Request('https://example.org/rules'),env),404);
  blockReads=true;
  for(const path of ['/','/session','/rules'])assert.equal((await check(send(path),429)).headers.get('retry-after'),'60');
  blockReads=false;
  assert.equal(catalogCalls,0,'Anonymous operations must not wake the catalog');
  await check(login(key,ip,{origin:'https://other.example'}),403);
  await check(login(key,ip,{'content-type':'text/plain'}),400);
  await check(login('x'.repeat(9000)),413);
  await check(login(key,ip,{'cf-connecting-ip':''}),503);
  throttle=true;await check(login(key),429);throttle=false;
  const attempts=await Promise.all(Array.from({length:8},(_,i)=>login(bad,ip,{'x-zd-source':String(i),'x-forwarded-for':'192.0.2.'+(i+2)})));
  assert.deepEqual(attempts.map(r=>r.status).sort(),[401,401,401,401,401,429,429,429]);
  object=new CatalogAccess(ctx,env);
  assert.equal((await check(login(key),429)).headers.get('retry-after'),'300');
  for(let i=1;i<=5;i++)await check(login(bad,'2001:db8::'+i),401);
  await check(login(key,'2001:db8:0:0::9'),429);
  const success=await check(login(key,'2001:db8:0:1::9',{origin:'null'}),303);
  const set=success.headers.get('set-cookie'),cookie=set.split(';')[0];
  for(const attr of ['HttpOnly','Secure','SameSite=Lax','Path=/'])assert(set.includes(attr));
  const session=()=>send('/session',{headers:{cookie}});
  await check(session(),200);
  const home=await check(send('/',{headers:{cookie}}),200);
  assert((await home.text()).includes('src="https://zerodrop.download/#games"'));
  assert(home.headers.get('content-security-policy').includes("frame-ancestors 'none'"));
  await check(change(cookie,'hide',0,'https://other.example'),403);
  await check(send('/change',{method:'POST',headers:{cookie,origin},body:'{}'}),403);
  await check(change(cookie,'hide',0),200);
  await check(change(cookie,'show',0),409);
  assert.deepEqual(await (await send('/rules')).json(),{revision:1,rules:[{key:'example',ids:['st-123']}]});
  await check(change(cookie,'show',1),200);
  await check(send('/logout',{method:'POST',headers:{cookie,origin}}),303);
  await check(session(),401);
  now+=299000;
  assert.equal((await check(login(bad),429)).headers.get('retry-after'),'1');
  now+=1000;await check(login(key),303);
  for(let i=0;i<4;i++)await check(login(bad),401);
  await check(login(key),303);
  await check(login(bad),401);
  assert.equal(sql.prepare('SELECT failures FROM login_failures').get().failures,1);
  console.log('OK: login limits, expiry, source isolation, IPv6, shortcut, sessions, origin, bounded bodies, moderation and logout');
}finally{Date.now=realNow;sql.close()}
