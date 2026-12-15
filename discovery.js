(()=>{
'use strict';
const data=JSON.parse(document.getElementById('zd-data').textContent);
const byId=new Map(),byName=new Map();
window.ZD={match:id=>byId.get(id)?.slug?byId.get(id):null,timing:id=>byId.get(id)};
function indexCatalog(snapshot){
  byId.clear();byName.clear();
  for(const old of snapshot.ended||[])for(const id of old.ids)byId.set(id,old);
  for(const game of snapshot.games){
    byName.set(game.slug,game);
    for(const id of game.ids)byId.set(id,game);
  }
  for(const game of snapshot.media||[])byName.set(game.slug,game);
  window.ZD.catalog=snapshot.games;
  window.ZD.upcoming=snapshot.upcoming||[];
}
indexCatalog(data);
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
function animateIn(el){
  if(!reduce.matches&&el.animate)el.animate([{opacity:0,transform:'translateY(9px)'},{opacity:1,transform:'translateY(0)'}],{duration:240,easing:'cubic-bezier(.2,.7,.3,1)'});
}
const make=(tag,text,cls)=>{
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  if(text)el.textContent=text;
  return el;
};
let loader,playing;
function unloadVideo(){
  if(!playing)return;
  const {video,player,observer,audio}=playing;
  playing=null;
  observer?.disconnect();
  video.onplaying=video.onerror=null;
  video.pause();
  if(audio){audio.pause();audio.removeAttribute('src');audio.load()}
  player?.destroy();
  video.removeAttribute('src');
  video.load();
}
// Epic delivers separate WebM tracks. Only load sound when requested.
function attachSound(session,url){
  const {video,stage}=session;
  const toggle=make('button','','zd-video-sound');
  toggle.type='button';
  toggle.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4 5 9H2v6h3l6 5z"/><path class="muted" d="m16 9 6 6m0-6-6 6"/><path class="audible" d="M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></svg>';
  stage.append(toggle);
  let enabled=false;
  function label(){
    toggle.setAttribute('aria-label',enabled?'Выключить звук трейлера':'Включить звук трейлера');
    toggle.setAttribute('aria-pressed',String(enabled));
  }
  function sync(){
    const audio=session.audio;
    if(!enabled||playing!==session||!audio)return;
    if(Math.abs(audio.currentTime-video.currentTime)>.25)audio.currentTime=video.currentTime;
    audio.playbackRate=video.playbackRate;
  }
  function resume(){
    if(!enabled||playing!==session||video.paused)return;
    sync();
    session.audio.play().catch(err=>{
      if(err.name!=='AbortError'){enabled=false;label()}
    });
  }
  toggle.onclick=()=>{
    enabled=!enabled;label();
    if(!enabled){session.audio?.pause();return}
    if(!session.audio)session.audio=new Audio(url);
    resume();
  };
  for(const type of ['pause','waiting','seeking','ended'])video.addEventListener(type,()=>session.audio?.pause());
  for(const type of ['timeupdate','ratechange'])video.addEventListener(type,sync);
  video.addEventListener('playing',resume);
  label();
}
async function watch(g,stage,reset){
  // A second trailer always releases the previous stream, including a pending HLS import.
  playing?.reset();
  const video=make('video');
  const session=playing={video,stage,reset};
  video.controls=true;video.playsInline=true;video.muted=true;
  video.poster=g.poster||g.cover||'';
  video.setAttribute('aria-label','Трейлер игры '+g.title);
  const status=make('span','Загружаем трейлер…','zd-media-status');
  status.setAttribute('role','status');
  function fail(){
    if(playing!==session)return;
    unloadVideo();
    const again=make('button','Повторить','zd-retry');
    again.type='button';again.onclick=()=>watch(g,stage,reset);
    status.hidden=false;status.textContent='Трейлер недоступен. ';
    status.append(again);stage.replaceChildren(status);
  }
  video.onplaying=()=>{status.hidden=true};
  video.onerror=fail;
  stage.replaceChildren(video,status);
  if(g.videoAudio)attachSound(session,g.videoAudio);
  if('IntersectionObserver' in window){
    session.observer=new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting&&!document.fullscreenElement)video.pause();
    });
    session.observer.observe(video);
  }
  try{
    if(!g.video.includes('m3u8')||video.canPlayType('application/vnd.apple.mpegurl'))video.src=g.video;
    else{
      if(!loader)loader=new Promise((resolve,reject)=>{
        const lib=make('script');lib.src='/free-games/vendor/hls.min.js';lib.onload=resolve;lib.onerror=()=>{loader=null;reject(Error('player'))};document.head.append(lib);
      });
      await loader;
      if(playing!==session)return;
      if(!window.Hls?.isSupported())return fail();
      const player=session.player=new Hls({maxBufferLength:15,maxMaxBufferLength:20,backBufferLength:10,capLevelToPlayerSize:true,startLevel:-1});
      player.on(Hls.Events.ERROR,(_,info)=>{if(info.fatal)fail()});
      player.loadSource(g.video);
      player.attachMedia(video);
    }
    video.play().catch(e=>{
      if(playing!==session)return;
      if(e.name==='NotAllowedError'||e.name==='AbortError')status.hidden=true;
      else fail();
    });
  }catch{fail()}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)playing?.video.pause()});
