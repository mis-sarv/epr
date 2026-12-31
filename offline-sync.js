/* ════════════════════════════════════════════════════════════════════
   SARV INDIA — OFFLINE DATA CACHE + "Online / Sync Live" PILL
   ────────────────────────────────────────────────────────────────────
   Load this FIRST in <head> of every page (before supabase-js and
   sso-gate.js): supabase-js captures window.fetch when the client is
   created, so the wrapper must already be in place.

   What it does (APK only — on a normal browser it does nothing unless
   localStorage 'sarv_offline_web' = '1'):

   1. Every Supabase READ (GET /rest/v1/..., HEAD counts, and read-type
      RPCs) is fetched from the network first and its answer is saved in
      IndexedDB ('sarv_offline' / 'resp') with the time it was synced.
   2. If the network fails (or is too slow, > NET_WAIT ms, while a saved
      copy exists) the saved answer is returned instead, so the page keeps
      working with the data of the last sync.
   3. WRITES (POST/PATCH/DELETE to tables, save/delete/decide/... RPCs,
      logins, Edge Functions) are NEVER replayed from the cache: offline
      they fail exactly as before, so nothing is ever "saved" falsely.
   4. A small pill at the top shows  ● Online · Sync Live  or
      ● Offline · Last sync 10-11 3:28 PM. Pages inside ERP iframes report
      to the top window's pill instead of drawing their own.

   The app CODE itself (HTML/JS) is already inside the APK / OTA bundle,
   and the CDN libraries (supabase-js, Tailwind, React, fonts…) are
   cached by the native CdnCacheWebViewClient — so code + data both work
   offline.
   ════════════════════════════════════════════════════════════════════ */

/* ═══ SYNC SPEED (2026-11-27, after the 27-11 database freeze) ═══
   How often each app re-reads its data, set by the Admin per app in ERP › Admin Panel › System Health › App sync
   speed (app_settings 'sync_intervals' = {key: seconds}; store-core.js SARV_SYNC_APPS lists the keys). Every timer that
   used a fixed 5 s asks  sarvSyncMs('<key>', <its old default in ms>)  when the page starts: the Admin's seconds
   (2 … 3600) when set, else that default, so nothing changes until the Admin sets a value. The list is kept on the
   device (localStorage sarv_sync_cfg_v1) and read again in the background when older than 10 minutes, so a change
   reaches every page the next time it is opened. app_settings is readable before login. */
(function () {
  'use strict';
  if (window.sarvSyncMs) return;
  var K = 'sarv_sync_cfg_v1', HOST = 'jdlzgjgxxjkjejkhvdij.supabase.co', cfg = {}, at = 0;
  var ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpkbHpnamd4eGpramVqa2h2ZGlqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwODUwMDcsImV4cCI6MjEwNTY2MTAwN30.ow4i6e78i-dGoJJh2-N4FX6EQE7f2FRQDgCMJHpxAWk';
  try { var c = JSON.parse(localStorage.getItem(K) || 'null'); if (c && typeof c.cfg === 'object') { cfg = c.cfg || {}; at = Number(c.at) || 0; } } catch (e) {}
  window.sarvSyncMs = function (key, defMs) {
    var s = Number(cfg && cfg[key]);
    return (isFinite(s) && s >= 2 && s <= 3600) ? Math.round(s * 1000) : defMs;
  };
  if (Date.now() - at > 600000 && window.fetch) {
    setTimeout(function () {
      window.fetch('https://' + HOST + '/rest/v1/app_settings?key=eq.sync_intervals&select=value', { headers: { apikey: ANON, Authorization: 'Bearer ' + ANON } })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (rows) {
          if (!Array.isArray(rows)) return;
          var v = rows[0] && rows[0].value;
          cfg = (v && typeof v === 'object') ? v : {};
          try { localStorage.setItem(K, JSON.stringify({ at: Date.now(), cfg: cfg })); } catch (e) {}
        }).catch(function () {});
    }, 3000);
  }
})();

/* ═══ ERP LOGIN ON EVERY TABLE REQUEST (SECURITY PHASE 2, 2026-11-26) ═══
   Every page (browser AND APK) sends the user's ERP session token as the header x-sarv-token on its
   Supabase table requests (/rest/v1/…), so the database can let only a logged-in ERP user read / write
   the tables (RLS: public.sarv_req_ok_(), sql/SECURITY_PHASE2_MIGRATION.sql) instead of anyone holding
   the public anon key. Installed BEFORE supabase-js captures fetch and before the offline cache below.
   Safe start: the header is only sent once a probe request with it has gone through on this device
   (localStorage sarv_hdr_ok '1', probed again once a day); a server / network that refuses the header
   ('0') keeps the requests exactly as before. RPCs carry the token in their body already; the header
   just rides along. Never sent to any other host. */
(function () {
  'use strict';
  if (window.__sarvTokHdr || !window.fetch) return;
  window.__sarvTokHdr = true;
  var HOST = 'jdlzgjgxxjkjejkhvdij.supabase.co', HDR = 'x-sarv-token', K_OK = 'sarv_hdr_ok', K_AT = 'sarv_hdr_at';
  var ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpkbHpnamd4eGpramVqa2h2ZGlqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwODUwMDcsImV4cCI6MjEwNTY2MTAwN30.ow4i6e78i-dGoJJh2-N4FX6EQE7f2FRQDgCMJHpxAWk';
  var orig = window.fetch.bind(window);
  var ls = function (k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  var lsSet = function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} };
  function want(url) { return typeof url === 'string' && url.indexOf(HOST) >= 0 && url.indexOf('/rest/v1/') >= 0; }
  /* DEVICE ID (2026-12-24, sql/LOGIN_TWO_DEVICES_MIGRATION.sql): one random id per browser / APK, kept in
     localStorage sarv_device_id and NEVER cleared at logout. Sent as x-sarv-device on every /rest/v1/ request,
     also before login, so the server counts logins per DEVICE: a login again on the same device replaces its
     own session, a user may stay logged in on 2 devices, a 3rd device logs out the one used least recently. */
  var DEV = (function () {
    var v = ls('sarv_device_id');
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(v)) {
      try { var a = new Uint8Array(16); crypto.getRandomValues(a); v = 'd' + Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
      catch (e) { v = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12); }
      lsSet('sarv_device_id', v);
    }
    return v;
  })();
  window.sarvDeviceId = function () { return DEV; };
  /* Storage (uploads / overwrites / deletes / private files, SECURITY PHASE 3): the same header on /storage/v1/,
     never on a public file link (/object/public/: a plain download needs nothing). Its own flag sarv_hdr_st_ok,
     probed the same way (the storage API answers its own CORS). */
  var K_SOK = 'sarv_hdr_st_ok', K_SAT = 'sarv_hdr_st_at';
  function wantSt(url) { return typeof url === 'string' && url.indexOf(HOST) >= 0 && url.indexOf('/storage/v1/') >= 0 && url.indexOf('/object/public/') < 0; }
  if (ls(K_SOK) !== '1' || Date.now() - Number(ls(K_SAT) || 0) > 86400000) {
    var tokS = ls('sarv_sso_token');
    if (tokS) {
      var su = 'https://' + HOST + '/storage/v1/bucket/sarv-pdfs', sh = { apikey: ANON, Authorization: 'Bearer ' + ANON };
      orig(su, { headers: Object.assign({ 'x-sarv-token': tokS }, sh) })
        .then(function () { lsSet(K_SOK, '1'); lsSet(K_SAT, String(Date.now())); })   // any answer = the header passed CORS
        .catch(function () {
          orig(su, { headers: sh }).then(function () { lsSet(K_SOK, '0'); lsSet(K_SAT, String(Date.now())); }).catch(function () {});
        });
    }
  }
  /* One probe a day per device: does the API take the header? The header is sent unless a probe said NO
     ('0'): since Phase 2 the tables answer only with it, so a new device must send it from its very first
     request (the API's CORS was checked to allow it). A probe that fails is tried once more WITHOUT the
     header: only "with fails, without works" (= the header itself is refused) writes '0'; both failing
     = simply offline, nothing is written. */
  if (ls(K_OK) !== '1' || Date.now() - Number(ls(K_AT) || 0) > 86400000) {
    var tok0 = ls('sarv_sso_token');
    if (tok0) {
      var pu = 'https://' + HOST + '/rest/v1/app_settings?select=key&limit=1', ph = { apikey: ANON, Authorization: 'Bearer ' + ANON };
      orig(pu, { headers: Object.assign({ 'x-sarv-token': tok0 }, ph) })
        .then(function (r) { lsSet(K_OK, r.ok ? '1' : '0'); lsSet(K_AT, String(Date.now())); })
        .catch(function () {
          orig(pu, { headers: ph }).then(function (r) { if (r.ok) { lsSet(K_OK, '0'); lsSet(K_AT, String(Date.now())); } }).catch(function () {});
        });
    }
  }
  /* Console test for Security Phase 3: type  sarvStorageTest()  in F12 › Console of any ERP page.
     Uploads one tiny text file to the private test bucket 'sarv-hdr-test' (sql/SECURITY_PHASE3_PRECHECK.sql)
     A) with the real token (should pass) and B) with a wrong one (should be refused), and shows both. */
  window.sarvStorageTest = function () {
    var base = 'https://' + HOST + '/storage/v1/object/sarv-hdr-test/', tok = ls('sarv_sso_token');
    var go = function (name, t) {
      return orig(base + name + '_' + Date.now() + '.txt', { method: 'POST', body: 'ok',
        headers: { apikey: ANON, Authorization: 'Bearer ' + ANON, 'Content-Type': 'text/plain', 'x-sarv-token': t } })
        .then(function (r) { return r.text().then(function (x) { return r.status + ' ' + x; }); })
        .catch(function (e) { return 'NETWORK / CORS ERROR: ' + (e && e.message); });
    };
    if (!tok) { console.log('Not logged in: open this page after the launcher login.'); return 'no token'; }
    return go('a', tok).then(function (a) {
      return go('b', 'wrong-token').then(function (b) {
        var msg = 'A (real token): ' + a + '\nB (wrong token): ' + b + '\nstorage flag: ' + ls(K_SOK);
        console.log(msg); try { alert(msg); } catch (e) {}
        return msg;
      });
    });
  };
  window.fetch = function (input, init) {
    try {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      var tok = ls('sarv_sso_token');
      var devOn = ls(K_OK) !== '0' && want(url);
      if ((tok && (devOn || (ls(K_SOK) === '1' && wantSt(url)))) || (devOn && DEV)) {
        var h = new Headers((init && init.headers) || (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined));
        if (tok && !h.has(HDR)) h.set(HDR, tok);
        if (devOn && DEV && !h.has('x-sarv-device')) h.set('x-sarv-device', DEV);
        init = Object.assign({}, init || {}, { headers: h });
      }
    } catch (e) {}
    return orig(input, init);
  };
})();

/* ═══ PRIVATE FILES (SECURITY PHASE 5, 2026-11-26) ═══
   The file buckets sarv-pdfs / packing-slips / sales-orders / printing-lot become PRIVATE
   (sql/SECURITY_PHASE5_FILES_PRIVATE.sql). Every link saved in the database still reads
   https://<project>/storage/v1/object/public/<bucket>/<path>; this block turns such a link, wherever a page
   uses it, into a SIGNED link (storage /object/sign, asked with the ERP login token x-sarv-token, which the
   sarv_st_* storage rules accept) so no page had to change:
     fetch()                pdf.js previews, PDF / photo downloads, html2canvas, pdf-lib  → signed (1 h)
     <img> / <iframe> / <embed> / <object> / <source> src, inline style url(...)  → rewritten (MutationObserver,
                            and the <img>.src property for images made in code)
     window.open(link)      → opened signed (a blank tab first on a PC, so the popup is still allowed)
     a click on <a href>    → opened signed (only when the page did not handle the click itself)
     WhatsApp links (wa.me / api.whatsapp.com) in window.open / a click, navigator.share text / url,
     navigator.clipboard.writeText → every file link inside gets a 30-DAY signed link (sent to vendors /
                            buyers, who have no login)
   Links are signed in batches (one request per bucket every ~25 ms) and kept until 2 minutes before they
   expire. No login token / a refused signing = the original link is used (it still works while the bucket is
   public, so this block can run before the switch). Console check: sarvFilesTest(). */
