import assert from 'node:assert/strict';
import {isNewAnnouncement,watch,steamItems,collectSteam,steam} from './steam.mjs';
import {refresh} from './retired-feeds.mjs';
import {picks} from './picks.mjs';
const date=Date.UTC(2026,11,13,16);
const feed=(id)=>'<item><title>Winter update</title><description>'+('New events for all players. '.repeat(5))+'&lt;div data-youtube=&quot;&amp;quot;Test1234567&quot;&gt;&lt;/div&gt;</description><guid isPermaLink="true">https://store.steampowered.com/news/app/'+id+'/view/1234</guid><pubDate>'+new Date(date).toUTCString()+'</pubDate><enclosure url="https://clan.fastly.steamstatic.com/images/123/abcdef.jpg"/></item>';
const xml=feed(watch[0][0]);
const parse=s=>steamItems(s,watch[0],date);
const original=parse(xml)[0];
const earlier={...original,u:original.u+'5',date:original.date-3600000};
assert.equal(isNewAnnouncement(earlier,[original]),false);
assert.equal(isNewAnnouncement(original,[earlier]),true);
assert.equal(isNewAnnouncement(earlier,[{...original,u:'https://example.org/'}]),true);
assert.equal(parse(xml)[0].assets.vid[0],'Test1234567');
assert.equal(parse(xml.replace('clan.fastly.steamstatic.com','other.example')).length,0);
assert.equal(parse(xml.replace('Test1234567','no-video')).length,0);
assert.equal(parse(feed(1234)).length,0);
assert.equal(parse(xml.replace('Winter update','Mystery Box')).length,0);
assert.equal(steamItems(xml,watch[0],date+9*86400000).length,0);
const checked=new Set();
for(let i=0;i<4;i++)await collectSteam(async u=>{
  const id=Number(u.split('/app/')[1].split('/')[0]);
  checked.add(id);return new Response(feed(id));
},date+i*1800000);
assert.equal(checked.size,watch.length);
assert.equal(picks.length,new Set(picks.map(s=>s.u)).size);
for(const s of picks){
 assert.match(s.u,/^https:\/\/(?:store\.steampowered\.com|blog\.playstation\.com)\//);
 assert(!/t\.me\//i.test(JSON.stringify(s)));
 assert(s.images.length&&s.vid.length+s.mp4.length>0);
}
const day='2026-12-13';
const env={NEWS:{get:id=>({day,calls:id==='steam'?1:id==='xbox'?4:3,stories:[]})}};
assert.equal(await refresh(env,steam,date),'daily-limit');
console.log('OK: Steam publisher feeds, media, rotation, sources, daily quota');
