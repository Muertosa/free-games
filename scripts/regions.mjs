import {offerPage} from './offer-page.mjs';
// Countries are ordered once for both the storefront queries and the flag picker.
export const countries='BY RU KZ UZ AM AZ KG TJ MD TM UA GE LV LT EE PL DE TR CZ FR GB IT ES NL FI RS RO IL AE US CA BR AR CN KR JP IN AU ID SA'.split(' ');
const HOUR=3600000;
const epicHost='https://api.egdata.app';
const title=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[®™©]/g,'').replace(/\s+/g,' ').trim();
const epicSlug=g=>g.url?.match(/^https:\/\/store\.epicgames\.com\/(?:[\w-]+\/)?p\/([\w-]+)\/?$/)?.[1];

export function steamStatus(item,now,permanent=false){
  if(item?.unavailable_for_country_restriction===true)return 'no';
  if(item?.success!==1||!item.visible||item.type!==0)return;
  if(permanent)return item.is_free===true&&!item.is_free_temporarily?'yes':undefined;
  const offers=[item.best_purchase_option,...rowsOf(item.purchase_options)];
  if(offers.some(o=>o?.is_free_to_keep===true&&o.free_to_keep_ends*1000>now&&!o.bundleid&&
    (o.final_price_in_cents==='0'||o.final_price_in_cents===0)))return 'yes';
}

function promoActive(o,now){
  return o?.offerType!=='ADD_ON'&&o?.price?.totalPrice?.discountPrice===0&&
    rowsOf(o.promotions?.promotionalOffers).some(group=>rowsOf(group.promotionalOffers).some(p=>
      p.discountSetting?.discountPercentage===0&&Date.parse(p.startDate)<=now&&Date.parse(p.endDate)>now));
}
const slugOf=o=>rowsOf(o.customAttributes).find(a=>a.key==='com.epicgames.app.productSlug')?.value||
  o.offerMappings?.[0]?.pageSlug||o.catalogNs?.mappings?.[0]?.pageSlug||o.productSlug;
function sameEpic(g,o){
  if(g.id==='ep-'+o.id)return true;
  return !!epicSlug(g)&&epicSlug(g)===slugOf(o)&&title(g.title)===title(o.title);
}
export function territoryStatus(offer,cc){
  const deny=offer?.countriesBlacklist,allow=offer?.countriesWhitelist;
  if(Array.isArray(deny)&&deny.includes(cc)||Array.isArray(allow)&&allow.length&&!allow.includes(cc))return 'no';
  // An empty deny list says nothing about the current price in the local store.
}
const regionalFeed=cc=>'https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions?locale=en-US&country='+cc+'&allowCountries='+cc;
const rowsOf=list=>Array.isArray(list)?list.filter(item=>item&&typeof item==='object'):[];
const epicRows=d=>rowsOf(d?.data?.Catalog?.searchStore?.elements);
async function regionalJSON(url){
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(8500),headers:{'User-Agent':'ZeroDrop/1.0 (+https://zerodrop.download/)'}});
  if(!response.ok)throw Error('HTTP '+response.status);
  return response.json();
}
async function batches(items,task){
  let next=0;
  await Promise.all(Array.from({length:Math.min(5,items.length)},async()=>{
    while(next<items.length)await task(items[next++]);
  }));
}

export function freePrice(record,id,cc,now){
  if(record?.offerId!==id||record.country!==cc||record.price?.discountPrice!==0||!(record.price.originalPrice>0))return false;
  const age=now-Date.parse(record.updatedAt);
  return age>=0&&age<24*HOUR&&rowsOf(record.appliedRules).some(rule=>
    (!rule.startDate||Date.parse(rule.startDate)<=now)&&Date.parse(rule.endDate)>now);
}

