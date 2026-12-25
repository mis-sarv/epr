/* ════════════════════════════════════════════════════════════════════
   WASTE SALE · EDIT A SAVED BILL   (WasteEntry.html › Reports › a bill › Edit; 2026-12-25)
   ────────────────────────────────────────────────────────────────────
   Server: sql/WASTE_SALE_EDIT_MIGRATION.sql (ws_sale_edit_save, ws_sale_edit_log_get, right WS_EDIT, Admin by default).
   CAN change : Date (same financial year), Party Name, Remarks, Previous Pending, the items (name, type KG / PCS / LTR,
                qty, Gross Weight of a PCS / LTR line, Rate (Basic), Rate (w/ GST), GST %); lines can be added / removed.
   LOCKED     : Slip No, Unit, Entry Type, vehicle / Dharam Kanta slip, Gate Pass photo, payment status.
   The amounts on screen are a preview (the page's own calculateItemData / billTotals); the SERVER works them out
   again with ws_calc_. Reason (5+ letters) + the editor's own PIN. A bill changed by someone else since it was opened
   is refused (CHANGED) and shown again with the fresh figures.
   Own overlay + CSS (prefix wse-), so the page's built Tailwind CSS needs no rebuild.
   Called as window.WsEdit.open(bill) / WsEdit.history(bill) / WsEdit.can(bill).
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  // indirect eval = the page's top-level const / let / function (never this file's own names)
  function pg(name) { try { return (0, eval)(name); } catch (e) { return undefined; } }   // eslint-disable-line no-eval
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function money(v) { var f = pg('formatMoney'); return typeof f === 'function' ? f(v) : '₹' + num(v).toFixed(2); }
  function say(m) { var t = pg('toast'); if (typeof t === 'function') t(m); else alert(m); }
  function dmy(d) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? m[3] + '-' + m[2] + '-' + m[1] : String(d || ''); }
  function fyOf(iso) { var m = /^(\d{4})-(\d{2})/.exec(String(iso || '')); if (!m) return ''; var y = +m[1]; return +m[2] >= 4 ? y : y - 1; }

  var GST = [0, 5, 12, 18, 28], UOMS = ['KG', 'PCS', 'LTR'];
  var S = { bill: null, rows: [], busy: false };

  function css() {
    if ($('wseCss')) return;
    var st = document.createElement('style'); st.id = 'wseCss';
    st.textContent = '#wseOv{position:fixed;inset:0;z-index:60;background:rgba(15,23,42,.55);display:flex;align-items:flex-start;justify-content:center;padding:16px;overflow-y:auto;font-family:inherit}'
      + '#wseOv .wse-box{background:#fff;border-radius:14px;width:min(1100px,100%);box-shadow:0 20px 50px rgba(0,0,0,.3);margin:auto 0}'
      + '#wseOv .wse-hd{display:flex;align-items:center;gap:10px;padding:14px 18px;background:#4f46e5;color:#fff;border-radius:14px 14px 0 0;flex-wrap:wrap}'
      + '#wseOv .wse-hd b{font-size:16px}#wseOv .wse-hd .sub{font-size:12px;opacity:.85;flex:1;min-width:0}'
      + '#wseOv .wse-x{background:rgba(255,255,255,.18);border:0;color:#fff;border-radius:8px;padding:6px 12px;font-weight:700;cursor:pointer}'
      + '#wseOv .wse-bd{padding:16px 18px}'
      + '#wseOv .wse-lock{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:#475569;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:8px 12px;margin-bottom:14px}'
      + '#wseOv .wse-lock span b{color:#0f172a}'
      + '#wseOv .wse-g{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:14px}'
      + '#wseOv .wse-g .w2{grid-column:span 2}'
      + '#wseOv label{display:block;font-size:11px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:.03em;margin-bottom:4px}'
      + '#wseOv input,#wseOv select{width:100%;padding:7px 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:14px;background:#fff;box-sizing:border-box}'
      + '#wseOv input:focus,#wseOv select:focus{outline:2px solid #6366f1;outline-offset:-1px}'
      + '#wseOv input:disabled{background:#f1f5f9;color:#94a3b8}'
      + '#wseOv .wse-tw{overflow-x:auto;border:1px solid #e2e8f0;border-radius:10px}'
      + '#wseOv table{width:100%;border-collapse:collapse;font-size:13px;min-width:860px}'
      + '#wseOv th{background:#f8fafc;color:#64748b;font-size:11px;text-transform:uppercase;text-align:left;padding:7px 6px;border-bottom:1px solid #e2e8f0}'
      + '#wseOv td{padding:5px 6px;border-bottom:1px solid #f1f5f9;vertical-align:middle}'
      + '#wseOv td.n,#wseOv th.n{text-align:right}#wseOv td input,#wseOv td select{padding:6px 7px;font-size:13px}'
      + '#wseOv .wse-rm{border:1px solid #fecaca;background:#fff;color:#dc2626;border-radius:7px;width:30px;height:30px;font-weight:800;cursor:pointer}'
      + '#wseOv .wse-add{margin-top:8px;border:1px dashed #6366f1;background:#eef2ff;color:#4338ca;border-radius:8px;padding:7px 14px;font-weight:700;cursor:pointer;font-size:13px}'
      + '#wseOv .wse-tot{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:14px 0;font-size:13px}'
      + '#wseOv .wse-tot div{background:#f8fafc;border:1px solid #e2e8f0;border-radius:9px;padding:7px 10px}'
      + '#wseOv .wse-tot div span{display:block;font-size:11px;color:#64748b;font-weight:700;text-transform:uppercase}'
      + '#wseOv .wse-tot div b{font-size:15px;color:#0f172a}#wseOv .wse-tot .big{background:#eef2ff;border-color:#c7d2fe}#wseOv .wse-tot .big b{color:#4338ca}'
      + '#wseOv .wse-was{font-size:12px;color:#64748b;margin:-6px 0 12px}'
      + '#wseOv .wse-ft{display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;padding:12px 18px;border-top:1px solid #e2e8f0;align-items:flex-end}'
      + '#wseOv .wse-ft .f{flex:1;min-width:180px}#wseOv .wse-ft .p{width:140px}'
      + '#wseOv .wse-ft button{padding:10px 18px;border-radius:9px;font-weight:800;font-size:14px;cursor:pointer;border:1px solid #cbd5e1;background:#fff;color:#334155}'
      + '#wseOv .wse-ft .ok{background:#4f46e5;border-color:#4f46e5;color:#fff}#wseOv .wse-ft .ok:disabled{opacity:.6;cursor:default}'
      + '#wseOv .wse-err{color:#b91c1c;font-size:12.5px;font-weight:600;padding:0 18px 10px}'
      + '#wseOv .wse-hist{font-size:13px}#wseOv .wse-hist .e{border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;margin-bottom:8px}'
      + '#wseOv .wse-hist .e .h{font-weight:700;color:#0f172a}#wseOv .wse-hist .e .r{color:#475569;margin-top:2px}#wseOv .wse-hist .e ul{margin:6px 0 0 18px;padding:0;color:#334155}'
      + '@media (max-width:720px){#wseOv{padding:0}#wseOv .wse-box{border-radius:0}#wseOv .wse-hd{border-radius:0}#wseOv .wse-g,#wseOv .wse-tot{grid-template-columns:repeat(2,minmax(0,1fr))}}';
    document.head.appendChild(st);
  }

  function canEdit(b) {
    if (!b || b.local || b.deletedAt) return false;
    var can = pg('can'), me = pg('ME');
    return (typeof can === 'function' && can('WS_EDIT')) || !!(me && me.admin);
  }

  // a saved line → an editable row
  function rowOf(i) {
    var u = String(i.uom || i.type || 'KG').toUpperCase();
    return { name: i.name || '', uom: UOMS.indexOf(u) >= 0 ? u : 'KG', qty: i.qty == null ? '' : String(i.qty), grossWt: i.grossWt == null ? '' : String(i.grossWt),
      baseRate: i.baseRate == null ? '' : String(i.baseRate), gstRate: i.gstRate == null ? '' : String(i.gstRate), gstPercent: String(i.gstPercent == null ? 0 : i.gstPercent) };
  }
  function calcRow(r) {
    var f = pg('calculateItemData');
    return typeof f === 'function' ? f(r.qty, r.baseRate, r.gstRate, r.gstPercent) : { baseAmount: 0, taxableAmount: 0, gstAmount: 0, amountWithGst: 0, tcsAmount: 0, amountWithTcs: 0 };
  }
  function totals() {
    var f = pg('billTotals'), list = S.rows.map(function (r) { return { calculations: calcRow(r) }; });
    return typeof f === 'function' ? f(list, $('wsePend') ? $('wsePend').value : 0) : {};
  }

  function rowHtml(r, i) {
    var gw = r.uom !== 'KG';
    return '<tr data-i="' + i + '">'
      + '<td style="width:28px;color:#94a3b8">' + (i + 1) + '</td>'
      + '<td style="min-width:200px"><input data-f="name" list="itemDataList" autocomplete="off" value="' + esc(r.name) + '" placeholder="Item"></td>'
      + '<td style="width:82px"><select data-f="uom">' + UOMS.map(function (u) { return '<option' + (u === r.uom ? ' selected' : '') + '>' + u + '</option>'; }).join('') + '</select></td>'
      + '<td style="width:96px"><input data-f="qty" type="number" step="any" min="0" inputmode="decimal" value="' + esc(r.qty) + '"></td>'
      + '<td style="width:104px"><input data-f="grossWt" type="number" step="any" min="0" inputmode="decimal" value="' + esc(gw ? r.grossWt : '') + '"' + (gw ? ' placeholder="Kg"' : ' disabled placeholder="= Qty"') + '></td>'
      + '<td style="width:100px"><input data-f="baseRate" type="number" step="any" min="0" inputmode="decimal" value="' + esc(r.baseRate) + '"></td>'
      + '<td style="width:100px"><input data-f="gstRate" type="number" step="any" min="0" inputmode="decimal" value="' + esc(r.gstRate) + '"></td>'
      + '<td style="width:78px"><select data-f="gstPercent">' + GST.map(function (g) { return '<option value="' + g + '"' + (String(g) === String(r.gstPercent) ? ' selected' : '') + '>' + g + '%</option>'; }).join('') + '</select></td>'
      + '<td class="n" style="width:110px;font-weight:700" data-amt>' + money(calcRow(r).amountWithTcs) + '</td>'
      + '<td style="width:36px"><button type="button" class="wse-rm" data-rm="' + i + '" title="Remove this line" aria-label="Remove">✕</button></td></tr>';
  }
  function paintRows() {
    var tb = $('wseRows'); if (!tb) return;
    tb.innerHTML = S.rows.map(rowHtml).join('');
    paintTotals();
  }
  function paintTotals() {
    var t = totals(), b = S.bill || {};
    var cell = function (k, l, big) { return '<div' + (big ? ' class="big"' : '') + '><span>' + l + '</span><b>' + money(t[k]) + '</b></div>'; };
    $('wseTot').innerHTML = cell('base', 'Base Amount') + cell('gst', 'GST') + cell('tcs', 'TCS') + cell('pending', 'Previous Pending')
      + cell('total', 'Total Payable', true) + cell('bank', 'Bank (with TCS)') + cell('cash', 'Cash') + '<div><span>Lines</span><b>' + S.rows.length + '</b></div>';
    $('wseWas').textContent = 'Saved bill now: Total Payable ' + money(b.total) + ' · Bank ' + money(b.bank) + ' · Cash ' + money(b.cash)
      + (b.editCount ? ' · edited ' + b.editCount + 'x' + (b.editedByName ? ', last by ' + b.editedByName : '') : '');
  }

  function close() { var o = $('wseOv'); if (o) o.remove(); document.removeEventListener('keydown', onKey, true); S.bill = null; S.busy = false; }
  function onKey(e) { if (e.key === 'Escape' && $('wseOv') && !S.busy) { e.preventDefault(); e.stopPropagation(); close(); } }

  function open(b) {
    if (!b) return;
    if (!canEdit(b)) {
      if (b.local) return say('This bill is still waiting on this phone: it can be edited once it is on the server (or Load it into the form).');
      return say('Editing a bill is not switched ON for you: ask the Admin (Waste Sale button "Edit a bill").');
    }
    css(); close();
    S.bill = b; S.rows = (b.items || []).map(rowOf); if (!S.rows.length) S.rows.push(rowOf({}));
    var slipTxt = pg('slipTxt'), vehTxt = pg('vehTxt');
    var ov = document.createElement('div'); ov.id = 'wseOv'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = '<div class="wse-box"><div class="wse-hd"><b>Edit Bill</b><span class="sub">' + esc((typeof slipTxt === 'function' ? slipTxt(b) : b.slipNo) + ' · ' + b.party + ' · ' + dmy(b.date)) + '</span>'
      + '<button type="button" class="wse-x" data-close>✕ Close</button></div>'
      + '<div class="wse-bd">'
      + '<div class="wse-lock"><span>Slip No <b>' + esc(b.slipNo || '-') + '</b></span><span>Unit <b>' + esc(b.unit || '-') + '</b></span><span>Entry Type <b>' + esc(b.entryType || 'BILL') + '</b></span>'
      + '<span>Vehicle <b>' + esc(typeof vehTxt === 'function' ? vehTxt(b) : (b.vehicle || '-')) + '</b></span><span>Payment <b>' + esc(b.payStatus || '-') + '</b></span>'
      + '<span style="color:#94a3b8">These are fixed: they cannot be edited.</span></div>'
      + '<div class="wse-g"><div><label for="wseDate">Date</label><input type="date" id="wseDate" value="' + esc(b.date) + '"></div>'
      + '<div class="w2"><label for="wseParty">Party Name</label><input id="wseParty" list="partyDataList" autocomplete="off" value="' + esc(b.party) + '"></div>'
      + '<div><label for="wsePend">Previous Pending (₹)</label><input id="wsePend" type="number" step="any" min="0" inputmode="decimal" value="' + esc(b.pending == null ? 0 : b.pending) + '"></div>'
      + '<div class="w2" style="grid-column:1/-1"><label for="wseRem">Remarks</label><input id="wseRem" maxlength="500" value="' + esc(b.remarks || '') + '"></div></div>'
      + '<div class="wse-tw"><table><thead><tr><th>#</th><th>Item</th><th>Type</th><th>Qty</th><th>Gross Wt (Kg)</th><th>Rate (Basic)</th><th>Rate (w/ GST)</th><th>GST %</th><th class="n">Amount w/ TCS</th><th></th></tr></thead>'
      + '<tbody id="wseRows"></tbody></table></div>'
      + '<button type="button" class="wse-add" data-add>+ Add item</button>'
      + '<div class="wse-tot" id="wseTot"></div><div class="wse-was" id="wseWas"></div></div>'
      + '<div class="wse-err" id="wseErr"></div>'
      + '<div class="wse-ft"><div class="f"><label for="wseReason">Reason for the change *</label><input id="wseReason" maxlength="300" placeholder="Why is the bill changed? (5+ letters)"></div>'
      + '<div class="p"><label for="wsePin">Your PIN *</label><input id="wsePin" type="password" name="pin" data-pin inputmode="numeric" autocomplete="new-password" placeholder="PIN"></div>'
      + '<button type="button" data-close>Cancel</button><button type="button" class="ok" id="wseGo">Save changes</button></div></div>';
    document.body.appendChild(ov);
    document.addEventListener('keydown', onKey, true);
    paintRows();

    ov.addEventListener('click', function (e) {
      if (e.target === ov || e.target.closest('[data-close]')) { if (!S.busy) close(); return; }
      var rm = e.target.closest('[data-rm]');
      if (rm) {
        if (S.rows.length <= 1) return say('A bill keeps at least one item.');
        S.rows.splice(+rm.getAttribute('data-rm'), 1); paintRows(); return;
      }
      if (e.target.closest('[data-add]')) {
        var last = S.rows[S.rows.length - 1] || {};
        S.rows.push({ name: '', uom: last.uom || 'KG', qty: '', grossWt: '', baseRate: '', gstRate: '', gstPercent: last.gstPercent || '0' });
        paintRows();
        var inp = ov.querySelector('#wseRows tr:last-child input[data-f=name]'); if (inp) inp.focus();
        return;
      }
      if (e.target.id === 'wseGo') save();
    });
    var onField = function (e) {
      var tr = e.target.closest('#wseRows tr'), f = e.target.getAttribute('data-f');
      if (tr && f) {
        var r = S.rows[+tr.getAttribute('data-i')]; if (!r) return;
        r[f] = e.target.value;
        if (f === 'uom') { if (r.uom === 'KG') r.grossWt = ''; var keep = document.activeElement; paintRows(); return; }
        var a = tr.querySelector('[data-amt]'); if (a) a.textContent = money(calcRow(r).amountWithTcs);
        paintTotals(); return;
      }
      if (e.target.id === 'wsePend') paintTotals();
    };
    ov.addEventListener('input', onField);
    ov.addEventListener('change', onField);
    setTimeout(function () { var d = $('wseParty'); if (d) d.focus(); }, 50);
  }

  function err(m) { var e = $('wseErr'); if (e) e.textContent = m || ''; }

  function check() {
    var b = S.bill, items = pg('masterItems') || [], parties = pg('masterParties') || [];
    var date = $('wseDate').value, party = $('wseParty').value.trim().toUpperCase();
    if (!date) return 'Choose the date.';
    if (fyOf(date) !== fyOf(b.date)) return 'The date must stay in the same financial year (April to March) as the bill: its Slip No belongs to that year.';
    if (!party) return 'Party Name is required.';
    var old = String(b.party || '').toUpperCase();
    if (party !== old && !parties.some(function (p) { return String(p).toUpperCase() === party; })) return 'Party "' + party + '" is not in the Party list.';
    if (num($('wsePend').value) < 0) return 'Previous Pending cannot be less than 0.';
    var oldNames = (b.items || []).map(function (i) { return String(i.name || '').toUpperCase(); });
    for (var i = 0; i < S.rows.length; i++) {
      var r = S.rows[i], n = String(r.name || '').trim().toUpperCase(), at = 'Line ' + (i + 1) + ': ';
      if (!n) return at + 'choose the item.';
      if (oldNames.indexOf(n) < 0 && !items.some(function (m) { return String(m).toUpperCase() === n; })) return at + 'item "' + n + '" is not in the Item list.';
      if (!(num(r.qty) > 0)) return at + 'Quantity must be more than 0.';
      if (r.uom !== 'KG' && !(num(r.grossWt) > 0)) return at + 'Gross Weight (Kg) is required for a ' + r.uom + ' item.';
      if (num(r.baseRate) < 0 || num(r.gstRate) < 0) return at + 'a rate cannot be less than 0.';
    }
    if ($('wseReason').value.trim().length < 5) return 'Write the reason for the change (5+ letters).';
    if (!/^\d{4,}$/.test($('wsePin').value.trim())) return 'Type your PIN.';
    return '';
  }

  async function save() {
    if (S.busy) return;
    var m = check(); err(m); if (m) return;
    var b = S.bill, rpc = pg('rpc'), mergeRows = pg('mergeRows'), lsSet = pg('lsSet'), changed = pg('onDataChanged');
    var lines = S.rows.map(function (r) {
      var o = { name: String(r.name).trim().toUpperCase(), qty: num(r.qty), uom: r.uom, baseRate: num(r.baseRate), gstRate: num(r.gstRate), gstPercent: num(r.gstPercent) };
      if (r.uom !== 'KG') o.grossWt = num(r.grossWt);
      return o;
    });
    var go = $('wseGo'); S.busy = true; go.disabled = true; go.textContent = 'Saving…';
    try {
      var d = await rpc('ws_sale_edit_save', { p_id: b.id, p_pin: $('wsePin').value.trim(), p_reason: $('wseReason').value.trim(),
        p_sale: { date: $('wseDate').value, party: $('wseParty').value.trim().toUpperCase(), remarks: $('wseRem').value.trim().toUpperCase(),
                  pending: num($('wsePend').value), items: lines, updatedAt: b.updatedAt || '' } });
      if (d.row && typeof mergeRows === 'function') mergeRows([d.row]);
      try { if (typeof lsSet === 'function') lsSet(pg('LS_CACHE'), pg('CACHE')); } catch (x) { }
      S.busy = false; close();
      try { if (typeof changed === 'function') changed(); } catch (x) { }
      var show = pg('showBill');
      if (d.row && typeof show === 'function' && !$('slipBillView').classList.contains('hidden')) show(d.row);
      say('Bill ' + (d.row ? d.row.slipNo : b.slipNo) + ' saved: Total Payable ' + money(d.row ? d.row.total : 0));
    } catch (e) {
      S.busy = false; go.disabled = false; go.textContent = 'Save changes';
      if (e.code === 'WRONG_PIN') { $('wsePin').value = ''; $('wsePin').focus(); return err('Incorrect PIN.'); }
      if (e.code === 'CHANGED') {
        if (e.data && e.data.row && typeof mergeRows === 'function') { mergeRows([e.data.row]); try { lsSet(pg('LS_CACHE'), pg('CACHE')); } catch (x) { } }
        err('Someone saved this bill meanwhile. It is opened again with the latest figures: make your change once more.');
        var fresh = e.data && e.data.row; if (fresh) setTimeout(function () { open(fresh); err('Someone saved this bill meanwhile. These are the latest figures: make your change once more.'); }, 60);
        return;
      }
      if (e.missing || /ws_sale_edit_save/.test(String(e.message || ''))) return err('The server is not ready for editing yet: run sql/WASTE_SALE_EDIT_MIGRATION.sql.');
      if (e.code === 'OTHER_FY') return err('The date must stay in the same financial year as the bill.');
      if (e.code === 'NOT_ALLOWED') return err('Editing a bill is not switched ON for you (Waste Sale button "Edit a bill"): ask the Admin.');
      if (e.code === 'CHANGED') return;
      err(e.net ? 'No internet: the change was NOT saved. Try again when the phone is online.' : ('Not saved: ' + e.message));
    }
  }

  // the change log of one bill: what was edited, by whom, when, why
  async function history(b) {
    if (!b) return;
    css(); close();
    var ov = document.createElement('div'); ov.id = 'wseOv'; ov.setAttribute('role', 'dialog');
    ov.innerHTML = '<div class="wse-box" style="width:min(720px,100%)"><div class="wse-hd"><b>Edit history</b><span class="sub">' + esc((b.slipNo || '') + ' · ' + (b.party || '')) + '</span><button type="button" class="wse-x" data-close>✕ Close</button></div>'
      + '<div class="wse-bd wse-hist" id="wseHist">Reading…</div></div>';
    document.body.appendChild(ov);
    document.addEventListener('keydown', onKey, true);
    ov.addEventListener('click', function (e) { if (e.target === ov || e.target.closest('[data-close]')) close(); });
    try {
      var d = await pg('rpc')('ws_sale_edit_log_get', { p_id: b.id });
      var rows = d.rows || [];
      $('wseHist').innerHTML = rows.length ? rows.map(function (x) {
        return '<div class="e"><div class="h">' + esc(new Date(x.at).toLocaleString('en-IN')) + ' · ' + esc(x.by || '-') + '</div><div class="r">Reason: ' + esc(x.reason || '-') + '</div><ul>' + diff(x.old || {}, x.new || {}).map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul></div>';
      }).join('') : 'This bill was never edited.';
    } catch (e) {
      $('wseHist').textContent = e.missing ? 'The server is not ready for editing yet: run sql/WASTE_SALE_EDIT_MIGRATION.sql.' : (e.net ? 'No internet.' : 'Could not read: ' + e.message);
    }
  }
  // the changes between two saved rows, in words
  function diff(a, b) {
    var out = [], f = function (k, l, m) { var x = a[k], y = b[k]; if (String(x == null ? '' : x) !== String(y == null ? '' : y)) out.push(l + ': ' + (m ? m(x) : (x == null || x === '' ? '-' : x)) + ' → ' + (m ? m(y) : (y == null || y === '' ? '-' : y))); };
    f('date', 'Date', dmy); f('party', 'Party'); f('remarks', 'Remarks'); f('pending', 'Previous Pending', money); f('total', 'Total Payable', money); f('bank', 'Bank', money); f('cash', 'Cash', money);
    var li = function (r) { return (r.items || []).map(function (i) { return i.name + ' ' + i.qty + ' ' + (i.uom || '') + (i.grossWt ? ' (gross ' + i.grossWt + ' Kg)' : '') + ' @' + i.baseRate + '/' + i.gstRate + ' GST ' + i.gstPercent + '%'; }); };
    var A = li(a), B = li(b);
    A.forEach(function (x) { if (B.indexOf(x) < 0) out.push('Removed / was: ' + x); });
    B.forEach(function (x) { if (A.indexOf(x) < 0) out.push('Now: ' + x); });
    return out.length ? out : ['(no figures changed)'];
  }

  window.WsEdit = { open: open, history: history, can: canEdit, _diff: diff };
})();
