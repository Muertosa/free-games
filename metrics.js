// The live top-level site is the only place where optional tags may run.
(() => {
  'use strict';
  const script = document.currentScript;
  const pixel = script.dataset.pixel;
  const analytics = script.dataset.analytics;
  const live = self === top && location.origin === 'https://zerodrop.download';
  const policy = document.body.hasAttribute('data-privacy-page');
  const box = document.getElementById('zd-ad-choice');
  if (!box || self !== top || box.dataset.ready) return;
  box.dataset.ready = 'true';
  const key = 'zd.consent.v2';
  const lifetime = 180 * 86400000;
  const gaOff = 'ga-disable-' + analytics;
  const gpc = navigator.globalPrivacyControl === true;
  const form = box.querySelector('form');
  const options = box.querySelector('.zd-options');
  const expand = box.querySelector('[aria-controls="zd-options"]');
  const save = box.querySelector('[value="save"]');
  const yes = box.querySelector('[value="yes"]');
  const ga = form.elements.analytics;
  const fb = form.elements.marketing;
  let choice, startedGA = false, startedFB = false, timer, editing = false;
  let blockedStorage = false;
  const empty = () => ({analytics:false, marketing:false, time:Date.now()});

  function stored() {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      if (v && typeof v.analytics === 'boolean' && typeof v.marketing === 'boolean' &&
          Number.isSafeInteger(v.time) && v.time <= Date.now() && Date.now() - v.time < lifetime) {
        return {...v, marketing:v.marketing && !gpc};
      }
    } catch { /* If storage is disabled, ask once per page and default to off. */ }
    return null;
  }

  function clearCookies(pattern) {
    if (!live) return;
    try {
      for (const pair of document.cookie.split(/;\s*/)) {
        const name = pair.split('=')[0];
        if (!pattern.test(name)) continue;
        for (const scope of ['', '; Domain=zerodrop.download']) {
          document.cookie = name + '=; Path=/; Max-Age=0; Secure; SameSite=Lax' + scope;
        }
      }
    } catch { /* The browser can disallow cookie access. */ }
  }

  function load(url) {
    const tag = document.createElement('script');
    tag.async = true;
    tag.src = url;
    document.head.append(tag);
  }

  function startAnalytics() {
    if (startedGA || !/^G-[A-Z0-9]+$/.test(analytics)) return;
    startedGA = true;
    window.dataLayer ||= [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('consent', 'default', {
      analytics_storage:'granted', ad_storage:'denied', ad_user_data:'denied', ad_personalization:'denied'
    });
    window.gtag('js', new Date());
    window.gtag('config', analytics, {
      allow_google_signals:false, allow_ad_personalization_signals:false,
      cookie_expires:lifetime / 1000, cookie_update:false, page_location:location.origin + location.pathname
    });
    load('https://www.googletagmanager.com/gtag/js?id=' + analytics);
  }

  // Only public catalog fields are eligible. Never forward a library record or Telegram identity.
  function track(name,params) {
    if (!live || policy || !startedGA || !choice?.analytics || window[gaOff]) return;
    try { window.gtag('event',name,params); } catch { /* Analytics must not interrupt site actions. */ }
  }
  // GA4 deduplicates users across pages. Only signal activity on this domain after consent.
  let dwellTimer, lastActivity = -Infinity, scrollInput = -Infinity;
  function eligible() {
    return live && !policy && startedGA && choice?.analytics && !window[gaOff] &&
      !document.hidden && document.hasFocus() && !navigator.webdriver;
  }
  function activity() {
    if (!eligible() || performance.now() - lastActivity < 60000) return;
    lastActivity = performance.now();
    track('zd_activity', {});
  }
  function watchFocus() {
    clearTimeout(dwellTimer);
    scrollInput = -Infinity;
    if (eligible()) dwellTimer = setTimeout(activity, 10000);
  }
  window.addEventListener('focus', watchFocus);
  window.addEventListener('blur', watchFocus);
  document.addEventListener('visibilitychange', watchFocus);
  window.addEventListener('pagehide', () => clearTimeout(dwellTimer));
  function scrollIntent(e) {
    if (e.isTrusted && eligible()) scrollInput = performance.now();
  }
  for (const type of ['wheel','touchmove']) {
    window.addEventListener(type, scrollIntent, {passive:true});
  }
  window.addEventListener('keydown', e => {
    if (['ArrowDown','ArrowUp','PageDown','PageUp','Home','End',' '].includes(e.key)) scrollIntent(e);
  });
  window.addEventListener('scroll', () => {
    if (performance.now() - scrollInput < 1000) activity();
  }, {passive:true});
  document.addEventListener('playing', e => {
    if (e.isTrusted && e.target.matches?.('.zd-gallery video')) activity();
  }, true);
  document.addEventListener('click', e => {
    if (!e.isTrusted) return;
    const link = e.target.closest('a[href]');
    if (link?.origin === location.origin && /^\/games\/[^/]+\/$/.test(link.pathname)) activity();
  }, true);
  window.addEventListener('zd-invite',({detail})=>{
    if(detail==='view'||detail==='dismiss')track('channel_offer_'+detail,{placement:'offer'});
  });
  function gameFields(game) {
    if (!game?.slug) return {};
    return {game_slug:game.slug.slice(0,100),game_title:game.title.slice(0,100),game_store:game.store};
  }
  window.addEventListener('zd-login-confirmed',()=>track('login',{method:'Telegram'}));
  window.addEventListener('zd-game-added',({detail})=>{
    track('collection_add',gameFields(window.ZD?.match?.(detail)));
  });

  document.addEventListener('click', event => {
    if (!live || policy || !event.isTrusted) return;
    const link = event.target.closest('a[href]');
    if (!link || link.protocol !== 'https:') return;
    const telegram = link.hostname === 't.me' && link.hasAttribute('data-channel-link');
    const claim = link.matches('.zd-btn.grab, .hero-cta, #fO .gc-link:not(.dis)') && link.origin !== location.origin;
    if (!telegram && !claim) return;
    activity();
    const placement = link.closest('.zd-invite') ? 'offer' : link.closest('header') ? 'header' : link.closest('.showcase') ? 'cover' :
      link.closest('.zd-card-tools') ? 'card' : link.closest('.zd-calendar-tools,.zd-archive') ? 'calendar' :
      link.closest('.zd-follow,.zd-detail') ? 'article' : link.closest('.zd-footer') ? 'footer' : 'info';
    // A click is not proof of joining the channel or completing a store order.
    const info = {destination:telegram ? 'ZeroDropGames' : 'store', placement};
    if (startedGA && choice?.analytics && !window[gaOff]) {
      const area=link.closest('.gc,.feature,.zd-detail');
      const slug=area?.dataset.gallery || area?.querySelector('[data-gallery]')?.dataset.gallery;
      const game=slug && window.ZD?.catalog?.find(item=>item.slug===slug);
      const position=link.closest('.gc')?'card':link.closest('.feature')?'featured':placement;
      track(telegram ? 'telegram_click' : 'game_claim_click', {
        destination:info.destination, placement:position, ...gameFields(game)
      });
    }
    if (startedFB && choice?.marketing && !gpc) {
      window.fbq('trackSingleCustom', pixel, telegram ? 'TelegramClick' : 'GameClaimClick', info);
    }
  }, true);

  function startMeta() {
    if (startedFB || !/^\d+$/.test(pixel)) return;
    startedFB = true;
    if (!window.fbq) {
      const fbq = window.fbq = function () {
        if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments);
        else fbq.queue.push(arguments);
      };
      window._fbq ||= fbq;
      fbq.push = fbq;
      fbq.loaded = true;
      fbq.version = '2.0';
      fbq.queue = [];
      load('https://connect.facebook.net/en_US/fbevents.js');
    }
    window.fbq('init', pixel);
    window.fbq('trackSingle', pixel, 'PageView');
  }

  function apply(next) {
    choice = next;
    clearTimeout(timer);
    if (next && !blockedStorage) {
      // Browser timers are limited to about 24 days.
      timer = setTimeout(sync, Math.min(86400000, Math.max(1, next.time + lifetime - Date.now())));
    }
    if (!live) return;
    const stopGA = startedGA && !next?.analytics;
    const stopFB = startedFB && !next?.marketing;
    window[gaOff] = !next?.analytics;
    if (stopGA) window.gtag('consent', 'update', {analytics_storage:'denied'});
    if (stopFB) window.fbq('consent', 'revoke');
    if (!next?.analytics) clearCookies(/^(_ga(?:_[\w-]+)?|_gid|_gat(?:_[\w-]+)?)$/);
    if (!next?.marketing) clearCookies(/^_fb[pc]$/);
    // Unload previously authorised third-party code, including its event handlers.
    if (stopGA || stopFB) {
      location.reload();
      return;
    }
    if (policy) return;
    if (next?.analytics) startAnalytics();
    watchFocus();
    if (next?.marketing) startMeta();
  }

  function details(open) {
    options.hidden = !open;
    save.hidden = !open;
    expand.hidden = open;
    expand.setAttribute('aria-expanded', String(open));
    box.classList.toggle('is-expanded', open);
  }

  function show(settings) {
    editing = settings;
    box.querySelector('.zd-close').setAttribute('aria-label', settings ? 'Закрыть без изменений' : 'Продолжить без аналитики и рекламы');
    ga.checked = !!choice?.analytics;
    fb.checked = !!choice?.marketing && !gpc;
    fb.disabled = gpc;
    box.querySelector('.zd-gpc').hidden = !gpc;
    yes.textContent = gpc ? 'Разрешить аналитику' : 'Принять все';
    details(settings);
    if (!box.open) box.showModal();
    box.querySelector('h2').focus({preventScroll:true});
    box.scrollTop = 0;
  }

  function decide(value) {
    const next = empty();
    next.analytics = value === 'yes' || (value === 'save' && ga.checked);
    next.marketing = !gpc && (value === 'yes' || (value === 'save' && fb.checked));
    try {
      localStorage.setItem(key, JSON.stringify(next));
      blockedStorage = false;
    } catch {
      blockedStorage = true;
      try { localStorage.removeItem(key); } catch {}
    }
    try { localStorage.removeItem('zd.meta.consent.v1'); } catch {}
    box.close();
    apply(next);
  }

  function sync() {
    if (blockedStorage) return;
    const next = stored();
    if (next && box.open && (!choice || choice.time !== next.time)) box.close();
    apply(next);
    if (!next && !policy && !box.open) show(false);
  }

  expand.onclick = () => { details(true); ga.focus({preventScroll:true}); box.scrollTop = 0; };
  form.onsubmit = event => {
    event.preventDefault();
    decide(event.submitter?.value || 'no');
  };
  box.oncancel = event => {
    event.preventDefault();
    if (editing || policy) box.close();
    else decide('no');
  };
  box.querySelector('.zd-close').onclick = () => {
    if (editing || policy) box.close();
    else decide('no');
  };
  for (const button of document.querySelectorAll('[data-cookie-settings]')) {
    button.hidden = false;
    button.onclick = () => show(true);
  }
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) { blockedStorage = false; sync(); }
  });
  window.addEventListener('pageshow', event => { if (event.persisted) sync(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && choice && !blockedStorage) sync(); });
  sync();
})();

