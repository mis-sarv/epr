/* "Install to Home Screen" popup of the launcher, for a PHONE / TABLET BROWSER only.
 *
 * Not shown on a computer, inside the Android APK, when the page is already running from the home screen, or on the
 * Lock screen. "Not now" hides it for one day.
 * A browser never installs by itself: it needs a tap. Android Chrome gives us beforeinstallprompt, so the Install
 * button opens its own install box. iPhone / iPad have no such thing, so the popup shows the two steps instead.
 * Loaded in <head> (not deferred): beforeinstallprompt can fire before the page is ready.
 */
(function () {
  'use strict';
  var LATER = 'sarv_pwa_later', DONE = 'sarv_pwa_installed', DAY = 24 * 60 * 60 * 1000;
  var get = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var set = function (k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { } };

  try { if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) return; } catch (e) { }
  if (window.top !== window || !/^https?:$/.test(location.protocol)) return;
  var ua = navigator.userAgent || '';
  var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (!ios && !/Android|Mobile/.test(ua)) return;
  if (navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches)) return;
  var inApp = /FBAN|FBAV|Instagram|Line\/|; wv\)/.test(ua);   // a browser inside another app cannot install

  var prompt = null, box = null, closed = false;

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();          // our popup replaces the browser's own mini bar
    prompt = e;
    set(DONE, null);             // the browser offers it again = it is not installed (any more)
    if (box) paint(); else if (document.readyState !== 'loading') show();
  });
  window.addEventListener('appinstalled', function () { set(DONE, '1'); hide(); });

  // older browsers want a service worker before they offer the install (the same sw.js as the notifications)
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function () { });

  function allowed() {
    if (closed || get(DONE) === '1' || get('sarv_launcher_locked')) return false;
    return !(Date.now() - Number(get(LATER) || 0) < DAY);
  }

  function css() {
    var s = document.createElement('style');
    s.textContent = [
      '#sarvInstall{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:flex-end;justify-content:center;background:rgba(3,7,18,.6);padding:16px;padding-bottom:calc(16px + env(safe-area-inset-bottom,0px))}',
      '#sarvInstall .si-card{--c:#111a2e;--t:#eef2f8;--m:#9fb0c7;--l:rgba(255,255,255,.12);width:100%;max-width:420px;background:var(--c);color:var(--t);border:1px solid var(--l);border-radius:20px;padding:20px;font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;box-shadow:0 18px 50px rgba(0,0,0,.45);animation:siUp .28s ease-out}',
      '@keyframes siUp{from{transform:translateY(24px);opacity:0}to{transform:none;opacity:1}}',
      '@media (prefers-reduced-motion:reduce){#sarvInstall .si-card{animation:none}}',
      ':root[data-theme="light"] #sarvInstall .si-card{--c:#fff;--t:#0f172a;--m:#475569;--l:#e2e8f0}',
      '@media (prefers-color-scheme:light){:root:not([data-theme="dark"]) #sarvInstall .si-card{--c:#fff;--t:#0f172a;--m:#475569;--l:#e2e8f0}}',
      '#sarvInstall .si-top{display:flex;align-items:center;gap:14px}',
      '#sarvInstall img{width:56px;height:56px;border-radius:14px;background:#fff;flex:none}',
      '#sarvInstall h2{margin:0;font-size:17px;font-weight:700;color:var(--t)}',
      '#sarvInstall p,#sarvInstall ol{margin:10px 0 0;color:var(--m)}',
      '#sarvInstall ol{padding-left:20px}#sarvInstall li{margin:6px 0}#sarvInstall b{color:var(--t)}',
      '#sarvInstall svg{width:18px;height:18px;vertical-align:-4px;color:#38bdf8}',
      '#sarvInstall .si-btns{display:flex;gap:10px;margin-top:16px}',
      '#sarvInstall button{flex:1;min-height:46px;border-radius:12px;border:1px solid var(--l);background:transparent;color:var(--t);font:600 15px/1 inherit;cursor:pointer}',
      '#sarvInstall button.si-go{background:#2563eb;border-color:#2563eb;color:#fff}'
    ].join('');
    document.head.appendChild(s);
  }

  var SHARE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4M6 11H5v10h14V11h-1"/></svg>';

  function body() {
    if (prompt) return '<p>Open Sarv India apps with one tap, full screen, like a normal app.</p>';
    if (inApp) return '<p>This page is open inside another app. Open the link in <b>' + (ios ? 'Safari' : 'Chrome') + '</b> to install it.</p>';
    if (ios) return '<ol><li>Tap the <b>Share</b> button ' + SHARE + '</li><li>Choose <b>Add to Home Screen</b>, then <b>Add</b></li></ol>';
    return '<ol><li>Open the browser menu <b>&#8942;</b></li><li>Choose <b>Add to Home screen</b> or <b>Install app</b></li></ol>';
  }

  function paint() {
    var go = prompt ? '<button type="button" class="si-go" data-si="go">Install</button>'
      : inApp ? '<button type="button" class="si-go" data-si="copy">Copy link</button>' : '';
    box.innerHTML = '<div class="si-card" role="dialog" aria-modal="true" aria-labelledby="siTitle">' +
      '<div class="si-top"><img src="icons/icon-192.png" alt=""><h2 id="siTitle">Install Sarv India on your Home Screen</h2></div>' +
      body() +
      '<div class="si-btns"><button type="button" data-si="later">Not now</button>' + go + '</div></div>';
    var first = box.querySelector('.si-go') || box.querySelector('button');
    if (first) first.focus();
  }

  function hide() {
    if (box) { box.remove(); box = null; document.removeEventListener('focusin', keep); }
  }
  // the login box takes the cursor by itself; while the popup is open it stays here (no keyboard over it)
  function keep(e) {
    if (box && !box.contains(e.target)) { var b = box.querySelector('button'); if (e.target.blur) e.target.blur(); if (b) b.focus(); }
  }

  function click(e) {
    var b = e.target.closest ? e.target.closest('[data-si]') : null;
    if (!b) return;
    var what = b.getAttribute('data-si');
    if (what === 'later') { closed = true; set(LATER, String(Date.now())); hide(); }
    if (what === 'copy') {
      if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(function () { b.textContent = 'Copied'; }, function () { b.textContent = location.href; });
      else b.textContent = location.href;
    }
    if (what === 'go' && prompt) {
      var p = prompt; prompt = null;
      p.prompt();
      p.userChoice.then(function (c) {
        closed = true;
        if (c && c.outcome === 'accepted') set(DONE, '1'); else set(LATER, String(Date.now()));
        hide();
      });
    }
  }

  function show() {
    if (box || !allowed() || !document.body) return;
    css();
    box = document.createElement('div');
    box.id = 'sarvInstall';
    box.setAttribute('data-no-back-close', '');
    box.addEventListener('click', click);
    document.body.appendChild(box);
    paint();
    document.addEventListener('focusin', keep);
  }

  // a moment for beforeinstallprompt, so Android shows the Install button straight away
  function start() { setTimeout(show, 900); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
