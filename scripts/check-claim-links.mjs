import assert from 'node:assert/strict';
import {detail,listing,spotlight} from './templates.mjs';
import {collect} from './collect.mjs';

const original=globalThis.fetch;
const now=Date.UTC(2026,1,1);
const source='https://www.gamerpower.com/open/sample-mobile';
const fixture={id:254001,type:'Game',status:'Active',title:'Sample (Mobile) Giveaway',
  platforms:'Epic Games Store, Android, iOS',worth:'$9',open_giveaway_url:source,
  end_date:'2026-02-10 12:00:00',published_date:'2026-01-31 12:00:00'};
async function offer(row,target){
  globalThis.fetch=async url=>{
    if(String(url)===source)return Response.redirect(target,301);
    if(String(url).includes('gamerpower.com/api/giveaways'))return Response.json([row]);
    return Response.json({});
  };
  try{return (await collect({}, {},now)).games[0]}
  finally{globalThis.fetch=original}
}
const mobile=await offer(fixture,'https://store.epicgames.com/mobile?lang=en');
assert.equal(mobile.mobile,true);
assert.ok(listing([mobile]).includes('Для телефона'));
assert.ok(detail(mobile,'').includes('"gamePlatform":"Mobile"'));
assert.ok(!detail(mobile,'').includes(' · ПК'));
assert.ok(spotlight([mobile],[],now).featured.includes('Для телефона'));
assert.ok(detail(mobile,'').includes('<h1>Sample</h1>'));
assert.equal(mobile.url,'https://store.epicgames.com/mobile');
assert.ok(detail(mobile,'').includes('на телефоне'));
const itch={...fixture,title:'Sample (Itchio) Giveaway',platforms:'PC, itch.io'};
const direct=await offer(itch,'https://studio.itch.io/sample');
assert.equal(direct.url,'https://studio.itch.io/sample');
assert.ok(!direct.mobile&&!detail(direct,'').includes('Сначала откроется GamerPower'));
for(const target of ['https://studio.itch.io.example.com/sample','https://studio.itch.io/','https://studio.itch.io/sample?token=x']){
  const indirect=await offer(itch,target);
  assert.equal(indirect.url,source);
  assert.ok(detail(indirect,'').includes('Сначала откроется GamerPower'));
  assert.ok(!detail(indirect,'').includes('Забрать в itch.io'));
  assert.ok(spotlight([indirect],[],now).featured.includes('Сначала откроется GamerPower'));
}
