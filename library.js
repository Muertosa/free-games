// Telegram returns a signed result in the fragment in full-page mode.
// Remove it before optional scripts run. Accept only a login started in this tab.
(()=>{
if(window!==top||location.origin!=='https://zerodrop.download')return;
const stateKey='zd.telegram.start';
const state=new URLSearchParams(location.search).get('zd-login');
let returned=false,proof=null;
if(state!==null||location.hash.startsWith('#tgAuthResult=')){
  returned=true;
  const fragment=location.hash;
  history.replaceState(null,'','/#games');
  try{
    const start=JSON.parse(sessionStorage.getItem(stateKey));
    sessionStorage.removeItem(stateKey);
    if(start&&start.state===state&&Date.now()-start.at<600000&&fragment.startsWith('#tgAuthResult=')&&fragment.length<12000){
      const encoded=decodeURIComponent(fragment.slice('#tgAuthResult='.length)).replace(/-/g,'+').replace(/_/g,'/');
      const data=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))));
      if(data&&typeof data==='object'&&!Array.isArray(data)){
        for(const name of ['id','auth_date'])if(typeof data[name]==='string'&&/^[1-9]\d{0,15}$/.test(data[name]))data[name]=Number(data[name]);
        proof=data;
      }
    }
  }catch{}
}
// Keep the guest list separate. The signed-in account lives on the server.
window.ZDLibrary=function({get,replace,guest,valid,isTaken,notify}){
  const el=id=>document.getElementById('library-'+id);
  const box=el('box'),login=el('login'),logout=el('logout'),merge=el('merge'),retry=el('retry');
  const homeLogin=document.getElementById('home-login');
  const homeCollection=document.getElementById('home-collection');
  const homeTitle=document.getElementById('home-account-title');
  const homeCopy=document.getElementById('home-account-copy');
  const homeNote=document.getElementById('home-account-note');
  const guestTitle=homeTitle?.textContent,guestCopy=homeCopy?.textContent;
  const signedOut='Войди, чтобы видеть свои игры и сумму экономии на других устройствах.';
  let tag='',revision=-1,baseline={},pending={},busy=false,failed=false,lastCheck=0;
  const dirty=()=>Object.keys(pending).length>0;
  const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('zd-library'):null;
  function additions(){
    const result={};
    if(!tag)return result;
    for(const [id,item] of Object.entries(guest())){
      if(isTaken(id))continue;
      const game=valid(id,item);
      if(game)result[id]=game;
    }
    return result;
  }
  function show(message){
    el('title').textContent=tag?'Telegram подключён':'Игры на всех устройствах';
    el('note').textContent=message||(tag?(dirty()?'Сохраняем изменения…':'Список и сумма экономии синхронизированы.'):signedOut);
    if(homeLogin){
      homeLogin.hidden=!!tag;
      homeLogin.disabled=busy;
      homeCollection.hidden=!tag;
      homeTitle.textContent=tag?'Telegram подключён':guestTitle;
      homeCopy.textContent=tag?'Чтобы открыть свои игры и посмотреть сумму экономии на другом устройстве, войди там через тот же Telegram.':guestCopy;
      homeNote.textContent=message||'';
    }
    login.hidden=!!tag;
    logout.hidden=!tag;
    login.disabled=busy;
    logout.disabled=busy||dirty();
    merge.hidden=!tag||!Object.keys(additions()).length;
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
    replace(guest());
  }
  function apply(data){
    if(!data.signedIn){if(tag)local();return}
    if(data.tag!==tag){pending={};tag=data.tag}
    revision=data.revision;
    if(!data.games)return;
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
        apply(await api('session',{tag,revision}));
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
  function start(){
    if(busy||tag)return;
    const state=crypto.randomUUID();
    try{sessionStorage.setItem(stateKey,JSON.stringify({state,at:Date.now()}))}
    catch{show('Разреши сохранение данных сайта в браузере для входа.');return}
    const params=new URLSearchParams({bot_id:'8642250279',origin:location.origin,lang:'ru',embed:'0',
      return_to:location.origin+'/?zd-login='+state});
    location.assign('https://oauth.telegram.org/auth?'+params);
  }
  login.onclick=start;
  if(homeLogin)homeLogin.onclick=start;
  logout.onclick=()=>run('logout');
  retry.onclick=()=>run();
  merge.onclick=()=>{
    if(!tag||busy)return;
    replace({...get(),...additions()});save();
  };
  const refresh=()=>{if(!document.hidden&&!busy)run()};
  if(channel)channel.onmessage=refresh;
  window.addEventListener('online',refresh);
  window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
  document.addEventListener('visibilitychange',()=>{if(tag||Date.now()-lastCheck>60000)refresh()});
  window.addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue=''}});
  setInterval(()=>{if(tag&&!box.hidden&&!failed&&Date.now()-lastCheck>25000)refresh()},30000);
  if(returned){
    queueMicrotask(()=>{
      document.querySelector('header [data-jump="taken"]').click();
      document.getElementById('games')?.scrollIntoView();
      if(proof){run('login',proof);proof=null}
      else show('Telegram не передал подтверждение. Повтори вход из этой вкладки.');
    });
  }else run();
  return {save,active:()=>!!tag,visible(on){
    const opened=on&&box.hidden;
    box.hidden=!on;
    if(opened&&lastCheck&&Date.now()-lastCheck>3000&&!failed)refresh();
  }};
};
})();
