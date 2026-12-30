/* series-cfg.js  =  window.SarvSeries                                                            (2026-12-10)
   NUMBER SERIES MASTER: the one place that knows how a document number is built.  Set by the Admin in
   ERP > Admin Panel > Number Series (series-admin.js), kept in app_settings 'number_series' (no table of its own):

       { v:1, series:{ KEY:{ tpl, pad, start, fy } }, rules:[ {base, pad, start} ], savedAt, savedBy }

   A number = PREFIX + digits.  PREFIX comes from a template `tpl` such as  SIHF-II/{FY}/  or  PR/{FY2}/  :
       {FY} 2026-27   {FY2} 26-27   {YYYY} 2026 (year the FY starts)   {YY} 26   {CY} 2026 (the CALENDAR year)      everything else is plain text.
   digits  = `pad` (zero filled, never cut: 1048 stays 1048 with pad 3); first number of a prefix = `start`.
   `fy` = '' follows the date (April to March); text like 2027-28 pins the year until the Admin changes it.
   A new FY (or a new text in the template) is a NEW prefix, so its numbers start again at `start`: that is the reset.
   `rules` is what the SERVER reads (public.series_rule_ in sql/NUMBER_SERIES_MIGRATION.sql): base = the template text
   before its first token, so the server knows the digits / start of any prefix the page sends.
   Without a saved setting every series is exactly what it was before this file existed (DEFS below = the old text).
   Classic script, no dependencies: loaded by index.html (before store-core.js), mobile.html and series-admin.js. */
