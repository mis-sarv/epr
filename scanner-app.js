/* ════════════════════════════════════════════════════════════════════════════════════════════
   SCANNER APP: the screens   (scanner.html; the pixel work is scanner-engine.js)                2026-12-21
   ────────────────────────────────────────────────────────────────────────────────────────────
   Home: the Scan / Import buttons, the quality of new pages (Enhance) and the Requests (what the ERP asked this user to scan). There is NO list of old scans: the app keeps nothing of its own
   (2026-12-21): a quick scan lives only while its document is open (Back asks before it is dropped), the draft of a REQUEST is kept until it is submitted (or the request is gone), and any older
   document found on the phone is deleted when the app opens.
   Scan: a camera with a live frame round the page, or pictures from the gallery -> every picture becomes a PAGE: the page is found and straightened, then a filter is put on it.
   A page keeps its ORIGINAL (a JPEG up to 2600 px), its frame (four corners), its filter, brightness and contrast, so it can be edited again at any time; its result (`out`, up to 2200 px)
   is what the PDF / JPG / the ERP gets. Documents are kept in IndexedDB `sarv_scanner` (this phone, per login) until deleted.
   A document made from a request has the request's id: Submit uploads its pages (photo bucket link, else the data URL) with scan_request_submit.
   ════════════════════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var SUPABASE_URL = 'https://jdlzgjgxxjkjejkhvdij.supabase.co';
  var SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpkbHpnamd4eGpramVqa2h2ZGlqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwODUwMDcsImV4cCI6MjEwNTY2MTAwN30.ow4i6e78i-dGoJJh2-N4FX6EQE7f2FRQDgCMJHpxAWk';
  var APP_KEY = 'HOME_SCANNER_APP';
  var E = window.ScanEngine;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var SB = null, ME = null;
  var S = { tab: 'scans', docs: [], reqs: [], reqNoMig: false, doc: null, busy: false };
  var MODES = [['magic', 'Magic'], ['original', 'Original'], ['gray', 'Gray'], ['bw', 'B & W'], ['lighten', 'Lighten']];
  var IC = {
    scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2"/><path d="M7 12h10"/></svg>',
    docs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 12h6M9 16h6"/></svg>',
    req: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v12H8l-4 4z"/><path d="M8 9h8M8 12h5"/></svg>'
  };

  /* ── small helpers ── */
  var toastT;
  function toast(msg, bad) {
    var h = $('toast'), d = document.createElement('div'); d.className = 'tt' + (bad ? ' bad' : ''); d.textContent = msg; h.appendChild(d);
    setTimeout(function () { d.remove(); }, bad ? 5200 : 3200);
  }
  function busy(on, txt) {
    var b = $('busy');
    if (!on) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.id = 'busy'; b.className = 'busy'; document.body.appendChild(b); }
    b.innerHTML = '<span class="spin"></span>' + esc(txt || 'Please wait...');
  }
  function tok() { try { return localStorage.getItem('sarv_sso_token') || ''; } catch (e) { return ''; } }
  function buzz(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { } }
  function when(iso) { var d = new Date(iso); if (isNaN(d)) return ''; try { return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) + ', ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }); } catch (e) { return d.toString(); } }
  var tick = function () { return new Promise(function (r) { setTimeout(r, 0); }); };
  function uid() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  async function rpc(fn, args) {
    try {
      var r = await SB.rpc(fn, Object.assign({ p_token: tok() }, args || {}));
      if (r.error) { var c = r.error.code || ''; return { ok: false, error: (c === 'PGRST202' || c === '42883') ? 'NO_MIGRATION' : 'RPC', detail: r.error.message || '' }; }
      var d = r.data || {};
      return d.success === false ? { ok: false, error: d.error || 'UNKNOWN', data: d } : { ok: true, data: d };
    } catch (e) { return { ok: false, error: 'NET' }; }
  }
  var ERR = { NET: 'No internet. Try again.', NO_SESSION: 'Your session ended. Log in again.', NOT_ALLOWED: 'This request is not yours', ALREADY_DONE: 'This request was already done or cancelled',
    PAGES_REQUIRED: 'Scan at least one page first', TOO_MANY: 'At most 30 pages', BAD_PAGE: 'A page could not be accepted', PAGE_TOO_BIG: 'A page is too big', NO_MIGRATION: 'The server needs SCANNER_APP_MIGRATION.sql (Admin)' };

  /* ── documents on this phone ── */
  var Store = (function () {
    var db = null, mem = {}, tried = false;
    function open() {
      if (tried) return Promise.resolve(db); tried = true;
      return new Promise(function (ok) {
        if (!window.indexedDB) return ok(null);
        var r = indexedDB.open('sarv_scanner', 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('docs', { keyPath: 'id' }); };
        r.onsuccess = function () { db = r.result; ok(db); }; r.onerror = function () { ok(null); };
      });
    }
    function tx(mode, fn) { return open().then(function (d) { return new Promise(function (ok, no) { if (!d) return ok(fn(null)); var t = d.transaction('docs', mode), s = t.objectStore('docs'), res = fn(s); t.oncomplete = function () { ok(res && res.result !== undefined ? res.result : res); }; t.onerror = function () { no(t.error); }; }); }); }
    return {
      all: function () { return tx('readonly', function (s) { if (!s) return Object.keys(mem).map(function (k) { return mem[k]; }); return s.getAll(); }).then(function (a) { return a || []; }); },
      list: function (u) { return tx('readonly', function (s) { if (!s) return Object.keys(mem).map(function (k) { return mem[k]; }).filter(function (d) { return d.uid === u; }); var rq = s.getAll(); return rq; }).then(function (a) { return (a || []).filter(function (d) { return d.uid === u; }).sort(function (x, y) { return y.updatedAt - x.updatedAt; }); }); },
      put: function (d) { d.updatedAt = Date.now(); return tx('readwrite', function (s) { if (!s) { mem[d.id] = d; return d; } return s.put(d); }); },
      del: function (id) { return tx('readwrite', function (s) { if (!s) { delete mem[id]; return 1; } return s.delete(id); }); }
    };
  })();

  /* ── images ── */
  function fitCanvas(src, w, h, max) { var k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c; }
  function toImg(c) { var d = c.getContext('2d').getImageData(0, 0, c.width, c.height); return { w: c.width, h: c.height, data: d.data }; }
  function toCanvas(img) { var c = document.createElement('canvas'); c.width = img.w; c.height = img.h; var x = c.getContext('2d'), id = x.createImageData(img.w, img.h); id.data.set(img.data); x.putImageData(id, 0, 0); return c; }
  function jpeg(c, q) { return c.toDataURL('image/jpeg', q || 0.85); }
  function decode(url) { return new Promise(function (ok, no) { var im = new Image(); im.onload = function () { var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); ok(c); }; im.onerror = function () { no(new Error('image')); }; im.src = url; }); }
  function fileCanvas(file, max) {
    return new Promise(function (ok, no) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () { var c = fitCanvas(im, im.naturalWidth, im.naturalHeight, max || 2600); URL.revokeObjectURL(url); ok(c); };
      im.onerror = function () { URL.revokeObjectURL(url); no(new Error('image')); };
      im.src = url;
    });
  }
  // the quality of new pages: 0 off, 1 Sharp, 2 HD x2, 3 Ultra x4 (localStorage, Sharp when never chosen)
  var ENH_NAMES = { 0: 'Off', 1: 'Sharp', 2: 'HD x2', 3: 'Ultra x4' };
  function enhDefault() { try { var v = localStorage.getItem('sarv_scanner_enh'); return v == null ? 1 : Math.max(0, Math.min(3, +v || 0)); } catch (e) { return 1; } }
  // original + frame + enhance + filter -> the page's result and thumbnail. say(text) tells the screen what is going on (a big page takes some seconds)
  async function renderPage(p, say) {
    say = say || function () { };
    var lv = p.enh == null ? 0 : p.enh | 0;
    var c = await decode(p.orig); await tick();
    var flat = E.warp(toImg(c), p.quad, lv ? 2600 : 2200); await tick();
    var plan = E.enhancePlan(flat.w, flat.h, lv);
    if (plan) {
      say('Cleaning the picture...'); flat = E.denoise(flat, plan.denoise); await tick();
      if (plan.scale > 1) { say('Making it ' + plan.w + ' x ' + plan.h + ' px...'); flat = E.resample(flat, plan.w, plan.h); await tick(); }
      say('Sharpening...'); flat = E.unsharp(flat, plan.radius, plan.amount, 2, true); await tick();
    }
    say('Finishing the page...');
    var f = E.filter(flat, { mode: p.mode, br: p.br, ct: p.ct }); await tick();
    var oc = toCanvas(f); p.out = jpeg(oc, p.mode === 'bw' ? 0.74 : lv >= 2 ? 0.88 : 0.84); p.ow = oc.width; p.oh = oc.height;
    p.thumb = jpeg(fitCanvas(oc, oc.width, oc.height, 260), 0.7);
    return p;
  }
  async function pageFromCanvas(c, auto, say) {
    var q = (auto !== false && E.detect(toImg(c))) || E.defaultQuad({ w: c.width, h: c.height });
    var p = { id: uid(), orig: jpeg(c, 0.92), w: c.width, h: c.height, quad: q, mode: 'magic', br: 0, ct: 0, enh: enhDefault() };
    return renderPage(p, say);
  }

  /* ── home: Scan, Import, quality, Requests ── */
  function shell() {
    $('app').innerHTML = '<div class="nav"><div style="flex:1"><h1>Scanner</h1><div class="sub">Scan paper documents</div></div></div><div id="view"></div>';
  }
  // only the drafts of requests are kept on the phone
  async function loadDocs() { S.docs = (await Store.list(ME.id)).filter(function (d) { return d.reqId; }); }
  async function purgeLegacy() {
    try { var all = await Store.all(); for (var i = 0; i < all.length; i++) if (!all[i].reqId) await Store.del(all[i].id); } catch (e) { }
  }
  async function loadReqs() {
    if (S.reqBusy || S.reqNoMig) return; S.reqBusy = true;
    var r = await rpc('scan_my_requests'); S.reqBusy = false;
    if (!r.ok) { if (r.error === 'NO_MIGRATION') { S.reqNoMig = true; paintHome(); } return; }
    var was = S.reqs.filter(function (x) { return x.status === 'PENDING'; }).length;
    S.reqs = r.data.rows || [];
    var pend = {}; S.reqs.forEach(function (x) { if (x.status === 'PENDING') pend[x.id] = 1; });
    var now = Object.keys(pend).length;
    if (now > was && S.loadedOnce) { buzz([30, 60, 30]); toast('New scan request from the Store'); }
    S.loadedOnce = true;
    // a draft whose request is not waiting any more (done, cancelled) is not kept
    try { var ds = await Store.list(ME.id); for (var i = 0; i < ds.length; i++) if (ds[i].reqId && !pend[ds[i].reqId] && !(S.doc && S.doc.id === ds[i].id)) await Store.del(ds[i].id); await loadDocs(); } catch (e) { }
    if (!S.doc) paintHome();
  }
  function paintHome() {
    var lv = enhDefault();
    var h = '<div class="btns"><button class="btn" id="bScan">Scan a document</button><button class="btn gray" id="bImp">Import from gallery</button></div>'
      + '<div class="sec">Quality of new pages</div><div class="chips" id="enhC" style="background:none;padding:0 16px 4px">' + [0, 1, 2, 3].map(function (n) { return '<button class="chip' + (lv === n ? ' on' : '') + '" data-q="' + n + '">' + ENH_NAMES[n] + '</button>'; }).join('') + '</div>'
      + '<div class="note" style="margin-top:6px">' + (lv === 0 ? 'The page is kept as the camera took it.' : lv === 1 ? 'Noise is cleaned and the edges and the text are sharpened.' : lv === 2 ? 'The page is made up to 2 times bigger per side (smooth, clean, sharp).' : 'The page is made up to 4 times bigger per side (about 16 times the pixels): the sharpest and the biggest file, it takes some seconds a page. A phone with little memory may stop at a smaller size.') + ' You can change it for one page in the editor, or for every page of a document.</div>';
    h += '<div class="sec">Requests from the Store</div>';
    if (S.reqNoMig) h += '<div class="empty">The server needs <b>SCANNER_APP_MIGRATION.sql</b> before requests work (Admin).</div>';
    else if (!S.reqs.length) h += '<div class="empty">No request. When the Store asks you to scan the papers of a gate entry it shows here.</div>';
    else h += '<div class="grp">' + S.reqs.map(function (r) {
      var local = S.docs.filter(function (d) { return d.reqId === r.id; })[0];
      return '<div class="row" style="align-items:flex-start;flex-wrap:wrap"><span class="tx"><b>' + esc(r.refNo) + (r.title ? ' · ' + esc(r.title) : '') + '</b><small>From ' + esc(r.requestedBy || '-') + ' · ' + esc(when(r.requestedAt)) + '</small>'
        + (r.note ? '<small style="color:var(--txt)">' + esc(r.note) + '</small>' : '') + '</span>'
        + (r.status === 'PENDING' ? '<button class="btn sm" data-r="' + r.id + '">' + (local ? 'Continue' : 'Scan now') + '</button>' : '<span class="pill ok">Submitted · ' + (r.pages || 0) + ' page' + (r.pages === 1 ? '' : 's') + '</span>') + '</div>';
    }).join('') + '</div>';
    $('view').innerHTML = h;
    $('bScan').addEventListener('click', function () { newDoc(null); });
    $('bImp').addEventListener('click', function () { importPick(function (pages) { if (pages.length) createDoc(pages, null); }); });
    [].forEach.call($('view').querySelectorAll('[data-q]'), function (b) { b.addEventListener('click', function () { try { localStorage.setItem('sarv_scanner_enh', b.getAttribute('data-q')); } catch (e) { } paintHome(); }); });
    [].forEach.call($('view').querySelectorAll('[data-r]'), function (b) { b.addEventListener('click', function () { startRequest(+b.getAttribute('data-r')); }); });
  }
  var paintReqs = paintHome, paintDocs = paintHome;
  async function startRequest(id) {
    var r = S.reqs.filter(function (x) { return x.id === id; })[0]; if (!r) return;
    var d = S.docs.filter(function (x) { return x.reqId === id; })[0];
    if (d) return openDoc(d);
    newDoc(r);
  }

  /* ── making a document ── */
  async function createDoc(pages, req) {
    var d = { id: 'd' + Date.now().toString(36), uid: ME.id, name: req ? req.refNo + (req.title ? ' ' + req.title : '') : 'Scan ' + new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) + ' ' + new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      createdAt: Date.now(), updatedAt: Date.now(), pages: pages, reqId: req ? req.id : null, reqNo: req ? req.refNo : null, mem: !req };
    if (req) { await Store.put(d); await loadDocs(); }   // a quick scan lives only while it is open; the draft of a request is kept until it is submitted
    openDoc(d);
  }
  function newDoc(req) { openCamera(function (pages) { if (pages.length) createDoc(pages, req); }); }
  function importPick(cb) {
    var inp = $('fileIn'); inp.value = '';
    inp.onchange = async function () {
      var files = [].slice.call(inp.files || []); inp.value = ''; if (!files.length) return;
      busy(true, 'Preparing the pages...'); var pages = [];
      for (var i = 0; i < files.length; i++) { try { var pre = 'Page ' + (i + 1) + ' of ' + files.length + ': '; busy(true, pre + 'reading...'); pages.push(await pageFromCanvas(await fileCanvas(files[i], 2600), true, function (t) { busy(true, pre + t); })); } catch (e) { toast('A picture could not be read', true); } }
      busy(false); cb(pages);
    };
    inp.click();
  }

  /* ── camera ── */
  async function openCamera(done) {
    var pages = [], auto = true, stream = null, track = null, timer = null, working = false, torch = false;
    var L = document.createElement('div'); L.className = 'layer';
    L.innerHTML = '<div class="lh"><button data-x>Close</button><div class="t" id="camT">Scan</div><button data-auto class="on">Auto</button></div>'
      + '<div class="stage" id="camS"><video id="camV" playsinline muted autoplay></video><canvas id="camOv"></canvas><div id="camMsg" style="position:absolute;color:#cbd5e1;font-weight:600;padding:20px;text-align:center"></div></div>'
      + '<div class="cbar"><button class="cbtn" data-gal><b>▤</b>Gallery</button><button class="shutter" data-shot aria-label="Take the picture"></button><button class="cbtn" data-done><b id="camN">0</b>Done</button></div>';
    document.body.appendChild(L);
    var q = function (s) { return L.querySelector(s); };
    var finish = function () { clearInterval(timer); if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); L.remove(); done(pages); };
    var cancel = function () { clearInterval(timer); if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); L.remove(); done([]); };
    q('[data-x]').onclick = function () { if (pages.length && !confirm('Close the camera and drop the ' + pages.length + ' page(s) just taken?')) return; cancel(); };
    q('[data-done]').onclick = function () { if (!pages.length) return cancel(); finish(); };
    var au = q('[data-auto]'); au.style.opacity = '1'; au.onclick = function () { auto = !auto; au.style.opacity = auto ? '1' : '.45'; au.textContent = auto ? 'Auto' : 'Manual'; toast(auto ? 'Auto: the page is cut out by itself' : 'Manual: the whole picture, you set the corners'); };
    q('[data-gal]').onclick = function () { importPick(function (ps) { ps.forEach(function (p) { pages.push(p); }); q('#camN').textContent = pages.length; }); };
    var add = async function (c) {
      working = true; q('#camT').textContent = 'Processing...';
      try { pages.push(await pageFromCanvas(c, auto, function (t) { q('#camT').textContent = t; })); q('#camN').textContent = pages.length; buzz(15); toast('Page ' + pages.length + ' added'); }
      catch (e) { toast('That picture could not be processed', true); }
      working = false; q('#camT').textContent = 'Scan';
    };
    q('[data-shot]').onclick = async function () {
      if (working) return;
      var v = q('#camV');
      if (stream && v.videoWidth) {
        var c = null;
        try { if (window.ImageCapture && track) { var blob = await new ImageCapture(track).takePhoto(); c = await fileCanvas(blob, 2600); } } catch (e) { c = null; }
        if (!c) c = fitCanvas(v, v.videoWidth, v.videoHeight, 2600);
        add(c);
      } else { var inp = $('camIn'); inp.value = ''; inp.onchange = async function () { var f = inp.files && inp.files[0]; inp.value = ''; if (f) add(await fileCanvas(f, 2600)); }; inp.click(); }
    };
    // the live frame round the page
    var det = document.createElement('canvas');
    var live = function () {
      var v = q('#camV'), ov = q('#camOv'); if (!stream || !v.videoWidth || working) return;
      var r = v.getBoundingClientRect(); ov.width = r.width; ov.height = r.height; ov.style.width = r.width + 'px'; ov.style.height = r.height + 'px'; ov.style.left = v.offsetLeft + 'px'; ov.style.top = v.offsetTop + 'px';
      var k = 260 / Math.max(v.videoWidth, v.videoHeight); det.width = Math.round(v.videoWidth * k); det.height = Math.round(v.videoHeight * k);
      det.getContext('2d').drawImage(v, 0, 0, det.width, det.height);
      var quad = auto ? E.detect(toImg(det)) : null, g = ov.getContext('2d'); g.clearRect(0, 0, ov.width, ov.height);
      if (!quad) return;
      g.beginPath(); quad.forEach(function (p, i) { var x = p.x / det.width * ov.width, y = p.y / det.height * ov.height; if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath();
      g.fillStyle = 'rgba(10,132,255,.22)'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#0a84ff'; g.stroke();
    };
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nocam');
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 4096 }, height: { ideal: 2160 } }, audio: false });
      q('#camV').srcObject = stream; track = stream.getVideoTracks()[0];
      var caps = track.getCapabilities ? track.getCapabilities() : {};
      if (caps.torch) { var tb = document.createElement('button'); tb.textContent = 'Light'; tb.onclick = function () { torch = !torch; track.applyConstraints({ advanced: [{ torch: torch }] }).catch(function () { }); tb.style.opacity = torch ? '1' : '.6'; }; L.querySelector('.lh').insertBefore(tb, au); }
      timer = setInterval(live, 400);
    } catch (e) {
      q('#camMsg').textContent = 'The live camera is not available here: the Shutter button opens the phone camera for each page.';
    }
  }

  /* ── page editor ── */
  function openEditor(page, onSave) {
    var p = JSON.parse(JSON.stringify(page)), view = 'crop', orig = null, drag = -1, rt = null;
    var L = document.createElement('div'); L.className = 'layer';
    L.innerHTML = '<div class="lh"><button data-x>Cancel</button><div class="t">Edit page</div><button data-ok style="font-weight:700">Done</button></div>'
      + '<div class="chips"><button class="chip on" data-v="crop">Frame</button><button class="chip" data-v="result">Result</button><button class="chip" data-auto>Auto-detect</button><button class="chip" data-full>Whole picture</button><button class="chip" data-rl>⟲</button><button class="chip" data-rr>⟳</button></div>'
      + '<div class="stage" id="edS"><canvas id="edC" style="touch-action:none"></canvas></div>'
      + '<div class="chips" id="edF"></div>'
      + '<div class="chips" id="edE"></div><div class="note" id="edEn" style="margin:0;border-radius:0"></div>'
      + '<div class="tools"><span class="rg">Brightness <input type="range" min="-60" max="60" data-br></span><span class="rg">Contrast <input type="range" min="-60" max="60" data-ct></span></div>';
    L.className = 'layer light'; document.body.appendChild(L);
    var q = function (s) { return L.querySelector(s); }, cv = q('#edC'), st = q('#edS');
    var K = 1, ox = 0, oy = 0;   // image -> screen
    var hs = function () { return p.quad.map(function (a) { return { x: a.x * K, y: a.y * K }; }); };
    function drawCrop() {
      var W = st.clientWidth, H = st.clientHeight; K = Math.min(W / orig.width, H / orig.height); cv.width = Math.round(orig.width * K); cv.height = Math.round(orig.height * K);
      var g = cv.getContext('2d'); g.drawImage(orig, 0, 0, cv.width, cv.height);
      var h = hs(); g.beginPath(); h.forEach(function (a, i) { if (i) g.lineTo(a.x, a.y); else g.moveTo(a.x, a.y); }); g.closePath();
      g.fillStyle = 'rgba(10,132,255,.2)'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#0a84ff'; g.stroke();
      h.forEach(function (a) { g.beginPath(); g.arc(a.x, a.y, 13, 0, 6.3); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#0a84ff'; g.stroke(); });
    }
    async function drawResult() {
      var small = fitCanvas(orig, orig.width, orig.height, 1400), k = small.width / orig.width;
      var qd = p.quad.map(function (a) { return { x: a.x * k, y: a.y * k }; });
      var flat = E.warp(toImg(small), qd, 1400);
      if (p.enh) { var pl = E.enhancePlan(flat.w, flat.h, p.enh); flat = E.unsharp(E.denoise(flat, pl.denoise), 1, pl.amount, 2, true); }   // the preview shows the cleaning and the sharpness; the extra pixels come when the page is saved
      var f = E.filter(flat, { mode: p.mode, br: p.br, ct: p.ct }), rc = toCanvas(f);
      var W = st.clientWidth, H = st.clientHeight, s = Math.min(W / rc.width, H / rc.height); cv.width = Math.round(rc.width * s); cv.height = Math.round(rc.height * s);
      cv.getContext('2d').drawImage(rc, 0, 0, cv.width, cv.height);
    }
    function paint() { if (!orig) return; if (view === 'crop') drawCrop(); else { clearTimeout(rt); rt = setTimeout(drawResult, 30); } [].forEach.call(L.querySelectorAll('[data-v]'), function (b) { b.classList.toggle('on', b.getAttribute('data-v') === view); }); }
    function chips() { q('#edF').innerHTML = MODES.map(function (m) { return '<button class="chip' + (p.mode === m[0] ? ' on' : '') + '" data-m="' + m[0] + '">' + m[1] + '</button>'; }).join(''); [].forEach.call(L.querySelectorAll('[data-m]'), function (b) { b.onclick = function () { p.mode = b.getAttribute('data-m'); view = 'result'; chips(); paint(); }; }); }
    function enhChips() {
      q('#edE').innerHTML = '<span style="align-self:center;font-size:12.5px;color:var(--sub);padding-right:4px">Enhance</span>' + [0, 1, 2, 3].map(function (n) { return '<button class="chip' + ((p.enh | 0) === n ? ' on' : '') + '" data-en="' + n + '">' + ENH_NAMES[n] + '</button>'; }).join('');
      var wq = Math.hypot(p.quad[1].x - p.quad[0].x, p.quad[1].y - p.quad[0].y), hq = Math.hypot(p.quad[3].x - p.quad[0].x, p.quad[3].y - p.quad[0].y), pl = E.enhancePlan(Math.round(wq), Math.round(hq), p.enh | 0);
      q('#edEn').textContent = (p.enh | 0) ? 'The saved page will be about ' + (pl ? pl.w + ' x ' + pl.h : Math.round(wq) + ' x ' + Math.round(hq)) + ' px' + (pl && pl.scale > 1 ? ' (' + pl.scale + ' times bigger per side)' : '') + '.' : 'The page is saved as the camera took it.';
      [].forEach.call(L.querySelectorAll('[data-en]'), function (b) { b.onclick = function () { p.enh = +b.getAttribute('data-en'); view = 'result'; enhChips(); paint(); }; });
    }
    q('[data-br]').value = p.br; q('[data-ct]').value = p.ct;
    q('[data-br]').oninput = function (e) { p.br = +e.target.value; view = 'result'; paint(); };
    q('[data-ct]').oninput = function (e) { p.ct = +e.target.value; view = 'result'; paint(); };
    [].forEach.call(L.querySelectorAll('[data-v]'), function (b) { b.onclick = function () { view = b.getAttribute('data-v'); paint(); }; });
    q('[data-auto]').onclick = function () { var d = E.detect(toImg(orig)); if (d) { p.quad = d; view = 'crop'; paint(); toast('Page found'); } else toast('No page found: drag the corners', true); };
    q('[data-full]').onclick = function () { p.quad = [{ x: 0, y: 0 }, { x: orig.width - 1, y: 0 }, { x: orig.width - 1, y: orig.height - 1 }, { x: 0, y: orig.height - 1 }]; view = 'crop'; paint(); };
    var rot = function (qn) {   // the original itself is turned (and the frame with it)
      var im = E.rotate90(toImg(orig), qn), W0 = orig.width, H0 = orig.height;
      p.quad = p.quad.map(function (a) { return qn === 1 ? { x: H0 - 1 - a.y, y: a.x } : { x: a.y, y: W0 - 1 - a.x }; });
      orig = toCanvas(im); p.orig = jpeg(orig, 0.92); p.w = orig.width; p.h = orig.height; paint();
    };
    q('[data-rl]').onclick = function () { rot(-1); }; q('[data-rr]').onclick = function () { rot(1); };
    // dragging a corner
    var pos = function (ev) { var r = cv.getBoundingClientRect(); return { x: (ev.clientX - r.left) * (cv.width / r.width), y: (ev.clientY - r.top) * (cv.height / r.height) }; };
    cv.addEventListener('pointerdown', function (ev) {
      if (view !== 'crop') return; var a = pos(ev), best = -1, bd = 40; hs().forEach(function (h, i) { var d = Math.hypot(h.x - a.x, h.y - a.y); if (d < bd) { bd = d; best = i; } });
      if (best >= 0) { drag = best; try { cv.setPointerCapture(ev.pointerId); } catch (e) { } ev.preventDefault(); }
    });
    cv.addEventListener('pointermove', function (ev) { if (drag < 0) return; var a = pos(ev); p.quad[drag] = { x: Math.max(0, Math.min(orig.width - 1, a.x / K)), y: Math.max(0, Math.min(orig.height - 1, a.y / K)) }; drawCrop(); });
    ['pointerup', 'pointercancel'].forEach(function (n) { cv.addEventListener(n, function () { drag = -1; }); });
    q('[data-x]').onclick = function () { L.remove(); };
    q('[data-ok]').onclick = async function () { busy(true, 'Saving the page...'); try { await renderPage(p, function (t) { busy(true, t); }); L.remove(); onSave(p); } catch (e) { toast('The page could not be saved', true); } busy(false); };
    decode(p.orig).then(function (c) { orig = c; chips(); enhChips(); paint(); });
    window.addEventListener('resize', paint);
  }

  /* ── one document ── */
  function openDoc(d) {
    S.doc = d;
    var L = document.createElement('div'); L.className = 'layer light'; L.id = 'docL'; document.body.appendChild(L);
    var q = function (s) { return L.querySelector(s); };
    var save = async function () { if (d.mem) return; await Store.put(d); await loadDocs(); };
    function paint() {
      var req = d.reqId ? S.reqs.filter(function (r) { return r.id === d.reqId; })[0] : null, canSubmit = d.reqId && !d.submittedAt && d.pages.length && (!req || req.status === 'PENDING');
      L.innerHTML = '<div class="lh"><button data-x>‹ Back</button><div class="t">' + esc(d.name) + '</div><button data-del style="color:var(--bad)">' + (d.mem ? 'Discard' : 'Delete') + '</button></div>'
        + '<div style="flex:1;overflow:auto"><div style="padding:12px 16px 0"><input class="name" data-name value="' + esc(d.name) + '" maxlength="80" aria-label="Document name"></div>'
        + (d.reqId ? '<div class="note">For the Store request <b>' + esc(d.reqNo || '') + '</b>' + (d.submittedAt ? ' · submitted ' + esc(when(d.submittedAt)) : ' · press Submit when every paper is scanned') + '</div>' : '')
        + (d.pages.length ? '<div class="grid">' + d.pages.map(function (p, i) {
          return '<div class="pg"><img src="' + esc(p.thumb || p.out) + '" data-e="' + i + '" alt="Page ' + (i + 1) + '"><span class="no">' + (i + 1) + '</span><div class="ac"><span data-l="' + i + '">' + (i > 0 ? '‹' : '&nbsp;') + '</span><span data-e="' + i + '">Edit</span><span class="x" data-rm="' + i + '">✕</span><span data-r="' + i + '">' + (i < d.pages.length - 1 ? '›' : '&nbsp;') + '</span></div></div>';
        }).join('') + '</div>' : '<div class="empty">No page.</div>')
        + '<div class="btns"><button class="btn gray" data-cam>＋ Camera</button><button class="btn gray" data-gal>＋ Gallery</button></div>'
        + '<div class="btns"><button class="btn gray" data-enh>Enhance all pages</button></div>'
        + '<div class="btns"><button class="btn" data-pdf>Save PDF</button><button class="btn gray" data-shr>Share</button><button class="btn gray" data-jpg>Save JPG</button></div>'
        + (d.mem ? '<div class="note">This scan is not kept in the app: save the PDF / JPG or share it before you go back.</div>' : '')
        + (canSubmit ? '<div class="btns"><button class="btn green" data-sub>Submit ' + d.pages.length + ' page' + (d.pages.length === 1 ? '' : 's') + ' to the Store</button></div>' : '') + '<div style="height:30px"></div></div>';
      q('[data-x]').onclick = close;
      q('[data-name]').onchange = async function (e) { d.name = e.target.value.trim() || d.name; await save(); paint(); };
      q('[data-del]').onclick = async function () { if (!confirm((d.mem ? 'Discard' : 'Delete') + ' "' + d.name + '"?')) return; if (!d.mem) { await Store.del(d.id); await loadDocs(); } L.remove(); S.doc = null; paintHome(); };
      q('[data-enh]').onclick = async function () {
        if (!d.pages.length) return toast('Scan a page first', true);
        var lv = window.IosDialog && IosDialog.choose ? await IosDialog.choose('Enhance all ' + d.pages.length + ' page' + (d.pages.length === 1 ? '' : 's') + ' (more pixels, cleaner, sharper). Ultra x4 is slow and makes big files.', [{ label: 'Sharp', value: 1 }, { label: 'HD x2', value: 2 }, { label: 'Ultra x4', value: 3 }, { label: 'Off (as the camera took it)', value: 0 }, { label: 'Cancel', value: null, cancel: true }]) : +prompt('Enhance level: 0 off, 1 Sharp, 2 HD x2, 3 Ultra x4', '2');
        if (lv == null || isNaN(lv)) return;
        try { for (var i = 0; i < d.pages.length; i++) { d.pages[i].enh = lv; var pre = 'Page ' + (i + 1) + ' of ' + d.pages.length + ': '; busy(true, pre + 'starting...'); await renderPage(d.pages[i], function (t) { busy(true, pre + t); }); } d.submittedAt = null; await save(); toast('Enhanced: ' + ENH_NAMES[lv]); }
        catch (e) { toast('A page could not be enhanced (the phone may be short of memory): ' + (e.message || e), true); }
        busy(false); paint();
      };
      [].forEach.call(L.querySelectorAll('[data-e]'), function (b) { b.onclick = function () { var i = +b.getAttribute('data-e'); openEditor(d.pages[i], async function (np) { d.pages[i] = np; d.submittedAt = null; await save(); paint(); }); }; });
      [].forEach.call(L.querySelectorAll('[data-rm]'), function (b) { b.onclick = async function () { if (!confirm('Remove this page?')) return; d.pages.splice(+b.getAttribute('data-rm'), 1); await save(); paint(); }; });
      [].forEach.call(L.querySelectorAll('[data-l]'), function (b) { b.onclick = async function () { var i = +b.getAttribute('data-l'); if (i > 0) { d.pages.splice(i - 1, 0, d.pages.splice(i, 1)[0]); await save(); paint(); } }; });
      [].forEach.call(L.querySelectorAll('[data-r]'), function (b) { b.onclick = async function () { var i = +b.getAttribute('data-r'); if (i < d.pages.length - 1) { d.pages.splice(i + 1, 0, d.pages.splice(i, 1)[0]); await save(); paint(); } }; });
      q('[data-cam]').onclick = function () { d.exported = false; openCamera(async function (ps) { if (ps.length) { d.pages = d.pages.concat(ps); d.submittedAt = null; await save(); paint(); } }); };
      q('[data-gal]').onclick = function () { importPick(async function (ps) { if (ps.length) { d.pages = d.pages.concat(ps); d.submittedAt = null; await save(); paint(); } }); };
      q('[data-pdf]').onclick = function () { d.exported = true; exportPdf(d, false); };
      q('[data-shr]').onclick = function () { d.exported = true; exportPdf(d, true); };
      q('[data-jpg]').onclick = function () { d.exported = true; exportJpg(d); };
      if (q('[data-sub]')) q('[data-sub]').onclick = function () { submitRequest(d, function () { paint(); }); };
    }
    function close() {
      if (d.mem && d.pages.length && !d.exported && !confirm('Go back and drop these ' + d.pages.length + ' page' + (d.pages.length === 1 ? '' : 's') + '? Nothing is kept in the app: save the PDF / JPG first if you need them.')) return;
      L.remove(); S.doc = null; paintHome();
    }
    paint();
  }
  var safe = function (s) { return String(s || 'scan').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'scan'; };
  function loadScript(src) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
  async function makePdf(d) {
    if (!window.jspdf) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
    var J = window.jspdf.jsPDF, pdf = null;
    d.pages.forEach(function (p, i) {
      var land = p.ow > p.oh, pw = land ? 297 : 210, ph = land ? 210 : 297, k = Math.min(pw / p.ow, ph / p.oh), iw = p.ow * k, ih = p.oh * k;
      if (!pdf) pdf = new J({ unit: 'mm', format: [210, 297], orientation: land ? 'l' : 'p' }); else pdf.addPage([210, 297], land ? 'l' : 'p');
      pdf.addImage(p.out, 'JPEG', (pw - iw) / 2, (ph - ih) / 2, iw, ih);
    });
    return pdf;
  }
  async function exportPdf(d, share) {
    if (!d.pages.length) return toast('Scan a page first', true);
    busy(true, 'Making the PDF...');
    try {
      var pdf = await makePdf(d), name = safe(d.name) + '.pdf';
      if (share && navigator.canShare) {
        var f = new File([pdf.output('blob')], name, { type: 'application/pdf' });
        if (navigator.canShare({ files: [f] })) { busy(false); try { await navigator.share({ files: [f], title: d.name }); } catch (e) { } return; }
      }
      pdf.save(name); toast(share ? 'Sharing is not available here: the PDF was saved' : 'PDF saved');
    } catch (e) { toast('The PDF could not be made: ' + (e.message || e), true); }
    busy(false);
  }
  async function exportJpg(d) {
    if (!d.pages.length) return toast('Scan a page first', true);
    for (var i = 0; i < d.pages.length; i++) {
      var a = document.createElement('a'); a.href = d.pages[i].out; a.download = safe(d.name) + '_' + (i + 1) + '.jpg'; document.body.appendChild(a); a.click(); a.remove();
      await new Promise(function (r) { setTimeout(r, 350); });
    }
    toast(d.pages.length + ' JPG saved');
  }

  /* ── submit the pages of a request ── */
  async function smaller(url) { var c = await decode(url), q = 0.7; for (var i = 0; i < 4; i++) { var o = jpeg(c, q); if (o.length < 1400000) return o; q -= 0.12; c = fitCanvas(c, c.width, c.height, Math.round(Math.max(c.width, c.height) * 0.8)); } return jpeg(c, 0.5); }
  async function submitRequest(d, after) {
    if (!d.reqId || !d.pages.length) return;
    busy(true, 'Sending the pages...');
    var pages = [];
    try {
      for (var i = 0; i < d.pages.length; i++) {
        busy(true, 'Uploading page ' + (i + 1) + ' of ' + d.pages.length + '...');
        var link = null;
        try { if (window.sarvPhotoUpload) link = await window.sarvPhotoUpload(d.pages[i].out, 'scan'); } catch (e) { link = null; }
        pages.push(link || (d.pages[i].out.length > 1400000 ? await smaller(d.pages[i].out) : d.pages[i].out));
      }
    } catch (e) { busy(false); return toast('The pages could not be prepared', true); }
    var r = await rpc('scan_request_submit', { p_id: d.reqId, p_pages: pages });
    busy(false);
    if (!r.ok) return toast(ERR[r.error] || ('Not sent: ' + (r.detail || r.error)), true);
    d.submittedAt = Date.now(); try { await Store.del(d.id); } catch (e) { } await loadDocs(); buzz([20, 40, 20]);   // sent: nothing of it stays on the phone
    toast('Submitted: the Store sees the ' + pages.length + ' page' + (pages.length === 1 ? '' : 's') + ' now');
    var dl = document.getElementById('docL'); if (dl && S.doc && S.doc.id === d.id) { dl.remove(); S.doc = null; }
    loadReqs(); if (after) after();
  }

  /* ── start ── */
  async function start() {
    try {
      ME = await SARV_GATE.boot({ url: SUPABASE_URL, key: SUPABASE_ANON, app: APP_KEY, label: 'Scanner' });
      if (!ME) return;
    } catch (e) { return; }
    SB = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON, { auth: { persistSession: false } });
    ME = ME && ME.id ? ME : { id: 'local' };
    if (window.sarvSsoPrebootDone) window.sarvSsoPrebootDone();
    await purgeLegacy(); shell(); await loadDocs(); paintHome(); loadReqs();
    var ms = window.sarvSyncMs ? window.sarvSyncMs('scanner', 8000) : 8000;
    setInterval(function () { if (document.visibilityState !== 'hidden' && !S.doc) loadReqs(); }, ms);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') loadReqs(); });
  }
  window.ScannerApp = { S: S, start: start, renderPage: renderPage, submitRequest: submitRequest, paintReqs: paintReqs, makePdf: makePdf };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
