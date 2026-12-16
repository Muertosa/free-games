import {gameLink} from './game-links.mjs';

export const gamesPage='https://dtf.ru/games';
export const dtfURL=/^https:\/\/dtf\.ru\/games\/\d{4,12}-[a-z0-9-]{1,220}$/;
export const dtfImage=/^https:\/\/leonardo\.osnova\.io\/[a-f0-9-]{36}\/-\/scale_crop\/(?:592|1184)x\/$/;
export const dtfVideo=/^https:\/\/leonardo\.osnova\.io\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\/-\/format\/mp4\/$/;
// Public DTF video blocks share a page with recommendations and comments.
// Only inspect the published entry matching this article. Never execute page scripts.
export function nativeVideos(html,url){
  if(!dtfURL.test(url))return [];
  const id=url.match(/\/games\/(\d+)-/)[1];
  const data=html.match(/<script[^>]*>\s*window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/)?.[1];
  if(!data)return [];
  let entry;
  try{entry=JSON.parse(data)['entry@'+id]}catch{return []}
  if(String(entry?.id)!==id||!entry.isPublished||!entry.isEditorial||!Array.isArray(entry.blocks))return [];
  const videos=new Set();
  for(const block of entry.blocks){
    if(block?.type!=='media'||block.hidden||!Array.isArray(block.data?.items))continue;
    for(const item of block.data.items){
      const m=item?.image?.data;
      if(m?.isVideo!==true||m.has_audio!==true||typeof m.uuid!=='string')continue;
      const src='https://leonardo.osnova.io/'+m.uuid+'/-/format/mp4/';
      if(dtfVideo.test(src))videos.add(src);
      if(videos.size===2)return [...videos];
    }
  }
  return [...videos];
}
export async function playableVideos(urls,request){
  const valid=[];
  for(const url of urls){
    if(!dtfVideo.test(url))continue;
    try{
      const res=await request(url,{probe:true});
      await res.body?.cancel();
      if(res.status===206&&/^video\/mp4(?:;|$)/i.test(res.headers.get('content-type')||'')&&
        /^bytes 0-\d+\/[1-9]\d*$/.test(res.headers.get('content-range')||''))valid.push(url);
    }catch{ /* Keep the article even if this media host is unavailable. */ }
  }
  return valid;
}
const omit=/реклам|промокод|продвижени|партн[её]рск|ставки на|казино|букмекер|слух[иа]?[: ]|утечк|инсайдер|предположительно|спойлер|по неподтвержд|подборк|розыгрыш|erid\b|хентай|гача|манг[ауи](?:\s|$)/iu;
const event=/выпуст|выш(?:ла|ло|ел|ли)|выйд|запуст|показ|обновле|патч|представ|анонс|добав|перенес|доступ|геймпле|релиз|плейтест|дополнени|трейлер|демо|старт|открыли|состоится|появ|дат[ау] выхода|закроют|начал[аиось]|режим|продаж|рекорд|онлайн|игрово[йе]|прохождени|кампани[яию]|сюжет|длительност|продолжительност|DLC/iu;
function plain(s){
  return s.replace(/<[^>]*>/g,'').replace(/&#(x[\da-f]+|\d+);/gi,(_,n)=>String.fromCodePoint(Math.min(0x10ffff,parseInt(n.replace(/^x/i,'0x')))))
    .replaceAll('&amp;','&').replaceAll('&quot;','"').replaceAll('&nbsp;',' ').replace(/\s+/g,' ').trim();
}
export function headlines(html,now){
  const found=[];
  // Only cards marked as newsroom articles in the games section. Never parse comments.
  for(const fragment of html.split('<a class="noshrink" href="').slice(1,41)){
    const card=fragment.slice(0,3200),u='https://dtf.ru'+card.split('"')[0];
    const date=Date.parse(card.match(/<time\b[^>]*datetime="([^"]+)"/)?.[1]);
    const heading=card.match(/<div class="content-title[^"]*"><a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if(!dtfURL.test(u)||!heading||'https://dtf.ru'+heading[1]!==u||!heading[2].includes('title="Материал редакции"'))continue;
    const title=plain(heading[2]);
    if(!Number.isFinite(date)||date>now||now-date>36*3600000||title.length<15||title.length>240||omit.test(title)||!event.test(title))continue;
    found.push({u,date,title});
  }
  if(!found.length&&!html.includes('class="content-title'))throw Error('Missing DTF cards');
  return found.sort((a,b)=>b.date-a.date);
}
function target(raw){
  try{
    const url=new URL(raw.replaceAll('&amp;','&'));
    if(url.origin==='https://api.dtf.ru'&&/^\/v\d+\.\d+\/redirect$/.test(url.pathname))
      return new URL(url.searchParams.get('to'));
    return url;
  }catch{return null}
}
export function article(html,card){
  if(!dtfURL.test(card.u)||!html.includes('<link rel="canonical" href="'+card.u+'"'))return null;
  const body=html.match(/<article class="content__blocks"[^>]*>([\s\S]*?)<\/article>/)?.[1]||'';
  const lines=[],images=new Set(),links=new Set(),vid=new Set();
  for(const [,part] of body.matchAll(/<figure\b[^>]*>([\s\S]*?)<\/figure>/g)){
    if(/block-osnova-embed|block-quote|block-code|dtf\.ru\/store|class="author__/.test(part))continue;
    if(/class="block-(?:text|list)"/.test(part)){
      for(const [,raw] of part.matchAll(/<(?:p|li)\b[^>]*>([\s\S]*?)<\/(?:p|li)>/g)){
        const line=plain(raw);
        if(line.length<14||/^#|пополнить Steam|скидк[аи] по коду|подпиш|подписывай|Читайте также|^Ранее |https?:|DTF|t\.me\//iu.test(line))continue;
        lines.push(line);
      }
    }
    if(part.includes('class="block-media"')){
      const urls=(part.match(/https:\/\/leonardo\.osnova\.io\/[a-f0-9-]{36}\/-\/scale_crop\/(?:592|1184)x\//g)||[]).filter(s=>dtfImage.test(s));
      if(urls.length)images.add(urls.find(s=>s.endsWith('/1184x/'))||urls[0]);
    }
    for(const [,raw] of part.matchAll(/<a\b[^>]*?\shref="([^"]+)"/g)){
      const url=target(raw);
      if(!url||url.protocol!=='https:'||url.port||url.username||url.password)continue;
      const link=gameLink(url.href);
      if(link)links.add(link.url);
      const id=url.hostname==='youtu.be'?url.pathname.slice(1):
        /^(?:www\.)?youtube\.com$/.test(url.hostname)&&url.pathname==='/watch'?url.searchParams.get('v'):'';
      if(id&&/^[\w-]{11}$/.test(id))vid.add(id);
    }
  }
  const text=[...new Set(lines)].join('\n');
  if(!images.size||text.length<140||text.length>4400||/реклама|erid\b|букмекер|казино|по данным инсайдера|неподтвержд|утечк/iu.test(text))return null;
  return {...card,text,links:[...links].slice(0,3),assets:{images:[...images].slice(0,4),mp4:nativeVideos(html,card.u),vid:[...vid].slice(0,1)}};
}
