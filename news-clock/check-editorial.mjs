import assert from 'node:assert/strict';
import site from '../domain/worker.mjs';
import clock from './worker.mjs';
import {channelItems,cleanDraft} from './editorial.mjs';

const now=Date.now(),date=new Date(now-15*3600000).toISOString();
const cdn='https://cdn4.telesco.pe/file/';
const text='В Race Example добавили две трассы для гонок по льду. На озере нужно обгонять соперников, объезжая полыньи. Обновление доступно всем игрокам.';
const post='<div data-post="cybers/123456"><i class="tgme_widget_message_video_thumb" style="background-image:url(\''+cdn+'thumb\')"></i><video src="'+cdn+'clip.mp4?abc"></video><div class="tgme_widget_message_text js-message_text">'+text+'<br/><br/><tg-emoji><b>🎮</b></tg-emoji><a href="https://t.me/+aaa">КиберТопор — Подписаться</a></div><time datetime="'+date+'"></time></div>';
const modUrl='https://www.curseforge.com/minecraft/mc-mods/race-example';
const linked=post.replace(text,'<a href="'+modUrl+'?utm_source=news">'+text+'</a>');
const items=channelItems(linked,now);
assert.equal(items.length,1);
assert.equal(items[0].text,text);
assert.deepEqual(items[0].links,[modUrl]);
assert.equal(items[0].assets.mp4.length,1);
for(const bad of [post.replace(cdn,'https://cdn4.telesco.pe.example.com/'),post.replace(text,'Инсайдер сообщил, что '+text),post.replace('tgme_widget_message_text','tgme_widget_message_forwarded'),post.replace(text,'Реклама '+text),post.replace(date,'2000-01-01')])assert.equal(channelItems(bad,now).length,0);
assert.throws(()=>channelItems(post.replace('cybers/','other/'),now));
assert(!cleanDraft({title:'Кибер Топор',body:[]}));
const draft='В Race Example появились две ледовые трассы\nИгроки теперь могут соревноваться на замёрзшем озере и объезжать полыньи.\nОбе трассы уже доступны всем игрокам.';
const data=new Map(),assets=new Map(),requests=[];
const env={EDITORIAL_CHANNEL:'cybers',NEWS:{
  get:(k)=>k.startsWith('media:')?assets.get(k):structuredClone(data.get(k)),
  put:(k,v,o)=>{if(k.startsWith('media:')){assert(o.expirationTtl>15*86400);assets.set(k,v)}else data.set(k,JSON.parse(v))}
},ASSET_LIMIT:{limit:()=>({success:true})}};
let calls=0;
env.AI={run:(model,opts)=>{
  assert.doesNotMatch(JSON.stringify(opts.messages),/кибертопор|t\.me\/|cybers/iu);
  return {response:[text,draft,'YES'][calls++]};
}};
const original=globalThis.fetch;
try{
  globalThis.fetch=async(url,opts)=>{
    assert.equal(opts.redirect,'manual');
    requests.push(url);
    if(url==='https://t.me/s/cybers')return new Response(linked);
    if(url.startsWith(cdn))return new Response('123456',{headers:{'content-type':url.endsWith('thumb')?'image/jpeg':'video/mp4','content-length':'6'}});
    if(url.endsWith('/feed/'))return new Response('<rss/>');
    if(url.startsWith('https://store.steampowered.com/feeds/'))return new Response('<rss/>');
    throw Error('Unexpected request');
  };
  const event={scheduledTime:now};
  const status=await clock.scheduled(event,env);
  assert.match(status[0],/^editorial В Race/);
  assert(requests.includes('https://dtf.ru/games'));
  assert(!requests.some(s=>/steampowered|news\.xbox|blog\.playstation/.test(s)));
  assert.equal(assets.size,2);
  await clock.scheduled(event,env);
  assert.equal(calls,3);
  assert.equal(data.get('steam').stories.length,1);
  assert.equal(data.get('steam').stories[0].sourceDate,Date.parse(date));
  const get=(path,headers)=>site.fetch(new Request('https://zerodrop.download'+path,{headers}),env);
  const output=await (await get('/news.json')).json();
  const published=output.find(s=>s.title===draft.split('\n')[0]);
  assert(published);
  assert.equal(published.date,now);
  assert(!('sourceDate' in published));
  assert.equal(published.source,'ZeroDrop');
  assert.equal(published.u,'https://zerodrop.download/');
  assert.deepEqual(published.links,[{url:modUrl,label:'Скачать на CurseForge'}]);
  assert(output.every(s=>s.source&&s.u&&!('ai' in s)));
  assert(output.every(s=>s.source==='ZeroDrop'&&s.u==='https://zerodrop.download/'));
  assert(output.some(s=>s.links.some(l=>l.url==='https://store.steampowered.com/app/5639770/PESTBOUND/')));
  assert.doesNotMatch(JSON.stringify(published),/cybers|телеграм|кибертопор|telesco|t\.me\/|editorial|123456/iu);
  assert.equal((await get(published.images[0])).headers.get('Content-Type'),'image/jpeg');
  const range=await get(published.mp4[0],{Range:'bytes=1-3'});
  assert.equal(range.status,206);assert.equal(await range.text(),'234');
  assert.equal((await get(published.mp4[0],{Range:'bytes=10-11'})).status,416);
  assert.equal((await get('/news/media/steam')).status,404);
  data.get('steam').calls=12;
  assert.equal((await clock.scheduled(event,env))[0],'editorial daily-limit');
  console.log('OK: channel scope, filters, priority, media, daily budget, AI input, public response, deduplication and playback');
}finally{globalThis.fetch=original}

