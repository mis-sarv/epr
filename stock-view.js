/* ════════════════════════════════════════════════════════════════════════════════════════════════════════
   STOCK VIEW (2026-12-24) · stock-view.html · launcher app HOME_STOCK_VIEW
   A phone-first, read-only check of stock: category buttons → the items of that category (Balance + Pending
   PR / PO) → one item in full (Store 1 / Store 2 / total, MSV, Std Order Qty, every pending PR and PO with
   its PDF, the last movements with their bill PDF). No rates and no stock value anywhere (by design).

   THE FIGURES ARE THE ERP'S OWN (one rule, never a second calculation):
     Balance          = Σ inward_lines.qty − Σ outward_lines.qty of the item, per store (a line with no store
                        = STORE 2), exactly as ERP › Item Master (loadItemMaster); a Stock = No item has none.
     Pending PR / PO  = store-core.js › imLoadPipeline_(items) → sarvImPipe (open POs still to come + open PRs
                        not yet on a PO), the same number as Item Master's "Pending PR / PO Qty" column.
     MSV / Std Order Qty = itemMsv_(it) / itemStdOrderQty_(it).
   store-core.js is loaded headless by the page (like store-transfer.html), so this file reads its top-level
   names directly (classic scripts share one scope): fetchAllRows, SB, sarvImPipe, sarvItemStocked_ ...

   FUTURE PROOF: every filter, sort key, list field and detail section is ONE entry in a registry below
   (SV_FILTERS, SV_SORTS, SV_ROW_LINE, SV_SECTIONS). Adding one needs nothing else.
   The pure part (svBuild / svFilter / svSort) has no DOM and is exported for the tests (module.exports).
   ════════════════════════════════════════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  var NOCAT = '(No Category)';
  var num = function (v) { var n = Number(v); return isFinite(n) ? n : 0; };
  var r3 = function (n) { return Math.round(num(n) * 1000) / 1000; };

  /* ── the list, built once from the raw rows ── */
  function svBuild(items, inLines, outLines, pipe, opt) {
    opt = opt || {};
    var stocked = opt.stocked || function (it) { return !(it && it.track_stock === false); };
    var msvOf = opt.msv || function (it) { var v = it && it.msv; return v == null || v === '' ? null : num(v); };
    var soqOf = opt.soq || function (it) { var v = it && it.std_order_qty; return v == null || v === '' ? null : num(v); };
    var s1 = {}, s2 = {};
    var add = function (m, id, q) { m[id] = (m[id] || 0) + q; };
    (inLines || []).forEach(function (l) { var st = String(l.store || 'STORE 2').toUpperCase() === 'STORE 1' ? s1 : s2; add(st, l.item_id, num(l.qty)); });
    (outLines || []).forEach(function (l) { var st = String(l.store || 'STORE 2').toUpperCase() === 'STORE 1' ? s1 : s2; add(st, l.item_id, -num(l.qty)); });
    var getPipe = function (id) { return pipe && typeof pipe.get === 'function' ? pipe.get(String(id)) : (pipe ? pipe[String(id)] : null); };
    return (items || []).map(function (it) {
      var ns = !stocked(it), a = ns ? 0 : r3(s1[it.id] || 0), b = ns ? 0 : r3(s2[it.id] || 0), p = getPipe(it.id);
      return {
        it: it, id: String(it.id), cat: String(it.category || '').trim().replace(/\s+/g, ' ').toUpperCase() || NOCAT,
        noStock: ns, s1: a, s2: b, tot: r3(a + b),
        msv: ns ? null : msvOf(it), soq: ns ? null : soqOf(it),
        po: p ? r3(p.po) : 0, pr: p ? r3(p.pr) : 0, pend: p ? r3(p.total) : 0, docs: p && p.docs ? p.docs : [],
        inactive: it.is_active === false
      };
    });
  }
  // the balance on show for the chosen store (Both = total)
  function svBal(r, store) { return store === 'STORE 1' ? r.s1 : store === 'STORE 2' ? r.s2 : r.tot; }

  /* ── FILTERS: one entry each. test(row, store) → true keeps the row. A new filter = one line. ── */
  var SV_FILTERS = [
    { key: 'instock',  label: 'In stock',          test: function (r, s) { return !r.noStock && svBal(r, s) > 0.0001; } },
    { key: 'zero',     label: 'Zero stock',        test: function (r, s) { return !r.noStock && Math.abs(svBal(r, s)) <= 0.0001; } },
    { key: 'negative', label: 'Negative',          test: function (r, s) { return !r.noStock && svBal(r, s) < -0.0001; } },
    { key: 'belowmsv', label: 'Below MSV',         test: function (r, s) { return !r.noStock && r.msv != null && r.msv > 0 && svBal(r, s) < r.msv; } },
    { key: 'pending',  label: 'Pending PR / PO',   test: function (r) { return r.pend > 0.0001; } },
    { key: 'po',       label: 'On a PO',           test: function (r) { return r.po > 0.0001; } },
    { key: 'pr',       label: 'In a PR (no PO)',   test: function (r) { return r.pr > 0.0001; } },
    { key: 'nostock',  label: 'Non-stock items',   test: function (r) { return r.noStock; } },
    { key: 'stockonly', label: 'Stock items only', test: function (r) { return !r.noStock; } }
  ];
  /* ── SORTS: one entry each ── */
  var SV_SORTS = [
    { key: 'name',   label: 'Name A-Z',          cmp: function (a, b) { return nameOf(a).localeCompare(nameOf(b)); } },
    { key: 'balhi',  label: 'Balance: high first', cmp: function (a, b, s) { return svBal(b, s) - svBal(a, s) || nameOf(a).localeCompare(nameOf(b)); } },
    { key: 'ballo',  label: 'Balance: low first',  cmp: function (a, b, s) { return svBal(a, s) - svBal(b, s) || nameOf(a).localeCompare(nameOf(b)); } },
    { key: 'pend',   label: 'Pending PR / PO: high first', cmp: function (a, b) { return b.pend - a.pend || nameOf(a).localeCompare(nameOf(b)); } },
    { key: 'short',  label: 'Most short of MSV',  cmp: function (a, b, s) { return shortOf(b, s) - shortOf(a, s) || nameOf(a).localeCompare(nameOf(b)); } },
    { key: 'code',   label: 'Item Code',          cmp: function (a, b) { return String(a.it.item_code || '').localeCompare(String(b.it.item_code || ''), undefined, { numeric: true }); } }
  ];
  function nameOf(r) { return String(r.it.name || ''); }
  function shortOf(r, s) { return r.noStock || r.msv == null ? -Infinity : r.msv - svBal(r, s); }
  // the words a search looks through (every word anywhere)
  function hayOf(r) { var it = r.it; return [it.name, it.item_code, it.description, it.category, it.make, it.item_size, it.material_type, it.uom].filter(Boolean).join(' '); }

  // opts: {store, q, filters: [keys] (all must pass), cat, showInactive, attrs: {make, size, mat}, match(hay, q)}
  function svFilter(rows, o) {
    o = o || {};
    var fs = (o.filters || []).map(function (k) { return SV_FILTERS.filter(function (f) { return f.key === k; })[0]; }).filter(Boolean);
    var match = o.match || function (hay, q) {
      var h = String(hay).toUpperCase();
      return String(q).toUpperCase().split(/\s+/).filter(Boolean).every(function (w) { return h.indexOf(w) >= 0; });
    };
    var at = o.attrs || {};
    return (rows || []).filter(function (r) {
      if (!o.showInactive && r.inactive) return false;
      if (o.cat && r.cat !== o.cat) return false;
      if (at.make && String(r.it.make || '').toUpperCase() !== at.make) return false;
      if (at.size && String(r.it.item_size || '').toUpperCase() !== at.size) return false;
      if (at.mat && String(r.it.material_type || '').toUpperCase() !== at.mat) return false;
      for (var i = 0; i < fs.length; i++) if (!fs[i].test(r, o.store)) return false;
      if (o.q && String(o.q).trim() && !match(hayOf(r), String(o.q).trim())) return false;
      return true;
    });
  }
  function svSort(rows, key, store) {
    var s = SV_SORTS.filter(function (x) { return x.key === key; })[0] || SV_SORTS[0];
    return rows.slice().sort(function (a, b) { return s.cmp(a, b, store); });
  }
  // category buttons: name, item count, below-MSV count, pending count (follows store + filters + search, not the category)
  function svCats(rows, store) {
    var m = {};
    rows.forEach(function (r) {
      var c = m[r.cat] || (m[r.cat] = { cat: r.cat, n: 0, low: 0, pend: 0, neg: 0 });
      c.n++;
      if (!r.noStock && r.msv != null && r.msv > 0 && svBal(r, store) < r.msv) c.low++;
      if (!r.noStock && svBal(r, store) < -0.0001) c.neg++;
      if (r.pend > 0.0001) c.pend++;
    });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) {
      return (a.cat === NOCAT) - (b.cat === NOCAT) || a.cat.localeCompare(b.cat);
    });
  }
  var LOGIC = { svBuild: svBuild, svFilter: svFilter, svSort: svSort, svCats: svCats, svBal: svBal, SV_FILTERS: SV_FILTERS, SV_SORTS: SV_SORTS, NOCAT: NOCAT, hayOf: hayOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = LOGIC;
  if (root) root.StockViewLogic = LOGIC;
})(typeof window !== 'undefined' ? window : null);

