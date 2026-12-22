/* ════════════════════════════════════════════════════════════════════
   LAUNCHER: Brand Requests   (launcher.html, with launcher-visitor.css + launcher-lock.css + quality-fields.js)
   ────────────────────────────────────────────────────────────────────
   A NEW BRAND (= packing quality) typed in Packing by anyone but the Admin (Brand Master › New Brand, or a New
   Order row) is a REQUEST. The Admin decides it HERE, the same way as Item Requests: a tile "Brand Requests" -> it
   with every field open to edit -> Approve with the Admin's OWN PIN (the server adds the Brand Master row) or
   Reject with a reason. The requester sees their own requests and can withdraw a pending one.
   Everything is decided on the server (sql/QUALITY_ADD_APPROVAL_MIGRATION.sql); without it there is no tile.
   Same polling / change check as launcher-itemreq.js (area 'item_req').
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

  var STATUS = { PENDING: ['Waiting', ''], APPROVED: ['Approved', 'ok'], REJECTED: ['Rejected', 'no'], CANCELLED: ['Withdrawn', 'gr'] };
  var ERR = {
    WRONG_PIN: 'Incorrect PIN', REASON_REQUIRED: 'Write the reason first', NOT_ALLOWED: 'Only the Admin can decide',
    NOT_FOUND: 'This request no longer exists', NO_SESSION: 'Your session ended. Log in again.', NET: 'No internet. Try again.',
    NO_MIGRATION: 'The server needs QUALITY_ADD_APPROVAL_MIGRATION.sql (Admin)',
    NAME_REQUIRED: 'The Item Code cannot be empty', NAME_TOO_LONG: 'The name is too long (150 characters at most)',
    BAD_STD_PCS: 'SLAVE PACKING STANDARD QUANTITY must be a whole number, 1 or more', BAD_NUMBER: 'A number field has something else in it', REQUIRED: 'Fill every field marked *',
    ALREADY_IN_MASTER: 'This Item Code is already in the Brand Master. Change it or reject this request.'
  };

  var INBOX = null, NOMIG = false, busy = false, lastN = -1, timer = null;
  function lists() { return INBOX || { pending: [], recent: [], mine: [] }; }
  var OPTS = null;   // dropdown lists for the edit form
  // a decided request of the last 3 days / my own pending one keeps the tile on screen
  function mineLive() {
    return (lists().mine || []).filter(function (r) { return r.status === 'PENDING' || (r.decidedAt && Date.now() - new Date(r.decidedAt).getTime() < 3 * 86400000); });
  }
  async function refresh() {
    if (busy || NOMIG || !loggedIn()) return;
    busy = true; spin(true);
    var r = await rpc('qual_req_inbox');
    busy = false; spin(false);
    if (!r.ok) { if (r.error === 'NO_MIGRATION') { NOMIG = true; INBOX = null; paint(); } return; }
    INBOX = r.data;
    var n = (INBOX.pending || []).length;
    var fresh = lastN >= 0 && n > lastN;
    if (fresh) { buzz([30, 60, 30]); toast(n - lastN === 1 ? 'A new brand is waiting for your approval' : (n - lastN) + ' new brands are waiting for your approval'); }
    lastN = n;
    paint(fresh);
    if (SHEET && SHEET.kind === 'list') renderList();
  }
  function spin(on) { var b = document.querySelector('.qa-ref'); if (b) b.classList.toggle('spin', !!on); }

  /* ── the tile ───────────────────────────────────────────────────────── */
  function paint(fresh) {
    var grid = $('appGrid'), old = $('qaTile');
    if (old) old.remove();
    if (!grid || !INBOX || !loggedIn()) return;
    var d = lists(), wait = (d.pending || []).length, rec = (d.recent || []).length, mine = mineLive();
    if (!wait && !rec && !mine.length) return;
    var el = document.createElement('a');
    el.id = 'qaTile';
    el.className = 'app lv-tile' + (fresh ? ' lv-new' : '');
    el.setAttribute('role', 'button'); el.tabIndex = 0;
    el.style.setProperty('--a', '#0d9488');
    var sub = wait ? (wait === 1 ? '1 new brand is waiting for you' : wait + ' new brands are waiting for you') + ' · edit if needed, approve with your PIN'
      : mine.length ? 'Your brand request' + (mine.length > 1 ? 's' : '') + ': ' + mine.map(function (r) { return (STATUS[r.status] || [r.status])[0]; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(', ')
      : 'Nothing waiting · ' + rec + ' decided in the last 3 days';
    el.innerHTML = '<span class="tile">' + IC.box + '</span>'
      + '<span class="body"><span class="t">Brand Requests</span><span class="s">' + esc(sub) + '</span></span>'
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
  var nameOf = function (r) { return r.finalQuality || r.quality || '-'; };
  function rowHtml(r, kind) {
    var st = STATUS[r.status] || [r.status, 'gr'];
    var chip = kind === 'pending' ? '<span class="lv-chip">' + esc(ago(r.requestedAt)) + '</span>'
      : '<span class="lv-chip ' + st[1] + '">' + esc(st[0]) + '</span>';
    if (r.edited && r.status === 'APPROVED') chip += '<span class="lv-chip gr">Edited</span>';
    var line = kind === 'pending' ? 'By ' + (r.requestedBy || '-') + (r.requestedEmp ? ' (' + r.requestedEmp + ')' : '') + ' · ' + when(r.requestedAt)
      : kind === 'mine' ? when(r.requestedAt) + (r.decidedBy && r.status !== 'CANCELLED' ? ' · ' + (r.status === 'APPROVED' ? 'approved' : 'rejected') + ' by ' + r.decidedBy : '') + (r.status === 'REJECTED' && r.remarks ? ' · ' + r.remarks : '')
      : (r.decidedBy ? 'By ' + r.decidedBy + ' · ' : '') + when(r.decidedAt) + ' · asked by ' + (r.requestedBy || '-');
    return '<button class="lv-row" data-id="' + esc(r.id) + '">'
      + '<span class="lv-av' + (r.status === 'REJECTED' ? ' r' : r.status === 'CANCELLED' ? ' g' : '') + '">' + esc((nameOf(r).trim().charAt(0) || '?').toUpperCase()) + '</span>'
      + '<span class="lv-tx"><b>' + esc(nameOf(r)) + '</b><small>' + esc('Std ' + (r.finalStdPcs || r.stdPcs) + ' · ' + SarvQuality.text(r.finalFields || r.fields)) + '</small><small class="l2">' + esc(line) + '</small>'
      + '<span class="lv-chips">' + chip + '</span></span>'
      + '<span class="lv-chev">' + IC.chev + '</span></button>';
  }
  function renderList() {
    if (!SHEET || SHEET.kind !== 'list') return;
    var d = lists(), isApr = !!(INBOX && INBOX.isAdmin), wait = d.pending || [], rec = d.recent || [], mine = d.mine || [];
    var h = '<div class="lv-head"><div class="ls-title">Brand Requests</div><button class="lv-ref qa-ref" title="Refresh" aria-label="Refresh">' + IC.ref + '</button></div>'
      + '<p class="ls-sub" style="text-align:left;margin:0 2px 4px">' + (isApr ? 'New brands (packing qualities) asked from Packing. Open one, correct anything that is wrong, then approve with your PIN: it is added to the Brand Master at once. Or reject it with a reason.'
        : 'The new brands you asked for. The Admin adds them.') + '</p>';
    if (isApr) {
      h += '<div class="lv-sec">Waiting for you · ' + wait.length + '</div>'
        + (wait.length ? '<div class="lv-group">' + wait.map(function (r) { return rowHtml(r, 'pending'); }).join('') + '</div>' : '<div class="lv-group"><div class="lv-empty">Nothing is waiting for you.</div></div>');
      if (rec.length) h += '<div class="lv-sec">Decided in the last 3 days</div><div class="lv-group">' + rec.map(function (r) { return rowHtml(r, 'recent'); }).join('') + '</div>';
    }
    if (mine.length) h += '<div class="lv-sec">My requests · last 30 days</div><div class="lv-group">' + mine.map(function (r) { return rowHtml(r, 'mine'); }).join('') + '</div>';
    else if (!isApr) h += '<div class="lv-group"><div class="lv-empty">You have not asked for a new brand in the last 30 days.</div></div>';
    h += '<div class="lv-acts"><button class="ls-btn gray lv-close">Close</button></div>';
    SHEET.body.innerHTML = h;
    SHEET.body.querySelector('.lv-ref').addEventListener('click', refresh);
    SHEET.body.querySelector('.lv-close').addEventListener('click', function () { closeSheet(); });
    [].forEach.call(SHEET.body.querySelectorAll('.lv-row'), function (b) { b.addEventListener('click', function () { openDetail(b.getAttribute('data-id')); }); });
    spin(busy);
  }
  function backToList() { if (!SHEET) return; SHEET.kind = 'list'; DET = null; renderList(); refresh(); }

  /* ── one request ────────────────────────────────────────────────────── */
  var DET = null;   // { id, row, edit }  edit = the form as the approver has it now
  function findRow(id) {
    var d = lists(), all = [].concat(d.pending || [], d.recent || [], d.mine || []);
    return all.filter(function (r) { return r.id === id; })[0] || null;
  }
  async function openDetail(id) {
    var row = findRow(id); if (!row) return;
    if (!SHEET) openSheet('detail');
    SHEET.kind = 'detail';
    DET = { id: id, row: row, edit: null };
    if (row.status === 'PENDING' && INBOX && INBOX.isAdmin && !OPTS) {
      SHEET.body.innerHTML = '<div class="lv-group"><div class="lv-empty">Loading...</div></div>';
      OPTS = await SarvQuality.options(sbc());
      if (!SHEET || !DET || DET.id !== id) return;
    }
    renderDetail();
  }
  // the request as a form value: {quality, std_pcs, fields}
  var asked = function (r) { return { quality: r.quality, std_pcs: r.stdPcs, fields: r.fields || {} }; };
  function changedLabels(now, orig) {
    var up = function (v) { return String(v == null ? '' : v).trim().toUpperCase(); }, out = [];
    if (up(now.quality) !== up(orig.quality)) out.push('ITEM CODE');
    if (Number(now.std_pcs) !== Number(orig.std_pcs)) out.push('SLAVE PACKING STANDARD QUANTITY');
    SarvQuality.FIELDS.forEach(function (f) { if (up(now.fields[f.k]) !== up(orig.fields[f.k])) out.push(f.l); });
    return out;
  }

  function renderDetail() {
    if (!SHEET || !DET) return;
    var r = DET.row, st = STATUS[r.status] || [r.status, 'gr'];
    var isApr = !!(INBOX && INBOX.isAdmin), pending = r.status === 'PENDING';
    var h = '<div class="ls-nav"><button class="ls-back lv-back">' + IC.back + ' Brand Requests</button></div>'
      + '<div class="ls-title">' + esc(nameOf(r)) + '</div>'
      + '<p class="ls-sub">Asked by ' + esc(r.requestedBy || '-') + (r.requestedEmp ? ' (' + esc(r.requestedEmp) + ')' : '') + ' · ' + esc(when(r.requestedAt)) + ' · <b>' + esc(st[0]) + '</b></p>';
    var kv = function (k, val) { return val ? '<div class="lv-kv"><span>' + esc(k) + '</span><b>' + val + '</b></div>' : ''; };
    if (pending && isApr) {
      h += '<div class="lv-sec">Brand details · you can edit anything</div>' + SarvQuality.html(DET.edit || asked(r), OPTS);
      if (r.note) h += '<p class="ls-sub" style="text-align:left;margin:8px 2px 0">Note: ' + esc(r.note) + '</p>';
      h += '<div class="ir-chg" aria-live="polite"></div><div class="lv-err" aria-live="polite"></div>'
        + '<div class="lv-acts"><button class="ls-btn red lv-rej">Reject</button><button class="ls-btn green lv-apr">Approve</button></div>';
    } else {
      var fv = r.finalFields || r.fields || {};
      h += '<div class="lv-sec">Brand</div><div class="lv-group">' + kv('ITEM CODE', esc(nameOf(r))) + kv('SLAVE PACKING STANDARD QUANTITY', esc(r.finalStdPcs || r.stdPcs))
        + SarvQuality.FIELDS.map(function (f) { return kv(f.l, fv[f.k] ? esc(fv[f.k]) : ''); }).join('') + '</div>';
      h += '<div class="lv-sec">Request</div><div class="lv-group">'
        + kv('Status', esc(st[0]))
        + kv('Decided by', r.decidedBy ? esc(r.decidedBy) : '')
        + kv('When', r.decidedAt ? esc(when(r.decidedAt)) : '')
        + kv('Remarks', r.remarks ? esc(r.remarks) : '')
        + kv('SKU', r.sku ? esc(r.sku) : '')
        + (r.edited && r.status === 'APPROVED' ? kv('Edited', 'The Admin corrected it before adding') : '')
        + kv('Note', r.note ? esc(r.note) : '') + '</div>';
      h += '<div class="lv-err" aria-live="polite"></div><div class="lv-acts">'
        + (pending && !isApr ? '<button class="ls-btn red lv-wd">Withdraw request</button>' : '')
        + '<button class="ls-btn gray lv-back2">Back</button></div>';
    }
    SHEET.body.innerHTML = h;
    var q = function (s) { return SHEET.body.querySelector(s); };
    q('.lv-back').addEventListener('click', backToList);
    if (q('.lv-back2')) q('.lv-back2').addEventListener('click', backToList);
    if (q('.lv-wd')) q('.lv-wd').addEventListener('click', withdraw);
    if (q('.lv-apr')) {
      var form = q('.ir-form');
      var upd = function () {
        var ch = changedLabels(SarvQuality.read(form), asked(r));
        q('.ir-chg').textContent = ch.length ? 'You changed: ' + ch.join(', ') : '';
        q('.lv-err').textContent = '';
      };
      SarvQuality.wire(form);
      form.addEventListener('input', upd);
      form.addEventListener('change', upd);
      upd();
      q('.lv-apr').addEventListener('click', function () {
        var f = SarvQuality.read(form), bad = SarvQuality.missing(f);
        if (bad) { q('.lv-err').textContent = bad; return; }
        DET.edit = f; askPin('APPROVE');
      });
      q('.lv-rej').addEventListener('click', function () { DET.edit = SarvQuality.read(form); askPin('REJECT'); });
    }
  }

  async function withdraw() {
    if (!DET) return;
    var id = DET.id, err = SHEET.body.querySelector('.lv-err');
    var r = await rpc('qual_req_cancel', { p_id: id });
    if (!r.ok) { if (err) err.textContent = r.error === 'ALREADY_DONE' ? 'It was already decided.' : (ERR[r.error] || 'Not saved: ' + (r.detail || r.error)); if (r.error === 'ALREADY_DONE') refresh(); return; }
    toast('Request withdrawn'); backToList();
  }

  /* ── PIN step: Approve (PIN only) / Reject (reason + PIN) ───────────── */
  var autoT = null, sending = false;
  function askPin(act) {
    if (!SHEET || !DET) return;
    var r = DET.row, rej = act === 'REJECT', f = DET.edit || asked(r);
    var ch = changedLabels(f, asked(r));
    SHEET.body.innerHTML = '<div class="ls-nav"><button class="ls-back lv-back">' + IC.back + ' ' + esc(f.quality || 'Quality') + '</button></div>'
      + '<div class="ls-title">' + (rej ? 'Reject the brand' : 'Approve the brand') + '</div>'
      + '<p class="ls-sub">' + (rej ? 'Write why <b>' + esc(r.quality) + '</b> is not added, then your PIN. ' + esc(r.requestedBy || 'The requester') + ' sees the reason.'
        : 'Enter your PIN to add <b>' + esc(f.quality) + '</b> (Std Pcs ' + esc(f.std_pcs) + ')' + (ch.length ? ' with your ' + ch.length + ' correction' + (ch.length > 1 ? 's' : '') : '') + '.') + '</p>'
      + (rej ? '<textarea class="lv-reason" placeholder="Reason (the requester sees it)" maxlength="300"></textarea>' : '')
      + '<div class="lv-pinbox"><input class="lv-pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="PIN" aria-label="Your PIN" name="qa-approve-pin"></div>'
      + '<div class="lv-err" aria-live="polite"></div>'
      + '<div class="lv-acts"><button class="ls-btn gray lv-cancel">Cancel</button><button class="ls-btn ' + (rej ? 'red' : 'green') + ' lv-go">' + (rej ? 'Reject' : 'Approve') + '</button></div>';
    var q = function (s) { return SHEET.body.querySelector(s); };
    var pin = q('.lv-pin'), reason = q('.lv-reason');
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
    var id = DET.id, name = (DET.edit && DET.edit.quality) || DET.row.quality || 'Quality';
    var ed = act === 'APPROVE' ? (DET.edit || asked(DET.row)) : null;
    var r = await rpc('qual_req_decide', { p_id: id, p_action: act, p_pin: pin.value, p_quality: ed ? ed.quality : null, p_std_pcs: ed ? Number(ed.std_pcs) : null, p_fields: ed ? ed.fields : null, p_remarks: reason ? reason.value.trim() : null });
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
      // a clash with a quality that exists now: back to the form, where the name can be changed
      if (r.error === 'ALREADY_IN_MASTER' || r.error === 'REQUIRED' || /^BAD_|^NAME_/.test(r.error)) { setTimeout(function () { if (SHEET && DET && DET.id === id) { renderDetail(); var e2 = SHEET.body.querySelector('.lv-err'); if (e2) e2.textContent = ERR[r.error]; } }, 1400); }
      return;
    }
    buzz(20);
    toast(act === 'REJECT' ? name + ' rejected. The requester sees the reason.' : name + ' added to the Brand Master' + (((r.data || {}).request || {}).sku ? ' (' + r.data.request.sku + ')' : '') + '.');
    backToList();
  }

  /* ── when to read the list ──────────────────────────────────────────── */
  // called by launcher.html's renderHome after it redraws the grid (the tile goes with the old grid)
  window.qualReqTile = function () { paint(false); refresh(); start(); };
  function start() {
    if (timer) return;
    timer = setInterval(function () { if (document.visibilityState !== 'hidden') tick(); }, POLL_MS);
  // CHANGE CHECK (offline-sync.js, sql/CHANGE_SIGNAL_MIGRATION.sql): the timer reads the list only when area 'item_req' changed (or every 2 min); a read after an action / on coming back calls refresh() directly
  function tick() { if (window.sarvChgTick) window.sarvChgTick('launcher:qual_req', ['item_req'], refresh); else refresh(); }
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') refresh(); });
  window.addEventListener('pageshow', function (e) { if (e.persisted) refresh(); });
  if (window.AprQ) AprQ.reg('brand', { label: 'Brand Request', refresh: refresh, open: function (id) { openDetail(id); },
    items: function () {
      return ((INBOX || {}).pending || []).map(function (r) {
        return { id: r.id, title: nameOf(r) || '-', sub: ['New brand', 'by ' + (r.requestedBy || '-')].join(' · '), since: r.requestedAt };
      });
    } });
  if (loggedIn()) window.qualReqTile();
})();
