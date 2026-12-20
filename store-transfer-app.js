/* ════════════════════════════════════════════════════════════════════════
   STORE INTER-TRANSFER, the page   (store-transfer.html + this file, 2026-12-12; replaces the popup of store-intertransfer.js)
   ────────────────────────────────────────────────────────────────────────
   One mobile (iOS look) page for Send / Receive / Track. Opened from the launcher (app key HOME_STORE_TRANSFER) and from the ERP sidebar
   (Store 1 / Store 2 › Store Inter-Transfer, an iframe: store-transfer.html#store=STORE 1). Access = the Admin's row "Store Inter-Transfer"
   (Tab Visibility / Manage access); the page checks it through SARV_GATE.boot (no login form here).

   The work is the same as before and is done by the ERP's own engine, which this page loads (series-cfg.js + store-core.js: nextNo,
   sarvAtomicSave_, sarvSubmitPinGate_, generateStorePdfs, the number series and the PDF layout), so a Transfer made here is the very same
   Store record / bill as one made in the ERP:
     SEND     an OUTWARD (Nature of Dispatch Transfer, party = the other unit) numbered in the store's Inter-Transfer series; that number is the
              Store Gate Pass No. the gates track. The bill PDF (Receiver Copy, with its gate QR) is made on Submit.
     RECEIVE  an INWARD NB (Nature of Inward Transfer) against a Transfer the other store sent, allowed only when the gate-in is recorded
              (gate_transfer_list). Its bill carries NO QR.
     TRACK    every Transfer of both stores with its pipeline Store X -> Gate X -> Gate Y -> Store Y.
   A Store Inter-Transfer is known by what it IS (Nature Transfer + the note "Inter-Transfer ..."), never by the text of its number: the Admin can
   change the series in Number Series.
   ════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var KEY_OUT = 'TGO', KEY_IN = 'TGI';
  var NOTE_OUT = '%Inter-Transfer %', NOTE_IN = '%Inter-Transfer received%';
  var ST = { cats: [], tab: 'send', store: '', canSwitch: false, items: [], stock: {}, stockOk: false, emps: [], pend: [], gate: {}, gateNote: '', busy: false, veh: [], ready: false,
    d: null, sel: null, trk: { dir: 'ALL', st: 'ALL', q: '', rows: [] }, readyCount: 0 };

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function other(s) { return s === 'STORE 1' ? 'STORE 2' : 'STORE 1'; }
  function party(s) { return 'SARV INDIA HOME FURNISHING ' + SARV_STORES[s].unit; }
  function loc(s) { return 'PANIPAT ' + SARV_STORES[s].unitNo; }
  function lab(s) { return sarvStoreLabel(s).toUpperCase(); }
  function tok() { try { return localStorage.getItem(SARV_SSO_TOKEN_KEY) || ''; } catch (e) { return ''; } }
  function sentence(s) { return String(s == null ? '' : s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&quot;/g, '"'); }
  var STAMP = function (v) { var d = new Date(v); if (!v || isNaN(d.getTime())) return ''; var z = function (n) { return String(n).padStart(2, '0'); }; return z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); };
  var WUNITS = ['KGS', 'GMS', 'LBS'];
  function toKg(w, u) { w = pNum(w); u = String(u || 'KGS').toUpperCase(); return u === 'GMS' ? w / 1000 : u === 'LBS' ? w * 0.45359237 : w; }
  var ICON = {
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l18-8-8 18-2-8-8-2z"/></svg>',
    recv: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0l-4-4m4 4l4-4"/><path d="M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2"/></svg>',
    track: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="2.2"/><circle cx="18" cy="18" r="2.2"/><path d="M8 6h6a3 3 0 010 6H10a3 3 0 000 6h6"/></svg>',
    report: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h8l4 4v14H7z"/><path d="M15 3v4h4"/><path d="M10 12h6M10 16h6M10 8h2"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8e8e93" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>'
  };

  /* ── iOS pieces: toast, sheet, picker ───────────────────────────────── */
  function toast(msg, kind) {
    var host = $('toasts'), el = document.createElement('div');
    el.className = 'toast ' + (kind === 'error' ? 'error' : kind === 'warn' ? 'warn' : '');
    el.innerHTML = msg; host.appendChild(el);
    setTimeout(function () { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; setTimeout(function () { el.remove(); }, 320); }, kind === 'error' ? 6500 : 4200);
  }
  window.showToast = toast;   // the engine's own messages (store-core.js) use the same banner
  var SHEETS = [];
  function openSheet(title, bodyHtml, o) {
    o = o || {};
    var bd = document.createElement('div'); bd.className = 'shd';
    var sh = document.createElement('div'); sh.className = 'sheet';
    sh.innerHTML = '<div class="gr"></div><div class="sh"><button type="button" data-x="1">' + esc(o.left || 'Cancel') + '</button><div class="st">' + esc(title) + '</div>'
      + (o.right ? '<button type="button" class="r" data-ok="1">' + esc(o.right) + '</button>' : '<span style="min-width:60px"></span>') + '</div><div class="sb">' + bodyHtml + '</div>';
    document.body.appendChild(bd); document.body.appendChild(sh);
    var rec = { bd: bd, sh: sh, o: o };
    SHEETS.push(rec);
    requestAnimationFrame(function () { bd.classList.add('on'); sh.classList.add('on'); });
    bd.addEventListener('click', function () { if (!o.locked) closeSheet(rec); });
    sh.querySelector('[data-x]').addEventListener('click', function () { closeSheet(rec); });
    if (o.right) sh.querySelector('[data-ok]').addEventListener('click', function () { if (o.onOk) o.onOk(rec); });
    rec.body = sh.querySelector('.sb');
    return rec;
  }
  function closeSheet(rec) {
    rec = rec || SHEETS[SHEETS.length - 1]; if (!rec) return;
    var i = SHEETS.indexOf(rec); if (i >= 0) SHEETS.splice(i, 1);
    rec.bd.classList.remove('on'); rec.sh.classList.remove('on');
    setTimeout(function () { rec.bd.remove(); rec.sh.remove(); }, 330);
    if (rec.o.onClose) rec.o.onClose();
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && SHEETS.length && !SHEETS[SHEETS.length - 1].o.locked) closeSheet(); });
  /* a searchable list in a sheet: rows [{k, t, s, tag}], onPick(row) */
  function pickSheet(title, rows, onPick, placeholder) {
    var rec = openSheet(title, '<div class="search" style="margin-bottom:10px">' + ICON.search + '<input type="search" autocomplete="off" placeholder="' + esc(placeholder || 'Search') + '"></div><div class="grp plist"></div>');
    var inp = rec.body.querySelector('input'), box = rec.body.querySelector('.plist');
    function draw() {
      var q = inp.value.trim(), list = rows.filter(function (r) { return !q || sarvSearchMatch([r.t, r.s, r.k], q); }), more = list.length - 60;
      box.innerHTML = list.slice(0, 60).map(function (r, i) {
        return '<button type="button" class="row" data-i="' + rows.indexOf(r) + '"><span class="mid"><b>' + esc(r.t) + '</b>' + (r.s ? '<span class="s">' + esc(r.s) + '</span>' : '') + '</span>' + (r.tag ? '<span class="v">' + esc(r.tag) + '</span>' : '') + '</button>';
      }).join('') + (more > 0 ? '<div class="row"><span class="hint">' + more + ' more: type to narrow the list</span></div>' : '') + (list.length ? '' : '<div class="row"><span class="hint">Nothing matches.</span></div>');
    }
    inp.addEventListener('input', draw); draw();
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-i]'); if (!b) return;
      var r = rows[+b.getAttribute('data-i')]; closeSheet(rec); onPick(r);
    });
    setTimeout(function () { try { inp.focus(); } catch (e) { } }, 350);
    return rec;
  }

  /* ── engine data ────────────────────────────────────────────────────── */
  async function loadItems() {
    if (ST.items.length) return;
    ST.items = (await fetchAllRows('items', '*', 'name')).filter(function (i) { return i.is_active !== false; });
  }
  /* MACHINE NO. (2026-12-14): an item that is not a fabric may carry the machine it goes for, OPTIONAL, picked from the Machine Master (the
     sending store's unit: Store 1 = Unit-1, Store 2 = Unit-2; a machine with no unit is offered too). Saved on the line as machine_name +
     machine_no; the bill's Machine column prints "NAME / NO.". A fabric item has its LOT NO. there instead (the bill's column then reads Lot No.). */
  var mchOf = function (m) { return { name: String(m.machine_name || '').trim(), no: String(m.machine_no || '').trim() }; };
  var mchLab = function (m) { return m ? (m.no ? m.name + ' | ' + m.no : m.name) : ''; };
  async function loadMachines() {
    var unit = ST.store === 'STORE 1' ? 'Unit-1' : ST.store === 'STORE 2' ? 'Unit-2' : '';
    if (ST.machUnit === unit && ST.machines) return;
    var q = await SB.from('machines').select('machine_name,machine_no,unit,is_active').order('machine_name');
    if (q.error) throw q.error;
    var seen = {};
    ST.machines = (q.data || []).filter(function (m) { return m && m.is_active !== false && String(m.machine_name || '').trim() && (!m.unit || !unit || m.unit === unit); })
      .map(mchOf).filter(function (m) { var k = mchLab(m).toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; });
    ST.machUnit = unit;
  }
  async function loadEmps() {
    if (ST.emps.length) return;
    var list = (typeof sarvEmployeeCatalog !== 'undefined' && sarvEmployeeCatalog.length) ? sarvEmployeeCatalog : await fetchAllRows('employees', '*', 'emp_code');
    ST.emps = (list || []).filter(function (e) { return e && e.emp_code && e.person_name && e.is_active !== false; });
  }
  function empLabel(e) { return String(e.person_name || '').trim() + ' (' + String(e.emp_code || '').trim() + ')'; }
  function readStock() { if (!ST.stockP) ST.stockP = readStock_().finally(function () { ST.stockP = null; }); return ST.stockP; }
  async function readStock_() {
    var s = ST.store, acc = {}; ST.stockOk = false;
    var r = await Promise.all([
      fetchAllRows('inward_lines', 'item_id,qty', 'id', function (q) { return q.eq('store', s); }, { live: true }),
      fetchAllRows('outward_lines', 'item_id,qty', 'id', function (q) { return q.eq('store', s); }, { live: true })]);
    r[0].forEach(function (l) { acc[l.item_id] = (acc[l.item_id] || 0) + pNum(l.qty); });
    r[1].forEach(function (l) { acc[l.item_id] = (acc[l.item_id] || 0) - pNum(l.qty); });
    if (s === ST.store) { ST.stock = acc; ST.stockOk = true; }
  }
  async function loadVehicles() {
    var q = await SB.from('outward_entries').select('transport,created_at').eq('nature_of_dispatch', 'Transfer').ilike('notes', NOTE_OUT).not('transport', 'is', null).order('created_at', { ascending: false }).limit(600);
    var seen = {}, list = [];
    (q.error ? [] : (q.data || [])).forEach(function (r) { var v = String(r.transport || '').trim().toUpperCase().replace(/ {2,}/g, ' '); if (v && !seen[v]) { seen[v] = 1; list.push(v); } });
    if (!seen['BY HAND']) list.push('BY HAND');
    ST.veh = list;
  }
  function newDraft() { return { inv: '', invAuto: false, date: today(), emp: null, veh: '', rem: '', rows: [], gate: null }; }
  /* GATE OUT ENTRY → TRANSFER (2026-12-20): the ERP Gate Entry Board's "Make Outward / Transfer" (Nature = Transfer) leaves the gate entry's details in localStorage
     sarv_tf_gate_v1 and opens this page (or tells an open one with postMessage 'sarv-tf-gate'). The Send form then holds the vehicle, a remark with the gate remarks /
     approver / items, the receiver when the gate's Person is an Employee Master name, and d.gate = the gate entry, which saveSend writes into outward_entries.gate_out_no
     (the card leaves the board). Read once, valid 15 minutes, only for the store of this page. The items are still chosen from the Item Master by the user. */
  function takeGate_() {
    var raw = null, p = null;
    try { raw = localStorage.getItem('sarv_tf_gate_v1'); p = raw ? JSON.parse(raw) : null; } catch (e) { p = null; }
    if (!p || !p.no) return false;
    if (Date.now() - (+p.at || 0) > 15 * 60000) { try { localStorage.removeItem('sarv_tf_gate_v1'); } catch (e) { } return false; }
    if (p.store && ST.store && p.store !== ST.store) return false;   // for the other store's page (its own page takes it)
    try { localStorage.removeItem('sarv_tf_gate_v1'); } catch (e) { }
    var d = ST.d || (ST.d = newDraft());
    d.gate = p;
    if (p.vehicle) d.veh = String(p.vehicle).toUpperCase();
    d.rem = p.note || d.rem;
    go('send', false);
    // the receiver: the gate's Person Name when it is an employee of the Employee Master (exact name, one match)
    if (p.person && !d.emp) loadEmps().then(function () {
      var k = String(p.person).replace(/\s*\(.*\)\s*$/, '').trim().toUpperCase().replace(/\s+/g, ' ');
      var hit = ST.emps.filter(function (e) { return String(e.person_name || '').trim().toUpperCase().replace(/\s+/g, ' ') === k; });
      if (hit.length === 1 && ST.d === d && !d.emp) { d.emp = hit[0]; if (ST.tab === 'send') paintSend(); }
    }).catch(function () { });
    toast('Gate Out entry <b>' + esc(p.no) + '</b> is loaded: vehicle and the gate note are filled. Add the items, choose the receiver and Submit.', 'success');
    return true;
  }
  window.addEventListener('message', function (ev) { if (ev && ev.data && ev.data.type === 'sarv-tf-gate' && ev.origin === location.origin) takeGate_(); });
  /* ERP Gate Entry Board › Transfers · incomplete: open the Receive / Track tab (localStorage sarv_tf_open_v1 {at, store, tab, no}, read once, valid 5 minutes) */
  function takeOpen_() {
    var raw = null, p = null;
    try { raw = localStorage.getItem('sarv_tf_open_v1'); p = raw ? JSON.parse(raw) : null; } catch (e) { p = null; }
    if (!p || !p.tab) return false;
    if (Date.now() - (+p.at || 0) > 5 * 60000) { try { localStorage.removeItem('sarv_tf_open_v1'); } catch (e) { } return false; }
    if (p.store && ST.store && p.store !== ST.store) return false;
    try { localStorage.removeItem('sarv_tf_open_v1'); } catch (e) { }
    go(p.tab === 'recv' ? 'recv' : p.tab === 'track' ? 'track' : 'send', true);
    return true;
  }
  window.addEventListener('message', function (ev) { if (ev && ev.data && ev.data.type === 'sarv-tf-open' && ev.origin === location.origin) takeOpen_(); });
  /* INVOICE NO. (2026-12-17): a Transfer with a FABRIC line takes the Invoice No. BY HAND (the fabric invoice numbers are their own series); any other Transfer gets
     the NEXT SERIAL of this store's non-fabric Transfers filled in (the highest all-digit Invoice No. among its Transfers that have no fabric line, + 1; Store 1 and
     Store 2 each count on their own), and it can be edited. d.invAuto = the box still holds the number we filled; typing makes it the user's own. Adding a
     fabric line takes our number out again; removing the last fabric line puts the serial back (only into an empty / auto box). */
  var hasFabRow = function (d) { return d.rows.some(function (r) { return r.fab; }); };
  async function invLoad() {
    var store = ST.store;
    if (ST.invNext && ST.invNext.store === store && Date.now() - ST.invNext.at < 20000) return ST.invNext;
    var q = await SB.from('outward_entries').select('gate_pass_no,outward_lines(items(category))').eq('store', store).eq('nature_of_dispatch', 'Transfer').ilike('notes', NOTE_OUT).order('id', { ascending: false }).limit(500);
    if (q.error) throw q.error;
    var mx = 0;
    (q.data || []).forEach(function (o) {
      var no = String(o.gate_pass_no || '').trim(); if (!/^[0-9]{1,7}$/.test(no)) return;
      var cats = (o.outward_lines || []).map(function (l) { return String((l.items && l.items.category) || '').trim(); });
      // a Transfer counts only when its lines are known (at least one item with a category) and none is a FABRIC: the earliest Transfers, made before the
      // fabric invoices had their own series, and Transfers of items without a category are left out
      if (cats.some(function (c) { return /FABRIC/i.test(c); }) || !cats.some(function (c) { return c; })) return;
      if (+no > mx) mx = +no;
    });
    return (ST.invNext = { store: store, n: mx + 1, at: Date.now() });
  }
  function invApply(d) {
    var inp = $('fInv'); if (!inp || ST.tab !== 'send') return;
    if (hasFabRow(d)) {
      if (d.invAuto) { d.inv = ''; d.invAuto = false; inp.value = ''; }
      inp.placeholder = 'Required: type the Fabric invoice no.'; return;
    }
    inp.placeholder = 'Next serial is filled; you can edit it';
    if (d.inv && !d.invAuto) return;   // the user's own number
    invLoad().then(function (n) {
      var i2 = $('fInv'); if (!i2 || ST.tab !== 'send' || ST.d !== d || hasFabRow(d) || (d.inv && !d.invAuto)) return;
      d.inv = String(n.n); d.invAuto = true; i2.value = d.inv;
    }).catch(function () { });
  }

  /* ── shell ──────────────────────────────────────────────────────────── */
  function shell() {
    $('app').innerHTML =
      '<div class="nav"><div class="nav-top"><button type="button" class="nbtn" id="bkBtn" title="Back">' + ICON.back + '</button>'
      + '<div class="t" id="navT">Inter-Transfer</div><button type="button" class="nbtn" id="rfBtn" title="Refresh">' + ICON.refresh + '</button></div></div>'
      + '<div class="large"><h1 id="bigT">Send</h1><p id="bigS"></p></div>'
      + '<div id="view"></div>'
      + '<div class="tabbar"><div class="in">'
      + '<button type="button" class="tab" data-tab="send">' + ICON.send + 'Send</button>'
      + '<button type="button" class="tab" data-tab="recv">' + ICON.recv + 'Receive<span class="bg" id="rcBadge" style="display:none"></span></button>'
      + '<button type="button" class="tab" data-tab="track">' + ICON.track + 'Track</button>'
      + '<button type="button" class="tab" data-tab="report">' + ICON.report + 'TF Report</button></div></div>';
    [].forEach.call(document.querySelectorAll('[data-tab]'), function (b) { b.addEventListener('click', function () { if (ST.busy) return; var t = b.getAttribute('data-tab'); if (t === 'report') { if (window.SarvTf && SarvTf.openReport) SarvTf.openReport(); else toast('The report module did not load. Refresh the page.', 'error'); return; } go(t); }); });
    $('rfBtn').addEventListener('click', function () { if (!ST.busy) { ST.items = []; ST.stockOk = false; go(ST.tab, true); } });
    $('bkBtn').addEventListener('click', goBack);
    var inFrame = window.parent !== window;
    $('bkBtn').style.display = inFrame ? 'none' : '';
    $('navT').addEventListener('click', storeMenu);
  }
  function goBack() { if (SHEETS.length) return closeSheet(); if (history.length > 1) history.back(); else location.href = 'launcher.html'; }
  function storeMenu() {
    if (!ST.canSwitch) return;
    var rec = openSheet('Store', '<div class="grp">' + ['STORE 1', 'STORE 2'].map(function (s) {
      return '<button type="button" class="row" data-s="' + s + '"><span class="l">' + esc(lab(s) + ' · ' + SARV_STORES[s].unit) + '</span><span class="v">' + (s === ST.store ? '✓' : '') + '</span></button>';
    }).join('') + '</div>');
    rec.body.addEventListener('click', function (e) { var b = e.target.closest('[data-s]'); if (!b) return; closeSheet(rec); setStore(b.getAttribute('data-s')); });
  }
  function setStore(s) {
    ST.store = s; sarvSetStore(s); ST.items = []; ST.stock = {}; ST.stockOk = false; ST.d = newDraft(); ST.sel = null; ST.pend = []; ST.gate = {};
    go('send', true);
  }
  function go(tab, force) {
    ST.tab = tab; if (force) ST.tried = false;
    [].forEach.call(document.querySelectorAll('[data-tab]'), function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === tab); });
    var to = other(ST.store);
    $('bigT').textContent = tab === 'send' ? 'Send Transfer' : tab === 'recv' ? 'Receive' : 'Track';
    $('navT').innerHTML = esc(lab(ST.store).replace(/^STORE/, 'Store') + ' Inter-Transfer') + (ST.canSwitch ? ' <span style="font-size:12px;color:var(--sub)">▾</span>' : '');
    $('bigS').innerHTML = tab === 'send' ? 'From <b>' + esc(lab(ST.store)) + '</b> to <b>' + esc(lab(to)) + '</b>'
      : tab === 'recv' ? 'Sent by <b>' + esc(lab(to)) + '</b> to ' + esc(lab(ST.store)) : 'Every Transfer of both stores';
    window.scrollTo(0, 0);
    if (tab === 'send') paintSend(); else if (tab === 'recv') paintRecv(); else paintTrack();
  }
  function setBusy(on) { ST.busy = on; var b = document.querySelector('[data-submit]'); if (b) { b.disabled = on; if (on) { b.dataset.t = b.textContent; b.innerHTML = '<span class="spin" style="border-top-color:#fff;border-color:rgba(255,255,255,.35)"></span>Saving...'; } else if (b.dataset.t) b.textContent = b.dataset.t; } }
  function showErr(m) { var e = $('err'); if (!e) return toast(esc(m), 'error'); e.textContent = m; e.classList.toggle('on', !!m); if (m) e.scrollIntoView({ block: 'center', behavior: 'smooth' }); }

  /* ── SEND ───────────────────────────────────────────────────────────── */
  function paintSend() {
    var d = ST.d || (ST.d = newDraft()), from = ST.store, to = other(from), tot = 0;
    var rows = d.rows.map(function (r, i) {
      var have = pNum(ST.stock[r.it.id]), all = d.rows.reduce(function (a, x) { return a + (x.it.id === r.it.id ? pNum(x.qty) : 0); }, 0), after = have - all;
      return '<button type="button" class="item" data-edit="' + i + '"><span class="qty">' + esc(nNum_(r.qty)) + ' ' + esc(r.it.uom || '') + '</span><b>' + esc(r.it.name) + '</b>'
        + '<div class="sub">' + esc(itemSub2(r.it)) + (r.fab ? ' · Lot ' + esc(r.lot) : '') + (!r.fab && r.mach ? ' · Machine ' + esc(mchLab(r.mach)) : '') + (r.wt > 0 ? ' · Wt ' + esc(nNum_(r.wt)) + ' ' + esc(r.wu) : '') + '</div>'
        + (ST.stockOk ? '<div class="stk">Stock in ' + esc(lab(from)) + ': <b>' + esc(nNum_(have)) + '</b> → after this entry: <b class="' + (after < 0 ? 'neg' : '') + '">' + esc(nNum_(+after.toFixed(4))) + '</b></div>' : '') + '</button>';
    }).join('');
    var g = d.gate, gateCard = g
      ? '<div class="sec">Gate Out entry</div><div class="grp"><div class="item"><b>' + esc(g.no) + '</b> · ' + esc(g.party || '') + '<div class="sub">' + esc([g.items ? g.items + (g.qty ? ' (Qty ' + g.qty + ')' : '') : '', g.vehicle ? 'Vehicle ' + g.vehicle : '', g.driver ? 'Driver ' + g.driver : '', g.person ? 'Person ' + g.person : ''].filter(Boolean).join(' · ')) + '</div>'
        + '<div class="sub">Gate Item Remarks: ' + esc(g.remarks || '-') + '</div><div class="sub">Approved by ' + esc((g.approver || {}).name || '-') + ((g.approver || {}).desig ? ' (' + esc(g.approver.desig) + ')' : '') + '</div>'
        + '<div class="sub"><button type="button" class="pill" id="gateOff" style="margin-top:6px">Remove the gate link</button></div></div></div>'
      : '';
    $('view').innerHTML = gateCard +
      '<div class="sec">Transfer</div><div class="grp">'
      + '<div class="row"><span class="l">Entry Type</span><span class="v set" style="color:var(--tint);font-weight:600">TRANSFER TO ' + esc(lab(to)) + '</span></div>'
      + '<div class="row"><span class="l">Transfer No.</span><span class="v set" id="noV">(Auto on Submit)</span></div>'
      + '<label class="row req" id="rInv"><span class="l">Invoice No.</span><input class="v" id="fInv" maxlength="40" autocomplete="off" autocapitalize="characters" placeholder="Required" value="' + esc(d.inv) + '"></label>'
      + '<div class="row"><span class="l">Date</span><span class="v set" id="fDate">' + esc(STAMP(today() + 'T00:00:00').slice(0, 10)) + ' (today)</span></div>'
      + '<div class="row"><span class="l">From</span><span class="v">' + esc(lab(from) + ' · ' + party(from)) + '</span></div>'
      + '<div class="row"><span class="l">To</span><span class="v">' + esc(lab(to) + ' · ' + party(to)) + '</span></div>'
      + '<button type="button" class="row req" id="rWho"><span class="l">Receiver / Sent by</span><span class="v ' + (d.emp ? 'set' : '') + '">' + (d.emp ? esc(empLabel(d.emp)) : 'Choose') + '</span><span class="chev">›</span></button>'
      + '<label class="row req" id="rVeh"><span class="l">Vehicle / Transport</span><input class="v" id="fVeh" maxlength="60" autocomplete="off" autocapitalize="characters" placeholder="BY HAND if none" value="' + esc(d.veh) + '"></label>'
      + '</div>'
      + (ST.veh.length ? '<div class="sec f">Used before</div><div class="chips" style="padding-top:6px">' + ST.veh.slice(0, 10).map(function (v) { return '<button type="button" class="pill" data-veh="' + esc(v) + '">' + esc(v) + '</button>'; }).join('') + '</div>' : '')
      + '<div class="sec">Items (' + d.rows.length + ')</div><div class="grp">' + rows
      + '<button type="button" class="add" id="addIt"><span class="ic">+</span>Add item</button></div>'
      + (ST.stockOk ? '' : '<div class="sec f"><span class="spin"></span>Reading the stock of ' + esc(lab(from)) + '...</div>')
      + '<div class="sec">Remarks</div><div class="grp"><label class="row stack"><textarea class="v" id="fRem" rows="2" placeholder="Optional">' + esc(d.rem) + '</textarea></label></div>'
      + '<div class="err" id="err"></div>'
      + '<button type="button" class="btn" data-submit="1" id="subBtn">Submit Transfer</button>'
      + '<div class="sec f" style="margin-top:10px">The number above is the Store Gate Pass No. the gates use. ' + esc(lab(to)) + ' receives it afterwards from the Receive tab. No stock condition: the figures are shown for information.</div>';
    if ($('gateOff')) $('gateOff').addEventListener('click', function () { d.gate = null; paintSend(); });
    $('fInv').addEventListener('input', function () { d.inv = $('fInv').value.toUpperCase(); d.invAuto = false; });
    invApply(d);   // Fabric = by hand, anything else = the next serial (editable)
    $('fVeh').addEventListener('input', function () { d.veh = $('fVeh').value.toUpperCase(); });
    $('fRem').addEventListener('input', function () { d.rem = $('fRem').value; });
    [].forEach.call(document.querySelectorAll('[data-veh]'), function (b) { b.addEventListener('click', function () { d.veh = b.getAttribute('data-veh'); $('fVeh').value = d.veh; }); });
    $('rWho').addEventListener('click', function () { pickEmp(function (e) { d.emp = e; paintSend(); }); });
    $('addIt').addEventListener('click', function () { itemSheet(-1); });
    [].forEach.call(document.querySelectorAll('[data-edit]'), function (b) { b.addEventListener('click', function () { itemSheet(+b.getAttribute('data-edit')); }); });
    $('subBtn').addEventListener('click', saveSend);
    nextNo('TGOUT', from).then(function (n) { var e = $('noV'); if (e && ST.tab === 'send') e.textContent = n ? n : '(Auto on Submit)'; }).catch(function () { });
    if (!ST.tried && (!ST.items.length || !ST.stockOk || !ST.veh.length)) refreshSend();
  }
  async function refreshSend() {
    ST.tried = true;
    try {
      await Promise.all([loadItems(), loadEmps()]);
      if (!ST.stockOk) await readStock();
      if (!ST.veh.length) loadVehicles().then(softRepaint).catch(function () { });
    } catch (e) { toast('Stock / items could not be read: ' + esc(e.message || e), 'warn'); }
    softRepaint();
  }
  // never redraw under the cursor: the typed values are kept in the draft and show at the next redraw
  function softRepaint() { var ae = document.activeElement; if (ST.tab === 'send' && !SHEETS.length && !(ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))) paintSendKeep(); }
  function paintSendKeep() { var y = window.scrollY; paintSend(); window.scrollTo(0, y); }
  function pickEmp(cb) {
    loadEmps().then(function () {
      pickSheet('Employee', ST.emps.map(function (e) { return { t: empLabel(e), s: [e.designation, e.department].filter(Boolean).join(' · '), k: e.emp_code, e: e }; }), function (r) { cb(r.e); }, 'Search name or Emp Code');
    }).catch(function (e) { toast('The Employee Master could not be read: ' + esc(e.message || e), 'error'); });
  }
  /* add / edit one item row.  The item is chosen with CATEGORY BUTTONS (2026-12-13): FABRIC (the Fabric Master as "2.200 KG - MINK", only the unit of this
     store, sql/FABRIC_TRANSFER_ITEMS_MIGRATION.sql), PRINTING COLOR, PRINTING CHEMICAL, WASHING CHEMICAL, any button the Admin added, and OTHER CATEGORY
     (every Item Master category that has no button). A list shows the item name and its description / make / size, never the Item Code. A FABRIC item needs
     its LOT NO.: it is saved as the line's machine_no, which the Store bill prints in its Machine column. */
  var BASE_BTNS = ['FABRIC', 'BLANKET', 'PRINTING COLOR', 'PRINTING CHEMICAL', 'WASHING CHEMICAL'];
  var BTN_TITLE = { 'FABRIC': 'Fabric', 'BLANKET': 'Blanket', 'PRINTING COLOR': 'Printing Color', 'PRINTING CHEMICAL': 'Printing Chemical', 'WASHING CHEMICAL': 'Washing Chemical', 'OTHER': 'Other Category' };
  var catKey = function (c) { return String(c == null ? '' : c).replace(/\s+/g, ' ').trim().toUpperCase(); };
  function btnTitle(k) { return BTN_TITLE[k] || (k.charAt(0) + k.slice(1).toLowerCase()); }
  function shownCats() { var o = {}; BASE_BTNS.concat(ST.cats || []).forEach(function (k) { o[k] = 1; }); return o; }
  async function loadCats() {
    try {
      var q = await SB.from('app_settings').select('value').eq('key', 'transfer_item_buttons').maybeSingle();
      var v = q && q.data && q.data.value; v = Array.isArray(v) ? v : (v && Array.isArray(v.cats) ? v.cats : []);
      ST.cats = v.map(catKey).filter(function (k) { return k && BASE_BTNS.indexOf(k) < 0 && k !== 'OTHER'; });
    } catch (e) { ST.cats = ST.cats || []; }
  }
  function rowsOf(i) { return { t: i.name || '', s: itemSub2(i), k: [i.item_code, i.category].join(' '), i: i }; }
  function itemSub2(i) {
    var seen = {}, out = [];
    [i.description, i.make, i.item_size, i.material_type, i.category].forEach(function (x) { x = String(x || '').split(/ +/).join(' ').trim(); if (x && !seen[x.toUpperCase()]) { seen[x.toUpperCase()] = 1; out.push(x); } });
    return out.join(' · ').slice(0, 160);
  }
  async function loadFabrics() {
    var unit = String(ST.store).slice(-1);   // STORE 1 = UNIT 1, STORE 2 = UNIT 2: the list of the sending store's unit only
    var q = await SB.from('fabric_item_master').select('*').eq('is_active', true).order('fabric_name');
    if (q.error) {
      if (q.error.code === '42P01' || q.error.code === 'PGRST205' || /fabric_item_master/i.test(q.error.message || '')) throw new Error('The server needs sql/FABRIC_TRANSFER_ITEMS_MIGRATION.sql (Admin: run it in the Supabase SQL Editor).');
      throw q.error;
    }
    var rows = (q.data || []).filter(function (r) { return String(r.unit || '').replace(/\D+/g, '') === unit; });
    var byId = {}; ST.items.forEach(function (i) { byId[i.id] = i; });
    if (rows.some(function (r) { return r.item_id && !byId[r.item_id]; })) { ST.items = []; await loadItems(); byId = {}; ST.items.forEach(function (i) { byId[i.id] = i; }); }
    return rows.filter(function (r) { return r.item_id && byId[r.item_id]; }).map(function (r) { var it = byId[r.item_id]; return { t: r.merged_name, s: 'UNIT ' + unit, k: r.merged_name, i: it, fab: true }; });
  }
  /* BLANKET (2026-12-17): the ACTIVE brands of the Brand Master as "ITEM CODE" + its Fabric Name ("4.700 KG"); an Inactive brand is not listed. A Transfer line
     must point at an Item Master item, and the Brand Master's Item Code is the NAME of that item (category BLANKET): a brand with no such item is listed with the
     tag "Not in Item Master" and cannot be picked (the Admin adds the item first). */
  async function loadBlankets() {
    var q = await SB.from('brand_master').select('item_code,fabric_name,is_active').order('item_code');
    if (q.error) throw q.error;
    var byName = {};
    ST.items.forEach(function (i) { var n = catKey(i.name); if (!n) return; if (!byName[n] || catKey(i.category) === 'BLANKET') byName[n] = i; });
    var seen = {};
    return (q.data || []).filter(function (b) { return b.is_active !== false && String(b.item_code || '').trim(); }).map(function (b) {
      var code = String(b.item_code).trim(), key = catKey(code); if (seen[key]) return null; seen[key] = 1;
      var fab = b.fabric_name == null || b.fabric_name === '' ? '' : Number(b.fabric_name).toFixed(3) + ' KG', it = byName[key] || null;
      return { t: code, s: fab ? 'Fabric Name ' + fab : 'Fabric Name: not set', k: code + ' ' + fab, i: it, blanket: true, tag: it ? '' : 'Not in Item Master' };
    }).filter(Boolean);
  }
  async function listFor(key) {
    await loadItems();
    if (key === 'FABRIC') return loadFabrics();
    if (key === 'BLANKET') return loadBlankets();
    var shown = shownCats();
    if (key === 'OTHER') return ST.items.filter(function (i) { return !shown[catKey(i.category)]; }).map(rowsOf);
    return ST.items.filter(function (i) { return catKey(i.category) === key; }).map(rowsOf);
  }
  /* the category buttons, then the list of the chosen one; cb(row) with row.i = the Item Master item, row.fab = a fabric */
  function chooseItem(cb) {
    var rec = openSheet('Choose category', '<div class="empty"><span class="spin"></span>Loading...</div>');
    Promise.all([loadItems(), loadCats()]).then(function () {
      var keys = BASE_BTNS.concat(ST.cats || []).concat(['OTHER']);
      rec.body.innerHTML = '<div class="sec f" style="margin-top:4px">Tap the kind of item: only its items are listed.</div><div class="tiles">'
        + keys.map(function (k) { return '<button type="button" class="tile' + (k === 'OTHER' ? ' o' : '') + '" data-k="' + esc(k) + '"><b>' + esc(btnTitle(k).toUpperCase()) + '</b><span>' + (k === 'FABRIC' ? 'Fabric Master · ' + esc(lab(ST.store)) : k === 'BLANKET' ? 'Brand Master · Item Code & Fabric' : k === 'OTHER' ? 'all other categories' : 'Item Master') + '</span></button>'; }).join('') + '</div>'
        + (isAdmin() ? '<button type="button" class="btn gray" id="admBtn" style="margin-top:14px">Buttons (Admin)</button>' : '');
      [].forEach.call(rec.body.querySelectorAll('[data-k]'), function (b) {
        b.addEventListener('click', async function () {
          var k = b.getAttribute('data-k'); b.disabled = true;
          try {
            var rows = await listFor(k); b.disabled = false;
            if (!rows.length) return toast(esc(btnTitle(k)) + ': no item to show' + (k === 'FABRIC' ? ' for ' + esc(lab(ST.store)) + '.' : '.'), 'warn');
            pickSheet(btnTitle(k), rows, function (r) {
              if (r.blanket && !r.i) { toast('<b>' + esc(r.t) + '</b> is not in the Item Master yet: ask the Admin to add it (category BLANKET), then pick it.', 'warn'); closeSheet(rec); chooseItem(cb); return; }
              closeSheet(rec); r.kind = k; cb(r);
            }, 'Search ' + btnTitle(k).toLowerCase());
          } catch (e) { b.disabled = false; toast(esc(e.message || e), 'error'); }
        });
      });
      var ab = rec.body.querySelector('#admBtn'); if (ab) ab.addEventListener('click', function () { buttonsSheet(function () { closeSheet(rec); chooseItem(cb); }); });
    }).catch(function (e) { rec.body.innerHTML = '<div class="err on">' + esc(e.message || e) + '</div>'; });
  }
  /* ADMIN: which extra category buttons everybody sees (Item Master categories). Saved in app_settings 'transfer_item_buttons' with the Admin's PIN. */
  function askAdminPin(title) {
    return new Promise(function (resolve) {
      var done = false;
      var rec = openSheet(title, '<div class="grp" style="margin-top:8px"><label class="row"><span class="l">Admin PIN</span><input class="v" id="apin" type="password" inputmode="numeric" autocomplete="off" placeholder="PIN"></label></div><div class="err" id="apErr"></div>', {
        right: 'Save', onOk: function (r) { var v = r.body.querySelector('#apin').value.trim(); if (!v) { var e = r.body.querySelector('#apErr'); e.textContent = 'Enter the Admin PIN.'; e.classList.add('on'); return; } done = true; closeSheet(r); resolve(v); },
        onClose: function () { if (!done) resolve(null); } });
      setTimeout(function () { var i = rec.body.querySelector('#apin'); if (i) i.focus(); }, 350);
    });
  }
  async function saveCats(list, title) {
    var pin = await askAdminPin(title || 'Confirm with Admin PIN'); if (pin == null) return false;
    var r = await SB.rpc('admin_save_setting', { p_key: 'transfer_item_buttons', p_value: list, p_admin_pin: pin });
    if (r.error) { toast('Not saved: ' + esc(r.error.message || r.error), 'error'); return false; }
    if (!r.data) { toast('Incorrect Admin PIN; not saved.', 'error'); return false; }
    ST.cats = list.slice(); toast('Buttons saved for everybody.'); return true;
  }
  function buttonsSheet(after) {
    var rec = openSheet('Buttons (Admin)', '', { left: 'Close', onClose: function () { if (after) after(); } });
    function draw() {
      var mine = ST.cats || [];
      rec.body.innerHTML = '<div class="sec f" style="margin-top:4px">These buttons are always shown: Fabric, Blanket, Printing Color, Printing Chemical, Washing Chemical, Other Category. Add any Item Master category as one more button for everybody.</div>'
        + '<div class="sec">Added buttons</div><div class="grp">' + (mine.length ? mine.map(function (k, i) { return '<div class="row"><span class="l">' + esc(btnTitle(k)) + '</span><span class="v"><button type="button" data-rm="' + i + '" style="color:var(--bad);font-weight:600">Remove</button></span></div>'; }).join('') : '<div class="row"><span class="hint">None yet.</span></div>')
        + '<button type="button" class="add" id="addCat"><span class="ic">+</span>Add a category button</button></div>';
      [].forEach.call(rec.body.querySelectorAll('[data-rm]'), function (b) { b.addEventListener('click', async function () { var l = mine.slice(); l.splice(+b.getAttribute('data-rm'), 1); if (await saveCats(l, 'Remove the button')) draw(); }); });
      rec.body.querySelector('#addCat').addEventListener('click', function () {
        var shown = shownCats(), seen = {}, rows = [];
        ST.items.forEach(function (i) { var k = catKey(i.category); if (k && !shown[k] && !seen[k]) { seen[k] = 1; rows.push({ t: btnTitle(k), s: '', k: k }); } });
        rows.sort(function (a, b) { return a.t.localeCompare(b.t); });
        if (!rows.length) return toast('Every category already has a button.', 'warn');
        pickSheet('Category', rows, async function (r) { if (await saveCats(mine.concat([r.k]), 'Add the button ' + r.t)) draw(); }, 'Search category');
      });
    }
    draw();
  }
  function itemSheet(idx) {
    var d = ST.d, cur = idx >= 0 ? Object.assign({}, d.rows[idx]) : { it: null, qty: '', wt: '', wu: 'KGS', fab: false, lot: '', mach: null };
    function draw(rec) {
      var it = cur.it, have = it ? pNum(ST.stock[it.id]) : 0, q = pNum(cur.qty);
      rec.body.innerHTML = '<div class="grp" style="margin-top:8px">'
        + '<button type="button" class="row req" id="iPick"><span class="l">Item</span><span class="v ' + (it ? 'set' : '') + '">' + (it ? esc(it.name) : 'Choose') + '</span><span class="chev">›</span></button>'
        + (it ? '<div class="row stack"><div class="hint">' + esc(itemSub2(it)) + '</div>' + (ST.stockOk ? '<div class="stk">Stock in ' + esc(lab(ST.store)) + ': <b>' + esc(nNum_(have)) + '</b> ' + esc(it.uom || '') + (q > 0 ? ' → after this entry: <b class="' + (have - q < 0 ? 'neg' : '') + '">' + esc(nNum_(+(have - q).toFixed(4))) + '</b>' : '') + '</div>' : '') + '</div>' : '')
        + (cur.fab ? '<label class="row req"><span class="l">Lot No.</span><input class="v" id="iLot" maxlength="40" autocomplete="off" autocapitalize="characters" placeholder="Required" value="' + esc(cur.lot) + '"></label>' : '')
        + (it && !cur.fab ? '<button type="button" class="row" id="iMach"><span class="l">Machine No.</span><span class="v ' + (cur.mach ? 'set' : '') + '">' + (cur.mach ? esc(mchLab(cur.mach)) : 'Optional') + '</span><span class="chev">›</span></button>' : '')
        + '<label class="row req"><span class="l">Qty' + (it && it.uom ? ' (' + esc(it.uom) + ')' : '') + '</span><input class="v" id="iQty" type="number" inputmode="decimal" min="0" step="any" placeholder="0" value="' + esc(cur.qty) + '"></label>'
        + '<label class="row"><span class="l">Weight</span><input class="v" id="iWt" type="number" inputmode="decimal" min="0" step="any" placeholder="Optional" value="' + esc(cur.wt) + '"></label>'
        + '<div class="row"><span class="l">Weight unit</span><span class="v" style="display:flex;justify-content:flex-end"><span class="seg" style="margin:0;width:190px">' + WUNITS.map(function (u) { return '<button type="button" data-wu="' + u + '" class="' + (u === cur.wu ? 'on' : '') + '">' + u + '</button>'; }).join('') + '</span></span></div></div>'
        + '<div class="err" id="iErr"></div>'
        + (idx >= 0 ? '<button type="button" class="btn red" id="iDel">Remove this item</button>' : '');
      rec.body.querySelector('#iPick').addEventListener('click', function () {
        chooseItem(function (r) { cur.it = r.i; cur.fab = !!r.fab; if (!cur.fab) cur.lot = ''; else cur.mach = null; draw(rec); setTimeout(function () { var q2 = rec.body.querySelector(cur.fab ? '#iLot' : '#iQty'); if (q2) q2.focus(); }, 80); });
      });
      var lot = rec.body.querySelector('#iLot'); if (lot) lot.addEventListener('input', function (e) { cur.lot = e.target.value.toUpperCase(); });
      var mb = rec.body.querySelector('#iMach');
      if (mb) mb.addEventListener('click', function () {   // optional: a machine of the Machine Master (the sending unit's), or none
        loadMachines().then(function () {
          var rows = [{ t: 'No machine', s: 'Leave the Machine No. empty', k: '', m: null }].concat((ST.machines || []).map(function (m) { return { t: mchLab(m), s: '', k: m.name + ' ' + m.no, m: m }; }));
          pickSheet('Machine No.', rows, function (r) { cur.mach = r.m; draw(rec); }, 'Search machine name or no.');
        }).catch(function (e) { toast('The Machine Master could not be read: ' + esc(e.message || e), 'error'); });
      });
      rec.body.querySelector('#iQty').addEventListener('input', function (e) { cur.qty = e.target.value; if (it) draw2(rec); });
      rec.body.querySelector('#iWt').addEventListener('input', function (e) { cur.wt = e.target.value; });
      [].forEach.call(rec.body.querySelectorAll('[data-wu]'), function (b) { b.addEventListener('click', function () { cur.wu = b.getAttribute('data-wu'); [].forEach.call(rec.body.querySelectorAll('[data-wu]'), function (x) { x.classList.toggle('on', x === b); }); }); });
      var del = rec.body.querySelector('#iDel'); if (del) del.addEventListener('click', function () { d.rows.splice(idx, 1); closeSheet(rec); paintSend(); });
    }
    function draw2(rec) { var it = cur.it, have = pNum(ST.stock[it.id]), q = pNum(cur.qty), s = rec.body.querySelector('.stk'); if (s) s.innerHTML = 'Stock in ' + esc(lab(ST.store)) + ': <b>' + esc(nNum_(have)) + '</b> ' + esc(it.uom || '') + (q > 0 ? ' → after this entry: <b class="' + (have - q < 0 ? 'neg' : '') + '">' + esc(nNum_(+(have - q).toFixed(4))) + '</b>' : ''); }
    var rec = openSheet(idx >= 0 ? 'Edit item' : 'Add item', '', {
      right: 'Done', onOk: function (r) {
        var ie = r.body.querySelector('#iErr'), say = function (m) { ie.textContent = m; ie.classList.add('on'); };
        if (!cur.it) return say('Choose the item.');
        if (cur.fab && !String(cur.lot || '').trim()) return say('Enter the Lot No. of ' + cur.it.name + ' (compulsory for a fabric).');
        if (!(pNum(cur.qty) > 0)) return say('Enter the qty of ' + cur.it.name + '.');
        if (pNum(cur.wt) < 0) return say('The weight cannot be negative.');
        var row = { it: cur.it, qty: String(cur.qty), wt: cur.wt, wu: cur.wu, fab: !!cur.fab, lot: cur.fab ? String(cur.lot).trim().toUpperCase() : '', mach: !cur.fab && cur.mach ? cur.mach : null };
        if (idx >= 0) d.rows[idx] = row; else d.rows.push(row);
        closeSheet(r); paintSend();
      }
    });
    draw(rec);
    if (idx < 0 && !cur.it) rec.body.querySelector('#iPick').click();
  }
  async function saveSend() {
    showErr('');
    var d = ST.d, from = ST.store, to = other(from);
    d.inv = ($('fInv').value || '').trim().toUpperCase().replace(/\s+/g, ' '); d.veh = ($('fVeh').value || '').trim().toUpperCase().replace(/ {2,}/g, ' '); d.rem = ($('fRem').value || '').trim(); d.date = today();
    var want = new Map(), bad = '';
    d.rows.forEach(function (r) {
      var qty = pNum(r.qty), wt = pNum(r.wt), wu = r.wu || 'KGS', lot = r.fab ? String(r.lot || '').trim().toUpperCase() : '';
      if (r.fab && !lot) { bad = bad || ('Enter the Lot No. of ' + r.it.name + '.'); return; }
      var mach = !r.fab && r.mach ? r.mach : null;
      var wk = r.it.id + '|' + lot + '|' + (mach ? mchLab(mach).toUpperCase() : '');   // a fabric of two lots (or an item for two machines) = two lines
      var cur = want.get(wk) || { it: r.it, qty: 0, wt: 0, wu: wu, lot: lot, mach: mach };
      if (wt > 0 && cur.wt > 0 && cur.wu !== wu) { bad = bad || (r.it.name + ' is in two rows with different weight units: use one unit.'); return; }
      if (wt > 0 && !(cur.wt > 0)) cur.wu = wu;
      cur.qty += qty; cur.wt += wt; want.set(wk, cur);
    });
    if (bad) return showErr(bad);
    if (!want.size) return showErr('Add at least one item.');
    if (!d.inv) { $('rInv').classList.add('bad'); $('fInv').focus(); return showErr('Enter the Invoice No. (compulsory).'); }
    $('rInv').classList.remove('bad');
    if (!d.veh) { $('rVeh').classList.add('bad'); $('fVeh').focus(); return showErr('Enter the Vehicle / Transport (compulsory).'); }
    $('rVeh').classList.remove('bad');
    var emp = d.emp;
    if (!emp) return showErr('Choose the Receiver / Sent by from the Employee list (compulsory).');
    if (!SB_READY) return showErr('Please configure the Supabase URL/key.');
    if (await sarvSaveLostCheck_(KEY_OUT)) return;
    setBusy(true);
    try {
      var items = Array.from(want.values());
      if (!(await sarvStoreReady_())) { showErr(sarvStoreLabel() + ' needs sql/STORE1_MIGRATION.sql to be run first. Nothing was saved.'); return; }
      {   // the same Invoice No. on another live Transfer of this store = a repeat
        var dq = await SB.from('outward_entries').select('document_no,notes').eq('store', from).eq('nature_of_dispatch', 'Transfer').ilike('notes', NOTE_OUT).eq('gate_pass_no', d.inv).limit(20);
        var dup = (!dq.error ? (dq.data || []) : []).filter(function (r) { return !isStoreRecordCancelled_(r.notes); });
        if (dup.length) { showErr('Invoice No. ' + d.inv + ' is already on ' + dup.map(function (r) { return r.document_no; }).join(', ') + '. Check it: one Invoice No. is for one Transfer.'); return; }
      }
      setBusy(false);
      var sign = await sarvSubmitPinGate_('Submit Transfer ' + lab(from) + ' → ' + lab(to));
      if (!sign) return;
      setBusy(true);
      var note = 'Inter-Transfer ' + lab(from) + ' → ' + lab(to) + (d.rem ? ' · ' + d.rem : '') + ' · by ' + (sign.name || '') + ' · receiver ' + empLabel(emp);
      var head = { entry_type: 'OUTWARD', outward_date: d.date, party_name: party(to), location: loc(to), receiver_name: emp.person_name, receiver_emp_code: emp.emp_code, receiver_designation: emp.designation || null, receiver_department: emp.department || null, transport: d.veh || null, notes: note,
        nature_of_dispatch: 'Transfer', gate_pass_no: d.inv, store: from };
      if (d.gate && d.gate.no) head.gate_out_no = d.gate.no;   // booked against an approved gate Out entry (the ERP Gate Entry Board card leaves)
      var lines = items.map(function (x) { var l = { item_id: x.it.id, qty: x.qty, uom: x.it.uom || null }; if (x.lot) l.machine_no = x.lot; else if (x.mach) { l.machine_name = x.mach.name; if (x.mach.no) l.machine_no = x.mach.no; } if (x.wt > 0) { l.weight = x.wt; l.weight_unit = x.wu; } return l; });
      var saved = await sarvAtomicSave_('store_outward_save', KEY_OUT, null, SARV_DOC_NO_CFG.TGOUT.prefix(from), head, lines);
      var no = saved.no, id = saved.row.id;
      sarvSaveKeyDrop_(KEY_OUT);
      var pdfs = null, dd = { outwardNo: no, entryType: 'OUTWARD', date: d.date, natureOfDispatch: 'Transfer', partyName: party(to), location: loc(to), targetReturnDate: '', transport: d.veh,
        gatePass: d.inv, lotNo: '', interTransfer: true, receiverName: emp.person_name, designation: emp.designation || '', department: emp.department || '', remarks: d.rem, trimsLot: null, issuer: null, store: from };
      var rows = items.map(function (x) { return { itemName: x.it.name, itemDesc: x.it.description || '', make: x.it.make || '', category: x.it.category || '', machineName: x.lot ? '' : (x.mach ? x.mach.name : ''), machineNo: x.lot || (x.mach ? x.mach.no : ''), lotLine: !!x.lot, qty: x.qty, qtyUom: x.it.uom || '', weight: x.wt > 0 ? x.wt : 0, wUnit: x.wt > 0 ? x.wu : '', itemId: x.it.id, issueLotNo: '', trimsSheetOrder: '' }; });
      try { sarvPendingStoreSign = sign; pdfs = await generateStorePdfs('OUTWARD', dd, rows, id, null, { images: [] }); }
      catch (e) { console.warn('[SARV] Inter-Transfer PDF:', e); toast('Transfer ' + esc(no) + ' is saved, but its PDF could not be built: ' + esc(e.message || e) + '. Use ERP › Print History › Make PDF.', 'warn'); }
      if (!pdfs || !pdfs.SINGLE || !pdfs.SINGLE.blob) toast('Transfer ' + esc(no) + ' is saved, but its Store Bill PDF was not built. Open it in ERP › Print History and press Make PDF (the gate looks for this PDF).', 'warn');
      ST.d = newDraft(); ST.stockOk = false; ST.invNext = null;   // the next serial is read again for the next Transfer
      doneSheet('Transfer sent', no, lab(from) + ' → ' + lab(to), 'Give this number as the Store Gate Pass No. at the gate.', pdfs, 'TRANSFER ' + no + ' — ' + lab(from) + ' → ' + lab(to), function () { go('send', true); });
    } catch (e) {
      showErr(e && e.sarvSave ? sentence(e.message) : 'Not saved: ' + ((e && e.message) || e));
    } finally { setBusy(false); }
  }
  /* the result: number + the bill PDF (open / share) */
  function doneSheet(title, no, line, hint, pdfs, text, after) {
    var one = pdfs && ((pdfs.SINGLE && pdfs.SINGLE) || (pdfs.TWO_PAGE && pdfs.TWO_PAGE)) || null, blob = one && one.blob, url = blob ? URL.createObjectURL(blob) : ((one && one.url) || '');
    var rec = openSheet(title, '<div style="text-align:center;padding:20px 16px 4px"><div style="width:64px;height:64px;border-radius:50%;background:var(--ok);color:#fff;margin:0 auto 12px;display:flex;align-items:center;justify-content:center;font-size:34px">✓</div>'
      + '<div style="font-size:22px;font-weight:700;word-break:break-all">' + esc(no) + '</div><div class="hint" style="margin-top:4px">' + esc(line) + '</div></div>'
      + '<div class="sec f" style="text-align:center">' + esc(hint) + '</div>'
      + (url ? '<a class="btn" style="text-decoration:none" target="_blank" rel="noopener" href="' + esc(url) + '">Open Bill (PDF)</a>' : '<div class="sec f" style="text-align:center;color:var(--warn)">The bill PDF was not made.</div>')
      + (blob && navigator.canShare ? '<button type="button" class="btn sec2" id="shBtn">Share Bill</button>' : '')
      + '<button type="button" class="btn gray" id="okBtn">Done</button>', { left: '', locked: true });
    rec.sh.querySelector('[data-x]').style.visibility = 'hidden';
    rec.body.querySelector('#okBtn').addEventListener('click', function () { closeSheet(rec); if (after) after(); });
    var sb = rec.body.querySelector('#shBtn');
    if (sb) sb.addEventListener('click', function () {
      try { var f = new File([blob], (one.name || no) + '.pdf', { type: 'application/pdf' }); if (navigator.canShare({ files: [f] })) navigator.share({ files: [f], title: text, text: text }); else toast('Sharing a file is not supported here. Use Open Bill.', 'warn'); } catch (e) { }
    });
  }

  /* ── pipeline of one Transfer ───────────────────────────────────────── */
  async function countLines(ids) {
    var cnt = {};
    for (var i = 0; i < ids.length; i += 60) {
      var lq = await SB.from('outward_lines').select('outward_id,qty').in('outward_id', ids.slice(i, i + 60));
      (lq.data || []).forEach(function (l) { var c = cnt[l.outward_id] || (cnt[l.outward_id] = { n: 0, q: 0 }); c.n++; c.q += pNum(l.qty); });
    }
    return cnt;
  }
  async function gateMapOf(forStore, days) {
    var map = {};
    var t = await SB.rpc('gate_transfer_list', { p_token: tok(), p_store: forStore, p_days: days || 30 });
    if (t.error) { ST.gateNote = (t.error.code === 'PGRST202' || t.error.code === '42883') ? 'Gate status needs sql/GATE_TRANSFER_IN_LIST_MIGRATION.sql.' : 'Gate status could not be read.'; return map; }
    if (!t.data || t.data.success === false) { ST.gateNote = 'Gate status could not be read.'; return map; }
    (t.data.rows || []).forEach(function (r) {
      var no = String((r.trf && ((r.trf.outward && r.trf.outward.no) || r.trf.ref)) || '').trim().toUpperCase();
      if (no) map[no] = r;
    });
    return map;
  }
  function stepsOf(o, g, rec) {
    var from = o.store, to = other(from), t = (g && g.trf) || {}, out = t.out || null, arrived = g && !g.transit ? g : null, cx = isStoreRecordCancelled_(o.notes);
    var fg = t.fromGate || (from === 'STORE 1' ? 'G1' : 'G2'), tg = t.toGate || (to === 'STORE 1' ? 'G1' : 'G2');
    var gn = function (x) { return x === 'G1' ? 'Gate-1' : 'Gate-2'; }, some = function (l) { return l.filter(function (x) { return x; }); };
    var by = rec && /received by ([^·]+)/i.exec(rec.notes || '');
    return [
      { title: lab(from) + ' · Outward', no: o.document_no, at: o.created_at, state: cx ? 'bad' : 'done',
        lines: some([cx ? 'CANCELLED' : '', 'Sent by ' + (o.receiver_name || '-'), 'Invoice No. ' + (o.gate_pass_no || '-') + (o.cnt && o.cnt.n ? ' · ' + o.cnt.n + ' item' + (o.cnt.n === 1 ? '' : 's') : '')]) },
      { title: gn(fg) + ' · Gate Transfer No.', no: out ? out.no : '', at: out ? out.at : '', state: out ? 'done' : (cx || rec ? 'later' : 'wait'),
        lines: out ? some([out.guard ? 'Guard ' + out.guard : '', out.vehicle && out.vehicle !== 'N/A' ? 'Vehicle ' + out.vehicle : '', out.driver ? 'Driver / Person ' + out.driver : '']) : (cx ? [] : rec ? ['Not recorded at the gate'] : ['Waiting for ' + gn(fg) + ' to send it out']) },
      { title: gn(tg) + ' · Gate Receive No.', no: arrived ? arrived.no : '', at: arrived ? arrived.inTime : '', state: arrived ? 'done' : (out && !rec ? 'wait' : 'later'),
        lines: arrived ? some([arrived.guard ? 'Guard ' + arrived.guard : '', arrived.vehicle && arrived.vehicle !== 'N/A' ? 'Vehicle ' + arrived.vehicle : '']) : (rec ? ['Not recorded at the gate'] : out ? ['On the way: not taken in at ' + gn(tg) + ' yet'] : []) },
      { title: lab(to) + ' · Inward (TG / IN)', no: rec ? rec.document_no : '', at: rec ? (rec.created_at || rec.receiving_date) : '', state: rec ? 'done' : (arrived && !cx ? 'now' : 'later'),
        lines: rec ? some([by ? 'Received by ' + by[1].trim() : '']) : (arrived && !cx ? ['Gate-in is done: this store can receive it now'] : (cx ? [] : ['Receive opens after the gate-in'])) }
    ];
  }
  function pipeHtml(steps) {
    return '<div class="pipe">' + steps.map(function (s, i) {
      var last = i === steps.length - 1;
      var tag = s.state === 'now' ? '<span class="tag now">YOU ARE HERE</span>' : s.state === 'wait' ? '<span class="tag wait">WAITING</span>' : '';
      return '<div class="pst ' + s.state + '"><div class="rail"><span class="dot"></span>' + (last ? '' : '<span class="ln"></span>') + '</div><div class="bd"><span class="tt">' + esc(s.title) + '</span>'
        + (s.no ? '<span class="tn">' + esc(s.no) + '</span>' : '') + tag
        + '<div class="dd">' + (s.at ? '<b style="color:var(--txt)">' + esc(STAMP(s.at)) + '</b>' : '') + s.lines.map(function (l) { return (s.at || l !== s.lines[0] ? '<br>' : '') + esc(l); }).join('') + '</div></div></div>';
    }).join('') + '</div>';
  }
  function cardHtml(o, g, rec, opts) {
    var st = stepsOf(o, g, rec), cx = isStoreRecordCancelled_(o.notes), ready = st[3].state === 'now', done = st[3].state === 'done';
    var pill = cx ? ['Cancelled', 'rgba(255,59,48,.14)', 'var(--bad)'] : done ? ['Received', 'rgba(52,199,89,.16)', 'var(--okd)'] : ready ? ['Ready to receive', 'var(--tint-bg)', 'var(--tint)']
      : st[2].state === 'wait' ? ['On the way', 'rgba(255,149,0,.16)', 'var(--warn)'] : st[1].state === 'wait' ? ['At sending gate', 'rgba(255,149,0,.16)', 'var(--warn)'] : ['In progress', 'var(--fill)', 'var(--sub)'];
    return '<div class="tcard' + (ready && opts && opts.receive ? ' go' : '') + '"><div class="tc-head"><div style="flex:1;min-width:0"><div class="tc-no">' + esc(o.document_no) + '</div>'
      + '<div class="tc-sub">' + esc(lab(o.store) + ' → ' + lab(other(o.store))) + ' · Invoice ' + esc(o.gate_pass_no || '-') + '</div></div>'
      + '<span class="badge" style="background:' + pill[1] + ';color:' + pill[2] + '">' + esc(pill[0]) + '</span></div>'
      + pipeHtml(st)
      + (opts && opts.receive ? (ready ? '<button type="button" class="btn sm" style="margin-top:6px;width:100%;height:44px" data-pick="' + esc(o.id) + '">Receive</button>'
        : '<div class="hint" style="margin-top:4px">It can be received only after the gate-in is recorded.</div>') : '') + '</div>';
  }

  /* ── RECEIVE ────────────────────────────────────────────────────────── */
  async function loadPending() {
    var me = ST.store, from = other(me);
    var oq = await SB.from('outward_entries').select('id,document_no,outward_date,receiver_name,transport,notes,store,gate_pass_no,created_at')
      .eq('store', from).eq('nature_of_dispatch', 'Transfer').ilike('notes', NOTE_OUT).order('created_at', { ascending: false }).limit(300);
    if (oq.error) throw oq.error;
    var iq = await SB.from('inward_entries').select('document_no,gate_pass_no,notes').eq('store', me).eq('nature_of_inward', 'Transfer').ilike('notes', NOTE_IN).limit(2000);
    if (iq.error) throw iq.error;
    var got = {}; (iq.data || []).forEach(function (r) { if (!isStoreRecordCancelled_(r.notes)) got[String(r.gate_pass_no || '').trim().toUpperCase()] = r.document_no; });
    var outs = (oq.data || []).filter(function (r) { return !isStoreRecordCancelled_(r.notes); });
    var cnt = await countLines(outs.map(function (r) { return r.id; }));
    ST.pend = outs.filter(function (r) { return !got[String(r.document_no || '').trim().toUpperCase()]; }).map(function (r) { r.cnt = cnt[r.id] || { n: 0, q: 0 }; return r; });
  }
  async function loadGate() { ST.gate = {}; ST.gateNote = ''; try { ST.gate = await gateMapOf(ST.store); } catch (e) { ST.gateNote = 'Gate status could not be read.'; } }
  var keyOf = function (r) { return String(r.document_no || '').trim().toUpperCase(); };
  function readyCount() { return ST.pend.filter(function (r) { var g = ST.gate[keyOf(r)]; return g && !g.transit; }).length; }
  function paintBadge() { var b = $('rcBadge'); if (!b) return; var n = readyCount(); b.textContent = n; b.style.display = n ? '' : 'none'; }
  async function paintRecv() {
    var me = ST.store, from = other(me);
    $('view').innerHTML = '<div class="empty"><span class="spin"></span>Reading the Transfers sent by ' + esc(lab(from)) + '...</div>';
    try { await Promise.all([loadPending(), loadGate(), loadItems(), loadEmps()]); }
    catch (e) { $('view').innerHTML = '<div class="err on">The Transfers could not be read: ' + esc(e.message || e) + '</div>'; return; }
    if (ST.tab !== 'recv') return;
    paintBadge();
    var rank = function (r) { var s = stepsOf(r, ST.gate[keyOf(r)], null); return s[3].state === 'now' ? 0 : s[2].state === 'wait' ? 1 : s[1].state === 'wait' ? 2 : 3; };
    var list = ST.pend.slice().sort(function (a, b) { return rank(a) - rank(b); });
    $('view').innerHTML = '<div class="sec f" style="margin-top:12px">Every Transfer submitted by ' + esc(lab(from)) + ' shows here at once with its pipeline. The Receipt (Inward NB, TG / IN) can be made only when it reaches the last step: the gate-in is recorded.</div>'
      + (ST.gateNote ? '<div class="ok-note" style="color:var(--warn)">' + esc(ST.gateNote) + '</div>' : '')
      + (list.length ? list.map(function (r) { return cardHtml(r, ST.gate[keyOf(r)], null, { receive: true }); }).join('') : '<div class="empty">Nothing is waiting to be received.</div>');
    [].forEach.call($('view').querySelectorAll('[data-pick]'), function (b) { b.addEventListener('click', function () { pickTransfer(b.getAttribute('data-pick')); }); });
  }
  async function pickTransfer(id) {
    var o = ST.pend.find(function (r) { return String(r.id) === String(id); }); if (!o) return;
    var g0 = ST.gate[keyOf(o)];
    if (!g0 || g0.transit) return toast(esc(o.document_no) + ' has not reached the last step: it can be received only after the gate-in is recorded.', 'warn');
    var lq = await SB.from('outward_lines').select('item_id,qty,uom,weight,weight_unit,machine_no,machine_name,items(*)').eq('outward_id', o.id).order('id');
    if (lq.error || !(lq.data || []).length) return toast('The items of ' + esc(o.document_no) + ' could not be read.', 'error');
    /* ONE receive line per SENT line (2026-12-17): the lines used to be merged by item, so the same fabric sent in two Lots (SIHF-I/TF/OUT/2026-27/1031:
       lot 1249 qty 25 + lot 1241 qty 9) was received as ONE line of 34 and the lots were lost. */
    var lines = lq.data.map(function (l) {
      var fabL = /FABRIC/i.test(String((l.items && l.items.category) || '')), tx = fabL ? String(l.machine_no || '') : mchLab({ name: String(l.machine_name || '').trim(), no: String(l.machine_no || '').trim() }).replace(/^ | /, '');   // a fabric line carries its Lot No., another item the machine
      var q = pNum(l.qty), w = pNum(l.weight), wu = l.weight_unit || 'KGS';
      return { item_id: l.item_id, fabL: fabL, lot: tx ? [tx] : [], qty: q, weight: w, wu: wu, uom: l.uom || (l.items && l.items.uom) || '', it: l.items || {}, rq: String(q), rw: w > 0 ? String(w) : '', ru: wu };
    });
    ST.sel = { o: o, lines: lines, emp: null, date: today(), rem: '' };
    recvSheet();
  }
  function recvSheet() {
    var S = ST.sel, o = S.o, me = ST.store, from = other(me);
    var rec = openSheet('Receive ' + o.document_no, '', { right: 'Submit', onOk: function () { saveRecv(rec); }, locked: false });
    function draw() {
      rec.body.innerHTML = '<div class="sec">Transfer</div><div class="grp">'
        + '<div class="row"><span class="l">Entry Type</span><span class="v set" style="color:var(--tint);font-weight:600">TRANSFER FROM ' + esc(lab(from)) + '</span></div>'
        + '<div class="row"><span class="l">Receipt No.</span><span class="v set" id="noIn">(Auto on Submit)</span></div>'
        + '<div class="row"><span class="l">Against</span><span class="v set">' + esc(o.document_no) + '</span></div>'
        + '<div class="row"><span class="l">Invoice No.</span><span class="v set">' + esc(o.gate_pass_no || '-') + '</span></div>'
        + '<div class="row"><span class="l">Receiving Date</span><span class="v set" id="rDate">' + esc(STAMP(today() + 'T00:00:00').slice(0, 10)) + ' (today)</span></div>'
        + '<button type="button" class="row req" id="rWho2"><span class="l">Received by</span><span class="v ' + (S.emp ? 'set' : '') + '">' + (S.emp ? esc(empLabel(S.emp)) : 'Choose') + '</span><span class="chev">›</span></button></div>'
        + '<div class="sec">Items</div><div class="grp">' + S.lines.map(function (l, i) {
          return '<div class="item"><b>' + esc(l.it.name || '') + '</b><div class="sub">' + esc(itemSub2(l.it)) + '</div>' + (l.lot && l.lot.length ? '<div class="sub">' + (l.fabL ? 'Lot' : 'Machine') + ': <b>' + esc(l.lot.join(', ')) + '</b></div>' : '') + '<div class="sub">Sent: <b>' + esc(nNum_(l.qty)) + ' ' + esc(l.uom) + '</b>' + (l.weight > 0 ? ' · ' + esc(nNum_(l.weight) + ' ' + l.wu) : '') + '</div>'
            + '<div style="display:flex;gap:8px;margin-top:8px"><label style="flex:1"><span class="hint">Received qty</span><input data-rq="' + i + '" type="number" inputmode="decimal" min="0" step="any" value="' + esc(l.rq) + '" style="width:100%;background:var(--fill);border:0;border-radius:9px;padding:9px 10px;outline:0"></label>'
            + '<label style="flex:1"><span class="hint">Received weight</span><input data-rw="' + i + '" type="number" inputmode="decimal" min="0" step="any" placeholder="Optional" value="' + esc(l.rw) + '" style="width:100%;background:var(--fill);border:0;border-radius:9px;padding:9px 10px;outline:0"></label>'
            + '<label style="width:78px"><span class="hint">Unit</span><select data-ru="' + i + '" style="width:100%;background:var(--fill);border:0;border-radius:9px;padding:9px 6px;outline:0">' + WUNITS.map(function (u) { return '<option' + (u === l.ru ? ' selected' : '') + '>' + u + '</option>'; }).join('') + '</select></label></div></div>';
        }).join('') + '</div>'
        + '<div class="sec">Pipeline</div><div class="grp" style="padding:12px 16px">' + pipeHtml(stepsOf(o, ST.gate[keyOf(o)], null)) + '</div>'
        + '<div class="sec">Remarks</div><div class="grp"><label class="row stack"><textarea class="v" id="rRem" rows="2" placeholder="Compulsory when a received qty is less than the sent qty">' + esc(S.rem) + '</textarea></label></div>'
        + '<div class="err" id="rErr"></div>';
      rec.body.querySelector('#rRem').addEventListener('input', function (e) { S.rem = e.target.value; });
      rec.body.querySelector('#rWho2').addEventListener('click', function () { pickEmp(function (e) { S.emp = e; draw(); }); });
      [].forEach.call(rec.body.querySelectorAll('[data-rq]'), function (x) { x.addEventListener('input', function () { S.lines[+x.getAttribute('data-rq')].rq = x.value; }); });
      [].forEach.call(rec.body.querySelectorAll('[data-rw]'), function (x) { x.addEventListener('input', function () { S.lines[+x.getAttribute('data-rw')].rw = x.value; }); });
      [].forEach.call(rec.body.querySelectorAll('[data-ru]'), function (x) { x.addEventListener('change', function () { S.lines[+x.getAttribute('data-ru')].ru = x.value; }); });
      nextNo('TGIN', me).then(function (n) { var e = rec.body.querySelector('#noIn'); if (e) e.textContent = n || '(Auto on Submit)'; }).catch(function () { });
    }
    draw();
  }
  /* The pipeline printed on the Receive bill (d.transferPipeline) */
  function pipelineOf(o, g, no, from, me, emp, sign) {
    var t = (g && g.trf) || {}, out = t.out || null, inn = g && !g.transit ? g : null;
    var fg = t.fromGate || (from === 'STORE 1' ? 'G1' : 'G2'), tg = t.toGate || (me === 'STORE 1' ? 'G1' : 'G2');
    var gn = function (x) { return x === 'G1' ? 'Gate-1' : 'Gate-2'; };
    var some = function (list) { return list.filter(function (x) { return x; }); };
    return [
      { title: lab(from) + ' · Outward No.', no: o.document_no, at: o.created_at || '', lines: some(['Sent by ' + (o.receiver_name || '-'), 'Invoice No. ' + (o.gate_pass_no || '-') + (o.cnt && o.cnt.n ? ' · ' + o.cnt.n + ' item' + (o.cnt.n === 1 ? '' : 's') : '')]) },
      out ? { title: gn(fg) + ' · Gate Transfer No.', no: out.no || '', at: out.at || '', lines: some([out.guard ? 'Guard ' + out.guard : '', out.vehicle && out.vehicle !== 'N/A' ? 'Vehicle ' + out.vehicle : '', out.driver ? 'Driver / Person ' + out.driver : '']) }
          : { title: gn(fg) + ' · Gate Out', no: '', at: '', ok: false, lines: ['Not recorded at the gate'] },
      inn ? { title: gn(tg) + ' · Gate Receive No.', no: inn.no || '', at: inn.inTime || '', lines: some([inn.guard ? 'Guard ' + inn.guard : '', inn.vehicle && inn.vehicle !== 'N/A' ? 'Vehicle ' + inn.vehicle : '']) }
          : { title: gn(tg) + ' · Gate In', no: '', at: '', ok: false, lines: ['Not recorded at the gate'] },
      { title: lab(me) + ' · Inward No.', no: no, at: new Date().toISOString(), lines: some(['Received by ' + empLabel(emp), 'Entry signed by ' + ((sign && sign.name) || '-')]) }
    ];
  }
  async function saveRecv(sh) {
    var S = ST.sel; if (!S) return;
    var err = sh.body.querySelector('#rErr'), say = function (m) { err.textContent = m; err.classList.toggle('on', !!m); if (m) err.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
    say('');
    var me = ST.store, from = other(me), o = S.o, date = today(), rem = (S.rem || '').trim();
    var lines = [], anyShort = false, bad = '';
    S.lines.forEach(function (l) {
      var q = pNum(l.rq);
      if (q > l.qty + 1e-9) bad = bad || ('Received qty of ' + (l.it.name || 'an item') + ' is more than the sent qty (' + nNum_(l.qty) + ').');
      if (q < 0) bad = bad || 'A received qty cannot be negative.';
      if (q < l.qty - 1e-9) anyShort = true;
      var rw = pNum(l.rw);
      if (rw < 0) bad = bad || 'A received weight cannot be negative.';
      if (q > 0) lines.push({ l: l, qty: q, wt: rw, wu: l.ru || 'KGS' });
    });
    if (bad) return say(bad);
    if (!lines.length) return say('Enter the received qty of at least one item.');
    var emp = S.emp; if (!emp) return say('Choose Received by from the Employee list (compulsory).');
    if (anyShort && rem.length < 5) return say('A received qty is less than the sent qty: write the reason in Remarks.');
    var g = ST.gate[keyOf(o)];
    if (!g || g.transit) return say('This Transfer has not reached the last step: it can be received only after the gate-in is recorded (' + (g ? 'it is still on the way' : 'it is not at the gate yet') + ').');
    if (!SB_READY) return say('Please configure the Supabase URL/key.');
    if (await sarvSaveLostCheck_(KEY_IN)) return;
    ST.busy = true;
    try {
      await loadPending();
      if (!ST.pend.some(function (r) { return String(r.id) === String(o.id); })) { say(o.document_no + ' was received just now. Close this and refresh the list.'); return; }
      ST.busy = false;
      var sign = await sarvSubmitPinGate_('Receive Transfer ' + o.document_no);
      if (!sign) return;
      ST.busy = true;
      var note = 'Inter-Transfer received ' + lab(from) + ' → ' + lab(me) + ' · against ' + o.document_no + (rem ? ' · ' + rem : '') + ' · by ' + (sign.name || '') + ' · received by ' + empLabel(emp);
      var head = { entry_type: 'INWARD NB', receiving_date: date, supplier_name: party(from), notes: note, nature_of_inward: 'Transfer', gate_pass_no: o.document_no, invoice_no: o.gate_pass_no || null, store: me };
      if (g && !g.transit && g.no) head.gate_entry_no = g.no;
      var ls = lines.map(function (x) { var l = { item_id: x.l.item_id, qty: x.qty, uom: x.l.uom || null, rate: 0, gst_pct: 0, line_total: 0 }; if (x.wt > 0) { l.weight = x.wt; l.weight_unit = x.wu; } return l; });
      var saved = await sarvAtomicSave_('store_inward_save', KEY_IN, null, SARV_DOC_NO_CFG.TGIN.prefix(me), head, ls);
      var no = saved.no, id = saved.row.id;
      sarvSaveKeyDrop_(KEY_IN);
      var pdfs = null, d = { inwardNo: no, entryType: 'INWARD NB', receivingDate: date, supplier: party(from), state: '', poNum: '', prNum: '', invoiceNum: o.gate_pass_no || '', invoiceDate: '', gatePass: o.document_no,
        lotNo: '', machineName: '', natureOfInward: 'Transfer', remarks: rem, baseTotal: 0, totalTax: 0, taxable: 0, finalAmt: 0, gstRate: 0, freightExp: 0, roundOff: 0, netWeight: +lines.reduce(function (a, x) { return a + toKg(x.wt, x.wu); }, 0).toFixed(3), grossWeight: 0,
        freightRate: 0, freightAmt: 0, costOnYarn: 0, unloader: null, supplierRef: true, yarnUlNo: '', gateEntryNo: head.gate_entry_no || '', challan: null, foc: null, interTransfer: true, outwardAt: o.created_at || '', inwardAt: new Date().toISOString(), transferPipeline: pipelineOf(o, g, no, from, me, emp, sign), receivedBy: emp.person_name, receivedDesignation: emp.designation || '', receivedDepartment: emp.department || '', store: me };
      var rows = lines.map(function (x) { var it = x.l.it || {}; return { name: it.name || '', desc: (it.description || '') + (x.l.lot && x.l.lot.length ? (it.description ? ' · ' : '') + (x.l.fabL ? 'Lot ' : 'Machine ') + x.l.lot.join(', ') : ''), make: it.make || '', cat: it.category || '', qty: x.qty, uom: x.l.uom || it.uom || '', weight: x.wt > 0 ? x.wt : 0, wunit: x.wt > 0 ? x.wu : '',
        listPrice: 0, discountPct: 0, rate: 0, tax: 0, billBasis: 'QTY', poLineId: '', prLineId: '', poOrderedQty: 0, poReceivedQty: 0, poOrderedWeight: 0, poReceivedWeight: 0, poNo: '', poBillBasis: '', poUnitPrice: undefined,
        repairOutNo: '', repairOutQty: 0, repairReceivedQty: 0, repairOutWeight: 0, repairReceivedWeight: 0, itemId: x.l.item_id, prNo: '', fbRoundId: '', prRequiredQty: 0, prReceivedQty: 0, prRequiredWeight: 0, prReceivedWeight: 0,
        savedLine: '', savedRate: undefined, total: 0 }; });
      try { sarvPendingStoreSign = sign; pdfs = await generateStorePdfs('INWARD', d, rows, id, null, { images: [] }); }
      catch (e) { console.warn('[SARV] Inter-Transfer receipt PDF:', e); toast('Receipt ' + esc(no) + ' is saved, but its PDF could not be built: ' + esc(e.message || e) + '. Use ERP › Print History › Make PDF.', 'warn'); }
      if (!pdfs || !pdfs.SINGLE || !pdfs.SINGLE.blob) toast('Receipt ' + esc(no) + ' is saved, but its Store Bill PDF was not built. Open it in ERP › Print History and press Make PDF.', 'warn');
      ST.sel = null;
      closeSheet(sh);
      doneSheet('Transfer received', no, 'Against ' + o.document_no + ' · ' + lab(from) + ' → ' + lab(me), 'The Receipt is saved in ' + lab(me) + '.', pdfs, 'TRANSFER RECEIVED ' + no + ' — ' + lab(from) + ' → ' + lab(me), function () { go('recv', true); });
    } catch (e) {
      say(e && e.sarvSave ? sentence(e.message) : 'Not saved: ' + ((e && e.message) || e));
    } finally { ST.busy = false; }
  }

  /* ── TRACK ──────────────────────────────────────────────────────────── */
  async function loadTrack() {
    var me = ST.store, oth = other(me); ST.gateNote = '';
    var oq = await SB.from('outward_entries').select('id,document_no,outward_date,receiver_name,notes,store,gate_pass_no,created_at')
      .eq('nature_of_dispatch', 'Transfer').ilike('notes', NOTE_OUT).order('created_at', { ascending: false }).limit(150);
    if (oq.error) throw oq.error;
    var iq = await SB.from('inward_entries').select('document_no,gate_pass_no,receiving_date,notes,created_at,store').eq('nature_of_inward', 'Transfer').ilike('notes', NOTE_IN).limit(2000);
    if (iq.error) throw iq.error;
    var got = {}; (iq.data || []).forEach(function (r) { if (!isStoreRecordCancelled_(r.notes)) got[String(r.gate_pass_no || '').trim().toUpperCase()] = r; });
    var outs = oq.data || [], cnt = await countLines(outs.map(function (r) { return r.id; }));
    var gm = {};
    try { var a = await gateMapOf(me), b = await gateMapOf(oth); gm = Object.assign({}, b, a); } catch (e) { ST.gateNote = 'Gate status could not be read.'; }
    ST.trk.rows = outs.map(function (r) { r.cnt = cnt[r.id] || { n: 0, q: 0 }; var k = keyOf(r); return { o: r, g: gm[k] || null, rec: got[k] || null }; });
  }
  function trackList() {
    var me = ST.store, T = ST.trk, q = T.q.trim().toLowerCase();
    var rows = T.rows.filter(function (x) {
      var cx = isStoreRecordCancelled_(x.o.notes), st = stepsOf(x.o, x.g, x.rec);
      if (T.dir === 'SENT' && x.o.store !== me) return false;
      if (T.dir === 'TO' && x.o.store === me) return false;
      if (T.st === 'CANCELLED' && !cx) return false;
      if (T.st === 'RECEIVED' && !(st[3].state === 'done' && !cx)) return false;
      if (T.st === 'OPEN' && (cx || st[3].state === 'done')) return false;
      if (q) { var hay = [x.o.document_no, x.o.gate_pass_no, x.o.receiver_name, x.rec && x.rec.document_no, x.g && x.g.no].join(' ').toLowerCase(); if (!q.split(/\s+/).every(function (w) { return hay.indexOf(w) >= 0; })) return false; }
      return true;
    });
    return rows.length ? rows.map(function (x) { return cardHtml(x.o, x.g, x.rec, {}); }).join('') : '<div class="empty">No Transfer matches.</div>';
  }
  async function paintTrack() {
    $('view').innerHTML = '<div class="empty"><span class="spin"></span>Reading every Transfer...</div>';
    try { await loadTrack(); }
    catch (e) { $('view').innerHTML = '<div class="err on">Could not be read: ' + esc(e.message || e) + '</div>'; return; }
    if (ST.tab !== 'track') return;
    var T = ST.trk, me = ST.store;
    $('view').innerHTML = '<div class="seg" id="sgDir">' + [['ALL', 'All'], ['SENT', 'Sent by ' + lab(me)], ['TO', 'Sent to ' + lab(me)]].map(function (c) { return '<button type="button" data-d="' + c[0] + '" class="' + (T.dir === c[0] ? 'on' : '') + '">' + esc(c[1]) + '</button>'; }).join('') + '</div>'
      + '<div class="seg" id="sgSt">' + [['ALL', 'Any'], ['OPEN', 'Not received'], ['RECEIVED', 'Received'], ['CANCELLED', 'Cancelled']].map(function (c) { return '<button type="button" data-s="' + c[0] + '" class="' + (T.st === c[0] ? 'on' : '') + '">' + esc(c[1]) + '</button>'; }).join('') + '</div>'
      + '<div class="search">' + ICON.search + '<input id="tQ" type="search" autocomplete="off" placeholder="Number, invoice, person" value="' + esc(T.q) + '"></div>'
      + (ST.gateNote ? '<div class="ok-note" style="color:var(--warn)">' + esc(ST.gateNote) + '</div>' : '')
      + '<div id="tList">' + trackList() + '</div>';
    var redraw = function () { $('tList').innerHTML = trackList(); };
    [].forEach.call($('sgDir').querySelectorAll('[data-d]'), function (b) { b.addEventListener('click', function () { T.dir = b.getAttribute('data-d'); [].forEach.call($('sgDir').children, function (x) { x.classList.toggle('on', x === b); }); redraw(); }); });
    [].forEach.call($('sgSt').querySelectorAll('[data-s]'), function (b) { b.addEventListener('click', function () { T.st = b.getAttribute('data-s'); [].forEach.call($('sgSt').children, function (x) { x.classList.toggle('on', x === b); }); redraw(); }); });
    $('tQ').addEventListener('input', function () { T.q = $('tQ').value; redraw(); });
  }

  /* ── start ──────────────────────────────────────────────────────────── */
  function fail(title, msg) {
    $('app').innerHTML = '<div class="empty" style="padding-top:90px"><div style="font-size:20px;font-weight:700;color:var(--txt);margin-bottom:8px">' + esc(title) + '</div>' + esc(msg) + '<div style="margin-top:18px"><a class="btn sm" style="display:inline-flex;text-decoration:none" href="launcher.html">Back to Apps</a></div></div>';
  }
  async function waitFor(fn, ms) { var t0 = Date.now(); while (!fn() && Date.now() - t0 < ms) await new Promise(function (ok) { setTimeout(ok, 60); }); return fn(); }
  var APP_KEY = { 'STORE 1': 'HOME_STORE_TRANSFER_S1', 'STORE 2': 'HOME_STORE_TRANSFER_S2' };
  /* #store=1 / #store=2 (also the older #store=STORE 1 form) -> 'STORE 1' / 'STORE 2', else '' */
  function storeFromHash_() { var m = /store=(?:STORE\s*)?([12])/i.exec(decodeURIComponent((location.hash || '').replace(/^#/, ''))); return m ? 'STORE ' + m[1] : ''; }
  /* each store has its own colour (Store 1 blue, Store 2 orange) and its own name in the title, so the wrong store is seen at a glance */
  function paintStoreLook(st) {
    var n = st === 'STORE 1' ? 1 : 2, c = n === 1 ? ['#0A84FF', 'rgba(10,132,255,.14)'] : ['#F97316', 'rgba(249,115,22,.16)'], r = document.documentElement.style;
    r.setProperty('--tint', c[0]); r.setProperty('--tint-bg', c[1]); document.title = 'Store ' + n + ' Inter-Transfer';
    try { document.querySelector('meta[name="theme-color"]').content = '#F2F2F7'; } catch (e) { }
  }
  async function start() {
    try {
      if (typeof SARV_GATE === 'undefined') return fail('Cannot open', 'sso-gate.js did not load.');
      var h0 = storeFromHash_();
      await SARV_GATE.boot({ url: SUPABASE_URL, key: SUPABASE_ANON_KEY, app: h0 ? APP_KEY[h0] : null, label: h0 ? lab(h0).replace(/^STORE/, 'Store') + ' Inter-Transfer' : 'Store Inter-Transfer' });
    } catch (e) { return; }   // boot() has already shown its reason or gone to the launcher
    if (!SB_READY) return fail('Not configured', 'The Supabase URL / key is not set.');
    await waitFor(function () { return !!sarvCurrentUser || !!sarvCurrentRole; }, 4000);
    /* ONE APP PER STORE (2026-12-20): the store comes from the address (#store=1 / #store=2) and is FIXED for this page: no switching, so a Store 1 entry can never
       be made in Store 2 by a tap. The Admin gives each user Store 1, Store 2 or both (Users › Manage access › Store 1 / Store 2 Inter-Transfer). An old link with no
       store takes the one store the user may open (the user's own store when both). */
    var want = storeFromHash_(), mine = ''; try { mine = (await sarvUserStore_()) || ''; } catch (e) { }
    if (!want) {
      var cand = ['STORE 1', 'STORE 2'].filter(function (x) { return SARV_GATE.can(APP_KEY[x]); });
      if (!cand.length) return fail('No access', 'Store 1 / Store 2 Inter-Transfer is switched off for your login. Ask the Admin (Users › Manage access).');
      want = cand.indexOf(mine) >= 0 ? mine : cand[0];
    }
    ST.canSwitch = false;
    ST.store = want;
    paintStoreLook(want);
    sarvSetStore(ST.store);
    if (!(await sarvCheckStoreCol_())) return fail('Not ready', 'Store Inter-Transfer needs sql/STORE1_MIGRATION.sql to be run first.');
    ST.d = newDraft();
    shell();
    window.addEventListener('hashchange', function () {
      var n = storeFromHash_(); if (!n || n === ST.store) return;
      if (!SARV_GATE.can(APP_KEY[n])) return fail('No access', lab(n).replace(/^STORE/, 'Store') + ' Inter-Transfer is switched off for your login. Ask the Admin (Users › Manage access).');
      paintStoreLook(n); setStore(n);
    });
    go('send', true);
    takeGate_();   // a Gate Out entry sent here from the ERP Gate Entry Board
    takeOpen_();   // the Receive / Track tab asked for by a Transfers card of the board
    // the Receive badge: Transfers that can be received now (read quietly once, then with the tab)
    loadPending().then(loadGate).then(paintBadge).catch(function () { });
    setInterval(function () { if (document.visibilityState === 'visible' && !SHEETS.length && !ST.busy && (ST.tab === 'recv' || ST.tab === 'track')) { /* lists refresh with the refresh button */ } }, 60000);
  }
  /* what the TF Report module (store-transfer-report.js) uses of this page */
  window.SarvTf = { ST: ST, esc: esc, openSheet: openSheet, closeSheet: closeSheet, pickSheet: pickSheet, toast: toast, loadItems: loadItems, loadCats: loadCats, shownCats: shownCats, catKey: catKey, btnTitle: btnTitle, itemSub2: itemSub2, BASE_BTNS: BASE_BTNS,
    gateMapOf: gateMapOf, stepsOf: stepsOf, askAdminPin: askAdminPin, lab: lab, other: other, ICON: ICON, empLabel: empLabel };
  window.SarvTransferPage = { _st: ST, start: start };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
