// Track announcements from the developers of games selected for the news desk.
// No community reposts, external links or scraped social-media text go to inference.
import {gameLinks} from './game-links.mjs';
export const watch=[
  [5639770,'PESTBOUND'],[2694490,'Path of Exile 2'],[1030300,'Hollow Knight: Silksong'],
  [108600,'Project Zomboid'],[3058630,'Assetto Corsa EVO'],[1643320,'S.T.A.L.K.E.R. 2'],
  [292030,'The Witcher 3'],[570,'Dota 2']
];
export const steam={id:'steam',name:'Steam',limit:5};
const image=/^https:\/\/clan\.(?:fastly|akamai|cloudflare)\.steamstatic\.com\/images\/\d+\/[a-f0-9]+\.(?:png|jpe?g|webp)$/i;
export function steamItems(xml,game,now){
  const [id,name]=game;
  const items=[];
  for(const entry of xml.split('<item>').slice(1,9)){
    const u=entry.match(/<guid[^>]*>(https:\/\/store\.steampowered\.com\/news\/app\/\d+\/view\/\d+)<\/guid>/)?.[1];
    if(!u||!u.startsWith('https://store.steampowered.com/news/app/'+id+'/view/'))continue;
    const date=Date.parse(entry.match(/<pubDate>([^<]+)/)?.[1]);
    if(!Number.isFinite(date)||date>now||now-date>7*86400000)continue;
    const title=entry.match(/<title>([^<]+)/)?.[1]?.replaceAll('&amp;','&');
    if(!title||/giveaway|sweepstakes|mystery box|supporter pack|merchandise|refer a friend|weekend sale|livestream schedule|twitch drops/i.test(title))continue;
    const html=(entry.match(/<description>([\s\S]*?)<\/description>/)?.[1]||'')
      .replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&quot;','"').replaceAll('&amp;','&');
    const text=html.replace(/<li\b[^>]*>/gi,'\n• ').replace(/<[^>]*>/g,' ').replace(/https?:\/\/\S+/g,' ').replace(/[^\S\n]+/g,' ').trim().slice(0,6000);
    const video=html.match(/(?:youtube(?:-nocookie)?\.com\/embed\/|data-youtube=")(?:&quot;)?([\w-]{11})(?![\w-])/i)?.[1];
    const cover=entry.match(/<enclosure url="([^"]+)"/)?.[1];
    if(!video||!image.test(cover)||text.length<90)continue;
    const shots=[...html.matchAll(/<img\b[^>]*?\bsrc="([^"]+)"/ig)].map(m=>m[1]).filter(x=>image.test(x));
    const images=[...new Set([cover,...shots])].slice(0,3);
    const store='https://store.steampowered.com/app/'+id+'/';
    const links=[store,...gameLinks(html).filter(link=>!link.startsWith(store))].slice(0,3);
    items.push({u,date,title:name+' — '+title,text,links,assets:{images,vid:[video],mp4:[]}})
  }
  return items
}
export async function collectSteam(request,now){
  // Two games per half-hour, cycling through the whole list every two hours.
  const start=Math.floor(now/1800000)*2;
  const results=await Promise.allSettled([0,1].map(async offset=>{
    const game=watch[(start+offset)%watch.length];
    const response=await request('https://store.steampowered.com/feeds/news/app/'+game[0]+'/?l=english');
    return steamItems(await response.text(),game,now)
  }));
  if(results.every(r=>r.status==='rejected'))throw Error('Steam news feeds unavailable');
  return results.flatMap(r=>r.value||[]).sort((a,b)=>b.date-a.date)
}

export function isNewAnnouncement(entry,stories){
  const app=entry.u.split('/view/')[0]+'/view/';
  return !stories.some(s=>s.u.startsWith(app)&&s.date>=entry.date)
}
