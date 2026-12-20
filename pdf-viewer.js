/* SARV PDF VIEWER (2026-12-19): every PDF of the software opens HERE, inside the page / the app, never in Chrome, a new tab or Android's "Open with" chooser.
   offline-sync.js (first script of every page) hands every PDF link, window.open(pdf), page-built PDF (blob: / data:) and jsPDF .save() to window.SarvPdf.open()
   (loading this file on first use, in the TOP window, so an ERP panel's PDF covers the whole screen). It is also the viewer of the PDF Viewer app (pdf-viewer.html).
     SarvPdf.open(src, { name })   src = an http(s) link (private-bucket links are signed by offline-sync's fetch), a Blob / File, an ArrayBuffer / Uint8Array, a blob: or data: URL
     Close / Esc / Android Back close it; Download saves the file; Print prints the pages (browsers); Share (where the phone can share a file) is the way to print from the APK;
     zoom - / + / fit, ctrl + wheel, pinch with two fingers; the page indicator follows the scroll.
   pdf.js 3.11.174 from cdnjs (the same version as the Bill Check / PR-PO viewers; the APK caches CDN files). */
(function () {
  'use strict';
  if (window.SarvPdf) return;
  var LIB = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  var native = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
  var S = { ov: null, doc: null, pdf: null, blob: null, name: 'document.pdf', zoom: 1, pages: [], io: null, token: 0, back0: null };
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  function css() {
    if ($('sarvPdfCss')) return;
    var st = document.createElement('style'); st.id = 'sarvPdfCss';
    st.textContent = '#sarvPdfOv{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;background:#2c2c2e;color:#fff;font:16px/1.3 -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,Helvetica,Arial,sans-serif;opacity:0;transform:translateY(24px) scale(.985);transition:opacity .28s ease,transform .45s cubic-bezier(.32,.72,0,1);-webkit-user-select:none;user-select:none}'
      + '#sarvPdfOv.on{opacity:1;transform:none}'
      + '#sarvPdfOv .sp-bar{display:flex;align-items:center;gap:8px;padding:calc(8px + env(safe-area-inset-top)) 10px 8px;background:rgba(44,44,46,.92);-webkit-backdrop-filter:saturate(180%) blur(20px);backdrop-filter:saturate(180%) blur(20px);border-bottom:.5px solid rgba(255,255,255,.14);flex:none}'
      + '#sarvPdfOv .sp-t{flex:1;min-width:0;text-align:center}#sarvPdfOv .sp-t b{display:block;font-size:16px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#sarvPdfOv .sp-t span{font-size:12.5px;opacity:.65}'
      + '#sarvPdfOv button{font:inherit;color:inherit;background:rgba(255,255,255,.14);border:0;border-radius:12px;min-width:44px;min-height:44px;padding:0 12px;display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;font-weight:700;touch-action:manipulation;transition:transform .2s cubic-bezier(.2,.9,.25,1.12),background .2s}'
      + '#sarvPdfOv button:active{transform:scale(.92)}#sarvPdfOv button[hidden]{display:none}#sarvPdfOv .sp-x{background:#ff453a}#sarvPdfOv .sp-p{background:#0a84ff}'
      + '#sarvPdfOv .sp-lab{font-size:14px}'
      + '#sarvPdfOv .sp-b{flex:1;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;padding:12px 0 calc(24px + env(safe-area-inset-bottom));background:#3a3a3c}'
      + '#sarvPdfOv .sp-pg{margin:0 auto 12px;background:#fff;box-shadow:0 2px 14px rgba(0,0,0,.45);position:relative}'
      + '#sarvPdfOv .sp-pg canvas{display:block;width:100%;height:100%}'
      + '#sarvPdfOv .sp-pg i{position:absolute;right:8px;bottom:6px;font:700 11px/1 sans-serif;color:#999;font-style:normal}'
      + '#sarvPdfOv .sp-m{position:absolute;left:0;right:0;top:50%;translate:0 -50%;text-align:center;padding:24px;font-weight:700;pointer-events:none}'
      + '#sarvPdfOv .sp-m .sp-spin{display:block;margin:0 auto 12px;width:34px;height:34px;border-radius:50%;border:4px solid rgba(255,255,255,.25);border-top-color:#fff;animation:spSpin .8s linear infinite}@keyframes spSpin{to{transform:rotate(360deg)}}'
      + '#sarvPdfOv .sp-toast{position:absolute;left:50%;bottom:calc(28px + env(safe-area-inset-bottom));translate:-50% 0;background:rgba(0,0,0,.82);padding:12px 18px;border-radius:16px;font-weight:700;opacity:0;transition:opacity .3s;pointer-events:none;max-width:90vw;text-align:center}#sarvPdfOv .sp-toast.on{opacity:1}'
      + '#sarvPrintRoot{display:none}'
      + '@media print{body>*:not(#sarvPrintRoot){display:none !important}#sarvPrintRoot{display:block !important}#sarvPrintRoot img{display:block;width:100%;height:auto;page-break-after:always;break-after:page}#sarvPrintRoot img:last-child{page-break-after:auto;break-after:auto}@page{margin:0}}'
      + '@media (prefers-reduced-motion:reduce){#sarvPdfOv,#sarvPdfOv *{transition-duration:.01ms !important;animation-duration:.01ms !important}}';
    document.head.appendChild(st);
  }
  function build() {
    if (S.ov) return S.ov;
    css();
    var o = document.createElement('div'); o.id = 'sarvPdfOv'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', 'PDF viewer'); o.setAttribute('data-native-dd', '1');
    o.innerHTML = '<div class="sp-bar"><button type="button" class="sp-x" data-a="close" aria-label="Close">✕ <span class="sp-lab">Close</span></button>'
      + '<div class="sp-t"><b id="spT">PDF</b><span id="spP"></span></div>'
      + '<button type="button" data-a="zout" aria-label="Zoom out">−</button><button type="button" data-a="zin" aria-label="Zoom in">＋</button>'
      + '<button type="button" data-a="share" hidden aria-label="Share">⤴︎ <span class="sp-lab">Share</span></button>'
      + '<button type="button" data-a="save" aria-label="Download PDF">⬇︎ <span class="sp-lab">Download</span></button>'
      + '<button type="button" class="sp-p" data-a="print" aria-label="Print">🖨 <span class="sp-lab">Print</span></button></div>'
      + '<div class="sp-b" id="spB"></div><div class="sp-m" id="spM"></div><div class="sp-toast" id="spToast" role="status"></div>';
    document.body.appendChild(o); S.ov = o;
    o.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-a]') : null; if (!b) return; var a = b.getAttribute('data-a');
      if (a === 'close') close(); else if (a === 'zin') zoom(S.zoom + .25); else if (a === 'zout') zoom(S.zoom - .25); else if (a === 'save') save(); else if (a === 'print') print(); else if (a === 'share') share();
    });
    o.addEventListener('wheel', function (e) { if (e.ctrlKey) { e.preventDefault(); zoom(S.zoom * (e.deltaY < 0 ? 1.12 : .89)); } }, { passive: false });
    var d0 = 0, z0 = 1;                                                    // two-finger pinch
    o.addEventListener('touchstart', function (e) { if (e.touches.length === 2) { d0 = dist(e.touches); z0 = S.zoom; } }, { passive: true });
    o.addEventListener('touchmove', function (e) { if (e.touches.length === 2 && d0) { e.preventDefault(); S.pz = Math.max(.5, Math.min(4, z0 * dist(e.touches) / d0)); var b = $('spB'); b.style.setProperty('--z', S.pz); } }, { passive: false });
    o.addEventListener('touchend', function (e) { if (d0 && e.touches.length < 2) { d0 = 0; if (S.pz) { var z = S.pz; S.pz = 0; zoom(z); } } });
    $('spB').addEventListener('scroll', pageNo, { passive: true });
    document.addEventListener('keydown', function (e) { if (!isOpen()) return; if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } else if (e.key === '+' || e.key === '=') zoom(S.zoom + .25); else if (e.key === '-') zoom(S.zoom - .25); }, true);
    return o;
  }
  function dist(t) { var x = t[0].clientX - t[1].clientX, y = t[0].clientY - t[1].clientY; return Math.sqrt(x * x + y * y); }
  function isOpen() { return !!(S.ov && S.ov.classList.contains('on')); }
  function msg(html) { var m = $('spM'); if (m) m.innerHTML = html || ''; }
  function toast(t) { var e = $('spToast'); if (!e) return; e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { e.classList.remove('on'); }, 2600); }
  function loadLib() {
    if (window.pdfjsLib) { try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = window.pdfjsLib.GlobalWorkerOptions.workerSrc || WORKER; } catch (e) { } return Promise.resolve(window.pdfjsLib); }
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = LIB; s.onload = function () { try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER; res(window.pdfjsLib); } catch (e) { rej(e); } }; s.onerror = function () { rej(new Error('pdf.js did not load')); };
      document.head.appendChild(s);
    });
  }
  function bytesOf(src) {
    if (src instanceof ArrayBuffer) return Promise.resolve(new Uint8Array(src.slice(0)));
    if (src && src.buffer instanceof ArrayBuffer && typeof src.byteLength === 'number') return Promise.resolve(new Uint8Array(src));
    if (typeof Blob !== 'undefined' && src instanceof Blob) return src.arrayBuffer().then(function (b) { return new Uint8Array(b); });
    return fetch(String(src)).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(function (b) { return new Uint8Array(b); });
  }

  function open(src, opts) {
    opts = opts || {};
    var token = ++S.token, o = build();
    S.name = (opts.name || (typeof src === 'string' && /([^\/?#]+)\.pdf(?:[?#]|$)/i.test(src) ? decodeURIComponent(RegExp.$1) + '.pdf' : (src && src.name) || 'document.pdf')); if (!/\.pdf$/i.test(S.name)) S.name += '.pdf';
    $('spT').textContent = S.name; $('spP').textContent = ''; $('spB').innerHTML = ''; S.pages = []; S.zoom = 1;
    msg('<span class="sp-spin"></span>Opening the PDF…'); $('spB').style.setProperty('--z', 1);
    o.style.display = 'flex'; void o.offsetWidth; o.classList.add('on'); document.body.style.overflow = 'hidden';
    var sh = o.querySelector('[data-a="share"]'); if (sh) sh.hidden = true;
    S.back0 = window.sarvBackHook; window.sarvBackHook = function () { if (isOpen()) { close(); return true; } return S.back0 ? S.back0() : false; };
    return Promise.all([bytesOf(src), loadLib()]).then(function (r) {
      if (token !== S.token) return;
      S.blob = new Blob([r[0]], { type: 'application/pdf' });
      try { var f = typeof File !== 'undefined' ? new File([S.blob], S.name, { type: 'application/pdf' }) : null; if (f && navigator.canShare && navigator.canShare({ files: [f] })) { S.file = f; sh.hidden = false; } else S.file = null; } catch (e) { S.file = null; }
      return window.pdfjsLib.getDocument({ data: new Uint8Array(r[0]) }).promise;
    }).then(function (pdf) {
      if (!pdf || token !== S.token) return;
      S.pdf = pdf; msg('');
      var jobs = []; for (var i = 1; i <= pdf.numPages; i++) jobs.push(pdf.getPage(i));
      return Promise.all(jobs).then(function (pgs) { if (token !== S.token) return; layout(pgs); });
    }).catch(function (e) {
      if (token !== S.token) return;
      msg('Could not open this PDF.<br><small style="font-weight:500;opacity:.7">' + esc(e && e.message || e) + '</small>');
      if (opts.onError) try { opts.onError(e); } catch (x) { }
    });
  }
  function fitW() { var b = $('spB'); return Math.max(200, (b ? b.clientWidth : window.innerWidth) - 24); }
  function layout(pgs) {
    var b = $('spB'); b.innerHTML = ''; S.pages = []; if (S.io) S.io.disconnect();
    S.io = 'IntersectionObserver' in window ? new IntersectionObserver(function (en) { en.forEach(function (x) { if (x.isIntersecting) render(x.target.__pg); }); }, { root: b, rootMargin: '700px 0px' }) : null;
    pgs.forEach(function (p, i) {
      var vp = p.getViewport({ scale: 1 }), d = document.createElement('div'); d.className = 'sp-pg'; d.innerHTML = '<canvas></canvas><i>' + (i + 1) + '</i>';
      var o = { n: i + 1, page: p, w: vp.width, h: vp.height, el: d, cv: d.firstChild, done: 0, busy: false }; d.__pg = o; S.pages.push(o); b.appendChild(d);
      if (S.io) S.io.observe(d);
    });
    size(); if (!S.io) S.pages.slice(0, 6).forEach(render); pageNo();
  }
  function size() {
    var w = fitW() * S.zoom; S.pages.forEach(function (p) { p.el.style.width = w + 'px'; p.el.style.height = (w * p.h / p.w) + 'px'; p.done = 0; });
    var b = $('spB'); b.style.setProperty('--z', S.zoom);
  }
  function render(p) {
    if (!p || p.busy) return; var cssW = fitW() * S.zoom, key = Math.round(cssW); if (p.done === key) return; p.busy = true;
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5), scale = (cssW / p.w) * dpr;
    if (p.w * p.h * scale * scale > 9e6) scale = Math.sqrt(9e6 / (p.w * p.h));                 // never a canvas the phone cannot hold
    var vp = p.page.getViewport({ scale: scale }); p.cv.width = Math.floor(vp.width); p.cv.height = Math.floor(vp.height);
    p.page.render({ canvasContext: p.cv.getContext('2d'), viewport: vp }).promise.then(function () { p.done = key; p.busy = false; if (Math.round(fitW() * S.zoom) !== key) render(p); }, function () { p.busy = false; });
  }
  function zoom(z) {
    z = Math.max(.5, Math.min(4, Math.round(z * 100) / 100)); if (z === S.zoom || !S.pages.length) return; S.zoom = z; size();
    S.pages.forEach(function (p) { var r = p.el.getBoundingClientRect(), b = $('spB').getBoundingClientRect(); if (r.bottom > b.top - 700 && r.top < b.bottom + 700) render(p); });
    toast(Math.round(z * 100) + ' %');
  }
  function pageNo() {
    var b = $('spB'); if (!b || !S.pages.length) return; var t = b.getBoundingClientRect().top + b.clientHeight / 3, cur = 1;
    for (var i = 0; i < S.pages.length; i++) { if (S.pages[i].el.getBoundingClientRect().top <= t) cur = i + 1; else break; }
    $('spP').textContent = 'Page ' + cur + ' of ' + S.pages.length;
  }

  /* ── Download / Share / Print ── */
  function blobToB64(blob) { return new Promise(function (res, rej) { var r = new FileReader(); r.onerror = function () { rej(r.error); }; r.onload = function () { res(String(r.result || '')); }; r.readAsDataURL(blob); }); }
  function save() {
    if (!S.blob) return;
    var P = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SarvAlarm;
    if (native && P && P.savePdf) { blobToB64(S.blob).then(function (d) { var c = d.indexOf(','); return P.savePdf({ name: S.name, base64: c >= 0 ? d.slice(c + 1) : d }); }).then(function () { toast('Saved: ' + S.name); }, function () { toast('Could not save the file'); }); return; }
    var url = URL.createObjectURL(S.blob), a = document.createElement('a'); a.__sarvSkip = true; a.__sarvStamped = true; a.href = url; a.download = S.name; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) { } }, 30000); toast('Downloading ' + S.name);
  }
  function share() { if (S.file && navigator.share) navigator.share({ files: [S.file], title: S.name }).catch(function () { }); }
  function print() {
    if (!S.pdf) return; toast('Getting the pages ready…');
    var root = $('sarvPrintRoot'); if (root) root.remove(); root = document.createElement('div'); root.id = 'sarvPrintRoot'; document.body.appendChild(root);
    var chain = Promise.resolve(), n = S.pdf.numPages;
    for (var i = 1; i <= n; i++) (function (i) {
      chain = chain.then(function () { return S.pdf.getPage(i); }).then(function (pg) {
        var vp0 = pg.getViewport({ scale: 1 }), sc = Math.min(2.2, 2000 / Math.max(vp0.width, vp0.height) * 1.2), vp = pg.getViewport({ scale: sc }), cv = document.createElement('canvas');
        cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
        return pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise.then(function () { var im = new Image(); im.src = cv.toDataURL('image/jpeg', .92); root.appendChild(im); });
      });
    })(i);
    chain.then(function () {
      var done = function () { window.removeEventListener('afterprint', done); setTimeout(function () { var r = $('sarvPrintRoot'); if (r) r.remove(); }, 400); };
      window.addEventListener('afterprint', done);
      setTimeout(function () { try { window.print(); } catch (e) { toast('Printing did not start. Use Share to send it to a print app.'); } }, 150);
      setTimeout(done, 120000);
    }, function () { toast('Could not prepare the print'); });
  }
  function close() {
    var o = S.ov; if (!o) return; S.token++; o.classList.remove('on'); document.body.style.overflow = '';
    if (window.sarvBackHook) window.sarvBackHook = S.back0 || undefined;
    setTimeout(function () { if (!o.classList.contains('on')) { o.style.display = 'none'; var b = $('spB'); if (b) b.innerHTML = ''; S.pages = []; try { S.pdf && S.pdf.destroy(); } catch (e) { } S.pdf = null; } }, 320);
    if (typeof S.onClose === 'function') { try { S.onClose(); } catch (e) { } }
  }
  window.SarvPdf = { open: open, close: close, isOpen: isOpen, print: print, save: save, state: S, version: '20261219a' };
})();
