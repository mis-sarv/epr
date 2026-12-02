/* Pending counts on the launcher tiles (rem_counts, sql/REMINDERS_BEHALF_MIGRATION.sql): the badge works with no
   notification permission at all. My Requests = Field Boy requests waiting for me (and, for the Store Incharge,
   those of requesters with no login); Issue Supervisor = Issue approvals waiting for me (Store Incharge: all). */
(function () {
  'use strict';
  if (window.top !== window) return;
  var counts = null, timer = null;
  function token() { try { return localStorage.getItem('sarv_sso_token') || ''; } catch (e) { return ''; } }
  function client() { try { return SB; } catch (e) { return null; } }

  function badge(href, n) {
    var list = document.querySelectorAll('a.app[href^="' + href + '"]');
    for (var i = 0; i < list.length; i++) {
      var a = list[i], c = a.querySelector('.cnt.rem');
      if (!n) { if (c) c.remove(); continue; }
      if (!c) { c = document.createElement('span'); c.className = 'cnt rem'; a.insertBefore(c, a.querySelector('.go')); }
      if (c.textContent !== String(n)) c.textContent = String(n);
    }
  }
  function paint() {
    if (!counts) return;
    badge('my-requests.html', (counts.fbMine || 0) + (counts.behalf || 0));
    badge('issuer.html', counts.issueAll || counts.issueMine || 0);
  }
  async function load() {
    var sb = client(), tok = token();
    if (!tok) { counts = null; return; }
    if (!sb || document.hidden) return;
    try {
      var r = await sb.rpc('rem_counts', { p_token: tok });
      if (!r.error && r.data && r.data.success) { counts = r.data; paint(); }
    } catch (e) { }
  }
  var grid = document.getElementById('appGrid');
  if (grid && window.MutationObserver) {
    // the tiles are redrawn by renderHome: put the badges back
    new MutationObserver(function () { clearTimeout(timer); timer = setTimeout(paint, 200); }).observe(grid, { childList: true });
  }
  setTimeout(load, 1500);
  setInterval(load, 60000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
})();
