/* ═══════════════════════════════════════════════════════════════════════════
   PACKING SLIP STYLE (2026-12-24) — window.PkSlipStyle
   ONE place that knows how a Packing Slip PDF (Original / Duplicate / Triplicate) may be changed from
   ERP › Admin Panel › PDF Settings › Packing Slip. Loaded by packing.html (which draws every slip) and by
   index.html (the editor). The slip itself is HTML drawn into a PDF by html2pdf (packing.html
   generatePackingSlipPdfClient), so a change is plain CSS added to the slip's own CSS.

   The saved value (app_settings 'pk_slip_layout' = {v:1, pk:{...}, savedAt, savedBy}) holds only what differs
   from the built-in slip:
     pk.<option>  = the page / section options (keys of OPTS below; the ERP's SARV_PDF_DEFS 'pk' doc uses the same keys)
     pk.el        = {<element key>: {sz (% of its size), b (true / false), i, c (#colour), bg (#colour), up (CAPS), hide, txt}}
     pk.pos       = {<element key>: {dx, dy}} in px of the slip body (740 px = 204 mm on A4)
   Nothing saved = the slip exactly as before.

   FUTURE: a new element = one EL row (its CSS selector; fs = its font size in px in the slip CSS; flow = a block
   whose move down pushes what follows (mt = its own margin-top); cell = a table cell (hidden by visibility, never
   moved)). A new page option = one OPTS row + its control in the ERP's SARV_PDF_DEFS 'pk' doc.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var EL = [
    { k: 'copyBar', l: 'Copy name bar (— ORIGINAL COPY —)', sel: '.copy-bar', fs: 12, flow: 1, mt: [['.copy-bar', 0]] },
    { k: 'header', l: 'Company band (logo, name, slip no.) — whole block', sel: '.co-header', flow: 1, block: 1, mt: [['.co-header', 0]] },
    { k: 'logo', l: 'Logo (Billed slips)', sel: '.co-logo', nosize: 1 },
    { k: 'coName', l: 'Company name', sel: '.co-name', fs: 16, text: 1, hint: 'Billed slips only (a Non-Bill slip prints SI)' },
    { k: 'coAddr', l: 'Company address', sel: '.co-addr', fs: 10, text: 1, hint: 'Billed slips only. Type | for a new line' },
    { k: 'slipNo', l: 'PACKING SLIP — slip no.', sel: '.slip-badge .slip-no', fs: 14, text: 1, hint: 'The words before the slip no.' },
    { k: 'slipTs', l: 'Date & time under the slip no.', sel: '.slip-badge .slip-ts', fs: 10 },
    { k: 'slipGp', l: 'Gate Pass No. (Triplicate)', sel: '.slip-badge .slip-gp', fs: 11 },
    { k: 'info', l: 'Details table — whole table', sel: '.info-grid', flow: 1, block: 1, mt: [['.info-grid', 0]] },
    { k: 'infoLbl', l: 'Details — labels (Party Name:, Ship To: …)', sel: '.info-grid td.lbl', fs: 12, cell: 1 },
    { k: 'infoVal', l: 'Details — values', sel: '.info-grid td:not(.lbl)', fs: 12, cell: 1 },
    { k: 'infoRed', l: 'Details — Packing Slip No. / Date (red)', sel: '.info-grid .slip-red', fs: 12, nomove: 1 },
    { k: 'table', l: 'Weights table — whole table', sel: '.items-table', flow: 1, block: 1, mt: [['.items-table', 0]] },
    { k: 'thead', l: 'Weights table — column heading', sel: '.items-table th', fs: 9, cell: 1 },
    { k: 'marka', l: 'Private Marka (in the heading)', sel: '.col-marka', fs: 11, nomove: 1 },
    { k: 'sr', l: 'Sr. no. column', sel: '.items-table .sr-col', fs: 9, cell: 1 },
    { k: 'wt', l: 'Weight cells', sel: '.items-table .wt-cell', fs: 10, cell: 1 },
    { k: 'wtPcs', l: '(pcs) in the weight cells', sel: '.wt-pcs', fs: 8, nomove: 1 },
    { k: 'tfoot', l: 'Total row of each column', sel: '.items-table .col-footer', fs: 9, cell: 1 },
    { k: 'grand', l: 'Grand Total bar', sel: '.grand-bar', fs: 11, flow: 1, mt: [['.grand-bar', 2]] },
    { k: 'typeBox', l: 'Pack-type box (Packs / Pcs / Wt + Gate QR)', sel: '.pk-type-box', fs: 10, flow: 1, mt: [['.pk-type-box', 3]] },
    { k: 'qr', l: 'Gate QR (Original / Duplicate)', sel: '.pk-qr', nosize: 1 },
    { k: 'tempo', l: 'Vehicle / Tempo-Bill box (Triplicate)', sel: '.pk-tempo-box', flow: 1, mt: [['.pk-tempo-box', 3]] },
    { k: 'bill', l: 'Invoice No. / Total Amount box (Triplicate)', sel: '.pk-bill-box', fs: 10, flow: 1, mt: [['.pk-bill-box', 3]] },
    { k: 'remarks', l: 'Remarks bar', sel: '.remarks-hl', fs: 13, flow: 1, mt: [['.remarks-hl', 3]] },
    { k: 'signs', l: 'Signatures row — whole row', sel: '.slip-footer', fs: 11, flow: 1, mt: [['.slip-footer', 40], ['.slip-footer.tight', 10]] },
    { k: 'signBox', l: 'Signature boxes', sel: '.sign-box', fs: 11 }
  ];
  // Page / section options: ERP option key → how it reaches pkPdfLayout_ (packing.html). The defaults ARE the normal slip.
  var OPTS = ['format', 'orient', 'mTop', 'mLeft', 'mBottom', 'mRight', 'zoom', 'maxCols', 'maxRows', 'cellPad', 'fit', 'fitPages',
    'repeatHeader', 'tableBreak', 'showLogo', 'showInfo', 'showQr', 'showTypeBar', 'showRemarks', 'showSignatures', 'showTriExtras', 'scale', 'quality'];
  var POS_MAX = 400, HEX = /^#[0-9a-f]{6}$/i;
  function num(v, a, b, d) { v = Number(v); return isFinite(v) ? Math.min(b, Math.max(a, v)) : d; }
  function def(k) { for (var i = 0; i < EL.length; i++) if (EL[i].k === k) return EL[i]; return null; }
  function has(o, k) { return o && o[k] !== undefined && o[k] !== null && o[k] !== ''; }

  // pk → the layout object pkPdfLayout_ takes (only the keys the Admin set; pkPdfLayout_ fills the rest)
  function layout(pk) {
    pk = pk || {}; var o = {}, show = {};
    if (has(pk, 'format')) o.format = String(pk.format);
    if (has(pk, 'orient')) o.orientation = String(pk.orient);
    if (has(pk, 'mTop') || has(pk, 'mLeft') || has(pk, 'mBottom') || has(pk, 'mRight'))
      o.margin = [num(pk.mTop, 0, 40, 4), num(pk.mLeft, 0, 40, 3), num(pk.mBottom, 0, 40, 0), num(pk.mRight, 0, 40, 3)];
    ['zoom', 'maxCols', 'maxRows', 'fitPages', 'scale'].forEach(function (k) { if (has(pk, k)) o[k] = Number(pk[k]); });
    if (has(pk, 'cellPad')) o.cellPad = Number(pk.cellPad);
    if (has(pk, 'fit')) o.fit = String(pk.fit);
    if (has(pk, 'repeatHeader')) o.repeatHeader = String(pk.repeatHeader);
    if (has(pk, 'tableBreak')) o.tableBreak = pk.tableBreak === true || pk.tableBreak === 'true';
    if (has(pk, 'quality')) o.quality = num(pk.quality, 50, 100, 92) / 100;
    [['showLogo', 'logo'], ['showInfo', 'info'], ['showQr', 'qr'], ['showTypeBar', 'typeBar'], ['showRemarks', 'remarks'],
     ['showSignatures', 'signatures'], ['showTriExtras', 'triExtras']].forEach(function (p) {
      if (has(pk, p[0])) show[p[1]] = !(pk[p[0]] === false || pk[p[0]] === 'false');
    });
    if (Object.keys(show).length) o.show = show;
    return o;
  }

  // The element look of one element, cleaned (unknown keys / bad values dropped)
  function elOf(pk, k) {
    var e = ((pk || {}).el || {})[k] || {}, d = def(k), o = {};
    if (!d) return o;
    if (has(e, 'sz') && !d.nosize) o.sz = num(e.sz, 40, 250, 100);
    if (e.b === true || e.b === false) o.b = e.b;
    if (e.i === true) o.i = true;
    if (HEX.test(String(e.c || ''))) o.c = String(e.c).toLowerCase();
    if (HEX.test(String(e.bg || ''))) o.bg = String(e.bg).toLowerCase();
    if (e.up === true) o.up = true;
    if (e.hide === true) o.hide = true;
    if (d.text && typeof e.txt === 'string' && e.txt.trim()) o.txt = e.txt.trim().slice(0, 200);
    return o;
  }
  function posOf(pk, k) {
    var p = ((pk || {}).pos || {})[k] || {}, d = def(k);
    if (!d || d.cell || d.nomove) return { dx: 0, dy: 0 };
    return { dx: Math.round(num(p.dx, -POS_MAX, POS_MAX, 0)), dy: Math.round(num(p.dy, -POS_MAX, POS_MAX, 0)) };
  }
  // The CSS of every change: added after the slip's own CSS, so it wins ('' = no change = the slip as before)
  function css(pk) {
    var out = [];
    EL.forEach(function (d) {
      var e = elOf(pk, d.k), p = posOf(pk, d.k), r = [];
      if (e.sz && d.fs) r.push('font-size:' + (Math.round(d.fs * e.sz) / 100) + 'px !important');
      if (e.b === true) r.push('font-weight:900 !important');
      if (e.b === false) r.push('font-weight:400 !important');
      if (e.i) r.push('font-style:italic !important');
      if (e.c) r.push('color:' + e.c + ' !important');
      if (e.bg) r.push('background:' + e.bg + ' !important');
      if (e.up) r.push('text-transform:uppercase !important');
      if (e.hide) r.push(d.cell ? 'visibility:hidden !important' : 'display:none !important');
      if (!d.flow && (p.dx || p.dy)) r.push('position:relative !important', 'left:' + p.dx + 'px !important', 'top:' + p.dy + 'px !important');
      if (d.flow && p.dx) r.push('position:relative !important', 'left:' + p.dx + 'px !important');
      if (r.length) out.push(d.sel + '{' + r.join(';') + '}');
      // a colour change reaches the words inside the element too (bold / span), but never another element's own look
      if (e.c && !d.block) out.push(d.sel + ' *{color:' + e.c + ' !important}');
      if (d.flow && p.dy) (d.mt || []).forEach(function (m) { out.push(m[0] + '{margin-top:' + (m[1] + p.dy) + 'px !important}'); });
    });
    return out.length ? '\n/* PDF Settings › Packing Slip */\n' + out.join('\n') : '';
  }
  // A text the Admin typed for an element (company name / address / slip title), or the default
  function text(pk, k, dflt) { var t = elOf(pk, k).txt; return t ? t : dflt; }

  /* A SAMPLE slip for the preview (never saved): 4 qualities (one with 34 packs = two columns), a PVC bag type,
     every row of the info grid, remarks, Other Material Weight, Checked By, and for the Triplicate the billing,
     rates, expenses, labour and the Vehicle / Tempo-Bill box. kind = 'Billed' | 'Non-Bill'. */
  function sample(kind, copy) {
    var w = function (n, base, step, std) { var a = []; for (var i = 0; i < n; i++) a.push({ weight: Math.round((base + ((i * 7) % 5) * step) * 100) / 100, qty: std }); return a; };
    var items = [
      { type: 'BORA', brand: 'MINK BLANKET SUPER SOFT 4.5 KG', privateMarka: 'VK-12', subRows: w(12, 36.4, 0.35, 8) },
      { type: 'BORA', brand: 'ROYAL CLASSIC 3.2 KG', privateMarka: '', subRows: w(34, 33.1, 0.4, 10) },
      { type: 'BOX', brand: 'PREMIUM EMBOSS 5 KG', privateMarka: '', subRows: w(6, 27.5, 0.2, 5) },
      { type: 'PVC BAG', brand: 'PVC BAG', privateMarka: '', subRows: w(3, 1.2, 0.05, 50) }
    ];
    var now = new Date(), iso = now.toISOString(), today = iso.slice(0, 10);
    var header = { partyName: 'VEEKAY TEXTILE (SAMPLE)', mobNo: '9876543210', subPartyName: 'GODOWN NO. 2', shippingPartyName: 'VEEKAY TEXTILE',
      dispatchTo: 'PANIPAT', date: today, contractorName: 'RAJU CONTRACTOR', poNo: '', saleType: 'ORDER', thirdPartyName: 'SANOLI ROAD, PANIPAT', privateMarka: '' };
    var dispatch = { tempoNo: 'HR67D4660', driverName: 'RAMESH', driverMobile: '9812345678', remarks: 'HANDLE WITH CARE · DELIVER BEFORE 5 PM',
      otherWeights: [{ label: 'CARTON BOX', qty: 10, avg: 1.25, weight: 12.5 }], checkedBy: { name: 'SUNIL KUMAR', at: iso, sign: null } };
    var tq = 0, tw = 0; items.forEach(function (it) { it.subRows.forEach(function (r) { tq += r.qty; tw += r.weight; }); });
    var billing = null;
    if (copy === 'Triplicate Copy') {
      billing = { invoiceNo: 'SIHF/2026-27/1234', taxable: 182500, gstAmt: 9125, other: 0, expenseTotal: 850, total: 192475, gatePassNo: 'PKG-0123',
        lines: [{ quality: 'MINK BLANKET SUPER SOFT 4.5 KG', type: 'BORA', rate: 420, basis: 'pcs' }, { quality: 'ROYAL CLASSIC 3.2 KG', type: 'BORA', rate: 365, basis: 'pcs' },
          { quality: 'PREMIUM EMBOSS 5 KG', type: 'BOX', rate: 512, basis: 'kg' }],
        expenses: [{ label: 'FREIGHT CHARGES', basis: 'none', basisQty: 0, rate: 850, amount: 850, gst: 0, quality: 'ROYAL CLASSIC 3.2 KG', type: 'BORA' }],
        labour: null,
        tempo: { vehicle: 'HR67D4660', dkSlip: 'DK-12049', dispatchNo: 'PKG-0123', tare: 2450, loaded: Math.round(tw * 100) / 100, kanta: Math.round((2450 + tw + 6) * 100) / 100, slipCount: 1, slipNos: ['PS-3534'] } };
    }
    return { slipNo: kind === 'Non-Bill' ? 'NB-312' : 'PS-3534', header: header, items: items, dispatch: dispatch, grandQty: tq, grandWt: Math.round(tw * 100) / 100,
      packingType: kind === 'Non-Bill' ? 'Non-Bill' : 'Billed', copies: copy === 'all' ? ['Original Copy', 'Duplicate Copy'] : [copy || 'Original Copy'],
      preparedBy: 'RAHUL KUMAR', signatureImg: null, savedAtIso: iso, billing: billing };
  }

  root.PkSlipStyle = { EL: EL, OPTS: OPTS, POS_MAX: POS_MAX, def: def, layout: layout, elOf: elOf, posOf: posOf, css: css, text: text, sample: sample };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.PkSlipStyle;
})(typeof window !== 'undefined' ? window : this);