(function (g) {
  'use strict';
  // key, where it is used, default template (= the text that was hard-coded), `store` = the store this series belongs to
  var DEFS = [
    { key: 'IN1',  grp: 'Store 1',  label: 'Inward (Store 1)',        tpl: 'SIHF-I/{FY}/',          kind: 'INWARD',  store: 'STORE 1', where: 'ERP Material Inward, Store Inward No.' },
    { key: 'NB1',  grp: 'Store 1',  label: 'Inward NB (Store 1)',     tpl: 'NB/1/{FY}/',            kind: 'NB',      store: 'STORE 1', where: 'ERP Inward NB' },
    { key: 'OUT1', grp: 'Store 1',  label: 'Outward (Store 1)',       tpl: 'SIHF-I/OUT/{FY}/',      kind: 'OUTWARD', store: 'STORE 1', where: 'ERP Outward / Repair / Transfer' },
    { key: 'ISS1', grp: 'Store 1',  label: 'Issue (Store 1)',         tpl: 'SIHF-I/ISSUE/{FY}/',    kind: 'ISSUE',   store: 'STORE 1', where: 'ERP Issue, Issue Supervisor approval, By-Pass (sql/NUMBER_SERIES_ISSUE_SUPERVISOR_MIGRATION.sql)' },
    { key: 'TGOUT1', grp: 'Store 1', label: 'Inter-Transfer Out (Store 1)', tpl: 'SIHF-I/TG/OUT/{FY}/',  kind: 'TGOUT', store: 'STORE 1', where: 'ERP Store Inter-Transfer: the Transfer sent from Store 1 (its Store Gate Pass No. at the gates)' },
    { key: 'TGIN1',  grp: 'Store 1', label: 'Inter-Transfer In (Store 1)',  tpl: 'SIHF-I/TG/IN/{FY}/',   kind: 'TGIN',  store: 'STORE 1', where: 'ERP Store Inter-Transfer: the Transfer received into Store 1' },
    { key: 'IN2',  grp: 'Store 2',  label: 'Inward (Store 2)',        tpl: 'SIHF-II/{FY}/',         kind: 'INWARD',  store: 'STORE 2', where: 'ERP Material Inward, Store Inward No.' },
    { key: 'NB2',  grp: 'Store 2',  label: 'Inward NB (Store 2)',     tpl: 'NB/2/{FY}/',            kind: 'NB',      store: 'STORE 2', where: 'ERP Inward NB' },
    { key: 'OUT2', grp: 'Store 2',  label: 'Outward (Store 2)',       tpl: 'SIHF-II/OUT/{FY}/',     kind: 'OUTWARD', store: 'STORE 2', where: 'ERP Outward / Repair / Transfer' },
    { key: 'ISS2', grp: 'Store 2',  label: 'Issue (Store 2)',         tpl: 'SIHF-II/ISSUE/{FY}/',   kind: 'ISSUE',   store: 'STORE 2', where: 'ERP Issue, Issue Supervisor approval, By-Pass (sql/NUMBER_SERIES_ISSUE_SUPERVISOR_MIGRATION.sql)' },
    { key: 'TGOUT2', grp: 'Store 2', label: 'Inter-Transfer Out (Store 2)', tpl: 'SIHF-II/TG/OUT/{FY}/', kind: 'TGOUT', store: 'STORE 2', where: 'ERP Store Inter-Transfer: the Transfer sent from Store 2 (its Store Gate Pass No. at the gates)' },
    { key: 'TGIN2',  grp: 'Store 2', label: 'Inter-Transfer In (Store 2)',  tpl: 'SIHF-II/TG/IN/{FY}/',  kind: 'TGIN',  store: 'STORE 2', where: 'ERP Store Inter-Transfer: the Transfer received into Store 2' },
    { key: 'REQ',  grp: 'Purchase', label: 'Purchase Requirement (PR)', tpl: 'PR/{FY2}/',           kind: 'REQ',     store: null,      where: 'ERP PR, mobile PR, My Requests PR, Store Requests PR' },
    { key: 'PO',   grp: 'Purchase', label: 'Purchase Order (PO)',     tpl: 'PO/U-2/',               kind: 'PO',      store: null,      where: 'ERP PO Generation, mobile auto PO' },
    // ── Phase 2: numbered inside the database (server = true). pad = the digits they always had; needFy = the counter is per financial year,
    //    so the format MUST carry a year token (it is what starts a new year at the first number); noFy = a running sequence with no year
    //    reset; slash = the code adds the figure after a "/" it expects at the end of the format.
    { key: 'GATE_IN',     grp: 'Gate-2', label: 'Inward No. (Gate-2)',          tpl: 'IN-',        pad: 4, server: true, where: 'Gate-2 Inward / Sample Inward' },
    { key: 'GATE_INNB',   grp: 'Gate-2', label: 'Inward NB No. (Gate-2)',       tpl: 'IN-NB-',     pad: 4, server: true, where: 'Gate-2 Inward NB' },
    { key: 'GATE_OUT',    grp: 'Gate-2', label: 'Outward No. (Gate-2)',         tpl: 'OUT-',       pad: 4, server: true, where: 'Gate-2 Out From Store / Dispatch, Sample return' },
    { key: 'GATE_PKG',    grp: 'Gate-2', label: 'Packing Slip No. (Gate-2)',    tpl: 'PKG-',       pad: 4, server: true, where: 'Gate-2 Dispatch Packing Slip' },
    { key: 'GATE_PKGNB',  grp: 'Gate-2', label: 'Packing Slip No. · Non-Bill (Gate-2)', tpl: 'PKG-NB-', pad: 4, server: true, where: 'Gate-2 Dispatch Packing Slip of Non-Bill (NB) slips only; a Mixed one also takes one' },
    { key: 'GATE_WSG',    grp: 'Gate-2', label: 'Waste Out Slip No. (Gate-2)',  tpl: 'WSG-',       pad: 4, server: true, where: 'Gate-2 Outward › Out From Waste Entry (the Pass ID of the entry)' },
    { key: 'GATE_TRN',    grp: 'Gate-2', label: 'Transfer No. (Gate-2)',        tpl: 'TRN-',       pad: 4, server: true, where: 'Gate-2 Transfer › Send to Unit-1 (the Pass ID of the TRANSFER OUT entry)' },
    { key: 'GATE_RCV',    grp: 'Gate-2', label: 'Receive No. (Gate-2)',         tpl: 'RCV-',       pad: 4, server: true, where: 'Gate-2 Transfer › Arriving › Receive (the Pass ID of the TRANSFER IN entry)' },
    { key: 'GATE_DK',     grp: 'Gate-2', label: 'Dharam Kanta Slip No. (Gate-2)', tpl: 'DK-',      pad: 4, server: true, where: 'Gate-2 Dharam Kanta slip' },
    { key: 'GATE_VIS',    grp: 'Gate-2', label: 'Visitor Sequence No. (Gate-2)', tpl: 'VSN-',      pad: 4, server: true, where: 'Gate-2 New Visitor Pass' },
    { key: 'GATE_G1IN',   grp: 'Gate-1', label: 'Inward No. (Gate-1)',          tpl: 'G1-IN-',     pad: 4, server: true, where: 'Gate-1 Inward / Sample Inward' },
    { key: 'GATE_G1INNB', grp: 'Gate-1', label: 'Inward NB No. (Gate-1)',       tpl: 'G1-IN-NB-',  pad: 4, server: true, where: 'Gate-1 Inward NB' },
    { key: 'GATE_G1OUT',  grp: 'Gate-1', label: 'Outward No. (Gate-1)',         tpl: 'G1-OUT-',    pad: 4, server: true, where: 'Gate-1 Out From Store / Dispatch, Sample return' },
    { key: 'GATE_G1PKG',  grp: 'Gate-1', label: 'Packing Slip No. (Gate-1)',    tpl: 'G1-PKG-',    pad: 4, server: true, where: 'Gate-1 Dispatch Packing Slip' },
    { key: 'GATE_G1PKGNB', grp: 'Gate-1', label: 'Packing Slip No. · Non-Bill (Gate-1)', tpl: 'G1-PKG-NB-', pad: 4, server: true, where: 'Gate-1 Dispatch Packing Slip of Non-Bill (NB) slips only; a Mixed one also takes one' },
    { key: 'GATE_G1WSG',  grp: 'Gate-1', label: 'Waste Out Slip No. (Gate-1)',  tpl: 'G1-WSG-',    pad: 4, server: true, where: 'Gate-1 Outward › Out From Waste Entry (the Pass ID of the entry)' },
    { key: 'GATE_TKN',    grp: 'Gate-2', label: 'Sample Token No. (Gate-2)',    tpl: 'TKN-',       pad: 4, server: true, where: 'Gate-2 Sample & Other › New Sample / Other Entry: the temporary Token No. (the Inward No. IN-x / IN-NB-x is given when the Store books it)' },
    { key: 'GATE_HYD',    grp: 'Gate-2', label: 'Hydra / JCB No. (Gate-2)',     tpl: 'HYD-',       pad: 4, server: true, where: 'Gate-2 Hydra / JCB › New Hydra / JCB Entry (the Pass ID of the entry; older entries keep their random HYD-1234)' },
    { key: 'GATE_OAP',    grp: 'Gate-2', label: 'Out Entry No. on approval (Gate-2)', tpl: 'OAP-',  pad: 4, server: true, where: 'Gate-2 Outward › OUT THROUGH APPROVAL BASIS (the Pass ID of the Out entry)' },
    { key: 'GATE_G1TRN',  grp: 'Gate-1', label: 'Transfer No. (Gate-1)',        tpl: 'G1-TRN-',    pad: 4, server: true, where: 'Gate-1 Transfer › Send to Unit-2 (the Pass ID of the TRANSFER OUT entry)' },
    { key: 'GATE_G1RCV',  grp: 'Gate-1', label: 'Receive No. (Gate-1)',         tpl: 'G1-RCV-',    pad: 4, server: true, where: 'Gate-1 Transfer › Arriving › Receive (the Pass ID of the TRANSFER IN entry)' },
    { key: 'GATE_G1TKN',  grp: 'Gate-1', label: 'Sample Token No. (Gate-1)',    tpl: 'G1-TKN-',    pad: 4, server: true, where: 'Gate-1 Sample & Other › New Sample / Other Entry: the temporary Token No. (the Inward No. is given when the Store books it)' },
    { key: 'GATE_G1HYD',  grp: 'Gate-1', label: 'Hydra / JCB No. (Gate-1)',     tpl: 'G1-HYD-',    pad: 4, server: true, where: 'Gate-1 Hydra / JCB › New Hydra / JCB Entry (the Pass ID of the entry; older entries keep their random G1-HYD-1234)' },
    { key: 'GATE_G1OAP',  grp: 'Gate-1', label: 'Out Entry No. on approval (Gate-1)', tpl: 'G1-OAP-', pad: 4, server: true, where: 'Gate-1 Outward › OUT THROUGH APPROVAL BASIS (the Pass ID of the Out entry)' },
    { key: 'GATE_G1DK',   grp: 'Gate-1', label: 'Dharam Kanta Slip No. (Gate-1)', tpl: 'G1-DK-',   pad: 4, server: true, where: 'Gate-1 Dharam Kanta slip' },
    { key: 'GATE_G1VIS',  grp: 'Gate-1', label: 'Visitor Sequence No. (Gate-1)', tpl: 'G1-VSN-',   pad: 4, server: true, where: 'Gate-1 New Visitor Pass' },
    { key: 'TB',  grp: 'Other series', label: 'Tempo-Bill No.',                tpl: 'SIHF-TB-{FY}-', pad: 4, server: true, needFy: true, where: 'Packing Tempo-Bill (one counter per financial year)' },
    { key: 'WSTB', grp: 'Other series', label: 'Waste Tempo-Bill No.',        tpl: 'WS-TB-{FY}-',   pad: 4, server: true, needFy: true, where: 'Waste Sale Tempo-Bill (sql/WASTE_TEMPO_BILL_MIGRATION.sql; a new prefix starts again at the First number)' },
    { key: 'WS1', grp: 'Other series', label: 'Waste Sale Slip No. (Unit 1)',  tpl: 'WS-1/{FY}/',    pad: 4, server: true, slash: true, where: 'Waste Sale, Unit 1 (one counter per prefix)' },
    { key: 'WS2', grp: 'Other series', label: 'Waste Sale Slip No. (Unit 2)',  tpl: 'WS-2/{FY}/',    pad: 4, server: true, slash: true, where: 'Waste Sale, Unit 2 (one counter per prefix)' },
    { key: 'WSNB1', grp: 'Other series', label: 'Waste Sale NB Slip No. (Unit 1)', tpl: 'WS-NB-1/{FY}/', pad: 4, server: true, slash: true, where: 'Waste Sale, Entry Type NB, Unit 1 (one counter per prefix)' },
    { key: 'WSNB2', grp: 'Other series', label: 'Waste Sale NB Slip No. (Unit 2)', tpl: 'WS-NB-2/{FY}/', pad: 4, server: true, slash: true, where: 'Waste Sale, Entry Type NB, Unit 2 (one counter per prefix)' },
    { key: 'IR1', grp: 'Other series', label: 'Issue Return (Store 1)',        tpl: 'SIHF-I/IR/{FY}/',  pad: 3, server: true, slash: true, where: 'ERP Issue Return, Store 1' },
    { key: 'IR2', grp: 'Other series', label: 'Issue Return (Store 2)',        tpl: 'SIHF-II/IR/{FY}/', pad: 3, server: true, slash: true, where: 'ERP Issue Return, Store 2' },
    { key: 'LV',  grp: 'Other series', label: 'Leave Request No.',             tpl: 'LV-{FY}-',      pad: 4, server: true, needFy: true, where: 'Leave Approval (one counter per financial year)' },
    { key: 'YUL', grp: 'Other series', label: 'Yarn Unloading Serial No.',   tpl: 'Y-UL-',         pad: 3, server: true, where: 'Yarn Unloading (one counter per prefix: a year token or new text starts it again)' },
    { key: 'PKS_PS', grp: 'Packing', label: 'Packing Slip No. (Billed)',    tpl: 'PS-',   pad: 1, server: true, noFy: true, noDigits: true, where: 'Packing Slip, Billed: PS-3334. The lowest free figure is used (gaps fill); First number = the floor' },
    { key: 'PKS_NB', grp: 'Packing', label: 'Packing Slip No. (Non-Bill)',  tpl: 'NB-',   pad: 1, server: true, noFy: true, noDigits: true, where: 'Packing Slip, Non-Bill: NB-45. The lowest free figure is used (gaps fill); First number = the floor' },
    { key: 'DUP', grp: 'Other series', label: 'Duplicate Entry Approval No.',  tpl: 'DUP-',          pad: 5, server: true, noFy: true, idBased: true, where: 'Duplicate Entry Approval requests (the figure is the request\'s own id: prefix and digits only)' },
    { key: 'PSR', grp: 'Other series', label: 'Packing PS Approval Request No.', tpl: 'PSR-',        pad: 4, server: true, noFy: true, idBased: true, where: 'Packing > Approve PS requests (shown from the request\'s id: prefix and digits only)' },
    { key: 'CL',  grp: 'Other series', label: 'Consult Letter Ref.',           tpl: 'CL/{CY}/',    pad: 4, server: true, where: 'Task Manager Consult Letters (one running sequence: the figure does not restart with the year)' },
    { key: 'CMP_MC', grp: 'Other series', label: 'Machine Complaint No.',         tpl: 'MC-{CY}-',      pad: 4, server: true, where: 'Complaint app, machine complaints (one running sequence: the figure does not restart with the year)' },
    { key: 'CMP_FC', grp: 'Other series', label: 'Fabric Complaint No.',          tpl: 'FC-{CY}-',      pad: 4, server: true, where: 'Complaint app, fabric complaints (one running sequence: the figure does not restart with the year)' },
    { key: 'ULR',    grp: 'Other series', label: 'Unloader Supervisor Request No.', tpl: 'UL-',          pad: 5, server: true, noFy: true, idBased: true, where: 'Unloader Supervisor requests (the figure is the id of the request itself: prefix and digits only)' },
    { key: 'HELPQ',  grp: 'Other series', label: 'Help Desk Query No.',            tpl: 'HQ-',          pad: 5, server: true, noFy: true, idBased: true, where: 'Help Desk queries raised with the gear button of any screen (the figure is the query\'s own id: prefix and digits only)' },
    { key: 'ISR',    grp: 'Other series', label: 'Issue Supervisor Request No.',  tpl: 'IS-',           pad: 5, server: true, noFy: true, idBased: true, where: 'Requests waiting for the Issue Supervisor (the figure is the id of the request itself: prefix and digits only)' },
    { key: 'SRQ', grp: 'Other series', label: 'Store Item Request No.',        tpl: 'SRQ-',          pad: 4, server: true, noFy: true, where: 'My Requests > Request Items (a running sequence, no year reset)' }
  ];
  DEFS.forEach(function (d) { if (d.pad == null) d.pad = 3; d.chk = !d.server; });
  var DEF_PAD = 3, DEF_START = 1;
  var cfg = null;                       // the saved value, or null = nothing saved

  function pad2(n) { return String(n).length < 2 ? '0' + n : String(n); }
  // India financial year of a date (April to March): { long:'2026-27', short:'26-27', y:'2026', yy:'26' }
  function fyOf(d) {
    d = d && typeof d.getFullYear === 'function' ? d : new Date();
    var y = d.getFullYear(), s = d.getMonth() >= 3 ? y : y - 1, e = String(s + 1).slice(-2);
    return { long: s + '-' + e, short: String(s).slice(-2) + '-' + e, y: String(s), yy: String(s).slice(-2) };
  }
  function fyPinned(text) {             // '2027-28' -> the same shape as fyOf
    var t = String(text || '').trim(), m = /^(\d{4})-(\d{2})$/.exec(t);
    if (!m) return null;
    return { long: t, short: t.slice(2), y: m[1], yy: m[1].slice(2) };
  }
  function render(tpl, fy, d) {
    var f = fyPinned(fy) || fyOf(d);
    return String(tpl || '').replace(/\{(FY2|FY|YYYY|YY|CY)\}/g, function (_, t) { return t === 'FY' ? f.long : t === 'FY2' ? f.short : t === 'YYYY' ? f.y : t === 'CY' ? String((d && typeof d.getFullYear === 'function' ? d : new Date()).getFullYear()) : f.yy; });
  }
  function def(key) { for (var i = 0; i < DEFS.length; i++) if (DEFS[i].key === key) return DEFS[i]; return null; }
  function keyOf(kind, store) {
    var n = store === 'STORE 1' ? '1' : '2';
    var map = { INWARD: 'IN' + n, NB: 'NB' + n, OUTWARD: 'OUT' + n, ISSUE: 'ISS' + n, TGOUT: 'TGOUT' + n, TGIN: 'TGIN' + n, REQ: 'REQ', PO: 'PO' };
    return map[kind] || null;
  }
  function one(key) {                   // the settings of one series: what is saved, else the old built-in
    var d = def(key); if (!d) return null;
    var s = (cfg && cfg.series && cfg.series[key]) || {};
    var pad = parseInt(s.pad, 10), st = parseInt(s.start, 10);
    return {
      key: key, label: d.label, tpl: typeof s.tpl === 'string' && s.tpl ? s.tpl : d.tpl,
      pad: pad >= 1 && pad <= 10 ? pad : d.pad, start: st >= 1 ? st : DEF_START, fy: String(s.fy || '').trim()
    };
  }
  // The prefix a NEW document of this kind gets today (null = unknown kind: the caller keeps its own text)
  function prefix(kind, store, d) {
    var k = keyOf(kind, store); if (!k) return null;
    var c = one(k); return render(c.tpl, c.fy, d);
  }
  function padOf(kind, store) { var k = keyOf(kind, store), c = k && one(k); return c ? c.pad : DEF_PAD; }
  function startOf(kind, store) { var k = keyOf(kind, store), c = k && one(k); return c ? c.start : DEF_START; }
  // the number text for a sequence figure (page side, used when the server does not number)
  function fmt(kind, store, n) { var p = padOf(kind, store); n = Math.max(+n || 0, startOf(kind, store)); var t = String(n); while (t.length < p) t = '0' + t; return t; }
  // The check every template must pass before it is saved. Returns '' when fine, else the reason.
  var PRE_RE = /^[A-Z0-9][A-Z0-9/._-]{1,40}[/_.-]$/;   // 3-42 characters (the Store / PR / PO save functions need 4+: checked in problem())
  function problem(tpl, fy, d) {
    tpl = String(tpl || '');
    if (!tpl) return 'The format is empty.';
    if (/[a-z]/.test(tpl.replace(/\{[A-Z0-9]+\}/g, ''))) return 'Use CAPITAL letters only.';
    if (/\{[A-Z0-9]*\}/.test(tpl.replace(/\{(FY2|FY|YYYY|YY|CY)\}/g, ''))) return 'Unknown token. Allowed: {FY} {FY2} {YYYY} {YY} {CY}.';
    var bad = tpl.replace(/\{(FY2|FY|YYYY|YY|CY)\}/g, '').match(/[^A-Z0-9\/._-]/);
    if (bad) return 'This character is not allowed: ' + (bad[0] === ' ' ? '(space)' : bad[0]) + '. Use letters, digits and  /  -  _  .  only (and the tokens {FY} {FY2} {YYYY} {YY}).';
    if (fy && !fyPinned(fy)) return 'Fixed year must look like 2027-28 (or be empty to follow the date).';
    var base = tpl.split('{')[0];
    if (base.length < 2) return 'Start the format with at least 2 characters of text before the first token.';
    var r = render(tpl, fy);
    var hasTok = /\{(FY2|FY|YYYY|YY|CY)\}/.test(tpl);
    if (d && d.needFy && (!hasTok || fy)) return 'This series counts per financial year: the format must have a year token ({FY} or {FY2}) and no Fixed year, so the number restarts by itself when the year changes.';
    if (d && d.noFy && hasTok) return 'This is a running sequence with no year reset: do not use a year token in the format.';
    if (d && d.noDigits && /[0-9]/.test(render(tpl, fy))) return 'No digit in the prefix: a slip number is read by its digits only, so a digit here would become part of the figure.';
    if (d && d.slash && tpl.slice(-1) !== '/') return 'The format of this series must end with  /  (the number is added after it).';
    if (d && !d.server && r.length < 4) return 'The prefix "' + r + '" is too short (4 characters at least for this series).';
    if (!PRE_RE.test(r)) return 'The prefix "' + r + '" must start with a letter or digit, end with  /  -  _  or  .  and be 3-42 characters.';
    return '';
  }
  // Everything the server needs: one rule per series (base = text before the first token).
  function rulesOf(series) {
    return DEFS.map(function (d) {
      var s = (series && series[d.key]) || {}, tpl = s.tpl || d.tpl;
      return { base: String(tpl).split('{')[0], pad: Math.min(10, Math.max(1, parseInt(s.pad, 10) || d.pad)), start: Math.max(1, parseInt(s.start, 10) || DEF_START) };
    });
  }
  g.SarvSeries = {
    DEFS: DEFS, DEF_PAD: DEF_PAD, PRE_RE: PRE_RE,
    def: def, keyOf: keyOf, one: one, fyOf: fyOf, render: render, prefix: prefix, pad: padOf, start: startOf, fmt: fmt,
    problem: problem, rulesOf: rulesOf,
    set: function (v) { cfg = (v && typeof v === 'object') ? v : null; },
    get: function () { return cfg; },
    // read the saved setting with a supabase client (any page); never throws
    load: function (sb) {
      return sb.from('app_settings').select('value').eq('key', 'number_series').maybeSingle()
        .then(function (r) { if (r && !r.error) g.SarvSeries.set(r.data && r.data.value); return cfg; })
        .catch(function () { return cfg; });
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
