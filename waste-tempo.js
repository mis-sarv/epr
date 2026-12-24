/* waste-tempo.js (2026-12-23): WasteEntry.html › Tempo-Bill tab, like Packing's Tempo-Bill.
   ONE bill per Dharam Kanta TRIP of a waste vehicle: the gate's Dharam Kanta slip (Tare), every waste bill booked on it, the gate's
   Out entry made from it (Kanta Gross): Tare + loaded KG = expected Gross vs the Kanta Gross. Freight is typed per tempo:
   Rate per KG (x the loaded KG) / Fixed for the trip / No freight; until then the bill says "Freight not entered yet".
   Everything is worked out and SAVED by the server (sql/WASTE_TEMPO_BILL_MIGRATION.sql): ws_tb_list reads the trips of the days,
   saves a closed trip (Kanta Gross in) with its own number WS-TB-<FY>-0001 by itself and rewrites a saved bill when its trip changed;
   ws_tb_save saves by hand, ws_tb_freight_save sets the freight (a change needs a reason), ws_tb_revisions = the history.
   Right WS_TEMPO_BILL (Admin by default). Uses the page's own helpers: rpc, $, esc, can, toast, localToday, fmtQty, ERR.
   Classic script, loaded right after the page's main script. */
(function () {
  'use strict';
  Object.assign(ERR, {
    NOT_CLOSED: 'This trip is not closed yet: the gate has not weighed the loaded vehicle (Kanta Gross) or it has no waste bill',
    BAD_BASIS: 'Choose Rate per KG, Fixed for the trip or No freight', BAD_RATE: 'Type a rate per KG above 0',
    BAD_AMOUNT: 'Type the fixed freight amount (0 or more)', BAD_DATES: 'Choose the dates again', RANGE_TOO_LONG: 'At most 92 days at a time',
    TEMPO_BILL_LOCKED: 'A saved Tempo-Bill can be changed only from this tab',
    TEMPO_BILL_CANCELLED: 'This Tempo-Bill is cancelled (weight check): nothing can be changed on it'
  });
  const TB = { days: 7, rows: [], q: '', open: '', busy: false, at: 0, err: '' };
  const TOL = 25;   // Kg: the same tolerance as Packing's Tempo-Bill
  const n2 = v => (v == null || v === '' || isNaN(+v)) ? '—' : (+v).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const kg = v => (v == null || v === '' || isNaN(+v)) ? '—' : n2(v) + ' Kg';
  const rs = v => (v == null || v === '' || isNaN(+v)) ? '—' : '₹' + (+v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dmy = v => { const s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.slice(8, 10) + '-' + s.slice(5, 7) + '-' + s.slice(0, 4) : ''; };
  const ymd = d => { const p = x => String(x).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
  const tm = v => { if (!v) return ''; const d = new Date(v); return isNaN(d) ? '' : dmy(ymd(d)) + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const FREIGHT = { PENDING: 'Freight not entered yet', NONE: 'No freight', PER_KG: 'Rate per KG', FIXED: 'Fixed for the trip' };

  function freightLine(b) {
    if (!b) return '';
    if (b.freightBasis === 'PER_KG') return 'Freight ' + rs(b.freightAmount) + ' (₹' + n2(b.freightRate) + ' / Kg × ' + n2(b.totals && b.totals.loadedKg) + ' Kg)';
    if (b.freightBasis === 'FIXED') return 'Freight ' + rs(b.freightAmount) + ' (fixed for the trip)';
    if (b.freightBasis === 'NONE') return 'No freight';
    return 'Freight not entered yet';
  }
  function diffCls(d) { return d == null ? 'text-slate-500' : Math.abs(+d) <= TOL ? 'text-emerald-700' : 'text-rose-700'; }
  function stateOf(r) {
    const t = r.trip || {}, b = r.bill;
    if (b) return { cls: t.mismatch ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800', txt: b.billNo + (b.revNo ? ' · rev ' + b.revNo : '') + (t.mismatch ? ' · weight difference' : '') };
    if (!(t.bills || []).length) return { cls: 'bg-slate-100 text-slate-600', txt: 'No waste bill' };
    if (t.waitApproval) return { cls: 'bg-amber-100 text-amber-800', txt: 'Waiting: gate approval' };
    if (t.kantaGross == null) return { cls: 'bg-amber-100 text-amber-800', txt: t.rejectedOut ? 'Gate Out rejected · waiting' : 'Waiting: Kanta Gross' };
    return { cls: 'bg-indigo-100 text-indigo-800', txt: 'Ready to save' };
  }

  async function load(quiet) {
    if (!can('WS_TEMPO_BILL') || TB.busy) return;
    TB.busy = true; if (!quiet) paint();
    const to = new Date(), from = new Date(Date.now() - (TB.days - 1) * 86400000);
    try {
      const d = await rpc('ws_tb_list', { p_from: ymd(from), p_to: ymd(to) });
      TB.rows = (d.rows || []).sort((a, b) => String((b.trip || {}).dkAt || '').localeCompare(String((a.trip || {}).dkAt || '')));
      TB.err = ''; TB.at = Date.now();
      if (d.autoSaved) toast(d.autoSaved + ' closed trip(s) saved as Tempo-Bills');
      if (d.autoCancelled) toast(d.autoCancelled + ' Tempo-Bill(s) cancelled: the weight no longer matches');
    } catch (e) { TB.err = e.missing ? 'The server is not set up yet: the Admin runs sql/WASTE_TEMPO_BILL_MIGRATION.sql in the Supabase SQL Editor.' : (e.message || String(e)); }
    TB.busy = false; paint();
  }

  function rowHay(r) {
    const t = r.trip || {}, b = r.bill || {};
    return [t.dkSlip, t.vehicle, b.billNo, (r.cancelled || {}).billNo, t.units, (t.dispatch || {}).no].concat((t.bills || []).map(x => x.slipNo + ' ' + x.party)).join(' ').toUpperCase();
  }
  function paint() {
    const box = $('tbList'); if (!box) return;
    ['3', '7', '15', '30'].forEach(d => { const b = $('tbDays' + d); if (b) b.className = 'px-3 py-1.5 rounded-md text-sm font-semibold ' + (String(TB.days) === d ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'); });
    const st = $('tbStatus');
    if (st) st.textContent = TB.busy ? 'Reading…' : TB.err ? '' : TB.rows.length + ' trip(s)' + (TB.at ? ' · read ' + tm(TB.at) : '');
    if (TB.err) { box.innerHTML = '<div class="p-4 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm">' + esc(TB.err) + '</div>'; return; }
    const words = TB.q.trim().toUpperCase().split(/\s+/).filter(Boolean);
    // the unit-wise launcher button (WasteEntry.html?unit=1 / 2): only that unit's gate (Unit 1 = Gate-1, Unit 2 = Gate-2)
    const ug = window.WS_UNIT_LOCK === 'Unit 1' ? 'G1' : window.WS_UNIT_LOCK === 'Unit 2' ? 'G2' : '';
    const rows = TB.rows.filter(r => { if (ug && (r.trip || {}).gate !== ug) return false; const h = rowHay(r); return words.every(w => h.indexOf(w) >= 0); });
    if (!rows.length) { box.innerHTML = '<div class="p-6 text-center text-slate-500 text-sm">' + (TB.busy ? 'Reading the trips…' : 'No waste trip in these days.') + '</div>'; return; }
    box.innerHTML = rows.map(r => {
      const t = r.trip || {}, b = r.bill, s = stateOf(r), open = TB.open === t.dkSlip;
      return '<div class="border border-slate-200 rounded-xl overflow-hidden' + (open ? ' ring-2 ring-indigo-300' : '') + '">'
        + '<button type="button" data-tb-open="' + esc(t.dkSlip) + '" class="w-full text-left p-3 sm:p-4 bg-white hover:bg-slate-50">'
        + '<div class="flex flex-wrap items-center gap-2"><span class="font-bold text-slate-800">' + esc(t.vehicle || '—') + '</span>'
        + '<span class="text-xs text-slate-500">' + esc(t.dkSlip) + ' · ' + (t.gate === 'G1' ? 'Gate-1' : 'Gate-2') + ' · ' + esc(tm(t.dkAt)) + '</span>'
        + '<span class="ml-auto text-xs font-bold px-2 py-0.5 rounded-full ' + s.cls + '">' + esc(s.txt) + '</span></div>'
        + '<div class="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700">'
        + '<span>' + (t.bills || []).length + ' waste bill(s) · ' + kg(t.loadedKg) + '</span>'
        + '<span>Tare ' + kg(t.tare) + '</span><span>Kanta Gross ' + kg(t.kantaGross) + '</span>'
        + '<span class="' + diffCls(t.difference) + ' font-semibold">Diff ' + (t.difference == null ? '—' : (t.difference > 0 ? '+' : '') + n2(t.difference) + ' Kg') + '</span>'
        + (b ? '<span class="' + (b.freightBasis === 'PENDING' ? 'text-amber-700' : 'text-slate-700') + '">' + esc(freightLine(b)) + '</span>' : '')
        + '</div></button>' + (open ? detailHtml(r) : '') + '</div>';
    }).join('');
  }

  function billTable(t) {
    return '<div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-slate-500 border-b">'
      + '<th class="py-1.5 pr-2">Slip No.</th><th class="pr-2">Date</th><th class="pr-2">Party</th><th class="pr-2">Unit</th><th class="pr-2">Type</th><th class="pr-2">Items</th><th class="pr-2 text-right">KG</th><th class="text-right">Amount</th></tr></thead><tbody>'
      + (t.bills || []).map(x => '<tr class="border-b border-slate-100"><td class="py-1.5 pr-2 font-mono">' + esc(x.slipNo) + '</td><td class="pr-2">' + esc(dmy(x.date)) + '</td><td class="pr-2">' + esc(x.party || '') + '</td>'
        + '<td class="pr-2">' + esc(x.unit || '') + '</td><td class="pr-2">' + esc(x.entryType || '') + '</td>'
        + '<td class="pr-2">' + (x.items || []).map(i => esc(i.name) + ' ' + esc(fmtQty(i.qty)) + ' ' + esc(i.uom || '')).join(', ') + '</td>'
        + '<td class="pr-2 text-right">' + n2(x.kg) + '</td><td class="text-right">' + rs(x.amount) + '</td></tr>').join('')
      + '<tr class="font-bold"><td class="py-1.5" colspan="6">TOTAL</td><td class="pr-2 text-right">' + n2(t.loadedKg) + '</td><td class="text-right">' + rs(t.amount) + '</td></tr></tbody></table></div>';
  }
  function weightsHtml(t) {
    const cell = (l, v, c) => '<div class="bg-slate-50 rounded-lg p-2"><div class="text-[11px] text-slate-500 uppercase font-semibold">' + l + '</div><div class="font-bold ' + (c || 'text-slate-800') + '">' + v + '</div></div>';
    return '<div class="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-3">' + cell('Tare (empty)', kg(t.tare)) + cell('Loaded (waste)', kg(t.loadedKg)) + cell('Expected Gross', kg(t.expectedGross))
      + cell('Kanta Gross', kg(t.kantaGross)) + cell('Difference', t.difference == null ? '—' : (t.difference > 0 ? '+' : '') + n2(t.difference) + ' Kg', diffCls(t.difference)) + '</div>'
      + '<div class="text-xs text-slate-500 mt-1.5">Dharam Kanta ' + esc(t.dkSlip) + (t.dkGuard ? ' (' + esc(t.dkGuard) + ')' : '') + ' · ' + esc(tm(t.dkAt))
      + (t.dispatch ? ' · Out ' + esc(t.dispatch.no) + ' · ' + esc(tm(t.dispatch.at)) + (t.dispatch.status ? ' · ' + esc(t.dispatch.status) : '') : ' · not weighed loaded yet') + '</div>';
  }
  function freightForm(b) {
    const basis = b.freightBasis === 'PENDING' ? '' : b.freightBasis;
    const chip = (v, l) => '<button type="button" data-tb-basis="' + v + '" class="px-3 py-1.5 rounded-lg border text-sm font-semibold ' + (basis === v ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-300') + '">' + l + '</button>';
    return '<div class="mt-3 p-3 rounded-lg border border-slate-200 bg-white"><div class="text-sm font-semibold text-slate-700 mb-2">Freight of this tempo</div>'
      + '<div class="flex flex-wrap gap-2" data-tb-chips>' + chip('PER_KG', 'Rate per KG') + chip('FIXED', 'Fixed for the trip') + chip('NONE', 'No freight') + '</div>'
      + '<div class="flex flex-wrap items-end gap-2 mt-2" data-tb-in style="' + (basis === 'PER_KG' || basis === 'FIXED' ? '' : 'display:none') + '">'
      + '<label class="text-xs text-slate-500">' + (basis === 'FIXED' ? 'Amount (₹)' : 'Rate (₹ per Kg)') + '<input data-tb-val type="number" min="0" step="0.01" inputmode="decimal" value="' + esc(basis === 'PER_KG' ? (b.freightRate || '') : basis === 'FIXED' ? (b.freightAmount || '') : '') + '" class="block mt-0.5 w-40 px-3 py-2 border border-slate-300 rounded-lg text-sm"></label>'
      + '<span data-tb-calc class="text-sm text-slate-600 pb-2"></span></div>'
      + '<div class="flex flex-wrap gap-2 mt-3"><button type="button" data-tb-fsave="' + esc(b.billNo) + '" class="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold">Save freight</button>'
      + '<span class="text-xs text-slate-500 self-center">' + esc(b.freightBasis === 'PENDING' ? 'Not entered yet' : freightLine(b) + (b.freightBy ? ' · by ' + b.freightBy + ' · ' + tm(b.freightAt) : '')) + '</span></div></div>';
  }
  function detailHtml(r) {
    const t = r.trip || {}, b = r.bill;
    let h = '<div class="p-3 sm:p-4 bg-slate-50 border-t border-slate-200">';
    if (b) h += '<div class="flex flex-wrap items-center gap-2 mb-2"><span class="text-base font-bold text-slate-800">Tempo-Bill ' + esc(b.billNo) + '</span>'
      + '<span class="text-xs text-slate-500">' + (b.auto ? 'saved automatically' : 'saved') + ' · ' + esc(b.madeBy || '') + ' · ' + esc(tm(b.madeAt)) + (b.revNo ? ' · revised ' + b.revNo + ' time(s), last ' + esc(tm(b.revisedAt)) : '') + '</span></div>';
    // a weight DIFFERENCE over the limit is saved too (the user's rule): it is only marked, here and on the print
    if (t.mismatch) h += '<div class="mb-2 p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800"><b>Weight difference ' + esc((t.difference > 0 ? '+' : '') + n2(t.difference)) + ' Kg.</b> The Kanta Gross is '
      + esc(kg(t.kantaGross)) + ', Tare + waste = ' + esc(kg(t.expectedGross)) + ' (more than ' + esc(n2(t.tolerance || TOL))
      + ' Kg). ' + (b ? 'Saved with the difference.' : 'It is saved with the difference.') + ' Check the waste bills below (a line typed twice, a wrong KG): a corrected bill updates this Tempo-Bill by itself.</div>';
    if (b) { /* the bill head above */ }
    else if (t.waitApproval) h += '<div class="mb-2 text-sm text-amber-700">The gate Out entry ' + esc((t.dispatch || {}).no || '') + ' is waiting for its approval: saved once it is decided.</div>';
    else if (t.kantaGross != null && (t.bills || []).length) h += '<div class="mb-2"><button type="button" data-tb-save="' + esc(t.dkSlip) + '" class="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold">Save Tempo-Bill</button></div>';
    else h += '<div class="mb-2 text-sm text-amber-700">' + (t.rejectedOut ? 'The gate Out entry ' + esc(t.rejectedOut) + ' was REJECTED, so there is no Kanta Gross. ' : '')
      + 'Saved by itself once the gate weighs the loaded vehicle (Kanta Gross).</div>';
    if (r.cancelled) h += '<div class="mb-2 text-xs text-slate-600 bg-white border border-slate-200 rounded-lg p-2">Cancelled earlier: <b>' + esc(r.cancelled.billNo) + '</b> · '
      + esc(tm(r.cancelled.cancelledAt)) + (r.cancelled.cancelledBy ? ' · ' + esc(r.cancelled.cancelledBy) : '') + '<br>' + esc(r.cancelled.cancelReason || '') + '</div>';
    h += billTable(t) + weightsHtml(t);
    if (b) h += freightForm(b);
    h += '<div class="flex flex-wrap gap-2 mt-3">' + (b ? '<button type="button" data-tb-print="' + esc(t.dkSlip) + '" class="px-4 py-2 rounded-lg bg-slate-800 text-white text-sm font-semibold">Print / Save as PDF</button>'
      + '<button type="button" data-tb-hist="' + esc(b.billNo) + '" class="px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold">History</button>' : '') + '</div>';
    return h + '</div>';
  }

  /* the freight form: chips switch the box, the amount shown live */
  function calcLine(card, r) {
    const b = r.bill, basis = card.dataset.basis || '', v = +((card.querySelector('[data-tb-val]') || {}).value || 0), l = card.querySelector('[data-tb-calc]');
    if (!l) return;
    l.textContent = basis === 'PER_KG' ? '= ' + rs(Math.round(v * (+((b.totals || {}).loadedKg) || 0) * 100) / 100) + ' for ' + n2((b.totals || {}).loadedKg) + ' Kg' : '';
  }
  async function saveFreight(card, r) {
    const b = r.bill, basis = card.dataset.basis || (b.freightBasis !== 'PENDING' ? b.freightBasis : '');
    if (!basis) return toast('Choose Rate per KG, Fixed for the trip or No freight');
    const v = (card.querySelector('[data-tb-val]') || {}).value;
    let reason = null;
    if (b.freightBasis !== 'PENDING') {
      reason = window.IosDialog && IosDialog.prompt ? await IosDialog.prompt('Why is the freight of ' + b.billNo + ' changed? (5+ letters)') : prompt('Why is the freight of ' + b.billNo + ' changed? (5+ letters)');
      if (reason == null) return;
      if (String(reason).trim().length < 5) return toast('Write the reason (5 letters or more)');
    }
    try {
      await rpc('ws_tb_freight_save', { p_bill_no: b.billNo, p_basis: basis, p_rate: basis === 'PER_KG' ? +v : null, p_amount: basis === 'FIXED' ? +v : null, p_reason: reason });
      toast('Freight saved on ' + b.billNo); await load(true);
    } catch (e) { toast(e.message || String(e)); }
  }
  async function saveTrip(slip) {
    try { const d = await rpc('ws_tb_save', { p_dk_slip: slip }); toast((d.bill && d.bill.billNo) ? 'Saved ' + d.bill.billNo : 'Saved'); await load(true); }
    catch (e) { toast(e.message || String(e)); }
  }
  async function history(billNo) {
    try {
      const d = await rpc('ws_tb_revisions', { p_bill_no: billNo });
      const rows = d.rows || [];
      const txt = rows.length ? rows.map(x => 'Rev ' + x.revNo + ' → ' + (x.revNo + 1) + ' · ' + tm(x.at) + ' · ' + (x.by || '') + '\n   ' + (x.reason || '') + '\n   was: ' + n2(x.loadedKg) + ' Kg, ' + (x.bills || 0) + ' bill(s), freight ' + (FREIGHT[x.freightBasis] || '') + (x.freightAmount != null ? ' ' + rs(x.freightAmount) : '')).join('\n\n') : 'No change since it was saved.';
      if (window.IosDialog && IosDialog.alert) IosDialog.alert('History of ' + billNo + '\n\n' + txt); else alert('History of ' + billNo + '\n\n' + txt);
    } catch (e) { toast(e.message || String(e)); }
  }

  /* PRINT: the bill in a frame (srcdoc) and the frame printed, so the page itself is never re-laid out */
  function printBill(r) {
    const t = r.trip || {}, b = r.bill || {};
    const css = 'body{font:12px Arial,sans-serif;color:#111;margin:14mm}h1{font-size:18px;margin:0}h2{font-size:13px;margin:2px 0 10px;color:#333}'
      + 'table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #999;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eee}.r{text-align:right}'
      + '.g{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-top:10px}.g div{border:1px solid #999;padding:6px}.g b{display:block;font-size:13px}.s{color:#555;font-size:11px}';
    const html = '<!doctype html><html><head><meta charset="utf-8"><title>' + esc(b.billNo || 'Tempo-Bill') + '</title><style>' + css + '</style></head><body>'
      + '<h1>SARV INDIA · WASTE TEMPO-BILL ' + esc(b.billNo || '') + '</h1><h2>Vehicle ' + esc(t.vehicle || '') + ' · ' + (t.gate === 'G1' ? 'Gate-1' : 'Gate-2') + ' · Dharam Kanta ' + esc(t.dkSlip) + ' · ' + esc(tm(t.dkAt)) + (b.unit ? ' · ' + esc(b.unit) : '') + '</h2>'
      + '<table><thead><tr><th>Slip No.</th><th>Date</th><th>Party</th><th>Unit</th><th>Type</th><th>Items</th><th class="r">KG</th><th class="r">Amount</th></tr></thead><tbody>'
      + (t.bills || []).map(x => '<tr><td>' + esc(x.slipNo) + '</td><td>' + esc(dmy(x.date)) + '</td><td>' + esc(x.party || '') + '</td><td>' + esc(x.unit || '') + '</td><td>' + esc(x.entryType || '') + '</td><td>'
        + (x.items || []).map(i => esc(i.name) + ' ' + esc(fmtQty(i.qty)) + ' ' + esc(i.uom || '')).join(', ') + '</td><td class="r">' + n2(x.kg) + '</td><td class="r">' + rs(x.amount) + '</td></tr>').join('')
      + '<tr><th colspan="6">TOTAL</th><th class="r">' + n2(t.loadedKg) + '</th><th class="r">' + rs(t.amount) + '</th></tr></tbody></table>'
      + '<div class="g"><div>Tare (empty)<b>' + kg(t.tare) + '</b></div><div>Loaded (waste)<b>' + kg(t.loadedKg) + '</b></div><div>Expected Gross<b>' + kg(t.expectedGross) + '</b></div><div>Kanta Gross<b>' + kg(t.kantaGross) + '</b></div><div>Difference<b>' + (t.difference == null ? '—' : (t.difference > 0 ? '+' : '') + n2(t.difference) + ' Kg') + '</b></div></div>'
      + (t.mismatch ? '<p style="font-size:13px;font-weight:bold;color:#b91c1c;border:1px solid #b91c1c;padding:6px;margin-top:10px">WEIGHT DIFFERENCE ' + esc((t.difference > 0 ? '+' : '') + n2(t.difference))
        + ' Kg: Kanta Gross ' + esc(kg(t.kantaGross)) + ' vs Tare + waste ' + esc(kg(t.expectedGross)) + ' (more than ' + esc(n2(t.tolerance || TOL)) + ' Kg)</p>' : '')
      + '<p style="font-size:14px;font-weight:bold;margin-top:12px">' + esc(freightLine(b)) + '</p>'
      + '<p class="s">Out entry ' + esc((t.dispatch || {}).no || '—') + ' · ' + esc(tm((t.dispatch || {}).at)) + ' · Saved ' + (b.auto ? 'automatically' : 'by ' + esc(b.madeBy || '')) + ' · ' + esc(tm(b.madeAt))
      + (b.revNo ? ' · Revised ' + b.revNo + ' time(s), last ' + esc(tm(b.revisedAt)) + ' by ' + esc(b.revisedBy || '') : '') + ' · Printed ' + esc(tm(new Date())) + '</p></body></html>';
    let f = $('tbPrintFrame');
    if (!f) { f = document.createElement('iframe'); f.id = 'tbPrintFrame'; f.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-9999px;top:0'; document.body.appendChild(f); }
    f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('Printing failed: ' + (e.message || e)); } };
    f.srcdoc = html;
  }

  // one click handler for the whole tab
  document.addEventListener('click', e => {
    const v = $('tempoView'); if (!v || !v.contains(e.target)) return;
    const el = e.target.closest('[data-tb-open],[data-tb-save],[data-tb-print],[data-tb-hist],[data-tb-basis],[data-tb-fsave],[data-tb-days]');
    if (!el) return;
    const find = s => TB.rows.find(r => (r.trip || {}).dkSlip === s);
    if (el.dataset.tbDays) { TB.days = +el.dataset.tbDays; TB.open = ''; load(); return; }
    if (el.dataset.tbOpen != null) { TB.open = TB.open === el.dataset.tbOpen ? '' : el.dataset.tbOpen; paint(); return; }
    if (el.dataset.tbSave) return saveTrip(el.dataset.tbSave);
    if (el.dataset.tbPrint) { const r = find(el.dataset.tbPrint); if (r) printBill(r); return; }
    if (el.dataset.tbHist) return history(el.dataset.tbHist);
    const r = find(TB.open); if (!r || !r.bill) return;
    const card = el.closest('.p-3'); if (!card) return;
    if (el.dataset.tbBasis) {
      card.dataset.basis = el.dataset.tbBasis;
      card.querySelectorAll('[data-tb-basis]').forEach(c => { const on = c === el; c.className = 'px-3 py-1.5 rounded-lg border text-sm font-semibold ' + (on ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-300'); });
      const box = card.querySelector('[data-tb-in]'), val = card.querySelector('[data-tb-val]');
      box.style.display = el.dataset.tbBasis === 'NONE' ? 'none' : '';
      box.querySelector('label').firstChild.textContent = el.dataset.tbBasis === 'FIXED' ? 'Amount (₹)' : 'Rate (₹ per Kg)';
      if (val) { val.value = el.dataset.tbBasis === r.bill.freightBasis ? (el.dataset.tbBasis === 'PER_KG' ? (r.bill.freightRate || '') : (r.bill.freightAmount || '')) : ''; if (el.dataset.tbBasis !== 'NONE') val.focus(); }
      calcLine(card, r); return;
    }
    if (el.dataset.tbFsave) return saveFreight(card, r);
  });
  document.addEventListener('input', e => {
    if (!e.target.matches || !e.target.matches('#tempoView [data-tb-val]')) return;
    const r = TB.rows.find(x => (x.trip || {}).dkSlip === TB.open), card = e.target.closest('.p-3');
    if (r && r.bill && card) { if (!card.dataset.basis) card.dataset.basis = r.bill.freightBasis === 'PENDING' ? 'PER_KG' : r.bill.freightBasis; calcLine(card, r); }
  });
  document.addEventListener('input', e => { if (e.target && e.target.id === 'tbQ') { TB.q = e.target.value; paint(); } });

  // read again every 60 s while the tab is on screen (a trip closes when the gate weighs the vehicle), never while typing in it
  setInterval(() => {
    const v = $('tempoView');
    if (!v || v.classList.contains('hidden') || document.hidden || navigator.onLine === false) return;
    if (v.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (Date.now() - TB.at > 60000) load(true);
  }, 15000);

  window.WasteTempo = { load, paint, show() { if (Date.now() - TB.at > 20000 || !TB.rows.length) load(); else paint(); } };
})();
