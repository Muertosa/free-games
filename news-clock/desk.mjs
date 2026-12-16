import {editorial,collectEditorial,saveMedia} from './editorial.mjs';
import {gamesPage,headlines,article,dtfURL,playableVideos} from './dtf.mjs';
import {picks} from './picks.mjs';

const hour=3600000,dtf={id:'dtf',name:'DTF'};
export const daily=12;
const identity=u=>u?.match(/^https:\/\/dtf\.ru\/games\/(\d+)-/)?.[1]||u;
const source=item=>dtfURL.test(item.u)?dtf:editorial;
// Time-limited playable releases get priority over interviews from the same feed.
const playable=item=>Number(/плейтест|открыт[а-яё]* (?:тест|бет)|демоверси|демо[- ]|ранний доступ|можно сыграть/iu.test(item.title));
function duplicate(item,known){
  return known.some(s=>{
    if(identity(s.u)===identity(item.u))return true;
    if(item.assets?.vid?.[0]&&s.vid?.includes(item.assets.vid[0]))return true;
    if(Math.abs(item.date-(s.sourceDate||s.date))>36*hour)return false;
    if(item.ref&&s.u.replace(/\/$/,'')===item.ref)return true;
    if(item.links?.some(url=>s.links?.some(v=>v.replace(/\/$/,'')===url.replace(/\/$/,''))))return true;
    const tokens=t=>new Set(t.toLowerCase().match(/[а-яёa-z0-9]{4,}/giu)||[]);
    const a=tokens(item.title),b=tokens(s.originalTitle||s.title);
    const common=[...a].filter(w=>b.has(w)).length;
    return common>=3&&common>=Math.min(a.size,b.size)*0.7;
  });
}
async function checkMedia(item,request,skip){
  const assets=item.assets;
  if(source(item)===dtf)assets.mp4=await playableVideos(assets.mp4,request);
  if(assets.vid.length&&!assets.mp4.length){
    const id=assets.vid[0];
    try{
      const data=await (await request('https://www.youtube.com/oembed?format=json&url='+encodeURIComponent('https://www.youtube.com/watch?v='+id))).json();
      if(skip.test(data.title))return false;
      if(data.type!=='video')assets.vid=[];
    }catch{assets.vid=[]}
  }
  const cover=await request(assets.images[0]);
  await cover.body?.cancel();
  return cover.headers.get('content-type')?.startsWith('image/');
}
function budgetAI(env,state){
  return {run:async(model,options)=>{
    const result=await env.AI.run(model,options);
    const u=result.usage;
    // Prefer actual usage. Round up both models' rates if the binding omits usage.
    state.neurons+=Number.isFinite(u?.neurons)?Math.ceil(u.neurons):u&&Number.isFinite(u.prompt_tokens+u.completion_tokens)
      ?Math.ceil(.032*u.prompt_tokens+.206*u.completion_tokens)
      :Math.ceil(.032*JSON.stringify(options.messages).length+.206*options.max_tokens);
    return result;
  }};
}
export async function runDesk(env,now,{request,skip,draft}){
  // Keep the existing public archive and queue in one KV record. Only this clock writes it.
  const key='steam',day=new Date(now).toISOString().slice(0,10);
  const state=await env.NEWS.get(key,'json')||{stories:[]};
  const known=[...picks,...state.stories];
  if(state.day!==day)Object.assign(state,{day,calls:0,attempted:[],editorialCalls:0,neurons:0});
  if(state.neurons===undefined){
    // Migration day only. Count already spent attempts from retired feeds too.
    for(const id of ['xbox','ps']){
      const old=await env.NEWS.get(id,'json');
      if(old?.day===day)state.calls+=old.calls||0;
    }
    state.neurons=state.calls*700;
  }
  state.history=(state.history||[]).filter(h=>now-h.at<48*hour).slice(-80);
  const log=(item,status)=>state.history.push({at:now,u:item.u,status});
  const channels=await Promise.allSettled([
    env.EDITORIAL_CHANNEL==='cybers'?collectEditorial(request,now):[],
    request(gamesPage).then(r=>r.text()).then(html=>headlines(html,now))
  ]);
  const counts=channels.map(r=>r.status==='fulfilled'?r.value.length:'unavailable');
  const pending=new Map();
  for(const entry of [...(state.queue||[]),...channels.flatMap(r=>r.value||[])]){
    if(now-entry.date>36*hour||state.attempted.includes(entry.u)||duplicate(entry,known))continue;
    if(state.history.some(h=>identity(h.u)===identity(entry.u)&&!h.status.startsWith('retry-')))continue;
    if(skip.test((entry.title+' '+(entry.text||'')).normalize('NFKC')))continue;
    pending.set(identity(entry.u),entry);
  }
  // Alternate when both sources have candidates. Refresh short-lived channel URLs every poll.
  const preferred=state.lastSource==='editorial'?dtf:editorial;
  const queue=state.queue=[...pending.values()].sort((a,b)=>
    Number(source(b)===preferred)-Number(source(a)===preferred)||playable(b)-playable(a)||b.date-a.date).slice(0,32);
  let reservedAt;
  async function finish(result){
    state.lastPoll={at:now,cybers:counts[0],dtf:counts[1],pending:queue.length,result};
    // KV accepts one write per second to the same key, even if AI rejects a topic immediately.
    if(reservedAt&&Date.now()-reservedAt<1100)
      await new Promise(resolve=>setTimeout(resolve,1100-(Date.now()-reservedAt)));
    await env.NEWS.put(key,JSON.stringify(state));
    return [result,state.lastPoll];
  }
  // Unused attempts roll forward inside the UTC day. Poll both feeds even if writing is paused.
  // Two failed reviews can borrow the next slot, never increase the daily cap.
  const recent=state.history.filter(h=>new Date(h.at).toISOString().startsWith(day)&&
    (h.status==='published'||h.status==='rejected')).slice(-2);
  const advance=recent.length===2&&recent.every(h=>h.status==='rejected');
  const unlocked=Math.min(daily,1+Math.floor(new Date(now).getUTCHours()/2)+Number(advance));
  if(state.calls>=daily||state.neurons>=7000)return finish('editorial daily-limit');
  if(!queue.length)return finish('editorial no-match');
  if(state.calls>=unlocked)return finish('editorial reserved');
  for(const card of queue.slice(0,4)){
    queue.shift();
    const src=source(card);
    let item;
    try{
      item=src===dtf?article(await (await request(card.u)).text(),card):card;
      if(!item||skip.test(item.text.normalize('NFKC'))){log(card,'filtered-content');continue}
      if(duplicate(item,known)){log(card,'duplicate');continue}
      if(!await checkMedia(item,request,skip)){log(card,'filtered-media');continue}
    }catch{
      const retry=state.history.filter(h=>h.u===card.u&&h.status==='retry-media').length<2;
      log(card,retry?'retry-media':'unavailable');
      if(retry)queue.push(card);
      continue;
    }
    state.calls++;
    state.lastSource=src.id;
    if(src===editorial)state.editorialCalls++;
    state.attempted.push(card.u);
    // Persist the reservation before the first inference. No retry loop on service failures.
    await env.NEWS.put(key,JSON.stringify(state));
    reservedAt=Date.now();
    try{
      const story=await draft({AI:budgetAI(env,state)},src,item);
      if(typeof story==='string'){log(card,story);return finish(src.id+' '+story)}
      const assets=src===editorial?await saveMedia(env.NEWS,request,item.assets):item.assets;
      state.stories=[{...story,...assets,date:now,sourceDate:item.date,originalTitle:item.title,
        u:item.u,source:src.name||'Zero Drop',links:item.links||[],label:'Смотреть видео',ai:true},
        ...state.stories].slice(0,18);
      log(card,'published');
      return finish(src.id+' '+story.title);
    }catch(e){
      console.warn('news draft unavailable',src.id,e.name);
      log(card,'processing-error');
      return finish(src.id+' processing-error');
    }
  }
  return finish('editorial media-skipped');
}
