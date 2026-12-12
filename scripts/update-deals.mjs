import {readFile, writeFile, rename} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {curate} from './deal-quality.mjs';
import {refreshDealMedia} from './deal-media.mjs';

const file = 'deals.json';
const previous = JSON.parse(await readFile(file, 'utf8').catch(error => {
  if (error.code === 'ENOENT') return '{"stores":{}}';
  throw error;
}));
const stores = previous.stores;
const hour = 3600000;
const now = Date.now();
const selection = [['Deal Rating', 3], ['Savings', 2], ['Recent', 1]];
const selectionKey = 'curated-v1:'+JSON.stringify(selection);
let blocked = false;

function normalize(item, storeID) {
  const sale = Number(item.salePrice), normal = Number(item.normalPrice);
  if (String(item.storeID) !== storeID || !item.title?.trim() || !item.dealID ||
      !Number.isFinite(sale) || !Number.isFinite(normal) || sale <= 0 || normal <= sale ||
      item.isOnSale === '0') return null;
  let thumb = '';
  try {
    const url = new URL(item.thumb);
    if (url.protocol === 'https:' && !url.username && !url.password) thumb = url.href;
  } catch { /* The card falls back to its title. */ }
  return {
    dealID: item.dealID, storeID, title: item.title.trim(), thumb,
    salePrice: sale, normalPrice: normal, savings: (1 - sale / normal) * 100,
    steamAppID: item.steamAppID, steamRatingPercent: item.steamRatingPercent,
    steamRatingCount: item.steamRatingCount, metacriticScore: item.metacriticScore
  };
}

async function collect(storeID) {
  const deals = new Map();
  // Bound the selection per store. Include both popular offers and large discounts.
  for (const [sortBy, pages] of selection) {
    for (let pageNumber = 0; pageNumber < pages; pageNumber++) {
      const query = new URLSearchParams({storeID, onSale: '1', pageSize: '60', pageNumber, sortBy});
      const response = await fetch('https://www.cheapshark.com/api/1.0/deals?' + query, {
        headers: {'User-Agent':'ZeroDrop/1.0 (https://zerodrop.download/)'}, signal: AbortSignal.timeout(12000)
      });
      if (response.status === 429) {
        blocked = true;
        const seconds = Number(response.headers.get('Retry-After'));
        previous.retryAfter = Date.now() + Math.max(hour, Number.isFinite(seconds) ? seconds * 1000 : 0);
      }
      if (!response.ok) throw Error('HTTP ' + response.status);
      const rows = await response.json();
      if (!Array.isArray(rows) || !rows.length) throw Error('Invalid deal page');
      for (const row of rows) {
        const deal = normalize(row, storeID);
        if (deal) deals.set(deal.title.toLowerCase(), deal);
      }
      await delay(1100);
      if (rows.length < 60 || Number(response.headers.get('X-Total-Page-Count')) === pageNumber + 1) break;
    }
  }
  if (!deals.size) throw Error('No valid deals');
  const selected=await curate([...deals.values()],stores[storeID]?.deals);
  if(!selected.length)throw Error('No eligible offers with covers');
  return {updated: now, selectionKey, deals:selected};
}

if (previous.retryAfter > now) {
  console.warn('CheapShark cooldown, keeping published prices');
} else {
  delete previous.retryAfter;
  for (const id of ['1','25']) {
    if (blocked) break;
    if (stores[id]?.selectionKey === selectionKey && Math.floor(stores[id].updated / hour) === Math.floor(now / hour)) continue;
    try {
      stores[id] = await collect(id);
      console.log('Store', id, stores[id].deals.length, 'deals');
    } catch (error) {
      console.warn('Store', id, error.message, 'keeping previous prices');
    }
  }
  if (!Object.keys(stores).length) throw Error('No initial deal snapshot');
  previous.media=await refreshDealMedia(stores,previous.media,now);
  await writeFile(file + '.tmp', JSON.stringify(previous) + '\n');
  await rename(file + '.tmp', file);
}
