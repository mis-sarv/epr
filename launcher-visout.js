/* ════════════════════════════════════════════════════════════════════
   LAUNCHER: Existing Visitor Pending   (launcher.html, with launcher-visitor.css + launcher-lock.css)         2026-12-20
   ────────────────────────────────────────────────────────────────────
   The visitors who are INSIDE (approved by their host, Existing Visitor at Gate-1 / Gate-2) are listed for the HOST on his launcher (All Approvals):
     - a tile "Existing Visitor Pending" (#veTile), only while the user has someone inside (the Admin: every host's visitors);
     - the list -> one visitor (photo, firm, purpose, since when) -> the SAME inputs as the gate's Visitor Out: the Out photo (the camera) and the
       remarks, both compulsory, and the host's OWN PIN -> Mark Visitor Out.
   gate_vis_host_out (sql/GATE_VISITOR_HOST_OUT_MIGRATION.sql) writes the Out exactly like the guard's: the entry is OUT (status, out time, Out photo, remarks,
   Out by "<host> (Host · launcher)", data.hostOut), so the guard has nothing left to do at the gate. The gate phones pull it with their 5-second sync.
   Without the migration there is no tile.
   PHOTOS FOR THE STORE ENTRY AND BILL CHECK (sql/GATE_VISITOR_HOST_PHOTOS_MIGRATION.sql): the same sheet lets the host add MANY photos (work / material of the visit) at any time while the
   visitor is inside; they are kept per gate entry and shown in the ERP Store entry form (Photos of this delivery) and in Bill Check (Gate Inward). The host may remove his own. Re-read every sarvSyncMs('launcher_approvals') while the launcher is on screen (area gate_appr), with a short buzz on a new one.
   Plain classic script; same sheet / button / toast styles as launcher-machreq.js.
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.self !== window.top) return;

  var K_TOKEN = 'sarv_sso_token', K_LOCK = 'sarv_launcher_locked';
  var POLL_MS = (window.sarvSyncMs ? sarvSyncMs('launcher_approvals', 5000) : 5000);
  var PHOTO_MAX = 850000;   // the gate server skips a photo over 900,000 characters: stay under it
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function tok() { try { return localStorage.getItem(K_TOKEN) || ''; } catch (e) { return ''; } }
  function locked() { try { return !!localStorage.getItem(K_LOCK); } catch (e) { return false; } }
  function loggedIn() { var h = $('homeWrap'); return !!tok() && !!h && h.style.display !== 'none'; }
  function sbc() { try { return SB; } catch (e) { return null; } }
  function buzz(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { } }
  function gatesOff() { var S = window.sarvAppSwitch; return !!(S && S.isOff && S.isOff('HOME_GATE1') && S.isOff('HOME_GATE2')); }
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
  function since(iso) {
    var m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (!isFinite(m)) return '';
    return m < 1 ? 'just now' : m < 60 ? m + ' min' : m < 1440 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : Math.floor(m / 1440) + ' d';
  }
  var IC = {
    out: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></svg>',
    chev: '<svg width="8" height="14" viewBox="0 0 8 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 1l6 6-6 6"/></svg>',
    back: '<svg width="11" height="19" viewBox="0 0 11 19" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 1.5L2 9.5l7.5 8"/></svg>',
    ref: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 10-2.3 5.7M20 4v7h-7"/></svg>',
    cam: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg>'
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
  var ERR = {
    WRONG_PIN: 'Incorrect PIN', REMARKS_REQUIRED: 'Write the remarks', PHOTO_REQUIRED: 'Take the visitor\'s Out photo first', PHOTO_TOO_BIG: 'The photo is too big. Take it again.',
    NOT_ALLOWED: 'Only the host (or the Admin) can mark this visitor out', NOT_FOUND: 'This visitor no longer exists', NO_SESSION: 'Your session ended. Log in again.',
    NET: 'No internet. Try again.', NO_MIGRATION: 'The server needs GATE_VISITOR_HOST_OUT_MIGRATION.sql (Admin)',
    TOO_MANY: 'At most 10 photos at a time and 30 for one visitor', ALREADY_OUT: 'This visitor is already out'
  };

  var DATA = null, NOMIG = false, busy = false, lastN = -1, timer = null;
  function rows() { return (DATA && DATA.rows) || []; }
  async function refresh() {
    if (busy || NOMIG || !loggedIn() || gatesOff()) return;
    busy = true; spin(true);
    var r = await rpc('gate_vis_inside');
    busy = false; spin(false);
    if (!r.ok) { if (r.error === 'NO_MIGRATION') { NOMIG = true; DATA = null; paint(); } return; }
    DATA = r.data;
    var n = rows().length;
    var fresh = lastN >= 0 && n > lastN;
    if (fresh) buzz([20, 40, 20]);
    lastN = n;
    paint(fresh);
    if (SHEET && SHEET.kind === 'list') renderList();
    if (SHEET && SHEET.kind === 'detail' && DET && !rows().some(function (x) { return x.uid === DET.uid; }) && !DET.sending && !DET.done) { toast('This visitor is no longer inside.'); backToList(); }
  }
  function spin(on) { var b = document.querySelector('.ve-ref'); if (b) b.classList.toggle('spin', !!on); }

  /* ── the tile ───────────────────────────────────────────────────────── */
  function paint(fresh) {
    var grid = $('appGrid'), old = $('veTile');
    if (old) old.remove();
    if (!grid || !DATA || !loggedIn() || gatesOff()) return;
    var n = rows().length;
    if (!n) return;
    var el = document.createElement('a');
    el.id = 'veTile';
    el.className = 'app lv-tile' + (fresh ? ' lv-new' : '');
    el.setAttribute('role', 'button'); el.tabIndex = 0;
    el.style.setProperty('--a', '#0d9488');
    var mine = rows().filter(function (r) { return r.mine; }).length;
    var sub = n === 1 ? '1 visitor is inside' : n + ' visitors are inside';
    sub += (DATA.isAdmin && mine !== n ? ' · ' + mine + ' yours' : '') + ' · mark out here';
    el.innerHTML = '<span class="tile">' + IC.out + '</span>'
      + '<span class="body"><span class="t">Existing Visitor Pending</span><span class="s">' + esc(sub) + '</span></span>'
      + '<span class="cnt wait">' + n + '</span>'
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
    var s = SHEET; if (!s) return; SHEET = null; DET = null;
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
  function rowHtml(r) {
    var line = [r.firm, r.type].filter(Boolean).join(' · ');
    var meet = (r.mine ? 'You' : (r.host || '-')) + ' · inside since ' + since(r.inTime);
    return '<button class="lv-row" data-uid="' + esc(r.uid) + '">'
      + '<span class="lv-av">' + esc((String(r.name || '?').trim().charAt(0) || '?').toUpperCase()) + '</span>'
      + '<span class="lv-tx"><b>' + esc(r.name || '-') + '</b>' + (line ? '<small>' + esc(line) + '</small>' : '') + '<small class="l2">' + esc(meet) + '</small>'
      + '<span class="lv-chips"><span class="lv-chip gr">' + (r.gate === 'G1' ? 'Gate-1' : 'Gate-2') + '</span>' + (r.vehicle ? '<span class="lv-chip gr">' + esc(r.vehicle) + '</span>' : '') + '</span></span>'
      + '<span class="lv-chev">' + IC.chev + '</span></button>';
  }
  function renderList() {
    if (!SHEET || SHEET.kind !== 'list') return;
    var list = rows(), admin = !!(DATA && DATA.isAdmin);
    var h = '<div class="lv-head"><div class="ls-title">Existing Visitor Pending</div><button class="lv-ref ve-ref" title="Refresh" aria-label="Refresh">' + IC.ref + '</button></div>'
      + '<p class="ls-sub" style="text-align:left;margin:0 2px 4px">' + (admin ? 'Every visitor who is inside now.' : 'Your visitors who are inside now.')
      + ' Open one, take the Out photo, write the remarks and enter your PIN: he is marked OUT here and the gate has nothing to do.</p>'
      + '<div class="lv-sec">Inside now · ' + list.length + '</div>'
      + (list.length ? '<div class="lv-group">' + list.map(rowHtml).join('') + '</div>' : '<div class="lv-group"><div class="lv-empty">Nobody is inside.</div></div>')
      + '<div class="lv-acts"><button class="ls-btn gray lv-close">Close</button></div>';
    SHEET.body.innerHTML = h;
    SHEET.body.querySelector('.lv-ref').addEventListener('click', refresh);
    SHEET.body.querySelector('.lv-close').addEventListener('click', function () { closeSheet(); });
    [].forEach.call(SHEET.body.querySelectorAll('.lv-row'), function (b) { b.addEventListener('click', function () { openDetail(b.getAttribute('data-uid')); }); });
    spin(busy);
  }
  function backToList() { if (!SHEET) return; SHEET.kind = 'list'; DET = null; renderList(); refresh(); }

  /* ── one visitor + the Out ──────────────────────────────────────────── */
  var DET = null;   // { uid, row, photo (the Out photo, a data URL), remarks, sending, done }
  function findRow(uid) { return rows().filter(function (r) { return r.uid === uid; })[0] || null; }
  function openDetail(uid) {
    var row = findRow(uid); if (!row) return;
    if (!SHEET) openSheet('detail');
    SHEET.kind = 'detail';
    DET = { uid: uid, row: row, photo: '', remarks: '', vphoto: undefined, hp: undefined, hpBusy: '', sending: false, done: false };
    renderDetail();
    rpc('gate_vis_inside_photo', { p_uid: uid }).then(function (r) {
      if (!DET || DET.uid !== uid) return;
      DET.vphoto = r.ok ? (r.data.photo || '') : '';
      var box = SHEET && SHEET.body.querySelector('.ve-vph');
      if (box) box.innerHTML = vphotoHtml();
    });
    loadHp();
  }
  function vphotoHtml() {
    if (DET.vphoto === undefined) return '<div class="lv-ph wait">Loading the photo...</div>';
    return DET.vphoto ? '<div class="lv-ph"><img src="' + esc(DET.vphoto) + '" alt="Visitor"><span>Visitor</span></div>' : '';
  }
  function renderDetail() {
    if (!SHEET || !DET) return;
    var r = DET.row;
    var kv = function (k, val) { return val ? '<div class="lv-kv"><span>' + esc(k) + '</span><b>' + val + '</b></div>' : ''; };
    var h = '<div class="ls-nav"><button class="ls-back lv-back">' + IC.back + ' Existing Visitor Pending</button></div>'
      + '<div class="ls-title">' + esc(r.name || 'Visitor') + '</div>'
      + '<p class="ls-sub">' + esc(r.no) + ' · ' + (r.gate === 'G1' ? 'Gate-1' : 'Gate-2') + ' · inside since ' + esc(when(r.inTime)) + '</p>'
      + '<div class="lv-photos one ve-vph">' + vphotoHtml() + '</div>'
      + '<div class="lv-sec">Visitor</div><div class="lv-group">'
      + kv('Firm', esc(r.firm)) + kv('Type', esc(r.type)) + kv('Mobile', r.mobile ? '<a href="tel:' + esc(r.mobile) + '">' + esc(r.mobile) + '</a>' : '')
      + kv('Persons', esc(r.persons)) + kv('Purpose', esc(String(r.purpose || '').split('•')[0].trim())) + kv('Vehicle', esc(r.vehicle))
      + kv('Whom to meet', esc(r.host)) + kv('Approved', r.approvedAt ? esc(when(r.approvedAt)) + (r.approvedBy ? ' · ' + esc(r.approvedBy) : '') : '') + kv('Guard', esc(r.guard)) + '</div>'
      + '<div class="lv-sec">Photos for the Store entry &amp; Bill Check</div><div class="ve-hp">' + hpHtml() + '</div>'
      + '<div class="lv-sec">Mark Visitor Out</div>'
      + '<div class="ve-cam"><label class="ls-btn gray ve-camb" style="display:flex;align-items:center;justify-content:center;gap:8px;cursor:pointer">' + IC.cam
      + '<span class="ve-camt">' + (DET.photo ? 'Retake the Out photo' : 'Take the visitor\'s Out photo *') + '</span>'
      + '<input type="file" accept="image/*" capture="environment" class="ve-file" data-up="launcher-visitor-out" style="display:none"></label>'
      + '<div class="lv-photos one ve-prev" style="' + (DET.photo ? '' : 'display:none') + '">' + (DET.photo ? '<div class="lv-ph"><img src="' + esc(DET.photo) + '" alt="Out photo"><span>Out photo</span></div>' : '') + '</div></div>'
      + '<textarea class="lv-reason ve-rem" placeholder="Remarks *  (e.g. work finished, visitor left)" maxlength="300">' + esc(DET.remarks) + '</textarea>'
      + '<div class="lv-pinbox"><input class="lv-pin ve-pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="PIN" aria-label="Your PIN" name="ve-out-pin"></div>'
      + '<div class="lv-err" aria-live="polite"></div>'
      + '<div class="lv-acts"><button class="ls-btn gray lv-back2">Back</button><button class="ls-btn green ve-go">Mark Visitor Out</button></div>';
    SHEET.body.innerHTML = h;
    var q = function (s) { return SHEET.body.querySelector(s); };
    q('.lv-back').addEventListener('click', backToList); q('.lv-back2').addEventListener('click', backToList);
    // (2026-12-24) the visitor / Out photo preview opens in the zoom viewer (launcher-photozoom.js); the box is redrawn, so the click is delegated
    if (!SHEET.body.__vePz) { SHEET.body.__vePz = 1; SHEET.body.addEventListener('click', function (e) { var im = e.target && e.target.closest && e.target.closest('.ve-vph img, .ve-prev img'); if (im && window.LvPhotoZoom) window.LvPhotoZoom.open([{ src: im.src, label: im.alt || '' }], 0); }); }
    q('.ve-rem').addEventListener('input', function () { DET.remarks = q('.ve-rem').value; q('.lv-err').textContent = ''; });
    var pin = q('.ve-pin');
    pin.addEventListener('input', function () { pin.value = pin.value.replace(/\D/g, '').slice(0, 8); q('.lv-err').textContent = ''; });
    pin.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    q('.ve-file').addEventListener('change', function () { onPhoto(q('.ve-file')); });
    q('.ve-go').addEventListener('click', submit);
    wireHp();
  }

  /* ── MANY photos for the Store entry / Bill Check ───────────────────── */
  function hpHtml() {
    var list = DET.hp, h = '';
    if (list === undefined) return '<div class="lv-empty" style="padding:12px">Loading the photos...</div>';
    h += '<p class="ls-sub" style="text-align:left;margin:0 2px 8px">' + (list.length ? list.length + ' photo' + (list.length > 1 ? 's' : '') + ' added. ' : '')
      + 'They are shown in the Store entry form and in Bill Check against this visitor.</p>';
    if (list.length) h += '<div class="ve-hpg" style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px">' + list.map(function (p, i) {
      return '<div style="position:relative;border-radius:12px;overflow:hidden;background:#111;aspect-ratio:1/1"><img src="' + esc(p.image) + '" data-i="' + i + '" alt="Photo ' + (i + 1) + '" style="width:100%;height:100%;object-fit:cover;display:block;cursor:zoom-in">'
        + (p.mine || (DATA && DATA.isAdmin) ? '<button type="button" class="ve-hpx" data-id="' + p.id + '" aria-label="Remove this photo" style="position:absolute;top:4px;right:4px;width:26px;height:26px;border-radius:50%;border:0;background:rgba(0,0,0,.62);color:#fff;font-size:15px;line-height:26px;cursor:pointer">✕</button>' : '')
        + '<span style="position:absolute;left:0;right:0;bottom:0;background:rgba(0,0,0,.55);color:#fff;font-size:10px;font-weight:600;padding:2px 5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(p.by || '') + '</span></div>';
    }).join('') + '</div>';
    h += '<label class="ls-btn gray" style="display:flex;align-items:center;justify-content:center;gap:8px;cursor:pointer' + (DET.hpBusy ? ';opacity:.6;pointer-events:none' : '') + '">' + IC.cam
      + '<span>' + (DET.hpBusy ? esc(DET.hpBusy) : (list.length ? 'Add more photos' : 'Add photos')) + '</span>'
      + '<input type="file" accept="image/*" multiple class="ve-hpf" data-up="launcher-visitor-photos" style="display:none"></label>'
      + '<div class="lv-err ve-hperr" aria-live="polite"></div>';
    return h;
  }
  async function loadHp() {
    if (!DET) return;
    var uid = DET.uid, r = await rpc('gate_vis_photos_list', { p_uid: uid });
    if (!DET || DET.uid !== uid) return;
    DET.hp = r.ok ? (r.data.photos || []) : [];
    paintHp(r.ok ? '' : (r.error === 'NO_MIGRATION' ? 'The photos need GATE_VISITOR_HOST_PHOTOS_MIGRATION.sql (Admin).' : (ERR[r.error] || '')));
  }
  function paintHp(msg) {
    var box = SHEET && SHEET.body.querySelector('.ve-hp'); if (!box || !DET) return;
    box.innerHTML = hpHtml(); wireHp();
    var e = box.querySelector('.ve-hperr'); if (e && msg) e.textContent = msg;
  }
  function wireHp() {
    var box = SHEET && SHEET.body.querySelector('.ve-hp'); if (!box || !DET) return;
    var f = box.querySelector('.ve-hpf'); if (f) f.addEventListener('change', function () { addPhotos(f); });
    [].forEach.call(box.querySelectorAll('.ve-hpg img'), function (im) { im.addEventListener('click', function () { viewPhoto(+im.getAttribute('data-i')); }); });
    [].forEach.call(box.querySelectorAll('.ve-hpx'), function (b) { b.addEventListener('click', function (ev) { ev.stopPropagation(); removePhoto(+b.getAttribute('data-id')); }); });
  }
  async function addPhotos(inp) {
    var files = [].slice.call(inp.files || []); if (!files.length || !DET) return;
    var uid = DET.uid, urls = [], bad = 0;
    for (var i = 0; i < files.length; i++) {
      if (!DET || DET.uid !== uid) return;
      DET.hpBusy = 'Preparing ' + (i + 1) + ' of ' + files.length + '...'; paintHp('');
      try { urls.push(await fit(files[i])); } catch (e) { bad++; }
    }
    var sent = 0, err = '';
    for (var j = 0; j < urls.length && !err; j += 3) {
      if (!DET || DET.uid !== uid) return;
      DET.hpBusy = 'Uploading ' + Math.min(j + 3, urls.length) + ' of ' + urls.length + '...'; paintHp('');
      var r = await rpc('gate_vis_photos_add', { p_uid: uid, p_photos: urls.slice(j, j + 3) });
      if (r.ok) sent += urls.slice(j, j + 3).length; else err = ERR[r.error] || ('Not saved: ' + (r.detail || r.error));
    }
    if (!DET || DET.uid !== uid) return;
    DET.hpBusy = '';
    await loadHp();
    var note = err || (bad ? bad + ' photo' + (bad > 1 ? 's' : '') + ' could not be read.' : '');
    if (note) paintHp(note);
    if (sent) { toast(sent + ' photo' + (sent > 1 ? 's' : '') + ' added for the Store entry and Bill Check.'); var rw = findRow(uid); if (rw) rw.hostPhotos = (DET.hp || []).length; }
  }
  async function removePhoto(id) {
    if (!DET) return;
    var uid = DET.uid, r = await rpc('gate_vis_photo_delete', { p_id: id });
    if (!DET || DET.uid !== uid) return;
    if (!r.ok) { paintHp(ERR[r.error] || ('Not removed: ' + (r.detail || r.error))); return; }
    await loadHp();
  }
  function viewPhoto(i) {
    var list = (DET && DET.hp) || []; if (!list[i]) return;
    if (window.LvPhotoZoom) { window.LvPhotoZoom.open(list.map(function (p, k) { return { src: p.image, label: 'Photo ' + (k + 1) + (p.by ? ' · ' + p.by : '') }; }), i); return; }   // (2026-12-24) zoom in / out
    var ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.92);display:flex;align-items:center;justify-content:center';
    var n = i, im = document.createElement('img');
    im.style.cssText = 'max-width:96vw;max-height:92vh;object-fit:contain';
    var show = function () { im.src = list[n].image; };
    show(); ov.appendChild(im);
    ov.addEventListener('click', function (e) { if (e.target === im && list.length > 1) { n = (n + 1) % list.length; show(); } else ov.remove(); });
    var key = function (e) { if (e.key === 'Escape') { ov.remove(); document.removeEventListener('keydown', key, true); } };
    document.addEventListener('keydown', key, true);
    document.body.appendChild(ov);
  }

  /* the camera photo, shrunk to what the gate server accepts (the gate itself does the same: gateFitPhoto) */
  function fit(file) {
    return new Promise(function (resolve, reject) {
      var rd = new FileReader();
      rd.onerror = function () { reject(new Error('read')); };
      rd.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('image')); };
        img.onload = function () {
          var w = img.naturalWidth, h = img.naturalHeight, max = 1280, k = Math.min(1, max / Math.max(w, h));
          var out = '';
          for (var round = 0; round < 6; round++) {
            var cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
            var cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
            cv.getContext('2d').drawImage(img, 0, 0, cw, ch);
            var q = 0.8;
            for (var i = 0; i < 4; i++) { out = cv.toDataURL('image/jpeg', q); if (out.length <= PHOTO_MAX) return resolve(out); q -= 0.12; }
            k *= 0.8;
          }
          out.length <= 1000000 ? resolve(out) : reject(new Error('big'));
        };
        img.src = rd.result;
      };
      rd.readAsDataURL(file);
    });
  }
  async function onPhoto(inp) {
    var f = inp.files && inp.files[0]; if (!f || !DET) return;
    var t = SHEET.body.querySelector('.ve-camt'), id = DET.uid;
    if (t) t.textContent = 'Preparing the photo...';
    try {
      var url = await fit(f);
      if (!DET || DET.uid !== id) return;
      DET.photo = url;
    } catch (e) { toast('The photo could not be read. Take it again.'); }
    if (DET && DET.uid === id) { var rem = SHEET.body.querySelector('.ve-rem'); if (rem) DET.remarks = rem.value; renderDetail(); }
  }

  async function submit() {
    if (!SHEET || !DET || DET.sending) return;
    var q = function (s) { return SHEET.body.querySelector(s); };
    var err = q('.lv-err'), pin = q('.ve-pin'), go = q('.ve-go'), rem = q('.ve-rem');
    DET.remarks = rem.value;
    if (!DET.photo) { err.textContent = ERR.PHOTO_REQUIRED; return; }
    if (!DET.remarks.trim()) { err.textContent = ERR.REMARKS_REQUIRED; rem.focus(); return; }
    if (pin.value.length < 4) { err.textContent = 'Enter your PIN'; pin.focus(); return; }
    DET.sending = true; go.disabled = true; go.textContent = 'Marking out...';
    var uid = DET.uid, name = DET.row.name || 'Visitor';
    var r = await rpc('gate_vis_host_out', { p_uid: uid, p_photo: DET.photo, p_remarks: DET.remarks.trim(), p_pin: pin.value });
    if (!SHEET || !DET || DET.uid !== uid) return;
    DET.sending = false;
    if (!r.ok) {
      if (r.error === 'ALREADY_OUT') { DET.done = true; toast(name + ' is already out' + ((r.data || {}).outBy ? ' (' + r.data.outBy + ')' : '') + '.'); backToList(); return; }
      go.disabled = false; go.textContent = 'Mark Visitor Out';
      err.textContent = ERR[r.error] || ('Not saved: ' + (r.detail || r.error));
      if (r.error === 'WRONG_PIN') { buzz([14, 50, 14]); pin.value = ''; pin.classList.remove('shake'); void pin.offsetWidth; pin.classList.add('shake'); pin.focus(); }
      return;
    }
    DET.done = true;
    buzz(20);
    toast(name + ' marked OUT. No Gate Out is needed.');
    DATA.rows = rows().filter(function (x) { return x.uid !== uid; });
    lastN = rows().length;
    paint(false);
    backToList();
  }

  /* ── when to read the list ──────────────────────────────────────────── */
  // called by launcher.html's renderHome after it redraws the grid (the tile goes with the old grid)
  window.visOutTile = function () { paint(false); refresh(); start(); };
  // CHANGE CHECK (offline-sync.js): the timer reads only when area 'gate_appr' changed (or every 2 min); a read after an action / on coming back calls refresh() directly
  function tick() { if (window.sarvChgTick) window.sarvChgTick('launcher:vis_out', ['gate_appr'], refresh); else refresh(); }
  function start() {
    if (timer) return;
    timer = setInterval(function () { if (document.visibilityState !== 'hidden') tick(); }, POLL_MS);
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') refresh(); });
  window.addEventListener('pageshow', function (e) { if (e.persisted) refresh(); });
  if (loggedIn()) window.visOutTile();
})();
