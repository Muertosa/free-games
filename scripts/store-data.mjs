import {updateBackloggd} from './backloggd.mjs';

// Collect the store's public scores once for all visitors. Keep the last working
// snapshot on transient failures, and never match two games by substring.
export async function storeJSON(url,label){
  try{
    const r=await fetch(url,{signal:AbortSignal.timeout(14000),headers:{'User-Agent':'ZeroDrop/1.0 (+https://zerodrop.download/)'}});
    if(!r.ok)throw Error(String(r.status));
    return await r.json();
  }catch(e){console.warn(label,e.message);return null}
}

function trusted(value,host,extension){
  try{
    const u=new URL(value);
    if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&host.test(u.hostname)&&extension.test(u.pathname))return u.href;
  }catch{}
  return '';
}

export function steamTrailer(movies){
  const candidates=[];
  for(const m of movies||[]){
    const name=String(m.name||'');
    if(/\b(?:dlc|soundtrack|season pass|expansion|update|patch|making of)\b/i.test(name))continue;
    const url=[m.hls_h264,m.mp4?.max,m.mp4?.['480']].map(v=>trusted(v,/\.steamstatic\.com$/i,/\.(m3u8|mp4)$/i)).find(Boolean);
    if(!url)continue;
    const weight=/gameplay|геймпле/i.test(name)?5:/release|launch|релиз/i.test(name)?4:/story|reveal|сюжет/i.test(name)?3:/accolades|teaser/i.test(name)?1:2;
    candidates.push({url,weight});
  }
  return candidates.sort((a,b)=>b.weight-a.weight)[0]?.url;
}

export function steamHighlights(item){
  const movies=[];
  for(const trailer of item.trailers?.highlights||[]){
    const path=trailer.adaptive_trailers?.find(t=>t.encoding==='hls_h264')?.cdn_path;
    if(path?.startsWith(item.appid+'/')&&/^[a-z0-9_./-]+$/i.test(path)&&!path.includes('..')){
      movies.push({name:trailer.trailer_name,hls_h264:'https://video.akamai.steamstatic.com/store_trailers/'+path});
    }
  }
  return steamTrailer(movies);
}

async function epicGallery(g,day,feed){
  let url;
  try{url=new URL(g.url)}catch{return}
  // GamerPower usually supplies a referral URL, not the Epic product slug.
  const referral=url.origin==='https://www.gamerpower.com'&&url.pathname.startsWith('/open/');
  if(referral){
    try{
      const response=await fetch(url.href,{redirect:'manual',signal:AbortSignal.timeout(6000)});
      await response.body?.cancel();
      if(response.status<300||response.status>=400||!response.headers.get('location'))return;
      url=new URL(response.headers.get('location'),url);
    }catch{return}
  }
  if(url.origin!=='https://store.epicgames.com'||url.username||url.password)return;
  const slug=url.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?p\/([\w-]+)\/?$/i)?.[1];
  if(!slug)return;
  // Use an exact Epic offer ID, or resolve the store URL for non-Epic feeds.
  const direct=g.ids?.find(id=>/^ep-[a-f0-9]{32}$/i.test(id));
  const api='https://api.egdata.app';
  const id=direct?.slice(3)||(await feed(api+'/offer-by-slug/'+slug,'Epic offer'))?.id;
  if(!/^[a-f0-9]{32}$/i.test(id))return;
  // Epic exclusives have no Steam release to disambiguate a title.
  if(referral||!g.summary||!g.appid&&!g.releaseYear&&!g.developer){
    const offer=await feed(api+'/offers/'+id,'Epic game identity');
    if(offer?.id===id&&typeof offer.title==='string'&&offer.title.trim().toLowerCase()===g.title?.trim().toLowerCase()){
      if(referral)g.url='https://store.epicgames.com/p/'+slug;
      if(!g.summary&&offer.description)g.descriptionSource=offer.description;
      const year=new Date(offer.pcReleaseDate||offer.releaseDate||'').getUTCFullYear();
      if(year>=1970)g.releaseYear=year;
      if(typeof offer.developerDisplayName==='string')g.developer=offer.developerDisplayName.trim();
    }else if(referral)return;
  }
  if(g.video){g.epicChecked=day;return}
  const media=await feed(api+'/offers/'+id+'/media','Epic gallery');
  if(!media||media._id!==id)return;
  for(const video of media.videos||[]){
    const outputs=video.outputs||[];
    const file=outputs.filter(x=>x.contentType?.startsWith('video/')&&x.height>=360&&
      trusted(x.url,/^media-cdn\.epicgames\.com$/i,/\.(webm|mp4)$/i))
      .sort((a,b)=>Math.abs(a.height-720)-Math.abs(b.height-720))[0];
    if(!file)continue;
    g.video=file.url;
    const audio=outputs.find(x=>x.contentType==='audio/webm'&&trusted(x.url,/^media-cdn\.epicgames\.com$/i,/\.webm$/i));
    if(audio&&file.contentType==='video/webm')g.videoAudio=audio.url;
    else delete g.videoAudio;
    break;
  }
  if(!g.shots?.length){
    const images=(media.images||[]).map(x=>trusted(x.src,/^cdn\d*\.epicgames\.com$/i,/\.(jpg|jpeg|png|webp)$/i)).filter(Boolean);
    g.shots=[...new Set(images)].slice(0,4).map(image=>({image,thumb:image+'?h=338&w=600&resize=1'}));
  }
  g.epicChecked=day;
}

