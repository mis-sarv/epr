/* ════════════════════════════════════════════════════════════════════
   LAUNCHER: Item Requests   (launcher.html, with launcher-visitor.css + launcher-lock.css)
   ────────────────────────────────────────────────────────────────────
   A NEW ITEM for the ERP Item Master is no longer written by whoever types it: ERP › Master Data › Item Master
   › Add Item (and the "+ Add New Item" popup of the Inward / Outward / PR forms) sends a REQUEST
   (item_req_create). The people listed in ERP › Master Data › Dropdown Master › "Item Master › New Item
   Approvers" (erp_itemAddApprover) decide it HERE, on the launcher, and nowhere else:
     - an "Item Requests" tile on the home grid (only when something is waiting for the user, was decided in the
       last 3 days, or is the user's own request);
     - the list -> one request with EVERY field open to edit (the approver may correct name, description,
       category, UOM, GST, rate ...) -> Approve with his OWN PIN: the SERVER adds the item to the Item Master as
       the approver left it (item_req_decide) -> or Reject with a reason (and PIN);
     - the first decision counts; the Admin can decide any request; everybody sees their own requests, and can
       withdraw a pending one.
   - "Already in the Item Master?" (below the form): the approver can pick the EXISTING item from the Item Master list;
     Approve is then held back and Reject carries the reference ("Already in the Item Master: NAME (CODE)") in the
     reason, so the requester sees which item to use. It travels in the remarks text (no SQL).
   Everything is decided on the server (sql/ITEM_ADD_APPROVAL_MIGRATION.sql: item_req_inbox / item_req_decide /
   item_req_cancel): the approver test, the PIN, the duplicate-name check and the insert into `items` happen
   there. Without the migration there is no tile (and the ERP adds items directly, as before).
   Re-read every sarvSyncMs('launcher_approvals') while the launcher is on screen, with a short buzz on a new request.
   Plain classic script; it uses the launcher's own supabase client (SB) and the sheet / button / toast styles of
   launcher-lock.css and launcher-visitor.css.
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.self !== window.top) return;

  var K_TOKEN = 'sarv_sso_token', K_LOCK = 'sarv_launcher_locked';
  var POLL_MS = (window.sarvSyncMs ? sarvSyncMs('launcher_approvals', 5000) : 5000), AUTO_MS = 600;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function tok() { try { return localStorage.getItem(K_TOKEN) || ''; } catch (e) { return ''; } }
  function locked() { try { return !!localStorage.getItem(K_LOCK); } catch (e) { return false; } }
  function loggedIn() { var h = $('homeWrap'); return !!tok() && !!h && h.style.display !== 'none'; }
  function sbc() { try { return SB; } catch (e) { return null; } }
  function buzz(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { } }
  var toastT;
  function toast(msg) {
    var t = $('ls-toast');
    if (!t) { t = document.createElement('div'); t.id = 'ls-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('in'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('in'); }, 3200);
  }
  function when(iso) {
    if (!iso) return '-';
    var d = new Date(iso); if (isNaN(d)) return String(iso);
    try { return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) + ', ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }); } catch (e) { return d.toString(); }
  }
  function ago(iso) {
    var m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (!isFinite(m)) return '';
    return m < 1 ? 'now' : m < 60 ? m + ' min' : m < 1440 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : Math.floor(m / 1440) + ' d';
  }
  var IC = {
    box: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8l-9-5-9 5v8l9 5 9-5V8z"/><path d="M3.3 7.5L12 12.5l8.7-5M12 12.5V21"/><path d="M16 4.5l-8 4.5"/></svg>',
    chev: '<svg width="8" height="14" viewBox="0 0 8 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 1l6 6-6 6"/></svg>',
    back: '<svg width="11" height="19" viewBox="0 0 11 19" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 1.5L2 9.5l7.5 8"/></svg>',
    ref: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 10-2.3 5.7M20 4v7h-7"/></svg>'
  };

  /* ── server ─────────────────────────────────────────────────────────── */
  async function rpc(fn, args) {
    var sb = sbc(); if (!sb) return { ok: false, error: 'NET' };
    try {
      var r = await sb.rpc(fn, Object.assign({ p_token: tok() }, args || {}));
      if (r.error) {
        var c = r.error.code || '';
        if (c === 'PGRST202' || c === '42883') return { ok: false, error: 'NO_MIGRATION' };
        return { ok: false, error: 'RPC', detail: r.error.message || '' };
      }
      var d = r.data || {};
      if (d.success === false) return { ok: false, error: d.error || 'UNKNOWN', data: d };
      return { ok: true, data: d };
    } catch (e) { return { ok: false, error: 'NET' }; }
  }

  // the item's fields, in the order of the ERP Item Master form (kind: t text, n number, c category list, u UOM list, g GST list)
  var FIELDS = [
    { k: 'name', l: 'Item Name', t: 't', full: 1 },
    { k: 'uom', l: 'UOM', t: 'u' },
    { k: 'track_stock', l: 'Stock (Yes / No)', t: 's' },
    { k: 'description', l: 'Item Description', t: 't', full: 1 },
    { k: 'category', l: 'Category', t: 'c' },
    { k: 'make', l: 'Make / Brand', t: 't' },
    { k: 'item_size', l: 'Item Size', t: 't' },
    { k: 'material_type', l: 'Material Type', t: 't' },
    { k: 'sub_category', l: 'Minimum Stock Qty (MSV)', t: 'n' },
    { k: 'std_order_qty', l: 'Standard Order Qty', t: 'n' },
    { k: 'excess_tol_pct', l: 'PO Excess Allowed %', t: 'n' },
    { k: 'gst_pct', l: 'GST %', t: 'g' },
    { k: 'rate', l: 'Rate (₹)', t: 'n' },
    { k: 'avg_value_uom', l: 'Avg Value per UOM (₹)', t: 'n' }
  ];
  var GST = ['0', '5', '12', '18', '28'];
  var STATUS = { PENDING: ['Waiting', ''], APPROVED: ['Approved', 'ok'], REJECTED: ['Rejected', 'no'], CANCELLED: ['Withdrawn', 'gr'] };
  var ERR = {
    WRONG_PIN: 'Incorrect PIN', REASON_REQUIRED: 'Write the reason first', NOT_ALLOWED: 'Only the chosen approver (or the Admin) can decide',
    NOT_FOUND: 'This request no longer exists', NO_SESSION: 'Your session ended. Log in again.', NET: 'No internet. Try again.',
    NO_MIGRATION: 'The server needs ITEM_ADD_APPROVAL_MIGRATION.sql (Admin)',
    NAME_REQUIRED: 'The Item Name cannot be empty', NAME_TOO_LONG: 'The Item Name is too long (200 characters at most)',
    BAD_RATE: 'Rate must be a number (0 or more)', BAD_GST: 'GST % must be a number', BAD_PERCENT: 'GST % and PO Excess % must be 0 to 100',
    BAD_TOLERANCE: 'PO Excess Allowed % must be a number', BAD_STD_ORDER_QTY: 'Standard Order Qty must be a number', BAD_AVG_VALUE: 'Avg Value per UOM must be a number',
    ALREADY_IN_MASTER: 'An item with this name is already in the Item Master. Change the name or reject this request.'
  };

  var INBOX = null, NOMIG = false, busy = false, lastN = -1, timer = null;
  function lists() { return INBOX || { pending: [], recent: [], mine: [], categories: [], uoms: [] }; }
  // a decided request of the last 3 days / my own pending one keeps the tile on screen
  function mineLive() {
    return (lists().mine || []).filter(function (r) { return r.status === 'PENDING' || (r.decidedAt && Date.now() - new Date(r.decidedAt).getTime() < 3 * 86400000); });
  }
  async function refresh() {
    if (busy || NOMIG || !loggedIn()) return;
    busy = true; spin(true);
    var r = await rpc('item_req_inbox');
    busy = false; spin(false);
    if (!r.ok) { if (r.error === 'NO_MIGRATION') { NOMIG = true; INBOX = null; paint(); } return; }
    INBOX = r.data;
    var n = (INBOX.pending || []).length;
    var fresh = lastN >= 0 && n > lastN;
    if (fresh) { buzz([30, 60, 30]); toast(n - lastN === 1 ? 'A new item is waiting for your approval' : (n - lastN) + ' new items are waiting for your approval'); }
    lastN = n;
    paint(fresh);
    if (SHEET && SHEET.kind === 'list') renderList();
  }
  function spin(on) { var b = document.querySelector('.ir-ref'); if (b) b.classList.toggle('spin', !!on); }

  /* ── the tile ───────────────────────────────────────────────────────── */
  function paint(fresh) {
    var grid = $('appGrid'), old = $('irTile');
    if (old) old.remove();
    if (!grid || !INBOX || !loggedIn()) return;
    var d = lists(), wait = (d.pending || []).length, rec = (d.recent || []).length, mine = mineLive();
    if (!wait && !rec && !mine.length) return;
    var el = document.createElement('a');
    el.id = 'irTile';
    el.className = 'app lv-tile' + (fresh ? ' lv-new' : '');
    el.setAttribute('role', 'button'); el.tabIndex = 0;
    el.style.setProperty('--a', '#6366f1');
    var sub = wait ? (wait === 1 ? '1 new item is waiting for you' : wait + ' new items are waiting for you') + ' · edit if needed, approve with your PIN'
      : mine.length ? 'Your item request' + (mine.length > 1 ? 's' : '') + ': ' + mine.map(function (r) { return (STATUS[r.status] || [r.status])[0]; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(', ')
      : 'Nothing waiting · ' + rec + ' decided in the last 3 days';
    el.innerHTML = '<span class="tile">' + IC.box + '</span>'
      + '<span class="body"><span class="t">Item Requests</span><span class="s">' + esc(sub) + '</span></span>'
      + '<span class="cnt ' + (wait ? 'wait' : 'none') + '">' + (wait || '✓') + '</span>'
      + '<span class="go">→</span>';
    el.addEventListener('click', function (e) { e.preventDefault(); openList(); });
    el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openList(); } });
    var vt = $('visTile');
    if (vt && vt.parentNode === grid) grid.insertBefore(el, vt.nextSibling); else grid.insertBefore(el, grid.firstChild);
    var head = $('appsHead'), none = $('noApps');
    if (head) head.style.display = 'block';
    if (none) none.style.display = 'none';
  }

  /* ── sheets ─────────────────────────────────────────────────────────── */
  var SHEET = null;
  function openSheet(kind) {
    closeSheet(true);
    var scrim = document.createElement('div'); scrim.className = 'ls-scrim';
    var sh = document.createElement('div'); sh.className = 'ls-sheet'; sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-modal', 'true');
    sh.innerHTML = '<div class="ls-grab"></div><div class="lv-body"></div>';
    document.body.appendChild(scrim); document.body.appendChild(sh);
    requestAnimationFrame(function () { requestAnimationFrame(function () { scrim.classList.add('in'); sh.classList.add('in'); }); });
    scrim.addEventListener('click', function () { closeSheet(); });
    var g = sh.querySelector('.ls-grab'), y0 = null, dy = 0;
    g.addEventListener('pointerdown', function (e) { y0 = e.clientY; dy = 0; sh.style.transition = 'none'; try { g.setPointerCapture(e.pointerId); } catch (x) { } });
    g.addEventListener('pointermove', function (e) { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); sh.style.transform = 'translate(-50%,' + dy + 'px)'; });
    var end = function () { if (y0 == null) return; y0 = null; sh.style.transition = ''; sh.style.transform = ''; if (dy > 110) closeSheet(); };
    g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
    SHEET = { kind: kind, scrim: scrim, sh: sh, body: sh.querySelector('.lv-body') };
    return SHEET;
  }
  function closeSheet(now) {
    var s = SHEET; if (!s) return; SHEET = null;
    s.scrim.classList.remove('in'); s.sh.classList.remove('in');
    setTimeout(function () { s.scrim.remove(); s.sh.remove(); }, now ? 0 : 340);
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && SHEET) closeSheet(); });

  /* ── the list ───────────────────────────────────────────────────────── */
  function openList() {
    if (locked()) return;
    if (!SHEET || SHEET.kind !== 'list') openSheet('list');
    renderList();
    refresh();
  }
  function rowHtml(r, kind) {
    var it = r.finalItem || r.item || {}, st = STATUS[r.status] || [r.status, 'gr'];
    var chip = kind === 'pending' ? '<span class="lv-chip">' + esc(ago(r.requestedAt)) + '</span>'
      : '<span class="lv-chip ' + st[1] + '">' + esc(st[0]) + '</span>';
    if (r.edited && r.status === 'APPROVED') chip += '<span class="lv-chip gr">Edited</span>';
    var line = kind === 'pending' ? 'By ' + (r.requestedBy || '-') + (r.requestedEmp ? ' (' + r.requestedEmp + ')' : '') + ' · ' + when(r.requestedAt) + (r.approver ? ' · sent to ' + r.approver : '')
      : kind === 'mine' ? when(r.requestedAt) + (r.status === 'PENDING' && r.approver ? ' · sent to ' + r.approver : '') + (r.decidedBy && r.status !== 'CANCELLED' ? ' · ' + (r.status === 'APPROVED' ? 'approved' : 'rejected') + ' by ' + r.decidedBy : '') + (r.status === 'REJECTED' && r.remarks ? ' · ' + r.remarks : '')
      : (r.decidedBy ? 'By ' + r.decidedBy + ' · ' : '') + when(r.decidedAt) + ' · asked by ' + (r.requestedBy || '-');
    return '<button class="lv-row" data-id="' + esc(r.id) + '">'
      + '<span class="lv-av' + (r.status === 'REJECTED' ? ' r' : r.status === 'APPROVED' || r.status === 'PENDING' ? '' : ' g') + '">' + esc((String(it.name || '?').trim().charAt(0) || '?').toUpperCase()) + '</span>'
      + '<span class="lv-tx"><b>' + esc(it.name || '-') + '</b><small>' + esc([it.category, it.uom, it.make].filter(Boolean).join(' · ') || 'No category yet') + '</small><small class="l2">' + esc(line) + '</small>'
      + '<span class="lv-chips">' + chip + '</span></span>'
      + '<span class="lv-chev">' + IC.chev + '</span></button>';
  }
  function renderList() {
    if (!SHEET || SHEET.kind !== 'list') return;
    var d = lists(), isApr = !!(INBOX && INBOX.isApprover), wait = d.pending || [], rec = d.recent || [], mine = d.mine || [];
    var h = '<div class="lv-head"><div class="ls-title">Item Requests</div><button class="lv-ref ir-ref" title="Refresh" aria-label="Refresh">' + IC.ref + '</button></div>'
      + '<p class="ls-sub" style="text-align:left;margin:0 2px 4px">' + (isApr ? 'New items asked for the ERP Item Master. Open one, correct anything that is wrong, then approve with your PIN: it is added to the Item Master at once. Or reject it with a reason.'
        : 'The new items you asked for. An approver adds them to the Item Master.') + '</p>';
    if (isApr) {
      // BULK ADD (sql/ITEM_BULK_ADD_MIGRATION.sql): the requests of one sent sheet (same batchNo) are ONE card, decided in one go
      var bt = batches(wait), singles = wait.filter(function (r) { return !r.batchNo || (bt.map[r.batchNo] || []).length < 2; });
      h += '<div class="lv-sec">Waiting for you · ' + wait.length + '</div>'
        + (wait.length ? '<div class="lv-group">' + bt.order.filter(function (b) { return bt.map[b].length >= 2; }).map(function (b) { return batchRowHtml(b, bt.map[b]); }).join('')
          + singles.map(function (r) { return rowHtml(r, 'pending'); }).join('') + '</div>' : '<div class="lv-group"><div class="lv-empty">Nothing is waiting for you.</div></div>');
      if (rec.length) h += '<div class="lv-sec">Decided in the last 3 days</div><div class="lv-group">' + rec.map(function (r) { return rowHtml(r, 'recent'); }).join('') + '</div>';
    }
    if (mine.length) h += '<div class="lv-sec">My requests · last 30 days</div><div class="lv-group">' + mine.map(function (r) { return rowHtml(r, 'mine'); }).join('') + '</div>';
    else if (!isApr) h += '<div class="lv-group"><div class="lv-empty">You have not asked for a new item in the last 30 days.</div></div>';
    h += '<div class="lv-acts"><button class="ls-btn gray lv-close">Close</button></div>';
    SHEET.body.innerHTML = h;
    SHEET.body.querySelector('.lv-ref').addEventListener('click', refresh);
    SHEET.body.querySelector('.lv-close').addEventListener('click', function () { closeSheet(); });
    [].forEach.call(SHEET.body.querySelectorAll('.lv-row'), function (b) {
      b.addEventListener('click', function () { if (b.getAttribute('data-batch')) openBatch(b.getAttribute('data-batch')); else openDetail(b.getAttribute('data-id')); });
    });
    spin(busy);
  }

  /* ── BULK ADD batch: one card, every item with a tick, Approve / Reject the ticked ones with ONE PIN ── */
  var BAT = null;
  function batches(list) {
    var map = {}, order = [];
    (list || []).forEach(function (r) { if (!r.batchNo) return; if (!map[r.batchNo]) { map[r.batchNo] = []; order.push(r.batchNo); } map[r.batchNo].push(r); });
    return { map: map, order: order };
  }
  function batchRowHtml(b, rows) {
    var r0 = rows[0];
    return '<button class="lv-row" data-batch="' + esc(b) + '">'
      + '<span class="lv-av">' + rows.length + '</span>'
      + '<span class="lv-tx"><b>Bulk Add ' + esc(b) + ' · ' + rows.length + ' new items</b><small>' + esc(rows.slice(0, 4).map(function (r) { return (r.item || {}).name; }).join(', ') + (rows.length > 4 ? ' …' : '')) + '</small>'
      + '<small class="l2">By ' + esc(r0.requestedBy || '-') + (r0.requestedEmp ? ' (' + esc(r0.requestedEmp) + ')' : '') + ' · ' + esc(when(r0.requestedAt)) + (r0.approver ? ' · sent to ' + esc(r0.approver) : '') + '</small>'
      + '<span class="lv-chips"><span class="lv-chip">' + esc(ago(r0.requestedAt)) + '</span><span class="lv-chip gr">Approve in one go</span></span></span>'
      + '<span class="lv-chev">' + IC.chev + '</span></button>';
  }
  function openBatch(b) {
    var rows = (batches(lists().pending).map[b]) || [];
    if (!rows.length) { toast('This batch is no longer waiting'); backToList(); return; }
    var keep = BAT && BAT.b === b ? BAT.off : {};
    BAT = { b: b, off: keep };
    if (!SHEET) openSheet('batch'); SHEET.kind = 'batch';
    renderBatch();
  }
  function batchRows() { return BAT ? ((batches(lists().pending).map[BAT.b]) || []) : []; }
  function renderBatch() {
    if (!SHEET || !BAT) return;
    var rows = batchRows(), on = rows.filter(function (r) { return !BAT.off[r.id]; });
    var cell = function (v) { return '<td style="padding:6px 8px;border-top:1px solid rgba(127,127,127,.18);white-space:nowrap">' + esc(v == null || v === '' ? '—' : v) + '</td>'; };
    var r0 = rows[0] || {};
    var h = '<div class="ls-nav"><button class="ls-back lv-back">' + IC.back + ' Item Requests</button></div>'
      + '<div class="ls-title">Bulk Add ' + esc(BAT.b) + '</div>'
      + '<p class="ls-sub">' + rows.length + ' new items asked by ' + esc(r0.requestedBy || '-') + (r0.requestedEmp ? ' (' + esc(r0.requestedEmp) + ')' : '') + ' · ' + esc(when(r0.requestedAt))
      + '. Untick an item to leave it waiting, tap its name to correct it first. Approve adds the ticked items to the Item Master at once.</p>'
      + '<div style="overflow:auto;max-height:52vh;border-radius:12px;border:1px solid rgba(127,127,127,.22)"><table style="border-collapse:collapse;font-size:13px;min-width:100%">'
      + '<thead><tr style="font-size:11px;text-transform:uppercase;opacity:.7;text-align:left"><th style="padding:6px 8px"><input type="checkbox" class="ib-all"' + (on.length === rows.length ? ' checked' : '') + ' aria-label="Tick all"></th>'
      + '<th style="padding:6px 8px">Item</th><th style="padding:6px 8px">UOM</th><th style="padding:6px 8px">Stock</th><th style="padding:6px 8px">Category</th><th style="padding:6px 8px">Make</th><th style="padding:6px 8px">Size</th><th style="padding:6px 8px">GST %</th><th style="padding:6px 8px">Rate</th></tr></thead><tbody>'
      + rows.map(function (r) {
        var it = r.item || {}, no = stockVal(it.track_stock) === 'NO';
        return '<tr><td style="padding:6px 8px;border-top:1px solid rgba(127,127,127,.18)"><input type="checkbox" class="ib-one" data-id="' + esc(r.id) + '"' + (BAT.off[r.id] ? '' : ' checked') + '></td>'
          + '<td style="padding:6px 8px;border-top:1px solid rgba(127,127,127,.18)"><a href="#" class="ib-open" data-id="' + esc(r.id) + '" style="font-weight:700;color:inherit">' + esc(it.name || '-') + '</a>'
          + (it.description ? '<div style="font-size:11px;opacity:.65">' + esc(it.description) + '</div>' : '') + '</td>'
          + cell(it.uom) + cell(no ? 'NO' : 'YES') + cell(no ? '' : it.category) + cell(no ? '' : it.make) + cell(no ? '' : it.item_size) + cell(no ? '' : it.gst_pct) + cell(no ? '' : it.rate) + '</tr>';
      }).join('') + '</tbody></table></div>'
      + '<div class="lv-err" aria-live="polite"></div>'
      + '<div class="lv-acts"><button class="ls-btn red ib-rej"' + (on.length ? '' : ' disabled') + '>Reject ' + on.length + '</button><button class="ls-btn green ib-apr"' + (on.length ? '' : ' disabled') + '>Approve ' + on.length + '</button></div>';
    SHEET.body.innerHTML = h;
    var q = function (s) { return SHEET.body.querySelector(s); };
    q('.lv-back').addEventListener('click', function () { BAT = null; backToList(); });
    q('.ib-all').addEventListener('change', function (e) { rows.forEach(function (r) { if (e.target.checked) delete BAT.off[r.id]; else BAT.off[r.id] = 1; }); renderBatch(); });
    [].forEach.call(SHEET.body.querySelectorAll('.ib-one'), function (c) { c.addEventListener('change', function () { if (c.checked) delete BAT.off[c.getAttribute('data-id')]; else BAT.off[c.getAttribute('data-id')] = 1; renderBatch(); }); });
    [].forEach.call(SHEET.body.querySelectorAll('.ib-open'), function (a) { a.addEventListener('click', function (e) { e.preventDefault(); openDetail(a.getAttribute('data-id')); }); });
    q('.ib-apr').addEventListener('click', function () { askBatchPin('APPROVE'); });
    q('.ib-rej').addEventListener('click', function () { askBatchPin('REJECT'); });
  }
  function askBatchPin(act) {
    var ids = batchRows().filter(function (r) { return !BAT.off[r.id]; }).map(function (r) { return r.id; });
    if (!ids.length) return;
    var rej = act === 'REJECT';
    SHEET.body.innerHTML = '<div class="ls-nav"><button class="ls-back lv-back">' + IC.back + ' ' + esc(BAT.b) + '</button></div>'
      + '<div class="ls-title">' + (rej ? 'Reject ' : 'Approve ') + ids.length + ' items</div>'
      + '<p class="ls-sub">' + (rej ? 'Write why these ' + ids.length + ' items are not added, then your PIN. The requester sees the reason.'
        : 'Enter your PIN to add these ' + ids.length + ' items to the Item Master in one go. An item whose name is in the Item Master by now is skipped and named.') + '</p>'
      + (rej ? '<textarea class="lv-reason" placeholder="Reason (the requester sees it)" maxlength="400"></textarea>' : '')
      + '<div class="lv-pinbox"><input class="lv-pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="PIN" aria-label="Your PIN" name="ib-approve-pin"></div>'
      + '<div class="lv-err" aria-live="polite"></div>'
      + '<div class="lv-acts"><button class="ls-btn gray lv-cancel">Cancel</button><button class="ls-btn ' + (rej ? 'red' : 'green') + ' lv-go">' + (rej ? 'Reject ' : 'Approve ') + ids.length + '</button></div>';
    var q = function (s) { return SHEET.body.querySelector(s); };
    var pin = q('.lv-pin'), reason = q('.lv-reason');
    var back = function () { clearTimeout(autoT); renderBatch(); };
    q('.lv-back').addEventListener('click', back); q('.lv-cancel').addEventListener('click', back);
    q('.lv-go').addEventListener('click', function () { submitBatch(act, ids); });
    pin.addEventListener('input', function () {
      pin.value = pin.value.replace(/\D/g, '').slice(0, 8); q('.lv-err').textContent = ''; clearTimeout(autoT);
      if (!rej && pin.value.length >= 4) autoT = setTimeout(function () { submitBatch(act, ids); }, AUTO_MS);
    });
    pin.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(autoT); submitBatch(act, ids); } });
    setTimeout(function () { (reason || pin).focus(); }, 280);
  }
  async function submitBatch(act, ids) {
    if (sending || !SHEET) return;
    var q = function (s) { return SHEET.body.querySelector(s); };
    var pin = q('.lv-pin'), reason = q('.lv-reason'), err = q('.lv-err'), go = q('.lv-go');
    if (!pin) return;
    if (act === 'REJECT' && !(reason && reason.value.trim())) { err.textContent = ERR.REASON_REQUIRED; reason.focus(); return; }
    if (pin.value.length < 4) { err.textContent = 'Enter your PIN'; pin.focus(); return; }
    sending = true; go.disabled = true; go.textContent = act === 'REJECT' ? 'Rejecting...' : 'Adding ' + ids.length + '...';
    var r = await rpc('item_req_decide_batch', { p_ids: ids, p_action: act, p_pin: pin.value, p_remarks: reason ? reason.value.trim() : null });
    sending = false;
    if (!SHEET) return;
    if (!r.ok) {
      go.disabled = false; go.textContent = (act === 'REJECT' ? 'Reject ' : 'Approve ') + ids.length;
      err.textContent = r.error === 'NO_MIGRATION' ? 'The server needs ITEM_BULK_ADD_MIGRATION.sql (Admin)' : (ERR[r.error] || ('Not saved: ' + (r.detail || r.error)));
      if (r.error === 'WRONG_PIN') { buzz([14, 50, 14]); pin.value = ''; pin.classList.remove('shake'); void pin.offsetWidth; pin.classList.add('shake'); pin.focus(); }
      return;
    }
    buzz(20);
    var d = r.data || {}, res = d.results || [], skip = res.filter(function (x) { return x.status === 'SKIPPED'; });
    var why = { ALREADY_IN_MASTER: 'already in the Item Master', ALREADY_DONE: 'already decided', NOT_ALLOWED: 'sent to another approver', NOT_FOUND: 'no longer there' };
    toast((act === 'REJECT' ? d.done + ' item(s) rejected' : d.done + ' item(s) added to the Item Master') + (skip.length ? ' · ' + skip.length + ' skipped' : ''));
    if (skip.length) {
      SHEET.body.innerHTML = '<div class="ls-title">' + (act === 'REJECT' ? 'Rejected ' : 'Added ') + d.done + ' of ' + ids.length + '</div>'
        + '<p class="ls-sub">These were not ' + (act === 'REJECT' ? 'rejected' : 'added') + ':</p><div class="lv-group">'
        + skip.map(function (x) { return '<div class="lv-kv"><span>' + esc(x.name || '-') + '</span><b>' + esc(why[x.error] || ERR[x.error] || x.detail || x.error) + '</b></div>'; }).join('')
        + '</div><div class="lv-acts"><button class="ls-btn gray lv-ok">OK</button></div>';
      SHEET.body.querySelector('.lv-ok').addEventListener('click', function () { BAT = null; backToList(); });
      refresh(); return;
    }
    BAT = null; backToList();
  }
  function backToList() { if (!SHEET) return; SHEET.kind = 'list'; DET = null; renderList(); refresh(); }

  /* ── Item Master list for the "already exists" pick (read once, kept 5 min) ─────────────────── */
  var ITEMS = { at: 0, list: null, busy: null };
  function loadItems() {
    if (ITEMS.list && Date.now() - ITEMS.at < 300000) return Promise.resolve(ITEMS.list);
    if (ITEMS.busy) return ITEMS.busy;
    ITEMS.busy = (async function () {
      var sb = sbc(), out = [];
      try {
        for (var off = 0; ; off += 1000) {
          var r = await sb.from('items').select('item_code,name,description,category,uom,make,item_size,rate,is_active').order('name').range(off, off + 999);
          if (r.error) throw r.error;
          out = out.concat(r.data || []);
          if (!r.data || r.data.length < 1000) break;
        }
        ITEMS.list = out; ITEMS.at = Date.now(); ensureDatalists();
      } catch (e) { ITEMS.list = null; }
      ITEMS.busy = null;
      return ITEMS.list;
    })();
    return ITEMS.busy;
  }
  /* The text boxes of the form suggest what the Item Master already holds (Item Name, Description, Make / Brand, Item Size,
     Material Type), so a new item is written in the same format. A <datalist> per field, filled from ITEMS (the list read for
     the existing-item pick); ios-dropdown.js turns the boxes' list into the search popup. Values are the saved ones, trimmed,
     capitals, each once, A-Z. */
  var DL_FIELDS = ['name', 'description', 'make', 'item_size', 'material_type'];
  function ensureDatalists() {
    if (!ITEMS.list) return;
    DL_FIELDS.forEach(function (k) {
      var seen = {}, vals = [];
      ITEMS.list.forEach(function (i) {
        var v = String(i[k] == null ? '' : i[k]).trim().toUpperCase();
        if (v && !seen[v]) { seen[v] = 1; vals.push(v); }
      });
      vals.sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); });
      var id = 'irdl-' + k, dl = $(id);
      if (!dl) { dl = document.createElement('datalist'); dl.id = id; document.body.appendChild(dl); }
      dl.innerHTML = vals.map(function (v) { return '<option value="' + esc(v) + '"></option>'; }).join('');
    });
  }
  function exLabel(it) { return (it.name || '') + ' · ' + (it.item_code || '') + (it.category ? ' · ' + it.category : '') + (it.is_active === false ? ' · INACTIVE' : ''); }
  function exRef(it) { return 'Already in the Item Master: ' + (it.name || '') + ' (' + (it.item_code || '') + ')'; }
  function exFind(code) { return ((ITEMS.list || []).filter(function (i) { return i.item_code === code; })[0]) || null; }

  /* ── one request ────────────────────────────────────────────────────── */
  var DET = null;   // { id, row, edit }  edit = the form as the approver has it now
  function findRow(id) {
    var d = lists(), all = [].concat(d.pending || [], d.recent || [], d.mine || []);
    return all.filter(function (r) { return r.id === id; })[0] || null;
  }
  function openDetail(id) {
    var row = findRow(id); if (!row) return;
    if (!SHEET) openSheet('detail');
    SHEET.kind = 'detail';
    DET = { id: id, row: row, edit: null, exist: '' };
    if (INBOX && INBOX.isApprover && row.status === 'PENDING') loadItems();   // start reading the Item Master list for the existing-item pick   // exist = the Item Code of the existing item picked to reject against
    renderDetail();
  }
  function opt(list, cur, blank) {
    var vals = (list || []).slice();
    if (cur && vals.indexOf(cur) < 0) vals.unshift(cur);
    return (blank ? '<option value="">— none —</option>' : '') + vals.map(function (v) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('');
  }
  function fieldHtml(f, v) {
    var val = v == null ? '' : String(v), d = lists(), ctl;
    if (f.t === 's') val = stockVal(v);
    if (f.t === 'c') ctl = '<select data-f="' + f.k + '">' + opt(d.categories, String(val).toUpperCase(), true) + '</select>';
    else if (f.t === 'u') ctl = '<select data-f="' + f.k + '">' + opt(d.uoms.length ? d.uoms : ['PCS'], String(val).toUpperCase() || 'PCS', false) + '</select>';
    else if (f.t === 's') ctl = '<select data-f="' + f.k + '"><option value="YES"' + (val === 'YES' ? ' selected' : '') + '>YES - keeps stock</option><option value="NO"' + (val === 'NO' ? ' selected' : '') + '>NO - name only, no stock</option></select>';
    else if (f.t === 'g') ctl = '<select data-f="' + f.k + '">' + opt(GST, String(Number(val)), false) + '</select>';
    else if (f.t === 'n') ctl = '<input data-f="' + f.k + '" type="number" min="0" step="any" inputmode="decimal" value="' + esc(val) + '">';
    else ctl = '<input data-f="' + f.k + '" type="text" maxlength="200" autocomplete="off" style="text-transform:uppercase"' + (DL_FIELDS.indexOf(f.k) >= 0 ? ' list="irdl-' + f.k + '"' : '') + ' value="' + esc(val) + '">';
    return '<div class="ir-f' + (f.full ? ' full' : '') + '"><label>' + esc(f.l) + '</label>' + ctl + '</div>';
  }
  function readForm() {
    var o = {};
    FIELDS.forEach(function (f) { var e = SHEET.body.querySelector('[data-f="' + f.k + '"]'); o[f.k] = e ? String(e.value).trim() : ''; });
    return o;
  }
  // Stock Yes / No: a request made before the field existed (no key) is Yes; false / 'NO' is No
  function stockVal(v) { var s = String(v == null ? 'YES' : v).trim().toUpperCase(); return (s === 'FALSE' || s === 'NO' || s === 'N' || s === '0') ? 'NO' : 'YES'; }
  var norm = function (v) { var s = v == null ? '' : String(v).trim().toUpperCase(); return s !== '' && !isNaN(Number(s)) ? String(Number(s)) : s; };
  function changedFields(now, orig) { return FIELDS.filter(function (f) { return f.t === 's' ? stockVal(now[f.k]) !== stockVal(orig[f.k]) : norm(now[f.k]) !== norm(orig[f.k]); }); }

  function renderDetail() {
    if (!SHEET || !DET) return;
    var r = DET.row, it = r.finalItem || r.item || {}, st = STATUS[r.status] || [r.status, 'gr'];
    var isApr = !!(INBOX && INBOX.isApprover), pending = r.status === 'PENDING';
    var h = '<div class="ls-nav"><button class="ls-back lv-back">' + IC.back + ' Item Requests</button></div>'
      + '<div class="ls-title">' + esc(it.name || 'New item') + '</div>'
      + '<p class="ls-sub">Asked by ' + esc(r.requestedBy || '-') + (r.requestedEmp ? ' (' + esc(r.requestedEmp) + ')' : '') + ' · ' + esc(when(r.requestedAt)) + ' · <b>' + esc(st[0]) + '</b></p>';
    var kv = function (k, val) { return val ? '<div class="lv-kv"><span>' + esc(k) + '</span><b>' + val + '</b></div>' : ''; };
    if (pending && isApr) {
      // the form: every field open, what the approver types is what the server adds
      var cur = DET.edit || it;
      h += '<div class="lv-sec">Item details · you can edit anything</div><div class="ir-form">' + FIELDS.map(function (f) { return fieldHtml(f, cur[f.k]); }).join('') + '</div>';
      if (r.note) h += '<p class="ls-sub" style="text-align:left;margin:8px 2px 0">Note: ' + esc(r.note) + '</p>';
      // already in the Item Master? pick it: Approve is held, Reject sends the reference to the requester
      h += '<div class="lv-sec">Already in the Item Master?</div><div class="ir-form"><div class="ir-f full"><label>Existing item (pick it to reject this request with the reference)</label>'
        + '<select class="ir-ex" data-iosdd-search="1"><option value="">' + (ITEMS.list ? '— none: it is a new item —' : 'Loading the Item Master...') + '</option></select></div>'
        + '<div class="ir-f full ir-exinfo" style="display:none"></div></div>';
      h += '<div class="ir-chg" aria-live="polite"></div><div class="lv-err" aria-live="polite"></div>'
        + '<div class="lv-acts"><button class="ls-btn red lv-rej">Reject</button><button class="ls-btn green lv-apr">Approve</button></div>';
    } else {
      h += '<div class="lv-sec">Item</div><div class="lv-group">'
        + FIELDS.map(function (f) { var v = f.t === 's' ? stockVal(it[f.k]) : it[f.k]; return kv(f.l, v == null || v === '' ? '' : esc(v)); }).join('') + '</div>';
      h += '<div class="lv-sec">Request</div><div class="lv-group">'
        + kv('Status', esc(st[0]))
        + kv('Sent to', r.approver ? esc(r.approver) + (r.approverEmp ? ' (' + esc(r.approverEmp) + ')' : '') : '')
        + kv('Decided by', r.decidedBy ? esc(r.decidedBy) + (r.decidedEmp ? ' (' + esc(r.decidedEmp) + ')' : '') : '')
        + kv('When', r.decidedAt ? esc(when(r.decidedAt)) : '')
        + kv('Remarks', r.remarks ? esc(r.remarks) : '')
        + kv('Item Code', r.itemCode ? esc(r.itemCode) : '')
        + (r.edited && r.status === 'APPROVED' ? kv('Edited', 'The approver corrected it before adding') : '')
        + kv('Note', r.note ? esc(r.note) : '') + '</div>';
      h += '<div class="lv-err" aria-live="polite"></div><div class="lv-acts">'
        + (pending && !isApr ? '<button class="ls-btn red lv-wd">Withdraw request</button>' : '')
        + '<button class="ls-btn gray lv-back2">Back</button></div>';
    }
    SHEET.body.innerHTML = h;
    var q = function (s) { return SHEET.body.querySelector(s); };
    // Stock = No: only Item Name, UOM and Stock stay (a name only, nothing else is asked)
    var stk = q('[data-f="track_stock"]');
    if (stk) {
      var syncStock = function () {
        FIELDS.forEach(function (f) {
          if (f.k === 'name' || f.k === 'uom' || f.k === 'track_stock') return;
          var e = SHEET.body.querySelector('[data-f="' + f.k + '"]'), box = e && e.closest('.ir-f');
          if (box) box.style.display = stk.value === 'NO' ? 'none' : '';
        });
      };
      stk.addEventListener('change', syncStock); syncStock();
    }
    q('.lv-back').addEventListener('click', backToList);
    if (q('.lv-back2')) q('.lv-back2').addEventListener('click', backToList);
    if (q('.lv-wd')) q('.lv-wd').addEventListener('click', withdraw);
    if (q('.lv-apr')) {
      // "n field(s) changed" while the approver edits
      var upd = function () {
        var ch = changedFields(readForm(), r.item || {});
        q('.ir-chg').textContent = ch.length ? 'You changed: ' + ch.map(function (f) { return f.l; }).join(', ') : '';
        q('.lv-err').textContent = '';
      };
      SHEET.body.querySelector('.ir-form').addEventListener('input', upd);
      SHEET.body.querySelector('.ir-form').addEventListener('change', upd);
      upd();
      q('.lv-apr').addEventListener('click', function () {
        var f = readForm();
        if (!f.name) { q('.lv-err').textContent = ERR.NAME_REQUIRED; return; }
        DET.edit = f; askPin('APPROVE');
      });
      q('.lv-rej').addEventListener('click', function () { DET.edit = readForm(); askPin('REJECT'); });
      wireExisting();
    }
  }
  // the "Existing item" dropdown: filled once the Item Master list is read; picking one holds Approve and shows the item
  function wireExisting() {
    var sel = SHEET.body.querySelector('.ir-ex'), info = SHEET.body.querySelector('.ir-exinfo'), apr = SHEET.body.querySelector('.lv-apr'), rej = SHEET.body.querySelector('.lv-rej');
    if (!sel) return;
    var id = DET.id;
    var paint = function () {
      var it = DET.exist ? exFind(DET.exist) : null;
      if (apr) { apr.disabled = !!it; apr.title = it ? 'Clear the existing item to approve this request' : ''; apr.style.opacity = it ? '.45' : ''; }
      if (rej) rej.textContent = it ? 'Reject: already exists' : 'Reject';
      if (!info) return;
      if (!it) { info.style.display = 'none'; info.innerHTML = ''; return; }
      info.style.display = '';
      info.innerHTML = '<div class="lv-group" style="margin:0">'
        + [['Item', it.name], ['Item Code', it.item_code], ['Description', it.description], ['Category', it.category], ['UOM', it.uom], ['Make', it.make], ['Size', it.item_size], ['Rate', it.rate ? '₹' + it.rate : ''], ['Status', it.is_active === false ? 'Inactive' : '']]
          .filter(function (p) { return p[1]; }).map(function (p) { return '<div class="lv-kv"><span>' + esc(p[0]) + '</span><b>' + esc(p[1]) + '</b></div>'; }).join('')
        + '</div><p class="ls-sub" style="text-align:left;margin:6px 2px 0">Reject sends this item to ' + esc(DET.row.requestedBy || 'the requester') + ' as the one to use. Approve is held back while it is picked.</p>';
    };
    var fill = function (list) {
      if (!SHEET || !DET || DET.id !== id) return;
      if (!list) { sel.innerHTML = '<option value="">The Item Master list could not be read</option>'; return; }
      sel.innerHTML = '<option value="">— none: it is a new item —</option>' + list.map(function (i) {
        return '<option value="' + esc(i.item_code) + '"' + (i.item_code === DET.exist ? ' selected' : '') + '>' + esc(exLabel(i)) + '</option>'; }).join('');
      paint();
    };
    sel.addEventListener('change', function () { DET.exist = sel.value || ''; paint(); });
    if (ITEMS.list) fill(ITEMS.list); else loadItems().then(fill);
  }

  async function withdraw() {
    if (!DET) return;
    var id = DET.id, err = SHEET.body.querySelector('.lv-err');
    var r = await rpc('item_req_cancel', { p_id: id });
    if (!r.ok) { if (err) err.textContent = r.error === 'ALREADY_DONE' ? 'It was already decided.' : (ERR[r.error] || 'Not saved: ' + (r.detail || r.error)); if (r.error === 'ALREADY_DONE') refresh(); return; }
    toast('Request withdrawn'); backToList();
  }

  /* ── PIN step: Approve (PIN only) / Reject (reason + PIN) ───────────── */
  var autoT = null, sending = false;
  function askPin(act) {
    if (!SHEET || !DET) return;
    var r = DET.row, rej = act === 'REJECT', f = DET.edit || r.item || {};
    var ch = changedFields(f, r.item || {});
    SHEET.body.innerHTML = '<div class="ls-nav"><button class="ls-back lv-back">' + IC.back + ' ' + esc(f.name || 'Item') + '</button></div>'
      + '<div class="ls-title">' + (rej ? 'Reject the item' : 'Approve the item') + '</div>'
      + '<p class="ls-sub">' + (rej ? 'Write why <b>' + esc(f.name || r.item.name) + '</b> is not added to the Item Master, then your PIN. ' + esc(r.requestedBy || 'The requester') + ' sees the reason.'
        : 'Enter your PIN to add <b>' + esc(f.name) + '</b> to the Item Master' + (ch.length ? ' with your ' + ch.length + ' correction' + (ch.length > 1 ? 's' : '') : '') + '.') + '</p>'
      + (rej ? '<textarea class="lv-reason" placeholder="Reason (the requester sees it)" maxlength="400"></textarea>' : '')
      + '<div class="lv-pinbox"><input class="lv-pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="PIN" aria-label="Your PIN" name="ir-approve-pin"></div>'
      + '<div class="lv-err" aria-live="polite"></div>'
      + '<div class="lv-acts"><button class="ls-btn gray lv-cancel">Cancel</button><button class="ls-btn ' + (rej ? 'red' : 'green') + ' lv-go">' + (rej ? 'Reject' : 'Approve') + '</button></div>';
    var q = function (s) { return SHEET.body.querySelector(s); };
    var pin = q('.lv-pin'), reason = q('.lv-reason');
    var ex = rej && DET.exist ? exFind(DET.exist) : null;
    if (reason && ex) {   // the pick is the reason's start; the approver may add to it
      reason.value = exRef(ex) + '. Please use this item.';
      var sub = q('.ls-sub'); if (sub) sub.innerHTML += ' <b>' + esc(ex.name) + ' (' + esc(ex.item_code) + ')</b> is sent as the existing item.';
    }
    var back = function () { clearTimeout(autoT); renderDetail(); };   // the edits are kept in DET.edit
    q('.lv-back').addEventListener('click', back); q('.lv-cancel').addEventListener('click', back);
    q('.lv-go').addEventListener('click', function () { submit(act); });
    pin.addEventListener('input', function () {
      pin.value = pin.value.replace(/\D/g, '').slice(0, 8);
      q('.lv-err').textContent = '';
      clearTimeout(autoT);
      if (!rej && pin.value.length >= 4) autoT = setTimeout(function () { submit(act); }, AUTO_MS);   // a reject waits for the button
    });
    pin.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(autoT); submit(act); } });
    setTimeout(function () { (reason || pin).focus(); }, 280);
  }
  async function submit(act) {
    if (sending || !SHEET || !DET) return;
    var q = function (s) { return SHEET.body.querySelector(s); };
    var pin = q('.lv-pin'), reason = q('.lv-reason'), err = q('.lv-err'), go = q('.lv-go');
    if (!pin) return;
    if (act === 'REJECT' && !(reason && reason.value.trim())) { err.textContent = ERR.REASON_REQUIRED; reason.focus(); return; }
    if (pin.value.length < 4) { err.textContent = 'Enter your PIN'; pin.focus(); return; }
    sending = true; go.disabled = true; go.textContent = act === 'REJECT' ? 'Rejecting...' : 'Adding...';
    var id = DET.id, name = (DET.edit && DET.edit.name) || (DET.row.item || {}).name || 'Item';
    var remarks = reason ? reason.value.trim() : null;
    var exIt = act === 'REJECT' && DET.exist ? exFind(DET.exist) : null;
    if (exIt && remarks && remarks.indexOf(exIt.item_code) < 0) remarks = exRef(exIt) + '. ' + remarks;   // the reference is never lost if the text was rewritten
    var r = await rpc('item_req_decide', { p_id: id, p_action: act, p_pin: pin.value, p_edit: act === 'APPROVE' ? DET.edit : null, p_remarks: remarks });
    sending = false;
    if (!SHEET || !DET || DET.id !== id) return;
    if (!r.ok) {
      if (r.error === 'ALREADY_DONE') {
        var s = ((r.data || {}).request || {}).status || '';
        toast(name + ': already ' + ((STATUS[s] || [s || 'decided'])[0]).toLowerCase() + (((r.data || {}).request || {}).decidedBy ? ' by ' + r.data.request.decidedBy : ''));
        backToList(); return;
      }
      go.disabled = false; go.textContent = act === 'REJECT' ? 'Reject' : 'Approve';
      err.textContent = ERR[r.error] || ('Not saved: ' + (r.detail || r.error));
      if (r.error === 'WRONG_PIN') { buzz([14, 50, 14]); pin.value = ''; pin.classList.remove('shake'); void pin.offsetWidth; pin.classList.add('shake'); pin.focus(); }
      // a clash with an item that exists now: back to the form, where the name can be changed
      if (r.error === 'ALREADY_IN_MASTER' || /^BAD_|^NAME_/.test(r.error)) { setTimeout(function () { if (SHEET && DET && DET.id === id) { renderDetail(); var e2 = SHEET.body.querySelector('.lv-err'); if (e2) e2.textContent = ERR[r.error]; } }, 1400); }
      return;
    }
    buzz(20);
    toast(act === 'REJECT' ? name + ' rejected' + (exIt ? ' (existing item ' + exIt.item_code + ' sent)' : '') + '. The requester sees the reason.' : name + ' added to the Item Master' + ((r.data || {}).itemCode ? ' (' + r.data.itemCode + ')' : '') + '.');
    backToList();
  }

  /* ── when to read the list ──────────────────────────────────────────── */
  // called by launcher.html's renderHome after it redraws the grid (the tile goes with the old grid)
  window.itemReqTile = function () { paint(false); refresh(); start(); };
  function start() {
    if (timer) return;
    timer = setInterval(function () { if (document.visibilityState !== 'hidden') tick(); }, POLL_MS);
  // CHANGE CHECK (offline-sync.js, sql/CHANGE_SIGNAL_MIGRATION.sql): the timer reads the list only when area 'item_req' changed (or every 2 min); a read after an action / on coming back calls refresh() directly
  function tick() { if (window.sarvChgTick) window.sarvChgTick('launcher:item_req', ['item_req'], refresh); else refresh(); }
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') refresh(); });
  window.addEventListener('pageshow', function (e) { if (e.persisted) refresh(); });
  if (window.AprQ) AprQ.reg('item', { label: 'Item Request', refresh: refresh, open: function (id) { openDetail(id); },
    items: function () {
      return ((INBOX || {}).pending || []).map(function (r) {
        var it = r.finalItem || r.item || {};
        return { id: r.id, title: it.name || '-', sub: ['New item', [it.category, it.uom].filter(Boolean).join(' · '), 'by ' + (r.requestedBy || '-')].filter(Boolean).join(' · '), since: r.requestedAt };
      });
    } });
  if (loggedIn()) window.itemReqTile();
})();