/* ════════════════════════════════════════════════════════════════════════════════════════════════════════
   THE PAGE (browser only)
   ════════════════════════════════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (!document.getElementById('sv-app')) return;   // only on stock-view.html
  var L = window.StockViewLogic;
  var CACHE = 'stock_view_cache_v1', PREF = 'stock_view_pref_v1';
  var S = {
    rows: [], store: '', q: '', filters: [], sort: 'name', showInactive: false, attrs: {},
    cat: null, at: 0, offline: false, pipeErr: '', loading: false, user: null
  };
  /* ONE BUTTON PER STORE (2026-12-29): the launcher opens stock-view.html#store=1 / #store=2 / #store=all, each its own app key (HOME_STOCK_VIEW_S1 / _S2 / _ALL,
     switched ON / OFF per user in Manage access). Store 1 / Store 2 = that store ONLY (the store switch, the other store's card and the Total are not shown);
     the Both button keeps the Store 1 / Store 2 / Both switch. No hash = Both. */
  var MODE = (function () {
    var m = String(location.hash || '').toLowerCase().match(/store=(1|2|all)/), v = m ? m[1] : 'all';
    return v === '1' ? { key: 'HOME_STOCK_VIEW_S1', fixed: 'STORE 1', name: 'Store 1' } : v === '2' ? { key: 'HOME_STOCK_VIEW_S2', fixed: 'STORE 2', name: 'Store 2' } : { key: 'HOME_STOCK_VIEW_ALL', fixed: '', name: '' };
  })();
  window.addEventListener('hashchange', function () { var m = String(location.hash || '').toLowerCase().match(/store=(1|2|all)/), v = m ? m[1] : 'all'; if ((v === '1' ? 'STORE 1' : v === '2' ? 'STORE 2' : '') !== MODE.fixed) location.reload(); });
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fq = function (n) { var x = Number(n); if (!isFinite(x)) return '-'; return x.toLocaleString('en-IN', { maximumFractionDigits: 3 }); };
  var fdt = function (d) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? m[3] + '-' + m[2] + '-' + m[1] : (d || ''); };
  var ago = function (t) { if (!t) return ''; var s = Math.round((Date.now() - t) / 1000); return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : new Date(t).toLocaleString('en-IN'); };
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  function match(hay, q) {
    try { if (window.IosDropdown && IosDropdown.search && IosDropdown.search.score) return IosDropdown.search.score(hay, q) > 0; } catch (e) { }
    try { if (typeof sarvSearchMatch === 'function') return sarvSearchMatch(hay, q); } catch (e) { }
    var h = String(hay).toUpperCase(); return String(q).toUpperCase().split(/\s+/).filter(Boolean).every(function (w) { return h.indexOf(w) >= 0; });
  }
  function toast(msg, kind) {
    var t = document.createElement('div'); t.className = 'sv-toast' + (kind ? ' ' + kind : ''); t.textContent = msg;
    $('sv-toasts').appendChild(t); setTimeout(function () { t.remove(); }, 3200);
  }
  var ICON = {
    search: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    filter: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M7 12h10M10 18h4"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>',
    csv: '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0-4-4m4 4 4-4M4 19h16"/></svg>',
    chev: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    pdf: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/></svg>'
  };

  /* ── load: items + lines (the ERP list cache, with the token) and the Pending PR / PO, then a snapshot for offline ── */
  async function load(force) {
    if (S.loading) return; S.loading = true; paintTop();
    try {
      try { await sarvCheckStoreCol_(); } catch (e) { }
      var lc = sarvHasStoreCol ? 'item_id,qty,store' : 'item_id,qty';
      var opt = force ? { live: true } : undefined;
      var res = await Promise.all([
        fetchAllRows('items', '*', 'name', null, opt),
        fetchAllRows('inward_lines', lc, 'id', null, opt),
        fetchAllRows('outward_lines', lc, 'id', null, opt)
      ]);
      var items = res[0];
      try { await imLoadPipeline_(items); } catch (e) { }
      S.pipeErr = (typeof sarvImPipeErr !== 'undefined' && sarvImPipeErr) || '';
      var pipe = typeof sarvImPipe !== 'undefined' ? sarvImPipe : null;
      S.rows = L.svBuild(items, res[1], res[2], pipe, { stocked: sarvItemStocked_, msv: itemMsv_, soq: itemStdOrderQty_ });
      S.at = Date.now(); S.offline = false;
      // snapshot for offline (the figures only, small)
      lsSet(CACHE, { at: S.at, pipeErr: S.pipeErr, rows: S.rows.map(function (r) {
        var it = r.it; return { it: { id: it.id, name: it.name, item_code: it.item_code, description: it.description, category: it.category, uom: it.uom, make: it.make, item_size: it.item_size, material_type: it.material_type, is_active: it.is_active, track_stock: it.track_stock },
          id: r.id, cat: r.cat, noStock: r.noStock, s1: r.s1, s2: r.s2, tot: r.tot, msv: r.msv, soq: r.soq, po: r.po, pr: r.pr, pend: r.pend, docs: r.docs, inactive: r.inactive };
      }) });
    } catch (e) {
      var c = lsGet(CACHE);
      if (c && c.rows) { S.rows = c.rows; S.at = c.at; S.pipeErr = c.pipeErr || ''; S.offline = true; toast('No connection: showing the data of ' + ago(c.at) + '.', 'warn'); }
      else toast('Could not read the stock: ' + (e.message || e), 'error');
    } finally { S.loading = false; }
    paint();
  }

  /* ── the main screen ── */
  /* STOCK / NON-STOCK on the home page (2026-12-25): the same All / Stock / Non-Stock choice as the category sheet (S.catKind, kept on
     the device), so the summary tiles, the category buttons, a search and the CSV follow it. shownAll() = before that choice. */
  var KINDS = [{ k: 'all', l: 'All' }, { k: 'stock', l: 'Stock' }, { k: 'nostock', l: 'Non-Stock' }];
  function kindOk(r) { return S.catKind === 'stock' ? !r.noStock : S.catKind === 'nostock' ? r.noStock : true; }
  function shownAll() { return L.svFilter(S.rows, { store: S.store, q: S.q, filters: S.filters, showInactive: S.showInactive, attrs: S.attrs, match: match }); }
  function shown() { return shownAll().filter(kindOk); }
  function paintKind(all) {
    var seg = $('sv-kindhome'); if (!seg) return;
    if (!KINDS.some(function (x) { return x.k === S.catKind; })) S.catKind = 'all';
    var nNs = all.filter(function (r) { return r.noStock; }).length, cnt = { all: all.length, stock: all.length - nNs, nostock: nNs };
    seg.innerHTML = KINDS.map(function (x) { return '<button data-kind="' + x.k + '" role="tab" aria-selected="' + (S.catKind === x.k) + '"' + (S.catKind === x.k ? ' class="on"' : '') + '>' + x.l + ' · ' + fq(cnt[x.k]) + '</button>'; }).join('');
  }
  function storeName(s) { return s === 'STORE 1' ? 'Store 1' : s === 'STORE 2' ? 'Store 2' : 'Both stores'; }
  function paintTop() {
    var b = $('sv-refresh'); if (b) b.classList.toggle('spin', !!S.loading);
    var st = $('sv-status');
    if (st) st.innerHTML = S.loading && !S.rows.length ? 'Reading the stock…' : (S.offline ? '<b class="w">Offline</b> · ' : '') + (S.at ? 'Updated ' + esc(ago(S.at)) : '') + (S.pipeErr ? ' · <span class="w">Pending PR / PO not available</span>' : '');
  }
  function paint() {
    paintTop();
    [].forEach.call(document.querySelectorAll('.sv-seg button[data-store]'), function (b) { b.classList.toggle('on', b.getAttribute('data-store') === S.store); });
    var fl = $('sv-fbtn'); if (fl) { var n = S.filters.length + Object.keys(S.attrs).filter(function (k) { return S.attrs[k]; }).length + (S.showInactive ? 1 : 0); fl.querySelector('i').textContent = n ? n : ''; fl.classList.toggle('on', !!n); }
    var all = shownAll(), rows = all.filter(kindOk), cats = L.svCats(rows, S.store);
    paintKind(all);
    var chips = S.filters.map(function (k) { var f = L.SV_FILTERS.filter(function (x) { return x.key === k; })[0]; return f ? '<button class="sv-chip on" data-unf="' + esc(k) + '">' + esc(f.label) + ' ' + ICON.close + '</button>' : ''; }).join('')
      + ['make', 'size', 'mat'].map(function (k) { return S.attrs[k] ? '<button class="sv-chip on" data-unattr="' + k + '">' + esc(S.attrs[k]) + ' ' + ICON.close + '</button>' : ''; }).join('');
    $('sv-chips').innerHTML = chips;
    var tot = rows.length, low = 0, neg = 0, pend = 0;
    rows.forEach(function (r) { if (!r.noStock && r.msv > 0 && L.svBal(r, S.store) < r.msv) low++; if (!r.noStock && L.svBal(r, S.store) < -0.0001) neg++; if (r.pend > 0.0001) pend++; });
    $('sv-sum').innerHTML = '<div><b>' + fq(tot) + '</b><span>Items</span></div><div class="w"><b>' + fq(low) + '</b><span>Below MSV</span></div><div class="bad"><b>' + fq(neg) + '</b><span>Negative</span></div><div class="blue"><b>' + fq(pend) + '</b><span>In PR / PO</span></div>';
    var body = $('sv-body');
    if (!S.rows.length) { body.innerHTML = '<div class="sv-empty">' + (S.loading ? '<span class="sv-spin"></span>Reading the stock…' : 'No items.') + '</div>'; return; }
    if (S.q.trim()) {   // a search lists the items straight away (every category)
      body.innerHTML = '<div class="sv-h">' + fq(rows.length) + ' item' + (rows.length === 1 ? '' : 's') + ' found</div>' + listHtml(L.svSort(rows, S.sort, S.store).slice(0, 300));
      if (rows.length > 300) body.innerHTML += '<div class="sv-note">Showing the first 300. Type more of the name to narrow it.</div>';
      return;
    }
    body.innerHTML = cats.length ? '<div class="sv-h">Categories · ' + fq(cats.length) + '</div><div class="sv-cats">' + cats.map(function (c) {
      return '<button class="sv-cat" data-cat="' + esc(c.cat) + '"><b>' + esc(c.cat) + '</b><span>' + fq(c.n) + ' item' + (c.n === 1 ? '' : 's') + '</span>'
        + '<em>' + (c.low ? '<u class="w">' + c.low + ' below MSV</u>' : '') + (c.neg ? '<u class="bad">' + c.neg + ' negative</u>' : '') + (c.pend ? '<u class="blue">' + c.pend + ' in PR / PO</u>' : '') + '</em></button>';
    }).join('') + '</div>' : '<div class="sv-empty">No item matches the filters.</div>';
  }
  /* one line per item: the fields come from SV_ROW_LINE (a new one = one entry) */
  var SV_ROW_LINE = [
    function (r) { return r.it.item_code ? esc(r.it.item_code) : ''; },
    function (r) { return [r.it.description, r.it.make, r.it.item_size].filter(function (x) { return x && String(x).toUpperCase() !== 'NA'; }).map(esc).join(' · '); }
  ];
  function balHtml(r) {
    if (r.noStock) return '<b class="ns">Non-stock</b>';
    var b = L.svBal(r, S.store), cls = b < -0.0001 ? 'bad' : (r.msv > 0 && b < r.msv) ? 'w' : b > 0.0001 ? 'ok' : 'zero';
    return '<b class="' + cls + '">' + fq(b) + '</b><span>' + esc(r.it.uom || '') + '</span>';
  }
  function pendHtml(r) {
    if (S.pipeErr) return '<i class="z">—</i>';
    return r.pend > 0.0001 ? '<i class="blue">PR/PO ' + fq(r.pend) + '</i>' : '<i class="z">PR/PO —</i>';
  }
  function listHtml(rows) {
    if (!rows.length) return '<div class="sv-empty">No item.</div>';
    return '<div class="sv-list">' + rows.map(function (r) {
      var sub = SV_ROW_LINE.map(function (f) { return f(r); }).filter(Boolean).join(' · ');
      return '<button class="sv-row" data-item="' + esc(r.id) + '"><div class="m"><div class="n">' + esc(r.it.name || '-') + (r.inactive ? ' <u class="ina">Inactive</u>' : '') + '</div>'
        + (sub ? '<div class="s">' + sub + '</div>' : '') + '</div><div class="v">' + balHtml(r) + pendHtml(r) + '</div>' + ICON.chev + '</button>';
    }).join('') + '</div>';
  }

  /* ── sheets (bottom sheet on a phone, a centred card on a PC) ── */
  var SHEETS = [];
  function openSheet(title, html, onBack) {
    var ov = document.createElement('div'); ov.className = 'sv-ov';
    ov.innerHTML = '<div class="sv-sheet" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><div class="sv-grab"></div><div class="sv-sh"><button class="sv-x" aria-label="Close">' + ICON.close + '</button><div class="sv-st">' + esc(title) + '</div></div><div class="sv-sb"></div></div>';
    ov.querySelector('.sv-sb').innerHTML = html;
    ov.addEventListener('click', function (e) { if (e.target === ov) closeSheet(); });
    ov.querySelector('.sv-x').addEventListener('click', closeSheet);
    document.body.appendChild(ov); SHEETS.push(ov);
    requestAnimationFrame(function () { ov.classList.add('in'); });
    return ov.querySelector('.sv-sb');
  }
  function closeSheet() { var ov = SHEETS.pop(); if (!ov) return; ov.classList.remove('in'); setTimeout(function () { ov.remove(); }, 260); }
  window.sarvBackHook = function () { if (SHEETS.length) { closeSheet(); return true; } return false; };   // Android Back closes a sheet first

  /* category sheet: its items, its own search + sort */
  function openCat(cat) {
    var q = '';
    var body = openSheet(cat, '<div class="sv-sbar"><span>' + ICON.search + '</span><input type="search" placeholder="Search in ' + esc(cat) + '" autocomplete="off" data-no-caps></div><div class="sv-seg sv-kind" role="tablist" aria-label="Stock or non-stock"></div><div class="sv-sortrow"></div><div class="sv-cl"></div>');
    var inp = body.querySelector('input'), box = body.querySelector('.sv-cl'), sr = body.querySelector('.sv-sortrow'), seg = body.querySelector('.sv-kind');
    /* STOCK / NON-STOCK buttons (2026-12-25): All / Stock / Non-Stock items inside the category, each with its count; the choice is
       remembered on this device (S.catKind in the prefs) and works on top of the main filters and the search. */
    if (!KINDS.some(function (x) { return x.k === S.catKind; })) S.catKind = 'all';
    seg.addEventListener('click', function (e) { var b = e.target.closest('[data-kind]'); if (!b) return; S.catKind = b.getAttribute('data-kind'); savePref(); body.scrollTop = 0; draw(); paint(); });
    /* BOTTOM SEARCH (2026-12-25, like the main page): the sheet's search box moves out of the scrolling part into a footer of the
       sheet, so it stays at the bottom; the sheet ends above the phone keyboard (stock-view.html: .sv-ov bottom = --kb). */
    var sbar = body.querySelector('.sv-sbar'), foot = document.createElement('div');
    foot.className = 'sv-sfoot';
    sbar.insertAdjacentHTML('beforeend', '<button type="button" class="sv-fx" aria-label="Clear the search" title="Clear">✕</button>');
    foot.appendChild(sbar); body.parentNode.appendChild(foot);
    inp.setAttribute('enterkeyhint', 'search');
    var cx = foot.querySelector('.sv-fx');
    cx.addEventListener('click', function () { inp.value = ''; q = ''; cx.classList.remove('on'); draw(); inp.focus(); });
    inp.addEventListener('input', function () { cx.classList.toggle('on', !!inp.value); body.scrollTop = 0; });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
    function draw() {
      var all = L.svFilter(S.rows, { store: S.store, q: q, filters: S.filters, showInactive: S.showInactive, attrs: S.attrs, cat: cat, match: match });
      var nNs = all.filter(function (r) { return r.noStock; }).length, cnt = { all: all.length, stock: all.length - nNs, nostock: nNs };
      seg.innerHTML = KINDS.map(function (x) { return '<button data-kind="' + x.k + '" role="tab" aria-selected="' + (S.catKind === x.k) + '"' + (S.catKind === x.k ? ' class="on"' : '') + '>' + x.l + ' · ' + fq(cnt[x.k]) + '</button>'; }).join('');
      var rows = all.filter(function (r) { return S.catKind === 'stock' ? !r.noStock : S.catKind === 'nostock' ? r.noStock : true; });
      sr.innerHTML = '<span>' + fq(rows.length) + ' item' + (rows.length === 1 ? '' : 's') + ' · ' + esc(storeName(S.store)) + '</span><select aria-label="Sort">' + L.SV_SORTS.map(function (s) { return '<option value="' + s.key + '"' + (s.key === S.sort ? ' selected' : '') + '>' + esc(s.label) + '</option>'; }).join('') + '</select>';
      sr.querySelector('select').addEventListener('change', function () { S.sort = this.value; savePref(); draw(); });
      box.innerHTML = listHtml(L.svSort(rows, S.sort, S.store));
    }
    inp.addEventListener('input', function () { q = inp.value; draw(); });
    draw();
  }

  /* ── item detail: SECTIONS, one entry each (a new section = one entry) ── */
  var SV_SECTIONS = [
    { key: 'stock', html: function (r) {
        if (r.noStock) return '<div class="sv-g"><div class="sv-kv"><span>Stock</span><b>Non-stock item (no balance is kept)</b></div></div>';
        var c = function (v) { return v < -0.0001 ? 'bad' : v > 0.0001 ? 'ok' : ''; };
        // the three cards are also the STORE FILTER of the Stock ledger below (tap = that store; openItem binds them)
        if (MODE.fixed) { var fv = MODE.fixed === 'STORE 1' ? r.s1 : r.s2; return '<div class="sv-big" style="grid-template-columns:1fr"><button data-lst="' + MODE.fixed + '" class="t"><span>' + MODE.name + '</span><b class="' + c(fv) + '">' + fq(fv) + '</b></button></div>'; }
        var sel = function (st) { return (S.store || '') === st ? ' t' : ''; };
        return '<div class="sv-big"><button data-lst="STORE 1" class="' + sel('STORE 1') + '"><span>Store 1</span><b class="' + c(r.s1) + '">' + fq(r.s1) + '</b></button><button data-lst="STORE 2" class="' + sel('STORE 2') + '"><span>Store 2</span><b class="' + c(r.s2) + '">' + fq(r.s2) + '</b></button><button data-lst="" class="' + sel('') + '"><span>Total</span><b class="' + c(r.tot) + '">' + fq(r.tot) + '</b></button></div>'
          + '<div class="sv-bighint">Tap Store 1 / Store 2 / Total to see that store in the Stock ledger below</div>';
      } },
    // the STOCK LEDGER right under the store cards (2026-12-25, the user's wish); its own heading row names the store + balance now
    { key: 'moves', lazy: true, html: function () { return '<div class="sv-moves"><div class="sv-empty"><span class="sv-spin"></span>Reading the Stock ledger…</div></div>'; } },
    /* PENDING PR / PO as a TABLE (2026-12-25): a strip On a PO / In a PR / Total pending, then one row per open document:
       Document (PO / PR tag + number = tap for its PDF, status · party / purchaser · PR ref under it) | Date + Delivery / Needed by (red
       "overdue" once that date passed with qty still pending) | Qty | Done | Pending; totals under the table. */
    { key: 'pend', title: 'Pending PR / PO', html: function (r) {
        if (S.pipeErr) return '<div class="sv-note">The PR / PO figures could not be read now. Pull down or tap Refresh.</div>';
        var docs = r.docs || [], uom = r.it.uom || '', td = new Date(), p2 = function (n) { return String(n).padStart(2, '0'); };
        var today = td.getFullYear() + '-' + p2(td.getMonth() + 1) + '-' + p2(td.getDate());
        var strip = '<div class="sv-pstrip"><div><span>On a PO (to come)</span><b class="blue">' + fq(r.po) + '</b></div><div><span>In a PR (no PO yet)</span><b class="w">' + fq(r.pr) + '</b></div><div class="t"><span>Total pending</span><b>' + fq(r.pend) + (uom ? ' <small>' + esc(uom) + '</small>' : '') + '</b></div></div>';
        if (!docs.length) return strip + '<div class="sv-note">No open PR or PO for this item.</div>';
        var tq = 0, tdn = 0, tp = 0;
        var rows = docs.map(function (d) {
          tq += Number(d.qty) || 0; tdn += Number(d.done) || 0; tp += Number(d.pending) || 0;
          var no = esc(d.no || '-'), tag = '<u class="' + (d.type === 'PO' ? 'po' : 'pr') + '">' + esc(d.type) + '</u> ';
          var link = d.url ? '<button class="sv-lbill" data-pdf="' + esc(d.url) + '" data-name="' + esc(d.no) + '">' + no + ' ' + ICON.pdf + '</button>' : '<span class="sv-lno">' + no + '</span>';
          var sub = [d.status, d.party, d.ref ? (d.type === 'PO' ? 'PR ' : 'Purchaser ') + d.ref : ''].filter(Boolean).map(esc).join(' · ');
          var due = String(d.due || '').slice(0, 10), late = due && due < today && Number(d.pending) > 0;
          return '<tr><td class="b">' + tag + link + (sub ? '<span class="sv-lsub">' + sub + '</span>' : '') + '</td>'
            + '<td class="d2">' + esc(fdt(d.date) || '-') + (due ? '<span class="sv-lsub' + (late ? ' late' : '') + '">' + 'Due <span style="white-space:nowrap">' + esc(fdt(due)) + '</span>' + (late ? '<br>overdue' : '') + '</span>' : '') + '</td>'
            + '<td class="n">' + fq(d.qty) + '</td><td class="n i">' + fq(d.done) + '</td><td class="n bal">' + fq(d.pending) + '</td></tr>';
        }).join('');
        return strip + '<div class="sv-ledger"><div class="sv-ltw"><table class="sv-led sv-pend"><thead><tr><th>Document</th><th>Date</th><th class="n">Qty</th><th class="n">Done</th><th class="n">Pending</th></tr></thead>'
          + '<tbody>' + rows + '</tbody><tfoot><tr><td colspan="2">Total of ' + docs.length + ' document' + (docs.length === 1 ? '' : 's') + '</td><td class="n">' + fq(tq) + '</td><td class="n i">' + fq(tdn) + '</td><td class="n">' + fq(tp) + '</td></tr></tfoot></table></div>'
          + '<div class="sv-note">Tap a document number for its PDF. Due = the PO delivery date / the date the PR is needed by. Qty = ordered on the PO / asked in the PR, Done = received / ordered so far, Pending = still to come' + (uom ? ' (' + esc(uom) + ')' : '') + '.</div></div>';
      } },
    { key: 'info', title: 'Item details', html: function (r) {
        var it = r.it;
        return '<div class="sv-g">' + kv('Item Code', esc(it.item_code || '-')) + kv('Category', esc(it.category || '-')) + kv('Description', esc(it.description || '-'))
          + kv('Make', esc(it.make || '-')) + kv('Size', esc(it.item_size || '-')) + kv('Material', esc(it.material_type || '-'))
          + kv('Status', r.inactive ? '<u class="ina">Inactive</u>' : 'Active') + '</div>';
      } }
  ];
  function kv(k, v) { return '<div class="sv-kv"><span>' + esc(k) + '</span><b>' + v + '</b></div>'; }
  function openItem(id) {
    var r = S.rows.filter(function (x) { return x.id === String(id); })[0]; if (!r) return;
    var body = openSheet(r.it.name || 'Item', SV_SECTIONS.map(function (s) { var h = s.html(r); if (!h) return ''; return (s.title ? '<div class="sv-h">' + esc(s.title) + '</div>' : '') + '<div data-sec="' + s.key + '">' + h + '</div>'; }).join(''));
    bindPdf(body);
    var mvBox = body.querySelector('[data-sec="moves"]');
    loadMoves(r, mvBox, 0, S.store || '');
    // STORE CARDS = the ledger's store filter (only this sheet; the main page's Store switch is not changed)
    [].forEach.call(body.querySelectorAll('.sv-big [data-lst]'), function (c) {
      c.addEventListener('click', function () {
        var st = c.getAttribute('data-lst');
        [].forEach.call(body.querySelectorAll('.sv-big [data-lst]'), function (x) { x.classList.toggle('t', x === c); x.setAttribute('aria-pressed', x === c); });
        if (mvBox) {
          mvBox.innerHTML = '<div class="sv-empty"><span class="sv-spin"></span>Reading ' + esc(storeName(st)) + '…</div>';
          loadMoves(r, mvBox, 0, st);
          var h = mvBox.previousElementSibling, to = h && h.classList.contains('sv-h') ? h : mvBox; try { if (to.scrollIntoView) to.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) { }
        }
      });
    });
  }
  /* LAST MOVEMENTS = a LEDGER (2026-12-25, the user's wish: "date-wise in - out - stock at a glance"): one table
       Date | Bill No. (tap = its bill PDF) | In | Out | Balance
     newest first; Balance = the stock left AFTER that entry, worked out backwards from the balance now (the same figure as the
     top of the sheet), so the last row's balance is where the item stood before these entries (shown as "Balance before").
     It follows the Store segment of the main page (Store 1 / Store 2 / Both; Both adds a Store column). The latest 20 entries,
     "Show more" reads 50 / 150 / 400. Totals In / Out of the rows shown under the table. A cancelled bill has no lines (store_cancel),
     so it is never in the ledger, the same as in the balance. */
  var MV_STEPS = [20, 50, 150, 400];
  function mvStoreQ(q, store) {
    if (store === 'STORE 1') return q.eq('store', 'STORE 1');
    if (store === 'STORE 2') return q.or('store.eq.STORE 2,store.is.null');   // a line with no store = Store 2 (data from before)
    return q;
  }
  async function loadMoves(r, box, n, st) {
    if (!box) return;
    n = n || MV_STEPS[0];
    var store = st == null ? (S.store || '') : st, both = !store;
    box.__mvReq = (box.__mvReq || 0) + 1; var req = box.__mvReq;   // a later card tap wins over an older answer
    try {
      var id = r.it.id;
      var q = await Promise.all([
        mvStoreQ(SB.from('inward_lines').select('id,qty,uom,weight,store,inward_entries(document_no,entry_type,receiving_date,supplier_name,nature_of_inward,created_at,notes)').eq('item_id', id), store).order('id', { ascending: false }).limit(n),
        mvStoreQ(SB.from('outward_lines').select('id,qty,uom,weight,store,machine_name,outward_entries(document_no,entry_type,outward_date,party_name,receiver_name,nature_of_dispatch,created_at,notes)').eq('item_id', id), store).order('id', { ascending: false }).limit(n)
      ]);
      if (q[0].error) throw q[0].error; if (q[1].error) throw q[1].error;
      var more = (q[0].data || []).length >= n || (q[1].data || []).length >= n;
      var mv = [];
      (q[0].data || []).forEach(function (l) { var h = l.inward_entries || {}; if (/^CANCELLED/i.test(h.notes || '')) return; mv.push({ dir: 'IN', no: h.document_no, type: h.entry_type || 'INWARD', date: h.receiving_date || h.created_at, at: h.created_at || h.receiving_date, who: h.supplier_name, nat: h.nature_of_inward, qty: Number(l.qty) || 0, uom: l.uom, store: l.store || 'STORE 2', lid: l.id }); });
      (q[1].data || []).forEach(function (l) { var h = l.outward_entries || {}; if (/^CANCELLED/i.test(h.notes || '')) return; mv.push({ dir: 'OUT', no: h.document_no, type: h.entry_type || 'OUTWARD', date: h.outward_date || h.created_at, at: h.created_at || h.outward_date, who: h.receiver_name || h.party_name, nat: h.nature_of_dispatch, mach: l.machine_name, qty: Number(l.qty) || 0, uom: l.uom, store: l.store || 'STORE 2', lid: l.id }); });
      mv.sort(function (a, b) { return String(b.at || '').localeCompare(String(a.at || '')) || (b.lid - a.lid); });
      mv = mv.slice(0, n);
      // the balance AFTER each row, backwards from the balance now
      var bal = r.noStock ? null : L.svBal(r, store);
      mv.forEach(function (m) { m.after = bal; if (bal != null) bal = Math.round((bal - (m.dir === 'IN' ? m.qty : -m.qty)) * 1000) / 1000; });
      var before = bal;
      var nos = mv.map(function (m) { return m.no; }).filter(Boolean), pdf = {};
      if (nos.length) {
        var uniq = nos.filter(function (x, i) { return nos.indexOf(x) === i; });
        for (var i = 0; i < uniq.length; i += 150) {   // in pieces: a long list of numbers would make the URL too long
          var p = await SB.from('pdf_documents').select('document_no,variant,public_url,created_at').in('document_no', uniq.slice(i, i + 150)).in('variant', ['SINGLE', 'TWO_PAGE']).order('created_at', { ascending: false });
          (p.data || []).forEach(function (d) { if (!pdf[d.document_no] || d.variant === 'SINGLE') pdf[d.document_no] = d.public_url; });
        }
      }
      if (req !== box.__mvReq) return;
      if (!mv.length) { box.innerHTML = '<div class="sv-note">No movement yet' + (both ? '' : ' in ' + storeName(store)) + '.</div>'; return; }
      var uom = r.it.uom || mv[0].uom || '', tin = 0, tout = 0, lastDay = '';
      var body = mv.map(function (m) {
        if (m.dir === 'IN') tin += m.qty; else tout += m.qty;
        var day = fdt(m.date), newDay = day !== lastDay; lastDay = day;
        var no = esc(m.no || '-');
        var bill = pdf[m.no] ? '<button class="sv-lbill" data-pdf="' + esc(pdf[m.no]) + '" data-name="' + esc(m.no) + '">' + no + ' ' + ICON.pdf + '</button>' : '<span class="sv-lno">' + no + '</span>';
        var sub = [m.type === 'INWARD' || m.type === 'OUTWARD' ? '' : m.type, m.nat, m.who, m.mach].filter(Boolean).map(esc).join(' · ');
        var balCls = m.after == null ? '' : m.after < -0.0001 ? 'bad' : m.after > 0.0001 ? '' : 'zero';
        return '<tr class="' + (m.dir === 'IN' ? 'in' : 'out') + (newDay ? ' nd' : '') + '">'
          + '<td class="d">' + (newDay ? esc(day) : '') + '</td>'
          + '<td class="b">' + (both ? '<u class="sv-lst ' + (m.store === 'STORE 1' ? 's1' : 's2') + '">' + (m.store === 'STORE 1' ? 'S1' : 'S2') + '</u>' : '') + bill + (sub ? '<span class="sv-lsub">' + sub + '</span>' : '') + '</td>'
          + '<td class="n i">' + (m.dir === 'IN' ? '+' + fq(m.qty) : '') + '</td>'
          + '<td class="n o">' + (m.dir === 'OUT' ? '−' + fq(m.qty) : '') + '</td>'
          + '<td class="n bal ' + balCls + '">' + (m.after == null ? '—' : fq(m.after)) + '</td></tr>';
      }).join('');
      var cols = 5;   // Both: the store is a small S1 / S2 tag in the bill cell, so the table never runs past a phone screen
      var nextN = MV_STEPS.filter(function (x) { return x > n; })[0];
      var nowBal = r.noStock ? null : L.svBal(r, store);
      // STOCK LEVELS in the ledger's head (2026-12-25, in place of the separate "Stock levels" card): UOM, MSV (red "below by" when the
      // balance is under it), Std Order Qty, then the balance now
      var lv = '<div class="sv-lvl"><span>UOM <b>' + esc(uom || '-') + '</b></span>'
        + '<span>MSV <b>' + (r.msv == null ? 'not set' : fq(r.msv)) + '</b>' + (nowBal != null && r.msv > 0 && nowBal < r.msv ? ' <u class="w">below by ' + fq(r.msv - nowBal) + '</u>' : '') + '</span>'
        + '<span>Std Order Qty <b>' + (r.soq == null ? 'not set' : fq(r.soq)) + '</b></span></div>';
      box.innerHTML = '<div class="sv-ledger">' + lv + '<div class="sv-lhead"><b>' + esc(storeName(store)) + '</b><span>Balance now <b>' + (r.noStock ? 'non-stock' : fq(nowBal) + ' ' + esc(uom)) + '</b></span></div>'
        + '<div class="sv-ltw"><table class="sv-led"><thead><tr><th>Date</th><th>Bill No. <span>(tap = PDF)</span></th>' + '<th class="n">In</th><th class="n">Out</th><th class="n">Balance</th></tr></thead>'
        + '<tbody>' + body + '</tbody>'
        + '<tfoot><tr><td colspan="2">Total of these ' + mv.length + ' entr' + (mv.length === 1 ? 'y' : 'ies') + '</td><td class="n i">+' + fq(tin) + '</td><td class="n o">−' + fq(tout) + '</td><td class="n">' + (tin - tout >= 0 ? '+' : '−') + fq(Math.abs(tin - tout)) + '</td></tr>'
        + (before == null ? '' : '<tr class="bf"><td colspan="' + (cols - 1) + '">Balance before these entries</td><td class="n">' + fq(before) + '</td></tr>') + '</tfoot></table></div>'
        + (more && nextN ? '<button class="sv-lmore" data-mvmore="' + nextN + '">Show more (last ' + nextN + ')</button>' : '')
        + '<div class="sv-note">Newest first. Balance = the stock left after that entry (' + esc(uom || 'qty') + '). In green = received, Out red = issued / sent. Tap the Store 1 / Store 2 / Total cards at the top to change the store.'
        + (more && !nextN ? ' Older entries: ERP › Item Tracker.' : '') + '</div></div>';
      bindPdf(box);
      var mb = box.querySelector('[data-mvmore]');
      if (mb) mb.addEventListener('click', function () { mb.disabled = true; mb.textContent = 'Reading…'; loadMoves(r, box, Number(mb.getAttribute('data-mvmore')), store); });
    } catch (e) { box.innerHTML = '<div class="sv-note">' + (S.offline ? 'Offline: the movements are not kept on the phone.' : 'Could not read the movements: ' + esc(e.message || e)) + '</div>'; }
  }
  function bindPdf(el) {
    [].forEach.call(el.querySelectorAll('.sv-pdf[data-pdf],.sv-lbill[data-pdf]'), function (b) {
      if (b.__b) return; b.__b = 1;
      b.addEventListener('click', function () {
        var u = b.getAttribute('data-pdf'), n = (b.getAttribute('data-name') || 'document') + '.pdf';
        try { if (typeof window.sarvOpenPdf === 'function') { window.sarvOpenPdf(u, n); return; } } catch (e) { }
        window.open(u, '_blank', 'noopener');
      });
    });
  }

  /* ── filters sheet: the SV_FILTERS chips, Make / Size / Material, sort, show inactive ── */
  function openFilters() {
    var vals = function (k) { var s = {}; S.rows.forEach(function (r) { var v = String(r.it[k] || '').trim().toUpperCase(); if (v && v !== 'NA') s[v] = 1; }); return Object.keys(s).sort(); };
    var sel = function (key, label, list) { return '<label class="sv-fl"><span>' + esc(label) + '</span><select data-attr="' + key + '"><option value="">All</option>' + list.map(function (v) { return '<option' + (S.attrs[key] === v ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('') + '</select></label>'; };
    var body = openSheet('Filters', '<div class="sv-h">Show only</div><div class="sv-fchips">' + L.SV_FILTERS.map(function (f) {
        return '<button class="sv-chip' + (S.filters.indexOf(f.key) >= 0 ? ' on' : '') + '" data-f="' + f.key + '">' + esc(f.label) + '</button>';
      }).join('') + '</div><div class="sv-note">Several chips together = an item must match every one.</div>'
      + '<div class="sv-h">Item</div><div class="sv-g">' + sel('make', 'Make', vals('make')) + sel('size', 'Size', vals('item_size')) + sel('mat', 'Material', vals('material_type')) + '</div>'
      + '<div class="sv-h">Sort</div><div class="sv-g"><label class="sv-fl"><span>Order</span><select data-sort>' + L.SV_SORTS.map(function (s) { return '<option value="' + s.key + '"' + (s.key === S.sort ? ' selected' : '') + '>' + esc(s.label) + '</option>'; }).join('') + '</select></label>'
      + '<label class="sv-fl"><span>Show inactive items</span><input type="checkbox" data-ina' + (S.showInactive ? ' checked' : '') + '></label></div>'
      + '<div class="sv-acts"><button class="sv-btn gray" data-clear>Clear all</button><button class="sv-btn" data-done>Done</button></div>');
    body.addEventListener('click', function (e) {
      var c = e.target.closest('[data-f]');
      if (c) { var k = c.getAttribute('data-f'), i = S.filters.indexOf(k); if (i >= 0) S.filters.splice(i, 1); else S.filters.push(k); c.classList.toggle('on', i < 0); savePref(); paint(); return; }
      if (e.target.closest('[data-clear]')) { S.filters = []; S.attrs = {}; S.showInactive = false; savePref(); paint(); closeSheet(); return; }
      if (e.target.closest('[data-done]')) closeSheet();
    });
    body.addEventListener('change', function (e) {
      var a = e.target.getAttribute('data-attr');
      if (a) { if (e.target.value) S.attrs[a] = e.target.value; else delete S.attrs[a]; }
      if (e.target.hasAttribute('data-sort')) S.sort = e.target.value;
      if (e.target.hasAttribute('data-ina')) S.showInactive = e.target.checked;
      savePref(); paint();
    });
  }

  /* ── CSV of what is shown (no rates, by design) ── */
  function csv() {
    var rows = L.svSort(shown(), S.sort, S.store), cell = function (v) { var s = String(v == null ? '' : v); if (/^[=+\-@]/.test(s) && isNaN(Number(s))) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    var out = [['Item Code', 'Item Name', 'Category', 'Description', 'Make', 'Size', 'Material', 'UOM', 'Stock item', 'Store 1', 'Store 2', 'Total', 'MSV', 'Std Order Qty', 'On PO', 'In PR', 'Pending PR / PO', 'Status']]
      .concat(rows.map(function (r) { var it = r.it; return [it.item_code, it.name, it.category, it.description, it.make, it.item_size, it.material_type, it.uom, r.noStock ? 'NO' : 'YES', r.noStock ? '' : r.s1, r.noStock ? '' : r.s2, r.noStock ? '' : r.tot, r.msv == null ? '' : r.msv, r.soq == null ? '' : r.soq, r.po, r.pr, r.pend, r.inactive ? 'INACTIVE' : 'ACTIVE']; }));
    var blob = new Blob(['﻿' + out.map(function (r) { return r.map(cell).join(','); }).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'Stock_View_' + storeName(S.store).replace(/\s+/g, '_') + '_' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
    toast(rows.length + ' items saved as CSV.');
  }

  function savePref() { lsSet(PREF, { store: S.store, filters: S.filters, sort: S.sort, attrs: S.attrs, showInactive: S.showInactive, catKind: S.catKind }); }

  /* ── pull down to refresh (phone) ── */
  function pull() {
    var y0 = null, d = 0, el = $('sv-pull');
    window.addEventListener('touchstart', function (e) { if (window.scrollY <= 0 && !SHEETS.length) y0 = e.touches[0].clientY; }, { passive: true });
    window.addEventListener('touchmove', function (e) { if (y0 == null) return; d = Math.max(0, Math.min(90, e.touches[0].clientY - y0)); el.style.height = d + 'px'; el.classList.toggle('go', d > 70); }, { passive: true });
    window.addEventListener('touchend', function () { if (y0 == null) return; if (d > 70) load(true); y0 = null; d = 0; el.style.height = '0'; el.classList.remove('go'); });
  }

  async function start() {
    try {
      if (typeof SARV_GATE === 'undefined') throw new Error('sso-gate.js did not load');
      await SARV_GATE.boot({ url: SUPABASE_URL, key: SUPABASE_ANON_KEY, app: MODE.key, label: 'Stock View' });
    } catch (e) { return; }   // boot has shown its reason or gone to the launcher
    // store-core.js fills the login (sarvCurrentUser / sarvCurrentRole) a moment after the session check, as in store-transfer.html
    for (var w = 0; w < 40; w++) { try { if ((typeof sarvCurrentUser !== 'undefined' && sarvCurrentUser) || (typeof sarvCurrentRole !== 'undefined' && sarvCurrentRole)) break; } catch (e) { break; } await new Promise(function (r) { setTimeout(r, 100); }); }
    var p = lsGet(PREF) || {};
    var mine = ''; try { mine = (await sarvUserStore_()) || ''; } catch (e) { }
    S.store = p.store != null ? p.store : (mine && !(typeof isAdmin === 'function' && isAdmin()) ? mine : '');
    if (MODE.fixed) S.store = MODE.fixed;   // a one-store button never shows the other store
    S.filters = Array.isArray(p.filters) ? p.filters.filter(function (k) { return L.SV_FILTERS.some(function (f) { return f.key === k; }); }) : [];
    S.sort = p.sort || 'name'; S.attrs = p.attrs || {}; S.showInactive = !!p.showInactive; S.catKind = p.catKind || 'all';
    var c = lsGet(CACHE); if (c && c.rows) { S.rows = c.rows; S.at = c.at; S.pipeErr = c.pipeErr || ''; }   // show the last data at once, then read fresh
    $('sv-boot').remove();
    if (MODE.fixed) { var sg = document.querySelector('.sv-seg'); if (sg) sg.style.display = 'none'; var h1 = document.querySelector('.sv-top h1'); if (h1) h1.textContent = 'Stock View · ' + MODE.name; try { document.title = 'Stock View · ' + MODE.name; } catch (e) { } }
    $('sv-main').hidden = false;
    $('sv-q').addEventListener('input', function () { S.q = this.value; paint(); });
    document.querySelector('.sv-seg').addEventListener('click', function (e) { var b = e.target.closest('[data-store]'); if (!b) return; S.store = b.getAttribute('data-store'); savePref(); paint(); });
    var kh = $('sv-kindhome'); if (kh) kh.addEventListener('click', function (e) { var b = e.target.closest('[data-kind]'); if (!b) return; S.catKind = b.getAttribute('data-kind'); savePref(); paint(); if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'smooth' }); });
    $('sv-fbtn').addEventListener('click', openFilters);
    $('sv-refresh').addEventListener('click', function () { load(true); });
    $('sv-csv').addEventListener('click', csv);
    $('sv-chips').addEventListener('click', function (e) {
      var f = e.target.closest('[data-unf]'), a = e.target.closest('[data-unattr]');
      if (f) { S.filters = S.filters.filter(function (k) { return k !== f.getAttribute('data-unf'); }); }
      if (a) { delete S.attrs[a.getAttribute('data-unattr')]; }
      if (f || a) { savePref(); paint(); }
    });
    document.addEventListener('click', function (e) {
      var cat = e.target.closest('[data-cat]'); if (cat) { openCat(cat.getAttribute('data-cat')); return; }
      var it = e.target.closest('[data-item]'); if (it) openItem(it.getAttribute('data-item'));
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && SHEETS.length) { e.preventDefault(); closeSheet(); }
      if (e.key === '/' && !SHEETS.length && document.activeElement !== $('sv-q')) { e.preventDefault(); $('sv-q').focus(); }
    });
    window.addEventListener('sarv-sync', function () { load(true); });   // the floating Sync button
    pull();
    paint();
    load(false);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.StockViewPage = { S: S, load: load, openItem: openItem, openCat: openCat, paint: paint };
})();
