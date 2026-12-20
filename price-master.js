/* price-master.js (2026-12-19): ERP › Masters › Price Master  (window.sarvOpenPriceMaster, right HOME_PRICE_MASTER, sql/PRICE_MASTER_MIGRATION.sql)

   RATE LIST tab: pick items with several slicers (Category, Make, Size, Material, UOM, GST, Stock) + a search box, then for each item type the
   NEW revised List Price and the Discount %. The table shows what is there now (previous List Price / Discount), the GST from the Item Master and
   the Final Price after discount and GST. ONE Save button saves every changed row as a revision (one rate date for the sheet).
   Under each previous rate a small "Pre-Date" link (the date of the item's last purchase): it opens the last purchases of the item
   (supplier, date of inward, inward no., list price, discount, GST, final rate per piece).
   REVISION HISTORY tab: every revision ever saved, as a Table, a Month view (item x 12 months of a year, how many times and to what it moved)
   and a Year view (item x years). CSV of what is shown.
   Everything is read and written through the token-checked pm_* functions; nothing here touches the Item Master's own rate.
   Loaded LAST in index.html (reads store-core.js globals only when it runs). */
(function () {
  'use strict';
  if (window.sarvOpenPriceMaster) return;
  var RIGHT = 'HOME_PRICE_MASTER', CAP = 300, MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var S = null, root = null;

  /* ── small helpers ───────────────────────────────────────────────────── */
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function num(v) { var n = Number(v); return isFinite(n) ? n : null; }
  function money(v) { return v == null || v === '' ? '—' : '₹' + Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function pct(v) { return v == null ? '—' : (Math.round(Number(v) * 100) / 100) + '%'; }
  function fmtD(d) { var m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '-' + m[2] + '-' + m[1] : (d || ''); }
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function gstOf(it) { return typeof itemGst_ === 'function' ? itemGst_(it) : (num(it.gst_pct) == null ? 18 : num(it.gst_pct)); }
  function finalOf(list, disc, gst) { return list == null ? null : Math.round(list * (1 - (disc || 0) / 100) * (1 + (gst || 0) / 100) * 10000) / 10000; }
  function stockedOf(it) { return !(it && it.track_stock === false); }
  function toast(m, t) { if (typeof showToast === 'function') showToast(m, t || 'success'); }
  function token() { return typeof srsToken_ === 'function' ? srsToken_() : ''; }
  async function rpc(fn, args) {
    var r = await SB.rpc(fn, Object.assign({ p_token: token() }, args || {}));
    if (r.error) {
      if (/could not find the function|does not exist|schema cache/i.test(r.error.message || '')) throw new Error('NOSQL');
      throw r.error;
    }
    var d = r.data || {};
    if (d.success === false) { var e = new Error(d.error || 'ERROR'); e.code = d.error; e.detail = d.detail; throw e; }
    return d;
  }
  var ERR = { NOT_ALLOWED: 'You do not have the Price Master right', NO_SESSION: 'Your login has expired: log in again', FUTURE_DATE: 'The rate date cannot be in the future',
    DATE_TOO_OLD: 'The rate date is too old', BAD_VALUE: 'A price or discount is not valid (discount must be 0 to 100)', DUPLICATE_ITEM: 'An item is on the sheet twice', ITEM_NOT_FOUND: 'An item no longer exists', BAD_DATA: 'The sheet could not be read' };
  function errText(e) {
    if (e && e.message === 'NOSQL') return 'The Price Master is not set up on the server: run sql/PRICE_MASTER_MIGRATION.sql in the Supabase SQL Editor.';
    return ERR[e && e.code] || (e && e.message) || String(e);
  }

  /* ── slicers ─────────────────────────────────────────────────────────── */
  var SLICERS = [
    { k: 'category', l: 'Category', get: function (it) { return String(it.category || '').trim() || '(No Category)'; } },
    { k: 'kind', l: 'Stock', get: function (it) { return stockedOf(it) ? 'Stock item' : 'Non-stock item'; } },
    { k: 'make', l: 'Make / Brand', get: function (it) { return String(it.make || '').trim() || '(none)'; } },
    { k: 'size', l: 'Item Size', get: function (it) { return String(it.item_size || '').trim() || '(none)'; } },
    { k: 'mat', l: 'Material Type', get: function (it) { return String(it.material_type || '').trim() || '(none)'; } },
    { k: 'uom', l: 'UOM', get: function (it) { return String(it.uom || '').trim() || '(none)'; } },
    { k: 'gst', l: 'GST %', get: function (it) { return String(gstOf(it)) + '%'; } }
  ];
  function textOf(it) { return [it.name, it.category, it.description, it.make, it.item_size, it.material_type]; }
  /* Many items share ONE name (MINK BLANKET ROLL x13, BEARING x15 ...): every list shows what tells them apart under the name. An item that the
     catalog does not hold (or an old revision of a deleted one) is built from the fields the server sent, so the slicers still apply to it. */
  function ghost(r) {
    return { id: r.itemId, name: r.name, category: r.category, uom: r.uom, description: r.desc, make: r.make, item_size: r.size, gst_pct: r.gst };
  }
  function itemOf(r) { return S.byId.get(String(r.itemId)) || ghost(r); }
  function subOf(it) {
    var seen = {}, bits = [];
    [it.description, it.make, it.item_size, it.material_type].forEach(function (v) {
      v = String(v == null ? '' : v).trim();
      if (v && v.toUpperCase() !== 'NA' && !seen[v.toUpperCase()]) { seen[v.toUpperCase()] = 1; bits.push(v); }
    });
    return bits.join(' · ');
  }
  function nameCell(name, it) { var s = subOf(it); return esc(name) + (s ? '<div class="pm-sub">' + esc(s) + '</div>' : ''); }
  function pass(it, exceptKey) {
    var q = S.q;
    if (q && !(typeof sarvSearchMatch === 'function' ? sarvSearchMatch(textOf(it), q) : textOf(it).join(' ').toLowerCase().indexOf(q.toLowerCase()) >= 0)) return false;
    for (var i = 0; i < SLICERS.length; i++) {
      var sl = SLICERS[i], sel = S.sl[sl.k];
      if (sl.k === exceptKey || !sel || !sel.size) continue;
      if (!sel.has(sl.get(it))) return false;
    }
    return true;
  }
  function filtered() { return S.items.filter(function (it) { return pass(it, null); }); }
  function slicerBarHtml() {
    var h = '';
    SLICERS.forEach(function (sl) {
      var n = S.sl[sl.k] ? S.sl[sl.k].size : 0;
      h += '<button type="button" class="pm-slb' + (n ? ' on' : '') + '" data-act="sl" data-k="' + sl.k + '">' + esc(sl.l) + (n ? ' <b>' + n + '</b>' : '') + ' ▾</button>';
    });
    var chips = '';
    SLICERS.forEach(function (sl) {
      (S.sl[sl.k] ? Array.from(S.sl[sl.k]) : []).forEach(function (v) {
        chips += '<span class="pm-chip">' + esc(sl.l) + ': <b>' + esc(v) + '</b><i data-act="slx" data-k="' + sl.k + '" data-v="' + esc(v) + '">×</i></span>';
      });
    });
    if (chips) chips += '<button type="button" class="pm-lnk" data-act="slclear">Clear all</button>';
    return '<div class="pm-slrow">' + h + '</div>' + (chips ? '<div class="pm-chips">' + chips + '</div>' : '');
  }
  function closePop() { var p = $('pmPop'); if (p) p.remove(); }
  function openPop(btn, k) {
    closePop();
    var sl = SLICERS.filter(function (s) { return s.k === k; })[0]; if (!sl) return;
    var counts = new Map();
    S.items.forEach(function (it) { if (pass(it, k)) { var v = sl.get(it); counts.set(v, (counts.get(v) || 0) + 1); } });
    (S.sl[k] ? Array.from(S.sl[k]) : []).forEach(function (v) { if (!counts.has(v)) counts.set(v, 0); });
    var vals = Array.from(counts.keys()).sort(function (a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }); });
    var p = document.createElement('div'); p.id = 'pmPop'; p.className = 'pm-pop'; p.dataset.k = k;
    p.innerHTML = '<input class="pm-popq" placeholder="Search ' + esc(sl.l) + '..." autocomplete="off"><div class="pm-poplist"></div><div class="pm-popf"><button type="button" class="pm-lnk" data-act="popclear">Clear</button><button type="button" class="pm-b" data-act="popdone">Done</button></div>';
    root.appendChild(p);
    var r = btn.getBoundingClientRect(), rr = root.getBoundingClientRect();
    p.style.left = Math.max(8, Math.min(r.left - rr.left, rr.width - 300)) + 'px'; p.style.top = (r.bottom - rr.top + 4) + 'px';
    var list = p.querySelector('.pm-poplist'), q = p.querySelector('.pm-popq');
    function paint() {
      var t = q.value.trim().toLowerCase(), h = '';
      vals.forEach(function (v) {
        if (t && String(v).toLowerCase().indexOf(t) < 0) return;
        var on = S.sl[k] && S.sl[k].has(v);
        h += '<label class="pm-opt"><input type="checkbox" data-act="slv" data-k="' + k + '" data-v="' + esc(v) + '"' + (on ? ' checked' : '') + '><span>' + esc(v) + '</span><em>' + counts.get(v) + '</em></label>';
      });
      list.innerHTML = h || '<div class="pm-empty">Nothing</div>';
    }
    q.addEventListener('input', paint); paint(); setTimeout(function () { q.focus(); }, 0);
  }

  /* ── rate list ───────────────────────────────────────────────────────── */
  function prevOf(it) {   // what is there now: the Price Master's rate, else the LAST PURCHASE (Inward or Inward NB), else the Item Master's rate
    var id = String(it.id), m = S.pm.get(id), lb = S.lastBuy.get(id);
    if (m) return { list: m.list, disc: m.disc, gst: m.gst, final: m.final, date: m.date, count: m.count, src: 'PM' };
    if (lb && lb.list > 0) return { list: lb.list, disc: lb.disc || 0, gst: lb.gst == null ? gstOf(it) : lb.gst, final: lb.final, date: lb.date, count: 0, src: 'LB', type: lb.type, supplier: lb.supplier };
    var r = num(it.rate);
    return r > 0 ? { list: r, disc: 0, gst: gstOf(it), final: finalOf(r, 0, gstOf(it)), date: null, count: 0, src: 'IM' } : { list: null, disc: 0, gst: gstOf(it), final: null, date: null, count: 0, src: '' };
  }
  function calc(it) {   // the row as typed: {changed, list, disc, final, bad}
    var id = String(it.id), e = S.edits.get(id) || {}, p = prevOf(it), gst = gstOf(it);
    var ls = e.list == null ? '' : String(e.list).trim(), ds = e.disc == null ? '' : String(e.disc).trim();
    var list = ls !== '' ? num(ls) : p.list, disc = ds !== '' ? num(ds) : p.disc;
    var bad = (ls !== '' && (list == null || list < 0)) || (ds !== '' && (disc == null || disc < 0 || disc > 100));
    var fin = bad || list == null ? null : finalOf(list, disc || 0, gst);
    var m = S.pm.get(id), changed = false;
    if (!bad && list != null) changed = m ? (list !== m.list || (disc || 0) !== m.disc) : (ls !== '' || (ds !== '' && (disc || 0) !== (p.disc || 0)));
    return { changed: changed, list: list, disc: disc || 0, final: fin, bad: bad, prev: p, gst: gst, ls: ls, ds: ds };
  }
  function changeHtml(c) {
    if (c.final == null || c.prev.final == null || !c.changed) return '';
    var d = c.final - c.prev.final; if (Math.abs(d) < 0.00005) return '';
    var pc = c.prev.final ? d / c.prev.final * 100 : null;
    return '<div class="pm-chg ' + (d > 0 ? 'up' : 'dn') + '">' + (d > 0 ? '▲ +' : '▼ ') + (Math.round(d * 100) / 100) + (pc == null ? '' : ' (' + (pc > 0 ? '+' : '') + (Math.round(pc * 10) / 10) + '%)') + '</div>';
  }
  function rowHtml(it, i) {
    var id = String(it.id), c = calc(it), p = c.prev, e = S.edits.get(id) || {};
    var lb = S.lastBuy.get(id);
    var pre = lb === undefined ? '<span class="pm-pre dim">Pre-Date …</span>' : lb ? '<a class="pm-pre" data-act="buy" data-id="' + id + '" title="Last purchases of this item">Pre-Date ' + esc(fmtD(lb.date)) + '</a>' : '<span class="pm-pre dim" title="This item has not been bought yet">no purchase yet</span>';
    var src = p.src === 'PM' ? '<div class="pm-sub">Rate of ' + esc(fmtD(p.date)) + (p.count > 1 ? ' · revised ' + p.count + ' times' : '') + '</div>' + (lb && lb.list > 0 ? '<div class="pm-sub">Last purchase ' + money(lb.list) + (lb.disc ? ' − ' + pct(lb.disc) : '') + '</div>' : '')
      : p.src === 'LB' ? '<div class="pm-sub">Last purchase rate · ' + esc(p.type || 'INWARD') + (p.supplier ? ' · ' + esc(p.supplier) : '') + '</div>'
      : p.src === 'IM' ? '<div class="pm-sub">from Item Master</div>' : '';
    return '<tr data-id="' + id + '" class="' + (c.changed ? 'chg' : '') + (c.bad ? ' bad' : '') + '">'
      + '<td class="c">' + (i + 1) + '</td>'
      + '<td class="nm">' + esc(it.name) + (stockedOf(it) ? '' : ' <span class="pm-tag">NO STOCK</span>') + '<div class="pm-sub">' + esc([it.description, it.make, it.item_size].filter(function (x) { return x && String(x).toUpperCase() !== 'NA'; }).join(' · ')) + '</div></td>'
      + '<td>' + esc(it.category || '—') + '</td><td class="c">' + esc(it.uom || '') + '</td>'
      + '<td class="r">' + money(p.list) + src + pre + '</td>'
      + '<td class="c">' + (p.list == null ? '—' : pct(p.disc)) + '</td>'
      + '<td class="in"><input class="pm-in" type="number" min="0" step="any" inputmode="decimal" data-f="list" value="' + esc(e.list == null ? '' : e.list) + '" placeholder="New price"></td>'
      + '<td class="in"><input class="pm-in dsc" type="number" min="0" max="100" step="any" inputmode="decimal" data-f="disc" value="' + esc(e.disc == null ? '' : e.disc) + '" placeholder="' + esc(p.disc || 0) + '"></td>'
      + '<td class="c">' + pct(c.gst) + '</td>'
      + '<td class="r fin">' + (c.final == null ? '—' : '<b>' + money(c.final) + '</b>') + changeHtml(c) + '</td></tr>';
  }
  function repaintRow(tr) {
    var it = S.byId.get(tr.dataset.id); if (!it) return;
    var c = calc(it);
    tr.classList.toggle('chg', c.changed); tr.classList.toggle('bad', c.bad);
    tr.querySelector('.fin').innerHTML = (c.final == null ? '—' : '<b>' + money(c.final) + '</b>') + changeHtml(c);
    saveBar();
  }
  function changedRows() { return S.items.filter(function (it) { return S.edits.has(String(it.id)) && calc(it).changed; }); }
  function saveBar() {
    var n = changedRows().length, b = $('pmSave'), t = $('pmChgN');
    if (b) { b.disabled = !n || S.saving; b.textContent = S.saving ? 'Saving…' : (n ? 'Save ' + n + ' rate' + (n > 1 ? 's' : '') : 'Save'); }
    if (t) t.textContent = n ? n + ' changed' : 'Nothing changed yet';
  }
  function renderRates() {
    var rows = filtered(), shown = rows.slice(0, CAP);
    $('pmBody').innerHTML = '<div class="pm-bar">' + slicerBarHtml() + '</div>'
      + '<div class="pm-tools"><input id="pmQ" class="pm-q" placeholder="Search item name, make, size…" value="' + esc(S.q) + '" autocomplete="off">'
      + '<label class="pm-lbl">Rate date <input type="date" id="pmDate" value="' + esc(S.date) + '" max="' + esc(todayStr()) + '"></label>'
      + '<span class="pm-count">' + rows.length + ' of ' + S.items.length + ' items' + (rows.length > CAP ? ' (first ' + CAP + ' shown: narrow with the slicers)' : '') + '</span>'
      + '<span class="pm-sp"></span><span id="pmChgN" class="pm-count"></span><button type="button" class="pm-b go" id="pmSave" data-act="save">Save</button></div>'
      + '<div class="pm-tw"><table class="pm-t"><thead><tr><th class="c">#</th><th>Item Name</th><th>Category</th><th class="c">UOM</th><th class="r">Previous List Price</th><th class="c">Previous Disc %</th><th>New Revised List Price</th><th>Discount %</th><th class="c">GST % (Item Master)</th><th class="r">Final Price (after discount + GST)</th></tr></thead><tbody id="pmRows">'
      + (shown.length ? shown.map(rowHtml).join('') : '<tr><td colspan="10" class="pm-empty">No item matches. Change the slicers or the search.</td></tr>') + '</tbody></table></div>'
      + '<div class="pm-note">Type the new List Price and (if any) the Discount %: only the rows you change are saved, each as a revision with the rate date above. The Discount box starts empty and keeps the previous discount; type 0 to remove it.</div>';
    saveBar(); loadLastBuy(shown);
    var q = $('pmQ'); if (q && S.keepFocus) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); S.keepFocus = false; }
  }
  async function loadLastBuy(rows) {
    var ids = rows.map(function (it) { return String(it.id); }).filter(function (id) { return !S.lastBuy.has(id); });
    for (var i = 0; i < ids.length; i += 300) {
      var chunk = ids.slice(i, i + 300);
      try {
        var d = await rpc('pm_last_buy', { p_ids: chunk }), got = {};
        (d.rows || []).forEach(function (r) { got[r.itemId] = r; });
        chunk.forEach(function (id) { S.lastBuy.set(id, got[id] || ''); });
      } catch (e) { chunk.forEach(function (id) { if (!S.lastBuy.has(id)) S.lastBuy.set(id, ''); }); break; }
      paintPre(chunk);
    }
  }
  function paintPre(ids) {   // the last purchase arrived: redraw those rows (the previous price may now come from it); not the row being typed in
    ids.forEach(function (id) {
      var tr = $('pmRows') && $('pmRows').querySelector('tr[data-id="' + id + '"]'), it = S.byId.get(id); if (!tr || !it) return;
      if (tr.contains(document.activeElement)) return;
      var tmp = document.createElement('tbody'); tmp.innerHTML = rowHtml(it, (parseInt(tr.children[0].textContent, 10) || 1) - 1);
      tr.replaceWith(tmp.firstElementChild);
    });
    saveBar();
  }
  async function save() {
    if (S.saving) return;
    var rows = changedRows(); if (!rows.length) return;
    if (rows.some(function (it) { return calc(it).bad; })) return toast('A price or discount is not valid', 'error');
    var date = ($('pmDate') || {}).value || todayStr();
    S.saving = true; saveBar();
    try {
      var d = await rpc('pm_save', { p_date: date, p_rows: rows.map(function (it) { var c = calc(it); return { itemId: it.id, list: c.list, discount: c.disc }; }) });
      (d.rows || []).forEach(function (r) { S.pm.set(String(r.itemId), r); S.edits.delete(String(r.itemId)); });
      S.hist = null;   // the history is read again when it is opened
      toast('Saved ' + d.saved + ' rate' + (d.saved === 1 ? '' : 's') + (d.skipped ? ' (' + d.skipped + ' unchanged)' : '') + ' · rate date ' + fmtD(date));
    } catch (e) { toast(errText(e), 'error'); }
    S.saving = false; render();
  }

  /* ── Pre-Date popup: the last purchases of one item ───────────────────── */
  async function showBuy(id) {
    var it = S.byId.get(id); if (!it) return;
    var ov = document.createElement('div'); ov.className = 'pm-ov2'; ov.id = 'pmBuy';
    ov.innerHTML = '<div class="pm-dlg"><div class="pm-dh"><b>Last purchase of ' + esc(it.name) + '</b><button type="button" class="pm-x" data-act="buyx">×</button></div><div class="pm-db" id="pmBuyBody">Loading…</div></div>';
    root.appendChild(ov);
    try {
      var d = await rpc('pm_purchases', { p_item: id, p_limit: 5 }), rows = d.rows || [];
      $('pmBuyBody').innerHTML = rows.length
        ? '<div class="pm-tw"><table class="pm-t"><thead><tr><th>Supplier Name</th><th class="c">Date of Inward</th><th>Inward No.</th><th class="r">List Price</th><th class="c">Discount</th><th class="c">GST</th><th class="r">Final Rate per piece</th></tr></thead><tbody>'
          + rows.map(function (r, i) { return '<tr' + (i === 0 ? ' class="chg"' : '') + '><td>' + esc(r.supplier || '—') + '</td><td class="c">' + esc(fmtD(r.date)) + '</td><td>' + esc(r.no || '') + '</td><td class="r">' + money(r.list) + '</td><td class="c">' + pct(r.disc) + '</td><td class="c">' + pct(r.gst) + '</td><td class="r"><b>' + money(r.final) + '</b>' + (r.uom ? ' <span class="pm-sub">/ ' + esc(r.uom) + '</span>' : '') + '</td></tr>'; }).join('')
          + '</tbody></table></div><div class="pm-note">The first row is the last purchase. Final Rate = List Price − Discount, then + GST. Cancelled bills and Issue Returns are not counted.</div>'
        : '<div class="pm-empty">This item has not been bought yet.</div>';
    } catch (e) { $('pmBuyBody').innerHTML = '<div class="pm-empty bad">' + esc(errText(e)) + '</div>'; }
  }

  /* ── revision history ─────────────────────────────────────────────────── */
  function histRows() {
    var from = S.hFrom, to = S.hTo;
    return (S.hist || []).filter(function (r) {
      return pass(itemOf(r), null);
    });
  }
  function inRange(r) { return (!S.hFrom || r.date >= S.hFrom) && (!S.hTo || r.date <= S.hTo); }
  function tableView(rows) {
    rows = rows.filter(inRange);
    var h = '<div class="pm-tw"><table class="pm-t"><thead><tr><th class="c">Rate date</th><th>Item Name</th><th>Category</th><th class="r">Old List</th><th class="r">New List</th><th class="c">List change</th><th class="c">Old Disc</th><th class="c">New Disc</th><th class="c">GST</th><th class="r">Old Final</th><th class="r">New Final</th><th>By</th></tr></thead><tbody>';
    rows.slice(0, 1500).forEach(function (r) {
      var ch = r.oldList ? (r.newList - r.oldList) / r.oldList * 100 : null;
      h += '<tr><td class="c">' + esc(fmtD(r.date)) + '</td><td class="nm">' + nameCell(r.name, itemOf(r)) + '</td><td>' + esc(r.category || '—') + '</td><td class="r">' + money(r.oldList) + '</td><td class="r"><b>' + money(r.newList) + '</b></td>'
        + '<td class="c">' + (ch == null ? '—' : '<span class="pm-chg ' + (ch > 0 ? 'up' : ch < 0 ? 'dn' : '') + '">' + (ch > 0 ? '▲ +' : ch < 0 ? '▼ ' : '') + (Math.round(ch * 10) / 10) + '%</span>') + '</td>'
        + '<td class="c">' + (r.oldDisc == null ? '—' : pct(r.oldDisc)) + '</td><td class="c">' + pct(r.newDisc) + '</td><td class="c">' + pct(r.gst) + '</td><td class="r">' + money(r.oldFinal) + '</td><td class="r"><b>' + money(r.newFinal) + '</b></td><td>' + esc(r.by || '') + '</td></tr>';
    });
    if (!rows.length) h += '<tr><td colspan="12" class="pm-empty">No revision in these dates for the selected items.</td></tr>';
    return { html: h + '</tbody></table></div>' + (rows.length > 1500 ? '<div class="pm-note">First 1500 of ' + rows.length + ' shown: narrow the dates or the slicers (the CSV has all of them).</div>' : ''),
      csv: [['Rate date', 'Item', 'Category', 'Old List', 'New List', 'Old Discount %', 'New Discount %', 'GST %', 'Old Final', 'New Final', 'By']].concat(rows.map(function (r) { return [fmtD(r.date), r.name, r.category || '', r.oldList == null ? '' : r.oldList, r.newList, r.oldDisc == null ? '' : r.oldDisc, r.newDisc, r.gst, r.oldFinal == null ? '' : r.oldFinal, r.newFinal, r.by || '']; })) };
  }
  function groupBy(rows, keyFn) {   // item -> bucket -> [revisions] (oldest first)
    var items = new Map();
    rows.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id; }).forEach(function (r) {
      var id = String(r.itemId); if (!items.has(id)) items.set(id, { name: r.name, category: r.category, it: itemOf(r), b: new Map(), all: [] });
      var o = items.get(id), k = keyFn(r); if (!o.b.has(k)) o.b.set(k, []); o.b.get(k).push(r); o.all.push(r);
    });
    return Array.from(items.values()).sort(function (a, b) { return String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: 'base' }); });
  }
  function cellHtml(list) {
    if (!list || !list.length) return '<td class="c mt"></td>';
    var last = list[list.length - 1], tip = list.map(function (r) { return fmtD(r.date) + ': list ' + (r.oldList == null ? '—' : Math.round(r.oldList * 100) / 100) + ' → ' + Math.round(r.newList * 100) / 100 + ', discount ' + r.newDisc + '%, final ' + (r.oldFinal == null ? '—' : Math.round(r.oldFinal * 100) / 100) + ' → ' + Math.round(r.newFinal * 100) / 100; }).join('\n');
    return '<td class="c mc c' + Math.min(list.length, 4) + '" title="' + esc(tip) + '"><b>' + money(last.newFinal) + '</b>' + (list.length > 1 ? '<span class="pm-x2">×' + list.length + '</span>' : '') + '</td>';
  }
  function monthView(rows) {
    var years = Array.from(new Set((S.hist || []).map(function (r) { return String(r.date).slice(0, 4); }))).sort().reverse();
    if (!S.hYear || years.indexOf(S.hYear) < 0) S.hYear = years.indexOf(String(new Date().getFullYear())) >= 0 ? String(new Date().getFullYear()) : (years[0] || String(new Date().getFullYear()));
    var yr = rows.filter(function (r) { return String(r.date).slice(0, 4) === S.hYear; });
    var g = groupBy(yr, function (r) { return String(r.date).slice(5, 7); });
    var h = '<div class="pm-tw"><table class="pm-t pm-m"><thead><tr><th>Item Name</th><th>Category</th>' + MONTHS.map(function (m) { return '<th class="c">' + m + '</th>'; }).join('') + '<th class="c">Revisions</th><th class="c">Year: first → last final</th></tr></thead><tbody>', csv = [['Item', 'Category'].concat(MONTHS.map(function (m) { return m + ' ' + S.hYear; }), ['Revisions'])];
    g.forEach(function (o) {
      var first = o.all[0], last = o.all[o.all.length - 1], moved = first.oldFinal != null ? ((last.newFinal - first.oldFinal) / first.oldFinal * 100) : null;
      h += '<tr><td class="nm">' + nameCell(o.name, o.it) + '</td><td>' + esc(o.category || '—') + '</td>';
      var line = [o.name, o.category || ''];
      for (var m = 1; m <= 12; m++) { var l = o.b.get(String(m).padStart(2, '0')); h += cellHtml(l); line.push(l ? l[l.length - 1].newFinal + (l.length > 1 ? ' (x' + l.length + ')' : '') : ''); }
      line.push(o.all.length);
      h += '<td class="c"><b>' + o.all.length + '</b></td><td class="c">' + (first.oldFinal == null ? '' : money(first.oldFinal) + ' → ') + money(last.newFinal) + (moved == null ? '' : ' <span class="pm-chg ' + (moved > 0 ? 'up' : moved < 0 ? 'dn' : '') + '">' + (moved > 0 ? '+' : '') + (Math.round(moved * 10) / 10) + '%</span>') + '</td></tr>';
      csv.push(line);
    });
    if (!g.length) h += '<tr><td colspan="16" class="pm-empty">No revision in ' + esc(S.hYear) + ' for the selected items.</td></tr>';
    return { html: h + '</tbody></table></div><div class="pm-note">Each box is the LAST Final Price of that month, <b>×2</b> = revised twice in the month; point at a box to see every revision of it.</div>', csv: csv, years: years };
  }
  function yearView(rows) {
    var years = Array.from(new Set(rows.map(function (r) { return String(r.date).slice(0, 4); }))).sort();
    var g = groupBy(rows, function (r) { return String(r.date).slice(0, 4); });
    var h = '<div class="pm-tw"><table class="pm-t pm-m"><thead><tr><th>Item Name</th><th>Category</th>' + years.map(function (y) { return '<th class="c">' + y + '</th>'; }).join('') + '<th class="c">Revisions</th></tr></thead><tbody>', csv = [['Item', 'Category'].concat(years, ['Revisions'])];
    g.forEach(function (o) {
      h += '<tr><td class="nm">' + nameCell(o.name, o.it) + '</td><td>' + esc(o.category || '—') + '</td>';
      var line = [o.name, o.category || ''];
      years.forEach(function (y) { var l = o.b.get(y); h += cellHtml(l); line.push(l ? l[l.length - 1].newFinal + (l.length > 1 ? ' (x' + l.length + ')' : '') : ''); });
      line.push(o.all.length); csv.push(line);
      h += '<td class="c"><b>' + o.all.length + '</b></td></tr>';
    });
    if (!g.length) h += '<tr><td colspan="' + (years.length + 3) + '" class="pm-empty">No revision yet for the selected items.</td></tr>';
    return { html: h + '</tbody></table></div><div class="pm-note">Each box is the LAST Final Price of that year, <b>×3</b> = revised three times in the year.</div>', csv: csv };
  }
  /* THIS MONTH / PREVIOUS MONTH: item x every date of one month: the rate the item had on each date (carried forward from the last revision on or
     before that date; a date with a revision is highlighted, hover = the revision(s) of that date). */
  function ymOf(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  function ymShift(ym, n) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n, d = new Date(y, m, 1); return ymOf(d); }
  function ymLabel(ym) { return MONTHS[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4); }
  function dayView(rows) {
    var ym = S.hMonth, first = ym + '-01', end = ym + '-31', mode = S.hMode, NL = String.fromCharCode(10);
    var val = function (e) { return mode === 'list' ? e.list : mode === 'disc' ? e.disc : e.final; };
    var pval = function (e) { return mode === 'list' ? e.pl : mode === 'disc' ? e.pd : e.pf; };
    var fmt = function (v) { return v == null ? '' : mode === 'disc' ? (Math.round(v * 100) / 100) + '%' : (Math.round(v * 100) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
    var r2 = function (v) { return v == null ? '—' : Math.round(v * 100) / 100; };
    // events of the month: every PURCHASE (Inward / Inward NB, from the server) + every rate TYPED on the Price Master; the colour compares the
    // final price with the item's previous one (red = dearer, yellow = cheaper, green = the same, blue = the first one on record)
    var ev = [];
    (S.pts[ym] || []).forEach(function (p) {
      if (!pass(itemOf(p), null)) return;
      ev.push({ id: String(p.itemId), it: itemOf(p), name: p.name, category: p.category, date: p.date, kind: 'P', list: p.list, disc: p.disc, gst: p.gst, final: p.final, pl: p.prevList, pd: p.prevDisc, pf: p.prevFinal, no: p.no, supplier: p.supplier, type: p.type });
    });
    rows.forEach(function (r) {
      if (r.source === 'INWARD' || r.date < first || r.date > end) return;   // the purchases come from pm_points, not from the imported revisions
      ev.push({ id: String(r.itemId), it: itemOf(r), name: r.name, category: r.category, date: r.date, kind: 'R', list: r.newList, disc: r.newDisc, gst: r.gst, final: r.newFinal, pl: r.oldList, pd: r.oldDisc, pf: r.oldFinal, by: r.by, rid: r.id });
    });
    var per = new Map();
    ev.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.kind === b.kind ? (a.rid || 0) - (b.rid || 0) : (a.kind === 'P' ? -1 : 1)); });
    ev.forEach(function (e) { if (!per.has(e.id)) per.set(e.id, { name: e.name, category: e.category, it: e.it, ev: [] }); per.get(e.id).ev.push(e); });
    var items = Array.from(per.values()).sort(function (a, b) { return String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: 'base' }); });
    var dates = Array.from(new Set(ev.map(function (e) { return e.date; }))).sort();
    var dlab = function (d) { return d.slice(8, 10) + '-' + d.slice(5, 7); };
    var cls = function (e) { if (e.pf == null) return 'dfirst'; var d = (e.final || 0) - e.pf; return d > 0.00005 ? 'dred' : d < -0.00005 ? 'dyel' : 'dgrn'; };
    var head = '<tr><th>Item Name</th><th>Category</th><th class="c">Rate before ' + esc(ymLabel(ym)) + '</th>' + dates.map(function (d) { return '<th class="c pm-dh2">' + dlab(d) + '</th>'; }).join('') + '<th class="c">Purchases / revisions</th></tr>';
    var csv = [['Item', 'Category', 'Rate before ' + ymLabel(ym)].concat(dates.map(dlab), ['Entries in month'])];
    var h = '', nev = 0, cnt = { dred: 0, dyel: 0, dgrn: 0, dfirst: 0 };
    items.forEach(function (o) {
      var line = [o.name, o.category || '', fmt(pval(o.ev[0]))];
      nev += o.ev.length;
      h += '<tr><td class="nm">' + nameCell(o.name, o.it) + '</td><td>' + esc(o.category || '—') + '</td><td class="c pm-dcell">' + (pval(o.ev[0]) == null ? '<span class="mt">—</span>' : fmt(pval(o.ev[0]))) + '</td>';
      // the entries of each date column; an ANIMATED LINE joins two boxes of the item across the empty dates between them, coloured by the change
      // at the NEXT box (red = dearer, yellow = cheaper, green = same)
      var cols = dates.map(function (ds) { var x = o.ev.filter(function (e) { return e.date === ds; }); return x.length ? { es: x, last: x[x.length - 1] } : null; });
      var LK = { dred: 'lk-red', dyel: 'lk-yel', dgrn: 'lk-grn', dfirst: 'lk-grn' };
      dates.forEach(function (ds, k) {
        var es = cols[k] ? cols[k].es : [];
        if (!es.length) {
          var pk = -1, nk = -1, x;
          for (x = k - 1; x >= 0; x--) if (cols[x]) { pk = x; break; }
          for (x = k + 1; x < cols.length; x++) if (cols[x]) { nk = x; break; }
          h += (pk >= 0 && nk >= 0) ? '<td class="c pm-dcell pm-link ' + LK[cls(cols[nk].last)] + (k === nk - 1 ? ' pm-end' : '') + '"></td>' : '<td class="c pm-dcell"></td>';
          line.push(''); return;
        }
        var lastE = es[es.length - 1], c = cls(lastE); cnt[c]++;
        var adj = k > 0 && cols[k - 1] ? ' pm-adj ' + LK[c] : '';   // two boxes side by side: a short arrow at the left edge of this one
        var tip = es.map(function (e) {
          return fmtD(e.date) + (e.kind === 'P' ? ' · ' + (e.type || 'INWARD') + ' ' + (e.no || '') + (e.supplier ? ' · ' + e.supplier : '') : ' · rate typed by ' + (e.by || ''))
            + NL + '   list ' + r2(e.pl) + ' → ' + r2(e.list) + ', discount ' + (e.pd == null ? '—' : e.pd + '%') + ' → ' + e.disc + '%, GST ' + e.gst + '%, final ' + r2(e.pf) + ' → ' + r2(e.final);
        }).join(NL);
        var shown = fmt(val(lastE));
        h += '<td class="c pm-dcell ' + c + adj + '" title="' + esc(tip) + '">' + shown + (es.length > 1 ? '<span class="pm-x2">×' + es.length + '</span>' : '') + '</td>';
        line.push(shown);
      });
      h += '<td class="c"><b>' + o.ev.length + '</b></td></tr>'; line.push(o.ev.length); csv.push(line);
    });
    var title = '<div class="pm-mhead"><b>' + esc(ymLabel(ym)) + '</b> · ' + items.length + ' item' + (items.length === 1 ? '' : 's') + ' · ' + nev + ' purchase' + (nev === 1 ? '' : 's') + ' / revision' + (nev === 1 ? '' : 's') + ' on ' + dates.length + ' date' + (dates.length === 1 ? '' : 's') + '</div>'
      + '<div class="pm-legend"><span class="pm-lg dred">Red = dearer than before (' + cnt.dred + ')</span><span class="pm-lg dyel">Yellow = cheaper (' + cnt.dyel + ')</span><span class="pm-lg dgrn">Green = same rate (' + cnt.dgrn + ')</span><span class="pm-lg dfirst">Blue = first rate on record (' + cnt.dfirst + ')</span><span class="pm-lg" style="background:#f1f5f9;color:#334155">The moving line joins the boxes of an item: its colour = the change at the next box</span></div>';
    return { html: title + '<div class="pm-tw"><table class="pm-t pm-day"><thead>' + head + '</thead><tbody>' + (h || '<tr><td colspan="' + (dates.length + 5) + '" class="pm-empty">No purchase and no rate revision in ' + esc(ymLabel(ym)) + ' for the selected items.</td></tr>') + '</tbody></table></div>'
      + '<div class="pm-note">Only the dates on which the item was PURCHASED (Inward or Inward NB) or its rate was typed on the Price Master are shown. The colour compares the final price (after discount and GST) with the item\'s previous purchase / rate; the figure shown follows the "Show" box. Point at a box for the supplier, the Inward no. and the old and new list price, discount, GST and final.</div>', csv: csv };
  }
  async function loadPts(ym) {
    $('pmBody').innerHTML = '<div class="pm-empty">Loading the purchases of ' + esc(ymLabel(ym)) + '…</div>';
    try {
      var y = +ym.slice(0, 4), m = +ym.slice(5, 7), dim = new Date(y, m, 0).getDate();
      var d = await rpc('pm_points', { p_from: ym + '-01', p_to: ym + '-' + String(dim).padStart(2, '0') });
      S.pts[ym] = d.rows || [];
    } catch (e) { $('pmBody').innerHTML = '<div class="pm-empty bad">' + esc(errText(e)) + (e && e.message === 'NOSQL' ? '' : ' <button type="button" class="pm-b" data-act="hreload">Try again</button>') + '</div>'; return false; }
    return true;
  }
  async function loadHist(force) {
    if (S.hist && !force) return;
    $('pmBody').innerHTML = '<div class="pm-empty">Loading the revision history…</div>';
    try { var d = await rpc('pm_history', { p_from: null, p_to: null, p_item: null }); S.hist = d.rows || []; S.histCapped = !!d.capped; }
    catch (e) { S.hist = null; $('pmBody').innerHTML = '<div class="pm-empty bad">' + esc(errText(e)) + '</div>'; throw e; }
  }
  function renderHist() {
    if (S.hview === 'day' && !S.pts[S.hMonth]) { loadPts(S.hMonth).then(function (ok) { if (ok && S && S.tab === 'hist') renderHist(); }); return; }
    var rows = histRows(), v = S.hview, out = v === 'day' ? dayView(rows) : v === 'month' ? monthView(rows) : v === 'year' ? yearView(rows) : tableView(rows);
    S.csv = out.csv;
    var yrSel = v === 'month' ? '<label class="pm-lbl">Year <select id="pmYear">' + (out.years.length ? out.years : [S.hYear]).map(function (y) { return '<option' + (y === S.hYear ? ' selected' : '') + '>' + y + '</option>'; }).join('') + '</select></label>' : '';
    var curYm = ymOf(new Date()), dayCtl = v === 'day' ? '<span class="pm-nav"><button type="button" class="pm-b" data-act="mshift" data-n="-1">◀</button><input type="month" id="pmMonth" value="' + esc(S.hMonth) + '" max="' + curYm + '"><button type="button" class="pm-b" data-act="mshift" data-n="1"' + (S.hMonth >= curYm ? ' disabled' : '') + '>▶</button></span>'
      + '<label class="pm-lbl">Show <select id="pmMode"><option value="final"' + (S.hMode === 'final' ? ' selected' : '') + '>Final price (after discount + GST)</option><option value="list"' + (S.hMode === 'list' ? ' selected' : '') + '>List price</option><option value="disc"' + (S.hMode === 'disc' ? ' selected' : '') + '>Discount %</option></select></label>'
      + '' : '';
    var dates = v === 'table' ? '<label class="pm-lbl">From <input type="date" id="pmHF" value="' + esc(S.hFrom) + '"></label><label class="pm-lbl">To <input type="date" id="pmHT" value="' + esc(S.hTo) + '"></label>' : '';
    $('pmBody').innerHTML = '<div class="pm-bar">' + slicerBarHtml() + '</div>'
      + '<div class="pm-tools"><div class="pm-seg"><button type="button" data-act="hv" data-v="this" class="' + (v === 'day' && S.hMonth === curYm ? 'on' : '') + '">This month</button><button type="button" data-act="hv" data-v="prev" class="' + (v === 'day' && S.hMonth === ymShift(curYm, -1) ? 'on' : '') + '">Previous month</button><button type="button" data-act="hv" data-v="table" class="' + (v === 'table' ? 'on' : '') + '">Table view</button><button type="button" data-act="hv" data-v="month" class="' + (v === 'month' ? 'on' : '') + '">Month-wise (12 months)</button><button type="button" data-act="hv" data-v="year" class="' + (v === 'year' ? 'on' : '') + '">Year-wise</button></div>'
      + '<input id="pmQ" class="pm-q" placeholder="Search item…" value="' + esc(S.q) + '" autocomplete="off">' + dayCtl + yrSel + dates
      + '<span class="pm-count">' + (S.hist || []).length + ' revisions in all</span><span class="pm-sp"></span><button type="button" class="pm-b" data-act="hreload">Refresh</button>' + (typeof isAdmin === 'function' && isAdmin() ? '<button type="button" class="pm-b" data-act="backfill" title="Read every past Inward / Inward NB purchase again and add its rate changes to this history (done once already; this adds the newer purchases)">Fetch past months from Inward</button>' : '') + '<button type="button" class="pm-b" data-act="csv">Download CSV</button></div>' + out.html;
    var q = $('pmQ'); if (q && S.keepFocus) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); S.keepFocus = false; }
  }
  function csvDownload() {
    var rows = S.csv || []; if (!rows.length) return;
    var txt = '﻿' + rows.map(function (r) { return r.map(function (c) { var s = String(c == null ? '' : c); if (/^[=+@-]/.test(s) && isNaN(Number(s))) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' })); a.download = 'Price-Master-' + S.hview + '-' + todayStr() + '.csv';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ── shell ───────────────────────────────────────────────────────────── */
  function css() {
    if ($('pmCss')) return;
    var s = document.createElement('style'); s.id = 'pmCss';
    s.textContent = '#pmRoot{position:fixed;inset:0;z-index:6000;background:#f1f5f9;display:flex;flex-direction:column;font-size:12.5px;color:#0f172a}'
      + '#pmRoot .pm-top{display:flex;align-items:center;gap:12px;background:#0f172a;color:#fff;padding:10px 16px}#pmRoot .pm-top h2{margin:0;font-size:16px;font-weight:800}'
      + '#pmRoot .pm-tabs{display:flex;gap:4px;margin-left:12px}#pmRoot .pm-tabs button{border:0;background:rgba(255,255,255,.12);color:#fff;border-radius:8px;padding:7px 14px;font-weight:700;cursor:pointer}#pmRoot .pm-tabs button.on{background:#fff;color:#0f172a}'
      + '#pmRoot .pm-close{margin-left:auto;border:1px solid #64748b;background:transparent;color:#fff;border-radius:8px;padding:6px 12px;cursor:pointer;font-weight:700}'
      + '#pmBody{flex:1;overflow:auto;padding:10px 16px 16px;position:relative}'
      + '.pm-bar{background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:8px 10px;margin-bottom:8px}.pm-slrow{display:flex;flex-wrap:wrap;gap:6px}'
      + '.pm-slb{border:1px solid #cbd5e1;background:#fff;border-radius:8px;padding:6px 11px;font-weight:700;font-size:12px;cursor:pointer;color:#334155}.pm-slb.on{background:#eef2ff;border-color:#6366f1;color:#4338ca}.pm-slb b{background:#4338ca;color:#fff;border-radius:99px;padding:0 6px;margin-left:3px}'
      + '.pm-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px;align-items:center}.pm-chip{background:#e0e7ff;color:#3730a3;border-radius:99px;padding:2px 4px 2px 9px;font-size:11px}.pm-chip i{font-style:normal;cursor:pointer;margin-left:5px;padding:0 5px;border-radius:50%}.pm-chip i:hover{background:#c7d2fe}'
      + '.pm-lnk{border:0;background:none;color:#2563eb;font-weight:700;cursor:pointer;font-size:12px}'
      + '.pm-tools{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:8px}.pm-q{flex:1 1 240px;max-width:380px;padding:8px 10px;border:1.5px solid #cbd5e1;border-radius:8px;font-size:13px}.pm-lbl{font-weight:700;color:#475569;display:flex;align-items:center;gap:5px}.pm-lbl input,.pm-lbl select{padding:6px;border:1.5px solid #cbd5e1;border-radius:6px}'
      + '.pm-count{color:#64748b;font-weight:700}.pm-sp{flex:1}.pm-b{border:1px solid #cbd5e1;background:#fff;color:#334155;border-radius:8px;padding:8px 14px;font-weight:800;cursor:pointer}.pm-b.go{background:#16a34a;border-color:#16a34a;color:#fff;font-size:13px;padding:9px 20px}.pm-b.go:disabled{background:#cbd5e1;border-color:#cbd5e1;cursor:not-allowed}'
      + '.pm-seg{display:flex}.pm-seg button{border:1px solid #cbd5e1;background:#fff;padding:7px 14px;font-weight:700;cursor:pointer;color:#334155}.pm-seg button:first-child{border-radius:8px 0 0 8px}.pm-seg button:last-child{border-radius:0 8px 8px 0}.pm-seg button.on{background:#0f172a;color:#fff;border-color:#0f172a}'
      + '.pm-tw{background:#fff;border:1px solid #e2e8f0;border-radius:10px;overflow:auto;max-height:calc(100vh - 250px)}.pm-t{width:100%;border-collapse:collapse;font-size:12px}.pm-t th{position:sticky;top:0;background:#1e293b;color:#fff;padding:7px 8px;text-align:left;white-space:nowrap;z-index:2}'
      + '.pm-t td{padding:6px 8px;border-bottom:1px solid #f1f5f9;vertical-align:top}.pm-t .c{text-align:center}.pm-t .r{text-align:right;white-space:nowrap}.pm-t .nm{font-weight:700;min-width:220px;white-space:nowrap}.pm-t tr.chg td{background:#f0fdf4}.pm-t tr.bad td{background:#fef2f2}.pm-t td.in{padding:3px 6px}'
      + '.pm-in{width:112px;padding:7px 8px;border:1.5px solid #cbd5e1;border-radius:7px;font-size:13px;text-align:right}.pm-in.dsc{width:80px}.pm-in:focus{outline:none;border-color:#2563eb;box-shadow:0 0 0 3px rgba(37,99,235,.15)}'
      + '.pm-sub{font-size:10.5px;color:#64748b;font-weight:500;white-space:normal}.pm-tag{font-size:9px;font-weight:800;background:#e2e8f0;color:#475569;border-radius:99px;padding:1px 6px}'
      + '.pm-pre{display:block;font-size:10.5px;font-weight:700;color:#2563eb;cursor:pointer;text-decoration:underline;margin-top:2px}.pm-pre.dim{color:#94a3b8;text-decoration:none;cursor:default}'
      + '.pm-chg{font-size:10.5px;font-weight:800;margin-top:1px}.pm-chg.up{color:#b91c1c}.pm-chg.dn{color:#15803d}'
      + '.pm-m td.mc{font-weight:600;min-width:84px}.pm-m td.mc b{display:block}.pm-m td.c1{background:#ecfeff}.pm-m td.c2{background:#fef9c3}.pm-m td.c3{background:#fed7aa}.pm-m td.c4{background:#fecaca}.pm-x2{font-size:10px;font-weight:800;color:#b45309}'
      + '.pm-day th,.pm-day td{padding:4px 5px}.pm-day .pm-dh2{min-width:58px}.pm-day td.pm-dcell{min-width:58px;font-size:11.5px;color:#475569;white-space:nowrap}.pm-day td.dred{background:#fecaca;color:#991b1b;font-weight:800;box-shadow:inset 0 0 0 1.5px #ef4444}.pm-day td.dyel{background:#fef08a;color:#854d0e;font-weight:800;box-shadow:inset 0 0 0 1.5px #eab308}.pm-day td.dgrn{background:#bbf7d0;color:#166534;font-weight:800;box-shadow:inset 0 0 0 1.5px #22c55e}.pm-day td.dfirst{background:#dbeafe;color:#1e40af;font-weight:800;box-shadow:inset 0 0 0 1.5px #3b82f6}.pm-day td.pm-link{position:relative;padding:0;border-left:0;border-right:0;min-width:58px}.pm-day td.pm-link::before{content:"";position:absolute;left:0;right:0;top:50%;height:4px;margin-top:-2px;border-radius:2px;background:repeating-linear-gradient(90deg,var(--lc) 0 9px,transparent 9px 15px);background-size:15px 4px;animation:pmflow .8s linear infinite}.pm-day td.pm-link.pm-end::after,.pm-day td.pm-adj::before{content:"";position:absolute;top:50%;margin-top:-6px;border-top:6px solid transparent;border-bottom:6px solid transparent;border-left:8px solid var(--lc)}.pm-day td.pm-link.pm-end::after{right:0}.pm-day td.pm-adj{position:relative}.pm-day td.pm-adj::before{left:0;animation:pmblink 1s ease-in-out infinite}.pm-day .lk-red{--lc:#ef4444}.pm-day .lk-yel{--lc:#eab308}.pm-day .lk-grn{--lc:#22c55e}@keyframes pmflow{from{background-position:0 0}to{background-position:15px 0}}@keyframes pmblink{0%,100%{opacity:.35}50%{opacity:1}}@media (prefers-reduced-motion:reduce){.pm-day td.pm-link::before,.pm-day td.pm-adj::before{animation:none}}.pm-legend{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 8px}.pm-lg{border-radius:99px;padding:3px 11px;font-size:11.5px;font-weight:800}.pm-lg.dred{background:#fecaca;color:#991b1b}.pm-lg.dyel{background:#fef08a;color:#854d0e}.pm-lg.dgrn{background:#bbf7d0;color:#166534}.pm-lg.dfirst{background:#dbeafe;color:#1e40af}.pm-day td.mt,.pm-day .mt{color:#cbd5e1}.pm-day th:first-child,.pm-day td:first-child{position:sticky;left:0;background:#fff;z-index:1}.pm-day thead th:first-child{background:#1e293b;z-index:3}.pm-mhead{font-size:14px;margin:2px 0 8px}.pm-nav{display:inline-flex;gap:4px;align-items:center}.pm-nav input{padding:6px;border:1.5px solid #cbd5e1;border-radius:6px}.pm-nav .pm-b{padding:6px 10px}.pm-b:disabled{opacity:.45;cursor:not-allowed}'
      + '.pm-note{color:#64748b;font-size:11.5px;margin-top:8px}.pm-empty{padding:26px;text-align:center;color:#64748b;font-weight:600}.pm-empty.bad{color:#b91c1c}'
      + '.pm-pop{position:absolute;z-index:20;width:290px;background:#fff;border:1px solid #cbd5e1;border-radius:10px;box-shadow:0 12px 34px rgba(15,23,42,.25);padding:8px}.pm-popq{width:100%;box-sizing:border-box;padding:7px 9px;border:1.5px solid #cbd5e1;border-radius:7px;margin-bottom:6px}.pm-poplist{max-height:300px;overflow:auto}'
      + '.pm-opt{display:flex;align-items:center;gap:7px;padding:4px 4px;cursor:pointer;border-radius:5px}.pm-opt:hover{background:#f1f5f9}.pm-opt span{flex:1;font-weight:600}.pm-opt em{font-style:normal;color:#94a3b8;font-size:11px}.pm-popf{display:flex;justify-content:space-between;align-items:center;margin-top:6px}'
      + '.pm-ov2{position:absolute;inset:0;background:rgba(15,23,42,.45);display:flex;align-items:center;justify-content:center;z-index:30;padding:14px}.pm-dlg{background:#fff;border-radius:14px;width:min(900px,100%);max-height:86vh;display:flex;flex-direction:column;box-shadow:0 24px 70px rgba(15,23,42,.4)}'
      + '.pm-dh{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #e2e8f0;font-size:14px}.pm-x{border:0;background:#f1f5f9;border-radius:50%;width:30px;height:30px;font-size:18px;cursor:pointer}.pm-db{padding:12px 16px;overflow:auto}';
    document.head.appendChild(s);
  }
  function render() { if (!S) return; var on = S.tab; root.querySelectorAll('.pm-tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.t === on); }); if (on === 'rates') renderRates(); else renderHist(); }
  async function switchTab(t) {
    closePop(); S.tab = t;
    if (t === 'hist') { S.hview = 'day'; S.hMonth = ymOf(new Date()); try { await loadHist(); } catch (e) { return; } }
    render();
  }
  function close() { closePop(); if (root) root.remove(); root = null; S = null; document.removeEventListener('keydown', onKey, true); }
  function onKey(e) { if (e.key === 'Escape' && root) { if ($('pmBuy')) { $('pmBuy').remove(); } else if ($('pmPop')) closePop(); else close(); e.stopPropagation(); } }
  var qTimer = 0;
  function onInput(e) {
    var t = e.target;
    if (t.id === 'pmQ') { clearTimeout(qTimer); qTimer = setTimeout(function () { S.q = t.value.trim(); S.keepFocus = true; render(); }, 180); return; }
    if (t.classList && t.classList.contains('pm-in')) {
      var tr = t.closest('tr'), id = tr.dataset.id, ed = S.edits.get(id) || {};
      ed[t.dataset.f] = t.value; S.edits.set(id, ed);
      if (ed.list === '' && (ed.disc === '' || ed.disc == null)) S.edits.delete(id);
      repaintRow(tr);
    }
  }
  function onChange(e) {
    var t = e.target;
    if (t.id === 'pmDate') S.date = t.value || todayStr();
    else if (t.id === 'pmYear') { S.hYear = t.value; render(); }
    else if (t.id === 'pmMonth') { if (/^d{4}-d{2}$/.test(t.value) && t.value <= ymOf(new Date())) { S.hMonth = t.value; render(); } }
    else if (t.id === 'pmMode') { S.hMode = t.value; render(); }
    else if (t.id === 'pmHF') { S.hFrom = t.value; render(); } else if (t.id === 'pmHT') { S.hTo = t.value; render(); }
    else if (t.dataset && t.dataset.act === 'slv') {
      var k = t.dataset.k, v = t.dataset.v; if (!S.sl[k]) S.sl[k] = new Set();
      if (t.checked) S.sl[k].add(v); else S.sl[k].delete(v);
      render(); var pop = $('pmPop'); if (!pop) { var b = root.querySelector('.pm-slb[data-k="' + k + '"]'); if (b) openPop(b, k); }
    }
  }
  function onClick(e) {
    var a = e.target.closest('[data-act]'), t = e.target;
    if (!a) { if ($('pmPop') && !t.closest('#pmPop')) closePop(); return; }
    var act = a.dataset.act;
    if (act === 'sl') { if ($('pmPop') && $('pmPop').dataset.k === a.dataset.k) closePop(); else openPop(a, a.dataset.k); }
    else if (act === 'slx') { S.sl[a.dataset.k].delete(a.dataset.v); closePop(); render(); }
    else if (act === 'slclear') { S.sl = {}; closePop(); render(); }
    else if (act === 'popclear') { var k = $('pmPop').dataset.k; S.sl[k] = new Set(); closePop(); render(); }
    else if (act === 'popdone') closePop();
    else if (act === 'save') save();
    else if (act === 'buy') showBuy(a.dataset.id);
    else if (act === 'buyx') { var b = $('pmBuy'); if (b) b.remove(); }
    else if (act === 'hv') {
      var v = a.dataset.v, cur = ymOf(new Date());
      if (v === 'this') { S.hview = 'day'; S.hMonth = cur; } else if (v === 'prev') { S.hview = 'day'; S.hMonth = ymShift(cur, -1); } else S.hview = v;
      render();
    }
    else if (act === 'mshift') { var nm = ymShift(S.hMonth, Number(a.dataset.n)); if (nm <= ymOf(new Date())) { S.hMonth = nm; render(); } }
    else if (act === 'backfill') {
      a.disabled = true;
      rpc('pm_backfill').then(function (d) { toast('Past purchases read again: ' + d.added + ' new rate change' + (d.added === 1 ? '' : 's') + ' added to the history'); S.hist = null; return loadHist(true); }).then(render).catch(function (e) { toast(errText(e), 'error'); a.disabled = false; });
    }
    else if (act === 'hreload') { S.hist = null; S.pts = {}; loadHist(true).then(render).catch(function () { }); }
    else if (act === 'csv') csvDownload();
  }

  window.sarvOpenPriceMaster = async function () {
    if (!SB_READY) return toast('Please configure the Supabase URL/key', 'warn');
    if (typeof sarvTabVisible === 'function' && !sarvTabVisible(RIGHT)) return toast('Your role does not have access to the Price Master', 'warn');
    if (root) return;
    css();
    S = { tab: 'rates', items: [], byId: new Map(), pm: new Map(), lastBuy: new Map(), edits: new Map(), sl: {}, q: '', date: todayStr(), hist: null, hview: 'table', hMonth: ymOf(new Date()), hMode: 'final', pts: {}, hYear: '', hFrom: '', hTo: '', saving: false };
    root = document.createElement('div'); root.id = 'pmRoot';
    root.innerHTML = '<div class="pm-top"><h2>Price Master</h2><div class="pm-tabs"><button type="button" data-t="rates" class="on">Rate List</button><button type="button" data-t="hist">Revision History</button></div><button type="button" class="pm-close" data-act="close">Close ✕</button></div><div id="pmBody"><div class="pm-empty">Loading the items…</div></div>';
    document.body.appendChild(root);
    root.addEventListener('click', function (e) { if (e.target.closest('.pm-tabs button')) { switchTab(e.target.closest('.pm-tabs button').dataset.t); return; } if (e.target.closest('[data-act="close"]')) { close(); return; } onClick(e); });
    root.addEventListener('input', onInput); root.addEventListener('change', onChange);
    document.addEventListener('keydown', onKey, true);
    try {
      var items; try { items = await fetchAllRows('items', '*', 'name', null, { live: true }); } catch (e) { items = null; }   // the whole Item Master, read now
      if (!items || !items.length) items = (typeof sarvItemCatalog !== 'undefined' && sarvItemCatalog) || [];
      S.items = items.filter(function (it) { return it && it.is_active !== false && String(it.name || '').trim(); }).sort(function (a, b) { return String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: 'base' }); });
      S.items.forEach(function (it) { S.byId.set(String(it.id), it); });
      var d = await rpc('pm_load'); (d.rows || []).forEach(function (r) { S.pm.set(String(r.itemId), r); });
      render();
    } catch (e) { if ($('pmBody')) $('pmBody').innerHTML = '<div class="pm-empty bad">' + esc(errText(e)) + '</div>'; }
  };
})();
