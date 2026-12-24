/* ════════════════════════════════════════════════════════════════════
   LAUNCHER: Frame Approvals   (launcher.html, with launcher-visitor.css + launcher-lock.css)
   ────────────────────────────────────────────────────────────────────
   A SMALL / MEDIUM / LARGE change made in design-frames.html is only a REQUEST. The person it was sent to (from the
   ERP Dropdown Master list "Design Frames › Approvers"), or the Admin, decides it HERE:
     - tile "Frame Approvals" (only when something is waiting for the user, or was decided in the last 3 days);
     - list -> one request: design photo, saved figure -> asked figure -> Approve with the own PIN (the SERVER writes
       the Design Master) or Reject with a reason (and PIN).
   Server: sql/DESIGN_FRAME_APPROVAL_MIGRATION.sql (dfr_list / dfr_decide). Without it there is no tile.
   Re-read every sarvSyncMs('launcher_approvals') while the launcher is on screen. Plain classic script; it uses the
   launcher's supabase client (SB) and the sheet / button styles of launcher-lock.css and launcher-visitor.css.
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.self !== window.top) return;

  var K_TOKEN = 'sarv_sso_token', K_LOCK = 'sarv_launcher_locked';
  var POLL_MS = (window.sarvSyncMs ? sarvSyncMs('launcher_approvals', 5000) : 5000), AUTO_MS = 600;
  var SIZES = [['small_frame', 'SMALL'], ['medium_frame', 'MEDIUM'], ['large_frame', 'LARGE']];
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function tok() { try { return localStorage.getItem(K_TOKEN) || ''; } catch (e) { return ''; } }
  function locked() { try { return !!localStorage.getItem(K_LOCK); } catch (e) { return false; } }
  function loggedIn() { var h = $('homeWrap'); return !!tok() && !!h && h.style.display !== 'none'; }
  function sbc() { try { return SB; } catch (e) { return null; } }
  function switchedOff() { try { return !!(window.sarvAppSwitch && sarvAppSwitch.isOff('HOME_DESIGN_FRAMES')); } catch (e) { return false; } }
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
  var IC = {
    frame: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><rect x="7" y="7" width="10" height="10" rx="1.5"/><path d="m9.5 12 2 2 3.5-4"/></svg>',
    chev: '<svg width="8" height="14" viewBox="0 0 8 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 1l6 6-6 6"/></svg>',
    back: '<svg width="11" height="19" viewBox="0 0 11 19" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 1.5L2 9.5l7.5 8"/></svg>'
  };
  var ERR = {
    WRONG_PIN: 'Incorrect PIN', REASON_REQUIRED: 'Write the reason first', NOT_ALLOWED: 'This request is not yours to decide',
    NOT_FOUND: 'This request no longer exists', ALREADY_DONE: 'It was already decided or withdrawn', NO_SESSION: 'Your session ended. Log in again.',
    DESIGN_GONE: 'This design is no longer in the Design Master. Reject the request.', NET: 'No internet. Try again.'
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
      if (d.success === false) return { ok: false, error: d.error || 'UNKNOWN' };
      return { ok: true, data: d };
    } catch (e) { return { ok: false, error: 'NET' }; }
  }

  var DATA = null, NOMIG = false, busy = false, lastN = -1, timer = null;
  // what this user decides: sent to them; the Admin also sees the ones sent to others
  function mineList() { return ((DATA && DATA.open) || []).filter(function (r) { return r.canDecide && r.forMe; }); }
  function otherList() { return ((DATA && DATA.open) || []).filter(function (r) { return r.canDecide && !r.forMe; }); }
  function recentList() { return ((DATA && DATA.recent) || []).filter(function (r) { return r.forMe || (DATA.isAdmin && !r.mine); }); }
  async function refresh() {
    if (busy || NOMIG || !loggedIn() || switchedOff()) return;
    busy = true;
    var r = await rpc('dfr_list');
    busy = false;
    if (!r.ok) { if (r.error === 'NO_MIGRATION') { NOMIG = true; DATA = null; paint(); } return; }
    DATA = r.data;
    var n = mineList().length;
    var fresh = lastN >= 0 && n > lastN;
    if (fresh) { buzz([30, 60, 30]); toast('A design frame change is waiting for your approval'); }
    lastN = n;
    paint(fresh);
    if (SHEET && SHEET.kind === 'list') renderList();
  }

  /* ── the tile ───────────────────────────────────────────────────────── */
  function paint(fresh) {
    var grid = $('appGrid'), old = $('dfTile');
    if (old) old.remove();
    if (!grid || !DATA || !loggedIn() || switchedOff()) return;
    var wait = mineList().length + otherList().length, rec = recentList().length;
    if (!wait && !rec) return;
    var el = document.createElement('a');
    el.id = 'dfTile';
    el.className = 'app lv-tile' + (fresh ? ' lv-new' : '');
    el.setAttribute('role', 'button'); el.tabIndex = 0;
    el.style.setProperty('--a', '#ec4899');
    var sub = wait ? (wait === 1 ? '1 frame change is waiting' : wait + ' frame changes are waiting') + ' · approve with your PIN' : 'Nothing waiting · ' + rec + ' decided in the last 3 days';
    el.innerHTML = '<span class="tile">' + IC.frame + '</span>'
      + '<span class="body"><span class="t">Frame Approvals</span><span class="s">' + esc(sub) + '</span></span>'
      + '<span class="cnt ' + (wait ? 'wait' : 'none') + '">' + (wait || '✓') + '</span>'
      + '<span class="go">→</span>';
    el.addEventListener('click', function (e) { e.preventDefault(); openList(); });
    el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openList(); } });
    var anchor = $('rcTile') || $('irTile') || $('visTile');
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
    SHEET = { kind: kind, scrim: scrim, sh: sh, body: sh.querySelector('.lv-body') };
  }
  function closeSheet(now) {
    var s = SHEET; if (!s) return; SHEET = null; clearTimeout(autoT);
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
  function changes(r) {
    return SIZES.filter(function (s) { return s[0] in (r['new'] || {}); })
      .map(function (s) { return s[1] + ' ' + (r.old || {})[s[0]] + ' → ' + r['new'][s[0]]; }).join(' · ');
  }
  function rowHtml(r) {
    var done = r.status !== 'PENDING';
    var line = done ? (r.status === 'APPROVED' ? 'Approved' : 'Rejected') + ' by ' + (r.decidedBy || '-') + ' · ' + when(r.decidedAt)
      : 'By ' + (r.requestedBy || '-') + ' · ' + when(r.requestedAt) + (r.forMe ? '' : ' · for ' + (r.approver || 'Admin'));
    return '<button class="lv-row" data-id="' + esc(r.id) + '">'
      + '<span class="lv-av' + (r.status === 'REJECTED' ? ' r' : '') + '">' + esc(String(r.designNo || '?').charAt(0)) + '</span>'
      + '<span class="lv-tx"><b>Design ' + esc(r.designNo || '-') + '</b><small>' + esc(changes(r)) + '</small><small class="l2">' + esc(line) + '</small></span>'
      + '<span class="lv-chev">' + IC.chev + '</span></button>';
  }
  function group(title, rows, empty) {
    if (!rows.length && !empty) return '';
    return '<div class="lv-sec">' + title + '</div><div class="lv-group">' + (rows.length ? rows.map(rowHtml).join('') : '<div class="lv-empty">' + empty + '</div>') + '</div>';
  }
  function renderList() {
    if (!SHEET || SHEET.kind !== 'list') return;
    var mine = mineList();
    SHEET.body.innerHTML = '<div class="ls-title">Frame Approvals</div>'
      + '<p class="ls-sub" style="text-align:left;margin:0 2px 4px">Changes of the Small / Medium / Large frame counts of a design. Nothing changes until you approve it.</p>'
      + group('Waiting for you · ' + mine.length, mine, 'Nothing is waiting for you.')
      + group('Sent to others (you are the Admin)', otherList())
      + group('Decided in the last 3 days', recentList())
      + '<div class="lv-acts"><button class="ls-btn gray lv-close">Close</button></div>';
    SHEET.body.querySelector('.lv-close').addEventListener('click', function () { closeSheet(); });
    [].forEach.call(SHEET.body.querySelectorAll('.lv-row'), function (b) { b.addEventListener('click', function () { openDetail(b.getAttribute('data-id')); }); });
  }
  function backToList() { if (!SHEET) return; SHEET.kind = 'list'; DET = null; renderList(); refresh(); }

  /* ── one request ────────────────────────────────────────────────────── */
  var DET = null;
  function openDetail(id) {
    var all = [].concat((DATA && DATA.open) || [], (DATA && DATA.recent) || []);
    var r = all.filter(function (x) { return x.id === id; })[0];
    if (!r || !SHEET) return;
    SHEET.kind = 'detail'; DET = r;
    renderDetail();
  }
  function photoUrl(path) { try { return path ? sbc().storage.from('sarv-pdfs').getPublicUrl(path).data.publicUrl : ''; } catch (e) { return ''; } }
  function renderDetail() {
    if (!SHEET || !DET) return;
    var r = DET, pending = r.status === 'PENDING', url = photoUrl(r.imagePath), moved = [];
    var kv = function (k, v) { return v ? '<div class="lv-kv"><span>' + esc(k) + '</span><b>' + v + '</b></div>' : ''; };
    var editable = pending && r.canDecide;   // the approver may change the Small / Medium / Large before approving (2026-12-07)
    var rows = SIZES.map(function (s) {
      var c = s[0], saved = pending ? (r.now || r.old || {})[c] : (r.old || {})[c], asked = (r['new'] || {})[c];
      if (pending && r.now && c in (r['new'] || {}) && r.now[c] !== (r.old || {})[c]) moved.push(s[1]);
      if (editable) {
        var def = asked === undefined ? saved : asked;
        return '<div class="lv-kv"><span>' + s[1] + '</span>'
          + '<b style="display:flex;align-items:center;gap:8px;justify-content:flex-end">' + esc(String(saved == null ? '-' : saved)) + ' → '
          + '<input class="dfr-val" data-k="' + c + '" type="number" inputmode="numeric" min="0" max="999" value="' + esc(String(def == null ? 0 : def))
          + '" style="width:62px;text-align:center;padding:5px 6px;border:1px solid #c7c7cc;border-radius:8px;font-weight:800;color:#007aff;background:#fff" aria-label="' + esc(s[1]) + ' value"></b></div>';
      }
      return kv(s[1], asked === undefined ? esc(saved) + ' (no change)' : esc(saved) + ' → <span style="color:#007aff">' + esc(asked) + '</span>');
    }).join('');
    SHEET.body.innerHTML = '<div class="ls-nav"><button class="ls-back lv-back">' + IC.back + ' Frame Approvals</button></div>'
      + '<div class="ls-title">Design ' + esc(r.designNo || '-') + '</div>'
      + '<p class="ls-sub">' + esc(r.unit || '') + ' · asked by ' + esc(r.requestedBy || '-') + ' · ' + esc(when(r.requestedAt)) + '</p>'
      + (url ? '<img class="df-zoomable" src="' + esc(url) + '" alt="Design ' + esc(r.designNo) + '" title="Tap to zoom" style="cursor:zoom-in;display:block;max-width:100%;max-height:38vh;margin:6px auto 10px;border-radius:12px">' : '')
      + '<div class="lv-sec">' + (editable ? 'Saved now → approve (editable)' : pending ? 'Saved now → asked' : 'Before → asked') + '</div><div class="lv-group">' + rows + '</div>'
      + (editable ? '<p class="ls-sub" style="text-align:left;margin:4px 2px 0;color:#8e8e93">You can change these values before approving. What you approve is what is saved.</p>' : '')
      + '<div class="lv-sec">Request</div><div class="lv-group">'
      + kv('Remarks', r.note ? esc(r.note) : '') + kv('Sent to', esc(r.approver || 'Admin'))
      + kv('Status', pending ? 'Waiting' : r.status === 'APPROVED' ? 'Approved' : 'Rejected')
      + kv('Decided by', r.decidedBy ? esc(r.decidedBy) + ' · ' + esc(when(r.decidedAt)) : '')
      + kv('Reason', !pending && r.remarks ? esc(r.remarks) : '') + '</div>'
      + (moved.length ? '<p class="ls-sub" style="color:#ff9500">' + esc(moved.join(', ')) + ' changed in the Design Master after this was asked. Approving writes the asked figure.</p>' : '')
      + '<div class="lv-acts">' + (pending && r.canDecide ? '<button class="ls-btn red lv-rej">Reject</button><button class="ls-btn green lv-apr">Approve</button>' : '<button class="ls-btn gray lv-back2">Back</button>') + '</div>';
    var q = function (s) { return SHEET.body.querySelector(s); };
    SHEET.sh.scrollTop = 0;
    if (q('.df-zoomable')) q('.df-zoomable').addEventListener('click', function () { if (window.LvPhotoZoom) window.LvPhotoZoom.open([{ src: this.src, label: this.alt }], 0); });   // (2026-12-24) zoom in / out
    q('.lv-back').addEventListener('click', backToList);
    if (q('.lv-back2')) q('.lv-back2').addEventListener('click', backToList);
    if (q('.lv-apr')) q('.lv-apr').addEventListener('click', function () { DET._vals = collectFrameVals(); askPin('APPROVE'); });
    if (q('.lv-rej')) q('.lv-rej').addEventListener('click', function () { askPin('REJECT'); });
  }
  // The Small / Medium / Large the approver is about to approve (read from the editable boxes).
  function collectFrameVals() {
    var o = {}; if (!SHEET) return o;
    [].forEach.call(SHEET.body.querySelectorAll('.dfr-val'), function (inp) {
      var k = inp.getAttribute('data-k'), n = parseInt(inp.value, 10);
      o[k] = (isFinite(n) && n >= 0) ? Math.min(999, n) : 0;
    });
    return o;
  }
  // Summary shown on the PIN step: saved → the value the approver will apply.
  function changesApply(r) {
    var v = r && r._vals; if (!v) return changes(r);
    return SIZES.map(function (s) { var c = s[0]; return s[1] + ' ' + (r.old || {})[c] + ' → ' + v[c]; }).join(' · ');
  }

  /* ── PIN step: Approve (PIN only) / Reject (reason + PIN) ───────────── */
  var autoT = null, sending = false;
  function askPin(act) {
    if (!SHEET || !DET) return;
    var rej = act === 'REJECT';
    SHEET.body.innerHTML = '<div class="ls-nav"><button class="ls-back lv-back">' + IC.back + ' Design ' + esc(DET.designNo) + '</button></div>'
      + '<div class="ls-title">' + (rej ? 'Reject the change' : 'Approve the change') + '</div>'
      + '<p class="ls-sub">' + esc(rej ? changes(DET) : changesApply(DET)) + '</p>'
      + (rej ? '<textarea class="lv-reason" placeholder="Reason (the requester sees it)" maxlength="300"></textarea>' : '')
      + '<div class="lv-pinbox"><input class="lv-pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="PIN" aria-label="Your PIN" name="df-approve-pin"></div>'
      + '<div class="lv-err" aria-live="polite"></div>'
      + '<div class="lv-acts"><button class="ls-btn gray lv-cancel">Cancel</button><button class="ls-btn ' + (rej ? 'red' : 'green') + ' lv-go">' + (rej ? 'Reject' : 'Approve') + '</button></div>';
    var q = function (s) { return SHEET.body.querySelector(s); };
    var pin = q('.lv-pin'), reason = q('.lv-reason');
    var back = function () { clearTimeout(autoT); renderDetail(); };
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
    clearTimeout(autoT);
    if (sending || !SHEET || !DET) return;
    var q = function (s) { return SHEET.body.querySelector(s); };
    var pin = q('.lv-pin'), reason = q('.lv-reason'), err = q('.lv-err'), go = q('.lv-go');
    if (!pin) return;
    if (act === 'REJECT' && !(reason && reason.value.trim())) { err.textContent = ERR.REASON_REQUIRED; reason.focus(); return; }
    if (pin.value.length < 4) { err.textContent = 'Enter your PIN'; pin.focus(); return; }
    sending = true; go.disabled = true; go.textContent = act === 'REJECT' ? 'Rejecting...' : 'Approving...';
    var id = DET.id, no = DET.designNo, designId = DET.designId;
    // APPROVE sends the approver's (possibly edited) Small / Medium / Large; the server writes these (2026-12-07).
    var r = await rpc('dfr_decide', { p_id: id, p_action: act, p_pin: pin.value, p_remarks: reason ? reason.value.trim() : null, p_values: act === 'APPROVE' ? ((DET && DET._vals) || null) : null });
    sending = false;
    if (r.ok) tellScreens(designId);
    if (!SHEET || !DET || DET.id !== id) return;
    if (!r.ok) {
      if (r.error === 'ALREADY_DONE' || r.error === 'NOT_FOUND') { toast('Design ' + no + ': ' + ERR[r.error]); backToList(); return; }
      go.disabled = false; go.textContent = act === 'REJECT' ? 'Reject' : 'Approve';
      err.textContent = ERR[r.error] || ('Not saved: ' + (r.detail || r.error));
      if (r.error === 'WRONG_PIN') { buzz([14, 50, 14]); pin.value = ''; pin.focus(); }
      return;
    }
    buzz(20);
    toast(act === 'REJECT' ? 'Design ' + no + ' rejected. The requester sees the reason.' : 'Design ' + no + ' approved and saved.');
    backToList();
  }
  // open Design Frames screens re-read at once (they also re-read on their own timer)
  function tellScreens(designId) {
    try {
      var sb = sbc(), ch = sb.channel('design-frames');
      ch.subscribe(function (state) {
        if (state !== 'SUBSCRIBED') return;
        ch.send({ type: 'broadcast', event: 'frames', payload: { id: designId } });
        setTimeout(function () { sb.removeChannel(ch); }, 1500);
      });
    } catch (e) { }
  }

  /* ── when to read the list ──────────────────────────────────────────── */
  // called by launcher.html's renderHome after it redraws the grid (the tile goes with the old grid)
  window.frameReqTile = function () { paint(false); refresh(); start(); };
  function start() {
    if (timer) return;
    timer = setInterval(function () { if (document.visibilityState !== 'hidden') tick(); }, POLL_MS);
  // CHANGE CHECK (offline-sync.js, sql/CHANGE_SIGNAL_MIGRATION.sql): the timer reads the list only when area 'dfr' changed (or every 2 min); a read after an action / on coming back calls refresh() directly
  function tick() { if (window.sarvChgTick) window.sarvChgTick('launcher:dfr', ['dfr'], refresh); else refresh(); }
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') refresh(); });
  window.addEventListener('pageshow', function (e) { if (e.persisted) refresh(); });
  if (loggedIn()) window.frameReqTile();
})();
