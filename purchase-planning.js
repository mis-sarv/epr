/* purchase-planning.js (2027-01-02): ERP › Purchase › Purchase Planning  (window.sarvOpenPurchasePlanning, right HOME_PURCHASE_PLANNING)

   FULL PIPELINE VIEW of every saved Trims & Packing Material sheet (Manufacturing › Trims Manager), item by item:
     • ONE row per Item Master item (first column = Item Name, its description / make / size under it).
     • ONE column per LOT CARD that is on a saved, still-open sheet (a sheet with no lot yet gets a column of its own, "No lot · order"):
       the quantity of that item still PENDING TO ISSUE to the lot = the lot's requirement - what the Store already issued to it.
         - the lot's requirement = the sheet line's Order Qty (a sheet with several lots: shared by the lots' quantities, else equally);
         - issued = Store ISSUE entries (outward_entries ISSUE, the line's own lot no. else the entry's) = Trims Manager's "Lot Issue".
     • TOTAL QTY = the pending quantity of all lot columns, STORE STOCK = Inward - Outward of the item (same sum as the Item Master's Balance),
       REQUIRED QTY = Total Qty - Store Stock (never below 0); the last column ticks items for a BULK PR.
     • Category / Description / Item Name filters DEPEND on each other (each list offers only what the other two leave), plus a search box.
     • A lot column heading opens a window with everything known about that lot: the Printing Lot card (Order Info, order parameters, designs),
       the sheets it is on, and the item-wise requirement / issued / pending of that lot.
   BULK PR: the ticked items go to window.sarvGenerateNewPrFromTrims (store-core.js), the same bridge the Trims Manager uses: the ERP
   opens Purchase › New Entry filled with them (Qty = Required Qty).
   Read only: nothing here writes to the database. Future proof: the filters are the FILTERS list, the lot popup reads whatever fields the
   lot card / order info hold (generic key / value), the columns after the lots are the COLS list.
   Loaded after price-master.js in index.html; reads store-core.js globals only when it runs. */
