// A single picker serves the live catalog, static lists, daily feature and game pages.
(()=>{
'use strict';
const script=document.currentScript;
const countries=script.dataset.countries.split(' ');
const first=countries.slice(0,5);
const names=new Intl.DisplayNames('ru',{type:'region'});
const label=cc=>({BY:'Беларусь',KG:'Кыргызстан',MD:'Молдова'})[cc]||names.of(cc);
const snapshots=JSON.parse(document.getElementById('zd-data').textContent);
const games=new Map([...snapshots.games,...(snapshots.media||[])].map(g=>[g.slug,g]));
const choiceKey='zd_region_v1';
const status={yes:'Есть раздача',no:'Недоступно',unknown:'Нет данных'};
const symbol={yes:'✓',no:'−',unknown:''};
let preferred='',dialog,source;
try{preferred=localStorage.getItem(choiceKey)||''}catch{}
if(!countries.includes(preferred))preferred='';
function fresh(g){
  const now=Date.now(),r=g?.regions;
  const end=Date.parse(g?.end||(g?.day?g.day+'T21:00Z':''));
  if(g?.expired||end<=now||!r||!Number.isFinite(r.checked)||r.checked>now+300000||now-r.checked>=86400000)return null;
  return r;
}
function state(data,cc){
  return data?.no.includes(cc)?'no':data?.yes.includes(cc)?'yes':'unknown';
}
function flag(cc){
  const file=first.includes(cc)?'flags':'flags-more';
  const icon=new URL('art/'+file+'.svg#country-'+cc,script.src);
  return '<svg class="region-flag" aria-hidden="true" viewBox="0 0 640 480"><use href="'+icon.href+'"/></svg>';
}
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function info(slot){
  return games.get(slot.dataset.zdRegions)||{title:slot.closest('.gc')?.querySelector('.gc-title')?.textContent||'Раздача'};
}
function render(slot){
  const game=info(slot),data=fresh(game);
  const known=countries.filter(cc=>state(data,cc)!=='unknown'&&cc!==preferred);
  const order=preferred?[preferred]:known.slice(0,5);
  const note=preferred?(state(data,preferred)==='unknown'?'Нет данных по стране':status[state(data,preferred)]):data?.yes.length?'Где забрать':
    data?.no.length?'Ограничения':game.keys?'Условия ключа':data?.kind?'Страны не указаны':'Нет данных по странам';
  const full=order.map(cc=>label(cc)+' — '+status[state(data,cc)]);
  const button=slot.firstElementChild||document.createElement('button');
  button.type='button';
  button.className='region-bar'+(data?'':' is-neutral')+(preferred?' has-choice':'');
  button.setAttribute('aria-haspopup','dialog');
  button.setAttribute('aria-label','Страны раздачи '+game.title+'. '+(full.join('. ')||note)+'. Открыть все страны');
  const flags=order.map((cc,i)=>{
    const s=state(data,cc);
    return '<span class="region-item '+s+'" title="'+escape(full[i])+'">'+flag(cc)+(symbol[s]?'<i>'+symbol[s]+'</i>':'')+'</span>';
  });
  const text='<span class="region-label">'+note+'</span>';
  const lead=preferred?flags.shift()+text:text;
  const others=flags.length?'<span class="region-flags">'+flags.join('')+'</span>':'';
  button.innerHTML=lead+others+
    '<svg class="region-open" aria-hidden="true" viewBox="0 0 20 20"><path d="m7 4 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  if(!others)button.lastElementChild.style.marginLeft='auto';
  if(!button.parentElement)slot.append(button);
  slot.dataset.fresh=data?'1':'0';
}
function mount(root=document){root.querySelectorAll('[data-zd-regions]').forEach(render)}
function createPicker(){
  const el=document.createElement('dialog');
  el.className='region-dialog';
  el.setAttribute('aria-labelledby','region-heading');
  el.setAttribute('aria-describedby','region-note');
  el.innerHTML='<header><div><p id="region-game"></p><h2 id="region-heading">Доступность по странам</h2></div>'+
    '<button type="button" class="region-close" aria-label="Закрыть" autofocus><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4 4 12 12M16 4 4 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></header>'+
    '<p id="region-note"></p><input type="search" aria-label="Поиск страны" placeholder="Найти страну" autocomplete="off">'+
    '<p class="region-hint">Выбери страну аккаунта. На карточках будет показана доступность только для неё.</p>'+
    '<div class="region-list"></div><footer><button type="button" class="region-reset">Сбросить выбор</button>'+
    '<a target="_blank" rel="noopener noreferrer">Проверить в магазине ↗</a></footer>';
  document.body.append(el);
  const input=el.querySelector('input');
  input.addEventListener('input',()=>fill(input.value));
  el.addEventListener('click',event=>{
    const pick=event.target.closest('[data-country]');
    if(pick||event.target.closest('.region-reset')){
      preferred=pick?.dataset.country||'';
      try{if(preferred)localStorage.setItem(choiceKey,preferred);else localStorage.removeItem(choiceKey)}catch{}
      el.close();
      window.dispatchEvent(new CustomEvent('zd-region-changed',{detail:preferred}));
      mount();
    }else if(event.target.closest('.region-close'))el.close();
    else if(event.target===el){
      const b=el.getBoundingClientRect();
      if(event.clientX<b.left||event.clientX>b.right||event.clientY<b.top||event.clientY>b.bottom)el.close();
    }
  });
  el.addEventListener('close',()=>{
    if(!source?.isConnected&&source?.dataset.zdRegions){
      const slot=[...document.querySelectorAll('[data-zd-regions]')].find(x=>x.dataset.zdRegions===source.dataset.zdRegions&&x.offsetWidth);
      slot?.firstElementChild?.focus({preventScroll:true});
    }
    source=null;
  });
  return el;
}
function fill(filter=''){
  const game=info(source),data=fresh(game);
  const q=filter.toLocaleLowerCase('ru').trim();
  const matches=cc=>(label(cc)+' '+cc+(cc==='US'?' США Америка':cc==='GB'?' Англия Великобритания':cc==='BY'?' Белоруссия РБ':cc==='RU'?' РФ':cc==='KG'?' Киргизия':cc==='KZ'?' РК':'')).toLocaleLowerCase('ru').includes(q);
  const section=(heading,list)=>{
    const rows=list.filter(matches).map(cc=>{
      const code=state(data,cc);
      return '<button type="button" data-country="'+cc+'" aria-pressed="'+(cc===preferred)+'">'+flag(cc)+
        '<span>'+escape(label(cc))+'</span><span class="region-state '+code+'">'+
        (symbol[code]?'<i aria-hidden="true">'+symbol[code]+'</i>':'')+status[code]+'</span></button>';
    }).join('');
    return rows?'<h3>'+heading+'</h3>'+rows:'';
  };
  const list=dialog.querySelector('.region-list');
  const rest=countries.filter(cc=>cc!==preferred);
  const confirmed=rest.filter(cc=>state(data,cc)!=='unknown');
  const unknown=rest.filter(cc=>state(data,cc)==='unknown');
  list.innerHTML=((preferred?section('Твоя страна',[preferred]):'')+
    section('Есть раздача',confirmed.filter(cc=>state(data,cc)==='yes'))+
    section('Недоступно',confirmed.filter(cc=>state(data,cc)==='no'))+
    section('Нет данных о доступности',unknown))||'<p>Страны нет в списке. Проверь условия в магазине.</p>';
  list.scrollTop=0;
}
function syncDialog(){
  const game=info(source),data=fresh(game);
  dialog.dataset.fresh=data?'1':'0';
  dialog.querySelector('#region-game').textContent=game.title;
  const details={
    library:'На IndieGala есть кнопка «Добавить в библиотеку». Для получения игры войди в аккаунт IndieGala.',
    sale:'STOVE показывает скидку 100%. Проверь итоговую цену в корзине своего аккаунта.',
    claim:'На itch.io доступна кнопка «Download or claim». Войди в аккаунт, чтобы добавить игру в библиотеку.',
    download:'На itch.io игру можно скачать бесплатно через «Download Now». Добавление в библиотеку не подтверждено.',
    key:'Ключ выдаёт '+(game.claim?.provider||'организатор акции')+'. Регион активации проверяется отдельно в '+game.store+'.'
  };
  const time=data?new Date(data.checked).toLocaleString('ru-RU',{timeZone:'Europe/Minsk',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})+' МСК':'';
  let note=details[data?.kind]||'';
  if(game.keys&&!note)note='Условия получения ключа и страны активации могут различаться. Проверь оба условия у организатора.';
  if(data?.yes.length||data?.no.length){
    const provider=game.store==='Epic Games'?'Epic Games и EGData':game.store;
    note+=(note?' ':'')+'По данным '+provider+' на '+time+'.';
    if(data.yes.length+data.no.length<countries.length)note+=' Для остальных стран акцию подтвердить не удалось.';
  }else if(data?.kind){
    note+=' На странице не найден список стран. Проверено '+time+'.';
  }else if(!note){
    note='Не удалось подтвердить условия по странам. Открой предложение в магазине под своим аккаунтом.';
  }
  dialog.querySelector('#region-note').textContent=note;
  const go=dialog.querySelector('footer a');
  const url=game.url||source.closest('.gc')?.querySelector('.gc-actions a')?.href;
  go.hidden=!/^https:\/\//i.test(url||'');
  go.textContent=game.claim?'Забрать':'Проверить в магазине ↗';
  if(!go.hidden)go.href=url;else go.removeAttribute('href');
  dialog.querySelector('.region-reset').hidden=!preferred;
  fill(dialog.querySelector('input').value);
}
function open(slot){
  source=slot;
  if(!dialog)dialog=createPicker();
  dialog.querySelector('input').value='';
  syncDialog();dialog.showModal();
}
document.addEventListener('click',event=>{
  const slot=event.target.closest('.region-bar')?.closest('[data-zd-regions]');
  if(slot)open(slot);
});
window.addEventListener('storage',event=>{
  if(event.key!==choiceKey&&event.key!==null)return;
  preferred=countries.includes(event.newValue)?event.newValue:'';
  window.dispatchEvent(new CustomEvent('zd-region-changed',{detail:preferred}));
  mount();
  if(dialog?.open)syncDialog();
});
function expire(){
  for(const slot of document.querySelectorAll('[data-zd-regions][data-fresh="1"]')){
    if(!fresh(info(slot)))render(slot);
  }
  if(dialog?.open&&dialog.dataset.fresh==='1'&&!fresh(info(source)))syncDialog();
}
setInterval(()=>{if(!document.hidden)expire()},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)expire()});
window.ZDRegions=mount;
mount.update=snapshot=>{
  games.clear();
  for(const game of [...snapshot.games,...(snapshot.media||[])])games.set(game.slug,game);
  if(dialog?.open)syncDialog();
};
mount();
})();
