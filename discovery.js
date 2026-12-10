(()=>{
'use strict';
const data=JSON.parse(document.getElementById('zd-data').textContent);
const byId=new Map(),byName=new Map();
for(const old of data.ended||[])for(const id of old.ids)byId.set(id,old);
for(const game of data.games){
  byName.set(game.slug,game);
  for(const id of game.ids)byId.set(id,game);
}
data.upcoming.forEach((g,i)=>byName.set('up-'+i,g));
for(const game of data.media||[])byName.set(game.slug,game);
window.ZD={catalog:data.games,match:id=>byId.get(id)?.slug?byId.get(id):null,timing:id=>byId.get(id)};
const dialog=document.querySelector('#zd-modal'),body=document.querySelector('#zd-content');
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
let loader,calendarURL,playing;
function stop(){
  if(calendarURL)URL.revokeObjectURL(calendarURL);
  body.replaceChildren();
}
function show(title){
  playing?.video.pause();
  stop();
  document.querySelector('#zd-modal-title').textContent=title;
  dialog.showModal();
  animateIn(dialog);
}
function dismiss(){stop();dialog.close()}
dialog.addEventListener('close',()=>{if(!dialog.open)stop()});
dialog.querySelector('.dialog-close').onclick=dismiss;
dialog.addEventListener('click',event=>{
  const rect=dialog.getBoundingClientRect();
  if(event.target===dialog&&(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom))dismiss();
});
function unloadVideo(){
  if(!playing)return;
  const {video,player,observer}=playing;
  playing=null;
  observer?.disconnect();
  video.onplaying=video.onerror=null;
  video.pause();
  player?.destroy();
  video.removeAttribute('src');
  video.load();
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
      const player=session.player=new Hls({maxBufferLength:15,capLevelToPlayerSize:true,startLevel:-1});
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

function gallery(root){
  const g=byName.get(root.dataset.gallery);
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
      img.onerror=()=>{
        if(img.parentNode!==stage)return;
        if(frame.thumb&&img.src!==frame.thumb){img.src=frame.thumb;return}
        stage.replaceChildren(make('span','Кадр недоступен','zd-media-status'));
      };
      img.src=frame.image;stage.append(img);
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
document.querySelectorAll('.feature[data-gallery],.zd-inside [data-gallery]').forEach(gallery);
window.ZD.releaseGrid=container=>{if(playing&&container.contains(playing.stage))unloadVideo()};
// Ratings, translations and store responses refresh independently. Keep active media in place.
window.ZD.renderGrid=(container,html)=>{
  const old=container.querySelector('.games-grid');
  const used=old?.querySelectorAll('.zd-gallery:not([data-frame="0"]),.zd-gallery:focus-within');
  if(!used?.length)container.innerHTML=html;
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
  container.querySelectorAll('[data-gallery]:not(.zd-gallery)').forEach(gallery);
};
const format=t=>new Date(t).toLocaleString('ru-RU',{timeZone:'Europe/Minsk',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})+' МСК';
const icalTime=t=>new Date(t).toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
function reminder(g){
  if(!g)return;
  const dt=Date.parse(g.start||g.end);
  if(!Number.isFinite(dt)||dt<=Date.now())return;
  show('Напомнить в Telegram');
  const wrap=make('div','','zd-reminder');
  const action=g.start?'Начало раздачи':'Конец раздачи';
  const text=g.title+' · '+action.toLowerCase()+' '+format(dt);
  const address=g.start?'https://muertosa.github.io/free-games/epic-games/calendar/':'https://muertosa.github.io/free-games/games/'+g.slug+'/';
  const time=g.start?dt:dt-Math.min(3600000,Math.floor((dt-Date.now())/2));
  const tg=make('a','Открыть Telegram ↗','zd-btn grab');
  tg.href='https://t.me/share/url?'+new URLSearchParams({url:address,text});
  tg.target='_blank';tg.rel='noopener';
  const cal=make('a','Добавить в календарь','zd-btn');
  const clean=s=>s.replace(/\\/g,'\\\\').replace(/\r?\n/g,' ').replace(/([,;])/g,'\\$1');
  const details=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Zero Drop//Giveaways//RU','BEGIN:VEVENT','UID:zd-'+(g.slug||'epic')+'-'+dt+'@muertosa.github.io','DTSTAMP:'+icalTime(Date.now()),'DTSTART:'+icalTime(time),'DTEND:'+icalTime(time+600000),'SUMMARY:'+clean(g.title+' · '+(g.start?'старт раздачи':'успей забрать')),'URL:'+address,'DESCRIPTION:'+clean(text+' '+address),'BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+clean(g.title),'TRIGGER:PT0S','END:VALARM','END:VEVENT','END:VCALENDAR',''].join('\r\n');
  calendarURL=URL.createObjectURL(new Blob([details],{type:'text/calendar;charset=utf-8'}));
  cal.href=calendarURL;cal.download='zero-drop-'+(g.slug||'epic')+'.ics';
  wrap.append(make('h3',g.title),make('p',action+' · '+format(dt)),make('p','Выбери «Избранное» в Telegram. Зажми кнопку отправки и выбери «Задать напоминание». На компьютере нажми правой кнопкой.'),make('strong','Предлагаемое время — '+format(time)),tg,cal);
  body.append(wrap);
}
let filter='all';
function refresh(){
  const now=Date.now();
  document.querySelectorAll('[data-deadline]').forEach(el=>{
    el.hidden=Date.parse(el.dataset.deadline)<=now||(el.dataset.kind&&filter!=='all'&&filter!==el.dataset.kind)||false;
  });
  const agenda=document.querySelector('.zd-agenda'),side=document.querySelector('.zd-side');
  if(agenda)agenda.querySelector('.zd-none').hidden=!!agenda.querySelector('.zd-event:not([hidden])');
  if(side)side.querySelector('.zd-none').hidden=!!side.querySelector('.zd-ending:not([hidden])');
  document.querySelectorAll('[data-until]').forEach(el=>{
    const s=Math.max(0,Math.floor((Date.parse(el.dataset.until)-now)/1000));
    const parts=[Math.floor(s/3600),Math.floor(s%3600/60),s%60].map(n=>String(n).padStart(2,'0'));
    el.textContent=s>86400?format(el.dataset.until):'Осталось '+parts.join(':');
  });
  document.querySelectorAll('[data-feature-end],[data-list-end]').forEach(el=>{
    if(Date.parse(el.dataset.featureEnd||el.dataset.listEnd)<=now)el.hidden=true;
  });
  const detail=document.querySelector('[data-expiry]');
  if(detail&&Date.parse(detail.dataset.expiry)<=now){
    detail.querySelector('.zd-ended').hidden=false;
    document.querySelectorAll('.zd-detail .grab,.zd-detail .remind,.zd-claim').forEach(el=>el.hidden=true);
  }
}
document.addEventListener('click',event=>{
  const target=event.target.closest('[data-events],[data-remind]');
  if(!target)return;
  const d=target.dataset;
  if(d.remind)reminder(byName.get(d.remind));
  if(d.events){
    filter=d.events;
    document.querySelectorAll('[data-events]').forEach(el=>el.setAttribute('aria-pressed',el===target));
    refresh();animateIn(document.querySelector('.zd-agenda'));
  }
});
refresh();
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
setInterval(()=>{if(!document.hidden)refresh()},1000);
if('IntersectionObserver' in window){
  const seen=new IntersectionObserver(entries=>entries.forEach(({target,isIntersecting})=>{
    target.classList.toggle('in-view',isIntersecting);
    if(isIntersecting&&!target.dataset.revealed){
      target.dataset.revealed='1';if(!target.classList.contains('showcase'))animateIn(target);
    }
  }),{threshold:.08});
  document.querySelectorAll('.showcase,.feature,.zd-side,.zd-event,.zd-detail').forEach(e=>seen.observe(e));
}
})();
