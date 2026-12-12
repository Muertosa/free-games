// Telegram returns a signed result in the fragment in full-page mode.
// Remove it before optional scripts run. Accept only a login started in this tab.
(()=>{
if(window!==top||location.origin!=='https://zerodrop.download')return;
const stateKey='zd.telegram.start';
const state=new URLSearchParams(location.search).get('zd-login');
let returned=false,headerReturn=true,proof=null;
const oidcReturn=/^#zd-oidc-(account|games)(-retry)?$/.exec(location.hash);
if(oidcReturn){
  returned=true;headerReturn=oidcReturn[1]==='account';
  history.replaceState(null,'',headerReturn?'/':'/#games');
}
if(state!==null||location.hash.startsWith('#tgAuthResult=')){
  returned=true;
  const fragment=location.hash;
  history.replaceState(null,'','/');
  try{
    const start=JSON.parse(sessionStorage.getItem(stateKey));
    sessionStorage.removeItem(stateKey);
    if(start&&start.state===state)headerReturn=start.header===true;
    if(start&&start.state===state&&Date.now()-start.at<600000&&fragment.startsWith('#tgAuthResult=')&&fragment.length<12000){
      const encoded=decodeURIComponent(fragment.slice('#tgAuthResult='.length)).replace(/-/g,'+').replace(/_/g,'/');
      const data=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))));
      if(data&&typeof data==='object'&&!Array.isArray(data)){
        for(const name of ['id','auth_date'])if(typeof data[name]==='string'&&/^[1-9]\d{0,15}$/.test(data[name]))data[name]=Number(data[name]);
        proof=data;
      }
    }
  }catch{}
  if(!headerReturn)history.replaceState(null,'','/#games');
}
// Keep the guest list separate. The signed-in account lives on the server.
window.ZDLibrary=function(model){
  const {get,replace,guest,valid,isTaken,notify}=model||{};
  const account=id=>document.getElementById('account-'+id);
  const trigger=account('trigger'),dialog=account('dialog');
  const accountTitle=account('title'),accountCopy=account('copy');
  const guestTitle=accountTitle?.textContent,guestCopy=accountCopy?.textContent;
  // A revision hint saves repeat list downloads on game pages. Only the server decides sign-in.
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
      accountTitle.textContent=tag?'Telegram подключён':guestTitle;
      accountCopy.textContent=tag?'Твоя экономия привязана к этому аккаунту. Войди через тот же Telegram на другом устройстве, чтобы увидеть свою сумму.':guestCopy;
      account('note').textContent=message||(hasAdditions?'Есть игры, которые ты отметил до входа. Добавь их, чтобы учесть в общей сумме.':'');
      account('login').hidden=!!tag;
      account('login').disabled=busy;
      account('logout').hidden=!tag;
      account('logout').disabled=busy||dirty();
      account('merge').hidden=!hasAdditions;
      account('merge').disabled=busy;
      account('retry').hidden=!failed;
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
    const response=await fetch('/api/library/'+action,{method:'POST',credentials:'same-origin',
      headers:{'Content-Type':'application/json','X-ZD-Action':'library'},body:JSON.stringify(body),
      signal:AbortSignal.timeout(14000),cache:'no-store',redirect:'error'});
    const data=await response.json();
    if(!response.ok&&!(response.status===409&&data.games))throw Object.assign(Error('Library'),{status:response.status});
    return {...data,conflict:response.status===409};
  }
  function local(){
    tag='';revision=-1;pending={};baseline={};
    remember(tag,revision);
    if(model)replace(guest());
  }
  function apply(data){
    if(!data.signedIn){if(tag)local();else remember('',-1);return}
    if(data.tag!==tag){pending={};tag=data.tag}
    revision=data.revision;
    remember(tag,revision);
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
  async function run(action='session',auth){
    if(busy)return;
    busy=true;failed=false;
    if(action==='session'&&dirty())action='sync';
    show(action==='login'?'Проверяем вход…':action==='logout'?'Завершаем сеанс…':undefined);
    let message,again=false;
    try{
      if(action==='sync'){
        const batch={...pending};
        const data=await api('sync',{tag,revision,changes:batch});
        if(!data.conflict){
          for(const [id,g] of Object.entries(batch))if(g===pending[id])delete pending[id];
          channel?.postMessage('updated');
        }
        apply(data);
      }else if(action==='login'){
        const data=await api('login',{auth});
        const check=await api('session',{});
        if(!check.signedIn||check.tag!==data.tag)throw Error('Cookies blocked');
        apply(check);channel?.postMessage('changed');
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
      if(action==='login'){
        message=error.status===401?'Подпись Telegram не прошла проверку. Повтори вход.':
          error.status===409?'Это подтверждение уже использовано. Повтори вход.':
          error.status===429?'Слишком много попыток. Попробуй через минуту.':
          'Не удалось подтвердить вход. Проверь, разрешены ли cookie сайта, и войди ещё раз.';
      }else if(error.status===401||error.status===409){
        local();message='Сеанс изменился. Проверяем вход…';again=true;
      }else{
        failed=true;
        message=error.status===413?'Список слишком большой. Сохрани его через экспорт и сократи список.':
          dirty()?'Изменения не отправлены. Оставь вкладку открытой и повтори попытку.':
          'Нет связи с сервером. '+(tag?'Показываем последнюю загруженную версию.':'Доступен список из этого браузера.');
        if(dirty())notify('Не удалось синхронизировать игры','err');
      }
    }finally{
      busy=false;show(message);
      if(again)setTimeout(()=>run(),80);
    }
  }
  function save(){
    if(!tag)return false;
    const current=get();
    for(const id of new Set([...Object.keys(baseline),...Object.keys(current),...Object.keys(pending)])){
      const game=current[id];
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
      const response=await fetch('/api/library/oidc/begin',{method:'POST',credentials:'same-origin',cache:'no-store',
        redirect:'error',signal:AbortSignal.timeout(10000),
        headers:{'X-ZD-Action':'library','X-ZD-Section':header?'account':'games'}});
      if(!response.ok&&response.status!==404)throw Error('Login unavailable');
      const data=response.status===404?{method:'widget'}:await response.json();
      if(data.method==='oidc'){
        const url=new URL(data.url);
        if(url.origin!=='https://oauth.telegram.org'||url.pathname!=='/auth')throw Error('Invalid login URL');
        busy=false;show();location.assign(url.href);return;
      }
      if(data.method!=='widget')throw Error('Unknown login method');
    }catch{busy=false;show('Не удалось начать вход. Попробуй ещё раз.');return}
    busy=false;show();
    const state=crypto.randomUUID();
    try{sessionStorage.setItem(stateKey,JSON.stringify({state,at:Date.now(),header}))}
    catch{show('Разреши сохранение данных сайта в браузере для входа.');return}
    const params=new URLSearchParams({bot_id:'8642250279',origin:location.origin,lang:'ru',embed:'0',
      return_to:location.origin+'/?zd-login='+state});
    location.assign('https://oauth.telegram.org/auth?'+params);
  }
  function mergeGuest(){
    if(!model||!tag||busy)return;
    replace({...get(),...additions()});save();
  }
  if(trigger){
    trigger.onclick=()=>dialog.showModal();
    account('close').onclick=()=>dialog.close();
    dialog.addEventListener('click',event=>{
      if(event.target!==dialog)return;
      const bounds=dialog.getBoundingClientRect();
      if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)dialog.close();
    });
    account('login').onclick=()=>start(true);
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
  window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
  document.addEventListener('visibilitychange',()=>{if(tag||Date.now()-lastCheck>60000)refresh()});
  window.addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue=''}});
  if(box)setInterval(()=>{if(tag&&!box.hidden&&!failed&&Date.now()-lastCheck>25000)refresh()},30000);
  if(returned){
    queueMicrotask(()=>{
      if(headerReturn&&dialog)dialog.showModal();
      else{
        document.querySelector('header [data-jump="taken"]')?.click();
        document.getElementById('games')?.scrollIntoView();
      }
      if(oidcReturn){
        run().then(()=>{if(!tag&&!failed)show('Вход через Telegram не завершён. Попробуй ещё раз.')});
      }else if(proof){run('login',proof);proof=null}
      else run().then(()=>{if(!tag&&!failed)show('Telegram не передал подтверждение. Повтори вход из этой вкладки.')});
    });
  }else run();
  return {save,active:()=>!!tag,visible(on){
    const opened=on&&box.hidden;
    box.hidden=!on;
    if(opened&&lastCheck&&Date.now()-lastCheck>3000&&!failed)refresh();
  }};
};
document.addEventListener('DOMContentLoaded',()=>{
  if(document.getElementById('account-trigger')&&!document.getElementById('library-box'))window.ZDLibrary();
});
})();
