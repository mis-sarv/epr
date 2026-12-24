/* login of the gate links (gate-1/index.html, gate-2/index.html): ONE file for both gates, the gate comes from gate-config.js. Edit directly. */
(function () {
  'use strict';
  var GL = window.GateLink2, C = window.GATE_CFG, N = C.name, $ = function (s) { return document.querySelector(s); }, app = document.getElementById('app');
  var params = new URLSearchParams(location.search), why = params.get('why') || '', bye = params.get('bye');
  var WHY = {
    WRONG_GATE: 'This link is for ' + N + ' only. Log in again here.',
    AUTO_LOGOUT: 'Logged out automatically (8:00 AM / 8:00 PM). Please log in again.',
    SESSION_EXPIRED: 'Your session has ended. Please log in again.', SESSION_REVOKED: 'Your session was closed: this login is allowed on 2 devices at a time and it was used on a third one. Please log in again.',
    NO_SESSION: 'Please log in.', NO_TOKEN: 'Please log in.', USER_INACTIVE: 'This account is inactive. Contact the Admin.',
    NO_APP_ACCESS: 'This login has no access to ' + N + '. Contact the Admin.', NO_APP_ACCOUNT: 'This login has no account for ' + N + ' yet. Contact the Admin.'
  };
  var ERR = {
    LOGIN_FAILED: 'Wrong Emp Code or PIN.', PIN_INVALID: 'Wrong Emp Code or PIN.', USER_INACTIVE: WHY.USER_INACTIVE,
    NO_GATE_ACCESS: 'You do not have access to ' + N + '. Ask the Admin to switch the ' + N + ' app ON for you.',
    TOO_MANY: 'Too many wrong tries. Please wait and try again.'
  };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function msg(kind, t) { return t ? '<div class="msg ' + kind + '">' + esc(t) + '</div>' : ''; }

  var USERS = [], UKEY = 'sarv_gate_link_users_' + GL.GATE, LKEY = 'sarv_gate_link_locks';
  function nameOf(code) { var c = String(code || '').trim().toUpperCase(); for (var i = 0; i < USERS.length; i++) if (String(USERS[i].emp).toUpperCase() === c) return USERS[i].name; return ''; }
  // WRONG-PIN WAIT: the server counts the wrong tries (tries 1 and 2 free, from the 3rd: 1, 2, 3 ... minutes) and answers waitSec; the phone keeps the
  // end time per Emp Code so the timer survives a reload and shows the same wait as the server
  function lockUntil(emp) { var all = GL.jget(LKEY, {}); return all[GL.GATE + ':' + String(emp || '').trim().toUpperCase()] || 0; }
  function lockSet(emp, sec) { var all = GL.jget(LKEY, {}), k = GL.GATE + ':' + String(emp || '').trim().toUpperCase(); if (sec > 0) all[k] = Date.now() + sec * 1000; else delete all[k]; GL.jset(LKEY, all); }
  function mmss(sec) { sec = Math.max(0, Math.ceil(sec)); return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2); }

  function view(note, kind) {
    app.innerHTML = '<h1>' + N + '</h1><p class="sub"><span class="tag">Security Gate</span> &nbsp;Log in with your own Emp Code and PIN</p>'
      + '<div id="gMsg">' + msg(kind || 'info', note) + '</div>'
      + '<label>Employee Code</label><div class="pick"><input type="text" id="gEmp" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Tap to choose"><button type="button" id="gDrop" aria-label="Choose from the list">&#9662;</button></div>'
      + '<div class="who" id="gWho"></div>'
      + '<label>PIN</label><input type="password" id="gPin" inputmode="numeric" autocomplete="new-password">'
      + '<button class="btn" id="gGo" type="button">Login</button>'
      + '<div class="sheet" id="gSheet"><div class="box"><div class="hd"><b>Choose Employee</b><button type="button" id="gShClose">Close</button></div>'
      + '<input type="text" id="gSearch" autocomplete="off" placeholder="Search name or code"><div class="list" id="gList"></div></div></div>';
    var emp = $('#gEmp'), pin = $('#gPin'), timer = null, busy = false, tick = null, hot = -1, shown = [];
    function show(t, k) { $('#gMsg').innerHTML = msg(k || 'err', t); }
    function who() { var n = nameOf(emp.value); $('#gWho').textContent = n ? n : ''; }
    function enter() { location.replace(C.toGate); }

    // ── the Emp Code dropdown (a popup with a search box over the gate's users) ──
    function paintList() {
      var q = $('#gSearch').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      shown = USERS.filter(function (u) { var h = (u.name + ' ' + u.emp).toLowerCase(); return q.every(function (w) { return h.indexOf(w) >= 0; }); }).slice(0, 200);
      hot = shown.length ? 0 : -1;
      $('#gList').innerHTML = shown.length ? shown.map(function (u, i) { return '<div class="it' + (i === 0 ? ' hot' : '') + '" data-i="' + i + '"><span class="n">' + esc(u.name) + '</span><span class="c">' + esc(u.emp) + '</span></div>'; }).join('')
        : '<div class="empty">' + (USERS.length ? 'No one matches. You can also type a code in the box above.' : 'The list is not available. Type your Emp Code.') + '</div>';
    }
    function openSheet() {
      if (!USERS.length) { emp.readOnly = false; emp.focus(); return; }
      $('#gSearch').value = ''; paintList(); $('#gSheet').classList.add('on'); setTimeout(function () { $('#gSearch').focus(); }, 60);
    }
    function closeSheet() { $('#gSheet').classList.remove('on'); }
    function choose(code) { emp.value = String(code).toUpperCase(); closeSheet(); who(); checkLock(); if (!locked()) pin.focus(); }
    $('#gList').addEventListener('click', function (ev) { var it = ev.target.closest('.it'); if (it && shown[+it.dataset.i]) choose(shown[+it.dataset.i].emp); });
    $('#gSearch').addEventListener('input', paintList);
    $('#gSearch').addEventListener('keydown', function (ev) {
      var its = $('#gList').querySelectorAll('.it');
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); if (!its.length) return; hot = (hot + (ev.key === 'ArrowDown' ? 1 : -1) + its.length) % its.length; its.forEach(function (x, i) { x.classList.toggle('hot', i === hot); }); its[hot].scrollIntoView({ block: 'nearest' }); }
      else if (ev.key === 'Enter') { ev.preventDefault(); if (shown[hot]) choose(shown[hot].emp); else if ($('#gSearch').value.trim()) choose($('#gSearch').value.trim()); }
      else if (ev.key === 'Escape') closeSheet();
    });
    $('#gShClose').onclick = closeSheet;
    $('#gSheet').addEventListener('click', function (ev) { if (ev.target === $('#gSheet')) closeSheet(); });
    emp.addEventListener('click', function () { if (emp.readOnly) openSheet(); });
    emp.addEventListener('focus', function () { if (emp.readOnly) { emp.blur(); openSheet(); } });
    $('#gDrop').onclick = openSheet;
    emp.addEventListener('input', function () { emp.value = emp.value.toUpperCase(); who(); checkLock(); });
    emp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); pin.focus(); } });

    // ── wrong-PIN wait: a timer instead of the PIN box ──
    function locked() { return lockUntil(emp.value) > Date.now(); }
    function checkLock() {
      clearInterval(tick);
      if (!locked()) { pin.disabled = false; $('#gGo').disabled = false; return; }
      pin.disabled = true; pin.value = ''; $('#gGo').disabled = true;
      var step = function () {
        var left = (lockUntil(emp.value) - Date.now()) / 1000;
        if (left <= 0) { clearInterval(tick); lockSet(emp.value, 0); pin.disabled = false; $('#gGo').disabled = false; show('You can try again now.', 'info'); pin.focus(); return; }
        $('#gMsg').innerHTML = '<div class="msg err">Too many wrong PINs for this Emp Code.<br>Try again in <span class="clock">' + mmss(left) + '</span></div>';
      };
      step(); tick = setInterval(step, 1000);
    }

    function done(user, token) {   // stored like the launcher does, so every gate script finds its session as always
      var roles = (user.roles && user.roles.length ? user.roles : [user.primary_role]).filter(Boolean);
      var u = { id: user.id, name: user.name, roles: roles, primary_role: user.primary_role, app_access: user.app_access || {}, emp_code: user.emp_code || null,
                contact_no: user.contact_no || null, cmp_profile_id: user.cmp_profile_id || null, pk_profile_id: user.pk_profile_id || null, allowed_apps: user.allowed_apps || [] };
      try {
        GL.clearSession();   // the previous guard's copies
        localStorage.setItem('sarv_sso_token', token); localStorage.setItem(GL.MARK, GL.GATE);
        localStorage.setItem('sarv_active_role', user.primary_role || roles[0] || ''); localStorage.setItem('sarv_active_roles', JSON.stringify(roles));
        localStorage.setItem('sarv_active_user', JSON.stringify(u));
      } catch (e) {}
      lockSet(emp.value, 0);
      enter();
    }
    async function offline(e, p) {
      if (!GL.OFFLINE_LOGIN) return show('No internet. A guard can log in only when the phone is online.');
      var all = GL.jget('sarv_gate_link_off_v1', {}), g = all[GL.GATE + ':' + e.toUpperCase()];
      if (!g || !g.hash) return show('No internet, and this Emp Code has not logged in on this phone before.');
      if ((await GL.sha(g.salt + ':' + p)) !== g.hash) { pin.value = ''; pin.focus(); return show('Wrong Emp Code or PIN.'); }
      var s = g.snap;
      if (!s || Date.now() - (s.at || 0) > GL.OFFLINE_DAYS * 86400000) return show('No internet, and there is no saved session for this guard (or it is older than ' + GL.OFFLINE_DAYS + ' days). Go online and log in.');
      try {
        GL.clearSession();
        localStorage.setItem('sarv_sso_token', s.token); localStorage.setItem(GL.MARK, GL.GATE);
        [['sarv_sso_user_v1', s.ssoUser], [GL.sessKey, s.gateSession], ['sarv_active_role', s.role], ['sarv_active_roles', s.roles], ['sarv_active_user', s.user]].forEach(function (x) { if (x[1] != null) localStorage.setItem(x[0], x[1]); });
      } catch (x) {}
      enter();
    }
    async function go() {
      if (busy) return; clearTimeout(timer);
      var e = emp.value.trim(), p = pin.value;
      if (!e || p.length < 4 || locked()) return;
      busy = true; $('#gGo').disabled = true; $('#gGo').textContent = 'Checking…';
      try {
        var r;
        try { r = await GL.rpc('gate_link_login', { p_gate: GL.GATE, p_emp_code: e, p_pin: p }); }
        catch (x) { return await offline(e, p); }   // no internet
        var j = r.data || {};
        if (j.success) { await GL.rememberGuard(e, p, j.user); return done(j.user, j.token); }
        if (!r.ok && (r.status === 404 || /PGRST202|Could not find/i.test(JSON.stringify(j)))) { show('The server is not set up for gate links yet: the Admin runs sql/GATE_LINK_MIGRATION.sql.'); return; }
        if ((j.error === 'LOGIN_FAILED' || j.error === 'TOO_MANY') && j.waitSec > 0) {   // from the 3rd wrong try: the timer (1, 2, 3 ... minutes)
          lockSet(e, j.waitSec); pin.value = ''; checkLock(); return;
        }
        if (j.error === 'LOGIN_FAILED') {
          var n = j.fails || 1, l = j.left != null ? j.left : Math.max(0, 3 - n);
          show('Incorrect PIN (wrong try ' + n + '). ' + (l > 0 ? l + (l === 1 ? ' try' : ' tries') + ' left before a wait of 1 minute.' : ''));
        } else show(ERR[j.error] || ('Login failed: ' + (j.error || r.status)));
        pin.value = ''; pin.focus();
      } finally { busy = false; var b = $('#gGo'); if (b) { b.textContent = 'Login'; b.disabled = locked(); } }
    }
    // 4+ digits log in by themselves 0.6 s after the last key (a 6-digit PIN is not tried at 4); Enter at once
    pin.addEventListener('input', function () { clearTimeout(timer); if (pin.value.length >= 4) timer = setTimeout(go, 600); });
    pin.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); go(); } });
    $('#gGo').onclick = go;

    // the gate's users: the last list at once, a fresh one from the server
    USERS = GL.jget(UKEY, []) || [];
    emp.readOnly = USERS.length > 0;
    GL.rpc('gate_link_users', { p_gate: GL.GATE }).then(function (r) {
      var rows = r.ok && r.data && r.data.success && Array.isArray(r.data.rows) ? r.data.rows : null;
      if (rows) { USERS = rows; GL.jset(UKEY, rows); if (!emp.value) emp.readOnly = rows.length > 0; who(); }
    }).catch(function () {});
    setTimeout(function () { if (USERS.length) openSheet(); else emp.focus(); }, 80);
  }

  // start: already logged in on THIS gate's link -> straight into the gate app (it checks the session and comes back here when it is gone)
  if (GL.mine() && !why && !bye) return location.replace(C.toGate);
  GL.clearSession();
  view(WHY[why] || '', why ? 'warn' : 'info');
})();