// First-party audience estimate. No cookies, storage, full URLs or click IDs.
(() => {
  'use strict';
  if (self !== top || location.origin !== 'https://zerodrop.download' ||
      document.body.hasAttribute('data-privacy-page') || navigator.webdriver ||
      navigator.doNotTrack === '1' || navigator.globalPrivacyControl ||
      typeof fetch !== 'function' || window.zdVisitStarted) return;
  window.zdVisitStarted = true;
  const endpoint = 'https://zd-visits-72f1.losemuertos1.workers.dev/';
  const params = new URLSearchParams(location.search);
  const check = params.get('zd-counter-test') === '1' ? '?check=1' : '';
  let from = '';
  try { from = new URL(document.referrer).hostname; } catch {}
  const meta = !!params.get('fbclid') || /^(fb|ig|facebook|instagram|meta|facebook_ads|fb_ads)$/i.test(params.get('utm_source') || '') ||
    /(^|\.)(facebook\.com|instagram\.com|fb\.com|messenger\.com)$/.test(from);
  const send = (path, body) => fetch(endpoint + path + check, {
    method:'POST', mode:'cors', body, keepalive:true, credentials:'omit', referrerPolicy:'no-referrer', redirect:'error'
  });
  const visible = () => document.visibilityState === 'visible' && !document.prerendering;
  let token = '', issued = 0, pending = false, interacted = false, viewed = false;
  let lastAction = -Infinity, timer, actionTimer, viewDue = 0;
  function record(action) {
    if (!token || !visible()) return;
    if (action) {
      if (performance.now() - lastAction < 55000) return;
      lastAction = performance.now();
    } else if (viewed) return;
    viewed = true;
    clearTimeout(timer);
    send('visit', (action ? 'a.' : 'v.') + token).catch(() => {});
  }
  function schedule() {
    if (!visible()) return;
    const now = performance.now();
    if (token && now - issued >= 1700000) token = '';
    if (!token) {
      if (pending) return;
      pending = true;
      send('open', meta ? '1' : '0').then(r => r.status === 200 ? r.text() : '').then(value => {
        pending = false;
        if (!/^\d{13}\.[01]\.[a-f0-9]{8}\.[a-f0-9]{32}$/.test(value)) return;
        token = value;
        issued = performance.now();
        schedule();
      }).catch(() => { pending = false; });
      return;
    }
    if (interacted) {
      clearTimeout(actionTimer);
      if (now - issued >= 350) record(true);
      else actionTimer = setTimeout(() => record(true), 360 - (now - issued));
    } else if (!viewed) {
      clearTimeout(timer);
      timer = setTimeout(() => record(false), Math.max(0, viewDue - now, issued + 2500 - now));
    }
  }
  function onInput(event) {
    if (!event.isTrusted || !visible() || !document.hasFocus() ||
        (event.type === 'keydown' && (event.repeat || event.isComposing)) ||
        performance.now() - lastAction < 55000) return;
    interacted = true;
    schedule();
  }
  function change() {
    clearTimeout(timer);
    clearTimeout(actionTimer);
    interacted = false;
    if (!visible()) return;
    viewDue = performance.now() + 3000;
    if (!viewed) schedule();
  }
  for (const kind of ['pointerdown','touchstart','wheel','keydown','click']) {
    document.addEventListener(kind,onInput,{capture:true, passive:true});
  }
  document.addEventListener('visibilitychange',change);
  document.addEventListener('prerenderingchange',change);
  window.addEventListener('pageshow',e => { if (e.persisted) change(); });
  change();
})();
