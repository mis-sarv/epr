/* ════════════════════════════════════════════════════════════════════
   LAUNCHER: Gates › hide / show the NB sections   (launcher.html, with launcher-lock.css)
   ────────────────────────────────────────────────────────────────────
   Hidden trigger for an Admin / MD: press the Sarv India LOGO 5 times (each press within 2.5 s of the last) on the home screen, then confirm with
   your OWN PIN. The switch is kept on the server (app_settings 'gate_nb_hidden', sql/GATE_NB_HIDE_MIGRATION.sql: gate_nb_cfg_get / gate_nb_cfg_set)
   and every Gate-1 / Gate-2 phone reads it, so it hides, for all gate logins:
     1) New Inward Entry > Entry Type = INWARD NB button
     2) the IN-NB- / G1-IN-NB- entries in Inward Status (Out tab, last 2 days)
     3) Reports: INNB (INWARD NB), PKG-NB (DISPATCH PACKING NON-BILL), WSG-NB (OUT FROM WASTE ENTRY NB)
   Nothing is deleted: the entries stay in the register, Verify and the ERP. Default = shown. Any other user pressing the logo sees nothing
   happen except a short note. Plain classic script; uses the launcher's own supabase client (SB) and the sheet styles of launcher-lock.css.
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.self !== window.top) return;

  var K_TOKEN = 'sarv_sso_token', K_LOCK = 'sarv_launcher_locked', TAPS = 5, GAP_MS = 2500;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function tok() { try { return localStorage.getItem(K_TOKEN) || ''; } catch (e) { return ''; } }
  function locked() { try { return !!localStorage.getItem(K_LOCK); } catch (e) { return false; } }
  function loggedIn() { var h = $('homeWrap'); return !!tok() && !!h && h.style.display !== 'none'; }
  function sbc() { try { return SB; } catch (e) { return null; } }
  var toastT;
  function toast(msg) {
    var t = $('ls-toast');
    if (!t) { t = document.createElement('div'); t.id = 'ls-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('in'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('in'); }, 3600);
  }
  var ERR = {
    WRONG_PIN: 'Incorrect PIN', TOO_MANY_ATTEMPTS: 'Too many wrong PINs. Wait 15 minutes and try again.', NOT_ALLOWED: 'Only an Admin or MD can change this',
    NO_SESSION: 'Your session ended. Log in again.', NET: 'No internet. Try again.', NO_MIGRATION: 'The server needs sql/GATE_NB_HIDE_MIGRATION.sql (Admin)'
  };
  async function rpc(fn, args) {
    var sb = sbc(); if (!sb) return { ok: false, error: 'NET' };
    try {
      var r = await sb.rpc(fn, Object.assign({ p_token: tok() }, args || {}));
      if (r.error) { var c = r.error.code || ''; return { ok: false, error: (c === 'PGRST202' || c === '42883') ? 'NO_MIGRATION' : 'RPC', detail: r.error.message || '' }; }
      var d = r.data || {};
      if (d.success === false) return { ok: false, error: d.error || 'UNKNOWN', data: d };
      return { ok: true, data: d };
    } catch (e) { return { ok: false, error: 'NET' }; }
  }

  /* ── sheet ──────────────────────────────────────────────────────────── */
  var SHEET = null;
  function closeSheet(now) {
    var s = SHEET; if (!s) return; SHEET = null;
    s.scrim.classList.remove('in'); s.sh.classList.remove('in');
    setTimeout(function () { s.scrim.remove(); s.sh.remove(); }, now ? 0 : 340);
  }
  function openSheet() {
    closeSheet(true);
    var scrim = document.createElement('div'); scrim.className = 'ls-scrim';
    var sh = document.createElement('div'); sh.className = 'ls-sheet'; sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-modal', 'true');
    sh.innerHTML = '<div class="ls-grab"></div><div class="gn-body"></div>';
    document.body.appendChild(scrim); document.body.appendChild(sh);
    requestAnimationFrame(function () { requestAnimationFrame(function () { scrim.classList.add('in'); sh.classList.add('in'); }); });
    scrim.addEventListener('click', function () { closeSheet(); });
    SHEET = { scrim: scrim, sh: sh, body: sh.querySelector('.gn-body') };
    return SHEET;
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && SHEET) closeSheet(); });

  function paint(hidden, by, at) {
    var b = SHEET.body, go = hidden ? 'Show NB sections' : 'Hide NB sections';
    b.innerHTML = '<div class="ls-title">Gates · NB sections</div>'
      + '<p class="ls-sub" style="text-align:left;margin:4px 2px 8px">Now: <b style="color:' + (hidden ? '#dc2626' : '#16a34a') + '">' + (hidden ? 'HIDDEN' : 'SHOWN') + '</b> on every Gate-1 / Gate-2 phone'
      + (by ? ' <small style="opacity:.7">· set by ' + esc(by) + (at ? ' · ' + esc(new Date(at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })) : '') + '</small>' : '') + '</p>'
      + '<ul style="margin:0 2px 10px;padding-left:18px;font-size:13px;line-height:1.5;text-align:left;opacity:.9">'
      + '<li>New Inward Entry › Entry Type = <b>INWARD NB</b> button</li>'
      + '<li>Inward Status › Out tab: every <b>IN-NB-</b> entry of the last 2 days</li>'
      + '<li>Reports: <b>INNB</b> · <b>PKG-NB</b> (Dispatch Packing Non-Bill) · <b>WSG-NB</b> (Out From Waste Entry NB)</li></ul>'
      + '<div class="lv-pinbox"><input class="gn-pin lv-pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="Your PIN" aria-label="Your PIN" name="gn-nb-pin"></div>'
      + '<div class="gn-err" style="min-height:18px;color:#dc2626;font-size:13px;font-weight:700;text-align:center;margin:6px 0 0"></div>'
      + '<div class="lv-acts" style="margin-top:6px"><button class="ls-btn gn-go' + (hidden ? '' : ' red') + '">' + go + '</button><button class="ls-btn gray gn-close">Close</button></div>';
    var pin = b.querySelector('.gn-pin'), err = b.querySelector('.gn-err'), btn = b.querySelector('.gn-go'), busy = false;
    b.querySelector('.gn-close').addEventListener('click', function () { closeSheet(); });
    async function submit() {
      if (busy) return;
      if (String(pin.value).length < 4) { err.textContent = 'Type your PIN'; pin.focus(); return; }
      busy = true; btn.disabled = true; err.textContent = '';
      var r = await rpc('gate_nb_cfg_set', { p_hidden: !hidden, p_pin: pin.value });
      busy = false; btn.disabled = false;
      if (!r.ok) { err.textContent = ERR[r.error] || ('Not saved (' + (r.detail || r.error) + ')'); pin.value = ''; pin.focus(); return; }
      closeSheet();
      toast(!hidden ? 'NB sections are now HIDDEN in the gates (phones pick it up within a few minutes)' : 'NB sections are SHOWN in the gates again');
    }
    btn.addEventListener('click', submit);
    pin.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    setTimeout(function () { pin.focus(); }, 380);
  }

  async function trigger() {
    if (!loggedIn() || locked()) return;
    var r = await rpc('gate_nb_cfg_get');
    if (!r.ok) { toast(ERR[r.error] || 'Could not read the setting'); return; }
    if (!r.data.canSet) { toast('Only an Admin or MD can change this'); return; }
    openSheet();
    paint(!!r.data.hidden, r.data.updatedBy, r.data.updatedAt);
  }

  /* ── the logo: 5 presses ────────────────────────────────────────────── */
  var n = 0, t0 = 0;
  function onLogo() {
    var now = Date.now();
    n = (now - t0 > GAP_MS) ? 1 : n + 1; t0 = now;
    if (n >= TAPS) { n = 0; trigger(); }
  }
  function wire() {
    var logo = document.querySelector('.logo-card');
    if (!logo || logo.__gnWired) return !!logo;
    logo.__gnWired = true;
    logo.addEventListener('click', onLogo);
    logo.style.webkitTapHighlightColor = 'transparent';
    return true;
  }
  if (!wire()) document.addEventListener('DOMContentLoaded', wire);
})();
