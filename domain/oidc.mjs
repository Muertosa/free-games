import * as oauth from 'oauth4webapi';
import {sourceOf} from './network.mjs';
import {openLibrarySession} from './library.mjs';

const site='https://zerodrop.download';
const callback=site+'/api/library/oidc/callback';
const issuer='https://oauth.telegram.org';
const server={issuer,authorization_endpoint:issuer+'/auth',token_endpoint:issuer+'/token',
  jwks_uri:issuer+'/.well-known/jwks.json'};
const client={client_id:'8642250279',id_token_signed_response_alg:'RS256'};
const cookieName='__Host-zd-oidc';
const ttl=600;
const cookieAttrs='; Path=/; HttpOnly; Secure; SameSite=Lax';
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"};
const json=(value,status=200)=>Response.json(value,{status,headers});
const error=status=>json({error:status},status);

function back(section,success,clear=false,reason='retry'){
  const location=site+'/#zd-oidc-'+section+(success?'':'-'+reason);
  const response=new Response(null,{status:303,headers:{...headers,Location:location}});
  if(clear)response.headers.append('Set-Cookie',cookieName+'='+cookieAttrs+'; Max-Age=0');
  return response;
}
async function begin(request,env){
  if(request.method!=='GET')return error(405);
  // Fetch adds Sec-Fetch-Site on same-origin GETs, but usually omits Origin.
  const origin=request.headers.get('Origin'),fetchSite=request.headers.get('Sec-Fetch-Site');
  if((origin!==null&&origin!==site)||(fetchSite!==null&&fetchSite!=='same-origin')||
     request.headers.get('X-ZD-Action')!=='library')return error(403);
  const section=request.headers.get('X-ZD-Section');
  if(section!=='account'&&section!=='games')return error(400);
  if(!env.TELEGRAM_OIDC_CLIENT_SECRET)return error(503);
  if(!(await env.TG_LIMIT.limit({key:'oidc-start:'+sourceOf(request)})).success)return error(429);
  const state=oauth.generateRandomState(),verifier=oauth.generateRandomCodeVerifier(),nonce=oauth.generateRandomNonce();
  const url=new URL(server.authorization_endpoint);
  url.search=new URLSearchParams({client_id:client.client_id,redirect_uri:callback,response_type:'code',
    scope:'openid profile',state,nonce,code_challenge:await oauth.calculatePKCECodeChallenge(verifier),
    code_challenge_method:'S256'}).toString();
  const response=json({method:'oidc',url:url.href});
  const data=[state,verifier,nonce,section,Date.now()].join('.');
  response.headers.append('Set-Cookie',cookieName+'='+data+cookieAttrs+'; Max-Age='+ttl);
  return response;
}
async function complete(request,url,env){
  if(request.method!=='GET')return error(405);
  const cookie=request.headers.get('Cookie')?.split(/;\s*/).find(item=>item.startsWith(cookieName+'='));
  const values=cookie?.slice(cookieName.length+1).match(/^([\w-]{43})\.([\w-]{43})\.([\w-]{43})\.(account|games)\.(\d{13})$/);
  if(!values)return back('account',false,false,'missing');
  if(!env.TELEGRAM_OIDC_CLIENT_SECRET||url.search.length>8192)return back('account',false);
  const [,state,verifier,nonce,section,time]=values;
  if(url.searchParams.get('state')!==state)return back('account',false);
  const age=Date.now()-Number(time);
  if(age>=ttl*1000)return back(section,false,true,'expired');
  if(age<0||url.searchParams.has('error'))return back(section,false,true);
  if(!(await env.TG_LIMIT.limit({key:'oidc-return:'+sourceOf(request)})).success)return back(section,false,true);
  let id;
  try{
    const params=oauth.validateAuthResponse(server,client,url,state);
    const tokenResponse=await oauth.authorizationCodeGrantRequest(server,client,
      oauth.ClientSecretBasic(env.TELEGRAM_OIDC_CLIENT_SECRET),params,callback,verifier,{signal:AbortSignal.timeout(10000)});
    const result=await oauth.processAuthorizationCodeResponse(server,client,tokenResponse,{expectedNonce:nonce,requireIdToken:true});
    await oauth.validateApplicationLevelSignature(server,tokenResponse,{signal:AbortSignal.timeout(10000)});
    // The pairwise OIDC subject can differ from the Telegram ID used by existing lists.
    const claims=oauth.getValidatedIdTokenClaims(result);
    if(!claims||claims.exp*1000<=Date.now()||Date.now()-Number(time)>=ttl*1000)return back(section,false,true,'expired');
    id=claims.id;
    if(typeof id==='string'&&/^[1-9]\d{0,15}$/.test(id))id=Number(id);
    if(!Number.isSafeInteger(id)||id<=0)return back(section,false,true);
  }catch{return back(section,false,true)}
  const session=await openLibrarySession(env.LIBRARIES,id);
  const response=back(section,session.ok,true);
  if(session.ok)response.headers.append('Set-Cookie',session.headers.get('Set-Cookie'));
  return response;
}
export async function telegramOidc(request,env){
  const url=new URL(request.url);
  if(url.origin!==site)return error(404);
  if(url.pathname==='/api/library/oidc/begin'&&!url.search)return begin(request,env);
  if(url.pathname==='/api/library/oidc/callback')return complete(request,url,env);
  return error(404);
}
