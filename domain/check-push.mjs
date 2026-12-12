import {DatabaseSync} from 'node:sqlite';
import {createECDH,randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
import {GiveawayPush} from './push.mjs';
function keys(){
  const k=createECDH('prime256v1');k.generateKeys();
  return {publicKey:k.getPublicKey('base64url'),privateKey:k.getPrivateKey('base64url')};
}
let now=Date.now(),next=0;
const db=new DatabaseSync(':memory:');
const env={WEB_PUSH_VAPID:JSON.stringify({...keys(),subject:'https://zerodrop.download/'}),PUSH_LIMIT:{limit:async()=>({success:true})}};
const obj=new GiveawayPush({storage:{sql:{exec:(q,...args)=>db.prepare(q).all(...args)},transactionSync:fn=>fn(),
  setAlarm:async t=>{next=t},getAlarm:async()=>next}},env);
env.PUSHES={idFromName:a=>a,get:()=>({fetch:(u,init)=>obj.fetch(new Request(u,init))})};
const sub={endpoint:'https://fcm.googleapis.com/fcm/send/fixture',keys:{auth:randomBytes(16).toString('base64url'),p256dh:keys().publicKey}};
const origin='https://zerodrop.download';
const call=(action,s=sub,from=origin)=>{
  const body=JSON.stringify({action,subscription:s});
  return worker.fetch(new Request(origin+'/api/library/sync',{method:'POST',body,headers:{
    Origin:from,'Content-Type':'application/json','Content-Length':String(body.length),'X-ZD-Action':'push'}}),env);
};
let games=[{slug:'test',title:'Test',store:'Steam',published:'2026-01-01'}],status=201;
const original=globalThis.fetch,clock=Date.now;
let sent=[];
globalThis.fetch=async (u,init)=>{
  if(u.endsWith('/rules'))return Response.json({revision:2,rules:[{key:'hidden',ids:[]}]});
  if(u.endsWith('/catalog.json'))return Response.json({games});
  assert.equal(u,sub.endpoint);
  assert.equal(init.redirect,'manual');
  assert.match(init.headers.authorization,/^vapid t=/);
  assert.equal(init.headers['content-encoding'],'aes128gcm');
  assert.equal(init.body.byteLength,4096);
  sent.push(init.headers.topic);
  return new Response(null,{status});
};
Date.now=()=>now;
const tick=async()=>{now=next;next=0;await obj.alarm()};
try{
  assert.equal((await call('subscribe',sub,'https://example.org')).status,403);
  assert.equal((await call('subscribe',{...sub,endpoint:'https://example.org/'})).status,400);
  assert.equal((await call('subscribe')).status,204);
  assert.equal((await call('subscribe')).status,204);
  assert.equal(sent.length,0);
  await tick();assert.deepEqual(sent,['zd-start']);
  games[0].title='Renamed';
  games.push({title:'Hidden',slug:'hidden',store:'Test'},{title:'Expired',slug:'expired',store:'Test',expired:true});
  await tick();assert.equal(sent.length,1);
  games[0].published='2026-02-01';status=503;
  await tick();assert.equal(sent.length,2);
  status=201;await tick();assert.equal(sent[1],sent[2]);
  await tick();assert.equal(sent.length,3);
  assert.equal((await call('remove')).status,204);
  await tick();assert.equal(next,0);
  await call('subscribe');status=410;await tick();
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM devices').get().n,0);
  console.log('OK: encrypted welcome, no backlog, moderation, repeated campaigns, retry, deduplication, unsubscribe and expired endpoints.');
}finally{Date.now=clock;globalThis.fetch=original;db.close()}
