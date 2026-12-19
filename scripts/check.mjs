import fs from 'node:fs';
import './check-transitions.mjs';
import './check-claim-links.mjs';
import './check-share.mjs';
import './check-spotlight.mjs';
import './check-marks.mjs';
import {recommended,coverOptions,curate} from './deal-quality.mjs';
import {refreshDealMedia} from './deal-media.mjs';
import {publicText} from './public-site.mjs';
import '../visibility.js';
import assert from 'node:assert/strict';
import {fillDescriptions,gameplay} from './descriptions.mjs';
import {latestNews,hasOfferWindow,origin,detail,steamKeys,epicCalendar,spotlight,ratingHtml,hub} from './templates.mjs';
import {steamTrailer,updateStoreData,updateSteamArchive} from './store-data.mjs';
import {collect} from './collect.mjs';
import {epicListPrice} from './epic-price.mjs';
import {readBackloggd,updateBackloggd} from './backloggd.mjs';
import {steamFacts} from './game-facts.mjs';
import {inspectOffer} from './offer-page.mjs';
import {countries,updateRegions,steamStatus,territoryStatus,freePrice} from './regions.mjs';

{
  const time=Date.UTC(2026,11,15),published='2026-11-15';
  assert(!hasOfferWindow({published}));
  assert(!hasOfferWindow({published,day:'N/A'}));
  assert(!hasOfferWindow({published,day:'2027-02-31'}));
  assert(!hasOfferWindow({published,end:'unknown'}));
  assert(hasOfferWindow({published,day:'2027-01-02'}));
  assert(hasOfferWindow({published,end:'2027-01-02T00:00Z'}));
  assert(!hasOfferWindow({freeSince:published}));
  assert(hasOfferWindow({source:'f2p',freeSince:published,showUntil:'2026-11-22'}));
  const game={store:'itch.io',title:'Sea Quest',url:'https://test.itch.io/sea-quest',published};
  const page=body=>inspectOffer(game,'<title>Sea Quest by Developer</title>'+body,new URL(game.url));
  const live=page('<a class="button buy_btn" href="/purchase">Download Now</a>{"actual_price":0}');
  const closed=page('<a class="button buy_btn" href="/purchase">Buy Now</a>{"actual_price":1200}');
  assert.equal(live.kind,'download');
  assert.equal(closed.closed,true);
  assert(!page('<p>Maintenance</p>'));
  const check=(delta,outcome)=>updateRegions([game],time+delta*3600000,async()=>null,async()=>outcome);
  await check(0,live);
  await check(1,closed);
  assert(!game.expired&&game.storeCheck);
  await check(2,undefined);
  assert(!game.expired);
  await check(3,live);
  assert(!game.storeCheck);
  await check(4,closed);
  await check(5,closed);
  assert(game.expired&&!game.regions);
  await check(6,undefined);
  assert(game.expired);
  await check(7,live);
  assert(!game.expired&&game.regions.kind==='download');
  const story='Sail between islands and search for hidden treasure.';
  const source=story+' Grab your free copy now!';
  assert.equal(gameplay(source),story);
  const a={descriptionSource:source},b={descriptionSource:source,summary:'Авторское описание игры.'},c={descriptionSource:'Click here to download now!'};
  fillDescriptions([a,b,c],texts=>{
    assert.deepEqual(texts,[story]);
    return ['Путешествуй между островами и ищи сокровища.'];
  });
  assert.match(a.summary,/сокровища/);
  assert(!('descriptionSource' in a));
  assert.equal(b.summary,'Авторское описание игры.');
  assert(!c.summary);
  fillDescriptions([a,b],()=>assert.fail('Cached description translated twice'));
  console.log('OK: undated offers, expiry confirmation, recovery, description filtering and caching.');
}

