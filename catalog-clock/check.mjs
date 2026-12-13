import assert from 'node:assert/strict';
import {generateKeyPairSync,verify} from 'node:crypto';
import clock,{refresh} from './worker.mjs';

const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const settings=JSON.stringify({id:42,installation:123,key:privateKey.export({format:'pem',type:'pkcs8'})});
const when=Date.UTC(2026,11,12,7,23);
const hour='2026-12-12T07:00:00Z';
const workflow='/repos/Muertosa/free-games/actions/workflows/catalog.yml';
let listed=[],posted=0,postStatus=204;
const original=globalThis.fetch;
try{
  globalThis.fetch=async(url,options)=>{
    const u=new URL(url);
    assert.equal(u.origin,'https://api.github.com');assert.equal(options.redirect,'manual');
    if(u.pathname==='/app/installations/123/access_tokens'){
      const [claims64,payload64,sig64]=options.headers.Authorization.replace(/^Bearer /,'').split('.');
      assert(verify('RSA-SHA256',Buffer.from(claims64+'.'+payload64),publicKey,Buffer.from(sig64,'base64url')));
      const claims=JSON.parse(Buffer.from(payload64,'base64url'));
      assert.equal(claims.iss,'42');assert(claims.exp>Math.floor(Date.now()/1000));
      assert.deepEqual(JSON.parse(options.body),{repositories:['free-games'],permissions:{actions:'write'}});
      return Response.json({token:'test-installation-token',permissions:{actions:'write'}});
    }
    assert.equal(options.headers.Authorization,'Bearer test-installation-token');
    if(u.pathname===workflow+'/runs'){
      assert.equal(u.searchParams.get('branch'),'main');assert.equal(u.searchParams.get('created'),'>='+hour);
      return Response.json({workflow_runs:listed});
    }
    assert.equal(u.pathname,workflow+'/dispatches');
    assert.deepEqual(JSON.parse(options.body),{ref:'main',inputs:{schedule_hour:hour}});
    posted++;return new Response(null,{status:postStatus});
  };
  assert.equal(await refresh(when,settings),'Dispatched '+hour);
  listed=[{display_title:'Zero Drop hourly '+hour}];
  assert.equal(await refresh(when,settings),'Already dispatched '+hour);assert.equal(posted,1);
  let calls=0;
  let newsCalls=0;
  const env={NEWS_CLOCK:{run(){newsCalls++}},BACKUP_CLOCK:{run(){calls++}},GITHUB_APP:settings};
  await clock.scheduled({scheduledTime:Date.UTC(2026,11,12,7,35)},env);
  assert.equal(newsCalls,1);assert.equal(calls,1);assert.equal(posted,1);
  listed=[];
  await assert.rejects(clock.scheduled({scheduledTime:Date.UTC(2026,11,12,7,17)},
    {...env,BACKUP_CLOCK:{run(){throw Error('offline')}}}),/offline/);
  assert.equal(posted,2);
  listed=[];postStatus=403;
  await assert.rejects(refresh(when,settings),/HTTP 403/);
  postStatus=302;await assert.rejects(refresh(when,settings),/HTTP 302/);
  console.log('OK: scoped installation token, signed JWT, hourly dispatch, replay and denied dispatch');
}finally{globalThis.fetch=original}
