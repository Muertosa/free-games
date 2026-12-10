export function screen(admin,error){
  return `<!doctype html><html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow"><title>Управление играми · Zero Drop</title>
<style>
*{box-sizing:border-box}html{color-scheme:dark;font:16px/1.45 system-ui,sans-serif;color:#fff1d9;background:#060c17}
body,h1,h2,p{margin:0}body{height:100vh;height:100dvh;display:flex;flex-direction:column}
header,.row,.item{display:flex;align-items:center;gap:12px}header{padding:10px clamp(10px,3vw,42px);border-bottom:1px solid #344154;background:#101b29}
header b{margin-right:auto}header b span{color:#ffb452}header small{color:#b7c5d6;font-size:14px;margin-right:12px}
button,input{font:inherit;color:inherit;min-height:44px;border-radius:12px;padding:0 16px;border:0}
button{cursor:pointer;font-size:15px;font-weight:650;background:#223047}button:hover{background:#32445f}
button:focus-visible,input:focus-visible{outline:3px solid #84c5ff;outline-offset:2px}button:disabled{opacity:.6;cursor:wait}
.highlight{background:#ffb452;color:#0b1421}.highlight:hover{background:#ffce89}.quiet{background:transparent}
iframe{border:0;width:100%;flex:1;min-height:0;background:#060c17}
main,dialog{width:min(92%,460px);background:#101b29;color:inherit;border-radius:22px;padding:clamp(18px,5vw,32px);border:1px solid #344154;margin:auto}
h1,h2{font-size:1.5rem;line-height:1.2;letter-spacing:-.04em}main b{display:block;color:#ffb452;margin-bottom:20px}
main p,dialog p{color:#c2cee0;margin:14px 0}input{display:block;width:100%;margin:8px 0 16px;background:#060c17;border:1px solid #52647a}main button{width:100%}
dialog::backdrop{background:#030914b8}dialog{max-height:84dvh;overflow:auto;width:min(94%,530px)}.row{justify-content:space-between;margin-bottom:14px}.item{justify-content:space-between;border-top:1px solid #344154;padding:12px 0;overflow-wrap:anywhere}.item button{flex:none}
#message:not(:empty){padding:9px 16px;color:#fff1d9;background:#362a19;overflow-wrap:anywhere;text-align:center}
[role=alert]{color:#ffbcac}#undo{margin-left:12px;min-height:38px;background:none;color:#ffbd5c;text-decoration:underline}
@media(max-width:820px){header small{display:none}}@media(max-width:520px){header{gap:4px}header b{font-size:14px}header b span{display:block}button{font-size:14px;padding:0 10px}}
</style></head><body>${admin?`
<header><b>Zero Drop <span>Админ</span></b><small>Изменения видны всем посетителям</small>
<button id="hidden" class="highlight" disabled>Скрытые</button><form method="post" action="/logout"><button class="quiet">Выйти</button></form></header>
<div id="message" role="status"></div>
<iframe title="Каталог Zero Drop" src="https://muertosa.github.io/free-games/#games" allowfullscreen></iframe>
<dialog aria-labelledby="heading"><div class="row"><h2 id="heading">Скрытые игры</h2><button id="close">Закрыть</button></div>
<div id="list"></div><p id="notice" role="status"></p></dialog><script src="/admin.js"></script>`:`
<main><b>Zero Drop</b><h1>Управление играми</h1><p>Для входа открой личный файл «Zero Drop — Админ» или введи ключ.</p>
${error?'<p role="alert">Ключ не подошёл. Открой личный файл для входа.</p>':''}
<form action="/login" method="post"><label>Ключ доступа<input type="password" name="key" required autocomplete="current-password" maxlength="64"></label><button class="highlight">Войти</button></form></main>`}
</body></html>`;
}

export const client=String.raw`
(()=>{
  const site='https://muertosa.github.io',frame=document.querySelector('iframe'),el=id=>document.getElementById(id);
  const dialog=document.querySelector('dialog');
  let state,busy=false,timer,ready=false;
  function send(){
    if(state)frame.contentWindow.postMessage({type:'zd-owner',revision:state.revision,rules:state.rules.map(({key,ids})=>({key,ids})),busy},site);
  }
  function flash(text,undo){
    clearTimeout(timer);
    const target=el(dialog.open?'notice':'message');
    target.textContent=text;
    if(undo){
      const b=document.createElement('button');b.id='undo';b.textContent='Отменить';
      b.onclick=()=>change('show',undo);target.append(b);
    }
    timer=setTimeout(()=>target.replaceChildren(),7500);
  }
  function draw(){
    el('hidden').textContent='Скрытые · '+state.rules.length;
    el('hidden').disabled=false;
    const list=el('list');list.replaceChildren();
    if(!state.rules.length)list.textContent='Все игры видны на сайте.';
    for(const item of [...state.rules].reverse()){
      const row=document.createElement('div'),name=document.createElement('strong'),button=document.createElement('button');
      row.className='item';name.textContent=item.title;button.textContent='Вернуть';
      button.setAttribute('aria-label','Вернуть '+item.title);button.onclick=()=>change('show',item);
      row.append(name,button);list.append(row);
    }
    send();
  }
  async function change(action,item){
    if(!state||busy)return;
    busy=true;send();
    try{
      const r=await fetch('/change',{method:'POST',headers:{'Content-Type':'application/json','X-ZD-Action':'moderate'},
        body:JSON.stringify({action,title:item.title,ids:item.ids,revision:state.revision}),signal:AbortSignal.timeout(12000)});
      if(r.status===401)return location.reload();
      if(!r.ok&&r.status!==409)throw Error();
      state=await r.json();
      if(r.status===409)flash('Список обновился в другом окне. Проверь игру и повтори действие.');
      else flash('«'+item.title+'» '+(action==='hide'?'скрыта для всех':'возвращена в каталог'),action==='hide'?item:null);
    }catch{flash('Не удалось подтвердить изменение. Обнови страницу и проверь список скрытых игр.')}
    finally{busy=false;draw()}
  }
  window.addEventListener('message',e=>{
    if(e.origin!==site||e.source!==frame.contentWindow)return;
    if(e.data?.type==='zd-ready'){ready=true;send()}
    if(e.data?.type==='zd-hide'&&e.isTrusted&&typeof e.data.title==='string'&&Array.isArray(e.data.ids))change('hide',e.data);
  });
  frame.addEventListener('load',send);
  el('hidden').onclick=()=>{el('notice').textContent='';dialog.showModal()};
  el('close').onclick=()=>dialog.close();
  fetch('/session',{cache:'no-store'}).then(async r=>{
    if(r.status===401)return location.reload();
    if(!r.ok)throw Error();
    state=await r.json();draw();
  }).catch(()=>flash('Не удалось загрузить список. Обнови страницу.'));
  setTimeout(()=>{if(!ready)flash('Сайт ещё загружается. Если кнопок нет, обнови страницу.')},16000);
})();
`;
