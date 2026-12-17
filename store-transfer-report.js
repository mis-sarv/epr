/* ════════════════════════════════════════════════════════════════════════
   TF REPORT   (store-transfer.html › 4th tab "TF Report", 2026-12-13; loaded after store-transfer-app.js, uses its helpers through window.SarvTf)
   ────────────────────────────────────────────────────────────────────────
   Every Store Inter-Transfer entry as report lines: ONE LINE PER ITEM of a Transfer, with all the entry's inputs as columns.
   The steps (each a bottom sheet, the same look as the page):
     1  KIND       Fabric / Printing Color / Printing Chemical / Washing Chemical / any button the Admin added / Other Category / All Items
                  (the same buttons as Add item)
     2  LIST       (not for All Items) All List  /  Choose Multiple (tick the items; Fabric = the merged names "2.200 KG - MINK")
     3  RANGE      From / To date, Show = All Transfers / Sent by this store / Sent to this store, Include cancelled, Preview / Download
     4  PREVIEW    the lines as a table (first 300), totals
     5  DOWNLOAD   the gate Reports popup: columns, Sort by, PDF orientation (compulsory) + binding margin, PDF text size, CSV / Excel / PDF / WhatsApp
                    (code ported from gate-reports.js; keep the PDF layout in step). An Admin can save the columns / text size / orientation / margin /
                    sort as the default for everybody (app_settings 'transfer_report_defaults', Admin PIN).
   DATA (read when the range is chosen, nothing is stored): outward_entries (Nature Transfer + the "Inter-Transfer ..." note, by outward_date) with their lines
   and items, the Receipt of each (inward_entries Nature Transfer, gate_pass_no = the Transfer No.) with its lines, and the gate side (gate_transfer_list of both
   stores, 120 days at most, so older Transfers have the gate columns empty). The status comes from the same pipeline the Track tab draws.
   FUTURE PROOF: the main columns are listed in COLS; every OTHER column of outward_entries / outward_lines (a column added to the database later) is added
   by itself as an optional "Entry: ..." / "Line: ..." column, so nothing a Transfer keeps is ever missing from the report.
   ════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var T = window.SarvTf;
  if (!T) return;
  var ST = T.ST, esc = T.esc, openSheet = T.openSheet, closeSheet = T.closeSheet, pickSheet = T.pickSheet, toast = T.toast, lab = T.lab, other = T.other;
  var NOTE_OUT = '%Inter-Transfer %', NOTE_IN = '%Inter-Transfer received%';
  var LIBS = {
    pdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
    table: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js',
    xlsx: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
  };
  var MAX_ROWS = 20, FS_MIN = 8, FS_MAX = 16, FS_DEF = 10, BIND_DEF = 1.25, BIND_MIN = 0.5, BIND_MAX = 2.5, MM_IN = 25.4, PREVIEW_MAX = 300, GATE_DAYS_MAX = 120;
  var $ = function (id) { return document.getElementById(id); };
  var dmy = function (s) { var p = String(s || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(s || ''); };
  var z2 = function (n) { return String(n).padStart(2, '0'); };
  var stampOf = function (v) { var d = new Date(v); if (!v || isNaN(d.getTime())) return ''; return z2(d.getDate()) + '/' + z2(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + z2(d.getHours()) + ':' + z2(d.getMinutes()); };
  var num = function (v) { var n = Number(v); return Number.isFinite(n) ? n : 0; };
  var fnum = function (v) { var n = Number(v); return Number.isFinite(n) ? String(+n.toFixed(4)) : ''; };
  var isCx = function (o) { return typeof isStoreRecordCancelled_ === 'function' && isStoreRecordCancelled_(o.notes); };
  var upKey = function (o) { return String(o.document_no || '').trim().toUpperCase(); };
  var title = function (k) { return String(k).replace(/_/g, ' ').replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }); };
  var KINDS = function () { return T.BASE_BTNS.concat(ST.cats || []).concat(['OTHER', 'ALL']); };

  /* ── the report rows ────────────────────────────────────────────────── */
  var KNOWN_O = ['id', 'document_no', 'outward_date', 'party_name', 'location', 'receiver_name', 'receiver_emp_code', 'receiver_designation', 'receiver_department', 'transport', 'notes', 'nature_of_dispatch', 'gate_pass_no', 'store', 'created_at', 'entry_type'];
  var KNOWN_L = ['id', 'outward_id', 'item_id', 'qty', 'uom', 'weight', 'weight_unit', 'machine_no', 'store', 'created_at', 'item_name', 'item_desc', 'item_cat', 'item_uom', 'items'];
  // the free remark and the signer / receiver kept inside the note: "Inter-Transfer STORE 1 → STORE 2 · remark · by NAME · receiver NAME (CODE)"
  function noteParts(n) {
    var p = String(n || '').split(' · ').slice(1), rem = [], by = '';
    p.forEach(function (x) { if (/^by /i.test(x)) by = x.slice(3).trim(); else if (!/^receiver /i.test(x) && !/^against /i.test(x) && !/^received by /i.test(x)) rem.push(x); });
    return { remark: rem.join(' · '), by: by };
  }
  function statusOf(r) {
    if (isCx(r.o)) return 'CANCELLED';
    var st = T.stepsOf(r.o, r.g, r.rec);
    return st[3].state === 'done' ? 'RECEIVED' : st[3].state === 'now' ? 'AT GATE · READY TO RECEIVE' : st[2].state === 'wait' ? 'ON THE WAY' : st[1].state === 'wait' ? 'AT SENDING GATE' : 'IN PROGRESS';
  }
  var gOut = function (r) { return ((r.g && r.g.trf) || {}).out || {}; };
  var gIn = function (r) { return r.g && !r.g.transit ? r.g : {}; };
  var recvBy = function (r) { var m = r.rec && /received by ([^·]+)/i.exec(r.rec.notes || ''); return m ? m[1].trim() : ''; };
  var lineSent = function (r) { return r.rl ? num(r.l.qty) : num(r.l.qty); };
  /* the main columns: k, h (heading), v(r, i) = the text, on = shown by default, num = a number (sorted as a number), s(r) = the value to sort by when it is not the text */
  var COLS = [
    { k: 'sr', h: 'Sr.', on: 1, num: 1, v: function (r, i) { return String(i + 1); }, s: function (r, i) { return i; } },
    { k: 'no', h: 'Transfer No.', on: 1, v: function (r) { return r.o.document_no || ''; } },
    { k: 'date', h: 'Date', on: 1, v: function (r) { return dmy(r.o.outward_date); }, s: function (r) { return String(r.o.outward_date || ''); } },
    { k: 'status', h: 'Status', on: 1, v: function (r) { return r.status; } },
    { k: 'from', h: 'From Store', on: 1, v: function (r) { return lab(r.o.store); } },
    { k: 'to', h: 'To Store', on: 1, v: function (r) { return lab(other(r.o.store)); } },
    { k: 'inv', h: 'Invoice No.', on: 1, v: function (r) { return r.o.gate_pass_no || ''; } },
    { k: 'item', h: 'Item Name', on: 1, v: function (r) { return r.name; } },
    { k: 'cat', h: 'Category', on: 0, v: function (r) { return r.cat; } },
    { k: 'desc', h: 'Description', on: 0, v: function (r) { return r.desc; } },
    { k: 'lot', h: 'Lot No.', on: 1, v: function (r) { return r.l.machine_no || ''; } },
    { k: 'qty', h: 'Qty', on: 1, num: 1, v: function (r) { return fnum(r.l.qty); }, s: function (r) { return num(r.l.qty); } },
    { k: 'uom', h: 'UOM', on: 1, v: function (r) { return r.l.uom || (r.it && r.it.uom) || ''; } },
    { k: 'wt', h: 'Weight', on: 1, num: 1, v: function (r) { return num(r.l.weight) > 0 ? fnum(r.l.weight) : ''; }, s: function (r) { return num(r.l.weight); } },
    { k: 'wu', h: 'Weight Unit', on: 0, v: function (r) { return num(r.l.weight) > 0 ? (r.l.weight_unit || 'KGS') : ''; } },
    { k: 'who', h: 'Receiver / Sent By', on: 1, v: function (r) { return r.o.receiver_name || ''; } },
    { k: 'emp', h: 'Emp Code', on: 0, v: function (r) { return r.o.receiver_emp_code || ''; } },
    { k: 'desig', h: 'Designation', on: 0, v: function (r) { return r.o.receiver_designation || ''; } },
    { k: 'dept', h: 'Department', on: 0, v: function (r) { return r.o.receiver_department || ''; } },
    { k: 'veh', h: 'Vehicle / Transport', on: 1, v: function (r) { return r.o.transport || ''; } },
    { k: 'signed', h: 'Entry Signed By', on: 0, v: function (r) { return noteParts(r.o.notes).by; } },
    { k: 'rem', h: 'Remarks', on: 0, v: function (r) { return noteParts(r.o.notes).remark; } },
    { k: 'made', h: 'Entry Made At', on: 0, v: function (r) { return stampOf(r.o.created_at); }, s: function (r) { return String(r.o.created_at || ''); } },
    { k: 'party', h: 'Party', on: 0, v: function (r) { return r.o.party_name || ''; } },
    { k: 'loc', h: 'Location', on: 0, v: function (r) { return r.o.location || ''; } },
    { k: 'code', h: 'Item Code', on: 0, v: function (r) { return (r.it && r.it.item_code) || ''; } },
    { k: 'make', h: 'Make / Brand', on: 0, v: function (r) { return (r.it && r.it.make) || ''; } },
    { k: 'size', h: 'Item Size', on: 0, v: function (r) { return (r.it && r.it.item_size) || ''; } },
    { k: 'mat', h: 'Material Type', on: 0, v: function (r) { return (r.it && r.it.material_type) || ''; } },
    // the receiving side
    { k: 'rno', h: 'Receipt No.', on: 1, v: function (r) { return r.rec ? r.rec.document_no || '' : ''; } },
    { k: 'rdate', h: 'Received On', on: 1, v: function (r) { return r.rec ? dmy(r.rec.receiving_date) : ''; }, s: function (r) { return r.rec ? String(r.rec.receiving_date || '') : ''; } },
    { k: 'rqty', h: 'Received Qty', on: 1, num: 1, v: function (r) { return r.rq == null ? '' : fnum(r.rq); }, s: function (r) { return r.rq == null ? -1 : num(r.rq); } },
    { k: 'short', h: 'Short Qty', on: 0, num: 1, v: function (r) { return r.rq == null ? '' : fnum(num(r.l.qty) - num(r.rq)); }, s: function (r) { return r.rq == null ? -1e12 : num(r.l.qty) - num(r.rq); } },
    { k: 'rwt', h: 'Received Weight', on: 0, num: 1, v: function (r) { return r.rw ? fnum(r.rw) : ''; }, s: function (r) { return num(r.rw); } },
    { k: 'rby', h: 'Received By', on: 1, v: function (r) { return recvBy(r); } },
    { k: 'rrem', h: 'Receipt Remarks', on: 0, v: function (r) { return r.rec ? noteParts(String(r.rec.notes || '').replace(/^Inter-Transfer received/, 'Inter-Transfer')).remark : ''; } },
    // the gates
    { k: 'gtno', h: 'Gate Transfer No.', on: 0, v: function (r) { return gOut(r).no || ''; } },
    { k: 'gtat', h: 'Gate Out Time', on: 0, v: function (r) { return stampOf(gOut(r).at); }, s: function (r) { return String(gOut(r).at || ''); } },
    { k: 'gtveh', h: 'Gate Out Vehicle', on: 0, v: function (r) { return gOut(r).vehicle || ''; } },
    { k: 'gtdrv', h: 'Gate Out Driver / Person', on: 0, v: function (r) { return gOut(r).driver || ''; } },
    { k: 'gtgrd', h: 'Gate Out Guard', on: 0, v: function (r) { return gOut(r).guard || ''; } },
    { k: 'grno', h: 'Gate Receive No.', on: 0, v: function (r) { return gIn(r).no || ''; } },
    { k: 'grat', h: 'Gate In Time', on: 0, v: function (r) { return stampOf(gIn(r).inTime); }, s: function (r) { return String(gIn(r).inTime || ''); } },
    { k: 'grveh', h: 'Gate In Vehicle', on: 0, v: function (r) { return gIn(r).vehicle || ''; } },
    { k: 'grgrd', h: 'Gate In Guard', on: 0, v: function (r) { return gIn(r).guard || ''; } }
  ];
  var EXTRA = [];   // the other database columns found in the data (built by buildRows)
  function allCols() { return COLS.concat(EXTRA); }

  /* ── state ──────────────────────────────────────────────────────────── */
  var R = null;   // the wizard / report state
  function fresh() {
    var t = (typeof today === 'function' ? today() : new Date().toISOString().slice(0, 10)), m1 = t.slice(0, 8) + '01';
    return { kind: '', mode: 'ALL', ids: {}, names: [], from: m1, to: t, dir: 'ALL', cx: false, rows: [], data: null, note: '', cols: null, fs: FS_DEF, orient: '', bind: BIND_DEF, sortKey: '', sortDir: 'asc', busy: false, gateCut: false };
  }
  var DEF = null;   // the Admin's default {cols, fs, orient, bind, sortKey, sortDir}
  async function loadDefaults() {
    try {
      var q = await SB.from('app_settings').select('value').eq('key', 'transfer_report_defaults').maybeSingle();
      DEF = q && q.data && q.data.value && typeof q.data.value === 'object' ? q.data.value : null;
    } catch (e) { DEF = null; }
  }
  function applyDefaults() {
    var known = {}; allCols().forEach(function (c) { known[c.k] = 1; });
    var on = DEF && Array.isArray(DEF.cols) ? DEF.cols.filter(function (k) { return known[k]; }) : null;
    R.cols = {}; allCols().forEach(function (c) { R.cols[c.k] = on && on.length ? on.indexOf(c.k) >= 0 : !!c.on; });
    R.fs = DEF && +DEF.fs >= FS_MIN && +DEF.fs <= FS_MAX ? Math.round(+DEF.fs) : FS_DEF;
    R.orient = DEF && (DEF.orient === 'landscape' || DEF.orient === 'portrait') ? DEF.orient : '';
    R.bind = DEF && +DEF.bind >= BIND_MIN && +DEF.bind <= BIND_MAX ? +DEF.bind : BIND_DEF;
    R.sortKey = DEF && known[DEF.sortKey] ? DEF.sortKey : ''; R.sortDir = DEF && DEF.sortDir === 'desc' ? 'desc' : 'asc';
  }

  /* ── step 1 / 2: kind + list ────────────────────────────────────────── */
  function start() {
    R = fresh();
    var rec = openSheet('TF Report', '<div class="empty"><span class="spin"></span>Loading...</div>');
    Promise.all([T.loadItems(), T.loadCats(), loadDefaults()]).then(function () {
      rec.body.innerHTML = '<div class="sec f" style="margin-top:4px">Which items is the report of? Every Store Inter-Transfer entry that has them is listed, one line per item.</div><div class="tiles">'
        + KINDS().map(function (k) {
          var label = k === 'ALL' ? 'All Items' : T.btnTitle(k);
          return '<button type="button" class="tile' + (k === 'OTHER' || k === 'ALL' ? ' o' : '') + '" data-k="' + esc(k) + '"><b>' + esc(label.toUpperCase()) + '</b><span>' + (k === 'ALL' ? 'every item, every category' : k === 'FABRIC' ? 'Fabric Master items' : k === 'OTHER' ? 'all other categories' : 'Item Master') + '</span></button>';
        }).join('') + '</div>';
      [].forEach.call(rec.body.querySelectorAll('[data-k]'), function (b) {
        b.addEventListener('click', function () { R.kind = b.getAttribute('data-k'); if (R.kind === 'ALL') { closeSheet(rec); rangeSheet(); } else listChoice(rec); });
      });
    }).catch(function (e) { rec.body.innerHTML = '<div class="err on">' + esc(e.message || e) + '</div>'; });
  }
  function kindTitle() { return R.kind === 'ALL' ? 'All Items' : T.btnTitle(R.kind); }
  function listChoice(prev) {
    closeSheet(prev);
    var rec = openSheet(kindTitle(), '<div class="sec f" style="margin-top:4px">The report of ' + esc(kindTitle()) + ':</div><div class="tiles" style="grid-template-columns:1fr">'
      + '<button type="button" class="tile" data-m="ALL"><b>ALL LIST</b><span>every ' + esc(kindTitle().toLowerCase()) + ' item</span></button>'
      + '<button type="button" class="tile" data-m="MULTI"><b>CHOOSE MULTIPLE</b><span>tick the items you want</span></button></div>');
    rec.body.querySelector('[data-m="ALL"]').addEventListener('click', function () { R.mode = 'ALL'; R.ids = {}; closeSheet(rec); rangeSheet(); });
    rec.body.querySelector('[data-m="MULTI"]').addEventListener('click', function () {
      rec.body.querySelector('[data-m="MULTI"]').disabled = true;
      kindItems().then(function (rows) {
        if (!rows.length) { rec.body.querySelector('[data-m="MULTI"]').disabled = false; return toast('No item to choose in ' + esc(kindTitle()) + '.', 'warn'); }
        closeSheet(rec); multiSheet(rows);
      }).catch(function (e) { rec.body.querySelector('[data-m="MULTI"]').disabled = false; toast(esc(e.message || e), 'error'); });
    });
  }
  // the items of the chosen kind, as {id, t (name), s (sub)}
  async function kindItems() {
    await T.loadItems();
    var shown = T.shownCats(), k = R.kind, out = [];
    if (k === 'FABRIC') {
      var q = await SB.from('fabric_item_master').select('*').eq('is_active', true).order('fabric_name');
      if (q.error) throw new Error(/fabric_item_master/i.test(q.error.message || '') ? 'The server needs sql/FABRIC_TRANSFER_ITEMS_MIGRATION.sql (Admin: run it in the Supabase SQL Editor).' : (q.error.message || q.error));
      var seen = {};
      (q.data || []).forEach(function (r) { var o = seen[r.item_id]; if (!o) { o = seen[r.item_id] = { id: r.item_id, t: r.merged_name, units: [] }; out.push(o); } if (o.units.indexOf(r.unit) < 0) o.units.push(r.unit); });
      out.forEach(function (o) { o.s = o.units.join(', '); });
      return out;
    }
    ST.items.forEach(function (i) {
      var c = T.catKey(i.category);
      if (k === 'OTHER' ? !shown[c] : c === k) out.push({ id: i.id, t: i.name || '', s: T.itemSub2(i) });
    });
    return out;
  }
  function multiSheet(rows) {
    var sel = Object.assign({}, R.ids), q = '';
    var rec = openSheet(kindTitle() + ' · choose', '', { right: 'Next', onOk: function (r) {
      var n = Object.keys(sel).length; if (!n) return toast('Tick at least one item.', 'warn');
      R.mode = 'MULTI'; R.ids = sel; closeSheet(r); rangeSheet();
    } });
    rec.body.innerHTML = '<div class="search" style="margin-bottom:8px"><span style="color:var(--sub)">⌕</span><input type="search" id="mq" autocomplete="off" placeholder="Search"></div>'
      + '<div style="display:flex;gap:8px;padding:0 16px 8px"><button type="button" class="btn sm gray" id="mAll">Tick shown</button><button type="button" class="btn sm gray" id="mNone">Clear</button><span class="hint" id="mCnt" style="margin-left:auto;align-self:center"></span></div><div class="grp plist" id="mList"></div>';
    function match() { var w = q.trim(); return rows.filter(function (r) { return !w || sarvSearchMatch([r.t, r.s], w); }); }
    function draw() {
      var list = match();
      $('mList').innerHTML = list.slice(0, 300).map(function (r) { return '<button type="button" class="row" data-id="' + esc(r.id) + '"><span class="mid"><b>' + esc(r.t) + '</b>' + (r.s ? '<span class="s">' + esc(r.s) + '</span>' : '') + '</span><span class="v" style="flex:0 0 auto;font-size:20px;color:var(--tint)">' + (sel[r.id] ? '☑' : '☐') + '</span></button>'; }).join('')
        + (list.length > 300 ? '<div class="row"><span class="hint">' + (list.length - 300) + ' more: type to narrow the list</span></div>' : '') + (list.length ? '' : '<div class="row"><span class="hint">Nothing matches.</span></div>');
      $('mCnt').textContent = Object.keys(sel).length + ' ticked';
    }
    rec.body.querySelector('#mq').addEventListener('input', function (e) { q = e.target.value; draw(); });
    rec.body.querySelector('#mAll').addEventListener('click', function () { match().forEach(function (r) { sel[r.id] = 1; }); draw(); });
    rec.body.querySelector('#mNone').addEventListener('click', function () { sel = {}; draw(); });
    $('mList').addEventListener('click', function (e) { var b = e.target.closest('[data-id]'); if (!b) return; var id = b.getAttribute('data-id'); if (sel[id]) delete sel[id]; else sel[id] = 1; draw(); });
    draw();
  }

  /* ── step 3: the range ──────────────────────────────────────────────── */
  function rangeSheet() {
    var me = ST.store, rec = openSheet('Report range', '', { left: 'Close' });
    function draw() {
      rec.body.innerHTML = '<div class="sec">Items</div><div class="grp"><div class="row"><span class="l">Report of</span><span class="v set">' + esc(kindTitle()) + (R.mode === 'MULTI' ? ' · ' + Object.keys(R.ids).length + ' chosen' : R.kind === 'ALL' ? '' : ' · all list') + '</span></div></div>'
        + '<div class="sec">Dates</div><div class="grp">'
        + '<label class="row"><span class="l">From</span><input class="v" id="rFrom" type="date" value="' + esc(R.from) + '"></label>'
        + '<label class="row"><span class="l">To</span><input class="v" id="rTo" type="date" value="' + esc(R.to) + '"></label></div>'
        + '<div class="sec">Show</div><div class="seg" id="rDir">' + [['ALL', 'All Transfers'], ['SENT', 'Sent by ' + lab(me)], ['TO', 'Sent to ' + lab(me)]].map(function (c) { return '<button type="button" data-d="' + c[0] + '" class="' + (R.dir === c[0] ? 'on' : '') + '">' + esc(c[1]) + '</button>'; }).join('') + '</div>'
        + '<div class="grp" style="margin-top:12px"><label class="row"><span class="l">Include cancelled</span><input id="rCx" type="checkbox" style="width:22px;height:22px" ' + (R.cx ? 'checked' : '') + '></label></div>'
        + '<div class="ok-note" id="rInfo">Choose the dates, then Preview or Download.</div>'
        + '<div class="err" id="rErr"></div>'
        + '<button type="button" class="btn sec2" id="bPrev">Preview</button><button type="button" class="btn" id="bDown">Download</button>';
      $('rFrom').addEventListener('change', function (e) { R.from = e.target.value || R.from; if (R.to < R.from) { R.to = R.from; $('rTo').value = R.to; } R.data = null; });
      $('rTo').addEventListener('change', function (e) { R.to = e.target.value || R.to; if (R.to < R.from) { R.from = R.to; $('rFrom').value = R.from; } R.data = null; });
      [].forEach.call(rec.body.querySelectorAll('[data-d]'), function (b) { b.addEventListener('click', function () { R.dir = b.getAttribute('data-d'); R.data = null; [].forEach.call(rec.body.querySelectorAll('[data-d]'), function (x) { x.classList.toggle('on', x === b); }); }); });
      $('rCx').addEventListener('change', function (e) { R.cx = e.target.checked; R.data = null; });
      $('bPrev').addEventListener('click', function () { go(rec, 'preview'); });
      $('bDown').addEventListener('click', function () { go(rec, 'download'); });
    }
    async function go(r, what) {
      if (R.busy) return; var err = $('rErr'), info = $('rInfo'); err.classList.remove('on');
      if (!R.from || !R.to) { err.textContent = 'Choose both dates.'; err.classList.add('on'); return; }
      R.busy = true; $('bPrev').disabled = $('bDown').disabled = true; info.innerHTML = '<span class="spin"></span>Reading the Transfers...';
      try {
        await build();
        if (!R.rows.length) { info.textContent = 'No Transfer line matches these choices.'; return; }
        info.textContent = R.rows.length + ' line' + (R.rows.length === 1 ? '' : 's') + ' in ' + R.nTr + ' Transfer' + (R.nTr === 1 ? '' : 's') + '.' + (R.note ? ' ' + R.note : '');
        if (what === 'preview') previewSheet(); else downloadSheet();
      } catch (e) { err.textContent = 'Could not be read: ' + (e && e.message ? e.message : e); err.classList.add('on'); info.textContent = ''; }
      finally { R.busy = false; if ($('bPrev')) $('bPrev').disabled = $('bDown').disabled = false; }
    }
    draw();
  }

  /* ── the data ───────────────────────────────────────────────────────── */
  function chunks(a, n) { var o = []; for (var i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; }
  async function par(jobs, n) { var out = [], i = 0; async function w() { while (i < jobs.length) { var k = i++; out[k] = await jobs[k](); } } await Promise.all(Array.apply(null, Array(Math.min(n, jobs.length || 1))).map(w)); return out; }
  async function build() {
    var me = ST.store, heads = [];
    for (var off = 0; off < 10000; off += 1000) {
      var q = await SB.from('outward_entries').select('*').eq('nature_of_dispatch', 'Transfer').ilike('notes', NOTE_OUT).gte('outward_date', R.from).lte('outward_date', R.to).order('outward_date').order('created_at').range(off, off + 999);
      if (q.error) throw q.error;
      heads = heads.concat(q.data || []);
      if (!q.data || q.data.length < 1000) break;
    }
    heads = heads.filter(function (o) { return (R.cx || !isCx(o)) && (R.dir === 'ALL' || (R.dir === 'SENT' ? o.store === me : o.store !== me)); });
    var lres = await par(chunks(heads.map(function (o) { return o.id; }), 40).map(function (ids) { return async function () { var r = await SB.from('outward_lines').select('*,items(*)').in('outward_id', ids).order('created_at'); if (r.error) throw r.error; return r.data || []; }; }), 4);
    var linesBy = {}; lres.forEach(function (a) { a.forEach(function (l) { (linesBy[l.outward_id] = linesBy[l.outward_id] || []).push(l); }); });
    // the Receipts of these Transfers (the Receipt keeps the Transfer No. as its gate_pass_no)
    var nos = heads.map(function (o) { return o.document_no; }).filter(Boolean), recBy = {};
    (await par(chunks(nos, 40).map(function (n) { return async function () { var r = await SB.from('inward_entries').select('*').eq('nature_of_inward', 'Transfer').ilike('notes', NOTE_IN).in('gate_pass_no', n); return r.error ? [] : (r.data || []); }; }), 4))
      .forEach(function (a) { a.forEach(function (x) { if (!isCx(x)) recBy[String(x.gate_pass_no || '').trim().toUpperCase()] = x; }); });
    var recIds = Object.keys(recBy).map(function (k) { return recBy[k].id; }), rlBy = {};
    (await par(chunks(recIds, 40).map(function (ids) { return async function () { var r = await SB.from('inward_lines').select('*').in('inward_id', ids); return r.error ? [] : (r.data || []); }; }), 4))
      .forEach(function (a) { a.forEach(function (l) { var m = rlBy[l.inward_id] || (rlBy[l.inward_id] = {}); (m[l.item_id] = m[l.item_id] || []).push({ qty: num(l.qty), wt: num(l.weight) }); }); });
    // the gate side: both stores' views (120 days at most; older Transfers have no gate columns)
    var days = Math.max(1, Math.round((Date.now() - new Date(R.from + 'T00:00:00').getTime()) / 86400000) + 2);
    R.gateCut = days > GATE_DAYS_MAX; var gm = {};
    try { var a = await T.gateMapOf(me, Math.min(days, GATE_DAYS_MAX)), b = await T.gateMapOf(other(me), Math.min(days, GATE_DAYS_MAX)); gm = Object.assign({}, b, a); } catch (e) { }
    // the item filter
    var shown = T.shownCats(), k = R.kind, ids = R.ids;
    function itemOk(it, l) {
      if (k === 'ALL') return true;
      if (R.mode === 'MULTI') return !!ids[l.item_id];
      var c = T.catKey((it && it.category) || l.item_cat);
      return k === 'OTHER' ? !shown[c] : c === k;
    }
    var rows = [], trSet = {}, extraO = {}, extraL = {};
    heads.forEach(function (o) {
      var rec = recBy[upKey(o)] || null, g = gm[upKey(o)] || null, rmap = rec ? (rlBy[rec.id] || {}) : null, alloc = rec ? allocRecv(linesBy[o.id] || [], rmap) : null;
      (linesBy[o.id] || []).forEach(function (l) {
        var it = l.items || null;
        if (!itemOk(it, l)) return;
        var rq = null, rw = null;
        if (rec) { var rc = alloc[l.id] || { qty: 0, wt: 0 }; rq = rc.qty; rw = rc.wt; }
        var r = { o: o, l: l, it: it, rec: rec, g: g, rq: rq, rw: rw };
        r.name = (it && it.name) || l.item_name || ''; r.cat = (it && it.category) || l.item_cat || ''; r.desc = (it && it.description) || l.item_desc || '';
        r.status = statusOf(r);
        rows.push(r); trSet[o.id] = 1;
        Object.keys(o).forEach(function (kk) { if (KNOWN_O.indexOf(kk) < 0) extraO[kk] = 1; });
        Object.keys(l).forEach(function (kk) { if (KNOWN_L.indexOf(kk) < 0) extraL[kk] = 1; });
      });
    });
    // every other column of the database row = an optional column (a column added later shows up by itself)
    EXTRA = Object.keys(extraO).sort().map(function (kk) { return { k: 'o:' + kk, h: 'Entry: ' + title(kk), on: 0, v: function (r) { return plain(r.o[kk]); } }; })
      .concat(Object.keys(extraL).sort().map(function (kk) { return { k: 'l:' + kk, h: 'Line: ' + title(kk), on: 0, v: function (r) { return plain(r.l[kk]); } }; }));
    if (!R.cols) applyDefaults(); else allCols().forEach(function (c) { if (!(c.k in R.cols)) R.cols[c.k] = !!c.on; });
    R.rows = rows; R.nTr = Object.keys(trSet).length;
    R.note = R.gateCut ? 'Gate columns are filled for the last ' + GATE_DAYS_MAX + ' days only.' : '';
    return rows;
  }
  /* The received qty / weight of each SENT line (2026-12-17): a Receipt now has one line per sent line, so each line shows its OWN received qty. A receive line of the
     same item and the same qty is matched first (so a short receipt lands on the right line), then the rest in order; an older Receipt that merged two lines of
     one item (fewer receive lines than sent lines) is spread over the sent lines in order, each up to its sent qty, weight in proportion. */
  function allocRecv(sent, rmap) {
    var res = {}, byItem = {};
    sent.forEach(function (l) { (byItem[l.item_id] = byItem[l.item_id] || []).push(l); });
    Object.keys(byItem).forEach(function (it) {
      var ls = byItem[it], rec = (rmap[it] || []).slice(), left = [];
      ls.forEach(function (l) { var i = -1; rec.forEach(function (r, k) { if (i < 0 && Math.abs(r.qty - num(l.qty)) < 1e-9) i = k; }); if (i >= 0) { res[l.id] = rec.splice(i, 1)[0]; } else left.push(l); });
      if (!left.length) return;
      if (rec.length >= left.length) { left.forEach(function (l) { res[l.id] = rec.shift(); }); return; }
      var tq = rec.reduce(function (a, r) { return a + r.qty; }, 0), tw = rec.reduce(function (a, r) { return a + r.wt; }, 0), pool = tq;
      left.forEach(function (l) { var g = Math.min(pool, num(l.qty)); pool -= g; res[l.id] = { qty: g, wt: tq > 0 ? tw * g / tq : 0 }; });
    });
    return res;
  }
  function plain(v) { if (v == null) return ''; if (typeof v === 'object') { try { return JSON.stringify(v); } catch (e) { return ''; } } return String(v); }

  /* ── sorted rows + matrix ───────────────────────────────────────────── */
  function chosenCols() { return allCols().filter(function (c) { return R.cols[c.k]; }); }
  function sortedRows() {
    var rows = R.rows.map(function (r, i) { return { r: r, i: i }; }), key = R.sortKey, c = allCols().filter(function (x) { return x.k === key; })[0], dir = R.sortDir === 'desc' ? -1 : 1;
    if (!c) return rows.map(function (x) { return x.r; });   // the usual order: date, then the Transfer No., then the line
    var val = function (x) { return c.s ? c.s(x.r, x.i) : c.v(x.r, x.i); };
    rows.sort(function (a, b) {
      var va = val(a), vb = val(b), ea = va === '' || va == null, eb = vb === '' || vb == null;
      if (ea || eb) return ea && eb ? a.i - b.i : ea ? 1 : -1;   // empty cells last, whatever the direction
      var d = c.num ? num(va) - num(vb) : String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' });
      return (d * dir) || (a.i - b.i);
    });
    return rows.map(function (x) { return x.r; });
  }
  function matrix(rows, cols) { return rows.map(function (r, i) { return cols.map(function (c) { return c.v(r, i); }); }); }
  function totals(rows) {
    var by = {}; rows.forEach(function (r) { var u = r.l.uom || (r.it && r.it.uom) || ''; by[u] = (by[u] || 0) + num(r.l.qty); });
    return Object.keys(by).map(function (u) { return +by[u].toFixed(4) + ' ' + u; }).join(' · ');
  }

  /* ── step 4: the preview ────────────────────────────────────────────── */
  function previewSheet() {
    var cols = chosenCols(), rows = sortedRows(), shown = rows.slice(0, PREVIEW_MAX);
    var rec = openSheet('Preview', '', { left: 'Back', right: 'Download', onOk: function (r) { closeSheet(r); downloadSheet(); } });
    rec.sh.style.maxWidth = '960px';
    rec.body.innerHTML = '<div class="ok-note" style="margin-top:4px"><b>' + esc(kindTitle()) + '</b> · ' + esc(dmy(R.from)) + (R.to !== R.from ? ' to ' + esc(dmy(R.to)) : '') + '<br>' + rows.length + ' line' + (rows.length === 1 ? '' : 's') + ' · ' + R.nTr + ' Transfer' + (R.nTr === 1 ? '' : 's') + ' · Qty ' + esc(totals(rows)) + (R.note ? '<br>' + esc(R.note) : '') + '</div>'
      + '<div class="ptab"><table><thead><tr>' + cols.map(function (c) { return '<th>' + esc(c.h) + '</th>'; }).join('') + '</tr></thead><tbody>'
      + shown.map(function (r, i) { return '<tr>' + cols.map(function (c) { var v = c.v(r, i); return '<td' + (c.num ? ' class="n"' : '') + '>' + esc(v) + '</td>'; }).join('') + '</tr>'; }).join('')
      + '</tbody></table></div>' + (rows.length > PREVIEW_MAX ? '<div class="sec f" style="text-align:center">The first ' + PREVIEW_MAX + ' lines are shown here; the downloaded file has all ' + rows.length + '.</div>' : '')
      + '<div class="sec f" style="text-align:center">Columns, sort and format are chosen in Download.</div>';
  }

  /* ── step 5: the Download popup (the gate Reports popup) ────────────── */
  function say(m, t) { toast(esc(m), t === 'error' ? 'error' : t === 'info' ? '' : ''); }
  function downloadSheet() {
    var rec = openSheet('Download report', '', { left: 'Close' }), admin = typeof isAdmin === 'function' && isAdmin();
    function draw() {
      var cols = allCols();
      rec.body.innerHTML = '<div class="ok-note" id="dInfo" style="margin-top:4px"></div>'
        + '<div class="sec">Columns (tap to add / remove) <button type="button" id="cReset" style="float:right;color:var(--tint);text-transform:none;font-weight:600">Reset</button></div>'
        + '<div class="chips" id="cList">' + cols.map(function (c) { return '<button type="button" class="pill" data-c="' + esc(c.k) + '" style="' + (R.cols[c.k] ? 'background:var(--tint);color:#fff' : '') + '">' + esc(c.h) + '</button>'; }).join('') + '</div>'
        + '<div class="sec">Sort by</div><div class="grp"><div class="row"><select id="sKey" class="v" style="background:none;border:0;outline:0;text-align:right;color:var(--txt)"><option value="">Date, Transfer No. (usual)</option>' + cols.map(function (c) { return '<option value="' + esc(c.k) + '"' + (R.sortKey === c.k ? ' selected' : '') + '>' + esc(c.h) + '</option>'; }).join('') + '</select>'
        + '<button type="button" id="sDir" style="color:var(--tint);font-weight:700;margin-left:12px">' + (R.sortDir === 'desc' ? 'Z-A ↓' : 'A-Z ↑') + '</button></div></div>'
        + '<div class="sec">PDF orientation <span style="color:var(--bad)">*</span> <span style="text-transform:none;color:var(--sub)">· choose one for PDF / WhatsApp</span></div><div class="seg" id="oSeg">'
        + '<button type="button" data-o="landscape" class="' + (R.orient === 'landscape' ? 'on' : '') + '">Landscape</button><button type="button" data-o="portrait" class="' + (R.orient === 'portrait' ? 'on' : '') + '">Portrait</button></div>'
        + '<div class="grp" style="margin-top:10px" id="bRow"' + (R.orient ? '' : ' hidden') + '><label class="row"><span class="l" id="bLbl">' + (R.orient === 'portrait' ? 'Left margin (punching side)' : 'Top margin (punching side)') + '</span><input class="v" id="bVal" type="number" step="0.05" min="' + BIND_MIN + '" max="' + BIND_MAX + '" inputmode="decimal" value="' + R.bind + '" style="max-width:5rem"><span style="color:var(--sub)">inch</span></label></div>'
        + '<div class="grp" style="margin-top:10px"><div class="row"><span class="l">PDF text size</span><span class="v" style="display:flex;justify-content:flex-end;gap:14px;align-items:center"><button type="button" id="fMin" class="pill" style="font-size:18px;padding:2px 14px">−</button><b id="fVal" style="color:var(--txt)">' + R.fs + '</b><button type="button" id="fPlus" class="pill" style="font-size:18px;padding:2px 14px">+</button></span></div></div>'
        + (admin ? '<div class="ok-note" style="background:rgba(255,149,0,.12);color:var(--warn)"><b>Admin · default for this report</b><div style="margin-top:2px;font-size:12px" id="aNote">' + (DEF ? 'A default is saved: columns ' + (DEF.cols || []).length + ', text ' + (DEF.fs || '-') + ', ' + (DEF.orient || 'no orientation') + '.' : 'No default saved: the built-in one is used.') + '</div><div style="display:flex;gap:8px;margin-top:8px"><button type="button" class="btn sm" id="aSave" style="flex:1;background:var(--warn);color:#000">Save as default</button><button type="button" class="btn sm gray" id="aClear" style="flex:1">Built-in default</button></div></div>' : '')
        + '<div class="err" id="dErr"></div>'
        + '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:0 16px;margin-top:16px"><button type="button" class="btn" data-do="csv" style="margin:0;background:#0f9d58">CSV</button><button type="button" class="btn" data-do="xlsx" style="margin:0;background:#1d7a46">Excel</button>'
        + '<button type="button" class="btn" data-do="pdf" style="margin:0;background:#e5372d">PDF</button><button type="button" class="btn" data-do="wa" style="margin:0;background:#25D366">WhatsApp</button></div>'
        + '<div class="sec f" style="text-align:center;margin-top:10px">PDF: A4 fitted to the page width, at most ' + MAX_ROWS + ' rows a page, a "+" punching mark at the middle of the binding margin on every page, Page n of N.</div>';
      paint();
      [].forEach.call(rec.body.querySelectorAll('[data-c]'), function (b) { b.addEventListener('click', function () { var k = b.getAttribute('data-c'); var n = chosenCols().length; if (R.cols[k] && n <= 1) return toast('At least one column stays on.', 'warn'); R.cols[k] = !R.cols[k]; b.style.background = R.cols[k] ? 'var(--tint)' : ''; b.style.color = R.cols[k] ? '#fff' : ''; paint(); }); });
      $('cReset').addEventListener('click', function () { applyDefaults(); draw(); });
      $('sKey').addEventListener('change', function (e) { R.sortKey = e.target.value; });
      $('sDir').addEventListener('click', function () { R.sortDir = R.sortDir === 'desc' ? 'asc' : 'desc'; $('sDir').textContent = R.sortDir === 'desc' ? 'Z-A ↓' : 'A-Z ↑'; });
      [].forEach.call(rec.body.querySelectorAll('[data-o]'), function (b) { b.addEventListener('click', function () { R.orient = b.getAttribute('data-o'); R.bind = (DEF && +DEF.bind >= BIND_MIN && +DEF.bind <= BIND_MAX) ? +DEF.bind : BIND_DEF; $('bRow').hidden = false; $('bVal').value = R.bind; $('bLbl').textContent = R.orient === 'portrait' ? 'Left margin (punching side)' : 'Top margin (punching side)'; [].forEach.call(rec.body.querySelectorAll('[data-o]'), function (x) { x.classList.toggle('on', x === b); }); }); });
      $('bVal').addEventListener('change', function (e) { var v = +e.target.value; R.bind = Math.min(BIND_MAX, Math.max(BIND_MIN, isFinite(v) && v > 0 ? v : BIND_DEF)); e.target.value = R.bind; });
      $('fMin').addEventListener('click', function () { R.fs = Math.max(FS_MIN, R.fs - 1); $('fVal').textContent = R.fs; });
      $('fPlus').addEventListener('click', function () { R.fs = Math.min(FS_MAX, R.fs + 1); $('fVal').textContent = R.fs; });
      [].forEach.call(rec.body.querySelectorAll('[data-do]'), function (b) { b.addEventListener('click', function () { run(b.getAttribute('data-do'), rec); }); });
      var as = $('aSave'); if (as) as.addEventListener('click', adminSave);
      var ac = $('aClear'); if (ac) ac.addEventListener('click', adminClear);
    }
    function paint() { var n = chosenCols().length; $('dInfo').innerHTML = '<b>' + esc(kindTitle()) + '</b> · ' + esc(dmy(R.from)) + (R.to !== R.from ? ' to ' + esc(dmy(R.to)) : '') + ' · ' + R.rows.length + ' line' + (R.rows.length === 1 ? '' : 's') + ' · ' + n + ' column' + (n === 1 ? '' : 's'); }
    draw();
  }
  async function saveDefault(val, ask) {
    var pin = await T.askAdminPin(ask); if (pin == null) return;
    var r = await SB.rpc('admin_save_setting', { p_key: 'transfer_report_defaults', p_value: val, p_admin_pin: pin });
    if (r.error) return toast('Not saved: ' + esc(r.error.message || r.error), 'error');
    if (!r.data) return toast('Incorrect Admin PIN; not saved.', 'error');
    DEF = val; toast('Default saved for everybody.');
    var n = $('aNote'); if (n) n.textContent = val ? 'A default is saved: columns ' + (val.cols || []).length + ', text ' + (val.fs || '-') + ', ' + (val.orient || 'no orientation') + '.' : 'No default saved: the built-in one is used.';
  }
  function adminSave() {
    saveDefault({ cols: chosenCols().map(function (c) { return c.k; }), fs: R.fs, orient: R.orient || '', bind: R.bind, sortKey: R.sortKey || '', sortDir: R.sortDir }, 'Save the default report');
  }
  function adminClear() { saveDefault(null, 'Remove the default report'); }

  /* ── the files (ported from gate-reports.js) ────────────────────────── */
  function baseName(ext) {
    var k = (R.kind === 'ALL' ? 'ALL' : R.kind).replace(/[^A-Z0-9]+/gi, '-').replace(/^-|-$/g, '');
    return 'SARV_INDIA_TF_' + k + '_' + R.from + (R.to !== R.from ? '_to_' + R.to : '') + '.' + ext;
  }
  function isNative() { try { return !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()); } catch (e) { return false; } }
  function save(blob, name) {
    if (window.sarvSavePdf && /\.pdf$/i.test(String(name || ''))) { window.sarvSavePdf(blob, name).catch(function () { }); return; }
    function go(href) { var a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
    if (isNative()) { var r = new FileReader(); r.onload = function () { go(r.result); }; r.readAsDataURL(blob); }
    else { var u = URL.createObjectURL(blob); go(u); setTimeout(function () { URL.revokeObjectURL(u); }, 20000); }
  }
  var loading = {};
  function lib(url, test) {
    if (test()) return Promise.resolve();
    if (loading[url]) return loading[url];
    loading[url] = new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = url; s.async = true;
      s.onload = function () { test() ? ok() : no(new Error('library did not start')); };
      s.onerror = function () { delete loading[url]; no(new Error('could not load ' + url.split('/').pop() + ' (internet?)')); };
      document.head.appendChild(s);
    });
    return loading[url];
  }
  function pdfReady() {
    return lib(LIBS.pdf, function () { return !!(window.jspdf && window.jspdf.jsPDF); })
      .then(function () { return lib(LIBS.table, function () { return !!(window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API && window.jspdf.jsPDF.API.autoTable); }); });
  }
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (!/^[+-]?\d+(\.\d+)?$/.test(s) && (/^[=+@]/.test(s) || /^-[A-Za-z0-9(]/.test(s))) s = "'" + s;   // never read as a formula by Excel
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function makeCsv(cols, rows) {
    return '﻿' + [cols.map(function (c) { return csvCell(c.h); }).join(',')].concat(rows.map(function (r) { return r.map(csvCell).join(','); })).join('\r\n');
  }
  var xlsFallback = false;
  function makeXlsx(cols, rows) {
    var head = cols.map(function (c) { return c.h; });
    return lib(LIBS.xlsx, function () { return !!window.XLSX; }).then(function () {
      var X = window.XLSX, ws = X.utils.aoa_to_sheet([head].concat(rows)), wb = X.utils.book_new();
      ws['!cols'] = head.map(function (h, i) { var m = h.length; rows.forEach(function (r) { m = Math.max(m, Math.min(60, String(r[i] || '').length)); }); return { wch: Math.max(8, m + 2) }; });
      X.utils.book_append_sheet(wb, ws, 'TF Report');
      return new Blob([X.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    }).catch(function () {
      var h = '<html><head><meta charset="utf-8"></head><body><table border="1"><tr>' + head.map(function (x) { return '<th>' + esc(x) + '</th>'; }).join('') + '</tr>'
        + rows.map(function (r) { return '<tr>' + r.map(function (v) { return '<td>' + esc(v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></body></html>';
      xlsFallback = true;
      return new Blob(['﻿' + h], { type: 'application/vnd.ms-excel' });
    });
  }
  // latin only: the built-in PDF font has no Devanagari / the rupee sign
  function pdfText(v) { return String(v == null ? '' : v).split('₹').join('Rs ').replace(/[^\x20-\x7E -ÿ]/g, '?'); }
  function who() { try { return (sarvCurrentUser && sarvCurrentUser.name) || ''; } catch (e) { return ''; } }
  function makePdf(cols, rows, fs, orient, bindIn, titleTxt, subTxt) {
    var land = orient !== 'portrait', bind = Math.min(BIND_MAX, Math.max(BIND_MIN, bindIn || BIND_DEF)) * MM_IN;
    var J = window.jspdf.jsPDF, doc = new J({ orientation: land ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
    var PW = land ? 297 : 210, PH = land ? 210 : 297, ML = land ? 8 : bind, MR = 8, TOPM = land ? bind : 8, TOP = TOPM + 13, BOT = 12, W = PW - ML - MR, PX = 1.5, PY = 1.4, LH = 1.15, PT = 0.352778;
    var data = rows.map(function (r) { return r.map(pdfText); });
    var head = cols.map(function (c) { return pdfText(c.h); });
    var n = cols.length;
    doc.setFontSize(fs);
    var minW = [], want = [], i;
    for (i = 0; i < n; i++) {
      doc.setFont('helvetica', 'bold');
      var hw = 0; head[i].split(/\s+/).forEach(function (w) { hw = Math.max(hw, doc.getTextWidth(w)); });
      doc.setFont('helvetica', 'normal');
      var widths = data.map(function (r) { return doc.getTextWidth(r[i]); }).sort(function (a, b) { return a - b; });
      var p90 = widths.length ? widths[Math.min(widths.length - 1, Math.floor(widths.length * 0.9))] : 0;
      var lw = 0; data.forEach(function (r) { String(r[i]).split(/\s+/).forEach(function (w) { lw = Math.max(lw, doc.getTextWidth(w)); }); });
      minW[i] = Math.max(hw, Math.min(lw, 38)) + 2 * PX + 0.8;
      want[i] = Math.max(minW[i], Math.min(Math.max(p90, hw), 80) + 2 * PX + 0.8);
    }
    var sumMin = minW.reduce(function (a, b) { return a + b; }, 0), sumWant = want.reduce(function (a, b) { return a + b; }, 0), cw = [];
    if (sumWant <= W) { for (i = 0; i < n; i++) cw[i] = want[i] * W / sumWant; }
    else if (sumMin < W) { var k = (W - sumMin) / (sumWant - sumMin); for (i = 0; i < n; i++) cw[i] = minW[i] + (want[i] - minW[i]) * k; }
    else { for (i = 0; i < n; i++) cw[i] = minW[i] * W / sumMin; }
    function lines(txt, w, bold) { doc.setFont('helvetica', bold ? 'bold' : 'normal'); return Math.max(1, doc.splitTextToSize(String(txt), Math.max(2, w - 2 * PX)).length); }
    var lineH = fs * LH * PT, headH = Math.max.apply(null, head.map(function (h, j) { return lines(h, cw[j], true); })) * lineH + 2 * PY;
    var rowH = data.map(function (r) { return Math.max.apply(null, r.map(function (v, j) { return lines(v, cw[j], false); })) * lineH + 2 * PY; });
    var room = PH - TOP - BOT - headH - 3, pages = [], cur = [], used = 0;
    rowH.forEach(function (h, idx) {
      if (cur.length && (cur.length >= MAX_ROWS || used + h > room)) { pages.push(cur); cur = []; used = 0; }
      cur.push(idx); used += h;
    });
    if (cur.length) pages.push(cur);
    var colStyles = {}; for (i = 0; i < n; i++) colStyles[i] = { cellWidth: cw[i] };
    pages.forEach(function (idxs, p) {
      if (p) doc.addPage('a4', land ? 'landscape' : 'portrait');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(15, 23, 42); doc.text(pdfText(titleTxt), ML, TOPM + 5);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(100, 116, 139); doc.text(pdfText(subTxt), ML, TOPM + 10.5);
      doc.autoTable({
        head: [head], body: idxs.map(function (ix) { return data[ix]; }), startY: TOP - 2, margin: { left: ML, right: MR, top: TOP - 2, bottom: BOT }, tableWidth: W,
        theme: 'grid', columnStyles: colStyles, rowPageBreak: 'avoid',
        styles: { font: 'helvetica', fontSize: fs, cellPadding: { top: PY, bottom: PY, left: PX, right: PX }, overflow: 'linebreak', valign: 'top', lineWidth: 0.1, lineColor: [170, 178, 189], textColor: [15, 23, 42], lineHeightFactor: LH },
        headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold', halign: 'left' },
        alternateRowStyles: { fillColor: [247, 248, 250] }
      });
    });
    var total = doc.getNumberOfPages(), stamp = stampOf(new Date().toISOString());
    for (var pg = 1; pg <= total; pg++) {
      doc.setPage(pg); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 116, 139);
      doc.text(pdfText('Generated ' + stamp + (who() ? ' by ' + who() : '')), ML, PH - 6);
      doc.text('Page ' + pg + ' of ' + total, PW - MR, PH - 6, { align: 'right' });
      var px = land ? PW / 2 : bind / 2, py = land ? bind / 2 : PH / 2;   // the punching mark: a '+' at the centre of the binding margin, on every page
      doc.setDrawColor(30, 41, 59); doc.setLineWidth(0.35);
      doc.line(px - 4, py, px + 4, py); doc.line(px, py - 4, px, py + 4);
    }
    return { blob: doc.output('blob'), pages: total };
  }
  async function run(kind, rec) {
    if (R.busy) return;
    var err = $('dErr'), say2 = function (m) { err.textContent = m; err.classList.toggle('on', !!m); };
    say2('');
    var cols = chosenCols(), list = sortedRows();
    if (!cols.length) return say2('Choose at least one column.');
    if (!list.length) return say2('No lines in this range.');
    if ((kind === 'pdf' || kind === 'wa') && R.orient !== 'landscape' && R.orient !== 'portrait') {
      var ob = $('oSeg'); if (ob) { ob.style.outline = '2px solid var(--bad)'; ob.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      return say2('Choose Landscape or Portrait first.');
    }
    R.busy = true;
    try {
      var rows = matrix(list, cols), me = ST.store;
      if (kind === 'csv') { save(new Blob([makeCsv(cols, rows)], { type: 'text/csv;charset=utf-8' }), baseName('csv')); toast('CSV downloaded (' + rows.length + ' lines)'); }
      else if (kind === 'xlsx') {
        toast('Making the Excel file...'); xlsFallback = false;
        var xb = await makeXlsx(cols, rows); save(xb, baseName(xlsFallback ? 'xls' : 'xlsx'));
        toast(xlsFallback ? 'Excel sheet downloaded (offline format .xls, Excel may ask to confirm)' : 'Excel downloaded (' + rows.length + ' lines)');
      } else {
        toast('Making the PDF...'); await pdfReady();
        var ttl = 'SARV INDIA · Store Inter-Transfer Report · ' + kindTitle(), sub = lab(me) + ' · ' + dmy(R.from) + (R.to !== R.from ? ' to ' + dmy(R.to) : '') + ' · ' + rows.length + ' line' + (rows.length === 1 ? '' : 's') + ' · ' + R.nTr + ' Transfer' + (R.nTr === 1 ? '' : 's') + ' · Qty ' + totals(list);
        var p = makePdf(cols, rows, R.fs, R.orient, R.bind, ttl, sub), name = baseName('pdf');
        if (kind === 'pdf') { save(p.blob, name); toast('PDF downloaded · ' + R.orient + ' · ' + p.pages + ' page' + (p.pages === 1 ? '' : 's') + ' · text ' + R.fs); }
        else await sendWhatsApp(p.blob, name, rows.length, sub);
      }
    } catch (e) { say2('Not done: ' + (e && e.message ? e.message : e)); }
    finally { R.busy = false; }
  }
  async function sendWhatsApp(blob, name, n, sub) {
    var text = 'SARV INDIA · Store Inter-Transfer report · ' + kindTitle() + ' · ' + sub + (who() ? ' · ' + who() : '');
    try {
      var file = new File([blob], name, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name, text: text }); toast('Choose WhatsApp in the share list'); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    save(blob, name); toast('PDF downloaded. WhatsApp opens: attach the file there.');
    setTimeout(function () { window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank'); }, 700);
  }

  T.openReport = start;
  T._report = { COLS: COLS, build: build, _state: function () { return R; }, matrix: matrix, makeCsv: makeCsv, sortedRows: sortedRows, chosenCols: chosenCols, applyDefaults: applyDefaults, fresh: function () { R = fresh(); return R; } };
})();
