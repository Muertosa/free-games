import assert from 'node:assert/strict';
import site from '../domain/worker.mjs';
import clock,{draft,formatNews} from './worker.mjs';
import {article,headlines,gamesPage,nativeVideos,playableVideos} from './dtf.mjs';
import {channelItems} from './editorial.mjs';
import {daily} from './desk.mjs';

const now=Date.UTC(2026,11,14,21,35);
const u=gamesPage+'/1234567-winter-update',heading='В Snow Track вышло обновление с ледовыми гонками';
const img='https://leonardo.osnova.io/00002222-6666-aabb-9999-000022221111/-/scale_crop/1184x/';
const page='<a class="noshrink" href="/games/1234567-winter-update"><time datetime="'+new Date(now).toISOString()+'"></time></a><div class="content-title"><a href="/games/1234567-winter-update">В Snow Track вышло обновление с <span title="Материал редакции">ледовыми гонками</span></a></div>';
const body='Теперь можно устроить гонки на замёрзшей реке. Вдоль берега стоят маяки. Если они загораются, значит, лёд впереди тонкий. Игрок может объехать опасный участок по берегу и обойти соперника.';
const link='https://store.steampowered.com/app/1234/';
const html='<link rel="canonical" href="'+u+'"><article class="content__blocks">'+
  '<figure><ul class="block-list"><li>'+body+'</li></ul><a href="https://api.dtf.ru/v2.8/redirect?to='+encodeURIComponent(link)+'&postId=1234567"></a></figure>'+
  '<figure><div class="block-media"><img src="'+img+'"></div></figure>'+
  '<figure><div class="block-text"><p>Пополнить Steam можно на DTF.</p></div></figure>'+
  '<figure><div class="block-osnova-embed"><div class="block-text"><p>Нежелательная цитата.</p></div></div></figure></article>';
const [card]=headlines(page,now);
const uuid='00002222-6666-aabb-9999-000022221111';
const video='https://leonardo.osnova.io/'+uuid+'/-/format/mp4/';
const data={uuid,isVideo:true,has_audio:true};
const entry={id:1234567,isPublished:true,isEditorial:true,blocks:[
  {type:'media',data:{items:[{image:{data}},{image:{data}}]}}
]};
const markup='<script>window.__INITIAL_STATE__ = '+JSON.stringify({'entry@1234567':entry})+';</script>';
const withMovie=html.replace('</article>','<figure><a href="https://youtu.be/0123456789A">Video</a></figure></article>')+markup;
assert.deepEqual(nativeVideos(markup,u),[video]);
assert.deepEqual(nativeVideos(markup,u.replace('1234567','7654321')),[]);
for(const bad of [markup.replaceAll(uuid,'../other'),markup.replaceAll('has_audio":true','has_audio":false'),
  markup.replace('"isEditorial":true','"isEditorial":false'),markup.replace('"media"','"media","hidden":true'),markup.replace('{','!')])
  assert.deepEqual(nativeVideos(bad,u),[]);
