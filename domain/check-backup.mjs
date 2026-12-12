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
