/* ════════════════════════════════════════════════════════════════════
   SYSTEM HEALTH PILL (2026-11-27) — loaded by index.html (ERP) and launcher.html
   ────────────────────────────────────────────────────────────────────
   For an ADMIN login only: a small pill at the bottom left that keeps showing the database server's state
   (Memory %, Connections, and anything over its limit) so a coming freeze is seen before the apps stop.
   It reads public.sys_health(p_token, false) (sql/SYSTEM_HEALTH_MIGRATION.sql: the server decides who is an
   Admin; any other login gets NOT_ADMIN once, and the pill is never asked for again in that tab's session).
   Green = within the limits, amber = near one (80 %), red = over one. A tap opens the figures with
   "Open System Health" (ERP › Admin Panel › System Health, store-core.js sarvOpenSystemHealth) and a link to
   the Supabase Reports. Read every 60 s while the page is on screen; nothing inside an iframe.
   DRAG (2026-12-04): the pill can be dragged (mouse or finger) anywhere on the screen, so it never covers a
   button; a press that moved less than 5 px is still a tap. The place is kept per device in localStorage
   sarv_hl_pos_v1 as a fraction of the free room (so it stays on screen after a resize / turn of the phone);
   double-click / double-tap puts it back bottom left. The details panel opens beside it, above or below.
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.__sarvHlPill || window.top !== window) return;
  window.__sarvHlPill = true;
  var URL_ = 'https://jdlzgjgxxjkjejkhvdij.supabase.co';
  var ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpkbHpnamd4eGpramVqa2h2ZGlqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwODUwMDcsImV4cCI6MjEwNTY2MTAwN30.ow4i6e78i-dGoJJh2-N4FX6EQE7f2FRQDgCMJHpxAWk';
  var EVERY = 60000, K_NO = 'sarv_hl_notadmin', K_POS = 'sarv_hl_pos_v1', moved = false, el = null, pop = null, last = null, timer = null;
  var tok = function () { try { return localStorage.getItem('sarv_sso_token') || ''; } catch (e) { return ''; } };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function notAdmin(t) { try { return sessionStorage.getItem(K_NO) === t; } catch (e) { return false; } }

  function css() {
    if (document.getElementById('hlPillCss')) return;
    var s = document.createElement('style'); s.id = 'hlPillCss';
    s.textContent = '#hlPill{position:fixed;left:12px;bottom:12px;z-index:9000;display:flex;align-items:center;gap:6px;padding:6px 11px;border-radius:999px;'
      + 'font:700 11.5px/1.2 system-ui,-apple-system,Segoe UI,sans-serif;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;border:1px solid #bbf7d0;background:#f0fdf4;color:#166534;box-shadow:0 2px 8px rgba(15,23,42,.12);max-width:calc(100vw - 24px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}'
      + '#hlPill.warn{border-color:#fcd34d;background:#fffbeb;color:#92400e;}#hlPill.bad{border-color:#fca5a5;background:#fef2f2;color:#991b1b;}'
      + '#hlPill.drag{cursor:grabbing;box-shadow:0 10px 26px rgba(15,23,42,.28);opacity:.92;}#hlPill i{width:8px;height:8px;border-radius:50%;background:currentColor;flex:0 0 8px;}'
      + '#hlPop{position:fixed;left:12px;bottom:48px;z-index:9001;width:min(330px,calc(100vw - 24px));background:#fff;border:1px solid #e2e8f0;border-radius:12px;'
      + 'box-shadow:0 12px 32px rgba(15,23,42,.22);padding:12px;font:13px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;color:#0f172a;}'
      + '#hlPop h4{margin:0 0 8px;font-size:13.5px;}#hlPop .r{display:flex;justify-content:space-between;padding:3px 0;border-bottom:1px solid #f1f5f9;font-size:12.5px;}'
      + '#hlPop .r b.bad{color:#b91c1c;}#hlPop .r b.warn{color:#b45309;}#hlPop .f{margin:6px 0;padding:6px 8px;border-radius:8px;background:#fef2f2;color:#991b1b;font-weight:700;font-size:12px;}'
      + '#hlPop .a{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;}#hlPop .a a,#hlPop .a button{flex:1;text-align:center;padding:7px 8px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;font-weight:700;font-size:12px;cursor:pointer;text-decoration:none;}'
      + '#hlPop .a .p{background:#1e3a8a;border-color:#1e3a8a;color:#fff;}'
      + '@media print{#hlPill,#hlPop{display:none!important;}}';
    document.head.appendChild(s);
  }
  // state of one figure against its limit: '' / warn (80 % of it) / bad
  function st(v, lim) { if (v == null || !lim) return ''; return v >= lim ? 'bad' : v >= lim * 0.8 ? 'warn' : ''; }
  function paint(d) {
    var f = d.fig || {}, L = d.limits || {}, flags = d.flags || [];
    var level = flags.length ? 'bad' : [st(f.memPct, L.mem), st(f.cpuPct, L.cpu), st(f.diskPct, L.disk), st(f.connPct, L.conns), st(f.swapPct, L.swap)]
      .indexOf('warn') >= 0 ? 'warn' : '';
    if (!el) {
      el = document.createElement('div'); el.id = 'hlPill'; el.setAttribute('role', 'button'); el.tabIndex = 0;
      el.addEventListener('click', function () { if (moved) { moved = false; return; } toggle(); });
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
      el.addEventListener('dblclick', function () { savePos(null); place(); close(); });
      dragInit(el);
      document.body.appendChild(el);
    }
    el.className = level;
    var txt = flags.length ? flags[0].txt + (flags.length > 1 ? ' +' + (flags.length - 1) : '')
      : 'System OK · Mem ' + (f.memPct != null ? Math.round(f.memPct) + '%' : '—') + ' · Conn ' + (f.conns || 0) + '/' + (f.maxConn || '—');
    el.innerHTML = '<i></i><span>' + esc(txt) + '</span>';
    el.title = 'Database server status (Admin only). Tap for details · drag to move · double-click = back to its corner.';
    place();
    if (pop) fillPop();
  }

  /* ── DRAG: move the pill aside ───────────────────────────────────────── */
  function getPos() { try { var p = JSON.parse(localStorage.getItem(K_POS) || 'null'); return p && isFinite(p.x) && isFinite(p.y) ? p : null; } catch (e) { return null; } }
  function savePos(p) { try { if (p) localStorage.setItem(K_POS, JSON.stringify(p)); else localStorage.removeItem(K_POS); } catch (e) { } }
  function room() { return { w: Math.max(0, window.innerWidth - el.offsetWidth - 16), h: Math.max(0, window.innerHeight - el.offsetHeight - 16) }; }
  // the saved place (fractions of the free room), else the old corner (bottom left)
  function place() {
    if (!el) return;
    var p = getPos();
    if (!p) { el.style.left = '12px'; el.style.top = ''; el.style.bottom = '12px'; return; }
    var r = room();
    el.style.left = Math.round(8 + p.x * r.w) + 'px'; el.style.top = Math.round(8 + p.y * r.h) + 'px'; el.style.bottom = 'auto';
  }
  function dragInit(pill) {
    var d = null;
    pill.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      var b = pill.getBoundingClientRect();
      d = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: b.left, oy: b.top, on: false };
    });
    pill.addEventListener('pointermove', function (e) {
      if (!d || e.pointerId !== d.id) return;
      var dx = e.clientX - d.sx, dy = e.clientY - d.sy;
      if (!d.on) {
        if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;    // still a tap
        d.on = true; pill.classList.add('drag'); close();
        try { pill.setPointerCapture(e.pointerId); } catch (x) { }
      }
      e.preventDefault();
      var maxX = window.innerWidth - pill.offsetWidth - 8, maxY = window.innerHeight - pill.offsetHeight - 8;
      pill.style.left = Math.round(Math.min(Math.max(8, d.ox + dx), Math.max(8, maxX))) + 'px';
      pill.style.top = Math.round(Math.min(Math.max(8, d.oy + dy), Math.max(8, maxY))) + 'px';
      pill.style.bottom = 'auto';
    });
    var end = function (e) {
      if (!d || (e && e.pointerId !== d.id)) return;
      var was = d.on; d = null;
      if (!was) return;
      moved = true; setTimeout(function () { moved = false; }, 400);   // the click that follows a drag does not open the panel
      pill.classList.remove('drag');
      var r = room(), b = pill.getBoundingClientRect();
      savePos({ x: r.w ? Math.min(1, Math.max(0, (b.left - 8) / r.w)) : 0, y: r.h ? Math.min(1, Math.max(0, (b.top - 8) / r.h)) : 1 });
    };
    pill.addEventListener('pointerup', end); pill.addEventListener('pointercancel', end);
    window.addEventListener('resize', place);
  }
  // the details panel beside the pill: above it when the pill is in the lower half, else below; kept on screen
  function placePop() {
    if (!pop || !el) return;
    var b = el.getBoundingClientRect(), pw = pop.offsetWidth || 330, ph = pop.offsetHeight || 260;
    var x = Math.min(Math.max(8, b.left), Math.max(8, window.innerWidth - pw - 8));
    var y = b.top > window.innerHeight / 2 ? b.top - ph - 8 : b.bottom + 8;
    y = Math.min(Math.max(8, y), Math.max(8, window.innerHeight - ph - 8));
    pop.style.left = Math.round(x) + 'px'; pop.style.top = Math.round(y) + 'px'; pop.style.bottom = 'auto';
  }
  function row(l, v, s) { return '<div class="r"><span>' + esc(l) + '</span><b class="' + (s || '') + '">' + esc(v) + '</b></div>'; }
  function fillPop() {
    var d = last || {}, f = d.fig || {}, L = d.limits || {}, p = function (v) { return v == null ? '—' : (Math.round(v * 10) / 10) + '%'; };
    pop.innerHTML = '<h4>Database server</h4>'
      + (d.flags || []).map(function (x) { return '<div class="f">' + esc(x.txt) + '</div>'; }).join('')
      + row('Memory', p(f.memPct), st(f.memPct, L.mem)) + row('CPU', p(f.cpuPct), st(f.cpuPct, L.cpu))
      + row('Disk full', p(f.diskPct), st(f.diskPct, L.disk)) + row('Disk busy', p(f.ioPct), st(f.ioPct, L.io))
      + row('Connections', (f.conns || 0) + ' / ' + (f.maxConn || '—'), st(f.connPct, L.conns))
      + row('Longest query', (f.longestSec || 0) + ' s', st(f.longestSec, L.longSec))
      + row('Figures of', f.at ? new Date(f.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—')
      + '<div class="a">' + (window.sarvOpenSystemHealth ? '<button type="button" class="p" data-hl="open">Open System Health</button>' : '')
      + '<a href="https://supabase.com/dashboard/project/jdlzgjgxxjkjejkhvdij/reports/database" target="_blank" rel="noopener">Supabase Reports ↗</a></div>';
    var b = pop.querySelector('[data-hl="open"]');
    if (b) b.addEventListener('click', function () { close(); window.sarvOpenSystemHealth(); });
    placePop();
  }
  function toggle() { if (pop) return close(); pop = document.createElement('div'); pop.id = 'hlPop'; document.body.appendChild(pop); fillPop(); setTimeout(function () { document.addEventListener('click', outside, true); }, 0); }
  function close() { if (pop) { pop.remove(); pop = null; } document.removeEventListener('click', outside, true); }
  function outside(e) { if (pop && !pop.contains(e.target) && e.target !== el && !(el && el.contains(e.target))) close(); }
  function stop(t) { clearInterval(timer); timer = null; if (el) { el.remove(); el = null; } close(); try { if (t) sessionStorage.setItem(K_NO, t); } catch (e) {} }

  function read() {
    var t = tok();
    if (!t || notAdmin(t)) return stop();
    if (document.visibilityState !== 'visible' || navigator.onLine === false) return;
    fetch(URL_ + '/rest/v1/rpc/sys_health', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: ANON, Authorization: 'Bearer ' + ANON },
      body: JSON.stringify({ p_token: t, p_full: false })
    }).then(function (r) { return r.ok ? r.json() : (r.status === 404 ? { success: false, error: 'NO_MIGRATION' } : null); })
      .then(function (d) {
        if (!d) return;   // a passing network / server error: keep the last state, try again next minute
        if (d.success === false) {
          // not an Admin (or no server function yet): this tab never asks again; a session error: stop quietly
          if (d.error === 'NOT_ADMIN' || d.error === 'NO_MIGRATION') stop(t); else stop();
          return;
        }
        last = d; css(); paint(d);
      }).catch(function () { /* offline / server down: the pill keeps its last colour */ if (el) el.title = 'Could not reach the server just now'; });
  }
  function start() {
    setTimeout(read, 4000);
    timer = setInterval(read, EVERY);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') read(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
