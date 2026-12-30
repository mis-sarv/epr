/* emp-field-rules.js (2026-12-30) = window.EmpRules
   ONE list of which boxes of the New / Update Employee forms are MANDATORY and which are OPTIONAL, set by the Admin and shared by
   HR & Payroll (hr-payroll.html) and Employee Data (employee-data.html / employee-data.js).

   Three states per box:
     O  Optional                                   (may stay empty)
     N  Mandatory on a NEW employee only           (an older record can still be saved without it)
     A  Mandatory on New AND on every Update       (a blank box stops the save, also when an old record is edited)
   Emp. Code and Name are always A (the server needs them).

   Stored in app_settings 'emp_field_rules' = {v:1, rules:{key:'O'|'N'|'A'}, savedAt, savedBy}: only the boxes that differ from the
   built-in default are kept. Read with the open app_settings read (cached on the device for offline), saved by admin_save_setting
   with the Admin's PIN (no SQL file). The forms read it through EmpRules.req(key, isNew); the rule is a screen rule like the
   other HR form rules (the server itself only insists on Emp. Code and Name).
   A new box = one row in FIELDS. */
(function () {
  'use strict';
  var URL_ = 'https://jdlzgjgxxjkjejkhvdij.supabase.co';
  var KEY_ = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpkbHpnamd4eGpramVqa2h2ZGlqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwODUwMDcsImV4cCI6MjEwNTY2MTAwN30.ow4i6e78i-dGoJJh2-N4FX6EQE7f2FRQDgCMJHpxAWk';
  var SETTING = 'emp_field_rules', LS = 'sarv_emp_rules_v1';

  /* [section, key, label, built-in default, locked] */
  var FIELDS = [
    ['Identity', 'emp_code', 'Emp. Code', 'A', 1], ['Identity', 'name', 'Name', 'A', 1],
    ['Identity', 'father_name', 'Father Name', 'O'], ['Identity', 'gender', 'Gender', 'O'], ['Identity', 'religion', 'Religion', 'N'],
    ['Identity', 'dob', 'Date of Birth', 'O'], ['Identity', 'mobile', 'Mobile', 'N'], ['Identity', 'aadhaar', 'Aadhaar', 'N'], ['Identity', 'pan', 'PAN', 'N'],
    ['Identity', 'address', 'Address', 'O'], ['Identity', 'city', 'City', 'O'], ['Identity', 'state', 'State', 'O'],
    ['Photos', 'photo', 'Employee Photo', 'N'], ['Photos', 'aadhaar_front', 'Aadhaar Front photo', 'N'], ['Photos', 'aadhaar_back', 'Aadhaar Back photo', 'N'],
    ['Job', 'doj', 'Date of Joining', 'O'], ['Job', 'doe', 'Date of Exit', 'O'], ['Job', 'department', 'Department', 'O'], ['Job', 'sub_department', 'Sub Department', 'O'],
    ['Job', 'designation', 'Designation', 'O'], ['Job', 'unit', 'Unit', 'O'], ['Job', 'lwf_id', 'LWF ID', 'O'], ['Job', 'shift_from', 'Shift from', 'O'], ['Job', 'shift_to', 'Shift to', 'O'],
    ['Statutory & bank', 'uan', 'UAN', 'O'], ['Statutory & bank', 'esic_no', 'ESIC No.', 'O'], ['Statutory & bank', 'bank_name', 'Bank', 'O'],
    ['Statutory & bank', 'bank_ac', 'Bank A/c No.', 'O'], ['Statutory & bank', 'ifsc', 'IFSC', 'O'], ['Statutory & bank', 'remarks', 'Remarks', 'O'],
    ['Referral & nominee', 'nominee', 'At least one Referral / Nominee member', 'N']
  ];
  var BY = {}; FIELDS.forEach(function (f) { BY[f[1]] = f; });
  var NAMES = { O: 'Optional', N: 'Mandatory · New only', A: 'Mandatory · New + Update' };
  var saved = {}, meta = null;

  function ok(s) { return s === 'O' || s === 'N' || s === 'A'; }
  function setRules(v) {
    saved = {}; meta = null;
    if (v && typeof v === 'object' && v.rules && typeof v.rules === 'object') {
      Object.keys(v.rules).forEach(function (k) { if (BY[k] && !BY[k][4] && ok(v.rules[k])) saved[k] = v.rules[k]; });
      meta = { at: v.savedAt || '', by: v.savedBy || '' };
    }
  }
  function token() { try { return (window.SARV_GATE && window.SARV_GATE.token) || localStorage.getItem('sarv_sso_token') || ''; } catch (e) { return ''; } }
  function hdr(extra) {
    var h = { apikey: KEY_, Authorization: 'Bearer ' + KEY_, 'Content-Type': 'application/json' }, t = token(); if (t) h['x-sarv-token'] = t;
    Object.keys(extra || {}).forEach(function (k) { h[k] = extra[k]; }); return h;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ── reading ── */
  function known(k) { return !!BY[k]; }
  function state(k) { var f = BY[k]; if (!f) return 'O'; if (f[4]) return f[3]; return saved[k] || f[3]; }
  function req(k, isNew) { var s = state(k); return s === 'A' || (s === 'N' && !!isNew); }
  function label(k) { return BY[k] ? BY[k][2] : k; }
  function isAdmin() { try { return !!(window.SARV_GATE && SARV_GATE.hasRole && SARV_GATE.hasRole('ADMIN_PIN')); } catch (e) { return false; } }

  var loadedOnce = null;
  function load(force) {
    if (loadedOnce && !force) return loadedOnce;
    try { var c = localStorage.getItem(LS); if (c) setRules(JSON.parse(c)); } catch (e) { }
    loadedOnce = (async function () {
      var ctl = (typeof AbortController === 'function') ? new AbortController() : null, tm = ctl ? setTimeout(function () { ctl.abort(); }, 5000) : 0;
      try {
        var r = await fetch(URL_ + '/rest/v1/app_settings?key=eq.' + SETTING + '&select=value', { headers: hdr(), signal: ctl ? ctl.signal : undefined });
        if (r.ok) { var d = await r.json(); var v = d && d[0] ? d[0].value : null; setRules(v); try { localStorage.setItem(LS, JSON.stringify(v || {})); } catch (e) { } }
      } catch (e) { /* offline: the last copy on this device stays */ }
      finally { if (tm) clearTimeout(tm); }
      return true;
    })();
    return loadedOnce;
  }

  /* ── the Admin's editor ── */
  var css = '#erOv{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;font:15px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#111}'
    + '#erBox{background:#f2f2f7;width:min(720px,100%);max-height:94vh;display:flex;flex-direction:column;border-radius:22px 22px 0 0;box-shadow:0 -10px 40px rgba(0,0,0,.3)}'
    + '@media(min-width:760px){#erOv{align-items:center}#erBox{border-radius:22px}}'
    + '#erBox h2{font-size:20px;font-weight:800;padding:16px 18px 2px}#erBox .er-sub{padding:0 18px 8px;color:#555;font-size:13px}'
    + '#erBody{overflow:auto;padding:4px 14px 8px;flex:1 1 auto;-webkit-overflow-scrolling:touch}'
    + '.er-sec{margin:14px 4px 6px;font-size:12px;font-weight:800;color:#666;text-transform:uppercase;letter-spacing:.06em}'
    + '.er-row{background:#fff;border-radius:12px;padding:9px 12px;margin-bottom:6px;display:flex;flex-wrap:wrap;align-items:center;gap:8px;justify-content:space-between}'
    + '.er-row.ch{box-shadow:inset 0 0 0 2px #ff9500}.er-row b{font-weight:700}.er-row .lk{font-size:12.5px;color:#666}'
    + '.er-seg{display:inline-flex;border-radius:10px;overflow:hidden;box-shadow:inset 0 0 0 1px rgba(60,60,67,.25)}'
    + '.er-seg button{border:0;background:#fff;padding:8px 11px;font:inherit;font-size:13px;font-weight:700;color:#444;cursor:pointer;min-height:38px;border-left:1px solid rgba(60,60,67,.18)}'
    + '.er-seg button:first-child{border-left:0}.er-seg button[aria-pressed="true"].o{background:#8e8e93;color:#fff}.er-seg button[aria-pressed="true"].n{background:#ff9500;color:#fff}.er-seg button[aria-pressed="true"].a{background:#ff3b30;color:#fff}'
    + '#erFoot{padding:10px 14px calc(10px + env(safe-area-inset-bottom,0px));border-top:.5px solid rgba(60,60,67,.2);display:flex;gap:8px;flex-wrap:wrap;align-items:center;background:#f2f2f7}'
    + '#erFoot button{border:0;border-radius:12px;padding:0 16px;min-height:44px;font:inherit;font-weight:800;cursor:pointer}#erFoot .pri{background:#007aff;color:#fff;flex:1}#erFoot .soft{background:rgba(120,120,128,.16);color:#007aff}'
    + '#erPin{flex:1;min-width:140px;min-height:44px;border-radius:12px;border:2px solid transparent;background:#fff;padding:0 12px;font:inherit;outline:none}#erPin:focus{border-color:#007aff}'
    + '#erMsg{padding:0 18px 6px;color:#c00;font-weight:700;font-size:13px;min-height:0}';
  function addCss() { if (document.getElementById('erCss')) return; var s = document.createElement('style'); s.id = 'erCss'; s.textContent = css; document.head.appendChild(s); }

  function openAdmin(done) {
    if (!isAdmin()) { alert('Only the Admin can change which boxes are mandatory.'); return; }
    addCss(); var old = document.getElementById('erOv'); if (old) old.remove();
    var draft = {}; FIELDS.forEach(function (f) { draft[f[1]] = state(f[1]); });
    var ov = document.createElement('div'); ov.id = 'erOv'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = '<div id="erBox"><h2>Employee form · Mandatory / Optional</h2>'
      + '<div class="er-sub"><b>Optional</b>: may stay empty. <b>Mandatory · New only</b>: needed when a new employee is added; an older record can still be saved without it. <b>Mandatory · New + Update</b>: needed on every save, also when an employee is updated. Applies to HR &amp; Payroll and Employee Data (and to the import, for new employees).</div>'
      + '<div id="erMsg"></div><div id="erBody"></div>'
      + '<div id="erFoot"><button type="button" class="soft" id="erX">Cancel</button><button type="button" class="soft" id="erRs">Built-in defaults</button><input id="erPin" type="password" data-pin autocomplete="new-password" inputmode="numeric" placeholder="Admin PIN"><button type="button" class="pri" id="erSv">Save</button></div></div>';
    document.body.appendChild(ov);
    function paint() {
      var h = '', cur = '';
      FIELDS.forEach(function (f) {
        if (f[0] !== cur) { cur = f[0]; h += '<div class="er-sec">' + esc(cur) + '</div>'; }
        var k = f[1], s = draft[k], ch = s !== f[3];
        h += '<div class="er-row' + (ch ? ' ch' : '') + '"><div><b>' + esc(f[2]) + '</b>' + (f[4] ? '<div class="lk">Always mandatory</div>' : '') + '</div>'
          + (f[4] ? '' : '<div class="er-seg" role="group" aria-label="' + esc(f[2]) + '">'
            + ['O', 'N', 'A'].map(function (x) { return '<button type="button" class="' + x.toLowerCase() + '" data-k="' + k + '" data-s="' + x + '" aria-pressed="' + (s === x) + '">' + (x === 'O' ? 'Optional' : x === 'N' ? 'New only' : 'New + Update') + '</button>'; }).join('') + '</div>')
          + '</div>';
      });
      document.getElementById('erBody').innerHTML = h;
    }
    paint();
    function close(r) { ov.remove(); document.removeEventListener('keydown', onKey, true); if (done) done(r); }
    function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); close(false); } }
    document.addEventListener('keydown', onKey, true);
    ov.addEventListener('click', function (e) {
      if (e.target === ov) return close(false);
      var b = e.target.closest && e.target.closest('[data-k]'); if (b) { draft[b.dataset.k] = b.dataset.s; paint(); }
    });
    document.getElementById('erX').onclick = function () { close(false); };
    document.getElementById('erRs').onclick = function () { FIELDS.forEach(function (f) { draft[f[1]] = f[3]; }); paint(); };
    var sv = document.getElementById('erSv');
    sv.onclick = async function () {
      var msg = document.getElementById('erMsg'), pin = document.getElementById('erPin').value.trim(); msg.textContent = '';
      if (!pin) { msg.textContent = 'Type your Admin PIN to save.'; return; }
      var rules = {}; FIELDS.forEach(function (f) { if (!f[4] && draft[f[1]] !== f[3]) rules[f[1]] = draft[f[1]]; });
      var val = { v: 1, rules: rules, savedAt: new Date().toISOString(), savedBy: (function () { try { return (SARV_GATE.user && (SARV_GATE.user.name || SARV_GATE.user.user_name)) || ''; } catch (e) { return ''; } })() };
      sv.disabled = true; sv.textContent = 'Saving…';
      try {
        var r = await fetch(URL_ + '/rest/v1/rpc/admin_save_setting', { method: 'POST', headers: hdr(), body: JSON.stringify({ p_key: SETTING, p_value: val, p_admin_pin: pin }) });
        var d = await r.json().catch(function () { return null; });
        if (!r.ok) throw new Error((d && (d.message || d.hint)) || ('HTTP ' + r.status));
        if (!d) { msg.textContent = 'Wrong Admin PIN. Nothing was saved.'; sv.disabled = false; sv.textContent = 'Save'; return; }
        setRules(val); try { localStorage.setItem(LS, JSON.stringify(val)); } catch (e) { }
        close(true);
      } catch (e) {
        msg.textContent = /admin_save_setting|does not exist/i.test(e.message || '') ? 'The server needs ADMIN_PANEL_MIGRATION.sql first.' : (e.message || 'Could not save.');
        sv.disabled = false; sv.textContent = 'Save';
      }
    };
  }

  window.EmpRules = { FIELDS: FIELDS, NAMES: NAMES, load: load, known: known, state: state, req: req, label: label, isAdmin: isAdmin, openAdmin: openAdmin };
})();