window.addEventListener('pagehide',()=>playing?.reset());

const dealMedia=new WeakMap();
function gallery(root){
  const g=dealMedia.get(root)||byName.get(root.dataset.gallery);
  if(!g||root.classList.contains('zd-gallery'))return;
  const cover=root.querySelector('img');
  const slides=[{kind:'cover',label:'Обложка',thumb:cover?.src||g.poster||g.cover}];
  if(g.video)slides.push({kind:'video',label:'Трейлер',thumb:g.poster||g.cover||cover?.src});
  let n=0;
  for(const shot of g.shots||[]){
    if(!shot.image||shot.image===cover?.src)continue;
    slides.push({kind:'shot',label:'Скриншот '+(++n),...shot});
  }
  if(slides.length===1)return;
  const detail=root.classList.contains('zd-shot');
  const surface=root.closest('.zd-tile')||root;
  root.classList.add('zd-gallery');
  root.setAttribute('role','group');
  root.setAttribute('aria-label','Галерея игры '+g.title);
  const stage=make('div','','zd-stage'),live=make('span','','sr');
  live.setAttribute('aria-live','polite');live.setAttribute('aria-atomic','true');
  let index=0;
  const control=(label,cls,go)=>{
    const btn=make('button','',cls);
    btn.type='button';btn.setAttribute('aria-label',label);
    btn.onclick=e=>go(e.detail===0);
    return btn;
  };
  const prev=control('Предыдущий кадр','zd-arrow zd-prev',key=>select(index-1,key));
  const next=control('Следующий кадр','zd-arrow zd-next',key=>select(index+1,key));
  for(const arrow of [prev,next])arrow.innerHTML='<svg aria-hidden="true"><use href="#chevron"/></svg>';
  const strip=make('div','',detail?'zd-thumbs':'zd-steps');
  const picks=slides.map((s,i)=>{
    const btn=control(s.label+' · '+(i+1)+' из '+slides.length,'zd-pick',key=>select(i,key));
    btn.dataset.kind=s.kind;
    if(detail){
      const img=make('img');img.alt='';img.src=s.thumb;img.loading='lazy';img.referrerPolicy='no-referrer';
      btn.append(img);
    }
    strip.append(btn);return btn;
  });
  root.append(stage,prev,next,live);
  if(detail)root.after(strip);else root.append(strip);
  function select(to,instant=false){
    const at=(to+slides.length)%slides.length;
    if(at===index&&root.dataset.frame!==undefined)return;
    const direction=to<index?-1:1;
    if(playing?.stage===stage)unloadVideo();
    index=at;
    const frame=slides[at];
    root.dataset.frame=String(at);root.dataset.kind=frame.kind;
    stage.replaceChildren();stage.hidden=at===0;
    if(at===0&&document.activeElement===prev)next.focus({preventScroll:true});
    prev.hidden=at===0;
    next.setAttribute('aria-label','Дальше. '+slides[(at+1)%slides.length].label);
    picks.forEach((btn,i)=>btn.setAttribute('aria-pressed',String(i===at)));
    live.textContent=frame.label+', '+(at+1)+' из '+slides.length;
    if(frame.kind==='video')watch(g,stage,()=>select(0,true));
    if(frame.kind==='shot'){
      const img=make('img');img.alt=g.title+' · '+frame.label;
      img.referrerPolicy='no-referrer';img.draggable=false;
      // Keep the full-size image available if the mobile rendition fails.
      const small=frame.thumb?.includes('.600x338.')&&matchMedia('(max-width: 560px)').matches;
      let fallback=small?frame.image:frame.thumb;
      img.onerror=()=>{
        if(img.parentNode!==stage)return;
        if(fallback&&img.src!==fallback){img.src=fallback;fallback=null;return}
        stage.replaceChildren(make('span','Кадр недоступен','zd-media-status'));
      };
      img.decoding='async';img.src=small?frame.thumb:frame.image;stage.append(img);
    }
    stage.getAnimations?.().forEach(a=>a.cancel());
    if(at&&!instant&&!reduce.matches&&stage.animate){
      stage.animate([{opacity:.6,transform:'translateX('+direction*4+'%)'},{opacity:1,transform:'translateX(0)'}],
        {duration:180,easing:'cubic-bezier(.23,1,.32,1)'});
    }
  }
  function keys(e){
    if(e.altKey||e.ctrlKey||e.metaKey||e.target.tagName==='VIDEO')return;
    const to={ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:slides.length-1,Escape:0}[e.key];
    if(to===undefined)return;
    e.preventDefault();
    select(to,true);
    if(strip.contains(e.target))picks[index].focus({preventScroll:true});
  }
  root.addEventListener('keydown',keys);
  if(detail)strip.addEventListener('keydown',keys);
  let touch;
  surface.addEventListener('touchstart',e=>{
    touch=null;
    if(e.touches.length!==1||e.target.closest('button'))return;
    const point=e.touches[0];
    if(e.target.tagName==='VIDEO'&&point.clientY>root.getBoundingClientRect().bottom-54)return;
    touch={x:point.clientX,y:point.clientY};
  },{passive:true});
  surface.addEventListener('touchcancel',()=>{touch=null},{passive:true});
  surface.addEventListener('touchend',e=>{
    if(!touch||e.touches.length)return;
    const dx=e.changedTouches[0].clientX-touch.x,dy=e.changedTouches[0].clientY-touch.y;
    touch=null;
    if(Math.abs(dx)<36||Math.abs(dx)<Math.abs(dy)*1.4)return;
    if(e.cancelable)e.preventDefault();
    select(index+(dx<0?1:-1));
  },{passive:false});
  select(0,true);
}
const nearby='IntersectionObserver' in window?new IntersectionObserver(entries=>{
  for(const entry of entries)if(entry.isIntersecting)mount(entry.target);
},{rootMargin:'600px 0px'}):null;
function mount(el){
  nearby?.unobserve(el);
  if(el.isConnected)gallery(el);
}
function prepare(el){
  if(nearby&&!el.matches('.feature,.zd-shot'))nearby.observe(el);
  else mount(el);
}
document.addEventListener('focusin',event=>{
  const el=event.target.closest('.gc,.zd-tile')?.querySelector('[data-gallery]:not(.zd-gallery)');
  if(el)mount(el);
});
document.querySelectorAll('.feature[data-gallery],.zd-inside [data-gallery]').forEach(prepare);
window.ZD.prepareDeals=(container,deals)=>{
  container.querySelectorAll('.zd-card-media').forEach((el,i)=>{
    const deal=deals[i],media=deal?.media;
    if(!media?.video&&!media?.shots?.length)return;
    const shots=media.shots.map(path=>{
      const image='https://shared.akamai.steamstatic.com/store_item_assets/'+path;
      return {image,thumb:image.replace(/\.jpg(?=\?|$)/i,'.600x338.jpg')};
    });
    el.dataset.gallery=deal.id;
    dealMedia.set(el,{title:deal.title,cover:deal.thumb,video:media.video,shots});
    prepare(el);
  });
};
window.ZD.stopGallery=container=>{if(playing&&container.contains(playing.stage))playing.reset()};
window.ZD.releaseGrid=container=>{if(nearby)container.querySelectorAll("[data-gallery]").forEach(el=>nearby.unobserve(el));if(playing&&container.contains(playing.stage))unloadVideo()};
// Keep an active trailer in place when the published list changes.
window.ZD.renderGrid=(container,html)=>{
  const old=container.querySelector('.games-grid');
  const used=old?.querySelectorAll('.zd-gallery:not([data-frame="0"]),.zd-gallery:focus-within');
  if(!used?.length){window.ZD.releaseGrid(container);container.innerHTML=html;}
  else{
    const template=make('template');template.innerHTML=html;
    const current=new Map(Array.from(used,el=>[el.dataset.gallery,el.closest('.gc')]));
    const keep=new Set();
    let cursor=old.firstElementChild;
    for(const incoming of Array.from(template.content.firstElementChild.children)){
      const slug=incoming.querySelector('[data-gallery]')?.dataset.gallery;
      const card=current.get(slug);
      if(!card){old.insertBefore(incoming,cursor);continue}
      keep.add(card);current.delete(slug);
      card.className=incoming.className;
      for(const selector of ['.take-btn','.gc-body'])card.querySelector(selector).replaceWith(incoming.querySelector(selector));
      if(card!==cursor){
        if(old.moveBefore)old.moveBefore(card,cursor);
        else old.insertBefore(card,cursor);
      }
      cursor=card.nextElementSibling;
    }
    while(cursor){
      const item=cursor;cursor=cursor.nextElementSibling;
      if(!keep.has(item)){window.ZD.releaseGrid(item);item.remove()}
    }
  }
  container.querySelectorAll('[data-gallery]:not(.zd-gallery)').forEach(prepare);
  window.ZDRegions?.(container);
};
const format=t=>new Date(t).toLocaleString('ru-RU',{timeZone:'Europe/Minsk',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})+' МСК';
function localizeTimes(){
  const nodes=document.querySelectorAll('time[data-reader-time]');
  if(!nodes.length)return;
  const local=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'});
  for(const node of nodes){
    const instant=new Date(node.dateTime);
    if(!Number.isFinite(+instant)||instant.getTimezoneOffset()===-180)continue;
    const hint=document.createElement('span');
    hint.textContent=' ('+local.format(instant)+' по твоему времени)';
    node.removeAttribute('data-reader-time');
    node.parentElement.after(hint);
  }
}
localizeTimes();
window.addEventListener('zd-catalog-updated',localizeTimes);
let filter='all';
function hide(el,value){if(el.hidden!==value)el.hidden=value}
function refresh(){
  const now=Date.now();
  document.querySelectorAll('[data-deadline]').forEach(el=>{
    hide(el,el.hasAttribute('data-zd-omit')||Date.parse(el.dataset.deadline)<=now||(el.dataset.kind&&filter!=='all'&&filter!==el.dataset.kind)||false);
  });
  const agenda=document.querySelector('.zd-agenda'),side=document.querySelector('.zd-side');
  if(agenda)hide(agenda.querySelector('.zd-none'),!!agenda.querySelector('.zd-event:not([hidden])'));
  if(side)hide(side.querySelector('.zd-none'),!!side.querySelector('.zd-ending:not([hidden])'));
  document.querySelectorAll('[data-until]').forEach(el=>{
    const s=Math.max(0,Math.floor((Date.parse(el.dataset.until)-now)/1000));
    if(s>86400){
      if(el.dataset.renderedDate!==el.dataset.until){
        el.dataset.renderedDate=el.dataset.until;
        el.textContent=format(el.dataset.until);
      }
      return;
    }
    if(el.dataset.renderedDate)delete el.dataset.renderedDate;
    const parts=[Math.floor(s/3600),Math.floor(s%3600/60),s%60].map(n=>String(n).padStart(2,'0'));
    const label='Осталось '+parts.join(':');if(el.textContent!==label)el.textContent=label;
  });
  document.querySelectorAll('[data-feature-end],[data-list-end]').forEach(el=>{
    if(Date.parse(el.dataset.featureEnd||el.dataset.listEnd)<=now)hide(el,true);
  });
  for(const empty of document.querySelectorAll('[data-empty-list]')){
    hide(empty,!!empty.previousElementSibling.querySelector('.zd-tile:not([hidden]):not([data-zd-omit])'));
  }
  const detail=document.querySelector('[data-expiry]');
  if(detail&&Date.parse(detail.dataset.expiry)<=now){
    hide(detail.querySelector('.zd-ended'),false);
    document.querySelectorAll('.zd-detail .grab,.zd-claim').forEach(el=>hide(el,true));
  }
}
window.ZD.refreshVisibility=refresh;
let observer;
const observed='.showcase,.feature,.zd-side,.zd-event,.zd-detail';
window.ZD.applyPublication=(snapshot,roots,moderation)=>{
  indexCatalog(snapshot);
  window.ZDRegions?.update?.(snapshot);
  window.ZDModeration?.update?.(snapshot,moderation);
  for(const root of roots){
    root.querySelectorAll('.feature[data-gallery],.zd-tile-media[data-gallery]').forEach(prepare);
    window.ZDRegions?.(root);
    if(observer)root.querySelectorAll(observed).forEach(el=>observer.observe(el));
    root.querySelectorAll('[data-events]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.events===filter)));
  }
  refresh();
  window.dispatchEvent(new Event('zd-catalog-updated'));
};
document.addEventListener('click',event=>{
  const target=event.target.closest('[data-events]');
  if(!target)return;
  filter=target.dataset.events;
  document.querySelectorAll('[data-events]').forEach(el=>el.setAttribute('aria-pressed',el===target));
  refresh();animateIn(document.querySelector('.zd-agenda'));
});
refresh();
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
setInterval(()=>{if(!document.hidden)refresh()},1000);
if('IntersectionObserver' in window){
  observer=new IntersectionObserver(entries=>entries.forEach(({target,isIntersecting})=>{
    target.classList.toggle('in-view',isIntersecting);
    if(isIntersecting&&!target.dataset.revealed){
      target.dataset.revealed='1';if(!target.classList.contains('showcase'))animateIn(target);
    }
  }),{threshold:.08});
  document.querySelectorAll(observed).forEach(e=>observer.observe(e));
}
})();
