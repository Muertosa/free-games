import {storeJSON} from './store-data.mjs';

const api='https://api.egdata.app';
const titleKey=s=>String(s||'').replace(/[®™©]/g,'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();

// Holiday placeholders can have a different offer ID and namespace from the
// product they unlock. Never infer the price from a title search or a DLC.
export async function epicListPrice(slug,title,read=storeJSON){
  if(!/^[\w-]+$/.test(slug)||!titleKey(title))return null;
  const match=await read(api+'/offer-by-slug/'+slug,'Epic product ID');
  if(!/^[a-f0-9]{32}$/.test(match?.id||''))return null;
  const url=api+'/offers/'+match.id;
  const product=await read(url,'Epic product');
  if(product?.id!==match.id||!product.namespace||product.offerType!=='BASE_GAME'||
    product.isCodeRedemptionOnly||titleKey(product.title)!==titleKey(title))return null;
  if(product.productSlug!==slug&&!product.offerMappings?.some(m=>m.pageType==='productHome'&&m.pageSlug===slug))return null;
  const prices=await read(url+'/regional-price','Epic regional prices');
  const usd={};
  for(const region of ['CIS','US']){
    const row=prices?.[region]?.currentPrice;
    const cents=row?.price?.originalPrice;
    if(row?.offerId===match.id&&row.namespace===product.namespace&&row.region===region&&
      row.price?.currencyCode==='USD'&&Number.isSafeInteger(cents)&&cents>0)usd[region]=cents/100;
  }
  return usd.CIS||usd.US?usd:null;
}
