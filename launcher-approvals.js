/* ════════════════════════════════════════════════════════════════════
   LAUNCHER: All Approvals   (launcher.html, with launcher-visitor.css + launcher-lock.css)
   ────────────────────────────────────────────────────────────────────
   One button on the home screen for every approval app; a tap opens a popup with the separate buttons.
   The tiles themselves are NOT rebuilt here: each is still made and kept up to date by its own code (launcher.html,
   launcher-visitor.js, launcher-itemreq.js, launcher-changereq.js, launcher-framereq.js) which puts it in #appGrid.
   This file only MOVES them into the popup's list (#apList, parked hidden while the popup is closed), so their counts,
   sheets, PINs and links work exactly as before. The folder button shows the total waiting.
   With only ONE approval tile there is nothing to group: it stays on the home screen as it is.
   A new approval app = one line in APPS (its tile id, or its href).
   Plain classic script.
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.self !== window.top) return;
  var grid = document.getElementById('appGrid');
  if (!grid || !window.MutationObserver) return;

  var K_LOCK = 'sarv_launcher_locked';
  // in the order of the popup. name = what the button is called inside the popup (default: its own title)
  var APPS = [
    { id: 'visTile' },                                     // Gate Approvals
    { id: 'veTile' },                                      // Existing Visitor Pending (launcher-visout.js)
    { href: 'mobile.html', name: 'PR / PO Approvals' },    // the mobile approvals app
    { id: 'lvTile' },                                      // Leave Approval
    { id: 'irTile' },                                      // Item Requests
    { id: 'mcTile' },                                      // Machine Requests (launcher-machreq.js)
    { id: 'qaTile' },                                      // Quality Requests (launcher-qualreq.js)
    { id: 'rcTile' },                                      // Edit / Cancel Requests
    { id: 'duTile' },                                      // Duplicate Entry Requests
    { id: 'owTile' },                                      // Outward Approvals (launcher-outwardreq.js)
    { id: 'dfTile' }                                       // Frame Approvals
  ];
  var ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 4.6-3.2 7.8-8 9-4.8-1.2-8-4.4-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>';
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  var style = document.createElement('style');
  style.textContent = '#apList{display:none;flex-direction:column;gap:10px;margin:10px 0 4px}'
    + '.ls-sheet #apList{display:flex}'
    + '#apList a.app{cursor:pointer;text-align:left;flex:0 0 auto}'
    + '#apList a.app .t,#apTile .t{display:block}';
  document.head.appendChild(style);

  var holder = document.createElement('div');
  holder.id = 'apList';
  document.body.appendChild(holder);

  /* ── moving the tiles ───────────────────────────────────────────────── */
  var lastWaiting = -1;
  function selector(d) { return d.id ? '#' + d.id : 'a.app[href="' + d.href + '"]'; }
  // what the wheel / the entrance animation wrote on a tile must not travel with it
  function strip(el) {
    el.classList.remove('is-active', 'rise');
    el.removeAttribute('aria-current');
    ['transform', 'opacity', 'visibility', 'zIndex', 'animationDelay'].forEach(function (p) { el.style[p] = ''; });
  }
  function titleOf(el) { var t = el.querySelector('.t'); return t ? t.textContent : ''; }
  function waitingOf(el) {
    var c = el.querySelector('.cnt');
    return c && !c.classList.contains('ok') && !c.classList.contains('none') ? parseInt(c.textContent, 10) || 0 : 0;
  }
  function collect() {
    var found = [];
    APPS.forEach(function (d, i) {
      var inGrid = grid.querySelectorAll(selector(d)), inHold = holder.querySelectorAll(selector(d));
      var el = inGrid[inGrid.length - 1] || inHold[inHold.length - 1];   // a freshly drawn one wins over the parked one
      if (!el) return;
      [].concat([].slice.call(inGrid), [].slice.call(inHold)).forEach(function (x) { if (x !== el) x.remove(); });
      found.push({ el: el, order: i, def: d });
    });
    return found;
  }
  /* Safe to run any number of times: it changes the page only when something is in the wrong place (it is driven by
     MutationObservers, so a needless change would call it again for ever). */
  function sync() {
    var found = collect(), tile = document.getElementById('apTile');
    if (found.length < 2) {
      if (SHEET) close(true);
      found.forEach(function (f) {
        if (f.el.parentNode !== grid || (f.el.id === 'visTile' && grid.firstChild !== f.el)) grid.insertBefore(f.el, grid.firstChild);
      });
      if (tile) tile.remove();
      return;
    }
    found.forEach(function (f) {
      if (f.el.parentNode !== holder) { strip(f.el); holder.appendChild(f.el); }
      if (f.el.style.order !== String(f.order)) f.el.style.order = String(f.order);
      var t = f.el.querySelector('.t');
      if (f.def.name && t && t.textContent !== f.def.name) t.textContent = f.def.name;
    });
    paint(found, tile);
  }

  /* ── the one button ─────────────────────────────────────────────────── */
  function paint(found, tile) {
    var total = 0, names = [];
    found.forEach(function (f) { var n = waitingOf(f.el); total += n; if (n) names.push(titleOf(f.el)); });
    if (!tile) {
      tile = document.createElement('a');
      tile.id = 'apTile';
      tile.className = 'app';
      tile.setAttribute('role', 'button'); tile.tabIndex = 0;
      tile.style.setProperty('--a', '#8b5cf6');
      tile.addEventListener('click', function (e) { e.preventDefault(); open(); });
      tile.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    }
    var sub = total ? total + ' waiting for you' : 'Nothing waiting · ' + found.length + ' approval apps';
    tile.title = names.length ? 'Waiting in: ' + names.join(', ') : '';
    var sig = total + '|' + sub;
    if (tile.getAttribute('data-sig') !== sig) {
      tile.setAttribute('data-sig', sig);
      tile.innerHTML = '<span class="tile">' + ICON + '</span>'
        + '<span class="body"><span class="t">All Approvals</span><span class="s">' + esc(sub) + '</span></span>'
        + (total ? '<span class="cnt wait">' + total + '</span>' : '')
        + '<span class="go">→</span>';
    }
    if (lastWaiting >= 0 && total > lastWaiting) tile.classList.add('lv-new'); else if (!total) tile.classList.remove('lv-new');
    lastWaiting = total;
    if (grid.firstChild !== tile) grid.insertBefore(tile, grid.firstChild);
    var head = document.getElementById('appsHead'), none = document.getElementById('noApps');
    if (head && head.style.display !== 'block') head.style.display = 'block';
    if (none && none.style.display !== 'none') none.style.display = 'none';
  }

  /* ── the popup ──────────────────────────────────────────────────────── */
  var SHEET = null;
  function open() {
    var locked = false; try { locked = !!localStorage.getItem(K_LOCK); } catch (e) { }
    if (locked || SHEET) return;
    var scrim = document.createElement('div'); scrim.className = 'ls-scrim';
    var sh = document.createElement('div'); sh.className = 'ls-sheet'; sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-modal', 'true'); sh.setAttribute('aria-label', 'All Approvals');
    sh.innerHTML = '<div class="ls-grab"></div><div class="lv-body"><div class="ls-title">All Approvals</div>'
      + '<p class="ls-sub">Choose the approval you want to open.</p><div class="ap-slot"></div>'
      + '<div class="lv-acts"><button type="button" class="ls-btn gray ap-close">Close</button></div></div>';
    sh.querySelector('.ap-slot').appendChild(holder);
    document.body.appendChild(scrim); document.body.appendChild(sh);
    requestAnimationFrame(function () { requestAnimationFrame(function () { scrim.classList.add('in'); sh.classList.add('in'); }); });
    scrim.addEventListener('click', function () { close(); });
    sh.querySelector('.ap-close').addEventListener('click', function () { close(); });
    var g = sh.querySelector('.ls-grab'), y0 = null, dy = 0;
    g.addEventListener('pointerdown', function (e) { y0 = e.clientY; dy = 0; sh.style.transition = 'none'; try { g.setPointerCapture(e.pointerId); } catch (x) { } });
    g.addEventListener('pointermove', function (e) { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); sh.style.transform = 'translate(-50%,' + dy + 'px)'; });
    var end = function () { if (y0 == null) return; y0 = null; sh.style.transition = ''; sh.style.transform = ''; if (dy > 110) close(); };
    g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
    SHEET = { scrim: scrim, sh: sh };
  }
  // the list goes back to its hidden place, where the tiles keep updating
  function park() { if (holder.parentNode !== document.body) document.body.appendChild(holder); }
  function close(now) {
    var s = SHEET; if (!s) return; SHEET = null;
    s.scrim.classList.remove('in'); s.sh.classList.remove('in');
    var done = function () { if (!SHEET) park(); s.scrim.remove(); s.sh.remove(); };
    if (now) done(); else setTimeout(done, 340);
  }
  // a button of the popup does its own work (its sheet or its app); this popup only gets out of the way
  holder.addEventListener('click', function (e) { if (e.target.closest('a.app')) close(); });
  holder.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('a.app:not([href])')) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && SHEET) close(); });

  /* ── wiring ─────────────────────────────────────────────────────────── */
  // renderHome calls this before it redraws the grid: parked tiles of the earlier drawing (or user) are dropped
  window.approvalsReset = function () {
    close(true);
    holder.innerHTML = '';
    var tile = document.getElementById('apTile');
    if (tile) tile.remove();
    lastWaiting = -1;
  };
  new MutationObserver(sync).observe(grid, { childList: true });
  new MutationObserver(sync).observe(holder, { childList: true, subtree: true, characterData: true });
  sync();
})();
