// Opt-in browser notifications for published giveaways. No push subscription
// or visitor address is stored on a server. The site must remain open.
(()=>{
'use strict';
if(!window.isSecureContext||!('Notification' in window)||!navigator.serviceWorker||
   !('ServiceWorkerRegistration' in window)||!ServiceWorkerRegistration.prototype.showNotification)return;
const base=new URL('./',document.currentScript.src);
const panel=document.getElementById('game-alerts'),button=document.getElementById('toggle-alerts');
const note=document.getElementById('alert-note');
const key='zd_game_alerts_v1';
let busy=false,polling=false,interval,registration,lastCheck=0;
function read(){
  try{
    const saved=JSON.parse(localStorage.getItem(key));
    return Array.isArray(saved?.seen)?saved:null;
  }catch{return null}
}
function save(data){
  if(data)localStorage.setItem(key,JSON.stringify(data));
  else localStorage.removeItem(key);
}
function update(message){
  const granted=Notification.permission==='granted',enabled=granted&&!!read();
  if(button){
    panel.hidden=false;
    button.disabled=busy||Notification.permission==='denied';
    button.textContent=Notification.permission==='denied'?'Заблокировано':enabled?'Отключить':'Включить';
    note.textContent=message||(Notification.permission==='denied'?'Разреши уведомления в настройках сайта в браузере.':
      'Проверяем новые игры каждые 10 минут, пока открыта вкладка Zero Drop.');
  }
  if(!enabled){clearInterval(interval);interval=null}
  else if(!interval)interval=setInterval(check,600000);
}
async function worker(){
  if(!registration){
    await navigator.serviceWorker.register(new URL('giveaways-sw.js',base),{scope:base.pathname});
    registration=await navigator.serviceWorker.ready;
  }
  return registration;
}
async function catalog(){
  const response=await fetch(new URL('catalog.json',base),{cache:'no-cache',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('Catalog unavailable');
  const {games,moderation}=await response.json();
  const hidden=await window.ZDModeration?.current(moderation);
  if(!Array.isArray(games)||!games.length)throw Error('Incomplete catalog');
  return games.filter(g=>!hidden?.(g)&&!g.expired&&/^[a-z0-9-]+$/.test(g.slug)&&(!g.end||Date.parse(g.end)>Date.now())&&
    (g.end||!g.day||Date.parse(g.day+'T21:00Z')>Date.now()));
}
// A new campaign for the same game is distinct. Changes to scores, media,
// time corrections and the order of the catalog never trigger a notification.
const offer=g=>g.slug+'|'+(g.published||g.day||'');
async function poll(){
  const before=read();
  if(!before||Notification.permission!=='granted')return update();
  const games=await catalog();
  const current=read();
  if(!current||current.since!==before.since)return;
  lastCheck=Date.now();
  const seen=new Set(current.seen),fresh=games.filter(g=>!seen.has(offer(g)));
  if(!fresh.length)return;
  const reg=await worker();
  if(read()?.since!==current.since||Notification.permission!=='granted')return;
  const one=fresh.length===1;
  await reg.showNotification(one?'Zero Drop · Новая раздача':'Zero Drop · Новых раздач — '+fresh.length,{
    body:fresh.slice(0,3).map(g=>g.title+' · '+g.store).join('\n'),
    tag:'zd-'+offer(fresh[0]),icon:new URL('web-app-manifest-192x192.png',base).href,
    data:{slug:one?fresh[0].slug:''},silent:true
  });
  if(read()?.since!==current.since)return;
  save({...current,seen:[...fresh.map(offer),...seen].slice(0,Math.max(games.length,500))});
}
async function check(){
  if(busy||polling||!read())return;
  polling=true;
  try{
    if(navigator.locks)await navigator.locks.request(key,{ifAvailable:true},lock=>lock&&poll());
    else await poll();
  }catch{/* Retry on the next scheduled check without losing the last snapshot. */}
  finally{polling=false;if(!busy)update()}
}
button?.addEventListener('click',async()=>{
  if(busy)return;
  busy=true;
  button.disabled=true;
  let message;
  try{
    if(read()&&Notification.permission==='granted'){
      save(null);
      message='Уведомления выключены.';
    }else{
      const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
      if(permission!=='granted')return;
      const [games]=await Promise.all([catalog(),worker()]);
      lastCheck=Date.now();
      save({since:lastCheck,seen:games.map(offer)});
      message='Уведомления включены. Оставь вкладку Zero Drop открытой.';
    }
  }catch{message='Не удалось изменить настройки уведомлений. Попробуй ещё раз.'}
  finally{busy=false;update(message)}
});
window.addEventListener('storage',e=>{if(e.key===key||e.key===null)update()});
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden){update();if(Date.now()-lastCheck>=600000)check()}
});
update();
if(read())check();
})();
