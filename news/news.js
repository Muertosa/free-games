const q=s=>document.querySelector(s),play='<svg aria-hidden="true"><use href="#play"/></svg>',modal=q('#reader'),stage=q('#stage');
const fmt=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const meta=d=>'<div class="meta"><span class="tag">'+escape(d.source)+'</span>'+fmt.format(d.date)+'</div>';
const pic=(d,n=0,lazy=false)=>'<img '+(lazy?'loading="lazy" ':'')+'src="'+escape(d.images[n])+'" alt="">';
function theme(light){
  document.documentElement.classList.toggle('light',light);
  q('#theme').textContent=light?'☾':'☀'
}
try{theme(JSON.parse(localStorage.getItem('gv_p')||'{}').th==='light')}catch{}
q('#theme').onclick=()=>{
  const light=!document.documentElement.classList.contains('light');
  theme(light);
  try{const p=JSON.parse(localStorage.getItem('gv_p')||'{}');p.th=light?'light':'dark';localStorage.setItem('gv_p',JSON.stringify(p))}catch{}
};
function render(data){
q('.grid').replaceChildren();q('.more').replaceChildren();
data.forEach((d,i)=>{
const el=document.createElement('article');el.className='story'+(i?'':' lead');
el.innerHTML='<div class="photo">'+pic(d,0,i>=3)+(i?'<button class="play" title="'+escape(d.label)+'" aria-label="Смотреть · '+escape(d.label)+'">'+play+'</button>':'')+'</div><div class="copy">'+meta(d)+'<h2><button>'+escape(d.title)+'</button></h2>'+(!i?'<p>'+escape(d.body[0].split(/(?<=[.!?])\s+/)[0])+'</p><div class="links"><button class="act">'+play+'Смотреть</button><button>Подробнее →</button></div>':'')+'</div>';
el.querySelectorAll('button').forEach(b=>b.onclick=()=>openStory(d,b.matches('.act,.play')));
q(i<3?'.grid':'.more').append(el)
});
}
function stop(){const v=stage.querySelector('video');if(v){v.pause();v.removeAttribute('src');v.load()}stage.replaceChildren()}
function openStory(d,playing){
const a=q('#article');
q('#stamp').innerHTML=meta(d);
a.innerHTML='<h2 id="headline">'+escape(d.title)+'</h2><div class="links"></div>'+d.body.map(p=>'<p>'+escape(p)+'</p>').join('')+(d.ai?'<small>Краткий пересказ подготовлен с помощью ИИ</small>':'')+'<a href="'+escape(d.u)+'" target="_blank" rel="noopener">Источник · '+escape(d.source)+' ↗</a>';
const links=a.querySelector('.links');
function change(n){
  stop();
  modal.scrollTop=0;
  links.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.n===String(n))));
  if(n==='trailer'){
    const frame=document.createElement('iframe');
    frame.title=d.title+' · '+d.label;
    frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen=true;
    frame.referrerPolicy='strict-origin-when-cross-origin';
    frame.src='https://www.youtube-nocookie.com/embed/'+encodeURIComponent(d.vid[0])+'?autoplay=1&playsinline=1&rel=0';
    stage.append(frame);
  }else if(n<0){
    const v=document.createElement('video');
    v.controls=true;v.playsInline=true;v.poster=d.images[0];
    v.onerror=()=>{if(v.isConnected)stage.innerHTML='<p class="err">Не удалось загрузить фрагмент. Попробуй ещё раз или выбери трейлер.</p>'};
    v.src=d.mp4[-n-1];stage.append(v);v.play().catch(()=>{});
  }else stage.innerHTML=pic(d,n);
}
function add(label,n){let b=document.createElement('button');b.innerHTML=label;b.dataset.n=n;b.onclick=()=>change(n);links.append(b)}
d.mp4.slice(0,2).forEach((_,n)=>add(play+'Фрагмент '+(n+1),-n-1));
if(d.vid[0])add(play+escape(d.label),'trailer');
d.images.forEach((_,n)=>add(n?'Кадр '+n:'Обложка',n));
modal.showModal();change(playing?(d.mp4.length?-1:'trailer'):0)
}
function closeStory(){stop();modal.close()}
q('#close').onclick=closeStory;
modal.oncancel=stop;
modal.onclose=()=>{if(!modal.open)stop()};
modal.onclick=e=>{
  if(e.target!==modal)return;
  const r=modal.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeStory();
};

let last='',busy=false,checked=0;
async function update(){
  if(document.hidden||modal.open||busy||Date.now()-checked<60000)return;
  busy=true;
  try{
    const response=await fetch('/news.json',{credentials:'omit',signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw Error();
    const stories=await response.json();
    if(!Array.isArray(stories)||!stories.length)throw Error();
    const revision=JSON.stringify(stories);
    if(modal.open)return;
    if(last!==revision){render(stories);last=revision}
    checked=Date.now();
    q('#status').hidden=true
  }catch{
    if(!last){q('#status').textContent='Не удалось загрузить ленту. ';const retry=document.createElement('button');retry.textContent='Повторить';retry.onclick=update;q('#status').append(retry)}
  }finally{busy=false}
}
update();
setInterval(update,300000);
document.addEventListener('visibilitychange',update);
