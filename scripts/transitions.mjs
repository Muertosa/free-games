import {storeJSON} from './store-data.mjs';

export const week=7*86400000;
const rows=x=>Array.isArray(x)?x:[];
const steam='https://store.steampowered.com/app/';
const api='https://api.steampowered.com/';
const norm=s=>s.toLowerCase().replace(/[®™©]/g,'').replace(/[^\p{L}\p{N}]/gu,'');
const iso=t=>new Date(t).toISOString();

function announcement(items,id,now){
  for(const n of rows(items)){
    const at=n.date*1000;
    if(n.appid!==id||n.feedname!=='steam_community_announcements'||!(at<=now&&at>now-week))continue;
    const text=(n.title+' '+n.contents).replace(/\[.*?\]/g,' ').replace(/\s+/g,' ');
    if(/\b(?:free weekend|free to keep|limited time|free trial|demo weekend)\b/i.test(text))continue;
    if(!/\b(?:now (?:play .{1,80} for free|free[ -]to[ -]play)|(?:went|gone|becomes?|is|goes) free[ -]to[ -]play)\b/i.test(text))continue;
    if(/\b(?:previously paid|formerly paid|(?:who|you|already|previously) (?:bought|purchased)(?: it| the game| this game)|previous owners)\b/i.test(text))return at;
  }
}

export function expireTransitions(games,now){
  for(const g of games)if(g.freeSince&&Date.parse(g.showUntil)<=now)g.expired=true;
}

// News links and discounts only nominate IDs. Steam must confirm the product
// and its current status. Keep at most one week of paid observations.
export async function syncTransitions(data,previous,deals,now,feed=storeJSON){
  // Don't let a slow Steam response stall the main giveaway refresh.
  const deadline=Date.now()+60000;
  const read=(...args)=>Date.now()<deadline?feed(...args):null;
  const news=await read('https://zerodrop.download/news.json','Zero Drop news');
  const ids=new Set();
  for(const story of rows(news))for(const link of rows(story?.links)){
    const id=Number(/^https:\/\/store\.steampowered\.com\/app\/(\d+)(?:[/?#]|$)/i.exec(link?.url)?.[1]);
    if(Number.isSafeInteger(id)&&id>0)ids.add(id);
  }
  for(const d of rows(deals?.stores?.['1']?.deals)){
    const id=Number(d.steamAppID);
    if(Number.isSafeInteger(id)&&id>0)ids.add(id);
  }
  const paid={};
  for(const [id,day] of Object.entries(previous.steamPaid||{})){
    if(Date.parse(day)>now-week&&Date.parse(day)<=now){
      paid[id]=day;
      ids.add(Number(id));
    }
  }
  for(const g of data.games)if(g.store==='Steam'&&g.appid&&!g.expired&&!g.keys)ids.add(g.appid);
  const added=[];
  const candidates=[...ids].slice(0,600);
  // Rotate batches so a large set of existing free games cannot starve later ones.
  const start=(Math.floor(now/3600000)*12)%Math.max(1,candidates.length);
  candidates.push(...candidates.splice(0,start));
  // Bound requests even if a large batch of already-free games is linked.
  let checks=12;
  for(let i=0;i<candidates.length&&Date.now()<deadline;i+=50){
    const batch=candidates.slice(i,i+50);
    const query={ids:batch.map(appid=>({appid})),context:{language:'english',country_code:'US'},data_request:{include_all_purchase_options:true}};
    const results=await read(api+'IStoreBrowseService/GetItems/v1/?input_json='+encodeURIComponent(JSON.stringify(query)),'Steam prices');
    for(const item of rows(results?.response?.store_items)){
      const id=item.appid;
      if(!batch.includes(id)||item.success!==1||!item.visible||item.type!==0||item.is_free_temporarily)continue;
      const best=item.best_purchase_option;
      if(item.is_free!==true){
        if(!best?.bundleid&&Number(best?.final_price_in_cents)>0){
          paid[id]=iso(now).slice(0,10);
          const prior=data.games.find(g=>g.appid===id&&g.freeSince&&!g.expired);
          if(prior)prior.expired=true;
        }
        continue;
      }
      if([best,...rows(item.purchase_options)].some(p=>p?.is_free_to_keep||p?.free_to_keep_ends))continue;
      const old=data.games.find(g=>g.store==='Steam'&&g.appid===id&&!g.keys);
      if(old?.freeSince||old&&!old.expired||(!paid[id]&&checks<=0))continue;
      if(!paid[id])checks--;
      const announcements=await read(api+'ISteamNews/GetNewsForApp/v2/?appid='+id+'&count=12&maxlength=10240&feeds=steam_community_announcements','Steam announcements');
      const at=announcement(announcements?.appnews?.newsitems,id,now)||(paid[id]?now:0);
      if(!at)continue;
      const result=await read('https://store.steampowered.com/api/appdetails?appids='+id+'&cc=us&l=russian','Steam transition');
      const app=result?.[id]?.data;
      if(!result?.[id]?.success||app?.steam_appid!==id||app.type!=='game'||!app.name||app.is_free!==true||
        app.price_overview||app.release_date?.coming_soon!==false||!app.header_image?.startsWith('https://'))continue;
      if(data.games.some(g=>g!==old&&g.store==='Steam'&&norm(g.title)===norm(app.name)))continue;
      let slug=app.name.normalize('NFKD').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,85)||'game';
      if(['game','telegram'].includes(slug)||data.games.some(g=>g.slug===slug))slug+='-st-'+id;
      const game={id:'st-'+id,ids:[...new Set([...(old?.ids||[]),'st-'+id])],appid:id,title:app.name,
        store:'Steam',url:steam+id+'/',source:'f2p',slug:old?.slug||slug,worth:0,cover:app.header_image,
        summary:(app.short_description||'').replace(/<[^>]*>/g,'').trim().slice(0,380),
        published:iso(at).slice(0,10),freeSince:iso(at),showUntil:iso(at+week),end:null,day:'',expired:false};
      if(old)data.games[data.games.indexOf(old)]=game;
      else data.games.push(game);
      delete paid[id];
      added.push(game);
    }
  }
  data.steamPaid=Object.fromEntries(candidates.filter(id=>paid[id]).map(id=>[id,paid[id]]));
  return added;
}
