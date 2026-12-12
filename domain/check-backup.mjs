import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker,{GameLibrary} from './worker.mjs';
import {register,scheduled} from './backup.mjs';
const id='c'.repeat(64),db=new DatabaseSync(':memory:'),store=new Map(),values=new Map();
const ctx={id,storage:{sql:{exec:(q,...args)=>db.prepare(q).all(...args)},get:k=>store.get(k),put:(k,v)=>store.set(k,v)}};
const kv={
  async list({prefix}){return {list_complete:true,keys:Array.from(values.values()).filter(k=>k.name.startsWith(prefix))}},
  async put(name,data,opts){values.set(name,{name,data,...opts})}
};
const obj=new GameLibrary(ctx,{BACKUPS:kv});
const env={BACKUPS:kv,LIBRARIES:{idFromString:x=>x,get:x=>{assert.equal(x,id);return {fetch:(u,o)=>obj.fetch(new Request(u,o))}}}};
db.exec("INSERT INTO sessions VALUES ('private',9999999999999)");
db.exec(`INSERT INTO games VALUES ('gp-1','{"w":14.99,"ts":100,"title":"Test"}')`);
await register(ctx,kv);
const run=(days=0)=>scheduled({scheduledTime:Date.UTC(2026,11,12+days)},env);
await run();await run();
assert.equal(values.size,2);
const first=values.get('v1:2026-12-12:'+id);
assert.equal(first.expirationTtl,2592000);
const data=JSON.parse(new TextDecoder().decode(first.data));
assert.deepEqual(Object.keys(data).sort(),['created','format','games','revision']);
assert.equal(data.games['gp-1'].w,14.99);
db.exec('DELETE FROM games');
const put=kv.put;
kv.put=()=>{throw Error()};
await assert.rejects(run(1));
kv.put=put;await run(1);assert.equal(values.size,3);
assert.equal(values.get(first.name),first);
assert.equal((await worker.fetch(new Request('https://zerodrop.download/api/library/backup',{method:'POST'}),env)).status,404);
console.log('OK: private snapshots, TTL, daily deduplication, deletion history, retry, no public route.');
import {recover} from './recover.mjs';
assert.deepEqual((await recover(data)).taken,data.games);
await assert.rejects(recover({...data,format:0}));
let alarmAt;
ctx.storage.transactionSync=fn=>fn();
ctx.storage.setAlarm=t=>{alarmAt=t};
ctx.storage.delete=k=>store.delete(k);
const checkTime=Date.UTC(2026,11,14,12);
const originalNow=Date.now;
Date.now=()=>checkTime;
try{
  db.exec('UPDATE meta SET revision=3');
  const response=await obj.fetch(new Request('https://library.internal/logout',{method:'POST',
    body:JSON.stringify({session:'private',scope:'erase',revision:3})}));
  assert.equal(response.status,200);assert(alarmAt>checkTime);
  await run(2);assert.equal(values.size,3);
  kv.delete=async()=>{throw Error('KV outage')};
  await obj.alarm();
  assert(alarmAt>=checkTime+3600000);
  assert(values.has('account:'+id));
  kv.delete=async key=>values.delete(key);
  values.set('account:someone-else',{});
  values.set('v1:2026-12-12:someone-else',{});
  await obj.alarm();
  assert.deepEqual([...values.keys()],['account:someone-else','v1:2026-12-12:someone-else']);
  assert.equal(store.has('backupRegistered'),false);
  let background;
  ctx.waitUntil=promise=>{background=promise};
  const session='f'.repeat(64);
  db.prepare('INSERT INTO sessions VALUES (?,?)').run(session,checkTime+60000);
  const synced=await obj.fetch(new Request('https://library.internal/sync',{method:'POST',
    headers:{'X-ZD-Session':session},body:JSON.stringify({tag:session.slice(0,32),revision:0,changes:{'gp-42':{w:2.99,title:'New',ts:42}}})}));
  assert.equal(synced.status,200);
  await background;
  assert(values.has('account:'+id));
  console.log('OK: delayed backup purge, other accounts preserved and re-registration.');
}finally{Date.now=originalNow}
