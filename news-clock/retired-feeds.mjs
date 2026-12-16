// Retired adapters, kept outside the production entrypoint for archive regression tests.
import {draft,request,skip} from './worker.mjs';
import {steam,collectSteam,isNewAnnouncement} from './steam.mjs';
import {picks} from './picks.mjs';
import {gameLinks} from './game-links.mjs';
export const sources=[
  {id:'xbox',limit:2,name:'Xbox Wire',base:'https://news.xbox.com/en-us/',images:'xboxwire.thesourcemediaassets.com'},
  {id:'ps',limit:1,name:'PlayStation.Blog',base:'https://blog.playstation.com/',images:'blog.playstation.com'}
];
function plain(s){
  return s.replace(/<!\[CDATA\[|\]\]>/g,'').replace(/<[^>]*>/g,' ')
    .replace(/&#(x[\da-f]+|\d+);/gi,(_,n)=>String.fromCodePoint(Math.min(0x10ffff,parseInt(n.replace(/^x/i,'0x')))))
    .replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim()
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
// Legacy feed adapters for offline regression checks. The production scheduler only polls the two feeds in desk.mjs.
export async function refresh(env,src,now){
  const day=new Date(now).toISOString().slice(0,10);
  // Share one bucket, including attempts already spent before a feed switch.
  const bucket=src.id;
  const state=await env.NEWS.get(bucket,'json')||{stories:[]};
  if(state.day!==day)Object.assign(state,{day,calls:0,attempted:[],editorialCalls:0});
  // Count any earlier spending above a publisher’s allocation after changing the split.
  let budget=src.limit;
  if(src===steam){
    const usage=await Promise.all(sources.map(s=>env.NEWS.get(s.id,'json')));
    usage.forEach((v,i)=>{if(v?.day===day)budget-=Math.max(0,v.calls-sources[i].limit)});
  }
  if(state.calls>=budget)return 'daily-limit';
  const entries=src===steam?await collectSteam(request,now):candidates(await (await request(src.base+'feed/')).text(),src,now);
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
    // Persist the attempt even if inference fails. At most one extraction, one draft and one review per invocation.
    await env.NEWS.put(bucket,JSON.stringify(state));
    const story=await draft(env,src,item);
    if(typeof story==='string')return story;
    const label=src===sources[0]&&/podcast/i.test(item.title)?'Подкаст Xbox':'Смотреть видео';
    const dates={date:item.date};
    state.stories=[{...story,...assets,...dates,links:item.links||[],u:item.u,source:src.name,label,ai:true},...state.stories]
      .sort((a,b)=>b.date-a.date).slice(0,12);
    await env.NEWS.put(bucket,JSON.stringify(state));
    return story.title;
  }
  if(available.length){
    await env.NEWS.put(bucket,JSON.stringify(state));
  }
  return 'no-match'
}
