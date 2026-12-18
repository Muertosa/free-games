import {isKeyOffer,keyOffer,resolveStoreLink} from './key-offers.mjs';
import {epicListPrice} from './epic-price.mjs';
import {storefronts} from './storefronts.mjs';
import {steamFacts} from './game-facts.mjs';
import {lookupTitle,baseEditionTitle} from './game-title.mjs';

import {storeJSON as feed,steamTrailer,updateStoreData} from './store-data.mjs';
const key=s=>s.toLowerCase().replace(/[®™©]/g,'').replace(/[^\p{L}\p{N}]/gu,'');
const web=u=>{try{const x=new URL(u);return x.protocol==='https:'&&!x.username&&!x.password?x.href:''}catch{return ''}};

export async function collect(previous,editorial,now=Date.now()){
  const [gp,ep,steam,gog]=await Promise.all([
    feed('https://www.gamerpower.com/api/giveaways?type=game&sort-by=value','GamerPower'),
    feed(storefronts.epic,'Epic'),
    feed(storefronts.steam,'Steam'),
    feed(storefronts.gog,'GOG')
  ]);
  const eg=ep?.data?.Catalog?.searchStore?.elements;
  const rows=new Map(),upcoming=[];
  const iso=s=>Number.isFinite(Date.parse(s))?new Date(s).toISOString():null;
  function add(o,allowUnpriced=false){
    if(!o.title||!o.store||!web(o.url)||!o.id||!key(o.title)||(!o.worth&&!allowUnpriced))return;
    const k=o.store+':'+key(o.title),old=rows.get(k);
    const ids=[...new Set([...(old?.ids||[]),o.id])];
    if(!o.worth&&old?.worth){
      rows.set(k,{...old,ids,end:o.end||old.end});
      return;
    }
    if(old&&!old.keys&&o.keys){old.ids=ids;return}
    rows.set(k,{...old,...o,ids,cover:web(o.cover)||old?.cover||'',title:o.title.trim(),url:web(o.url)});
  }
  const okGP=Array.isArray(gp)&&gp.length>0;
  const descriptions=new Map();
  for(const g of okGP?gp:[]){
    if(!/pc|steam|epic|gog|itch|drm/i.test(g.platforms)||g.status!=='Active'||g.type!=='Game'||!Number.isInteger(g.id))continue;
    if(/\b(dlc|beta|trial|demo|weekend|playtest|soundtrack|starter pack|season pass|expansion|free to play)\b/i.test(g.title))continue;
    if(g.description)descriptions.set('gp-'+g.id,g.description);
    const keys=isKeyOffer(g);
    let title=g.title.replace(/\s*\((?:steam|epic games(?: store)?|stove|indiegala|itch\.io|gog|pc|humble bundle)(?: key)?\).*$/i,'').replace(/\s+(?:key )?giveaway$/i,'').trim();
    const stores=[['epic','Epic Games'],['steam','Steam'],['indiegala','IndieGala'],['stove','STOVE'],['itch.io','itch.io'],['gog','GOG']];
    const store=stores.find(([s])=>(g.platforms+' '+g.title).toLowerCase().includes(s))?.[1]||'PC';
    if(keys)title=title.replace(/\s+(?:Steam|GOG|Epic Games)$/i,'');
    const [app,summary,link,until,terms]=editorial[g.id]||[];
    const offer=keys?await keyOffer(g,store,link,terms):{url:link||g.open_giveaway_url};
    const platforms=String(g.platforms||'');
    if(/\((?:mobile|android|ios)(?:\s+only)?\)/i.test(title)||
      (/\b(?:mobile|android|ios)\b/i.test(platforms)&&!/\b(?:pc|windows|mac|linux)\b/i.test(platforms)))offer.mobile=true;
    const endDay=/^\d{4}-\d\d-\d\d /.test(g.end_date||'')?g.end_date.slice(0,10):'';
    const end=until?.startsWith(endDay)&&endDay?iso(until):null;
    add({title,store,id:'gp-'+g.id,source:'gp',worth:parseFloat(String(g.worth).replace(/[^\d.]/g,'')),end,day:endDay,appid:app||0,summary:summary||'',...offer,cover:g.image||g.thumbnail,keys,published:String(g.published_date||'').slice(0,10)});
  }
  for(const g of Array.isArray(eg)?eg:[]){
    if(g.description)descriptions.set('ep-'+g.id,g.description);
    const p=g.price?.totalPrice;
    if(!p||!g.title||!g.id)continue;
    const slug=(g.offerMappings?.[0]?.pageSlug||g.catalogNs?.mappings?.[0]?.pageSlug||g.productSlug||'').replace(/\/home$/,'');
    const url=slug&&/^[\w-]+$/.test(slug)?'https://store.epicgames.com/p/'+slug:'https://store.epicgames.com/free-games';
    const cover=g.keyImages?.find(i=>/OfferImageWide|DieselStoreFrontWide/.test(i.type))?.url;
    const vaulted=g.categories?.some(c=>c.path==='freegames/vaulted');
    const namedVault=vaulted&&/^[\w-]+$/.test(slug)&&!/^(?:mystery|secret) game(?:\s+\d+)?(?:\s*[-–:].*)?$/i.test(g.title);
    const promo=k=>g.promotions?.[k]?.flatMap(gr=>gr.promotionalOffers||[]).filter(o=>o.discountSetting?.discountPercentage===0&&iso(o.startDate)&&iso(o.endDate))||[];
    for(const o of promo('promotionalOffers')){
      if((p.originalPrice>0||namedVault)&&p.discountPrice===0&&Date.parse(o.startDate)<=now&&Date.parse(o.endDate)>now&&g.offerType!=='ADD_ON'){
        const id='ep-'+g.id,end=iso(o.endDate);
        let worth=Number.isSafeInteger(p.originalPrice)&&p.originalPrice>0?p.originalPrice/100:0;
        let epicUsd;
        if(!worth&&namedVault){
          // Reuse a verified price only within this exact giveaway.
          const prior=previous?.games?.find(x=>x.id===id&&x.end===end&&x.url===url&&x.title===g.title);
          epicUsd=prior?.epicUsd||await epicListPrice(slug,g.title);
          worth=epicUsd?.CIS||epicUsd?.US||0;
        }
        add({id,title:g.title,store:'Epic Games',url,cover,worth,epicUsd,end,source:'ep',published:o.startDate.slice(0,10)},namedVault);
      }
    }
    for(const o of promo('upcomingPromotionalOffers')){
      const mystery=/mystery|secret game/i.test(g.title);
      // Epic may reveal the name of a vaulted giveaway before publishing its list price.
      if(Date.parse(o.startDate)<=now||(!mystery&&!vaulted&&p.originalPrice<=0)||g.offerType==='ADD_ON')continue;
      const start=iso(o.startDate);
      if(!upcoming.some(e=>e.start===start&&e.title===(mystery?'Секретная игра Epic Games':g.title)))upcoming.push({title:mystery?'Секретная игра Epic Games':g.title,mystery,start,store:'Epic Games',url:mystery?'https://store.epicgames.com/ru/free-games':url,cover:mystery?'':web(cover)});
    }
  }
  const st=Object.values(steam||{}).flatMap(x=>Array.isArray(x?.items)?x.items:[]).filter(g=>g.type===0&&g.discount_percent===100&&g.original_price>0&&g.final_price===0);
  const steamIDs=[...new Set([...st.map(g=>g.id),...[...rows.values()].filter(o=>o.store==='Steam'&&!o.keys).map(o=>o.appid)].filter(Number.isSafeInteger).filter(Boolean))].slice(0,100);
  if(steamIDs.length){
    const request={ids:steamIDs.map(appid=>({appid})),context:{language:'english',country_code:'US'},data_request:{include_all_purchase_options:true,include_assets:true}};
    const offers=await feed('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json='+encodeURIComponent(JSON.stringify(request)),'Steam packages');
    for(const item of offers?.response?.store_items||[]){
      const prom=[item.best_purchase_option,...(item.purchase_options||[])].find(o=>o?.is_free_to_keep&&o.free_to_keep_ends*1000>now&&Number(o.final_price_in_cents||0)===0&&!o.bundleid);
      if(!prom||item.type!==0||!item.visible)continue;
      const appid=item.appid;
      add({id:'st-'+appid,title:item.name,store:'Steam',appid,source:'st',url:`https://store.steampowered.com/app/${appid}/`,end:new Date(prom.free_to_keep_ends*1000).toISOString(),worth:Number(prom.original_price_in_cents)/100,cover:`https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`});
    }
  }
  for(const p of gog?.products||[]){
    if(p.productType!=='game'||!(Number(p.price?.baseMoney?.amount)>0)||p.price?.finalMoney?.amount==null||Number(p.price.finalMoney.amount)!==0)continue;
    add({id:'gog-'+p.id,title:p.title,store:'GOG',source:'gog',worth:Number(p.price.baseMoney.amount),url:p.storeLink,cover:p.coverHorizontal});
  }
  if(!rows.size)throw Error('No usable sources. Keeping previous publication.');
  const map=new Map((previous?.games||[]).map(g=>[g.store+':'+key(g.title),g]));
  const available={gp:okGP,st:!!steam,ep:Array.isArray(eg)&&eg.length>0,gog:Array.isArray(gog?.products)};
  const seen=new Set([...map.values()].map(g=>g.slug));
  for(const [k,row] of rows){
    const old=map.get(k);
    let slug=old?.slug;
    if(!slug){
      slug=row.title.normalize('NFKD').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,85)||'game';
      if(seen.has(slug)||slug==='game'||slug==='telegram')slug+='-'+row.id.replace(/[^a-z0-9-]/gi,'');
      seen.add(slug);
    }
    if(!row.end&&old?.end&&((!row.day&&old.published===row.published)||row.day===old.day||row.day===old.end.slice(0,10)))row.end=old.end;
    if(!row.worth&&old?.worth&&row.end&&row.end===old.end){
      row.worth=old.worth;
      row.id=old.id;
      row.published=old.published||row.published;
    }
    const record={...old,...row,slug,summary:row.summary||old?.summary||'',appid:row.appid||old?.appid||0,ids:[...new Set([...(old?.ids||[]),...row.ids])],missing:null};
    if(!row.epicUsd){
      // An aggregator can still report the same campaign if Epic is briefly offline.
      if(old?.epicUsd&&row.source==='gp'&&row.end===old.end&&old.ids.includes(row.id)){
        record.worth=old.worth;
        record.id=old.id;
        record.source=old.source;
        record.url=old.url;
      }else delete record.epicUsd;
    }
    if(!record.summary)record.descriptionSource=record.ids.map(id=>descriptions.get(id)).find(Boolean);
    if(row.store==='Epic Games'&&old?.url?.startsWith('https://store.epicgames.com/p/')&&
       row.url.startsWith('https://www.gamerpower.com/open/')&&row.id===old.id)record.url=old.url;
    delete record.freeSince;
    delete record.showUntil;
    if(row.source!=='gp')delete record.keys;
    if(!row.mobile)delete record.mobile;
    if(!record.keys)delete record.claim;
    // A verified app ID can arrive after an unsuccessful title search.
    if(row.appid&&row.appid!==old?.appid){
      for(const name of ['checked','ratingsChecked','archiveAppid','archiveChecked','criticChecked','releaseYear','developer','backloggd','backloggdChecked','metacritic','reviews','posPct','video','videoAudio','epicChecked','poster','shots','steamFacts'])delete record[name];
    }
    record.end=row.end||null;
    record.day=row.day||record.end?.slice(0,10)||'';
    record.expired=!!(record.end&&Date.parse(record.end)<=now||!record.end&&record.day&&Date.parse(record.day+'T21:00Z')<=now);
    map.set(k,record);
  }
  for(const [k,g] of map){
    if(!rows.has(k)&&!g.expired){
      const over=g.end?Date.parse(g.end)<=now:g.day&&Date.parse(g.day+'T21:00Z')<=now;
      if(available[g.source])g.missing??=new Date(now).toISOString();
      if(over||(g.missing&&now-Date.parse(g.missing)>4*3600000&&available[g.source]))g.expired=true;
    }
  }
  const games=[...map.values()];
  const referrals=games.filter(g=>!g.expired&&!g.keys&&g.url.startsWith('https://www.gamerpower.com/open/'));
  for(let i=0;i<referrals.length;i+=4)await Promise.all(referrals.slice(i,i+4).map(game=>resolveStoreLink(game)));
  await enrichCatalog(games,now);
  const calendar=available.ep?upcoming:previous.upcoming||[];
  return {games,upcoming:calendar.filter(x=>Date.parse(x.start)>now).sort((a,b)=>a.start.localeCompare(b.start))};
}

