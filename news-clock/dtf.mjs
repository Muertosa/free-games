import {gameLink} from './game-links.mjs';

export const gamesPage='https://dtf.ru/games';
export const dtfURL=/^https:\/\/dtf\.ru\/games\/\d{4,12}-[a-z0-9-]{1,220}$/;
export const dtfImage=/^https:\/\/leonardo\.osnova\.io\/[a-f0-9-]{36}\/-\/scale_crop\/(?:592|1184)x\/$/;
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
  return {...card,text,links:[...links].slice(0,3),assets:{images:[...images].slice(0,4),mp4:[],vid:[...vid].slice(0,1)}};
}
