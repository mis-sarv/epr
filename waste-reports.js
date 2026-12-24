/* ════════════════════════════════════════════════════════════════════
   WASTE SALE REPORTS EXPORT   (WasteEntry.html › Reports › Export Report; 2026-12-24)
   ────────────────────────────────────────────────────────────────────
   The same popup as the Complaint App's Reports (complaint-reports.js, itself the gates' gate-reports.js
   style; keep the PDF layout in step with those two files):
     From / To (by the BILL date, quick ranges), Unit, Entry Type (BILL / NB; not offered while the NB switch hides
     NB), Payment (PAID / PENDING / UDHAR / not set, several at once), Party, Item, the columns as toggle buttons
     (Reset), PDF ORIENTATION (nothing pre-selected, compulsory for a PDF / WhatsApp), BINDING MARGIN (default
     1.25 inch: top of a landscape page, left of a portrait page, '+' punching mark at its centre on every page),
     PDF text size 8-16, Download CSV / Excel / PDF / Send WhatsApp. PDF = A4, columns fitted to the width, at most
     20 rows a page (fewer when text wraps), header row + title on every page, "Page n of N". A TOTAL row closes
     every file (money summed, quantities summed per type KG / PCS / LTR, never added across types).
   THREE REPORTS (segment on top of the popup):
     1) BILL-WISE   one row per bill (Slip No., date, type, unit, party, vehicle, items, amounts, Bank / Cash, payment).
     2) ITEM LINES  one row per item line of a bill (qty, gross weight, rates, GST %, amounts).
     3) ITEM SUMMARY one row per item + type: Unit 1 / Unit 2 / total quantity, bills, amounts (the on-screen matrix).
   DATA: the page's own bills (allBills() of WasteEntry.html = the server's live bills this login may see + this
   phone's waiting ones), so it works offline and shows exactly what the Reports tab shows. Nothing is written.
   Libraries from cdnjs on first use (jsPDF 2.5.1 + autotable 3.8.2, SheetJS 0.18.5), the same as the gates.
   A new column = one entry in BCOLS / LCOLS / SCOLS (`v` = the cell, `t` = its TOTAL cell, `on` = shown by default).
   Called as window.WsReports.open().
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var LIBS = {
    pdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
    table: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js',
    xlsx: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
  };
  var MAX_ROWS = 20, FS_MIN = 8, FS_MAX = 16, FS_DEF = 10, BIND_DEF = 1.25, BIND_MIN = 0.5, BIND_MAX = 2.5, MM_IN = 25.4;
  var PAYS = [{ k: 'PAID', l: 'Paid' }, { k: 'PENDING', l: 'Pending' }, { k: 'UDHAR', l: 'Udhar' }, { k: '', l: 'Not set' }];

  /* ── small helpers ─────────────────────────────────────────────────── */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function z(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); }
  function dmy(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : String(s || ''); }
  function fmt(iso) {
    if (!iso) return '';
    var d = new Date(iso); if (isNaN(d.getTime())) return String(iso);
    return z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + z(d.getHours()) + ':' + z(d.getMinutes());
  }
  function today() { return ymd(new Date()); }
  function monthStart(off) { var d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + (off || 0)); return ymd(d); }
  function monthEnd(off) { var d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + (off || 0) + 1); d.setDate(0); return ymd(d); }
  function daysAgo(n) { var d = new Date(); d.setDate(d.getDate() - n); return ymd(d); }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function r2(n) { return Math.round(num(n) * 100) / 100; }
  function money(v) { return r2(v).toFixed(2); }
  function qtyTxt(v) { return String(+num(v).toFixed(3)); }
  function up(s) { return String(s == null ? '' : s).trim().toUpperCase(); }
  // the page's helpers (WasteEntry.html classic script = shared global scope); never throw
  // indirect eval = read in the GLOBAL scope (the page's top-level const / let / function), never this file's own names
  function pg(name) { try { return (0, eval)(name); } catch (e) { return undefined; } }   // eslint-disable-line no-eval
  function say(m, bad) {
    try { var t = pg('toast'); if (typeof t === 'function') return t(m); } catch (e) { }
    try { if (bad) alert(m); } catch (e) { }
  }
  function who() { try { var me = pg('ME'); return (me && me.name) || ''; } catch (e) { return ''; } }
  function nbHidden() { try { var f = pg('nbOff'); return typeof f === 'function' ? !!f() : false; } catch (e) { return false; } }
  function bills() { try { var f = pg('allBills'); return typeof f === 'function' ? (f() || []) : []; } catch (e) { return []; } }
  function lineOf(i) {
    try { var f = pg('lineOf'); if (typeof f === 'function') return f(i); } catch (e) { }
    var c = i.calculations || i;
    return { name: i.name, qty: i.qty, uom: i.uom || i.type, grossWt: i.grossWt, baseRate: i.baseRate, gstRate: i.gstRate, gstPercent: i.gstPercent,
      baseAmount: c.baseAmount, taxableAmount: c.taxableAmount, gstAmount: c.gstAmount, tcsAmount: c.tcsAmount, amountWithTcs: c.amountWithTcs };
  }
  function slipOf(b) { try { var f = pg('slipTxt'); if (typeof f === 'function') return f(b); } catch (e) { } return b.slipNo || 'Auto No. (on upload)'; }
  function vehOf(b) { try { var f = pg('vehTxt'); if (typeof f === 'function') return f(b); } catch (e) { } return b.dkSlip ? (b.vehicle || '-') + ' · Dharam Kanta ' + b.dkSlip : (b.noVehicle ? 'No vehicle' : ''); }
  function payOf(b) {
    if (!b || !b.payStatus) return '';
    return b.payStatus === 'UDHAR' ? 'UDHAR · expected ' + dmy(b.payDue) : b.payStatus;
  }
  function typeOf(b) { return up(b.entryType) || 'BILL'; }
  function uomOf(l) { return up(l.uom) || 'KG'; }
  // "12.5 KG · 3 PCS": quantities of different types are never added together
  function perUom(pairs) {
    var t = {}, order = [];
    pairs.forEach(function (p) { var u = p[1] || 'KG'; if (!(u in t)) { t[u] = 0; order.push(u); } t[u] += num(p[0]); });
    return order.sort().map(function (u) { return qtyTxt(t[u]) + ' ' + u; }).join(' · ');
  }
  function sum(list, f) { return money(list.reduce(function (a, x) { return a + num(f(x)); }, 0)); }

  /* ── the columns ───────────────────────────────────────────────────── */
  function linesOf(b) { return (b.items || []).map(lineOf); }
  var BCOLS = [
    { k: 'sr', h: 'Sr.', on: 1, sr: 1 },
    { k: 'date', h: 'Bill Date', on: 1, v: function (b) { return dmy(b.date); } },
    { k: 'slip', h: 'Slip No.', on: 1, v: slipOf },
    { k: 'etype', h: 'Entry Type', on: 1, v: typeOf },
    { k: 'unit', h: 'Unit', on: 1, v: function (b) { return b.unit || ''; } },
    { k: 'party', h: 'Party Name', on: 1, v: function (b) { return b.party || ''; } },
    { k: 'items', h: 'Items', on: 1, v: function (b) { return linesOf(b).map(function (l) { return (l.name || '') + ' ' + qtyTxt(l.qty) + ' ' + uomOf(l); }).join('; '); } },
    { k: 'qty', h: 'Total Qty', v: function (b) { return perUom(linesOf(b).map(function (l) { return [l.qty, uomOf(l)]; })); },
      t: function (list) { var p = []; list.forEach(function (b) { linesOf(b).forEach(function (l) { p.push([l.qty, uomOf(l)]); }); }); return perUom(p); } },
    { k: 'vehicle', h: 'Vehicle / Dharam Kanta', v: vehOf },
    { k: 'base', h: 'Base Amount', on: 1, v: function (b) { return money(b.base); }, t: function (l) { return sum(l, function (b) { return b.base; }); } },
    { k: 'taxable', h: 'Taxable Amount', v: function (b) { return money(b.taxable); }, t: function (l) { return sum(l, function (b) { return b.taxable; }); } },
    { k: 'gst', h: 'GST Amount', on: 1, v: function (b) { return money(b.gst); }, t: function (l) { return sum(l, function (b) { return b.gst; }); } },
    { k: 'tcs', h: 'TCS Amount', on: 1, v: function (b) { return money(b.tcs); }, t: function (l) { return sum(l, function (b) { return b.tcs; }); } },
    { k: 'withTcs', h: 'Amount with TCS', v: function (b) { return money(b.withTcs); }, t: function (l) { return sum(l, function (b) { return b.withTcs; }); } },
    { k: 'pending', h: 'Previous Pending', v: function (b) { return money(b.pending); }, t: function (l) { return sum(l, function (b) { return b.pending; }); } },
    { k: 'total', h: 'Total Payable', on: 1, v: function (b) { return money(b.total); }, t: function (l) { return sum(l, function (b) { return b.total; }); } },
    { k: 'bank', h: 'Bank', on: 1, v: function (b) { return money(b.bank); }, t: function (l) { return sum(l, function (b) { return b.bank; }); } },
    { k: 'cash', h: 'Cash', on: 1, v: function (b) { return money(b.cash); }, t: function (l) { return sum(l, function (b) { return b.cash; }); } },
    { k: 'pay', h: 'Payment', on: 1, v: payOf },
    { k: 'payRemark', h: 'Payment Remark', v: function (b) { return b.payRemark || ''; } },
    { k: 'paidAt', h: 'Paid On', v: function (b) { return b.paidAt ? fmt(b.paidAt) + (b.paidByName ? ' by ' + b.paidByName : '') : ''; } },
    { k: 'remarks', h: 'Remarks', v: function (b) { return b.remarks || ''; } },
    { k: 'by', h: 'Saved By', v: function (b) { return b.byName || ''; } },
    { k: 'at', h: 'Saved At', v: function (b) { return b.local ? (b.err ? 'Not accepted: ' + b.err : 'Waiting on this phone') : fmt(b.createdAt); } }
  ];
  // an item line = { b: its bill, l: lineOf(item), n: line no. }
  var LCOLS = [
    { k: 'sr', h: 'Sr.', on: 1, sr: 1 },
    { k: 'date', h: 'Bill Date', on: 1, v: function (x) { return dmy(x.b.date); } },
    { k: 'slip', h: 'Slip No.', on: 1, v: function (x) { return slipOf(x.b); } },
    { k: 'etype', h: 'Entry Type', v: function (x) { return typeOf(x.b); } },
    { k: 'unit', h: 'Unit', on: 1, v: function (x) { return x.b.unit || ''; } },
    { k: 'party', h: 'Party Name', on: 1, v: function (x) { return x.b.party || ''; } },
    { k: 'item', h: 'Item Name', on: 1, v: function (x) { return x.l.name || ''; } },
    { k: 'qty', h: 'Quantity', on: 1, v: function (x) { return qtyTxt(x.l.qty); }, t: function (l) { return perUom(l.map(function (x) { return [x.l.qty, uomOf(x.l)]; })); } },
    { k: 'uom', h: 'Type', on: 1, v: function (x) { return uomOf(x.l); } },
    { k: 'gross', h: 'Gross Weight (Kg)', on: 1, v: function (x) { return uomOf(x.l) === 'KG' ? '' : (num(x.l.grossWt) > 0 ? qtyTxt(x.l.grossWt) : ''); },
      t: function (l) { var s = l.reduce(function (a, x) { return a + (uomOf(x.l) === 'KG' ? 0 : num(x.l.grossWt)); }, 0); return s ? qtyTxt(s) : ''; } },
    { k: 'baseRate', h: 'Rate (Basic)', on: 1, v: function (x) { return money(x.l.baseRate); } },
    { k: 'gstRate', h: 'Rate (w/ GST)', v: function (x) { return money(x.l.gstRate); } },
    { k: 'gstPct', h: 'GST %', on: 1, v: function (x) { return qtyTxt(x.l.gstPercent); } },
    { k: 'baseAmt', h: 'Base Amount', on: 1, v: function (x) { return money(x.l.baseAmount); }, t: function (l) { return sum(l, function (x) { return x.l.baseAmount; }); } },
    { k: 'taxable', h: 'Taxable Amount', v: function (x) { return money(x.l.taxableAmount); }, t: function (l) { return sum(l, function (x) { return x.l.taxableAmount; }); } },
    { k: 'gstAmt', h: 'GST Amount', on: 1, v: function (x) { return money(x.l.gstAmount); }, t: function (l) { return sum(l, function (x) { return x.l.gstAmount; }); } },
    { k: 'tcsAmt', h: 'TCS Amount', on: 1, v: function (x) { return money(x.l.tcsAmount); }, t: function (l) { return sum(l, function (x) { return x.l.tcsAmount; }); } },
    { k: 'amt', h: 'Amount with TCS', on: 1, v: function (x) { return money(x.l.amountWithTcs); }, t: function (l) { return sum(l, function (x) { return x.l.amountWithTcs; }); } },
    { k: 'vehicle', h: 'Vehicle / Dharam Kanta', v: function (x) { return vehOf(x.b); } },
    { k: 'pay', h: 'Payment', v: function (x) { return payOf(x.b); } }
  ];
  // an item summary row = { name, uom, u1, u2, gross, bills:{}, base, gst, tcs, amt }
  var SCOLS = [
    { k: 'sr', h: 'Sr.', on: 1, sr: 1 },
    { k: 'item', h: 'Item Name', on: 1, v: function (s) { return s.name; } },
    { k: 'uom', h: 'Type', on: 1, v: function (s) { return s.uom; } },
    { k: 'u1', h: 'Unit 1 (Qty)', on: 1, v: function (s) { return qtyTxt(s.u1); }, t: function (l) { return perUom(l.map(function (s) { return [s.u1, s.uom]; })); } },
    { k: 'u2', h: 'Unit 2 (Qty)', on: 1, v: function (s) { return qtyTxt(s.u2); }, t: function (l) { return perUom(l.map(function (s) { return [s.u2, s.uom]; })); } },
    { k: 'tq', h: 'Total Qty', on: 1, v: function (s) { return qtyTxt(s.u1 + s.u2); }, t: function (l) { return perUom(l.map(function (s) { return [s.u1 + s.u2, s.uom]; })); } },
    { k: 'gross', h: 'Gross Weight (Kg)', v: function (s) { return s.gross ? qtyTxt(s.gross) : ''; }, t: function (l) { var g = l.reduce(function (a, s) { return a + s.gross; }, 0); return g ? qtyTxt(g) : ''; } },
    { k: 'nb', h: 'No. of Bills', on: 1, v: function (s) { return String(Object.keys(s.bills).length); } },
    { k: 'base', h: 'Base Amount', v: function (s) { return money(s.base); }, t: function (l) { return sum(l, function (s) { return s.base; }); } },
    { k: 'gst', h: 'GST Amount', v: function (s) { return money(s.gst); }, t: function (l) { return sum(l, function (s) { return s.gst; }); } },
    { k: 'tcs', h: 'TCS Amount', v: function (s) { return money(s.tcs); }, t: function (l) { return sum(l, function (s) { return s.tcs; }); } },
    { k: 'amt', h: 'Amount with TCS', on: 1, v: function (s) { return money(s.amt); }, t: function (l) { return sum(l, function (s) { return s.amt; }); } }
  ];
  var REPORTS = {
    bills: { title: 'Bill-wise Report', seg: 'Bill-wise', cols: BCOLS, noun: ['bill', 'bills'], file: 'BILL_WISE' },
    lines: { title: 'Item Lines Report', seg: 'Item lines', cols: LCOLS, noun: ['item line', 'item lines'], file: 'ITEM_LINES' },
    summary: { title: 'Item Summary Report', seg: 'Item summary', cols: SCOLS, noun: ['item', 'items'], file: 'ITEM_SUMMARY' }
  };
  function R() { return REPORTS[S.kind]; }
  function noun(n) { return R().noun[n === 1 ? 0 : 1]; }
  function colsOf() { return R().cols; }
  function chosenCols() { return colsOf().filter(function (c) { return S.cols[c.k]; }); }

  /* ── state ─────────────────────────────────────────────────────────── */
  var S = { kind: 'bills', from: '', to: '', unit: 'All', etype: 'All', pay: {}, party: '', item: '', cols: {}, colsBy: {}, fs: FS_DEF, orient: '', bind: BIND_DEF, busy: false };

  // the bills of the popup after its filters (date, unit, type, payment, party; item = bills that have it)
  function billList() {
    var hideNb = nbHidden();
    return bills().filter(function (b) {
      var d = String(b.date || '').slice(0, 10);
      if (!d || d < S.from || d > S.to) return false;
      if (S.unit !== 'All' && b.unit !== S.unit) return false;
      var t = typeOf(b);
      if (hideNb && t === 'NB') return false;
      if (S.etype !== 'All' && t !== S.etype) return false;
      if (!S.pay[up(b.payStatus)]) return false;
      if (S.party && up(b.party) !== S.party) return false;
      if (S.item && !linesOf(b).some(function (l) { return up(l.name) === S.item; })) return false;
      return true;
    }).sort(function (a, b) { return (String(a.date) + slipOf(a)).localeCompare(String(b.date) + slipOf(b), undefined, { numeric: true }); });
  }
  // the rows of the chosen report
  function filtered() {
    var list = billList();
    if (S.kind === 'bills') return list;
    var out = [];
    list.forEach(function (b) {
      linesOf(b).forEach(function (l, n) { if (!S.item || up(l.name) === S.item) out.push({ b: b, l: l, n: n }); });
    });
    if (S.kind === 'lines') return out;
    var agg = {};
    out.forEach(function (x) {
      var key = up(x.l.name) + '|' + uomOf(x.l), s = agg[key];
      if (!s) s = agg[key] = { name: x.l.name || '', uom: uomOf(x.l), u1: 0, u2: 0, gross: 0, bills: {}, base: 0, gst: 0, tcs: 0, amt: 0 };
      if (x.b.unit === 'Unit 1') s.u1 += num(x.l.qty); else if (x.b.unit === 'Unit 2') s.u2 += num(x.l.qty);
      if (s.uom !== 'KG') s.gross += num(x.l.grossWt);
      s.bills[x.b.id || slipOf(x.b)] = 1;
      s.base += num(x.l.baseAmount); s.gst += num(x.l.gstAmount); s.tcs += num(x.l.tcsAmount); s.amt += num(x.l.amountWithTcs);
    });
    return Object.keys(agg).map(function (k) { return agg[k]; })
      .sort(function (a, b) { return a.name.localeCompare(b.name) || a.uom.localeCompare(b.uom); });
  }
  function clean(v) { return String(v == null ? '' : v).replace(/\s*[\r\n]+\s*/g, ' ').trim(); }
  // the table + a TOTAL row (rows.totalAt = its index, -1 when nothing to total)
  function matrix(list, cols) {
    var rows = list.map(function (r, i) {
      return cols.map(function (c) { if (c.sr) return String(i + 1); var v = ''; try { v = c.v(r); } catch (x) { v = ''; } return clean(v); });
    });
    rows.totalAt = -1;
    if (list.length && cols.some(function (c) { return c.t; })) {
      var label = false, tot = cols.map(function (c) {
        if (c.t) { try { return clean(c.t(list)); } catch (x) { return ''; } }
        if (!label) { label = true; return 'TOTAL (' + list.length + ' ' + noun(list.length) + ')'; }
        return '';
      });
      if (!label) tot[0] = 'TOTAL · ' + tot[0];
      rows.push(tot); rows.totalAt = rows.length - 1;
    }
    return rows;
  }

  /* ── files ─────────────────────────────────────────────────────────── */
  function isNative() { try { return !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()); } catch (e) { return false; } }
  function save(blob, name) {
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
  function reportTitle() { return 'Waste Sale ' + R().title + (lockUnit() ? ' · ' + lockUnit() : ''); }
  function filterLine() {
    var p = [];
    p.push('Unit: ' + (S.unit === 'All' ? 'All units' : S.unit));
    if (!nbHidden()) p.push('Entry Type: ' + (S.etype === 'All' ? 'All' : S.etype));
    var on = PAYS.filter(function (x) { return S.pay[x.k]; });
    p.push('Payment: ' + (on.length === PAYS.length ? 'All' : on.map(function (x) { return x.l; }).join(', ')));
    if (S.party) p.push('Party: ' + S.party);
    if (S.item) p.push('Item: ' + S.item);
    return p.join(' · ');
  }
  function baseName(ext) {
    return 'SARV_INDIA_WASTE_SALE_' + (lockUnit() ? lockUnit().replace(/\s+/g, '_').toUpperCase() + '_' : '') + R().file + '_' + S.from + (S.to !== S.from ? '_to_' + S.to : '') + '.' + ext;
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
    // plain figures go in as numbers, so Excel can add them up
    var body = rows.map(function (r) { return r.map(function (v) { return /^-?\d+(\.\d+)?$/.test(v) && v.length < 16 ? Number(v) : v; }); });
    return lib(LIBS.xlsx, function () { return !!window.XLSX; }).then(function () {
      var X = window.XLSX, ws = X.utils.aoa_to_sheet([head].concat(body)), wb = X.utils.book_new();
      ws['!cols'] = head.map(function (h, i) { var m = h.length; rows.forEach(function (r) { m = Math.max(m, Math.min(60, String(r[i] || '').length)); }); return { wch: Math.max(8, m + 2) }; });
      X.utils.book_append_sheet(wb, ws, R().seg.replace(/[^A-Za-z0-9 -]/g, ''));
      return new Blob([X.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    }).catch(function () {
      var h = '<html><head><meta charset="utf-8"></head><body><table border="1"><tr>' + head.map(function (x) { return '<th>' + esc(x) + '</th>'; }).join('') + '</tr>'
        + rows.map(function (r) { return '<tr>' + r.map(function (v) { return '<td>' + esc(v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></body></html>';
      xlsFallback = true;
      return new Blob(['﻿' + h], { type: 'application/vnd.ms-excel' });
    });
  }

  /* PDF text: the built-in font is Latin only. A run of Hindi (Devanagari) becomes "[Hindi]" (counted), the rupee
     sign "Rs", anything else outside Latin-1 "?". */
  var hindiHits = 0;
  function pdfText(v) {
    var s = String(v == null ? '' : v).replace(/₹/g, 'Rs ');
    s = s.replace(/[ऀ-ॿ][ऀ-ॿ\s]*/g, function (m) { hindiHits++; return '[Hindi]' + (/\s$/.test(m) ? ' ' : ''); });
    return s.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
  }
  // right-aligned: a column whose filled cells are all figures
  function numericCols(rows, n) {
    var out = [];
    for (var i = 0; i < n; i++) {
      var any = false, all = true;
      rows.forEach(function (r) { var v = r[i]; if (v === '' || v == null) return; any = true; if (!/^-?\d+(\.\d+)?$/.test(v)) all = false; });
      out[i] = any && all;
    }
    return out;
  }
  // the same page layout as the gates' / complaint reports (makePdf there): binding margin, punching mark, fitted widths
  function makePdf(cols, rows, fs, orient, bindIn, title, sub) {
    var land = orient !== 'portrait', bind = Math.min(BIND_MAX, Math.max(BIND_MIN, bindIn || BIND_DEF)) * MM_IN;
    var J = window.jspdf.jsPDF, doc = new J({ orientation: land ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
    var PW = land ? 297 : 210, PH = land ? 210 : 297, ML = land ? 8 : bind, MR = 8, TOPM = land ? bind : 8, TOP = TOPM + 13, BOT = 12, W = PW - ML - MR, PX = 1.5, PY = 1.4, LH = 1.15, PT = 0.352778;
    var data = rows.map(function (r) { return r.map(pdfText); });
    var totalAt = rows.totalAt;
    var head = cols.map(function (c) { return pdfText(c.h); });
    var n = cols.length, i;
    var nums = numericCols(rows.filter(function (r, ix) { return ix !== totalAt; }), n);
    doc.setFontSize(fs);
    var minW = [], want = [];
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
    var rowH = data.map(function (r, ix) { return Math.max.apply(null, r.map(function (v, j) { return lines(v, cw[j], ix === totalAt); })) * lineH + 2 * PY; });
    var room = PH - TOP - BOT - headH - 3, pages = [], cur = [], used = 0;
    rowH.forEach(function (h, idx) {
      if (cur.length && (cur.length >= MAX_ROWS || used + h > room)) { pages.push(cur); cur = []; used = 0; }
      cur.push(idx); used += h;
    });
    if (cur.length) pages.push(cur);
    var colStyles = {}; for (i = 0; i < n; i++) colStyles[i] = { cellWidth: cw[i], halign: nums[i] ? 'right' : 'left' };
    pages.forEach(function (idxs, p) {
      if (p) doc.addPage('a4', land ? 'landscape' : 'portrait');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(15, 23, 42); doc.text(pdfText(title), ML, TOPM + 5);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(100, 116, 139);
      doc.text(doc.splitTextToSize(pdfText(sub), W)[0] || '', ML, TOPM + 10.5);
      var body = idxs.map(function (ix) { return data[ix]; }), totRow = totalAt >= 0 ? data[totalAt] : null;
      doc.autoTable({
        head: [head], body: body, startY: TOP - 2, margin: { left: ML, right: MR, top: TOP - 2, bottom: BOT }, tableWidth: W,
        theme: 'grid', columnStyles: colStyles, rowPageBreak: 'avoid',
        styles: { font: 'helvetica', fontSize: fs, cellPadding: { top: PY, bottom: PY, left: PX, right: PX }, overflow: 'linebreak', valign: 'top', lineWidth: 0.1, lineColor: [170, 178, 189], textColor: [15, 23, 42], lineHeightFactor: LH },
        headStyles: (window.SarvReportStyle ? SarvReportStyle.head('waste') : { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold', halign: 'left' }),
        alternateRowStyles: { fillColor: [247, 248, 250] },
        didParseCell: function (d) {
          if (d.section === 'body' && totRow && d.row.raw === totRow) { d.cell.styles.fontStyle = 'bold'; d.cell.styles.fillColor = [226, 232, 240]; }
        }
      });
    });
    var total = doc.getNumberOfPages(), stamp = fmt(new Date().toISOString());
    for (var pgn = 1; pgn <= total; pgn++) {
      doc.setPage(pgn); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 116, 139);
      doc.text(pdfText('Generated ' + stamp + (who() ? ' by ' + who() : '')), ML, PH - 6);
      doc.text('Page ' + pgn + ' of ' + total, PW - MR, PH - 6, { align: 'right' });
      var px = land ? PW / 2 : bind / 2, py = land ? bind / 2 : PH / 2;   // the punching mark at the centre of the binding margin
      doc.setDrawColor(30, 41, 59); doc.setLineWidth(0.35);
      doc.line(px - 4, py, px + 4, py); doc.line(px, py - 4, px, py + 4);
    }
    return { blob: doc.output('blob'), pages: total };
  }

  /* ── the popup ─────────────────────────────────────────────────────── */
  function css() {
    if ($('wrpCss')) return;
    var st = document.createElement('style'); st.id = 'wrpCss';
    st.textContent = [
      '#wrpModal{position:fixed;inset:0;z-index:120;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;}',
      '#wrpModal.wrp-hide{display:none;}',
      '@media(min-width:640px){#wrpModal{align-items:center;padding:16px;}}',
      '#wrpBox{background:#fff;width:100%;max-width:580px;max-height:94vh;overflow-y:auto;border-radius:22px 22px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 20px 50px rgba(0,0,0,.25);color:#0f172a;}',
      '@media(min-width:640px){#wrpBox{border-radius:22px;padding:20px;}}',
      '.wrp-hd{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding-bottom:12px;margin-bottom:12px;border-bottom:1px solid #f1f5f9;}',
      '.wrp-hd h2{margin:0;font-size:16px;font-weight:800;line-height:1.25;}',
      '.wrp-hd p{margin:3px 0 0;font-size:11.5px;font-weight:600;color:#64748b;}',
      '.wrp-x{width:32px;height:32px;border-radius:50%;border:none;background:#f1f5f9;color:#475569;font-size:16px;font-weight:700;cursor:pointer;flex:none;}',
      '.wrp-lbl{display:block;font-size:10.5px;font-weight:800;color:#94a3b8;text-transform:uppercase;letter-spacing:.04em;margin-bottom:5px;}',
      '.wrp-grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px;}',
      '.wrp-in{width:100%;box-sizing:border-box;padding:9px 11px;border:1px solid #e2e8f0;border-radius:11px;font-size:14px;background:#fff;color:#0f172a;}',
      '.wrp-sec{margin-top:13px;}',
      '.wrp-row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px;}',
      '.wrp-chips{display:flex;flex-wrap:wrap;gap:6px;}',
      '.wrp-chip{padding:6px 11px;border-radius:999px;border:1px solid #e2e8f0;background:#fff;color:#64748b;font-size:11.5px;font-weight:700;cursor:pointer;line-height:1.2;}',
      '.wrp-chip.on{background:#4f46e5;border-color:#4f46e5;color:#fff;}',
      '.wrp-chip.q{background:#f8fafc;}',
      '.wrp-link{border:none;background:none;color:#4f46e5;font-size:11.5px;font-weight:800;cursor:pointer;padding:0 0 0 8px;}',
      '.wrp-box{background:#f8fafc;border:1px solid #f1f5f9;border-radius:15px;padding:10px 12px;}',
      '.wrp-box.bad{box-shadow:0 0 0 2px #f87171;}',
      '.wrp-seg{display:grid;grid-template-columns:1fr 1fr;gap:8px;}',
      '.wrp-seg3{grid-template-columns:1fr 1fr 1fr;}',
      '.wrp-seg button{padding:9px 6px;border-radius:11px;border:1px solid #e2e8f0;background:#fff;color:#475569;font-size:12.5px;font-weight:800;cursor:pointer;}',
      '.wrp-seg button.on{background:#4f46e5;border-color:#4f46e5;color:#fff;}',
      '.wrp-count{margin:10px 0 0;font-size:12.5px;font-weight:800;color:#334155;}',
      '.wrp-fs{display:flex;align-items:center;gap:8px;}',
      '.wrp-fs button{width:32px;height:32px;border-radius:50%;border:1px solid #e2e8f0;background:#fff;font-size:16px;font-weight:800;color:#334155;cursor:pointer;}',
      '.wrp-fs button:disabled{opacity:.4;}',
      '.wrp-fs span{min-width:2rem;text-align:center;font-size:14px;font-weight:800;}',
      '.wrp-acts{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:16px;}',
      '.wrp-acts button{padding:12px 8px;border-radius:15px;border:none;color:#fff;font-size:13px;font-weight:800;cursor:pointer;}',
      '.wrp-acts button:disabled{opacity:.4;cursor:default;}',
      '.wrp-csv{background:#059669;}.wrp-xls{background:#15803d;}.wrp-pdf{background:#dc2626;}.wrp-wa{background:#25D366;}',
      '.wrp-note{font-size:10.5px;font-weight:600;color:#94a3b8;margin:10px 0 0;line-height:1.4;}',
      '.wrp-bind{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:9px;}',
      '.wrp-bind span{font-size:11.5px;font-weight:700;color:#475569;}',
      '.wrp-bind input{width:4.6rem;padding:6px;border:1px solid #e2e8f0;border-radius:9px;font-size:14px;text-align:center;}'
    ].join('\n');
    document.head.appendChild(st);
  }
  function ensureModal() {
    var m = $('wrpModal'); if (m) return m;
    css();
    m = document.createElement('div'); m.id = 'wrpModal'; m.className = 'wrp-hide'; m.setAttribute('data-no-caps', '1');
    m.innerHTML = '<div id="wrpBox" role="dialog" aria-modal="true"></div>';
    document.body.appendChild(m);
    m.addEventListener('mousedown', function (e) { if (e.target === m) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !m.classList.contains('wrp-hide')) close(); });
    return m;
  }
  function close() { var m = $('wrpModal'); if (m) m.classList.add('wrp-hide'); }
  function isOpen() { var m = $('wrpModal'); return !!(m && !m.classList.contains('wrp-hide')); }

  function setDefaults() {
    S.cols = S.colsBy[S.kind];
    if (!S.cols) { S.cols = S.colsBy[S.kind] = {}; colsOf().forEach(function (c) { S.cols[c.k] = !!c.on; }); }
  }
  function open(kind) {
    S.kind = REPORTS[kind] ? kind : 'bills';
    S.from = monthStart(0); S.to = today(); S.unit = lockUnit() || 'All'; S.etype = 'All'; S.party = ''; S.item = '';
    S.pay = {}; PAYS.forEach(function (p) { S.pay[p.k] = true; });
    S.fs = FS_DEF; S.orient = ''; S.bind = BIND_DEF; S.colsBy = {}; setDefaults();
    var m = ensureModal(); m.classList.remove('wrp-hide');
    paint();
  }
  function paint() {
    var hideNb = nbHidden();
    var h = '<div class="wrp-hd"><div style="min-width:0"><h2>Waste Sale Reports</h2><p>Every bill this login can see, including bills still waiting on this phone</p></div>'
      + '<button type="button" class="wrp-x" id="wrpClose" aria-label="Close">×</button></div>'
      + '<div class="wrp-sec" style="margin-top:0"><span class="wrp-lbl">Report</span><div class="wrp-seg wrp-seg3">'
      + Object.keys(REPORTS).map(function (k) { return '<button type="button" data-wrp-kind="' + k + '" class="' + (k === S.kind ? 'on' : '') + '">' + esc(REPORTS[k].seg) + '</button>'; }).join('') + '</div></div>'
      + '<div class="wrp-sec"><div class="wrp-grid2">'
      + '<label><span class="wrp-lbl">From date (bill)</span><input type="date" id="wrpFrom" class="wrp-in"></label>'
      + '<label><span class="wrp-lbl">To date</span><input type="date" id="wrpTo" class="wrp-in"></label></div>'
      + '<div class="wrp-chips" style="margin-top:8px">'
      + [['today', 'Today'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['m0', 'This month'], ['m1', 'Last month'], ['m3', 'Last 3 months'], ['fy', 'This financial year']]
        .map(function (q) { return '<button type="button" class="wrp-chip q" data-wrp-q="' + q[0] + '">' + q[1] + '</button>'; }).join('') + '</div></div>'
      + '<div class="wrp-sec wrp-grid2">'
      + '<label><span class="wrp-lbl">Unit</span><select id="wrpUnit" class="wrp-in"><option value="All">All units</option><option value="Unit 1">Unit 1</option><option value="Unit 2">Unit 2</option></select></label>'
      + (hideNb ? '<div></div>' : '<label><span class="wrp-lbl">Entry Type</span><select id="wrpType" class="wrp-in"><option value="All">All (BILL + NB)</option><option value="BILL">BILL</option><option value="NB">NB</option></select></label>')
      + '</div>'
      + '<div class="wrp-sec wrp-grid2">'
      + '<label><span class="wrp-lbl">Party</span><select id="wrpParty" class="wrp-in" data-iosdd-search></select></label>'
      + '<label><span class="wrp-lbl">Item</span><select id="wrpItem" class="wrp-in" data-iosdd-search></select></label></div>'
      + '<div class="wrp-sec"><div class="wrp-row"><span class="wrp-lbl" style="margin:0">Payment (tap to choose, several at once)</span>'
      + '<span><button type="button" class="wrp-link" id="wrpPayAll">All</button><button type="button" class="wrp-link" id="wrpPayNone">None</button></span></div>'
      + '<div class="wrp-chips" id="wrpPay"></div></div>'
      + '<p class="wrp-count" id="wrpCount"></p>'
      + '<div class="wrp-sec"><div class="wrp-row"><span class="wrp-lbl" style="margin:0">Columns (tap to add / remove)</span><button type="button" class="wrp-link" id="wrpColDef">Reset</button></div>'
      + '<div class="wrp-chips" id="wrpCols"></div></div>'
      + '<div class="wrp-sec wrp-box" id="wrpOrientBox"><div class="wrp-row"><span class="wrp-lbl" style="margin:0">PDF orientation <span style="color:#ef4444">*</span></span><span style="font-size:10.5px;font-weight:600;color:#94a3b8">choose one for PDF / WhatsApp</span></div>'
      + '<div class="wrp-seg"><button type="button" data-wrp-or="landscape">Landscape</button><button type="button" data-wrp-or="portrait">Portrait</button></div>'
      + '<div class="wrp-bind" id="wrpBindRow" style="display:none"><span id="wrpBindLbl"></span><span><input type="number" id="wrpBind" min="' + BIND_MIN + '" max="' + BIND_MAX + '" step="0.05" inputmode="decimal"> inch</span></div></div>'
      + '<div class="wrp-sec wrp-box wrp-row" style="margin-bottom:0"><span class="wrp-lbl" style="margin:0">PDF text size</span>'
      + '<div class="wrp-fs"><button type="button" id="wrpFsMinus" aria-label="Smaller">−</button><span id="wrpFsVal"></span><button type="button" id="wrpFsPlus" aria-label="Larger">+</button></div></div>'
      + '<div class="wrp-acts">'
      + '<button type="button" class="wrp-csv" data-wrp-do="csv">Download CSV</button>'
      + '<button type="button" class="wrp-xls" data-wrp-do="xlsx">Download Excel</button>'
      + '<button type="button" class="wrp-pdf" data-wrp-do="pdf">Download PDF</button>'
      + '<button type="button" class="wrp-wa" data-wrp-do="wa">Send WhatsApp</button></div>'
      + '<p class="wrp-note">PDF: A4, fitted to the page width, at most ' + MAX_ROWS + ' rows a page; long text wraps and the row grows. A "+" punching mark is printed at the centre of the binding margin on every page. The last row is the TOTAL (quantities are added per type KG / PCS / LTR, never across types). Hindi text prints as [Hindi] in the PDF; CSV and Excel keep it.</p>';
    $('wrpBox').innerHTML = h;
    wire();
  }
  // the unit-wise launcher button (WasteEntry.html?unit=1 / 2): the report is for that unit only, the Unit box locked
  function lockUnit() { try { return window.WS_UNIT_LOCK || ''; } catch (e) { return ''; } }
  function fyStart() { var d = new Date(), y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return y + '-04-01'; }
  function wire() {
    var B = $('wrpBox');
    $('wrpClose').addEventListener('click', close);
    [].forEach.call(B.querySelectorAll('[data-wrp-kind]'), function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-wrp-kind'); if (k === S.kind) return;
        S.kind = k; setDefaults();
        [].forEach.call(B.querySelectorAll('[data-wrp-kind]'), function (x) { x.className = x.getAttribute('data-wrp-kind') === k ? 'on' : ''; });
        paintCols(); count();
      });
    });
    var f = $('wrpFrom'), t = $('wrpTo');
    f.value = S.from; t.value = S.to;
    function dates() {
      var a = f.value || today(), b = t.value || a;
      if (b < a) { var x = a; a = b; b = x; }
      S.from = a; S.to = b; f.value = a; t.value = b; paintLists(); paintPay(); count();
    }
    ['change', 'blur'].forEach(function (ev) { f.addEventListener(ev, dates); t.addEventListener(ev, dates); });
    [].forEach.call(B.querySelectorAll('[data-wrp-q]'), function (b) {
      b.addEventListener('click', function () {
        var q = b.getAttribute('data-wrp-q'), a = today(), z2 = today();
        if (q === '7') a = daysAgo(6); else if (q === '30') a = daysAgo(29);
        else if (q === 'm0') a = monthStart(0); else if (q === 'm1') { a = monthStart(-1); z2 = monthEnd(-1); }
        else if (q === 'm3') a = monthStart(-2); else if (q === 'fy') a = fyStart();
        f.value = a; t.value = z2; dates();
      });
    });
    var us = $('wrpUnit'); us.value = S.unit; if (lockUnit()) { us.value = S.unit = lockUnit(); us.disabled = true; us.title = 'This screen is for ' + lockUnit() + ' only'; }
    us.addEventListener('change', function () { S.unit = us.value; paintLists(); paintPay(); count(); });
    var ts = $('wrpType');
    if (ts) { ts.value = S.etype; ts.addEventListener('change', function () { S.etype = ts.value; paintLists(); paintPay(); count(); }); }
    $('wrpParty').addEventListener('change', function () { S.party = $('wrpParty').value; paintLists(); paintPay(); count(); });
    $('wrpItem').addEventListener('change', function () { S.item = $('wrpItem').value; paintLists(); paintPay(); count(); });
    $('wrpPayAll').addEventListener('click', function () { PAYS.forEach(function (p) { S.pay[p.k] = true; }); paintPay(); count(); });
    $('wrpPayNone').addEventListener('click', function () { PAYS.forEach(function (p) { S.pay[p.k] = false; }); paintPay(); count(); });
    $('wrpColDef').addEventListener('click', function () { colsOf().forEach(function (c) { S.cols[c.k] = !!c.on; }); paintCols(); count(); });
    $('wrpFsMinus').addEventListener('click', function () { S.fs = Math.max(FS_MIN, S.fs - 1); paintFs(); });
    $('wrpFsPlus').addEventListener('click', function () { S.fs = Math.min(FS_MAX, S.fs + 1); paintFs(); });
    [].forEach.call(B.querySelectorAll('[data-wrp-or]'), function (b) { b.addEventListener('click', function () { S.orient = b.getAttribute('data-wrp-or'); S.bind = BIND_DEF; paintOrient(); }); });
    var bi = $('wrpBind');
    bi.addEventListener('input', function () { var v = parseFloat(bi.value); if (isFinite(v)) S.bind = Math.min(BIND_MAX, Math.max(BIND_MIN, v)); });
    bi.addEventListener('change', function () { bi.value = S.bind; });
    [].forEach.call(B.querySelectorAll('[data-wrp-do]'), function (b) { b.addEventListener('click', function () { run(b.getAttribute('data-wrp-do')); }); });
    paintLists(); paintPay(); paintCols(); paintFs(); paintOrient(); count();
  }
  // Party / Item choices = what the bills of the dates + unit + type hold (each list follows the other choice)
  function paintLists() {
    var keep = { party: S.party, item: S.item }, hideNb = nbHidden();
    var base = bills().filter(function (b) {
      var d = String(b.date || '').slice(0, 10), t = typeOf(b);
      return d && d >= S.from && d <= S.to && (S.unit === 'All' || b.unit === S.unit) && !(hideNb && t === 'NB') && (S.etype === 'All' || t === S.etype);
    });
    var parties = {}, items = {};
    base.forEach(function (b) {
      var p = up(b.party), ls = linesOf(b);
      if (!S.item || ls.some(function (l) { return up(l.name) === S.item; })) { if (p) parties[p] = (parties[p] || 0) + 1; }
      if (!S.party || p === S.party) ls.forEach(function (l) { var n = up(l.name); if (n) items[n] = (items[n] || 0) + 1; });
    });
    function fill(sel, map, all, cur) {
      var keys = Object.keys(map).sort();
      if (cur && keys.indexOf(cur) < 0) keys.unshift(cur);
      sel.innerHTML = '<option value="">' + all + ' (' + Object.keys(map).length + ')</option>'
        + keys.map(function (k) { return '<option value="' + esc(k) + '">' + esc(k) + (map[k] ? ' · ' + map[k] : ' · 0') + '</option>'; }).join('');
      sel.value = cur;
    }
    fill($('wrpParty'), parties, 'All parties', keep.party);
    fill($('wrpItem'), items, 'All items', keep.item);
  }
  function paintPay() {
    var host = $('wrpPay'); if (!host) return;
    var saved = S.pay, n = {};
    S.pay = {}; PAYS.forEach(function (p) { S.pay[p.k] = true; });
    billList().forEach(function (b) { var k = up(b.payStatus); n[k] = (n[k] || 0) + 1; });
    S.pay = saved;
    host.innerHTML = PAYS.map(function (p) {
      var on = !!S.pay[p.k];
      return '<button type="button" class="wrp-chip' + (on ? ' on' : '') + '" data-wrp-pay="' + p.k + '" aria-pressed="' + on + '">' + (on ? '✓ ' : '') + esc(p.l) + ' <span style="opacity:.7">' + (n[p.k] || 0) + '</span></button>';
    }).join('');
    [].forEach.call(host.querySelectorAll('[data-wrp-pay]'), function (b) {
      b.addEventListener('click', function () { var k = b.getAttribute('data-wrp-pay'); S.pay[k] = !S.pay[k]; paintPay(); count(); });
    });
  }
  function paintCols() {
    var host = $('wrpCols'); if (!host) return;
    host.innerHTML = colsOf().map(function (c) {
      var on = !!S.cols[c.k];
      return '<button type="button" class="wrp-chip' + (on ? ' on' : '') + '" data-wrp-col="' + c.k + '" aria-pressed="' + on + '">' + (on ? '✓ ' : '') + esc(c.h) + '</button>';
    }).join('');
    [].forEach.call(host.querySelectorAll('[data-wrp-col]'), function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-wrp-col');
        if (S.cols[k] && chosenCols().length <= 1) return say('At least one column must stay selected', true);
        S.cols[k] = !S.cols[k]; paintCols(); count();
      });
    });
  }
  function paintFs() { var v = $('wrpFsVal'); if (v) v.textContent = S.fs; $('wrpFsMinus').disabled = S.fs <= FS_MIN; $('wrpFsPlus').disabled = S.fs >= FS_MAX; }
  function paintOrient() {
    [].forEach.call(document.querySelectorAll('#wrpBox [data-wrp-or]'), function (b) { b.className = b.getAttribute('data-wrp-or') === S.orient ? 'on' : ''; });
    var row = $('wrpBindRow'), lbl = $('wrpBindLbl'), inp = $('wrpBind');
    row.style.display = S.orient ? '' : 'none';
    if (S.orient) { lbl.textContent = S.orient === 'landscape' ? 'Top margin (punching side)' : 'Left margin (punching side)'; inp.value = S.bind; }
    $('wrpOrientBox').classList.remove('bad');
  }
  function count() {
    var c = $('wrpCount'); if (!c) return;
    var list = filtered(), n = list.length, k = chosenCols().length, nb = billList().length;
    c.textContent = n + ' ' + noun(n) + (S.kind !== 'bills' ? ' from ' + nb + ' bill' + (nb === 1 ? '' : 's') : '') + ' · ' + dmy(S.from) + (S.to !== S.from ? ' to ' + dmy(S.to) : '') + ' · ' + k + ' column' + (k === 1 ? '' : 's');
    [].forEach.call(document.querySelectorAll('#wrpBox [data-wrp-do]'), function (b) { b.disabled = S.busy || !n; });
  }

  async function run(kind) {
    if (S.busy) return;
    var cols = chosenCols(), list = filtered();
    if (!cols.length) return say('Choose at least one column', true);
    if (!list.length) return say('No ' + noun(2) + ' for these filters', true);
    if ((kind === 'pdf' || kind === 'wa') && S.orient !== 'landscape' && S.orient !== 'portrait') {
      var ob = $('wrpOrientBox'); if (ob) { ob.classList.add('bad'); if (ob.scrollIntoView) ob.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      return say('Choose Landscape or Portrait first', true);
    }
    S.busy = true; count();
    try {
      var rows = matrix(list, cols);
      if (kind === 'csv') { save(new Blob([makeCsv(cols, rows)], { type: 'text/csv;charset=utf-8' }), baseName('csv')); say('CSV downloaded (' + list.length + ' ' + noun(list.length) + ')'); }
      else if (kind === 'xlsx') {
        xlsFallback = false;
        var xb = await makeXlsx(cols, rows);
        save(xb, baseName(xlsFallback ? 'xls' : 'xlsx'));
        say(xlsFallback ? 'Excel sheet downloaded (offline format .xls, Excel may ask to confirm)' : 'Excel downloaded (' + list.length + ' ' + noun(list.length) + ')');
      } else {
        await pdfReady();
        hindiHits = 0;
        var sub = dmy(S.from) + (S.to !== S.from ? ' to ' + dmy(S.to) : '') + ' · ' + filterLine() + ' · ' + list.length + ' ' + noun(list.length);
        var p = makePdf(cols, rows, S.fs, S.orient, S.bind, 'SARV INDIA · ' + reportTitle(), sub), name = baseName('pdf');
        var hn = hindiHits ? ' · ' + hindiHits + ' Hindi text(s) printed as [Hindi], see CSV / Excel' : '';
        if (kind === 'pdf') { save(p.blob, name); say('PDF downloaded · ' + S.orient + ' · ' + p.pages + ' page' + (p.pages === 1 ? '' : 's') + hn); }
        else await sendWhatsApp(p.blob, name, list.length);
      }
    } catch (e) {
      say('Not done: ' + (e && e.message ? e.message : e), true);
    } finally { S.busy = false; count(); }
  }
  async function sendWhatsApp(blob, name, n) {
    var text = 'SARV INDIA · ' + reportTitle() + ' · ' + dmy(S.from) + (S.to !== S.from ? ' to ' + dmy(S.to) : '') + ' · ' + n + ' ' + noun(n) + (who() ? ' · ' + who() : '');
    try {
      var file = new File([blob], name, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name, text: text });
        say('Choose WhatsApp in the share list');
        return;
      }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    save(blob, name);
    say('PDF downloaded. WhatsApp opens: attach the file there.');
    setTimeout(function () { window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank'); }, 700);
  }
  // the page's bills changed (a sync came in): keep the open popup's counts true
  setInterval(function () { if (isOpen() && !S.busy) { try { paintLists(); paintPay(); count(); } catch (e) { } } }, 15000);

  window.WsReports = {
    open: open, close: close,
    // for tests
    _state: S, _filtered: filtered, _matrix: matrix, _makePdf: makePdf, _perUom: perUom, _billList: billList,
    BCOLS: BCOLS, LCOLS: LCOLS, SCOLS: SCOLS
  };
})();
