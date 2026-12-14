const q=s=>document.querySelector(s),play='<svg aria-hidden="true"><use href="#play"/></svg>',modal=q('#reader'),stage=q('#stage');
const fmt=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
// Older cached feeds may lack both source fields.
const credit=d=>d.source&&d.u?d:{source:'Zero Drop',u:'https://zerodrop.download/'};
const meta=d=>'<div class="meta"><span class="tag">'+escape(credit(d).source)+'</span>'+fmt.format(d.date)+'</div>';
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
const video=d.vid.length||d.mp4.length;
const watch=video?'<button class="act">'+play+'Смотреть</button>':'';
el.innerHTML='<div class="photo">'+pic(d,0,i>=3)+(i&&video?'<button class="play" title="'+escape(d.label)+'" aria-label="Смотреть · '+escape(d.label)+'">'+play+'</button>':'')+'</div><div class="copy">'+meta(d)+'<h2><button>'+escape(d.title)+'</button></h2>'+(!i?'<p>'+escape(d.body[0].split(/(?<=[.!?])\s+/)[0])+'</p><div class="links">'+watch+'<button>Подробнее →</button></div>':'')+'</div>';
el.querySelectorAll('button').forEach(b=>b.onclick=()=>openStory(d,b.matches('.act,.play')));
q(i<3?'.grid':'.more').append(el)
});
}
function stop(){const v=stage.querySelector('video');if(v){v.pause();v.removeAttribute('src');v.load()}stage.replaceChildren()}
function articleBody(d){
  const blocks=d.blocks||d.body.map(text=>({kind:'paragraph',parts:[text]}));
  let html='',list=false;
  for(const {kind,parts} of blocks){
    const tag=kind==='item'?'li':kind==='heading'?'h3':'p';
    if(list&&tag!=='li')html+='</ul>';
    if(!list&&tag==='li')html+='<ul>';
    list=tag==='li';
    const text=parts.map((part,i)=>i%2?'<strong>'+escape(part)+'</strong>':escape(part)).join('');
    html+='<'+tag+'>'+text+'</'+tag+'>';
  }
  if(list)html+='</ul>';
  const links=(d.links||[]).filter(l=>/^https:\/\//i.test(l.url));
  if(links.length){
    html+='<div class="game-links">'+links.map(l=>'<a class="act" href="'+escape(l.url)+'" target="_blank" rel="noopener noreferrer"><span>'+escape(l.label)+'&nbsp;↗</span></a>').join('')+'</div>';
  }
  return html;
}
function openStory(d,playing){
const a=q('#article');
q('#stamp').innerHTML=meta(d);
const {source,u}=credit(d);
const link='<a href="'+escape(u)+'" target="_blank" rel="noopener">Источник · '+escape(source)+' ↗</a>';
a.innerHTML='<h2 id="headline">'+escape(d.title)+'</h2>'+articleBody(d)+link;
gallery(d,playing);
}
// Build previews only for the open article. A video player exists only for the selected item.
function gallery(d,playing){
  const strip=q('#previews'),group=q('#gallery');
  const items=d.images.map((image,n)=>({n,image,label:n?'Кадр '+n:'Обложка'}));
  d.mp4.slice(0,2).forEach((_,i)=>items.push({
    n:-i-1,image:d.images[i+1]||d.images[0],label:d.mp4.length===1?d.label:'Фрагмент '+(i+1),clip:i+1
  }));
  if(d.vid[0])items.push({
    n:'trailer',image:'https://i.ytimg.com/vi/'+encodeURIComponent(d.vid[0])+'/mqdefault.jpg',label:d.label
  });
  let active=-1;
  function show(index,autoplay=true){
    if(index===active&&!stage.querySelector('.err'))return;
    stop();
    active=index;
    const {n,label,image}=items[index];
    strip.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(index===i)));
    q('#position').textContent=label+' · '+(index+1)+' из '+items.length;
    if(n==='trailer'){
      const frame=document.createElement('iframe');
      frame.title=d.title+' · '+label;
      frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';
      frame.allowFullscreen=true;
      frame.referrerPolicy='strict-origin-when-cross-origin';
      frame.src='https://www.youtube-nocookie.com/embed/'+encodeURIComponent(d.vid[0])+'?autoplay='+Number(autoplay)+'&playsinline=1&rel=0';
      stage.append(frame);
    }else if(n<0){
      const v=document.createElement('video');
      v.controls=true;v.playsInline=true;v.poster=image;
      v.onerror=()=>{if(v.isConnected)stage.innerHTML='<p class="err">Не удалось загрузить фрагмент. Выбери его ещё раз или открой другой ролик.</p>'};
      v.src=d.mp4[-n-1];stage.append(v);
      if(autoplay)v.play().catch(()=>{});
    }else{
      const img=new Image();
      img.alt=label+' · '+d.title;
      img.onerror=()=>{if(img.isConnected)stage.innerHTML='<p class="err">Кадр недоступен. Попробуй ещё раз или выбери другой.</p>'};
      img.src=image;stage.append(img);
    }
  }
  strip.replaceChildren();
  group.hidden=items.length<2;
  strip.dataset.count=items.length;
  items.forEach((item,index)=>{
    const b=document.createElement('button');
    b.type='button';b.dataset.n=item.n;b.className='thumb';
    b.title=item.label;b.setAttribute('aria-label',item.label);b.setAttribute('aria-controls','stage');
    const img=new Image();
    img.alt='';img.onerror=()=>{img.onerror=null;img.src=d.images[0]};
    img.src=item.image;b.append(img);
    if(item.clip||item.n==='trailer'){
      const badge=document.createElement('span');
      badge.innerHTML=play+(item.clip||'');b.append(badge);
    }
    b.onclick=()=>show(index);
    strip.append(b);
  });
  function step(delta,autoplay=true){
    show((active+delta+items.length)%items.length,autoplay);
  }
  q('#prev').onclick=()=>step(-1);
  q('#next').onclick=()=>step(1);
  modal.onkeydown=e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.target.closest('video,iframe')||!['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();
    step(e.key==='ArrowRight'?1:-1);
    if(strip.contains(e.target))strip.children[active].focus({preventScroll:true});
  };
  let start;
  stage.ontouchstart=e=>{
    start=e.touches.length===1&&e.target.tagName==='IMG'?e.touches[0]:null;
  };
  stage.ontouchend=e=>{
    if(!start)return;
    const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY;
    if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.5)step(dx<0?1:-1,false);
    start=null;
  };
  modal.showModal();
  modal.scrollTop=0;
  show(playing?Math.max(0,items.findIndex(i=>i.n<0||i.n==='trailer')):0);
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
