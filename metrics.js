// Only the public site measures visits. Exclude the admin frame, redirects and local previews.
(() => {
  'use strict';
  if (self !== top || location.origin !== 'https://zerodrop.download') return;
  const id = document.currentScript.dataset.pixel;
  if (!/^\d+$/.test(id) || document.getElementById('zd-ad-choice')) return;

  const key = 'zd.meta.consent.v1';
  const read = () => { try { return localStorage.getItem(key); } catch { return null; } };
  let started = false;
  function apply(choice) {
    if (choice !== 'yes') {
      if (started) window.fbq('consent', 'revoke');
      return;
    }
    if (started) {
      window.fbq('consent', 'grant');
      return;
    }
    started = true;
    // Standard Meta browser queue. Do not fetch the SDK before the visitor opts in.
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
      const sdk = document.createElement('script');
      sdk.async = true;
      sdk.src = 'https://connect.facebook.net/en_US/fbevents.js';
      document.head.append(sdk);
    }
    window.fbq('init', id);
    window.fbq('trackSingle', id, 'PageView');
  }

  const styles = document.createElement('style');
  styles.textContent = [
    '#zd-ad-choice{display:flex;align-items:center;justify-content:space-between;gap:10px 24px;padding:14px 0;flex-wrap:wrap;font:450 14px/1.45 Golos,Arial,sans-serif;color:var(--text2,#cbd4e3)}',
    '#zd-ad-choice[hidden]{display:none}',
    '#zd-ad-choice p{flex:1 1 360px;margin:0;color:inherit;font:inherit}',
    '#zd-ad-choice a,.zd-ad-settings{text-decoration:underline;text-underline-offset:3px;color:inherit}',
    '#zd-ad-choice div{display:flex;gap:8px;flex-wrap:wrap}',
    '#zd-ad-choice button{border:0;border-radius:24px;min-height:40px;background:var(--card,#19263a);padding:8px 16px;color:var(--text,#fff1d9);font:600 14px Golos,Arial,sans-serif}',
    '.zd-ad-settings{display:block;margin:8px auto 32px;font:450 14px Golos,Arial,sans-serif;background:none;border:0;padding:10px;cursor:pointer;color:var(--text2,#cbd4e3)}',
    '@media(hover:hover){#zd-ad-choice button:hover,.zd-ad-settings:hover{color:var(--accent2,#ffb452)}}'
  ].join('\n');
  document.head.append(styles);
  const banner = document.createElement('aside');
  banner.id = 'zd-ad-choice';
  banner.className = 'frame';
  banner.setAttribute('aria-label', 'Рекламные файлы cookie');
  banner.innerHTML = '<p>Разрешить Meta Pixel использовать cookie и передавать в Meta данные о посещениях для оценки рекламы? <a href="https://www.facebook.com/privacy/policies/cookies/" target="_blank" rel="noopener noreferrer">Подробнее</a></p>' +
    '<div><button type="button" value="yes">Разрешить</button><button type="button" value="no">Отклонить</button></div>';
  const settings = document.createElement('button');
  settings.type = 'button';
  settings.className = 'zd-ad-settings';
  settings.textContent = 'Настройки рекламных cookie';
  settings.setAttribute('aria-controls', banner.id);
  document.querySelector('main').after(settings);
  function show(value) {
    banner.hidden = !value;
    settings.setAttribute('aria-expanded', String(value));
  }
  const choice = read();
  show(choice !== 'yes' && choice !== 'no' && !navigator.globalPrivacyControl);
  (document.querySelector('#home') || document.querySelector('header')).after(banner);
  apply(choice);
  let editing = false;
  settings.onclick = () => {
    editing = true;
    settings.before(banner);
    show(true);
    banner.querySelector('button').focus({preventScroll:true});
    banner.scrollIntoView({block:'nearest'});
  };
  banner.onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    try { localStorage.setItem(key,button.value); } catch {}
    show(false);
    if (editing) settings.focus({preventScroll:true});
    apply(button.value);
  };
  window.addEventListener('storage', event => {
    if (event.key !== key && event.key !== null) return;
    const value = read();
    show(!value && !navigator.globalPrivacyControl);
    apply(value);
  });
})();
