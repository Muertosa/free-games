// Approved scope is limited to original posts in this channel. No profiles,
// comments, quoted posts or forwarded content are used for inference.
import {gameLinks} from './game-links.mjs';
export const editorial={id:'editorial'};
const mention=/(?:кибер[\s_-]*топор|cyber[\s_-]*topor|@cybers\b|(?:t\.me|telegram\.me|telegram\.org)\/|телеграм|telegram|подписывай|наш\s+канал)/iu;
export const cleanDraft=story=>!mention.test([story.title,...story.body].join(' ').normalize('NFKC').replace(/[\u200B-\u200F\uFEFF]/gu,''));
const excluded=/инсайдер|по слухам|предположительно|возможно,|неподтвержд|слили|утечк|спойлер|розыгрыш|промокод|партн[её]рск|реклама|erid\b|казино|букмекер|ставки на|хентай|манг[ауи]\b|аним[еэ]|геншин|хонкай|наруто|покемон/iu;
const games=/игр[а-яё]*|геймпле|геймер|геймдев|релиз|патч|киберспорт|турнир|платформер|шутер|выживач|симулятор|хоррор|стратегия|гонк[аи]|рогалик|\b(?:dlc|rpg|fps|steam|xbox|playstation|nintendo|ps[45]|minecraft|dota|cs2|gta|counter-strike|fortnite|battlefield|cyberpunk)\b/iu;
const cdn=/^https:\/\/cdn\d+\.telesco\.pe\/file\/[a-zA-Z0-9_=-]+(?:\.[a-z0-9]+)?(?:\?[a-zA-Z0-9_=-]+)?$/;
function content(html){
  return html.replace(/<tg-emoji\b[^>]*>[\s\S]*?<\/tg-emoji>/gi,' ')
    .replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]+>/g,'')
    .replace(/&#(x[\da-f]+|\d+);/gi,(_,n)=>String.fromCodePoint(Math.min(0x10ffff,parseInt(n.replace(/^x/i,'0x')))))
    .replaceAll('&amp;','&').replaceAll('&quot;','"').replaceAll('&nbsp;',' ')
    .normalize('NFKC').replace(/[\u200B-\u200F\uFEFF]/gu,'')
    .replace(/(?:🎮\s*)?кибертопор\s*[—–-]\s*подписаться\s*$/iu,'')
    .replace(/^[^\p{L}\d«"“]+/u,'').replace(/[ \t]+/g,' ').trim();
}
export function channelItems(html,now){
  const found=[];
  const posts=html.split('data-post="cybers/').slice(1);
  if(!posts.length)throw Error('Channel preview unavailable');
  for(const post of posts){
    const id=post.match(/^(\d+)"/)?.[1];
    if(!id||/class="tgme_widget_message_(?:forwarded|reply|service|sponsored)/i.test(post))continue;
    const date=Date.parse(post.match(/<time\b[^>]*\bdatetime="([^"]+)"/i)?.[1]);
    if(!Number.isFinite(date)||date>now||now-date>30*3600000)continue;
    const body=post.match(/class="tgme_widget_message_text\b[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1];
    if(!body)continue;
    const text=content(body).replace(/https?:\/\/\S+/gi,'').trim();
    if(/(?:фильм[ауе]?|сериал[ауе]?|кинотрейлер|режисс[её]р|в кинотеатрах)/iu.test(text)&&!/(?:игрок|в игре|геймпле|steam|игровой процесс)/iu.test(text))continue;
    if(text.length<90||text.length>6000||!games.test(text)||excluded.test(text)||mention.test(text)||/@\w+/i.test(text))continue;
    const title=text.split(/\n/)[0].slice(0,200);
    const images=[...new Set([...post.matchAll(/class="tgme_widget_message_(?:video_thumb|photo_wrap)\b[^"]*"[^>]*?background-image:url\('([^']+)'\)/g)].map(m=>m[1]).filter(x=>cdn.test(x)))].slice(0,3);
    if(!images.length)continue;
    const mp4=[...post.matchAll(/<video\b[^>]*\bsrc="([^"]+)"/gi)].map(m=>m[1]).filter(x=>cdn.test(x)).slice(0,1);
    const ref=body.match(/href="(https:\/\/store\.steampowered\.com\/(?:app\/\d+|news\/app\/\d+\/view\/\d+))\b/i)?.[1];
    found.push({date,title,text,u:'editorial:'+id,ref,links:gameLinks(body),assets:{images,vid:[],mp4}});
  }
  return found.sort((a,b)=>b.date-a.date);
}
export async function collectEditorial(request,now){
  const response=await request('https://t.me/s/cybers');
  return channelItems(await response.text(),now);
}
// Public CDN URLs are temporary. Keep media for published stories only, within
// the same 5-attempt daily budget. Refuse redirects, oversized and unknown files.
export async function saveMedia(kv,request,assets){
  async function save(url,video){
    if(!cdn.test(url))return null;
    const r=await request(url);
    const size=Number(r.headers.get('content-length'));
    if(r.headers.get('content-type')!==(video?'video/mp4':'image/jpeg')||!(size>0&&size<=(video?5242880:524288))){
      await r.body?.cancel();
      return null;
    }
    const bytes=await r.arrayBuffer();
    if(bytes.byteLength!==size)return null;
    const key=crypto.randomUUID().replaceAll('-','')+(video?'.mp4':'.jpg');
    await kv.put('media:'+key,bytes,{expirationTtl:16*86400});
    return '/news/media/'+key;
  }
  const [cover,...extra]=assets.images;
  const first=await save(cover,false);
  if(!first)throw Error('Missing cover');
  const images=[first],mp4=[];
  for(const image of extra){
    const path=await save(image,false).catch(()=>null);
    if(path)images.push(path);
  }
  if(assets.mp4.length){
    const path=await save(assets.mp4[0],true).catch(()=>null);
    if(path)mp4.push(path);
  }
  return {images,mp4,vid:[]};
}