const read=path=>fs.readFileSync(path,'utf8');
const {validate,testFor}=globalThis.ZDVisibility;
const raw=JSON.parse(read('catalog.json'));
const policy=validate(raw.moderation||{revision:0,rules:[]});
const hidden=testFor(policy.rules);
const games=raw.games.filter(g=>!hidden(g)),upcoming=raw.upcoming.filter(g=>!hidden(g));
const undated=JSON.parse(read('games/_undated.json'));
assert(raw.games.every(hasOfferWindow));
assert(undated.every(g=>!hasOfferWindow(g)));
assert.equal(new Set([...raw.games,...undated].map(g=>g.slug)).size,raw.games.length+undated.length);
for(const item of [...undated,...raw.games.filter(hidden)]){
  const stub=read('games/'+item.slug+'/index.html');
  assert(stub.includes('noindex')&&!stub.includes('data-gallery=')&&!stub.includes('class="grab"'),item.slug);
}
const checkHide=testFor([{key:'testone',ids:['st-42','gp-13']}]);
assert(checkHide({title:'Test One (Steam Key Giveaway)'}));
assert(checkHide({title:'Different name',id:'gp-13'}));
assert(checkHide({title:'Different name',aliases:['st-42']}));
assert(!checkHide({title:'Test One Deluxe Edition'}));
assert(!checkHide({title:'Test One',mystery:true}));
const priority=g=>g.store==='Steam'?0:g.store==='Epic Games'?1:2;
const active=games.filter(g=>!g.expired).sort((a,b)=>priority(a)-priority(b)||b.worth-a.worth);
const paths=['','games/','games/telegram/','steam/','epic-games/','steam/keys/','epic-games/calendar/',...games.map(g=>'games/'+g.slug+'/')];
const actual=Array.from(read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g),m=>m[1]).sort();
assert.deepEqual(actual,paths.map(p=>origin+p).sort());
assert.equal((read('sitemap.xml').match(/<lastmod>\d{4}-\d\d-\d\d<\/lastmod>/g)||[]).length,paths.length);
assert.deepEqual(read('sitemap.txt').trim().split(/\r?\n/).sort(),actual);
const plane=fs.readFileSync('art/telegram.png');
assert.equal(plane.toString('ascii',1,4),'PNG');
assert(plane.readUInt32BE(16)>=96&&plane.readUInt32BE(16)===plane.readUInt32BE(20)&&plane[25]===6,'Telegram needs a high-resolution square RGBA mask');
assert.match(read('freegamer.css'),/\.tg-plane\{[^}]*mask:url\(art\/telegram\.png\)/);
const channelInvite='https://t.me/+eai5H1pXvK44YmJi';
function checkChannelLinks(html,path){
  const anchors=html.match(/<a\b[^>]*href="https:\/\/t\.me\/[^"]+"[^>]*>[\s\S]*?<\/a>/g)||[];
  const channel=[];
  for(const a of anchors){
    if(a.includes('href="https://t.me/ZeroDropGames?direct"')){
      assert(!a.includes('data-channel-link'),'Contact counted as subscription '+path);
      continue;
    }
    assert(a.includes('href="'+channelInvite+'"')&&a.includes('data-channel-link'),'Wrong channel invitation '+path);
    channel.push(a);
  }
  assert(channel.length,'No channel links '+path);
  return channel;
}
const titles=new Set(),descriptions=new Set();
for(const p of paths){
  const html=read(p+'index.html');
  const published=publicText(html);
  assert.equal((published.match(/src="\/regions\.js\?v=/g)||[]).length,1,'Country picker missing '+p);
  assert(published.includes('data-countries="'+countries.join(' ')+'"'),p);
  assert.equal((html.match(/<script data-zd-move>/g)||[]).length,1,p);
  assert(html.includes('location.replace("'+origin+p+'"+location.search+location.hash)'),p);
  assert(!published.includes('data-zd-move')&&!published.includes('href="/free-games/'),p);
  assert.equal((published.match(/data-analytics="G-62LT5H19BP"/g)||[]).length,1,p);
  assert(!/googletagmanager\.com|connect\.facebook\.net|gtag\(/.test(published),'Tag outside consent manager '+p);
  assert.equal((published.match(/id="zd-ad-choice"/g)||[]).length,1,p);
  assert.equal((published.match(/href="\/privacy\.css\?v=/g)||[]).length,1,p);
  assert(published.includes('data-cookie-settings')&&published.includes('href="/privacy/"'),p);
  assert.equal((published.match(/src="\/metrics\.js\?v=[\w.-]+" data-pixel="1144694324841738"/g)||[]).length,1,p);
  assert.equal((published.match(/data-pixel=/g)||[]).length,1,p);
  assert(!published.includes('facebook.com/tr?'),'No tracking outside the consent handler '+p);
  assert.equal((html.match(/src="[^"]*alerts\.js\?v=/g)||[]).length,1,p);
  assert(!/noindex/i.test(html.match(/<head>[\s\S]*?<\/head>/)[0]),p);
  const title=html.match(/<title>(.+?)<\/title>/)?.[1];
  assert(title&&!titles.has(title),'Duplicate or missing title '+p);titles.add(title);
  const desc=html.match(/<meta name="description" content="([^"]+)"/)?.[1];
  assert(desc&&!descriptions.has(desc),'Duplicate or missing description '+p);descriptions.add(desc);
  if(p)assert(html.includes('"@type":"BreadcrumbList"'),p);
  assert.equal((html.match(/<h1[ >]/g)||[]).length,1,p);
  assert(html.includes(`rel="canonical" href="${origin+p}"`),p);
  assert(html.includes('name="description" content="'),p);
  const header=html.match(/<header[^>]*>[\s\S]*?<\/header>/)?.[0]||'';
  assert.match(header,/<button id="account-trigger"[^>]+aria-controls="account-dialog"[^>]+aria-label="Аккаунт Telegram"/,p);
  assert.match(header,/<span id="account-state" aria-hidden="true">…<\/span>/,p);
  assert.match(header,/<dialog id="account-dialog"[\s\S]*?сэкономил[\s\S]*?Войти через Telegram[\s\S]*?<\/dialog>/,p);
  assert.equal((html.match(/src="[^"]*library\.js\?v=/g)||[]).length,1,p);
  const channelButtons=checkChannelLinks(html,p);
  assert(!html.includes('href="#plane"'),'Legacy Telegram icon '+p);
  assert(channelButtons.some(a=>a.includes('class="telegram"')),'Missing Telegram header '+p);
  for(const a of channelButtons.filter(a=>/class="(?:telegram|primary|zd-btn zd-channel)"|aria-label="Канал Zero Drop в Telegram"/.test(a))){
    assert(a.includes('class="tg-plane" aria-hidden="true"'),'Missing Telegram mask '+p);
  }
  assert(!/data-remind|zd-modal|t\.me\/share\/url|напомнить|добавить в календарь/i.test(html),'Old reminder UI '+p);
  if(!p||p==='epic-games/calendar/'||p.startsWith('games/')&&p!=='games/'){
    const links=channelButtons.filter(a=>a.includes('class="zd-btn zd-channel"'));
    assert.equal(links.length,1,'Direct Telegram channel link '+p);
  }
  assert(!html.includes('data-video=')&&!html.includes('data-shot='),'Stale separate media control '+p);
  for(const g of undated)assert(!html.includes('/games/'+g.slug+'/'),p+' links to an undated giveaway');
  const payload=JSON.parse(html.match(/<script id="zd-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(JSON.parse(html.match(/<script id="zd-visibility" type="application\/json">([\s\S]*?)<\/script>/)[1]),policy);
  assert.equal((html.match(/src="\/free-games\/moderate\.js\?v=/g)||[]).length,1,p);
  assert(![...payload.games,...payload.upcoming,...(payload.media||[])].some(hidden),'Hidden game leaked into '+p);
  const media=new Map([...payload.games,...(payload.media||[])].map(item=>[item.slug,item]));
  for(const [,slug] of html.matchAll(/data-gallery="([a-z0-9-]+)"/g)){
    const original=games.find(game=>game.slug===slug);
    assert(original&&media.has(slug),'Missing gallery data for '+slug);
    assert.equal(media.get(slug).video,original.video);
    assert.equal(media.get(slug).videoAudio,original.videoAudio);
    assert.deepEqual(media.get(slug).shots,original.shots);
  }
  for(const name of ['favicon.svg','favicon.ico','favicon-96x96.png','apple-touch-icon.png','site.webmanifest']){
    assert(html.includes('href="/free-games/'+name+'?v=zd2"'),p+' missing '+name);
  }
  for(const m of html.matchAll(/<script[^>]*type="application\/(?:ld\+)?json"[^>]*>([\s\S]*?)<\/script>/g))JSON.parse(m[1]);
  const schemas=Array.from(html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),m=>JSON.parse(m[1]));
  for(const schema of schemas.filter(s=>s['@type']==='CollectionPage')){
    assert.equal(schema.url,origin+p);
    const items=schema.mainEntity.itemListElement;
    if(!p||p==='games/')assert.deepEqual(items.slice(0,active.length).map(i=>i.url),active.map(g=>origin+'games/'+g.slug+'/'));
    assert.equal(items.length,schema.mainEntity.numberOfItems);
    assert.equal(new Set(items.map(i=>i.url)).size,items.length);
    items.forEach((item,i)=>{
      assert.equal(item.position,i+1);
      assert(actual.includes(item.url)&&html.includes('href="/free-games/'+item.url.slice(origin.length)+'"')&&published.includes('href="'+new URL(item.url).pathname+'"'),'Unlinked item '+item.url);
    });
  }
  for(const m of html.matchAll(/href="\/free-games\/([^"#?]*)/g)){
    const path=m[1];assert(fs.existsSync(!path||path.endsWith('/')?path+'index.html':path),path);
  }
}
const legal=publicText(read('privacy/index.html')),consent=read('metrics.js');
checkChannelLinks(legal,'privacy/');
assert(legal.includes('__Host-zd-library')&&!legal.includes('src="/library.js'));
assert(!read('library.js').includes('TELEGRAM_LOGIN_KEY'));
assert(legal.includes('data-privacy-page')&&legal.includes('id="contact"')&&!legal.includes('googletagmanager.com'));
assert.equal((consent.match(/'telegram_click'/g)||[]).length,1);
assert(consent.includes("'game_claim_click'")&&consent.includes("'trackSingleCustom', pixel, telegram ? 'TelegramClick' : 'GameClaimClick'"));
assert.equal((consent.match(/window.gtag\('config', analytics/g)||[]).length,1);
assert.equal((consent.match(/window.fbq\('trackSingle', pixel, 'PageView'/g)||[]).length,1);
assert.equal((legal.match(/id="zd-ad-choice"/g)||[]).length,1);
const home=read('index.html');
const discountStores=JSON.parse(read('deals.json')).stores;
{
  const stores={1:{deals:[{steamAppID:'42'}]},25:{deals:[{steamAppID:42},{steamAppID:null}]}};
  const now=Date.now();
  const media=await refreshDealMedia(stores,{},now,async url=>{
    assert.deepEqual(JSON.parse(new URL(url).searchParams.get('input_json')).ids,[{appid:42}]);
    return {response:{store_items:[{success:1,type:0,appid:42,
      screenshots:{all_ages_screenshots:['43/ss_bc','42/0123','42/0123','42/ss_ac','42/ss_ae','42/ss_af'].map(name=>({filename:'steam/apps/'+name+'.jpg'}))},
      trailers:{highlights:[{trailer_name:'Gameplay',adaptive_trailers:[{encoding:'hls_h264',cdn_path:'42/gameplay.m3u8'}]}]}
    }]}};
  });
  assert.equal(media[42].video,'https://video.akamai.steamstatic.com/store_trailers/42/gameplay.m3u8');
  assert.deepEqual(media[42].shots,['steam/apps/42/0123.jpg','steam/apps/42/ss_ac.jpg','steam/apps/42/ss_ae.jpg']);
  assert.deepEqual(await refreshDealMedia(stores,media,now+3600000,()=>assert.fail('Cached media fetched again')),media);
  assert.deepEqual(await refreshDealMedia(stores,media,now+86400000,async()=>null),media);
}
for(const id of ['1','25']){
  const batch=discountStores[id];
  assert(Number.isFinite(batch.updated)&&batch.deals.length>0);
  assert(batch.deals.every(d=>d.storeID===id&&d.dealID&&d.title&&d.salePrice>0&&d.salePrice<d.normalPrice));
  assert(batch.deals.every(d=>recommended(d)&&coverOptions(d).includes(d.cover)&&Number.isFinite(d.coverChecked)));
}
{
  const game={title:'Test',dealID:'A',steamAppID:'123',salePrice:2,steamRatingCount:1000,steamRatingPercent:70};
  assert(recommended(game));
  assert(!recommended({...game,salePrice:0.09}));
  assert(!recommended({...game,steamRatingCount:999}));
  assert(!recommended({...game,steamRatingPercent:69,metacriticScore:89}));
  assert(recommended({...game,steamRatingCount:10,metacriticScore:75}));
  assert.deepEqual(await curate([game],[],async()=>false),[]);
  const valid=await curate([game],[],async url=>url.endsWith('header_2x.jpg'));
  assert.equal(valid[0].cover,coverOptions(game)[1]);
  assert.deepEqual(await curate([game],valid,async()=>false),valid);
}
const mockHeadline='<li><a href="/news/test-123456789abc/">Игра &amp; дополнение</a></li>';
const renderedNews=latestNews(mockHeadline.repeat(2)+'<li><a href="https://invalid.example/">Внешняя</a></li>');
assert.equal(renderedNews.split('Игра &amp; дополнение').length,2);
assert(!renderedNews.includes('invalid.example'));
assert.equal(latestNews('<li><a href="/news/bad/">Bad</a></li>'),'');
const aboutChannel=read('games/telegram/index.html');
assert(aboutChannel.includes('@ZeroDropGames')&&aboutChannel.includes('Бесплатные выходные'));
for(const path of ['','steam/','epic-games/'])assert(publicText(read(path+'index.html')).includes('href="/games/telegram/"'));
const publications=JSON.parse(read('catalog-revisions.json'));
const lists=['/','/games/','/steam/','/steam/keys/','/epic-games/','/epic-games/calendar/'];
assert.deepEqual(Object.keys(publications).sort(),lists.sort());
for(const [path,revision] of Object.entries(publications)){
  const html=read(path.slice(1)+'index.html');
  assert.match(revision,/^[0-9a-f]{20}$/);
  assert(html.includes('name="zd-publication" content="'+revision+'" data-page="'+path+'"'));
  assert.equal((html.match(/<script defer src="[^"]*catalog-live\.js[^"]*"><\/script>/g)||[]).length,1);
}
assert(!home.includes("cheapshark.com/api/")&&home.includes("fetch('/deals.json'"));
assert(!/api\/giveaways\/|gamerpower\.com\/api\/giveaways|freeGamesPromotions|api\.allorigins\.win|corsproxy\.io/.test(home));
assert(read('.github/workflows/catalog.yml').includes('index.html catalog.json catalog-revisions.json'));
assert(home.includes('id="library-login"')&&home.includes('library.js?v=')&&home.includes('window.ZDLibrary'));
assert.match(home, /<div class="frame words">\s*<div id="home-money"[\s\S]*?class="money-heading">Ты сэкономил<\/p>[\s\S]*?<p class="poster">Ценник<br><em>сгорел<\/em><\/p>/);
assert(!/class="frame switches"|class="scene (rally|pad)"|aria-roledescription="карусель"/.test(home));
assert(home.includes("scene.classList.toggle('has-savings',!!count)"));
assert(home.includes('class="money-art"'));
assert(home.includes('<p class="intro">Забирай игры бесплатно в Steam и Epic Games Store. О новых раздачах сообщим в Telegram.</p>'));
const homeHero=home.slice(home.indexOf('id="home"'),home.indexOf('<!--zd:feature-->'));
assert.match(homeHero,/<a class="primary"[^>]+data-channel-link/);
assert.match(homeHero,/<a class="secondary"[^>]+data-jump="free">Смотреть игры/);
assert(!homeHero.includes('Открыть коллекцию')&&!homeHero.includes('Войти через Telegram'));
for(const id of ['home-money','home-amount','home-money-label','savings-note','savings-amount','library-box','library-title']){
  assert.equal(home.split('id="'+id+'"').length,2,'Missing or duplicate savings element '+id);
}
assert.doesNotMatch(home,/home-transfer|transfer-claimed|zd-request-claimed|Перенести игры со старого сайта/);
assert.match(home, /id="home-money"[\s\S]*?class="money-link" href="#games" data-jump="taken"/);
assert.match(home, /function renderSavings\(games\)\{[^]*?homeCounter\(games,cents,priced,noun,amount\)/);
assert(!/data-remind|t\.me\/share\/url|BEGIN:VCALENDAR|\.ics\b/.test(read('discovery.js')));
assert(home.includes('"@type":"CollectionPage"'));
const storeNav=home.match(/<footer\b[^>]*>[\s\S]*?<nav [^>]*class="zd-catalog-links">([\s\S]*?)<\/nav>/)?.[1];
assert(storeNav && !home.slice(0,home.indexOf('<footer')).includes('class="zd-catalog-links"'));
assert.equal((storeNav.match(/<a href=/g)||[]).length,4);
assert.match(home,/<div class="top-tools">[^]*?id="themeBtn"[^]*?id="account-trigger"/);
assert(!/id="(?:bRef|bSnd|bExp|bImp|bClr|fileIn)"/.test(home));
assert.match(home,/class="filter-options"[^]*?<aside id="game-alerts"/);
assert.match(home,/id="find-games"[^]*?id="filter-games" hidden/);
assert(!/id="hT"|data-ft=|p\.ht\b/.test(home));
assert.match(home,/<!--\/zd:list--><\/div>\s*<aside id="game-alerts"/);
assert.deepEqual(steamFacts({}),{modes:[],ram:undefined,disk:undefined,russian:undefined});
const specs=steamFacts({categories:[{id:2}],supported_languages:'English, русский',pc_requirements:{minimum:'<strong>Memory:</strong>2 GB RAM<br>Hard Drive: 5 GB'}});
assert.deepEqual(specs,{modes:['одиночная игра'],ram:'2 ГБ',disk:'5 ГБ',russian:true});
{
  const time=Date.parse('2026-12-18T15:00:00Z');
  const games=['2026-12-19T13:00Z','2026-12-18T18:00Z','2026-12-18T16:00Z','2026-12-18T15:00Z']
    .map((end,i)=>({store:'Epic Games',id:'eg-'+i,ids:['eg-'+i],slug:'sample-'+i,title:'Sample '+i,end}));
  const intro=(store,list,clock=time)=>hub(store,list,'',[],clock).split('<div class="zd-heading">')[1].split('</div>')[0];
  const epic=intro('Epic Games',games);
  assert.match(epic,/Sample 2[\s\S]*Sample 1/);
  assert(!epic.includes('Sample 0')&&!epic.includes('Sample 3'));
  const dayOnly={...games[0],end:null,day:'2026-12-18',title:'Title <special>'};
  const today=intro('',[...games,dayOnly]);
  assert.match(today,/заканчиваются сегодня/);
  assert(today.includes('Title &lt;special&gt;')&&today.includes('<time datetime="2026-12-18">18 декабря</time>'));
  assert(!today.includes('Sample 0')&&!today.includes('Sample 3'));
  const midnight=intro('',[...games,dayOnly],Date.parse('2026-12-18T21:00Z'));
  assert(midnight.includes('Sample 0')&&!midnight.includes('special')&&!midnight.includes('Sample 1'));
  const free={...games[0],freeSince:'2026-12-15T10:00Z',showUntil:'2026-12-22T10:00Z',end:null};
  assert(!intro('',[free]).includes('id="deadlines"'));
  assert(intro('Epic Games',[free]).includes('Срока окончания нет'));
  assert(!intro('',[]).includes('id="deadlines"'));
}
const snapshot=home.split('<!--zd:list-->')[1].split('<!--/zd:list-->')[0];
for(const list of [snapshot,read('games/index.html').split(/<h2 class="zd-archive">(?:Прошедшие раздачи|Стали бесплатными ранее)/)[0]]){
  assert.deepEqual(Array.from(list.matchAll(/class="zd-tile-media" data-gallery="([^"]+)"/g),m=>m[1]),active.map(g=>g.slug));
}
const offers=['Other','Epic Games','Steam'].map((store,i)=>({store,slug:'test-'+i,worth:99-i,video:'trailer',shots:[{}]}));
for(const count of [3,2,1]){
  const result=spotlight(offers.slice(0,count),[],Date.UTC(2026,0,1));
  assert.deepEqual(result.data.games.map(g=>g.slug),offers.slice(0,count).reverse().map(g=>g.slug));
  assert(result.featured.includes('data-gallery="test-'+(count-1)+'"'));
}
const keys=read('steam/keys/index.html');
const epic=read('epic-games/calendar/index.html');
assert.equal((epic.match(/data-kind="start"/g)||[]).length,upcoming.filter(e=>e.store==='Epic Games').length);
assert(steamKeys([],'').includes('Сейчас нет подтверждённых раздач ключей'));
assert(epicCalendar([],[],'').includes('Новых анонсов пока нет'));
const dateSample={store:'Epic Games',url:'https://store.epicgames.com/free-games',title:'Тест <&>',start:'2027-01-03T22:00:00.000Z'};
const timed=epicCalendar([],[{...dateSample,start:'2027-01-10T00:00:00Z'},dateSample],'');
assert(timed.includes('datetime="'+dateSample.start+'" data-reader-time>4 января, 01:00 МСК'));
assert(timed.includes('Бесплатной станет «Тест &lt;&amp;&gt;».'));
assert(!epicCalendar([],[],'').includes('data-reader-time'));
assert(epicCalendar([],[{...dateSample,mystery:true}],'').includes('Название игры пока скрыто.'));
for(const g of games){
  assert.equal(snapshot.includes('/games/'+g.slug+'/'),!g.expired,g.slug);
  assert.equal(snapshot.includes('data-zd-regions="'+g.slug+'"'),!g.expired,'Region bar '+g.slug);
  assert.equal(read('games/'+g.slug+'/index.html').includes('data-zd-regions="'+g.slug+'"'),!g.expired,g.slug);
  if(g.regions){
    const statuses=[...g.regions.yes,...g.regions.no];
    assert(statuses.every(cc=>countries.includes(cc))&&new Set(statuses).size===statuses.length,g.slug);
  }
  assert.equal(keys.includes('/games/'+g.slug+'/'),!!(g.store==='Steam'&&g.keys&&!g.expired),g.slug);
  const html=read(`games/${g.slug}/index.html`);
  if(g.keys&&!g.expired){
    assert(g.claim?.provider&&g.claim.steps.length>=2,g.slug);
    const host=new URL(g.url).hostname;
    assert(host===g.claim.domain||host.endsWith('.'+g.claim.domain),g.slug);
    assert(html.includes('class="zd-key-steps"')&&html.includes(g.claim.domain),g.slug);
    assert.match(html,/<a class="zd-btn grab" [^>]+>Забрать <span/,g.slug);
  }
  if(g.steamFacts?.ram)assert(html.includes(g.steamFacts.ram+' оперативной памяти'),g.title);
  if(g.expired)assert(!html.includes('class="zd-explain zd-claim"'),g.title);
  assert(html.includes(`class="zd-shot" data-gallery="${g.slug}"`));
  if(!g.expired)assert(snapshot.includes(`data-gallery="${g.slug}"`));
  if(g.video){
    const video=new URL(g.video);
    assert.equal(video.protocol,'https:');
    if(g.store==='Epic Games'&&video.hostname==='media-cdn.epicgames.com')assert(/\.(webm|mp4)$/.test(video.pathname));
    else assert(video.hostname.endsWith('.steamstatic.com'));
  }
  if(g.videoAudio){
    const audio=new URL(g.videoAudio);
    assert(audio.origin==='https://media-cdn.epicgames.com'&&audio.pathname.endsWith('.webm')&&new URL(g.video).origin===audio.origin);
  }
  if(g.archiveAppid){
    assert(g.reviews&&g.posPct!=null&&!g.appid&&g.store==='Epic Games');
    assert(html.includes('href="https://steamspy.com/app/'+g.archiveAppid+'"')&&html.includes('Архив '),g.title);
  }
  assert(!/Пока нет подтверждённых оценок|уточняй время в магазине|время уточняй в магазине|Описание игры появится скоро|Среднего балла пока нет/.test(html),g.title);
  if(!ratingHtml(g))assert(!html.includes('class="gc-ratings"'),g.title);
  assert(!html.includes('Срок окончания не указан'),g.title);
  if(g.reviews||g.metacritic||g.backloggd){
    assert(ratingHtml(g)&&html.includes(ratingHtml(g)),g.title+' missing ratings');
    if(!g.expired)assert(snapshot.includes(ratingHtml(g,false)));
  }
  if(g.backloggd){
    const {slug,score,votes}=g.backloggd;
    assert(/^[a-z0-9-]+$/.test(slug)&&(score===null||Number.isFinite(score)&&score>=.5&&score<=5));
    assert(Number.isSafeInteger(votes)&&votes>0);
    if(score===null)assert(!ratingHtml(g).includes('из 5')&&ratingHtml(g).includes(votes.toLocaleString('ru-RU')),g.title);
    assert(html.includes('href="https://backloggd.com/games/'+slug+'/"'));
    assert(!ratingHtml(g,false).includes('<a '),'Nested link inside a tile');
  }
  assert.equal(html.includes('class="zd-btn grab"'),!g.expired,g.title);
  if(g.freeSince){
    assert(html.includes('Стала бесплатной навсегда')&&!html.includes('Раздача завершена.'));
    assert.equal(Date.parse(g.showUntil)-Date.parse(g.freeSince),7*86400000);
    assert(!g.end&&!g.day&&!g.worth&&!g.keys);
    if(g.expired)assert(html.includes('Открыть Steam'));
  }else if(g.expired)assert(html.includes('Раздача завершена.'));
  assert(read('games/index.html').includes('/games/'+g.slug+'/'));
}
assert.equal((home.match(/data-kind="start"/g)||[]).length,upcoming.length);
console.log(`OK: ${paths.length} URLs with metadata and internal links, ${upcoming.length} upcoming giveaways.`);
const now=Date.parse('2026-01-07T12:00:00Z');
const day=86400000;
assert.match(ratingHtml({metacritic:79}),/Metacritic.*79<\/em> баллов из 100/);
assert.match(ratingHtml({reviews:21,posPct:0}),/0%.*21 отзыв</);
assert.equal(ratingHtml({reviews:0,metacritic:0,posPct:0}),'');
assert.equal(steamTrailer([{hls_h264:'https://video.steamstatic.com.invalid/a.m3u8'}]),undefined);
assert.equal(steamTrailer([{name:'DLC Trailer',mp4:{max:'https://a.steamstatic.com/dlc.mp4'}},{name:'Gameplay',mp4:{'480':'https://a.steamstatic.com/ok.mp4'}}]),'https://a.steamstatic.com/ok.mp4');
const sample={title:'Sea Quest Deluxe Edition',releaseYear:2024,appid:443};
const communityPage=(votes,score='3.6')=>'<meta property="og:title" content="Sea Quest (2024)">'+
  '<div id="game-page-meta" data-game-id="820" data-game-slug="sea-quest" data-name="Sea Quest"></div>'+
  '<script type="application/ld+json">'+JSON.stringify({'@type':'AggregateRating',itemReviewed:{'@type':'Game',name:'Sea Quest'},ratingValue:'3.42',ratingCount:String(votes),bestRating:'5'})+'</script>'+
  '<p>Avg Rating</p><h1 class="text-center">'+score+'</h1>';
const goodPage=communityPage(31);
assert.deepEqual(readBackloggd(communityPage(29),sample),{id:820,slug:'sea-quest',score:3.6,votes:29});
assert.deepEqual(readBackloggd(communityPage(7,'2.9'),sample),{id:820,slug:'sea-quest',score:2.9,votes:7});
const countOnly=readBackloggd(communityPage(2,'N/A'),sample);
assert.deepEqual(countOnly,{id:820,slug:'sea-quest',score:null,votes:2});
assert.match(ratingHtml({backloggd:countOnly}),/2 оценки/);
assert.equal(ratingHtml({},true,true),'');
assert(!ratingHtml({backloggd:countOnly}).includes('Среднего балла пока нет'));
assert(!ratingHtml({backloggd:countOnly}).includes('из 5'));
assert.equal(readBackloggd(communityPage(0,'N/A'),sample),null);
assert.throws(()=>readBackloggd(communityPage(0),sample),/without votes/);
assert.equal(readBackloggd(goodPage,{...sample,releaseYear:1989}),null);
assert.equal(readBackloggd(goodPage.replace('data-name="Sea Quest"','data-name="Sea Quest II"'),sample),null);
assert.equal(readBackloggd(goodPage,{...sample,backloggd:{id:821}}),null);
assert.throws(()=>readBackloggd(communityPage(31,'6.2'),sample),/score/);
assert.throws(()=>readBackloggd(communityPage('bad'),sample),/vote/);
let calls=0;
const loadPage=async slug=>{assert.equal(slug,'sea-quest');calls++;return goodPage};
const other={...sample},past={...sample,expired:true};
await updateBackloggd([sample,other,past],now,loadPage);
assert.deepEqual(sample.backloggd,{id:820,slug:'sea-quest',score:3.6,votes:31});
assert.deepEqual(other.backloggd,sample.backloggd);
assert(!past.backloggd);
assert.match(ratingHtml(sample),/Backloggd.*3,6<\/em> из 5.*31 оценка/);
assert.equal(ratingHtml({backloggd:{...sample.backloggd,slug:'bad"onclick'}}),'');
await updateBackloggd([sample],now+1000,loadPage);
assert.equal(calls,1);
await updateBackloggd([sample],now+day,async()=>'<html>Maintenance</html>');
assert.equal(sample.backloggd.score,3.6);
await updateBackloggd([sample],now+day,async()=>communityPage(42,'4.1'));
assert.equal(sample.backloggd.score,4.1);
assert.match(ratingHtml(sample),/42 оценки/);
await updateBackloggd([sample],now+2*day,async()=>communityPage(28));
assert.deepEqual(sample.backloggd,{id:820,slug:'sea-quest',score:3.6,votes:28});
await updateBackloggd([sample],now+3*day,async()=>communityPage(0,'N/A'));
assert(!sample.backloggd);
console.log('OK: Backloggd identity, small samples, missing averages, updates and outage recovery.');
const legacy={title:'Zi',store:'Epic Games',url:'https://store.epicgames.com/p/next-game-c139be'};
const stats={appid:527570,name:'Zi',developer:'Gennady Guryanov',positive:24,negative:0};
for(const wrong of [{appid:1},{positive:-1},{negative:null},{name:'ZI Survival'},{developer:'Other'}]){
  await updateSteamArchive(legacy,'2026-01-01',async()=>({...stats,...wrong}));
  assert(!legacy.reviews&&!legacy.archiveChecked);
}
await updateSteamArchive(legacy,'2026-01-01',async()=>stats);
assert.equal(legacy.reviews,24);assert.equal(legacy.posPct,100);assert(!legacy.appid);
assert.match(ratingHtml(legacy),/100%.*Архив .*steamspy.com\/app\/527570.*24 отзыва/);
assert(!ratingHtml(legacy,false).includes('<a '));
await updateSteamArchive(legacy,'2026-01-01',async()=>assert.fail('repeat archive request'));
await updateSteamArchive(legacy,'2026-01-02',async()=>null);
assert.equal(legacy.reviews,24);assert.equal(legacy.archiveChecked,'2026-01-01');
await updateSteamArchive(legacy,'2026-01-02',async()=>({...stats,negative:1}));
assert.equal(legacy.posPct,96);
await updateSteamArchive({...legacy,url:'https://store.epicgames.com/p/other'},'2026-01-03',async()=>assert.fail('wrong product'));
console.log('OK: archival Steam identity, coverage, attribution and failure handling.');
const testStats={appid:342,metacritic:60};
const testEpic={store:'Epic Games',url:'https://store.epicgames.com/p/example',ids:['ep-'+'1'.repeat(32)]};
const mockStore=async url=>url.includes('GetItems')?{response:{store_items:[{success:1,type:0,appid:342,reviews:{summary_filtered:{review_count:43,percent_positive:89}}}]}}:
  {_id:'1'.repeat(32),videos:[{outputs:[{contentType:'video/webm',height:720,url:'https://media-cdn.epicgames.com/clip.webm'}]}]};
await updateStoreData([testStats,testEpic],now,mockStore);
assert.equal(testStats.reviews,43);assert.equal(testStats.posPct,89);
assert.equal(testEpic.video,'https://media-cdn.epicgames.com/clip.webm');
await updateStoreData([testStats],now+day,async()=>null);
assert.equal(testStats.reviews,43);
const mismatch={...testEpic,video:null,epicChecked:null,ids:['ep-'+'2'.repeat(32)]};
await updateStoreData([mismatch],now,mockStore);
assert(!mismatch.video);
const fixture={id:998887,title:'Test <One> (Steam) Giveaway',status:'Active',type:'Game',platforms:'PC, Steam',worth:'$10',open_giveaway_url:'https://www.gamerpower.com/open/test',end_date:'2026-01-09 23:59:00'};
const mock=(items,discount,broken=false,revealed=false)=>async url=>{
  if(broken&&url.includes('gamerpower'))return {ok:false,status:503};
  const promo={startDate:'2026-01-11T16:00Z',endDate:'2026-01-18T16:00Z',discountSetting:{discountPercentage:discount}};
  const mystery={title:'Mystery Game',id:'test',price:{totalPrice:{originalPrice:0,discountPrice:0}},promotions:{upcomingPromotionalOffers:[{promotionalOffers:[promo]}]}};
  if(revealed)Object.assign(mystery,{title:'Revealed game',categories:[{path:'freegames/vaulted'}]});
  return {ok:true,json:async()=>url.includes('gamerpower')?items:url.includes('freeGamesPromotions')?{data:{Catalog:{searchStore:{elements:[mystery]}}}}:url.includes('catalog.gog')?{products:[]}:{items:[]}};
};
const fetchBefore=globalThis.fetch;
try{
  globalThis.fetch=mock([{...fixture,end_date:'N/A'}],20);
  const awaiting=await collect({}, {},now);
  const waiting=awaiting.games.find(g=>g.id==='gp-'+fixture.id);
  assert(waiting&&!hasOfferWindow(waiting));
  globalThis.fetch=mock([{...fixture,end_date:'2027-01-19 23:59:00'}],20);
  const restored=(await collect(awaiting,{},now)).games.filter(g=>g.id===waiting.id);
  assert.equal(restored.length,1);
  assert(hasOfferWindow(restored[0])&&!restored[0].expired&&restored[0].slug===waiting.slug);
  const start=new Date(now-day).toISOString(),finish=new Date(now+day).toISOString();
  const offer={id:'a'.repeat(32),title:'Vault release',productSlug:'vault-release',offerType:'OTHERS',
    price:{totalPrice:{originalPrice:0,discountPrice:0}},categories:[{path:'freegames/vaulted'}],
    promotions:{promotionalOffers:[{promotionalOffers:[{startDate:start,endDate:finish,discountSetting:{discountPercentage:0}}]}]}};
  const elements=[offer,{...offer,id:'regular',title:'Always free',categories:[]},
    {...offer,id:'addon',title:'Expansion',offerType:'ADD_ON'},
    {...offer,id:'hidden',title:'Mystery Game 2 - Holiday Sale',productSlug:'[]'},
    {...offer,id:'expired',title:'Past offer',promotions:{promotionalOffers:[{promotionalOffers:[
      {startDate:start,endDate:new Date(now-1).toISOString(),discountSetting:{discountPercentage:0}}]}]}}];
  const epicData={data:{Catalog:{searchStore:{elements}}}};
  const vaultFeeds=items=>async url=>url.includes('freeGamesPromotions')?{ok:true,json:async()=>epicData}:mock(items,0)(url);
  globalThis.fetch=vaultFeeds([]);
  const onlyEpic=await collect({}, {},now);
  assert.deepEqual(onlyEpic.games.map(g=>[g.title,g.worth]),[['Vault release',0]]);
  globalThis.fetch=vaultFeeds([{...fixture,title:'Vault release (Epic Games) Giveaway',platforms:'PC, Epic Games'}]);
  const priced=await collect({}, {},now);
  assert.equal(priced.games.length,1);assert.equal(priced.games[0].worth,10);
  assert.equal(priced.games[0].id,'gp-'+fixture.id);assert(priced.games[0].ids.includes('ep-'+offer.id));
  globalThis.fetch=vaultFeeds([]);
  const preserved=await collect(priced,{},now);
  assert.equal(preserved.games[0].worth,10);assert.equal(preserved.games[0].id,priced.games[0].id);
  assert.equal(preserved.games[0].published,priced.games[0].published||start.slice(0,10));
  // The actual product has a different ID from the free holiday placeholder.
  const product={id:'b'.repeat(32),namespace:'game',offerType:'BASE_GAME',title:offer.title,productSlug:offer.productSlug};
  const regional=(region,originalPrice)=>({currentPrice:{region,offerId:product.id,namespace:product.namespace,price:{currencyCode:'USD',originalPrice}}});
  const table={CIS:regional('CIS',3499),US:regional('US',3999)};
  const priceFeed=(info=product,prices=table)=>async url=>url.endsWith('/regional-price')?prices:url.includes('/offer-by-slug/')?{id:product.id}:info;
  for(const bad of [{offerType:'ADD_ON'},{title:'Vault release Deluxe'},{productSlug:'other'},{id:offer.id},{isCodeRedemptionOnly:true}]){
    assert.equal(await epicListPrice(offer.productSlug,offer.title,priceFeed({...product,...bad})),null);
  }
  for(const bad of [{region:'UA'},{offerId:offer.id},{namespace:'other'},{price:{currencyCode:'KZT',originalPrice:3499}},{price:{currencyCode:'USD',originalPrice:0}}]){
    assert.equal(await epicListPrice(offer.productSlug,offer.title,priceFeed(product,{CIS:{currentPrice:{...table.CIS.currentPrice,...bad}}})),null);
  }
  const sources=vaultFeeds([{...fixture,title:'Vault release (Epic Games) Giveaway',platforms:'PC, Epic Games'}]);
  globalThis.fetch=async url=>url.startsWith('https://api.egdata.app/')?{ok:true,json:()=>priceFeed()(url)}:sources(url);
  const vaultPriced=await collect(onlyEpic,{},now);
  assert.equal(vaultPriced.games.length,1);
  assert.equal(vaultPriced.games[0].id,'ep-'+offer.id);
  assert.equal(vaultPriced.games[0].worth,34.99);
  assert.deepEqual(vaultPriced.games[0].epicUsd,{CIS:34.99,US:39.99});
  assert(vaultPriced.games[0].ids.includes('gp-'+fixture.id));
  globalThis.fetch=sources;
  assert.equal((await collect(vaultPriced,{},now+60000)).games[0].worth,34.99);
  const history=spotlight([{...vaultPriced.games[0],expired:true}],[],now+3*day).data.ended;
  assert.equal(history[0].epicUsd.CIS,34.99);
  const gogGame={id:5,title:'Gift',storeLink:'https://www.gog.com/en/game/gift',productType:'game'};
  const prices=[[20,0],[20,5],[0,0],[20,null]];
  const products=prices.map(([base,final],i)=>({...gogGame,id:i+1,title:'Gift '+i,price:{baseMoney:{amount:base},finalMoney:{amount:final}}}));
  products.push({...products[0],id:5,title:'DLC',productType:'dlc'});
  globalThis.fetch=async url=>url.includes('catalog.gog')?{ok:true,json:async()=>({products})}:mock([],0)(url);
  const gogOffers=(await collect({}, {},now)).games;
  assert.deepEqual(gogOffers.map(g=>[g.title,g.url,g.worth]),[['Gift 0',gogGame.storeLink,20]]);
  const keyFixture={...fixture,title:'Sample Steam Key Giveaway',instructions:'Subscribe to the newsletter. Link a valid Steam account.',end_date:'N/A'};
  const keyFeed=mock([keyFixture],0);
  let landing='https://www.fanatical.com/en/game/sample?ref=test';
  globalThis.fetch=async (url,options)=>{
    if(url!==fixture.open_giveaway_url)return keyFeed(url);
    assert.equal(options.redirect,'manual');
    return Response.redirect(landing,302);
  };
  const keyGames=await collect({}, {},now);
  const keyed=keyGames.games[0];
  assert.equal(keyed.title,'Sample');
  assert.equal(keyed.store,'Steam');
  assert.equal(keyed.url,'https://www.fanatical.com/en/game/sample');
  assert.equal(keyed.claim.provider,'Fanatical');
  assert.match(keyed.claim.steps.join(' '),/рассылку.*Привяжи.*Активировать/);
  assert(!keyed.claim.steps.join(' ').includes('$5'));
  keyFixture.instructions='Unlock the key (25 ARP required).';
  landing='https://na.alienwarearena.com/ucf/show/12345/boards/contest-and-giveaways-global/Giveaway/sample';
  const arena=(await collect(keyGames,{},now)).games[0];
  assert.equal(arena.claim.cost,'25 ARP');
  assert.equal(arena.slug,keyed.slug);
  landing='https://fanatical.com.example.org/en/game/sample';
  const unknown=(await collect(keyGames,{},now)).games[0];
  assert(unknown.claim.indirect);
  assert.equal(unknown.url,'https://www.gamerpower.com/test');
  globalThis.fetch=mock([{...fixture,title:'Sample (Steam) Giveaway'}],0);
  const ordinary=(await collect(keyGames,{},now)).games[0];
  assert(!ordinary.claim&&!ordinary.keys);
  console.log('OK: key issuer, activation platform, ARP, fallback and direct giveaway');
  globalThis.fetch=mock([fixture],0);
  const first=await collect({}, {}, now);
  assert.equal(first.games.length,1);assert.equal(first.upcoming.length,1);
  const slug=first.games[0].slug;
  globalThis.fetch=mock([fixture],0,false,true);
  const reveal=await collect(structuredClone(first),{},now);
  assert.equal(reveal.upcoming[0].title,'Revealed game');
  assert.equal(reveal.upcoming[0].mystery,false);
  assert(!detail(first.games[0],'').includes('Test <One>'));
  globalThis.fetch=mock([fixture],20);
  const end=await collect(structuredClone(first),{},now+3*day);
  assert.equal(end.upcoming.length,0);
  assert.equal(end.games[0].expired,true);
  assert(!detail(end.games[0],'').includes('class="zd-btn grab"'));
  globalThis.fetch=mock([{...fixture,id:887787,end_date:'2026-01-19 23:59:00'}],20);
  const repeat=await collect(end,{},now+5*day);
  assert.equal(repeat.games[0].expired,false);assert.equal(repeat.games[0].slug,slug);
  const edition={...fixture,title:'Sea Quest Deluxe Edition (Epic Games) Giveaway',platforms:'PC, Epic Games Store'};
  const baseFeed=mock([edition],0);
  const searches=[];
  let candidates=[{name:'Sea Quest',id:123},{name:'Sea Quest II',id:124}];
  globalThis.fetch=async url=>{
    const u=new URL(url);
    if(u.pathname==='/api/storesearch/'){
      const name=u.searchParams.get('term');
      searches.push(name);
      return {ok:true,json:async()=>({items:name==='Sea Quest'?candidates:[]})};
    }
    if(u.pathname==='/api/appdetails'){
      assert.equal(u.searchParams.get('appids'),'123');
      const data={type:'game',steam_appid:123,movies:[{name:'Gameplay Trailer',hls_h264:'https://video.akamai.steamstatic.com/sample.m3u8'}],
        screenshots:[{path_full:'https://example.org/full.jpg',path_thumbnail:'https://example.org/small.jpg'}]};
      return {ok:true,json:async()=>({123:{data}})};
    }
    return baseFeed(url);
  };
  const found=(await collect({}, {}, now)).games[0];
  assert.deepEqual(searches,['Sea Quest Deluxe Edition','Sea Quest']);
  assert.equal(found.title,'Sea Quest Deluxe Edition');
  assert.equal(found.store,'Epic Games');assert.equal(found.url,edition.open_giveaway_url);
  assert(found.video&&found.shots.length===1);
  candidates.push({name:'Sea Quest',id:125});
  const ambiguous=await collect({}, {}, now);
  assert(!ambiguous.games[0].video,'Ambiguous results must not attach an unrelated gallery');
  const fixed=await collect(ambiguous,{[edition.id]:[123]},now);
  assert(fixed.games[0].video,'A confirmed ID should bypass the weekly negative cache');
  console.log('OK: matching edition media, preserving the offer, rejecting ambiguous matches and rechecking verified IDs.');
  const taggedOffer={...fixture,title:'Sea Quest (Itchio) Giveaway',platforms:'PC, Itch.io'};
  const taggedFeed=mock([taggedOffer],0);
  globalThis.fetch=async url=>{
    const u=new URL(url);
    if(u.pathname==='/api/storesearch/'){
      const term=u.searchParams.get('term');
      return {ok:true,json:async()=>({items:term==='Sea Quest'?candidates:[]})};
    }
    if(u.pathname==='/api/appdetails')return {ok:true,json:async()=>({123:{data:{type:'game',steam_appid:123}}})};
    if(u.pathname.includes('/IStoreBrowseService/'))return {ok:true,json:async()=>({response:{store_items:[{
      success:1,type:0,appid:123,release:{steam_release_date:Date.UTC(2024,0,1)/1000},
      reviews:{summary_filtered:{review_count:43,percent_positive:89}}
    }]}})};
    if(u.hostname==='backloggd.com'){
      assert.equal(u.pathname,'/games/sea-quest/');
      return {ok:true,text:async()=>goodPage};
    }
    return taggedFeed(url);
  };
  candidates=[{name:'Sea Quest',id:123},{name:'Sea Quest II',id:124}];
  const saved={title:'Sea Quest (Itchio)',store:'itch.io',slug:'my-existing-url',appid:0,checked:'2025-12-01'};
  for(const previous of [{},{games:[saved]}]){
    const catalog=await collect(previous,{},now);
    assert.equal(catalog.games.length,1);
    const game=catalog.games[0];
    assert.equal(game.appid,123);
    assert.equal(game.title,'Sea Quest (Itchio)');
    assert.equal(game.store,'itch.io');
    assert.equal(game.url,taggedOffer.open_giveaway_url);
    if(previous.games)assert.equal(game.slug,'my-existing-url');
    assert.equal(game.posPct,89);
    assert.equal(game.reviews,43);
    assert.deepEqual(game.backloggd,{id:820,slug:'sea-quest',score:3.6,votes:31});
  }
  for(const [suffix,store] of [['itch.io Key','itch.io'],['Steam','Steam'],['Epic Games Store','Epic Games'],['GOG.com','GOG']]){
    const labelled={...sample,title:'Sea Quest Deluxe Edition ('+suffix+')',store};
    assert.deepEqual(readBackloggd(goodPage,labelled),{id:820,slug:'sea-quest',score:3.6,votes:31});
  }
  assert.equal(readBackloggd(goodPage,{...sample,title:'Sea Quest (Remastered)',store:'itch.io'}),null);
  assert.equal(readBackloggd(goodPage,{...sample,title:'Sea Quest (Itchio)',store:'GOG'}),null);
  assert.equal(readBackloggd(goodPage,{...sample,title:'Sea Quest (itch.io)',store:'itch.io',releaseYear:1999}),null);
  candidates.push({name:'Sea Quest',id:125});
  const uncertain=(await collect({}, {},now)).games[0];
  assert(!uncertain.appid&&!uncertain.backloggd&&!uncertain.reviews);
  globalThis.fetch=mock([],0,true);
  await assert.rejects(()=>collect(repeat,{},now+6*day),/No usable/);
  console.log('OK: offer → archive → repeated offer, escaped names, hidden Epic reveal, ordinary discounts excluded, outage protection.');
}finally{globalThis.fetch=fetchBefore}

{
  const now=Date.UTC(2026,8,1),end=now+48*3600000,offer='a'.repeat(32);
  const item={appid:42,success:1,type:0,visible:true,purchase_options:[{is_free_to_keep:true,final_price_in_cents:'0',free_to_keep_ends:end/1000}]};
  assert.equal(steamStatus(item,now),'yes');
  assert.equal(steamStatus(item,end),undefined);
  assert.equal(steamStatus({...item,visible:false},now),undefined);
  assert.equal(steamStatus({...item,unavailable_for_country_restriction:true},now),'no');
  assert.equal(steamStatus({...item,purchase_options:[{final_price_in_cents:0}]},now),undefined);
  assert.equal(territoryStatus({countriesWhitelist:['KZ']},'BY'),'no');
  assert.equal(territoryStatus({countriesBlacklist:[]},'BY'),undefined);
  const freshPrice={offerId:offer,country:'KZ',price:{originalPrice:100,discountPrice:0},
    updatedAt:new Date(now-60000).toISOString(),appliedRules:[{endDate:new Date(end).toISOString()}]};
  assert(freePrice(freshPrice,offer,'KZ',now));
  assert(!freePrice(freshPrice,offer,'BY',now));
  assert(!freePrice(freshPrice,offer,'KZ',end));
  assert(!freePrice({...freshPrice,updatedAt:new Date(now-86400000).toISOString()},offer,'KZ',now));
  const indie={id:'gp-9',store:'IndieGala',title:'Sea Quest',url:'https://freebies.indiegala.com/sea-quest'};
  const page='<title>Sea Quest - galaFreebies</title><a onclick="loginBeforeAddToLibrary()">ADD TO LIBRARY</a>';
  const parse=html=>inspectOffer(indie,html,new URL(indie.url));
  assert.equal(parse(page).kind,'library');
  assert.equal(parse(page).yes.size,0);
  assert(!parse(page.replace('Sea Quest','Other Game')));
  const markup={name:indie.title,offers:{'@type':'Offer',price:0,availability:'https://schema.org/InStock',eligibleRegion:['KZ','BY'],ineligibleRegion:'BY'}};
  const pageInfo=parse(page+'<script type="application/ld+json">'+JSON.stringify(markup)+'</script>');
  await updateRegions([indie],now,async()=>null,async()=>pageInfo);
  assert.deepEqual(indie.regions.yes,['KZ']);
  assert.deepEqual(indie.regions.no,['BY']);
  const g={store:'Steam',appid:42,id:'st-42'},key={...g,keys:true},epic={title:'Sea Quest',store:'Epic Games',id:'gp-4',url:'https://store.epicgames.com/p/sea-quest'};
  const promo={id:offer,title:'Sea Quest',productSlug:'sea-quest',price:{totalPrice:{discountPrice:0}},
    promotions:{promotionalOffers:[{promotionalOffers:[{startDate:new Date(now).toISOString(),endDate:new Date(end).toISOString(),discountSetting:{discountPercentage:0}}]}]}};
  const fake=async url=>{
    if(url.includes('steampowered'))return {response:{store_items:[item]}};
    if(url.includes('egdata.app/offers/'))return {id:offer,title:'Sea Quest',countriesBlacklist:['BY']};
    const cc=new URL(url).searchParams.get('country');
    const elements=cc==='RU'?[{...promo,id:'b'.repeat(32),productSlug:'sea-quest-dlc'}]:cc==='AM'?[]:[promo];
    return {data:{Catalog:{searchStore:{elements}}}};
  };
  await updateRegions([g,key,epic],now,fake);
  assert.deepEqual(g.regions.yes,countries);
  assert(!key.regions);
  assert.deepEqual(epic.regions.no,['BY']);
  assert(epic.regions.yes.includes('KZ')&&!epic.regions.yes.includes('RU')&&!epic.regions.yes.includes('AM'));
  // A new Epic giveaway may be active only in a regional storefront.
  const otherPromo={...promo,id:'b'.repeat(32),productSlug:'sea-quest-dlc'};
  for(const usOffers of [[],[otherPromo],null]){
    const regionalGame={title:promo.title,store:'Epic Games',id:'ep-'+offer};
    const requested=[];
    await updateRegions([regionalGame],now,async url=>{
      if(url.startsWith('https://api.egdata.app/'))return {id:offer,title:promo.title,countriesBlacklist:['BY']};
      const cc=new URL(url).searchParams.get('country');
      requested.push(cc);
      if(cc==='US'&&usOffers===null)return null;
      const elements=cc==='US'?usOffers:['BY','KZ'].includes(cc)?[promo]:[];
      return {data:{Catalog:{searchStore:{elements}}}};
    });
    assert.deepEqual(requested.sort(),[...countries].sort(),'Every country must be checked once even without a US promotion');
    assert.deepEqual(regionalGame.regions.yes,['KZ']);
    assert.deepEqual(regionalGame.regions.no,['BY']);
  }
  await updateRegions([g],now+7*3600000,async()=>null);
  assert.equal(g.regions.checked,now);
  await updateRegions([g],now+25*3600000,async()=>null);
  assert(!g.regions);
  epic.published='2026-09-02';
  await updateRegions([epic],now+3600000,async()=>null);
  assert(!epic.regions);
  console.log('OK: exact regional offers, restrictions, exclusions, outages and snapshot expiry.');
}
