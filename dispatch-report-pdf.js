/* ============================================================================
   DISPATCH REPORT · PDF REPORT   window.DrReport   (2026-12-29)
   The Gates' Reports popup (gate-reports.js) for the Dispatch Report page: a dialog (columns, group by, sort, orientation, binding margin, text
   size, title) -> a full-screen PREVIEW of the real PDF page (the file that is downloaded: same makePdf) with orientation / text size / column
   widths on the left -> PDF / WhatsApp / CSV / Excel. The rows are the page's own filtered lines (dates + filters of the page), every column of
   the line (the 18 usual ones + every other column the server row carries, off by default).
   The page calls DrReport.open(ctx):
     ctx = { state(): the page's S, dmy, totals(rows), rangeText(), filters(): [text], fileBase(): file name without extension,
             url, key (Supabase, only for the header colours), who(): name }
   A new column = one BASE row. Own CSS (#drpCss), no Tailwind needed. jsPDF 2.5.1 + autotable 3.8.2 / SheetJS 0.18.5 from cdnjs on first use.
   ============================================================================ */
(function () {
  'use strict';
  var LIBS = { pdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', table: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js', xlsx: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js' };
  var FS_MIN = 6, FS_MAX = 14, FS_DEF = 8, BIND_MIN = 0.5, BIND_MAX = 2.5, BIND_DEF = 1.25, MM_IN = 25.4, PV_MAX = 300, KEY = 'dr_pdf_v1';
  var X = null;                       // the page's context
  var ST = { cols: null, group: 'none', sortKey: '', sortDir: 'asc', orient: 'landscape', bind: BIND_DEF, fs: FS_DEF, title: '', subs: true, widths: {}, busy: false };
  var PV = { cols: null, view: null, url: '', tab: 'pdf', timer: 0, seq: 0 };

  /* the columns: k = key, h = heading, v(row) = text, n = raw value (CSV / Excel), num = right aligned, sum = total field, on = on by default */
  var fI = function (n) { return n == null || !isFinite(n) ? '' : Math.round(n).toLocaleString('en-IN'); };
  var f2 = function (n) { return n == null || !isFinite(n) ? '' : (Math.round(n * 100) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var BASE = [
    { k: 'date', h: 'Date', v: function (r) { return X.dmy(r.date); }, n: function (r) { return X.dmy(r.date); }, on: 1 },
    { k: 'slipNo', h: 'Slip No', v: function (r) { return r.slipNo; }, on: 1 },
    { k: 'bill', h: 'Bill', v: function (r) { return r.bill; }, on: 1 },
    { k: 'party', h: 'Party', v: function (r) { return r.party; }, on: 1 },
    { k: 'category', h: 'Category', v: function (r) { return r.category; }, on: 1 },
    { k: 'item', h: 'Item / Quality', v: function (r) { return r.item; }, on: 1 },
    { k: 'qty', h: 'Qty', v: function (r) { return fI(r.qty); }, n: function (r) { return r.qty; }, num: 1, sum: 'qty', on: 1 },
    { k: 'pcs', h: 'Pieces', v: function (r) { return fI(r.pcs); }, n: function (r) { return r.pcs; }, num: 1, sum: 'pcs', on: 1 },
    { k: 'weight', h: 'Weight (kg)', v: function (r) { return f2(r.weight); }, n: function (r) { return Math.round(r.weight * 100) / 100; }, num: 1, sum: 'weight', on: 1 },
    { k: 'rate', h: 'Rate', v: function (r) { return r.rate == null ? '' : f2(r.rate); }, n: function (r) { return r.rate == null ? '' : r.rate; }, num: 1, on: 1 },
    { k: 'basis', h: 'Rate Basis', v: function (r) { return r.basis; } },
    { k: 'disc', h: 'Disc %', v: function (r) { return r.disc ? String(r.disc) : ''; }, n: function (r) { return r.disc || ''; }, num: 1 },
    { k: 'amount', h: 'Net Amount', v: function (r) { return r.amount == null ? '' : f2(r.amount); }, n: function (r) { return r.amount == null ? '' : Math.round(r.amount * 100) / 100; }, num: 1, sum: 'amount', on: 1 },
    { k: 'vehicle', h: 'Vehicle', v: function (r) { return r.vehicle; } },
    { k: 'invoice', h: 'Invoice', v: function (r) { return r.invoice; } },
    { k: 'chalan', h: 'Chalan', v: function (r) { return r.chalan; } },
    { k: 'orderId', h: 'Order', v: function (r) { return r.orderId; } },
    { k: 'contractor', h: 'Loading Contractor', v: function (r) { return r.contractor; } },
    { k: 'preparedBy', h: 'Prepared By', v: function (r) { return r.preparedBy; } },
    { k: 'marka', h: 'Private Marka', v: function (r) { return r.marka; } },
    { k: 'shipTo', h: 'Ship To', v: function (r) { return r.shipTo; } },
    { k: 'dispatchTo', h: 'Dispatch To', v: function (r) { return r.dispatchTo; } }
  ];
  // server columns already shown by a column above (the rest are offered as extra columns, like the CSV)
  var USED_RAW = ['slip_date', 'slip_no', 'packing_type', 'party_name', 'item_type', 'quality', 'pack_count', 'bd_pcs', 'bd_weight', 'rate', 'discount', 'tempo_no', 'actual_invoice_no', 'chalan_no', 'order_id', 'loading_contractor', 'prepared_by_name', 'private_marka', 'ship_to', 'dispatch_to'];
  var EXTRA = [];

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var toastT = 0;
  function say(m, t) {   // a small message at the bottom of the screen (the page's own banner is hidden behind the dialog)
    css(); var el = $('drpToast');
    if (!el) { el = document.createElement('div'); el.id = 'drpToast'; document.body.appendChild(el); }
    el.textContent = m; el.className = 'show ' + (t === 'error' ? 'err' : t === 'success' ? 'ok' : '');
    clearTimeout(toastT); toastT = setTimeout(function () { el.className = ''; }, t === 'error' ? 6000 : 3500);
  }
  function rows() { return X.state().filtered || []; }
  function pageS() { return X.state(); }
  function pdfText(v) { return String(v == null ? '' : v).replace(/₹/g, 'Rs ').replace(/[^\x09\x0a\x0d\x20-\x7e\xa0-\xff]/g, '?'); }

  function allCols() { return BASE.concat(EXTRA); }
  function buildExtra() {
    var seen = {}, list = [];
    USED_RAW.forEach(function (k) { seen[k] = 1; });
    rows().forEach(function (r) { Object.keys(r._raw || {}).forEach(function (k) { if (!seen[k]) { seen[k] = 1; list.push(k); } }); });
    EXTRA = list.map(function (k) {
      return { k: 'x:' + k, h: k.replace(/_/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); }), extra: 1,
        v: function (r) { var v = (r._raw || {})[k]; return v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); },
        n: function (r) { var v = (r._raw || {})[k]; return v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : v; } };
    });
  }
  function colOf(k) { return allCols().filter(function (c) { return c.k === k; })[0]; }
  function chosen() { return allCols().filter(function (c) { return ST.cols[c.k]; }); }
  function defaults() { var m = {}; BASE.forEach(function (c) { if (c.on) m[c.k] = 1; }); return m; }
  function loadPrefs() {
    var p = null; try { p = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { }
    ST.cols = defaults();
    if (p && typeof p === 'object') {
      if (p.cols && typeof p.cols === 'object') { var m = {}; Object.keys(p.cols).forEach(function (k) { if (colOf(k) && p.cols[k]) m[k] = 1; }); if (Object.keys(m).length) ST.cols = m; }
      if (['none', 'party', 'category', 'slip', 'date'].indexOf(p.group) >= 0) ST.group = p.group;
      if (p.orient === 'landscape' || p.orient === 'portrait') ST.orient = p.orient;
      if (+p.bind >= BIND_MIN && +p.bind <= BIND_MAX) ST.bind = +p.bind;
      if (+p.fs >= FS_MIN && +p.fs <= FS_MAX) ST.fs = Math.round(+p.fs);
      ST.subs = p.subs !== false;
    }
  }
  function savePrefs() { try { localStorage.setItem(KEY, JSON.stringify({ cols: ST.cols, group: ST.group, orient: ST.orient, bind: ST.bind, fs: ST.fs, subs: ST.subs })); } catch (e) { } }

  /* ── libraries / files ─────────────────────────────────────────────── */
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
      .then(function () { return lib(LIBS.table, function () { return !!(window.jspdf && window.jspdf.jsPDF.API && window.jspdf.jsPDF.API.autoTable); }); });
  }
  function isNative() { try { return !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()); } catch (e) { return false; } }
  function save(blob, name) {
    if (window.sarvSavePdf && /\.pdf$/i.test(name)) { window.sarvSavePdf(blob, name).catch(function () { }); return; }
    function go(href) { var a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
    if (isNative()) { var r = new FileReader(); r.onload = function () { go(r.result); }; r.readAsDataURL(blob); }
    else { var u = URL.createObjectURL(blob); go(u); setTimeout(function () { URL.revokeObjectURL(u); }, 20000); }
  }

  /* ── the data: sorted, grouped, with sub totals ────────────────────── */
  function natCmp(a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }); }
  function sortRows(list) {
    var c = ST.sortKey ? colOf(ST.sortKey) : null, dir = ST.sortDir === 'desc' ? -1 : 1;
    var out = list.slice();
    if (c) out.sort(function (a, b) {
      var x, y;
      if (c.num && c.n) { x = Number(c.n(a)); y = Number(c.n(b)); x = isFinite(x) ? x : -Infinity; y = isFinite(y) ? y : -Infinity; return (x - y) * dir || natCmp(a.slipNo, b.slipNo); }
      if (c.k === 'date') return String(a.date).localeCompare(String(b.date)) * dir || natCmp(a.slipNo, b.slipNo);
      return natCmp(c.v(a), c.v(b)) * dir || natCmp(a.slipNo, b.slipNo);
    });
    else out.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)) || natCmp(a.slipNo, b.slipNo) || natCmp(a.item, b.item); });
    return out;
  }
  function groupKey(r) {
    return ST.group === 'party' ? r.party : ST.group === 'category' ? r.category : ST.group === 'date' ? r.date : ST.group === 'slip' ? r.slipNo + '|' + r.date + '|' + r.party : '';
  }
  function groupLabel(key, first) {
    return ST.group === 'date' ? X.dmy(key) : ST.group === 'slip' ? 'Slip ' + first.slipNo + ' · ' + X.dmy(first.date) + ' · ' + first.party : String(key);
  }
  /* {list: [{t:'row'|'grp'|'sub'|'tot', cells, r}]} */
  function build(cols) {
    var data = sortRows(rows()), list = [], n = cols.length;
    var sumCell = function (c, t) { return c.sum ? (c.sum === 'amount' ? (t.priced ? f2(t.amount) : '') : c.sum === 'weight' ? f2(t.weight) : fI(t[c.sum])) : ''; };
    var sumRow = function (label, t, kind) {
      var firstTxt = true;
      return { t: kind, cells: cols.map(function (c) { if (c.sum) return sumCell(c, t); if (firstTxt) { firstTxt = false; return label; } return ''; }) };
    };
    if (ST.group === 'none') {
      data.forEach(function (r) { list.push({ t: 'row', r: r, cells: cols.map(function (c) { return c.v(r); }) }); });
    } else {
      var order = [], by = {};
      data.forEach(function (r) { var k = groupKey(r); if (!by[k]) { by[k] = []; order.push(k); } by[k].push(r); });
      if (ST.group === 'party' || ST.group === 'category') order.sort(natCmp);
      order.forEach(function (k) {
        var g = by[k], t = X.totals(g);
        list.push({ t: 'grp', cells: [groupLabel(k, g[0]) + '   ·   ' + g.length + ' line' + (g.length === 1 ? '' : 's')] });
        g.forEach(function (r) { list.push({ t: 'row', r: r, cells: cols.map(function (c) { return c.v(r); }) }); });
        if (ST.subs) list.push(sumRow('Sub total · ' + groupLabel(k, g[0]), t, 'sub'));
      });
    }
    list.push(sumRow('TOTAL · ' + data.length + ' line' + (data.length === 1 ? '' : 's'), X.totals(data), 'tot'));
    return { list: list, lines: data.length, n: n };
  }

  /* ── CSV / Excel ───────────────────────────────────────────────────── */
  function csvCell(v) { var s = v == null ? '' : String(v); if (/^[=+@]/.test(s) || /^-[^0-9.]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }
  function rawMatrix(cols) {
    var b = build(cols), out = [cols.map(function (c) { return c.h; })];
    b.list.forEach(function (x) {
      if (x.t === 'row') out.push(cols.map(function (c) { return c.n ? c.n(x.r) : c.v(x.r); }));
      else if (x.t === 'sub' || x.t === 'tot') out.push(x.cells.slice());
      else if (x.t === 'grp') { var a = x.cells.slice(); while (a.length < cols.length) a.push(''); out.push(a); }
    });
    return out;
  }
  function makeCsv(cols) { return '﻿' + rawMatrix(cols).map(function (r) { return r.map(csvCell).join(','); }).join('\r\n'); }
  function makeXlsx(cols) {
    return lib(LIBS.xlsx, function () { return !!window.XLSX; }).then(function () {
      var ws = XLSX.utils.aoa_to_sheet(rawMatrix(cols).map(function (r, i) { return i === 0 ? r : r.map(function (v, j) { var c = cols[j]; return c && c.num && v !== '' && isFinite(Number(String(v).replace(/,/g, ''))) ? Number(String(v).replace(/,/g, '')) : v; }); }));
      ws['!cols'] = cols.map(function (c) { return { wch: Math.max(8, Math.min(40, c.h.length + 4)) }; });
      var wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Dispatch Report');
      return new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    });
  }

  /* ── the PDF (also the preview) ────────────────────────────────────── */
  function title() { return (ST.title && ST.title.trim()) || 'SARV INDIA HOME FURNISHING · Dispatch Report'; }
  function subtitle(lines) {
    var fl = X.filters();
    return X.rangeText() + ' · ' + lines + ' line' + (lines === 1 ? '' : 's') + (fl.length ? ' · Filters: ' + fl.join(', ') : '');
  }
  function makePdf(cols) {
    var land = ST.orient !== 'portrait', bind = Math.min(BIND_MAX, Math.max(BIND_MIN, ST.bind || BIND_DEF)) * MM_IN, fs = ST.fs;
    var J = window.jspdf.jsPDF, doc = new J({ orientation: land ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
    var PW = land ? 297 : 210, PH = land ? 210 : 297, ML = land ? 8 : bind, MR = 8, TOPM = land ? bind : 8, TOP = TOPM + 17, BOT = 12, W = PW - ML - MR, PX = 1.5, PY = 1.2, LH = 1.15;
    var b = build(cols), n = cols.length;
    var dataRows = b.list.filter(function (x) { return x.t === 'row' || x.t === 'sub' || x.t === 'tot'; });
    var head = cols.map(function (c) { return pdfText(c.h); });
    doc.setFontSize(fs);
    var minW = [], want = [], i;
    for (i = 0; i < n; i++) {
      doc.setFont('helvetica', 'bold');
      var hw = 0; head[i].split(/\s+/).forEach(function (w) { hw = Math.max(hw, doc.getTextWidth(w)); });
      doc.setFont('helvetica', 'normal');
      var widths = [], lw = 0;
      dataRows.forEach(function (x) { if (x.t !== 'row') return; var s = pdfText(x.cells[i]); widths.push(doc.getTextWidth(s)); s.split(/\s+/).forEach(function (w) { lw = Math.max(lw, doc.getTextWidth(w)); }); });
      widths.sort(function (a, c) { return a - c; });
      var p90 = widths.length ? widths[Math.min(widths.length - 1, Math.floor(widths.length * 0.9))] : 0;
      if (cols[i].num) { var tw = 0; dataRows.forEach(function (x) { if (x.t !== 'row') tw = Math.max(tw, doc.getTextWidth(pdfText(x.cells[i]))); }); p90 = Math.max(p90, tw); lw = Math.max(lw, tw); }
      minW[i] = Math.max(hw, Math.min(lw, 38)) + 2 * PX + 0.8;
      want[i] = Math.max(minW[i], Math.min(Math.max(p90, hw), 80) + 2 * PX + 0.8);
    }
    var cw = [], fixedI = [], autoI = [], scaled = false;
    for (i = 0; i < n; i++) { var ov = ST.widths && +ST.widths[cols[i].k]; if (ov > 0) fixedI.push(i); else autoI.push(i); }
    var fixW = function (ix) { return Math.min(W, Math.max(6, +ST.widths[cols[ix].k])); };
    var sumF = fixedI.reduce(function (a, ix) { return a + fixW(ix); }, 0), availF = Math.max(6 * fixedI.length, W - autoI.length * 14);
    var kF = sumF > availF ? availF / sumF : 1; if (kF < 1) scaled = true;
    fixedI.forEach(function (ix) { cw[ix] = fixW(ix) * kF; });
    var Wa = W - fixedI.reduce(function (a, ix) { return a + cw[ix]; }, 0);
    if (autoI.length) {
      var sumMin = autoI.reduce(function (a, ix) { return a + minW[ix]; }, 0), sumWant = autoI.reduce(function (a, ix) { return a + want[ix]; }, 0);
      if (sumWant <= Wa) autoI.forEach(function (ix) { cw[ix] = want[ix] * Wa / sumWant; });
      else if (sumMin < Wa) { var k = (Wa - sumMin) / (sumWant - sumMin); autoI.forEach(function (ix) { cw[ix] = minW[ix] + (want[ix] - minW[ix]) * k; }); }
      else autoI.forEach(function (ix) { cw[ix] = minW[ix] * Wa / sumMin; });
    }
    var colStyles = {}; for (i = 0; i < n; i++) colStyles[i] = { cellWidth: cw[i], halign: cols[i].num ? 'right' : 'left' };
    var FILL = { grp: [226, 232, 240], sub: [241, 245, 249], tot: [254, 243, 199] };
    var body = b.list.map(function (x) {
      if (x.t === 'row') return x.cells.map(pdfText);
      if (x.t === 'grp') return [{ content: pdfText(x.cells[0]), colSpan: n, styles: { fillColor: FILL.grp, fontStyle: 'bold', textColor: [15, 23, 42] } }];
      return x.cells.map(function (c, j) { return { content: pdfText(c), styles: { fillColor: FILL[x.t], fontStyle: 'bold', halign: cols[j].num ? 'right' : 'left', textColor: [15, 23, 42] } }; });
    });
    var ttl = pdfText(title()), sub = pdfText(subtitle(b.lines));
    doc.autoTable({
      head: [head], body: body, startY: TOP, margin: { left: ML, right: MR, top: TOP, bottom: BOT }, tableWidth: W,
      theme: 'grid', columnStyles: colStyles, rowPageBreak: 'avoid', showHead: 'everyPage',
      styles: { font: 'helvetica', fontSize: fs, cellPadding: { top: PY, bottom: PY, left: PX, right: PX }, overflow: 'linebreak', valign: 'top', lineWidth: 0.1, lineColor: [170, 178, 189], textColor: [15, 23, 42], lineHeightFactor: LH },
      headStyles: (window.SarvReportStyle ? SarvReportStyle.head('gates') : { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold', halign: 'left' }),
      alternateRowStyles: { fillColor: [247, 248, 250] },
      didDrawPage: function () {
        doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(15, 23, 42); doc.text(ttl, ML, TOPM + 5);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(100, 116, 139);
        var sl = doc.splitTextToSize(sub, W); doc.text(sl.slice(0, 2), ML, TOPM + 10);
      }
    });
    var total = doc.getNumberOfPages(), stamp = new Date().toLocaleString('en-IN');
    for (var pg = 1; pg <= total; pg++) {
      doc.setPage(pg); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 116, 139);
      doc.text(pdfText('Generated ' + stamp + (X.who() ? ' by ' + X.who() : '')), ML, PH - 6);
      doc.text('Page ' + pg + ' of ' + total, PW - MR, PH - 6, { align: 'right' });
      var px = land ? PW / 2 : bind / 2, py = land ? bind / 2 : PH / 2;   // the punching mark in the middle of the binding margin
      doc.setDrawColor(30, 41, 59); doc.setLineWidth(0.35); doc.line(px - 4, py, px + 4, py); doc.line(px, py - 4, px, py + 4);
    }
    return { blob: new Blob([doc.output('arraybuffer')], { type: 'application/pdf' }), pages: total, cw: cw, W: W, scaled: scaled, lines: b.lines };
  }

  /* ── styles + the dialog ───────────────────────────────────────────── */
  function css() {
    if ($('drpCss')) return;
    var s = document.createElement('style'); s.id = 'drpCss';
    s.textContent = '.drp-ov[hidden],.drp-pv[hidden]{display:none !important}#drpToast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:90;background:#1f2937;color:#fff;border-radius:12px;padding:10px 16px;font-size:13px;font-weight:700;max-width:92vw;display:none;box-shadow:0 8px 24px rgba(0,0,0,.3)}#drpToast.show{display:block}#drpToast.err{background:#b91c1c}#drpToast.ok{background:#15803d}'
      + '.drp-ov{position:fixed;inset:0;z-index:70;background:rgba(15,23,42,.5);display:flex;align-items:center;justify-content:center;padding:14px}'
      + '.drp-card{background:#fff;border-radius:18px;width:min(760px,100%);max-height:94vh;display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,.3);overflow:hidden}'
      + '.drp-hd{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:14px 18px;border-bottom:1px solid #e5e7eb;background:#f8fafc}'
      + '.drp-hd b{font-size:16px;color:#0f172a}.drp-hd small{display:block;font-size:12px;color:#64748b;margin-top:2px}'
      + '.drp-x{border:0;background:#1f2937;color:#fff;border-radius:999px;height:32px;padding:0 14px;font-weight:800;font-size:12px;cursor:pointer;flex:none}'
      + '.drp-bd{padding:14px 18px;overflow:auto;flex:1}'
      + '.drp-sec{margin-bottom:14px}.drp-lb{font-size:11px;font-weight:800;color:#64748b;text-transform:uppercase;margin-bottom:6px;display:flex;align-items:center;justify-content:space-between;gap:8px}'
      + '.drp-lb span a{font-size:11px;font-weight:700;color:#2563eb;cursor:pointer;margin-left:10px;text-transform:none}'
      + '.drp-chips{display:flex;flex-wrap:wrap;gap:6px}'
      + '.drp-chip{border:1px solid #d1d5db;background:#fff;color:#475569;border-radius:999px;padding:5px 11px;font-size:12px;font-weight:700;cursor:pointer}'
      + '.drp-chip.on{background:#2563eb;border-color:#2563eb;color:#fff}.drp-chip.x{border-style:dashed}.drp-chip.x.on{background:#7c3aed;border-color:#7c3aed}'
      + '.drp-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center}'
      + '.drp-card select,.drp-card input[type=text],.drp-card input[type=number]{border:1px solid #d1d5db;border-radius:10px;padding:6px 9px;font-size:13px;background:#fff;color:#0f172a}'
      + '.drp-fs{display:inline-flex;align-items:center;gap:8px;border:1px solid #e5e7eb;border-radius:12px;padding:3px 8px;background:#fff}'
      + '.drp-fs button{width:26px;height:26px;border-radius:50%;border:0;background:#f1f5f9;font-weight:800;cursor:pointer}'
      + '.drp-note{font-size:12px;color:#475569;background:#f1f5f9;border-radius:10px;padding:8px 11px}'
      + '.drp-ft{padding:12px 18px;border-top:1px solid #e5e7eb;background:#f8fafc;display:flex;flex-wrap:wrap;gap:8px}'
      + '.drp-b{border:0;border-radius:12px;padding:10px 16px;font-size:13px;font-weight:800;cursor:pointer;color:#fff}.drp-b:disabled{opacity:.5;cursor:wait}'
      + '.drp-pri{background:#2563eb;flex:1 1 160px}.drp-red{background:#dc2626}.drp-wa{background:#25D366}.drp-em{background:#059669}.drp-gr{background:#15803d}'
      + '.drp-pv{position:fixed;inset:0;z-index:80;background:#fff;display:flex;flex-direction:column}'
      + '.drp-pv-h{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:10px 16px;border-bottom:1px solid #e5e7eb;background:#f8fafc;flex:none}'
      + '.drp-pv-h small{display:block;font-size:11px;font-weight:800;color:#94a3b8;text-transform:uppercase}.drp-pv-h b{font-size:15px;color:#0f172a}'
      + '.drp-pv-m{display:flex;flex:1;min-height:0}.drp-pv-s{width:300px;flex:none;overflow:auto;border-right:1px solid #e5e7eb;background:#f8fafc;padding:12px}'
      + '.drp-pv-v{flex:1;min-width:0;background:#e5e7eb}.drp-pv-v iframe{width:100%;height:100%;border:0;background:#d1d5db}'
      + '.drp-wl{display:flex;align-items:center;gap:6px;background:#fff;border:1px solid #e5e7eb;border-radius:8px;padding:3px 7px;margin-top:4px}'
      + '.drp-wl span{flex:1;min-width:0;font-size:11.5px;font-weight:700;color:#334155;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.drp-wl input{width:66px;text-align:center}'
      + '.drp-tb{height:100%;overflow:auto;padding:10px;background:#fff}.drp-tb table{border-collapse:collapse;font-size:12px;min-width:100%}.drp-tb th,.drp-tb td{border:1px solid #e5e7eb;padding:4px 8px;text-align:left;white-space:nowrap}'
      + '.drp-tb td.r{text-align:right}.drp-tb tr.grp td{background:#e2e8f0;font-weight:800}.drp-tb tr.sub td{background:#f1f5f9;font-weight:800}.drp-tb tr.tot td{background:#fef3c7;font-weight:800}'
      + '@media(max-width:760px){.drp-pv-m{flex-direction:column}.drp-pv-s{width:auto;max-height:42vh;border-right:0;border-bottom:1px solid #e5e7eb}}';
    document.head.appendChild(s);
  }
  function chipHtml(c) { return '<button type="button" class="drp-chip' + (ST.cols[c.k] ? ' on' : '') + (c.extra ? ' x' : '') + '" data-col="' + esc(c.k) + '">' + esc(c.h) + '</button>'; }
  function dialogBody() {
    var cols = allCols(), base = cols.filter(function (c) { return !c.extra; }), ex = cols.filter(function (c) { return c.extra; });
    var fl = X.filters(), sortOpts = '<option value="">Date, then Slip No (usual)</option>' + cols.filter(function (c) { return ST.cols[c.k]; }).map(function (c) { return '<option value="' + esc(c.k) + '"' + (ST.sortKey === c.k ? ' selected' : '') + '>' + esc(c.h) + '</option>'; }).join('');
    var grp = [['none', 'No grouping'], ['party', 'Party'], ['category', 'Category'], ['date', 'Date'], ['slip', 'Slip']];
    return '<div class="drp-note" id="drpInfo">' + esc(X.rangeText()) + ' · <b>' + rows().length + ' line' + (rows().length === 1 ? '' : 's') + '</b>' + (fl.length ? ' · Filters: ' + esc(fl.join(', ')) : '') + '<br>The report uses the dates and filters chosen on the page. Change them there to change the report.</div>'
      + '<div class="drp-sec" style="margin-top:14px"><div class="drp-lb">Columns <span><a data-cs="std">Standard</a><a data-cs="all">All</a><a data-cs="none">Clear</a></span></div><div class="drp-chips" id="drpCols">' + base.map(chipHtml).join('') + '</div>'
      + (ex.length ? '<div class="drp-lb" style="margin-top:10px">Other columns of the server line (all data)</div><div class="drp-chips">' + ex.map(chipHtml).join('') + '</div>' : '') + '</div>'
      + '<div class="drp-sec"><div class="drp-row"><label class="drp-lb" style="margin:0">Group by <select id="drpGroup">' + grp.map(function (g) { return '<option value="' + g[0] + '"' + (ST.group === g[0] ? ' selected' : '') + '>' + g[1] + '</option>'; }).join('') + '</select></label>'
      + '<label class="drp-lb" style="margin:0"><input type="checkbox" id="drpSubs"' + (ST.subs ? ' checked' : '') + '> Sub totals</label>'
      + '<label class="drp-lb" style="margin:0">Sort by <select id="drpSort">' + sortOpts + '</select></label>'
      + '<button type="button" class="drp-chip" id="drpDir">' + (ST.sortDir === 'desc' ? 'Z-A / High-Low' : 'A-Z / Low-High') + '</button></div></div>'
      + '<div class="drp-sec"><div class="drp-lb">PDF page</div><div class="drp-row"><div class="drp-chips">'
      + '<button type="button" class="drp-chip' + (ST.orient === 'landscape' ? ' on' : '') + '" data-or="landscape">Landscape</button><button type="button" class="drp-chip' + (ST.orient === 'portrait' ? ' on' : '') + '" data-or="portrait">Portrait</button></div>'
      + '<label class="drp-lb" style="margin:0" title="The top margin of a landscape page, the left margin of a portrait page: left empty, with a + punching mark">Binding margin (inch) <input type="number" id="drpBind" min="' + BIND_MIN + '" max="' + BIND_MAX + '" step="0.05" value="' + ST.bind + '" style="width:76px"></label>'
      + '<span class="drp-fs">Text size <button type="button" data-fs="-1">&minus;</button><b id="drpFs">' + ST.fs + '</b><button type="button" data-fs="1">+</button></span></div></div>'
      + '<div class="drp-sec"><div class="drp-lb">Report title</div><input type="text" id="drpTitle" style="width:100%" placeholder="SARV INDIA HOME FURNISHING · Dispatch Report" value="' + esc(ST.title) + '"></div>';
  }
  function repaintDialog() { var b = $('drpBody'); if (b) b.innerHTML = dialogBody(); }
  function open(ctx) {
    X = ctx; css(); buildExtra();
    if (!ST.cols) loadPrefs();
    else Object.keys(ST.cols).forEach(function (k) { if (!colOf(k)) delete ST.cols[k]; });
    try { if (window.SarvReportStyle) SarvReportStyle.load(X.url, X.key); } catch (e) { }
    if (!rows().length) return say('Nothing to report: no lines in the current range / filters.', 'info');
    var m = $('drpOv');
    if (!m) {
      m = document.createElement('div'); m.id = 'drpOv'; m.className = 'drp-ov';
      m.innerHTML = '<div class="drp-card" role="dialog" aria-modal="true"><div class="drp-hd"><div><b>Dispatch Report · PDF Report</b><small>Choose what the report holds, preview it, then download</small></div><button type="button" class="drp-x" id="drpX">Close</button></div>'
        + '<div class="drp-bd" id="drpBody"></div>'
        + '<div class="drp-ft"><button type="button" class="drp-b drp-pri" data-do="preview">Preview</button><button type="button" class="drp-b drp-red" data-do="pdf">PDF</button><button type="button" class="drp-b drp-wa" data-do="wa">WhatsApp</button><button type="button" class="drp-b drp-em" data-do="csv">CSV</button><button type="button" class="drp-b drp-gr" data-do="xlsx">Excel</button></div></div>';
      document.body.appendChild(m);
      $('drpX').addEventListener('click', close);
      m.addEventListener('mousedown', function (e) { if (e.target === m) close(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('drpPv') && !$('drpPv').hidden) { pvClose(); e.stopPropagation(); } else if (e.key === 'Escape' && $('drpOv') && !$('drpOv').hidden) close(); }, true);
      m.addEventListener('click', onClick);
      m.addEventListener('change', onChange);
      m.addEventListener('input', function (e) { if (e.target.id === 'drpTitle') ST.title = e.target.value; });
    }
    m.hidden = false; repaintDialog();
  }
  function close() { var m = $('drpOv'); if (m) m.hidden = true; }
  function setAll(mode) {
    if (mode === 'std') ST.cols = defaults(); else if (mode === 'all') { ST.cols = {}; allCols().forEach(function (c) { ST.cols[c.k] = 1; }); } else ST.cols = {};
    savePrefs(); repaintDialog();
  }
  function onClick(e) {
    var t = e.target.closest && e.target.closest('[data-col],[data-cs],[data-or],[data-fs],[data-do],#drpDir'); if (!t) return;
    if (t.hasAttribute('data-col')) { var k = t.getAttribute('data-col'); if (ST.cols[k]) delete ST.cols[k]; else ST.cols[k] = 1; t.classList.toggle('on', !!ST.cols[k]); if (ST.sortKey && !ST.cols[ST.sortKey]) ST.sortKey = ''; savePrefs(); var so = $('drpSort'); if (so) { repaintSort(); } }
    else if (t.hasAttribute('data-cs')) setAll(t.getAttribute('data-cs'));
    else if (t.hasAttribute('data-or')) { ST.orient = t.getAttribute('data-or'); savePrefs(); repaintDialog(); }
    else if (t.hasAttribute('data-fs')) { ST.fs = Math.min(FS_MAX, Math.max(FS_MIN, ST.fs + (+t.getAttribute('data-fs')))); savePrefs(); var f = $('drpFs'); if (f) f.textContent = ST.fs; }
    else if (t.id === 'drpDir') { ST.sortDir = ST.sortDir === 'desc' ? 'asc' : 'desc'; t.textContent = ST.sortDir === 'desc' ? 'Z-A / High-Low' : 'A-Z / Low-High'; }
    else if (t.hasAttribute('data-do')) run(t.getAttribute('data-do'));
  }
  function repaintSort() {
    var so = $('drpSort'); if (!so) return;
    so.innerHTML = '<option value="">Date, then Slip No (usual)</option>' + chosen().map(function (c) { return '<option value="' + esc(c.k) + '"' + (ST.sortKey === c.k ? ' selected' : '') + '>' + esc(c.h) + '</option>'; }).join('');
  }
  function onChange(e) {
    var t = e.target;
    if (t.id === 'drpGroup') { ST.group = t.value; savePrefs(); }
    else if (t.id === 'drpSubs') { ST.subs = t.checked; savePrefs(); }
    else if (t.id === 'drpSort') ST.sortKey = t.value;
    else if (t.id === 'drpBind') { var v = parseFloat(t.value); ST.bind = isFinite(v) ? Math.min(BIND_MAX, Math.max(BIND_MIN, v)) : BIND_DEF; t.value = ST.bind; savePrefs(); }
  }

  /* ── preview ───────────────────────────────────────────────────────── */
  function pvPdfOk() { if (isNative()) return false; return !(navigator.pdfViewerEnabled === false); }
  function pvTableHtml(cols) {
    var b = build(cols), shown = b.list.slice(0, PV_MAX + 40);
    var n = cols.length, hs = window.SarvReportStyle ? SarvReportStyle.style('gates') : { bg: '#ffffff', text: '#000000' };
    return '<div class="drp-tb"><table><thead><tr>' + cols.map(function (c) { return '<th style="background:' + hs.bg + ';color:' + hs.text + '">' + esc(c.h) + '</th>'; }).join('') + '</tr></thead><tbody>'
      + shown.map(function (x) {
        if (x.t === 'grp') return '<tr class="grp"><td colspan="' + n + '">' + esc(x.cells[0]) + '</td></tr>';
        return '<tr class="' + (x.t === 'row' ? '' : x.t) + '">' + x.cells.map(function (v, j) { return '<td class="' + (cols[j].num ? 'r' : '') + '">' + esc(v) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table>' + (b.list.length > shown.length ? '<p style="font-size:11px;font-weight:700;color:#64748b;margin-top:8px">First ' + shown.length + ' rows shown; the file has all ' + b.lines + ' lines.</p>' : '') + '</div>';
  }
  function pvSide() {
    var btn = function (on) { return 'drp-chip' + (on ? ' on' : ''); };
    return '<div class="drp-lb">PDF orientation</div><div class="drp-chips"><button type="button" class="' + btn(ST.orient === 'landscape') + '" data-pv-or="landscape">Landscape</button><button type="button" class="' + btn(ST.orient === 'portrait') + '" data-pv-or="portrait">Portrait</button></div>'
      + '<div class="drp-lb" style="margin-top:10px">Text size</div><span class="drp-fs"><button type="button" data-pv-fs="-1">&minus;</button><b id="drpPvFs">' + ST.fs + '</b><button type="button" data-pv-fs="1">+</button></span>'
      + '<div class="drp-lb" style="margin-top:10px">View</div><div class="drp-chips"><button type="button" class="' + btn(PV.tab === 'pdf') + '" data-pv-tab="pdf">PDF page</button><button type="button" class="' + btn(PV.tab === 'table') + '" data-pv-tab="table">Table</button></div>'
      + '<div class="drp-lb" style="margin-top:12px">Column width (mm) <span><a id="drpPvWR">All automatic</a></span></div><p id="drpPvWN" style="font-size:10.5px;font-weight:600;color:#94a3b8;margin:0"></p>'
      + PV.cols.map(function (c) { return '<label class="drp-wl"><span title="' + esc(c.h) + '">' + esc(c.h) + '</span><input type="number" min="6" max="290" step="1" data-pv-w="' + esc(c.k) + '" value="' + (ST.widths[c.k] ? esc(ST.widths[c.k]) : '') + '" placeholder="auto"></label>'; }).join('')
      + '<div class="drp-chips" style="margin-top:12px"><button type="button" class="drp-b drp-red" data-pv-do="pdf">Download PDF</button><button type="button" class="drp-b drp-wa" data-pv-do="wa">WhatsApp</button><button type="button" class="drp-b drp-em" data-pv-do="csv">CSV</button><button type="button" class="drp-b drp-gr" data-pv-do="xlsx">Excel</button></div>'
      + '<p style="font-size:10.5px;font-weight:600;color:#94a3b8;margin-top:8px">The page on the right is exactly the PDF that is downloaded. Widths are only for this download.</p>';
  }
  function pvLater() { clearTimeout(PV.timer); PV.timer = setTimeout(pvRender, 450); }
  async function pvRender() {
    var view = $('drpPvView'); if (!view) return;
    var my = ++PV.seq, f = $('drpPvFs'); if (f) f.textContent = ST.fs;
    var info = $('drpPvInfo'); if (info) info.textContent = X.rangeText() + ' · ' + rows().length + ' lines · ' + PV.cols.length + ' columns';
    if (PV.tab !== 'pdf' || !pvPdfOk()) {
      view.innerHTML = (PV.tab === 'pdf' ? '<div style="padding:8px 14px;font-size:12px;font-weight:700;color:#92400e;background:#fffbeb">This device cannot show the PDF page inside the app: the table is shown. The downloaded PDF is made the same way.</div>' : '') + pvTableHtml(PV.cols);
      return;
    }
    try {
      await pdfReady(); if (my !== PV.seq) return;
      var p = makePdf(PV.cols); if (my !== PV.seq) return;
      var old = PV.url; PV.url = URL.createObjectURL(p.blob);
      var fr = view.querySelector('iframe');
      if (!fr) { view.innerHTML = '<iframe title="PDF preview"></iframe>'; fr = view.querySelector('iframe'); }
      fr.src = PV.url + '#view=FitH';
      if (old) setTimeout(function () { try { URL.revokeObjectURL(old); } catch (e) { } }, 3000);
      var tot = 0, side = $('drpPvSide');
      PV.cols.forEach(function (c, i) { tot += p.cw[i] || 0; var inp = side && side.querySelector('[data-pv-w="' + c.k + '"]'); if (inp) inp.placeholder = (p.cw[i] || 0).toFixed(1); });
      var n = $('drpPvWN'); if (n) n.textContent = 'Table width ' + p.W.toFixed(0) + ' mm, now ' + tot.toFixed(0) + ' mm, ' + p.pages + ' page' + (p.pages === 1 ? '' : 's') + '.' + (p.scaled ? ' The typed widths were reduced to fit the page.' : '');
    } catch (e) { view.innerHTML = '<div style="padding:16px;font-size:12px;font-weight:700;color:#dc2626">Could not make the preview: ' + esc(e && e.message ? e.message : e) + '</div>'; }
  }
  function pvClose() { var m = $('drpPv'); if (m) m.hidden = true; PV.seq++; var u = PV.url; PV.url = ''; if (u) try { URL.revokeObjectURL(u); } catch (e) { } var v = $('drpPvView'); if (v) v.innerHTML = ''; }
  function showPreview() {
    PV.cols = chosen(); PV.tab = 'pdf';
    var m = $('drpPv');
    if (!m) {
      m = document.createElement('div'); m.id = 'drpPv'; m.className = 'drp-pv';
      m.innerHTML = '<div class="drp-pv-h"><div><small>Preview · exactly the file that is downloaded</small><b id="drpPvTitle"></b><div id="drpPvInfo" style="font-size:11px;font-weight:600;color:#64748b;margin-top:2px"></div></div><button type="button" class="drp-x" id="drpPvX">Close preview</button></div>'
        + '<div class="drp-pv-m"><div class="drp-pv-s" id="drpPvSide"></div><div class="drp-pv-v" id="drpPvView"></div></div>';
      document.body.appendChild(m);
      $('drpPvX').addEventListener('click', pvClose);
      var side = $('drpPvSide');
      side.addEventListener('click', function (e) {
        var t = e.target.closest && e.target.closest('button,a'); if (!t) return;
        var o = t.getAttribute('data-pv-or'), f = t.getAttribute('data-pv-fs'), tb = t.getAttribute('data-pv-tab'), d = t.getAttribute('data-pv-do');
        if (o) { ST.orient = o; savePrefs(); side.innerHTML = pvSide(); pvRender(); }
        else if (f) { ST.fs = Math.min(FS_MAX, Math.max(FS_MIN, ST.fs + (+f))); savePrefs(); pvRender(); }
        else if (tb) { PV.tab = tb; side.innerHTML = pvSide(); pvRender(); }
        else if (t.id === 'drpPvWR') { ST.widths = {}; [].forEach.call(side.querySelectorAll('[data-pv-w]'), function (i) { i.value = ''; }); pvRender(); }
        else if (d) run(d);
      });
      side.addEventListener('input', function (e) {
        var k = e.target.getAttribute && e.target.getAttribute('data-pv-w'); if (!k) return;
        var v = parseFloat(e.target.value);
        if (isFinite(v) && v > 0) ST.widths[k] = Math.min(290, Math.max(6, v)); else delete ST.widths[k];
        pvLater();
      });
    }
    $('drpPvTitle').textContent = title();
    $('drpPvSide').innerHTML = pvSide(); $('drpPvView').innerHTML = '';
    m.hidden = false; pvRender();
  }

  /* ── make the file ─────────────────────────────────────────────────── */
  async function run(kind) {
    if (ST.busy) return;
    var cols = chosen();
    if (!cols.length) return say('Choose at least one column', 'error');
    if (!rows().length) return say('No lines in this range', 'info');
    if (kind === 'preview') { showPreview(); return; }
    ST.busy = true; var bt = [].slice.call(document.querySelectorAll('#drpOv [data-do],#drpPv [data-pv-do]')); bt.forEach(function (b) { b.disabled = true; });
    try {
      var base = X.fileBase();
      if (kind === 'csv') { save(new Blob([makeCsv(cols)], { type: 'text/csv;charset=utf-8' }), base + '.csv'); say('CSV downloaded (' + rows().length + ' lines)', 'success'); }
      else if (kind === 'xlsx') { say('Making the Excel file...', 'info'); save(await makeXlsx(cols), base + '.xlsx'); say('Excel downloaded (' + rows().length + ' lines)', 'success'); }
      else {
        say('Making the PDF...', 'info'); await pdfReady();
        var p = makePdf(cols), name = base + '.pdf';
        if (kind === 'pdf') { save(p.blob, name); say('PDF downloaded · ' + ST.orient + ' · ' + p.pages + ' page' + (p.pages === 1 ? '' : 's') + ' · text ' + ST.fs, 'success'); }
        else await sendWhatsApp(p.blob, name, p.lines);
      }
    } catch (e) { say('Not done: ' + (e && e.message ? e.message : e), 'error'); }
    finally { ST.busy = false; bt.forEach(function (b) { b.disabled = false; }); }
  }
  async function sendWhatsApp(blob, name, n) {
    var text = 'SARV INDIA · Dispatch Report · ' + X.rangeText() + ' · ' + n + ' line' + (n === 1 ? '' : 's') + (X.who() ? ' · ' + X.who() : '');
    try {
      var file = new File([blob], name, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name, text: text }); say('Choose WhatsApp in the share list', 'info'); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    save(blob, name); say('PDF downloaded. WhatsApp opens: attach the file there.', 'info');
    setTimeout(function () { window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank'); }, 700);
  }

  var util = { css: css, say: say, save: save, pdfReady: pdfReady, lib: lib, LIBS: LIBS, esc: esc, pdfText: pdfText, isNative: isNative, pvPdfOk: pvPdfOk, fI: fI, f2: f2 };
  window.DrReport = { util: util, open: open, close: close, _makePdf: function (c) { X = c; buildExtra(); if (!ST.cols) loadPrefs(); return makePdf(chosen()); }, _build: function (c) { X = c; buildExtra(); if (!ST.cols) loadPrefs(); return build(chosen()); }, _state: ST, _matrix: function (c) { X = c; buildExtra(); if (!ST.cols) loadPrefs(); return rawMatrix(chosen()); } };
})();
