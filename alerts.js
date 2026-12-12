// Background delivery is opt-in. Keep the old tab-only opt-in until the user switches.
(()=>{
'use strict';
const base=new URL('./',document.currentScript.src);
const panel=document.getElementById('game-alerts'),button=document.getElementById('toggle-alerts');
const note=document.getElementById('alert-note');
const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
if(ios&&!navigator.standalone&&!matchMedia('(display-mode: standalone)').matches){
  if(panel){panel.hidden=false;button.hidden=true;note.textContent='На iPhone и iPad открой сайт в Safari, выбери «Поделиться» → «На экран Домой». Затем открой Zero Drop с экрана «Домой» и включи уведомления.'}
  return;
}
if(!window.isSecureContext||!('Notification' in window)||!navigator.serviceWorker||
   !('ServiceWorkerRegistration' in window)||!ServiceWorkerRegistration.prototype.showNotification)return;
const supported='PushManager' in window&&location.origin==='https://zerodrop.download';
const applicationServerKey=Uint8Array.from(atob('BAB7ESW5OpvBIcBFX1n6T6mxoznOfOUMbL7HrqzVp0qdkrBJWNokV-SzjdeIRPFD6fjA6DcB6iLUyx2FTUjAYjU='.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
let subscription=null;
const upgrade=button?.cloneNode();
if(upgrade){
  upgrade.id='enable-background';upgrade.textContent='Включить в фоне';upgrade.hidden=true;
  upgrade.className='zd-push-upgrade';button.before(upgrade);
}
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
  const granted=Notification.permission==='granted',enabled=granted&&!!read()&&!subscription;
  if(button){
    panel.hidden=false;
    const denied=Notification.permission==='denied';
    button.disabled=busy||denied&&!subscription;
    button.textContent=subscription||enabled?'Отключить':denied?'Заблокировано':'Включить';
    upgrade.hidden=!supported||!enabled;
    upgrade.disabled=busy;
    note.textContent=message||(denied?'Разреши уведомления в настройках сайта в браузере.':
      subscription?'Уведомления включены. Вкладку можно закрыть.':
      enabled?'Пока уведомления приходят только при открытой вкладке.':
      supported?'Получай уведомления даже при закрытой вкладке. После включения придёт тестовое сообщение.':
      'В этом браузере уведомления работают только при открытой вкладке.');
  }
  if(!enabled){clearInterval(interval);interval=null}
  else if(!interval)interval=setInterval(check,600000);
}
async function worker(){
  if(!registration){
    await navigator.serviceWorker.register(new URL('giveaways-sw.js?v=push2',base),{scope:base.pathname,updateViaCache:'none'});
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
async function send(action,sub){
  const r=await fetch('/api/library/sync',{method:'POST',credentials:'omit',
    headers:{'Content-Type':'application/json','X-ZD-Action':'push'},
    body:JSON.stringify({action,subscription:sub}),redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error('Push unavailable');
}
async function toggle(background){
  if(busy)return;
  busy=true;update();
  let message;
  try{
    if(subscription){
      await send('remove',subscription);
      await subscription.unsubscribe();
      subscription=null;save(null);message='Уведомления выключены.';
    }else if(!background&&read()&&Notification.permission==='granted'){
      save(null);message='Уведомления выключены.';
    }else{
      const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
      if(permission!=='granted')return;
      if(supported){
        const reg=await worker();
        const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
        try{await send('subscribe',sub)}
        catch(e){await sub.unsubscribe();throw e}
        subscription=sub;
        try{save(null)}catch{}
        message='Включено. Вкладку можно закрыть. Скоро придёт тестовое уведомление.';
      }else{
        const [games]=await Promise.all([catalog(),worker()]);
        lastCheck=Date.now();save({since:lastCheck,seen:games.map(offer)});
      }
    }
  }catch{message='Не удалось изменить настройки уведомлений. Попробуй ещё раз.'}
  finally{busy=false;update(message)}
}
button?.addEventListener('click',()=>toggle(false));
upgrade?.addEventListener('click',()=>toggle(true));
async function restore(){
  if(!button||!supported||busy)return;
  busy=true;
  try{
    const reg=await navigator.serviceWorker.getRegistration(base.href);
    subscription=reg?await reg.pushManager.getSubscription():null;
  }catch{}finally{busy=false;update()}
}
window.addEventListener('storage',e=>{if(e.key===key||e.key===null)update()});
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden){restore();if(Date.now()-lastCheck>=600000)check()}
});
update();restore();
if(read())check();
})();