// Run once during publication. Never send a visitor's location or account to a store.
export async function updateRegions(games,now=Date.now(),feed=regionalJSON,inspect=offerPage){
  let failures=0;
  const timeout=Date.now()+95000;
  async function read(url){
    if(Date.now()>=timeout)return;
    try{return await feed(url)}catch{failures++}
  }
  const pending=[];
  for(const g of games){
    const direct=!g.keys&&(g.store==='Steam'&&Number.isSafeInteger(g.appid)&&g.appid>0||
      g.store==='Epic Games'&&(epicSlug(g)||/^ep-[a-f0-9]{32}$/.test(g.id))||
      g.store==='GOG'&&/^gog-\d+$/.test(g.id));
    const external=g.url&&(['IndieGala','STOVE','itch.io'].includes(g.store)||g.keys&&g.store==='Steam');
    const campaign=['v2',g.id,g.appid||'',g.published||'',g.end||g.day||'',epicSlug(g)||'',g.store,g.url].join('|');
    const undated=external&&!g.end&&!g.day&&!g.freeSince;
    if(g.storeCheck?.campaign!==campaign||!undated)delete g.storeCheck;
    if((!direct&&!external)||(g.expired&&!g.storeCheck?.closed)||g.end&&Date.parse(g.end)<=now){delete g.regions;continue}
    if(g.regions?.campaign!==campaign||!Number.isFinite(g.regions.checked)||g.regions.checked>now||now-g.regions.checked>=24*HOUR)delete g.regions;
    // Check open-ended offers on every hourly run. Other region data has a six-hour TTL.
    if(!undated&&g.regions?.checked>now-6*HOUR)continue;
    if(g.storeCheck?.closed)g.expired=true;
    pending.push({g,campaign,external,undated,status:new Map()});
  }
  const steam=pending.filter(x=>!x.external&&x.g.store==='Steam');
  const epic=pending.filter(x=>x.g.store==='Epic Games');
  const gog=pending.filter(x=>x.g.store==='GOG');
  const us=epic.length?await read(regionalFeed('US')):null;
  const weekly=epicRows(us).filter(o=>promoActive(o,now));
  await batches(epic,async row=>{
    const {g}=row,slug=epicSlug(g);
    const promo=weekly.find(o=>sameEpic(g,o));
    const id=promo?.id||(/^ep-[a-f0-9]{32}$/.test(g.id)?g.id.slice(3):
      slug&&(await read(epicHost+'/offer-by-slug/'+slug))?.id);
    if(!/^[a-f0-9]{32}$/i.test(id))return;
    if(promo||g.id==='ep-'+id)row.offer=id;
    const info=await read(epicHost+'/offers/'+id);
    if(info?.id!==id||title(info.title)!==title(g.title))return;
    row.offer=id;
    for(const cc of countries)if(territoryStatus(info,cc))row.status.set(cc,'no');
  });
  const work=[];
  if(steam.length)work.push(async cc=>{
    const request={ids:steam.map(({g})=>({appid:g.appid})),context:{language:'english',country_code:cc},data_request:{include_all_purchase_options:true}};
    const data=await read('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json='+encodeURIComponent(JSON.stringify(request)));
    for(const item of rowsOf(data?.response?.store_items)){
      const row=steam.find(r=>r.g.appid===item.appid),state=steamStatus(item,now,!!row?.g.freeSince);
      if(row&&state)row.status.set(cc,state);
    }
  });
  if(epic.length)work.push(async cc=>{
    const data=cc==='US'?us:await read(regionalFeed(cc));
    for(const o of epicRows(data)){
      if(!promoActive(o,now))continue;
      const row=epic.find(x=>x.offer===o.id||sameEpic(x.g,o));
      if(row&&!row.status.has(cc))row.status.set(cc,'yes');
    }
  });
  if(gog.length)work.push(async cc=>{
    const data=await read('https://catalog.gog.com/v1/catalog?limit=48&productType=in:game&price=between:0,0&countryCode='+cc+'&locale=en-US&discounted=eq:true');
    for(const p of rowsOf(data?.products)){
      const row=gog.find(x=>x.g.id==='gog-'+p.id);
      if(row&&p.productType==='game'&&Number(p.price?.baseMoney?.amount)>0&&/^0(?:\.0+)?$/.test(String(p.price?.finalMoney?.amount)))row.status.set(cc,'yes');
    }
  });
  await batches(countries.flatMap(cc=>work.map(fn=>()=>fn(cc))),fn=>fn());
  await batches(pending.filter(row=>row.external||row.offer&&row.status.size<countries.length),async row=>{
    const {g,status,offer}=row;
    if(Date.now()>=timeout)return;
    if(row.external){
      let page;
      try{page=await inspect(g)}catch{failures++;return}
      if(!page)return;
      if(page.closed){
        if(!row.undated)return;
        // Two separate hourly observations prevent a transient removal from hiding a game.
        g.storeCheck??={campaign:row.campaign,first:now};
        if(now-g.storeCheck.first>=30*60000){
          g.storeCheck.closed=true;
          g.expired=true;
          delete g.regions;
        }
        return;
      }
      if(g.storeCheck){
        if(!g.missing)g.expired=false;
        delete g.storeCheck;
      }
      row.kind=page.kind;
      for(const cc of countries){
        if(page.no.has(cc))status.set(cc,'no');
        else if(page.yes.has(cc))status.set(cc,'yes');
      }
      return;
    }
    const prices=await read(epicHost+'/offers/'+offer+'/regional-price');
    for(const entry of Object.values(prices||{})){
      const record=entry?.currentPrice,cc=record?.country;
      if(countries.includes(cc)&&!status.has(cc)&&freePrice(record,offer,cc,now))status.set(cc,'yes');
    }
  });
  for(const {g,campaign,status,kind} of pending){
    if(!status.size&&!kind)continue; // Keep an earlier, still fresh snapshot during outages.
    g.regions={campaign,checked:now,kind,yes:countries.filter(cc=>status.get(cc)==='yes'),no:countries.filter(cc=>status.get(cc)==='no')};
  }
  if(failures)console.warn('Regional requests without a response:',failures);
}
