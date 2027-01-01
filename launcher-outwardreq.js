/* ════════════════════════════════════════════════════════════════════
   LAUNCHER: Outward Approvals (GM)   (launcher.html, with launcher-visitor.css + launcher-lock.css)
   ────────────────────────────────────────────────────────────────────
   An ERP Store Outward with Nature of Dispatch NON-RETURNABLE waits here under a TOKEN No. (OWT-0001) for the GM the
   Store chose (sql/OUTWARD_GM_APPROVAL_MIGRATION.sql). The tile shows for that GM (and the Admin) while something
   waits or was decided in the last 3 days. One request = its details, the photos and one card per item.
     Edit    = the item cards open: Qty / Weight of every item can be changed, a line can be removed (Save changes,
               owr_edit_save; logged, the Store sees every change).
     Reject  = remarks + own PIN: the Store sees it on its Gate Entry Board (Confirm / Edit Revised).
     Approve = own PIN: the Store does the Final Submit from its Gate Entry Board.
     Submit  = own PIN: saved at once with its Outward No.; the PDF is made by the ERP.
   Re-read with the change signal area 'owr' (every 2 min at the latest). Plain classic script; uses the launcher's client (SB).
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
  var num = function (v) { var n = parseFloat(v); return isFinite(n) ? n : 0; };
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
    out: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h11v10H3z"/><path d="M14 10h4l3 3v4h-7"/><circle cx="7" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/></svg>',
    chev: '<svg width="8" height="14" viewBox="0 0 8 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 1l6 6-6 6"/></svg>',
    back: '<svg width="11" height="19" viewBox="0 0 11 19" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 1.5L2 9.5l7.5 8"/></svg>'
  };
  (function css() {
    if ($('owCss')) return;
    var s = document.createElement('style'); s.id = 'owCss';
    s.textContent = '.ow-it{padding:12px 14px;position:relative}'
      + '.ow-it + .ow-it::before{content:"";position:absolute;top:0;left:14px;right:0;border-top:.5px solid var(--ls-sep)}'
      + '.ow-it .nm{font-weight:600;font-size:15px;word-break:break-word}.ow-it .ds{font-size:12.5px;color:var(--ls-txt2);margin-top:2px;word-break:break-word}'
      + '.ow-it .vals{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;align-items:flex-end}'
      + '.ow-it label{display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:var(--ls-txt2);flex:1 1 92px;min-width:92px}'
      + '.ow-it input[type=number]{width:100%;height:42px;border-radius:12px;border:0;background:var(--ls-fill2);color:var(--ls-txt);font:600 17px var(--ls-font);padding:0 12px;outline:none}'
      + '.ow-it input[type=number]:disabled{background:transparent;padding:0 2px;opacity:1;color:var(--ls-txt)}'
      + '.ow-it input.ch{box-shadow:0 0 0 2px var(--ls-blue)}'
      + '.ow-it .rm{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--ls-red);flex:0 0 auto;min-width:0;margin-bottom:10px}'
      + '.ow-it.gone{opacity:.45}.ow-it.gone .nm{text-decoration:line-through}'
      + '.ow-ph{display:flex;gap:8px;overflow-x:auto;padding:10px 14px}.ow-ph img{width:74px;height:74px;object-fit:cover;border-radius:10px;flex:0 0 auto;cursor:zoom-in}'
      + '.ow-full{position:fixed;inset:0;z-index:100005;background:rgba(0,0,0,.92);display:flex;align-items:center;justify-content:center}.ow-full img{max-width:100%;max-height:100%}'
      + '.ow-log{font-size:12.5px;color:var(--ls-txt2);padding:8px 14px;line-height:1.45}.ow-log b{color:var(--ls-txt)}'
      + '.lv-acts.ow4{flex-wrap:wrap}.lv-acts.ow4 .ls-btn{flex:1 1 calc(50% - 6px)}';
    document.head.appendChild(s);
  })();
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
  var STATUS = { PENDING: ['Waiting', ''], APPROVED: ['Approved · Store Final Submit', 'ok'], SAVED: ['Saved', 'ok'], DONE: ['Saved', 'ok'],
    REJECTED: ['Rejected', 'no'], CLOSED: ['Rejected · closed', 'no'], WITHDRAWN: ['Withdrawn', 'gr'] };
  var ERR = {
    WRONG_PIN: 'Incorrect PIN', TOO_MANY_ATTEMPTS: 'Too many wrong PINs. Wait 15 minutes and try again.', PIN_CHECK_UNAVAILABLE: 'The PIN could not be checked now. Try again.',
    REASON_REQUIRED: 'Write the remarks first (at least 3 letters)', NOT_ALLOWED: 'Only the chosen GM (or the Admin) can decide', NOT_FOUND: 'This request no longer exists',
    NO_SESSION: 'Your session ended. Log in again.', NET: 'No internet. Try again.', QTY_REQUIRED: 'Every item needs a Qty above 0 (or remove the line)',
    LAST_LINE: 'At least one item must stay', NOTHING_CHANGED: 'Nothing was changed', BAD_WEIGHT: 'The weight cannot be below 0'
  };
  function saveWhy(d) {
    d = String(d || '');
    if (/STOCK_SHORT/.test(d)) return 'Not saved: not enough stock now.';
    if (/UNKNOWN_COLUMN/.test(d)) return 'Not saved: the server is missing a column (' + d + ').';
    return 'Not saved: ' + d;
  }

  var INBOX = null, NOMIG = false, busy = false, lastN = -1, timer = null, SHEET = null, DET = null, EDIT = false;
  async function refresh() {
    if (busy || NOMIG || !loggedIn()) return;
    busy = true;
    var r = await rpc('owr_inbox');
    busy = false;
    if (!r.ok) { if (r.error === 'NO_MIGRATION') { NOMIG = true; INBOX = null; paint(); } return; }
    INBOX = r.data;
    var n = (INBOX.pending || []).length, fresh = lastN >= 0 && n > lastN;
    if (fresh) { buzz([30, 60, 30]); toast('An Outward is waiting for your approval'); }
    lastN = n;
    paint(fresh);
    if (SHEET && SHEET.kind === 'list') renderList();
  }
  function paint(fresh) {
    var grid = $('appGrid'), old = $('owTile');
    if (old) old.remove();
    if (!grid || !INBOX || !(INBOX.isGm || INBOX.isAdmin) || !loggedIn()) return;
    var wait = (INBOX.pending || []).length, rec = (INBOX.decided || []).length;
    if (!wait && !rec) return;
    var el = document.createElement('a');
    el.id = 'owTile';
    el.className = 'app lv-tile' + (fresh ? ' lv-new' : '');
    el.setAttribute('role', 'button'); el.tabIndex = 0;
    el.style.setProperty('--a', '#0d9488');
    el.innerHTML = '<span class="tile">' + IC.out + '</span><span class="body"><span class="t">Outward Approvals</span><span class="s">' + esc(wait ? wait + ' waiting for you' : 'Nothing waiting') + '</span></span>'
      + '<span class="cnt ' + (wait ? 'wait' : 'none') + '">' + (wait || '✓') + '</span><span class="go">→</span>';
    el.addEventListener('click', function (e) { e.preventDefault(); openList(); });
    el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openList(); } });
    var anchor = $('duTile') || $('rcTile') || $('irTile') || $('visTile');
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
    var s = SHEET; if (!s) return; SHEET = null; EDIT = false;
    s.scrim.classList.remove('in'); s.sh.classList.remove('in');
    setTimeout(function () { s.scrim.remove(); s.sh.remove(); }, now ? 0 : 340);
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var f = document.querySelector('.ow-full'); if (f) { f.remove(); return; }
    if (SHEET) closeSheet();
  });

  function openList() { if (locked()) return; if (!SHEET || SHEET.kind !== 'list') openSheet('list'); renderList(); refresh(); }
  /* STOCK SHORT (sql/OUTWARD_STOCK_GM_MIGRATION.sql): the items of this request that take a Stock item below zero, as the server worked
     them out. The GM sees it before approving: his approval is what lets the Outward go out short. */
  function shortList(r) { return (r && r.shortStock && r.shortStock.length) ? r.shortStock : []; }
  function shortHtml(r) {
    var l = shortList(r); if (!l.length) return '';
    return '<div class="lv-group">' + kv('Stock is short', '<span style="color:#dc2626;font-weight:700">' + l.map(function (x) { return esc(x.name) + ': stock ' + esc(num(x.stock)) + ', going out ' + esc(num(x.want)); }).join('<br>') + '</span>')
      + kv('Your approval', 'lets this Outward go out although the stock is short. Lower the Qty below to what is in stock, or Reject it.') + '</div>';
  }
  function rowHtml(r) {
    var st = STATUS[r.status] || [r.status, 'gr'];
    return '<button class="lv-row" data-id="' + esc(r.id) + '"><span class="lv-av' + (r.status === 'REJECTED' ? ' r' : '') + '">O</span>'
      + '<span class="lv-tx"><b>' + esc(r.tokenNo) + ' · ' + esc(r.party || '-') + '</b><small>' + esc((r.requestedBy || '-') + ' · ' + (r.store || '') + ' · ' + when(r.requestedAt)) + '</small>'
      + '<small class="l2">' + esc(r.items || '') + '</small><span class="lv-chips"><span class="lv-chip ' + st[1] + '">' + esc(st[0]) + (r.docNo ? ' ' + esc(r.docNo) : '') + '</span>'
      + (shortList(r).length ? '<span class="lv-chip" style="background:#fee2e2;color:#b91c1c">Short stock</span>' : '') + (r.revNo ? '<span class="lv-chip">Revised ' + esc(r.revNo) + '</span>' : '') + (r.edits ? '<span class="lv-chip">Edited</span>' : '') + '</span></span>'
      + '<span class="lv-chev">' + IC.chev + '</span></button>';
  }
  function renderList() {
    if (!SHEET || SHEET.kind !== 'list') return;
    var wait = (INBOX && INBOX.pending) || [], rec = (INBOX && INBOX.decided) || [];
    var h = '<div class="ls-title">Outward Approvals</div><p class="ls-sub" style="text-align:left;margin:0 2px 4px">Non-Returnable Outwards waiting for your approval. Open one to check, edit the items, reject, approve or submit it.</p>'
      + '<div class="lv-sec">Waiting for you · ' + wait.length + '</div><div class="lv-group">' + (wait.length ? wait.map(rowHtml).join('') : '<div class="lv-empty">Nothing is waiting for you.</div>') + '</div>';
    if (rec.length) h += '<div class="lv-sec">Decided in the last 3 days</div><div class="lv-group">' + rec.map(rowHtml).join('') + '</div>';
    h += '<div class="lv-acts"><button class="ls-btn gray lv-close">Close</button></div>';
    SHEET.body.innerHTML = h;
    SHEET.body.querySelector('.lv-close').addEventListener('click', function () { closeSheet(); });
    [].forEach.call(SHEET.body.querySelectorAll('.lv-row'), function (b) { b.addEventListener('click', function () { openDetail(Number(b.getAttribute('data-id'))); }); });
  }
  function backToList() { if (!SHEET) return; SHEET.kind = 'list'; DET = null; EDIT = false; renderList(); refresh(); }

  async function openDetail(id) {
    if (!SHEET) openSheet('detail');
    SHEET.kind = 'detail'; EDIT = false;
    SHEET.body.innerHTML = '<div class="lv-empty">Loading...</div>';
    var r = await rpc('owr_get', { p_id: id, p_photos: true });
    if (!SHEET || SHEET.kind !== 'detail') return;
    if (!r.ok) { SHEET.body.innerHTML = '<div class="lv-empty">' + esc(ERR[r.error] || r.error) + '</div><div class="lv-acts"><button class="ls-btn gray lv-back2">Back</button></div>'; SHEET.body.querySelector('.lv-back2').addEventListener('click', backToList); return; }
    DET = r.data; renderDetail();
  }
  var kv = function (k, v) { return v ? '<div class="lv-kv"><span>' + esc(k) + '</span><b>' + v + '</b></div>' : ''; };
  function itemHtml(l, i) {
    var sub = [l.itemDesc, l.category, l.make, [l.machineName, l.machineNo].filter(Boolean).join(' ')].filter(function (x) { return x && x !== 'NA'; }).join(' · ');
    var dis = EDIT ? '' : ' disabled';
    return '<div class="ow-it" data-i="' + i + '"><div class="nm">' + esc((i + 1) + '. ' + (l.itemName || '-')) + '</div>' + (sub ? '<div class="ds">' + esc(sub) + '</div>' : '')
      + '<div class="vals"><label>Qty' + (l.qtyUom ? ' (' + esc(l.qtyUom) + ')' : '') + '<input type="number" inputmode="decimal" min="0" step="any" class="ow-q" value="' + esc(num(l.qty)) + '" data-o="' + esc(num(l.qty)) + '"' + dis + '></label>'
      + '<label>Weight' + (l.wUnit ? ' (' + esc(l.wUnit) + ')' : '') + '<input type="number" inputmode="decimal" min="0" step="any" class="ow-w" value="' + esc(num(l.weight)) + '" data-o="' + esc(num(l.weight)) + '"' + dis + '></label>'
      + (EDIT ? '<span class="rm"><input type="checkbox" class="ow-rm" id="owrm' + i + '"><label for="owrm' + i + '" style="flex:0 0 auto;min-width:0;font-size:13px;color:inherit">Remove</label></span>' : '')
      + '</div></div>';
  }
  function editLogHtml(list) {
    if (!list || !list.length) return '';
    return '<div class="lv-sec">Changes made by the approver</div><div class="lv-group">' + list.map(function (e) {
      return '<div class="ow-log"><b>' + esc(e.by || '-') + '</b> · ' + esc(when(e.at)) + (e.note ? ' · ' + esc(e.note) : '') + '<br>'
        + (e.changes || []).map(function (c) {
          return esc(c.item || '-') + ': ' + (c.removed ? 'removed (Qty ' + esc(c.qty) + ')' : 'Qty ' + esc(c.oldQty) + ' → ' + esc(c.newQty) + (String(c.oldWeight) !== String(c.newWeight) ? ', Weight ' + esc(c.oldWeight) + ' → ' + esc(c.newWeight) : ''));
        }).join('<br>') + '</div>';
    }).join('') + '</div>';
  }
  function renderDetail() {
    if (!SHEET || !DET) return;
    var r = DET.request, h0 = DET.head || {}, st = STATUS[r.status] || [r.status, 'gr'], pending = r.status === 'PENDING' && DET.canDecide;
    var photos = (DET.photos || []).filter(function (p) { return p && p.dataUrl; });
    var h = '<div class="ls-nav"><button class="ls-back lv-back">' + IC.back + ' Requests</button></div>'
      + '<div class="ls-title">' + esc(r.tokenNo) + '</div><p class="ls-sub">Token No. · ' + esc(r.store) + ' · asked by <b>' + esc(r.requestedBy || '-') + '</b> · ' + esc(when(r.requestedAt)) + ' · <b>' + esc(st[0]) + '</b></p>'
      + shortHtml(r)
      + (r.error ? '<div class="lv-group">' + kv('Last try', '<span style="color:#dc2626">' + esc(saveWhy(r.error)) + '</span>') + '</div>' : '')
      + '<div class="lv-group">' + kv('Party', esc(h0.party_name || r.party || '')) + kv('Location', esc(h0.location || '')) + kv('Nature of Dispatch', esc(h0.nature_of_dispatch || ''))
      + kv('Date', esc(h0.outward_date || r.date || '')) + kv('Receiver', esc([h0.receiver_name, h0.receiver_emp_code].filter(Boolean).join(' · '))) + kv('Department', esc(h0.receiver_department || ''))
      + kv('Gate Pass No.', esc(h0.gate_pass_no || '')) + kv('Transport', esc(h0.transport || '')) + kv('Remarks', esc(h0.notes || '')) + (r.revNo ? kv('Revised by the Store', esc(r.revNo) + ' time(s)') : '') + '</div>'
      + (photos.length ? '<div class="lv-sec">Photos · ' + photos.length + '</div><div class="lv-group"><div class="ow-ph">' + photos.map(function (p, i) { return '<img src="' + esc(p.dataUrl) + '" alt="Photo ' + (i + 1) + '" data-ph="' + i + '">'; }).join('') + '</div></div>' : '')
      + '<div class="lv-sec">Items · ' + (DET.rows || []).length + (EDIT ? ' · change Qty / Weight, or remove a line' : '') + '</div><div class="lv-group">' + (DET.rows || []).map(itemHtml).join('') + '</div>'
      + (EDIT ? '<textarea class="lv-reason ow-note" placeholder="Note about the change (optional)" maxlength="300"></textarea>' : '')
      + editLogHtml(DET.editLog);
    if (!pending && r.status !== 'PENDING') h += '<div class="lv-sec">Decision</div><div class="lv-group">' + kv('Status', esc(st[0])) + kv('Outward No.', esc(r.docNo || '')) + kv('By', esc(r.decidedBy || '')) + kv('Remarks', esc(r.reason || '')) + '</div>';
    h += '<div class="lv-err" aria-live="polite"></div>';
    if (pending && EDIT) h += '<div class="lv-acts"><button class="ls-btn gray ow-cx">Cancel edit</button><button class="ls-btn blue ow-sv">Save changes</button></div>';
    else if (pending) h += '<div class="lv-acts ow4"><button class="ls-btn gray ow-ed">Edit</button><button class="ls-btn red ow-rj">Reject</button><button class="ls-btn green ow-ap">Approve</button><button class="ls-btn blue ow-sb">Submit</button></div>'
      + '<p class="ls-sub" style="margin-top:8px">Approve = the Store does the Final Submit. Submit = saved now with its Outward No.</p>';
    else h += '<div class="lv-acts"><button class="ls-btn gray lv-back2">Back</button></div>';
    SHEET.body.innerHTML = h;
    var q = function (s) { return SHEET.body.querySelector(s); };
    q('.lv-back').addEventListener('click', backToList);
    if (q('.lv-back2')) q('.lv-back2').addEventListener('click', backToList);
    [].forEach.call(SHEET.body.querySelectorAll('[data-ph]'), function (im) {
      im.addEventListener('click', function () {
        if (window.LvPhotoZoom) {   // (2026-12-24) the shared viewer with zoom in / out, every photo of the request
          var all = [].slice.call(SHEET.body.querySelectorAll('[data-ph]'));
          window.LvPhotoZoom.open(all.map(function (x) { return { src: x.src, label: x.alt || '' }; }), Math.max(0, all.indexOf(im))); return;
        }
        var f = document.createElement('div'); f.className = 'ow-full'; f.innerHTML = '<img alt="">'; f.querySelector('img').src = im.src;
        f.addEventListener('click', function () { f.remove(); }); document.body.appendChild(f);
      });
    });
    if (q('.ow-ed')) q('.ow-ed').addEventListener('click', function () { EDIT = true; renderDetail(); });
    if (q('.ow-cx')) q('.ow-cx').addEventListener('click', function () { EDIT = false; renderDetail(); });
    if (q('.ow-sv')) q('.ow-sv').addEventListener('click', saveEdits);
    if (q('.ow-rj')) q('.ow-rj').addEventListener('click', function () { askPin('REJECT'); });
    if (q('.ow-ap')) q('.ow-ap').addEventListener('click', function () { askPin('APPROVE'); });
    if (q('.ow-sb')) q('.ow-sb').addEventListener('click', function () { askPin('SUBMIT'); });
    if (EDIT) [].forEach.call(SHEET.body.querySelectorAll('.ow-it'), function (it) {
      var mark = function () { [].forEach.call(it.querySelectorAll('input[type=number]'), function (x) { x.classList.toggle('ch', num(x.value) !== num(x.getAttribute('data-o'))); }); };
      [].forEach.call(it.querySelectorAll('input[type=number]'), function (x) { x.addEventListener('input', mark); });
      var rm = it.querySelector('.ow-rm');
      if (rm) rm.addEventListener('change', function () { it.classList.toggle('gone', rm.checked); });
    });
  }
  // the changed / removed rows, as the server wants them
  function collectEdits() {
    var ch = [];
    [].forEach.call(SHEET.body.querySelectorAll('.ow-it'), function (it) {
      var i = Number(it.getAttribute('data-i')), rm = it.querySelector('.ow-rm'), qx = it.querySelector('.ow-q'), wx = it.querySelector('.ow-w');
      if (rm && rm.checked) { ch.push({ idx: i, remove: true }); return; }
      if (num(qx.value) !== num(qx.getAttribute('data-o')) || num(wx.value) !== num(wx.getAttribute('data-o'))) ch.push({ idx: i, qty: qx.value === '' ? null : num(qx.value), weight: num(wx.value) });
    });
    return ch;
  }
  var saving = false;
  async function saveEdits() {
    if (saving || !SHEET || !DET) return;
    var err = SHEET.body.querySelector('.lv-err'), btn = SHEET.body.querySelector('.ow-sv'), note = SHEET.body.querySelector('.ow-note');
    var ch = collectEdits();
    if (!ch.length) { err.textContent = ERR.NOTHING_CHANGED; return; }
    if (ch.some(function (c) { return !c.remove && !(c.qty > 0); })) { err.textContent = ERR.QTY_REQUIRED; return; }
    saving = true; btn.disabled = true; btn.textContent = 'Saving...';
    var id = DET.request.id;
    var r = await rpc('owr_edit_save', { p_id: id, p_changes: ch, p_note: note ? note.value.trim() : '' });
    saving = false;
    if (!SHEET || !DET || DET.request.id !== id) return;
    if (!r.ok) {
      if (r.error === 'ALREADY_DONE') { toast(DET.request.tokenNo + ' has already been decided'); backToList(); return; }
      btn.disabled = false; btn.textContent = 'Save changes';
      err.textContent = (ERR[r.error] || ('Not saved: ' + (r.detail || r.error))) + (r.data && r.data.row ? ' (item ' + r.data.row + ')' : '');
      return;
    }
    buzz(20); toast('Changes saved');
    openDetail(id);
  }

  var autoT = null, sending = false;
  var ACT = {
    REJECT: { title: 'Reject', btn: 'Reject', cls: 'red', sub: function (r) { return 'Write the remarks, then your PIN. ' + (r.requestedBy || 'The Store') + ' sees them on the Gate Entry Board and can correct and send it again.'; } },
    APPROVE: { title: 'Approve', btn: 'Approve', cls: 'green', sub: function () { return 'Enter your PIN. The Store then does the Final Submit from its Gate Entry Board and the Outward No. is given then.'; } },
    SUBMIT: { title: 'Approve and save now', btn: 'Submit', cls: 'blue', sub: function () { return 'Enter your PIN. The Outward is saved at once with its Outward No.; the PDF follows by itself.'; } }
  };
  function askPin(act) {
    var r = DET.request, a = ACT[act];
    SHEET.body.innerHTML = '<div class="ls-nav"><button class="ls-back lv-back">' + IC.back + ' ' + esc(r.tokenNo) + '</button></div>'
      + '<div class="ls-title">' + esc(a.title) + '</div><p class="ls-sub">' + esc(a.sub(r)) + '</p>'
      + '<textarea class="lv-reason" placeholder="' + (act === 'REJECT' ? 'Remarks (compulsory)' : 'Remarks (optional)') + '" maxlength="300"></textarea>'
      + '<div class="lv-pinbox"><input class="lv-pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="PIN" aria-label="Your PIN" name="ow-decide-pin"></div>'
      + '<div class="lv-err" aria-live="polite"></div><div class="lv-acts"><button class="ls-btn gray lv-cancel">Cancel</button><button class="ls-btn ' + a.cls + ' lv-go">' + esc(a.btn) + '</button></div>';
    var q = function (s) { return SHEET.body.querySelector(s); };
    var pin = q('.lv-pin'), back = function () { clearTimeout(autoT); renderDetail(); };
    q('.lv-back').addEventListener('click', back); q('.lv-cancel').addEventListener('click', back);
    q('.lv-go').addEventListener('click', function () { submit(act); });
    pin.addEventListener('input', function () {
      pin.value = pin.value.replace(/\D/g, '').slice(0, 8); q('.lv-err').textContent = ''; clearTimeout(autoT);
      if (act !== 'REJECT' && pin.value.length >= 4) autoT = setTimeout(function () { submit(act); }, AUTO_MS);
    });
    pin.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(autoT); submit(act); } });
    setTimeout(function () { (act === 'REJECT' ? q('.lv-reason') : pin).focus(); }, 280);
  }
  async function submit(act) {
    if (sending || !SHEET || !DET) return;
    var q = function (s) { return SHEET.body.querySelector(s); };
    var pin = q('.lv-pin'), reason = q('.lv-reason'), err = q('.lv-err'), go = q('.lv-go'), a = ACT[act];
    if (!pin) return;
    if (act === 'REJECT' && !(reason && reason.value.trim().length >= 3)) { err.textContent = ERR.REASON_REQUIRED; reason.focus(); return; }
    if (pin.value.length < 4) { err.textContent = 'Enter your PIN'; pin.focus(); return; }
    sending = true; go.disabled = true; go.textContent = act === 'SUBMIT' ? 'Saving...' : 'Sending...';
    var id = DET.request.id, no = DET.request.tokenNo;
    var r = await rpc('owr_decide', { p_pin: pin.value, p_id: id, p_action: act, p_reason: reason ? reason.value.trim() : null });
    sending = false;
    if (!SHEET || !DET || DET.request.id !== id) return;
    if (!r.ok) {
      if (r.error === 'ALREADY_DONE') { toast(no + ' has already been decided'); backToList(); return; }
      go.disabled = false; go.textContent = a.btn;
      err.textContent = r.error === 'SAVE_FAILED' ? saveWhy(r.detail || '') : (ERR[r.error] || ('Not done: ' + (r.detail || r.error)));
      if (r.error === 'WRONG_PIN') { buzz([14, 50, 14]); pin.value = ''; pin.focus(); }
      return;
    }
    buzz(20);
    var d = r.data;
    toast(d.status === 'SAVED' ? no + ' saved as ' + d.docNo : d.status === 'APPROVED' ? no + ' approved: the Store does the Final Submit' : no + ' rejected');
    backToList();
  }

  window.outwardReqTile = function () { paint(false); refresh(); start(); };
  function start() {
    if (timer) return;
    timer = setInterval(function () { if (document.visibilityState !== 'hidden') tick(); }, POLL_MS);
    // CHANGE CHECK: read the list only when area 'owr' changed (or every 2 min)
    function tick() { if (window.sarvChgTick) window.sarvChgTick('launcher:owr', ['owr'], refresh); else refresh(); }
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') refresh(); });
  if (window.AprQ) AprQ.reg('owr', { label: 'Outward Approval', refresh: refresh, open: function (id) { openDetail(id); },
    items: function () {
      return ((INBOX || {}).pending || []).map(function (r) {
        return { id: r.id, title: (r.tokenNo || '-') + ' · ' + (r.party || ''), sub: ['by ' + (r.requestedBy || '-'), r.items || ''].filter(Boolean).join(' · '), since: r.requestedAt };
      });
    } });
  if (loggedIn()) window.outwardReqTile();
})();
