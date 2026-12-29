/* ============================================================================
   DISPATCH REPORT · BOSS REPORT   window.BossReport   (2026-12-29)
   A short PDF for the boss, from the page's own filtered dispatch lines (the page's dates and filters, printed on every page):
     page 1  the Dispatch Report data cards (Total Qty, Net Amount, Weight, Target Achieved, Pieces, Slips, Products, Avg Rate / kg, Unpriced Lines)
             + the item type-wise summary
     page 2  QUALITY x ITEM TYPE: one row per quality, Qty and Net Amt under every item type, Grand Total column and row
     page 3+ PARTY WISE: for every party, rows = item type, columns = the qualities that party took (Qty / Net Amt), "<party> Total" row
   last page QUALITY x PARTY: one row per quality, Qty and Net Amt under every party, Grand Total column and row
   A table wider than the page is cut into several tables of the same rows (the Grand Total column is on the last one).
   Needs dispatch-report-pdf.js first (its preview / file helpers and styles). The page calls BossReport.open(ctx):
     ctx = { state(): the page's S, dmy, totals(rows), rangeText(), filters(): [text], fileBase(), cards(): [{l, v, s}], catSort(a, b), who() }
   Preview: orientation, text size, which pages, then PDF / WhatsApp / Excel. Nothing is saved on the server.
   ============================================================================ */
