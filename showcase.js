(() => {
'use strict';
const showcase = document.querySelector('.showcase');
const scenes = [...showcase.querySelectorAll('.scene')];
const switches = showcase.querySelector('.switches');
const dots = [...switches.querySelectorAll('.dots button')];
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
let current = 0;
let running = [];
// Keep the first poster ahead of the two hidden slides on slow connections.
function loadPoster(scene) {
  const source = scene.querySelector('source[data-srcset]');
  if (!source) return;
  const img = scene.querySelector('img');
  source.srcset = source.dataset.srcset;
  img.src = img.dataset.src;
  source.removeAttribute('data-srcset');
  img.removeAttribute('data-src');
}
function warmPosters() {
  scenes.slice(1).forEach(loadPoster);
}
const first = scenes[0].querySelector('img');
if (first.complete) warmPosters();
else {
  first.addEventListener('load', warmPosters, {once:true});
  first.addEventListener('error', warmPosters, {once:true});
}
switches.addEventListener('pointerenter', warmPosters, {once:true});
switches.addEventListener('focusin', warmPosters, {once:true});
switches.hidden = false;

function slideTo(index, direction) {
  const next = (index + scenes.length) % scenes.length;
  if (next === current) return;
  loadPoster(scenes[next]);
  for (const animation of running) animation.cancel();
  running = [];
  scenes.forEach((el, i) => {
    el.classList.toggle('on', i === next);
    el.setAttribute('aria-hidden', i !== next);
    dots[i].setAttribute('aria-pressed', i === next);
  });
  const from = scenes[current];
  const to = scenes[next];
  current = next;
  showcase.dataset.scene = next;
  switches.querySelector('.sr').textContent = to.querySelector('.home-money:not([hidden]) .money-sr')?.textContent || to.querySelector('.poster').innerText;
  if (reduce.matches || !to.animate) return;
  // A moving edge covers the previous poster. Type settles faster than the scenery.
  const easing = 'cubic-bezier(.65,.06,.18,1)';
  const edge = direction > 0 ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)';
  const duration = 830;
  running.push(
    from.animate([{visibility:'visible',zIndex:0},{visibility:'visible',zIndex:0}],duration),
    from.querySelector('picture').animate([{transform:'none'},{transform:'translateX('+(-direction * 12)+'%)'}],{duration,easing}),
    to.animate([{clipPath:edge,zIndex:1},{clipPath:'inset(0 0 0 0)',zIndex:1}],{duration,easing}),
    to.querySelector('picture').animate([{transform:'translateX('+(direction*9)+'%)'},{transform:'none'}],{duration,easing}),
    to.querySelector('.words').animate([{transform:'translateX('+(direction*14)+'%)',opacity:.25},{transform:'none',opacity:1}],{duration:900,easing})
  );
}
switches.querySelector('.prev').onclick = () => slideTo(current - 1,-1);
switches.querySelector('.next').onclick = () => slideTo(current + 1,1);
dots.forEach((button,i) => button.onclick = () => slideTo(i,i > current ? 1 : -1));
document.addEventListener('keydown',event => {
  if (event.defaultPrevented || event.target.closest?.('input,textarea,select,[contenteditable]')) return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || showcase.getBoundingClientRect().bottom < innerHeight * .35) return;
  if (event.key === 'ArrowRight') slideTo(current + 1,1);
  if (event.key === 'ArrowLeft') slideTo(current - 1,-1);
});
let start;
showcase.addEventListener('touchstart',event => {
  start = event.touches.length === 1 ? event.touches[0] : null;
},{passive:true});
showcase.addEventListener('touchcancel',() => { start = null; });
showcase.addEventListener('touchend',event => {
  if (!start) return;
  const dx = start.clientX - event.changedTouches[0].clientX;
  const dy = start.clientY - event.changedTouches[0].clientY;
  start = null;
  if (Math.abs(dx) > Math.max(46, Math.abs(dy) * 1.5)) slideTo(current + Math.sign(dx),Math.sign(dx));
},{passive:true});

const sparks = document.querySelector('.embers');
for (let i=0;i<15;i++) {
  const spark = document.createElement('i');
  spark.style.left = (54 + Math.random()*11)+'%';
  spark.style.top = (58 + Math.random()*19)+'%';
  spark.style.animationDelay = (-Math.random()*5)+'s';
  spark.style.animationDuration = (2.8 + Math.random()*2.3)+'s';
  sparks.append(spark);
}

})();