export async function enrichCatalog(games,now=Date.now(),force=false){
  const pending=games.filter(g=>!g.expired&&(force||!g.checked||now-Date.parse(g.checked)>(g.video?7:1)*86400000)).slice(0,24);
  const normalize=s=>s.trim().replace(/<[^>]*>/g,'').replace(/\s+/g,' ').slice(0,380);
  async function enrich(g){
    let id=g.appid;
    // Keep the edition's own cover even when Steam lists media under the base title.
    const title=lookupTitle(g);
    const base=baseEditionTitle(title);
    if(!id&&title.length>=4){
      const names=base!==title&&base.length>=4?[title,base]:[title];
      for(const name of names){
        const results=await feed('https://store.steampowered.com/api/storesearch/?term='+encodeURIComponent(name)+'&cc=us&l=english','Steam search');
        if(!Array.isArray(results?.items))return;
        const matches=results.items.filter(m=>typeof m.name==='string'&&key(m.name)===key(name));
        if(!matches.length)continue;
        if(matches.length===1&&Number.isSafeInteger(matches[0].id))id=matches[0].id;
        break;
      }
    }
    if(id){
      const hit=await feed(`https://store.steampowered.com/api/appdetails?appids=${id}&cc=us&l=russian`,'Steam metadata');
      const d=hit?.[id]?.data;
      if(!d||d.type!=='game'||d.steam_appid!==id)return;
      if(g.archiveAppid){
        for(const f of ['archiveAppid','archiveChecked','reviews','posPct','ratingsChecked'])delete g[f];
      }
      g.appid=id;
      g.steamFacts=steamFacts(d);
      if(Number.isInteger(d.metacritic?.score)&&d.metacritic.score>0&&d.metacritic.score<=100){
        g.metacritic=d.metacritic.score;
        delete g.criticChecked;
      }
      const stream=steamTrailer(d.movies);
      if(stream){g.video=stream;delete g.videoAudio}
      if(d.screenshots?.length)g.shots=(d.screenshots||[]).slice(0,4).map(s=>({image:web(s.path_full),thumb:web(s.path_thumbnail)})).filter(s=>s.image&&s.thumb);
      g.poster=base!==title&&g.cover?g.cover:web(d.header_image);
      g.genre=(d.genres||[]).map(t=>t.description).slice(0,3);
      g.developer=d.developers?.[0]||'';
      if(!g.summary&&d.short_description)g.descriptionSource=d.short_description;
      if(!g.summary&&/[а-яё]{3}/i.test(d.short_description||''))g.summary=normalize(d.short_description);
    }
    g.checked=new Date(now).toISOString().slice(0,10);
  }
  for(let i=0;i<pending.length;i+=3)await Promise.all(pending.slice(i,i+3).map(enrich));
  await updateStoreData(games,now,feed);
}