(function () {
  'use strict';
  if (window.__sarvFiles || !window.fetch) return;
  window.__sarvFiles = true;
  var HOST = 'jdlzgjgxxjkjejkhvdij.supabase.co', BASE = 'https://' + HOST + '/storage/v1';
  var ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpkbHpnamd4eGpramVqa2h2ZGlqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwODUwMDcsImV4cCI6MjEwNTY2MTAwN30.ow4i6e78i-dGoJJh2-N4FX6EQE7f2FRQDgCMJHpxAWk';
  // sarv-photos: the photos moved out of the database (PHOTOS IN THE BUCKET below)
  var PRIV = { 'sarv-pdfs': 1, 'packing-slips': 1, 'sales-orders': 1, 'printing-lot': 1, 'sarv-photos': 1 };
  var VIEW_SEC = 3600, LINK_SEC = 86400, SHARE_SEC = 30 * 86400;
  var fetch0 = window.fetch.bind(window);
  var ls = function (k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  var native = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());

  /* NATIVE "OPEN WITH" FOR PDFs (2026-12-05): in the APK, a PDF http(s) link opens through Android's chooser
     (Google Drive / a PDF viewer) via SarvAlarm.openPdf, not inside a web browser. The link given here is the
     SIGNED one (private bucket), which the native side can download. A blob: / data: PDF (a page-built preview) is
     left to open as before. openOut(u) is used in place of the native window.open below. */
  function isPdfUrl(u) {
    if (!u) return false; u = String(u).toLowerCase();
    if (u.indexOf('http:') !== 0 && u.indexOf('https:') !== 0) return false;
    var c = u.length, q = u.indexOf('?'); if (q >= 0) c = Math.min(c, q);
    var h = u.indexOf('#'); if (h >= 0) c = Math.min(c, h);
    return u.slice(0, c).slice(-4) === '.pdf';
  }
  function openPdfNative(u) {
    try {
      var p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SarvAlarm;
      if (p && p.openPdf) { p.openPdf({ url: u }); return true; }
    } catch (e) {}
    return false;
  }
  /* ── EVERY PDF OPENS IN THE SOFTWARE (2026-12-19) ─────────────────────────────────────────────────────────────────────────────────
     A PDF (a link, window.open, a page-built blob: / data: PDF, a jsPDF .save()) opens in pdf-viewer.js's full-screen viewer (SarvPdf, loaded on first use into the
     TOP window), never in Chrome / a new tab / Android's "Open with" chooser. Download and Print are buttons of that viewer. If the viewer cannot load (no
     internet the first time) the old way is used as a fallback. Off for a browser with localStorage sarv_pdf_inapp = 0. */
  var INAPP = ls('sarv_pdf_inapp') !== '0', blobTypes = {};
  try {
    var cou0 = URL.createObjectURL;
    URL.createObjectURL = function (o) { var u = cou0.apply(URL, arguments); try { if (o && o.type) blobTypes[u] = String(o.type).toLowerCase(); } catch (e) {} return u; };
  } catch (e) {}
  function isPdfBlob(u) { return typeof u === 'string' && u.indexOf('blob:') === 0 && blobTypes[u] === 'application/pdf'; }
  function isPdfData(u) { return typeof u === 'string' && /^data:application\/pdf/i.test(u); }
  function isPdfPath(p) { return /\.pdf$/i.test(String(p || '')); }
  function pdfLike(u) { u = u == null ? '' : String(u); if (!u) return false; if (isPdfBlob(u) || isPdfData(u)) return true; var m = parse(u) || parseShare(u); return m ? isPdfPath(m.path) : isPdfUrl(u); }
  function viewerHost() { try { if (window.top && window.top !== window && window.top.document) return window.top; } catch (e) {} return window; }
  var viewerJob = {};
  function ensureViewer(host) {
    if (host.SarvPdf) return Promise.resolve(host.SarvPdf);
    if (!viewerJob.p) viewerJob.p = new Promise(function (res, rej) {
      try {
        var sc = host.document.createElement('script'); sc.src = new host.URL('pdf-viewer.js?v=20261219a', host.location.href).href;
        sc.onload = function () { host.SarvPdf ? res(host.SarvPdf) : rej(new Error('no viewer')); }; sc.onerror = function () { viewerJob.p = null; rej(new Error('viewer did not load')); };
        (host.document.head || host.document.documentElement).appendChild(sc);
      } catch (e) { viewerJob.p = null; rej(e); }
    });
    return viewerJob.p;
  }
  function openInApp(src, name) {
    if (!INAPP) return Promise.reject(new Error('off'));
    var host = viewerHost();
    return ensureViewer(host).then(function (v) { return v.open(src, { name: name }); });
  }
  window.sarvOpenPdf = function (src, name) { return openInApp(src, name).catch(function () { var u = typeof src === 'string' ? src : ''; if (u) legacyOpen(u); }); };
  function stubWin() {
    var noop = function () {}, loc = { href: '', replace: noop, assign: noop };
    return { closed: false, close: noop, focus: noop, blur: noop, print: noop, postMessage: noop, location: loc, document: { write: noop, writeln: noop, open: noop, close: noop } };
  }
  function legacyOpen(u, name, feat) {
    if (native && isPdfUrl(u) && openPdfNative(u)) return;   // old way: the system chooser
    open0.call(window, u, name, feat);
  }
  function openOut(u, name, feat) {
    if (pdfLike(u)) { openInApp(u).catch(function () { legacyOpen(u, name, feat); }); return; }
    legacyOpen(u, name, feat);
  }

  /* SAVE A PAGE-GENERATED PDF (2026-12-07): the WebView cannot save a blob: / data: download (a.download / doc.save
     do nothing in the APK), so every page that builds a PDF should hand it here. In the APK it goes to native
     SarvAlarm.savePdf (base64) → written to a file and opened via Android's "Open with" chooser; in a browser it
     downloads normally. `src` may be a jsPDF doc, a Blob, a data: URI, or an http(s) URL. Returns a Promise. */
  function dataToBlob_(dataUri) {
    var parts = String(dataUri).split(','), meta = parts[0] || '', b64 = parts[1] || '';
    var mime = (meta.match(/data:([^;]+)/) || [])[1] || 'application/pdf';
    var bin = atob(b64), len = bin.length, arr = new Uint8Array(len);
    for (var i = 0; i < len; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }
  function blobToB64_(blob) {
    return new Promise(function (res, rej) { var r = new FileReader(); r.onerror = function () { rej(r.error); }; r.onload = function () { res(String(r.result || '')); }; r.readAsDataURL(blob); });
  }
  window.sarvSavePdf = function (src, name) {
    name = name || 'document.pdf'; if (String(name).slice(-4).toLowerCase() !== '.pdf') name += '.pdf';
    var toBlob;
    try {
      if (src && typeof src.output === 'function') {            // a jsPDF doc
        try { toBlob = Promise.resolve(src.output('blob')); }
        catch (e) { toBlob = Promise.resolve(dataToBlob_(src.output('datauristring'))); }
      } else if (typeof Blob !== 'undefined' && src instanceof Blob) toBlob = Promise.resolve(src);
      else if (typeof src === 'string' && src.indexOf('data:') === 0) toBlob = Promise.resolve(dataToBlob_(src));
      else if (typeof src === 'string' && (src.indexOf('http:') === 0 || src.indexOf('https:') === 0)) toBlob = fetch(src).then(function (r) { return r.blob(); });
      else toBlob = Promise.reject(new Error('sarvSavePdf: unsupported source'));
    } catch (e) { toBlob = Promise.reject(e); }
    return toBlob.then(function (blob) {
      if (INAPP) return openInApp(blob, name).then(function () {                    // shown in the software; a browser also saves the file
        if (!native) { try { var u0 = URL.createObjectURL(blob), a0 = document.createElement('a'); a0.__sarvSkip = true; a0.__sarvStamped = true; a0.href = u0; a0.download = name; a0.style.display = 'none'; document.body.appendChild(a0); a0.click(); a0.remove(); setTimeout(function () { try { URL.revokeObjectURL(u0); } catch (e) {} }, 30000); } catch (e) {} }
      }, function () { return saveOld(blob); });
      return saveOld(blob);
    });
    function saveOld(blob) {
      var P = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SarvAlarm;
      if (native && P && P.savePdf) {                           // APK with the new plugin: file + "Open with"
        return blobToB64_(blob).then(function (d) { var c = d.indexOf(','); return P.savePdf({ name: name, base64: c >= 0 ? d.slice(c + 1) : d }); });
      }
      var url = URL.createObjectURL(blob), a = document.createElement('a');   // browser (or old APK): normal download
      a.__sarvSkip = true; a.__sarvStamped = true; a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 30000);
    }
  };

  var RE1 = /^https?:\/\/jdlzgjgxxjkjejkhvdij\.supabase\.co\/storage\/v1\/object\/public\/([^\/?#]+)\/([^?#]+)/;
  var reAll = function () { return /https?:\/\/jdlzgjgxxjkjejkhvdij\.supabase\.co\/storage\/v1\/object\/(?:public\/[^\s"'<>)]+|sign\/[^\s"'<>)?]+\?token=[^\s"'<>)&]+)/g; };
  var RE_SIGNED = /^https?:\/\/jdlzgjgxxjkjejkhvdij\.supabase\.co\/storage\/v1\/object\/sign\/([^\/?#]+)\/([^?#]+)\?token=/;
  function parse(u) {
    if (u && typeof u !== 'string') u = String(u);
    var m = u ? RE1.exec(u) : null;
    if (!m || !PRIV[m[1]]) return null;
    var p; try { p = decodeURIComponent(m[2]); } catch (e) { p = m[2]; }
    return { bucket: m[1], path: p, raw: u };
  }
  // for a link that LEAVES the ERP: a public link, or one already signed for a short time (an <a> of a page)
  function parseShare(u) {
    var r = parse(u); if (r) return r;
    var m = u ? RE_SIGNED.exec(String(u)) : null;
    if (!m || !PRIV[m[1]]) return null;
    var p; try { p = decodeURIComponent(m[2]); } catch (e) { p = m[2]; }
    return { bucket: m[1], path: p, raw: String(u) };
  }

  // ── signing, in batches ──
  var CACHE = {}, Q = {};
  function sign(info, sec) {
    var key = info.bucket + '|' + sec + '|' + info.path, c = CACHE[key];
    if (c && c.until > Date.now()) return Promise.resolve(c.url);
    return new Promise(function (res) {
      var qk = info.bucket + '|' + sec, q = Q[qk] || (Q[qk] = { paths: {}, raw: {}, t: 0 });
      (q.paths[info.path] = q.paths[info.path] || []).push(res);
      q.raw[info.path] = info.raw;
      if (!q.t) q.t = setTimeout(function () { flush(qk, info.bucket, sec); }, 25);
    });
  }
  function flush(qk, bucket, sec) {
    var q = Q[qk]; delete Q[qk];
    var paths = Object.keys(q.paths);
    var done = function (map) {
      paths.forEach(function (p) {
        var u = map[p] || q.raw[p];   // not signed = the original link
        if (map[p]) CACHE[bucket + '|' + sec + '|' + p] = { url: u, until: Date.now() + (sec - 120) * 1000 };
        q.paths[p].forEach(function (r) { r(u); });
      });
    };
    var tok = ls('sarv_sso_token');
    if (!tok) return done({});
    fetch0(BASE + '/object/sign/' + bucket, {
      method: 'POST', body: JSON.stringify({ expiresIn: sec, paths: paths }),
      headers: { apikey: ANON, Authorization: 'Bearer ' + ANON, 'Content-Type': 'application/json', 'x-sarv-token': tok }
    }).then(function (r) { return r.ok ? r.json() : []; })
      .then(function (arr) {
        var map = {};
        (Array.isArray(arr) ? arr : []).forEach(function (x) { if (x && x.signedURL && !x.error && x.path) map[x.path] = encodeURI(BASE + x.signedURL); });
        done(map);
      })
      .catch(function () { done({}); });
  }
  // every file link inside a text / an (encoded) WhatsApp link → its signed link
  function signText(s, sec) {
    s = String(s == null ? '' : s);
    var dec; try { dec = decodeURIComponent(s); } catch (e) { dec = s; }
    var found = [];
    (dec.match(reAll()) || []).concat(s.match(reAll()) || []).forEach(function (u) { if (parseShare(u) && found.indexOf(u) < 0) found.push(u); });
    if (!found.length) return Promise.resolve(s);
    return Promise.all(found.map(function (u) { return sign(parseShare(u), sec); })).then(function (sg) {
      var out = s;
      found.forEach(function (u, i) { out = out.split(encodeURIComponent(u)).join(encodeURIComponent(sg[i])).split(u).join(sg[i]); });
      return out;
    });
  }
  function hasFile(s) {
    s = String(s || ''); var dec; try { dec = decodeURIComponent(s); } catch (e) { dec = s; }
    return (dec.match(reAll()) || []).some(function (u) { return !!parseShare(u); });
  }
  var isWa = function (s) { return /^(https?:)?\/\/(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)\//i.test(String(s || '')) || /^whatsapp:/i.test(String(s || '')); };

  // ── fetch ──
  var fetchPrev = window.fetch;
  window.fetch = function (input, init) {
    try {
      var url = typeof input === 'string' ? input : (typeof URL !== 'undefined' && input instanceof URL) ? String(input) : '';
      var m = url && (!init || !init.method || /^GET$/i.test(init.method)) ? parse(url) : null;
      if (m) return sign(m, VIEW_SEC).then(function (su) { return fetchPrev(su, init); });
    } catch (e) {}
    return fetchPrev(input, init);
  };

  // ── window.open ──
  var open0 = window.open;
  window.open = function (url, name, feat) {
    var s = url == null ? '' : String(url), m = parse(s), wa = isWa(s) && hasFile(s);
    if (INAPP && pdfLike(s) && !wa) {                                   // a PDF: in the software's own viewer, not a new tab
      if (m) sign(m, VIEW_SEC).then(function (u) { openInApp(u).catch(function () { legacyOpen(u, name, feat); }); });
      else openInApp(s).catch(function () { legacyOpen(s, name, feat); });
      return stubWin();
    }
    if (!m && !wa) return open0.apply(window, arguments);
    var job = m ? sign(m, VIEW_SEC) : signText(s, SHARE_SEC);
    if (native) { job.then(function (u) { openOut(u, name, feat); }); return null; }
    var w = open0.call(window, 'about:blank', name || '_blank', feat);
    job.then(function (u) {
      if (w && !w.closed) { try { w.location.replace(u); } catch (e) { try { w.location = u; } catch (e2) {} } }
      else open0.call(window, u, name, feat);
    });
    return w;
  };

  /* a PDF link (or a download link of a PDF) opens in the viewer; runs BEFORE the signing handler below (same capture phase, registered first) */
  function pdfBlobOf(u) { return fetch(u).then(function (r) { return r.blob(); }); }
  function saveCopy(a, href) { try { var d = document.createElement('a'); d.__sarvSkip = true; d.__sarvStamped = true; d.href = href; d.download = a.download || 'document.pdf'; d.style.display = 'none'; document.body.appendChild(d); d.click(); d.remove(); } catch (e) {} }
  function pdfLink(a) {
    var href = a.getAttribute('href') || a.href || '', name = a.getAttribute('download') || '';
    if (isPdfBlob(a.href) || isPdfData(href)) {
      return pdfBlobOf(a.href || href).then(function (b) { return openInApp(b, name || 'document.pdf'); }).then(function () { if (!native && a.hasAttribute('download')) saveCopy(a, a.href || href); });
    }
    var m = parse(href) || parseShare(href);
    return (m ? sign(m, VIEW_SEC) : Promise.resolve(href)).then(function (u) { return openInApp(u, name || undefined); });
  }
  document.addEventListener('click', function (e) {
    if (!INAPP || e.button !== 0 || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || a.__sarvSkip || a.hasAttribute('data-no-inapp') || !pdfLike(a.getAttribute('href') || a.href)) return;
    try { if (window.sarvStampsLink_ && window.sarvStampsLink_(a)) return; } catch (x) {}   // the ERP stamps this one itself (store-core.js) and then hands it to the viewer
    e.preventDefault(); e.stopImmediatePropagation();
    pdfLink(a).catch(function () { var h = a.getAttribute('href') || ''; legacyOpen(h); });
  }, true);
  /* a download made by code: jsPDF's .save() / FileSaver click a DETACHED <a download href=blob:...>; such a PDF opens in the viewer, and a browser also saves the file */
  (function () {
    var click0 = HTMLAnchorElement.prototype.click, disp0 = EventTarget.prototype.dispatchEvent;
    function mine(a) { return INAPP && a && !a.__sarvSkip && a.hasAttribute && a.hasAttribute('download') && (isPdfBlob(a.href) || isPdfData(a.getAttribute('href') || '')); }
    HTMLAnchorElement.prototype.click = function () {
      if (mine(this) && !this.isConnected) { var a = this; pdfLink(a).catch(function () { a.__sarvSkip = true; click0.call(a); }); return; }
      return click0.apply(this, arguments);
    };
    EventTarget.prototype.dispatchEvent = function (ev) {
      if (ev && ev.type === 'click' && this instanceof HTMLAnchorElement && !this.isConnected && mine(this)) { var a = this; pdfLink(a).catch(function () { a.__sarvSkip = true; disp0.call(a, ev); }); return true; }
      return disp0.apply(this, arguments);
    };
  })();

  /* ── <a href> ──
     Pages build their PDF links as <a href="…public…" target="_blank" onclick="event.stopPropagation()">, so a click
     never reaches a listener on the page. So every such link gets its SIGNED href as soon as it appears (fix() below:
     24 h; a WhatsApp link: 30 days), and a click / middle-click / "open in new tab" simply follows it. Only a click in
     the moment before the signing came back is caught here, in the CAPTURE phase (it runs before the link's own
     onclick), and opened signed. A page left open is re-signed when it comes back to the screen after 20 h. */
  document.addEventListener('click', function (e) {
    if (e.button !== 0) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '', m = parse(href), wa = isWa(href) && hasFile(href) && !a.hasAttribute('data-sarv-at');
    if (!m && !wa) return;
    e.preventDefault();
    var tgt = String(a.getAttribute('target') || '').toLowerCase();
    if (wa || tgt === '_blank' || e.ctrlKey || e.metaKey || e.shiftKey || a.hasAttribute('download')) window.open(href, '_blank');
    else sign(m, VIEW_SEC).then(function (u) { if (native && isPdfUrl(u) && openPdfNative(u)) return; location.href = u; });
  }, true);

  /* APK: a tap on an ALREADY-signed PDF link (href rewritten by fixA, so the signing handler above ignores it)
     still goes to the "Open with" chooser, not a browser. Runs only if the signing handler did not already act. */
  if (native) document.addEventListener('click', function (e) {
    if (e.button !== 0 || e.defaultPrevented) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (isPdfUrl(href) && openPdfNative(href)) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  function fixA(el) {
    var v = el.getAttribute('href') || '';
    if (v && v === el.getAttribute('data-sarv-out')) return;   // the signed href this block set itself
    var m = parse(v), wa = !m && isWa(v) && hasFile(v);
    if (!m && !wa) return;
    el.removeAttribute('data-sarv-at');
    el.setAttribute('data-sarv-href', v);
    (m ? sign(m, LINK_SEC) : signText(v, SHARE_SEC)).then(function (u) {
      if (el.getAttribute('href') === v && u !== v) {
        el.setAttribute('data-sarv-out', u); el.setAttribute('data-sarv-at', String(Date.now())); el.setAttribute('href', u);
      }
    });
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') return;
    var old = document.querySelectorAll('a[data-sarv-at]'), now = Date.now();
    for (var i = 0; i < old.length; i++) {
      var a = old[i];
      if (now - Number(a.getAttribute('data-sarv-at') || 0) > 20 * 3600e3 && a.getAttribute('data-sarv-href')) {
        a.removeAttribute('data-sarv-at'); a.removeAttribute('data-sarv-out'); a.setAttribute('href', a.getAttribute('data-sarv-href'));   // fix() signs it again
      }
    }
  });

  // ── navigator.share / clipboard: links leave the ERP → 30-day links ──
  if (navigator.share) {
    var share0 = navigator.share.bind(navigator);
    navigator.share = function (data) {
      if (!data || !(hasFile(data.text) || hasFile(data.url))) return share0(data);
      return Promise.all([data.text ? signText(data.text, SHARE_SEC) : null, data.url ? signText(data.url, SHARE_SEC) : null])
        .then(function (r) { var d = Object.assign({}, data); if (r[0] != null) d.text = r[0]; if (r[1] != null) d.url = r[1]; return share0(d); });
    };
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    var clip0 = navigator.clipboard.writeText.bind(navigator.clipboard);
    navigator.clipboard.writeText = function (t) { return hasFile(t) ? signText(t, SHARE_SEC).then(clip0) : clip0(t); };
  }

  // ── <img> / <iframe> / … src and inline style url(...) ──
  var ATTR = { IMG: 'src', IFRAME: 'src', EMBED: 'src', SOURCE: 'src', VIDEO: 'src', AUDIO: 'src', OBJECT: 'data' };
  function fix(el) {
    if (!el || el.nodeType !== 1) return;
    if (el.tagName === 'A') fixA(el);
    var a = ATTR[el.tagName];
    if (a) {
      var v = el.getAttribute(a), m = parse(v);
      if (m) sign(m, VIEW_SEC).then(function (u) { if (el.getAttribute(a) === v && u !== v) el.setAttribute(a, u); });
    }
    var st = el.getAttribute('style');
    if (st && st.indexOf('/object/public/') >= 0 && hasFile(st)) signText(st, VIEW_SEC).then(function (ns) { if (el.getAttribute('style') === st && ns !== st) el.setAttribute('style', ns); });
  }
  function fixTree(n) {
    if (!n || n.nodeType !== 1) return;
    fix(n);
    if (n.querySelectorAll) { var l = n.querySelectorAll('img,iframe,embed,source,video,audio,object,a[href],[style*="/object/public/"]'); for (var i = 0; i < l.length; i++) fix(l[i]); }
  }
  function startObs() {
    fixTree(document.documentElement);
    try {
      new MutationObserver(function (ms) {
        for (var i = 0; i < ms.length; i++) {
          var r = ms[i];
          if (r.type === 'attributes') fix(r.target);
          else for (var j = 0; j < r.addedNodes.length; j++) fixTree(r.addedNodes[j]);
        }
      }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'data', 'style', 'href'] });
    } catch (e) {}
  }
  if (document.documentElement) startObs(); else document.addEventListener('DOMContentLoaded', startObs);
  // images made in code: img.src = link (new Image(), canvas / PDF builders)
  try {
    var d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    if (d && d.set && d.get) Object.defineProperty(HTMLImageElement.prototype, 'src', {
      configurable: true, enumerable: d.enumerable,
      get: function () { return d.get.call(this); },
      set: function (v) {
        var m = parse(v), el = this;
        if (!m) return d.set.call(el, v);
        sign(m, VIEW_SEC).then(function (u) { d.set.call(el, u); });
      }
    });
  } catch (e) {}

  /* Console check: sarvFilesTest()  signs the newest file of sarv-pdfs and opens nothing; shows whether
     signing works for this login (needs SECURITY_PHASE3_MIGRATION.sql). */
  window.sarvFilesTest = function (link) {
    var t0 = Date.now();
    var go = function (u) {
      var m = parse(u);
      if (!m) { console.log('Not a file link of a private bucket: ' + u); return Promise.resolve('n/a'); }
      return sign(m, 60).then(function (su) {
        var ok = su !== u;
        return fetch0(su, { method: 'GET', headers: { Range: 'bytes=0-15' } }).then(function (r) {
          var msg = (ok ? 'SIGNED' : 'NOT signed (original link)') + ' in ' + (Date.now() - t0) + ' ms · download: HTTP ' + r.status + '\n' + su.slice(0, 160) + '…';
          console.log(msg); try { alert(msg); } catch (e) {}
          return msg;
        });
      });
    };
    if (link) return go(link);
    var img = document.querySelector('[data-sarv-test]');
    return go(img ? img.getAttribute('data-sarv-test') : BASE + '/object/public/sarv-pdfs/' + (prompt('A sarv-pdfs file path (e.g. inward/…/…_SINGLE.pdf), or give the whole link to sarvFilesTest(link):') || ''));
  };
})();

/* ═══ PHOTOS IN THE BUCKET (2026-12-02, sql/PHOTOS_TO_BUCKET_MIGRATION.sql) ═══
   Photos are kept as files in the PRIVATE bucket sarv-photos; a database column holds only the link
   https://<project>/storage/v1/object/public/sarv-photos/ph/<folder>/<yyyy-mm>/<name>.<ext>, which the PRIVATE FILES
   block above signs wherever a page shows it.
     sarvPhotoUpload(dataUrl | Blob, folder)  → the link, or null (offline / not logged in / refused): the caller then
                                                sends the data URL as before, and the server's mover uploads it later
     sarvPhotoUploadAll([...], folder)        → the same list, each a link where the upload worked, else as it was
     sarvPhotoData(link | dataUrl)            → a data URL (for jsPDF / canvas / anything that needs the bytes), or null
     sarvIsPhotoLink(v)                       → true for a link of ours
   SARV_PHOTO_VER is reported to the server (sarv_photo_ready_ping, once per device every 12 h): the move of the old
   photos waits until a page of this version has been opened, because older pages cannot show a link. */
(function () {
  'use strict';
  if (window.sarvPhotoUpload || !window.fetch) return;
  var HOST = 'jdlzgjgxxjkjejkhvdij.supabase.co', BASE = 'https://' + HOST + '/storage/v1';
  var ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpkbHpnamd4eGpramVqa2h2ZGlqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwODUwMDcsImV4cCI6MjEwNTY2MTAwN30.ow4i6e78i-dGoJJh2-N4FX6EQE7f2FRQDgCMJHpxAWk';
  var PREFIX = BASE + '/object/public/sarv-photos/';
  var EXT = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  var ls = function (k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  window.SARV_PHOTO_VER = 1;
  window.sarvIsPhotoLink = function (v) {
    return typeof v === 'string' && v.indexOf(PREFIX + 'ph/') === 0 && /\.(jpg|jpeg|png|webp)$/i.test(v);
  };
  var uid = function () {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  };
  function toBlob(src) {
    if (typeof Blob !== 'undefined' && src instanceof Blob) return src;
    var m = /^data:(image\/[a-z0-9.+-]+);base64,(.*)$/i.exec(String(src || ''));
    if (!m) return null;
    try {
      var bin = atob(m[2].replace(/\s+/g, '')), a = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
      return new Blob([a], { type: m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase() });
    } catch (e) { return null; }
  }
  window.sarvPhotoUpload = function (src, folder) {
    try {
      if (window.sarvIsPhotoLink(src)) return Promise.resolve(src);   // already ours
      var tok = ls('sarv_sso_token'), b = toBlob(src), ext = b && EXT[b.type];
      if (!tok || !b || !ext || !b.size) return Promise.resolve(null);
      var f = String(folder || 'misc').replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 40) || 'misc';
      var path = 'ph/' + f + '/' + new Date().toISOString().slice(0, 7) + '/' + uid() + '.' + ext;
      return window.fetch(BASE + '/object/sarv-photos/' + path, {
        method: 'POST', body: b,
        headers: { apikey: ANON, Authorization: 'Bearer ' + ANON, 'x-sarv-token': tok, 'Content-Type': b.type, 'cache-control': 'max-age=31536000' }
      }).then(function (r) { return r.ok ? PREFIX + path : null; }).catch(function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  };
  /* sarvPhotoSend(items, folder, send): the one way a page saves photos.
       items  [{src: dataUrl}, …] (the page's own photo objects: the link found is kept on them as .link, so a second try
              after a wrong PIN uploads nothing again)
       send   (values) => Promise, the page's own server call, given the links (or a data URL where an upload failed)
     A server that still demands a data URL (an old function: error with PHOTO in its code / text) gets the same call
     again with the data URLs, so a save never fails because of the bucket. Any other error is passed on unchanged. */
  window.sarvPhotoSend = function (items, folder, send) {
    items = (items || []).filter(Boolean);
    return Promise.all(items.map(function (it) {
      if (it.link || !it.src) return null;
      return window.sarvPhotoUpload(it.src, folder).then(function (l) { if (l) it.link = l; });
    })).then(function () {
      var use = items.map(function (it) { return it.link || it.src; });
      return Promise.resolve().then(function () { return send(use); }).catch(function (e) {
        var why = String((e && (e.code || '')) + ' ' + (e && e.message || e));
        if (!use.some(window.sarvIsPhotoLink) || !/PHOTO/i.test(why)) throw e;
        return send(items.map(function (it) { return it.src; }));
      });
    });
  };
  window.sarvPhotoUploadAll = function (list, folder) {
    return Promise.all((list || []).map(function (x) {
      return window.sarvPhotoUpload(x, folder).then(function (l) { return l || x; });
    }));
  };
  window.sarvPhotoData = function (v) {
    if (typeof v !== 'string' || !v) return Promise.resolve(null);
    if (/^data:image\//i.test(v)) return Promise.resolve(v);
    if (!window.sarvIsPhotoLink(v)) return Promise.resolve(null);
    return window.fetch(v).then(function (r) { return r.ok ? r.blob() : null; }).then(function (b) {
      if (!b || !b.size) return null;
      return new Promise(function (res) {
        var fr = new FileReader();
        fr.onload = function () { res(String(fr.result || '') || null); };
        fr.onerror = function () { res(null); };
        fr.readAsDataURL(b);
      });
    }).catch(function () { return null; });
  };
  // "the new pages are live": once per device every 12 h, only when logged in
  try {
    var KP = 'sarv_photo_ping_at', tok0 = ls('sarv_sso_token');
    if (tok0 && Date.now() - Number(ls(KP) || 0) > 12 * 3600e3) {
      setTimeout(function () {
        window.fetch('https://' + HOST + '/rest/v1/rpc/sarv_photo_ready_ping', {
          method: 'POST', body: JSON.stringify({ p_ver: window.SARV_PHOTO_VER }),
          headers: { apikey: ANON, Authorization: 'Bearer ' + ANON, 'Content-Type': 'application/json', 'x-sarv-token': tok0 }
        }).then(function (r) { if (r.ok) { try { localStorage.setItem(KP, String(Date.now())); } catch (e) {} } }).catch(function () {});
      }, 4000);
    }
  } catch (e) {}
})();

(function () {
  'use strict';
  if (window.__sarvNet) return; // loaded twice on one page

  var C = window.Capacitor;
  var isNative = !!(C && typeof C.isNativePlatform === 'function' && C.isNativePlatform());
  var webOptIn = false;
  try { webOptIn = localStorage.getItem('sarv_offline_web') === '1'; } catch (e) {}
  if (!isNative && !webOptIn) return;
  if (!window.fetch || !window.indexedDB) return;

  var SB_HOST = 'supabase.co';
  var NET_WAIT = 9000;               // ms before falling back to a saved copy
  var MAX_AGE = 45 * 24 * 3600e3;    // drop saved answers older than this
  var LS_LAST = 'sarv_last_sync';

  /* RPC names that CHANGE something (or must be live, like logins / PIN
     checks). These are never answered from the cache. Anything else that
     is an RPC is treated as a read. */
  var WRITE_RPC = /(save|delete|decide|done|undo|mark|^set_|_set_|_set$|patch|insert|update|create|login|logout|_ack|^ack|sync|claim|change|approve|reject|upload|import|lock|post_|grant|link|reset|signup|forgot|touch|activate|learn|add_|next_|verify|confirm|resolve|compute|_test|fetch_days|_done|_queue|send|register|notify|remind|cancel|release|_apply|ping)/i;

  /* DURABLE OFFLINE STORE (2026-12-05): ask the OS to keep this app's offline data even under storage pressure, so
     the saved reads / the gate register / notepad etc. survive for offline viewing and recovery. In the APK the
     WebView's data is app-private and already durable (only Clear Data / Uninstall removes it); this is the belt-and-
     braces for a browser and for low-storage phones. One-time, never throws. */
  try {
    if (navigator.storage && navigator.storage.persist && navigator.storage.persisted) {
      navigator.storage.persisted().then(function (ok) { if (!ok) navigator.storage.persist().catch(function () {}); }).catch(function () {});
    }
  } catch (e) {}

  /* ── IndexedDB (tiny promise wrapper) ───────────────────────────────── */
  var dbP = null;
  function db() {
    if (dbP) return dbP;
    dbP = new Promise(function (res, rej) {
      var r = indexedDB.open('sarv_offline', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('resp'); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    return dbP;
  }
  function idb(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction('resp', mode);
        var st = tx.objectStore('resp');
        var out = fn(st);
        tx.oncomplete = function () { res(out && 'result' in out ? out.result : undefined); };
        tx.onerror = function () { rej(tx.error); };
        tx.onabort = function () { rej(tx.error); };
      });
    });
  }
  function cacheGet(k) { return idb('readonly', function (s) { return s.get(k); }).catch(function () { return null; }); }
  function cachePut(k, v) { return idb('readwrite', function (s) { s.put(v, k); }).catch(function () {}); }
  function cacheClear() { return idb('readwrite', function (s) { s.clear(); }).catch(function () {}); }
  function cachePrune() {
    var cut = Date.now() - MAX_AGE;
    return idb('readwrite', function (s) {
      var c = s.openCursor();
      c.onsuccess = function () {
        var cur = c.result; if (!cur) return;
        if (!cur.value || cur.value.t < cut) cur.delete();
        cur.continue();
      };
    }).catch(function () {});
  }

  /* ── Request classification ─────────────────────────────────────────── */
  function hdr(h, name) {
    if (!h) return '';
    try {
      if (typeof h.get === 'function') return h.get(name) || '';
      if (Array.isArray(h)) { for (var i = 0; i < h.length; i++) if (String(h[i][0]).toLowerCase() === name) return h[i][1]; return ''; }
      for (var k in h) if (k.toLowerCase() === name) return h[k];
    } catch (e) {}
    return '';
  }

  // Returns a cache key for cacheable reads, or null for anything else.
  function readKey(url, method, body, headers) {
    var u;
    try { u = new URL(url, location.href); } catch (e) { return null; }
    if (u.hostname.indexOf(SB_HOST) < 0) return null;
    var p = u.pathname;
    var auth = hdr(headers, 'authorization');
    var who = auth ? String(auth).slice(-24) : '';        // separate per signed-in user
    var extra = '|' + hdr(headers, 'range') + '|' + hdr(headers, 'prefer') + '|' + hdr(headers, 'accept') + '|' + who + '|' + hdr(headers, 'x-hr-unit');   // HR & Payroll Unit-1 / Unit-2 keep their own copies
    if (p.indexOf('/rest/v1/rpc/') === 0) {
      var fn = p.slice('/rest/v1/rpc/'.length);
      if (WRITE_RPC.test(fn)) return null;
      if (method === 'GET' || method === 'POST') return 'rpc|' + fn + '|' + u.search + '|' + (body || '') + extra;
      return null;
    }
    if (p.indexOf('/rest/v1/') === 0 && (method === 'GET' || method === 'HEAD'))
      return method + '|' + p + u.search + extra;
    return null;
  }
  function isLogout(url) { return /\/rpc\/(erp_app_logout|sales_logout)\b/.test(String(url)); }
  function isSupabase(url) { return String(url).indexOf(SB_HOST) >= 0; }

  /* ── Status (shared with the top window's pill) ─────────────────────── */
  var topNet = null;
  try { if (window.top !== window && window.top.__sarvNet) topNet = window.top.__sarvNet; } catch (e) {}

  var state = { online: navigator.onLine !== false, lastSync: 0, servedFrom: 0 };
  try { state.lastSync = +localStorage.getItem(LS_LAST) || 0; } catch (e) {}

  function report(kind, t) {
    if (topNet && topNet !== api) { try { topNet.report(kind, t); } catch (e) {} return; }
    if (kind === 'live') {
      state.online = true; state.servedFrom = 0; state.lastSync = t;
      try { localStorage.setItem(LS_LAST, String(t)); } catch (e) {}
    } else if (kind === 'cache') {
      state.online = false;
      if (!state.servedFrom || t < state.servedFrom) state.servedFrom = t;
    } else if (kind === 'down') {
      state.online = false;
    }
    render();
  }

  /* ── The fetch wrapper ──────────────────────────────────────────────── */
  var realFetch = window.fetch.bind(window);

  function fromCache(rec) {
    var h = new Headers(rec.h || {});
    h.set('x-sarv-offline', '1');
    h.set('x-sarv-synced-at', String(rec.t));
    var body = (rec.s === 204 || rec.s === 304 || rec.m === 'HEAD') ? null : rec.b;
    return new Response(body, { status: rec.s, statusText: 'OK (offline copy)', headers: h });
  }

  window.fetch = function (input, init) {
    init = init || {};
    var url = (typeof input === 'string') ? input : (input && input.url) || String(input);
    var method = String(init.method || (input && input.method) || 'GET').toUpperCase();
    var headers = init.headers || (input && input.headers);
    var body = (typeof init.body === 'string') ? init.body : '';
    var key = readKey(url, method, body, headers);

    if (isLogout(url)) cacheClear();      // next user must not see this one's saved data

    if (!key) {
      // Not cacheable: pass through, but still track online / offline.
      var p0 = realFetch(input, init);
      if (isSupabase(url)) {
        p0.then(function () { report('live', Date.now()); },
                function () { report('down'); });
      }
      return p0;
    }

    var saved = cacheGet(key);
    var net = realFetch(input, init).then(function (r) {
      // Save good answers only (an error answer must not replace good data).
      if (r.ok) {
        var c = r.clone();
        var h = {};
        c.headers.forEach(function (v, k) { h[k] = v; });
        c.text().then(function (txt) {
          cachePut(key, { t: Date.now(), s: c.status, h: h, b: txt, m: method });
        }).catch(function () {});
      }
      report('live', Date.now());
      return r;
    });

    return new Promise(function (resolve, reject) {
      var done = false;
      function useCache(err) {
        saved.then(function (rec) {
          if (done) return;
          if (rec) { done = true; report('cache', rec.t); resolve(fromCache(rec)); }
          else if (err) { done = true; report('down'); reject(err); }
        });
      }
      var timer = setTimeout(function () { useCache(null); }, NET_WAIT);
      net.then(function (r) {
        clearTimeout(timer);
        if (!done) { done = true; resolve(r); }
      }, function (err) {
        clearTimeout(timer);
        if (!done) useCache(err);
      });
    });
  };

  /* ── The pill ───────────────────────────────────────────────────────── */
  /* (2026-12-04) the pill is a SMALL see-through dot (18 px, no text) so it never hides a page's title or buttons; a tap
     shows the full text for 6 s; going offline shows it by itself for 4 s once, so the change is still noticed. */
  var pill = null, expandedUntil = 0, wantShow = !topNet, lastLive = null;
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmt(t) {
    if (!t) return 'never';
    var d = new Date(t), now = new Date();
    var h = d.getHours(), ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
    var time = h + ':' + pad(d.getMinutes()) + ' ' + ap;
    if (d.toDateString() === now.toDateString()) return 'today ' + time;
    return pad(d.getDate()) + '-' + pad(d.getMonth() + 1) + ' ' + time;
  }
  function render() {
    if (!wantShow || !document.body) return;
    if (!pill) {
      pill = document.createElement('div');
      pill.id = 'sarvNetPill';
      pill.setAttribute('data-no-caps', '1');
      pill.setAttribute('role', 'status');
      pill.style.cssText =
        'position:fixed;left:50%;top:calc(2px + env(safe-area-inset-top));transform:translateX(-50%);' +
        'z-index:2147483000;display:flex;align-items:center;justify-content:center;gap:6px;border-radius:999px;' +
        "font:600 11px/1.4 'Segoe UI',system-ui,sans-serif;white-space:nowrap;cursor:pointer;box-sizing:border-box;" +
        'transition:background .2s,color .2s,opacity .2s,padding .2s;-webkit-tap-highlight-color:transparent;';
      pill.addEventListener('click', function () { expandedUntil = Date.now() + 6000; render(); setTimeout(render, 6100); });
      document.body.appendChild(pill);
    }
    var live = state.online && !state.servedFrom;
    if (lastLive === true && !live) { expandedUntil = Date.now() + 4000; setTimeout(render, 4100); }   // just went offline: say it once
    lastLive = live;
    var full = Date.now() < expandedUntil;
    var dot = '<span style="width:7px;height:7px;border-radius:50%;background:' + (live ? '#22c55e' : '#f59e0b') +
      ';box-shadow:0 0 0 3px ' + (live ? 'rgba(34,197,94,.25)' : 'rgba(245,158,11,.25)') + ';"></span>';
    var txt;
    if (live) {
      txt = full ? 'Online · Sync Live · last sync ' + fmt(state.lastSync) : 'Online · Sync Live';
      pill.style.background = '#052e16'; pill.style.color = '#bbf7d0'; pill.style.border = '1px solid #166534';
    } else {
      var t = state.servedFrom || state.lastSync;
      txt = 'Offline · Last sync ' + fmt(t) + (full ? ' · showing saved data, changes need internet' : '');
      pill.style.background = '#451a03'; pill.style.color = '#fde68a'; pill.style.border = '1px solid #92400e';
    }
    if (full) {
      pill.innerHTML = dot + '<span>' + txt + '</span>';
      pill.style.padding = '3px 10px'; pill.style.width = ''; pill.style.height = ''; pill.style.opacity = '1';
      pill.style.boxShadow = '0 4px 14px -4px rgba(0,0,0,.35)';
    } else {
      // the small dot: just the colour, see-through, no text over the page
      pill.innerHTML = dot;
      pill.style.padding = '0'; pill.style.width = '18px'; pill.style.height = '18px';
      pill.style.opacity = live ? '.55' : '.85'; pill.style.boxShadow = 'none';
      pill.style.background = live ? 'rgba(5,46,22,.35)' : 'rgba(69,26,3,.55)';
      pill.style.border = '1px solid ' + (live ? 'rgba(22,101,52,.35)' : 'rgba(146,64,14,.6)');
    }
    pill.title = txt + ' (tap for details)';
    pill.setAttribute('aria-label', txt);
  }

  function onNetChange() {
    state.online = navigator.onLine !== false;
    if (state.online) state.servedFrom = 0; // will be confirmed by the next live answer
    render();
  }
  window.addEventListener('online', onNetChange);
  window.addEventListener('offline', onNetChange);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
  else render();
  setTimeout(cachePrune, 15000);

  var api = window.__sarvNet = {
    report: report,
    state: function () { return { online: state.online, lastSync: state.lastSync, servedFrom: state.servedFrom }; },
    clear: cacheClear
  };
})();

/* ═══ AUTOFILL GUARD (2026-12-02) ═══
   The browser's password manager reads any page with a PIN box as a login form: when the box appears (Bill Check OKAY,
   a signing PIN, an approval) it fills the saved "username" into the nearest text box, usually a search box, which then
   filtered the whole list until the user cleared it by hand. It ignores autocomplete="off" on password boxes. This
   file is the first script of every app page, so the rule lives here once:
     a) every PIN / password box gets autocomplete="new-password" (also over "off"), the one value Chrome obeys;
        other boxes without their own value get "off";
     b) a value that arrives by itself in a box WITHOUT the cursor is thrown back before the page sees it (a user
        types only into the focused box; a script's own events are not "trusted" and pass);
     c) a box the browser marks :autofill is put back too, also while Chrome only previews the value.
   Nothing typed or set by the page is touched. Opt out per box or container: data-allow-autofill (the launcher's
   login card, where the saved login is wanted). */
(function () {
  if (typeof document === 'undefined' || window.__sarvAutofill) return;
  window.__sarvAutofill = true;

  var TYPED = { '': 1, text: 1, search: 1, tel: 1, number: 1, url: 1, email: 1, password: 1 };
  var inValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  var taValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  var last = new WeakMap();      // what each box held before the browser touched it
  var dropped = new WeakSet();   // boxes whose browser-made "change" must be swallowed too

  function type(el) { return el.tagName === 'TEXTAREA' ? '' : String(el.getAttribute('type') || '').toLowerCase(); }
  function guarded(el) {
    if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return false;
    if (!TYPED[type(el)] && type(el) !== 'date') return false;
    return !el.closest('[data-allow-autofill]');
  }
  // the element's own prototype getter / setter: date-dmy.js boxes override .value, React tracks it
  function accessor(el) { return el.tagName === 'TEXTAREA' ? taValue : inValue; }
  function raw(el) { return accessor(el).get.call(el); }
  function autofilled(el) {
    try { return el.matches(':autofill'); }
    catch (e) { try { return el.matches(':-webkit-autofill'); } catch (e2) { return false; } }
  }
  function keep(el) { if (guarded(el) && !autofilled(el)) last.set(el, raw(el)); }
  function putBack(el) { accessor(el).set.call(el, last.has(el) ? last.get(el) : (el.defaultValue || '')); }
  function each(root, fn) {
    if (!root || !root.querySelectorAll) return;
    if (root.tagName === 'INPUT' || root.tagName === 'TEXTAREA') fn(root);
    var list = root.querySelectorAll('input,textarea');
    for (var i = 0; i < list.length; i++) fn(list[i]);
  }
  function attr(el) {
    if (!guarded(el)) return;
    var ac = el.getAttribute('autocomplete');
    if (type(el) === 'password') { if (!ac || ac === 'off' || ac === 'on') el.setAttribute('autocomplete', 'new-password'); }
    else if (!ac) el.setAttribute('autocomplete', 'off');
  }
  function wipe(el) {
    if (!guarded(el) || !autofilled(el)) return;
    var shown = raw(el);   // '' while Chrome only previews the value: setting it still removes the preview
    putBack(el);
    if (raw(el) !== shown) el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // window + capture, registered before any page script: runs before every other listener
  window.addEventListener('input', function (ev) {
    var el = ev.target;
    if (!guarded(el) || type(el) === 'date') return;   // a phone's date picker is the user's own
    // an emptied box is never autofill (the search box's own clear button)
    if (ev.isTrusted && document.activeElement !== el && raw(el) !== '') {
      putBack(el);
      dropped.add(el);
      ev.stopImmediatePropagation();
      return;
    }
    dropped.delete(el);
    last.set(el, raw(el));
  }, true);
  window.addEventListener('change', function (ev) {
    if (ev.isTrusted && dropped.has(ev.target)) { dropped.delete(ev.target); ev.stopImmediatePropagation(); }
  }, true);
  window.addEventListener('focus', function (ev) {
    var el = ev.target;
    if (!guarded(el)) return;
    attr(el);
    // a PIN box about to be used: remember what every box holds now
    if (type(el) === 'password') each(document, keep); else keep(el);
  }, true);
  window.addEventListener('focusout', function (ev) { keep(ev.target); }, true);
  document.addEventListener('animationstart', function (ev) {
    if (ev.animationName === 'sarvAfDetect') wipe(ev.target);
  }, true);

  var style = document.createElement('style');
  style.textContent = 'input:-webkit-autofill{animation-name:sarvAfDetect;animation-duration:1ms}@keyframes sarvAfDetect{from{opacity:1}to{opacity:1}}';
  (document.head || document.documentElement).appendChild(style);

  function added(node) {
    if (node.nodeType !== 1) return;
    var pin = false;
    each(node, function (el) { attr(el); if (type(el) === 'password') pin = true; });
    if (pin) each(document, keep);   // this is the moment before the browser fills "the login"
  }
  new MutationObserver(function (muts) {
    for (var i = 0; i < muts.length; i++) for (var j = 0; j < muts[i].addedNodes.length; j++) added(muts[i].addedNodes[j]);
  }).observe(document.documentElement, { childList: true, subtree: true });
  each(document, attr);

  // fills that come late after the page opens
  function scan() { each(document, wipe); }
  document.addEventListener('DOMContentLoaded', function () { each(document, attr); [0, 300, 1000, 2500, 5000].forEach(function (ms) { setTimeout(scan, ms); }); });
})();

/* ═══ SPEED: ONE REQUEST FOR THE SAME READ + READ TIMEOUT (2026-12-04) ═══
   Two things every page gets for free, both only for READS of this Supabase project (GET / HEAD on /rest/v1/…, and
   RPCs whose name does not match WRITE_RPC below = the offline cache's rule, keep the two in step):
     - SAME READ ONCE: while a read is on its way, an identical one (same method, URL, body, Authorization, Range,
       Prefer, Accept) does not go out again: it waits for the first answer and gets its own copy (Response.clone()).
       A write to the project empties the waiting list, so a read after a save never gets an answer from before it.
       Pages that ask the same list twice while loading (two panels, a timer and a button, a double tap) now cost
       the server one query. Nothing is kept after the answer: the next read goes out as usual (no stale data).
     - TIMEOUT: a read with no answer after READ_TIMEOUT (30 s) is stopped (AbortError), so a dead mobile
       connection never leaves a page "Loading…" for ever and a hung read is never shared with later ones.
       A caller that brings its own signal keeps full control (no timeout, not shared).
   Writes (POST / PATCH / DELETE on tables, write RPCs), storage and other hosts are never touched. Installed
   after the other wrappers and before APP SWITCH, which must stay the last one. */
(function () {
  'use strict';
  if (window.__sarvSpeed || !window.fetch || !window.Response) return;
  window.__sarvSpeed = true;
  var HOST = 'jdlzgjgxxjkjejkhvdij.supabase.co', READ_TIMEOUT = 30000;
  var WRITE_RPC = /(save|delete|decide|done|undo|mark|^set_|_set_|_set$|patch|insert|update|create|login|logout|_ack|^ack|sync|claim|change|approve|reject|upload|import|lock|post_|grant|link|reset|signup|forgot|touch|activate|learn|add_|next_|verify|confirm|resolve|compute|_test|fetch_days|_done|_queue|send|register|notify|remind|cancel|release|_apply|ping)/i;
  var inflight = {}, prev = window.fetch;
  /* every request to this project is timed for PAGE SPEED (below): {fn, ms}; at most 400 kept per page view */
  var REQ = window.__sarvReqTimes = [];
  function fnOf(url) { try { var p = new URL(url, location.href).pathname; return p.indexOf('/rest/v1/rpc/') === 0 ? p.slice(13) : p.replace(/^\/(rest|storage|functions)\/v1\//, '$1:').slice(0, 60); } catch (e) { return '?'; } }
  function timed(url, p) {
    var t0 = Date.now(), done = function () { if (REQ.length < 400) REQ.push({ fn: fnOf(url), ms: Date.now() - t0 }); };
    p.then(done, done); return p;
  }
  function hdr(h, n) {
    if (!h) return '';
    try {
      if (typeof h.get === 'function') return h.get(n) || '';
      if (Array.isArray(h)) { for (var i = 0; i < h.length; i++) if (String(h[i][0]).toLowerCase() === n) return h[i][1]; return ''; }
      for (var k in h) if (k.toLowerCase() === n) return h[k];
    } catch (e) { }
    return '';
  }
  function isRead(url, method) {
    var u; try { u = new URL(url, location.href); } catch (e) { return false; }
    if (u.hostname !== HOST) return false;
    var p = u.pathname;
    if (p.indexOf('/rest/v1/rpc/') === 0) return (method === 'POST' || method === 'GET') && !WRITE_RPC.test(p.slice(13));
    return p.indexOf('/rest/v1/') === 0 && (method === 'GET' || method === 'HEAD');
  }
  window.fetch = function (input, init) {
    try {
      if (typeof input !== 'string' && !(window.URL && input instanceof URL)) return prev(input, init);   // Request objects: as they are
      var o = init || {}, url = String(input), method = String(o.method || 'GET').toUpperCase();
      if (!isRead(url, method)) {
        // a WRITE (or anything not a read) to this project: reads asked from now on never join one that started
        // before it, so a list read right after a save always shows the save (also once the write has finished)
        if (url.indexOf(HOST) >= 0) {
          inflight = {}; window.__sarvChgBust = Date.now();          // CHANGE CHECK: a signal read before this write is old
          var pw = timed(url, prev(input, init)); var cl = function () { inflight = {}; window.__sarvChgBust = Date.now(); }; pw.then(cl, cl); return pw;
        }
        return prev(input, init);
      }
      if (o.signal || (o.body != null && typeof o.body !== 'string')) return timed(url, prev(input, init));
      var h = o.headers;
      var key = method + '|' + url + '|' + (o.body || '') + '|' + hdr(h, 'authorization') + '|' + hdr(h, 'range') + '|' + hdr(h, 'prefer') + '|' + hdr(h, 'accept') + '|' + hdr(h, 'x-hr-unit');
      var shared = inflight[key];
      if (!shared) {
        var ctl = window.AbortController ? new AbortController() : null, t = null, o2 = {};
        for (var k in o) o2[k] = o[k];
        if (ctl) { o2.signal = ctl.signal; t = setTimeout(function () { try { ctl.abort(); } catch (e) { } }, READ_TIMEOUT); }
        shared = inflight[key] = timed(url, prev(input, o2));
        var mine = shared;
        var drop = function () { if (t) clearTimeout(t); if (inflight[key] === mine) delete inflight[key]; };
        shared.then(drop, drop);
      }
      return shared.then(function (r) { return r.clone(); });   // every caller (the first too) gets its own copy
    } catch (e) { return prev(input, init); }
  };
  window.sarvSpeedInflight = function () { return Object.keys(inflight).length; };   // console check
})();

/* ═══ CHANGE CHECK: READ AGAIN ONLY WHEN SOMETHING CHANGED (2026-12-04, sql/CHANGE_SIGNAL_MIGRATION.sql) ═══
   window.sarvChanged(key, areas[, {maxAge}]) → Promise<boolean>: true = do the full re-read now. One small RPC,
   sarv_chg_sig(p_token, p_areas), answers a signature per AREA (a group of tables, see the SQL file); this asks for
   EVERY area any part of the page has used, so the launcher's six tiles share one call. The answer is shared for
   SHARE_MS (3 s) unless the page wrote something since (the SPEED block sets window.__sarvChgBust on every write,
   at its start and its end), so a list read right after a save / decision always reads.
   true when: the first time for this key; the area's signature moved since this key last read; the last read is
   older than maxAge (default 2 min: "decided in the last 2 days", the date, approver lists); and ALWAYS when the
   check itself cannot be made (no migration = 404 → off for 10 min, no session, offline, an error): so without the
   migration every page behaves exactly as before.
   window.sarvChgTick(key, areas, fn[, opt]) = for a timer: runs fn() only when sarvChanged says so.
   Use it ONLY on automatic timers: a read after a user's own action / opening a screen calls its load directly. */
(function () {
  'use strict';
  if (window.sarvChanged) return;
  var URL_ = 'https://jdlzgjgxxjkjejkhvdij.supabase.co';
  var ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpkbHpnamd4eGpramVqa2h2ZGlqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwODUwMDcsImV4cCI6MjEwNTY2MTAwN30.ow4i6e78i-dGoJJh2-N4FX6EQE7f2FRQDgCMJHpxAWk';
  var SHARE_MS = 3000, MAX_AGE = 120000;
  var all = {}, cache = null, cacheStart = 0, pending = null, off = 0, seen = {}, full = {};
  function tok() { try { return localStorage.getItem('sarv_sso_token') || ''; } catch (e) { return ''; } }
  function fetchSig() {
    if (pending) return pending;
    var t = tok(), areas = Object.keys(all), start = Date.now();
    if (!t || !areas.length || navigator.onLine === false) return Promise.resolve(null);
    pending = window.fetch(URL_ + '/rest/v1/rpc/sarv_chg_sig', {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: ANON, Authorization: 'Bearer ' + ANON },
      body: JSON.stringify({ p_token: t, p_areas: areas })
    }).then(function (r) {
      if (r.status === 404) { off = Date.now() + 600000; return null; }
      return r.ok ? r.json() : null;
    }).then(function (d) {
      if (!d || d.success !== true || !d.sig) return null;
      cache = d.sig; cacheStart = start; return cache;
    }).catch(function () { return null; }).then(function (v) { pending = null; return v; });
    return pending;
  }
  function getSig(areas) {
    var miss = false;
    areas.forEach(function (a) { if (!all[a]) { all[a] = 1; miss = true; } });
    var fresh = cache && !miss && Date.now() - cacheStart < SHARE_MS && cacheStart > (window.__sarvChgBust || 0);
    return fresh ? Promise.resolve(cache) : fetchSig();
  }
  window.sarvChanged = function (key, areas, opt) {
    areas = [].concat(areas || []);
    var maxAge = (opt && opt.maxAge) || MAX_AGE, now = Date.now();
    if (off > now || !areas.length) return Promise.resolve(true);
    return getSig(areas).then(function (s) {
      if (!s) return true;                                         // cannot check: read, as before
      var cur = areas.map(function (a) { return a + '=' + (s[a] == null ? '' : s[a]); }).join('|');
      var go = seen[key] !== cur || now - (full[key] || 0) > maxAge;
      if (go) { seen[key] = cur; full[key] = now; }
      return go;
    }, function () { return true; });
  };
  window.sarvChanged.forget = function (key) { delete seen[key]; delete full[key]; };
  window.sarvChgTick = function (key, areas, fn, opt) {
    return window.sarvChanged(key, areas, opt).then(function (go) { if (go) return fn(); });
  };
})();

/* ═══ PAGE SPEED: REAL USERS (2026-12-04, sql/PERF_RUM_MIGRATION.sql) ═══
   How fast each page really opens for the user, on the real phone / PC and network (no test lab): TTFB, first
   paint (FCP), main content (LCP), DOM ready, full load, slowest tap / key response (INP), layout shift (CLS),
   time the page was frozen (long tasks), network type, device memory / cores, screen width, and the Supabase
   requests of the visit (count, p75, slowest + the 3 slowest by name, timed by the SPEED block above).
   One row per page view, made when the page is hidden / left, kept on the device (localStorage sarv_rum_q_v1, at
   most 40) and sent in ONE call (perf_rum_save, fetch keepalive) at most every 10 minutes once 5 rows wait or
   the oldest is 30 minutes old. Top window only (an ERP iframe is part of the ERP's view). No migration (404) /
   no session = nothing is sent; a 404 stops sending for a day. Nothing typed on the page is ever read: only
   timings, the page file name and its #screen. Report: ERP › Admin Panel › System Health › Real users' page speed. */
(function () {
  'use strict';
  try { if (window.top !== window || window.__sarvRum) return; } catch (e) { return; }
  window.__sarvRum = true;
  if (!window.PerformanceObserver || !window.fetch || !window.localStorage) return;
  var URL_ = 'https://jdlzgjgxxjkjejkhvdij.supabase.co';
  var ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpkbHpnamd4eGpramVqa2h2ZGlqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwODUwMDcsImV4cCI6MjEwNTY2MTAwN30.ow4i6e78i-dGoJJh2-N4FX6EQE7f2FRQDgCMJHpxAWk';
  var K_Q = 'sarv_rum_q_v1', K_LAST = 'sarv_rum_last', K_OFF = 'sarv_rum_off', MAX_Q = 40, EVERY = 600000;
  var m = { fcp: null, lcp: null, cls: 0, inp: 0, longMs: 0 }, made = false;
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { } return null; }
  function obs(type, fn, extra) { try { var o = new PerformanceObserver(function (l) { l.getEntries().forEach(fn); }); var opt = { type: type, buffered: true }; for (var k in (extra || {})) opt[k] = extra[k]; o.observe(opt); } catch (e) { } }
  obs('paint', function (e) { if (e.name === 'first-contentful-paint') m.fcp = Math.round(e.startTime); });
  obs('largest-contentful-paint', function (e) { m.lcp = Math.round(e.startTime); });
  obs('layout-shift', function (e) { if (!e.hadRecentInput) m.cls += e.value; });
  obs('event', function (e) { if (e.interactionId && e.duration > m.inp) m.inp = Math.round(e.duration); }, { durationThreshold: 40 });
  obs('longtask', function (e) { m.longMs += Math.round(e.duration); });

  function pageName() {
    var f = (location.pathname.split('/').pop() || 'index.html');
    var h = String(location.hash || '').replace(/[^A-Za-z0-9\/_#-]/g, '').slice(0, 40);
    if (h === '#' ) h = '';
    return decodeURIComponent(f).slice(0, 40) + h;
  }
  function p75(a) { if (!a.length) return null; a = a.slice().sort(function (x, y) { return x - y; }); return a[Math.min(a.length - 1, Math.ceil(a.length * 0.75) - 1)]; }
  function row() {
    var n = (performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || null;
    var c = navigator.connection || {}, req = window.__sarvReqTimes || [], ms = req.map(function (r) { return r.ms; });
    var C = window.Capacitor;
    return {
      at: Date.now(), page: pageName(),
      apk: !!(C && typeof C.isNativePlatform === 'function' && C.isNativePlatform()),
      nav: n ? n.type : '',
      ttfb: n && n.responseStart > 0 ? Math.round(n.responseStart) : null,
      fcp: m.fcp, lcp: m.lcp,
      dcl: n && n.domContentLoadedEventEnd > 0 ? Math.round(n.domContentLoadedEventEnd) : null,
      load: n && n.loadEventEnd > 0 ? Math.round(n.loadEventEnd) : null,
      inp: m.inp || null, cls: Math.round(m.cls * 1000) / 1000, longMs: m.longMs,
      net: c.effectiveType || '', rtt: c.rtt != null ? c.rtt : null,
      mem: navigator.deviceMemory || null, cpu: navigator.hardwareConcurrency || null, vw: window.innerWidth || null,
      reqN: req.length, reqP75: p75(ms), reqMax: ms.length ? Math.max.apply(null, ms) : null,
      slow: req.slice().sort(function (a, b) { return b.ms - a.ms; }).slice(0, 3)
    };
  }
  function queue() { try { var q = JSON.parse(ls(K_Q) || '[]'); return Array.isArray(q) ? q : []; } catch (e) { return []; } }
  function keep() {
    if (made) return; made = true;                   // one row per page view
    try { var q = queue(); q.push(row()); ls(K_Q, JSON.stringify(q.slice(-MAX_Q))); } catch (e) { }
  }
  function send(force) {
    var tok = ls('sarv_sso_token'); if (!tok) return;
    var now = Date.now(), q = queue(); if (!q.length) return;
    if ((+ls(K_OFF) || 0) > now) return;
    if (!force && now - (+ls(K_LAST) || 0) < EVERY) return;
    if (!force && q.length < 5 && now - (q[0].at || now) < 1800000) return;
    ls(K_LAST, String(now));
    var body = JSON.stringify({ p_token: tok, p_rows: q.slice(-60) });
    if (body.length > 60000) return ls(K_Q, null);   // keepalive bodies are limited (64 KB): drop an odd big queue
    window.fetch(URL_ + '/rest/v1/rpc/perf_rum_save', {
      method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json', apikey: ANON, Authorization: 'Bearer ' + ANON },
      body: body
    }).then(function (r) {
      if (r.status === 404) { ls(K_OFF, String(now + 86400000)); return; }
      if (r.ok) ls(K_Q, null);
    }).catch(function () { });
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') { keep(); send(false); } });
  window.addEventListener('pagehide', function () { keep(); send(false); });
  window.addEventListener('load', function () { setTimeout(function () { send(false); }, 5000); });
  window.sarvRumNow = function () { return row(); };          // console check
  window.sarvRumSend = function () { keep(); made = false; send(true); };
})();

/* ═══ ANDROID BACK (2026-12-04) ═══
   The APK's MainActivity (onSarvBack) asks THIS on every Android Back, both the edge-swipe gesture and the Back key of
   the 3-button bar: window.sarvNativeBack() → 'handled' (done here) | 'exit' (launcher: the app asks "press again to
   close") | 'page' (nothing left in this page: the APK goes to the previous page, else the launcher). Order:
     1. an open popup / sheet / dropdown / dialog closes (its own close / Cancel button, else Escape, else a tap on its
        backdrop; a popup that stays open after all three is left alone);
     2. the page's own hook: window.sarvBackHook() returning true (a page with screens of its own can add one);
     3. a step back in the page's own history (screens it opened with pushState / #hash: ERP, Task Manager, Bill Check …);
     4. a visible Back button of the page (text "Back", "‹ Back", "← Back to …", aria-label / title "Back", [data-back]);
        "Send Back", "Feedback", "Backup" … never match;
     5. 'page'.
   launcher.html: steps 1-2, then the search box is emptied, then 'exit'. The Lock screen is never closed by Back.
   Top window only (an ERP iframe's popup is the ERP's). Plain function: the APK reads its answer synchronously. */
(function () {
  'use strict';
  try { if (window.top !== window) return; } catch (e) { return; }
  var LOAD_URL = location.href, tries = { el: null, n: 0 };
  function stateKey() { try { return JSON.stringify(history.state == null ? null : history.state); } catch (e) { return 'x'; } }
  var LOAD_STATE = stateKey();
  function shown(el) {
    if (!el || !el.isConnected) return false;
    var cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || (cs.opacity !== '' && +cs.opacity === 0)) return false;
    var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0;
  }
  var SKIP = '#sarvNetPill,#sarvAppOff,#hlPill,#hlPop,#la-host,#sarv-app-back,.ls-lock,.lf-wrap,[data-no-back-close]';
  // the top-most open popup: a fixed / absolute layer covering a good part of the screen, or a known popup class
  function topOverlay() {
    var vw = window.innerWidth, vh = window.innerHeight, best = null, bestZ = -1, bestI = -1;
    var cands = document.querySelectorAll('.iosdd-pop,.iosdd-sheet,[class*="iosdlg"],.ls-sheet,.ls-scrim,.sarv-ov,[role="dialog"],[aria-modal="true"],.modal,.fixed.inset-0,[id$="Modal"],[id$="modal"],[id$="Overlay"],[id$="Sheet"],[id$="Ov"]');
    for (var i = 0; i < cands.length; i++) {
      var el = cands[i];
      if (el.matches(SKIP) || el.closest(SKIP) || !shown(el)) continue;
      var cs = getComputedStyle(el);
      if (cs.pointerEvents === 'none') continue;   // a see-through layer, not a popup
      if (cs.position !== 'fixed' && !el.matches('[role="dialog"],[aria-modal="true"],.iosdd-pop')) continue;
      var r = el.getBoundingClientRect();
      var big = r.width * r.height >= vw * vh * 0.25 || el.matches('.iosdd-pop,.iosdd-sheet,[role="dialog"],[aria-modal="true"]');
      if (!big) continue;
      var z = parseInt(cs.zIndex, 10) || 0;
      if (z > bestZ || (z === bestZ && i > bestI)) { best = el; bestZ = z; bestI = i; }
    }
    return best;
  }
  var CLOSE_TXT = /^\s*(✕|×|x|close|cancel|done|ok|back|‹\s*back|←\s*back|band karo|band)\s*$/i;
  function closeBtn(ov) {
    var bs = ov.querySelectorAll('[data-close],[data-dismiss],[aria-label],[title],.close,.btn-close,.ls-close,.x,button,a[role="button"]');
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i]; if (!shown(b) || b.disabled) continue;
      var t = (b.getAttribute('aria-label') || b.getAttribute('title') || b.textContent || '').trim();
      if (b.matches('[data-close],[data-dismiss],.close,.btn-close,.ls-close') || CLOSE_TXT.test(t) || /^close\b/i.test(t)) return b;
    }
    return null;
  }
  function esc(target) {
    ['keydown', 'keyup'].forEach(function (type) {
      var ev = new KeyboardEvent(type, { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true });
      (target || document.activeElement || document.body).dispatchEvent(ev);
    });
  }
  function closeTop() {
    try { if (window.IosDropdown && document.querySelector('.iosdd-pop,.iosdd-sheet')) { window.IosDropdown.close(); return true; } } catch (e) { }
    var ov = topOverlay(); if (!ov) { tries = { el: null, n: 0 }; return false; }
    if (tries.el !== ov) tries = { el: ov, n: 0 };
    tries.n++;
    if (tries.n === 1) { var b = closeBtn(ov); if (b) { b.click(); return true; } tries.n++; }
    if (tries.n === 2) { esc(ov.querySelector('input,textarea,select,button') || ov); return true; }
    if (tries.n === 3) { ov.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return true; }
    return false;   // it will not close: go on as if it were not there
  }
  var BACK_TXT = /^\s*(‹|←|⬅|◀|❮|<)?\s*back(\s+to\b[^]{0,40})?\s*$/i;
  function backButton() {
    var els = document.querySelectorAll('[data-back],button,a,[role="button"],.back,.btn-back,[id*="back" i],[id*="Back"]');
    for (var i = 0; i < els.length; i++) {
      var b = els[i];
      if (b.closest(SKIP) || !shown(b) || b.disabled) continue;
      var t = (b.textContent || '').replace(/\s+/g, ' ').trim(), a = (b.getAttribute('aria-label') || b.getAttribute('title') || '').trim();
      if (b.hasAttribute('data-back') || BACK_TXT.test(t) || /^back$/i.test(a) || (!t && /^back\b/i.test(a))) return b;
    }
    return null;
  }
  function stepped() { return location.href !== LOAD_URL || stateKey() !== LOAD_STATE; }
  window.sarvNativeBack = function () {
    try {
      var launcher = /(^|\/)launcher\.html$/i.test(location.pathname);
      if (closeTop()) return 'handled';
      if (typeof window.sarvBackHook === 'function') { try { if (window.sarvBackHook() === true) return 'handled'; } catch (e) { } }
      if (launcher) {
        var q = document.getElementById('lfQ');
        if (q && q.value) { q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); q.blur(); return 'handled'; }
        if (document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) { document.activeElement.blur(); return 'handled'; }
        return 'exit';
      }
      if (stepped()) { history.back(); return 'handled'; }
      var b = backButton(); if (b) { b.click(); return 'handled'; }
      return 'page';
    } catch (e) { return 'page'; }
  };
})();

/* ═══ PINNED CLOSE BUTTON (2026-12-23) ═══
   A popup / sheet / dialog whose own Close (✕) button has scrolled out of sight (a long list: the button sits at the
   bottom or at the top of the scrolled body) gets a round ✕ pinned on the screen, at the top-right corner of that
   popup, for as long as it is open. Tapping it presses the popup's own close control (the same code runs as if the
   real button was pressed). While the real button is in view nothing is added, so a normal popup looks as before.
   Every page, every window (an ERP panel's own popups too). How: the top-most open popup is found like Android Back
   does (a fixed layer covering a good part of the screen, role=dialog, .modal, .ls-sheet ...), its close control is
   the first visible ✕ / × / Close / aria-label or title "close" / [data-close] / .close, else a Cancel; it counts as
   "in view" when the point at its centre really is that button (so a button clipped by a scrolling body or lying
   under another layer is "out of view"). A popup with no close control gets nothing (nothing safe to press).
   Opt out: data-no-pinclose on the popup (or a parent); the whole feature: localStorage sarv_pinclose = 0.
   Console: sarvPinClose.refresh(). Plain classic script, no dependency. */
(function () {
  'use strict';
  if (window.__sarvPinClose) return;
  window.__sarvPinClose = true;
  try { if (localStorage.getItem('sarv_pinclose') === '0') return; } catch (e) { }
  var BTN = null, CUR = { ov: null, close: null }, raf = 0, moT = 0;

  function shown(el) {
    if (!el || !el.isConnected) return false;
    var cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || (cs.opacity !== '' && +cs.opacity === 0)) return false;
    var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0;
  }
  var SKIP = '#sarvPinClose,#sarvNetPill,#sarvAppOff,#hlPill,#hlPop,#la-host,#sarv-app-back,.ls-lock,.ls-saver,.lf-wrap,.iosdd-pop,#boot,[data-no-pinclose]';
  var CANDS = '.iosdd-sheet,[class*="iosdlg"],.ls-sheet,.lv-pop,.sarv-ov,[role="dialog"],[aria-modal="true"],dialog[open],.modal,.modal-overlay,.fixed.inset-0,[id$="Modal"],[id$="modal"],[id$="Overlay"],[id$="Sheet"],[id$="Ov"]';
  // the top-most open popup (same idea as ANDROID BACK's topOverlay)
  function topOverlay() {
    var vw = window.innerWidth, vh = window.innerHeight, best = null, bestZ = -1, bestI = -1;
    var cands = document.querySelectorAll(CANDS);
    for (var i = 0; i < cands.length; i++) {
      var el = cands[i];
      if (el.matches(SKIP) || el.closest(SKIP) || !shown(el)) continue;
      var cs = getComputedStyle(el);
      if (cs.pointerEvents === 'none') continue;
      var dlg = el.matches('[role="dialog"],[aria-modal="true"],dialog[open]');
      if (cs.position !== 'fixed' && !dlg) continue;
      var r = el.getBoundingClientRect();
      if (!(r.width * r.height >= vw * vh * 0.2 || dlg)) continue;
      var z = parseInt(cs.zIndex, 10) || 0;
      if (z > bestZ || (z === bestZ && i > bestI)) { best = el; bestZ = z; bestI = i; }
    }
    return best;
  }
  var STRONG = /^\s*(✕|✖|✗|×|x|close|esc|esc\s*[✕×x]|close\s*[✕×x]|band karo|band)\s*$/i;
  var WEAK = /^\s*cancel\s*$/i;
  // {el, strong}: the close control of a popup
  function findClose(ov) {
    var dialogLike = ov.matches('[role="dialog"],[aria-modal="true"],dialog[open],.modal,.sarv-ov,.ls-sheet,[class*="iosdlg"]');   // a Cancel only counts in a real dialog
    var bs = ov.querySelectorAll('[data-close],[data-dismiss],[aria-label],[title],.close,.btn-close,.ls-close,.x,button,a[role="button"],[role="button"]');
    var weak = null;
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i];
      if (b.closest('#sarvPinClose') || b.disabled || b.getAttribute('aria-disabled') === 'true') continue;
      var t = (b.getAttribute('aria-label') || b.getAttribute('title') || b.textContent || '').replace(/\s+/g, ' ').trim();
      var strong = b.matches('[data-close],[data-dismiss],.close,.btn-close,.ls-close') || STRONG.test(t) || /^close\b/i.test(t) || /^(dismiss|close dialog|close popup)$/i.test(t);
      if (strong) { if (shown(b)) return { el: b, strong: true }; }
      else if (!weak && dialogLike && WEAK.test(t) && shown(b)) weak = b;
    }
    return weak ? { el: weak, strong: false } : null;
  }
  // really on screen and clickable: the point at its centre is the button (or inside it / around it)
  function inView(b) {
    var r = b.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (cx < 0 || cy < 0 || cx > window.innerWidth || cy > window.innerHeight) return false;
    var at = document.elementFromPoint(cx, cy);
    return !!at && (at === b || b.contains(at) || at.contains(b));
  }
  // the popup's visible card (a backdrop layer that fills the screen holds one smaller box)
  function cardOf(ov) {
    var vw = window.innerWidth, vh = window.innerHeight, r = ov.getBoundingClientRect();
    if (r.width * r.height < vw * vh * 0.9) return r;
    var best = null, bestA = 0, kids = ov.querySelectorAll('*'), n = Math.min(kids.length, 250);
    for (var i = 0; i < n; i++) {
      var k = kids[i], kr = k.getBoundingClientRect(), a = kr.width * kr.height;
      if (a > bestA && a < vw * vh * 0.92 && a > vw * vh * 0.08 && shown(k) && kr.right > 0 && kr.left < vw) {
        var cs = getComputedStyle(k); if (cs.position === 'fixed' || cs.position === 'absolute' || k.parentElement === ov || k.parentElement.parentElement === ov) { best = kr; bestA = a; }
      }
    }
    return best || r;
  }
  function ensureBtn() {
    if (BTN && BTN.isConnected) return BTN;
    BTN = document.createElement('button');
    BTN.id = 'sarvPinClose'; BTN.type = 'button'; BTN.setAttribute('aria-label', 'Close'); BTN.title = 'Close';
    BTN.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    BTN.setAttribute('style', 'position:fixed;z-index:2147483600;display:none;align-items:center;justify-content:center;width:38px;height:38px;padding:0;margin:0;border:1px solid rgba(255,255,255,.28);border-radius:50%;'
      + 'background:rgba(28,28,30,.86);color:#fff;box-shadow:0 4px 16px rgba(0,0,0,.4);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation;');
    // the real close control does the work; a second tap on a popup that stays open falls back to Escape
    var again = 0;
    BTN.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      var c = CUR.close;
      if (c && c.isConnected) { again = 0; try { c.click(); } catch (x) { } }
      else if (++again > 0) {
        ['keydown', 'keyup'].forEach(function (type) { document.dispatchEvent(new KeyboardEvent(type, { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true })); });
      }
      setTimeout(update, 60);
    }, true);
    (document.body || document.documentElement).appendChild(BTN);
    return BTN;
  }
  function hide() { if (BTN) BTN.style.display = 'none'; CUR = { ov: null, close: null }; }
  function update() {
    raf = 0;
    if (document.hidden || !document.body) return;
    var ov;
    try { ov = topOverlay(); } catch (e) { ov = null; }
    if (!ov) return hide();
    var c = findClose(ov);
    if (!c || inView(c.el)) return hide();
    CUR = { ov: ov, close: c.el };
    var r = cardOf(ov), vw = window.innerWidth, b = ensureBtn();
    var right = Math.max(8, vw - r.right + 8);
    b.style.right = right + 'px'; b.style.left = 'auto';
    b.style.top = r.top <= 1 ? 'calc(env(safe-area-inset-top, 0px) + 8px)' : Math.max(8, r.top + 8) + 'px';
    b.style.display = 'flex';
  }
  function schedule() { if (!raf) raf = requestAnimationFrame(update); }
  function onMutation() { clearTimeout(moT); moT = setTimeout(schedule, 120); }
  function start() {
    try { new MutationObserver(onMutation).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open', 'aria-hidden'] }); } catch (e) { }
    window.addEventListener('resize', schedule, { passive: true });
    window.addEventListener('scroll', schedule, { capture: true, passive: true });   // a scrolled popup body: the real button may have come back into view
    setInterval(function () { if (!document.hidden) schedule(); }, 1500);
    schedule();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  window.sarvPinClose = { refresh: schedule, off: function () { try { localStorage.setItem('sarv_pinclose', '0'); } catch (e) { } hide(); }, on: function () { try { localStorage.removeItem('sarv_pinclose'); } catch (e) { } } };
})();

/* ═══ CALCULATOR ON F10 / CTRL+ALT+C (2026-12-22, Ctrl+Alt+C 2026-12-24) ═══
   F10 on any page opens / closes the floating calculator (calc-pop.js, loaded on first use; an ERP panel's F10 opens it in the TOP
   window so it floats over the whole ERP). Plain F10 only (Shift+F10 / Ctrl / Alt keep their own meaning); the browser's own F10
   (menu bar) is blocked on purpose. Off: localStorage sarv_calc = 0. Console: sarvCalc.toggle() once loaded. */
(function () {
  'use strict';
  if (window.__sarvCalcKey) return;
  window.__sarvCalcKey = true;
  try { if (localStorage.getItem('sarv_calc') === '0') return; } catch (e) { }
  var src = '';
  try { src = (document.currentScript && document.currentScript.src) || ''; } catch (e) { }
  var base = src.replace(/[^\/]*(\?.*)?$/, '');
  function host() { try { if (window.top !== window && window.top.document && window.top.__sarvCalcKey) return window.top; } catch (e) { } return window; }
  function toggle() {
    var w = host();
    try {
      if (w.sarvCalc) { w.sarvCalc.toggle(); return; }
      if (w.__sarvCalcLoading) return;
      w.__sarvCalcLoading = true;
      var s = w.document.createElement('script');
      s.src = (base || '') + 'calc-pop.js?v=20261224i';
      s.onload = function () { w.__sarvCalcLoading = false; try { w.sarvCalc && w.sarvCalc.toggle(); } catch (e) { } };
      // (2026-12-24) say it when the file is missing on the server (F10 "did nothing" after an upload without calc-pop.js)
      s.onerror = function () { w.__sarvCalcLoading = false; console.warn('[CALC] calc-pop.js could not be loaded from ' + s.src); try { (w.showToast || w.toast || function (m) { w.alert(m); })('Calculator file calc-pop.js is not on the server: upload it.'); } catch (e) { } };
      (w.document.head || w.document.documentElement).appendChild(s);
    } catch (e) { }
  }
  function onKey(e) {
    var f10 = (e.key === 'F10' || e.keyCode === 121) && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey;
    /* (2026-12-24) Ctrl + Alt + C too: many laptops (HP) send volume / brightness on F10 unless Fn is held, and Chrome leaves
       Ctrl+Alt+C free (the launcher already uses Ctrl+Alt+L for Lock). e.code, so it works with Caps Lock / any layout. */
    var cac = e.ctrlKey && e.altKey && !e.metaKey && !e.shiftKey && (e.code === 'KeyC' || e.keyCode === 67);
    if (f10 || cac) {
      e.preventDefault(); e.stopPropagation(); toggle();
    }
  }
  document.addEventListener('keydown', onKey, true);
  /* (2026-12-23) a frame this page writes itself (srcdoc / about:blank: the Store entry preview, the Tempo-Bill viewer, a print view)
     has no offline-sync.js of its own, so F10 was dead while the cursor was inside it: such a same-origin frame gets the same key
     handler when it loads. A frame that runs its own offline-sync.js (an app page) is left alone (it would toggle twice). */
  function hookFrame(fr) {
    try {
      var w = fr.contentWindow, d = fr.contentDocument;
      if (!w || !d || w.__sarvCalcKey || d.__sarvCalcHook) return;
      d.__sarvCalcHook = true; d.addEventListener('keydown', onKey, true);
    } catch (e) { }   // another origin: not ours to touch
  }
  document.addEventListener('load', function (e) { var t = e.target; if (t && t.tagName === 'IFRAME') hookFrame(t); }, true);
  document.addEventListener('DOMContentLoaded', function () { [].forEach.call(document.getElementsByTagName('iframe'), hookFrame); });
  window.sarvCalcToggle = toggle;
})();

/* ═══ HELP BUTTON ON EVERY PAGE (2026-12-30) ═══
   help-widget.js draws the floating half-transparent gear button: a tap takes a screenshot of the
   screen and raises a query (Help Desk, help-desk.html). It is loaded FROM HERE instead of a tag in
   every page, so a NEW page gets it by itself and there is one `?v=` to bump. It is loaded in frames
   too (an ERP panel): inside a frame the file only answers the page around it with its own picture,
   so the Admin sees the whole screen. Off on a device: localStorage sarv_help = 0. */
(function () {
  'use strict';
  if (window.__sarvHelpLoad) return;
  window.__sarvHelpLoad = true;
  try { if (localStorage.getItem('sarv_help') === '0') return; } catch (e) { }
  var src = '';
  try { src = (document.currentScript && document.currentScript.src) || ''; } catch (e) { }
  var base = src.replace(/[^\/]*(\?.*)?$/, '');
  function go() {
    if (window.SarvHelp || document.querySelector('script[data-sarv-help]')) return;
    var s = document.createElement('script');
    s.src = (base || '') + 'help-widget.js?v=20261231c';
    s.defer = true;
    s.setAttribute('data-sarv-help', '1');
    s.onerror = function () { console.warn('[HELP] help-widget.js could not be loaded from ' + s.src + ' (upload it with offline-sync.js)'); };
    (document.head || document.documentElement).appendChild(s);
  }
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
})();

/* ═══ APP SWITCH (2026-11-28) ═══
   ERP › Admin Panel › App Switch turns a whole app OFF / ON (app_settings 'app_off' = {KEY: {off, at, by, reason,
   jobs}}, written by app_switch_set in sql/APP_SWITCH_MIGRATION.sql with the Admin PIN; that RPC also pauses the
   app's server jobs and takes it out of the login app list). While an app is OFF, its page here:
     - sends NOTHING to this Supabase project: every fetch (tables, RPCs, storage, Edge Functions) is answered on the
       device with 503 {code:'APP_OFF'}, so its timers, lists and live re-reads cost the database nothing; a Realtime
       socket is refused (and one already open is closed);
     - shows a full-screen "switched off" card over the page (Back to Apps; inside an ERP iframe just the card);
     - comes back by itself when the Admin switches it ON (the page is reloaded once).
   An entry with  rpc  also stops those RPCs on EVERY page (Live Assist's la_* presence runs from every app page).
   The list is read at once when a page opens (tiny request, kept in localStorage sarv_app_off_v1 so the decision
   is made before the page's first request) and again every 60 s while the page is on screen.
   Installed LAST in this file, so it sees each request before every other wrapper (the APK cache too).
   APPS = the one registry: store-core.js (Admin Panel list) and launcher.html (tiles) read it via window.sarvAppSwitch.
   A new app page = one entry here (its launcher key, else an APP_ key of its own). launcher.html / index.html are
   never switched off (they host the switch). */
(function () {
  'use strict';
  if (window.sarvAppSwitch) return;
  var HOST = 'jdlzgjgxxjkjejkhvdij.supabase.co', K = 'sarv_app_off_v1', POLL = 60000;
  var ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpkbHpnamd4eGpramVqa2h2ZGlqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwODUwMDcsImV4cCI6MjEwNTY2MTAwN30.ow4i6e78i-dGoJJh2-N4FX6EQE7f2FRQDgCMJHpxAWk';
  // [key, label, page (file, lower case, + optional #hash), rpc names it owns on every page]
  var APPS = [
    ['HOME_APPROVAL_APP', 'Mobile Approvals (PR / PO)', 'mobile.html'],
    ['HOME_COMPLAINT_APP', 'Complaints', 'complaint.html'],
    ['HOME_HOUSEKEEPING_APP', 'House Keeping', 'housekeeping.html'],
    ['HOME_PACKING', 'Packing & Dispatch', 'packing.html'],
    ['HOME_ORDER_FORM', 'Order Form', 'order-form.html'],
    ['HOME_SHEET_LINKS', 'Google Sheet Links', 'google sheet links.html'],
    ['HOME_TASK_MANAGER', 'Task Manager', 'task_manager.html'],
    ['HOME_MY_REQUESTS', 'Track My Store Request', 'my-requests.html'],
    ['HOME_DISPATCH_REPORT', 'Dispatch Report', 'dispatch_report_interface.html'],
    ['HOME_HR_PAYROLL', 'HR & Payroll', 'hr-payroll.html'],
    ['HOME_UNLOADER', 'Unloader Supervisor', 'unloader.html'],
    ['HOME_ISSUER', 'Issue Supervisor', 'issuer.html'],
    ['HOME_BYPASS', 'By-Pass System', 'bypass.html'],
    ['HOME_ISSUE_BILL_CHECK', 'Issue Bill Check', 'bill-check.html#issue'],
    ['HOME_BILL_CHECK', 'Bill Check', 'bill-check.html'],
    ['HOME_YARN_UNLOADING', 'Yarn Unloading', 'yarn-unloading.html'],
    ['HOME_GATE1', 'Gate-1 (Unit-1)', 'gate_1.html'],
    ['HOME_GATE2', 'Gate-2 (Unit-2)', 'gate_2.html'],
    ['HOME_CATALOG_MAKER', 'Catalog Maker', 'catalog_maker.html'],
    ['HOME_EMISSION_LIVE', 'Stack Emission (Live)', 'emission-live.html'],
    ['HOME_SOLAR_LIVE', 'Solar Plant (Live)', 'solar-live.html'],
    ['HOME_AMAZON_BARCODE', 'Amazon Barcode', 'barcode.html'],
    ['HOME_WASTE_SALE', 'Waste Sale Entry', 'wasteentry.html'],
    ['HOME_FMS_TRACKING', 'FMS Tracking', 'fms-tracking.html'],
    ['HOME_DESIGN_FRAMES', 'Design Frames', 'design-frames.html'],
    ['HOME_PRINT_CHECKLIST', 'Print Check List', 'print-checklist.html'],
    ['HOME_SCANNER_APP', 'Scanner', 'scanner.html'],
    ['HOME_PRINTING_LOT_APP', 'Printing Lot Card', 'printing-lot-card.html'],
    ['HOME_FABRIC_MASTER_APP', 'Fabric Master', 'fabric-master.html'],
    ['HOME_BRAND_MASTER_APP', 'Brand Master', 'brand-master.html'],
    ['HOME_YARN_PLAN_APP', 'Yarn Planning', 'yarn-planning.html'],
    ['HOME_EMPLOYEE_DATA', 'Employee Data', 'employee-data.html'],
    ['HOME_PDF_VIEWER', 'PDF Viewer', 'pdf-viewer.html'],
    ['HOME_PREVIOUS_STOCK', 'Previous Stock', 'previous-stock.html'],
    ['HOME_STOCK_VIEW_S1', 'Store 1 Stock View', 'stock-view.html#store=1'],
    ['HOME_STOCK_VIEW_S2', 'Store 2 Stock View', 'stock-view.html#store=2'],
    ['HOME_STOCK_VIEW_ALL', 'Both Stores Stock View', 'stock-view.html#store=all'],
    ['HOME_WAREHOUSE_STOCK', 'Warehouse Stock', 'wharehouse_stk.html'],
    ['HOME_STORE_TRANSFER_S1', 'Store 1 Inter-Transfer', 'store-transfer.html#store=1'],
    ['HOME_STORE_TRANSFER_S2', 'Store 2 Inter-Transfer', 'store-transfer.html#store=2'],
    ['HOME_MATERIAL_ISSUE_S1', 'Store 1 Material Issue', 'material-issue.html#store=1'],
    ['HOME_MATERIAL_ISSUE_S2', 'Store 2 Material Issue', 'material-issue.html#store=2'],
    ['HOME_PRICE_LIST', 'Price List', 'price_list_generator.html'],
    ['HOME_SOP_MASTER', 'SOP Master', 'sop.html#master'],
    ['APP_MY_SOPS', 'My SOPs', 'sop.html'],
    ['APP_NOTEPAD', 'My Notepad', 'notepad.html'],
    // Help Desk: the app AND the gear button of every page (help-widget.js hides itself when this is off)
    ['APP_HELP_DESK', 'Help Desk (and the gear "report an issue" button of every page)', 'help-desk.html', /^help_/],
    ['APP_LEAVE', 'Leave Approval', 'ios_leave_approval.html'],
    ['APP_LIVE_ASSIST', 'Live Assist (and its presence on every page)', 'live-assist.html', /^la_/],
    ['APP_FMS', 'FMS Builder / View / Task Tracker', 'fms.html'],
    ['APP_PRINTING_LOT', 'Printing Lot Card', 'printing-lot.html'],
    ['APP_TRIMS', 'Trims & Packing Material', 'trims-manager.html']
  ].map(function (a) { var p = a[2].split('#'); return { key: a[0], label: a[1], page: a[2], file: p[0], hash: p[1] || '', rpc: a[3] || null }; });

  var cfg = {}, at = 0;
  try { var c0 = JSON.parse(localStorage.getItem(K) || 'null'); if (c0 && typeof c0.cfg === 'object' && c0.cfg) { cfg = c0.cfg; at = +c0.at || 0; } } catch (e) {}
  var offOf = function (k) { var v = cfg && cfg[k]; return v && v.off ? v : null; };

  // which registered app a URL / this page is: a #hash entry first (bill-check.html#issue before bill-check.html)
  function appOf(href) {
    var u; try { u = new URL(href, location.href); } catch (e) { return null; }
    var f = ''; try { f = decodeURIComponent(u.pathname.split('/').pop() || '').toLowerCase(); } catch (e) { f = String(u.pathname.split('/').pop() || '').toLowerCase(); }
    var h = String(u.hash || '').replace(/^#/, '').toLowerCase(), best = null;
    APPS.forEach(function (a) {
      if (a.file !== f) return;
      if (a.hash) { if (h.indexOf(a.hash) === 0) best = a; }
      else if (!best) best = a;
    });
    return best;
  }
  var PAGE = appOf(location.href);
  window.addEventListener('hashchange', function () { var p = appOf(location.href); if (p !== PAGE) { PAGE = p; apply(); } });

  // null = let it go; else the app whose switch stops it
  function stopper(url) {
    url = String(url || '');
    if (url.indexOf(HOST) < 0) return null;
    if (url.indexOf('/rest/v1/app_settings') >= 0 && url.indexOf('app_off') >= 0) return null;   // the switch's own read
    if (PAGE && offOf(PAGE.key)) return PAGE;
    var m = /\/rest\/v1\/rpc\/([A-Za-z0-9_]+)/.exec(url);
    if (m) for (var i = 0; i < APPS.length; i++) if (APPS[i].rpc && APPS[i].rpc.test(m[1]) && offOf(APPS[i].key)) return APPS[i];
    return null;
  }
  function refused(a) {
    var msg = a.label + ' is switched off by the Admin (ERP › Admin Panel › App Switch).';
    return new Response(JSON.stringify({ code: 'APP_OFF', message: msg, hint: msg, details: a.key, success: false, error: 'APP_OFF' }),
      { status: 503, statusText: 'App switched off', headers: { 'Content-Type': 'application/json', 'x-sarv-app-off': a.key } });
  }

  // ── fetch ──
  var inner = window.fetch ? window.fetch.bind(window) : null;
  if (inner) {
    window.fetch = function (input, init) {
      try {
        var a = stopper(typeof input === 'string' ? input : (input && input.url) || String(input));
        if (a) return Promise.resolve(refused(a));
      } catch (e) {}
      return inner(input, init);
    };
  }
  // ── XMLHttpRequest (a few libraries still use it) ──
  if (window.XMLHttpRequest) {
    var xo = XMLHttpRequest.prototype.open, xs = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (m, u) { this.__sarvUrl = u; return xo.apply(this, arguments); };
    XMLHttpRequest.prototype.send = function () {
      if (stopper(this.__sarvUrl)) { var x = this; setTimeout(function () { try { x.abort(); } catch (e) {} }, 0); return; }
      return xs.apply(this, arguments);
    };
  }
  // ── Realtime: no new socket while off, the open ones closed when it goes off ──
  var OWS = window.WebSocket, socks = [];
  if (OWS) {
    var W = function (url, prot) {
      if (String(url || '').indexOf(HOST) >= 0 && PAGE && offOf(PAGE.key)) {
        var fake = { url: String(url), readyState: 3, protocol: '', extensions: '', bufferedAmount: 0, binaryType: 'blob',
          send: function () {}, close: function () {}, addEventListener: function () {}, removeEventListener: function () {}, dispatchEvent: function () { return false; },
          onopen: null, onclose: null, onerror: null, onmessage: null, CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 };
        setTimeout(function () { try { if (fake.onclose) fake.onclose({ code: 1000, reason: 'APP_OFF', wasClean: true }); } catch (e) {} }, 0);
        return fake;
      }
      var s = prot === undefined ? new OWS(url) : new OWS(url, prot);
      if (String(url).indexOf(HOST) >= 0) { socks.push(s); if (socks.length > 20) socks = socks.filter(function (x) { return x.readyState < 2; }); }
      return s;
    };
    W.prototype = OWS.prototype; W.CONNECTING = 0; W.OPEN = 1; W.CLOSING = 2; W.CLOSED = 3;
    window.WebSocket = W;
  }

  // ── the card over a switched-off page ──
  var card = null, shown = '';
  var escH = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; }); };
  function when(t) { var d = new Date(t); if (isNaN(d)) return ''; try { return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return d.toString(); } }
  function paintCard() {
    var a = PAGE, v = a && offOf(a.key);
    if (!v) { if (card) { card.remove(); card = null; } return; }
    if (!document.body) { document.addEventListener('DOMContentLoaded', paintCard, { once: true }); return; }
    if (card && !card.isConnected) { card = null; shown = ''; }   // the page rebuilt its body: put it back
    var sig = a.key + '|' + (v.at || '') + '|' + (v.reason || '');
    if (card && shown === sig) return;
    shown = sig;
    if (!card) {
      card = document.createElement('div');
      card.id = 'sarvAppOff'; card.setAttribute('data-no-caps', '1'); card.setAttribute('role', 'alertdialog'); card.setAttribute('aria-modal', 'true');
      card.style.cssText = 'position:fixed;inset:0;z-index:2147483600;display:flex;align-items:center;justify-content:center;padding:16px;'
        + 'background:rgba(15,23,42,.72);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);font:14px/1.45 -apple-system,"Segoe UI",system-ui,sans-serif;';
      // nothing under it can be clicked or typed into
      ['click', 'keydown', 'touchstart', 'submit'].forEach(function (ev) { card.addEventListener(ev, function (e) { if (!e.target.closest('[data-sarv-ok]')) e.stopPropagation(); }, true); });
      document.body.appendChild(card);
      try { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); } catch (e) {}   // no typing into a box under it
    }
    var top = window.top === window;
    card.innerHTML = '<div style="max-width:420px;width:100%;background:#fff;color:#0f172a;border-radius:16px;padding:22px 20px;box-shadow:0 20px 60px rgba(0,0,0,.35);text-align:center;">'
      + '<div style="width:52px;height:52px;margin:0 auto 10px;border-radius:50%;background:#fee2e2;color:#b91c1c;display:flex;align-items:center;justify-content:center;">'
      + '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v8"/><path d="M6.3 6.3a8 8 0 1 0 11.4 0"/></svg></div>'
      + '<div style="font-weight:800;font-size:18px;margin-bottom:4px;">' + escH(a.label) + ' is switched off</div>'
      + '<div style="color:#475569;">The Admin has switched this app off for now. Nothing is read from or saved to the server while it is off.</div>'
      + (v.reason ? '<div style="margin-top:10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:8px 10px;color:#334155;"><b>Reason:</b> ' + escH(v.reason) + '</div>' : '')
      + '<div style="margin-top:8px;font-size:12px;color:#94a3b8;">' + escH([v.by ? 'By ' + v.by : '', when(v.at)].filter(Boolean).join(' · ')) + '</div>'
      + '<div style="margin-top:6px;font-size:12px;color:#94a3b8;">It opens again by itself as soon as it is switched on.</div>'
      + (top ? '<a data-sarv-ok="1" href="launcher.html" style="display:inline-block;margin-top:14px;background:#0a84ff;color:#fff;font-weight:700;text-decoration:none;padding:10px 18px;border-radius:10px;">Back to Apps</a>' : '')
      + '</div>';
  }
  function closeSocks() { socks.forEach(function (s) { try { if (s.readyState < 2) s.close(1000, 'APP_OFF'); } catch (e) {} }); socks = []; }

  var listeners = [], wasOff = !!(PAGE && offOf(PAGE.key));
  function apply() {
    var off = !!(PAGE && offOf(PAGE.key));
    if (off) closeSocks();
    paintCard();
    // switched back ON while this page was stopped: start it cleanly (its timers gave up meanwhile)
    if (wasOff && !off && PAGE) { wasOff = false; try { location.reload(); } catch (e) {} return; }
    wasOff = off;
    listeners.forEach(function (fn) { try { fn(cfg); } catch (e) {} });
  }

  var busy = false;
  function refresh() {
    if (busy || !inner) return Promise.resolve(cfg);
    busy = true;
    return inner('https://' + HOST + '/rest/v1/app_settings?key=eq.app_off&select=value', { headers: { apikey: ANON, Authorization: 'Bearer ' + ANON } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (rows) {
        if (!Array.isArray(rows)) return cfg;               // an error answer never changes the switch
        var v = rows[0] && rows[0].value;
        var next = (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
        var changed = JSON.stringify(next) !== JSON.stringify(cfg);
        cfg = next; at = Date.now();
        try { localStorage.setItem(K, JSON.stringify({ at: at, cfg: cfg })); } catch (e) {}
        if (changed) apply();
        return cfg;
      })
      .catch(function () { return cfg; })
      .then(function (x) { busy = false; return x; });
  }
  // another tab of this browser switched it (the Admin's own ERP tab): follow at once
  window.addEventListener('storage', function (e) {
    if (e.key !== K) return;
    try { var c = JSON.parse(e.newValue || 'null'); if (c && typeof c.cfg === 'object') { cfg = c.cfg || {}; at = +c.at || 0; apply(); } } catch (x) {}
  });

  window.sarvAppSwitch = {
    apps: APPS.map(function (a) { return { key: a.key, label: a.label, page: a.page }; }),
    page: function () { return PAGE ? PAGE.key : ''; },
    appOf: function (href) { var a = appOf(href); return a ? a.key : ''; },
    isOff: function (k) { return !!offOf(k); },
    entry: function (k) { return offOf(k); },
    cfg: function () { return cfg; },
    // the Admin Panel sets it right after a save, so this browser follows without waiting for the next read
    set: function (next) {
      cfg = (next && typeof next === 'object') ? next : {}; at = Date.now();
      try { localStorage.setItem(K, JSON.stringify({ at: at, cfg: cfg })); } catch (e) {}
      apply();
    },
    refresh: refresh,
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); }
  };

  if (wasOff) paintCard();
  refresh();
  setInterval(function () { if (document.visibilityState === 'visible') refresh(); }, POLL);
  setInterval(function () { if (PAGE && offOf(PAGE.key)) paintCard(); }, 3000);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && Date.now() - at > 15000) refresh(); });
})();
