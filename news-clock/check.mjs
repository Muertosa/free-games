import {parse} from './worker.mjs';
import assert from 'node:assert/strict';
import {refresh,candidates,media,sources} from './retired-feeds.mjs';
const date=Date.UTC(2026,11,12,16),src=sources[0],u=src.base+'2026/12/12/race-example/';
const image='https://xboxwire.thesourcemediaassets.com/sites/2/cover.jpg';
const xml='<item><title>Race Example launches</title><link>'+u+'</link><pubDate>'+new Date(date).toUTCString()+'</pubDate><content:encoded><![CDATA[<p>'+('Race Example gets 2 maps. '.repeat(9))+'</p>]]></content:encoded></item>';
const html='<meta property="og:image" content="'+image+'"><article><iframe src="https://www.youtube.com/embed/d0123456789"></iframe></article>';
const draft='Для Race Example вышло обновление с двумя картами\nВ Race Example добавили две новые карты для гонок по бездорожью.\nИгроки могут выбрать любую из двух трасс перед началом гонки.';
const [item]=candidates(xml,src,date);
assert.equal(item.u,u);
assert.equal(candidates(xml.replace(u,'https://example.com/'),src,date).length,0);
assert.equal(candidates(xml.replace('Race','Anime Race'),src,date).length,0);
assert.equal(candidates(xml,src,date+8*86400000).length,0);
assert.equal(media(html.replace('https://xboxwire.thesourcemediaassets.com','https://invalid.com'),src),null);
assert.equal(media(html.replace('youtube','other'),src),null);
assert.equal(parse(draft.replace('двумя','18'),item),null);
assert.equal(parse(draft+'<script>',item),null);
assert.equal(parse(draft.replace('вышло обновление с двумя картами','две новые игровые классы'),item),null);
let state={stories:[]},calls=0,review='NO',offline=false;
const original=globalThis.fetch;
try{
globalThis.fetch=async(url,opts)=>{
  assert.equal(opts.redirect,'manual');
  if(offline)throw Error('offline');
  if(url===src.base+'feed/')return new Response(xml);
  if(url===u)return new Response(html);
  if(url.startsWith('https://www.youtube.com/oembed?'))return Response.json({type:'video',title:'Race Example'});
  assert.equal(url,image);return new Response(null,{headers:{'Content-Type':'image/jpeg'}});
};
const env={NEWS:{get:()=>structuredClone(state),put:(k,v)=>{state=JSON.parse(v)}},
  AI:{run:()=>({response:['Race Example',draft,review][calls++%3]})}};
assert.equal(await refresh(env,src,date),'rejected');
assert.equal(state.stories.length,0);
assert.equal(await refresh(env,src,date),'no-match');
review='YES';
await refresh(env,src,date+86400000);
assert.equal(state.stories.length,1);assert.equal(state.stories[0].vid[0],'d0123456789');
assert.equal(await refresh(env,src,date+86400000),'no-match');assert.equal(calls,6);
offline=true;await assert.rejects(refresh(env,src,date+86400000),/offline/);
assert.equal(state.stories.length,1);
state.calls=src.limit;assert.equal(await refresh(env,src,date+86400000),'daily-limit');
console.log('OK: publisher and media allowlists, AI review, bad dates, deduplication, quota and outage retention');
}finally{globalThis.fetch=original}
