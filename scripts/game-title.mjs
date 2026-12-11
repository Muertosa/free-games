// Feed labels identify the giveaway's storefront, not a separate release of the game.
const stores = new Map([
  ['steam', 'Steam'], ['gog', 'GOG'], ['gog.com', 'GOG'],
  ['itch.io', 'itch.io'], ['itchio', 'itch.io'], ['stove', 'STOVE'],
  ['epic', 'Epic Games'], ['epic games', 'Epic Games'], ['epic games store', 'Epic Games'],
  ['indiegala', 'IndieGala'], ['humble bundle', 'Humble Bundle'], ['pc', 'PC']
]);

export function lookupTitle(game) {
  const title = game.title.trim();
  const suffix = title.match(/\s*\(([^()]+)\)$/);
  if (!suffix) return title;
  const label = suffix[1].trim().toLowerCase().replace(/\s+key$/, '');
  const store = stores.get(label);
  const genericPC = game.source === 'gp' && game.store === 'PC';
  if (!store || (store !== game.store && !genericPC)) return title;
  return title.slice(0, suffix.index).trim() || title;
}

export function baseEditionTitle(title) {
  return title.replace(/\s+(?:[-–—:]\s*)?(?:deluxe|ultimate|standard|collector['’]s) edition$/i, '').trim();
}