(function () {
  'use strict';
  var X = null, U = null;
  var ST = { orient: 'landscape', fs: 8, p1: true, p2: true, p3: true, p4: true, busy: false };
  var PV = { url: '', timer: 0, seq: 0 };
  var FS_MIN = 6, FS_MAX = 12, KEY = 'dr_boss_v1', GTK = '\u0000GT';
  var HEAD_FILL = [128, 147, 176], TOT_FILL = [226, 232, 240], GT_FILL = [254, 243, 199];

  function $(id) { return document.getElementById(id); }
  function rows() { return X.state().filtered || []; }
  function loadPrefs() { try { var p = JSON.parse(localStorage.getItem(KEY) || 'null'); if (p) { if (p.orient === 'portrait') ST.orient = 'portrait'; if (+p.fs >= FS_MIN && +p.fs <= FS_MAX) ST.fs = Math.round(+p.fs); ['p1', 'p2', 'p3', 'p4'].forEach(function (k) { if (p[k] === false) ST[k] = false; }); } } catch (e) { } }
  function savePrefs() { try { localStorage.setItem(KEY, JSON.stringify({ orient: ST.orient, fs: ST.fs, p1: ST.p1, p2: ST.p2, p3: ST.p3, p4: ST.p4 })); } catch (e) { } }
  var natCmp = function (a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }); };

  /* ── the numbers ───────────────────────────────────────────────────── */
  function mk() { return { q: 0, a: 0, n: 0, p: false, pcs: 0, w: 0 }; }
  function add(c, r) { c.q += r.qty; c.n++; c.pcs += r.pcs; c.w += r.weight; if (r.amount != null) { c.a += r.amount; c.p = true; } }
  function piv(list, rk, ck, rsort, csort) {
    var m = Object.create(null), rt = Object.create(null), ct = Object.create(null), gt = mk();
    list.forEach(function (r) {
      var a = rk(r), b = ck(r);
      (m[a] = m[a] || Object.create(null)); (m[a][b] = m[a][b] || mk()); add(m[a][b], r);
      rt[a] = rt[a] || mk(); add(rt[a], r); ct[b] = ct[b] || mk(); add(ct[b], r); add(gt, r);
    });
    return { rows: Object.keys(m).sort(rsort), cols: Object.keys(ct).sort(csort), m: m, rt: rt, ct: ct, gt: gt };
  }
  var fq = function (c) { return c && c.n ? U.fI(c.q) : ''; };
  var fa = function (c) { return c && c.n ? (c.p ? U.f2(c.a) : '-') : ''; };
  var qualOf = function (r) { return String(r.item || '-').trim() || '-'; };
  var typeOf = function (r) { return String(r.category || 'OTHER').trim() || 'OTHER'; };
  var partyOf = function (r) { return String(r.party || 'UNKNOWN').trim() || 'UNKNOWN'; };

  /* ── the PDF ───────────────────────────────────────────────────────── */
  function geom() {
    var land = ST.orient !== 'portrait';
    return { land: land, PW: land ? 297 : 210, PH: land ? 210 : 297, ML: 8, MR: 8, TOP: 22, BOT: 12 };
  }
  /* one pivot as one or more tables: rows = o.rowKeys, entries = o.cols (+ the Grand Total column on the last table) */
  function pairTable(doc, o) {
    var g = o.g, fs = ST.fs, k = Math.max(0.75, fs / 8), qtyW = 9.5 * k, amtW = 21 * k, pairW = qtyW + amtW, W = g.PW - g.ML - g.MR;
    var per = Math.max(2, Math.floor((W - o.leadW) / pairW));
    var ent = o.cols.concat([GTK]), chunks = [];
    for (var i = 0; i < ent.length; i += per) chunks.push(ent.slice(i, i + per));
    if (chunks.length > 1 && chunks[chunks.length - 1].length === 1) { var mv = chunks[chunks.length - 2].pop(); chunks[chunks.length - 1].unshift(mv); }
    var y = o.y;
    chunks.forEach(function (ch, ci) {
      var head1 = [{ content: o.lead, rowSpan: 2, styles: { halign: 'left', valign: 'middle' } }], head2 = [];
      ch.forEach(function (e) { head1.push({ content: e === GTK ? 'Grand Total' : U.pdfText(e), colSpan: 2, styles: { halign: 'center' } }); head2.push('Qty', 'Net Amt'); });
      var body = o.rowKeys.map(function (rk) {
        var r = [U.pdfText(o.rowLabel(rk))];
        ch.forEach(function (e) { var c = e === GTK ? o.rowTot(rk) : o.cell(rk, e); r.push({ content: fq(c), styles: { halign: 'right' } }, { content: fa(c), styles: { halign: 'right' } }); });
        return r;
      });
      var tr = [{ content: U.pdfText(o.totalLabel), styles: { fontStyle: 'bold', fillColor: TOT_FILL } }];
      ch.forEach(function (e) { var c = e === GTK ? o.gt : o.colTot(e), st = { halign: 'right', fontStyle: 'bold', fillColor: e === GTK ? GT_FILL : TOT_FILL }; tr.push({ content: fq(c), styles: st }, { content: fa(c), styles: st }); });
      body.push(tr);
      var cs = {}; cs[0] = { cellWidth: o.leadW, halign: 'left' };
      for (var j = 0; j < ch.length; j++) { cs[1 + 2 * j] = { cellWidth: qtyW, halign: 'right' }; cs[2 + 2 * j] = { cellWidth: amtW, halign: 'right' }; }
      doc.autoTable({
        head: [head1, head2], body: body, startY: y, margin: { left: g.ML, right: g.MR, top: g.TOP, bottom: g.BOT }, tableWidth: o.leadW + ch.length * pairW,
        theme: 'grid', columnStyles: cs, rowPageBreak: 'avoid', showHead: 'everyPage',
        styles: { font: 'helvetica', fontSize: fs, cellPadding: { top: 1, bottom: 1, left: 1.4, right: 1.4 }, overflow: 'linebreak', valign: 'middle', lineWidth: 0.1, lineColor: [170, 178, 189], textColor: [15, 23, 42] },
        headStyles: { fillColor: HEAD_FILL, textColor: 255, fontStyle: 'bold', halign: 'center', valign: 'middle', lineWidth: 0.1, lineColor: [100, 116, 139] },
        alternateRowStyles: { fillColor: [247, 248, 250] }
      });
      y = doc.lastAutoTable.finalY + 5;
      if (ci < chunks.length - 1 && y > g.PH - g.BOT - 30) { doc.addPage('a4', g.land ? 'landscape' : 'portrait'); y = g.TOP; }
    });
    return y;
  }
  function heading(doc, g, txt, y, sub) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(15, 23, 42); doc.text(U.pdfText(txt), g.ML, y);
    if (sub) { doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 116, 139); doc.text(U.pdfText(sub), g.ML, y + 4.5); }
  }
  function page1(doc, g) {
    var W = g.PW - g.ML - g.MR, cards = X.cards(), cols = g.land ? 3 : 2, gap = 4, cw = (W - gap * (cols - 1)) / cols, ch = 23, y = g.TOP - 1;
    heading(doc, g, 'Dispatch Report', y);
    y += 7;
    cards.forEach(function (c, i) {
      var cx = g.ML + (i % cols) * (cw + gap), cy = y + Math.floor(i / cols) * (ch + gap);
      doc.setFillColor(248, 250, 252); doc.setDrawColor(203, 213, 225); doc.setLineWidth(0.3); doc.roundedRect(cx, cy, cw, ch, 2, 2, 'FD');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(100, 116, 139); doc.text(U.pdfText(c.l).toUpperCase(), cx + 4, cy + 6);
      doc.setFontSize(15); doc.setTextColor(15, 23, 42); doc.text(U.pdfText(c.v), cx + 4, cy + 14.5, { maxWidth: cw - 8 });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(100, 116, 139); doc.text(doc.splitTextToSize(U.pdfText(c.s || ''), cw - 8).slice(0, 1), cx + 4, cy + 20);
    });
    y += Math.ceil(cards.length / cols) * (ch + gap) + 3;
    // item type-wise summary
    var by = Object.create(null); rows().forEach(function (r) { var t = typeOf(r); by[t] = by[t] || mk(); add(by[t], r); });
    var keys = Object.keys(by).sort(X.catSort), tot = mk(); rows().forEach(function (r) { add(tot, r); });
    heading(doc, g, 'Item type wise', y, 'Qty, pieces, weight and Net Amount of every item type in the report');
    var amt = function (c) { return c.p ? U.f2(c.a) : '-'; };
    var body = keys.map(function (k) { var c = by[k]; return [U.pdfText(k), U.fI(c.q), U.fI(c.pcs), U.f2(c.w), amt(c), tot.a ? (c.a / tot.a * 100).toFixed(1) + '%' : '']; });
    var tr = ['TOTAL', U.fI(tot.q), U.fI(tot.pcs), U.f2(tot.w), amt(tot), tot.a ? '100%' : ''].map(function (v, i) { return { content: v, styles: { fontStyle: 'bold', fillColor: GT_FILL, halign: i ? 'right' : 'left' } }; });
    body.push(tr);
    var cs = { 0: { cellWidth: 40 } }; for (var i = 1; i < 6; i++) cs[i] = { halign: 'right' };
    doc.autoTable({
      head: [['Item Type', 'Qty', 'Pieces', 'Weight (kg)', 'Net Amt', 'Share of Net Amt']], body: body, startY: y + 8, margin: { left: g.ML, right: g.MR, top: g.TOP, bottom: g.BOT },
      theme: 'grid', columnStyles: cs, rowPageBreak: 'avoid',
      styles: { font: 'helvetica', fontSize: ST.fs, cellPadding: { top: 1, bottom: 1, left: 1.4, right: 1.4 }, lineWidth: 0.1, lineColor: [170, 178, 189], textColor: [15, 23, 42] },
      headStyles: { fillColor: HEAD_FILL, textColor: 255, fontStyle: 'bold', halign: 'center' }, alternateRowStyles: { fillColor: [247, 248, 250] }
    });
  }
  function page2(doc, g) {
    var p = piv(rows(), qualOf, typeOf, natCmp, X.catSort);
    heading(doc, g, 'Quality x Item Type wise', g.TOP - 2, 'Qty and Net Amt of every quality under each item type');
    pairTable(doc, {
      g: g, y: g.TOP + 7, lead: 'Quality', leadW: g.land ? 52 : 44, rowKeys: p.rows, rowLabel: function (k) { return k; }, cols: p.cols,
      cell: function (rk, ck) { return p.m[rk][ck]; }, rowTot: function (rk) { return p.rt[rk]; }, colTot: function (ck) { return p.ct[ck]; }, gt: p.gt, totalLabel: 'Grand Total'
    });
  }
  function page3(doc, g) {
    var by = Object.create(null); rows().forEach(function (r) { var k = partyOf(r); (by[k] = by[k] || []).push(r); });
    var parties = Object.keys(by).sort(natCmp), y = g.TOP - 2;
    heading(doc, g, 'Party wise', y, 'For every party: item type x quality, Qty and Net Amt');
    y += 9;
    var lineH = ST.fs * 1.15 * 0.352778 + 2, headH = 2 * (lineH * 2) + 2;
    parties.forEach(function (pn, i) {
      var p = piv(by[pn], typeOf, qualOf, X.catSort, natCmp);
      var est = 8 + headH + (p.rows.length + 1) * lineH + 6;
      if (y + est > g.PH - g.BOT) { doc.addPage('a4', g.land ? 'landscape' : 'portrait'); y = g.TOP - 2; }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(30, 41, 59); doc.text(U.pdfText(pn) + '  ·  ' + by[pn].length + ' line' + (by[pn].length === 1 ? '' : 's'), g.ML, y + 4);
      y = pairTable(doc, {
        g: g, y: y + 6, lead: 'Item Type', leadW: g.land ? 34 : 30, rowKeys: p.rows, rowLabel: function (k) { return k; }, cols: p.cols,
        cell: function (rk, ck) { return p.m[rk][ck]; }, rowTot: function (rk) { return p.rt[rk]; }, colTot: function (ck) { return p.ct[ck]; }, gt: p.gt, totalLabel: pn + ' Total'
      }) + 2;
    });
  }
  function page4(doc, g) {
    var p = piv(rows(), qualOf, partyOf, natCmp, natCmp);
    heading(doc, g, 'Quality x Party wise', g.TOP - 2, 'Qty and Net Amt of every quality under each party');
    pairTable(doc, {
      g: g, y: g.TOP + 7, lead: 'Quality', leadW: g.land ? 52 : 44, rowKeys: p.rows, rowLabel: function (k) { return k; }, cols: p.cols,
      cell: function (rk, ck) { return p.m[rk][ck]; }, rowTot: function (rk) { return p.rt[rk]; }, colTot: function (ck) { return p.ct[ck]; }, gt: p.gt, totalLabel: 'Grand Total'
    });
  }
  function makePdf() {
    var g = geom(), J = window.jspdf.jsPDF, doc = new J({ orientation: g.land ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' }), first = true;
    var section = function (fn) { if (!first) doc.addPage('a4', g.land ? 'landscape' : 'portrait'); first = false; fn(doc, g); };
    if (ST.p1) section(page1);
    if (ST.p2) section(page2);
    if (ST.p3) section(page3);
    if (ST.p4) section(page4);
    if (first) { doc.setFontSize(12); doc.text('Choose at least one page.', g.ML, g.TOP); }
    var total = doc.getNumberOfPages(), fl = X.filters(), sub = X.rangeText() + ' · ' + rows().length + ' line' + (rows().length === 1 ? '' : 's') + (fl.length ? ' · Filters: ' + fl.join(', ') : ' · No other filter'), stamp = new Date().toLocaleString('en-IN');
    for (var pg = 1; pg <= total; pg++) {
      doc.setPage(pg);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(15, 23, 42); doc.text('SARV INDIA HOME FURNISHING · Boss Report', g.ML, 8);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(71, 85, 105); doc.text(doc.splitTextToSize(U.pdfText(sub), g.PW - g.ML - g.MR).slice(0, 2), g.ML, 12.5);
      doc.setFontSize(8); doc.setTextColor(100, 116, 139);
      doc.text(U.pdfText('Generated ' + stamp + (X.who() ? ' by ' + X.who() : '')), g.ML, g.PH - 6);
      doc.text('Page ' + pg + ' of ' + total, g.PW - g.MR, g.PH - 6, { align: 'right' });
    }
    return { blob: new Blob([doc.output('arraybuffer')], { type: 'application/pdf' }), pages: total };
  }

  /* ── Excel: Summary, Quality x Item Type, Party Wise ───────────────── */
  function numOrBlank(c, f) { return c && c.n ? (f === 'a' ? (c.p ? Math.round(c.a * 100) / 100 : '-') : c.q) : ''; }
  function pivAoa(p, lead, totalLabel, label) {
    var h1 = [lead], h2 = [''];
    p.cols.forEach(function (c) { h1.push(c, ''); h2.push('Qty', 'Net Amt'); }); h1.push('Grand Total', ''); h2.push('Qty', 'Net Amt');
    var out = [h1, h2];
    p.rows.forEach(function (rk) {
      var r = [label ? label(rk) : rk]; p.cols.forEach(function (ck) { var c = p.m[rk][ck]; r.push(numOrBlank(c, 'q'), numOrBlank(c, 'a')); });
      r.push(numOrBlank(p.rt[rk], 'q'), numOrBlank(p.rt[rk], 'a')); out.push(r);
    });
    var t = [totalLabel]; p.cols.forEach(function (ck) { t.push(numOrBlank(p.ct[ck], 'q'), numOrBlank(p.ct[ck], 'a')); }); t.push(numOrBlank(p.gt, 'q'), numOrBlank(p.gt, 'a')); out.push(t);
    return out;
  }
  function makeXlsx() {
    return U.lib(U.LIBS.xlsx, function () { return !!window.XLSX; }).then(function () {
      var wb = XLSX.utils.book_new(), fl = X.filters();
      var info = [['SARV INDIA HOME FURNISHING · Boss Report'], [X.rangeText() + (fl.length ? ' · Filters: ' + fl.join(', ') : '')], []];
      var cards = X.cards().map(function (c) { return [c.l, c.v, c.s || '']; });
      var by = Object.create(null); rows().forEach(function (r) { var t = typeOf(r); by[t] = by[t] || mk(); add(by[t], r); });
      var sum = info.concat([['Figure', 'Value', 'Note']], cards, [[], ['Item Type', 'Qty', 'Pieces', 'Weight (kg)', 'Net Amt']]);
      Object.keys(by).sort(X.catSort).forEach(function (k) { var c = by[k]; sum.push([k, c.q, c.pcs, Math.round(c.w * 100) / 100, c.p ? Math.round(c.a * 100) / 100 : '-']); });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sum), 'Summary');
      var p2 = piv(rows(), qualOf, typeOf, natCmp, X.catSort);
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(info.concat(pivAoa(p2, 'Quality', 'Grand Total'))), 'Quality x Item Type');
      var pb = Object.create(null); rows().forEach(function (r) { var k = partyOf(r); (pb[k] = pb[k] || []).push(r); });
      var aoa = info.slice();
      Object.keys(pb).sort(natCmp).forEach(function (pn) { aoa.push([pn]); aoa = aoa.concat(pivAoa(piv(pb[pn], typeOf, qualOf, X.catSort, natCmp), 'Item Type', pn + ' Total')); aoa.push([]); });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Party Wise');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(info.concat(pivAoa(piv(rows(), qualOf, partyOf, natCmp, natCmp), 'Quality', 'Grand Total'))), 'Quality x Party');
      return new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    });
  }

  /* ── preview + download ────────────────────────────────────────────── */
  function side() {
    var on = function (v) { return 'drp-chip' + (v ? ' on' : ''); };
    return '<div class="drp-lb">PDF orientation</div><div class="drp-chips"><button type="button" class="' + on(ST.orient === 'landscape') + '" data-bo="landscape">Landscape</button><button type="button" class="' + on(ST.orient === 'portrait') + '" data-bo="portrait">Portrait</button></div>'
      + '<div class="drp-lb" style="margin-top:10px">Text size</div><span class="drp-fs"><button type="button" data-bf="-1">&minus;</button><b id="bossFs">' + ST.fs + '</b><button type="button" data-bf="1">+</button></span>'
      + '<div class="drp-lb" style="margin-top:12px">Pages in the report</div><div class="drp-chips" style="flex-direction:column;align-items:stretch">'
      + '<button type="button" class="' + on(ST.p1) + '" data-bp="p1">1 · Dispatch Report data cards</button>'
      + '<button type="button" class="' + on(ST.p2) + '" data-bp="p2">2 · Quality x Item Type (Qty, Net Amt)</button>'
      + '<button type="button" class="' + on(ST.p3) + '" data-bp="p3">3 · Party wise (Item Type x Quality)</button>'
      + '<button type="button" class="' + on(ST.p4) + '" data-bp="p4">4 · Quality x Party (Qty, Net Amt)</button></div>'
      + '<div class="drp-lb" style="margin-top:12px">Dates and filters</div><div class="drp-note" id="bossInfo"></div>'
      + '<p id="bossNote" style="font-size:10.5px;font-weight:600;color:#94a3b8;margin:6px 0 0"></p>'
      + '<div class="drp-chips" style="margin-top:12px"><button type="button" class="drp-b drp-red" data-bd="pdf">Download PDF</button><button type="button" class="drp-b drp-wa" data-bd="wa">WhatsApp</button><button type="button" class="drp-b drp-gr" data-bd="xlsx">Excel</button></div>'
      + '<p style="font-size:10.5px;font-weight:600;color:#94a3b8;margin-top:8px">The page on the right is exactly the PDF that is downloaded. It follows the dates and filters chosen on the Dispatch Report page.</p>';
  }
  function later() { clearTimeout(PV.timer); PV.timer = setTimeout(render, 350); }
  async function render() {
    var view = $('bossView'); if (!view) return;
    var my = ++PV.seq, f = $('bossFs'); if (f) f.textContent = ST.fs;
    var fl = X.filters(), inf = $('bossInfo'); if (inf) inf.innerHTML = U.esc(X.rangeText()) + ' · <b>' + rows().length + ' lines</b>' + (fl.length ? '<br>Filters: ' + U.esc(fl.join(', ')) : '<br>No other filter');
    if (!ST.p1 && !ST.p2 && !ST.p3 && !ST.p4) { view.innerHTML = '<div style="padding:16px;font-size:13px;font-weight:700;color:#92400e">Choose at least one page.</div>'; return; }
    if (!U.pvPdfOk()) { view.innerHTML = '<div style="padding:16px;font-size:13px;font-weight:700;color:#92400e">This device cannot show the PDF page inside the app. Press Download PDF: the file is made the same way.</div>'; return; }
    try {
      await U.pdfReady(); if (my !== PV.seq) return;
      var p = makePdf(); if (my !== PV.seq) return;
      var old = PV.url; PV.url = URL.createObjectURL(p.blob);
      var fr = view.querySelector('iframe'); if (!fr) { view.innerHTML = '<iframe title="Boss Report preview"></iframe>'; fr = view.querySelector('iframe'); }
      fr.src = PV.url + '#view=FitH';
      if (old) setTimeout(function () { try { URL.revokeObjectURL(old); } catch (e) { } }, 3000);
      var n = $('bossNote'); if (n) n.textContent = p.pages + ' page' + (p.pages === 1 ? '' : 's') + ' · ' + ST.orient;
    } catch (e) { view.innerHTML = '<div style="padding:16px;font-size:12px;font-weight:700;color:#dc2626">Could not make the preview: ' + U.esc(e && e.message ? e.message : e) + '</div>'; }
  }
  function close() { var m = $('bossPv'); if (m) m.hidden = true; PV.seq++; var u = PV.url; PV.url = ''; if (u) try { URL.revokeObjectURL(u); } catch (e) { } var v = $('bossView'); if (v) v.innerHTML = ''; }
  async function run(kind) {
    if (ST.busy) return;
    if (!ST.p1 && !ST.p2 && !ST.p3 && !ST.p4) return U.say('Choose at least one page', 'error');
    ST.busy = true; var bt = [].slice.call(document.querySelectorAll('#bossPv [data-bd]')); bt.forEach(function (b) { b.disabled = true; });
    try {
      var base = String(X.fileBase()).replace(/^Dispatch_Report/, 'Boss_Report');
      if (kind === 'xlsx') { U.say('Making the Excel file...', 'info'); U.save(await makeXlsx(), base + '.xlsx'); U.say('Excel downloaded', 'success'); }
      else {
        U.say('Making the PDF...', 'info'); await U.pdfReady();
        var p = makePdf(), name = base + '.pdf';
        if (kind === 'pdf') { U.save(p.blob, name); U.say('PDF downloaded · ' + p.pages + ' page' + (p.pages === 1 ? '' : 's'), 'success'); }
        else {
          var text = 'SARV INDIA · Boss Report · ' + X.rangeText() + (X.who() ? ' · ' + X.who() : '');
          try { var file = new File([p.blob], name, { type: 'application/pdf' }); if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name, text: text }); U.say('Choose WhatsApp in the share list', 'info'); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
          U.save(p.blob, name); U.say('PDF downloaded. WhatsApp opens: attach the file there.', 'info');
          setTimeout(function () { window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank'); }, 700);
        }
      }
    } catch (e) { U.say('Not done: ' + (e && e.message ? e.message : e), 'error'); }
    finally { ST.busy = false; bt.forEach(function (b) { b.disabled = false; }); }
  }
  function open(ctx) {
    X = ctx; U = window.DrReport && window.DrReport.util;
    if (!U) return alert('Boss Report needs dispatch-report-pdf.js on the server.');
    if (!rows().length) return U.say('Nothing to report: no lines in the current range / filters.', 'info');
    U.css(); loadPrefs();
    var m = $('bossPv');
    if (!m) {
      m = document.createElement('div'); m.id = 'bossPv'; m.className = 'drp-pv';
      m.innerHTML = '<div class="drp-pv-h"><div><small>Boss Report · preview, exactly the file that is downloaded</small><b>SARV INDIA HOME FURNISHING · Boss Report</b></div><button type="button" class="drp-x" id="bossX">Close</button></div>'
        + '<div class="drp-pv-m"><div class="drp-pv-s" id="bossSide"></div><div class="drp-pv-v" id="bossView"></div></div>';
      document.body.appendChild(m);
      $('bossX').addEventListener('click', close);
      document.addEventListener('keydown', function (e) { var b = $('bossPv'); if (e.key === 'Escape' && b && !b.hidden) { close(); e.stopPropagation(); } }, true);
      $('bossSide').addEventListener('click', function (e) {
        var t = e.target.closest && e.target.closest('button'); if (!t) return;
        var o = t.getAttribute('data-bo'), f = t.getAttribute('data-bf'), p = t.getAttribute('data-bp'), d = t.getAttribute('data-bd');
        if (o) { ST.orient = o; savePrefs(); $('bossSide').innerHTML = side(); render(); }
        else if (f) { ST.fs = Math.min(FS_MAX, Math.max(FS_MIN, ST.fs + (+f))); savePrefs(); later(); var fe = $('bossFs'); if (fe) fe.textContent = ST.fs; }
        else if (p) { ST[p] = !ST[p]; savePrefs(); $('bossSide').innerHTML = side(); render(); }
        else if (d) run(d);
      });
    }
    $('bossSide').innerHTML = side(); $('bossView').innerHTML = '';
    m.hidden = false; render();
  }
  window.BossReport = { open: open, close: close, _setX: function (c) { X = c; U = window.DrReport.util; }, _state: ST, _makePdf: makePdf, _makeXlsx: makeXlsx, _piv: piv };
})();
