/* ════════════════════════════════════════════════════════════════════
   LAUNCHER: one full-screen PHOTO VIEWER with zoom for every approval (2026-12-24)
   window.LvPhotoZoom.open(list, index)   list = [src | {src, label}], index = the photo to start on
   Used by launcher-visitor.js (Gate Approvals), launcher-visout.js (Existing Visitor Pending),
   launcher-outwardreq.js (Outward GM approval) and launcher-framereq.js (Frame Approvals).
     Zoom   : mouse wheel / trackpad pinch at the pointer, two-finger pinch at the fingers,
              double-click / double-tap = 1x <-> 2.5x at that point, the − % + buttons, + / - / 0 keys. 1x to 6x.
     Move   : drag a zoomed photo (mouse or one finger).
     Photos : ‹ › buttons, ← / → keys, a swipe while not zoomed (only when there is more than one).
     Close  : the round X, Esc, a tap on the dark part while not zoomed.
   Only a CSS transform on the <img> changes: the photo itself is never touched. Own styles (#lvpz-css),
   so it needs no CSS file. Nothing else on the page is affected.
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.LvPhotoZoom) return;
  var CSS = ''
    + '.lvpz{position:fixed;inset:0;z-index:100500;background:rgba(0,0,0,.94);overflow:hidden;touch-action:none;opacity:0;transition:opacity .18s ease;-webkit-user-select:none;user-select:none}'
    + '.lvpz.in{opacity:1}'
    + '.lvpz img{position:absolute;left:0;top:0;transform-origin:0 0;max-width:none;max-height:none;will-change:transform;-webkit-user-drag:none;cursor:zoom-in}'
    + '.lvpz.zoomed img{cursor:grab}.lvpz.drag img{cursor:grabbing}'
    + '.lvpz-b{position:absolute;z-index:2;border:1px solid rgba(255,255,255,.3);background:rgba(0,0,0,.6);color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);font:600 15px -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif}'
    + '.lvpz-x{top:calc(12px + env(safe-area-inset-top,0px));right:calc(12px + env(safe-area-inset-right,0px));width:44px;height:44px;border-radius:50%}'
    + '.lvpz-x:hover{background:#dc2626;border-color:#dc2626}'
    + '.lvpz-nav{top:0;bottom:0;margin:auto 0;width:46px;height:64px;border-radius:14px;font-size:30px;line-height:1}'
    + '.lvpz-p{left:calc(10px + env(safe-area-inset-left,0px))}.lvpz-n{right:calc(10px + env(safe-area-inset-right,0px))}'
    + '.lvpz-bar{position:absolute;z-index:2;left:0;right:0;bottom:calc(14px + env(safe-area-inset-bottom,0px));display:flex;justify-content:center;gap:8px;pointer-events:none}'
    + '.lvpz-bar>*{pointer-events:auto}'
    + '.lvpz-z{position:static;height:40px;min-width:44px;border-radius:12px;padding:0 12px}'
    + '.lvpz-pct{min-width:72px}'
    + '.lvpz-cap{position:static;height:40px;border-radius:12px;padding:0 12px;cursor:default;max-width:46vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    + '.lvpz-b:focus-visible{outline:2px solid #fff;outline-offset:2px}'
    + '@media (prefers-reduced-motion:reduce){.lvpz{transition:none}}';
  function css() {
    if (document.getElementById('lvpz-css')) return;
    var s = document.createElement('style'); s.id = 'lvpz-css'; s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }
  var MIN = 1, MAX = 6, STEP = 1.25;

  function open(list, index) {
    list = (list || []).map(function (x) { return typeof x === 'string' ? { src: x } : x; }).filter(function (x) { return x && x.src; });
    if (!list.length) return;
    css();
    var n = Math.max(0, Math.min(list.length - 1, index | 0));
    var ov = document.createElement('div'); ov.className = 'lvpz';
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Photo');
    var many = list.length > 1;
    ov.innerHTML = '<img alt="">'
      + '<button type="button" class="lvpz-b lvpz-x" aria-label="Close photo" title="Close (Esc)"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>'
      + (many ? '<button type="button" class="lvpz-b lvpz-nav lvpz-p" aria-label="Previous photo" title="Previous (←)">‹</button><button type="button" class="lvpz-b lvpz-nav lvpz-n" aria-label="Next photo" title="Next (→)">›</button>' : '')
      + '<div class="lvpz-bar"><button type="button" class="lvpz-b lvpz-z lvpz-out" aria-label="Zoom out" title="Zoom out (−)">−</button>'
      + '<button type="button" class="lvpz-b lvpz-z lvpz-pct" aria-label="Fit to screen" title="Fit to screen (0)">100%</button>'
      + '<button type="button" class="lvpz-b lvpz-z lvpz-in" aria-label="Zoom in" title="Zoom in (+)">+</button>'
      + '<span class="lvpz-b lvpz-cap" hidden></span></div>';
    var im = ov.querySelector('img'), pct = ov.querySelector('.lvpz-pct'), cap = ov.querySelector('.lvpz-cap');
    var s = 1, tx = 0, ty = 0, fw = 0, fh = 0, nw = 0, nh = 0;   // scale over the fitted size, translate, fitted / natural size

    function W() { return ov.clientWidth || window.innerWidth; }
    function H() { return ov.clientHeight || window.innerHeight; }
    function fit() {   // the whole photo fitted to the screen (a small photo is enlarged too, as before)
      if (!nw || !nh) return;
      var k = Math.min(W() / nw, H() / nh);
      fw = nw * k; fh = nh * k;
      im.style.width = fw + 'px'; im.style.height = fh + 'px';
    }
    function clamp() {
      var w = fw * s, h = fh * s, vw = W(), vh = H();
      tx = w <= vw ? (vw - w) / 2 : Math.min(0, Math.max(vw - w, tx));
      ty = h <= vh ? (vh - h) / 2 : Math.min(0, Math.max(vh - h, ty));
    }
    function paint() {
      clamp();
      im.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + s + ')';
      pct.textContent = Math.round(s * 100) + '%';
      ov.classList.toggle('zoomed', s > 1.001);
    }
    function zoomAt(ns, cx, cy) {   // keep the point (cx, cy) of the screen where it is
      ns = Math.max(MIN, Math.min(MAX, ns));
      if (cx == null) { cx = W() / 2; cy = H() / 2; }
      var px = (cx - tx) / s, py = (cy - ty) / s;
      s = ns; tx = cx - px * s; ty = cy - py * s; paint();
    }
    function reset() { s = 1; tx = 0; ty = 0; fit(); paint(); }
    function show(i) {
      n = (i + list.length) % list.length;
      nw = nh = 0; im.style.opacity = '0';
      im.onload = function () { nw = im.naturalWidth; nh = im.naturalHeight; im.style.opacity = '1'; reset(); };
      im.src = list[n].src;
      var lb = list[n].label || '';
      cap.textContent = (many ? (n + 1) + ' / ' + list.length + (lb ? ' · ' : '') : '') + lb;
      cap.hidden = !cap.textContent;
      im.alt = lb || 'Photo';
    }

    // wheel / trackpad pinch: zoom at the pointer
    ov.addEventListener('wheel', function (e) {
      e.preventDefault();
      var f = Math.exp(-(e.deltaY || 0) * (e.ctrlKey ? 0.01 : 0.0022));
      zoomAt(s * f, e.clientX, e.clientY);
    }, { passive: false });

    // pointers: drag, pinch, double-tap, swipe, tap-to-close
    var pts = {}, pinch = null, drag = null, moved = false, lastTap = 0, swipe = null;
    ov.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('.lvpz-b')) return;
      try { ov.setPointerCapture(e.pointerId); } catch (x) {}
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(pts);
      moved = false;
      if (ids.length === 2) {
        var a = pts[ids[0]], b = pts[ids[1]];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: s, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
        drag = null; swipe = null;
      } else if (ids.length === 1) {
        drag = { x: e.clientX, y: e.clientY, tx: tx, ty: ty };
        swipe = s <= 1.001 ? { x: e.clientX, y: e.clientY } : null;
      }
    });
    ov.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId]) return;
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(pts);
      if (pinch && ids.length >= 2) {
        var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        zoomAt(pinch.s * d / pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2); moved = true; return;
      }
      if (drag) {
        var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
        if (s > 1.001) { tx = drag.tx + dx; ty = drag.ty + dy; ov.classList.add('drag'); paint(); }
      }
    });
    function up(e) {
      if (!pts[e.pointerId]) return;
      delete pts[e.pointerId];
      ov.classList.remove('drag');
      if (Object.keys(pts).length < 2) pinch = null;
      if (Object.keys(pts).length) return;
      if (swipe && many && s <= 1.001) {
        var dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4) { show(n + (dx < 0 ? 1 : -1)); drag = swipe = null; return; }
      }
      drag = swipe = null;
      if (moved || e.type === 'pointercancel') return;
      var now = Date.now();
      if (now - lastTap < 320) {   // double-tap / double-click: 1x <-> 2.5x at that point
        lastTap = 0;
        if (s > 1.05) reset(); else zoomAt(2.5, e.clientX, e.clientY);
        return;
      }
      lastTap = now;
      var onImg = e.target === im;
      setTimeout(function () {   // a single tap on the dark part (not on the photo), not zoomed = close
        if (lastTap === now && !onImg && s <= 1.001) close();
      }, 330);
    }
    ov.addEventListener('pointerup', up);
    ov.addEventListener('pointercancel', up);

    ov.querySelector('.lvpz-x').addEventListener('click', function () { close(); });
    ov.querySelector('.lvpz-in').addEventListener('click', function () { zoomAt(s * STEP); });
    ov.querySelector('.lvpz-out').addEventListener('click', function () { zoomAt(s / STEP); });
    pct.addEventListener('click', reset);
    if (many) {
      ov.querySelector('.lvpz-p').addEventListener('click', function () { show(n - 1); });
      ov.querySelector('.lvpz-n').addEventListener('click', function () { show(n + 1); });
    }
    function key(e) {
      var k = e.key;
      if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); if (s > 1.001) reset(); else close(); }
      else if (k === '+' || k === '=') { e.preventDefault(); zoomAt(s * STEP); }
      else if (k === '-' || k === '_') { e.preventDefault(); zoomAt(s / STEP); }
      else if (k === '0') { e.preventDefault(); reset(); }
      else if (many && k === 'ArrowRight') { e.preventDefault(); show(n + 1); }
      else if (many && k === 'ArrowLeft') { e.preventDefault(); show(n - 1); }
    }
    function onResize() { var keep = s; fit(); s = keep; paint(); }
    window.addEventListener('keydown', key, true);
    window.addEventListener('resize', onResize);
    var shut = false;
    function close() {
      if (shut) return; shut = true;
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', onResize);
      ov.classList.remove('in'); setTimeout(function () { ov.remove(); }, 200);
    }
    // Android Back closes the viewer first (offline-sync.js asks the top popup's close button)
    document.body.appendChild(ov);
    show(n);
    requestAnimationFrame(function () { ov.classList.add('in'); });
    ov.querySelector('.lvpz-x').focus();
    return { close: close };
  }
  window.LvPhotoZoom = { open: open };
})();
