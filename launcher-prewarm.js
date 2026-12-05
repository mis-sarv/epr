/* ════════════════════════════════════════════════════════════════════
   LAUNCHER › BACKGROUND PRE-WARM (2026-12-05)
   ────────────────────────────────────────────────────────────────────
   So the user does NOT have to open each app once for offline use: when the launcher is open online, every
   allowed app page is loaded ONCE in a hidden off-screen iframe, in turn. Each app then runs its OWN load there
   — which fills the shared offline cache (offline-sync.js › IndexedDB sarv_offline) and the app's own stores
   (e.g. design-frames downloads its photos into df_img). Same origin = the same IndexedDB, so what the hidden
   iframe caches is exactly what the real open reads later, offline. The session itself is cached by the launcher
   (sarv_sso_user_v1), so the apps' gates pass offline too.

   Safe + light on purpose:
     • top window only (an app that ever lands in an iframe never starts another pre-warm → no recursion),
     • ONE app at a time, a short dwell after each loads, a hard cap per app and on the count,
     • at most once every PREWARM_GAP (6 h; the launcher calls it on every home draw, the throttle makes it a no-op),
     • only online, skipped on a very slow link (2g) and while the page is hidden,
     • it only makes each app do its normal READ-on-load; no app writes on load, so nothing is created.
   window.sarvPrewarm(pages) — pages = the allowed app hrefs the launcher passes (Auth-only / heavy apps left out).
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  try { if (window.top !== window) return; } catch (e) { return; }   // never inside an iframe
  if (window.sarvPrewarm) return;

  var AT_KEY = 'sarv_prewarm_at_v1', GAP = 6 * 3600 * 1000;   // at most once every 6 hours
  var DWELL = 9000;        // after an app's load event, let its data / photos cache for this long
  var HARD = 22000;        // never hold one app longer than this (a page that never fires load)
  var MAX = 40;            // never pre-warm more pages than this in one run
  var started = false;

  function tok() { try { return localStorage.getItem('sarv_sso_token') || ''; } catch (e) { return ''; } }
  function slowLink() { try { var c = navigator.connection; return !!(c && /(^|-)2g$/.test(c.effectiveType || '')); } catch (e) { return false; } }

  window.sarvPrewarm = function (pages) {
    if (started || !Array.isArray(pages) || !pages.length) return;
    if (!tok() || navigator.onLine === false || slowLink()) return;
    var last = 0; try { last = +localStorage.getItem(AT_KEY) || 0; } catch (e) {}
    if (Date.now() - last < GAP) return;
    started = true;
    try { localStorage.setItem(AT_KEY, String(Date.now())); } catch (e) {}   // mark now, so a reload does not restart it

    var list = pages.slice(0, MAX);
    var box = document.createElement('div');
    box.setAttribute('aria-hidden', 'true');
    box.style.cssText = 'position:fixed;left:-99999px;top:-99999px;width:390px;height:720px;opacity:0;pointer-events:none;overflow:hidden;';
    (document.body || document.documentElement).appendChild(box);

    var i = 0;
    function finish() { try { box.remove(); } catch (e) {} started = false; }
    function next() {
      if (i >= list.length) return finish();
      if (navigator.onLine === false) return finish();              // lost the network: stop
      if (document.hidden) { setTimeout(next, 4000); return; }      // launcher not on screen: wait, do not waste data
      var href = list[i++];
      var fr = document.createElement('iframe');
      fr.setAttribute('aria-hidden', 'true');
      fr.setAttribute('tabindex', '-1');
      fr.style.cssText = 'width:390px;height:720px;border:0;';
      var done = false;
      function go() { if (done) return; done = true; clearTimeout(hard); try { fr.src = 'about:blank'; } catch (e) {} try { box.removeChild(fr); } catch (e) {} setTimeout(next, 500); }
      var hard = setTimeout(go, HARD);
      fr.addEventListener('load', function () { setTimeout(go, DWELL); });   // loaded: dwell for its data, then next
      try { fr.src = href; } catch (e) { go(); }
      box.appendChild(fr);
    }
    next();
  };
})();
