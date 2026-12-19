// The catalog, store lists and game pages use one collection and one saved price.
window.ZDCollection=(()=>{
function safeWebURL(value){
  if(typeof value!=='string'||!/^https:\/\//i.test(value))return '';
  try{
    const url=new URL(value);
    return url.protocol==='https:'&&!url.username&&!url.password?url.href:'';
  }catch{return ''}
}
function savedGame(id,item){
  if(!/^(?:ep|gp|st|gog)-[a-zA-Z0-9_-]{1,100}$/.test(id)||!item||typeof item!=='object'||Array.isArray(item))return null;
  return {ts:Number(item.ts)||0,w:priceCents(item.w)/100,title:String(item.title||''),desc:String(item.desc||''),
    img:safeWebURL(item.img),url:safeWebURL(item.url)||'#',store:typeof item.store==='string'&&/^[a-z0-9_-]{1,32}$/.test(item.store)?item.store:'other'};
}
function guestList(){
  try{
    const value=JSON.parse(localStorage.getItem('gv_t')||'{}');
    if(value&&typeof value==='object'&&!Array.isArray(value))return value;
  }catch{}
  return {};
}
function save(taken,library,addedId){
  if(library?.save(addedId))return true;
  try{localStorage.setItem('gv_t',JSON.stringify(taken))}catch{return false}
  if(addedId)window.dispatchEvent(new CustomEvent('zd-game-added',{detail:addedId}));
  return true;
}
function priceCents(value){
  if(typeof value==='string')value=Number(value.trim().replace(',','.'));
  if(!Number.isFinite(value)||value<=0)return 0;
  var cents=Math.round(value*100);
  return Number.isSafeInteger(cents)?cents:0;
}
function mapSt(p){p=(p||'').toLowerCase();if(p.indexOf('epic')>=0)return'epic';if(p.indexOf('steam')>=0)return'steam';if(p.indexOf('gog')>=0)return'gog';if(p.indexOf('itch')>=0)return'itchio';if(p==='indiegala'||p==='stove')return p;return'other'}
function region(prices,priceCountry){
  if(!prices)return '';
  // Only USD reference prices enter the dollar savings total.
  var cis=!priceCountry||['BY','UZ','AM','AZ','KG','TJ','MD','TM','GE'].includes(priceCountry);
  return prices.CIS&&(cis||!prices.US)?'CIS':'US';
}
function toggle(taken,ids,game,library,notify){
  const before=ids.filter(id=>taken[id]).map(id=>[id,taken[id]]);
  if(!before.length&&!game)return;
  if(library?.deferMark(ids,game,!before.length))return;
  if(before.length){
    for(const [id] of before)delete taken[id];
  }else{
    taken[game.id]={ts:Date.now(),w:game.worth||0,title:game.title,desc:game.desc||'',
      img:game.img||'',url:game.url||'#',store:game.store||'other'};
  }
  if(!save(taken,library,before.length?null:game.id)){
    if(!before.length)delete taken[game.id];
    for(const [id,item] of before)taken[id]=item;
    notify('Не удалось сохранить отметку в браузере','err');
    return;
  }
  notify(before.length?'Убрано из забранных':'✓ Забрано!',before.length?'info':'ok');
}
function paint(isTaken){
  for(const button of document.querySelectorAll('button[data-zd-mark]')){
    const on=isTaken(button.dataset.zdMark);
    const label=(on?'Убрать из забранных':'Отметить как забранную')+' · '+button.dataset.gameTitle;
    button.title=label;
    button.setAttribute('aria-label',label);
    button.setAttribute('aria-pressed',String(on));
    button.firstElementChild.textContent=on?'Забрано':'Я забрал';
    button.hidden=false;
  }
}
return {safeWebURL,savedGame,guestList,save,toggle,priceCents,mapSt,region,paint};
})();

// Telegram returns only a status marker. The server verifies the session.
(()=>{
if(window!==top||location.origin!=='https://zerodrop.download')return;
const oidcReturn=/^#zd-oidc-(account|games)(?:-(retry|expired|missing))?$/.exec(location.hash);
const headerReturn=oidcReturn?.[1]==='account';
if(oidcReturn)history.replaceState(null,'',headerReturn?'/':'/#games');
// Keep the guest list separate. The signed-in account lives on the server.
window.ZDLibrary=function(model){
  const {get,replace,guest,valid,isTaken,notify}=model||{};
  const account=id=>document.getElementById('account-'+id);
  const trigger=account('trigger'),dialog=account('dialog');
  const accountTitle=account('title'),accountCopy=account('copy');
  let confirmation;
  const guestTitle=accountTitle?.textContent,guestCopy=accountCopy?.textContent;
  // Pages without collection controls can check sign-in with just a revision hint.
  const hintKey='zd.library.revision';
  function remember(tag,revision){
    try{
      if(tag)sessionStorage.setItem(hintKey,JSON.stringify({tag,revision}));
      else sessionStorage.removeItem(hintKey);
    }catch{}
  }
  function sessionRequest(){
    if(!model&&!tag){
      try{const hint=JSON.parse(sessionStorage.getItem(hintKey));if(hint&&typeof hint.tag==='string'&&Number.isSafeInteger(hint.revision))return {tag:hint.tag,revision:hint.revision}}catch{}
    }
    return {tag,revision};
  }
  const el=id=>document.getElementById('library-'+id);
  const box=el('box'),login=el('login'),logout=el('logout'),merge=el('merge'),retry=el('retry');
  const signedOut='Войди, чтобы видеть свои игры и сумму экономии на других устройствах.';
  let tag='',revision=-1,baseline={},pending={},busy=false,failed=false,lastCheck=0;
  // Track only explicit new marks, never a restored collection or a bulk import.
  const marked=new Map();
  // A tap before the session arrives must not write an account game to the guest list.
  const earlyMarks=new Map();
  function deferMark(ids,game,wanted){
    if(lastCheck)return false;
    earlyMarks.set(game?.id||ids[0],{ids,game,wanted});
    return true;
  }
  const dirty=()=>Object.keys(pending).length>0;
  const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('zd-library'):null;
  function additions(){
    const result={};
    if(!model||!tag)return result;
    for(const [id,item] of Object.entries(guest())){
      if(isTaken(id))continue;
      const game=valid(id,item);
      if(game)result[id]=game;
    }
    return result;
  }
  function show(message){
    const hasAdditions=!!tag&&Object.keys(additions()).length>0;
    if(trigger){
      trigger.disabled=false;
      trigger.toggleAttribute('data-signed',!!tag);
      const state=tag?'ON':lastCheck&&!failed?'OFF':'…';
      account('state').textContent=state;
      trigger.title=tag?'Аккаунт Telegram':state==='OFF'?'Войти через Telegram':'Аккаунт Telegram';
      trigger.setAttribute('aria-label',tag?'ON — вход через Telegram выполнен':state==='OFF'?'OFF — войти через Telegram':'Аккаунт Telegram');
      if(confirmation&&(confirmation.tag!==tag||dirty()||confirmation.revision!==revision))confirmation=null;
      const erase=confirmation?.scope==='erase';
      accountTitle.textContent=confirmation?(erase?'Удалить данные?':'Выйти везде?'):tag?'Telegram подключён':guestTitle;
      accountCopy.textContent=guestCopy;
      if(confirmation)accountCopy.textContent=erase?
        'Список игр и сумма экономии исчезнут из аккаунта Zero Drop. Ты выйдешь на всех устройствах. Отменить удаление нельзя. Гостевой список, Telegram и игры в магазинах останутся.':
        'Ты выйдешь из Zero Drop на всех устройствах, включая это. Игры и сумма экономии сохранятся.';
      else if(tag)accountCopy.textContent='Твои игры и сумма экономии доступны на всех устройствах, где ты вошёл через этот Telegram-аккаунт.';
      account('note').textContent=message||(hasAdditions&&!confirmation?'Есть игры, которые ты отметил до входа. Добавь их, чтобы учесть в общей сумме.':'');
      account('login').hidden=!!tag;
      account('login').disabled=busy;
      account('tools').hidden=!tag||!!confirmation;
      account('confirmation').hidden=!confirmation;
      account('confirm').textContent=erase?'Удалить навсегда':'Выйти везде';
      account('confirm').toggleAttribute('data-erase',erase);
      for(const id of ['all','erase','confirm','cancel'])account(id).disabled=busy||dirty();
      account('logout').hidden=!tag;
      account('logout').disabled=busy||dirty();
      account('merge').hidden=!hasAdditions||!!confirmation;
      account('merge').disabled=busy;
      account('retry').hidden=!failed||!!confirmation;
    }
    if(!box)return;
    el('title').textContent=tag?'Telegram подключён':'Игры на всех устройствах';
    el('note').textContent=message||(tag?(dirty()?'Сохраняем изменения…':'Список и сумма экономии синхронизированы.'):signedOut);
    login.hidden=!!tag;
    logout.hidden=!tag;
    login.disabled=busy;
    logout.disabled=busy||dirty();
    merge.hidden=!hasAdditions;
    merge.disabled=busy;
    retry.hidden=!failed;
  }
  async function api(action,body){
    const route=action==='invite'?'session':action;
    const response=await fetch('/api/library/'+route,{method:'POST',credentials:'same-origin',
      headers:{'Content-Type':'application/json','X-ZD-Action':'library'},body:JSON.stringify(action==='invite'?{tag:body.tag,invite:body.choice}:body),
      keepalive:action==='invite',signal:AbortSignal.timeout(14000),cache:'no-store',redirect:'error'});
    const data=await response.json();
    if(!response.ok&&!(response.status===409&&data.games))throw Object.assign(Error('Library'),{status:response.status});
    if(action==='invite'&&!Number.isSafeInteger(data.until))throw Error('Preference not saved');
    return {...data,conflict:response.status===409};
  }
  // A store click must leave the page visible in its original tab on return.
  const inviteKey='zd.channel.pause',retryKey='zd.channel.retry';
  const day=86400000;
  let offer,asking=false,invitation;
  function muted(){
    try{return Number(localStorage.getItem(inviteKey))>Date.now()}catch{return true}
  }
  function pause(until){
    try{
      const prior=Number(localStorage.getItem(inviteKey))||0;
      if(until>prior)localStorage.setItem(inviteKey,String(until));
    }catch{}
  }
  async function sendChoice(choice,owner){
    if(!owner)return;
    const pending=JSON.stringify({choice,owner});
    try{sessionStorage.setItem(retryKey,pending)}catch{}
    try{
      const result=await api('invite',{tag:owner,choice});
      pause(result.until);
      if(sessionStorage.getItem(retryKey)===pending)sessionStorage.removeItem(retryKey);
    }catch{} // Local dismissal survives network failure. Retry in this session.
  }
  function retryChoice(){
    try{
      const task=JSON.parse(sessionStorage.getItem(retryKey));
      if(task?.owner===tag&&tag)sendChoice(task.choice,tag);
    }catch{}
  }
  window.addEventListener('online',retryChoice);
  function promptChannel(price,owner){
    const dialog=document.createElement('dialog');
    invitation=dialog;
    dialog.className='zd-invite';
    dialog.setAttribute('aria-labelledby','zd-invite-title');
    dialog.setAttribute('aria-describedby','zd-invite-copy');
    dialog.innerHTML=`<div class="zd-invite-art"><button type="button" aria-label="Закрыть на 30 дней" data-answer="later">×</button></div>
      <div class="zd-invite-content">
        <h2 id="zd-invite-title">Не пропусти следующую раздачу</h2>
        <p id="zd-invite-copy">В Telegram рассказываем, какие игры можно забрать бесплатно и когда закончится раздача.</p>
        <a data-channel-link href="https://t.me/+eai5H1pXvK44YmJi" target="_blank" rel="noopener noreferrer" data-answer="visit">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21"><path fill="currentColor" d="M21.9 3.4 18.6 20c-.25 1.17-.92 1.46-1.86.91l-5.01-3.69-2.42 2.33c-.27.26-.49.48-1 .48l.36-5.1L18 6.5c.4-.36-.08-.56-.62-.2L5.85 13.56.9 12c-1.08-.34-1.1-1.08.23-1.6L20.45 3c.9-.33 1.68.23 1.45.4Z"/></svg>Подписаться в Telegram</a>
        <button type="button" data-answer="never" aria-describedby="zd-invite-hint">Я уже подписан</button>
        <small id="zd-invite-hint">Больше не показывать это предложение</small>
        <button type="button" data-answer="later">Может быть позже</button>
      </div>`;
    if(Number.isFinite(price)&&price>0){
      const amount=document.createElement('span');
      amount.textContent='$'+price.toFixed(2).replace('.',',');
      dialog.querySelector('h2').replaceChildren('Сегодня можно сэкономить ',amount);
    }
    function finish(answer){
      if(!dialog.open)return;
      if(answer!=='later'){
        pause(answer==='never'?Number.MAX_SAFE_INTEGER:Date.now()+90*day);
        sendChoice(answer,owner);
      }
      window.dispatchEvent(new CustomEvent('zd-invite',{detail:answer==='visit'?'visit':'dismiss'}));
      dialog.close();
    }
    dialog.addEventListener('cancel',e=>{e.preventDefault();finish('later')});
    dialog.addEventListener('click',e=>{
      const answer=e.target.closest('[data-answer]')?.dataset.answer;
      if(answer)finish(answer);
      else if(e.target===dialog)finish('later');
    });
    dialog.addEventListener('close',()=>{dialog.remove();invitation=null},{once:true});
    document.body.append(dialog);
    dialog.showModal();
    window.dispatchEvent(new CustomEvent('zd-invite',{detail:'view'}));
  }
  function readyForOffer(){
    return !document.hidden&&document.hasFocus()&&!document.querySelector('dialog[open]')&&!document.fullscreenElement;
  }
  async function returned(){
    if(!offer?.left||!readyForOffer()||asking)return;
    const current=offer;
    offer=null;
    if(muted()||failed||(busy&&!tag)||Date.now()-current.time>2*60*60*1000)return;
    asking=true;
    try{
      const owner=tag;
      if(owner){
        const result=await api('invite',{tag:owner,choice:'offer'});
        if(!result.show){pause(result.until);return}
      }
      if(owner!==tag||!readyForOffer()||muted())return;
      pause(Date.now()+30*day);
      promptChannel(current.price,owner);
    }catch{}finally{asking=false}
  }
  document.addEventListener('click',e=>{
    if(!e.isTrusted||e.defaultPrevented||muted()||asking)return;
    const link=e.target.closest('.zd-btn.grab, .hero-cta, #fO .gc-link:not(.dis)');
    if(!link||link.protocol!=='https:'||link.origin===location.origin||link.target!=='_blank')return;
    const area=link.closest('.gc,.feature,.zd-detail');
    const slug=area?.dataset.gallery||area?.querySelector('[data-gallery]')?.dataset.gallery;
    const game=window.ZD?.catalog?.find(g=>slug?g.slug===slug:g.url===link.href);
    if(game?.expired)return;
    offer={price:game?.worth,time:Date.now(),left:false};
  });
  function left(){
    if(!offer||offer.left)return;
    if(Date.now()-offer.time<5000)offer.left=true;
    else offer=null;
  }
  window.addEventListener('blur',left);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)left();
    else setTimeout(returned,350);
  });
  window.addEventListener('focus',()=>setTimeout(returned,350));
  window.addEventListener('storage',e=>{
    if(e.key===inviteKey&&muted()){offer=null;invitation?.close()}
  });
  function local(){
    marked.clear();tag='';revision=-1;pending={};baseline={};
    remember(tag,revision);
    if(model)replace(guest());
  }
  function apply(data){
    if(!data.signedIn){if(tag)local();else remember('',-1);return}
    if(data.tag!==tag){marked.clear();pending={};tag=data.tag}
    revision=data.revision;
    remember(tag,revision);
    retryChoice();
    if(!data.games||!model)return;
    baseline={};
    for(const [id,g] of Object.entries(data.games)){
      const item=valid(id,g);
      if(item)baseline[id]=item;
    }
    const next={...baseline};
    for(const [id,g] of Object.entries(pending)){
      if(g===null)delete next[id];else next[id]=g;
    }
    replace(next);
  }
  async function run(action='session'){
    if(busy)return;
    busy=true;failed=false;
    if(action==='session'&&dirty())action='sync';
    show(action==='logout'?'Завершаем сеанс…':undefined);
    let message,again=false;
    try{
      if(action==='sync'){
        const batch={...pending};
        const data=await api('sync',{tag,revision,changes:batch});
        if(!data.conflict){
          for(const [id,g] of Object.entries(batch)){
            if(g!==pending[id])continue;
            if(g && marked.get(id)===g && data.signedIn && data.tag===tag && data.games?.[id]){
              window.dispatchEvent(new CustomEvent('zd-game-added',{detail:id}));
            }
            marked.delete(id);
            delete pending[id];
          }
          channel?.postMessage('updated');
        }
        apply(data);
      }else if(action==='logout'){
        await api('logout',{tag});
        local();channel?.postMessage('changed');
      }else{
        apply(await api('session',sessionRequest()));
      }
      lastCheck=Date.now();
      again=dirty();
    }catch(error){
      lastCheck=Date.now();
      if(error.status===401||error.status===409){
        local();message='Сеанс изменился. Проверяем вход…';again=true;
      }else{
        failed=true;
        message=error.status===413?'Список слишком большой. Сократи список и попробуй снова.':
          dirty()?'Изменения не отправлены. Оставь вкладку открытой и повтори попытку.':
          'Нет связи с сервером. '+(tag?'Показываем последнюю загруженную версию.':'Доступен список из этого браузера.');
        if(dirty())notify('Не удалось синхронизировать игры','err');
      }
    }finally{
      busy=false;show(message);
      if(again)setTimeout(()=>run(),80);
      if(earlyMarks.size&&lastCheck){
        const list=get();
        for(const {ids,game,wanted} of earlyMarks.values()){
          if(ids.some(id=>!!list[id])!==wanted)window.ZDCollection.toggle(list,ids,game,{save,deferMark},notify);
        }
        earlyMarks.clear();
        replace(list);
      }
    }
  }
  async function manage(scope){
    if(!tag||busy||dirty())return;
    failed=false;
    const target=confirmation;
    if(!target||target.scope!==scope||target.tag!==tag||target.revision!==revision)return;
    busy=true;
    let message;
    show('Сохраняем изменения…');
    try{
      const data=await api('logout',{...target,confirm:scope==='erase'?'delete-collection':undefined});
      if(data.scope!==scope||data.signedIn!==false)throw Error();
      local();channel?.postMessage('changed');
      message=scope==='erase'?'Данные аккаунта удалены. Сейчас виден гостевой список.':'Ты вышел на всех устройствах. Игры сохранены.';
    }catch(error){
      message=error.status===409||error.status===401?'Список или сеанс изменился. Проверь аккаунт и повтори действие.':
        'Не удалось подтвердить результат. Проверь подключение и повтори проверку.';
      failed=true;
    }finally{
      confirmation=null;busy=false;show(message);
      if(dialog.open)account(tag?'retry':'login').focus();
      if(dirty())run();
    }
  }
  function save(addedId){
    if(!tag)return false;
    const current=get();
    for(const id of new Set([...Object.keys(baseline),...Object.keys(current),...Object.keys(pending)])){
      const game=current[id];
      if(!game)marked.delete(id);
      else if(id===addedId)marked.set(id,game);
      // Keep a new edit even if it undoes a change still in flight.
      if(Object.hasOwn(pending,id)){
        if(pending[id]!== (game||null))pending[id]=game||null;
      }else if(game!==baseline[id])pending[id]=game||null;
    }
    show();
    if(dirty())run();
    return true;
  }
  async function start(header){
    if(busy||tag)return;
    busy=true;show();
    try{
      const response=await fetch('/api/library/oidc/begin',{method:'GET',credentials:'same-origin',cache:'no-store',
        redirect:'error',signal:AbortSignal.timeout(10000),
        headers:{'X-ZD-Action':'library','X-ZD-Section':header?'account':'games'}});
      if(!response.ok)throw Error('Login unavailable');
      const data=await response.json();
      const url=new URL(data.url);
      if(data.method!=='oidc'||url.origin!=='https://oauth.telegram.org'||url.pathname!=='/auth')throw Error('Invalid login URL');
      busy=false;show();location.assign(url.href);
    }catch{busy=false;show('Не удалось начать вход. Попробуй ещё раз.')}
  }
  function mergeGuest(){
    if(!model||!tag||busy)return;
    replace({...get(),...additions()});save();
  }
  if(trigger){
    trigger.onclick=()=>{dialog.showModal();if(tag&&Date.now()-lastCheck>5000)run()};
    account('close').onclick=()=>dialog.close();
    dialog.addEventListener('click',event=>{
      if(event.target!==dialog)return;
      const bounds=dialog.getBoundingClientRect();
      if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)dialog.close();
    });
    account('login').onclick=()=>start(true);
    for(const scope of ['all','erase'])account(scope).onclick=()=>{
      if(!tag||busy||dirty())return;
      confirmation={scope,tag,revision};
      show();account('cancel').focus();
    };
    account('cancel').onclick=()=>{
      if(!confirmation)return;
      const scope=confirmation.scope;
      confirmation=null;show();account(scope).focus();
    };
    account('confirm').onclick=()=>{if(confirmation)manage(confirmation.scope)};
    dialog.addEventListener('close',()=>{if(confirmation){confirmation=null;show()}});
    account('logout').onclick=()=>run('logout');
    account('retry').onclick=()=>run();
    account('merge').onclick=mergeGuest;
  }
  if(box){
    login.onclick=()=>start(false);
    logout.onclick=()=>run('logout');
    retry.onclick=()=>run();
    merge.onclick=mergeGuest;
  }
  const refresh=()=>{if(!document.hidden&&!busy)run()};
  if(channel)channel.onmessage=refresh;
  window.addEventListener('online',refresh);
  window.addEventListener('pageshow',e=>{
    if(!e.persisted)return;
    if(model&&!tag)replace(guest());
    refresh();
  });
  document.addEventListener('visibilitychange',()=>{if(tag||Date.now()-lastCheck>60000)refresh()});
  window.addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue=''}});
  if(box)setInterval(()=>{if(tag&&!box.hidden&&!failed&&Date.now()-lastCheck>25000)refresh()},30000);
  if(oidcReturn){
    // Session fetch can finish before the deferred consent handler is installed.
    const ready=document.readyState==='complete'?Promise.resolve():new Promise(resolve=>
      document.addEventListener('DOMContentLoaded',resolve,{once:true}));
    queueMicrotask(()=>{
      if(headerReturn&&dialog)dialog.showModal();
      else{
        document.querySelector('header [data-jump="taken"]')?.click();
        document.getElementById('games')?.scrollIntoView();
      }
      run().then(()=>{
        if(tag){
          if(!failed&&!oidcReturn[2]){
            ready.then(()=>window.dispatchEvent(new Event('zd-login-confirmed')));
          }
          channel?.postMessage('changed');return
        }
        if(failed)return;
        const reason=oidcReturn[2];
        show(reason==='expired'?'Прошло 10 минут. Начни вход через Telegram заново.':
          reason==='missing'?'Запрос истёк или открылся в другом браузере. Начни вход заново в этом браузере.':
          'Вход через Telegram не завершён. Попробуй ещё раз.');
      });
    });
  }else run();
  return {save,deferMark,active:()=>!!tag,visible(on){
    const opened=on&&box.hidden;
    box.hidden=!on;
    if(opened&&lastCheck&&Date.now()-lastCheck>3000&&!failed)refresh();
  }};
};
// On detail and store pages bind the same session and guest storage as the main catalog.
function bindListings(){
  const {guestList,savedGame,priceCents,mapSt,region,paint,toggle}=window.ZDCollection;
  const byId=new Map();
  let taken=guestList(),library,timer;
  const keys=id=>byId.get(id)?.ids||[id];
  const isTaken=id=>keys(id).some(key=>!!taken[key]);
  function index(){
    const data=JSON.parse(document.getElementById('zd-data').textContent);
    byId.clear();
    for(const g of [...data.games,...(data.media||[])]){
      for(const id of g.ids||[g.id])byId.set(id,g);
    }
    paint(isTaken);
  }
  const status=document.createElement('div');
  status.className='zd-mark-status';
  status.setAttribute('role','status');
  document.body.append(status);
  function notify(message){
    status.textContent=message;
    clearTimeout(timer);
    timer=setTimeout(()=>{status.textContent=''},2600);
  }
  library=window.ZDLibrary({get:()=>taken,guest:guestList,valid:savedGame,isTaken,notify,
    replace:list=>{taken=list;paint(isTaken)}});
  index();
  window.addEventListener('zd-catalog-updated',index);
  window.addEventListener('storage',e=>{
    if(!library.active()&&(e.key==='gv_t'||e.key===null)){taken=guestList();paint(isTaken)}
  });
  document.addEventListener('click',e=>{
    const button=e.target.closest('button[data-zd-mark]');
    if(!button)return;
    const g=byId.get(button.dataset.zdMark);
    if(!g)return;
    let country='';
    try{country=localStorage.getItem('zd_region_v1')||''}catch{}
    const worth=g.epicUsd?.[region(g.epicUsd,country)]??g.worth;
    const game={id:g.id,title:g.title,worth:priceCents(worth)/100,store:mapSt(g.store),
      img:g.poster||g.cover,desc:g.summary,url:g.url};
    toggle(taken,keys(g.id),game,library,notify);
    paint(isTaken);
  });
}
document.addEventListener('DOMContentLoaded',()=>{
  if(!document.getElementById('account-trigger')||document.getElementById('library-box'))return;
  if(document.querySelector('main.zd-main')&&document.getElementById('zd-data'))bindListings();
  else window.ZDLibrary();
});
})();
