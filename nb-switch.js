/* ════════════════════════════════════════════════════════════════════════════════════════════════
   NB SWITCH   window.SarvNb   (2026-12-17)
   ────────────────────────────────────────────────────────────────────────────────────────────────
   One switch for "hide the Non-Billable (NB) sections everywhere": an Admin / MD sets it from the launcher (the Sarv India logo pressed 5 times
   + the user's own PIN, launcher-gatenb.js → public.gate_nb_cfg_set → app_settings 'gate_nb_hidden' = {hidden, at, by}). The Gates read it with
   gate_nb_cfg_get; every other app reads the same app_settings row straight with the anon key (this file), like report-style.js does.
   It hides: the gates' NB sections, Waste Sale Entry Type NB, Packing / Order Bill Type Non-Bill, the Dispatch Report's Non-Bill data, the ERP's
   Inward (NB) screen, the INWARD NB bills of Print History / Reports and the Admin Panel's Number Series tab. Nothing is deleted.
   API:  SarvNb.hidden()            true while the NB sections are hidden (the last answer, kept in localStorage sarv_nb_hidden_v1 for offline)
         SarvNb.set(value)          take a value read elsewhere (the ERP's own settings load): {hidden: true | false}
         SarvNb.watch(url, key)     read now, again every 5 minutes and when the page comes back to the front
         SarvNb.onChange(fn)        fn(hidden) whenever the state changes (also from another tab, via the storage event)
   Default (nothing read, nothing saved) = NOT hidden, as before.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.SarvNb) return;
  var LSK = 'sarv_nb_hidden_v1', KEY = 'gate_nb_hidden', listeners = [], ST = { hidden: false, at: 0 }, W = { url: '', key: '', t: 0, busy: false };
  try { var c = JSON.parse(localStorage.getItem(LSK) || 'null'); if (c && typeof c === 'object') ST = { hidden: !!c.hidden, at: c.at || 0 }; } catch (e) { }
  function fire() { listeners.slice().forEach(function (f) { try { f(ST.hidden); } catch (e) { console.warn('[SarvNb]', e); } }); }
  function set(v) {
    var h = !!(v && (v.hidden === true || v.hidden === 'true'));
    var changed = h !== ST.hidden;
    ST = { hidden: h, at: Date.now() };
    try { localStorage.setItem(LSK, JSON.stringify(ST)); } catch (e) { }
    if (changed) fire();
    return changed;
  }
  function load(force) {
    if (!W.url || !W.key || W.busy) return Promise.resolve(false);
    if (!force && W.t && Date.now() - W.t < 4 * 60000) return Promise.resolve(false);
    if (navigator.onLine === false) return Promise.resolve(false);
    W.busy = true;
    return fetch(W.url + '/rest/v1/app_settings?key=eq.' + KEY + '&select=value', { headers: { apikey: W.key, Authorization: 'Bearer ' + W.key } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        W.busy = false;
        if (!Array.isArray(d)) return false;
        W.t = Date.now();
        return set(d[0] && d[0].value && typeof d[0].value === 'object' ? d[0].value : {});   // no row = not hidden
      }, function () { W.busy = false; return false; });
  }
  window.SarvNb = {
    hidden: function () { return !!ST.hidden; },
    set: set,
    load: load,
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
    watch: function (url, key) {
      W.url = url; W.key = key; load(true);
      setInterval(function () { if (!document.hidden) load(false); }, 5 * 60000);
      document.addEventListener('visibilitychange', function () { if (!document.hidden) load(false); });
    }
  };
  window.addEventListener('storage', function (e) {
    if (e.key !== LSK || !e.newValue) return;
    try { var c = JSON.parse(e.newValue), h = !!c.hidden; if (h !== ST.hidden) { ST = { hidden: h, at: c.at || 0 }; fire(); } } catch (x) { }
  });
})();
