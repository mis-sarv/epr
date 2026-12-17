/* po-followup-report.js  (2026-12-04)
   ERP › Purchase › PR → PO Follow-up Report › "Download Report": the follow-up of every PO as a file, in the same
   popup and file layout as the gates' Reports (gate-reports.js) and the complaint Reports (complaint-reports.js):
   date range + quick ranges, PO Status filter (several at once), Purchaser, search, "only delayed / overdue",
   column chips (defaults below), PDF orientation compulsory, binding margin (1.25 inch default, 0.5-2.5) with the
   '+' punching mark, PDF text size 8-16, at most 20 rows a PDF page, CSV / Excel (SheetJS) / PDF (jsPDF + autotable)
   / WhatsApp. Keep the PDF layout in step with those two files.

   Data: what the report on screen has already read (store-core.js refreshPoFollowupReport → sarvPoFollowupGroups:
   one group per PR with its POs). Nothing is read again, except that the PRs whose POs are all Received / Closed
   (Short) are only there after "Fetch Received Data"; when such a status is ticked the popup offers to load them
   (ctx.loadReceived). One row per PR × PO; a PR with no PO = one row with status "PO Not Generated" (a Field Boy PR:
   "Field Boy PR (no PO)").

   Follow-up = purchase_orders.approvals.followups (append-only, mobile.html PO Follow-up): the LAST entry gives the
   latest remark, its revised delivery date, who and when.
     Latest Delivery Date  = the latest revised date, else the PO's own Delivery Date
     Delayed Days          = Latest Revised Delivery Date − Actual (PO) Delivery Date; with NO revised date:
                             today − Actual Delivery Date (negative = the delivery date is still ahead)
     Days PO → Latest      = Latest Delivery Date − PO Date
     Overdue Days (today)  = today − Latest Delivery Date, for a PO not yet Received / Closed / Rejected / Cancelled
   A new column = one entry in COLS (k, h, on = shown by default, v(row)). Opened by store-core.js sarvPoFuReportOpen_. */
