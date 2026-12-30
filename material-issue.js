/* MATERIAL ISSUE · the Store Issue as a phone app (2026-12-30)
   ─────────────────────────────────────────────────────────────────────────────────────────────
   HOME has three buttons: Manual Issue · Scan Issue · QR code Studio (Admin / Store Incharge only).
   Both ways build ONE issue list: Manual = pick the item from the Item Master, Scan = the camera
   reads the item's printed QR (made in the Studio, mi-qr.js). Each item shows its AVAILABLE STOCK
   and UOM, then the Issue Qty. "+ Add item" asks Manual or Scan again, so one issue can mix both.
   Before Submit, if any item's category is one of the LOT CATEGORIES (TRIMS / PACKING MATERIAL by
   default, the Admin can change the list) a LOT CARD NO. is compulsory: the saved Trims lot cards
   are offered and another one may be typed, unless the Admin has switched "only saved Lot Cards" on.

   THE ENGINE IS THE ERP'S OWN. This page loads series-cfg.js + store-core.js headless, so Submit
   goes through the very same path as the ERP's Issue entry: the submitter's own PIN
   (sarvSubmitPinGate_, which also signs the bill), ONE all-or-nothing save (sarvAtomicSave_ →
   store_outward_save: the number comes from the store's own series, the SERVER checks the stock
   again and refuses anything that would take a balance below zero) and the same Store bill PDF
   (generateStorePdfs). Nothing here works out a number, a stock figure or a bill on its own.

   ONE APP PER STORE (#store=1 / #store=2, HOME_MATERIAL_ISSUE_S1 / _S2): the store is fixed for the
   page, so a Store 1 issue can never be made in Store 2 by a tap.

   FUTURE PROOF: a new screen = one entry in SCREENS; a new home button = one entry in HOME_BTNS;
   the lot rule, the lot categories and the QR label are Admin settings (app_settings
   'material_issue_cfg'), never code. mi-qr.js (the Studio) only uses what window.SarvMI gives it.
   ───────────────────────────────────────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  var APP_KEY = { 'STORE 1': 'HOME_MATERIAL_ISSUE_S1', 'STORE 2': 'HOME_MATERIAL_ISSUE_S2' };
  var CFG_KEY = 'material_issue_cfg';
  var DRAFT = 'mi_draft_v1';
  var DEF_CFG = { lotCats: ['TRIMS', 'PACKING MATERIAL'], lotSavedOnly: false, label: null };

  var MI = { store: '', tab: 'home', items: [], byId: {}, byCode: {}, stock: {}, stockOk: false, emps: [], machines: [],
    cfg: null, admin: false, incharge: false, d: null, busy: false, lots: [], lotsP: null, stockP: null };

  /* ── small helpers ───────────────────────────────────────────────── */
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  var pNum = function (v) { var n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? n : 0; };
  var nNum_ = function (v) { var n = pNum(v); return (Math.round(n * 10000) / 10000).toLocaleString('en-IN'); };
  var up = function (s) { return String(s == null ? '' : s).trim().toUpperCase().replace(/\s+/g, ' '); };
  function today_() { try { return (typeof today === 'function') ? today() : new Date().toISOString().slice(0, 10); } catch (e) { return new Date().toISOString().slice(0, 10); } }
  /* the ERP engine's own messages (store-core.js showToast) come out of the same banner, otherwise
     they would be browser alerts: this page has none of the ERP's toast markup */
  window.showToast = function (m, type) { toast(String(m == null ? '' : m), type === 'error' ? 'error' : (type === 'warning' || type === 'warn') ? 'warn' : ''); };
  function toast(msg, kind) {
    var box = $('toasts'); if (!box) return;
    var d = document.createElement('div');
    d.className = 'toast' + (kind ? ' ' + kind : '');
    d.innerHTML = msg;
    box.appendChild(d);
    setTimeout(function () { d.remove(); }, kind === 'error' ? 6500 : 3600);
  }
  function fail(title, line) {
    $('app').innerHTML = '<div class="large"><h1>' + esc(title) + '</h1><p>' + esc(line) + '</p></div>';
  }
  function waitFor(test, ms) {
    return new Promise(function (res) {
      var t0 = Date.now();
      (function tick() { if (test()) return res(true); if (Date.now() - t0 > (ms || 4000)) return res(false); setTimeout(tick, 60); })();
    });
  }
  var lab = function (s) { return s === 'STORE 1' ? 'Store 1' : 'Store 2'; };

  /* ── sheets (iOS bottom sheets, stacked) ─────────────────────────── */
  var SHEETS = [];
  function openSheet(title, html, opt) {
    opt = opt || {};
    var shd = document.createElement('div'); shd.className = 'shd';
    var sh = document.createElement('div'); sh.className = 'sheet';
    sh.innerHTML = '<div class="gr"></div><div class="sh">'
      + '<button type="button" class="l">' + esc(opt.left || 'Cancel') + '</button>'
      + '<div class="st">' + esc(title) + '</div>'
      + (opt.right ? '<button type="button" class="r">' + esc(opt.right) + '</button>' : '<span style="min-width:58px"></span>')
      + '</div><div class="sb"></div>';
    sh.querySelector('.sb').innerHTML = html || '';
    document.body.appendChild(shd); document.body.appendChild(sh);
    var rec = { shd: shd, sh: sh, body: sh.querySelector('.sb'), opt: opt };
    SHEETS.push(rec);
    requestAnimationFrame(function () { shd.classList.add('on'); sh.classList.add('on'); });
    shd.addEventListener('click', function () { closeSheet(rec); });
    sh.querySelector('.l').addEventListener('click', function () { closeSheet(rec); });
    if (opt.right) sh.querySelector('.r').addEventListener('click', function () { if (opt.onOk) opt.onOk(rec); });
    return rec;
  }
  function closeSheet(rec) {
    rec = rec || SHEETS[SHEETS.length - 1];
    if (!rec) return;
    var i = SHEETS.indexOf(rec); if (i >= 0) SHEETS.splice(i, 1);
    rec.sh.classList.remove('on'); rec.shd.classList.remove('on');
    setTimeout(function () { try { rec.sh.remove(); rec.shd.remove(); } catch (e) {} }, 300);
    if (rec.opt && rec.opt.onClose) rec.opt.onClose();
  }
  function closeAllSheets() { SHEETS.slice().forEach(function (r) { closeSheet(r); }); }
  /* Android Back / Esc closes the top sheet first (offline-sync.js asks this page) */
  window.sarvBackHook = function () {
    if (document.getElementById('scanWrap')) { stopScan(); return true; }
    if (SHEETS.length) { closeSheet(); return true; }
    if (MI.tab !== 'home') { go('home'); return true; }
    return false;
  };
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && (SHEETS.length || $('scanWrap'))) { e.stopPropagation(); window.sarvBackHook(); } }, true);

  /* ── settings (Admin) ────────────────────────────────────────────── */
  async function loadCfg() {
    var c = JSON.parse(JSON.stringify(DEF_CFG));
    try {
      var q = await SB.from('app_settings').select('value').eq('key', CFG_KEY).maybeSingle();
      var v = q && !q.error && q.data ? q.data.value : null;
      if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = null; } }
      if (v && typeof v === 'object') {
        if (Array.isArray(v.lotCats) && v.lotCats.length) c.lotCats = v.lotCats.map(up);
        c.lotSavedOnly = !!v.lotSavedOnly;
        if (v.label && typeof v.label === 'object') c.label = v.label;
      }
    } catch (e) { console.warn('[MI] settings:', e); }
    MI.cfg = c;
    return c;
  }
  function askAdminPin(title) {
    return new Promise(function (resolve) {
      var done = false;
      var rec = openSheet(title || 'Confirm with Admin PIN',
        '<div class="grp" style="margin-top:8px"><label class="row"><span class="l">Admin PIN</span>'
        + '<input class="v" id="apin" type="password" inputmode="numeric" autocomplete="off" placeholder="PIN" data-pin></label></div>'
        + '<div class="err" id="apErr"></div>', {
        right: 'Save',
        onOk: function (r) {
          var v = (r.body.querySelector('#apin').value || '').trim();
          if (!v) { var e = r.body.querySelector('#apErr'); e.textContent = 'Enter the Admin PIN.'; e.classList.add('on'); return; }
          done = true; closeSheet(r); resolve(v);
        },
        onClose: function () { if (!done) resolve(null); }
      });
      setTimeout(function () { var i = rec.body.querySelector('#apin'); if (i) i.focus(); }, 350);
    });
  }
  async function saveCfg(patch, title) {
    var pin = await askAdminPin(title); if (pin == null) return false;
    var next = Object.assign({}, MI.cfg || DEF_CFG, patch || {});
    var r = await SB.rpc('admin_save_setting', { p_key: CFG_KEY, p_value: next, p_admin_pin: pin });
    if (r.error) { toast('Not saved: ' + esc(r.error.message || r.error), 'error'); return false; }
    if (!r.data) { toast('Incorrect Admin PIN; not saved.', 'error'); return false; }
    MI.cfg = next;
    toast('Saved for everybody.');
    return true;
  }

  /* ── masters ─────────────────────────────────────────────────────── */
  async function loadItems() {
    if (MI.items.length) return;
    var list = (typeof sarvItemCatalog !== 'undefined' && sarvItemCatalog && sarvItemCatalog.length)
      ? sarvItemCatalog : await fetchAllRows('items', '*', 'name');
    MI.items = (list || []).filter(function (i) { return i && i.id && i.name && i.is_active !== false; });
    MI.byId = {}; MI.byCode = {};
    MI.items.forEach(function (i) { MI.byId[i.id] = i; if (i.item_code) MI.byCode[up(i.item_code)] = i; });
  }
  async function loadEmps() {
    if (MI.emps.length) return;
    var list = (typeof sarvEmployeeCatalog !== 'undefined' && sarvEmployeeCatalog && sarvEmployeeCatalog.length)
      ? sarvEmployeeCatalog : await fetchAllRows('employees', '*', 'emp_code');
    MI.emps = (list || []).filter(function (e) { return e && e.emp_code && e.person_name && e.is_active !== false; });
  }
  async function loadMachines() {
    if (MI.machines.length) return;
    var list = [];
    try { list = (typeof sarvMachineCatalog !== 'undefined' && sarvMachineCatalog && sarvMachineCatalog.length) ? sarvMachineCatalog : await fetchAllRows('machines', '*', 'name'); } catch (e) { list = []; }
    var unit = MI.store === 'STORE 1' ? 'UNIT-1' : 'UNIT-2';
    MI.machines = (list || []).filter(function (m) {
      if (!m || !m.name || m.is_active === false) return false;
      var u = up(m.unit || '');
      return !u || u === unit;                      // no unit set = offered in both (the ERP's rule)
    });
  }
  function readStock() { if (!MI.stockP) MI.stockP = readStock_().then(function () { MI.stockP = null; }, function (e) { MI.stockP = null; throw e; }); return MI.stockP; }
  async function readStock_() {
    var s = MI.store, acc = {};
    MI.stockOk = false;
    var r = await Promise.all([
      fetchAllRows('inward_lines', 'item_id,qty', 'id', function (q) { return q.eq('store', s); }, { live: true }),
      fetchAllRows('outward_lines', 'item_id,qty', 'id', function (q) { return q.eq('store', s); }, { live: true })]);
    r[0].forEach(function (l) { acc[l.item_id] = (acc[l.item_id] || 0) + pNum(l.qty); });
    r[1].forEach(function (l) { acc[l.item_id] = (acc[l.item_id] || 0) - pNum(l.qty); });
    if (s === MI.store) { MI.stock = acc; MI.stockOk = true; }
  }
  function loadLots() {
    if (MI.lots.length) return Promise.resolve(MI.lots);
    if (MI.lotsP) return MI.lotsP;
    MI.lotsP = (async function () {
      try {
        if (typeof loadTrimsLotCatalog === 'function') await loadTrimsLotCatalog();
        var cat = (typeof sarvTrimsLotCatalog !== 'undefined' && sarvTrimsLotCatalog) ? sarvTrimsLotCatalog : [];
        MI.lots = (cat || []).slice(0, 400);
      } catch (e) { console.warn('[MI] lot cards:', e); MI.lots = []; }
      return MI.lots;
    })().then(function (x) { MI.lotsP = null; return x; }, function (e) { MI.lotsP = null; throw e; });
    return MI.lotsP;
  }

  /* ── the draft ───────────────────────────────────────────────────── */
  function newDraft() { return { rows: [], emp: null, mach: null, rem: '', lot: '', date: today_() }; }
  function saveDraft() {
    try {
      localStorage.setItem(DRAFT + ':' + MI.store, JSON.stringify({ at: Date.now(), d: {
        rows: MI.d.rows.map(function (r) { return { id: r.id, qty: r.qty, wt: r.wt, via: r.via }; }),
        emp: MI.d.emp ? MI.d.emp.emp_code : '', mach: MI.d.mach ? [MI.d.mach.name, MI.d.mach.no] : null, rem: MI.d.rem, lot: MI.d.lot } }));
    } catch (e) {}
  }
  function loadDraft() {
    try {
      var p = JSON.parse(localStorage.getItem(DRAFT + ':' + MI.store) || 'null');
      if (!p || !p.d || Date.now() - (+p.at || 0) > 12 * 3600000) return;   // a draft older than 12 h is dropped
      var d = newDraft();
      (p.d.rows || []).forEach(function (r) { var it = MI.byId[r.id]; if (it) d.rows.push({ id: it.id, it: it, qty: r.qty, wt: r.wt || '', via: r.via || 'MANUAL' }); });
      if (p.d.emp) d.emp = MI.emps.filter(function (e) { return String(e.emp_code) === String(p.d.emp); })[0] || null;
      if (p.d.mach) d.mach = { name: p.d.mach[0], no: p.d.mach[1] };
      d.rem = p.d.rem || ''; d.lot = p.d.lot || '';
      if (d.rows.length) MI.d = d;
    } catch (e) {}
  }
  function dropDraft() { try { localStorage.removeItem(DRAFT + ':' + MI.store); } catch (e) {} }

  /* ── stock figures of a row ──────────────────────────────────────── */
  function haveOf(it) { return pNum(MI.stock[it.id]); }
  function inListOf(id) { return MI.d.rows.reduce(function (a, r) { return a + (r.id === id ? pNum(r.qty) : 0); }, 0); }
  function isLotItem(it) { return (MI.cfg.lotCats || []).indexOf(up(it && it.category)) >= 0; }
  function lotNeeded() { return MI.d.rows.some(function (r) { return isLotItem(r.it); }); }

  /* ── HOME ────────────────────────────────────────────────────────── */
  var ICON = {
    manual: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h8a2 2 0 0 1 2 2v14H7V6a2 2 0 0 1 2-2z"/><path d="M10 9h6M10 13h6M10 17h3"/><path d="M5 8v12h2"/></svg>',
    scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3"/><rect x="7" y="7" width="4" height="4" rx="1"/><rect x="13" y="13" width="4" height="4" rx="1"/><path d="M13 7h4v4"/></svg>',
    studio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM19 19h2v2h-2M19 14h2M14 19h2"/></svg>'
  };
  var HOME_BTNS = [
    { k: 'manual', title: 'Manual Issue', sub: 'Pick the item from the Item Master and type the quantity', ic: ICON.manual, cls: '' },
    { k: 'scan', title: 'Scan Issue', sub: 'Open the camera and scan the item\'s printed QR code', ic: ICON.scan, cls: 'go' },
    { k: 'studio', title: 'QR code Studio', sub: 'Print item QR codes and design the sticker', ic: ICON.studio, cls: 'studio', only: function () { return MI.admin || MI.incharge; } }
  ];
  function screenHome() {
    var open = MI.d.rows.length;
    return navBar('Material Issue', { back: false })
      + '<div class="large"><h1>Material Issue</h1><p>' + esc(lab(MI.store)) + ' · issue material to a person or a machine</p></div>'
      + '<div class="big-btns">'
      + HOME_BTNS.filter(function (b) { return !b.only || b.only(); }).map(function (b) {
          return '<button type="button" class="bb ' + b.cls + '" data-home="' + b.k + '"><span class="ic">' + b.ic + '</span>'
            + '<span><b>' + esc(b.title) + '</b><span>' + esc(b.sub) + '</span></span><span class="arw">›</span></button>';
        }).join('')
      + '</div>'
      + (open ? '<div class="sec">Not sent yet</div><div class="grp"><button type="button" class="row" data-home="open">'
          + '<span class="mid" style="flex:1;text-align:left"><b>' + open + ' item' + (open > 1 ? 's' : '') + ' in the list</b>'
          + '<span class="s" style="display:block;color:var(--sub);font-size:12.5px">Carry on with this issue</span></span><span class="chev">›</span></button></div>' : '')
      + '<div class="sec f">Every issue is saved in ' + esc(lab(MI.store)) + ' exactly like the ERP\'s own Issue entry: its number comes from the store\'s series, the stock is checked again on the server, and the Store bill PDF is made. '
      + 'It is saved at once with your own PIN — the Issue Supervisor step is not used in this app.</div>';
  }
  function navBar(title, o) {
    o = o || {};
    return '<div class="nav"><div class="nav-top">'
      + (o.back === false ? '<button type="button" class="nbtn" data-act="apps">Apps</button>'
                          : '<button type="button" class="nbtn" data-act="back">‹ Back</button>')
      + '<div class="t">' + esc(title) + '</div>'
      + (o.right ? '<button type="button" class="nbtn r" data-act="' + esc(o.rightAct || 'right') + '">' + esc(o.right) + '</button>' : '<span style="min-width:46px"></span>')
      + '</div></div>';
  }

  /* ── the ISSUE screen ────────────────────────────────────────────── */
  function rowHtml(r, i) {
    var it = r.it, have = haveOf(it), mine = inListOf(it.id), after = have - mine;
    return '<div class="item" data-i="' + i + '">'
      + '<button type="button" class="x" data-del="' + i + '" aria-label="Remove">✕</button>'
      + '<div class="nm">' + esc(it.name) + (isLotItem(it) ? '<span class="tagcat lot">' + esc(up(it.category)) + '</span>' : (it.category ? '<span class="tagcat">' + esc(up(it.category)) + '</span>' : '')) + '</div>'
      + '<div class="sub">' + esc([it.description, it.make, it.item_size].filter(Boolean).join(' · ') || (it.item_code || '')) + (r.via === 'SCAN' ? ' · scanned' : '') + '</div>'
      + '<div class="qtyline"><input type="number" inputmode="decimal" step="any" min="0" placeholder="Issue Qty" value="' + esc(r.qty || '') + '" data-qty="' + i + '"><span class="u">' + esc(it.uom || '') + '</span></div>'
      + '<div class="stk">' + (MI.stockOk
          ? 'Available in ' + esc(lab(MI.store)) + ': <b>' + esc(nNum_(have)) + '</b> ' + esc(it.uom || '')
            + (mine > 0 ? ' → after this issue: <b class="' + (after < 0 ? 'neg' : '') + '">' + esc(nNum_(+(after).toFixed(4))) + '</b>' : '')
          : 'Reading the stock…') + '</div>'
      + '</div>';
  }
  function screenIssue() {
    var d = MI.d, n = d.rows.length, lot = lotNeeded();
    return navBar('New Issue', { right: 'Clear', rightAct: 'clear' })
      + '<div class="large"><h1>New Issue</h1><p>' + esc(lab(MI.store)) + ' · ' + n + ' item' + (n === 1 ? '' : 's') + '</p></div>'
      + '<div class="sec">Items</div>'
      + '<div class="grp" id="rows">' + (n ? d.rows.map(rowHtml).join('') : '<div class="empty" style="padding:26px 20px">No item yet. Add one by scanning its QR or from the Item Master.</div>')
      + '<button type="button" class="add" data-act="add"><span class="ic">+</span>Add item</button></div>'
      + '<div class="sec">Issued to</div>'
      + '<div class="grp">'
      +   '<button type="button" class="row req" data-act="emp"><span class="l">Receiver</span><span class="v ' + (d.emp ? 'set' : '') + '">'
      +     esc(d.emp ? (d.emp.person_name + ' (' + d.emp.emp_code + ')') : 'Choose') + '</span><span class="chev">›</span></button>'
      +   '<button type="button" class="row" data-act="mach"><span class="l">Machine</span><span class="v ' + (d.mach ? 'set' : '') + '">'
      +     esc(d.mach ? (d.mach.name + (d.mach.no ? ' · ' + d.mach.no : '')) : 'Optional') + '</span><span class="chev">›</span></button>'
      +   (lot ? '<button type="button" class="row req" data-act="lot"><span class="l">Lot Card No.</span><span class="v ' + (d.lot ? 'set' : '') + '">'
      +     esc(d.lot || 'Required') + '</span><span class="chev">›</span></button>' : '')
      +   '<div class="row stack"><span class="l">Remarks</span><textarea class="v" id="rem" placeholder="Anything to note (optional)" maxlength="500">' + esc(d.rem) + '</textarea></div>'
      + '</div>'
      + (lot ? '<div class="sec f">A Lot Card No. is compulsory because this issue has an item of ' + esc((MI.cfg.lotCats || []).join(' / ')) + '.</div>' : '')
      + '<div class="err" id="err"></div>'
      + '<div class="footbar"><div class="in"><div class="cnt">' + n + ' item' + (n === 1 ? '' : 's') + '<br>' + esc(lab(MI.store)) + '</div>'
      + '<button type="button" class="btn" data-act="submit"' + (n ? '' : ' disabled') + '>Submit Issue</button></div></div>';
  }

  /* ── painting ────────────────────────────────────────────────────── */
  var SCREENS = { home: screenHome, issue: screenIssue };
  function go(tab, keep) {
    if (tab) MI.tab = tab;
    if (!keep) window.scrollTo(0, 0);
    paint();
  }
  function paint() {
    var fn = SCREENS[MI.tab] || screenHome;
    $('app').innerHTML = fn();
    wire();
  }
  function wire() {
    [].forEach.call(document.querySelectorAll('[data-act]'), function (b) {
      b.addEventListener('click', function () { act(b.getAttribute('data-act')); });
    });
    [].forEach.call(document.querySelectorAll('[data-home]'), function (b) {
      b.addEventListener('click', function () { home(b.getAttribute('data-home')); });
    });
    [].forEach.call(document.querySelectorAll('[data-del]'), function (b) {
      b.addEventListener('click', function () { MI.d.rows.splice(+b.getAttribute('data-del'), 1); saveDraft(); go('issue', true); });
    });
    [].forEach.call(document.querySelectorAll('[data-qty]'), function (inp) {
      inp.addEventListener('input', function () {
        var i = +inp.getAttribute('data-qty');
        if (MI.d.rows[i]) MI.d.rows[i].qty = inp.value;
        saveDraft();
        var card = inp.closest('.item'), s = card && card.querySelector('.stk');
        if (s && MI.stockOk) {
          var it = MI.d.rows[i].it, have = haveOf(it), mine = inListOf(it.id), after = have - mine;
          s.innerHTML = 'Available in ' + esc(lab(MI.store)) + ': <b>' + esc(nNum_(have)) + '</b> ' + esc(it.uom || '')
            + (mine > 0 ? ' → after this issue: <b class="' + (after < 0 ? 'neg' : '') + '">' + esc(nNum_(+(after).toFixed(4))) + '</b>' : '');
        }
      });
    });
    var rem = $('rem');
    if (rem) rem.addEventListener('input', function () { MI.d.rem = rem.value; saveDraft(); });
  }
  function act(a) {
    if (a === 'apps') { location.href = 'launcher.html'; return; }
    if (a === 'back') { go(MI.tab === 'issue' ? 'home' : 'home'); return; }
    if (a === 'add') { addSheet(); return; }
    if (a === 'emp') { empSheet(); return; }
    if (a === 'mach') { machSheet(); return; }
    if (a === 'lot') { lotSheet(); return; }
    if (a === 'clear') { clearAsk(); return; }
    if (a === 'submit') { submit(); return; }
  }
  function home(k) {
    if (k === 'manual') { go('issue'); itemSheet(); return; }
    if (k === 'scan') { go('issue'); startScan(); return; }
    if (k === 'open') { go('issue'); return; }
    if (k === 'studio') { if (window.SarvMIQr) SarvMIQr.open(); else toast('mi-qr.js is not on the server: upload it.', 'error'); return; }
  }
  function clearAsk() {
    if (!MI.d.rows.length) return go('home');
    openSheet('Clear this issue?', '<div class="sec f">The ' + MI.d.rows.length + ' item(s) you added will be removed. Nothing was saved yet.</div>'
      + '<button type="button" class="btn red" id="cy">Clear the list</button>', {}).body
      .querySelector('#cy').addEventListener('click', function () { MI.d = newDraft(); dropDraft(); closeAllSheets(); go('home'); });
  }

  /* ── add item: Manual or Scan (the same two buttons as the home) ──── */
  function addSheet() {
    var rec = openSheet('Add item', '<div class="big-btns" style="padding:12px 14px 4px">'
      + '<button type="button" class="bb" data-a="manual"><span class="ic">' + ICON.manual + '</span><span><b>Manual Issue</b><span>Pick the item from the Item Master</span></span><span class="arw">›</span></button>'
      + '<button type="button" class="bb go" data-a="scan"><span class="ic">' + ICON.scan + '</span><span><b>Scan Issue</b><span>Scan the item\'s printed QR code</span></span><span class="arw">›</span></button>'
      + '</div>', {});
    rec.body.querySelector('[data-a="manual"]').addEventListener('click', function () { closeSheet(rec); itemSheet(); });
    rec.body.querySelector('[data-a="scan"]').addEventListener('click', function () { closeSheet(rec); startScan(); });
  }

  /* ── Item Master picker (Manual Issue) ───────────────────────────── */
  function itemSub(it) {
    return [it.description, it.category, it.make, it.item_size, it.uom].filter(Boolean).join(' · ');
  }
  function itemSheet() {
    var rec = openSheet('Item Master', '<div class="search"><span style="opacity:.5">🔍</span>'
      + '<input id="iq" type="search" placeholder="Search item name, description, code" autocomplete="off" data-no-caps></div>'
      + '<div class="sec f" id="ihint">Loading the Item Master…</div><div class="grp plist" id="ilist" style="margin-top:8px"></div>', {});
    var draw = function () {
      var q = up(rec.body.querySelector('#iq').value), list = MI.items;
      if (q) {
        var words = q.split(' ').filter(Boolean);
        list = list.filter(function (it) {
          var h = up([it.name, it.description, it.item_code, it.category, it.make, it.item_size, it.material_type].filter(Boolean).join(' '));
          return words.every(function (w) { return h.indexOf(w) >= 0; });
        });
      }
      var show = list.slice(0, 80);
      rec.body.querySelector('#ihint').textContent = list.length + ' item' + (list.length === 1 ? '' : 's') + (list.length > show.length ? ' · showing the first ' + show.length + ', type to narrow' : '');
      rec.body.querySelector('#ilist').innerHTML = show.map(function (it) {
        var have = MI.stockOk ? haveOf(it) : null;
        return '<button type="button" class="row" data-id="' + esc(it.id) + '"><span class="mid"><b>' + esc(it.name) + '</b>'
          + '<span class="s">' + esc(itemSub(it)) + (have != null ? ' · stock ' + esc(nNum_(have)) + ' ' + esc(it.uom || '') : '') + '</span></span><span class="chev">›</span></button>';
      }).join('') || '<div class="empty">Nothing matches.</div>';
      [].forEach.call(rec.body.querySelectorAll('[data-id]'), function (b) {
        b.addEventListener('click', function () { closeSheet(rec); addItem(MI.byId[b.getAttribute('data-id')], 'MANUAL'); });
      });
    };
    loadItems().then(function () { draw(); readStock().then(draw, function () { draw(); }); }, function (e) {
      rec.body.querySelector('#ihint').textContent = 'Could not read the Item Master: ' + ((e && e.message) || e);
    });
    rec.body.querySelector('#iq').addEventListener('input', draw);
    setTimeout(function () { var i = rec.body.querySelector('#iq'); if (i) i.focus(); }, 350);
  }
  /* one item into the list (both ways end here) */
  function addItem(it, via) {
    if (!it) return;
    var ex = MI.d.rows.filter(function (r) { return r.id === it.id; })[0];
    if (ex) { toast(esc(it.name) + ' is already in the list.', 'warn'); go('issue', true); return; }
    MI.d.rows.push({ id: it.id, it: it, qty: '', wt: '', via: via || 'MANUAL' });
    saveDraft();
    go('issue', true);
    setTimeout(function () {
      var box = document.querySelector('[data-qty="' + (MI.d.rows.length - 1) + '"]');
      if (box) { box.focus(); box.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    }, 60);
  }

  /* ── Receiver / Machine / Lot Card ───────────────────────────────── */
  function empSheet() {
    var rec = openSheet('Receiver', '<div class="search"><span style="opacity:.5">🔍</span>'
      + '<input id="eq" type="search" placeholder="Name or Emp Code" autocomplete="off" data-no-caps></div>'
      + '<div class="grp plist" id="elist" style="margin-top:8px"><div class="empty"><span class="spin"></span>Loading…</div></div>', {});
    var draw = function () {
      var q = up(rec.body.querySelector('#eq').value), list = MI.emps;
      if (q) { var w = q.split(' ').filter(Boolean); list = list.filter(function (e) { var h = up([e.person_name, e.emp_code, e.designation, e.department].filter(Boolean).join(' ')); return w.every(function (x) { return h.indexOf(x) >= 0; }); }); }
      rec.body.querySelector('#elist').innerHTML = list.slice(0, 60).map(function (e) {
        return '<button type="button" class="row" data-e="' + esc(e.emp_code) + '"><span class="mid"><b>' + esc(e.person_name) + '</b>'
          + '<span class="s">' + esc([e.emp_code, e.designation, e.department].filter(Boolean).join(' · ')) + '</span></span><span class="chev">›</span></button>';
      }).join('') || '<div class="empty">Nothing matches.</div>';
      [].forEach.call(rec.body.querySelectorAll('[data-e]'), function (b) {
        b.addEventListener('click', function () {
          MI.d.emp = MI.emps.filter(function (x) { return String(x.emp_code) === b.getAttribute('data-e'); })[0] || null;
          saveDraft(); closeSheet(rec); go('issue', true);
        });
      });
    };
    loadEmps().then(draw, function (e) { rec.body.querySelector('#elist').innerHTML = '<div class="empty">Could not read the Employee Master: ' + esc((e && e.message) || e) + '</div>'; });
    rec.body.querySelector('#eq').addEventListener('input', draw);
  }
  function machSheet() {
    var rec = openSheet('Machine (optional)', '<div class="search"><span style="opacity:.5">🔍</span>'
      + '<input id="mq" type="search" placeholder="Machine name or number" autocomplete="off" data-no-caps></div>'
      + '<div class="grp plist" id="mlist" style="margin-top:8px"><div class="empty"><span class="spin"></span>Loading…</div></div>', {});
    var draw = function () {
      var q = up(rec.body.querySelector('#mq').value), list = MI.machines;
      if (q) { var w = q.split(' ').filter(Boolean); list = list.filter(function (m) { var h = up([m.name, m.machine_no, m.unit].filter(Boolean).join(' ')); return w.every(function (x) { return h.indexOf(x) >= 0; }); }); }
      rec.body.querySelector('#mlist').innerHTML =
        '<button type="button" class="row" data-m="-"><span class="mid"><b>No machine</b><span class="s">Issue without a machine</span></span></button>'
        + list.slice(0, 80).map(function (m, i) {
          return '<button type="button" class="row" data-m="' + i + '"><span class="mid"><b>' + esc(m.name) + '</b>'
            + '<span class="s">' + esc([m.machine_no, m.unit].filter(Boolean).join(' · ')) + '</span></span><span class="chev">›</span></button>';
        }).join('');
      [].forEach.call(rec.body.querySelectorAll('[data-m]'), function (b) {
        b.addEventListener('click', function () {
          var v = b.getAttribute('data-m');
          MI.d.mach = v === '-' ? null : (function (m) { return m ? { name: m.name, no: m.machine_no || '' } : null; })(list[+v]);
          saveDraft(); closeSheet(rec); go('issue', true);
        });
      });
    };
    loadMachines().then(draw, function () { draw(); });
    rec.body.querySelector('#mq').addEventListener('input', draw);
  }
  /* the Lot Card: the saved Trims lot cards, and another one may be typed unless the Admin locked it */
  function lotSheet(after) {
    var savedOnly = !!(MI.cfg && MI.cfg.lotSavedOnly);
    var rec = openSheet('Lot Card No.',
      (savedOnly ? '' : '<div class="grp" style="margin-top:8px"><label class="row"><span class="l">Type a Lot Card</span>'
        + '<input class="v" id="lotIn" placeholder="e.g. LOT-1234" value="' + esc(MI.d.lot || '') + '" autocomplete="off"></label></div>')
      + '<div class="sec">Saved Lot Cards</div><div class="search"><span style="opacity:.5">🔍</span><input id="lq" type="search" placeholder="Search a saved Lot Card" autocomplete="off" data-no-caps></div>'
      + '<div class="grp plist" id="llist" style="margin-top:8px"><div class="empty"><span class="spin"></span>Loading…</div></div>'
      + (savedOnly ? '<div class="sec f">The Admin has set: only a SAVED Lot Card may be used.</div>'
                   : '<div class="sec f">A Lot Card that is not in the list can be typed above.</div>')
      + (MI.admin ? '<button type="button" class="btn gray" id="lotRule" style="margin-top:14px">Admin: ' + (savedOnly ? 'allow any typed Lot Card' : 'allow only saved Lot Cards') + '</button>' : ''), {
      right: savedOnly ? '' : 'Use',
      onOk: function (r) {
        var v = up((r.body.querySelector('#lotIn') || {}).value || '');
        if (!v) { toast('Type a Lot Card, or pick a saved one.', 'warn'); return; }
        MI.d.lot = v; saveDraft(); closeSheet(r); go('issue', true); if (after) after();
      }
    });
    var draw = function () {
      var q = up((rec.body.querySelector('#lq') || {}).value || '');
      var list = MI.lots.filter(function (l) { return !q || up(l.lotNo || l.lot_no || '').indexOf(q) >= 0 || up(l.orderNo || '').indexOf(q) >= 0; });
      rec.body.querySelector('#llist').innerHTML = list.slice(0, 60).map(function (l) {
        var no = l.lotNo || l.lot_no || '';
        return '<button type="button" class="row" data-l="' + esc(no) + '"><span class="mid"><b>' + esc(no) + '</b>'
          + '<span class="s">' + esc([l.orderNo ? 'Order ' + l.orderNo : '', l.partyName || l.buyerName || '', (l.lines || []).length ? (l.lines.length + ' item(s)') : ''].filter(Boolean).join(' · ')) + '</span></span><span class="chev">›</span></button>';
      }).join('') || '<div class="empty">' + (MI.lots.length ? 'Nothing matches.' : 'No saved Lot Card found.' + (savedOnly ? '' : ' Type the Lot Card above.')) + '</div>';
      [].forEach.call(rec.body.querySelectorAll('[data-l]'), function (b) {
        b.addEventListener('click', function () { MI.d.lot = up(b.getAttribute('data-l')); saveDraft(); closeSheet(rec); go('issue', true); if (after) after(); });
      });
    };
    loadLots().then(draw, function () { draw(); });
    var lq = rec.body.querySelector('#lq'); if (lq) lq.addEventListener('input', draw);
    var rule = rec.body.querySelector('#lotRule');
    if (rule) rule.addEventListener('click', async function () {
      var ok = await saveCfg({ lotSavedOnly: !savedOnly }, 'Only saved Lot Cards: ' + (savedOnly ? 'OFF' : 'ON'));
      if (ok) { closeSheet(rec); lotSheet(after); }
    });
  }

  /* ── SCAN (the camera) ───────────────────────────────────────────── */
  var SCAN = { stream: null, timer: null, video: null, canvas: null, busy: false };
  function stopScan() {
    if (SCAN.timer) { clearInterval(SCAN.timer); SCAN.timer = null; }
    try { if (SCAN.stream) SCAN.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    SCAN.stream = null; SCAN.video = null; SCAN.busy = false;
    var w = $('scanWrap'); if (w) w.remove();
  }
  function scanMsg(t, bad) {
    var m = document.querySelector('#scanWrap .msg');
    if (m) { m.innerHTML = esc(t); m.style.color = bad ? '#ff453a' : '#fff'; }
  }
  async function startScan() {
    if ($('scanWrap')) return;
    await loadItems();
    readStock().catch(function () {});
    var wrap = document.createElement('div');
    wrap.id = 'scanWrap';
    wrap.innerHTML = '<video playsinline muted autoplay></video><div class="scan-ov">'
      + '<div class="scan-top"><div class="t">Scan the item QR</div><button type="button" id="scX">Close</button></div>'
      + '<div class="scan-box"><div class="frame"></div></div>'
      + '<div class="scan-foot"><div class="msg">Hold the printed QR inside the square</div>'
      + '<div class="btns"><button type="button" id="scTorch" hidden>Light</button>'
      + '<button type="button" id="scManual" class="pri">Pick from Item Master</button></div></div></div>';
    document.body.appendChild(wrap);
    $('scX').addEventListener('click', stopScan);
    $('scManual').addEventListener('click', function () { stopScan(); itemSheet(); });
    SCAN.video = wrap.querySelector('video');
    SCAN.canvas = document.createElement('canvas');
    try {
      SCAN.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      SCAN.video.srcObject = SCAN.stream;
      await SCAN.video.play().catch(function () {});
      var tr = (SCAN.stream.getVideoTracks() || [])[0];
      if (tr && tr.getCapabilities && tr.getCapabilities().torch) {
        var tb = $('scTorch'); tb.hidden = false; var on = false;
        tb.addEventListener('click', function () { on = !on; try { tr.applyConstraints({ advanced: [{ torch: on }] }); } catch (e) {} });
      }
    } catch (e) {
      scanMsg('The camera could not be opened: ' + ((e && e.message) || e) + '. Use "Pick from Item Master".', true);
      return;
    }
    try { if (window.SarvQR && SarvQR.decoderReady) await SarvQR.decoderReady(); } catch (e) {}
    SCAN.timer = setInterval(tick, 220);
  }
  async function tick() {
    if (SCAN.busy || !SCAN.video || !SCAN.video.videoWidth) return;
    SCAN.busy = true;
    try {
      /* the gates' own call: the VIDEO is the source and our canvas is reused (SarvQR shrinks the
         frame itself, and a BarcodeDetector reads the video straight) */
      var txt = null;
      if (window.SarvQR && SarvQR.decode) txt = await SarvQR.decode(SCAN.video, SCAN.canvas);
      if (txt) await onScan(txt);
    } catch (e) { /* a frame that cannot be read is simply the next frame */ }
    SCAN.busy = false;
  }
  /* what a scanned code means: our item QR, an item code, or an item name */
  function itemOfScan(txt) {
    var p = null;
    try { p = (window.SarvQR && SarvQR.parse) ? SarvQR.parse(txt) : null; } catch (e) {}
    if (p && (p.t === 'ITM' || p.t === 'ITEM')) {
      var byId = p.i && MI.byId[p.i];
      if (byId) return byId;
      var byCode = p.c && MI.byCode[up(p.c)];
      if (byCode) return byCode;
      return { bad: 'This QR is for an item that is not in the Item Master any more' + (p.n ? ' (' + p.n + ')' : '') + '.' };
    }
    var raw = up(p && p.t === 'DOC' ? p.no : (p && p.t === 'TEXT' ? p.text : txt));
    if (MI.byCode[raw]) return MI.byCode[raw];
    var byName = MI.items.filter(function (i) { return up(i.name) === raw; });
    if (byName.length === 1) return byName[0];
    return { bad: 'This code is not an item QR of the Item Master.' };
  }
  async function onScan(txt) {
    var it = itemOfScan(txt);
    if (it && it.bad) { scanMsg(it.bad, true); try { navigator.vibrate && navigator.vibrate(60); } catch (e) {} return; }
    try { navigator.vibrate && navigator.vibrate([30, 40, 30]); } catch (e) {}
    stopScan();
    qtySheet(it, 'SCAN');
  }
  /* the Issue window of a scanned item: name + available stock + UOM, then the qty */
  function qtySheet(it, via) {
    var have = haveOf(it), mine = inListOf(it.id);
    var rec = openSheet('Item verified',
      '<div class="grp" style="margin-top:8px"><div class="item" style="padding:14px">'
      + '<div class="nm">' + esc(it.name) + (it.category ? '<span class="tagcat' + (isLotItem(it) ? ' lot' : '') + '">' + esc(up(it.category)) + '</span>' : '') + '</div>'
      + '<div class="sub">' + esc([it.description, it.make, it.item_code].filter(Boolean).join(' · ')) + '</div>'
      + '<div class="stk">' + (MI.stockOk ? 'Available in ' + esc(lab(MI.store)) + ': <b>' + esc(nNum_(have - mine)) + '</b> ' + esc(it.uom || '') : 'Reading the stock…') + '</div>'
      + '</div></div>'
      + '<div class="grp" style="margin-top:12px"><label class="row req"><span class="l">Issue Qty</span>'
      + '<input class="v" id="q" type="number" inputmode="decimal" step="any" min="0" placeholder="0" autocomplete="off"></label>'
      + '<div class="row"><span class="l">UOM</span><span class="v set">' + esc(it.uom || '-') + '</span></div></div>'
      + '<div class="err" id="qe"></div>', {
      right: 'Add',
      onOk: function (r) {
        var q = pNum(r.body.querySelector('#q').value);
        if (!(q > 0)) { var e = r.body.querySelector('#qe'); e.textContent = 'Type the issue quantity.'; e.classList.add('on'); return; }
        closeSheet(r);
        var row = MI.d.rows.filter(function (x) { return x.id === it.id; })[0];
        if (row) { row.qty = String(pNum(row.qty) + q); toast(esc(it.name) + ': quantity added.'); }
        else MI.d.rows.push({ id: it.id, it: it, qty: String(q), wt: '', via: via || 'SCAN' });
        saveDraft();
        go('issue', true);
        afterAddSheet();
      }
    });
    setTimeout(function () { var i = rec.body.querySelector('#q'); if (i) i.focus(); }, 350);
    if (!MI.stockOk) readStock().then(function () {
      var s = rec.body.querySelector('.stk');
      if (s) s.innerHTML = 'Available in ' + esc(lab(MI.store)) + ': <b>' + esc(nNum_(haveOf(it) - inListOf(it.id))) + '</b> ' + esc(it.uom || '');
    }, function () {});
  }
  /* after an item is added by scanning: add another, or carry on */
  function afterAddSheet() {
    var rec = openSheet('Added · ' + MI.d.rows.length + ' item' + (MI.d.rows.length > 1 ? 's' : ''),
      '<div class="big-btns" style="padding:12px 14px 4px">'
      + '<button type="button" class="bb" data-a="manual"><span class="ic">' + ICON.manual + '</span><span><b>Manual Issue</b><span>Add the next item from the Item Master</span></span><span class="arw">›</span></button>'
      + '<button type="button" class="bb go" data-a="scan"><span class="ic">' + ICON.scan + '</span><span><b>Scan Issue</b><span>Scan the next item\'s QR</span></span><span class="arw">›</span></button>'
      + '</div><button type="button" class="btn sec2" data-a="done">Done · go to the issue</button>', {});
    rec.body.querySelector('[data-a="manual"]').addEventListener('click', function () { closeSheet(rec); itemSheet(); });
    rec.body.querySelector('[data-a="scan"]').addEventListener('click', function () { closeSheet(rec); startScan(); });
    rec.body.querySelector('[data-a="done"]').addEventListener('click', function () { closeSheet(rec); go('issue', true); });
  }

  /* ── SUBMIT (the ERP's own save) ─────────────────────────────────── */
  function showErr(m) { var e = $('err'); if (!e) return; e.innerHTML = m || ''; e.classList.toggle('on', !!m); if (m) e.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  async function submit() {
    if (MI.busy) return;
    var d = MI.d;
    showErr('');
    // an earlier Submit that got NO reply: the engine checks whether it was saved after all
    try { if (typeof sarvSaveLostCheck_ === 'function' && await sarvSaveLostCheck_('MI_OUT')) return; } catch (e) {}
    if (!d.rows.length) return showErr('Add at least one item.');
    var bad = d.rows.filter(function (r) { return !(pNum(r.qty) > 0); });
    if (bad.length) return showErr('Type the issue quantity for: ' + esc(bad.map(function (r) { return r.it.name; }).join(', ')));
    if (!d.emp) return showErr('Choose the Receiver.');
    if (lotNeeded() && !d.lot) { lotSheet(function () { submit(); }); return; }
    if (MI.cfg.lotSavedOnly && lotNeeded() && d.lot) {
      await loadLots();
      var okLot = MI.lots.some(function (l) { return up(l.lotNo || l.lot_no || '') === up(d.lot); });
      if (!okLot) return showErr('Only a SAVED Lot Card may be used (the Admin has set that). ' + esc(d.lot) + ' is not in the list.');
    }
    // the stock, as this page knows it (the SERVER checks it again and refuses a negative balance)
    if (MI.stockOk) {
      var short = [];
      d.rows.forEach(function (r) { var left = haveOf(r.it) - inListOf(r.it.id); if (left < 0) short.push(r.it.name + ' (short by ' + nNum_(-left) + ' ' + (r.it.uom || '') + ')'); });
      if (short.length) return showErr('Not enough stock in ' + esc(lab(MI.store)) + ': ' + esc(short.join(', ')));
    }
    var sign = await sarvSubmitPinGate_('Submit Issue · ' + lab(MI.store), 'Submit');
    if (!sign) return;
    MI.busy = true;
    var btn = document.querySelector('[data-act="submit"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    try {
      var cfgS = sarvStoreCfg_();
      var head = {
        entry_type: 'ISSUE', outward_date: today_(),
        party_name: 'SARV INDIA HOME FURNISHING ' + cfgS.unit, location: cfgS.unitNo, transport: 'BY HAND',
        nature_of_dispatch: 'CONSUMABLE',
        receiver_name: d.emp.person_name, receiver_emp_code: d.emp.emp_code,
        receiver_designation: d.emp.designation || null, receiver_department: d.emp.department || null,
        lot_no: d.lot || null,
        notes: (d.rem || '') + (d.rem ? ' · ' : '') + 'Material Issue app' + (d.rows.some(function (r) { return r.via === 'SCAN'; }) ? ' (QR scan)' : ''),
        store: sarvHasStoreCol ? MI.store : undefined
      };
      if (head.store === undefined) delete head.store;
      var lines = d.rows.map(function (r) {
        return { item_id: r.it.id, qty: pNum(r.qty), uom: r.it.uom || null, weight: 0,
          lot_no: d.lot || null, machine_name: d.mach ? d.mach.name : null, machine_no: d.mach ? (d.mach.no || null) : null, weight_unit: null };
      });
      var prefix = SARV_DOC_NO_CFG.ISSUE.prefix();
      var saved = await sarvAtomicSave_('store_outward_save', 'MI_OUT', null, prefix, head, lines);
      var no = saved.no, id = saved.row.id;
      try { sarvSaveKeyDrop_('MI_OUT'); } catch (e) {}
      // the bill PDF, the same builder the ERP uses
      var dd = { outwardNo: no, entryType: 'ISSUE', date: head.outward_date, natureOfDispatch: 'CONSUMABLE',
        partyName: head.party_name, location: head.location, targetReturnDate: '', transport: 'BY HAND', gatePass: '',
        lotNo: d.lot || '', receiverName: d.emp.person_name, designation: d.emp.designation || '', department: d.emp.department || '',
        remarks: head.notes, trimsLot: null, issuer: null, store: MI.store };
      var rows = d.rows.map(function (r) {
        return { itemName: r.it.name, itemDesc: r.it.description || '', make: r.it.make || '', category: r.it.category || '',
          machineName: d.mach ? d.mach.name : '', machineNo: d.mach ? (d.mach.no || '') : '', lotLine: false,
          qty: pNum(r.qty), qtyUom: r.it.uom || '', weight: 0, wUnit: '', itemId: r.it.id, issueLotNo: d.lot || '', trimsSheetOrder: '' };
      });
      var pdfs = null;
      try { sarvPendingStoreSign = sign; pdfs = await generateStorePdfs('OUTWARD', dd, rows, id, null, { images: [] }); }
      catch (e) { console.warn('[MI] PDF:', e); toast('Issue ' + esc(no) + ' is saved, but its PDF could not be built. Use ERP › Print History › Make PDF.', 'warn'); }
      MI.stockOk = false; readStock().catch(function () {});
      MI.d = newDraft(); dropDraft();
      doneSheet(no, pdfs);
    } catch (e) {
      showErr('Not saved: ' + esc((e && e.message) || e));
    } finally {
      MI.busy = false;
      var b2 = document.querySelector('[data-act="submit"]');
      if (b2) { b2.disabled = false; b2.textContent = 'Submit Issue'; }
    }
  }
  function doneSheet(no, pdfs) {
    go('home');
    var pdf = pdfs && (pdfs.SINGLE || pdfs.TWO_PAGE);
    var rec = openSheet('Issue saved',
      '<div class="large" style="padding-top:4px"><h1>' + esc(no) + '</h1><p>' + esc(lab(MI.store)) + ' · the material is issued and the stock is updated.</p></div>'
      + (pdf && pdf.blob ? '<button type="button" class="btn" id="pOpen">Open the Issue bill (PDF)</button>'
                         : '<div class="sec f">The bill PDF was not built here. Open ERP › Print History and press Make PDF.</div>')
      + '<button type="button" class="btn sec2" id="pNew">New issue</button>'
      + '<button type="button" class="btn gray" id="pHome">Home</button>', { left: 'Close' });
    var open = rec.body.querySelector('#pOpen');
    if (open) open.addEventListener('click', function () {
      try {
        var u = URL.createObjectURL(pdf.blob);
        if (window.sarvOpenPdf) sarvOpenPdf(u, no + '.pdf'); else window.open(u, '_blank');
      } catch (e) { toast('Could not open the PDF.', 'error'); }
    });
    rec.body.querySelector('#pNew').addEventListener('click', function () { closeSheet(rec); go('issue'); addSheet(); });
    rec.body.querySelector('#pHome').addEventListener('click', function () { closeSheet(rec); go('home'); });
  }

  /* ── start ───────────────────────────────────────────────────────── */
  function storeFromHash_() {
    var m = /store=(?:STORE\s*)?([12])/i.exec(decodeURIComponent((location.hash || '').replace(/^#/, '')));
    return m ? 'STORE ' + m[1] : '';
  }
  function paintStoreLook(st) {
    var n = st === 'STORE 1' ? 1 : 2, c = n === 1 ? ['#0A84FF', 'rgba(10,132,255,.14)'] : ['#F97316', 'rgba(249,115,22,.16)'];
    var r = document.documentElement.style;
    r.setProperty('--tint', c[0]); r.setProperty('--tint-bg', c[1]);
    document.title = 'Store ' + n + ' Material Issue';
  }
  async function start() {
    try {
      if (typeof SARV_GATE === 'undefined') return fail('Cannot open', 'sso-gate.js did not load.');
      var h0 = storeFromHash_();
      await SARV_GATE.boot({ url: SUPABASE_URL, key: SUPABASE_ANON_KEY, app: h0 ? APP_KEY[h0] : null,
        label: h0 ? lab(h0) + ' Material Issue' : 'Material Issue' });
    } catch (e) { return; }
    if (!SB_READY) return fail('Not configured', 'The Supabase URL / key is not set.');
    await waitFor(function () { return !!sarvCurrentUser || !!sarvCurrentRole; }, 4000);
    var want = storeFromHash_(), mine = '';
    try { mine = (await sarvUserStore_()) || ''; } catch (e) {}
    if (!want) {
      var cand = ['STORE 1', 'STORE 2'].filter(function (x) { return SARV_GATE.can(APP_KEY[x]); });
      if (!cand.length) return fail('No access', 'Material Issue is switched off for your login. Ask the Admin (Users › Manage access).');
      want = cand.indexOf(mine) >= 0 ? mine : cand[0];
    }
    MI.store = want;
    paintStoreLook(want);
    sarvSetStore(MI.store);
    if (!(await sarvCheckStoreCol_())) return fail('Not ready', 'Material Issue needs sql/STORE1_MIGRATION.sql to be run first.');
    try { MI.admin = (typeof isAdmin === 'function' && isAdmin()) || SARV_GATE.hasRole('ADMIN_PIN'); } catch (e) { MI.admin = false; }
    try { MI.incharge = SARV_GATE.hasRole('USER_IC_PIN'); } catch (e) { MI.incharge = false; }
    MI.d = newDraft();
    await loadCfg();
    go('home');
    // the masters and the stock in the background, so the first tap is instant
    loadItems().then(function () { loadDraft(); if (MI.d.rows.length) go(MI.tab, true); return readStock(); }).catch(function (e) { console.warn('[MI]', e); });
    loadEmps().catch(function () {});
    window.addEventListener('hashchange', function () {
      var n = storeFromHash_();
      if (!n || n === MI.store) return;
      if (!SARV_GATE.can(APP_KEY[n])) return fail('No access', lab(n) + ' Material Issue is switched off for your login.');
      MI.store = n; paintStoreLook(n); sarvSetStore(n);
      MI.stock = {}; MI.stockOk = false; MI.machines = []; MI.d = newDraft();
      go('home'); readStock().catch(function () {});
    });
  }

  /* what the QR Studio (mi-qr.js) uses of this page */
  window.SarvMI = { MI: MI, esc: esc, up: up, pNum: pNum, nNum_: nNum_, $: $, toast: toast, lab: lab,
    openSheet: openSheet, closeSheet: closeSheet, closeAllSheets: closeAllSheets, askAdminPin: askAdminPin,
    saveCfg: saveCfg, loadItems: loadItems, loadCfg: loadCfg, readStock: readStock, haveOf: haveOf,
    itemSub: itemSub, go: go, navBar: navBar, addItem: addItem, DEF_CFG: DEF_CFG };
  /* the inner parts the tests drive (nothing else should use them) */
  window.SarvMaterialIssue = { _mi: MI, start: start,
    _t: { isLotItem: isLotItem, lotNeeded: lotNeeded, itemOfScan: itemOfScan, newDraft: newDraft, saveDraft: saveDraft,
      loadDraft: loadDraft, dropDraft: dropDraft, storeFromHash_: storeFromHash_, submit: submit, screenHome: screenHome,
      screenIssue: screenIssue, rowHtml: rowHtml, qtySheet: qtySheet, itemSheet: itemSheet, empSheet: empSheet,
      lotSheet: lotSheet, addSheet: addSheet, home: home, act: act, inListOf: inListOf, HOME_BTNS: HOME_BTNS } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
