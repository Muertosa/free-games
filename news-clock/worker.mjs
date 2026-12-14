import {block,sizeGuide,inventory,writer,writingBrief,reviewBrief,completeDraft} from './article.mjs';
import {steam,collectSteam,isNewAnnouncement} from './steam.mjs';
import {editorial,collectEditorial,cleanDraft,saveMedia} from './editorial.mjs';
import {picks} from './picks.mjs';
import {gameLinks} from './game-links.mjs';
// This Worker has no public URL and no user data.
export const sources=[
  {id:'xbox',limit:2,name:'Xbox Wire',base:'https://news.xbox.com/en-us/',images:'xboxwire.thesourcemediaassets.com'},
  {id:'ps',limit:1,name:'PlayStation.Blog',base:'https://blog.playstation.com/',images:'blog.playstation.com'}
];
const model='@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const skip=/\b(anime|manga|hentai|TMNT|turtles|gacha|genshin|honkai|naruto|one piece|dragon ball|bleach|persona|zenless zone|wuthering waves|pokemon|pokémon|yugioh|demon slayer|sword art online|my hero academia|jujutsu kaisen|final fantasy|blue archive|sailor moon|digimon|next week on xbox|share of the week|top downloads|giveaway|roundup|new xbox announcements|highlights|playstation plus|game pass|sweepstakes)\b|аниме|манга|гача|^\[Asia\]/i;
function plain(s){
  return s.replace(/<!\[CDATA\[|\]\]>/g,'').replace(/<[^>]*>/g,' ')
    .replace(/&#(x[\da-f]+|\d+);/gi,(_,n)=>String.fromCodePoint(Math.min(0x10ffff,parseInt(n.replace(/^x/i,'0x')))))
    .replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim()
}
async function request(url){
  const res=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(12000),headers:{Accept:url.endsWith('/feed/')?'application/rss+xml, application/xml, text/xml':'*/*','User-Agent':'ZeroDrop NewsReader/1.0 (+https://zerodrop.download/news/)'}});
  if(!res.ok)throw Error('HTTP '+res.status+' '+new URL(url).hostname+' '+(url.endsWith('feed/')?'feed':'media'));
  return res
}
export function candidates(xml,src,now){
  const found=[];
  for(const item of xml.split('<item>').slice(1,16)){
    const u=item.match(/<link>([^<]+)<\/link>/)?.[1];
    if(!u?.startsWith(src.base)||!/^20\d\d\/\d\d\/\d\d\/[a-z0-9-]+\/$/i.test(u.slice(src.base.length)))continue;
    const date=Date.parse(item.match(/<pubDate>([^<]+)/)?.[1]);
    if(!Number.isFinite(date)||date>now||now-date>7*86400000)continue;
    const title=plain(item.match(/<title>(.*?)<\/title>/s)?.[1]||'');
    const body=item.split('<content:encoded>')[1]?.split('</content:encoded>')[0]||'';
    const text=plain(body.slice(0,64000).replace(/<li\b[^>]*>/gi,' • ')).replace(/https?:\/\/\S+/g,' ').slice(0,6000);
    if(!title||text.length<140||skip.test(title+' '+text))continue;
    found.push({u,date,title,text,links:gameLinks(body)})
  }
  return found.sort((a,b)=>b.date-a.date)
}
export function media(html,src){
  const cover=html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)/i)?.[1]?.replaceAll('&amp;','&');
  const valid=s=>s?.startsWith('https://'+src.images+'/')&&/\.(?:png|webp|jpe?g)(?:\?|$)/i.test(s);
  if(!valid(cover))return null;
  const article=(html.split('<article')[1]||html).split('</article>')[0];
  const id=article.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?v=|embed\/))([\w-]{11})(?![\w-])/)?.[1];
  const mp4=[...new Set(article.match(/https:\/\/blog\.playstation\.com\/uploads\/[\w/-]+\.mp4\b/g)||[])].slice(0,2);
  if(!id&&!mp4.length)return null;
  const images=[cover];
  for(const m of article.matchAll(/<img[^>]*?\bsrc="(https:[^"]+)"/g)){
    const s=m[1].replaceAll('&amp;','&');
    if(valid(s)&&!/-\d{2,3}x\d+\./.test(s)&&!images.some(t=>t.split('?')[0]===s.split('?')[0]))images.push(s);
    if(images.length===3)break;
  }
  return {images,mp4,vid:id?[id]:[]}
}
export function parse(text,item){
  if(typeof text!=='string')return null;
  const lines=text.split(/\n+/).map(s=>s.trim()).filter(Boolean);
  if(!lines.length)return null;
  // Some drafts put the headline and introduction on a single line.
  const joined=lines[0].match(/^(.{15,150}?)\.\s+(.{20,})$/);
  if(joined&&lines[0].length>150)lines.splice(0,1,joined[1],joined[2]);
  if(lines.length===3&&!/[а-яё]{2}/i.test(lines[0])){
    // Some drafts start with the game's name alone. Promote an actual event sentence.
    const lead=lines[1].match(/^([^.!?]{15,110})\.\s+(.{35,})$/);
    if(lead&&lead[1].includes(lines[0])){lines[0]=lead[1];lines[1]=lead[2]}
  }
  if(lines.length<2||lines.length>32||text.length>5200)return null;
  lines[0]=lines[0].replace(/^#{1,3}\s+/,'').replaceAll('**','');
  if(lines[0].length<15||lines[0].length>150||/[#*]/.test(lines[0]))return null;
  let emphasis=0;
  const body=lines.slice(1).map(l=>{
    let marked=false;
    return l.replace(/^(?:[•–—]|\d{1,2}[.)])\s+/,'- ').replace(/^#{1,4}\s+/,'## ')
      .replace(/\*\*([^*]+)\*\*/g,(whole,part)=>{
        if(marked||emphasis>=5||part.length>65)return part;
        marked=true;emphasis++;return whole;
      });
  });
  const blocks=body.map(block);
  if(blocks.some(b=>!b)||blocks[0].kind!=='paragraph'||blocks.at(-1).kind==='heading')return null;
  if(blocks.some(({kind,parts})=>{
    const t=parts.join('');
    return t.length<(kind==='paragraph'?20:4)||t.length>(kind==='heading'?100:660)||/[#*]/.test(t);
  }))return null;
  if(lines.some(l=>/заголовок:|абзац\s*\d*:|https?:|www\.|[\u0000-\u001f<>{}\[\]@\x60]|сегодня|вчера|завтра|подписывайтесь/i.test(l))||skip.test(text))return null;
  if(!/[а-яё]{2}/i.test(lines[0])||!/[а-яё]{2}/i.test(body[0]))return null;
  const {features,rich}=sizeGuide(item.text);
  const items=blocks.filter(b=>b.kind==='item').length;
  if(features>=4&&(items<3||body.join(' ').split(/\s+/).length<50))return null;
  if(rich&&blocks.length<3)return null;
  // Require an explicit action or change. Reject bare lists and noun-only headlines.
  const words=lines[0].toLowerCase().match(/[а-яё]+/g)||[];
  const action=/^(?:можно|будет|будут|доступ(?:на|но|ен|ны)|выш(?:ел|ла|ло|ли)|[а-яё]{2,}(?:ли|ла|ло|ил|ал|ял|ул|ет|ёт|ют|ят|ут|ит|ат|лись|лась|лось|лся|ется|ётся|ются|утся|ится|ятся))$/;
  if(!words.some(word=>action.test(word)))return null;
  const numbers=new Set((item.title+' '+item.text).match(/\d+/g));
  if((text.match(/\d+/g)||[]).some(n=>!numbers.has(n)))return null;
  return {title:lines[0],body}
}
export async function refresh(env,src,now){
  const day=new Date(now).toISOString().slice(0,10);
  // Share one bucket, including attempts already spent before a feed switch.
  const bucket=src===editorial?steam.id:src.id;
  const state=await env.NEWS.get(bucket,'json')||{stories:[]};
  if(state.day!==day)Object.assign(state,{day,calls:0,attempted:[],editorialCalls:0});
  // Count any earlier spending above a publisher’s allocation after changing the split.
  let budget=src.limit;
  if(src===steam||src===editorial){
    const usage=await Promise.all(sources.map(s=>env.NEWS.get(s.id,'json')));
    usage.forEach((v,i)=>{if(v?.day===day)budget-=Math.max(0,v.calls-sources[i].limit)});
  }
  // Keep four attempts for late-breaking editorial stories until 20:00 UTC.
  if(src===steam&&env.EDITORIAL_CHANNEL==='cybers'&&new Date(now).getUTCHours()<20)
    budget=Math.min(budget,1+(state.editorialCalls||0));
  if(state.calls>=budget)return 'daily-limit';
  const entries=src===editorial?await collectEditorial(request,now).catch(()=>null)
    :src===steam?await collectSteam(request,now):candidates(await (await request(src.base+'feed/')).text(),src,now);
  if(!entries)return 'feed-unavailable';
  const known=[...picks,...state.stories];
  const available=entries.filter(c=>(src!==steam||isNewAnnouncement(c,known))
    &&!skip.test((c.title+' '+c.text).normalize('NFKC'))&&!state.attempted.includes(c.u)
    &&!known.some(s=>s.u===c.u||(c.ref&&s.u.replace(/\/$/,'')===c.ref&&Math.abs(c.date-s.date)<36*3600000)));
  for(const item of available.slice(0,4)){
    state.attempted.push(item.u);
    let assets;
    try{
      assets=item.assets||media(await (await request(item.u)).text(),src);
      if(!assets||assets.vid.length&&known.some(s=>s.vid?.includes(assets.vid[0])))continue;
      if(assets.vid.length){
        const oembed=await (await request('https://www.youtube.com/oembed?format=json&url='+encodeURIComponent('https://www.youtube.com/watch?v='+assets.vid[0]))).json();
        if(oembed.type!=='video'||skip.test(oembed.title))continue;
      }
      const cover=await request(assets.images[0]);
      await cover.body?.cancel();
      if(!cover.headers.get('Content-Type')?.startsWith('image/'))continue;
    }catch(error){console.warn('media unavailable',src.id,error.name);continue}
    state.calls++;
    if(src===editorial)state.editorialCalls=(state.editorialCalls||0)+1;
    // Persist the attempt even if inference fails. At most one extraction, one draft and one review per invocation.
    await env.NEWS.put(bucket,JSON.stringify(state));
    const channel=src===editorial;
    const notes=await env.AI.run(model,{temperature:0.1,max_tokens:650,messages:[
      {role:'system',content:inventory},
      {role:'user',content:channel?item.text:item.title+'\n'+item.text}
    ]});
    if(typeof notes.response!=='string'||!notes.response||notes.response.includes('SKIP'))return 'filtered-topic';
    const result=await env.AI.run(model,{temperature:0.25,max_tokens:1400,messages:[
      {role:'system',content:writer},{role:'user',content:writingBrief(item,notes.response)}
    ]});
    const story=parse(result.response,item);
    if(!story)return 'filtered-format';
    if(!cleanDraft(story))return 'filtered-signature';
    if(!completeDraft(item.text,story))return 'filtered-details';
    const words=src===editorial?/[a-zа-яё][a-zа-яё\d-]{2,}/ig:/[a-z][a-z]+/ig;
    if(!story.title.match(words)?.some(w=>(channel?item.text:item.title).toLowerCase().includes(w.toLowerCase())))return 'filtered-title';
    if(/можно пройти (?:хоррор-)?сюжет|предстоит исследовать и|уникальный игровой опыт/i.test(result.response))return 'filtered-wording';
    const game=story.title.match(/^(.+?) выпус(?:тил[аи]?|кает) (?:\S+ )?(?:мод|сборк)/i)?.[1];
    if(game&&item.text.toLowerCase().includes('для '+game.toLowerCase()))return 'filtered-attribution';
    story.body=story.body.map(s=>s.startsWith('## ')||/[.!?…»]$/.test(s)?s:s+'.');
    const review=await env.AI.run(model,{temperature:0,max_tokens:10,messages:[
      {role:'system',content:reviewBrief+' Compare each feature in the source list, including capabilities inside each point. A list of nouns without the described interactions is incomplete. If the player can trade, craft, record, or interact in a specific way in the source and the draft skips this, return NO.'},
      {role:'user',content:JSON.stringify({source:item.title+' '+item.text,draft:story})}
    ]});
    if(review.response?.trim()!=='YES')return 'rejected';
    if(src===editorial)assets=await saveMedia(env.NEWS,request,assets);
    const label=src===sources[0]&&/podcast/i.test(item.title)?'Подкаст Xbox':'Смотреть видео';
    const dates=channel?{sourceDate:item.date,date:now}:{date:item.date};
    state.stories=[{...story,...assets,...dates,links:item.links||[],u:item.u,source:src.name,label,ai:true},...state.stories]
      .sort((a,b)=>b.date-a.date).slice(0,12);
    await env.NEWS.put(bucket,JSON.stringify(state));
    return story.title;
  }
  if(available.length){
    await env.NEWS.put(bucket,JSON.stringify(state));
    if(src===editorial)return 'media-skipped';
  }
  return 'no-match'
}
async function primary(env,now){
  if(env.EDITORIAL_CHANNEL==='cybers'){
    const result=await refresh(env,editorial,now);
    if(result==='feed-unavailable')console.warn('Editorial feed unavailable');
    else if(result!=='no-match')return 'editorial '+result;
  }
  return 'steam '+await refresh(env,steam,now);
}
export default {
  async scheduled(event,env){
    const src=sources[new Date(event.scheduledTime).getUTCMinutes()>=30?1:0];
    // Independent budgets shared by the same clock, up to 5 + 2 + 1 drafts per UTC day.
    const results=await Promise.allSettled([primary(env,event.scheduledTime),refresh(env,src,event.scheduledTime)]);
    const status=results.map((r,i)=>(i?src.id+' ':'')+(r.status==='fulfilled'?r.value:(i?'unavailable':'primary unavailable')));
    console.log(...status);
    if(results.every(r=>r.status==='rejected'))throw Error('Both news sources failed');
    return status
  }
};
