// Synthetic Telegram signatures. No credentials, real users or network.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomBytes,createHmac} from 'node:crypto';
import worker,{GameLibrary} from './worker.mjs';
import {checkOidc} from './check-oidc.mjs';
const site='https://zerodrop.download';
const hash=s=>createHash('sha256').update(s).digest('hex');
const dbs=new Map();
const key=randomBytes(32);
const env={LIBRARY_LIMIT:{limit:async()=>({success:true})},TELEGRAM_LOGIN_KEY:key.toString('hex'),TG_LIMIT:{limit:async()=>({success:true})},LIBRARIES:{
  idFromName:hash,idFromString(id){if(!dbs.has(id))throw Error('unknown namespace');return id},
  get(id){
    if(!dbs.has(id)){
      const db=new DatabaseSync(':memory:');
      const storage={sql:{exec:(q,...args)=>db.prepare(q).all(...args)},transactionSync(fn){
        db.exec('BEGIN');try{fn();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
      }};
      const obj=new GameLibrary({storage});
      dbs.set(id,{fetch:(url,init)=>obj.fetch(new Request(url,init))});
    }
    return dbs.get(id);
  }
}};
const sign=(id,seconds=0)=>{
  const auth={id,first_name:'Example',auth_date:Math.floor(Date.now()/1000)+seconds};
  auth.hash=createHmac('sha256',key).update(Object.keys(auth).sort().map(k=>k+'='+auth[k]).join('\n')).digest('hex');
  return auth;
};
const api=async(action,data={},cookie='',headers={})=>{
  const r=await worker.fetch(new Request(site+'/api/library/'+action,{method:'POST',
    headers:{Origin:site,'X-ZD-Action':'library','Content-Type':'application/json',Cookie:cookie,...headers},
    body:JSON.stringify(data)}),env);
  assert.match(r.headers.get('cache-control'),/no-store/);
  return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')||''};
};
const login=auth=>api('login',{auth});
const auth=sign(123,-8);
assert.equal((await api('login',{auth},'',{Origin:'https://invalid.example'})).status,403);
assert.equal((await api('session',{},'',{'Sec-Fetch-Site':'cross-site'})).status,403);
assert.equal((await api('session')).data.signedIn,false);
assert.equal((await login({...auth,id:321})).status,401);
assert.equal((await login(sign(123,-400))).status,401);
assert.equal((await login(sign(123,80))).status,401);
assert.equal((await login({...auth,first_name:'X'.repeat(9000)})).status,413);
assert.equal(dbs.size,0);
const first=await login(auth),second=await login(sign(123,-4)),other=await login(sign(456));
assert.equal(first.status,200);assert.equal(second.status,200);assert.equal(other.status,200);
assert.match(first.cookie,/^__Host-zd-library=.+; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=2592000$/);
assert.equal((await login(auth)).status,409);
assert(!JSON.stringify(first.data).includes('Example'));
const session=s=>api('session',{},s.cookie.split(';')[0]);
const patch=(s,changes,revision=0)=>api('sync',{tag:s.data.tag,revision,changes},s.cookie.split(';')[0]);
const game={ts:Date.now(),title:'Test',w:12.34,img:'javascript:alert(1)',url:'https://user:pass@example.org/',store:'steam'};
assert.equal((await patch(first,{'__bad':game})).status,400);
assert.equal((await patch(first,{'st-1':game})).status,200);
const stale=await patch(second,{'ep-2':game});
assert.equal(stale.status,409);assert.equal(stale.data.games['st-1'].w,12.34);
assert.equal(stale.data.games['st-1'].img,'');assert.equal(stale.data.games['st-1'].url,'#');
assert.equal((await patch(second,{'ep-2':game},stale.data.revision)).status,200);
assert.deepEqual(Object.keys((await session(first)).data.games).sort(),['ep-2','st-1']);
assert.equal((await patch({...other,data:first.data},{'gp-1':game})).status,409);
assert.deepEqual((await session(other)).data.games,{});
assert.equal((await patch(first,{'st-1':null},2)).status,200);
assert.deepEqual(Object.keys((await session(second)).data.games),['ep-2']);
const cleared=await api('logout',{tag:first.data.tag},first.cookie);
assert.match(cleared.cookie,/Max-Age=0/);assert.equal((await session(first)).data.signedIn,false);
assert.equal((await patch(first,{'st-1':game})).status,401);
assert.equal((await session(second)).data.signedIn,true);
assert.equal((await patch(second,{'ep-2':null},3)).status,200);
assert.deepEqual((await session(second)).data.games,{});
// No body parsing for anonymous requests, invented session tokens or revoked sessions.
const raw=(cookie,body,headers={})=>worker.fetch(new Request(site+'/api/library/sync',{method:'POST',
  headers:{Origin:site,'X-ZD-Action':'library','Content-Type':'application/json',Cookie:cookie,...headers},body,duplex:'half'}),env);
assert.equal((await raw('','{')).status,401);
assert.equal((await raw(first.cookie,'{')).status,401);
assert.equal((await raw(second.cookie.replace(/\.[a-f0-9]{64}/,'.'+'c'.repeat(64)),'{')).status,401);
assert.equal((await raw(second.cookie,'{')).status,400);
assert.equal((await raw(second.cookie,'{}',{'content-length':'2097153'})).status,413);
const chunked=new ReadableStream({start(c){for(let i=0;i<33;i++)c.enqueue(new Uint8Array(65536));c.close()}});
assert.equal((await raw(second.cookie,chunked)).status,413);
const many=n=>Object.fromEntries(Array.from({length:n},(_,i)=>['gp-'+i,{title:'Test',ts:0,w:1}]));
const large=await patch(other,many(131));
assert.equal(large.status,200);assert.equal(large.data.revision,1);
assert.equal((await patch(other,many(131),1)).data.revision,1);
assert.equal((await patch(other,many(2000),1)).data.revision,2);
const overLimit=Object.fromEntries(Object.keys(many(501)).map(id=>[id,null]));
assert.equal((await patch(other,overLimit,2)).status,429);
assert.equal(Object.keys((await session(other)).data.games).length,2000);
const realNow=Date.now;
try{
  const now=realNow();Date.now=()=>now+61000;
  assert.equal((await patch(other,overLimit,2)).status,200);
}finally{Date.now=realNow}
await checkOidc({env,login,sign,patch,session});
let deniedKey;
env.LIBRARY_LIMIT.limit=async({key})=>{deniedKey=key;return {success:false}};
const burst=await raw(second.cookie,'{',{'cf-connecting-ip':'2001:db8::1','x-forwarded-for':'192.0.2.8'});
assert.equal(burst.status,429);assert.equal(burst.headers.get('retry-after'),'60');
assert.equal(deniedKey,'sync:2001:db8:0:0');
assert.equal((await session(second)).status,429);
console.log('OK: anonymous and revoked sessions before parsing, chunk limits, duplicate writes, atomic limits and retry.');
env.TG_LIMIT.limit=async()=>({success:false});
assert.equal((await login(sign(555))).status,429);
console.log('OK: signed Telegram login, replay, age, origin, limits, session isolation, two devices, conflicts, removal, logout.');