assert.deepEqual(await playableVideos([video],async()=>new Response('error page')),[]);
assert.deepEqual(await playableVideos([video],async()=>{throw Error('offline')}),[]);
assert.equal(card.title,heading);
assert.equal(headlines(page.replace('Материал редакции','Блог'),now).length,0);
assert.equal(headlines(page.replaceAll('/games/','/cinema/'),now).length,0);
assert.equal(headlines(page,now+37*3600000).length,0);
assert.equal(article(html.replace('leonardo.osnova.io','leonardo.osnova.io.invalid'),card),null);
assert.equal(article(html.replace('canonical','foo'),card),null);
const item=article(html,card);
assert.equal(item.text,body);assert.deepEqual(item.links,[link]);
const raw='В Snow Track появились гонки на замёрзшей реке\n'+body;
const compact=formatNews(raw+' '+body+' Официальное выходное окно запланировано на 2027 год.');
assert(compact.split('\n').length>=3);
assert(!compact.includes('выходное окно'));
assert.equal(formatNews(compact),compact);
let calls=0;
assert.equal(await draft({AI:{run:()=>({response:[raw,raw][calls++]})}},{id:'dtf'},{...item,text:body+' Цена 590 рублей.'}),'filtered-price');
const film='<div data-post="cybers/1234"><i class="tgme_widget_message_photo_wrap" style="background-image:url(\'https://cdn4.telesco.pe/file/abc\')"></i><div class="tgme_widget_message_text">Вышел первый трейлер фильма о монстрах. Режиссёр рассказал, что в фильме сыграют два новых актёра. Дата премьеры пока не объявлена.</div><time datetime="'+new Date(now).toISOString()+'"></time></div>';
assert.equal(channelItems(film,now).length,0);
assert.equal(calls,2);
const models=[];
const reviewed=await draft({AI:{run:model=>{
  models.push(model);
  return model.includes('gpt-oss')?{choices:[{message:{content:raw}}]}:{response:models.length===2?'NO':'YES'};
}}},{id:'dtf'},item);
assert.equal(models.length,4);assert.notEqual(models[0],models[1]);
assert.equal(reviewed.title,raw.split('\n')[0]);
let state={day:'2026-12-14',stories:[],calls:daily,neurons:0,attempted:[]},requests=[],off=false;
calls=0;
const env={EDITORIAL_CHANNEL:'cybers',ASSET_LIMIT:{limit:()=>({success:true})},NEWS:{
  get:k=>k==='steam'?structuredClone(state):null,
  put:(k,v)=>{assert.equal(k,'steam');state=JSON.parse(v)}
},AI:{run:()=>({response:[raw,'YES'][calls++],usage:{prompt_tokens:40,completion_tokens:10}})}};
const original=globalThis.fetch;
try{
  globalThis.fetch=async(url,opts)=>{
    assert.equal(opts.redirect,'manual');requests.push(url);
    if(url===gamesPage&&!off)return new Response(page);
    if(url===u)return new Response(withMovie);
    if(url===video){
      assert.equal(opts.headers.Range,'bytes=0-63');
      return new Response(new Uint8Array(64),{status:206,headers:{'Content-Type':'video/mp4','Content-Range':'bytes 0-63/120000'}});
    }
    if(url===img)return new Response(null,{headers:{'Content-Type':'image/png'}});
    throw Error('offline');
  };
  const poll=scheduledTime=>clock.scheduled({scheduledTime},env);
  await poll(now);
  assert.deepEqual(requests.sort(),[gamesPage,'https://t.me/s/cybers'].sort());
  assert.equal(state.queue.length,1);assert.equal(calls,0);
  state.calls=11;
  await poll(now+1);
  assert.equal(state.lastPoll.result,'editorial reserved');assert.equal(calls,0);
  off=true;
  const midnight=Date.UTC(2026,11,15,0,5);
  await poll(midnight);
  assert.equal(calls,2);assert.equal(state.stories.length,1);
  assert.equal(state.stories[0].u,u);assert.equal(state.calls,1);
  assert.deepEqual(state.stories[0].vid,['0123456789A']);
  assert(!requests.some(s=>s.includes('youtube.com')));
  assert.equal(state.history.at(-1).status,'published');
  off=false;await poll(midnight+3*3600000);
  assert.equal(state.queue.length,0);assert.equal(calls,2);
  assert(!requests.some(s=>/steampowered|news\.xbox|blog\.playstation/.test(s)));
  state.stories.push({...state.stories[0],u:u+'-evil',images:['https://example.com/image.jpg']});
  state.stories.push({...state.stories[0],u:u+'-invalid',vid:[],mp4:['https://example.org/file.mp4']});
  const result=await (await site.fetch(new Request('https://zerodrop.download/news.json'),env)).json();
  assert.equal(state.stories[0].source,'DTF');
  const dtf=result.filter(s=>s.title===reviewed.title);
  assert.equal(dtf.length,1);assert.equal(dtf[0].images[0],img);
  assert.deepEqual(dtf[0].mp4,[video]);assert.deepEqual(dtf[0].vid,[]);
  assert(result.every(s=>s.source==='ZeroDrop'&&s.u==='https://zerodrop.download/'));
  assert(!JSON.stringify(result).includes(u));
  assert(!('originalTitle' in dtf[0]));assert.equal(dtf[0].links[0].url,link);
  console.log('OK: DTF newsroom, media, links, price, queue, UTC reset, deduplication and feed isolation');
}finally{globalThis.fetch=original}