(function () {
  'use strict';

  var LIBS = {
    pdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
    table: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js',
    xlsx: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
  };
  var MAX_ROWS = 20, FS_MIN = 8, FS_MAX = 16, FS_DEF = 10, BIND_DEF = 1.25, BIND_MIN = 0.5, BIND_MAX = 2.5, MM_IN = 25.4;
  var DONE = ['Received', 'Closed (Short)', 'Rejected', 'Cancelled'];
  // The report's own PO Status list (index.html p_poRepStatus), in its order; any other status found is added after.
  var STATUS = [
    { k: '__NOPO__', l: 'PO Not Generated' }, { k: '__FB__', l: 'Field Boy PR (no PO)' },
    { k: 'Generated', l: 'Generated' }, { k: 'GM/CEO Approved', l: 'GM/CEO Approved' }, { k: 'MD Approved', l: 'MD Approved' },
    { k: 'Vendor Verified', l: 'Vendor Verified' }, { k: 'Partially Received', l: 'Partially Received' },
    { k: 'Received', l: 'Received' }, { k: 'Closed (Short)', l: 'Closed (Short)' }, { k: 'Rejected', l: 'Rejected' }, { k: 'Cancelled', l: 'Cancelled' }
  ];
  var RECV_ONLY = ['Received', 'Closed (Short)'];   // statuses whose PRs are only loaded after Fetch Received Data

  var C = {};   // context from store-core.js
  var S = { rows: [], from: '', to: '', dateBy: 'po', st: {}, purch: '', q: '', onlyDelayed: false, onlyOverdue: false, cols: {}, fs: FS_DEF, orient: '', bind: BIND_DEF, busy: false, loading: false };

  /* ── small helpers ─────────────────────────────────────────────────── */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function z(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); }
  function today() { return ymd(new Date()); }
  function ds10(v) { var s = String(v == null ? '' : v).trim(); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : ''; }
  function dmy(s) { s = ds10(s); return s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : ''; }
  function fmtAt(v) { var t = Date.parse(v); if (!isFinite(t)) return String(v || ''); var d = new Date(t); return z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); }
  // whole days b − a of two 'yyyy-mm-dd' (local noon, so no daylight / UTC shift)
  function days(a, b) { a = ds10(a); b = ds10(b); if (!a || !b) return null; var x = new Date(a + 'T12:00:00'), y = new Date(b + 'T12:00:00'); return Math.round((y - x) / 86400000); }
  function monthStart(off) { var d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + (off || 0)); return ymd(d); }
  function monthEnd(off) { var d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + (off || 0) + 1); d.setDate(0); return ymd(d); }
  function daysAgo(n) { var d = new Date(); d.setDate(d.getDate() - n); return ymd(d); }
  function say(m, bad) { try { if (typeof window.showToast === 'function') return window.showToast(m, bad ? 'error' : 'success'); } catch (e) { } try { alert(m); } catch (e) { } }
  function who() { try { return (C.user && C.user()) || ''; } catch (e) { return ''; } }
  function shortNo(no) { var m = /(\d+)\s*$/.exec(String(no || '')); return m ? m[1] : String(no || ''); }

  /* ── the rows ──────────────────────────────────────────────────────── */
  function fuList(po) { var l = po && po.approvals && po.approvals.followups; return Array.isArray(l) ? l.filter(function (f) { return f && typeof f === 'object'; }) : []; }
  function buildRows(groups) {
    var out = [];
    (groups || []).forEach(function (g) {
      if (g.poBlocks && g.poBlocks.length) g.poBlocks.forEach(function (b) { out.push(rowOf(g, b.po, b.lines || [], b.inwards || [])); });
      else out.push(rowOf(g, null, [], g.looseInwards || []));
    });
    return out;
  }
  function rowOf(g, po, lines, inw) {
    var req = g.req || {}, fl = po ? fuList(po) : [], last = fl.length ? fl[fl.length - 1] : null;
    var actual = po ? ds10(po.delivery_date) : '', revised = last ? ds10(last.revisedDate) : '', latest = revised || actual;
    var st = po ? String(po.status || 'Generated') : (g.fb ? '__FB__' : '__NOPO__');
    var r = { g: g, req: req, po: po, lines: lines, inw: inw, fu: fl, last: last, st: st, actual: actual, revised: revised, latest: latest };
    // Delayed Days: the latest revised date − the PO's delivery date; never revised = today − the PO's delivery date
    r.delayed = actual ? (revised ? days(actual, revised) : days(actual, today())) : null;
    r.poToLatest = po && latest ? days(po.po_date, latest) : null;
    r.overdue = po && latest && DONE.indexOf(st) < 0 ? Math.max(0, days(latest, today())) : null;
    r.date = po ? ds10(po.po_date) : ds10(req.request_date || req.created_at);
    return r;
  }
  function stLabel(k) { var f = STATUS.filter(function (s) { return s.k === k; })[0]; return f ? f.l : k; }
  function statuses() {   // the base list + any other status found in the data
    var list = STATUS.slice(), seen = {};
    list.forEach(function (s) { seen[s.k] = 1; });
    S.rows.forEach(function (r) { if (!seen[r.st]) { seen[r.st] = 1; list.push({ k: r.st, l: r.st }); } });
    return list;
  }
  function itemsText(r) {
    if (r.po) return r.lines.map(function (l) { return String(l.item_name || '').trim() + (l.ordered_qty != null ? ' x ' + l.ordered_qty : ''); }).filter(Boolean).join('; ');
    return (r.g.prLines || []).map(function (l) { return l.name + (l.qty ? ' x ' + l.qty : ''); }).join('; ');
  }
  function signAt(s) { return s && typeof s === 'object' ? (s.atIso || s.signedAt || s.time || s.at || '') : ''; }
  var COLS = [
    { k: 'sr', h: 'Sr.', on: 1, v: function (r, i) { return i + 1; } },
    { k: 'purch', h: 'Purchaser Name', on: 1, v: function (r) { return r.req.purchaser_name || ''; } },
    { k: 'pr', h: 'PR No.', on: 1, v: function (r) { return r.req.req_no || ''; } },
    { k: 'poDate', h: 'PO Date', on: 1, v: function (r) { return r.po ? dmy(r.po.po_date) : ''; } },
    { k: 'po', h: 'PO No.', on: 1, v: function (r) { return r.po ? r.po.po_no || '' : ''; } },
    { k: 'vendor', h: 'Vendor', on: 1, v: function (r) { return r.po ? r.po.vendor_name || '' : ''; } },
    { k: 'status', h: 'PO Status', on: 1, v: function (r) { return stLabel(r.st); } },
    { k: 'actual', h: 'Actual Delivery Date', on: 1, v: function (r) { return dmy(r.actual); } },
    { k: 'fuRem', h: 'Latest Follow-up Remark', on: 1, v: function (r) { return r.last ? String(r.last.remarks || '').trim() : ''; } },
    { k: 'revised', h: 'Latest Revised Delivery Date', on: 1, v: function (r) { return dmy(r.revised); } },
    { k: 'delayed', h: 'Delayed Days', on: 1, v: function (r) { return r.delayed == null ? '' : r.delayed; } },
    { k: 'overdue', h: 'Overdue Days (today)', v: function (r) { return r.overdue == null ? '' : r.overdue; } },
    { k: 'poToLatest', h: 'Days PO Date to Latest Delivery', v: function (r) { return r.poToLatest == null ? '' : r.poToLatest; } },
    { k: 'latest', h: 'Latest Delivery Date', v: function (r) { return dmy(r.latest); } },
    { k: 'fuCount', h: 'No. of Follow-ups', v: function (r) { return r.po ? r.fu.length : ''; } },
    { k: 'fuBy', h: 'Latest Follow-up By', v: function (r) { return r.last ? String(r.last.by || '') : ''; } },
    { k: 'fuAt', h: 'Latest Follow-up On', v: function (r) { return r.last ? fmtAt(r.last.atIso || r.last.at) : ''; } },
    { k: 'items', h: 'Items (this PR)', v: itemsText },
    { k: 'amount', h: 'PO Amount (Rs)', v: function (r) { return r.po && r.po.grand_total != null ? Number(r.po.grand_total).toFixed(2) : ''; } },
    { k: 'sent', h: 'Sent to Vendor On', v: function (r) { return r.po && r.po.party_sent_at ? fmtAt(r.po.party_sent_at) : ''; } },
    { k: 'mdAt', h: 'MD Approved On', v: function (r) { var a = signAt(r.po && r.po.approvals && r.po.approvals.md); return a ? fmtAt(a) : ''; } },
    { k: 'inward', h: 'Inward Nos.', v: function (r) { return (r.inw || []).map(function (i) { return i.document_no; }).filter(Boolean).join(', '); } },
    { k: 'prDate', h: 'PR Date', v: function (r) { return dmy(r.req.request_date || r.req.created_at); } },
    { k: 'reqBy', h: 'Requested By', v: function (r) { return r.req.requested_by || ''; } },
    { k: 'dept', h: 'Department', v: function (r) { return r.req.department || ''; } },
    { k: 'prStatus', h: 'PR Status', v: function (r) { return r.req.status || ''; } },
    { k: 'unit', h: 'Unit', v: function (r) { var s = String((r.po && r.po.store) || r.req.store || '').toUpperCase(); return s === 'STORE 1' ? 'Unit-1' : s === 'STORE 2' ? 'Unit-2' : s; } }
  ];
  function chosenCols() { return COLS.filter(function (c) { return S.cols[c.k]; }); }

  function filtered() {
    var q = String(S.q || '').toLowerCase().split(/\s+/).filter(Boolean);
    return S.rows.filter(function (r) {
      if (!S.st[r.st]) return false;
      if (S.purch && String(r.req.purchaser_name || '').trim() !== S.purch) return false;
      var d = S.dateBy === 'pr' ? ds10(r.req.request_date || r.req.created_at) : r.date;
      if (S.from && (!d || d < S.from)) return false;
      if (S.to && (!d || d > S.to)) return false;
      if (S.onlyDelayed && !(r.delayed > 0)) return false;
      if (S.onlyOverdue && !(r.overdue > 0)) return false;
      if (q.length) {
        var hay = [r.req.req_no, r.req.purchaser_name, r.req.requested_by, r.po && r.po.po_no, r.po && r.po.vendor_name, stLabel(r.st), r.last && r.last.remarks, itemsText(r)].join(' ').toLowerCase();
        if (!q.every(function (w) { return hay.indexOf(w) >= 0; })) return false;
      }
      return true;
    }).sort(function (a, b) {
      return String(a.req.purchaser_name || '').localeCompare(String(b.req.purchaser_name || ''), undefined, { sensitivity: 'base' })
        || String(a.date || '').localeCompare(String(b.date || ''))
        || String(a.req.req_no || '').localeCompare(String(b.req.req_no || ''), undefined, { numeric: true })
        || String(a.po ? a.po.po_no : '').localeCompare(String(b.po ? b.po.po_no : ''), undefined, { numeric: true });
    });
  }
  function matrix(list, cols) { return list.map(function (r, i) { return cols.map(function (c) { var v = c.v(r, i); return v == null ? '' : v; }); }); }

  /* ── files (the gates' / complaints' code) ─────────────────────────── */
  function isNative() { try { return !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()); } catch (e) { return false; } }
  function save(blob, name) {
    // APK WebView can't save a blob/data download; a PDF goes to the native "Open with" via sarvSavePdf (2026-12-07).
    if (window.sarvSavePdf && /\.pdf$/i.test(String(name || ''))) { window.sarvSavePdf(blob, name).catch(function () {}); return; }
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
  function rangeText() { return S.from || S.to ? (S.from ? dmy(S.from) : 'start') + ' to ' + (S.to ? dmy(S.to) : 'today') : 'All dates'; }
  function filterLine() {
    var on = statuses().filter(function (s) { return S.st[s.k]; }), all = statuses().length;
    var p = ['PO Status: ' + (on.length === all ? 'All' : on.map(function (s) { return s.l; }).join(', '))];
    p.push((S.dateBy === 'pr' ? 'PR date ' : 'PO date ') + rangeText());
    if (S.purch) p.push('Purchaser: ' + S.purch);
    if (S.onlyDelayed) p.push('Delayed only');
    if (S.onlyOverdue) p.push('Overdue only');
    if (S.q) p.push('Search: ' + S.q);
    return p.join(' · ');
  }
  function baseName(ext) { return 'SARV_INDIA_PO_FOLLOWUP_REPORT_' + (S.from || 'ALL') + (S.to ? '_to_' + S.to : '') + '.' + ext; }
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (!/^[+-]?\d+(\.\d+)?$/.test(s) && (/^[=+@]/.test(s) || /^-[A-Za-z0-9(]/.test(s))) s = "'" + s;   // never read as a formula by Excel
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function makeCsv(cols, rows) { return '﻿' + [cols.map(function (c) { return csvCell(c.h); }).join(',')].concat(rows.map(function (r) { return r.map(csvCell).join(','); })).join('\r\n'); }
  var xlsFallback = false;
  function makeXlsx(cols, rows) {
    var head = cols.map(function (c) { return c.h; });
    return lib(LIBS.xlsx, function () { return !!window.XLSX; }).then(function () {
      var X = window.XLSX, ws = X.utils.aoa_to_sheet([head].concat(rows)), wb = X.utils.book_new();
      ws['!cols'] = head.map(function (h, i) { var m = h.length; rows.forEach(function (r) { m = Math.max(m, Math.min(60, String(r[i] || '').length)); }); return { wch: Math.max(8, m + 2) }; });
      X.utils.book_append_sheet(wb, ws, 'PO Follow-up');
      return new Blob([X.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    }).catch(function () {
      var h = '<html><head><meta charset="utf-8"></head><body><table border="1"><tr>' + head.map(function (x) { return '<th>' + esc(x) + '</th>'; }).join('') + '</tr>'
        + rows.map(function (r) { return '<tr>' + r.map(function (v) { return '<td>' + esc(v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></body></html>';
      xlsFallback = true;
      return new Blob(['﻿' + h], { type: 'application/vnd.ms-excel' });
    });
  }
  var hindiHits = 0;
  function pdfText(v) {
    var s = String(v == null ? '' : v).replace(/₹/g, 'Rs ');
    s = s.replace(/[ऀ-ॿ][ऀ-ॿ\s]*/g, function (m) { hindiHits++; return '[Hindi]' + (/\s$/.test(m) ? ' ' : ''); });
    return s.replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
  }
  // the gates' page layout (gate-reports.js makePdf): binding margin, punching mark, fitted widths, max 20 rows a page;
  // + the Delayed / Overdue cells in red when more than 0
  function makePdf(cols, rows, fs, orient, bindIn, title, sub) {
    var land = orient !== 'portrait', bind = Math.min(BIND_MAX, Math.max(BIND_MIN, bindIn || BIND_DEF)) * MM_IN;
    var J = window.jspdf.jsPDF, doc = new J({ orientation: land ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
    var PW = land ? 297 : 210, PH = land ? 210 : 297, ML = land ? 8 : bind, MR = 8, TOPM = land ? bind : 8, TOP = TOPM + 13, BOT = 12, W = PW - ML - MR, PX = 1.5, PY = 1.4, LH = 1.15, PT = 0.352778;
    var data = rows.map(function (r) { return r.map(pdfText); });
    var head = cols.map(function (c) { return pdfText(c.h); });
    var n = cols.length, i;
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
    var rowH = data.map(function (r) { return Math.max.apply(null, r.map(function (v, j) { return lines(v, cw[j], false); })) * lineH + 2 * PY; });
    var room = PH - TOP - BOT - headH - 3, pages = [], cur = [], used = 0;
    rowH.forEach(function (h, idx) {
      if (cur.length && (cur.length >= MAX_ROWS || used + h > room)) { pages.push(cur); cur = []; used = 0; }
      cur.push(idx); used += h;
    });
    if (cur.length) pages.push(cur);
    var colStyles = {}; for (i = 0; i < n; i++) colStyles[i] = { cellWidth: cw[i] };
    var red = {}; cols.forEach(function (c, j) { if (c.k === 'delayed' || c.k === 'overdue') red[j] = 1; });
    pages.forEach(function (idxs, p) {
      if (p) doc.addPage('a4', land ? 'landscape' : 'portrait');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(15, 23, 42); doc.text(pdfText(title), ML, TOPM + 5);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(100, 116, 139);
      doc.text(doc.splitTextToSize(pdfText(sub), W)[0] || '', ML, TOPM + 10.5);
      doc.autoTable({
        head: [head], body: idxs.map(function (ix) { return data[ix]; }), startY: TOP - 2, margin: { left: ML, right: MR, top: TOP - 2, bottom: BOT }, tableWidth: W,
        theme: 'grid', columnStyles: colStyles, rowPageBreak: 'avoid',
        styles: { font: 'helvetica', fontSize: fs, cellPadding: { top: PY, bottom: PY, left: PX, right: PX }, overflow: 'linebreak', valign: 'top', lineWidth: 0.1, lineColor: [170, 178, 189], textColor: [15, 23, 42], lineHeightFactor: LH },
        headStyles: (window.SarvReportStyle ? SarvReportStyle.head('pofu') : { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold', halign: 'left' }),
        alternateRowStyles: { fillColor: [247, 248, 250] },
        didParseCell: function (d) { if (d.section === 'body' && red[d.column.index] && Number(d.cell.raw) > 0) { d.cell.styles.textColor = [185, 28, 28]; d.cell.styles.fontStyle = 'bold'; } }
      });
    });
    var total = doc.getNumberOfPages(), stamp = fmtAt(new Date().toISOString());
    for (var pg = 1; pg <= total; pg++) {
      doc.setPage(pg); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 116, 139);
      doc.text(pdfText('Generated ' + stamp + (who() ? ' by ' + who() : '')), ML, PH - 6);
      doc.text('Page ' + pg + ' of ' + total, PW - MR, PH - 6, { align: 'right' });
      var px = land ? PW / 2 : bind / 2, py = land ? bind / 2 : PH / 2;   // the punching mark at the centre of the binding margin
      doc.setDrawColor(30, 41, 59); doc.setLineWidth(0.35);
      doc.line(px - 4, py, px + 4, py); doc.line(px, py - 4, px, py + 4);
    }
    return { blob: doc.output('blob'), pages: total };
  }

  /* ── the popup ─────────────────────────────────────────────────────── */
  function css() {
    if ($('pfrCss')) return;
    var st = document.createElement('style'); st.id = 'pfrCss';
    st.textContent = [
      '#pfrModal{position:fixed;inset:0;z-index:9500;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;}',
      '#pfrModal.pfr-hide{display:none;}',
      '@media(min-width:640px){#pfrModal{align-items:center;padding:16px;}}',
      '#pfrBox{background:#fff;width:100%;max-width:620px;max-height:94vh;overflow-y:auto;border-radius:22px 22px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 20px 50px rgba(0,0,0,.25);color:#0f172a;text-align:left;}',
      '@media(min-width:640px){#pfrBox{border-radius:22px;padding:20px;}}',
      '.pfr-hd{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding-bottom:12px;margin-bottom:12px;border-bottom:1px solid #f1f5f9;}',
      '.pfr-hd h2{margin:0;font-size:16px;font-weight:800;line-height:1.25;}',
      '.pfr-hd p{margin:3px 0 0;font-size:11.5px;font-weight:600;color:#64748b;}',
      '.pfr-x{width:32px;height:32px;border-radius:50%;border:none;background:#f1f5f9;color:#475569;font-size:16px;font-weight:700;cursor:pointer;flex:none;}',
      '.pfr-lbl{display:block;font-size:10.5px;font-weight:800;color:#94a3b8;text-transform:uppercase;letter-spacing:.04em;margin-bottom:5px;}',
      '.pfr-grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px;}',
      '.pfr-in{width:100%;box-sizing:border-box;padding:9px 11px;border:1px solid #e2e8f0;border-radius:11px;font-size:14px;background:#fff;color:#0f172a;}',
      '.pfr-sec{margin-top:13px;}',
      '.pfr-row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px;}',
      '.pfr-chips{display:flex;flex-wrap:wrap;gap:6px;}',
      '.pfr-chip{padding:6px 11px;border-radius:999px;border:1px solid #e2e8f0;background:#fff;color:#64748b;font-size:11.5px;font-weight:700;cursor:pointer;line-height:1.2;}',
      '.pfr-chip.on{background:#2563eb;border-color:#2563eb;color:#fff;}',
      '.pfr-chip.q{background:#f8fafc;}',
      '.pfr-link{border:none;background:none;color:#2563eb;font-size:11.5px;font-weight:800;cursor:pointer;padding:0 0 0 8px;}',
      '.pfr-box{background:#f8fafc;border:1px solid #f1f5f9;border-radius:15px;padding:10px 12px;}',
      '.pfr-box.bad{box-shadow:0 0 0 2px #f87171;}',
      '.pfr-seg{display:grid;grid-template-columns:1fr 1fr;gap:8px;}',
      '.pfr-seg button{padding:9px;border-radius:11px;border:1px solid #e2e8f0;background:#fff;color:#475569;font-size:12.5px;font-weight:800;cursor:pointer;}',
      '.pfr-seg button.on{background:#2563eb;border-color:#2563eb;color:#fff;}',
      '.pfr-count{margin:10px 0 0;font-size:12.5px;font-weight:800;color:#334155;}',
      '.pfr-warn{margin:8px 0 0;padding:8px 10px;border-radius:11px;background:#fffbeb;border:1px solid #fde68a;font-size:11.5px;font-weight:600;color:#92400e;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}',
      '.pfr-warn button{border:none;background:#d97706;color:#fff;font-weight:800;font-size:11.5px;border-radius:9px;padding:6px 10px;cursor:pointer;}',
      '.pfr-tick{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;color:#334155;margin-right:14px;cursor:pointer;}',
      '.pfr-fs{display:flex;align-items:center;gap:8px;}',
      '.pfr-fs button{width:32px;height:32px;border-radius:50%;border:1px solid #e2e8f0;background:#fff;font-size:16px;font-weight:800;color:#334155;cursor:pointer;}',
      '.pfr-fs button:disabled{opacity:.4;}',
      '.pfr-fs span{min-width:2rem;text-align:center;font-size:14px;font-weight:800;}',
      '.pfr-acts{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:16px;}',
      '.pfr-acts button{padding:12px 8px;border-radius:15px;border:none;color:#fff;font-size:13px;font-weight:800;cursor:pointer;}',
      '.pfr-acts button:disabled{opacity:.4;cursor:default;}',
      '.pfr-csv{background:#059669;}.pfr-xls{background:#15803d;}.pfr-pdf{background:#dc2626;}.pfr-wa{background:#25D366;}',
      '.pfr-note{font-size:10.5px;font-weight:600;color:#94a3b8;margin:10px 0 0;line-height:1.4;}',
      '.pfr-bind{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:9px;}',
      '.pfr-bind span{font-size:11.5px;font-weight:700;color:#475569;}',
      '.pfr-bind input{width:4.6rem;padding:6px;border:1px solid #e2e8f0;border-radius:9px;font-size:14px;text-align:center;}'
    ].join('\n');
    document.head.appendChild(st);
  }
  function ensureModal() {
    var m = $('pfrModal'); if (m) return m;
    css();
    m = document.createElement('div'); m.id = 'pfrModal'; m.className = 'pfr-hide'; m.setAttribute('data-no-caps', '1');
    m.innerHTML = '<div id="pfrBox" role="dialog" aria-modal="true" aria-label="PO Follow-up Report"></div>';
    document.body.appendChild(m);
    m.addEventListener('mousedown', function (e) { if (e.target === m) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !m.classList.contains('pfr-hide')) close(); });
    return m;
  }
  function close() { var m = $('pfrModal'); if (m) m.classList.add('pfr-hide'); }

  function load() { S.rows = buildRows(C.groups ? C.groups() : []); }
  function open(ctx) {
    C = ctx || {};
    if (!C.groups) return say('The report could not start: the page is not ready yet.', true);
    load();
    S.st = {}; statuses().forEach(function (s) { S.st[s.k] = true; });
    S.from = ''; S.to = ''; S.dateBy = 'po'; S.purch = ''; S.q = ''; S.onlyDelayed = false; S.onlyOverdue = false;
    S.fs = FS_DEF; S.orient = ''; S.bind = BIND_DEF; S.cols = {}; COLS.forEach(function (c) { S.cols[c.k] = !!c.on; });
    ensureModal().classList.remove('pfr-hide');
    paint();
  }
  function purchasers() { var m = {}; S.rows.forEach(function (r) { var n = String(r.req.purchaser_name || '').trim(); if (n) m[n] = 1; }); return Object.keys(m).sort(); }
  function paint() {
    var h = '<div class="pfr-hd"><div style="min-width:0"><h2>PO Follow-up Report</h2><p>PR → PO follow-up · one row per PO (a PR with no PO: one row) · from the report on screen</p></div>'
      + '<button type="button" class="pfr-x" id="pfrClose" aria-label="Close">×</button></div>'
      + '<div class="pfr-sec" style="margin-top:0"><div class="pfr-row"><span class="pfr-lbl" style="margin:0">Date by</span></div>'
      + '<div class="pfr-seg"><button type="button" data-pfr-by="po">PO Date (no PO: PR date)</button><button type="button" data-pfr-by="pr">PR Date</button></div></div>'
      + '<div class="pfr-sec"><div class="pfr-grid2">'
      + '<label><span class="pfr-lbl">From date</span><input type="date" id="pfrFrom" class="pfr-in"></label>'
      + '<label><span class="pfr-lbl">To date</span><input type="date" id="pfrTo" class="pfr-in"></label></div>'
      + '<div class="pfr-chips" style="margin-top:8px">'
      + [['all', 'All dates'], ['m0', 'This month'], ['m1', 'Last month'], ['m3', 'Last 3 months'], ['30', 'Last 30 days'], ['fy', 'This financial year']]
        .map(function (q) { return '<button type="button" class="pfr-chip q" data-pfr-q="' + q[0] + '">' + q[1] + '</button>'; }).join('') + '</div></div>'
      + '<div class="pfr-sec"><div class="pfr-row"><span class="pfr-lbl" style="margin:0">PO Status (tap to choose, several at once)</span>'
      + '<span><button type="button" class="pfr-link" id="pfrStAll">All</button><button type="button" class="pfr-link" id="pfrStOpen">Open only</button><button type="button" class="pfr-link" id="pfrStNone">None</button></span></div>'
      + '<div class="pfr-chips" id="pfrStatus"></div><div id="pfrRecv"></div></div>'
      + '<div class="pfr-sec pfr-grid2"><label><span class="pfr-lbl">Purchaser</span><select id="pfrPurch" class="pfr-in"></select></label>'
      + '<label><span class="pfr-lbl">Search</span><input type="text" id="pfrQ" class="pfr-in" placeholder="PR, PO, vendor, item, remark" autocomplete="off"></label></div>'
      + '<div class="pfr-sec"><label class="pfr-tick"><input type="checkbox" id="pfrDelayed"> Only delayed (Delayed Days &gt; 0)</label>'
      + '<label class="pfr-tick"><input type="checkbox" id="pfrOverdue"> Only overdue today</label></div>'
      + '<p class="pfr-count" id="pfrCount"></p>'
      + '<div class="pfr-sec"><div class="pfr-row"><span class="pfr-lbl" style="margin:0">Columns (tap to add / remove)</span><button type="button" class="pfr-link" id="pfrColDef">Reset</button></div>'
      + '<div class="pfr-chips" id="pfrCols"></div></div>'
      + '<div class="pfr-sec pfr-box" id="pfrOrientBox"><div class="pfr-row"><span class="pfr-lbl" style="margin:0">PDF orientation <span style="color:#ef4444">*</span></span><span style="font-size:10.5px;font-weight:600;color:#94a3b8">choose one for PDF / WhatsApp</span></div>'
      + '<div class="pfr-seg"><button type="button" data-pfr-or="landscape">Landscape</button><button type="button" data-pfr-or="portrait">Portrait</button></div>'
      + '<div class="pfr-bind" id="pfrBindRow" style="display:none"><span id="pfrBindLbl"></span><span><input type="number" id="pfrBind" min="' + BIND_MIN + '" max="' + BIND_MAX + '" step="0.05" inputmode="decimal"> inch</span></div></div>'
      + '<div class="pfr-sec pfr-box pfr-row" style="margin-bottom:0"><span class="pfr-lbl" style="margin:0">PDF text size</span>'
      + '<div class="pfr-fs"><button type="button" id="pfrFsMinus" aria-label="Smaller">−</button><span id="pfrFsVal"></span><button type="button" id="pfrFsPlus" aria-label="Larger">+</button></div></div>'
      + '<div class="pfr-acts">'
      + '<button type="button" class="pfr-csv" data-pfr-do="csv">Download CSV</button>'
      + '<button type="button" class="pfr-xls" data-pfr-do="xlsx">Download Excel</button>'
      + '<button type="button" class="pfr-pdf" data-pfr-do="pdf">Download PDF</button>'
      + '<button type="button" class="pfr-wa" data-pfr-do="wa">Send WhatsApp</button></div>'
      + '<p class="pfr-note">Delayed Days = Latest Revised Delivery Date (PO Follow-up) − Actual Delivery Date; with no revised date: today − Actual Delivery Date (a minus figure = the delivery date is still ahead). '
      + 'PDF: A4, fitted to the page width, at most ' + MAX_ROWS + ' rows a page; long text wraps. A "+" punching mark is printed at the centre of the binding margin on every page. Hindi text prints as [Hindi] in the PDF; CSV and Excel keep it.</p>';
    $('pfrBox').innerHTML = h;
    wire();
    try {   // table header colours of the PDF: white / black unless the Admin chose others (report-style.js); the colour box is for the Admin only
      if (window.SarvReportStyle && typeof SUPABASE_URL !== 'undefined') {
        SarvReportStyle.load(SUPABASE_URL, SUPABASE_ANON_KEY);
        var acts = $('pfrBox').querySelector('.pfr-acts');
        if (acts && typeof isAdmin === 'function' && isAdmin()) acts.parentNode.insertBefore(SarvReportStyle.widget('pofu', { url: SUPABASE_URL, key: SUPABASE_ANON_KEY }), acts);
      }
    } catch (e) { }
  }
  function wire() {
    var B = $('pfrBox');
    $('pfrClose').addEventListener('click', close);
    var f = $('pfrFrom'), t = $('pfrTo');
    f.value = S.from; t.value = S.to;
    function dates() {
      var a = f.value || '', b = t.value || '';
      if (a && b && b < a) { var x = a; a = b; b = x; }
      S.from = a; S.to = b; f.value = a; t.value = b; count();
    }
    ['change', 'blur'].forEach(function (ev) { f.addEventListener(ev, dates); t.addEventListener(ev, dates); });
    [].forEach.call(B.querySelectorAll('[data-pfr-q]'), function (b) {
      b.addEventListener('click', function () {
        var q = b.getAttribute('data-pfr-q'), a = '', e = today();
        if (q === 'all') e = '';
        else if (q === 'm0') a = monthStart(0); else if (q === 'm1') { a = monthStart(-1); e = monthEnd(-1); }
        else if (q === 'm3') a = monthStart(-2); else if (q === '30') a = daysAgo(29);
        else if (q === 'fy') { var d = new Date(), y = d.getMonth() < 3 ? d.getFullYear() - 1 : d.getFullYear(); a = y + '-04-01'; }
        f.value = a; t.value = e; dates();
      });
    });
    [].forEach.call(B.querySelectorAll('[data-pfr-by]'), function (b) { b.addEventListener('click', function () { S.dateBy = b.getAttribute('data-pfr-by'); paintBy(); count(); }); });
    $('pfrStAll').addEventListener('click', function () { statuses().forEach(function (s) { S.st[s.k] = true; }); paintStatus(); count(); });
    $('pfrStNone').addEventListener('click', function () { statuses().forEach(function (s) { S.st[s.k] = false; }); paintStatus(); count(); });
    $('pfrStOpen').addEventListener('click', function () { statuses().forEach(function (s) { S.st[s.k] = DONE.indexOf(s.k) < 0; }); paintStatus(); count(); });
    var ps = $('pfrPurch');
    ps.innerHTML = '<option value="">All purchasers</option>' + purchasers().map(function (n) { return '<option value="' + esc(n) + '">' + esc(n) + '</option>'; }).join('');
    ps.value = S.purch; ps.addEventListener('change', function () { S.purch = ps.value; count(); });
    var qi = $('pfrQ'); qi.value = S.q; qi.addEventListener('input', function () { S.q = qi.value.trim(); count(); });
    var dl = $('pfrDelayed'), od = $('pfrOverdue');
    dl.checked = S.onlyDelayed; od.checked = S.onlyOverdue;
    dl.addEventListener('change', function () { S.onlyDelayed = dl.checked; count(); });
    od.addEventListener('change', function () { S.onlyOverdue = od.checked; count(); });
    $('pfrColDef').addEventListener('click', function () { COLS.forEach(function (c) { S.cols[c.k] = !!c.on; }); paintCols(); count(); });
    $('pfrFsMinus').addEventListener('click', function () { S.fs = Math.max(FS_MIN, S.fs - 1); paintFs(); });
    $('pfrFsPlus').addEventListener('click', function () { S.fs = Math.min(FS_MAX, S.fs + 1); paintFs(); });
    [].forEach.call(B.querySelectorAll('[data-pfr-or]'), function (b) { b.addEventListener('click', function () { S.orient = b.getAttribute('data-pfr-or'); S.bind = BIND_DEF; paintOrient(); }); });
    var bi = $('pfrBind');
    bi.addEventListener('input', function () { var v = parseFloat(bi.value); if (isFinite(v)) S.bind = Math.min(BIND_MAX, Math.max(BIND_MIN, v)); });
    bi.addEventListener('change', function () { bi.value = S.bind; });
    [].forEach.call(B.querySelectorAll('[data-pfr-do]'), function (b) { b.addEventListener('click', function () { run(b.getAttribute('data-pfr-do')); }); });
    paintBy(); paintStatus(); paintCols(); paintFs(); paintOrient(); count();
  }
  function paintBy() { [].forEach.call(document.querySelectorAll('#pfrBox [data-pfr-by]'), function (b) { b.className = b.getAttribute('data-pfr-by') === S.dateBy ? 'on' : ''; }); }
  function paintStatus() {
    var host = $('pfrStatus'); if (!host) return;
    var n = {}; S.rows.forEach(function (r) { n[r.st] = (n[r.st] || 0) + 1; });
    host.innerHTML = statuses().map(function (s) {
      var on = !!S.st[s.k];
      return '<button type="button" class="pfr-chip' + (on ? ' on' : '') + '" data-pfr-st="' + esc(s.k) + '" aria-pressed="' + on + '">' + (on ? '✓ ' : '') + esc(s.l) + ' <span style="opacity:.7">' + (n[s.k] || 0) + '</span></button>';
    }).join('');
    [].forEach.call(host.querySelectorAll('[data-pfr-st]'), function (b) {
      b.addEventListener('click', function () { var k = b.getAttribute('data-pfr-st'); S.st[k] = !S.st[k]; paintStatus(); count(); });
    });
    paintRecv();
  }
  // Received / Closed (Short) PRs are on screen only after Fetch Received Data: offer it while such a status is ticked
  function paintRecv() {
    var box = $('pfrRecv'); if (!box) return;
    var want = RECV_ONLY.some(function (k) { return S.st[k]; }), full = C.full ? !!C.full() : true;
    if (!want || full) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="pfr-warn"><span>PRs whose POs are all Received / Closed (Short) are not loaded yet, so those rows are missing.</span>'
      + '<button type="button" id="pfrLoadRecv">' + (S.loading ? 'Loading…' : 'Load them too') + '</button></div>';
    $('pfrLoadRecv').addEventListener('click', async function () {
      if (S.loading || !C.loadReceived) return;
      S.loading = true; paintRecv(); count();
      try { await C.loadReceived(); load(); statuses().forEach(function (s) { if (S.st[s.k] === undefined) S.st[s.k] = true; }); }
      catch (e) { say('Could not load the received PRs: ' + (e && e.message ? e.message : e), true); }
      S.loading = false; paintStatus(); count();
    });
  }
  function paintCols() {
    var host = $('pfrCols'); if (!host) return;
    host.innerHTML = COLS.map(function (c) {
      var on = !!S.cols[c.k];
      return '<button type="button" class="pfr-chip' + (on ? ' on' : '') + '" data-pfr-col="' + c.k + '" aria-pressed="' + on + '">' + (on ? '✓ ' : '') + esc(c.h) + '</button>';
    }).join('');
    [].forEach.call(host.querySelectorAll('[data-pfr-col]'), function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-pfr-col');
        if (S.cols[k] && chosenCols().length <= 1) return say('At least one column must stay selected', true);
        S.cols[k] = !S.cols[k]; paintCols(); count();
      });
    });
  }
  function paintFs() { var v = $('pfrFsVal'); if (v) v.textContent = S.fs; $('pfrFsMinus').disabled = S.fs <= FS_MIN; $('pfrFsPlus').disabled = S.fs >= FS_MAX; }
  function paintOrient() {
    [].forEach.call(document.querySelectorAll('#pfrBox [data-pfr-or]'), function (b) { b.className = b.getAttribute('data-pfr-or') === S.orient ? 'on' : ''; });
    var row = $('pfrBindRow'), lbl = $('pfrBindLbl'), inp = $('pfrBind');
    row.style.display = S.orient ? '' : 'none';
    if (S.orient) { lbl.textContent = S.orient === 'landscape' ? 'Top margin (punching side)' : 'Left margin (punching side)'; inp.value = S.bind; }
    $('pfrOrientBox').classList.remove('bad');
  }
  function count() {
    var c = $('pfrCount'); if (!c) return;
    var list = S.loading ? [] : filtered(), n = list.length, k = chosenCols().length;
    var dl = list.filter(function (r) { return r.delayed > 0; }).length, od = list.filter(function (r) { return r.overdue > 0; }).length;
    c.textContent = S.loading ? 'Loading the received PRs…' : n + ' row' + (n === 1 ? '' : 's') + ' · ' + dl + ' delayed · ' + od + ' overdue today · ' + rangeText() + ' · ' + k + ' column' + (k === 1 ? '' : 's');
    [].forEach.call(document.querySelectorAll('#pfrBox [data-pfr-do]'), function (b) { b.disabled = S.loading || S.busy || !n; });
  }

  async function run(kind) {
    if (S.busy || S.loading) return;
    var cols = chosenCols(), list = filtered();
    if (!cols.length) return say('Choose at least one column', true);
    if (!list.length) return say('No rows for these filters', true);
    if ((kind === 'pdf' || kind === 'wa') && S.orient !== 'landscape' && S.orient !== 'portrait') {
      var ob = $('pfrOrientBox'); if (ob) { ob.classList.add('bad'); if (ob.scrollIntoView) ob.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      return say('Choose Landscape or Portrait first', true);
    }
    S.busy = true; count();
    try {
      var rows = matrix(list, cols);
      if (kind === 'csv') { save(new Blob([makeCsv(cols, rows)], { type: 'text/csv;charset=utf-8' }), baseName('csv')); say('CSV downloaded (' + rows.length + ' rows)'); }
      else if (kind === 'xlsx') {
        xlsFallback = false;
        var xb = await makeXlsx(cols, rows);
        save(xb, baseName(xlsFallback ? 'xls' : 'xlsx'));
        say(xlsFallback ? 'Excel sheet downloaded (offline format .xls, Excel may ask to confirm)' : 'Excel downloaded (' + rows.length + ' rows)');
      } else {
        await pdfReady();
        hindiHits = 0;
        var sub = filterLine() + ' · ' + rows.length + ' row' + (rows.length === 1 ? '' : 's');
        var p = makePdf(cols, rows, S.fs, S.orient, S.bind, 'SARV INDIA · PO Follow-up Report', sub), name = baseName('pdf');
        var hn = hindiHits ? ' · ' + hindiHits + ' Hindi text(s) printed as [Hindi], see CSV / Excel' : '';
        if (kind === 'pdf') { save(p.blob, name); say('PDF downloaded · ' + S.orient + ' · ' + p.pages + ' page' + (p.pages === 1 ? '' : 's') + hn); }
        else await sendWhatsApp(p.blob, name, rows.length);
      }
    } catch (e) {
      say('Not done: ' + (e && e.message ? e.message : e), true);
    } finally { S.busy = false; count(); }
  }
  async function sendWhatsApp(blob, name, n) {
    var text = 'SARV INDIA · PO Follow-up Report · ' + rangeText() + ' · ' + n + ' row' + (n === 1 ? '' : 's') + (who() ? ' · ' + who() : '');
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

  window.PoFuReport = {
    open: open, close: close,
    // for tests
    _state: S, _buildRows: buildRows, _filtered: filtered, _matrix: matrix, _cols: COLS, _makePdf: makePdf, _days: days, _setCtx: function (c) { C = c; }
  };
})();
