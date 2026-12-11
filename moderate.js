// The public site gets read-only rules. Only the authenticated parent owns the session.
(()=>{
'use strict';
const {origin,idsOf,titleOf,testFor,validate}=window.ZDVisibility;
const snapshot=JSON.parse(document.getElementById('zd-data').textContent);
let state=validate(JSON.parse(document.getElementById('zd-visibility').textContent));
let blocked=testFor(state.rules),owner=false,busy=false,lastPoll=0,request;
let atBuild=state,omittedAtBuild=blocked;
const frame=window!==parent;
const cards=new Map();
const visible=g=>!blocked(g);
const staticItems=[];
const css=document.createElement('style');
css.textContent=`
[data-zd-omit]{display:none!important}
.zd-highlights:has(.feature[data-zd-omit]){grid-template-columns:1fr}
.zd-admin-hide{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;align-self:flex-start;
  padding:0 16px;background:#352635;color:#ffcfbd;font:600 .925rem/1.2 Golos,Arial,sans-serif;border:0;border-radius:14px;cursor:pointer;white-space:nowrap}
.zd-admin-hide:hover{background:#4b3040}.zd-admin-hide:disabled{opacity:.58;cursor:wait}
.zd-admin-hide svg{width:19px;height:19px;flex:none}
.gc-body>.zd-admin-hide{margin:0 0 8px}
.zd-card-tools>.zd-admin-hide{margin-left:auto}
.zd-tile .zd-admin-hide{margin:0 16px 16px}
.zd-tile .zd-admin-hide{position:relative;z-index:3}
.feature-actions{flex-wrap:wrap}
.zd-event:has(.zd-admin-hide){grid-template-columns:auto auto 1fr auto}
@media(max-width:720px){.zd-event .zd-admin-hide{grid-column:1/-1;justify-self:start}.zd-event:has(.zd-admin-hide){grid-template-columns:auto auto 1fr}}
`;
document.head.append(css);
function register(el,game,slot){
  if(!el||!game?.title||game.mystery)return;
  staticItems.push({el,game,slot});
}
function registerListings(snapshot){
  const games=[...snapshot.games,...(snapshot.media||[])];
  const bySlug=new Map(games.map(g=>[g.slug,g]));
  for(const el of document.querySelectorAll('.feature,.zd-tile,.zd-ending,.zd-event,[data-zd-title],.zd-more li')){
    const title=el.dataset.zdTitle||el.querySelector('h3 a,strong,.zd-game-link')?.textContent;
    const slug=el.dataset.gallery||el.querySelector('[data-gallery]')?.dataset.gallery;
    const game=bySlug.get(slug)||games.find(g=>g.title===title)||snapshot.upcoming?.find(g=>g.title===title)||{title};
    const slot=el.matches('.feature')?el.querySelector('.feature-actions'):el.matches('.zd-tile,.zd-event')?el:null;
    register(el,game,slot);
  }
}
registerListings(snapshot);
const detail=document.querySelector('.zd-main .zd-detail');
let notice;
if(detail&&snapshot.games[0]){
  const main=detail.closest('main');
  register(main,snapshot.games[0],detail.querySelector('.zd-terms')?.parentElement||detail);
  notice=document.createElement('main');notice.hidden=true;notice.className='frame zd-main';
  notice.innerHTML='<h1>Раздача недоступна</h1><a class="zd-back" href="/free-games/#games">К списку игр</a>';
  main.after(notice);
}
function button(slot,game){
  if(!slot||!owner||!game?.title||game.mystery)return;
  let b=slot.querySelector(':scope > .zd-admin-hide');
  if(!b){
    b=document.createElement('button');b.type='button';b.className='zd-admin-hide';
    b.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 3 18 18M10 5.2Q17 4 22 12l-3 4M6 6.8Q3 9 2 12q7 11 15 5M9.8 9.8a3.1 3.1 0 0 0 4.4 4.4"/></svg>Скрыть';
    if(slot.matches('.gc-body'))slot.querySelector('.gc-head').after(b);
    else slot.append(b);
  }
  const title=titleOf(game.title);
  b.disabled=busy;b.setAttribute('aria-label','Скрыть для всех — '+title);
  b.title='Скрыть игру для всех посетителей';
  b.onclick=e=>{
    e.preventDefault();e.stopPropagation();
    if(busy||!owner||!e.isTrusted)return;
    const record=window.ZD?.match(game.id);
    parent.postMessage({type:'zd-hide',title:titleOf(record?.title||title),ids:idsOf({...game,ids:record?.ids||game.ids})},origin);
  };
}
function grid(container,list){
  if(!container)return;
  cards.set(container,list);
  if(owner)container.querySelectorAll('.games-grid > .gc').forEach((el,i)=>button(el.querySelector('.zd-card-tools')||el.querySelector('.gc-body'),list[i]));
}
function render(){
  for(const {el,game,slot} of staticItems){
    const omit=blocked(game);
    if(omit&&!el.hasAttribute('data-zd-omit'))window.ZD?.releaseGrid?.(el);
    el.toggleAttribute('data-zd-omit',omit);
    if(slot)button(slot,game);
  }
  if(notice)notice.hidden=!blocked(snapshot.games[0]);
  if(window.ZD?.refreshVisibility)window.ZD.refreshVisibility();
  for(const [container,list] of cards)grid(container,list);
}
function apply(next){
  validate(next);
  if(next.revision<=state.revision)return;
  state=next;blocked=testFor(state.rules);render();
  window.dispatchEvent(new Event('zd-visibility'));
  // A restore may precede the next Pages build. Bring the original offer back even if store APIs are offline.
  if(document.getElementById('fO')&&atBuild.rules.some(r=>!next.rules.some(n=>n.key===r.key))){
    fetch('/free-games/catalog.json',{cache:'no-cache',signal:AbortSignal.timeout(8000)})
      .then(r=>r.json()).then(({games})=>{
        const detail=games.filter(g=>!g.expired&&omittedAtBuild(g)&&visible(g));
        if(detail.length)window.dispatchEvent(new CustomEvent('zd-restored',{detail}));
      }).catch(()=>{});
  }
}
async function current(saved){
  if(saved)apply(saved);
  if(!request&&Date.now()-lastPoll>10000){
    lastPoll=Date.now();
    request=fetch(origin+'/rules',{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(6000)})
      .then(r=>{if(!r.ok)throw Error('Moderation unavailable');return r.json()})
      .then(apply).catch(()=>{}).finally(()=>{request=null});
  }
  await request;return blocked;
}
function update(snapshot,moderation){
  staticItems.length=0;
  registerListings(snapshot);
  atBuild=validate(moderation);
  omittedAtBuild=testFor(atBuild.rules);
  if(atBuild.revision>state.revision)apply(atBuild);else render();
}
window.ZDModeration={visible,grid,current,update};
if(frame){
  window.addEventListener('message',e=>{
    if(e.origin!==origin||e.source!==parent||e.data?.type!=='zd-owner')return;
    const next=validate(e.data);
    owner=true;busy=!!next.busy;
    if(next.revision>state.revision)apply(next);else render();
    document.querySelectorAll('.zd-admin-hide').forEach(b=>b.disabled=busy);
  });
  parent.postMessage({type:'zd-ready'},origin);
}
render();
current();
const check=()=>{if(!document.hidden)current()};
document.addEventListener('visibilitychange',check);
window.addEventListener('pageshow',check);
setInterval(check,60000);
})();
