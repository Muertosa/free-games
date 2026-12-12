// Mock only Telegram's network endpoints. Exercise the Worker, cookies, PKCE and real signatures.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import worker from './worker.mjs';

export async function checkOidc({env,login,patch,session}){
  const site='https://zerodrop.download', issuer='https://oauth.telegram.org', client='8642250279';
  const base=site+'/api/library/oidc/',callback=base+'callback';
  const request=(url,options={})=>worker.fetch(new Request(url,options),env);
  const headers={'Sec-Fetch-Site':'same-origin','X-ZD-Action':'library','X-ZD-Section':'account'};
  const start=(section='account')=>request(base+'begin',{headers:{...headers,'X-ZD-Section':section}});
  assert.equal((await request(base+'begin')).status,403);
  assert.equal((await request(base+'begin',{headers:{...headers,'Sec-Fetch-Site':'cross-site'}})).status,403);
  assert.equal((await request(base+'begin',{headers:{...headers,Origin:'https://example.org'}})).status,403);
  assert.equal((await request(base+'begin',{method:'POST',headers})).status,405);
  assert.equal((await start()).status,503);
  const old=await login(789);
  const games=Object.fromEntries(Array.from({length:131},(_,i)=>['st-'+i,
    {title:'Fixture '+i,w:i===130?3.66:18,ts:123456,store:'steam'}]));
  assert.equal((await patch(old,games)).status,200);

  const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,
    publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const jwk={...await crypto.subtle.exportKey('jwk',keys.publicKey),alg:'RS256',kid:'fixture',use:'sig'};
  const pack=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  env.TELEGRAM_OIDC_CLIENT_SECRET='fixture-oidc-secret';
  const originalFetch=globalThis.fetch;
  try{
    async function roundtrip(options={}){
      const section=options.section||'account';
      const begin=await start(section);
      const cookie=begin.headers.get('Set-Cookie');
      assert.match(cookie,/HttpOnly; Secure; SameSite=Lax; Max-Age=600/);
      const {url,method}=await begin.json();
      const auth=new URL(url),q=auth.searchParams;
      assert.equal(auth.origin,issuer);assert.equal(method,'oidc');
      assert.equal(q.get('scope'),'openid profile');assert.equal(q.get('redirect_uri'),callback);
      assert.equal(q.get('client_id'),client);assert.equal(q.get('code_challenge_method'),'S256');
      let exchanges=0;
      globalThis.fetch=async (url,init)=>{
        if(String(url)===issuer+'/.well-known/jwks.json')return Response.json({keys:[jwk]});
        assert.equal(String(url),issuer+'/token');
        assert.equal(init.method,'POST');assert.equal(init.body.get('code'),'test-code');
        assert.equal(init.body.get('redirect_uri'),callback);
        const authHeader=new Headers(init.headers).get('authorization');
        assert.match(authHeader,/^Basic /);
        assert.equal(decodeURIComponent(Buffer.from(authHeader.slice(6),'base64').toString()),client+':fixture-oidc-secret');
        assert.equal(createHash('sha256').update(init.body.get('code_verifier')).digest('base64url'),q.get('code_challenge'));
        exchanges++;
        const now=Math.floor(Date.now()/1000);
        const claims={iss:issuer,aud:client,sub:'separate-pairwise-subject',id:789,
          iat:now,exp:now+120,nonce:q.get('nonce'),...options.claims};
        const data=pack({alg:'RS256',kid:jwk.kid})+'.'+pack(claims);
        const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,Buffer.from(data));
        if(options.badSignature)new Uint8Array(signature)[0]^=1;
        const token=data+'.'+Buffer.from(signature).toString('base64url');
        return Response.json({access_token:'fixture-access',token_type:'Bearer',id_token:token});
      };
      const finish=await request(callback+'?'+new URLSearchParams({state:q.get('state'),...options.params||{code:'test-code'}}),
        {headers:{Cookie:options.missing?'':cookie.split(';')[0].replace(/\d{13}$/,t=>String(Number(t)-(options.age||0)))}});
      assert.equal(finish.status,303);
      assert.equal(finish.headers.get('Location'),site+'/#zd-oidc-'+section+(options.reason?'-'+options.reason:options.failure?'-retry':''));
      const sessionCookie=finish.headers.getSetCookie().find(s=>s.startsWith('__Host-zd-library='));
      if(!options.missing&&options.params?.state!=='different')assert.match(finish.headers.getSetCookie()[0],/Max-Age=0/);
      if(options.failure){assert.equal(sessionCookie,undefined);return exchanges}
      const saved=(await session({cookie:sessionCookie})).data.games;
      assert.equal(Object.keys(saved).length,131);
      assert.equal(Object.values(saved).reduce((sum,g)=>sum+Math.round(g.w*100),0),234366);
      assert.deepEqual(saved,(await session(old)).data.games);
      return exchanges;
    }
    assert.equal(await roundtrip(),1);
    assert.equal(await roundtrip({age:590000}),1);
    assert.equal(await roundtrip({age:600000,section:'games',failure:true,reason:'expired'}),0);
    assert.equal(await roundtrip({age:-60000,failure:true}),0);
    assert.equal(await roundtrip({missing:true,failure:true,reason:'missing'}),0);
    assert.equal(await roundtrip({failure:true,claims:{exp:Math.floor(Date.now()/1000)-120}}),1);
    const bad=await request(callback+'?state=invalid');
    assert.equal(bad.status,303);assert.equal(bad.headers.get('Set-Cookie'),null);
    assert.equal(await roundtrip({section:'games',claims:{id:'789'}}),1);
    assert.equal(await roundtrip({failure:true,params:{error:'access_denied'}}),0);
    assert.equal(await roundtrip({failure:true,params:{code:'test-code',state:'different'}}),0);
    assert.equal(await roundtrip({failure:true,badSignature:true}),1);
    assert.equal(await roundtrip({failure:true,claims:{nonce:'different'}}),1);
    assert.equal(await roundtrip({failure:true,claims:{id:undefined}}),1);
    assert.equal(await roundtrip({failure:true,claims:{aud:'unrelated-client'}}),1);
  }finally{globalThis.fetch=originalFetch;delete env.TELEGRAM_OIDC_CLIENT_SECRET}
  console.log('OK: OIDC callback and existing sessions share 131 synthetic games and 234366 cents by Telegram ID.');
}
