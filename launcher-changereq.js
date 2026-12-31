/* ════════════════════════════════════════════════════════════════════
   LAUNCHER: Edit / Cancel Requests   (launcher.html, with launcher-visitor.css + launcher-lock.css)
   ────────────────────────────────────────────────────────────────────
   ERP › Store › Print History / Reports: Edit and Cancel of a saved Inward / Outward / Issue bill are shown to every user,
   but each one needs the approval of a user with the MD or GM role (rcr_request, sql/RECORD_CHANGE_APPROVAL_MIGRATION.sql).
   The MD or GM decides HERE, on the launcher, and nowhere else:
     - an "Edit / Cancel Requests" tile (only when something waits for the MD / GM, was decided in the last 3 days, or is the
       user's own request);
     - the list -> one request with the bill's full details (Bill No., type, party, invoice, date, amount, items ...),
       the requester and the REMARKS he wrote -> Approve with that person's OWN PIN (the requester may then edit / cancel that
       one bill ONCE within 24 hours) or Reject with a reason (and PIN).
   An MD may decide his own request (decided with the owner). Everybody sees their own requests and can withdraw a pending
   one. The server (rcr_inbox / rcr_decide / rcr_withdraw) checks the MD / GM role, the PIN and that the bill is still there.
   Without the migration there is no tile. Re-read every sarvSyncMs('launcher_approvals') while the launcher is on screen,
   with a short buzz on a new request. Plain classic script; uses the launcher's own supabase client (SB) and the sheet /
   button / toast styles of launcher-lock.css and launcher-visitor.css.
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
    t.textContent = msg; t.classList.add('in'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('in'); }, 3600);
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
    doc: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 14l1.6 1.6L14 12"/></svg>',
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
  /* whoever decided, with the role the server recorded (decided_role: MD or GM) */
  function rcrWho(r) { return String((r && r.decidedBy) || '') + (r && r.decidedRole ? ' (' + r.decidedRole + ')' : ''); }
  var STATUS = { PENDING: ['Waiting', ''], APPROVED: ['Approved', 'ok'], REJECTED: ['Rejected', 'no'], USED: ['Done', 'ok'], WITHDRAWN: ['Withdrawn', 'gr'], EXPIRED: ['Expired', 'gr'] };
  var ERR = {
    WRONG_PIN: 'Incorrect PIN', TOO_MANY_ATTEMPTS: 'Too many wrong PINs. Wait 15 minutes and try again.', PIN_CHECK_UNAVAILABLE: 'The PIN could not be checked now. Try again.',
    REASON_REQUIRED: 'Write the reason first', NOT_ALLOWED: 'Only a user with the MD or GM role can decide', NOT_FOUND: 'This request no longer exists',
    NO_SESSION: 'Your session ended. Log in again.', NET: 'No internet. Try again.', NO_MIGRATION: 'The server needs RECORD_CHANGE_APPROVAL_MIGRATION.sql (Admin)',
    RECORD_GONE: 'The bill is no longer in the database.', CANCELLED: 'The bill was cancelled meanwhile, so there is nothing to approve.'
  };

  var INBOX = null, NOMIG = false, busy = false, lastN = -1, timer = null;
  function lists() { return INBOX || { pending: [], recent: [], mine: [] }; }
  function mineLive() {
    return (lists().mine || []).filter(function (r) { return r.status === 'PENDING' || r.status === 'APPROVED' || (r.decidedAt && Date.now() - new Date(r.decidedAt).getTime() < 3 * 86400000); });
  }
  async function refresh() {
    if (busy || NOMIG || !loggedIn()) return;
    busy = true; spin(true);
    var r = await rpc('rcr_inbox');
    busy = false; spin(false);
    if (!r.ok) { if (r.error === 'NO_MIGRATION') { NOMIG = true; INBOX = null; paint(); } return; }
    INBOX = r.data;
    var n = (INBOX.pending || []).length;
    var fresh = lastN >= 0 && n > lastN;
    if (fresh) { buzz([30, 60, 30]); toast(n - lastN === 1 ? 'A bill Edit / Cancel request is waiting for you' : (n - lastN) + ' bill Edit / Cancel requests are waiting for you'); }
    lastN = n;
    paint(fresh);
    if (SHEET && SHEET.kind === 'list') renderList();
  }
  function spin(on) { var b = document.querySelector('.rc-ref'); if (b) b.classList.toggle('spin', !!on); }

  /* ── the tile ───────────────────────────────────────────────────────── */
  function paint(fresh) {
    var grid = $('appGrid'), old = $('rcTile');
    if (old) old.remove();
    if (!grid || !INBOX || !loggedIn()) return;
    var d = lists(), wait = (d.pending || []).length, rec = (d.recent || []).length, mine = mineLive();
    if (!wait && !rec && !mine.length) return;
    var el = document.createElement('a');
    el.id = 'rcTile';
    el.className = 'app lv-tile' + (fresh ? ' lv-new' : '');
    el.setAttribute('role', 'button'); el.tabIndex = 0;
    el.style.setProperty('--a', '#dc2626');
    var sub = wait ? (wait === 1 ? '1 request is waiting for you' : wait + ' requests are waiting for you') + ' · approve with your PIN'
      : mine.length ? 'Your request' + (mine.length > 1 ? 's' : '') + ': ' + mine.map(function (r) { return (STATUS[r.status] || [r.status])[0]; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(', ')
      : 'Nothing waiting · ' + rec + ' decided in the last 3 days';
    el.innerHTML = '<span class="tile">' + IC.doc + '</span>'
      + '<span class="body"><span class="t">Edit / Cancel Requests</span><span class="s">' + esc(sub) + '</span></span>'
      + '<span class="cnt ' + (wait ? 'wait' : 'none') + '">' + (wait || '✓') + '</span>'
      + '<span class="go">→</span>';
    el.addEventListener('click', function (e) { e.preventDefault(); openList(); });
    el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openList(); } });
    var anchor = $('irTile') || $('visTile');
    if (anchor && anchor.parentNode === grid) grid.insertBefore(el, anchor.nextSibling); else grid.insertBefore(el, grid.firstChild);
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
  function actChip(r) { return '<span class="lv-chip ' + (r.action === 'CANCEL' ? 'no' : '') + '">' + (r.action === 'CANCEL' ? 'CANCEL' : 'EDIT') + '</span>'; }
  function rowHtml(r, kind) {
    var s = r.summary || {}, st = STATUS[r.status] || [r.status, 'gr'];
    var chip = actChip(r) + (kind === 'pending' ? '<span class="lv-chip">' + esc(ago(r.requestedAt)) + '</span>' : '<span class="lv-chip ' + st[1] + '">' + esc(st[0]) + '</span>');
    var line = kind === 'pending' ? 'By ' + (r.requestedBy || '-') + (r.requestedEmp ? ' (' + r.requestedEmp + ')' : '') + ' · ' + when(r.requestedAt)
      : kind === 'mine' ? when(r.requestedAt) + (r.decidedBy ? ' · ' + (r.status === 'REJECTED' ? 'rejected' : 'approved') + ' by ' + rcrWho(r) : '') + (r.status === 'REJECTED' && r.decideRemarks ? ' · ' + r.decideRemarks : '') + (r.status === 'APPROVED' && r.validUntil ? ' · use it before ' + when(r.validUntil) : '')
      : (r.decidedBy ? 'By ' + rcrWho(r) + ' · ' : '') + when(r.decidedAt) + ' · asked by ' + (r.requestedBy || '-');
    return '<button class="lv-row" data-id="' + esc(r.id) + '">'
      + '<span class="lv-av' + (r.action === 'CANCEL' || r.status === 'REJECTED' ? ' r' : '') + '">' + esc((r.action === 'CANCEL' ? 'C' : 'E')) + '</span>'
      + '<span class="lv-tx"><b>' + esc(r.documentNo || '-') + '</b><small>' + esc([s.type, s.party].filter(Boolean).join(' · ') || '-') + '</small><small class="l2">' + esc(line) + '</small>'
      + '<span class="lv-chips">' + chip + '</span></span>'
      + '<span class="lv-chev">' + IC.chev + '</span></button>';
  }
  function renderList() {
    if (!SHEET || SHEET.kind !== 'list') return;
    var d = lists(), isApr = !!(INBOX && INBOX.isApprover), wait = d.pending || [], rec = d.recent || [], mine = d.mine || [];
    var h = '<div class="lv-head"><div class="ls-title">Edit / Cancel Requests</div><button class="lv-ref rc-ref" title="Refresh" aria-label="Refresh">' + IC.ref + '</button></div>'
      + '<p class="ls-sub" style="text-align:left;margin:0 2px 4px">' + (isApr ? 'Users ask to edit or cancel a saved Store bill. Open one, read the bill and the remarks, then approve with your PIN (they can then do it ONCE within 24 hours) or reject with a reason.'
        : 'Your requests to edit or cancel a saved Store bill. The MD or GM decides; after approval press the button again in ERP Print History within 24 hours.') + '</p>';
    if (isApr) {
      h += '<div class="lv-sec">Waiting for you · ' + wait.length + '</div>'
        + (wait.length ? '<div class="lv-group">' + wait.map(function (r) { return rowHtml(r, 'pending'); }).join('') + '</div>' : '<div class="lv-group"><div class="lv-empty">Nothing is waiting for you.</div></div>');
      if (rec.length) h += '<div class="lv-sec">Decided in the last 3 days</div><div class="lv-group">' + rec.map(function (r) { return rowHtml(r, 'recent'); }).join('') + '</div>';
    }
    if (mine.length) h += '<div class="lv-sec">My requests · last 30 days</div><div class="lv-group">' + mine.map(function (r) { return rowHtml(r, 'mine'); }).join('') + '</div>';
    else if (!isApr) h += '<div class="lv-group"><div class="lv-empty">You have not asked to edit or cancel a bill in the last 30 days.</div></div>';
    h += '<div class="lv-acts"><button class="ls-btn gray lv-close">Close</button></div>';
    SHEET.body.innerHTML = h;
    SHEET.body.querySelector('.lv-ref').addEventListener('click', refresh);
    SHEET.body.querySelector('.lv-close').addEventListener('click', function () { closeSheet(); });
    [].forEach.call(SHEET.body.querySelectorAll('.lv-row'), function (b) { b.addEventListener('click', function () { openDetail(b.getAttribute('data-id')); }); });
    spin(busy);
  }
  function backToList() { if (!SHEET) return; SHEET.kind = 'list'; DET = null; renderList(); refresh(); }

  /* ── one request ────────────────────────────────────────────────────── */
  var DET = null;
  function findRow(id) {
    var d = lists(), all = [].concat(d.pending || [], d.recent || [], d.mine || []);
    return all.filter(function (r) { return String(r.id) === String(id); })[0] || null;
  }
  function openDetail(id) {
    var row = findRow(id); if (!row) return;
    if (!SHEET) openSheet('detail');
    SHEET.kind = 'detail';
    DET = { id: row.id, row: row };
    renderDetail();
  }
  function money(v) { var n = Number(v); return isFinite(n) && n > 0 ? '₹ ' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''; }
  function renderDetail() {
    if (!SHEET || !DET) return;
    var r = DET.row, s = r.summary || {}, st = STATUS[r.status] || [r.status, 'gr'];
    var isApr = !!(INBOX && INBOX.isApprover), pending = r.status === 'PENDING';
    var me = (INBOX && INBOX.me) || {}, mineReq = me.emp && r.requestedEmp && String(me.emp).toUpperCase() === String(r.requestedEmp).toUpperCase();
    var kv = function (k, val) { return val ? '<div class="lv-kv"><span>' + esc(k) + '</span><b>' + val + '</b></div>' : ''; };
    var h = '<div class="ls-nav"><button class="ls-back lv-back">' + IC.back + ' Requests</button></div>'
      + '<div class="ls-title">' + (r.action === 'CANCEL' ? 'Cancel ' : 'Edit ') + esc(r.documentNo || 'bill') + '</div>'
      + '<p class="ls-sub">Asked by <b>' + esc(r.requestedBy || '-') + '</b>' + (r.requestedEmp ? ' (' + esc(r.requestedEmp) + ')' : '') + (r.requestedDept ? ' · ' + esc(r.requestedDept) : '') + ' · ' + esc(when(r.requestedAt)) + ' · <b>' + esc(st[0]) + '</b></p>';
    h += '<div class="lv-sec">What is asked</div><div class="lv-group">'
      + kv('Action', r.action === 'CANCEL' ? '<span style="color:#dc2626">CANCEL this bill (its stock effect is reversed)</span>' : 'EDIT this bill, once, within 24 hours')
      + kv('Remarks of ' + (r.requestedBy || 'the requester'), esc(r.remarks || '-')) + '</div>';
    h += '<div class="lv-sec">The bill</div><div class="lv-group">'
      + kv('Bill No.', esc(r.documentNo || '')) + kv('Type', esc(s.type || r.entryType || '')) + kv('Store', esc(s.store || r.store || ''))
      + kv('Party', esc(s.party || '')) + kv('Invoice No.', esc(s.invoiceNo || '')) + kv('Invoice Date', esc(s.invoiceDate || ''))
      + kv('Date', esc(s.date || '')) + kv('Gate Pass', esc(s.gatePass || '')) + kv('Receiver', esc(s.receiver || '')) + kv('Location', esc(s.location || ''))
      + kv('PO', esc(s.po || '')) + kv('PR', esc(s.pr || '')) + kv('Gate Entry', esc(s.gateEntryNo || '')) + kv('Nature', esc(s.nature || ''))
      + kv('Total Qty', s.qty != null ? esc(s.qty) : '') + kv('Amount', esc(money(s.amount))) + kv('Notes', esc(s.notes || '')) + '</div>';
    var items = s.items || [];
    if (items.length) {
      h += '<div class="lv-sec">Items · ' + items.length + '</div><div class="lv-group">' + items.map(function (it) {
        return '<div class="lv-kv"><span>' + esc(it.name || '-') + '</span><b>' + esc(String(it.qty == null ? '' : it.qty) + ' ' + (it.uom || '')) + (it.rate ? ' · ₹ ' + esc(it.rate) : '') + (it.amount ? ' = ' + esc(money(it.amount)) : '') + (it.machine ? ' · ' + esc(it.machine) : '') + '</b></div>';
      }).join('') + '</div>';
    }
    if (!pending) {
      h += '<div class="lv-sec">Decision</div><div class="lv-group">'
        + kv('Status', esc(st[0])) + kv('Decided by', r.decidedBy ? esc(rcrWho(r)) + (r.decidedEmp ? ' (' + esc(r.decidedEmp) + ')' : '') : '') + kv('When', r.decidedAt ? esc(when(r.decidedAt)) : '')
        + kv('Remarks', esc(r.decideRemarks || '')) + kv('Valid until', r.status === 'APPROVED' && r.validUntil ? esc(when(r.validUntil)) : '') + kv('Used', r.usedAt ? esc(when(r.usedAt)) : '') + '</div>';
    }
    h += '<div class="lv-err" aria-live="polite"></div><div class="lv-acts">';
    if (pending && isApr) h += '<button class="ls-btn red lv-rej">Reject</button><button class="ls-btn green lv-apr">Approve</button>';
    else {
      if ((pending || r.status === 'APPROVED') && mineReq) h += '<button class="ls-btn red lv-wd">Withdraw request</button>';
      h += '<button class="ls-btn gray lv-back2">Back</button>';
    }
    h += '</div>';
    SHEET.body.innerHTML = h;
    var q = function (sel) { return SHEET.body.querySelector(sel); };
    q('.lv-back').addEventListener('click', backToList);
    if (q('.lv-back2')) q('.lv-back2').addEventListener('click', backToList);
    if (q('.lv-wd')) q('.lv-wd').addEventListener('click', withdraw);
    if (q('.lv-apr')) q('.lv-apr').addEventListener('click', function () { askPin('APPROVE'); });
    if (q('.lv-rej')) q('.lv-rej').addEventListener('click', function () { askPin('REJECT'); });
  }

  async function withdraw() {
    if (!DET) return;
    var err = SHEET.body.querySelector('.lv-err');
    var r = await rpc('rcr_withdraw', { p_id: DET.id });
    if (!r.ok) { if (err) err.textContent = r.error === 'ALREADY_DONE' ? 'It was already decided or used.' : (ERR[r.error] || 'Not saved: ' + (r.detail || r.error)); if (r.error === 'ALREADY_DONE') refresh(); return; }
    toast('Request withdrawn'); backToList();
  }

  /* ── PIN step: Approve (PIN only) / Reject (reason + PIN) ───────────── */
  var autoT = null, sending = false;
  function askPin(act) {
    if (!SHEET || !DET) return;
    var r = DET.row, rej = act === 'REJECT', cancel = r.action === 'CANCEL';
    SHEET.body.innerHTML = '<div class="ls-nav"><button class="ls-back lv-back">' + IC.back + ' ' + esc(r.documentNo || 'Bill') + '</button></div>'
      + '<div class="ls-title">' + (rej ? 'Reject the request' : cancel ? 'Approve the CANCEL' : 'Approve the edit') + '</div>'
      + '<p class="ls-sub">' + (rej ? 'Write why <b>' + esc(r.documentNo) + '</b> may not be ' + (cancel ? 'cancelled' : 'edited') + ', then your PIN. ' + esc(r.requestedBy || 'The requester') + ' sees the reason.'
        : 'Enter your PIN. <b>' + esc(r.requestedBy || 'The requester') + '</b> may then ' + (cancel ? 'cancel' : 'edit') + ' <b>' + esc(r.documentNo) + '</b> once, within 24 hours.') + '</p>'
      + (rej ? '<textarea class="lv-reason" placeholder="Reason (the requester sees it)" maxlength="300"></textarea>' : '')
      + '<div class="lv-pinbox"><input class="lv-pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="PIN" aria-label="Your PIN" name="rc-approve-pin"></div>'
      + '<div class="lv-err" aria-live="polite"></div>'
      + '<div class="lv-acts"><button class="ls-btn gray lv-cancel">Cancel</button><button class="ls-btn ' + (rej ? 'red' : 'green') + ' lv-go">' + (rej ? 'Reject' : 'Approve') + '</button></div>';
    var q = function (sel) { return SHEET.body.querySelector(sel); };
    var pin = q('.lv-pin'), reason = q('.lv-reason');
    var back = function () { clearTimeout(autoT); renderDetail(); };
    q('.lv-back').addEventListener('click', back); q('.lv-cancel').addEventListener('click', back);
    q('.lv-go').addEventListener('click', function () { submit(act); });
    pin.addEventListener('input', function () {
      pin.value = pin.value.replace(/\D/g, '').slice(0, 8);
      q('.lv-err').textContent = '';
      clearTimeout(autoT);
      if (!rej && pin.value.length >= 4) autoT = setTimeout(function () { submit(act); }, AUTO_MS);
    });
    pin.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(autoT); submit(act); } });
    setTimeout(function () { (reason || pin).focus(); }, 280);
  }
  async function submit(act) {
    if (sending || !SHEET || !DET) return;
    var q = function (sel) { return SHEET.body.querySelector(sel); };
    var pin = q('.lv-pin'), reason = q('.lv-reason'), err = q('.lv-err'), go = q('.lv-go');
    if (!pin) return;
    if (act === 'REJECT' && !(reason && reason.value.trim())) { err.textContent = ERR.REASON_REQUIRED; reason.focus(); return; }
    if (pin.value.length < 4) { err.textContent = 'Enter your PIN'; pin.focus(); return; }
    sending = true; go.disabled = true; go.textContent = act === 'REJECT' ? 'Rejecting...' : 'Approving...';
    var id = DET.id, no = DET.row.documentNo || 'Bill';
    var r = await rpc('rcr_decide', { p_id: id, p_action: act, p_pin: pin.value, p_remarks: reason ? reason.value.trim() : null });
    sending = false;
    if (!SHEET || !DET || DET.id !== id) return;
    if (!r.ok) {
      if (r.error === 'ALREADY_DONE') {
        var s = ((r.data || {}).request || {}).status || '';
        toast(no + ': already ' + ((STATUS[s] || [s || 'decided'])[0]).toLowerCase() + (((r.data || {}).request || {}).decidedBy ? ' by ' + r.data.request.decidedBy : ''));
        backToList(); return;
      }
      go.disabled = false; go.textContent = act === 'REJECT' ? 'Reject' : 'Approve';
      err.textContent = ERR[r.error] || ('Not saved: ' + (r.detail || r.error));
      if (r.error === 'WRONG_PIN') { buzz([14, 50, 14]); pin.value = ''; pin.classList.remove('shake'); void pin.offsetWidth; pin.classList.add('shake'); pin.focus(); }
      return;
    }
    buzz(20);
    toast(act === 'REJECT' ? no + ' rejected. The requester sees the reason.' : no + ' approved. The requester can now ' + (DET.row.action === 'CANCEL' ? 'cancel' : 'edit') + ' it once.');
    backToList();
  }

  /* ── when to read the list ──────────────────────────────────────────── */
  // called by launcher.html's renderHome after it redraws the grid (the tile goes with the old grid)
  window.changeReqTile = function () { paint(false); refresh(); start(); };
  function start() {
    if (timer) return;
    timer = setInterval(function () { if (document.visibilityState !== 'hidden') tick(); }, POLL_MS);
  // CHANGE CHECK (offline-sync.js, sql/CHANGE_SIGNAL_MIGRATION.sql): the timer reads the list only when area 'rcr' changed (or every 2 min); a read after an action / on coming back calls refresh() directly
  function tick() { if (window.sarvChgTick) window.sarvChgTick('launcher:rcr', ['rcr'], refresh); else refresh(); }
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') refresh(); });
  window.addEventListener('pageshow', function (e) { if (e.persisted) refresh(); });
  if (window.AprQ) AprQ.reg('change', { label: 'Edit / Cancel Request', refresh: refresh, open: function (id) { openDetail(id); },
    items: function () {
      return ((INBOX || {}).pending || []).map(function (r) {
        var s = r.summary || {};
        return { id: r.id, title: r.documentNo || '-', sub: [r.action === 'CANCEL' ? 'Cancel' : 'Edit', [s.type, s.party].filter(Boolean).join(' · '), 'by ' + (r.requestedBy || '-')].filter(Boolean).join(' · '), since: r.requestedAt };
      });
    } });
  if (loggedIn()) window.changeReqTile();
})();
