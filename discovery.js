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
let player=null,media=null,loader,calendarURL;
function stop(){
  if(player){player.destroy();player=null}
  if(media){media.pause();media.removeAttribute('src');media.load();media=null}
  if(calendarURL)URL.revokeObjectURL(calendarURL);
  body.replaceChildren();
}
function show(title){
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
async function watch(g){
  if(!g?.video)return;
  show(g.title+' · Трейлер');
  const video=make('video');media=video;
  video.controls=true;video.playsInline=true;video.autoplay=true;video.poster=g.poster||g.cover;
  const status=make('p','Загружаем трейлер…','zd-message');
  const fallback=make('a','Открыть трейлер в Steam ↗');
  fallback.href='https://store.steampowered.com/app/'+g.appid+'/';
  fallback.target='_blank';fallback.rel='noopener noreferrer';
  function fail(){if(media===video){status.hidden=false;status.textContent='Плеер недоступен. ';status.append(fallback)}}
  video.onplaying=()=>status.hidden=true;
  video.onerror=fail;
  body.append(video,status);
  try{
    if(!g.video.includes('m3u8')||video.canPlayType('application/vnd.apple.mpegurl'))video.src=g.video;
    else{
      if(!loader)loader=new Promise((resolve,reject)=>{
        const lib=make('script');lib.src='/free-games/vendor/hls.min.js';lib.onload=resolve;lib.onerror=()=>{loader=null;reject(Error('player'))};document.head.append(lib);
      });
      await loader;
      if(media!==video)return;
      if(!window.Hls?.isSupported())return fail();
      player=new Hls({maxBufferLength:15,capLevelToPlayerSize:true,startLevel:-1});
      player.on(Hls.Events.ERROR,(_,info)=>{if(info.fatal)fail()});
      player.loadSource(g.video);
      player.attachMedia(video);
    }
    video.play().catch(e=>{if(media===video&&e.name==='NotAllowedError')status.textContent='Нажми ▶ в плеере для просмотра.'});
  }catch{fail()}
}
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
    document.querySelectorAll('.zd-detail .grab,.zd-detail .remind,.zd-explain').forEach(el=>el.hidden=true);
  }
}
document.addEventListener('click',event=>{
  const target=event.target.closest('[data-video],[data-shot],[data-events],[data-remind]');
  if(!target)return;
  const d=target.dataset;
  if(d.video)watch(byName.get(d.video));
  if(d.remind)reminder(byName.get(d.remind));
  if(d.shot){
    const img=document.querySelector('.zd-shot img');
    document.querySelectorAll('[data-shot]').forEach(el=>el.setAttribute('aria-pressed',el===target));
    img.src=d.shot;animateIn(img);
  }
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
