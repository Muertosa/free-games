import {notes} from './game-facts.mjs';
import {origin} from './public-site.mjs';
const base='/free-games/';
const esc=v=>String(v??'').replace(/[<>&"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const json=v=>JSON.stringify(v).replace(/</g,'\\u003c');
const when=(s,opts={day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})=>new Date(s).toLocaleString('ru-RU',{timeZone:'Europe/Minsk',...opts});
const day=s=>when(s+'T12:00:00Z',{day:'numeric',month:'long'});
const deadline=g=>g.end?when(g.end)+' МСК':g.day?day(g.day):'Срок окончания не указан';
const href=g=>base+'games/'+g.slug+'/';
const image=g=>g.poster||g.cover||base+'art/pad-small.webp';
const hero=g=>g.shots?.[0]?.image||image(g);
function coverImage(g,featured=false){
  const shot=g.shots?.[0];
  const img=`<img${featured?' class="feature-art"':' fetchpriority="high"'} src="${esc(hero(g))}" alt="${featured?'':esc(g.title)}" referrerpolicy="no-referrer">`;
  if(!shot?.thumb||!shot.image||!shot.thumb.includes('.600x338.'))return img;
  return `<picture class="zd-cover"><source media="(max-width: 560px)" srcset="${esc(shot.thumb)}">${img}</picture>`;
}

// Static tiles already sit inside a link. Only link the source on standalone cards.
export function ratingHtml(game,linkSource=true){
  const mc=Number(game.metacritic),pct=Number(game.posPct),count=Number(game.reviews);
  const plural=(n,one,few,many)=>n%100>=11&&n%100<=14?many:n%10===1?one:n%10>=2&&n%10<=4?few:many;
  const mark=(value,high,mid)=>value>=high?'good':value>=mid?'mixed':'low';
  const source=(name,url)=>linkSource&&url?'<a href="'+url+'" target="_blank" rel="noopener noreferrer" aria-label="Отзывы и оценки на '+name+'">'+name+'</a>':name;
  const rows=[];
  const row=(name,body,note='')=>rows.push('<div><b>'+name+'</b> <span>'+body+(note?'<span class="review-count">'+note+'</span>':'')+'</span></div>');
  const app=Number(game.appid);
  const criticSlug=({204450:'call-of-juarez-gunslinger',2853730:'skull-and-bones',1546400:'gigabash'})[app];
  const criticUrl=criticSlug?'https://www.metacritic.com/game/'+criticSlug+'/critic-reviews/?platform=pc':'';
  if(Number.isInteger(mc)&&mc>0&&mc<=100){
    row(source('Metacritic',criticUrl),'<em class="score-'+mark(mc,75,50)+'">'+mc+'</em> '+plural(mc,'балл','балла','баллов')+' из 100');
  }else if(app===1546400&&linkSource){
    row(source('Metacritic',criticUrl),'Рецензии на ПК');
  }
  if(Number.isSafeInteger(count)&&count>0&&Number.isFinite(pct)&&pct>=0&&pct<=100&&game.posPct!=null){
    const reviews=count.toLocaleString('ru-RU')+' '+plural(count,'отзыв','отзыва','отзывов');
    const legacy=Number.isSafeInteger(game.archiveAppid)&&game.archiveAppid>0;
    const id=legacy?game.archiveAppid:app;
    const url=Number.isSafeInteger(id)&&id>0?'https://steamcommunity.com/app/'+id+'/reviews/':'';
    const note=legacy?'Архив '+source('Steam Spy','https://steamspy.com/app/'+id)+' · '+reviews:'Всего '+reviews;
    row(source('Steam',url),'<em class="score-'+mark(pct,80,65)+'">'+Math.round(pct)+'%</em> положительных',note);
  }
  const community=game.backloggd;
  if(community&&Number.isSafeInteger(community.votes)&&community.votes>0&&typeof community.slug==='string'&&/^[a-z0-9-]+$/.test(community.slug)){
    const {score,votes,slug}=community;
    const label=source('Backloggd','https://backloggd.com/games/'+slug+'/');
    const total=votes.toLocaleString('ru-RU')+' '+plural(votes,'оценка','оценки','оценок');
    if(Number.isFinite(score)&&score>=.5&&score<=5){
      row(label,'<em class="score-'+mark(score,3.5,2.5)+'">'+score.toFixed(1).replace('.',',')+'</em> из 5','Всего '+total);
    }else if(score===null){
      row(label,total);
    }
  }
  if(rows.length)return '<div class="gc-ratings">'+rows.join('')+'</div>';
  return '';
}

const mediaOf=({id,ids,worth,epicUsd,summary,slug,title,video,videoAudio,poster,cover,appid,shots,regions,store,end,day,url,keys,claim})=>({id,ids,worth,epicUsd,summary,slug,title,video,videoAudio,poster,cover,appid,shots,regions,store,end,day,url,keys,claim});
const regionSlot=g=>g.expired?'':'<div data-zd-regions="'+esc(g.slug)+'"></div>';
const channelButton=label=>'<a class="zd-btn zd-channel" href="https://t.me/+eai5H1pXvK44YmJi" data-channel-link target="_blank" rel="noopener noreferrer" aria-label="'+label+' — канал Zero Drop"><i class="tg-plane" aria-hidden="true"></i>'+label+'</a>';
const channel=channelButton('Раздачи в Telegram');
const placeName=g=>(g.claim?g.claim.provider+' · ключ для '+g.store+(g.claim.cost?' · '+g.claim.cost:''):g.store)+(g.mobile?' · Для телефона':'');
const cardTitle=g=>g.mobile?g.title.replace(/\s+\(mobile\)$/i,''):g.title;
function claimHint(g){
  if(g.expired||g.keys)return;
  if(/^https:\/\/(?:www\.)?gamerpower\.com\//i.test(g.url))return 'Сначала откроется GamerPower';
  if(g.url==='https://store.epicgames.com/mobile')return 'Ищи игру в разделе бесплатных игр Epic на телефоне';
}
const link=(g,label='Забрать игру')=>`<a class="zd-btn grab" href="${esc(g.url)}" target="_blank" rel="noopener noreferrer">${g.keys?'Забрать':label} <span aria-hidden="true">↗</span></a>`;
const hubLinks=`<div class="zd-hubs"><a href="${base}steam/">Раздачи Steam</a><a href="${base}steam/keys/">Ключи Steam</a><a href="${base}epic-games/">Раздачи Epic Games</a><a href="${base}epic-games/calendar/">Расписание Epic Games</a><a href="${base}games/">Все игры и архив</a></div>`;
const picture=(g,lazy=true)=>`<img src="${esc(image(g))}" alt="" ${lazy?'loading="lazy"':''} referrerpolicy="no-referrer">`;
const fmt=g=>`<span class="zd-time" data-until="${esc(g.end)}">${esc(deadline(g))}</span>`;
function mark(g){
  if(!g.id)return '';
  return `<button type="button" class="zd-mark" data-zd-mark="${esc(g.id)}" data-game-title="${esc(g.title)}" aria-pressed="false" hidden><span>Я забрал</span></button>`;
}
function listing(games){
  if(!games.length)return '<p class="zd-muted">Пока нет подтверждённых раздач. Загляни в календарь или выбери другой магазин.</p>';
  return `<div class="zd-list">${games.map(g=>`<div class="zd-tile" ${g.expired?'':`data-list-end="${esc(cutoff(g))}"`}>${mark(g)}<div class="zd-tile-media" data-gallery="${esc(g.slug)}">${picture(g)}</div><a href="${href(g)}"><div><small>${esc(placeName(g))}</small><strong>${esc(g.title)}</strong>${ratingHtml(g,false)}<span>${g.freeSince?'Стала бесплатной навсегда':g.expired?'Раздача завершена':g.end||g.day?'До '+esc(deadline(g)):'Срок окончания не указан'}</span></div></a>${regionSlot(g)}</div>`).join('')}</div>`;
}
const navCalendar='<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4m8-4v4m-9 7h1m3 0h1m3 0h1m-9 3h1m3 0h1"/></svg>';
const info=(g)=>`<a class="zd-game-link" href="${href(g)}">${esc(g.title)}</a>`;
const storeRank=g=>g.store==='Steam'?0:g.store==='Epic Games'?1:2;
// Calendar dates without a time are valid. A confirmed switch to free-to-play
// has its own seven-day publication window, never a fictional sale deadline.
export function hasOfferWindow(g){
  if(g.source==='f2p')return Number.isFinite(Date.parse(g.freeSince))&&Date.parse(g.showUntil)>Date.parse(g.freeSince);
  if(g.end)return Number.isFinite(Date.parse(g.end));
  return /^\d{4}-\d{2}-\d{2}$/.test(g.day)&&Number.isFinite(Date.parse(g.day))&&new Date(g.day).toISOString().slice(0,10)===g.day;
}
const byStore=(a,b)=>storeRank(a)-storeRank(b)||b.worth-a.worth;
function listPrice(g){
  if(g.expired||g.freeSince||!(g.worth>0))return '';
  const usd=n=>'$'+n.toFixed(2).replace('.',',');
  if(!g.epicUsd)return usd(g.worth);
  return [g.epicUsd.CIS&&usd(g.epicUsd.CIS)+' (СНГ)',g.epicUsd.US&&usd(g.epicUsd.US)+' (США)'].filter(Boolean).join(' · ');
}
// Compare all stores on the same basis. Never count the same audience twice.
const audience=g=>g.reviews||g.backloggd?.votes||0;
const support=g=>g.reviews?g.reviews*(g.posPct??0)/100:audience(g)*(g.backloggd?.score??0)/5;
const hasGallery=g=>Boolean(g.video&&g.shots?.length);
function spotlight(games,upcoming,now){
  const active=games.filter(g=>!g.expired).sort(byStore);
  const ending=active.filter(g=>g.end&&Date.parse(g.end)>now).sort((a,b)=>a.end.localeCompare(b.end));
  const last=ending.filter(g=>Date.parse(g.end)-now<=86400000);
  const candidates=active.filter(g=>!cutoff(g)||Date.parse(cutoff(g))>now);
  const chosen=candidates.filter(g=>audience(g)>=100)
    .sort((a,b)=>support(b)-support(a)||Number(hasGallery(b))-Number(hasGallery(a))||a.slug.localeCompare(b.slug))[0]
    ||candidates.find(g=>!audience(g)&&hasGallery(g))||candidates.find(g=>!audience(g));
  const side=last.length?last:ending.slice(0,3);
  const events=[...upcoming.map(e=>({...e,time:e.start,isStart:true})),...ending.map(g=>({...g,time:g.end}))].sort((a,b)=>a.time.localeCompare(b.time));
  const slides=chosen?`<article class="feature" data-gallery="${esc(chosen.slug)}" data-feature-end="${esc(cutoff(chosen))}">
    ${coverImage(chosen,true)}${mark(chosen)}
    <div class="feature-copy"><span class="feature-tag"><span aria-hidden="true">✦</span> ${chosen.freeSince?'Стала бесплатной навсегда':audience(chosen)?'Раздача дня':'Сейчас бесплатно'}</span>
    <div class="feature-text"><span class="feature-store">${esc(placeName(chosen))}${listPrice(chosen)?` · <s data-feature-price="${esc(chosen.id)}">$${chosen.worth.toFixed(2).replace('.',',')}</s>`:''}${chosen.end?' · до '+esc(when(chosen.end))+' МСК':''}</span>
    <h2>${info(chosen)}</h2>
    ${regionSlot(chosen)}${claimHint(chosen)?`<small>${esc(claimHint(chosen))}</small>`:''}
    <div class="feature-actions">${link(chosen)}</div></div></div></article>`:'';
  const featured=`<div class="zd-highlights">${slides}
   <div class="zd-side"><div class="zd-row"><h2>Последний шанс</h2><a class="jump-date" href="#calendar">${navCalendar}Календарь</a></div>
   <p>${last.length?'Закончатся в ближайшие 24 часа':'Ближайшие сроки окончания раздач'}</p>
   <div class="zd-deadlines">${side.map(g=>`<div class="zd-deadline-row"><a class="zd-ending" href="${href(g)}" data-deadline="${g.end}">${picture(g)}<div><span>${esc(placeName(g))}</span><strong>${esc(g.title)}</strong>${fmt(g)}</div></a>${mark(g)}</div>`).join('')}</div>
   <p class="zd-none"${side.length?' hidden':''}>Срочных раздач пока нет.</p>
   ${upcoming.length?`<a class="zd-teaser" data-zd-title="${esc(upcoming[0].title)}" href="#calendar" data-deadline="${esc(upcoming[0].start)}"><span class="tease-icon">${upcoming[0].mystery?'?':'✦'}</span><div><small>Скоро в Epic Games</small><strong>${esc(upcoming[0].mystery?'Название раскроют '+when(upcoming[0].start,{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}):upcoming[0].title)}</strong></div><span aria-hidden="true">↓</span></a>`:''}
   </div></div>`;
  const calendar=`<section id="calendar"><div class="zd-row"><h2>Календарь раздач</h2><span>МСК · UTC+3</span></div>
    <div class="zd-row zd-calendar-tools"><div class="zd-tabs" aria-label="Фильтр событий"><button data-events="all" aria-pressed="true">Все события</button><button data-events="start" aria-pressed="false">Скоро начнутся</button><button data-events="end" aria-pressed="false">Завершаются</button></div>${channel}</div>
    <div class="zd-agenda">${events.map(e=>`<div class="zd-event" data-kind="${e.isStart?'start':'end'}" data-deadline="${esc(e.time)}">
    <time datetime="${esc(e.time)}"><b>${when(e.time,{day:'numeric',month:'short'})}</b> ${when(e.time,{hour:'2-digit',minute:'2-digit'})}</time>
    ${e.mystery?'<div class="zd-mystery" aria-hidden="true">?</div>':picture(e)}
    <div class="zd-event-name"><small>${e.isStart?'Старт':'Конец раздачи'} · ${esc(placeName(e))}</small><h3>${e.isStart?`<a href="${esc(e.url)}" rel="noopener" target="_blank">${esc(e.title)}</a>`:info(e)}</h3></div>${e.isStart?'':mark(e)}</div>`).join('')}
    <p class="zd-none"${events.length?' hidden':''}>Подтверждённых дат пока нет. Следим за объявлениями магазинов.</p></div></section>`;
  const data={games:active.map(({genre,developer,checked,ratingsChecked,criticChecked,epicChecked,backloggdChecked,releaseYear,missing,steamFacts,...g})=>({...g,cardTitle:g.mobile?cardTitle(g):undefined,claimHint:claimHint(g)})),upcoming,
    // Keep verified vault prices for collections saved before Epic revealed the price.
    ended:games.filter(g=>g.expired&&g.end&&(g.epicUsd||now-Date.parse(g.end)<86400000)).map(({ids,end,day,epicUsd})=>({ids,end,day,epicUsd}))};
  return {featured,calendar,data};
}
function page({title,desc,path,html,photo,schema,game,symbols,upcoming=[],media=[]}){
  const preview=game?game.title+' · '+placeName(game):title+' | Zero Drop';
  const details=game?.freeSince?'Стала бесплатной навсегда в Steam.':game?(game.expired?'Раздача завершена.':(game.keys?'Ключ для '+game.store+'.':'Бесплатная раздача.')+' '+(game.end||game.day?'До '+deadline(game)+'.':'Срок окончания не указан.')):desc;
  const alt=photo&&game?'Обложка игры '+game.title:'Zero Drop';

  const canonical=origin+path;
  const parent=path.startsWith('steam/')&&path!=='steam/'?['steam/','Steam']:path.startsWith('epic-games/')&&path!=='epic-games/'?['epic-games/','Epic Games']:game?['games/','Все игры']:null;
  const trail=[['','Zero Drop'],...(parent?[parent]:[]),[path,game?.title||title]];
  const breadcrumb={'@type':'BreadcrumbList',itemListElement:trail.map(([url,name],i)=>({'@type':'ListItem',position:i+1,name,item:origin+url}))};
  return `<!doctype html>
<html lang="ru"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | Zero Drop</title>
<meta name="description" content="${esc(desc)}"><meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${canonical}"><meta name="theme-color" content="#060c17">
<link rel="icon" type="image/x-icon" href="${base}favicon.ico?v=zd2" sizes="16x16 24x24 32x32 48x48 64x64">
<link rel="icon" type="image/png" sizes="96x96" href="${base}favicon-96x96.png?v=zd2">
<link rel="icon" type="image/svg+xml" sizes="any" href="${base}favicon.svg?v=zd2">
<link rel="apple-touch-icon" sizes="180x180" href="${base}apple-touch-icon.png?v=zd2">
<link rel="manifest" href="${base}site.webmanifest?v=zd2">
<link rel="stylesheet" href="${base}freegamer.css?v=account5"><link rel="stylesheet" href="${base}discovery.css?v=7">
<script defer src="${base}alerts.js?v=push2"></script>
<meta property="og:title" content="${esc(preview)}"><meta property="og:site_name" content="Zero Drop"><meta property="og:url" content="${canonical}"><meta property="og:type" content="website"><meta property="og:description" content="${esc(details)}"><meta property="og:image" content="${esc(photo||origin+'art/share.jpg')}"><meta property="og:locale" content="ru_RU"><meta property="og:image:alt" content="${esc(alt)}">
<meta name="twitter:title" content="${esc(preview)}"><meta name="twitter:description" content="${esc(details)}"><meta name="twitter:image" content="${esc(photo||origin+'art/share.jpg')}"><meta name="twitter:image:alt" content="${esc(alt)}"><meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${json({'@context':'https://schema.org','@type':'WebPage',name:title,description:desc,url:canonical,inLanguage:'ru',breadcrumb,...schema})}</script>
</head><body class="zd-inside">${symbols}
<header class="frame top"><a class="brand" href="${base}"><svg aria-hidden="true"><use href="#logo"/></svg>Zero Drop</a><nav><a href="${base}#games">Раздачи</a><a href="${base}#calendar">Календарь</a></nav><!--zd:account-slot--></header>
<main class="frame zd-main"><a class="zd-back" href="${base}#games">← Все раздачи</a>${parent?`<a class="zd-back" href="${base+parent[0]}">${parent[1]}</a>`:''}${html}${hubLinks}</main>
<script id="zd-data" type="application/json">${json({games:game?[game]:[],upcoming,media:media.map(mediaOf)})}</script><script src="${base}discovery.js?v=localtime1"></script></body></html>\n`;
}
function collection(games,url,name){
  const mainEntity={'@type':'ItemList',numberOfItems:games.length,itemListElement:games.map((g,i)=>({'@type':'ListItem',position:i+1,name:g.title,url:origin+'games/'+g.slug+'/'}))};
  return {'@type':'CollectionPage',url,name,inLanguage:'ru',mainEntity};
}
function gameMetadata(g){
  const name=g.title,place=g.store;
  if(g.freeSince)return {title:name+' стала бесплатной в Steam',desc:name+' перешла на бесплатную модель. Как начать играть в Steam, скриншоты и информация об игре.'};
  const action=g.expired?'раздача завершена':g.keys?'ключ для '+g.store:'бесплатно';
  const long=g.expired?`${name} — прошедшая раздача в ${place}`:g.keys?`${name} — ключ для ${g.store}`:`${name} бесплатно в ${place}`;
  const title=long.length<=48?long:`${name} — ${action}`;
  const first=g.claim&&!g.expired?`Ключ для ${g.store} на ${g.claim.domain}. Как получить и активировать ${name}.`:g.expired?`Раздача ${name} в ${place} завершена.`:g.keys?`Где получить ключ Steam для ${name} и как его активировать.`:`Как забрать ${name} бесплатно в ${place}${g.end?' до '+deadline(g):g.day?' до '+day(g.day):''}.`;
  const fallback=g.expired?'Посмотри другие игры, которые ещё можно забрать на ПК.':g.keys?'Проверь условия акции и наличие кодов у организатора.':g.mobile?'Раздача для телефона.':g.video?'Условия раздачи, трейлер и скриншоты игры на ПК.':'Проверь условия акции и перейди на страницу игры в магазине.';
  const sentence=g.summary?.match(/^.+?[.!?](?=\s|$)/u)?.[0];
  const extra=[sentence,fallback].find(t=>t&&first.length+t.length<=154);
  return {title,desc:extra?`${first} ${extra}`:first};
}
function gameHelp(g){
  if(g.mobile)return '';
  const note=notes[g.id]||g.ids?.map(id=>notes[id]).find(Boolean);
  const offerHelp=note&&!g.keys?`<section class="zd-explain"><h2>${esc(note[0])}</h2><p>${esc(note[1])} <a href="${esc(g.url)}" rel="noopener" target="_blank">Страница игры в ${esc(g.store)}</a></p></section>`:'';
  const f=g.steamFacts;
  if(!f||!Number.isSafeInteger(g.appid)||g.appid<=0)return offerHelp;
  const requirements=[f.ram&&`${f.ram} оперативной памяти`,f.disk&&`${f.disk} свободного места на диске`].filter(Boolean);
  const modes=f.modes?.length?`<p>Режимы и управление в версии Steam — ${esc(f.modes.join(', '))}.</p>`:'';
  const language=typeof f.russian==='boolean'?`<p>${f.russian?'Русский язык указан в списке поддерживаемых языков. Отдельно проверь наличие озвучки в таблице языков Steam.':'Русского языка нет в списке поддерживаемых языков Steam.'}</p>`:'';
  if(!requirements.length&&!modes&&!language)return offerHelp;
  return offerHelp+`<section class="zd-explain"><h2>Что нужно для игры в ${esc(g.title)} на ПК?</h2>
    ${requirements.length?`<p>Минимальные требования для Windows включают ${esc(requirements.join(' и '))}.</p>`:''}${modes}${language}
    <p><a href="https://store.steampowered.com/app/${g.appid}/?l=russian" target="_blank" rel="noopener">Требования и языки в Steam</a>${g.store==='Steam'?'':`. Версия из ${esc(g.store)} может отличаться по набору языков и поддержке контроллеров.`}</p></section>`;
}
function relatedGames(game,games){
  const others=games.filter(g=>!g.expired&&g.slug!==game.slug&&g.store===game.store);
  const choices=others.sort((a,b)=>(a.end||a.day||'z').localeCompare(b.end||b.day||'z')).slice(0,3);
  const hub=game.keys?'steam/keys/':game.store==='Steam'?'steam/':game.store==='Epic Games'?'epic-games/':'';
  if(!choices.length&&!hub)return '';
  const items=choices.map(g=>`<li data-list-end="${esc(g.showUntil||g.end||'')}">${info(g)}${g.keys?' · '+esc(placeName(g)):''}${g.day||g.end?' · до '+esc(deadline(g)):''}</li>`).join('');
  const link=hub?`<p><a href="${base+hub}">${game.keys?'Где найти и активировать ключ Steam':'Все раздачи в '+esc(game.store)}</a></p>`:'';
  return `<section class="zd-explain zd-more"><h2>Другие раздачи в ${esc(game.store)}</h2>${items?`<ul>${items}</ul>`:''}${link}</section>`;
}
function detail(g,symbols,games=[]){
  if(g.mobile)g={...g,title:cardTitle(g)};
  const instructions=g.freeSince?'Открой страницу в Steam и нажми «Играть». Игра перешла на бесплатную модель. Добавлять её в библиотеку до определённой даты не нужно.':g.keys?'Открой страницу акции, проверь условия и получи ключ. В клиенте Steam выбери «Игры» → «Активировать в Steam» и введи его.':({
    'Steam':'Войди в Steam и найди предложение с нулевой ценой. Нажми «Добавить на аккаунт» и проверь, появилась ли игра в библиотеке.',
    'Epic Games':g.mobile?'Открой приложение Epic Games Store на телефоне. Найди игру в бесплатных раздачах, нажми «Получить» и проверь, что цена равна нулю.':'Открой Epic Games Store, войди в аккаунт и нажми «Получить». Перед подтверждением проверь, что сумма заказа равна нулю.',
    'IndieGala':'Войди в IndieGala. На странице раздачи нажми «Add to Library», затем открой раздел «My Library» для загрузки игры.',
    'STOVE':'Войди в аккаунт STOVE и добавь игру в корзину. Проверь, что итоговая цена равна нулю, и заверши заказ.',
    'itch.io':g.regions?.kind==='download'?'Нажми «Download Now». Если itch.io предложит выбрать цену, можно перейти сразу к скачиванию без оплаты. Сохрани файлы игры на своём устройстве.':'На странице itch.io выбери «Download or Claim». Войди в свой аккаунт и сохрани игру в библиотеке, если доступна кнопка «Claim».'
  })[g.store]||'Открой предложение, проверь условия магазина и убедись, что цена игры равна нулю, прежде чем подтвердить получение.';
  const {title,desc}=gameMetadata(g);
  const html=`<article class="zd-detail" data-expiry="${g.expired?'':g.end||''}"><div class="detail-art">
    ${mark(g)}<div class="zd-shot" data-gallery="${esc(g.slug)}">${coverImage(g)}</div>
    </div><div class="detail-content"><div class="feature-store">${esc(placeName(g))}${g.mobile?'':' · ПК'}</div><h1>${esc(g.title)}</h1>
    ${g.summary?`<p>${esc(g.summary)}</p>`:''}
    ${regionSlot(g)}
    ${ratingHtml(g)}
    <div class="zd-terms">${listPrice(g)?`<p>Цена до раздачи <strong>${listPrice(g)}</strong></p>`:''}${g.developer?`<p>Разработчик <strong>${esc(g.developer)}</strong></p>`:''}${g.genre?.length?`<p>Жанр <strong>${esc(g.genre.join(', '))}</strong></p>`:''}
    <p>${!g.freeSince&&!g.expired&&!g.end&&!g.day?'Срок окончания не указан':g.freeSince?`<strong>Стала бесплатной навсегда</strong> · ${esc(day(g.published))}`:`${g.expired?'Завершена':'До'} <strong>${g.expired&&!g.end&&!g.day?'Дата не указана':esc(deadline(g))}</strong>`}</p></div>
    ${g.freeSince?'':`<div class="zd-ended"${g.expired?'':' hidden'}>Раздача завершена. <a href="${base}#games">Что можно забрать сейчас?</a></div>`}
    ${!g.expired&&g.claim?`<div class="zd-key-steps"><h2>${g.claim.indirect?'Условия на':'Ключ выдаёт'} ${esc(g.claim.domain)}</h2><ol>${g.claim.steps.map(step=>`<li>${esc(step)}</li>`).join('')}</ol></div>`:''}
    ${claimHint(g)?`<p class="zd-muted">${esc(claimHint(g))}</p>`:''}<div class="feature-actions">${g.freeSince&&g.expired?`<a class="zd-btn" href="${esc(g.url)}" rel="noopener" target="_blank">Открыть Steam</a>`:g.freeSince?link(g,'Играть в Steam'):g.expired?'':link(g,claimHint(g)?'Забрать':'Забрать в '+esc(g.store))}${channel}</div></div></article>
    ${g.expired||g.claim?'':`<section class="zd-explain zd-claim"><h2>Как забрать ${esc(g.title)} бесплатно</h2><p>${esc(instructions)}</p></section>`}
    ${gameHelp(g)}${relatedGames(g,games)}`;
  return page({title,desc,path:'games/'+g.slug+'/',html,photo:g.poster||g.cover,game:g,symbols,schema:{mainEntity:{'@type':'VideoGame',name:g.title,gamePlatform:g.mobile?'Mobile':'PC',image:g.poster||g.cover,genre:g.genre,description:g.summary||undefined}}});
}
function telegramPage(symbols){
  const title='Раздачи игр в Telegram';
  const desc='Telegram-канал Zero Drop о бесплатных раздачах игр Steam и Epic Games на ПК. Сроки акций, ключи для Steam и отдельные отметки о бесплатных выходных.';
  const html=`<div class="zd-heading"><h1>${title}</h1>
    <p>В канале <strong>@ZeroDropGames</strong> мы пишем, какие платные игры для ПК можно забрать бесплатно в Steam и Epic Games Store. В каждом объявлении ищи срок акции и ссылку на игру.</p></div>
    <div class="feature-actions">${channelButton('Открыть канал')}</div>
    <section class="zd-explain"><h2>Что останется в библиотеке?</h2>
    <p><strong>Раздача навсегда.</strong> Добавь игру на аккаунт до конца акции. Установить её можно позже.</p>
    <p><strong>Ключ Steam.</strong> Код выдаёт организатор акции. На странице игры мы указываем, где его получить и как активировать. Ключи могут закончиться раньше срока.</p>
    <p><strong>Бесплатные выходные.</strong> Мы отдельно отмечаем временный доступ. После окончания акции для продолжения игры понадобится покупка.</p>
    </section><section class="zd-explain"><h2>Как не пропустить следующую раздачу?</h2>
    <p>Открой канал, подпишись и включи уведомления. Вход на сайт для этого не нужен. Если хочешь посмотреть даты заранее, открой <a href="${base}epic-games/calendar/">календарь Epic Games</a>.</p>
    <p><a href="${base}#games">Что можно забрать сегодня →</a></p></section>`;
  return page({title,desc,html,symbols,path:'games/telegram/',schema:{about:{'@type':'Organization','@id':origin+'#publisher',name:'Zero Drop',url:origin,sameAs:'https://t.me/ZeroDropGames'}}});
}

function latestNews(feed){
  const links=new Map();
  for(const [,path,title] of feed.matchAll(/<li><a href="(\/news\/[a-z0-9-]{1,61}-[a-f0-9]{12}\/)">([^<]{1,480})<\/a>/g)){
    links.set(path,title.replace(/&(?:amp|lt|gt|quot|#39);/g,m=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':"'"}[m])));
    if(links.size===3)break;
  }
  if(!links.size)return '';
  return `<section class="frame zd-more"><div class="zd-row"><h2>Новости игр</h2><a class="jump-date" href="${origin}news/">Все новости →</a></div>
    <ul>${[...links].map(([path,title])=>`<li><a href="${origin}${path.slice(1)}">${esc(title)}</a></li>`).join('')}</ul></section>`;
}

// Keep the answer in the HTML. The browser only adds the reader's time zone.
function atTime(iso){
  return `<time datetime="${esc(iso)}" data-reader-time>${esc(when(iso,{day:'numeric',month:'long'}))}, ${esc(when(iso,{hour:'2-digit',minute:'2-digit'}))} МСК</time>`;
}
const epicEvents=items=>items.filter(e=>e.store==='Epic Games'&&Number.isFinite(Date.parse(e.start)))
  .sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
function nextEpic(event){
  if(!event)return '';
  const label=event.mystery?'Название игры пока скрыто.':`Бесплатной станет «${esc(event.title)}».`;
  return `<p data-zd-title="${esc(event.title)}" data-deadline="${esc(event.start)}">Следующая раздача Epic Games — <strong>${atTime(event.start)}</strong>. ${label}</p>`;
}
const cutoff=g=>g.showUntil||g.end||(g.day?g.day+'T21:00:00.000Z':'');
function availableList(games){
  return listing(games)+'<p class="zd-muted" data-empty-list hidden>Акция завершилась. Здесь появятся новые раздачи после проверки.</p>';
}
// Keep the nearest deadlines visible in the initial HTML even in a busy sale.
function endingSoon(games,now){
  return games.filter(g=>!g.expired&&!g.freeSince&&Date.parse(cutoff(g))>now)
    .sort((a,b)=>Date.parse(cutoff(a))-Date.parse(cutoff(b)));
}
function offerSummary(offers){
  return offers.map(g=>{
    let answer;
    if(g.freeSince)answer=`Игра ${info(g)} стала бесплатной в ${esc(g.store)}. Срока окончания нет.`;
    else{
      const place=g.keys?(g.claim?.provider?' у '+esc(g.claim.provider):' у организатора'):' в '+esc(g.store);
      const what=g.keys?'Ключ '+esc(g.store)+' для '+info(g):info(g);
      const until=g.end?` до <strong>${atTime(g.end)}</strong>`:`. Акция заканчивается <time datetime="${esc(g.day)}">${esc(day(g.day))}</time>`;
      answer=`${what} можно забрать${place}${until}.`;
    }
    return `<p data-zd-title="${esc(g.title)}" data-deadline="${esc(cutoff(g))}">${answer}</p>`;
  }).join('');
}
function currentOffers(games,now){
  const limited=endingSoon(games,now);
  const offers=limited.length?limited:games.filter(g=>g.freeSince&&Date.parse(cutoff(g))>now);
  return offerSummary(offers.slice(0,2));
}
function hub(store,games,symbols,upcoming=[],now=Date.now()){
  const entries=games.filter(g=>!store||g.store===store);
  const active=entries.filter(g=>!g.expired).sort(store?(a,b)=>(a.end||a.day||'z').localeCompare(b.end||b.day||'z'):byStore);
  const past=entries.filter(g=>g.expired).sort((a,b)=>(b.end||b.day||'').localeCompare(a.end||a.day||''));
  const path=store==='Steam'?'steam/':store?'epic-games/':'games/';
  let title,desc,body;
  if(store==='Steam'){
    title='Раздачи бесплатных игр в Steam сегодня';
    desc='Какие игры сейчас раздают в Steam? Забери игру прямо в библиотеку или получи ключ у организатора. Условия, сроки акций и активация.';
    const permanent=active.filter(g=>g.freeSince),direct=active.filter(g=>!g.keys&&!g.freeSince),keys=active.filter(g=>g.keys);
    body=`${currentOffers(active,now)}<p>${direct.length?'Выбери игру и добавь её на аккаунт в Steam до конца акции.':'Сейчас в самом Steam нет раздач платных игр.'} ${keys.length?'За ключом нужно перейти на сайт организатора. В карточке игры есть инструкция.':'Новые предложения появятся здесь после проверки.'}</p></div>
    ${direct.length?'<h2 class="zd-archive">Что можно забрать в Steam без ключа</h2>'+availableList(direct):''}
    ${permanent.length?'<h2 class="zd-archive">Перешли на бесплатную модель</h2><p>Показываем эти игры в ленте семь дней. Играть бесплатно можно и позже.</p>'+listing(permanent):''}
    <h2 class="zd-archive">Раздачи ключей Steam</h2>
    ${keys.length?availableList(keys):'<p class="zd-muted">Раздач с доступными ключами пока нет.</p>'}
    <section class="zd-explain"><h2>Останется ли игра в библиотеке?</h2>
    <p>Открой предложение в Steam и проверь надпись рядом с кнопкой. Если магазин предлагает навсегда добавить игру на аккаунт, сделай это до окончания акции. Скачивать её сразу не нужно.</p>
    <p>Если указано, что играть можно только до определённой даты, доступ временный. При раздаче ключей сначала получи код у организатора. Запас может закончиться раньше срока.</p>
    <p><a href="${base}steam/keys/">Как получить и активировать бесплатный ключ в Steam</a></p>
    <h2>Как проверить, что игра уже на аккаунте?</h2>
    <p>Открой <a href="https://store.steampowered.com/account/licenses/" target="_blank" rel="noopener">список лицензий Steam</a> в том аккаунте, где забирал игру. Найди её название и дату добавления. Если лицензия есть, а игры в библиотеке не видно, отключи фильтр «Только установленные» и проверь раздел «Скрытые игры» в меню «Вид».</p></section>`;
  }else if(store==='Epic Games'){
    title='Бесплатные игры Epic Games Store сегодня';
    desc='Что сейчас раздают в Epic Games Store на ПК и до какого числа можно забрать игры. Следующая бесплатная игра, даты и время по Москве.';
    const teaser=nextEpic(epicEvents(upcoming)[0]);
    body=`${currentOffers(active,now)}<p>${active.length?'Выбери свою страну в карточке игры. В магазине нажми «Получить» и проверь, что сумма заказа равна нулю.':'Пока нет подтверждённых раздач. Проверь ближайшие даты в календаре.'}</p></div>
    ${active.length?'<h2 class="zd-archive">Какие игры раздают в Epic Games?</h2>'+availableList(active):''}
    <section class="zd-explain"><h2>Что раздадут в Epic Games дальше?</h2>${teaser}
    <p>В <a href="${base}epic-games/calendar/">календаре раздач Epic Games</a> собраны анонсы магазина. Если название игры пока скрыто, в календаре уже можно посмотреть дату и время начала акции.</p>
    <h2>Где найти игру после получения?</h2><p>Оформи заказ с нулевой суммой и открой библиотеку в Epic Games Launcher. Если игра не появилась, сверь аккаунт с адресом в чеке и открой <a href="https://www.epicgames.com/account/transactions" rel="noopener" target="_blank">историю транзакций Epic Games</a>. Скачивание можно отложить.</p></section>`;
  }else{
    title='Сроки раздач игр на ПК и архив';
    desc='Какие раздачи игр заканчиваются сегодня и в ближайшие дни? Смотри даты, время по Москве, магазины и условия получения. Прошедшие акции собраны в архиве.';
    const timed=endingSoon(active,now);
    const date=when(now,{dateStyle:'short'});
    // A date-only offer is displayed until the following midnight in Moscow.
    const today=timed.filter(g=>when(g.end||g.day+'T12:00:00Z',{dateStyle:'short'})===date);
    const first=today.length?today:timed.slice(0,2);
    const label=today.length?'Какие раздачи заканчиваются сегодня?':'Ближайшие сроки';
    const intro=first.length?`<section id="deadlines" data-list-end="${esc(cutoff(first.at(-1)))}"><h2>${esc(label)}</h2>${offerSummary(first)}</section>`:'';
    body=`${intro}<p>Найти игру по названию можно <a href="${base}#games">на главной</a>.</p></div>
    ${active.length?'<h2 class="zd-archive">Что можно забрать бесплатно</h2>'+availableList(active):listing([])}
    <section class="zd-explain" id="alerts"><h2>Как не пропустить бесплатные игры в Steam и Epic Games?</h2>
    <p>На <a href="${base}#game-alerts">главной странице</a> найди «Уведомления о новых раздачах», нажми «Включить» и разреши уведомления в браузере. Если появится сообщение «Вкладку можно закрыть», новые раздачи будут приходить и после закрытия сайта.</p>
    <p>На iPhone и iPad открой сайт в Safari, нажми «Поделиться» → «На экран Домой». Запусти Zero Drop с экрана «Домой» и включи уведомления.</p>
    <h2>Как узнать, сколько я сэкономил на играх?</h2>
    <p>После получения игры в магазине нажми плюс на обложке в <a href="${base}#games">списке раздач</a>. В разделе «Забрано» Zero Drop сложит известные цены отмеченных игр до акций. Чтобы видеть свою коллекцию и сумму на другом устройстве, войди через Telegram.</p></section>`;
  }
  const older=past.filter(g=>g.freeSince),ended=past.filter(g=>!g.freeSince);
  const archive=(ended.length?`<h2 class="zd-archive">Прошедшие раздачи</h2>${listing(ended)}`:'')+(older.length?`<h2 class="zd-archive">Стали бесплатными ранее</h2>${listing(older)}`:'');
  const follow=store?`<p class="zd-follow">Узнавай о новых раздачах ${esc(store)} в <a href="${base}games/telegram/">Telegram-канале Zero Drop</a>.</p>`:'';
  const html=`<div class="zd-heading"><h1>${title}</h1>${body}${follow}${archive}`;
  const order=store==='Steam'?[...active.filter(g=>!g.keys),...active.filter(g=>g.keys)]:active;
  return page({title,desc,path,html,symbols,media:entries,schema:collection([...order,...past],origin+path,title)});
}

function steamKeys(games,symbols){
  const keys=games.filter(g=>g.store==='Steam'&&g.keys&&!g.expired);
  const title='Бесплатные ключи Steam для игр на ПК';
  const desc='Какие ключи Steam раздают сейчас, где получить и активировать код. Что делать, если ключ уже использован или недоступен в твоём регионе.';
  const html=`<div class="zd-heading"><h1>${title}</h1><p>Ключ выдаёт организатор раздачи. Запас кодов может закончиться раньше срока акции. Если на странице предлагают добавить игру сразу в библиотеку, ключ не нужен.</p></div>
    ${keys.length?availableList(keys):`<p class="zd-follow">Сейчас нет подтверждённых раздач ключей. Посмотри <a href="${base}steam/">игры, которые можно забрать в Steam напрямую</a>.</p>`}
    <section class="zd-explain"><h2>Как активировать ключ в Steam</h2>
    <p>Открой карточку игры и перейди к организатору. Проверь, подходит ли ключ для твоего региона. Выполни условия акции и скопируй выданный код.</p>
    <p>В клиенте Steam открой меню «Игры», выбери «Активировать в Steam» и введи код. В браузере это можно сделать на <a href="https://store.steampowered.com/account/registerkey/">странице активации Steam</a>. После подтверждения проверь библиотеку.</p>
    <h2>Почему ключ не сработал?</h2>
    <p>Если Steam пишет, что код уже использован, проверь, в тот ли аккаунт ты вошёл. Если игры в библиотеке нет, обратись к организатору раздачи. Не публикуй код в комментариях и никому не передавай коды Steam Guard.</p>
    <p>При региональном ограничении сверь страну аккаунта со списком в условиях акции. <a href="https://help.steampowered.com/ru/faqs/view/2A12-9D79-C3D7-F870">Справка Steam об активации</a></p></section>
    <p class="zd-follow">Узнай о следующей раздаче в <a href="https://t.me/+eai5H1pXvK44YmJi" data-channel-link>Telegram-канале Zero Drop ↗</a></p>`;
  return page({title,desc,html,symbols,path:'steam/keys/',media:keys,schema:collection(keys,origin+'steam/keys/',title),photo:keys[0]?.poster||keys[0]?.cover});
}

function epicCalendar(games,upcoming,symbols){
  const title='Календарь раздач Epic Games Store';
  const desc='Какая игра будет бесплатной в Epic Games следующей? Расписание анонсированных раздач, точное время начала и ближайшие сроки окончания по Москве.';
  const events=epicEvents(upcoming);
  const ending=games.filter(g=>g.store==='Epic Games'&&!g.expired&&(g.end||g.day)).sort((a,b)=>(a.end||a.day).localeCompare(b.end||b.day));
  const html=`<div class="zd-heading"><h1>${title}</h1>${nextEpic(events[0])}<p>Расписание по Москве (UTC+3). <a href="${base}epic-games/">Что можно забрать сейчас</a></p></div>
    <div class="zd-row zd-archive"><h2>Ближайшие раздачи</h2>${channel}</div>
    <div class="zd-agenda">${events.map(e=>`<div class="zd-event" data-kind="start" data-deadline="${esc(e.start)}">
      <time datetime="${esc(e.start)}"><b>${when(e.start,{day:'numeric',month:'short'})}</b> ${when(e.start,{hour:'2-digit',minute:'2-digit'})}</time>
      ${e.mystery?'<div class="zd-mystery" aria-hidden="true">?</div>':picture(e,false)}
      <div class="zd-event-name"><small>${e.mystery?'Название пока скрыто':'Начало раздачи'}</small><h3><a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a></h3></div></div>`).join('')}
      <p class="zd-none"${events.length?' hidden':''}>Новых анонсов пока нет. Как только магазин опубликует дату, она появится здесь.</p></div>
    ${ending.length?`<h2 class="zd-archive">До какого числа можно забрать игру</h2>${availableList(ending)}`:''}
    <section class="zd-explain"><h2>Что значит «Секретная игра»?</h2><p>Иногда Epic заранее сообщает время начала акции, а название открывает позже. В этот момент мы заменяем заглушку обложкой и названием игры. Догадки и утечки в расписание не попадают.</p>
    </section><section class="zd-explain"><h2>Когда меняется раздача Epic Games?</h2>
    <p>Ориентируйся на дату начала в анонсе магазина. Акции могут идти одновременно, поэтому срок получения каждой игры указан отдельно. Если дата следующей акции ещё неизвестна, мы не вычисляем её по прошлой неделе.</p>
    </section><section class="zd-explain"><h2>Как забрать бесплатную игру в Epic Games</h2><p>После начала раздачи открой <a href="https://store.epicgames.com/ru/free-games">бесплатные игры Epic Games Store</a>, выбери игру и нажми «Получить». Проверь, что итоговая цена равна нулю, подтверди заказ и найди игру в библиотеке. Установить её можно позже.</p></section>`;
  return page({title,desc,html,symbols,upcoming:events,media:ending,path:'epic-games/calendar/',photo:events[0]?.cover});
}
export {telegramPage,latestNews,collection,spotlight,hub,detail,json,hubLinks,origin,listing,steamKeys,epicCalendar};
