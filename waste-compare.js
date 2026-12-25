/* ════════════════════════════════════════════════════════════════════
   WASTE SALE · FY COMPARE   (WasteEntry.html › tab "FY Compare"; 2026-12-25)
   ────────────────────────────────────────────────────────────────────
   Item-wise sale of the financial year so far (1 April → today; From / To can be changed, This FY / Last FY
   buttons): one row per item + type with Unit 1 and Unit 2 quantity and amount side by side, a share bar and
   which unit is ahead (▲ green = the unit that generated MORE of that item), the change against the same
   dates of the previous financial year (▲ / ▼ %, like a market index), then a TOTAL row. On top: one card per
   unit (waste Kg, amount, bills, change vs last FY) and the overall split bar "Unit 2 generates 63 % of the waste".
   ALWAYS BOTH UNITS, also on a unit-wise launcher button (?unit=1 / 2): the comparison needs both, so the data is
   the page's whole server copy (CACHE.rows: every live bill this login may see), not allBills() (one unit).
   Waste Kg = a KG line's qty + a PCS / LTR line's Gross Weight (weightKg). Amount = Amount w/ TCS of the lines
   (the same figure as the Reports matrix). Deleted bills are left out; NB bills too while the NB switch hides them.
   Read only, nothing is saved. Own CSS (prefix wcp-): the page's built Tailwind CSS needs no rebuild.
   Called as window.WsCompare.show() (switchTab('cmp')) and WsCompare.refresh() (auto sync).
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pg(name) { try { return (0, eval)(name); } catch (e) { return undefined; } }   // eslint-disable-line no-eval
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function z2(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + z2(d.getMonth() + 1) + '-' + z2(d.getDate()); }
  function dmy(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? m[3] + '-' + m[2] + '-' + m[1] : String(s || ''); }
  function today() { return ymd(new Date()); }
  function fyStart(iso) { var m = /^(\d{4})-(\d{2})/.exec(iso || today()), y = +m[1]; return (+m[2] >= 4 ? y : y - 1) + '-04-01'; }
  function fyName(iso) { var y = +fyStart(iso).slice(0, 4); return y + '-' + String(y + 1).slice(2); }
  function minusYear(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); if (!m) return iso; var y = +m[1] - 1, mo = +m[2], d = Math.min(+m[3], new Date(y, mo, 0).getDate()); return y + '-' + z2(mo) + '-' + z2(d); }
  function money(v) { return '₹' + num(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function qty(v) { var n = Math.round(num(v) * 1000) / 1000; return n.toLocaleString('en-IN', { maximumFractionDigits: 3 }); }
  function pct(a, b) { return b > 0 ? Math.round(a / b * 1000) / 10 : 0; }

  var U1 = 'Unit 1', U2 = 'Unit 2';
  var S = { from: '', to: '', sort: 'amt', q: '', built: false };

  function css() {
    if ($('wcpCss')) return;
    var st = document.createElement('style'); st.id = 'wcpCss';
    st.textContent = '.wcp{font-size:14px;color:#0f172a}'
      + '.wcp-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin-bottom:14px}'
      + '.wcp-bar label{display:block;font-size:11px;font-weight:700;color:#475569;text-transform:uppercase;margin-bottom:3px}'
      + '.wcp-bar input,.wcp-bar select{padding:7px 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:14px;background:#fff}'
      + '.wcp-chip{padding:7px 12px;border:1px solid #c7d2fe;border-radius:999px;background:#eef2ff;color:#4338ca;font-size:13px;font-weight:700;cursor:pointer}'
      + '.wcp-chip.on{background:#4f46e5;color:#fff;border-color:#4f46e5}'
      + '.wcp-btn{padding:7px 14px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;font-weight:700;font-size:13px;cursor:pointer}'
      + '.wcp-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:12px}'
      + '.wcp-card{border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;background:#fff}'
      + '.wcp-card .t{font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.04em}'
      + '.wcp-card .k{font-size:22px;font-weight:800;margin-top:2px}.wcp-card .s{font-size:12px;color:#64748b;margin-top:2px}'
      + '.wcp-u1 .t{color:#0d9488}.wcp-u2 .t{color:#7c3aed}.wcp-card.lead{box-shadow:0 0 0 2px #16a34a inset}'
      + '.wcp-up{color:#16a34a;font-weight:800}.wcp-dn{color:#dc2626;font-weight:800}.wcp-eq{color:#64748b;font-weight:700}'
      + '.wcp-split{height:14px;border-radius:999px;overflow:hidden;display:flex;background:#e2e8f0;margin:6px 0 4px}'
      + '.wcp-split i{display:block;height:100%}.wcp-split .a{background:#14b8a6}.wcp-split .b{background:#8b5cf6}'
      + '.wcp-head{border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;margin-bottom:12px;background:#f8fafc}'
      + '.wcp-head b{font-size:16px}'
      + '.wcp-tw{overflow-x:auto;border:1px solid #e2e8f0;border-radius:12px}'
      + '.wcp table{width:100%;border-collapse:collapse;min-width:900px}'
      + '.wcp th{background:#f8fafc;color:#64748b;font-size:11px;text-transform:uppercase;text-align:left;padding:8px;border-bottom:1px solid #e2e8f0;white-space:nowrap}'
      + '.wcp td{padding:8px;border-bottom:1px solid #f1f5f9;vertical-align:middle}'
      + '.wcp td.n,.wcp th.n{text-align:right;white-space:nowrap}.wcp td .sm{display:block;font-size:11.5px;color:#64748b}'
      + '.wcp tr.win1 td.c1,.wcp tr.win2 td.c2{background:#f0fdf4}'
      + '.wcp .mini{height:8px;border-radius:999px;overflow:hidden;display:flex;background:#e2e8f0;min-width:120px}'
      + '.wcp .mini i{display:block;height:100%}.wcp .mini .a{background:#14b8a6}.wcp .mini .b{background:#8b5cf6}'
      + '.wcp tfoot td{font-weight:800;background:#eef2ff;border-top:2px solid #c7d2fe}'
      + '.wcp .note{font-size:12px;color:#64748b;margin-top:8px}'
      + '@media (max-width:720px){.wcp-cards{grid-template-columns:1fr}}';
    document.head.appendChild(st);
  }

  // every live bill of BOTH units (see the note at the top)
  function bills() {
    var C = pg('CACHE'), nbOff = pg('nbOff'), isNb = pg('isNbBill');
    var rows = C && C.rows ? Object.keys(C.rows).map(function (k) { return C.rows[k]; }) : [];
    return rows.filter(function (b) {
      return b && !b.deletedAt && (b.unit === U1 || b.unit === U2) && !(typeof nbOff === 'function' && nbOff() && typeof isNb === 'function' && isNb(b));
    });
  }
  function lines(b) {
    return (b.items || []).map(function (i) {
      var u = String(i.uom || i.type || 'KG').toUpperCase();
      var kg = i.weightKg != null ? num(i.weightKg) : (u === 'KG' ? num(i.qty) : num(i.grossWt));
      return { name: String(i.name || '').toUpperCase(), uom: u, qty: num(i.qty), kg: kg, amt: num(i.amountWithTcs) };
    });
  }
  function blank() { return { q: 0, kg: 0, amt: 0, bills: 0 }; }
  // one period → {items: key → {name, uom, u1, u2}, tot: {u1, u2}}
  function sum(from, to) {
    var items = {}, tot = {}; tot[U1] = blank(); tot[U2] = blank();
    bills().forEach(function (b) {
      if (b.date < from || b.date > to) return;
      tot[b.unit].bills++;
      lines(b).forEach(function (l) {
        var k = l.name + '|' + l.uom;
        if (!items[k]) { items[k] = { name: l.name, uom: l.uom }; items[k][U1] = blank(); items[k][U2] = blank(); }
        var c = items[k][b.unit]; c.q += l.qty; c.kg += l.kg; c.amt += l.amt;
        tot[b.unit].kg += l.kg; tot[b.unit].amt += l.amt;
      });
    });
    return { items: items, tot: tot };
  }
  function change(now, was) {
    if (!(was > 0) && !(now > 0)) return '<span class="wcp-eq">—</span>';
    if (!(was > 0)) return '<span class="wcp-up">▲ new</span>';
    var p = Math.round((now - was) / was * 1000) / 10;
    if (p === 0) return '<span class="wcp-eq">= 0%</span>';
    return p > 0 ? '<span class="wcp-up">▲ ' + p + '%</span>' : '<span class="wcp-dn">▼ ' + Math.abs(p) + '%</span>';
  }

  function build() {
    var box = $('cmpView'); if (!box) return;
    css();
    if (!S.from) { S.from = fyStart(today()); S.to = today(); }
    box.innerHTML = '<section class="bg-white p-4 sm:p-6 rounded-xl shadow-sm border border-slate-200 w-full overflow-hidden wcp">'
      + '<h3 style="font-size:18px;font-weight:700;border-bottom:1px solid #f1f5f9;padding-bottom:10px;margin:0 0 12px">FY Compare · Unit 1 vs Unit 2 (item-wise)</h3>'
      + '<div class="wcp-bar">'
      + '<button type="button" class="wcp-chip" data-wcp="fy">This FY (till today)</button>'
      + '<button type="button" class="wcp-chip" data-wcp="lfy">Last FY</button>'
      + '<div><label for="wcpFrom">From</label><input type="date" id="wcpFrom"></div>'
      + '<div><label for="wcpTo">To</label><input type="date" id="wcpTo"></div>'
      + '<div><label for="wcpSort">Sort</label><select id="wcpSort"><option value="amt">Amount (highest first)</option><option value="kg">Waste Kg (highest first)</option><option value="u1">Unit 1 ahead first</option><option value="u2">Unit 2 ahead first</option><option value="name">Item A-Z</option></select></div>'
      + '<div style="flex:1;min-width:160px"><label for="wcpQ">Search item</label><input id="wcpQ" autocomplete="off" placeholder="Item name" style="width:100%"></div>'
      + '<button type="button" class="wcp-btn" data-wcp="csv">Download CSV</button></div>'
      + '<div id="wcpOut"></div></section>';
    S.built = true;
  }

  function paint() {
    if (!S.built || !$('wcpOut')) build();
    $('wcpFrom').value = S.from; $('wcpTo').value = S.to; $('wcpSort').value = S.sort; if (document.activeElement !== $('wcpQ')) $('wcpQ').value = S.q;
    var isFy = S.from === fyStart(today()) && S.to === today(), isLfy = S.from === minusYear(fyStart(today())) && S.to === ymd(new Date(+fyStart(today()).slice(0, 4), 2, 31));
    document.querySelectorAll('[data-wcp=fy]').forEach(function (b) { b.classList.toggle('on', isFy); });
    document.querySelectorAll('[data-wcp=lfy]').forEach(function (b) { b.classList.toggle('on', isLfy); });
    if (S.to < S.from) { $('wcpOut').innerHTML = '<div class="note" style="color:#b91c1c">The To date must be on or after the From date.</div>'; return; }
    var cur = sum(S.from, S.to), old = sum(minusYear(S.from), minusYear(S.to));
    var t1 = cur.tot[U1], t2 = cur.tot[U2], kgAll = t1.kg + t2.kg, amtAll = t1.amt + t2.amt;
    var p1 = pct(t1.kg, kgAll), p2 = kgAll > 0 ? Math.round((100 - p1) * 10) / 10 : 0;
    var lead = t1.kg === t2.kg ? '' : (t1.kg > t2.kg ? U1 : U2), diffKg = Math.abs(t1.kg - t2.kg);
    var card = function (u, cls, t, o) {
      return '<div class="wcp-card ' + cls + (lead === u ? ' lead' : '') + '"><div class="t">' + u + (lead === u ? ' · more waste' : '') + '</div>'
        + '<div class="k">' + qty(t.kg) + ' Kg</div><div class="s">' + money(t.amt) + ' · ' + t.bills + ' bill' + (t.bills === 1 ? '' : 's') + '</div>'
        + '<div class="s">vs same dates last FY: Kg ' + change(t.kg, o.kg) + ' · Amount ' + change(t.amt, o.amt) + '</div></div>';
    };
    var h = '<div class="wcp-head"><b>' + (lead ? lead + ' generates more waste: ' + (lead === U1 ? p1 : p2) + '% of the total (' + qty(diffKg) + ' Kg more)' : (kgAll > 0 ? 'Both units generated the same waste' : 'No waste sale in these dates')) + '</b>'
      + '<div class="wcp-split" title="Unit 1 ' + p1 + '% · Unit 2 ' + p2 + '%"><i class="a" style="width:' + p1 + '%"></i><i class="b" style="width:' + p2 + '%"></i></div>'
      + '<div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700"><span style="color:#0d9488">Unit 1 · ' + p1 + '%</span><span style="color:#64748b">' + dmy(S.from) + ' → ' + dmy(S.to) + ' · FY ' + fyName(S.from) + '</span><span style="color:#7c3aed">Unit 2 · ' + p2 + '%</span></div></div>'
      + '<div class="wcp-cards">' + card(U1, 'wcp-u1', t1, old.tot[U1]) + card(U2, 'wcp-u2', t2, old.tot[U2])
      + '<div class="wcp-card"><div class="t" style="color:#4338ca">Both units</div><div class="k">' + qty(kgAll) + ' Kg</div><div class="s">' + money(amtAll) + ' · ' + (t1.bills + t2.bills) + ' bills</div>'
      + '<div class="s">vs same dates last FY: Kg ' + change(kgAll, old.tot[U1].kg + old.tot[U2].kg) + ' · Amount ' + change(amtAll, old.tot[U1].amt + old.tot[U2].amt) + '</div></div></div>';

    var words = S.q.trim().toUpperCase().split(/\s+/).filter(Boolean);
    var rows = Object.keys(cur.items).map(function (k) {
      var r = cur.items[k], o = old.items[k], a = r[U1], b = r[U2];
      r.key = k; r.tq = a.q + b.q; r.tkg = a.kg + b.kg; r.tamt = a.amt + b.amt; r.oq = o ? o[U1].q + o[U2].q : 0; r.oamt = o ? o[U1].amt + o[U2].amt : 0;
      r.s1 = pct(a.q, r.tq); r.win = a.q === b.q ? 0 : (a.q > b.q ? 1 : 2);
      return r;
    }).filter(function (r) { return words.every(function (w) { return r.name.indexOf(w) >= 0; }); });
    var srt = {
      amt: function (x, y) { return y.tamt - x.tamt; }, kg: function (x, y) { return y.tkg - x.tkg; },
      u1: function (x, y) { return (y.s1 - x.s1) || (y.tamt - x.tamt); }, u2: function (x, y) { return (x.s1 - y.s1) || (y.tamt - x.tamt); },
      name: function (x, y) { return x.name.localeCompare(y.name) || x.uom.localeCompare(y.uom); }
    };
    rows.sort(srt[S.sort] || srt.amt);
    S.rows = rows;
    var body = rows.map(function (r, i) {
      var a = r[U1], b = r[U2], s2 = r.tq > 0 ? Math.round((100 - r.s1) * 10) / 10 : 0;
      var who = r.win === 0 ? '<span class="wcp-eq">Equal</span>' : '<span class="wcp-up">▲ Unit ' + r.win + '</span> <span class="sm" style="display:inline">by ' + qty(Math.abs(a.q - b.q)) + ' ' + esc(r.uom) + '</span>';
      return '<tr class="' + (r.win ? 'win' + r.win : '') + '"><td style="color:#94a3b8">' + (i + 1) + '</td>'
        + '<td><b>' + esc(r.name) + '</b><span class="sm">' + esc(r.uom) + (r.uom !== 'KG' ? ' · ' + qty(r.tkg) + ' Kg gross' : '') + '</span></td>'
        + '<td class="n c1">' + qty(a.q) + ' ' + esc(r.uom) + '<span class="sm">' + money(a.amt) + '</span></td>'
        + '<td class="n c2">' + qty(b.q) + ' ' + esc(r.uom) + '<span class="sm">' + money(b.amt) + '</span></td>'
        + '<td><div class="mini" title="Unit 1 ' + r.s1 + '% · Unit 2 ' + s2 + '%"><i class="a" style="width:' + r.s1 + '%"></i><i class="b" style="width:' + s2 + '%"></i></div>'
        + '<span class="sm">' + r.s1 + '% : ' + s2 + '% · ' + who + '</span></td>'
        + '<td class="n"><b>' + money(r.tamt) + '</b><span class="sm">' + qty(r.tq) + ' ' + esc(r.uom) + '</span></td>'
        + '<td class="n">' + change(r.tq, r.oq) + '<span class="sm">last FY ' + qty(r.oq) + ' ' + esc(r.uom) + '</span></td></tr>';
    }).join('');
    // TOTAL: quantities per type (KG / PCS / LTR are never added together), waste Kg and money summed
    var byU = {}; rows.forEach(function (r) { byU[r.uom] = byU[r.uom] || { a: 0, b: 0 }; byU[r.uom].a += r[U1].q; byU[r.uom].b += r[U2].q; });
    var qtTxt = function (k) { return Object.keys(byU).sort().map(function (u) { return qty(byU[u][k]) + ' ' + u; }).join(' · ') || '0'; };
    var s = function (u, f) { return rows.reduce(function (x, r) { return x + r[u][f]; }, 0); };
    var fa = s(U1, 'amt'), fb = s(U2, 'amt'), fk1 = s(U1, 'kg'), fk2 = s(U2, 'kg'), fp = pct(fk1, fk1 + fk2), fp2 = fk1 + fk2 > 0 ? Math.round((100 - fp) * 10) / 10 : 0;
    var foot = '<tr><td></td><td>TOTAL · ' + rows.length + ' item' + (rows.length === 1 ? '' : 's') + '</td>'
      + '<td class="n">' + qtTxt('a') + '<span class="sm">' + money(fa) + ' · ' + qty(fk1) + ' Kg</span></td>'
      + '<td class="n">' + qtTxt('b') + '<span class="sm">' + money(fb) + ' · ' + qty(fk2) + ' Kg</span></td>'
      + '<td><div class="mini"><i class="a" style="width:' + fp + '%"></i><i class="b" style="width:' + fp2 + '%"></i></div><span class="sm">by waste Kg ' + fp + '% : ' + fp2 + '%' + (fk1 !== fk2 ? ' · <span class="wcp-up">▲ Unit ' + (fk1 > fk2 ? 1 : 2) + '</span>' : '') + '</span></td>'
      + '<td class="n">' + money(fa + fb) + '</td><td class="n">' + change(fa + fb, rows.reduce(function (x, r) { return x + r.oamt; }, 0)) + '<span class="sm">amount</span></td></tr>';
    h += '<div class="wcp-tw"><table><thead><tr><th>#</th><th>Item</th><th class="n">Unit 1</th><th class="n">Unit 2</th><th>Comparison (Unit 1 : Unit 2)</th><th class="n">Amount (both)</th><th class="n">vs last FY</th></tr></thead>'
      + '<tbody>' + (body || '<tr><td colspan="7" style="text-align:center;padding:24px;color:#94a3b8;font-style:italic">No item sold in these dates' + (words.length ? ' for this search' : '') + '.</td></tr>') + '</tbody>'
      + (rows.length ? '<tfoot>' + foot + '</tfoot>' : '') + '</table></div>'
      + '<div class="note">▲ green = the unit that sold MORE of that item. "vs last FY" = the same dates one year earlier. Waste Kg = KG items by their qty, PCS / LTR items by their Gross Weight. Amount = Amount w/ TCS. Both units are counted on every Waste Sale button. Deleted bills are not counted.'
      + (pg('SYNC') && !pg('SYNC').last ? ' <b style="color:#b45309">The bills are not synced yet: the figures may be old.</b>' : '') + '</div>';
    $('wcpOut').innerHTML = h;
  }

  function csv() {
    var rows = S.rows || [], q = function (v) { v = String(v == null ? '' : v); if (/^[=+@-]/.test(v) && !/^-?\d/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    var out = [['Item', 'Type', 'Unit 1 Qty', 'Unit 1 Amount', 'Unit 2 Qty', 'Unit 2 Amount', 'Unit 1 %', 'Unit 2 %', 'Ahead', 'Total Qty', 'Total Amount', 'Last FY Qty', 'Last FY Amount', 'Waste Kg Unit 1', 'Waste Kg Unit 2'].map(q).join(',')];
    rows.forEach(function (r) {
      var s2 = r.tq > 0 ? Math.round((100 - r.s1) * 10) / 10 : 0;
      out.push([r.name, r.uom, r[U1].q, r[U1].amt.toFixed(2), r[U2].q, r[U2].amt.toFixed(2), r.s1, s2, r.win ? 'Unit ' + r.win : 'Equal', r.tq, r.tamt.toFixed(2), r.oq, r.oamt.toFixed(2), r[U1].kg, r[U2].kg].map(q).join(','));
    });
    var blob = new Blob(['﻿' + out.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'Waste_FY_Compare_' + S.from + '_to_' + S.to + '.csv';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-wcp]'); if (!b) return;
    var k = b.getAttribute('data-wcp'), fs = fyStart(today());
    if (k === 'fy') { S.from = fs; S.to = today(); }
    if (k === 'lfy') { S.from = minusYear(fs); S.to = ymd(new Date(+fs.slice(0, 4), 2, 31)); }
    if (k === 'csv') return csv();
    paint();
  });
  document.addEventListener('change', function (e) {
    var id = e.target && e.target.id;
    if (id === 'wcpFrom' && e.target.value) { S.from = e.target.value; paint(); }
    if (id === 'wcpTo' && e.target.value) { S.to = e.target.value; paint(); }
    if (id === 'wcpSort') { S.sort = e.target.value; paint(); }
  });
  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'wcpQ') { S.q = e.target.value; clearTimeout(S.t); S.t = setTimeout(paint, 200); }
  });

  function visible() { var v = $('cmpView'); return !!v && !v.classList.contains('hidden'); }
  window.WsCompare = {
    show: function () { if (!S.built) build(); paint(); },
    refresh: function () { if (!visible()) return; var f = document.activeElement; if (f && $('cmpView').contains(f) && /INPUT|SELECT/.test(f.tagName)) return; paint(); },
    _sum: sum, _minusYear: minusYear, _fyStart: fyStart
  };
})();
