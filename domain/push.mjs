import {buildPushPayload} from '@block65/webcrypto-web-push';
import {sourceOf} from './network.mjs';
import {source} from '../scripts/public-site.mjs';
import '../visibility.js';

const site='https://zerodrop.download',period=600000;
const answer=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
const id=g=>g.slug+'|'+(g.published||g.day||'');
const expires=g=>Date.parse(g.end||(g.day?g.day+'T21:00Z':''))||0;
function provider(endpoint){
  if(typeof endpoint!=='string'||endpoint.length>2048)return false;
  const u=new URL(endpoint);
  if(u.href!==endpoint||u.protocol!=='https:'||u.port||u.username||u.password||u.hash)return false;
  if(u.hostname==='fcm.googleapis.com')return /^\/(?:fcm\/send|wp)\/[\w:.-]+$/.test(u.pathname)&&!u.search;
  if(u.hostname==='updates.push.services.mozilla.com')return /^\/wpush\/v[12]\/[\w=-]+$/.test(u.pathname)&&!u.search;
  if(u.hostname==='web.push.apple.com')return /^\/[\w-]+$/.test(u.pathname)&&!u.search;
  return /^[a-z0-9-]+\.notify\.windows\.com$/.test(u.hostname)&&u.pathname==='/w'&&u.search.startsWith('?token=');
}
export async function pushApi(request,env){
  const u=new URL(request.url);
  if(u.origin!==site||u.search||u.pathname!=='/api/library/sync')return answer(404);
  if(request.method!=='POST')return answer(405);
  if(request.headers.get('Origin')!==site||request.headers.get('X-ZD-Action')!=='push'||
     request.headers.get('Content-Type')!=='application/json')return answer(403);
  if(!env.WEB_PUSH_VAPID)return answer(503);
  if(!(await env.PUSH_LIMIT.limit({key:sourceOf(request)})).success)return answer(429);
  const bytes=Number(request.headers.get('Content-Length'));
  if(!bytes||bytes>4096)return answer(413);
  let sub,action;
  try{
    const body=await request.json();
    action=body.action;
    if(action!=='subscribe'&&action!=='remove')return answer(400);
    const {endpoint,keys}=body.subscription;
    if(!provider(endpoint)||!/^B[\w-]{86}$/.test(keys.p256dh)||!/^[\w-]{22}$/.test(keys.auth))return answer(400);
    const raw=Uint8Array.from(atob(keys.p256dh.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
    await crypto.subtle.importKey('raw',raw,{name:'ECDH',namedCurve:'P-256'},false,[]);
    sub={endpoint,keys:{auth:keys.auth,p256dh:keys.p256dh}};
  }catch{return answer(400)}
  const space=env.PUSHES;
  return space.get(space.idFromName('giveaways')).fetch('https://push.internal/'+action,{method:'POST',body:JSON.stringify(sub)});
}

export async function activeGames(now){
  const {origin,testFor,validate}=globalThis.ZDVisibility;
  const get=async url=>{
    const r=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw Error((url.endsWith('/rules')?'rules':'catalog')+'-'+r.status);
    return r.json();
  };
  const [catalog,rules]=await Promise.all([get(source+'catalog.json'),get(origin+'/rules')]);
  const hidden=testFor(validate(rules).rules);
  if(!catalog.games?.length||rules.revision<(catalog.moderation?.revision||0))throw Error('Incomplete feed');
  return catalog.games.filter(g=>g.title&&g.store&&!hidden(g)&&!g.expired&&!g.mystery&&/^[a-z0-9-]+$/.test(g.slug)&&
    (!(g.end||g.day)||expires(g)>now));
}

export class GiveawayPush {
  constructor(ctx,env){
    this.storage=ctx.storage;
    this.sql=ctx.storage.sql;
    this.vapid=JSON.parse(env.WEB_PUSH_VAPID);
    this.sql.exec('CREATE TABLE IF NOT EXISTS devices (endpoint TEXT PRIMARY KEY, sub TEXT, cursor INTEGER, welcome INTEGER, retry INTEGER, failures INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS campaigns (seq INTEGER PRIMARY KEY, offer TEXT UNIQUE)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS state (k INTEGER PRIMARY KEY, checked INTEGER, active TEXT)');
  }
  async refresh(){
    if(!this.refreshing)this.refreshing=activeGames(Date.now()).then(games=>{
      this.storage.transactionSync(()=>{
        const active=games.map(g=>{
          const offer=id(g);
          this.sql.exec('INSERT OR IGNORE INTO campaigns (offer) VALUES (?)',offer);
          const [{seq}]=this.sql.exec('SELECT seq FROM campaigns WHERE offer=?',offer);
          return {seq,title:g.title.slice(0,120),store:g.store.slice(0,48),slug:g.slug,end:expires(g)};
        });
        this.sql.exec('INSERT OR REPLACE INTO state VALUES (1,?,?)',Date.now(),JSON.stringify(active));
      });
    }).finally(()=>{this.refreshing=null});
    return this.refreshing;
  }
  async fetch(request){
    const sub=await request.json(),value=JSON.stringify(sub);
    if(new URL(request.url).pathname.endsWith('/remove')){
      this.sql.exec('DELETE FROM devices WHERE endpoint=? AND sub=?',sub.endpoint,value);
      return answer(204);
    }
    const [state]=this.sql.exec('SELECT checked FROM state');
    if(!state||Date.now()-state.checked>=period){
      try{await this.refresh()}catch(e){
        const code=/^(rules|catalog)-\d{3}$/.test(e.message)?e.message:e.name==='TypeError'?'network':'snapshot';
        return new Response(null,{status:503,headers:{'X-ZD-Feed':code}});
      }
    }
    const now=Date.now(),first=now+20000;
    const next=await this.storage.getAlarm();
    if(!next||next>first)await this.storage.setAlarm(first);
    const [{cursor}]=this.sql.exec('SELECT COALESCE(MAX(seq),0) AS cursor FROM campaigns');
    this.sql.exec('INSERT OR IGNORE INTO devices VALUES (?,?,?,?,0,0)',sub.endpoint,value,cursor,first);
    return answer(204);
  }
  async deliver(row,active){
    const now=Date.now(),hello=!!row.welcome;
    const games=hello?[]:active.filter(g=>g.seq>row.cursor&&(!g.end||g.end>now));
    const cursor=games.reduce((n,g)=>Math.max(n,g.seq),row.cursor);
    if(!hello&&!games.length){
      this.sql.exec('UPDATE devices SET cursor=(SELECT MAX(seq) FROM campaigns) WHERE sub=?',row.sub);
      return;
    }
    const data=hello?{welcome:true}:{count:games.length,games:games.slice(0,3),seq:cursor};
    const ttl=hello?300:Math.max(1,Math.min(21600,...games.filter(g=>g.end).map(g=>Math.floor((g.end-now)/1000))));
    let status=0;
    try{
      const sub=JSON.parse(row.sub);
      const init=await buildPushPayload({data,options:{ttl,topic:hello?'zd-start':'zd-'+cursor}},sub,this.vapid);
      const r=await fetch(sub.endpoint,{...init,redirect:'manual',signal:AbortSignal.timeout(10000)});
      status=r.status;
      await r.body?.cancel();
    }catch{/* Retry transient delivery failures without logging endpoint URLs. */}
    if(status===404||status===410)this.sql.exec('DELETE FROM devices WHERE endpoint=? AND sub=?',row.endpoint,row.sub);
    else if(status>=200&&status<300)this.sql.exec('UPDATE devices SET cursor=?,welcome=0,retry=0,failures=0 WHERE endpoint=? AND sub=?',cursor,row.endpoint,row.sub);
    else this.sql.exec('UPDATE devices SET failures=failures+1,retry=? WHERE endpoint=? AND sub=?',
      now+Math.min(3600000,60000*2**row.failures),row.endpoint,row.sub);
  }
  async alarm(){
    if(!Array.from(this.sql.exec('SELECT 1 FROM devices LIMIT 1')).length)return;
    const now=Date.now();
    await this.storage.setAlarm(now+period);
    let [state]=this.sql.exec('SELECT * FROM state');
    if(!state||now-state.checked>=period){
      await this.refresh();
      [state]=this.sql.exec('SELECT * FROM state');
    }
    const active=JSON.parse(state.active);
    const ready='SELECT * FROM devices WHERE (welcome>0 OR cursor<(SELECT MAX(seq) FROM campaigns))';
    const rows=Array.from(this.sql.exec(ready+' AND retry<=? AND welcome<=? LIMIT 12',now,now));
    for(let i=0;i<rows.length;i+=4)await Promise.all(rows.slice(i,i+4).map(row=>this.deliver(row,active)));
    const [next]=this.sql.exec('SELECT MIN(MAX(retry,welcome)) AS due FROM ('+ready+')');
    const due=Math.min(next?.due??Infinity,state.checked+period);
    // A concurrent subscription may already have scheduled an earlier wake-up.
    if(due<(await this.storage.getAlarm()??Infinity))await this.storage.setAlarm(Math.max(Date.now()+1500,due));
  }
}
