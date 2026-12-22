/* ════════════════════════════════════════════════════════════════════
   LAUNCHER: Duplicate Entry Requests   (launcher.html, with launcher-visitor.css + launcher-lock.css)
   ────────────────────────────────────────────────────────────────────
   A Store entry that repeats a saved one is sent here by the ERP (sql/DUPLICATE_APPROVAL_MIGRATION.sql). Only an
   ADMIN sees the tile (while something waits, or was decided in the last 3 days): the list, then one request with
   the reason, the NEW entry's lines beside the SAVED entry it repeats, and Approve (own PIN, sends itself) or
   Reject (reason + PIN). Approving saves the entry at once (or sends an Issue to its supervisor); if the server
   cannot save it, the reason is shown and the request stays. The requester follows it in the ERP.
   Re-read every sarvSyncMs('launcher_approvals'). Plain classic script; uses the launcher's client (SB).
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
  var IC = {
    doc: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 00-2-2H6a2 2 0 00-2 2v9a2 2 0 002 2h2"/></svg>',
    chev: '<svg width="8" height="14" viewBox="0 0 8 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 1l6 6-6 6"/></svg>',
    back: '<svg width="11" height="19" viewBox="0 0 11 19" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 1.5L2 9.5l7.5 8"/></svg>'
  };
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
      if (d.success === false) return { ok: false, error: d.error || 'UNKNOWN', detail: d.detail || '', data: d };
      return { ok: true, data: d };
    } catch (e) { return { ok: false, error: 'NET' }; }
  }
  var KIND = { INWARD: 'Inward', OUTWARD: 'Outward / Issue', ISSUE_SUP: 'Issue (then Supervisor)' };
  var STATUS = { PENDING: ['Waiting', ''], SAVED: ['Saved', 'ok'], TO_SUPERVISOR: ['Sent to Supervisor', 'ok'], REJECTED: ['Rejected', 'no'], WITHDRAWN: ['Withdrawn', 'gr'] };
  var ERR = {
    WRONG_PIN: 'Incorrect PIN', TOO_MANY_ATTEMPTS: 'Too many wrong PINs. Wait 15 minutes and try again.', PIN_CHECK_UNAVAILABLE: 'The PIN could not be checked now. Try again.',
    REASON_REQUIRED: 'Write the reason first', NOT_ALLOWED: 'Only an Admin can decide', NOT_FOUND: 'This request no longer exists', NO_SESSION: 'Your session ended. Log in again.', NET: 'No internet. Try again.'
  };
  function saveWhy(d) {
    if (/STOCK_SHORT/.test(d)) {
      var list = []; try { list = JSON.parse(d.slice(d.indexOf('['))); } catch (e) { }
      return 'Not saved: not enough stock now. ' + list.map(function (x) { return x.name + ' (stock ' + x.stock + ', after this entry ' + x.after + ')'; }).join('; ');
    }
    if (/gate/i.test(d)) return 'Not saved: its Gate Entry No. has been used by another Inward.';
    if (/yarn/i.test(d)) return 'Not saved: its Yarn Unloading No. has been used by another Inward.';
    if (/SUPERVISOR_NOT_FOUND/.test(d)) return 'Not sent: the chosen Issue Supervisor is no longer active.';
    return 'Not saved: ' + d;
  }

  var INBOX = null, NOMIG = false, busy = false, lastN = -1, timer = null, SHEET = null, DET = null;
  async function refresh() {
    if (busy || NOMIG || !loggedIn()) return;
    busy = true;
    var r = await rpc('dup_list');
    busy = false;
    if (!r.ok) { if (r.error === 'NO_MIGRATION') { NOMIG = true; INBOX = null; paint(); } return; }
    INBOX = r.data;
    var n = (INBOX.pending || []).length, fresh = lastN >= 0 && n > lastN;
    if (fresh) { buzz([30, 60, 30]); toast('A duplicate entry is waiting for your approval'); }
    lastN = n;
    paint(fresh);
    if (SHEET && SHEET.kind === 'list') renderList();
  }
  function paint(fresh) {
    var grid = $('appGrid'), old = $('duTile');
    if (old) old.remove();
    if (!grid || !INBOX || !INBOX.isAdmin || !loggedIn()) return;
    var wait = (INBOX.pending || []).length, rec = (INBOX.recent || []).length;
    if (!wait && !rec) return;
    var el = document.createElement('a');
    el.id = 'duTile';
    el.className = 'app lv-tile' + (fresh ? ' lv-new' : '');
    el.setAttribute('role', 'button'); el.tabIndex = 0;
    el.style.setProperty('--a', '#ea580c');
    el.innerHTML = '<span class="tile">' + IC.doc + '</span><span class="body"><span class="t">Duplicate Entry Requests</span><span class="s">' + esc(wait ? wait + ' waiting for you' : 'Nothing waiting') + '</span></span>'
      + '<span class="cnt ' + (wait ? 'wait' : 'none') + '">' + (wait || '✓') + '</span><span class="go">→</span>';
    el.addEventListener('click', function (e) { e.preventDefault(); openList(); });
    el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openList(); } });
    var anchor = $('rcTile') || $('irTile') || $('visTile');
    if (anchor && anchor.parentNode === grid) grid.insertBefore(el, anchor.nextSibling); else grid.insertBefore(el, grid.firstChild);
    var head = $('appsHead'), none = $('noApps');
    if (head) head.style.display = 'block';
    if (none) none.style.display = 'none';
  }

  function openSheet(kind) {
    closeSheet(true);
    var scrim = document.createElement('div'); scrim.className = 'ls-scrim';
    var sh = document.createElement('div'); sh.className = 'ls-sheet'; sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-modal', 'true');
    sh.innerHTML = '<div class="ls-grab"></div><div class="lv-body"></div>';
    document.body.appendChild(scrim); document.body.appendChild(sh);
    requestAnimationFrame(function () { requestAnimationFrame(function () { scrim.classList.add('in'); sh.classList.add('in'); }); });
    scrim.addEventListener('click', function () { closeSheet(); });
    SHEET = { kind: kind, scrim: scrim, sh: sh, body: sh.querySelector('.lv-body') };
  }
  function closeSheet(now) {
    var s = SHEET; if (!s) return; SHEET = null;
    s.scrim.classList.remove('in'); s.sh.classList.remove('in');
    setTimeout(function () { s.scrim.remove(); s.sh.remove(); }, now ? 0 : 340);
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && SHEET) closeSheet(); });

  function openList() { if (locked()) return; if (!SHEET || SHEET.kind !== 'list') openSheet('list'); renderList(); refresh(); }
  function rowHtml(r) {
    var st = STATUS[r.status] || [r.status, 'gr'];
    return '<button class="lv-row" data-id="' + esc(r.id) + '"><span class="lv-av' + (r.status === 'REJECTED' ? ' r' : '') + '">D</span>'
      + '<span class="lv-tx"><b>' + esc(r.requestNo) + ' · ' + esc(KIND[r.kind] || r.kind) + '</b><small>' + esc((r.requestedBy || '-') + ' · repeats ' + (r.existing || '-')) + '</small>'
      + '<small class="l2">' + esc(r.items || '') + '</small><span class="lv-chips"><span class="lv-chip ' + st[1] + '">' + esc(st[0]) + (r.docNo ? ' ' + esc(r.docNo) : '') + '</span></span></span>'
      + '<span class="lv-chev">' + IC.chev + '</span></button>';
  }
  function renderList() {
    if (!SHEET || SHEET.kind !== 'list') return;
    var wait = (INBOX && INBOX.pending) || [], rec = (INBOX && INBOX.recent) || [];
    var h = '<div class="ls-title">Duplicate Entry Requests</div><p class="ls-sub" style="text-align:left;margin:0 2px 4px">Store entries that repeat an entry already saved. Open one and compare before approving: approving saves it at once.</p>'
      + '<div class="lv-sec">Waiting for you · ' + wait.length + '</div><div class="lv-group">' + (wait.length ? wait.map(rowHtml).join('') : '<div class="lv-empty">Nothing is waiting for you.</div>') + '</div>';
    if (rec.length) h += '<div class="lv-sec">Decided in the last 3 days</div><div class="lv-group">' + rec.map(rowHtml).join('') + '</div>';
    h += '<div class="lv-acts"><button class="ls-btn gray lv-close">Close</button></div>';
    SHEET.body.innerHTML = h;
    SHEET.body.querySelector('.lv-close').addEventListener('click', function () { closeSheet(); });
    [].forEach.call(SHEET.body.querySelectorAll('.lv-row'), function (b) { b.addEventListener('click', function () { openDetail(Number(b.getAttribute('data-id'))); }); });
  }
  function backToList() { if (!SHEET) return; SHEET.kind = 'list'; DET = null; renderList(); refresh(); }

  async function openDetail(id) {
    if (!SHEET) openSheet('detail');
    SHEET.kind = 'detail';
    SHEET.body.innerHTML = '<div class="lv-empty">Loading...</div>';
    var r = await rpc('dup_get', { p_id: id });
    if (!SHEET || SHEET.kind !== 'detail') return;
    if (!r.ok) { SHEET.body.innerHTML = '<div class="lv-empty">' + esc(ERR[r.error] || r.error) + '</div><div class="lv-acts"><button class="ls-btn gray lv-back2">Back</button></div>'; SHEET.body.querySelector('.lv-back2').addEventListener('click', backToList); return; }
    DET = r.data; renderDetail();
  }
  var kv = function (k, v) { return v ? '<div class="lv-kv"><span>' + esc(k) + '</span><b>' + v + '</b></div>' : ''; };
  function lineKv(l) {
    var name = l.itemName || l.name || '-', mc = l.machine || [l.machineName, l.machineNo].filter(Boolean).join(' ');
    return '<div class="lv-kv"><span>' + esc(name) + '</span><b>' + esc(String(l.qty == null ? '' : l.qty) + ' ' + (l.uom || l.qtyUom || '')) + (Number(l.weight) ? ' · wt ' + esc(l.weight) : '') + (mc ? ' · ' + esc(mc) : '') + '</b></div>';
  }
  function renderDetail() {
    if (!SHEET || !DET) return;
    var r = DET.request, head = DET.newHead || {}, st = STATUS[r.status] || [r.status, 'gr'], pending = r.status === 'PENDING';
    var h = '<div class="ls-nav"><button class="ls-back lv-back">' + IC.back + ' Requests</button></div>'
      + '<div class="ls-title">' + esc(r.requestNo) + '</div><p class="ls-sub">Asked by <b>' + esc(r.requestedBy || '-') + '</b> · ' + esc(when(r.requestedAt)) + ' · <b>' + esc(st[0]) + '</b></p>'
      + '<div class="lv-group">' + kv('Reason of the requester', esc(r.remarks)) + (r.error ? kv('Last try', '<span style="color:#dc2626">' + esc(saveWhy(r.error)) + '</span>') : '') + '</div>'
      + '<div class="lv-sec">NEW entry (waiting) · ' + esc(KIND[r.kind] || r.kind) + ' · ' + esc(r.store) + '</div><div class="lv-group">'
      + kv('Party', esc(r.party || '')) + kv('Date', esc(r.date || '')) + kv('Receiver', esc(head.receiver_name || '')) + kv('Department', esc(head.receiver_department || ''))
      + kv('Invoice No.', esc(head.invoice_no || '')) + kv('Gate Entry', esc(head.gate_entry_no || '')) + (DET.newLines || []).map(lineKv).join('') + '</div>';
    (DET.saved || []).forEach(function (e) {
      h += '<div class="lv-sec">ALREADY SAVED · ' + esc(e.no) + '</div><div class="lv-group">' + kv('Saved on', esc(when(e.at))) + kv('Party', esc(e.party || ''))
        + kv('Receiver', esc(e.receiver || '')) + kv('Invoice No.', esc(e.invoice || '')) + (e.lines || []).map(lineKv).join('') + '</div>';
    });
    if (!(DET.saved || []).length) h += '<div class="lv-group">' + kv('Repeats', esc(r.existing || '-')) + '</div>';
    if (!pending) h += '<div class="lv-sec">Decision</div><div class="lv-group">' + kv('Status', esc(st[0])) + kv('Saved as', esc(r.docNo || r.issNo || '')) + kv('By', esc(r.decidedBy || '')) + kv('Reason', esc(r.reason || '')) + '</div>';
    h += '<div class="lv-err" aria-live="polite"></div><div class="lv-acts">' + (pending && DET.isAdmin ? '<button class="ls-btn red lv-rej">Reject</button><button class="ls-btn green lv-apr">Approve</button>' : '<button class="ls-btn gray lv-back2">Back</button>') + '</div>';
    SHEET.body.innerHTML = h;
    var q = function (s) { return SHEET.body.querySelector(s); };
    q('.lv-back').addEventListener('click', backToList);
    if (q('.lv-back2')) q('.lv-back2').addEventListener('click', backToList);
    if (q('.lv-apr')) q('.lv-apr').addEventListener('click', function () { askPin(true); });
    if (q('.lv-rej')) q('.lv-rej').addEventListener('click', function () { askPin(false); });
  }

  var autoT = null, sending = false;
  function askPin(approve) {
    var r = DET.request;
    SHEET.body.innerHTML = '<div class="ls-nav"><button class="ls-back lv-back">' + IC.back + ' ' + esc(r.requestNo) + '</button></div>'
      + '<div class="ls-title">' + (approve ? 'Approve and save' : 'Reject') + '</div>'
      + '<p class="ls-sub">' + (approve ? 'Enter your PIN. The entry is saved at once' + (r.kind === 'ISSUE_SUP' ? ' (it goes to the Issue Supervisor first)' : '') + '.' : 'Write why, then your PIN. ' + esc(r.requestedBy || 'The requester') + ' sees the reason.') + '</p>'
      + (approve ? '' : '<textarea class="lv-reason" placeholder="Reason" maxlength="300"></textarea>')
      + '<div class="lv-pinbox"><input class="lv-pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="PIN" aria-label="Your PIN" name="du-approve-pin"></div>'
      + '<div class="lv-err" aria-live="polite"></div><div class="lv-acts"><button class="ls-btn gray lv-cancel">Cancel</button><button class="ls-btn ' + (approve ? 'green' : 'red') + ' lv-go">' + (approve ? 'Approve' : 'Reject') + '</button></div>';
    var q = function (s) { return SHEET.body.querySelector(s); };
    var pin = q('.lv-pin'), back = function () { clearTimeout(autoT); renderDetail(); };
    q('.lv-back').addEventListener('click', back); q('.lv-cancel').addEventListener('click', back);
    q('.lv-go').addEventListener('click', function () { submit(approve); });
    pin.addEventListener('input', function () {
      pin.value = pin.value.replace(/\D/g, '').slice(0, 8); q('.lv-err').textContent = ''; clearTimeout(autoT);
      if (approve && pin.value.length >= 4) autoT = setTimeout(function () { submit(approve); }, AUTO_MS);
    });
    pin.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(autoT); submit(approve); } });
    setTimeout(function () { (q('.lv-reason') || pin).focus(); }, 280);
  }
  async function submit(approve) {
    if (sending || !SHEET || !DET) return;
    var q = function (s) { return SHEET.body.querySelector(s); };
    var pin = q('.lv-pin'), reason = q('.lv-reason'), err = q('.lv-err'), go = q('.lv-go');
    if (!pin) return;
    if (!approve && !(reason && reason.value.trim())) { err.textContent = ERR.REASON_REQUIRED; reason.focus(); return; }
    if (pin.value.length < 4) { err.textContent = 'Enter your PIN'; pin.focus(); return; }
    sending = true; go.disabled = true; go.textContent = approve ? 'Saving...' : 'Rejecting...';
    var id = DET.request.id, no = DET.request.requestNo;
    var r = await rpc('dup_decide', { p_pin: pin.value, p_id: id, p_ok: approve, p_reason: reason ? reason.value.trim() : null });
    sending = false;
    if (!SHEET || !DET || DET.request.id !== id) return;
    if (!r.ok) {
      if (r.error === 'ALREADY_DONE') { toast(no + ' has already been decided'); backToList(); return; }
      go.disabled = false; go.textContent = approve ? 'Approve' : 'Reject';
      err.textContent = r.error === 'SAVE_FAILED' ? saveWhy(r.detail || '') : (ERR[r.error] || ('Not done: ' + (r.detail || r.error)));
      if (r.error === 'WRONG_PIN') { buzz([14, 50, 14]); pin.value = ''; pin.focus(); }
      return;
    }
    buzz(20);
    var d = r.data;
    toast(d.status === 'SAVED' ? no + ' approved: saved as ' + d.docNo : d.status === 'TO_SUPERVISOR' ? no + ' approved: sent to the Issue Supervisor (' + d.issNo + ')' : no + ' rejected');
    backToList();
  }

  window.dupReqTile = function () { paint(false); refresh(); start(); };
  function start() { if (timer) return; timer = setInterval(function () { if (document.visibilityState !== 'hidden') tick(); }, POLL_MS);
  // CHANGE CHECK (offline-sync.js, sql/CHANGE_SIGNAL_MIGRATION.sql): the timer reads the list only when area 'dup' changed (or every 2 min); a read after an action / on coming back calls refresh() directly
  function tick() { if (window.sarvChgTick) window.sarvChgTick('launcher:dup', ['dup'], refresh); else refresh(); } }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') refresh(); });
  if (window.AprQ) AprQ.reg('dup', { label: 'Duplicate Entry', refresh: refresh, open: function (id) { openDetail(id); },
    items: function () {
      return ((INBOX || {}).pending || []).map(function (r) {
        return { id: r.id, title: (r.requestNo || '-') + ' · ' + (KIND[r.kind] || r.kind || ''), sub: ['by ' + (r.requestedBy || '-'), r.items || ''].filter(Boolean).join(' · '), since: r.requestedAt };
      });
    } });
  if (loggedIn()) window.dupReqTile();
})();
