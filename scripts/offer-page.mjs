const providers={
  IndieGala:'freebies.indiegala.com',
  'itch.io':'itch.io',
  STOVE:'store.onstove.com',
  Steam:'alienwarearena.com'
};
const allowed=(host,domain)=>host===domain||host.endsWith('.'+domain);

export async function offerPage(game){
  const domain=providers[game.store];
  if(!domain)return;
  let url=new URL(game.url);
  const signal=AbortSignal.timeout(10000);
  for(let hop=0;hop<5;hop++){
    const referral=url.hostname==='www.gamerpower.com'&&url.pathname.startsWith('/open/');
    if(url.protocol!=='https:'||url.port||url.username||url.password||(!referral&&!allowed(url.hostname,domain)))return;
    const response=await fetch(url,{signal,redirect:'manual',headers:{'User-Agent':'ZeroDrop/1.0 (+https://zerodrop.download/)'}});
    if(response.status>=300&&response.status<400&&response.headers.has('location')){
      await response.body?.cancel();
      url=new URL(response.headers.get('location'),url);
      continue;
    }
    if(!referral&&[404,410].includes(response.status)&&game.regions?.kind){
      await response.body?.cancel();
      return {closed:true};
    }
    if(!response.ok||referral||!response.headers.get('content-type')?.includes('text/html'))return;
    return inspectOffer(game,await response.text(),url);
  }
}

export function inspectOffer(game,html,url){
  const pageTitle=html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]||'';
  const compact=s=>s.toLowerCase().replace(/&amp;/g,'and').replace(/[^\p{L}\p{N}]/gu,'');
  const name=compact(game.title.replace(/\s*\(itch\.?io\)$/i,''));
  if(!name||!compact(pageTitle).includes(name))return;
  let kind;
  if(game.store==='IndieGala'&&/loginBeforeAddToLibrary[^>]*>\s*add to library\s*<\/a>/i.test(html))kind='library';
  if(game.store==='STOVE'&&/Discount\s*\|\s*100% Off\s*\|\s*STOVE/i.test(pageTitle))kind='sale';
  if(game.store==='itch.io'&&/"actual_price":0(?:\.0+)?(?=\s*[,}])/.test(html)){
    if(/class="button buy_btn"[^>]*>\s*Download or claim<\/a>/i.test(html))kind='claim';
    else if(/class="button buy_btn"[^>]*>\s*Download Now<\/a>/i.test(html))kind='download';
  }
  if(game.keys&&game.store==='Steam'&&/steam (?:game )?key giveaway/i.test(pageTitle))kind='key';
  // Absence of a button alone could be a layout change or a login wall.
  if(!kind){
    if(game.store==='IndieGala'&&/>\s*(?:this )?(?:giveaway|promotion|offer) (?:has )?(?:ended|expired)[.!]?\s*</i.test(html))return {closed:true};
    if(game.store==='STOVE'&&/Discount\s*\|\s*(?:[1-9]?\d)% Off\s*\|\s*STOVE/i.test(pageTitle))return {closed:true};
    if(game.store==='itch.io'&&/"actual_price":\s*[1-9]\d*(?:\.\d+)?(?=\s*[,}])/.test(html)&&/class="button buy_btn"[^>]*>Buy Now/i.test(html))return {closed:true};
    return;
  }
  const yes=new Set(),no=new Set();
  if(kind==='key')return {kind,yes,no};
  // Only accept explicit territories of this free product, never the seller's address.
  for(const match of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
    let data;
    try{data=JSON.parse(match[1])}catch{continue}
    for(const product of [data?.['@graph']||data].flat()){
      if(!product||compact(String(product.name||''))!==name)continue;
      for(const offer of [product.offers].flat()){
        if(!offer||offer['@type']!=='Offer'||!/^0(?:\.0+)?$/.test(String(offer.price))||
            offer.availability!=='https://schema.org/InStock'||offer.url&&offer.url!==url.href)continue;
        if(offer.priceValidUntil&&!(Date.parse(offer.priceValidUntil)>Date.now()))continue;
        if(offer.validFrom&&!(Date.parse(offer.validFrom)<=Date.now()))continue;
        for(const [field,set] of [['eligibleRegion',yes],['ineligibleRegion',no]]){
          for(const place of [offer[field]].flat()){
            const code=typeof place==='string'?place:place?.identifier||place?.name;
            if(/^[A-Z]{2}$/.test(code))set.add(code);
          }
        }
      }
    }
  }
  return {kind,yes,no};
}
