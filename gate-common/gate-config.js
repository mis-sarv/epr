/* ═══════════════════════════════════════════════════════════════════════════════════
   gate-config.js — which gate is this page for?                                     (2026-12-16)
   gate-common/ holds everything Gate-1 and Gate-2 share ONCE (no duplicates): this file, gate.html (the gate app), login.js / login.css,
   gate-entry-core.js, sso-gate-link.js and the shared libraries. gate-1/index.html and gate-2/index.html are the two links; each only says
   window.GATE_G = '1' | '2' and loads this folder's login. The gate app is gate.html?g=1 | ?g=2.
   Loaded FIRST in every page of the gate links (before offline-sync.js). Defines:
     window.GATE_CFG {n, id, app, name, NAME, page, home, toGate, p, ios}
       page = the file name the ERP knows this gate by (gate_1.html / gate_2.html): the Admin's Upload rules, the Sync button and App Switch
              are keyed by it, so offline-sync.js / upload-guard.js / sync-button.js read it from here
       home = the login page of the link (relative to gate-common/), toGate = the gate app (relative to gate-1/ and gate-2/)
     window.gk(key) = the phone-storage key of THIS gate: the Gate-2 names are written in the code (gate2_masters_v1, iosGateEntries_v1)
       and become gate1_masters_v1 / g1iosGateEntries_v1 for Gate-1, exactly the keys the older Gate-1 page used (nothing on a phone is lost)
   ═══════════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var g = String(window.GATE_G || '');
  if (!g) { try { g = new URLSearchParams(location.search).get('g') || ''; } catch (e) {} }
  if (g !== '1' && g !== '2') {
    document.write('<p style="font:16px sans-serif;padding:24px">Open the Gate-1 link or the Gate-2 link.</p>');
    throw new Error('gate-config: no gate (?g=1 or ?g=2)');
  }
  window.GATE_CFG = {
    n: g, id: 'G' + g, app: 'HOME_GATE' + g, name: 'Gate-' + g, NAME: 'GATE-' + g, page: 'gate_' + g + '.html',
    home: '../gate-' + g + '/index.html', toGate: '../gate-common/gate.html?g=' + g,
    p: 'gate' + g + '_', ios: g === '1' ? 'g1iosGate' : 'iosGate'
  };
  window.gk = function (k) { return g === '1' ? String(k).replace(/^gate2_/, 'gate1_').replace(/^iosGate/, 'g1iosGate') : k; };
  // the visible names of the gate app (ids in gate.html)
  document.addEventListener('DOMContentLoaded', function () {
    var a = document.getElementById('gateNameH1'), b = document.getElementById('gateNameH2');
    if (a) a.textContent = GATE_CFG.NAME;
    if (b) b.textContent = 'SARV INDIA ' + GATE_CFG.NAME;
    if (document.getElementById('gateNameH1')) document.title = 'SARV INDIA ' + GATE_CFG.NAME;
  });
})();