(function () {
  'use strict';
  if (window.sarvOpenPurchasePlanning) return;
  var RIGHT = 'HOME_PURCHASE_PLANNING', CAP = 1500;
  var S = null, root = null;

  /* ── small helpers ─────────────────────────────────────────────────────── */
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function r2(n) { return Math.round(n * 100) / 100; }
  function fmt(n) { return Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 }); }
  function toast(m, t) { if (typeof showToast === 'function') showToast(m, t || 'success'); }
  function normLot(s) { return String(s || '').toUpperCase().replace(/LOT|NO\.?|#|:|-|\s/g, '').replace(/^0+(?=\d)/, ''); }
  function stocked(it) { return !(it && it.track_stock === false); }
  function natCmp(a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }); }
  function subOf(it) {
    var seen = {}, bits = [];
    [it.make, it.item_size, it.material_type].forEach(function (v) {
      v = String(v == null ? '' : v).trim();
      if (v && v.toUpperCase() !== 'NA' && !seen[v.toUpperCase()]) { seen[v.toUpperCase()] = 1; bits.push(v); }
    });
    return bits.join(' · ');
  }
  async function rows(table, cols, order, filterFn) {
    return await fetchAllRows(table, cols, order, filterFn || null, { live: true });
  }

  /* ── filters (dependent) ───────────────────────────────────────────────── */
  var FILTERS = [
    { k: 'cat', l: 'Category', get: function (r) { return String(r.it.category || '').trim() || '(No Category)'; } },
    { k: 'desc', l: 'Description', get: function (r) { return String(r.it.description || '').trim() || '(none)'; } },
    { k: 'name', l: 'Item Name', get: function (r) { return String(r.it.name || '').trim(); } }
  ];
  function textOf(r) { return [r.it.name, r.it.category, r.it.description, r.it.make, r.it.item_size, r.it.material_type]; }
  function pass(r, except) {
    if (S.onlyReq && !(r.req > 0)) return false;
    var q = S.q;
    if (q && !(typeof sarvSearchMatch === 'function' ? sarvSearchMatch(textOf(r), q) : textOf(r).join(' ').toLowerCase().indexOf(q.toLowerCase()) >= 0)) return false;
    for (var i = 0; i < FILTERS.length; i++) {
      var f = FILTERS[i], sel = S.sl[f.k];
      if (f.k === except || !sel || !sel.size) continue;
      if (!sel.has(f.get(r))) return false;
    }
    return true;
  }
  function shown() { return S.rows.filter(function (r) { return pass(r, null); }); }

  /* ── data ──────────────────────────────────────────────────────────────── */
  async function load() {
    var items = await rows('items', '*', 'name', null);
    var byId = new Map();
    items.forEach(function (it) { if (it && it.id) byId.set(String(it.id), it); });
    // saved sheets with their lots and lines (order_line exists from V3)
    var sheets;
    var selSheet = function (v3) {
      return rows('mfg_trims_sheets', 'id,order_no,' + (v3 ? 'order_line,' : '') + 'status,party_name,brand_name,mfg_trims_sheet_lots(lot_no),mfg_trims_lines(store_item_id,store_item_name,item_desc,order_qty,final_po_qty,pr_no)', 'id');
    };
    try { sheets = await selSheet(true); } catch (e) { sheets = await selSheet(false); }
    // Store issues per lot per item
    var issues;
    var selIss = function (l) {
      return rows('outward_entries', 'id,document_no,lot_no,outward_lines(item_id,qty' + (l ? ',lot_no' : '') + ')', 'id', function (q) { return q.eq('entry_type', 'ISSUE'); });
    };
    try { issues = await selIss(true); } catch (e) { issues = await selIss(false); }
    var issued = {};    // normLot -> itemId -> qty
    issues.forEach(function (e) {
      (e.outward_lines || []).forEach(function (l) {
        var lot = normLot(l.lot_no || e.lot_no); if (!lot || !l.item_id) return;
        var m = issued[lot] = issued[lot] || {};
        m[l.item_id] = (m[l.item_id] || 0) + num(l.qty);
      });
    });
    // Store stock = inward - outward
    var stock = {};
    var inl = await rows('inward_lines', 'item_id,qty', 'id', null), outl = await rows('outward_lines', 'item_id,qty', 'id', null);
    inl.forEach(function (l) { if (l.item_id) stock[l.item_id] = (stock[l.item_id] || 0) + num(l.qty); });
    outl.forEach(function (l) { if (l.item_id) stock[l.item_id] = (stock[l.item_id] || 0) - num(l.qty); });
    // saved lot cards (light), for the lot quantity share and the popup
    var cards = {};
    try {
      var lots = await rows('prl_lots', 'id,lot_no,order_no,quantity,party_name,brand_name,status', 'id', null);
      lots.forEach(function (l) { cards[normLot(l.lot_no)] = l; });
    } catch (e) { console.warn('[PLAN] lot cards unavailable:', e.message || e); }

    var cols = new Map();      // key -> column
    var need = {};             // itemId -> colKey -> requirement
    var prOf = {};             // itemId -> set of PR nos
    var skipped = 0, openSheets = 0;
    sheets.forEach(function (sh) {
      if (/^(completed|closed)$/i.test(String(sh.status || '').trim())) return;
      openSheets++;
      var lotNos = [], seen = {};
      (sh.mfg_trims_sheet_lots || []).forEach(function (x) { var k = normLot(x.lot_no); if (k && !seen[k]) { seen[k] = 1; lotNos.push({ k: k, no: String(x.lot_no || '').trim() }); } });
      var keys;
      if (lotNos.length) keys = lotNos.map(function (x) { return { key: x.k, lotNo: x.no }; });
      else keys = [{ key: 'ORD:' + sh.order_no + '#' + (sh.order_line || 0), lotNo: '' }];
      // share of the sheet's quantity by the lots' quantities (else equal)
      var qs = keys.map(function (x) { var c = cards[x.key]; return c ? num(c.quantity) : 0; });
      var tot = qs.reduce(function (a, b) { return a + b; }, 0);
      var shares = keys.map(function (x, i) { return tot > 0 ? qs[i] / tot : 1 / keys.length; });
      keys.forEach(function (x) {
        var c = cols.get(x.key);
        if (!c) { c = { key: x.key, lotNo: x.lotNo, sheets: [], card: cards[x.key] || null, noLot: !x.lotNo }; cols.set(x.key, c); }
        c.sheets.push({ orderNo: sh.order_no, line: sh.order_line || null, status: sh.status, party: sh.party_name, brand: sh.brand_name });
      });
      (sh.mfg_trims_lines || []).forEach(function (ln) {
        if (!ln.store_item_id) { skipped++; return; }
        var q = num(ln.order_qty); if (!(q > 0)) return;
        var m = need[ln.store_item_id] = need[ln.store_item_id] || {};
        keys.forEach(function (x, i) { m[x.key] = (m[x.key] || 0) + q * shares[i]; });
        if (ln.pr_no) (prOf[ln.store_item_id] = prOf[ln.store_item_id] || {})[ln.pr_no] = 1;
      });
    });
    var colList = Array.from(cols.values()).sort(function (a, b) {
      if (a.noLot !== b.noLot) return a.noLot ? 1 : -1;
      return natCmp(a.lotNo || a.sheets[0].orderNo, b.lotNo || b.sheets[0].orderNo);
    });
    var out = [];
    Object.keys(need).forEach(function (itemId) {
      var it = byId.get(String(itemId)); if (!it) return;
      var cells = {}, total = 0;
      colList.forEach(function (c) {
        var rq = need[itemId][c.key]; if (rq == null) return;
        var iss = c.noLot ? 0 : num(issued[c.key] && issued[c.key][itemId]);
        cells[c.key] = { req: r2(rq), iss: r2(iss) };
      });
      // issued is per lot + item, so it is taken once even if two sheets share the lot: pending after summing the requirements
      colList.forEach(function (c) { var x = cells[c.key]; if (!x) return; x.pend = Math.max(0, r2(x.req - x.iss)); total += x.pend; });
      total = r2(total);
      var st = stocked(it), bal = st ? r2(num(stock[itemId])) : null;
      var req = Math.max(0, r2(total - (st ? Math.max(0, bal) : 0)));
      out.push({ id: String(itemId), it: it, cells: cells, total: total, stock: bal, stocked: st, req: req, prs: Object.keys(prOf[itemId] || {}) });
    });
    out.sort(function (a, b) { return natCmp(a.it.name, b.it.name); });
    S.cols = colList; S.rows = out; S.skipped = skipped; S.openSheets = openSheets; S.at = new Date();
  }

  /* ── drawing ───────────────────────────────────────────────────────────── */
  function filterBarHtml() {
    var h = '';
    FILTERS.forEach(function (f) {
      var n = S.sl[f.k] ? S.sl[f.k].size : 0;
      h += '<button type="button" class="pp-slb' + (n ? ' on' : '') + '" data-act="sl" data-k="' + f.k + '">' + esc(f.l) + (n ? ' <b>' + n + '</b>' : '') + ' ▾</button>';
    });
    var chips = '';
    FILTERS.forEach(function (f) {
      (S.sl[f.k] ? Array.from(S.sl[f.k]) : []).forEach(function (v) {
        chips += '<span class="pp-chip">' + esc(f.l) + ': <b>' + esc(v) + '</b><i data-act="slx" data-k="' + f.k + '" data-v="' + esc(v) + '">×</i></span>';
      });
    });
    if (chips) chips += '<button type="button" class="pp-lnk" data-act="slclear">Clear all</button>';
    return '<div class="pp-slrow">' + h + '</div>' + (chips ? '<div class="pp-chips">' + chips + '</div>' : '');
  }
  function colHead(c) {
    var t = c.noLot ? 'No lot yet' : c.lotNo;
    var sub = c.noLot ? c.sheets[0].orderNo + (c.sheets[0].line ? ' #' + c.sheets[0].line : '') : (c.card && c.card.order_no ? c.card.order_no : c.sheets[0].orderNo);
    return '<th class="pp-lot" data-act="lot" data-k="' + esc(c.key) + '" title="Click: all details of this lot">' + esc(t) + '<small>' + esc(sub) + '</small></th>';
  }
  function render() {
    var body = $('ppBody'); if (!body) return;
    var list = shown(), show = list.slice(0, CAP);
    var canSel = function (r) { return r.req > 0; };
    var sums = {}; S.cols.forEach(function (c) { sums[c.key] = 0; });
    var sTot = 0, sReq = 0;
    list.forEach(function (r) { S.cols.forEach(function (c) { if (r.cells[c.key]) sums[c.key] += r.cells[c.key].pend; }); sTot += r.total; sReq += r.req; });
    var selN = 0; S.sel.forEach(function (id) { if (S.rows.some(function (r) { return r.id === id && canSel(r); })) selN++; });
    var allOn = show.length && show.filter(canSel).length && show.filter(canSel).every(function (r) { return S.sel.has(r.id); });
    var h = '<div class="pp-bar">' + filterBarHtml() + '</div>'
      + '<div class="pp-tools"><input id="ppQ" class="pp-q" placeholder="Search item, category, description…" value="' + esc(S.q) + '" autocomplete="off">'
      + '<label class="pp-lbl"><input type="checkbox" id="ppOnly"' + (S.onlyReq ? ' checked' : '') + '> Only items with Required Qty</label>'
      + '<span class="pp-count">' + list.length + ' item' + (list.length === 1 ? '' : 's') + (list.length > CAP ? ' (first ' + CAP + ' shown)' : '') + ' · ' + S.cols.length + ' lot column' + (S.cols.length === 1 ? '' : 's') + ' · ' + S.openSheets + ' open sheet' + (S.openSheets === 1 ? '' : 's') + '</span>'
      + '<span class="pp-sp"></span><button type="button" class="pp-b" data-act="csv">Download CSV</button><button type="button" class="pp-b" data-act="reload">Refresh</button>'
      + '<button type="button" class="pp-b go" data-act="pr"' + (selN ? '' : ' disabled') + '>Generate New PR' + (selN ? ' (' + selN + ')' : '') + '</button></div>';
    if (!S.rows.length) {
      h += '<div class="pp-empty">No saved Trims & Packing Material sheet is open yet, so there is nothing on the pipeline. Save a sheet in Manufacturing › Trims Manager.</div>';
    } else if (!list.length) {
      h += '<div class="pp-empty">No item matches the filters.</div>';
    } else {
      h += '<div class="pp-tw"><table class="pp-t"><thead><tr><th class="pp-nm">Item Name</th>';
      S.cols.forEach(function (c) { h += colHead(c); });
      h += '<th class="pp-tot">Total Qty<small>all lot cards</small></th><th class="pp-stk">Store Stock<small>available</small></th><th class="pp-rq">Required Qty<small>Total − Stock</small></th>'
        + '<th class="pp-ck"><input type="checkbox" id="ppAll" title="Tick every item that needs buying"' + (allOn ? ' checked' : '') + '><small>PR</small></th></tr></thead><tbody>';
      show.forEach(function (r) {
        var sub = subOf(r.it);
        h += '<tr data-id="' + esc(r.id) + '"' + (S.sel.has(r.id) && canSel(r) ? ' class="sel"' : '') + '><td class="pp-nm">' + esc(r.it.name) + '<div class="pp-sub">' + esc([r.it.category, r.it.description].filter(Boolean).join(' · ')) + (sub ? '<br>' + esc(sub) : '') + (r.prs.length ? '<br><span class="pp-pr">PR: ' + esc(r.prs.join(', ')) + '</span>' : '') + '</div></td>';
        S.cols.forEach(function (c) {
          var x = r.cells[c.key];
          if (!x) { h += '<td class="pp-n mt">·</td>'; return; }
          var tip = 'Required for this lot ' + fmt(x.req) + ' − Issued ' + fmt(x.iss) + ' = Pending ' + fmt(x.pend);
          h += '<td class="pp-n' + (x.pend > 0 ? ' pend' : ' done') + '" title="' + esc(tip) + '">' + (x.pend > 0 ? fmt(x.pend) : '0') + '</td>';
        });
        h += '<td class="pp-n tot">' + fmt(r.total) + '</td>'
          + '<td class="pp-n' + (r.stocked ? (r.stock < 0 ? ' neg' : '') : ' mt') + '" title="' + (r.stocked ? 'Inward − Outward of the Item Master item' : 'Non-stock item: no stock is kept') + '">' + (r.stocked ? fmt(r.stock) : '—') + '</td>'
          + '<td class="pp-n rq' + (r.req > 0 ? ' need' : '') + '">' + fmt(r.req) + '</td>'
          + '<td class="pp-ck">' + (canSel(r) ? '<input type="checkbox" class="ppck" data-id="' + esc(r.id) + '"' + (S.sel.has(r.id) ? ' checked' : '') + '>' : '') + '</td></tr>';
      });
      h += '</tbody><tfoot><tr><td class="pp-nm">TOTAL (' + list.length + ' items)</td>';
      S.cols.forEach(function (c) { h += '<td class="pp-n">' + fmt(r2(sums[c.key])) + '</td>'; });
      h += '<td class="pp-n">' + fmt(r2(sTot)) + '</td><td class="pp-n mt"></td><td class="pp-n">' + fmt(r2(sReq)) + '</td><td></td></tr></tfoot></table></div>';
    }
    h += '<div class="pp-note">Each lot column = quantity still to be ISSUED to that lot (Order Qty of its sheet − Store issues against the lot; a sheet with several lots is shared by the lots\' quantities). Required Qty = Total Qty − Store Stock. Read ' + (S.at ? S.at.toLocaleTimeString() : '') + '.'
      + (S.skipped ? ' ' + S.skipped + ' sheet line(s) have no Store Standard Name (Item Master item) and are not counted.' : '') + '</div>';
    body.innerHTML = h;
    var q = $('ppQ'); if (q && S.keepFocus) { q.focus(); var l = q.value.length; q.setSelectionRange(l, l); S.keepFocus = false; }
  }

  /* ── tick-list popup for the filters ───────────────────────────────────── */
  function closePop() { var p = $('ppPop'); if (p) p.remove(); }
  function openPop(btn, k) {
    closePop();
    var f = FILTERS.filter(function (x) { return x.k === k; })[0]; if (!f) return;
    var counts = new Map();
    S.rows.forEach(function (r) { if (pass(r, k)) { var v = f.get(r); counts.set(v, (counts.get(v) || 0) + 1); } });
    (S.sl[k] ? Array.from(S.sl[k]) : []).forEach(function (v) { if (!counts.has(v)) counts.set(v, 0); });
    var vals = Array.from(counts.keys()).sort(natCmp);
    var p = document.createElement('div'); p.id = 'ppPop'; p.className = 'pp-pop'; p.dataset.k = k;
    p.innerHTML = '<input class="pp-popq" placeholder="Search ' + esc(f.l) + '…" autocomplete="off"><div class="pp-poplist"></div><div class="pp-popf"><button type="button" class="pp-lnk" data-act="popclear">Clear</button><button type="button" class="pp-b" data-act="popdone">Done</button></div>';
    root.appendChild(p);
    var br = btn.getBoundingClientRect(), rr = root.getBoundingClientRect();
    p.style.left = Math.max(8, Math.min(br.left - rr.left, rr.width - 310)) + 'px'; p.style.top = (br.bottom - rr.top + 4) + 'px';
    var paint = function (qv) {
      var sel = S.sl[k] || new Set(), h = '';
      vals.forEach(function (v) {
        if (qv && !(typeof sarvSearchMatch === 'function' ? sarvSearchMatch([v], qv) : v.toLowerCase().indexOf(qv.toLowerCase()) >= 0)) return;
        h += '<label class="pp-opt"><input type="checkbox" data-act="slv" data-k="' + k + '" data-v="' + esc(v) + '"' + (sel.has(v) ? ' checked' : '') + '><span>' + esc(v) + '</span><em>' + counts.get(v) + '</em></label>';
      });
      p.querySelector('.pp-poplist').innerHTML = h || '<div class="pp-empty">Nothing</div>';
    };
    paint(''); var qi = p.querySelector('.pp-popq'); qi.addEventListener('input', function () { paint(qi.value.trim()); }); qi.focus();
  }

  /* ── lot window ────────────────────────────────────────────────────────── */
  function labelOf(k) { return String(k).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_\-]+/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); }); }
  function flat(v, pre, out, depth) {
    if (v == null || v === '') return;
    if (Array.isArray(v)) {
      if (v.every(function (x) { return x == null || typeof x !== 'object'; })) { if (v.length) out.push([pre, v.join(', ')]); return; }
      v.forEach(function (x, i) { flat(x, pre + ' ' + (i + 1), out, depth + 1); });
    } else if (typeof v === 'object') {
      if (depth > 3) return;
      Object.keys(v).forEach(function (k) {
        if (/photo|image|img|base64|signature|thumb|pdf/i.test(k) && typeof v[k] === 'string' && v[k].length > 200) return;
        flat(v[k], pre ? pre + ' › ' + labelOf(k) : labelOf(k), out, depth + 1);
      });
    } else { var s = String(v); if (s.length > 300 || /^data:/i.test(s)) return; out.push([pre, s]); }
  }
  function kv(pairs) {
    return '<table class="pp-kv"><tbody>' + pairs.map(function (p) { return '<tr><th>' + esc(p[0]) + '</th><td>' + esc(p[1]) + '</td></tr>'; }).join('') + '</tbody></table>';
  }
  async function openLot(key) {
    var c = S.cols.filter(function (x) { return x.key === key; })[0]; if (!c) return;
    var ov = document.createElement('div'); ov.id = 'ppLot'; ov.className = 'pp-ov';
    ov.innerHTML = '<div class="pp-dlg"><div class="pp-dh"><b>' + (c.noLot ? 'No lot yet · ' + esc(c.sheets[0].orderNo) : 'Lot ' + esc(c.lotNo)) + '</b><button type="button" class="pp-x" data-act="lotx">×</button></div><div class="pp-db"><div class="pp-empty">Loading…</div></div></div>';
    root.appendChild(ov);
    var box = ov.querySelector('.pp-db'), h = '';
    // sheets this lot is on
    h += '<h4>Trims sheet' + (c.sheets.length > 1 ? 's' : '') + ' on the pipeline</h4>' + kv(c.sheets.reduce(function (a, s, i) {
      a.push(['Order No.' + (c.sheets.length > 1 ? ' ' + (i + 1) : ''), s.orderNo + (s.line ? ' · product ' + s.line : '')]);
      if (s.party) a.push(['Party', s.party]); if (s.brand) a.push(['Brand', s.brand]); a.push(['Sheet status', s.status || '']);
      return a;
    }, []));
    // lot card
    var card = null, designs = [];
    if (!c.noLot && c.card) {
      try {
        var r1 = await SB.from('prl_lots').select('*').eq('id', c.card.id).maybeSingle(); card = r1.data || null;
        var r2x = await SB.from('prl_lot_designs').select('title_label,color_name,target_qty,complete_qty,satin_code,satin_color,sort_order').eq('lot_id', c.card.id).order('sort_order'); designs = r2x.data || [];
      } catch (e) { console.warn('[PLAN] lot card read failed:', e.message || e); }
    }
    if (card) {
      var fixed = [['Lot No.', card.lot_no], ['Order No.', card.order_no], ['Lot date', card.lot_date], ['Unit', card.unit], ['Party', card.party_name], ['Brand', card.brand_name],
        ['Fabric', card.fabric_name], ['Fabric category', card.fabric_category], ['Bed size', card.bed_size], ['Blanket ply', card.blanket_ply], ['Actual weight', card.actual_weight],
        ['Finished size', card.finished_size], ['Satin quality', card.satin_quality], ['Emboss', card.emboss], ['Total designs', card.total_designs], ['Total colors', card.total_colors],
        ['Quantity', card.quantity], ['Packing', card.packing], ['Status', card.status]].filter(function (p) { return p[1] != null && String(p[1]) !== ''; });
      h += '<h4>Printing Lot card · order parameters</h4>' + kv(fixed);
      var oi = []; flat(card.extra && card.extra.src_order_info, '', oi, 0);
      if (oi.length) h += '<h4>Order Info</h4>' + kv(oi);
      if (designs.length) {
        h += '<h4>Designs (' + designs.length + ')</h4><table class="pp-mini"><thead><tr><th>Design</th><th>Colour</th><th>Satin</th><th class="r">Target</th><th class="r">Done</th></tr></thead><tbody>'
          + designs.map(function (d) { return '<tr><td>' + esc(String(d.title_label || '').split(' · ')[0]) + '</td><td>' + esc(d.color_name || '') + '</td><td>' + esc([d.satin_code, d.satin_color].filter(Boolean).join(' - ')) + '</td><td class="r">' + esc(d.target_qty == null ? '' : d.target_qty) + '</td><td class="r">' + esc(d.complete_qty == null ? '' : d.complete_qty) + '</td></tr>'; }).join('') + '</tbody></table>';
      }
      h += '<div style="margin-top:10px"><button type="button" class="pp-b" data-act="openlot" data-lot="' + esc(card.lot_no) + '">Open the Printing Lot card ▸</button></div>';
    } else if (!c.noLot) {
      h += '<div class="pp-note">There is no saved Printing Lot card for lot <b>' + esc(c.lotNo) + '</b> yet: only the Trims sheet above knows this lot.</div>';
    } else {
      h += '<div class="pp-note">This sheet has no lot card linked yet; its requirement is counted here until a lot is generated.</div>';
    }
    // item-wise of this lot
    var its = S.rows.filter(function (r) { return r.cells[key]; });
    h += '<h4>Items of this lot (' + its.length + ')</h4><table class="pp-mini"><thead><tr><th>Item</th><th class="r">Required</th><th class="r">Issued</th><th class="r">Pending</th></tr></thead><tbody>'
      + its.map(function (r) { var x = r.cells[key]; return '<tr><td>' + esc(r.it.name) + '</td><td class="r">' + fmt(x.req) + '</td><td class="r">' + fmt(x.iss) + '</td><td class="r"><b>' + fmt(x.pend) + '</b></td></tr>'; }).join('') + '</tbody></table>';
    box.innerHTML = h;
  }

  /* ── PR, CSV ───────────────────────────────────────────────────────────── */
  async function makePr() {
    var picks = S.rows.filter(function (r) { return S.sel.has(r.id) && r.req > 0; });
    if (!picks.length) return toast('Tick the items to buy first', 'warn');
    if (typeof window.sarvGenerateNewPrFromTrims !== 'function') return toast('The PR form is not available', 'error');
    var lots = {}; picks.forEach(function (r) { S.cols.forEach(function (c) { if (r.cells[c.key] && r.cells[c.key].pend > 0 && !c.noLot) lots[c.lotNo] = 1; }); });
    var lotList = Object.keys(lots);
    var orders = {}; picks.forEach(function (r) { S.cols.forEach(function (c) { if (r.cells[c.key]) c.sheets.forEach(function (s) { orders[s.orderNo] = 1; }); }); });
    var orderList = Object.keys(orders);
    var req = {
      source: 'TRIMS', orderNo: orderList.length === 1 ? orderList[0] : '', lots: lotList,
      items: picks.map(function (r) {
        return { uid: 'PP-' + r.id, itemId: r.id, name: r.it.name, qty: Math.max(1, Math.round(r.req)), finalPoQty: r.total, orderQty: r.total, wastagePct: 0, remark: 'Purchase Planning · Required ' + fmt(r.req) + ' (Total ' + fmt(r.total) + ' − Stock ' + (r.stocked ? fmt(r.stock) : '—') + ')' };
      })
    };
    close();
    var res = await window.sarvGenerateNewPrFromTrims(req);
    if (res && res.ok === false) toast('Could not open the PR: ' + (res.error || ''), 'error');
  }
  function csv() {
    var list = shown(), head = ['Item Name', 'Category', 'Description'].concat(S.cols.map(function (c) { return c.noLot ? 'No lot · ' + c.sheets[0].orderNo : 'Lot ' + c.lotNo; }), ['Total Qty', 'Store Stock', 'Required Qty']);
    var data = [head].concat(list.map(function (r) {
      return [r.it.name, r.it.category || '', r.it.description || ''].concat(S.cols.map(function (c) { return r.cells[c.key] ? r.cells[c.key].pend : ''; }), [r.total, r.stocked ? r.stock : '', r.req]);
    }));
    var txt = '﻿' + data.map(function (row) { return row.map(function (c) { var s = String(c == null ? '' : c); if (/^[=+@-]/.test(s) && isNaN(Number(s))) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }));
    var d = new Date(); a.download = 'Purchase-Planning-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '.csv';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ── shell ─────────────────────────────────────────────────────────────── */
  function css() {
    if ($('ppCss')) return;
    var s = document.createElement('style'); s.id = 'ppCss';
    s.textContent = '#ppRoot{position:fixed;inset:0;z-index:6000;background:#f1f5f9;display:flex;flex-direction:column;font-size:12.5px;color:#0f172a}'
      + '#ppRoot .pp-top{display:flex;align-items:center;gap:12px;background:#0f172a;color:#fff;padding:10px 16px}#ppRoot .pp-top h2{margin:0;font-size:16px;font-weight:800}#ppRoot .pp-top span{color:#94a3b8;font-size:11.5px}'
      + '#ppRoot .pp-close{margin-left:auto;border:1px solid #64748b;background:transparent;color:#fff;border-radius:8px;padding:6px 12px;cursor:pointer;font-weight:700}'
      + '#ppBody{flex:1;overflow:auto;padding:10px 16px 16px;position:relative}'
      + '.pp-bar{background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:8px 10px;margin-bottom:8px}.pp-slrow{display:flex;flex-wrap:wrap;gap:6px}'
      + '.pp-slb{border:1px solid #cbd5e1;background:#fff;border-radius:8px;padding:6px 11px;font-weight:700;font-size:12px;cursor:pointer;color:#334155}.pp-slb.on{background:#eef2ff;border-color:#6366f1;color:#4338ca}.pp-slb b{background:#4338ca;color:#fff;border-radius:99px;padding:0 6px;margin-left:3px}'
      + '.pp-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px;align-items:center}.pp-chip{background:#e0e7ff;color:#3730a3;border-radius:99px;padding:2px 4px 2px 9px;font-size:11px}.pp-chip i{font-style:normal;cursor:pointer;margin-left:5px;padding:0 5px;border-radius:50%}.pp-chip i:hover{background:#c7d2fe}'
      + '.pp-lnk{border:0;background:none;color:#2563eb;font-weight:700;cursor:pointer;font-size:12px}'
      + '.pp-tools{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:8px}.pp-q{flex:1 1 240px;max-width:360px;padding:8px 10px;border:1.5px solid #cbd5e1;border-radius:8px;font-size:13px}.pp-lbl{font-weight:700;color:#475569;display:flex;align-items:center;gap:5px}'
      + '.pp-count{color:#64748b;font-weight:700}.pp-sp{flex:1}.pp-b{border:1px solid #cbd5e1;background:#fff;color:#334155;border-radius:8px;padding:8px 14px;font-weight:800;cursor:pointer}.pp-b.go{background:#16a34a;border-color:#16a34a;color:#fff;font-size:13px;padding:9px 20px}.pp-b:disabled{background:#cbd5e1;border-color:#cbd5e1;color:#fff;cursor:not-allowed}'
      + '.pp-tw{background:#fff;border:1px solid #e2e8f0;border-radius:10px;overflow:auto;max-height:calc(100vh - 230px)}.pp-t{border-collapse:separate;border-spacing:0;font-size:12px;min-width:100%}'
      + '.pp-t th{position:sticky;top:0;background:#1e293b;color:#fff;padding:7px 9px;text-align:center;white-space:nowrap;z-index:2;vertical-align:bottom}.pp-t th small{display:block;font-size:9.5px;font-weight:600;color:#94a3b8}'
      + '.pp-t th.pp-lot{cursor:pointer;background:#334155}.pp-t th.pp-lot:hover{background:#4338ca}.pp-t th.pp-lot small{color:#cbd5e1}'
      + '.pp-t th.pp-tot,.pp-t th.pp-rq{background:#0f766e}.pp-t th.pp-stk{background:#1d4ed8}.pp-t th.pp-ck{background:#16a34a}'
      + '.pp-t td{padding:6px 9px;border-bottom:1px solid #f1f5f9;vertical-align:top}.pp-t tr.sel td{background:#f0fdf4}'
      + '.pp-t .pp-nm{position:sticky;left:0;z-index:1;background:#fff;min-width:260px;max-width:340px;font-weight:700;text-align:left}.pp-t thead .pp-nm{z-index:3;background:#1e293b;text-align:left}.pp-t tr.sel .pp-nm{background:#f0fdf4}'
      + '.pp-n{text-align:right;white-space:nowrap}.pp-n.mt{color:#cbd5e1;text-align:center}.pp-n.pend{color:#b45309;font-weight:800;background:#fffbeb}.pp-n.done{color:#15803d}.pp-n.tot{font-weight:800;background:#ecfdf5}.pp-n.neg{color:#b91c1c;font-weight:800}.pp-n.rq{font-weight:800}.pp-n.rq.need{background:#fee2e2;color:#991b1b}'
      + '.pp-ck{text-align:center;width:48px}.pp-sub{font-size:10.5px;color:#64748b;font-weight:500;white-space:normal}.pp-pr{color:#2563eb;font-weight:700}'
      + '.pp-t tfoot td{position:sticky;bottom:0;background:#e2e8f0;font-weight:800;border-top:2px solid #94a3b8}.pp-t tfoot .pp-nm{background:#e2e8f0}'
      + '.pp-note{color:#64748b;font-size:11.5px;margin-top:8px}.pp-empty{padding:26px;text-align:center;color:#64748b;font-weight:600}.pp-empty.bad{color:#b91c1c}'
      + '.pp-pop{position:absolute;z-index:20;width:300px;background:#fff;border:1px solid #cbd5e1;border-radius:10px;box-shadow:0 12px 34px rgba(15,23,42,.25);padding:8px}.pp-popq{width:100%;box-sizing:border-box;padding:7px 9px;border:1.5px solid #cbd5e1;border-radius:7px;margin-bottom:6px}.pp-poplist{max-height:300px;overflow:auto}'
      + '.pp-opt{display:flex;align-items:center;gap:7px;padding:4px;cursor:pointer;border-radius:5px}.pp-opt:hover{background:#f1f5f9}.pp-opt span{flex:1;font-weight:600}.pp-opt em{font-style:normal;color:#94a3b8;font-size:11px}.pp-popf{display:flex;justify-content:space-between;align-items:center;margin-top:6px}'
      + '.pp-ov{position:absolute;inset:0;background:rgba(15,23,42,.45);display:flex;align-items:center;justify-content:center;z-index:30;padding:14px}.pp-dlg{background:#fff;border-radius:14px;width:min(860px,100%);max-height:88vh;display:flex;flex-direction:column;box-shadow:0 24px 70px rgba(15,23,42,.4)}'
      + '.pp-dh{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #e2e8f0;font-size:15px}.pp-x{border:0;background:#f1f5f9;border-radius:50%;width:30px;height:30px;font-size:18px;cursor:pointer}.pp-db{padding:6px 16px 16px;overflow:auto}.pp-db h4{margin:14px 0 6px;font-size:12.5px;color:#4338ca;text-transform:uppercase;letter-spacing:.03em}'
      + '.pp-kv{width:100%;border-collapse:collapse}.pp-kv th{width:32%;text-align:left;color:#64748b;font-weight:600;padding:4px 8px;border-bottom:1px solid #f1f5f9;vertical-align:top}.pp-kv td{padding:4px 8px;border-bottom:1px solid #f1f5f9;font-weight:600}'
      + '.pp-mini{width:100%;border-collapse:collapse}.pp-mini th{background:#f1f5f9;text-align:left;padding:5px 8px;font-size:11.5px}.pp-mini td{padding:5px 8px;border-bottom:1px solid #f1f5f9}.pp-mini .r{text-align:right}';
    document.head.appendChild(s);
  }
  function close() { closePop(); if (root) root.remove(); root = null; S = null; document.removeEventListener('keydown', onKey, true); }
  function onKey(e) {
    if (e.key !== 'Escape' || !root) return;
    if ($('ppLot')) $('ppLot').remove(); else if ($('ppPop')) closePop(); else close();
    e.stopPropagation();
  }
  var qTimer = 0;
  function onInput(e) {
    var t = e.target;
    if (t.id === 'ppQ') { clearTimeout(qTimer); qTimer = setTimeout(function () { S.q = t.value.trim(); S.keepFocus = true; render(); }, 180); }
  }
  function onChange(e) {
    var t = e.target;
    if (t.id === 'ppOnly') { S.onlyReq = t.checked; render(); }
    else if (t.id === 'ppAll') {
      shown().slice(0, CAP).forEach(function (r) { if (r.req > 0) { if (t.checked) S.sel.add(r.id); else S.sel.delete(r.id); } });
      render();
    } else if (t.classList && t.classList.contains('ppck')) {
      if (t.checked) S.sel.add(t.dataset.id); else S.sel.delete(t.dataset.id);
      render();
    } else if (t.dataset && t.dataset.act === 'slv') {
      var k = t.dataset.k, v = t.dataset.v; if (!S.sl[k]) S.sl[k] = new Set();
      if (t.checked) S.sl[k].add(v); else S.sl[k].delete(v);
      var pop = $('ppPop'), qv = pop ? pop.querySelector('.pp-popq').value : '', sc = pop ? pop.querySelector('.pp-poplist').scrollTop : 0;
      render(); var b = root.querySelector('.pp-slb[data-k="' + k + '"]'); if (b) { openPop(b, k); var p2 = $('ppPop'); if (p2) { var qi = p2.querySelector('.pp-popq'); qi.value = qv; qi.dispatchEvent(new Event('input')); p2.querySelector('.pp-poplist').scrollTop = sc; } }
    }
  }
  function onClick(e) {
    var a = e.target.closest('[data-act]'), t = e.target;
    if (!a) { if ($('ppPop') && !t.closest('#ppPop')) closePop(); return; }
    var act = a.dataset.act;
    if (act === 'close') close();
    else if (act === 'sl') { if ($('ppPop') && $('ppPop').dataset.k === a.dataset.k) closePop(); else openPop(a, a.dataset.k); }
    else if (act === 'slx') { S.sl[a.dataset.k].delete(a.dataset.v); closePop(); render(); }
    else if (act === 'slclear') { S.sl = {}; closePop(); render(); }
    else if (act === 'popclear') { var k = $('ppPop').dataset.k; S.sl[k] = new Set(); closePop(); render(); }
    else if (act === 'popdone') closePop();
    else if (act === 'lot') openLot(a.dataset.k);
    else if (act === 'lotx') { var o = $('ppLot'); if (o) o.remove(); }
    else if (act === 'openlot') window.open('printing-lot.html?lot=' + encodeURIComponent(a.dataset.lot), '_blank');
    else if (act === 'pr') makePr();
    else if (act === 'csv') csv();
    else if (act === 'reload') reload();
  }
  async function reload() {
    var body = $('ppBody'); if (body) body.insertAdjacentHTML('afterbegin', '<div class="pp-empty" id="ppLoad">Reading the sheets, issues and stock…</div>');
    try { await load(); render(); } catch (e) { if ($('ppBody')) $('ppBody').innerHTML = '<div class="pp-empty bad">' + esc((e && e.message) || e) + '</div>'; }
  }

  window.sarvOpenPurchasePlanning = async function () {
    if (!SB_READY) return toast('Please configure the Supabase URL/key', 'warn');
    if (typeof sarvTabVisible === 'function' && !sarvTabVisible(RIGHT)) return toast('Your role does not have access to Purchase Planning', 'warn');
    if (root) return;
    css();
    S = { cols: [], rows: [], sl: {}, q: '', onlyReq: false, sel: new Set(), skipped: 0, openSheets: 0, at: null };
    root = document.createElement('div'); root.id = 'ppRoot';
    root.innerHTML = '<div class="pp-top"><h2>Purchase Planning</h2><span>Trims &amp; Packing Material pipeline · lot by lot</span><button type="button" class="pp-close" data-act="close">Close ✕</button></div><div id="ppBody"><div class="pp-empty">Reading the saved sheets, Store issues and stock…</div></div>';
    document.body.appendChild(root);
    root.addEventListener('click', onClick); root.addEventListener('input', onInput); root.addEventListener('change', onChange);
    document.addEventListener('keydown', onKey, true);
    try { await load(); render(); }
    catch (e) { if ($('ppBody')) $('ppBody').innerHTML = '<div class="pp-empty bad">' + esc((e && e.message) || e) + '</div>'; }
  };
})();