// Only explicitly verified legacy PC releases. Never use an archive match to
// change a giveaway's store URL, platform, media, developer or release year.
const archivedReleases=new Map([
  ['julai-03ca17',{title:'Julai',appid:458900}],
  ['next-game-c139be',{title:'Zi',appid:527570}]
]);

export async function updateSteamArchive(g,day,feed=storeJSON){
  if(g.expired||g.appid||g.store!=='Epic Games'||g.archiveChecked===day)return;
  const slug=g.url?.match(/^https:\/\/store\.epicgames\.com\/(?:[\w-]+\/)?p\/([\w-]+)\/?$/)?.[1];
  const legacy=archivedReleases.get(slug);
  if(!legacy||g.title!==legacy.title)return;
  const stats=await feed('https://steamspy.com/api.php?request=appdetails&appid='+legacy.appid,'Steam Spy archive');
  if(stats?.appid!==legacy.appid||stats.name!==legacy.title||stats.developer!=='Gennady Guryanov')return;
  const {positive,negative}=stats,total=positive+negative;
  if(![positive,negative,total].every(n=>Number.isSafeInteger(n)&&n>=0)||!total)return;
  g.archiveAppid=legacy.appid;
  g.reviews=total;
  g.posPct=Math.round(positive*100/total);
  g.archiveChecked=day;
}

export async function updateStoreData(games,now=Date.now(),feed=storeJSON){
  const day=new Date(now).toISOString().slice(0,10);
  const active=games.filter(g=>!g.expired);
  const byApp=active.filter(g=>Number.isSafeInteger(g.appid)&&g.appid>0&&g.ratingsChecked!==day);
  for(let i=0;i<byApp.length;i+=60){
    const batch=byApp.slice(i,i+60);
    const ids=[...new Set(batch.map(g=>g.appid))].map(appid=>({appid}));
    const request={ids,context:{language:'english',country_code:'US'},data_request:{include_reviews:true,include_trailers:true,include_release:true}};
    const result=await feed('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json='+encodeURIComponent(JSON.stringify(request)),'Steam reviews');
    const items=new Map((result?.response?.store_items||[]).filter(x=>x.success===1&&x.type===0).map(x=>[x.appid,x]));
    for(const g of batch){
      const item=items.get(g.appid);
      if(!item)continue;
      const release=item.release?.steam_release_date;
      if(Number.isSafeInteger(release)&&release>0)g.releaseYear=new Date(release*1000).getUTCFullYear();
      const reviews=item.reviews?.summary_filtered;
      if(Number.isSafeInteger(reviews?.review_count)&&reviews.review_count>0&&Number.isInteger(reviews.percent_positive)&&reviews.percent_positive>=0&&reviews.percent_positive<=100){
        g.reviews=reviews.review_count;
        g.posPct=reviews.percent_positive;
      }
      if(!g.video){
        const url=steamHighlights(item);
        if(url)g.video=url;
      }
      g.ratingsChecked=day;
    }
  }
  const epic=active.filter(g=>g.store==='Epic Games'&&(!g.summary||!g.video||(!g.appid&&!g.releaseYear&&!g.developer))&&g.epicChecked!==day).slice(0,12);
  for(let i=0;i<epic.length;i+=3)await Promise.all(epic.slice(i,i+3).map(g=>epicGallery(g,day,feed)));
  // Some PC scores are only listed by the deals provider. Match the app ID,
  // never the first similarly named game or an unrelated edition.
  const missing=active.filter(g=>g.appid&&(g.criticChecked?now-Date.parse(g.criticChecked)>7*86400000:!g.metacritic));
  for(const g of missing.slice(0,20)){
    const deals=await feed('https://www.cheapshark.com/api/1.0/deals?steamAppID='+g.appid+'&pageSize=5','CheapShark scores');
    if(!Array.isArray(deals))break;
    const scores=deals.filter(d=>Number(d.steamAppID)===g.appid).map(d=>Number(d.metacriticScore))
      .filter(score=>Number.isInteger(score)&&score>0&&score<=100);
    if(new Set(scores).size===1)g.metacritic=scores[0];
    g.criticChecked=day;
  }
  for(const g of active)await updateSteamArchive(g,day,feed);
  await updateBackloggd(games,now);
}
