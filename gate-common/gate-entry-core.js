/* ═══════════════════════════════════════════════════════════════════════════════════
   gate-entry-core.js  (gate-common/, shared by Gate-1 and Gate-2; the gate comes from gate-config.js)                  2026-12-16
   The GATE LINK layer: the link decides the gate, the guard logs in with his own Emp Code + PIN (sql/GATE_LINK_MIGRATION.sql) and the
   launcher is never shown. Used by the login page (login.js) and by the gate app (gate.html).
   The guard's ERP session is stored under the usual 'sarv_sso_token' (so every existing gate script keeps working unchanged) and
   'sarv_gate_link_gate' says which gate's link it was made on. On the gate page this file sends the browser back to the login when the
   session belongs to the other gate, and gives the gate's Log out its job: GateLink2.switchGuard() (the next guard logs in).
   OFFLINE guard login: after an online login the guard's PIN is kept as a salted SHA-256 and his session is parked when he logs out, so he can
   come back without internet for 7 days. Switch it off: OFFLINE_LOGIN = false.
   ═══════════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var C = window.GATE_CFG;
  var URL = 'https://jdlzgjgxxjkjejkhvdij.supabase.co', KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpkbHpnamd4eGpramVqa2h2ZGlqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwODUwMDcsImV4cCI6MjEwNTY2MTAwN30.ow4i6e78i-dGoJJh2-N4FX6EQE7f2FRQDgCMJHpxAWk';
  var GATE = C.id, NAME = C.name;
  var MARK = 'sarv_gate_link_gate', OFF = 'sarv_gate_link_off_v1', SSO = 'sarv_sso_token';
  var OFFLINE_LOGIN = true, OFFLINE_DAYS = 7;
  var SESSION_KEYS = ['sarv_sso_token', 'sarv_sso_user_v1', 'sarv_active_role', 'sarv_active_roles', 'sarv_active_user', MARK];

  function jget(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function jset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  var page = ''; try { page = decodeURIComponent(location.pathname.split('/').pop() || '').toLowerCase(); } catch (e) {}
  var sessKey = GATE === 'G1' ? 'gate1_session_v1' : 'gate2_session_v1';   // the gate page's own offline session copy

  /* DEVICE ID (2026-12-24): the same id offline-sync.js makes (localStorage sarv_device_id, never cleared), sent as
     x-sarv-device so a login here replaces this phone's own session and never logs the guard out of a 2nd device. */
  function devId() {
    var v = ''; try { v = localStorage.getItem('sarv_device_id') || ''; } catch (e) {}
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(v)) {
      try { var a = new Uint8Array(16); crypto.getRandomValues(a); v = 'd' + Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
      catch (e) { v = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12); }
      try { localStorage.setItem('sarv_device_id', v); } catch (e) {}
    }
    return v;
  }
  async function rpc(fn, body) {
    var r = await fetch(URL + '/rest/v1/rpc/' + fn, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: 'Bearer ' + KEY, 'x-sarv-device': devId() },
      body: JSON.stringify(body || {})
    });
    var d = await r.json().catch(function () { return null; });
    return { ok: r.ok, status: r.status, data: d };
  }
  async function sha(text) {
    if (!(window.crypto && crypto.subtle)) return '';
    var b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }
  function clearSession() { SESSION_KEYS.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} }); try { localStorage.removeItem('gate1_session_v1'); localStorage.removeItem('gate2_session_v1'); } catch (e) {} }

  var GL = {
    GATE: GATE, NAME: NAME, MARK: MARK, sessKey: sessKey, OFFLINE_LOGIN: OFFLINE_LOGIN, OFFLINE_DAYS: OFFLINE_DAYS,
    rpc: rpc, sha: sha, jget: jget, jset: jset, clearSession: clearSession,
    // the session in this browser was made on THIS gate's link
    mine: function () { try { return localStorage.getItem(MARK) === GATE && !!localStorage.getItem(SSO); } catch (e) { return false; } },
    // offline guard login: keep a salted hash of the PIN after an online login
    rememberGuard: async function (emp, pin, user) {
      if (!OFFLINE_LOGIN || !emp || !pin) return;
      try {
        var all = jget(OFF, {}), k = GATE + ':' + String(emp).trim().toUpperCase(), e = all[k] || {};
        e.salt = Math.random().toString(36).slice(2) + Date.now().toString(36);
        e.hash = await sha(e.salt + ':' + pin);
        e.name = (user && user.name) || e.name || '';
        if (!e.hash) return;
        all[k] = e; jset(OFF, all);
      } catch (x) {}
    },
    // the guard leaves: park his session for an offline return
    snapshot: function () {
      if (!OFFLINE_LOGIN) return;
      try {
        var u = jget('sarv_active_user', null), tok = localStorage.getItem(SSO);
        if (!u || !u.emp_code || !tok) return;
        var all = jget(OFF, {}), k = GATE + ':' + String(u.emp_code).trim().toUpperCase();
        if (!all[k] || !all[k].hash) return;
        all[k].snap = { token: tok, at: Date.now(), ssoUser: localStorage.getItem('sarv_sso_user_v1'), gateSession: localStorage.getItem(sessKey),
                        role: localStorage.getItem('sarv_active_role'), roles: localStorage.getItem('sarv_active_roles'), user: localStorage.getItem('sarv_active_user') };
        jset(OFF, all);
      } catch (e) {}
    },
    // AUTO LOGOUT (8:00 AM / 8:00 PM, in the gate page): nothing is parked for an offline return and the server session is ended
    autoLogout: function () {
      var tok = ''; try { tok = localStorage.getItem(SSO) || ''; } catch (e) {}
      clearSession();
      var go = function () { location.replace(C.home + '?why=AUTO_LOGOUT'); };
      if (!tok) return go();
      var t = setTimeout(go, 2500);
      rpc('erp_app_logout', { p_token: tok }).then(function () { clearTimeout(t); go(); }, function () { clearTimeout(t); go(); });
    },
    // the gate's Log out: the next guard logs in on the same link
    switchGuard: function () {
      GL.snapshot();
      clearSession();
      location.replace(C.home + '?bye=1');
    }
  };
  window.GateLink2 = GL;   // (GateLink is the between-gates helper gate-link.js)

  // ── the gate page: only a session made on this gate's link ──
  if (page === 'gate.html') {
    if (!GL.mine()) { location.replace(C.home + (localStorage.getItem(SSO) ? '?why=WRONG_GATE' : '')); return; }
  }
})();
