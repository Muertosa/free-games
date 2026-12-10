import {setTimeout as wait} from 'node:timers/promises';

// Public game pages only. No user logs, internal API, or requests from visitors.
const base='https://backloggd.com/games/';
const key=s=>s.replace(/[®™©]/g,'').normalize('NFKD').toLowerCase().replace(/&/g,'and').replace(/[^\p{L}\p{N}]/gu,'');
const titleOf=g=>g.title.replace(/\s+(?:[-–—:]\s*)?(?:deluxe|ultimate|standard|collector['’]s) edition$/i,'').trim();
const slugOf=g=>titleOf(g).replace(/[®™©]/g,'').normalize('NFKD').toLowerCase()
  .replace(/[\u0300-\u036f'’]/g,'').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const decode=s=>s.replace(/&(?:amp|quot|#39|#x27|apos);/gi,entity=>({'&amp;':'&','&quot;':'"'}[entity.toLowerCase()]||"'"));

// The visible average is the community score. The structured ratingValue may
// instead contain a weighted score, but ratingCount is the exact vote count.
export function readBackloggd(html,g){
  const slug=slugOf(g);
  const meta=html.match(/<div\b[^>]*\bid="game-page-meta"[^>]*>/i)?.[0];
  if(!meta){
    if(html.includes("This game doesn't exist")||html.includes('This game doesn&#39;t exist'))return null;
    throw Error('Missing game metadata');
  }
  const id=Number(meta.match(/data-game-id="(\d+)"/)?.[1]);
  const name=decode(meta.match(/data-name="([^"]*)"/)?.[1]||'');
  const year=Number(html.match(/property="og:title"\s+content="[^"]*\((\d{4})\)"/i)?.[1]);
  if(!Number.isSafeInteger(id)||id<1||!name)throw Error('Incomplete game identity');
  if(meta.match(/data-game-slug="([^"]+)"/)?.[1]!==slug||key(name)!==key(titleOf(g)))return null;
  if(g.backloggd?.id&&id!==g.backloggd.id)return null;
  const studio=g.developer&&[...html.matchAll(/href="\/company\/[^"]+">([^<]+)<\/a>/g)]
    .some(m=>key(decode(m[1]))===key(g.developer));
  if(!(year&&year===g.releaseYear)&&!studio)return null;
  const average=html.match(/>\s*Avg Rating\s*<\/p>\s*<h1\b[^>]*>\s*([\d.]+|N\/A)\s*<\/h1>/i)?.[1];
  // Backloggd may count votes before publishing an average. Never estimate it.
  const score=average==='N/A'?null:Number(average);
  if(score!==null&&(!Number.isFinite(score)||score<0.5||score>5))throw Error('Invalid visible score');
  const stats=[...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(m=>JSON.parse(m[1])).find(o=>o?.['@type']==='AggregateRating'&&o.itemReviewed?.['@type']==='Game'&&
      typeof o.itemReviewed.name==='string'&&key(o.itemReviewed.name)===key(name)&&Number(o.bestRating)===5);
  // Small samples sometimes have no structured rating.
  const votes=Number(stats?.ratingCount??html.match(/>\s*Ratings\s*<\/p>\s*<\/div>\s*<div[^>]*>\s*<p[^>]*>\s*(\d+)\s*<\/p>/i)?.[1]);
  if(!Number.isSafeInteger(votes)||votes<0)throw Error('Missing vote count');
  if(!votes&&score!==null)throw Error('Score without votes');
  return votes>0?{id,slug,score,votes}:null;
}

async function requestPage(slug){
  const r=await fetch(base+slug+'/',{redirect:'error',signal:AbortSignal.timeout(8000),
    headers:{'User-Agent':'ZeroDrop/1.0 (+https://muertosa.github.io/free-games/)'}});
  if(r.status===404)return null;
  if(!r.ok)throw Error('HTTP '+r.status);
  return r.text();
}

export async function updateBackloggd(games,now=Date.now(),getPage=requestPage){
  const day=new Date(now).toISOString().slice(0,10);
  const requests=new Map(),started=Date.now();
  let failures=0;
  for(const g of games){
    if(g.expired||g.backloggdChecked===day||(!g.releaseYear&&!g.developer))continue;
    const slug=slugOf(g);
    if(!slug||slug.length>140)continue;
    if(Date.now()-started>50000||requests.size>=24||failures>=3)break;
    try{
      if(!requests.has(slug)){
        if(requests.size&&getPage===requestPage)await wait(650);
        requests.set(slug,getPage(slug));
      }
      const page=await requests.get(slug);
      const rating=page===null?null:readBackloggd(page,g);
      if(rating)g.backloggd=rating;
      else delete g.backloggd;
      g.backloggdChecked=day;
      failures=0;
    }catch(error){
      // A failed request or changed markup must not break the giveaway feed.
      console.warn('Backloggd',slug,error.message);
      failures++;
      if(/HTTP (403|429)\b/.test(error.message))break;
    }
  }
  if(requests.size)console.log('Backloggd:',requests.size,'pages checked,',games.filter(g=>!g.expired&&g.backloggd).length,'active ratings');
}
