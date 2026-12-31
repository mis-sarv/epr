/* MATERIAL ISSUE · QR CODE STUDIO (2026-12-30)
   ─────────────────────────────────────────────────────────────────────────────────────────────
   Two buttons: PRINT QR CODE and QR CODE STUDIO (both for the Admin / Store Incharge only).

   PRINT QR CODE walks the Item Master the way the store thinks: Category cards → the Item
   Description cards of that category → the items themselves. Every item has its own Print QR, and
   the ticks at the top print many at once. The PDF is a THERMAL STICKER ROLL: one label per page,
   the page IS the label (50 x 25 mm by default), so a label printer prints it as it is.

   QR CODE STUDIO is the sticker designer, the same idea as barcode.html's label designer: the
   sticker is DATA, not code. A layout is {w, h, els[]} of plain elements (text / qr / barcode /
   line / box / picture) with {field} tokens, so a new sticker never needs a code change. The
   Admin saves it for everybody with the Admin PIN (app_settings 'material_issue_cfg'.label).

   THE SAME LAYOUT DRAWS BOTH WAYS: the preview on the phone is barcode-labels.js (SarvLabels, true
   millimetres), and the PDF is drawn with jsPDF's own primitives (a vector QR through
   SarvQR.drawPdf, so the sticker stays crisp and the file stays small). Keep drawPdfLabel in step
   with SarvLabels when a new element type is added here.

   What a scanned item QR says: SarvQR.encode({t:'ITM', i:<item id>, c:<item code>, n:<name>}).
   material-issue.js reads it back (itemOfScan): the id first, then the code, then the name.
   ───────────────────────────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  var S = null;                         // window.SarvMI, set when the app is ready
  /* the app's own helpers; every entry point of this file asks for them first, so the Studio works
     whichever part of it is used first (and a test can drive it without opening a screen) */
  function need() { if (!S) S = window.SarvMI; return !!S; }
  var PAD = 0.6;                        // mm of air inside a text box when it is drawn in the PDF

  /* the sticker that ships with the app (a 50 x 25 mm thermal label) */
  function defLabel() {
    return { id: 'mi-item', name: 'Item QR · 50 x 25 mm', w: 50, h: 25, els: [
      { id: 'qr', type: 'qr', x: 1.6, y: 1.6, w: 19.5, h: 19.5, value: '{qr}' },
      { id: 'nm', type: 'text', x: 22.6, y: 1.6, w: 25.8, h: 9.2, text: '**{name}**', size: 7, weight: 800, lines: 3, lh: 1.15 },
      { id: 'cd', type: 'text', x: 22.6, y: 11.1, w: 25.8, h: 3.4, text: '{code}', size: 6.5, weight: 700, mono: true, wrap: false },
      { id: 'um', type: 'text', x: 22.6, y: 14.6, w: 25.8, h: 3.4, text: '[[UOM: {uom}]]', size: 6.5, weight: 700, wrap: false },
      { id: 'ct', type: 'text', x: 22.6, y: 18, w: 25.8, h: 3.2, text: '[[{category}]]', size: 5.8, weight: 600, upper: true, wrap: false },
      { id: 'ln', type: 'line', x: 1.6, y: 21.6, w: 46.8, h: 0.25, color: 'gray' },
      { id: 'ft', type: 'text', x: 1.6, y: 22.1, w: 46.8, h: 2.6, text: '{company} · {store}', size: 5.5, weight: 700, align: 'center', valign: 'middle', wrap: false }
    ] };
  }
  /* every {field} the sticker may use (a new field = one line here + one line in valsOf) */
  var FIELDS = [
    ['name', 'Item Name'], ['code', 'Item Code'], ['desc', 'Description'], ['category', 'Category'],
    ['make', 'Make'], ['size', 'Item Size'], ['material', 'Material'], ['uom', 'UOM'],
    ['store', 'Store'], ['unit', 'Unit'], ['company', 'Company'], ['today', 'Today'], ['qr', 'QR data (the item code)']
  ];
  var EL_TYPES = [
    { t: 'text', n: 'Text' }, { t: 'qr', n: 'QR code' }, { t: 'barcode', n: 'Barcode' },
    { t: 'line', n: 'Line' }, { t: 'box', n: 'Box' }, { t: 'image', n: 'Picture' }
  ];

  /* ── the layout, read and written as data ────────────────────────── */
  function clamp(v, d, a, b) { var n = Number(v); if (v === '' || v == null || !isFinite(n)) n = d; return Math.min(b, Math.max(a, Math.round(n * 100) / 100)); }
  function normLabel(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.els) || !raw.els.length) return defLabel();
    var seen = {}, els = [];
    raw.els.forEach(function (e) {
      if (!e || typeof e !== 'object' || EL_TYPES.map(function (x) { return x.t; }).indexOf(e.type) < 0) return;
      var c = Object.assign({}, e);
      c.id = (typeof c.id === 'string' && c.id && !seen[c.id]) ? c.id : ('e' + Math.random().toString(36).slice(2, 7));
      seen[c.id] = 1;
      c.x = clamp(c.x, 0, -20, 300); c.y = clamp(c.y, 0, -20, 300); c.w = clamp(c.w, 10, 0.2, 300); c.h = clamp(c.h, 4, 0.2, 300);
      if (c.text !== undefined) c.text = String(c.text).slice(0, 300);
      if (c.value !== undefined) c.value = String(c.value).slice(0, 300);
      els.push(c);
    });
    if (!els.length) return defLabel();
    return { id: String(raw.id || 'mi-item'), name: String(raw.name || 'Item QR').slice(0, 60),
      w: clamp(raw.w, 50, 10, 200), h: clamp(raw.h, 25, 10, 300), els: els };   // the same range as the editor's own boxes and SarvLabels.normalize
  }
  function label() { return need() ? normLabel(S.MI.cfg && S.MI.cfg.label) : defLabel(); }

  /* ── what a sticker is filled with ───────────────────────────────── */
  function qrOf(it) {
    try { return window.SarvQR ? SarvQR.encode({ t: 'ITM', i: it.id, c: it.item_code || '', n: it.name }) : String(it.item_code || it.name); }
    catch (e) { return String(it.item_code || it.name); }
  }
  function valsOf(it) {
    need();
    var d = new Date(), two = function (n) { return (n < 10 ? '0' : '') + n; };
    return { name: it.name || '', code: it.item_code || '', desc: it.description || '', category: it.category || '',
      make: it.make || '', size: it.item_size || '', material: it.material_type || '', uom: it.uom || '',
      store: S ? S.lab(S.MI.store) : '', unit: S && S.MI.store === 'STORE 1' ? 'UNIT-1' : 'UNIT-2',
      company: 'SARV INDIA HOME FURNISHING', today: two(d.getDate()) + '/' + two(d.getMonth() + 1) + '/' + d.getFullYear(),
      qr: qrOf(it) };
  }
  var SAMPLE = { id: 'sample', name: 'BEARING 6204 ZZ SKF', item_code: 'BEARING-6204', description: 'DEEP GROOVE BALL BEARING',
    category: 'SPARE PARTS', make: 'SKF', item_size: '20 MM', material_type: 'STEEL', uom: 'PCS' };

  /* ── the preview (barcode-labels.js, true millimetres) ───────────── */
  function previewInto(box, lay, it) {
    need();
    box.innerHTML = '';
    if (!window.SarvLabels) { box.textContent = 'barcode-labels.js is not on the server.'; return null; }
    var root = SarvLabels.mount(lay, valsOf(it || SAMPLE), { logo: 'logo.png' }, box);
    var fitScale = function () {
      var avail = box.clientWidth - 16;
      var mmPx = 96 / 25.4, wPx = lay.w * mmPx;
      var k = Math.min(2.4, Math.max(0.5, avail / wPx));
      root.style.transform = 'scale(' + k + ')';
      root.style.transformOrigin = 'top left';
      box.style.height = (lay.h * mmPx * k + 16) + 'px';
      root.style.margin = '8px';
    };
    fitScale();
    setTimeout(fitScale, 60);
    return root;
  }

  /* ── the PDF: one label per page, drawn with jsPDF's own primitives ── */
  var LOGO = null;
  async function logoData() {
    if (LOGO !== null) return LOGO;
    LOGO = '';
    try {
      var r = await fetch('logo.png');
      if (r.ok) {
        var b = await r.blob();
        LOGO = await new Promise(function (res) { var f = new FileReader(); f.onload = function () { res(String(f.result)); }; f.onerror = function () { res(''); }; f.readAsDataURL(b); });
      }
    } catch (e) { LOGO = ''; }
    return LOGO;
  }
  function textOf(tpl, vals) {
    try { return window.SarvLabels ? SarvLabels.fill(tpl, vals).text : String(tpl || ''); }
    catch (e) { return String(tpl || ''); }
  }
  function drawPdfLabel(doc, lay, vals, logo) {
    (lay.els || []).forEach(function (el) {
      var x = el.x, y = el.y, w = el.w, h = el.h;
      if (el.type === 'box') {
        var s = el.stroke === undefined ? 0.3 : Number(el.stroke);
        if (el.fill === 'black' || el.fill === 'light') {
          doc.setFillColor(el.fill === 'black' ? 0 : 241, el.fill === 'black' ? 0 : 245, el.fill === 'black' ? 0 : 249);
          doc.rect(x, y, w, h, 'F');
        }
        if (s > 0) { doc.setDrawColor(0); doc.setLineWidth(s); doc.rect(x, y, w, h, 'S'); }
        return;
      }
      if (el.type === 'line') {
        var g = el.color === 'gray' ? 153 : 0;
        doc.setFillColor(g, g, g); doc.rect(x, y, w, Math.max(0.12, h), 'F');
        return;
      }
      if (el.type === 'qr') {
        var qv = textOf(el.value, vals).trim(); if (!qv) return;
        try { SarvQR.drawPdf(doc, qv, x, y, Math.min(w, h)); } catch (e) {}
        return;
      }
      if (el.type === 'barcode') {
        var bv = textOf(el.value, vals).trim(); if (!bv) return;
        try { SarvQR.drawBarcodePdf(doc, bv, x, y, w, h); } catch (e) {}
        return;
      }
      if (el.type === 'image') {
        var src = el.src === 'logo' ? logo : String(el.src || '');
        if (!/^data:image\/(png|jpe?g|webp);base64,/.test(src)) return;
        try { doc.addImage(src, /jpe?g/.test(src) ? 'JPEG' : 'PNG', x, y, w, h, undefined, 'FAST'); } catch (e) {}
        return;
      }
      if (el.type !== 'text') return;
      var txt = textOf(el.text, vals);
      if (!String(txt).trim()) return;
      if (el.upper) txt = String(txt).toUpperCase();
      var bold = Number(el.weight || 400) >= 600;
      doc.setFont(el.mono ? 'courier' : 'helvetica', bold ? 'bold' : 'normal');
      if (el.invert) { doc.setFillColor(0, 0, 0); doc.rect(x, y, w, h, 'F'); doc.setTextColor(255, 255, 255); }
      else doc.setTextColor(0, 0, 0);
      var pt = Number(el.size) || 9, lh = Number(el.lh) || 1.25, wrap = el.wrap !== false;
      var innerW = Math.max(1, w - PAD * 2), lines, mm = function (p) { return p * 0.3527778; };
      // the same idea as SarvLabels.fit: make it smaller until it fits, down to 4 pt
      for (;;) {
        doc.setFontSize(pt);
        lines = wrap ? doc.splitTextToSize(String(txt), innerW) : [String(txt)];
        if (wrap && Number(el.lines) > 0 && lines.length > Number(el.lines)) lines = lines.slice(0, Number(el.lines));
        var wide = lines.some(function (l) { return doc.getTextWidth(l) > innerW + 0.05; });
        var tall = lines.length * mm(pt) * lh > h - 0.1;
        if ((!wide && !tall) || pt <= 4) break;
        pt = Math.round((pt - 0.25) * 100) / 100;
      }
      var lineH = mm(pt) * lh;
      var total = lines.length * lineH;
      var ty = y + (el.valign === 'middle' ? (h - total) / 2 : el.valign === 'bottom' ? (h - total) : 0) + mm(pt) * 0.82;
      lines.forEach(function (l, i) {
        var tx = x + PAD, al = el.align || 'left';
        if (al === 'center') tx = x + w / 2; else if (al === 'right') tx = x + w - PAD;
        doc.text(String(l), tx, ty + i * lineH, { align: al === 'center' ? 'center' : al === 'right' ? 'right' : 'left', baseline: 'alphabetic' });
      });
      doc.setTextColor(0, 0, 0);
    });
  }
  async function makePdf(items, lay, fileName) {
    if (!items.length || !need()) return;
    lay = lay || label();
    var J = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
    if (!J) { S.toast('The PDF library did not load. Check the internet and try again.', 'error'); return; }
    try { if (window.SarvQR && SarvQR.ready) await SarvQR.ready(); } catch (e) {}
    var needBar = (lay.els || []).some(function (e) { return e.type === 'barcode'; });
    if (needBar) { try { await SarvQR.barReady(); } catch (e) {} }
    var logo = (lay.els || []).some(function (e) { return e.type === 'image' && e.src === 'logo'; }) ? await logoData() : '';
    var fmt = [lay.w, lay.h];
    var doc = new J({ unit: 'mm', format: fmt, orientation: lay.w >= lay.h ? 'landscape' : 'portrait', compress: true });
    items.forEach(function (it, i) {
      if (i) doc.addPage(fmt, lay.w >= lay.h ? 'landscape' : 'portrait');
      drawPdfLabel(doc, lay, valsOf(it), logo);
    });
    var name = fileName || (items.length === 1
      ? ('QR-' + String(items[0].item_code || items[0].name).replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 40) + '.pdf')
      : ('QR-' + items.length + '-items-' + S.lab(S.MI.store).replace(/\s+/g, '') + '.pdf'));
    doc.save(name);                      // offline-sync.js opens it in the in-app PDF viewer
    S.toast(items.length + ' QR label' + (items.length > 1 ? 's' : '') + ' made.');
  }

  /* ── the QR section (its own full-screen panels) ─────────────────── */
  var Q = { stack: [], cat: '', desc: '', sel: {}, lay: null, pick: null, hist: [] };
  function wrapEl() {
    var w = document.getElementById('qrWrap');
    if (w) return w;
    w = document.createElement('div');
    w.id = 'qrWrap';
    w.className = 'qrwrap';
    document.body.appendChild(w);
    return w;
  }
  function closeQr() {
    var w = document.getElementById('qrWrap');
    if (w) w.remove();
    Q.stack = []; Q.lay = null;
    document.body.classList.remove('qr-on');
  }
  function push(fn) { Q.stack.push(fn); draw(); }
  function pop() { Q.stack.pop(); if (!Q.stack.length) return closeQr(); draw(); }
  function draw() {
    var w = wrapEl(), fn = Q.stack[Q.stack.length - 1];
    if (!fn) return closeQr();
    document.body.classList.add('qr-on');
    w.innerHTML = '<div class="qrin">' + fn.html() + '</div>';
    [].forEach.call(w.querySelectorAll('[data-q]'), function (b) {
      b.addEventListener('click', function () { fn.act(b.getAttribute('data-q'), b); });
    });
    [].forEach.call(w.querySelectorAll('[data-qback]'), function (b) { b.addEventListener('click', pop); });
    if (fn.after) fn.after(w);
    w.scrollTop = 0;
  }
  function nav(title, right) {
    return '<div class="nav"><div class="nav-top"><button type="button" class="nbtn" data-qback>‹ Back</button>'
      + '<div class="t">' + S.esc(title) + '</div>'
      + (right ? '<button type="button" class="nbtn r" data-q="' + S.esc(right.k) + '">' + S.esc(right.n) + '</button>' : '<span style="min-width:46px"></span>')
      + '</div></div>';
  }

  /* 1 · the two buttons */
  function open() {
    if (!(S = window.SarvMI)) return;
    if (!(S.MI.admin || S.MI.incharge)) { S.toast('Only the Admin or a Store Incharge can open the QR code Studio.', 'warn'); return; }
    Q.stack = [];
    S.loadItems().then(function () { if (Q.stack.length) draw(); }, function () {});
    push({
      html: function () {
        return nav('QR code Studio')
          + '<div class="large"><h1>QR code Studio</h1><p>' + S.esc(S.lab(S.MI.store)) + ' · item QR codes for the Scan Issue workflow</p></div>'
          + '<div class="big-btns">'
          + '<button type="button" class="bb" data-q="print"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 8V4h10v4"/><rect x="4" y="8" width="16" height="8" rx="2"/><path d="M7 16h10v4H7z"/></svg></span>'
          + '<span><b>Print QR code</b><span>Category → Description → Items, then print the sticker(s)</span></span><span class="arw">›</span></button>'
          + '<button type="button" class="bb studio" data-q="studio"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l4-1 9-9-3-3-9 9z"/><path d="M14 6l3 3"/><path d="M16 3l5 5"/></svg></span>'
          + '<span><b>QR code studio</b><span>Design the sticker: size, text, QR, barcode, lines</span></span><span class="arw">›</span></button>'
          + '</div>'
          + '<div class="sec f">The sticker is saved for everybody by the Admin. One label per page, so a thermal label printer prints the PDF as it is.</div>';
      },
      act: function (k) { if (k === 'print') catScreen(); if (k === 'studio') { if (useDesigner()) openDesigner(); else studio(); } }
    });
  }

  /* 2 · Category cards (stock items of the Item Master) */
  function stockItems() { return S.MI.items.filter(function (i) { return i.track_stock !== false; }); }
  function catsOf() {
    var m = {};
    stockItems().forEach(function (i) { var c = S.up(i.category) || '(No Category)'; (m[c] = m[c] || []).push(i); });
    return Object.keys(m).sort().map(function (c) { return { c: c, n: m[c].length }; });
  }
  function catScreen() {
    push({
      html: function () {
        var list = catsOf();
        return nav('Print QR code')
          + '<div class="large"><h1>Choose a category</h1><p>' + (S.MI.items.length ? list.length + ' categories · ' + stockItems().length + ' stock items' : 'Loading the Item Master…') + '</p></div>'
          + '<div class="search" style="margin:0 14px"><span style="opacity:.5">🔍</span><input id="cq" type="search" placeholder="Search a category" autocomplete="off" data-no-caps></div>'
          + '<div class="tiles" id="ctiles">' + tiles(list) + '</div>';
      },
      after: function (w) {
        var q = w.querySelector('#cq');
        q.addEventListener('input', function () {
          var t = S.up(q.value), list = catsOf().filter(function (x) { return !t || x.c.indexOf(t) >= 0; });
          w.querySelector('#ctiles').innerHTML = tiles(list);
          hook(w);
        });
        hook(w);
      },
      act: function () {}
    });
    function tiles(list) {
      return list.map(function (x) {
        return '<button type="button" class="tile" data-cat="' + S.esc(x.c) + '"><b>' + S.esc(x.c) + '</b><span>' + x.n + ' item' + (x.n > 1 ? 's' : '') + '</span></button>';
      }).join('') || '<div class="empty" style="grid-column:1/-1">Nothing matches.</div>';
    }
    function hook(w) {
      [].forEach.call(w.querySelectorAll('[data-cat]'), function (b) {
        b.addEventListener('click', function () { Q.cat = b.getAttribute('data-cat'); descScreen(); });
      });
    }
  }

  /* 3 · the Item Description cards of that category */
  function descsOf(cat) {
    var m = {};
    stockItems().filter(function (i) { return (S.up(i.category) || '(No Category)') === cat; })
      .forEach(function (i) { var d = S.up(i.description) || '(No description)'; (m[d] = m[d] || []).push(i); });
    return Object.keys(m).sort().map(function (d) { return { d: d, n: m[d].length }; });
  }
  function descScreen() {
    push({
      html: function () {
        var list = descsOf(Q.cat), all = stockItems().filter(function (i) { return (S.up(i.category) || '(No Category)') === Q.cat; }).length;
        return nav(Q.cat)
          + '<div class="large"><h1>Item Description</h1><p>' + S.esc(Q.cat) + ' · ' + list.length + ' description' + (list.length === 1 ? '' : 's') + ' · ' + all + ' items</p></div>'
          + '<div class="search" style="margin:0 14px"><span style="opacity:.5">🔍</span><input id="dq" type="search" placeholder="Search a description" autocomplete="off" data-no-caps></div>'
          + '<div class="tiles" id="dtiles">' + tiles(list) + '</div>'
          + '<div class="sec f"><button type="button" class="btn sec2" data-q="all">Every item of ' + S.esc(Q.cat) + '</button></div>';
      },
      after: function (w) {
        var q = w.querySelector('#dq');
        q.addEventListener('input', function () {
          var t = S.up(q.value), list = descsOf(Q.cat).filter(function (x) { return !t || x.d.indexOf(t) >= 0; });
          w.querySelector('#dtiles').innerHTML = tiles(list); hook(w);
        });
        hook(w);
      },
      act: function (k) { if (k === 'all') { Q.desc = ''; itemScreen(); } }
    });
    function tiles(list) {
      return list.map(function (x) {
        return '<button type="button" class="tile" data-d="' + S.esc(x.d) + '"><b>' + S.esc(x.d) + '</b><span>' + x.n + ' item' + (x.n > 1 ? 's' : '') + '</span></button>';
      }).join('') || '<div class="empty" style="grid-column:1/-1">Nothing matches.</div>';
    }
    function hook(w) {
      [].forEach.call(w.querySelectorAll('[data-d]'), function (b) {
        b.addEventListener('click', function () { Q.desc = b.getAttribute('data-d'); itemScreen(); });
      });
    }
  }

  /* 4 · the items themselves: Print QR per item, or tick many */
  function itemsOf() {
    return stockItems().filter(function (i) {
      if ((S.up(i.category) || '(No Category)') !== Q.cat) return false;
      if (Q.desc && (S.up(i.description) || '(No description)') !== Q.desc) return false;
      return true;
    }).sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
  }
  function itemScreen() {
    Q.sel = {};
    push({
      html: function () {
        var list = itemsOf();
        return nav(Q.desc || Q.cat)
          + '<div class="large"><h1>Items</h1><p>' + S.esc(Q.cat) + (Q.desc ? ' · ' + S.esc(Q.desc) : '') + ' · ' + list.length + ' item' + (list.length === 1 ? '' : 's') + '</p></div>'
          + '<div class="search" style="margin:0 14px"><span style="opacity:.5">🔍</span><input id="iq" type="search" placeholder="Search an item" autocomplete="off" data-no-caps></div>'
          + '<div class="grp" id="ilist" style="margin-top:8px">' + rows(list) + '</div>'
          + '<div class="footbar"><div class="in"><div class="cnt" id="selCnt">0 ticked</div>'
          + '<button type="button" class="btn" data-q="multi" disabled>Print QR</button></div></div>';
      },
      after: function (w) {
        var q = w.querySelector('#iq');
        q.addEventListener('input', function () {
          var t = S.up(q.value), list = itemsOf().filter(function (i) {
            if (!t) return true;
            var h = S.up([i.name, i.item_code, i.description, i.make, i.item_size].filter(Boolean).join(' '));
            return t.split(' ').filter(Boolean).every(function (x) { return h.indexOf(x) >= 0; });
          });
          w.querySelector('#ilist').innerHTML = rows(list); hook(w);
        });
        hook(w);
      },
      act: function (k) {
        if (k === 'multi') {
          var pick = itemsOf().filter(function (i) { return Q.sel[i.id]; });
          if (!pick.length) return;
          makePdf(pick, label());
        }
      }
    });
    function rows(list) {
      if (!list.length) return '<div class="empty">Nothing matches.</div>';
      return '<button type="button" class="row" data-all="1"><span class="mid"><b>Tick all ' + list.length + ' shown</b>'
        + '<span class="s">Print many stickers in one PDF</span></span></button>'
        + list.map(function (i) {
          return '<div class="row pick' + (Q.sel[i.id] ? ' on' : '') + '" data-row="' + S.esc(i.id) + '">'
            + '<span class="tick" data-tick="' + S.esc(i.id) + '">' + (Q.sel[i.id] ? '✓' : '') + '</span>'
            + '<span class="mid"><b>' + S.esc(i.name) + '</b><span class="s">' + S.esc([i.item_code, i.uom, i.make, i.item_size].filter(Boolean).join(' · ')) + '</span></span>'
            + '<button type="button" class="mini" data-one="' + S.esc(i.id) + '">Print QR</button></div>';
        }).join('');
    }
    function hook(w) {
      var cnt = function () {
        var n = Object.keys(Q.sel).filter(function (k) { return Q.sel[k]; }).length;
        var c = w.querySelector('#selCnt'), b = w.querySelector('[data-q="multi"]');
        if (c) c.textContent = n + ' ticked';
        if (b) { b.disabled = !n; b.textContent = n > 1 ? 'Print ' + n + ' QR' : 'Print QR'; }
      };
      [].forEach.call(w.querySelectorAll('[data-one]'), function (b) {
        b.addEventListener('click', function (ev) { ev.stopPropagation(); var it = S.MI.byId[b.getAttribute('data-one')]; if (it) makePdf([it], label()); });
      });
      [].forEach.call(w.querySelectorAll('[data-tick],[data-row]'), function (b) {
        b.addEventListener('click', function (ev) {
          var id = b.getAttribute('data-tick') || b.getAttribute('data-row');
          if (!id) return;
          ev.stopPropagation();
          Q.sel[id] = !Q.sel[id];
          var row = w.querySelector('[data-row="' + id + '"]');
          if (row) { row.classList.toggle('on', !!Q.sel[id]); var t = row.querySelector('.tick'); if (t) t.textContent = Q.sel[id] ? '✓' : ''; }
          cnt();
        });
      });
      var all = w.querySelector('[data-all]');
      if (all) all.addEventListener('click', function () {
        var list = [].map.call(w.querySelectorAll('[data-row]'), function (r) { return r.getAttribute('data-row'); });
        var every = list.every(function (id) { return Q.sel[id]; });
        list.forEach(function (id) { Q.sel[id] = !every; });
        [].forEach.call(w.querySelectorAll('[data-row]'), function (r) {
          var on = !!Q.sel[r.getAttribute('data-row')];
          r.classList.toggle('on', on); var t = r.querySelector('.tick'); if (t) t.textContent = on ? '✓' : '';
        });
        cnt();
      });
      cnt();
    }
  }

  /* 5 · the STUDIO: the sticker designer ──────────────────────────── */
  function studio() {
    Q.lay = label(); Q.pick = (Q.lay.els[0] || {}).id || ''; Q.hist = [];
    push({
      html: function () {
        var lay = Q.lay, el = elOf(Q.pick);
        return nav('QR code studio', { k: 'save', n: 'Save' })
          + '<div class="large" style="padding-bottom:4px"><h1>' + S.esc(lay.name) + '</h1><p>' + lay.w + ' × ' + lay.h + ' mm · ' + lay.els.length + ' part' + (lay.els.length === 1 ? '' : 's') + ' · one label per page</p></div>'
          + '<div class="lblbox" id="lblbox"></div>'
          + '<div class="pad"><button type="button" class="padb" data-q="mv:-1,0">◀</button><button type="button" class="padb" data-q="mv:0,-1">▲</button>'
          + '<button type="button" class="padb" data-q="mv:0,1">▼</button><button type="button" class="padb" data-q="mv:1,0">▶</button>'
          + '<button type="button" class="padb" data-q="undo"' + (Q.hist.length ? '' : ' disabled') + '>↶ Undo</button></div>'
          + '<div class="sec">Parts</div><div class="grp">'
          + lay.els.map(function (e, i) {
              return '<button type="button" class="row studio-el' + (e.id === Q.pick ? ' on' : '') + '" data-q="pick:' + S.esc(e.id) + '">'
                + '<span class="mid"><b>' + S.esc(elName(e)) + '</b><span class="s">' + S.esc(e.type + ' · ' + e.x + ',' + e.y + ' · ' + e.w + '×' + e.h + ' mm') + '</span></span>'
                + '<span class="ord">' + (i + 1) + '</span></button>';
            }).join('')
          + '<button type="button" class="add" data-q="add"><span class="ic">+</span>Add a part</button></div>'
          + (el ? elForm(el) : '')
          + '<div class="sec">Sticker</div><div class="grp">'
          + '<label class="row"><span class="l">Width (mm)</span><input class="v" type="number" step="0.5" min="10" max="200" value="' + lay.w + '" data-lay="w"></label>'
          + '<label class="row"><span class="l">Height (mm)</span><input class="v" type="number" step="0.5" min="10" max="300" value="' + lay.h + '" data-lay="h"></label>'
          + '<label class="row"><span class="l">Name</span><input class="v" value="' + S.esc(lay.name) + '" maxlength="60" data-lay="name"></label>'
          + '</div>'
          + '<div class="sec">Check</div><div class="grp" id="warn"></div>'
          + '<div class="sec f"><button type="button" class="btn sec2" data-q="test">Print a test sticker</button>'
          + '<button type="button" class="btn gray" data-q="reset" style="margin-top:10px">Back to the built-in sticker</button></div>'
          + '<div class="sec f">{field} puts a value in: ' + FIELDS.map(function (f) { return '<b>{' + f[0] + '}</b> ' + S.esc(f[1]); }).join(' · ')
          + '. <b>**bold**</b>, <b>++bigger++</b>, <b>[[hide if empty]]</b>.</div>';
      },
      after: function (w) { studioWire(w); },
      act: studioAct
    });
  }
  function elOf(id) { return (Q.lay.els || []).filter(function (e) { return e.id === id; })[0] || null; }
  function elName(e) {
    if (e.type === 'text') return '"' + String(e.text || '').replace(/\*\*|\+\+|\[\[|\]\]/g, '').slice(0, 26) + '"';
    return ({ qr: 'QR code', barcode: 'Barcode', line: 'Line', box: 'Box', image: 'Picture' })[e.type] || e.type;
  }
  function num(l, k, v, step, min, max) {
    return '<label class="row"><span class="l">' + S.esc(l) + '</span><input class="v" type="number" step="' + step + '" min="' + min + '" max="' + max + '" value="' + S.esc(v) + '" data-el="' + k + '"></label>';
  }
  function chk(l, k, on) {
    return '<label class="row"><span class="l">' + S.esc(l) + '</span><input class="v chkb" type="checkbox" data-el="' + k + '"' + (on ? ' checked' : '') + '></label>';
  }
  function sel(l, k, v, opts) {
    return '<label class="row"><span class="l">' + S.esc(l) + '</span><select class="v" data-el="' + k + '">'
      + opts.map(function (o) { return '<option value="' + S.esc(o[0]) + '"' + (String(v || '') === o[0] ? ' selected' : '') + '>' + S.esc(o[1]) + '</option>'; }).join('')
      + '</select></label>';
  }
  function elForm(e) {
    var h = '<div class="sec">' + S.esc(elName(e)) + '</div><div class="grp">';
    if (e.type === 'text') h += '<div class="row stack"><span class="l">Text</span><textarea class="v" data-el="text" maxlength="300" placeholder="e.g. **{name}**">' + S.esc(e.text || '') + '</textarea></div>';
    if (e.type === 'qr' || e.type === 'barcode') h += '<label class="row"><span class="l">Value</span><input class="v" data-el="value" maxlength="300" value="' + S.esc(e.value || '') + '" placeholder="{qr}"></label>';
    if (e.type === 'image') h += sel('Picture', 'src', e.src, [['logo', 'Company logo'], ['', 'None']]);
    h += num('X (mm)', 'x', e.x, 0.1, -20, 300) + num('Y (mm)', 'y', e.y, 0.1, -20, 300)
      + num('Width (mm)', 'w', e.w, 0.1, 0.2, 300) + num('Height (mm)', 'h', e.h, 0.1, 0.2, 300);
    if (e.type === 'text') {
      h += num('Text size (pt)', 'size', e.size || 9, 0.25, 4, 40)
        + sel('Weight', 'weight', String(e.weight || 400), [['400', 'Normal'], ['600', 'Semi bold'], ['800', 'Bold'], ['900', 'Black']])
        + sel('Align', 'align', e.align || 'left', [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']])
        + sel('Up / down', 'valign', e.valign || 'top', [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']])
        + chk('Typewriter letters', 'mono', e.mono) + chk('CAPITALS', 'upper', e.upper)
        + chk('Wrap to the next line', 'wrap', e.wrap !== false) + num('Lines at most', 'lines', e.lines || 0, 1, 0, 9)
        + chk('White on black', 'invert', e.invert);
    }
    if (e.type === 'barcode') h += chk('Print the number under it', 'showText', e.showText);
    if (e.type === 'box') h += num('Border (mm)', 'stroke', e.stroke === undefined ? 0.3 : e.stroke, 0.05, 0, 3)
      + num('Round corners (mm)', 'radius', e.radius || 0, 0.2, 0, 10)
      + sel('Fill', 'fill', e.fill || '', [['', 'None'], ['light', 'Light grey'], ['black', 'Black']]);
    if (e.type === 'line') h += sel('Colour', 'color', e.color || 'black', [['black', 'Black'], ['gray', 'Grey']]);
    h += '</div><div class="sec f"><button type="button" class="btn sec2" data-q="dup">Duplicate this part</button>'
      + '<div class="rowbtns"><button type="button" class="btn gray" data-q="up">Move up</button>'
      + '<button type="button" class="btn gray" data-q="down">Move down</button></div>'
      + '<button type="button" class="btn red" data-q="del" style="margin-top:10px">Remove this part</button></div>';
    return h;
  }
  function studioWire(w) {
    var box = w.querySelector('#lblbox');
    var root = previewInto(box, Q.lay, SAMPLE);
    paintWarn(w, root);
    if (root) {
      // tap a part on the sticker to pick it; drag it to move it
      [].forEach.call(root.querySelectorAll('[data-el]'), function (n) {
        var id = n.getAttribute('data-el');
        n.style.cursor = 'move';
        if (id === Q.pick) n.style.outline = '0.4mm dashed #0A84FF';
        var dr = null;
        var down = function (ev) {
          var p = ev.touches ? ev.touches[0] : ev;
          var el = elOf(id); if (!el) return;
          dr = { x: p.clientX, y: p.clientY, ex: el.x, ey: el.y, k: (box.clientWidth - 16) / (Q.lay.w * (96 / 25.4)) };
          if (Q.pick !== id) { Q.pick = id; }
          ev.preventDefault();
        };
        var move = function (ev) {
          if (!dr) return;
          var p = ev.touches ? ev.touches[0] : ev, el = elOf(id); if (!el) return;
          var mmPx = (96 / 25.4) * Math.min(2.4, Math.max(0.5, dr.k));
          el.x = clamp(dr.ex + (p.clientX - dr.x) / mmPx, el.x, -20, Q.lay.w + 20);
          el.y = clamp(dr.ey + (p.clientY - dr.y) / mmPx, el.y, -20, Q.lay.h + 20);
          n.style.left = el.x + 'mm'; n.style.top = el.y + 'mm';
          ev.preventDefault();
        };
        var upf = function () { if (!dr) return; dr = null; remember(); draw(); };
        n.addEventListener('mousedown', down); n.addEventListener('touchstart', down, { passive: false });
        window.addEventListener('mousemove', move); window.addEventListener('touchmove', move, { passive: false });
        window.addEventListener('mouseup', upf); window.addEventListener('touchend', upf);
      });
    }
    [].forEach.call(w.querySelectorAll('[data-el]'), function (inp) {
      if (!inp.tagName || ['INPUT', 'SELECT', 'TEXTAREA'].indexOf(inp.tagName) < 0) return;
      var ev = inp.tagName === 'SELECT' || inp.type === 'checkbox' ? 'change' : 'input';
      inp.addEventListener(ev, function () {
        var el = elOf(Q.pick); if (!el) return;
        var k = inp.getAttribute('data-el');
        remember();
        if (inp.type === 'checkbox') el[k] = inp.checked;
        else if (inp.type === 'number') el[k] = Number(inp.value) || 0;
        else if (k === 'weight') el[k] = Number(inp.value) || 400;
        else el[k] = inp.value;
        if (k === 'lines' && !el.lines) delete el.lines;
        var r2 = previewInto(box, Q.lay, SAMPLE); paintWarn(w, r2);
      });
    });
    [].forEach.call(w.querySelectorAll('[data-lay]'), function (inp) {
      inp.addEventListener('input', function () {
        var k = inp.getAttribute('data-lay');
        remember();
        if (k === 'name') Q.lay.name = inp.value.slice(0, 60);
        else Q.lay[k] = clamp(inp.value, Q.lay[k], 10, k === 'w' ? 200 : 300);   // the same range normLabel keeps
        var r3 = previewInto(box, Q.lay, SAMPLE); paintWarn(w, r3);
      });
    });
  }
  function paintWarn(w, root) {
    var box = w.querySelector('#warn'); if (!box) return;
    var list = [];
    try { list = window.SarvLabels ? SarvLabels.warnings(Q.lay, root) : []; } catch (e) {}
    box.innerHTML = list.length
      ? list.map(function (x) { return '<div class="row warnrow"><span class="mid"><b>' + S.esc(x.msg) + '</b></span></div>'; }).join('')
      : '<div class="row okrow"><span class="mid"><b>The sticker looks fine.</b><span class="s">Nothing is cut, outside the sticker or on top of something else.</span></span></div>';
  }
  function remember() { Q.hist.push(JSON.stringify(Q.lay)); if (Q.hist.length > 40) Q.hist.shift(); }
  function studioAct(k) {
    var el = elOf(Q.pick), i = Q.lay.els.indexOf(el);
    if (k.indexOf('pick:') === 0) { Q.pick = k.slice(5); return draw(); }
    if (k.indexOf('mv:') === 0 && el) {
      var p = k.slice(3).split(','), st = 0.2;
      remember();
      el.x = clamp(el.x + Number(p[0]) * st, el.x, -20, Q.lay.w + 20);
      el.y = clamp(el.y + Number(p[1]) * st, el.y, -20, Q.lay.h + 20);
      return draw();
    }
    if (k === 'undo') { if (Q.hist.length) { Q.lay = JSON.parse(Q.hist.pop()); if (!elOf(Q.pick)) Q.pick = (Q.lay.els[0] || {}).id || ''; } return draw(); }
    if (k === 'add') return addEl();
    if (k === 'dup' && el) {
      remember();
      var c = JSON.parse(JSON.stringify(el));
      c.id = 'e' + Math.random().toString(36).slice(2, 7); c.y = clamp(c.y + 2, c.y, -20, Q.lay.h + 20);
      Q.lay.els.splice(i + 1, 0, c); Q.pick = c.id; return draw();
    }
    if (k === 'del' && el) {
      if (Q.lay.els.length < 2) { S.toast('A sticker needs at least one part.', 'warn'); return; }
      remember(); Q.lay.els.splice(i, 1); Q.pick = (Q.lay.els[0] || {}).id || ''; return draw();
    }
    if ((k === 'up' || k === 'down') && el) {
      var j = k === 'up' ? i - 1 : i + 1;
      if (j < 0 || j >= Q.lay.els.length) return;
      remember(); Q.lay.els.splice(i, 1); Q.lay.els.splice(j, 0, el); return draw();
    }
    if (k === 'test') return makePdf([SAMPLE], Q.lay, 'QR-sticker-test.pdf');
    if (k === 'reset') {
      remember(); Q.lay = defLabel(); Q.pick = Q.lay.els[0].id; return draw();
    }
    if (k === 'save') return saveLay();
  }
  function addEl() {
    var rec = S.openSheet('Add a part', '<div class="grp plist" style="margin-top:8px">'
      + EL_TYPES.map(function (t) { return '<button type="button" class="row" data-t="' + t.t + '"><span class="mid"><b>' + t.n + '</b></span><span class="chev">›</span></button>'; }).join('')
      + '</div>', {});
    [].forEach.call(rec.body.querySelectorAll('[data-t]'), function (b) {
      b.addEventListener('click', function () {
        var t = b.getAttribute('data-t'), id = 'e' + Math.random().toString(36).slice(2, 7);
        var e = { id: id, type: t, x: 2, y: 2, w: t === 'line' ? Q.lay.w - 4 : 20, h: t === 'line' ? 0.3 : (t === 'qr' ? 18 : 5) };
        if (t === 'text') { e.text = '{name}'; e.size = 7; e.weight = 700; }
        if (t === 'qr' || t === 'barcode') e.value = t === 'qr' ? '{qr}' : '{code}';
        if (t === 'image') e.src = 'logo';
        remember();
        Q.lay.els.push(e); Q.pick = id;
        S.closeSheet(rec); draw();
      });
    });
  }
  /* ── 5b · the DESKTOP designer: barcode.html's own editor on this one sticker ──────
     barcode-designer.js (SarvDesigner) works on a document of MANY layouts; Material Issue has
     exactly one, so it goes in wrapped as {layouts:[lay]} and comes back through normLabel, which
     keeps this app's own rules. Every option below is one barcode-designer.js understands; the
     ones that are only for the Amazon catalog (layout picker, rules, print boxes, history, new
     custom field) are switched off with `single`. The phone keeps the list editor in studio(). */
  function wrapDoc(lay) {
    var l = Object.assign({}, lay, { kind: 'slave' });   // the designer only knows slave / master
    return { v: 1, layouts: [l], defaults: { slave: l.id, master: '' }, rules: [], inputs: [] };
  }
  /* SarvLabels.normalize always adds a starter MASTER layout to a document that has none, so the
     sticker is taken by its kind, never by its position */
  function unwrapDoc(doc) {
    var list = (doc && doc.layouts) || [];
    var mine = list.filter(function (l) { return l && l.kind === 'slave'; })[0] || list[0];
    return normLabel(mine);
  }
  /* the editor needs a PC-sized screen; below that the Studio button opens the list editor */
  function useDesigner(width) {
    var w = typeof width === 'number' ? width : window.innerWidth;
    return w >= 900 && !!window.SarvDesigner;
  }
  /* drawPdfLabel draws the sticker with jsPDF's own primitives, so a few of the editor's
     settings have no meaning in the printed label; they are not offered (keep this list in step
     with drawPdfLabel when it learns one of them) */
  var DZ_OFF = { text: ['italic', 'spacing', 'border', 'fit'], barcode: ['showText', 'size'], box: ['radius'] };
  /* The editor shows one sticker and normLabel keeps another only when something is out of range.
     Rather than save a sticker the Admin never saw, the save is refused and says what to correct. */
  function sameVal_(a, b) { return (a === undefined || a === null ? '' : String(a)) === (b === undefined || b === null ? '' : String(b)); }
  function whyNotSavable_(shown, kept) {
    if (!shown || !Array.isArray(shown.els) || !shown.els.length)
      return 'A sticker needs at least one part. Add something, or press "Reset to the original".';
    if (!sameVal_(shown.w, kept.w) || !sameVal_(shown.h, kept.h))
      return 'The sticker can be 10 to 200 mm wide and 10 to 300 mm tall. Put the size inside that and press Save again.';
    if (shown.els.length !== kept.els.length) return 'One of the parts cannot be saved. Remove it and press Save again.';
    for (var i = 0; i < shown.els.length; i++) {
      var a = shown.els[i], b = kept.els[i], keys = Object.keys(a).concat(Object.keys(b));
      for (var k = 0; k < keys.length; k++) {
        if (keys[k] === 'id') continue;
        if (!sameVal_(a[keys[k]], b[keys[k]]))
          return 'The part "' + (elName(a) || a.type) + '" cannot be saved as it is (' + keys[k] + '). Put it back on the sticker and press Save again.';
      }
    }
    return '';
  }

  function openDesigner() {
    if (!need()) return;
    var lay = label();
    /* the QR section's own screen is z-index 150 and the editor is 55, so the Studio screen steps
       aside while the editor is open and comes back the moment it closes */
    /* barcode-designer.js says things through window.toast and falls back to a browser alert;
       Material Issue has its own banner, so it is lent to the editor */
    if (typeof window.toast !== 'function') window.toast = function (m, bad) { S.toast(String(m), bad ? 'error' : ''); };
    var wrap = document.getElementById('qrWrap');
    var back = function () { if (wrap) wrap.style.display = ''; };
    if (wrap) wrap.style.display = 'none';
    SarvDesigner.open({
      doc: wrapDoc(lay), rev: 0, layoutId: lay.id,
      single: true, title: 'QR code studio',
      fields: FIELDS.map(function (f) { return { key: f[0], label: f[1], group: 'Item' }; }),
      types: EL_TYPES.map(function (t) { return t.t; }), props: DZ_OFF,
      resetTo: function () { return defLabel(); },
      samples: function () { return [{ id: 'sample', label: SAMPLE.name }]; },
      sample: function () { return { vals: valsOf(SAMPLE), rows: [], extras: [], logo: 'logo.png' }; },
      startSample: function () { return 'sample'; },
      custom: function () { return { slave: [], parent: [] }; },
      brands: [], parents: [],
      printTest: function (a) { makePdf([SAMPLE], (a && a.layout) || label(), 'sticker-test.pdf'); },
      save: function (doc) {
        /* a refused save (wrong Admin PIN, no network) must REJECT: the editor then keeps the
           changes and goes on showing Save, so nothing the Admin drew is lost */
        var shown = ((doc && doc.layouts) || []).filter(function (l) { return l && l.kind === 'slave'; })[0] || (doc && doc.layouts || [])[0];
        var lay2 = unwrapDoc(doc), why = whyNotSavable_(shown, lay2);
        if (why) return Promise.reject(new Error(why));   // never tell the Admin "Saved" for a sticker that is not the one on screen
        return S.saveCfg({ label: lay2 }, 'Save the sticker for everybody').then(function (ok) {
          if (!ok) throw new Error('The sticker was not saved. Press Save again.');
          Q.lay = label();                 // the list editor reads the saved sticker next time
          return 1;
        });
      },
      closed: back
    });
    if (!SarvDesigner.isOpen()) back();   // a screen too small to design on: nothing was opened
  }

  async function saveLay() {
    var ok = await S.saveCfg({ label: Q.lay }, 'Save the sticker for everybody');
    if (ok) { Q.hist = []; draw(); }
  }

  /* Android Back / Esc inside the QR section closes its own screens first */
  var oldHook = window.sarvBackHook;
  window.sarvBackHook = function () {
    if (document.getElementById('qrWrap') && Q.stack.length) { pop(); return true; }
    return oldHook ? oldHook() : false;
  };

  window.SarvMIQr = { open: open, makePdf: makePdf, defLabel: defLabel, normLabel: normLabel,
    valsOf: valsOf, qrOf: qrOf, drawPdfLabel: drawPdfLabel, FIELDS: FIELDS, _q: Q,
    openDesigner: openDesigner, useDesigner: useDesigner, wrapDoc: wrapDoc, unwrapDoc: unwrapDoc };
})();
