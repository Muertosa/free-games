// Check a shared publication marker. Fetch the page itself only when its listing changed.
(()=>{
'use strict';
const marker=document.querySelector('meta[name="zd-publication"]');
if(!marker||!window.ZD?.applyPublication)return;
const page=marker.dataset.page;
const revisions=new URL('catalog-revisions.json',document.currentScript.src);
const interval=60000;
let lastCheck=Date.now(),pending,timer;
async function sync(){
  const options={credentials:'omit',signal:AbortSignal.timeout(15000)};
  const response=await fetch(revisions,options);
  if(!response.ok)throw Error('Publication marker unavailable');
  const revision=(await response.json())[page];
  if(!/^[a-f0-9]{20}$/.test(revision))throw Error('Invalid publication marker');
  if(revision===marker.content)return;
  const next=await fetch(location.pathname,{...options,cache:'no-cache'});
  if(!next.ok)throw Error('Publication unavailable');
  const doc=new DOMParser().parseFromString(await next.text(),'text/html');
  const nextMarker=doc.querySelector('meta[name="zd-publication"]');
  if(nextMarker?.content!==revision||nextMarker.dataset.page!==page)throw Error('Publication still propagating');
  const payload=doc.getElementById('zd-data').textContent;
  const data=JSON.parse(payload);
  const moderation=JSON.parse(doc.getElementById('zd-visibility').textContent);
  if(!Array.isArray(data.games)||!Array.isArray(data.upcoming)||!Array.isArray(moderation.rules))throw Error('Invalid publication');
  const selectors=page==='/'?['#today','#calendar']:['main.zd-main'];
  const parts=selectors.map(selector=>{
    const current=document.querySelector(selector),fresh=doc.querySelector(selector);
    if(!current||!fresh||fresh.querySelector('script'))throw Error('Missing publication section');
    return [current,fresh];
  });
  for(const [current,fresh] of parts){
    window.ZD.releaseGrid(current);
    current.replaceChildren(...fresh.childNodes);
  }
  document.getElementById('zd-data').textContent=payload;
  window.ZD.applyPublication(data,parts.map(([current])=>current),moderation);
  marker.content=revision;
}
function schedule(){
  clearTimeout(timer);
  if(!document.hidden)timer=setTimeout(()=>check(true),Math.max(0,lastCheck+interval-Date.now()));
}
function check(force=false){
  if(pending)return pending;
  if(document.hidden)return;
  if(!force&&Date.now()-lastCheck<interval){schedule();return}
  clearTimeout(timer);
  lastCheck=Date.now();
  pending=sync().then(()=>true,()=>false).then(ok=>{
    window.dispatchEvent(new CustomEvent('zd-catalog-checked',{detail:ok}));
    return ok;
  }).finally(()=>{pending=null;schedule()});
  return pending;
}
window.ZD.checkPublication=check;
schedule();
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(timer);else check()});
window.addEventListener('pageshow',()=>check());
window.addEventListener('online',()=>check(true));
})();
