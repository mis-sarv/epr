/* ════════════════════════════════════════════════════════════════════
   LAUNCHER › GESTURES (2026-12-04)
   ────────────────────────────────────────────────────────────────────
   1. SWIPE on the home screen (touch screens):
        - pull down at the top of the page   = refresh (the page loads again),
        - swipe up from the bottom edge       = the app search (launcher-find.js),
        - swipe left / right                  = next / previous app on the wheel (Wheel view only).
      Not inside a popup / sheet / box, never from the outer 24 px of the screen (Android's own Back gesture lives
      there; Back itself is handled by offline-sync.js › ANDROID BACK + the APK).
   2. DRAW TO OPEN: the pen button in the search bar, or a long press (0.6 s) on an empty part of the home screen,
      opens a drawing pad. The user TEACHES a shape for an app once (Teach: pick the app, draw it twice), then
      drawing that shape opens the app. Shapes are this user's own, on this device (localStorage
      sarv_gestures_v1:<user id>). Matching = a $1-style recogniser without rotation (the strokes joined, 64 points,
      scaled, compared point by point; also the other way round); best score ≥ MATCH opens it, else "Not recognised".
   3. APP ICON SHORTCUTS (APK with SarvAlarm.setShortcuts, see MainActivity): the 4 apps this user opens most on
      this device (counted when a home button is tapped: localStorage sarv_app_use_v1) are put on the phone's
      long-press menu of the SARV icon; logged out = the list is emptied.
   An app is opened by a click on its own home button flagged __lsFind (the wheel lets it through), exactly like
   the search does. Plain classic script after launcher-find.js; reads LAST_HOME_USER of launcher.html.
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.top !== window || window.__lgOn) return;
  window.__lgOn = true;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var K_USE = 'sarv_app_use_v1', K_SC = 'sarv_shortcuts_sent_v1', MATCH = 0.78, EDGE = 24;
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { } return null; }
  function homeOn() { var h = $('homeWrap'); return !!(h && h.style.display === 'block') && !document.querySelector('.ls-lock,.ls-saver'); }
  function userId() { try { return (typeof LAST_HOME_USER !== 'undefined' && LAST_HOME_USER && LAST_HOME_USER.id) || ''; } catch (e) { return ''; } }
  function busyUi(t) { return !!(t && t.closest && t.closest('input,textarea,select,button,a,.ls-sheet,.ls-scrim,.lf-wrap,.lg-pad,[role="dialog"],.sarv-ov,#themeBtn,.view-btn,.car-bar')); }

  /* ── the home buttons (also those moved into the All Approvals popup) ── */
  function tiles() {
    var out = [], seen = [];
    ['appGrid', 'apList'].forEach(function (id) {
      var box = $(id); if (!box) return;
      [].forEach.call(box.querySelectorAll('a.app'), function (el) {
        if (seen.indexOf(el) >= 0) return; seen.push(el);
        var t = el.querySelector('.t'), name = (t ? t.textContent : el.textContent).trim();
        if (name) out.push({ el: el, name: name, key: keyOf(el), ico: el.querySelector('.tile') });
      });
    });
    return out;
  }
  // the query is part of the key: FMS Unit 1 / Unit 2 are fms-tracking.html?unit=1 / ?unit=2, three different buttons of one page
  function keyOf(el) { return el.id ? '#' + el.id : (el.getAttribute('href') || ''); }
  function byKey(k) { var l = tiles(); for (var i = 0; i < l.length; i++) if (l[i].key === k) return l[i]; return null; }
  function openTile(el) {
    if (!el) return;
    var ev = new MouseEvent('click', { bubbles: true, cancelable: true, view: window });
    ev.__lsFind = true; el.dispatchEvent(ev);
  }

  /* ── 3. usage counts + the phone's icon shortcuts ── */
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('#appGrid a.app, #apList a.app'); if (!a) return;
    var u = {}; try { u = JSON.parse(ls(K_USE) || '{}') || {}; } catch (x) { }
    var k = keyOf(a); u[k] = { n: ((u[k] && u[k].n) || 0) + 1, t: Date.now() };
    ls(K_USE, JSON.stringify(u));
  }, true);
  var SA = null;
  function plugin() {
    if (SA !== null) return SA;
    var C = window.Capacitor;
    SA = (C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.SarvAlarm) || false;
    return SA;
  }
  var scTimer = null, scOk = null;
  function shortcutsSoon() { clearTimeout(scTimer); scTimer = setTimeout(sendShortcuts, 1500); }
  function sendShortcuts() {
    var P = plugin(); if (!P) return;
    var go = function () {
      var items = [];
      if (homeOn()) {
        var u = {}; try { u = JSON.parse(ls(K_USE) || '{}') || {}; } catch (x) { }
        var list = tiles().filter(function (t) { var h = t.el.getAttribute('href') || ''; return h.indexOf('?') < 0 && /^[A-Za-z0-9_.\-]+\.html(#[A-Za-z0-9_\-\/]*)?$/.test(h); });   // a button with a query (FMS Unit 1 / 2) is no phone-icon shortcut: the shortcut opens the plain page
        list.forEach(function (t, i) { t.i = i; t.n = (u[t.key] && u[t.key].n) || 0; });
        list.sort(function (a, b) { return b.n - a.n || a.i - b.i; });
        items = list.slice(0, 4).map(function (t) {
          return { id: t.key.replace(/[^A-Za-z0-9]+/g, '_').slice(0, 40), label: t.name, page: (t.el.getAttribute('href') || '').replace(/\?.*$/, '') };
        });
      } else if (ls('sarv_sso_token')) return;            // a login screen while still logged in: leave them
      var sig = JSON.stringify(items);
      if (ls(K_SC) === sig) return;
      P.setShortcuts({ items: items }).then(function () { ls(K_SC, sig); }).catch(function () { });
    };
    if (scOk === true) return go();
    if (scOk === false) return;
    P.info().then(function (i) { scOk = !!(i && i.shortcuts); if (scOk) go(); }).catch(function () { scOk = false; });
  }

  /* ── 1. swipes ── */
  var CSS = ''
    + '.lg-ptr{position:fixed;left:50%;top:calc(10px + env(safe-area-inset-top));transform:translate(-50%,-60px);z-index:7950;'
    + 'padding:7px 14px;border-radius:999px;background:var(--bg);border:1px solid var(--hairline-s);color:var(--txt);font-size:12px;font-weight:700;'
    + 'box-shadow:0 10px 30px -10px rgba(0,0,0,.5);transition:transform .15s;pointer-events:none}'
    + '.lg-pen{flex:0 0 auto;width:34px;height:34px;border-radius:50%;border:0;background:transparent;color:var(--txt-3);cursor:pointer;'
    + 'display:flex;align-items:center;justify-content:center}.lg-pen:hover{color:var(--accent)}'
    + '.lg-pad{position:fixed;inset:0;z-index:8100;display:flex;flex-direction:column;background:var(--bg);color:var(--txt);'
    + 'padding:calc(12px + env(safe-area-inset-top)) 16px calc(14px + env(safe-area-inset-bottom));animation:lgIn .2s ease-out}'
    + '@keyframes lgIn{from{opacity:0}to{opacity:1}}'
    + '.lg-top{display:flex;align-items:center;gap:8px;margin-bottom:8px}.lg-top h3{flex:1;margin:0;font-size:16px;font-weight:800}'
    + '.lg-btn{min-height:40px;padding:0 14px;border-radius:12px;border:1px solid var(--hairline-s);background:var(--surface-2);color:var(--txt);'
    + 'font:inherit;font-size:13px;font-weight:700;cursor:pointer}.lg-btn.pri{background:#2563eb;border-color:#2563eb;color:#fff}'
    + '.lg-x{width:40px;padding:0;font-size:16px}'
    + '.lg-msg{min-height:22px;font-size:13px;font-weight:700;color:var(--txt-2);text-align:center;margin:4px 0}.lg-msg.bad{color:var(--err-tx)}.lg-msg.ok{color:var(--ok)}'
    + '.lg-cv{flex:1;min-height:200px;width:100%;border-radius:18px;border:1px dashed var(--hairline-s);background:var(--surface);touch-action:none;cursor:crosshair}'
    + '.lg-list{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;max-height:28vh;overflow:auto}'
    + '.lg-chip{display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:999px;background:var(--surface-2);border:1px solid var(--hairline);font-size:12px;font-weight:700}'
    + '.lg-chip svg{width:16px;height:16px}.lg-chip button{border:0;background:transparent;color:var(--txt-3);cursor:pointer;font-size:13px;padding:0 0 0 2px}'
    + '.lg-pick{flex:1;overflow:auto;display:flex;flex-direction:column;gap:6px}'
    + '.lg-pick button{display:flex;align-items:center;gap:10px;min-height:48px;padding:6px 12px;border-radius:12px;border:1px solid var(--hairline);'
    + 'background:var(--surface);color:var(--txt);font:inherit;font-size:14px;font-weight:700;text-align:left;cursor:pointer}'
    + '.lg-pick button svg{width:20px;height:20px}.lg-pick button small{margin-left:auto;font-weight:600;color:var(--txt-3)}'
    + '@media (prefers-reduced-motion: reduce){.lg-pad{animation:none}}';
  var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

  var ptr = document.createElement('div'); ptr.className = 'lg-ptr'; ptr.textContent = 'Pull to refresh';
  var sw = null;
  function scrollTop() { var s = document.scrollingElement || document.documentElement; return s.scrollTop || window.scrollY || 0; }
  document.addEventListener('touchstart', function (e) {
    sw = null;
    if (!homeOn() || e.touches.length !== 1 || document.querySelector('.lg-pad')) return;
    var t = e.touches[0], x = t.clientX, y = t.clientY;
    if (x < EDGE || x > window.innerWidth - EDGE) return;       // Android's Back gesture area
    var target = e.target;
    var inWheel = !!(target.closest && target.closest('#appGrid.carousel'));
    if (busyUi(target) && !inWheel) return;
    sw = { x: x, y: y, t: Date.now(), top: scrollTop() <= 0 && !inWheel, bottom: y > window.innerHeight - 90, wheel: inWheel, pulled: 0 };
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!sw || e.touches.length !== 1) return;
    var t = e.touches[0], dy = t.clientY - sw.y, dx = t.clientX - sw.x;
    if (sw.top && dy > 0 && Math.abs(dx) < dy) {
      if (!ptr.isConnected) document.body.appendChild(ptr);
      sw.pulled = dy;
      var p = Math.min(dy * 0.5, 70);
      ptr.style.transform = 'translate(-50%,' + (p - 60) + 'px)';
      ptr.textContent = dy > 140 ? 'Release to refresh' : 'Pull to refresh';
    }
  }, { passive: true });
  document.addEventListener('touchend', function (e) {
    if (!sw) return;
    var t = e.changedTouches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y, fast = Date.now() - sw.t < 700, s = sw; sw = null;
    if (ptr.isConnected) {
      if (s.pulled > 140) { ptr.textContent = 'Refreshing…'; setTimeout(function () { location.reload(); }, 150); return; }
      ptr.style.transform = 'translate(-50%,-60px)'; setTimeout(function () { if (ptr.isConnected) ptr.remove(); }, 200);
    }
    if (s.bottom && dy < -50 && Math.abs(dx) < 60 && fast) { if (window.LauncherFind) window.LauncherFind.open(); return; }
    if (fast && Math.abs(dx) > 60 && Math.abs(dy) < 45) {
      var g = $('appGrid');
      if (g && g.classList.contains('carousel'))
        g.dispatchEvent(new KeyboardEvent('keydown', { key: dx < 0 ? 'ArrowDown' : 'ArrowUp', bubbles: true, cancelable: true }));
    }
  }, { passive: true });

  /* ── 2. draw to open ── */
  function gKey() { return 'sarv_gestures_v1:' + (userId() || 'x'); }
  function gLoad() { try { var l = JSON.parse(ls(gKey()) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
  function gSave(l) { ls(gKey(), JSON.stringify(l)); }

  // $1-style recogniser (no rotation: an "L" and a "7" stay different)
  var N = 64, SIZE = 250, HALF_DIAG = 0.5 * Math.sqrt(2 * SIZE * SIZE);
  function pathLen(p) { var d = 0; for (var i = 1; i < p.length; i++) d += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); return d; }
  function resample(pts) {
    var I = pathLen(pts) / (N - 1), D = 0, out = [{ x: pts[0].x, y: pts[0].y }], p = pts.map(function (q) { return { x: q.x, y: q.y }; });
    if (!(I > 0)) return null;
    for (var i = 1; i < p.length; i++) {
      var d = Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
      if (D + d >= I) {
        var q = { x: p[i - 1].x + ((I - D) / d) * (p[i].x - p[i - 1].x), y: p[i - 1].y + ((I - D) / d) * (p[i].y - p[i - 1].y) };
        out.push(q); p.splice(i, 0, q); D = 0;
      } else D += d;
    }
    while (out.length < N) out.push({ x: p[p.length - 1].x, y: p[p.length - 1].y });
    return out.slice(0, N);
  }
  function normalise(strokes) {
    var pts = []; strokes.forEach(function (s) { pts = pts.concat(s); });
    if (pts.length < 6) return null;
    var r = resample(pts); if (!r) return null;
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    r.forEach(function (q) { minX = Math.min(minX, q.x); minY = Math.min(minY, q.y); maxX = Math.max(maxX, q.x); maxY = Math.max(maxY, q.y); });
    var sc = SIZE / Math.max(maxX - minX, maxY - minY, 1);   // one scale for both sides: a line stays a line
    var cx = 0, cy = 0;
    r = r.map(function (q) { return { x: (q.x - minX) * sc, y: (q.y - minY) * sc }; });
    r.forEach(function (q) { cx += q.x; cy += q.y; }); cx /= N; cy /= N;
    return r.map(function (q) { return { x: Math.round((q.x - cx) * 10) / 10, y: Math.round((q.y - cy) * 10) / 10 }; });
  }
  function dist(a, b) { var d = 0; for (var i = 0; i < N; i++) d += Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y); return d / N; }
  function score(a, b) { return 1 - Math.min(dist(a, b), dist(a, b.slice().reverse())) / HALF_DIAG; }
  function recognise(pts) {
    var best = null;
    gLoad().forEach(function (g) { (g.samples || []).forEach(function (s) { var v = score(pts, s); if (!best || v > best.score) best = { g: g, score: v }; }); });
    return best;
  }
  window.LauncherGestures = { _normalise: normalise, _recognise: recognise, _score: score, open: function () { openPad(); } };

  var PAD = null;
  function icoOf(k) { var t = byKey(k); return t && t.ico ? t.ico.innerHTML : ''; }
  function closePad() { if (PAD) { PAD.el.remove(); PAD = null; } }
  function openPad(mode) {
    closePad();
    var el = document.createElement('div'); el.className = 'lg-pad'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Draw to open an app');
    document.body.appendChild(el);
    PAD = { el: el, mode: mode || 'draw', strokes: [], cur: null, timer: null, teach: null };
    paintPad();
  }
  function paintPad() {
    var P = PAD; if (!P) return;
    var list = gLoad();
    if (P.mode === 'pick') {
      var ts = tiles(), have = {}; list.forEach(function (g) { have[g.key] = 1; });
      P.el.innerHTML = '<div class="lg-top"><h3>Teach a shape: choose the app</h3><button type="button" class="lg-btn lg-x" data-lg="close" aria-label="Close">✕</button></div>'
        + '<div class="lg-pick">' + ts.map(function (t, i) {
          return '<button type="button" data-lg-pick="' + i + '" style="--a:' + esc(t.el.style.getPropertyValue('--a') || 'var(--accent)') + '"><span style="color:var(--a)">' + (t.ico ? t.ico.innerHTML : '') + '</span>' + esc(t.name) + (have[t.key] ? '<small>has a shape (replace)</small>' : '') + '</button>';
        }).join('') + '</div>';
      P.el.querySelectorAll('[data-lg-pick]').forEach(function (b) {
        b.addEventListener('click', function () { var t = ts[+b.getAttribute('data-lg-pick')]; P.mode = 'teach'; P.teach = { key: t.key, name: t.name, samples: [] }; paintPad(); });
      });
    } else {
      var teach = P.mode === 'teach';
      P.el.innerHTML = '<div class="lg-top"><h3>' + (teach ? 'Draw the shape for ' + esc(P.teach.name) + ' (' + (P.teach.samples.length + 1) + ' of 2)' : 'Draw to open an app') + '</h3>'
        + (teach ? '' : '<button type="button" class="lg-btn" data-lg="teach">Teach a shape</button>')
        + '<button type="button" class="lg-btn lg-x" data-lg="close" aria-label="Close">✕</button></div>'
        + '<div class="lg-msg" id="lgMsg">' + (teach ? 'Draw it the way you will draw it later.' : list.length ? 'Draw one of your shapes below.' : 'No shapes yet. Press "Teach a shape" to make your first one.') + '</div>'
        + '<canvas class="lg-cv" id="lgCv"></canvas>'
        + (teach || !list.length ? '' : '<div class="lg-list">' + list.map(function (g, i) {
          return '<span class="lg-chip"><svg viewBox="-130 -130 260 260" aria-hidden="true"><polyline fill="none" stroke="currentColor" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" points="'
            + (g.samples[0] || []).map(function (q) { return q.x + ',' + q.y; }).join(' ') + '"/></svg>' + esc(g.name)
            + '<button type="button" data-lg-del="' + i + '" aria-label="Delete the shape of ' + esc(g.name) + '">✕</button></span>';
        }).join('') + '</div>');
      P.el.querySelectorAll('[data-lg-del]').forEach(function (b) {
        b.addEventListener('click', function () { var l = gLoad(); l.splice(+b.getAttribute('data-lg-del'), 1); gSave(l); paintPad(); });
      });
      wireCanvas();
    }
    P.el.querySelectorAll('[data-lg]').forEach(function (b) {
      b.addEventListener('click', function () { var w = b.getAttribute('data-lg'); if (w === 'close') closePad(); else if (w === 'teach') { P.mode = 'pick'; paintPad(); } });
    });
  }
  function say(t, cls) { var m = $('lgMsg'); if (m) { m.textContent = t; m.className = 'lg-msg' + (cls ? ' ' + cls : ''); } }
  function wireCanvas() {
    var P = PAD, cv = $('lgCv'); if (!cv) return;
    var dpr = window.devicePixelRatio || 1, r = cv.getBoundingClientRect();
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    var ctx = cv.getContext && cv.getContext('2d'); if (!ctx) { say('Drawing is not possible in this browser.', 'bad'); return; }
    ctx.scale(dpr, dpr); ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#38bdf8';
    P.strokes = [];
    var pos = function (e) { var b = cv.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
    cv.addEventListener('pointerdown', function (e) {
      e.preventDefault(); clearTimeout(P.timer); try { cv.setPointerCapture(e.pointerId); } catch (x) { }
      var p = pos(e); P.cur = [p]; ctx.beginPath(); ctx.moveTo(p.x, p.y);
    });
    cv.addEventListener('pointermove', function (e) {
      if (!P.cur) return; var p = pos(e), l = P.cur[P.cur.length - 1];
      if (Math.hypot(p.x - l.x, p.y - l.y) < 2) return;
      P.cur.push(p); ctx.lineTo(p.x, p.y); ctx.stroke();
    });
    var up = function () {
      if (!P.cur) return; if (P.cur.length > 1) P.strokes.push(P.cur); P.cur = null;
      clearTimeout(P.timer); P.timer = setTimeout(done, 700);   // a little time for a second stroke (T, X …)
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    function clear() { ctx.clearRect(0, 0, cv.width, cv.height); P.strokes = []; }
    function done() {
      var pts = normalise(P.strokes);
      if (!pts) { say('Draw a bigger shape.', 'bad'); clear(); return; }
      if (P.mode === 'teach') {
        P.teach.samples.push(pts);
        if (P.teach.samples.length < 2) { say('Good. Draw the same shape once more.', 'ok'); clear(); var h = P.el.querySelector('h3'); if (h) h.textContent = 'Draw the shape for ' + P.teach.name + ' (2 of 2)'; return; }
        var others = gLoad().filter(function (g) { return g.key !== P.teach.key; });
        var clash = null; others.forEach(function (g) { (g.samples || []).forEach(function (s) { if (score(pts, s) >= MATCH + 0.06) clash = g; }); });
        if (clash) { say('This looks too much like the shape of ' + clash.name + '. Try a different shape.', 'bad'); P.teach.samples = []; clear(); return; }
        others.push({ key: P.teach.key, name: P.teach.name, samples: P.teach.samples, at: Date.now() });
        gSave(others); P.mode = 'draw'; P.teach = null; paintPad(); say('Saved. Draw it any time to open the app.', 'ok');
        return;
      }
      var best = recognise(pts);
      if (best && best.score >= MATCH) {
        var t = byKey(best.g.key);
        if (!t) { say(best.g.name + ' is not on your home screen now.', 'bad'); clear(); return; }
        say('Opening ' + t.name + '…', 'ok');
        setTimeout(function () { closePad(); openTile(t.el); }, 250);
      } else { say(gLoad().length ? 'Not recognised. Try again, or teach this shape.' : 'No shapes yet. Press "Teach a shape".', 'bad'); setTimeout(clear, 600); }
    }
  }

  // the pen button in the search bar + a long press on an empty part of the home screen
  function addPen() {
    var bar = document.querySelector('.lf-bar'); if (!bar || bar.querySelector('.lg-pen')) return !!bar;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'lg-pen'; b.setAttribute('aria-label', 'Draw to open an app'); b.title = 'Draw to open an app';
    b.innerHTML = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21c3-1 5-3 7-5"/><path d="M14.5 5.5l4 4L9 19l-4.5 1 1-4.5z"/></svg>';
    b.addEventListener('click', function () { openPad(); });
    var x = bar.querySelector('.lf-x'); bar.insertBefore(b, x || null);
    return true;
  }
  var lp = null;
  document.addEventListener('pointerdown', function (e) {
    if (!homeOn() || e.pointerType === 'mouse' || busyUi(e.target) || (e.target.closest && e.target.closest('a.app,#appGrid.carousel'))) return;
    var x = e.clientX, y = e.clientY;
    if (x < EDGE || x > window.innerWidth - EDGE) return;
    lp = { x: x, y: y, t: setTimeout(function () { lp = null; if (navigator.vibrate) try { navigator.vibrate(15); } catch (z) { } openPad(); }, 600) };
  });
  var lpStop = function (e) { if (!lp) return; if (e.type !== 'pointermove' || Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) { clearTimeout(lp.t); lp = null; } };
  ['pointermove', 'pointerup', 'pointercancel', 'scroll'].forEach(function (ev) { document.addEventListener(ev, lpStop, true); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && PAD) { e.preventDefault(); closePad(); } });

  function start() {
    if (!addPen()) { var n = 0, iv = setInterval(function () { if (addPen() || ++n > 40) clearInterval(iv); }, 250); }
    var g = $('appGrid');
    if (g && window.MutationObserver) new MutationObserver(shortcutsSoon).observe(g, { childList: true });
    var h = $('homeWrap');
    if (h && window.MutationObserver) new MutationObserver(function () { shortcutsSoon(); if (!homeOn()) closePad(); }).observe(h, { attributes: true, attributeFilter: ['style'] });
    shortcutsSoon();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
