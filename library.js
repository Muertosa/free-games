// Keep the guest list separate. The signed-in account lives on the server.
window.ZDLibrary=function({get,replace,guest,valid,isTaken,notify}){
  if(window!==top||location.origin!=='https://zerodrop.download')return;
  const el=id=>document.getElementById('library-'+id);
  const box=el('box'),login=el('login'),logout=el('logout'),merge=el('merge'),retry=el('retry');
  const signedOut='Войди, чтобы видеть свои игры и сумму экономии на других устройствах.';
  let tag='',revision=-1,baseline={},pending={},busy=false,failed=false,lastCheck=0,popup=null;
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
    login.hidden=!!tag;
    logout.hidden=!tag;
    login.disabled=busy||!!popup;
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
    if(busy||popup)return;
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
      if(action==='login'){
        message=error.status===429?'Слишком много попыток. Попробуй через минуту.':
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
    if(busy||popup)return;
    const origin='https://oauth.telegram.org',bot='8642250279';
    const params=new URLSearchParams({bot_id:bot,origin:location.origin,lang:'ru',return_to:location.origin+'/'});
    popup=window.open(origin+'/auth?'+params,'_blank','popup,width=550,height=590');
    if(!popup){show('Разреши всплывающее окно для входа через Telegram.');return}
    show('Подтверди вход в окне Telegram.');
    let completed=false;
    function finish(auth){
      if(completed)return;
      completed=true;clearInterval(closeTimer);clearTimeout(expiry);
      window.removeEventListener('message',receive);
      if(!popup.closed)popup.close();
      popup=null;
      if(auth&&typeof auth==='object')run('login',auth);
      else show('Вход отменён. Игры остаются в этом браузере.');
    }
    function receive(event){
      if(event.source!==popup||event.origin!==origin)return;
      let data;
      try{data=typeof event.data==='string'?JSON.parse(event.data):event.data}catch{return}
      if(data?.event==='auth_result')finish(data.result);
    }
    window.addEventListener('message',receive);
    const expiry=setTimeout(()=>finish(),300000);
    const closeTimer=setInterval(async()=>{
      if(!popup?.closed)return;
      clearInterval(closeTimer);
      // Telegram may close the popup before posting the signed result on mobile.
      try{
        const response=await fetch(origin+'/auth/get',{method:'POST',credentials:'include',
          body:new URLSearchParams({bot_id:bot,lang:'ru'}),headers:{'X-Requested-With':'XMLHttpRequest'},
          signal:AbortSignal.timeout(4500),redirect:'error'});
        const data=await response.json();
        finish(data.origin===location.origin&&data.user);
      }catch{finish()}
    },350);
  }
  login.onclick=start;
  logout.onclick=()=>run('logout');
  retry.onclick=()=>run();
  merge.onclick=()=>{
    if(!tag||busy)return;
    replace({...get(),...additions()});save();
  };
  const refresh=()=>{if(!document.hidden&&!busy&&!popup)run()};
  if(channel)channel.onmessage=refresh;
  window.addEventListener('online',refresh);
  window.addEventListener('pagehide',()=>{if(popup&&!popup.closed)popup.close()});
  window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
  document.addEventListener('visibilitychange',()=>{if(tag||Date.now()-lastCheck>60000)refresh()});
  window.addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue=''}});
  setInterval(()=>{if(tag&&!box.hidden&&!failed&&Date.now()-lastCheck>25000)refresh()},30000);
  run();
  return {save,active:()=>!!tag,visible(on){
    const opened=on&&box.hidden;
    box.hidden=!on;
    if(opened&&Date.now()-lastCheck>3000&&!failed)refresh();
  }};
};
