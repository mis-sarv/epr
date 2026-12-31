/* HELP WIDGET · "Report an issue" from EVERY page (2026-12-30)
   ─────────────────────────────────────────────────────────────────────────────────────────────
   A small half-transparent gear button floats on every app page (offline-sync.js loads this file,
   so a NEW page gets it by itself — nothing to add per page). One tap takes a SCREENSHOT of the
   screen the user is looking at, asks for remarks and raises a query (sql/HELP_DESK_MIGRATION.sql:
   help_create). The user follows it in the Help Desk app (help-desk.html), the Admin answers there,
   and only the user can close it with a 1-5 star rating.

   WHAT IT DOES
     • the screenshot is made in the browser with html2canvas (cdnjs, loaded on the first use only),
       so nothing is asked of the phone (no screen-capture permission, works in the APK too);
     • an ERP panel is an IFRAME, which html2canvas draws empty, so every visible same-origin frame
       is asked for its own picture (this same file answers inside a frame) and it is drawn in its
       place — the Admin sees the screen as the user sees it;
     • the picture goes to the PRIVATE bucket (sarvPhotoUpload, folder "help"), the database keeps
       only the link; if that upload fails the data URL is sent and the server's photo mover
       carries it into the bucket later, so an issue is never lost for want of a file;
     • the widget hides itself from the picture (data-html2canvas-ignore), as do the other floating
       buttons of the project.

   NOT SHOWN: inside an iframe (only the picture responder runs there), on help-desk.html itself,
   while nobody is logged in (no sarv_sso_token), when the Admin has switched the Help Desk app off,
   and never in print. Off on a device: localStorage sarv_help = 0. Console: SarvHelp.open().
   ───────────────────────────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';
  if (window.SarvHelp) return;

  var HOST = 'jdlzgjgxxjkjejkhvdij.supabase.co';
  var ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpkbHpnamd4eGpramVqa2h2ZGlqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwODUwMDcsImV4cCI6MjEwNTY2MTAwN30.ow4i6e78i-dGoJJh2-N4FX6EQE7f2FRQDgCMJHpxAWk';
  var H2C = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
  var APP = 'help-desk.html', FOLDER = 'help';
  var PAGE = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  try { PAGE = decodeURIComponent(PAGE); } catch (e) {}
  var TOP = window.top === window.self;
  var BASE = (function () { try { return ((document.currentScript && document.currentScript.src) || '').replace(/[^\/]*(\?.*)?$/, ''); } catch (e) { return ''; } })();
  /* where help-desk.html lives: next to this file, except in the gate link folders (gate-1/ gate-2/
     load this file from gate-common/, and the app itself sits one level up with the other pages) */
  var APP_URL = (/\/gate-common\/$/.test(BASE) ? BASE + '../' : BASE) + APP;
  var ls = function (k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };

  /* ══ 1 · THE PICTURE ═══════════════════════════════════════════════════════════════════════ */
  var h2cP = null;
  function html2c() {
    if (window.html2canvas) return Promise.resolve(window.html2canvas);
    if (h2cP) return h2cP;
    h2cP = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = H2C; s.async = true;
      s.onload = function () { window.html2canvas ? res(window.html2canvas) : rej(new Error('html2canvas did not load')); };
      s.onerror = function () { rej(new Error('html2canvas could not be loaded (no internet?)')); };
      (document.head || document.documentElement).appendChild(s);
    });
    return h2cP;
  }
  function bgOf() {
    try {
      var el = document.body;
      while (el) { var c = getComputedStyle(el).backgroundColor; if (c && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(c)) return c; el = el.parentElement; }
    } catch (e) {}
    return '#ffffff';
  }

  /* ── MODERN CSS COLOURS (2026-12-30) ─────────────────────────────────────────────────────────
     html2canvas (1.4.1, the version this project ships and the one index.html already has) cannot
     read the CSS Color 4 functions. 23 pages of this project use color-mix(), which Chrome's
     computed style gives back as "color(srgb 0.9 0.2 0.2 / 0.55)", and the capture then died with
     "Attempting to parse an unsupported color function color" — the launcher could take no
     screenshot at all. So before html2canvas reads the cloned page, every such value is turned
     into plain rgba() right in the clone (nothing on the real page is touched):
       • the browser itself does the maths (a 1x1 canvas: set the colour, read the pixel back),
         so oklch / lab / lch / hwb / color() / color-mix() all come out right;
       • every element OF THE CLONE gets the value inline (the clone has the same CSS and the same
         inline --variables, so its computed value is already resolved, and it is the very value
         html2canvas is about to read); html2canvas turns ::before / ::after into real nodes in the
         clone, so they are covered as well;
       • the cloned page's own style RULES are cleaned afterwards, SHORTHANDS included: a shorthand
         with a var() in it (background: color-mix(in srgb, var(--a) 16%, transparent) — how every
         colour of this project is written) answers "" under each longhand name, so it is asked for
         by its own name and dropped, and the plain fallback line above it applies again;
       • pages with no modern colour at all are not walked (BAD_FN is looked for once).
     A newer html2canvas fork would also do it, but this keeps the project on one known library,
     works offline, and is tested. */
  var BAD_FN = /(?:^|[^-\w(])(?:color|color-mix|oklch|oklab|lab|lch|hwb)\(/i;
  var COLOR_PROPS = ['color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color',
    'border-left-color', 'outline-color', 'text-decoration-color', 'column-rule-color', 'caret-color',
    'fill', 'stroke', '-webkit-text-stroke-color', 'text-emphasis-color', 'accent-color'];
  var MIX_PROPS = ['background-image', 'box-shadow', 'text-shadow', 'filter', 'border-image-source', 'mask-image'];
  var cvx = null;
  function toRgba(v) {                      // let the browser work the colour out; null = it cannot
    try {
      if (!cvx) { var c = document.createElement('canvas'); c.width = c.height = 1; cvx = c.getContext('2d', { willReadFrequently: true }); }
      if (!cvx) return null;
      cvx.fillStyle = '#010203';            // a sentinel: an unknown value leaves it as it is
      cvx.fillStyle = v;
      if (String(cvx.fillStyle).toLowerCase() === '#010203') return null;
      cvx.clearRect(0, 0, 1, 1);
      cvx.fillRect(0, 0, 1, 1);
      var d = cvx.getImageData(0, 0, 1, 1).data;
      return 'rgba(' + d[0] + ', ' + d[1] + ', ' + d[2] + ', ' + Math.round(d[3] / 255 * 1000) / 1000 + ')';
    } catch (e) { return null; }
  }
  // every colour function inside a longer value (a gradient, a shadow): each one on its own
  function fixValue(v) {
    if (!v || v.indexOf('(') < 0 || !BAD_FN.test(v)) return v;
    var out = '', i = 0;
    while (i < v.length) {
      var m = /(^|[^-\w(])(color|color-mix|oklch|oklab|lab|lch|hwb)\(/i.exec(v.slice(i));
      if (!m) { out += v.slice(i); break; }
      var start = i + m.index + m[1].length, depth = 0, j = start;
      while (j < v.length) { if (v[j] === '(') depth++; else if (v[j] === ')') { depth--; if (!depth) { j++; break; } } j++; }
      var piece = v.slice(start, j), rgb = toRgba(piece);
      out += v.slice(i, start) + (rgb || 'rgba(0, 0, 0, 0)');
      i = j;
    }
    return out;
  }
  function pageHasModernColour() {
    try {
      for (var i = 0; i < document.styleSheets.length; i++) {
        var rs = null;
        try { rs = document.styleSheets[i].cssRules; } catch (e) { continue; }   // another origin: not ours to read
        if (!rs) continue;
        for (var j = 0; j < rs.length; j++) { var t = rs[j].cssText || ''; if (BAD_FN.test(t)) return true; }
      }
    } catch (e) {}
    return false;
  }
  /* the cloned page's own rules: a value we can work out is replaced, one with a var() in it is dropped */
  function fixSheets(doc) {
    var n = 0;
    try {
      for (var i = 0; i < doc.styleSheets.length; i++) {
        var rs = null;
        try { rs = doc.styleSheets[i].cssRules; } catch (e) { continue; }
        if (!rs) continue;
        for (var j = 0; j < rs.length; j++) n += fixRule(rs[j]);
      }
    } catch (e) {}
    return n;
  }
  /* A modern colour is nearly always written through a SHORTHAND (background / border-color /
     outline …) with a var() in it — every color-mix() of this project is:
         background: color-mix(in srgb, var(--a) 16%, transparent);
     Chrome keeps that as a "pending-substitution value": the style object enumerates the LONGHANDS
     (background-color, border-top-color …) but answers "" for every one of them, and the colour is
     visible only under the shorthand's own name. A loop over the enumerated names alone therefore
     removed NOTHING, the declaration reached html2canvas and the capture died (2026-12-31,
     launcher.html app tiles). So the shorthands are asked for by name as well; removing a shorthand
     drops its longhands with it and the plain fallback line above it applies again. */
  var SHORT_PROPS = ['background', 'border-color', 'border', 'border-top', 'border-right', 'border-bottom',
    'border-left', 'outline', 'text-decoration', 'column-rule', 'text-emphasis', '-webkit-text-stroke',
    'mask', 'border-image'];
  function fixRule(rule) {
    var n = 0;
    try {
      if (rule.cssRules && rule.cssRules.length) {                    // @media / @supports: go inside
        for (var k = 0; k < rule.cssRules.length; k++) n += fixRule(rule.cssRules[k]);
      }
      var st = rule.style;
      if (!st || !BAD_FN.test(rule.cssText || '')) return n;
      var names = [];
      for (var p = st.length - 1; p >= 0; p--) names.push(st[p]);    // longhands, last first
      for (var q = 0; q < SHORT_PROPS.length; q++) names.push(SHORT_PROPS[q]);
      for (var r = 0; r < names.length; r++) {
        var name = names[r], val = st.getPropertyValue(name);
        if (!val || !BAD_FN.test(val)) continue;
        var pri = st.getPropertyPriority(name);
        var fixed = /var\(/.test(val) ? null : fixValue(val);
        if (fixed && !BAD_FN.test(fixed)) st.setProperty(name, fixed, pri);
        else st.removeProperty(name);
        n++;
      }
    } catch (e) {}
    return n;
  }
  /* The elements: every element OF THE CLONE is given the plain rgba() of its OWN computed value,
     inline and !important. The clone is what is read, not the live page, because:
       • the clone carries the same CSS and the same inline --variables, so its computed value is
         already resolved — and it is the very value html2canvas is about to read;
       • the two trees do NOT line up, so walking them side by side was hopeless: html2canvas drops
         every <script> (launcher.html's body has 31 of them), adds nodes of its own for ::before /
         ::after and for custom elements, and leaves out whatever ignoreElements skips. On the
         launcher's home screen the live body had 37 children against the clone's 9, the walk ran off
         at the first clone-only node and NOT ONE element below the body was fixed — the app tiles
         kept their color-mix() and every screenshot failed (2026-12-31);
       • html2canvas turns ::before / ::after into real nodes in the clone, so they are covered here
         too, which a walk of the live page could never do. */
  function fixElements(root, win) {
    var done = 0, left = 9000;
    (function walk(b) {
      if (!b || left <= 0) return;
      left--;
      var cs = null;
      try { cs = win.getComputedStyle(b); } catch (e) {}
      if (cs) {
        for (var p = 0; p < COLOR_PROPS.length; p++) {
          var v = cs.getPropertyValue(COLOR_PROPS[p]);
          if (!v || !BAD_FN.test(v)) continue;
          var rgb = toRgba(v);
          if (rgb) { try { b.style.setProperty(COLOR_PROPS[p], rgb, 'important'); done++; } catch (e) {} }
        }
        for (var q = 0; q < MIX_PROPS.length; q++) {
          var v2 = cs.getPropertyValue(MIX_PROPS[q]);
          if (!v2 || !BAD_FN.test(v2)) continue;
          var f = fixValue(v2);
          if (f && !BAD_FN.test(f)) { try { b.style.setProperty(MIX_PROPS[q], f, 'important'); done++; } catch (e) {} }
        }
      }
      var kids = b.children || [];
      for (var i = 0; i < kids.length && left > 0; i++) walk(kids[i]);
    })(root);
    return done;
  }
  /* ELEMENTS FIRST, then the rules: the inline value is worked out while the real colour is still
     in force, and the !important keeps it after the rules that carried it are dropped. The other way
     round every element would have been painted with the plain fallback line instead of its colour. */
  function safeColours(doc, el) {
    try {
      var win = doc.defaultView || window;
      var m = fixElements(el || doc.body, win);
      var n = fixSheets(doc);
      if (n || m > 0) console.debug('[HELP] modern colours made plain for the screenshot:', m, 'elements,', n, 'rules');
    } catch (e) { console.warn('[HELP] colour fix:', e); }
  }
  /* ── OPEN POPUPS · PIN THEIR REAL GEOMETRY (2026-12-31) ─────────────────────────────────────
     html2canvas lays the page out AGAIN inside its own iframe, and that layout is not always the
     one on screen. complaint.html is the clear case: it is the only page on Tailwind v4
     (@tailwindcss/browser@4), whose responsive variants simply do not take effect in the clone —
     measured: a plain `hidden sm:block` element computes `display:block` on the page and
     `display:none` in the clone, although the clone is the same width and its media queries do
     work (a hand-written @media rule applies there). So the modal, which is
     `flex items-end sm:items-center`, came out in its PHONE layout: stuck to the bottom, full
     width, clipped — the user reported a screenshot with no popup in it. Re-inserting the page's
     whole CSS into the clone changes nothing, so this is not something the widget can fix in the
     cascade.
     What the user is reporting is usually the popup itself, so the popup's geometry is taken from
     the LIVE page and pinned onto the clone: the overlay and the card inside it get exactly the
     rectangle they have on screen. The text inside the card still lays itself out (inside the
     right box), and every other page is unaffected — nothing is pinned when no popup is open.
     The live page only gets a marker attribute, which is taken off again as soon as the shot is
     made (it changes nothing on screen and no page of this project watches attributes). */
  var OV_ATTR = 'data-sarv-shot-ov';
  /* An open popup = the OUTERMOST position:fixed box under a probe point, big enough to be a popup
     and not one of our own floating buttons. Probing a few points costs nothing, where walking every
     element of a big page to look for fixed boxes would cost hundreds of milliseconds. A modal covers
     the middle, a bottom sheet the lower point, a side drawer one of the side points. */
  function openOverlays() {
    var de = document.documentElement, vw = de.clientWidth || window.innerWidth || 0, vh = de.clientHeight || window.innerHeight || 0;
    if (!vw || !vh) return [];
    var pts = [[0.5, 0.5], [0.5, 0.18], [0.5, 0.82], [0.18, 0.5], [0.82, 0.5]], out = [];
    for (var i = 0; i < pts.length; i++) {
      var list = [];
      try { list = document.elementsFromPoint(Math.round(vw * pts[i][0]), Math.round(vh * pts[i][1])) || []; } catch (e) {}
      var box = null;
      for (var j = 0; j < list.length; j++) {            // innermost first, so the LAST fixed one is the outermost
        var el = list[j];
        if (!el || el === document.body || el === de) break;
        if (el.getAttribute && el.getAttribute('data-html2canvas-ignore')) { box = null; break; }   // our own button / sheet
        var cs = null; try { cs = getComputedStyle(el); } catch (e) {}
        if (cs && cs.position === 'fixed' && cs.visibility !== 'hidden' && (+cs.opacity || 1) > 0.1) box = el;
      }
      if (!box) continue;
      var r = null; try { r = box.getBoundingClientRect(); } catch (e) {}
      if (!r || r.width * r.height < vw * vh * 0.05) continue;    // a pill, a toolbar or a badge is not a popup
      if (out.indexOf(box) < 0) out.push(box);
    }
    return out;
  }
  function markOverlays() {
    var ovs = openOverlays(), n = 0;
    for (var i = 0; i < ovs.length && i < 6; i++) { try { ovs[i].setAttribute(OV_ATTR, String(i + 1)); n++; } catch (e) {} }
    return n;
  }
  function unmarkOverlays() {
    try { [].forEach.call(document.querySelectorAll('[' + OV_ATTR + ']'), function (el) { el.removeAttribute(OV_ATTR); }); } catch (e) {}
  }
  /* one box: the rectangle it has on screen, written on the clone as fixed + left/top/width/height.
     The live rect already includes whatever transform it carries, so the clone's transform is dropped. */
  function pinBox(live, cl) {
    var r = null; try { r = live.getBoundingClientRect(); } catch (e) {}
    if (!r || r.width < 2 || r.height < 2) return 0;
    try {
      var s = cl.style, P = [['position', 'fixed'], ['left', Math.round(r.left) + 'px'], ['top', Math.round(r.top) + 'px'],
        ['right', 'auto'], ['bottom', 'auto'], ['width', Math.round(r.width) + 'px'], ['height', Math.round(r.height) + 'px'],
        ['max-width', 'none'], ['max-height', 'none'], ['min-width', '0'], ['min-height', '0'], ['margin', '0'], ['transform', 'none']];
      for (var i = 0; i < P.length; i++) s.setProperty(P[i][0], P[i][1], 'important');
    } catch (e) { return 0; }
    return 1;
  }
  function pinOverlays(doc) {
    var n = 0;
    try {
      [].forEach.call(document.querySelectorAll('[' + OV_ATTR + ']'), function (live) {
        var id = live.getAttribute(OV_ATTR), cl = doc.querySelector('[' + OV_ATTR + '="' + id + '"]');
        if (!cl) return;
        n += pinBox(live, cl);
        var lk = live.children || [], ck = cl.children || [];      // the card inside the backdrop
        for (var i = 0; i < lk.length && i < ck.length && i < 24; i++) n += pinBox(lk[i], ck[i]);
      });
    } catch (e) {}
    return n;
  }
  /* the page itself (no frames): html2canvas of the body, cut to what is on screen unless whole = true.
     force = do the colour fix whatever the page's own stylesheets say (a second try after a colour error). */
  function shotSelf(whole, force) {
    return html2c().then(function (h2c) {
      var de = document.documentElement, dpr = Math.min(2, window.devicePixelRatio || 1);
      var vw = de.clientWidth || window.innerWidth || 1024, vh = de.clientHeight || window.innerHeight || 768;
      var fix = force || pageHasModernColour();
      /* OPEN POPUPS (2026-12-31) · every popup of this project is a position:fixed overlay, and
         html2canvas draws a fixed element at (the scroll it is TOLD) + (its place in the viewport).
         scrollX / scrollY used to be 0 while the crop below starts at the page's REAL scroll, so on
         any scrolled page an open popup was painted at the top of the document, outside the picture,
         and the user got a screenshot without the very thing being reported. Telling html2canvas the
         real scroll puts the popup where the user sees it; the page's own content does not move,
         because the crop is in document coordinates either way (measured both ways on a scrolled
         page: the page markers came out at the same pixel, the popup only with the real scroll).
         The whole-page shot likewise draws the popup over the band the user is looking at. */
      var sx = window.scrollX || 0, sy = window.scrollY || 0;
      var o = {
        useCORS: true, allowTaint: false, logging: false, backgroundColor: bgOf(), scale: dpr,
        ignoreElements: function (el) { return !!(el && el.getAttribute && el.getAttribute('data-html2canvas-ignore')); },
        scrollX: sx, scrollY: sy, windowWidth: vw, windowHeight: vh
      };
      /* the popup is pinned in the SAME onclone, after the colours: both work on the clone only */
      var marked = markOverlays();
      if (fix || marked) o.onclone = function (doc, el) {
        if (fix) safeColours(doc, el);
        if (marked) pinOverlays(doc);
      };
      if (!whole) { o.x = sx; o.y = sy; o.width = vw; o.height = vh; }
      return h2c(document.body, o).then(function (cv) { unmarkOverlays(); return cv; },
                                        function (e) { unmarkOverlays(); throw e; });
    });
  }
  /* every visible same-origin frame draws itself and the picture is put in its place */
  function frames() {
    var out = [];
    try {
      [].forEach.call(document.getElementsByTagName('iframe'), function (f) {
        var r;
        try { r = f.getBoundingClientRect(); } catch (e) { return; }
        if (!r || r.width < 40 || r.height < 40) return;
        if (r.bottom < 0 || r.top > (document.documentElement.clientHeight || innerHeight) || r.right < 0 || r.left > (document.documentElement.clientWidth || innerWidth)) return;
        var w = null;
        try { w = f.contentWindow; if (!w || !f.contentDocument) return; } catch (e) { return; }   // another origin: not ours
        out.push({ fr: f, w: w, r: r });
      });
    } catch (e) {}
    return out;
  }
  var shotSeq = 0;
  function askFrame(it, whole) {
    return new Promise(function (res) {
      var id = 'hs' + (++shotSeq) + '_' + Date.now(), done = false;
      function onMsg(e) {
        if (!e.data || e.data.sarvShot !== 'img' || e.data.id !== id) return;
        done = true; removeEventListener('message', onMsg); res(e.data.data || null);
      }
      addEventListener('message', onMsg);
      try { it.w.postMessage({ sarvShot: 'take', id: id, whole: !!whole }, '*'); } catch (e) { removeEventListener('message', onMsg); return res(null); }
      setTimeout(function () { if (!done) { removeEventListener('message', onMsg); res(null); } }, 6000);
    });
  }
  function loadImg(src) {
    return new Promise(function (res) { var i = new Image(); i.onload = function () { res(i); }; i.onerror = function () { res(null); }; i.src = src; });
  }
  /* one picture of the whole screen: the page + whatever its frames drew, as a JPEG data URL.
     A colour error on the first try (a CSS Color 4 value html2canvas cannot read, e.g. from a style
     this page loads from somewhere we could not scan) is tried once more with the colour fix forced. */
  function selfShot(whole) {
    return shotSelf(whole).catch(function (e) {
      if (!/unsupported color|color function|Attempting to parse/i.test(String((e && e.message) || e))) throw e;
      console.warn('[HELP] a modern CSS colour stopped the first try; doing it again with the colours made plain');
      return shotSelf(whole, true);
    });
  }
  function capture(whole) {
    var fr = TOP ? frames() : [];
    return Promise.all([selfShot(whole)].concat(fr.map(function (it) { return askFrame(it, whole); })))
      .then(function (all) {
        var cv = all[0], ctx = cv.getContext('2d'), de = document.documentElement;
        /* the picture's own scale, and where its top-left corner is: the VIEWPORT corner normally,
           the DOCUMENT corner for "Whole page" — so a frame's rect (always viewport coordinates)
           needs the scroll added in that case. */
        var wide = (whole ? (de.scrollWidth || de.clientWidth) : de.clientWidth) || window.innerWidth || cv.width;
        var sx = cv.width / (wide || 1);
        var ox = whole ? (window.scrollX || 0) : 0, oy = whole ? (window.scrollY || 0) : 0;
        return all.slice(1).reduce(function (p, data, i) {
          if (!data) return p;
          return p.then(function () {
            return loadImg(data).then(function (img) {
              if (!img) return;
              var r = fr[i].r;
              try {
                ctx.drawImage(img, Math.round((r.left + ox) * sx), Math.round((r.top + oy) * sx),
                  Math.round(r.width * sx), Math.round(r.height * sx));
              } catch (e) {}
            });
          });
        }, Promise.resolve()).then(function () { return shrink(cv); });
      });
  }
  function shrink(cv) {
    var MAX = 1600, w = cv.width, h = cv.height, out = cv;
    if (w > MAX) {
      var s = MAX / w, c2 = document.createElement('canvas');
      c2.width = Math.round(w * s); c2.height = Math.round(h * s);
      c2.getContext('2d').drawImage(cv, 0, 0, c2.width, c2.height);
      out = c2;
    }
    try { return out.toDataURL('image/jpeg', 0.82); } catch (e) { return null; }
  }

  /* inside a frame: answer the page around it and do nothing else */
  addEventListener('message', function (e) {
    if (TOP || !e.data || e.data.sarvShot !== 'take') return;
    var id = e.data.id, src = e.source || window.parent;
    capture(!!e.data.whole).then(function (d) { try { src.postMessage({ sarvShot: 'img', id: id, data: d }, '*'); } catch (x) {} },
      function () { try { src.postMessage({ sarvShot: 'img', id: id, data: null }, '*'); } catch (x) {} });
  });
  if (!TOP) return;

  /* ══ 2 · THE SERVER ════════════════════════════════════════════════════════════════════════ */
  function rpc(fn, body) {
    var tok = ls('sarv_sso_token');
    if (!tok) return Promise.reject(new Error('NO_SESSION'));
    body = body || {}; body.p_token = tok;
    return fetch('https://' + HOST + '/rest/v1/rpc/' + fn, {
      method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + ANON, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json().catch(function () { return null; }); })
      .then(function (d) {
        if (d && d.success) return d;
        var err = (d && (d.error || d.message)) || 'FAILED';
        if (/function|does not exist|schema cache/i.test(String(err))) err = 'NOT_SET_UP';
        throw new Error(err);
      });
  }
  var WHY = {
    NOT_SET_UP: 'The Help Desk is not set up on the server yet: run sql/HELP_DESK_MIGRATION.sql.',
    NO_SESSION: 'You are not logged in any more. Open the Apps page and log in again.',
    REMARKS_SHORT: 'Write a little more about the problem (at least 5 letters).',
    BAD_SHOT: 'The screenshot could not be saved. Send it without the picture, or try again.',
    USER_INACTIVE: 'This login is switched off. Ask the Admin.'
  };
  var say = function (e) { var k = String((e && e.message) || e || ''); return WHY[k] || k || 'Could not send'; };

  /* ══ 3 · WHAT SCREEN IS THIS ═══════════════════════════════════════════════════════════════ */
  function appKey() {
    try { if (window.sarvAppSwitch && window.sarvAppSwitch.entry) { var en = window.sarvAppSwitch.entry(); if (en && en[0]) return en[0]; } } catch (e) {}
    return '';
  }
  function screenName() {
    // the ERP tells its open screen in the address (#/module/leaf); every other app has its own title
    var t = (document.title || '').trim();
    var h = (location.hash || '').replace(/^#\/?/, '').replace(/[-/]+/g, ' ').trim();
    if (h && h.length < 60) t = t ? t + ' · ' + h : h;
    return t.slice(0, 180);
  }
  function info() {
    var de = document.documentElement;
    var o = { appKey: appKey(), page: PAGE, href: (location.pathname + location.hash).slice(0, 300),
      screen: screen.width + 'x' + screen.height, view: (de.clientWidth || 0) + 'x' + (de.clientHeight || 0),
      dpr: window.devicePixelRatio || 1, lang: navigator.language || '', online: navigator.onLine !== false,
      ua: (navigator.userAgent || '').slice(0, 220), apk: !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()),
      at: new Date().toISOString() };
    try { o.tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) {}
    return o;
  }

  /* ══ 4 · THE BUTTON ════════════════════════════════════════════════════════════════════════ */
  var KEY = 'sarv_helpbtn_pos_v1', CNT = 'sarv_help_cnt_v1', SIZE = 38, EDGE = 8;
  var btn, bdg, pos = { side: 'r', y: 0.78 };
  try { var p = JSON.parse(ls(KEY) || 'null'); if (p && (p.side === 'l' || p.side === 'r') && p.y >= 0 && p.y <= 1) pos = p; } catch (e) {}

  function place() {
    if (!btn) return;
    var w = document.documentElement.clientWidth || innerWidth, h = innerHeight;
    btn.style.top = Math.round(Math.min(Math.max(pos.y * h, 6), Math.max(6, h - SIZE - 6))) + 'px';
    btn.style.left = (pos.side === 'l' ? EDGE : Math.max(EDGE, w - SIZE - EDGE)) + 'px';
  }
  function paintBadge() {
    if (!bdg) return;
    var n = 0;
    try { var c = JSON.parse(ls(CNT) || 'null'); if (c && c.at > Date.now() - 86400000) n = (c.mineReply || 0) + (c.adminTodo || 0); } catch (e) {}
    bdg.textContent = n > 9 ? '9+' : String(n || '');
    bdg.hidden = !n;
  }
  function saveCounts(d) {
    try { localStorage.setItem(CNT, JSON.stringify({ at: Date.now(), mineReply: d.mineReply || 0, adminTodo: d.adminTodo || 0, mineOpen: d.mineOpen || 0, admin: !!d.admin })); } catch (e) {}
    paintBadge();
  }

  function css() {
    var z = PAGE === 'launcher.html' ? 8985 : 2147481500;   // under the launcher's Lock screen, over everything else
    var s = document.createElement('style');
    s.textContent =
      '#sarvHelpBtn{position:fixed;z-index:' + z + ';width:' + SIZE + 'px;height:' + SIZE + 'px;min-width:0;min-height:0;margin:0;padding:0;border-radius:50%;' +
      'border:1px solid rgba(255,255,255,.35);background:rgba(28,28,30,.72);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;' +
      'box-shadow:0 2px 10px rgba(0,0,0,.28);opacity:.5;transition:opacity .25s ease;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}' +
      '#sarvHelpBtn:hover,#sarvHelpBtn:focus-visible,#sarvHelpBtn:active{opacity:1}' +
      '#sarvHelpBtn:focus-visible{outline:3px solid #0a84ff;outline-offset:2px}' +
      '#sarvHelpBtn svg{width:19px;height:19px;display:block;pointer-events:none}' +
      '#sarvHelpBtn .hb-b{position:absolute;top:-3px;right:-3px;min-width:16px;height:16px;border-radius:8px;background:#ff3b30;color:#fff;' +
      'font:700 10px/16px -apple-system,Segoe UI,Roboto,sans-serif;text-align:center;padding:0 3px;pointer-events:none}' +
      '#sarvHelpBtn .hb-b[hidden]{display:none}' +
      '#sarvHelpOv{position:fixed;inset:0;z-index:' + (z + 2) + ';background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;' +
      '-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);opacity:0;transition:opacity .22s ease}' +
      '#sarvHelpOv.on{opacity:1}' +
      '#sarvHelpCard{width:100%;max-width:560px;max-height:94dvh;overflow:auto;-webkit-overflow-scrolling:touch;background:#fff;color:#111;border-radius:16px 16px 0 0;' +
      'box-shadow:0 -8px 40px rgba(0,0,0,.4);transform:translateY(14px);transition:transform .22s ease;' +
      'font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding-bottom:calc(14px + env(safe-area-inset-bottom,0px))}' +
      '#sarvHelpOv.on #sarvHelpCard{transform:none}' +
      '@media (min-width:700px){#sarvHelpOv{align-items:center}#sarvHelpCard{border-radius:16px;max-height:88dvh}}' +
      '@media (prefers-color-scheme:dark){#sarvHelpCard{background:#1c1c1e;color:#fff}}' +
      '#sarvHelpCard .hh{display:flex;align-items:center;gap:10px;padding:14px 16px 8px;font-weight:700;font-size:17px}' +
      '#sarvHelpCard .hh .x{margin-left:auto;font-size:15px;font-weight:600;color:#0a84ff;background:none;border:0;cursor:pointer;padding:6px 8px}' +
      '#sarvHelpCard .hs{padding:0 16px 10px;font-size:12.5px;opacity:.65;word-break:break-word}' +
      '#sarvHelpCard .hp{margin:0 16px;border-radius:12px;overflow:hidden;background:rgba(120,120,128,.14);min-height:120px;display:flex;align-items:center;justify-content:center;position:relative}' +
      '#sarvHelpCard .hp img{display:block;width:100%;height:auto;max-height:42dvh;object-fit:contain;cursor:zoom-in;background:#000}' +
      '#sarvHelpCard .hp .ld{font-size:13px;opacity:.7;padding:28px 10px;text-align:center}' +
      '#sarvHelpCard .hr{display:flex;flex-wrap:wrap;gap:8px;padding:10px 16px 0}' +
      '#sarvHelpCard .hr button{font:600 13px/1 inherit;padding:8px 12px;border-radius:999px;border:0;background:rgba(120,120,128,.16);color:inherit;cursor:pointer}' +
      '#sarvHelpCard .hr button.on{background:rgba(10,132,255,.16);color:#0a84ff}' +
      '#sarvHelpCard textarea{width:calc(100% - 32px);margin:12px 16px 0;min-height:88px;max-height:34dvh;border-radius:12px;border:1px solid rgba(120,120,128,.35);' +
      'background:rgba(120,120,128,.09);color:inherit;padding:11px 12px;font:15px/1.4 inherit;resize:vertical;outline:0;box-sizing:border-box}' +
      '#sarvHelpCard textarea:focus{border-color:#0a84ff}' +
      '#sarvHelpCard .he{margin:10px 16px 0;padding:9px 12px;border-radius:10px;background:rgba(255,59,48,.12);color:#ff3b30;font-size:13px;font-weight:600;display:none}' +
      '#sarvHelpCard .he.on{display:block}' +
      '#sarvHelpCard .hok{margin:10px 16px 0;padding:9px 12px;border-radius:10px;background:rgba(52,199,89,.14);color:#1f8f3d;font-size:13.5px;font-weight:600;display:none}' +
      '#sarvHelpCard .hok.on{display:block}' +
      '#sarvHelpCard .hb{display:flex;gap:10px;padding:14px 16px 4px}' +
      '#sarvHelpCard .hb button{flex:1;height:46px;border-radius:13px;border:0;font:600 16px/1 inherit;cursor:pointer}' +
      '#sarvHelpCard .hb .go{background:#0a84ff;color:#fff}#sarvHelpCard .hb .go:disabled{opacity:.5}' +
      '#sarvHelpCard .hb .alt{background:rgba(120,120,128,.16);color:inherit;flex:0 0 auto;padding:0 14px}' +
      '#sarvHelpBig{position:fixed;inset:0;z-index:' + (z + 3) + ';background:rgba(0,0,0,.92);display:flex;align-items:center;justify-content:center;cursor:zoom-out}' +
      '#sarvHelpBig img{max-width:100%;max-height:100%;object-fit:contain}' +
      '@media print{#sarvHelpBtn,#sarvHelpOv,#sarvHelpBig{display:none !important}}';
    document.head.appendChild(s);
  }

  function build() {
    css();
    btn = document.createElement('button');
    btn.type = 'button'; btn.id = 'sarvHelpBtn';
    btn.title = 'Report an issue / ask for a change on this screen (a screenshot is taken)';
    btn.setAttribute('aria-label', 'Report an issue on this screen');
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="12" cy="12" r="3.1"/><path d="M19.4 15a1.6 1.6 0 0 0 .33 1.8l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.6 1.6 0 0 0-1.8-.33 1.6 1.6 0 0 0-1 1.47V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 9 19.4a1.6 1.6 0 0 0-1.8.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.6 1.6 0 0 0 .33-1.8 1.6 1.6 0 0 0-1.47-1H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 4.6 9a1.6 1.6 0 0 0-.33-1.8l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.6 1.6 0 0 0 9 4.6h.08A1.6 1.6 0 0 0 10 3.1V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.47 1.6 1.6 0 0 0 1.8-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.6 1.6 0 0 0-.33 1.8V9a1.6 1.6 0 0 0 1.47 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/></svg>' +
      '<span class="hb-b" hidden></span>';
    bdg = btn.querySelector('.hb-b');
    btn.setAttribute('data-html2canvas-ignore', 'true');
    btn.setAttribute('data-no-back-close', '');
    btn.setAttribute('data-no-caps', '');
    btn.setAttribute('data-no-sync', '');
    document.body.appendChild(btn);
    paintBadge();

    var drag = null, moved = false;
    btn.addEventListener('mousedown', function (e) { e.preventDefault(); });
    btn.addEventListener('pointerdown', function (e) {
      var b = btn.getBoundingClientRect();
      drag = { x: e.clientX, y: e.clientY, left: b.left, top: b.top, id: e.pointerId };
      moved = false;
      try { btn.setPointerCapture(e.pointerId); } catch (er) {}
    });
    btn.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 8) return;
      moved = true;
      btn.style.left = (drag.left + dx) + 'px'; btn.style.top = (drag.top + dy) + 'px';
    });
    function drop() {
      if (!drag) return;
      drag = null;
      if (!moved) return;
      var b = btn.getBoundingClientRect(), w = document.documentElement.clientWidth || innerWidth;
      pos = { side: b.left + SIZE / 2 < w / 2 ? 'l' : 'r', y: Math.min(1, Math.max(0, b.top / innerHeight)) };
      try { localStorage.setItem(KEY, JSON.stringify(pos)); } catch (e) {}
      place();
    }
    btn.addEventListener('pointerup', drop);
    btn.addEventListener('pointercancel', drop);
    btn.addEventListener('click', function (e) { e.stopPropagation(); if (moved) { moved = false; return; } open(); });
    addEventListener('resize', place);
    place();
  }

  /* ══ 5 · THE SHEET ═════════════════════════════════════════════════════════════════════════ */
  var ov, card, shot = null, whole = false, busy = false, sent = null;
  function close() {
    if (!ov) return;
    ov.classList.remove('on');
    var o = ov; ov = null; card = null;
    setTimeout(function () { try { o.remove(); } catch (e) {} }, 240);
    if (btn) btn.style.display = '';
  }
  function big(src) {
    var d = document.createElement('div');
    d.id = 'sarvHelpBig'; d.setAttribute('data-html2canvas-ignore', 'true');
    d.innerHTML = '<img alt="Screenshot">';
    d.querySelector('img').src = src;
    d.addEventListener('click', function () { d.remove(); });
    document.body.appendChild(d);
  }
  function el(sel) { return card ? card.querySelector(sel) : null; }
  function paintShot() {
    var box = el('.hp');
    if (!box) return;
    if (shot === 'busy') { box.innerHTML = '<div class="ld">Taking the screenshot…</div>'; return; }
    if (!shot) { box.innerHTML = '<div class="ld">No screenshot. The remarks alone are sent.</div>'; return; }
    box.innerHTML = '<img alt="Screenshot of this screen">';
    var im = box.querySelector('img');
    im.src = shot;
    im.addEventListener('click', function () { big(shot); });
  }
  function take() {
    shot = 'busy'; paintShot();
    if (btn) btn.style.display = 'none';                       // never in the picture
    var hide = ov; if (hide) hide.style.visibility = 'hidden';
    return capture(whole).then(function (d) {
      if (hide) hide.style.visibility = '';
      if (btn) btn.style.display = '';
      shot = d || null; paintShot();
      if (!d) err('The screenshot could not be made on this screen. You can still send the remarks.');
    }, function (e) {
      if (hide) hide.style.visibility = '';
      if (btn) btn.style.display = '';
      shot = null; paintShot();
      err(String((e && e.message) || e) + ' — you can still send the remarks.');
    });
  }
  function err(m) { var e = el('.he'); if (!e) return; e.textContent = m || ''; e.classList.toggle('on', !!m); }
  function okMsg(m) { var e = el('.hok'); if (!e) return; e.innerHTML = m || ''; e.classList.toggle('on', !!m); }

  function open() {
    if (ov) return;
    if (!ls('sarv_sso_token')) { alert('Log in first (Apps page), then report the issue.'); return; }
    sent = null;
    ov = document.createElement('div');
    ov.id = 'sarvHelpOv';
    ov.setAttribute('data-html2canvas-ignore', 'true');
    ov.setAttribute('data-no-caps', '');
    ov.innerHTML =
      '<div id="sarvHelpCard" role="dialog" aria-modal="true" aria-label="Report an issue">' +
        '<div class="hh">Report an issue<button type="button" class="x">Close</button></div>' +
        '<div class="hs"></div>' +
        '<div class="hp"></div>' +
        '<div class="hr">' +
          '<button type="button" data-a="re">Take again</button>' +
          '<button type="button" data-a="whole">Whole page</button>' +
          '<button type="button" data-a="none">No screenshot</button>' +
        '</div>' +
        '<textarea placeholder="What is the problem, or what should be changed on this screen?" maxlength="4000"></textarea>' +
        '<div class="he"></div><div class="hok"></div>' +
        '<div class="hb"><button type="button" class="go">Send to the Admin</button>' +
        '<button type="button" class="alt">My queries</button></div>' +
      '</div>';
    document.body.appendChild(ov);
    card = ov.querySelector('#sarvHelpCard');
    el('.hs').textContent = screenName() || PAGE;
    (window.requestAnimationFrame || function (f) { setTimeout(f, 16); })(function () { if (ov) ov.classList.add('on'); });
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    el('.x').addEventListener('click', close);
    el('.alt').addEventListener('click', function () { location.href = APP_URL; });
    el('.go').addEventListener('click', send);
    el('[data-a="re"]').addEventListener('click', function () { err(''); take(); });
    el('[data-a="whole"]').addEventListener('click', function (e) {
      whole = !whole; e.target.classList.toggle('on', whole); err(''); take();
    });
    el('[data-a="none"]').addEventListener('click', function () { shot = null; err(''); paintShot(); });
    document.addEventListener('keydown', onEsc, true);
    take();
    setTimeout(function () { try { el('textarea').focus(); } catch (e) {} }, 320);
    rpc('help_counts').then(saveCounts, function () {});
  }
  function onEsc(e) {
    if (!ov) { document.removeEventListener('keydown', onEsc, true); return; }
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
  }

  function send() {
    if (busy || !card) return;
    var ta = el('textarea'), txt = (ta && ta.value || '').trim();
    if (txt.length < 5) { err('Write a little more about the problem (at least 5 letters).'); if (ta) ta.focus(); return; }
    if (shot === 'busy') { err('The screenshot is still being made, one moment…'); return; }
    busy = true; err(''); okMsg('');
    var go = el('.go'); if (go) { go.disabled = true; go.textContent = 'Sending…'; }
    var pic = shot;
    Promise.resolve(pic && window.sarvPhotoUpload ? window.sarvPhotoUpload(pic, FOLDER).catch(function () { return null; }) : null)
      .then(function (link) {
        var inf = info();
        if (pic && !link) inf.shotInline = true;              // the upload failed: the server's mover takes it later
        return rpc('help_create', { p_remarks: txt, p_page: inf.href, p_title: screenName(), p_shot: link || pic || null, p_info: inf });
      })
      .then(function (d) {
        sent = d.no;
        if (ta) ta.value = '';
        shot = null; paintShot();
        okMsg('Sent as <b>' + esc(d.no) + '</b>. The Admin will answer it; you will see the reply in the Help Desk and can close it with a rating.');
        var b = el('.hb');
        if (b) {
          b.innerHTML = '<button type="button" class="go">Open Help Desk</button><button type="button" class="alt">Close</button>';
          b.querySelector('.go').addEventListener('click', function () { location.href = APP_URL + '#q=' + encodeURIComponent(d.no); });
          b.querySelector('.alt').addEventListener('click', close);
        }
        rpc('help_counts').then(saveCounts, function () {});
      })
      .catch(function (e) {
        err(say(e));
        if (go) { go.disabled = false; go.textContent = 'Send to the Admin'; }
      })
      .then(function () { busy = false; });
  }

  /* ══ 6 · SHOW IT (or not) ══════════════════════════════════════════════════════════════════ */
  window.SarvHelp = { open: open, capture: capture, app: APP_URL,
    counts: function () { return rpc('help_counts').then(function (d) { saveCounts(d); return d; }); } };
  if (ls('sarv_help') === '0') return;                 // switched off on this device
  if (PAGE === APP || PAGE === 'data-recovery.html') return;
  try { if (window.sarvAppSwitch && window.sarvAppSwitch.isOff && window.sarvAppSwitch.isOff('APP_HELP_DESK')) return; } catch (e) {}

  function start() {
    if (document.getElementById('sarvHelpBtn')) return;
    if (!ls('sarv_sso_token')) { setTimeout(start, 4000); return; }   // the launcher's login screen: show it once logged in
    build();
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
