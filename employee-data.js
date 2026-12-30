/* employee-data.js (2026-12-19): the screens of the Employee Data app (employee-data.html).  Engine of the card: id-card-templates.js (window.IdCard).
   Server: sql/EMPLOYEE_DATA_MIGRATION.sql (ed_boot / ed_list / ed_one / ed_cfg_save) + the existing hr_save_employee for a NEW employee. */
(function () {
  'use strict';
  var SUPABASE_URL = 'https://jdlzgjgxxjkjejkhvdij.supabase.co';
  var SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpkbHpnamd4eGpramVqa2h2ZGlqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwODUwMDcsImV4cCI6MjEwNTY2MTAwN30.ow4i6e78i-dGoJJh2-N4FX6EQE7f2FRQDgCMJHpxAWk';
  var APP_KEY = 'HOME_EMPLOYEE_DATA', K_ROWS = 'ed_rows_v1', K_TPL = 'ed_tpl_v1', K_UNIT = 'ed_unit_v1';
  var IC = window.IdCard;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var up = function (s) { return String(s == null ? '' : s).toUpperCase(); };
  var norm = function (s) { return up(s).replace(/[^A-Z0-9ऀ-ॿ]+/g, ' ').replace(/\s+/g, ' ').trim(); };
  var read = function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  var write = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  var clone = function (o) { return JSON.parse(JSON.stringify(o == null ? {} : o)); };
  var SB = null, tt = 0;
  var S = { rows: [], loaded: false, unit: '', me: { canAdd: false, isAdmin: false, cfg: null }, showOff: false, tpl: '', photos: new Map(), logo: '', stack: [],
    lf: { q: '', dept: '', sub: '', des: '', n: 120 }, sq: '' };

  function toast(msg, err) { var t = $('toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : ''); clearTimeout(tt); tt = setTimeout(function () { t.classList.remove('show'); }, err ? 5200 : 2400); }
  var token = function () { try { return (window.SARV_GATE && window.SARV_GATE.token) || localStorage.getItem('sarv_sso_token') || ''; } catch (e) { return ''; } };
  async function rpc(fn, args) {
    var r = await SB.rpc(fn, Object.assign({ p_token: token() }, args || {}));
    if (r.error) { var m = r.error.message || String(r.error); if (/schema cache|could not find the function|does not exist/i.test(m)) throw new Error('NOSQL'); throw new Error(m); }
    var d = r.data || {};
    if (d.success === false) { var e = new Error(d.error || d.message || 'ERROR'); e.code = d.error; throw e; }
    return d;
  }
  var ERR = { NOT_ALLOWED: 'You do not have the Employee Data right. Ask the Admin (Users › Manage access › Employee Data).', NO_SESSION: 'Your login has expired: log in again.', WRONG_PIN: 'Wrong PIN.', TOO_MANY_ATTEMPTS: 'Too many wrong PINs: wait 15 minutes.', BAD_DATA: 'The settings could not be saved.', EDIT_NOT_ALLOWED: 'Only HR, the Admin and the GM can edit an employee.', NOT_FOUND: 'That employee was not found.', BAD_MOBILE: 'Mobile must be exactly 10 digits.', NAME_REQUIRED: 'Name is required.', BAD_PIN: 'PIN code must be exactly 6 digits.', BAD_DATE: 'A date is not valid.', BAD_STATUS: 'Status must be ACTIVE, IN-ACTIVE, HOLD or LEFT.' };
  function errText(e) {
    if (e && e.message === 'NOSQL') return 'The Employee Data server part is not set up: run sql/EMPLOYEE_DATA_MIGRATION.sql in the Supabase SQL Editor.';
    var c = (e && e.code) || ''; if (/^NO_PERMISSION/.test(c)) return 'The HR & Payroll right for this is missing (' + c.replace('NO_PERMISSION:', '') + ').';
    return ERR[c] || (e && e.message) || String(e);
  }

  /* ── data ──────────────────────────────────────────────────────────────── */
  function unitOf(r) { var m = String(r.unit || '').match(/(\d)/); return m ? 'UNIT-' + m[1] : ''; }
  /* EMP. CODE + UNIT (2026-12-25, sql/HR_EMP_CODE_PER_UNIT_MIGRATION.sql): Unit-1's 1000 and Unit-2's 1000 are two people, so an employee is
     found by code AND the chosen unit (byCode), the photo cache is keyed by unit + code (pk) and every call says the unit (x-hr-unit). */
  var pk = function (r) { return (r.unitN || unitOf(r)) + '|' + r.emp_code; };
  function byCode(code) { return S.rows.filter(function (x) { return x.emp_code === code && x.unitN === S.unit; })[0]; }
  var isOn = function (r) { return !/^(IN-?ACTIVE|LEFT)$/i.test(String(r.status || '')); };
  function prep(rows) { rows.forEach(function (r) { r.unitN = unitOf(r); r.hay = norm([r.name, r.emp_code, r.mobile].join(' ')); }); return rows; }
  function unitRows() { return S.rows.filter(function (r) { return r.unitN === S.unit && (S.showOff || isOn(r)); }); }
  async function loadAll() {
    var cached = read(K_ROWS); if (cached && cached.length && !S.rows.length) { S.rows = prep(cached); }
    try {
      var b = await rpc('ed_boot'); S.me = { canAdd: !!b.canAdd, canEdit: !!b.canEdit, isAdmin: !!b.isAdmin, cfg: b.cfg || null, name: b.name || '', certs: b.aadhaarCerts || [] };
      var l = await rpc('ed_list'); S.rows = prep(l.rows || []); write(K_ROWS, l.rows || []); S.loaded = true;
    } catch (e) {
      if (!S.rows.length) { $('home').innerHTML = '<div class="warn bad">' + esc(errText(e)) + '</div>'; throw e; }
      toast(errText(e), true);
    }
  }
  function cfg() { return S.me.cfg || { v: 1 }; }
  function defTpl() { var t = S.tpl || read(K_TPL) || cfg().def || 'T01'; return IC.TEMPLATES[t] ? t : 'T01'; }

  /* ── pictures for the card ─────────────────────────────────────────────── */
  function downscale(src, max, q) {
    return new Promise(function (res) {
      var img = new Image();
      img.onload = function () {
        var k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL('image/jpeg', q || 0.88));
      };
      img.onerror = function () { res(''); };
      img.src = src;
    });
  }
  async function toDataUrl(url) {
    try { var r = await fetch(url); if (!r.ok) return ''; var b = await r.blob(); return await new Promise(function (res) { var f = new FileReader(); f.onload = function () { res(String(f.result)); }; f.onerror = function () { res(''); }; f.readAsDataURL(b); }); }
    catch (e) { return ''; }
  }
  async function photoOf(r) {
    var k = pk(r); if (S.photos.has(k)) return S.photos.get(k);
    var data = '';
    try {
      if (r.photo) data = await toDataUrl(r.photo);
      else if (r.photoData) { var d = await rpc('ed_one', { p_code: r.emp_code }); data = (d.row && d.row.photo) || ''; }
      if (data) data = await downscale(data, 900, 0.9);
    } catch (e) { data = ''; }
    S.photos.set(k, data); return data;
  }
  async function logoData() {
    if (S.logo !== '') return S.logo;
    var d = await toDataUrl('logo.png'); if (d) d = await downscale(d, 420, 0.92);
    S.logo = d || ''; return S.logo;
  }

  /* ── windows (one sheet; a stack gives Back) ───────────────────────────── */
  function show() {
    var w = S.stack[S.stack.length - 1], sh = $('sheet');
    if (!w) { sh.classList.remove('on', 'full'); $('scrim').classList.remove('on'); document.body.classList.remove('noscroll'); paintHome(); return; }
    $('shT').textContent = w.title; $('shBack').hidden = S.stack.length < 2; $('shX').hidden = !!w.noClose;
    sh.classList.toggle('full', !!w.full); $('sbar').innerHTML = ''; $('sfoot').hidden = true; $('sfoot').innerHTML = '';
    w.render(); sh.classList.add('on'); $('scrim').classList.add('on'); document.body.classList.add('noscroll');
  }
  function push(w) { S.stack.push(w); show(); }
  function pop() { S.stack.pop(); show(); }
  function closeAll() { S.stack = []; show(); }
  function setBody(h) { $('sbody').innerHTML = h; $('sbody').scrollTop = 0; }
  function setFoot(h) { var f = $('sfoot'); f.innerHTML = h; f.hidden = !h; }

  /* ── 1. UNIT ───────────────────────────────────────────────────────────── */
  function unitCounts() { var c = { 'UNIT-1': 0, 'UNIT-2': 0 }; S.rows.forEach(function (r) { if (isOn(r) && c[r.unitN] != null) c[r.unitN]++; }); return c; }
  function unitButtons() {
    var c = unitCounts(), n = function (u) { return S.rows.length ? c[u] + ' employees' : 'Loading…'; };
    return '<div class="home" style="padding:2px 0 8px"><button type="button" class="bigbtn u1" data-act="unit" data-u="UNIT-1"><b>UNIT-1</b><span>Sarv India Home Furnishing</span><em>' + n('UNIT-1') + '</em></button>'
      + '<button type="button" class="bigbtn u2" data-act="unit" data-u="UNIT-2"><b>UNIT-2</b><span>Sarv India Home Furnishing</span><em>' + n('UNIT-2') + '</em></button></div>';
  }
  function openUnit() { S.stack = []; push({ title: 'Choose the Unit', noClose: true, render: function () { setBody(unitButtons() + '<div style="text-align:center;padding-top:6px"><a class="back" href="launcher.html" style="justify-content:center;margin:0">← Back to Apps</a></div>'); } }); }
  function pickUnit(u) { S.unit = u; write(K_UNIT, u); S.lf = { q: '', dept: '', sub: '', des: '', n: 120 }; S.stack = []; openMenu(); }

  /* ── 2. MENU ───────────────────────────────────────────────────────────── */
  function opt(act, cls, title, sub, ico, dis) {
    return '<button type="button" class="opt" data-act="' + act + '"' + (dis ? ' disabled' : '') + '><span class="ico ' + cls + '">' + ico + '</span><span class="t"><b>' + title + '</b><span>' + sub + '</span></span></button>';
  }
  var I = {
    search: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>',
    list: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
    add: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M22 11h-6"/></svg>',
    tpl: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2"/><circle cx="12" cy="9" r="2.5"/><path d="M8 16h8M9 19h6"/></svg>'
  };
  function menuHtml() {
    return '<div class="home" style="padding:2px 0 6px">'
      + opt('search', 'ic-search', 'Search', 'Name or code, any way you type it → ID card', I.search)
      + opt('list', 'ic-list', 'List view', 'Photo, name, department, sub department, designation', I.list)
      + opt('add', 'ic-add', 'Add new employee', S.me.canAdd ? 'Same data as HR &amp; Payroll, entered on the phone' : 'Needs the HR &amp; Payroll “Employees” right', I.add, !S.me.canAdd)
      + (S.me.isAdmin ? opt('formrules', 'ic-tpl', 'Form rules', 'Admin: which boxes of the New / Update employee form are mandatory or optional', I.tpl) : '')
      + (S.me.isAdmin ? opt('aqcert', 'ic-tpl', 'Aadhaar QR certificate', 'Admin: the UIDAI certificate that proves a scanned Aadhaar QR is genuine', I.tpl) : '')
      + (S.me.isAdmin ? opt('tpls', 'ic-tpl', 'ID card templates', 'Admin: which data goes where, colours, default template', I.tpl) : '')
      + '</div><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:4px 2px 0"><button type="button" class="chip" data-act="chunit">⇄ Change unit</button>'
      + '<button type="button" class="chip" data-act="off" aria-pressed="' + S.showOff + '">' + (S.showOff ? 'Left / inactive shown' : 'Show left / inactive too') + '</button></div>';
  }
  function openMenu() { S.stack = []; push({ title: S.unit + ' · Employee Data', render: function () { setBody(menuHtml()); } }); }
  function paintHome() {
    var h = $('home'); $('unitChip').innerHTML = S.unit ? '<span class="unitchip ' + (S.unit === 'UNIT-1' ? 'u1' : 'u2') + '">' + esc(S.unit) + '</span>' : '';
    if (!S.rows.length && !S.loaded) { h.innerHTML = '<div class="more">Loading…</div>'; return; }
    h.innerHTML = S.unit ? menuHtml() : unitButtons();
  }

  /* ── 3. SEARCH ─────────────────────────────────────────────────────────── */
  function matchRows(q, rows) {
    var ws = norm(q).split(' ').filter(Boolean); if (!ws.length) return [];
    var out = [];
    rows.forEach(function (r) {
      if (!ws.every(function (w) { return r.hay.indexOf(w) >= 0; })) return;
      var code = norm(r.emp_code), first = ws[0], rank = code === norm(q) ? 0 : code.indexOf(first) === 0 ? 1 : norm(r.name).indexOf(first) === 0 ? 2 : 3;
      out.push({ r: r, rank: rank });
    });
    if (!out.length && norm(q).length >= 3 && window.IosDropdown && window.IosDropdown.search) {   // a small spelling mistake is forgiven
      var S2 = window.IosDropdown.search, nq = S2.fold(q), nw = nq.split(' ');
      rows.forEach(function (r) { var sc = S2.score({ text: r.name, sub: r.emp_code, group: '', value: r.name }, nq, nw); if (sc >= 0) out.push({ r: r, rank: 4 + sc }); });
    }
    out.sort(function (a, b) { return a.rank - b.rank || String(a.r.name).localeCompare(String(b.r.name)); });
    return out.map(function (x) { return x.r; });
  }
  function empRow(r, extra) {
    var ph = r.photo ? '<img loading="lazy" alt="" src="' + esc(r.photo) + '">' : esc(up(String(r.name || '?').charAt(0)));
    var row = '<button type="button" class="emp" data-act="card" data-code="' + esc(r.emp_code) + '"><span class="ph">' + ph + '</span><span class="t"><b>' + esc(r.name) + (isOn(r) ? '' : '<span class="pill off">' + esc(r.status) + '</span>') + '</b>'
      + '<span>' + esc([r.department, r.sub_department, r.designation].filter(Boolean).join(' · ')) + '</span></span><span class="c">' + esc(r.emp_code) + '</span></button>';
    // the Edit button: HR / Admin / GM only (the server decides: ed_boot canEdit)
    if (extra && extra.edit && S.me.canEdit) return '<div class="emprow">' + row + '<button type="button" class="edbtn" data-act="edit" data-code="' + esc(r.emp_code) + '" aria-label="Edit ' + esc(r.name) + '">✎ Edit</button></div>';
    return row;
  }
  function paintSearch() {
    var rows = unitRows(), res = S.sq.trim() ? matchRows(S.sq, rows) : [];
    var h = '';
    if (!S.sq.trim()) h = '<div class="more">Type a name or an employee code. ' + rows.length + ' employees in ' + esc(S.unit) + '.</div>';
    else if (!res.length) h = '<div class="more">No employee of ' + esc(S.unit) + ' matches “' + esc(S.sq) + '”.' + (S.showOff ? '' : ' (Left / inactive employees are not searched: switch them on in the menu.)') + '</div>';
    else h = '<div class="res">' + res.slice(0, 40).map(function (r) { return empRow(r); }).join('') + (res.length > 40 ? '<div class="more">' + (res.length - 40) + ' more: type a little more to narrow down</div>' : '') + '</div>';
    $('sres').innerHTML = h;
  }
  function openSearch() {
    push({ title: S.unit + ' · Search', render: function () {
      setBody('<input id="sq" class="inp" type="search" placeholder="Name or employee code" autocomplete="off" autocapitalize="characters" value="' + esc(S.sq) + '"><div id="sres"></div>');
      paintSearch(); setTimeout(function () { var i = $('sq'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250);
    } });
  }

  /* ── 4. LIST VIEW (search + dependent filters at the bottom) ───────────── */
  function listFiltered(except) {
    var f = S.lf, ws = norm(f.q).split(' ').filter(Boolean);
    return unitRows().filter(function (r) {
      if (ws.length && !ws.every(function (w) { return r.hay.indexOf(w) >= 0; })) return false;
      if (except !== 'dept' && f.dept && up(r.department) !== f.dept) return false;
      if (except !== 'sub' && f.sub && up(r.sub_department) !== f.sub) return false;
      if (except !== 'des' && f.des && up(r.designation) !== f.des) return false;
      return true;
    });
  }
  function optsOf(field, except) {
    var m = new Map();
    listFiltered(except).forEach(function (r) { var v = up(String(r[field] || '').trim()); if (v) m.set(v, (m.get(v) || 0) + 1); });
    return Array.from(m.keys()).sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); }).map(function (v) { return [v, m.get(v)]; });
  }
  function selHtml(id, label, field, key, except) {
    var cur = S.lf[key], o = optsOf(field, except);
    if (cur && !o.some(function (x) { return x[0] === cur; })) { S.lf[key] = ''; cur = ''; }
    return '<select class="inp" id="' + id + '" aria-label="' + label + '"><option value="">' + label + ' (all)</option>' + o.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === cur ? ' selected' : '') + '>' + esc(x[0]) + ' (' + x[1] + ')</option>'; }).join('') + '</select>';
  }
  function paintList(keepBar) {
    var rows = listFiltered(), n = Math.min(rows.length, S.lf.n);
    $('lvList').innerHTML = (rows.length ? '<div class="res" style="margin-top:4px">' + rows.slice(0, n).map(function (r) { return empRow(r, { edit: true }); }).join('') + '</div>' + (rows.length > n ? '<button type="button" class="btn soft block" data-act="more" style="margin-top:12px">Show more (' + (rows.length - n) + ' left)</button>' : '')
      : '<div class="more">No employee matches.</div>');
    $('lvCount').textContent = rows.length + ' employee' + (rows.length === 1 ? '' : 's');
    if (!keepBar) {
      var bar = $('lvSel'); if (bar) bar.innerHTML = selHtml('fDept', 'Department', 'department', 'dept', 'dept') + selHtml('fSub', 'Sub Department', 'sub_department', 'sub', 'sub') + selHtml('fDes', 'Designation', 'designation', 'des', 'des');
    }
  }
  function repaintSelects() { var bar = $('lvSel'); if (bar) bar.innerHTML = selHtml('fDept', 'Department', 'department', 'dept', 'dept') + selHtml('fSub', 'Sub Department', 'sub_department', 'sub', 'sub') + selHtml('fDes', 'Designation', 'designation', 'des', 'des'); }
  function openList() {
    push({ title: S.unit + ' · List view', full: true, render: function () {
      setBody('<div id="lvCount" style="font-weight:800;color:var(--label2);padding:2px 4px 6px"></div><div id="lvList"></div>');
      $('sbar').innerHTML = '<div class="lvbar"><input id="lvq" class="inp" type="search" placeholder="Search name or code" autocomplete="off" value="' + esc(S.lf.q) + '"><div class="row" id="lvSel"></div>'
        + '<div style="display:flex;gap:8px"><button type="button" class="chip" data-act="lvclear">Clear filters</button><button type="button" class="chip" data-act="off" aria-pressed="' + S.showOff + '">' + (S.showOff ? 'Left / inactive shown' : 'Show left / inactive') + '</button></div></div>';
      paintList(false);
    } });
  }

  /* ── 5. ID CARD ────────────────────────────────────────────────────────── */
  var EMPCACHE = null;
  function cardAssets(r, photo) { return { photo: photo || '', logo: S.logo || '' }; }
  function cardSvg(tid, r, photo, uid) { return IC.svg(IC.resolve(tid, cfg()), r, cardAssets(r, photo), uid); }
  async function openCard(code) {
    var r = byCode(code); if (!r) return;
    var win = { title: r.name, render: function () {
      var tid = defTpl();
      setBody('<div class="cardwrap"><div class="idc" id="idc">' + cardSvg(tid, r, S.photos.get(pk(r)), 'main') + '</div></div>'
        + '<div class="tstrip" id="tstrip" aria-label="Templates">' + IC.ORDER.map(function (id) { return '<button type="button" data-act="tplpick" data-t="' + id + '" class="' + (id === tid ? 'on' : '') + '">' + cardSvg(id, r, '', 't' + id) + '<i>' + esc(IC.TEMPLATES[id].name) + '</i></button>'; }).join('') + '</div>'
        + '<div style="text-align:center;color:var(--label2);font-size:13px;padding-bottom:4px">' + esc(IC.TEMPLATES[tid].name) + ' · ' + esc(IC.fileName(r)) + '</div>');
      setFoot('<button type="button" class="btn primary" data-act="pdf" data-code="' + esc(code) + '" style="flex:1">⬇ Download PDF</button>' + (S.me.canEdit ? '<button type="button" class="btn soft" data-act="edit" data-code="' + esc(code) + '">✎ Edit details</button>' : '') + (S.me.isAdmin ? '<button type="button" class="btn soft" data-act="tpl-edit" data-code="' + esc(code) + '">✎ Edit template</button>' : ''));
    } };
    push(win);
    // the logo and the photo arrive after the first paint
    var again = false;
    if (S.logo === '') { await logoData(); again = true; }
    if (!S.photos.has(pk(r))) { await photoOf(r); again = true; }
    if (again && S.stack[S.stack.length - 1] === win) win.render();
  }
  async function downloadPdf(code) {
    var r = byCode(code); if (!r) return;
    try {
      toast('Making the PDF…');
      var photo = S.photos.has(pk(r)) ? S.photos.get(pk(r)) : await photoOf(r); await logoData();
      var name = await IC.toPdf(cardSvg(defTpl(), r, photo, 'pdf'), r);
      toast('Saved ' + name);
    } catch (e) { toast(errText(e), true); }
  }

  /* ── 6. ADD NEW EMPLOYEE (the HR & Payroll data, entered on the phone) ─── */
  var HR_DD = {
    religion: { key: 'erp_hrReligion', def: ['HINDU', 'MUSLIM', 'SIKH', 'ISRAELI', 'CHRISTIAN'] },
    state: { key: 'erp_hrState', def: ['ANDHRA PRADESH', 'ARUNACHAL PRADESH', 'ASSAM', 'BIHAR', 'CHHATTISGARH', 'GOA', 'GUJARAT', 'HARYANA', 'HIMACHAL PRADESH', 'JHARKHAND', 'KARNATAKA', 'KERALA', 'MADHYA PRADESH', 'MAHARASHTRA', 'MANIPUR', 'MEGHALAYA', 'MIZORAM', 'NAGALAND', 'ODISHA', 'PUNJAB', 'RAJASTHAN', 'SIKKIM', 'TAMIL NADU', 'TELANGANA', 'TRIPURA', 'UTTAR PRADESH', 'UTTARAKHAND', 'WEST BENGAL', 'ANDAMAN AND NICOBAR ISLANDS', 'CHANDIGARH', 'DADRA AND NAGAR HAVELI AND DAMAN AND DIU', 'DELHI', 'JAMMU AND KASHMIR', 'LADAKH', 'LAKSHADWEEP', 'PUDUCHERRY'] },
    city: { key: 'erp_hrCity', def: [] },
    department: { key: 'erp_department', def: ['WEAVING', 'DYEING', 'FINISHING', 'RAISING', 'CUTTING / STITCHING', 'PACKING', 'QUALITY CONTROL', 'MAINTENANCE', 'STORE', 'DISPATCH', 'ADMIN / HR', 'ACCOUNTS', 'OTHER'] },
    sub_department: { key: 'erp_hrSubDepartment', def: [] },
    designation: { key: 'erp_hrDesignation', def: [] },
    unit: { key: 'erp_hrUnit', def: [] }
  };
  var DD = null, SEP = ' :: ';
  async function loadDd() {
    if (DD) return;
    try {
      var keys = Object.keys(HR_DD).map(function (k) { return HR_DD[k].key; });
      var r = await SB.from('sales_dropdowns').select('key,value').in('key', keys).order('id');
      if (r.error) throw r.error;
      DD = {}; (r.data || []).forEach(function (x) { (DD[x.key] = DD[x.key] || []).push(up(String(x.value || '').trim())); });
    } catch (e) { DD = null; console.warn('[Employee Data] dropdown lists:', e.message || e); }
  }
  function ddList(k) {
    var d = HR_DD[k], rows = DD && DD[d.key];
    if (rows && rows.length) return Array.from(new Set(rows.filter(Boolean)));
    if (d.def.length) return d.def.slice();
    return Array.from(new Set(S.rows.map(function (e) { return up(String(e[k] || '').trim()); }).filter(Boolean))).sort();
  }
  var split = function (v) { return String(v || '').split(SEP).map(function (s) { return s.trim().toUpperCase(); }).filter(Boolean); };
  function subOpts(dept) {
    var d = up(dept), out = [];
    ddList('sub_department').forEach(function (v) { var p = split(v); if (p.length >= 2) { if (!d || p[0] === d) out.push(p[1]); } else if (p.length === 1) out.push(p[0]); });
    return Array.from(new Set(out.filter(Boolean)));
  }
  function desigOpts(dept, sub) {
    var d = up(dept), s = up(sub), out = [];
    ddList('designation').forEach(function (v) { var p = split(v);
      if (p.length >= 3) { if ((!d || p[0] === d) && (!s || p[1] === s)) out.push(p[2]); } else if (p.length === 2) { if (!s || p[0] === s) out.push(p[1]); } else if (p.length === 1) out.push(p[0]); });
    return Array.from(new Set(out.filter(Boolean)));
  }
  /* ── PIN CODE MASTER (sql/INDIA_PINCODE_MIGRATION.sql + _DATA_LOAD.sql): State > District > City / Area > PIN code.
     The lists come from public.india_pincodes through the token-checked pin_* functions; District and PIN code are
     kept in hr_employees.extra (district, pincode), City / State in their own columns. No SQL / not loaded yet =
     the old State / City boxes of the HR Dropdown Master. */
  var PIN = { on: null, states: null, dist: {}, places: {}, busy: {}, last: '' };
  async function pinGet(kind, a, b) {
    var key = kind + '|' + (a || '') + '|' + (b || '');
    if (PIN.busy[key]) return PIN.busy[key];
    PIN.busy[key] = (async function () {
      try {
        if (kind === 'states') { var r = await rpc('pin_states'); PIN.states = r.states || []; PIN.on = PIN.states.length > 0; }
        else if (kind === 'dist') { var d = await rpc('pin_districts', { p_state: a }); PIN.dist[a] = d.districts || []; }
        else { var p = await rpc('pin_places', { p_state: a, p_district: b }); PIN.places[a + '|' + b] = p.places || []; }
      } catch (e) { if (kind === 'states') { PIN.on = false; PIN.states = []; } else if (kind === 'dist') PIN.dist[a] = []; else PIN.places[a + '|' + b] = []; console.warn('[Employee Data] PIN code master:', e.message || e); }
      finally { delete PIN.busy[key]; }
    })();
    return PIN.busy[key];
  }
  /* read what the form needs, then draw the Identity step again (only when something new came and it is still on screen) */
  async function pinPrime() {
    if (!A) return;
    var need = [];
    if (PIN.states == null) need.push(pinGet('states'));
    else if (PIN.on && A.p.state && !PIN.dist[A.p.state]) need.push(pinGet('dist', A.p.state));
    else if (PIN.on && A.p.state && A.p.district && !PIN.places[A.p.state + '|' + A.p.district]) need.push(pinGet('places', A.p.state, A.p.district));
    if (!need.length) return;
    await Promise.all(need);
    if (pinOnForm_()) { collect(); repaintForm(); }
  }
  /* the address boxes are on screen: the Identity step of the five-step form, or the short edit form (A.edit) */
  function pinOnForm_() { return !!(A && $('f_state') && (A.edit || STEPS[A.step].id === 'id')); }
  function pinSel(id, k, label, list, v, extra) {
    if (v && list.indexOf(v) < 0) list = [v].concat(list);
    return '<div class="fg"><label for="' + id + '">' + esc(label) + '</label><select class="inp" id="' + id + '"' + (k ? ' data-k="' + k + '"' : '') + ' data-pin="' + (extra || k) + '" data-iosdd-search><option value="">-- Select --</option>'
      + list.map(function (x) { return '<option value="' + esc(x) + '"' + (x === v ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select></div>';
  }
  function addrHtml() {
    var p = A.p, st = p.state || '', di = p.district || '';
    if (!PIN.on) {   // no PIN code master (yet): the old boxes + plain District / PIN code
      return inp('city', 'City', { type: 'dd' }) + inp('state', 'State', { type: 'dd' }) + inp('district', 'District') + inp('pincode', 'PIN code', { mode: 'numeric', len: 6, ph: '6 digits' });
    }
    var h = pinSel('f_state', 'state', 'State', PIN.states.slice(), st);
    var dl = st ? PIN.dist[st] : null;
    h += dl ? pinSel('f_district', 'district', 'District', dl.slice(), di)
      : '<div class="fg"><label>District</label><input class="inp" disabled placeholder="' + (st ? 'Loading…' : 'Choose the State first') + '"></div>';
    var pl = st && di ? PIN.places[st + '|' + di] : null, cur = p.city ? p.city + (p.pincode ? ' · ' + p.pincode : '') : '';
    if (pl) {
      var opts = pl.map(function (x) { return x.city + ' · ' + x.pin; });
      h += pinSel('f_place', '', 'City / Area', opts, cur, 'place');
    } else h += '<div class="fg"><label>City / Area</label><input class="inp" disabled placeholder="' + (di ? 'Loading…' : 'Choose the District first') + '"></div>';
    h += inp('pincode', 'PIN code (fills itself; or type it to fill the rest)', { mode: 'numeric', len: 6, ph: '6 digits' });
    return h;
  }
  /* a PIN code typed by hand: State / District / City from the master (the first, main office when the PIN has several) */
  var pinTimer = 0;
  function pinTyped(v) {
    clearTimeout(pinTimer);
    if (!PIN.on || !/^\d{6}$/.test(v) || v === PIN.last) return;
    pinTimer = setTimeout(async function () {
      PIN.last = v;
      try {
        var r = await rpc('pin_find', { p_pin: v }); if (!A || A.p.pincode !== v) return;
        if (!r.found || !(r.rows || []).length) return toast('PIN code ' + v + ' is not in the India Post list.', true);
        var rows = r.rows, f = rows[0], same = rows.filter(function (x) { return x.state === A.p.state && x.district === A.p.district; })[0], g = same || f;
        await Promise.all([pinGet('dist', g.state), pinGet('places', g.state, g.district)]);
        if (!A || A.p.pincode !== v) return;
        var onForm = pinOnForm_();
        if (onForm) collect();   // what is typed in the other boxes first, so the redraw keeps it and the State box does not undo the PIN
        A.p.pincode = v; A.p.state = g.state; A.p.district = g.district;
        if (!rows.some(function (x) { return x.city === A.p.city && x.district === g.district; })) A.p.city = g.city;
        if (onForm) { repaintForm(); var i = $('f_pincode'); if (i) { i.focus(); try { i.setSelectionRange(6, 6); } catch (e) { } } }
      } catch (e) { console.warn('[Employee Data] pin_find:', e.message || e); }
    }, 350);
  }
  function pinChange(t) {
    collect();
    var w = t.dataset.pin;
    if (w === 'state') { A.p.district = ''; A.p.city = ''; A.p.pincode = ''; PIN.last = ''; }
    else if (w === 'district') { A.p.city = ''; A.p.pincode = ''; PIN.last = ''; }
    else if (w === 'place') {
      var m = /^(.*) · (\d{6})$/.exec(t.value || '');
      A.p.city = m ? m[1] : ''; A.p.pincode = m ? m[2] : ''; PIN.last = A.p.pincode;
    }
    repaintForm(); pinPrime();
  }

  function nextCode() {
    var best = null;
    // this unit's codes only: the other unit may use the same codes
    S.rows.forEach(function (e) { if (e.unitN !== S.unit) return; var m = /^(.*?)(\d+)$/.exec(String(e.emp_code || '')); if (m && (!best || +m[2] > +best[2])) best = m; });
    return best ? best[1] + String(+best[2] + 1).padStart(best[2].length, '0') : '1001';
  }
  var STEPS = [
    { title: 'Identity', id: 'id' }, { title: 'Job', id: 'job' }, { title: 'Statutory & bank', id: 'stat' }, { title: 'Referral & nominee', id: 'nom' }, { title: 'Salary', id: 'sal' }
  ];
  var A = null;   // the form being filled: {step, p, photos, noms, sal, reporting_to}
  function newForm() {
    return { step: 0, p: { emp_code: nextCode(), status: 'ACTIVE', unit: S.unit, salary_class: 'MONTHLY', emp_category: 'ON ROLL', emp_type: 'COMPANY', gender: '' }, photos: { photo: '', aadhaar_front: '', aadhaar_back: '' }, noms: [], sal: { from: '', duty: '', sal: '' }, reporting_to: '' };
  }
  /* MANDATORY / OPTIONAL boxes are the Admin's choice (emp-field-rules.js, Menu › Form rules): New only, or New + Update.
     rq_(key, builtIn) = is this box required on THIS form (a new employee, or an update)? A box the Admin's list does not know keeps its own flag. */
  function rq_(k, builtIn) { var R = window.EmpRules; return (R && R.known(k)) ? R.req(k, !(A && (A.isEdit || A.edit))) : !!builtIn; }
  function inp(k, label, o) {
    o = o || {}; var v = A.p[k] == null ? '' : A.p[k], id = 'f_' + k, ph = o.ph || '';
    var req = rq_(k, o.req) ? ' <b>*</b>' : '';
    var h = '';
    if (o.type === 'select') h = '<select class="inp" id="' + id + '" data-k="' + k + '">' + o.opts.map(function (x) { var val = Array.isArray(x) ? x[0] : x, lab = Array.isArray(x) ? x[1] : x; return '<option value="' + esc(val) + '"' + (val === v ? ' selected' : '') + '>' + esc(lab || '-- Select --') + '</option>'; }).join('') + '</select>';
    else if (o.type === 'dd') {
      var list = o.list || ddList(k);
      if (v && list.indexOf(v) < 0) list = [v].concat(list);
      h = list.length ? '<select class="inp" id="' + id + '" data-k="' + k + '" data-dd="' + k + '" data-iosdd-search><option value="">-- Select --</option>' + list.map(function (x) { return '<option value="' + esc(x) + '"' + (x === v ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select>'
        : '<input class="inp" id="' + id + '" data-k="' + k + '" value="' + esc(v) + '" autocomplete="off" placeholder="' + esc(ph) + '">';
    } else if (o.type === 'check') return '<div class="fg"><label style="display:flex;align-items:center;gap:10px;text-transform:none;font-size:17px;color:var(--label)"><input type="checkbox" id="' + id + '" data-k="' + k + '" style="width:24px;height:24px"' + (A.p[k] ? ' checked' : '') + '>' + esc(label) + '</label></div>';
    else h = '<input class="inp" id="' + id + '" data-k="' + k + '" type="' + (o.type || 'text') + '"' + (o.mode ? ' inputmode="' + o.mode + '"' : '') + (o.len ? ' maxlength="' + o.len + '"' : '') + ' value="' + esc(v) + '" autocomplete="off" placeholder="' + esc(ph) + '"' + (o.ro ? ' readonly' : '') + '>';
    return '<div class="fg"><label for="' + id + '">' + esc(label) + req + '</label>' + h + '</div>';
  }
  function phBox(key, label, camera, noReq) {
    var v = A.photos[key], img = v ? '<img alt="" src="' + esc(v) + '">' : 'No photo yet';
    return '<div class="phbox"><div class="pv">' + img + '</div><div><div style="font-weight:800;margin-bottom:8px">' + esc(label) + (rq_(key, !noReq) ? ' <b style="color:var(--red)">*</b>' : '') + '</div><div class="pb"><button type="button" class="btn sm primary" data-act="cam" data-key="' + key + '">📷 ' + (camera === 'user' ? 'Live photo' : 'Camera') + '</button>'
      + (key === 'photo' ? '' : '<button type="button" class="btn sm soft" data-act="gal" data-key="' + key + '">Upload</button>') + '</div></div></div>';
  }
  function stepBody(id) {
    var h = '';
    if (id === 'id') {
      h += phBox('photo', 'Employee photo', 'user')
        + '<div class="aqrow"><button type="button" class="btn sm primary" data-act="aqr">📷 Scan Aadhaar QR</button><span>Fills name, date of birth, gender and address from the card and checks UIDAI&#39;s digital signature.</span></div>'
        + '<div class="fgrid">' + inp('emp_code', 'Emp. Code', { req: 1, ro: !!A.isEdit }) + inp('name', 'Name', { req: 1 }) + inp('father_name', 'Father name') + inp('gender', 'Gender', { type: 'select', opts: [['', ''], 'MALE', 'FEMALE', 'OTHER'] })
        + inp('religion', 'Religion', { type: 'dd', req: 1 }) + inp('dob', 'Date of birth', { type: 'date' }) + inp('mobile', 'Mobile', { type: 'text', mode: 'numeric', len: 10, req: 1, ph: '10 digits' })
        + inp('aadhaar', 'Aadhaar', { type: 'text', mode: 'numeric', len: 12, req: 1, ph: '12 digits' }) + inp('pan', 'PAN', { len: 10, req: 1, ph: 'ABCDE1234F' }) + inp('address', 'Address') + addrHtml() + '</div><div id="aqHint" class="aqhint">' + aqHintHtml() + '</div>'
        + '<div class="fsec">Aadhaar card (front and back)</div>' + phBox('aadhaar_front', 'Aadhaar front', 'environment') + phBox('aadhaar_back', 'Aadhaar back', 'environment');
    } else if (id === 'job') {
      var emps = S.rows.filter(function (x) { return x.emp_code !== A.p.emp_code; });
      h += '<div class="fgrid">' + inp('status', 'Status', { type: 'select', opts: ['ACTIVE', 'HOLD', 'LEFT'] }) + inp('doj', 'Date of joining', { type: 'date' }) + inp('doe', 'Date of exit', { type: 'date' })
        + inp('department', 'Department', { type: 'dd' }) + inp('sub_department', 'Sub department', { type: 'dd', list: subOpts(A.p.department) }) + inp('designation', 'Designation', { type: 'dd', list: desigOpts(A.p.department, A.p.sub_department) })
        + inp('unit', 'Unit', { type: 'dd', list: ['UNIT-1', 'UNIT-2'] }) + inp('lwf_id', 'LWF ID') + inp('salary_class', 'Salary class', { type: 'select', opts: S.classes || ['MONTHLY'] })
        + inp('emp_category', 'Casual / On roll', { type: 'select', opts: [['ON ROLL', 'On Roll'], ['CASUAL', 'Casual']] }) + inp('emp_type', 'Type', { type: 'select', opts: [['COMPANY', 'Company'], ['CONTRACTOR', 'Contractor']] })
        + inp('shift_from', 'Shift from', { type: 'time' }) + inp('shift_to', 'Shift to', { type: 'time' }) + '</div>'
        + '<div class="fsec">Reporting</div><div class="fg"><label for="f_rep">Reporting to</label><select class="inp" id="f_rep" data-iosdd-search><option value="">-- None --</option>' + emps.map(function (x) { return '<option value="' + esc(x.emp_code) + '"' + (x.emp_code === A.reporting_to ? ' selected' : '') + '>' + esc(x.name) + ' (' + esc(x.emp_code) + ')</option>'; }).join('') + '</select></div>';
    } else if (id === 'stat') {
      h += '<div class="note">If <b>PF</b> is ticked, UAN is required; if <b>ESI</b> is ticked, ESIC No. is required.</div><div class="fgrid">' + inp('pf_flag', 'PF', { type: 'check' }) + inp('esi_flag', 'ESI', { type: 'check' }) + inp('welfare_flag', 'Welfare (LWF)', { type: 'check' }) + '</div>'
        + '<div class="fgrid">' + inp('uan', 'UAN') + inp('esic_no', 'ESIC No.') + inp('bank_name', 'Bank') + inp('bank_ac', 'Bank A/c No.', { mode: 'numeric' }) + inp('ifsc', 'IFSC') + inp('remarks', 'Remarks') + '</div>';
    } else if (id === 'nom') {
      h += '<div class="note">Add at least <b>one</b> member. Each needs Name, Relation, Contact No. (10 digits) and Aadhaar (12 digits).</div>'
        + A.noms.map(function (n, i) { return '<div class="nom" data-i="' + i + '"><input class="inp full" data-n="name" placeholder="Name *" value="' + esc(n.name) + '"><select class="inp" data-n="relation"><option value="">Relation *</option>' + ['FATHER', 'MOTHER', 'SPOUSE', 'HUSBAND', 'WIFE', 'SON', 'DAUGHTER', 'BROTHER', 'SISTER', 'GUARDIAN', 'FRIEND', 'OTHER'].map(function (x) { return '<option' + (x === n.relation ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select>'
          + '<input class="inp" data-n="contact" inputmode="numeric" maxlength="10" placeholder="Contact No. *" value="' + esc(n.contact) + '"><input class="inp" data-n="aadhaar" inputmode="numeric" maxlength="12" placeholder="Aadhaar *" value="' + esc(n.aadhaar) + '"><button type="button" class="btn sm red" data-act="nomdel" data-i="' + i + '">Remove</button></div>'; }).join('')
        + '<button type="button" class="btn soft block" data-act="nomadd" style="margin-top:12px">+ Add member</button>';
    } else {
      var now = new Date(), mo = [];
      for (var i = 0; i < 3; i++) { var d = new Date(now.getFullYear(), now.getMonth() - i, 1); mo.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01'); }
      if (!A.sal.from) A.sal.from = mo[0];
      h += '<div class="note">' + (A.isEdit ? (A.curSal ? 'Current salary: <b>' + esc(A.curSal) + '</b>. Leave both blank to keep it; fill both to add a revision.' : 'No salary is set yet. Leave both blank to add it later in HR &amp; Payroll.') : 'Leave both blank to add the salary later in HR &amp; Payroll.') + '</div><div class="fgrid"><div class="fg"><label>Applies from month</label><select class="inp" id="s_from">' + mo.map(function (x) { return '<option value="' + x + '"' + (x === A.sal.from ? ' selected' : '') + '>' + x.slice(0, 7) + '</option>'; }).join('') + '</select></div>'
        + '<div class="fg"><label>Duty hours / day</label><select class="inp" id="s_duty"><option value="">-- Select --</option>' + Array.from({ length: 24 }, function (_, k) { return '<option' + (String(A.sal.duty) === String(k + 1) ? ' selected' : '') + '>' + (k + 1) + '</option>'; }).join('') + '</select></div>'
        + '<div class="fg"><label>Monthly salary</label><input class="inp" id="s_sal" type="number" min="0" step="1" inputmode="numeric" placeholder="e.g. 18000" value="' + esc(A.sal.sal) + '"></div></div>';
    }
    return h;
  }
  function collect() {
    var st = A.edit ? 'edit' : STEPS[A.step].id;
    document.querySelectorAll('#sbody [data-k]').forEach(function (el) {
      var k = el.dataset.k; A.p[k] = el.type === 'checkbox' ? el.checked : (['name', 'father_name', 'address', 'pan', 'ifsc', 'bank_name', 'lwf_id', 'uan', 'esic_no', 'remarks', 'emp_code', 'district'].indexOf(k) >= 0 ? up(el.value.trim()) : k === 'pincode' ? el.value.replace(/\D/g, '').slice(0, 6) : el.value.trim());
    });
    if (st === 'job') { var r = $('f_rep'); if (r) A.reporting_to = r.value; }
    if (st === 'nom') document.querySelectorAll('#sbody .nom').forEach(function (row) { var i = +row.dataset.i; if (A.noms[i]) row.querySelectorAll('[data-n]').forEach(function (el) { A.noms[i][el.dataset.n] = el.dataset.n === 'name' ? up(el.value.trim()) : el.value.trim(); }); });
    if (st === 'sal') { A.sal = { from: ($('s_from') || {}).value || '', duty: ($('s_duty') || {}).value || '', sal: ($('s_sal') || {}).value || '' }; }
  }
  function stepError(idx) {
    var id = STEPS[idx].id, p = A.p, must = function (k, l) { return String(p[k] || '').trim() ? '' : l + ' is required.'; };
    var e = '';
    /* the Admin's Mandatory / Optional choice for the boxes of this step (EmpRules): blank + required on this form = stopped */
    var rqKeys = { id: ['emp_code', 'name', 'father_name', 'gender', 'religion', 'dob', 'mobile', 'aadhaar', 'pan', 'address', 'city', 'state'],
      job: ['doj', 'doe', 'department', 'sub_department', 'designation', 'unit', 'lwf_id', 'shift_from', 'shift_to'], stat: ['uan', 'esic_no', 'bank_name', 'bank_ac', 'ifsc', 'remarks'] }[id] || [];
    rqKeys.forEach(function (k) { if (!e && rq_(k) && !String(p[k] == null ? '' : p[k]).trim()) e = (window.EmpRules ? EmpRules.label(k) : k) + ' is required.'; });
    if (!e && id === 'id') {
      var isNewF = !A.isEdit;
      if (rq_('photo') && !A.photos.photo) e = 'Employee photo is required (take a live photo).';
      else if (rq_('aadhaar_front') && !A.photos.aadhaar_front) e = 'Aadhaar front is required.';
      else if (rq_('aadhaar_back') && !A.photos.aadhaar_back) e = 'Aadhaar back is required.';
    }
    if (e) return e;
    if (id === 'id' && A.isEdit) {
      /* EDIT: the same form, but only what was CHANGED is checked again (an older record may have gaps that were never asked for) */
      var ch = function (k) { return String(p[k] || '') !== String((A.orig || {})[k] || ''); };
      e = must('name', 'Name');
      if (!e && ch('mobile') && !/^\d{10}$/.test(p.mobile || '')) e = 'Mobile must be exactly 10 digits.';
      if (!e && ch('aadhaar')) { var ac2 = AT().check(p.aadhaar || ''); if (!ac2.ok) e = ac2.error; }
      if (!e && A.aqr && A.aqr.last4 && String(p.aadhaar).slice(-4) !== A.aqr.last4) e = 'The last 4 digits of this Aadhaar number do not match the card QR that was scanned (' + A.aqr.last4 + ').';
      if (!e && ch('pincode') && p.pincode && !/^\d{6}$/.test(p.pincode)) e = 'PIN code must be exactly 6 digits.';
      if (!e && ch('pan') && !/^[A-Z]{5}\d{4}[A-Z]$/.test(p.pan || '')) e = 'PAN must be 10 characters: 5 letters, 4 digits, 1 letter (ABCDE1234F).';
    } else if (id === 'id') {
      e = must('emp_code', 'Emp. Code') || must('name', 'Name');
      /* required-ness is the Admin's rule (above); a box that was filled must still be in the right format */
      if (!e && p.mobile && !/^\d{10}$/.test(p.mobile || '')) e = 'Mobile must be exactly 10 digits.';
      if (!e && p.aadhaar) { var ac = AT().check(p.aadhaar || ''); if (!ac.ok) e = ac.error; }
      if (!e && p.aadhaar && A.aqr && A.aqr.last4 && String(p.aadhaar).slice(-4) !== A.aqr.last4) e = 'The last 4 digits of this Aadhaar number do not match the card QR that was scanned (' + A.aqr.last4 + '). Scan the right card or correct the number.';
      if (!e && p.pan && !/^[A-Z]{5}\d{4}[A-Z]$/.test(p.pan || '')) e = 'PAN must be 10 characters: 5 letters, 4 digits, 1 letter (ABCDE1234F).';
      if (!e && p.pincode && !/^\d{6}$/.test(p.pincode)) e = 'PIN code must be exactly 6 digits.';
      if (!e && S.rows.some(function (r) { return up(r.emp_code) === up(p.emp_code); })) e = 'Emp. Code ' + p.emp_code + ' already belongs to ' + S.rows.filter(function (r) { return up(r.emp_code) === up(p.emp_code); })[0].name + '. Type another code.';
    } else if (id === 'job') {
      ['department', 'sub_department', 'designation'].forEach(function (k) {
        if (e || !p[k] || (A.isEdit && p[k] === A.orig[k])) return; var l = k === 'department' ? ddList(k) : k === 'sub_department' ? subOpts(p.department) : desigOpts(p.department, p.sub_department);
        if (l.length && l.indexOf(p[k]) < 0) e = k.replace('_', ' ') + ' "' + p[k] + '" is not in the Dropdown Master list.';
      });
    } else if (id === 'stat') {
      if (p.pf_flag && !String(p.uan || '').trim()) e = 'PF is ticked, so the UAN is required.';
      else if (p.esi_flag && !String(p.esic_no || '').trim()) e = 'ESI is ticked, so the ESIC No. is required.';
    } else if (id === 'nom') {
      var rows = A.noms.filter(function (n) { return n.name || n.relation || n.contact || n.aadhaar; });
      if (!rows.length && rq_('nominee')) e = 'Add at least one referral / nominee member.';
      rows.forEach(function (n) {
        if (e) return;
        if (!String(n.name || '').trim()) e = 'Nominee: Name is required.'; else if (!String(n.relation || '').trim()) e = 'Nominee: Relation is required.';
        else if (!/^\d{10}$/.test(n.contact || '')) e = 'Nominee: Contact No. must be 10 digits.'; else { var nc = AT().check(n.aadhaar || ''); if (!nc.ok) e = 'Nominee: ' + nc.error; }
      });
      if (!e) A.noms = rows;
    } else if (id === 'sal') {
      if ((A.sal.duty === '') !== (A.sal.sal === '')) e = 'Enter both the duty hours and the salary, or leave both blank.';
    }
    return e;
  }
  function paintAdd() {
    var st = STEPS[A.step];
    setBody('<div class="steps">' + STEPS.map(function (s, i) { return '<i class="' + (i < A.step ? 'd' : i === A.step ? 'c' : '') + '"></i>'; }).join('') + '</div><div style="font-weight:800;color:var(--label2)">Step ' + (A.step + 1) + ' of ' + STEPS.length + ' · ' + esc(st.title) + '</div>' + stepBody(st.id));
    var last = A.step === STEPS.length - 1;
    setFoot((A.step ? '<button type="button" class="btn soft" data-act="aback">← Back</button>' : '') + (A.isEdit && A.step < STEPS.length - 1 ? '<button type="button" class="btn soft" data-act="asave">Save now</button>' : '') + (last ? '<button type="button" class="btn primary" data-act="asave" style="flex:1">' + (A.isEdit ? 'Save changes' : 'Save employee') + '</button>' : '<button type="button" class="btn primary" data-act="anext" style="flex:1">Next →</button>'));
    if (st.id === 'id') pinPrime();
  }
  /* ── Aadhaar: number check + QR scan (aadhaar-tools.js) ── */
  function AT() { return window.AadhaarTools || { check: function () { return { ok: true }; }, mobileMatches: function () { return null; } }; }
  var AQ_TXT = { VALID: 'UIDAI digital signature verified', INVALID: 'UIDAI signature does NOT match', NO_CERT: 'Signature not checked (UIDAI certificate not loaded)', UNSIGNED: 'Older QR (no signature to check)', ERROR: 'Signature could not be checked' };
  function aqHintHtml() {
    if (!A || A.edit) return '';
    var n = (A.p.aadhaar || ''), h = '';
    if (n) { var c = AT().check(n); h += c.ok ? '<div class="ok">✓ Aadhaar number is valid (check digit matches)</div>' : (String(n).length >= 12 ? '<div class="bad">✗ ' + esc(c.error) + '</div>' : '<div class="mut">' + String(n).length + ' of 12 digits</div>'); }
    if (A.aqr) {
      var q = A.aqr, cls = q.state === 'VALID' ? 'ok' : q.state === 'INVALID' ? 'bad' : 'warn';
      h += '<div class="' + cls + '">' + (q.state === 'VALID' ? '✓ ' : q.state === 'INVALID' ? '✗ ' : '! ') + esc(AQ_TXT[q.state] || q.state) + ' · card of ' + esc(q.name || '') + ' (Aadhaar ending ' + esc(q.last4 || '') + ')</div>';
      if (n && String(n).length === 12 && q.last4 && String(n).slice(-4) !== q.last4) h += '<div class="bad">✗ The last 4 digits of the number typed do not match the scanned card (' + esc(q.last4) + ').</div>';
      if (q.last4mobile && (A.p.mobile || '').length === 10) h += (String(A.p.mobile).slice(-4) === q.last4mobile) ? '<div class="ok">✓ Mobile number matches the card (last 4 digits)</div>' : '<div class="warn">! The mobile number does not match the one registered on the card (ends ' + esc(q.last4mobile) + ')</div>';
    }
    return h;
  }
  function paintAqHint() { var el = $('aqHint'); if (el) el.innerHTML = aqHintHtml(); }
  function aqSheet(html, buttons) {
    return new Promise(function (resolve) {
      var o = document.createElement('div'); o.style.cssText = 'position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:14px';
      o.innerHTML = '<div style="background:var(--sheet);border-radius:24px;padding:18px;width:min(460px,100%);max-height:92vh;overflow:auto">' + html + '<div style="display:flex;gap:10px;margin-top:14px">' + buttons.map(function (b, i) { return '<button type="button" class="btn ' + (b.cls || 'soft') + '" data-i="' + i + '" style="flex:1"' + (b.dis ? ' disabled' : '') + '>' + esc(b.t) + '</button>'; }).join('') + '</div></div>';
      document.body.appendChild(o); o.addEventListener('click', function (e) { var b = e.target.closest('button[data-i]'); if (!b) return; o.remove(); resolve(+b.dataset.i); });
    });
  }
  async function scanAadhaar() {
    var T = window.AadhaarTools; if (!T) return toast('The Aadhaar reader is not loaded: reload the page.', true);
    var txt; try { txt = await T.scan({}); } catch (e) { return toast((e && e.message) || 'The scanner could not start', true); }
    if (!txt) return;
    var p, v;
    try { p = await T.parse(txt); v = await T.verify(p, S.me.certs || []); } catch (e) { return toast((e && e.message) || 'The QR could not be read', true); }
    var typed = String(A.p.aadhaar || ''), mism = typed.length === 12 && p.last4 && typed.slice(-4) !== p.last4;
    var mob = A.p.mobile && A.p.mobile.length === 10 && p.last4mobile ? (A.p.mobile.slice(-4) === p.last4mobile) : null;
    var row = function (l, val) { return val ? '<div style="display:flex;gap:10px;padding:5px 0;border-bottom:.5px solid var(--sep)"><span style="width:92px;flex:none;color:var(--label2);font-size:13px;font-weight:700">' + l + '</span><b style="flex:1;overflow-wrap:anywhere">' + esc(val) + '</b></div>' : ''; };
    var cls = v.state === 'VALID' ? 'ok' : v.state === 'INVALID' ? 'bad' : 'warn';
    var html = '<div style="font-size:20px;font-weight:800;margin-bottom:6px">Aadhaar QR read</div>'
      + '<div class="aqhint" style="margin:0 0 8px"><div class="' + cls + '">' + (v.state === 'VALID' ? '✓ ' : v.state === 'INVALID' ? '✗ ' : '! ') + esc(v.text) + (v.by ? ' (' + esc(v.by) + ')' : '') + '</div>'
      + (mism ? '<div class="bad">✗ The last 4 digits of the number typed (' + esc(typed.slice(-4)) + ') do not match this card (' + esc(p.last4) + ').</div>' : '') + (mob === false ? '<div class="warn">! The mobile number typed does not match the one on the card (ends ' + esc(p.last4mobile) + ').</div>' : '') + (mob === true ? '<div class="ok">✓ Mobile number matches the card</div>' : '') + '</div>'
      + row('Name', p.name) + row('Date of birth', p.dob ? IC.fmtDate(p.dob) : (p.yob ? 'Year ' + p.yob : '')) + row('Gender', p.gender) + row('Address', p.address) + row('Aadhaar no.', p.kind === 'XML' ? p.aadhaar : 'ending ' + p.last4)
      + '<div style="color:var(--label2);font-size:12.5px;padding-top:8px">The Aadhaar number itself is not inside a Secure QR: type it in the form. Take the card with the holder&#39;s consent.</div>';
    var pick = await aqSheet(html, [{ t: 'Cancel' }, { t: 'Fill the form', cls: 'primary', dis: !!mism || v.state === 'INVALID' }]);
    if (pick !== 1) return;
    collect();
    var st = PIN.on ? PIN.states : ddList('state'), stM = st.filter(function (x) { return up(x) === up(String(p.state || '').replace(/^THE\s+/i, '')); })[0], ct = ddList('city'), ctM = ct.filter(function (x) { return up(x) === up(p.city); })[0];
    A.p.name = p.name || A.p.name; if (p.dob) A.p.dob = p.dob; if (p.gender) A.p.gender = p.gender; if (p.address) A.p.address = p.address;
    if (stM) A.p.state = stM; if (ctM) A.p.city = ctM; else if ((PIN.on || !ct.length) && p.city) A.p.city = p.city;
    if (p.district) A.p.district = up(p.district);
    if (/^\d{6}$/.test(p.pincode || '')) { A.p.pincode = p.pincode; PIN.last = ''; if (PIN.on) pinTyped(p.pincode); }
    if (p.kind === 'XML' && p.aadhaar && !A.p.aadhaar) A.p.aadhaar = p.aadhaar;
    A.aqr = { state: v.state, kind: p.kind, last4: p.last4, name: p.name, dob: p.dob || '', last4mobile: p.last4mobile || '', by: v.by || '', at: new Date().toISOString(), scannedBy: S.me.name || '' };
    repaintForm(); toast(v.state === 'VALID' ? 'Filled from the Aadhaar QR (signature verified)' : 'Filled from the Aadhaar QR');
  }
  /* Admin: the UIDAI certificate(s) that the signature is checked against */
  function paintCerts() {
    var cs = S.me.certs || [];
    setBody('<div class="note">The Aadhaar Secure QR is signed by UIDAI. Download UIDAI&#39;s public certificate (a .cer / .pem file for offline Aadhaar verification, from the Developer / Data &amp; Downloads section of uidai.gov.in) and load it here once. Only the public key is kept. If UIDAI issues a newer certificate, load that one too: all loaded certificates are tried.</div>'
      + '<div class="res" style="margin-top:12px">' + (cs.length ? cs.map(function (c, i) { return '<div class="emp" style="cursor:default"><span class="t"><b>' + esc(c.name || 'Certificate ' + (i + 1)) + '</b><span>valid ' + esc(c.notBefore || '?') + ' to ' + esc(c.notAfter || '?') + '</span></span><button type="button" class="btn sm red" data-act="certdel" data-i="' + i + '">Remove</button></div>'; }).join('') : '<div class="more">No certificate loaded yet: the QR can be read, but its signature is not checked.</div>') + '</div>'
      + '<div style="margin-top:14px;display:grid;gap:10px"><button type="button" class="btn primary block" data-act="certadd">+ Load a certificate file</button>'
      + '<button type="button" class="btn soft block" data-act="certscan">📷 Scan an Aadhaar QR to test the certificate</button></div>'
      + '<div style="color:var(--label2);font-size:12.5px;padding:8px 2px">Scan any Aadhaar card QR here: it shows what the card says and whether UIDAI&#39;s signature matches the loaded certificate(s). Nothing is saved.</div>');
    setFoot('');
  }
  /* the same scanner, only to TRY the certificate on a card (nothing is filled or saved) */
  async function testScan() {
    var T = window.AadhaarTools; if (!T) return toast('The Aadhaar reader is not loaded: reload the page.', true);
    var txt; try { txt = await T.scan({ title: 'Scan an Aadhaar QR (test)' }); } catch (e) { return toast((e && e.message) || 'The scanner could not start', true); }
    if (!txt) return;
    var p, v; try { p = await T.parse(txt); v = await T.verify(p, S.me.certs || []); } catch (e) { return toast((e && e.message) || 'The QR could not be read', true); }
    var row = function (l, val) { return val ? '<div style="display:flex;gap:10px;padding:5px 0;border-bottom:.5px solid var(--sep)"><span style="width:92px;flex:none;color:var(--label2);font-size:13px;font-weight:700">' + l + '</span><b style="flex:1;overflow-wrap:anywhere">' + esc(val) + '</b></div>' : ''; };
    var cls = v.state === 'VALID' ? 'ok' : v.state === 'INVALID' ? 'bad' : 'warn';
    await aqSheet('<div style="font-size:20px;font-weight:800;margin-bottom:6px">Certificate test</div><div class="aqhint" style="margin:0 0 8px"><div class="' + cls + '">' + (v.state === 'VALID' ? '✓ ' : v.state === 'INVALID' ? '✗ ' : '! ') + esc(v.text) + (v.by ? ' (' + esc(v.by) + ')' : '') + '</div></div>'
      + row('Type', p.kind === 'SECURE' ? 'Secure QR ' + (p.version || '') : 'Older XML QR') + row('Name', p.name) + row('Date of birth', p.dob ? IC.fmtDate(p.dob) : (p.yob ? 'Year ' + p.yob : '')) + row('Gender', p.gender) + row('Address', p.address) + row('Aadhaar no.', p.kind === 'XML' ? p.aadhaar : 'ending ' + p.last4),
      [{ t: 'Close', cls: 'primary' }]);
  }
  async function saveCerts(list, why) {
    var pin = await askPin(why || 'Type your own PIN to save the certificate list.'); if (!pin) return false;
    try { await rpc('ed_aadhaar_certs_save', { p_pin: pin, p_certs: list }); S.me.certs = list; toast('Saved'); paintCerts(); return true; }
    catch (e) { toast(errText(e), true); return false; }
  }
  function addCert() {
    var i = document.createElement('input'); i.type = 'file'; i.accept = '.cer,.crt,.pem,.der'; i.style.display = 'none'; i.setAttribute('data-native', '');
    i.addEventListener('change', async function () {
      var f = i.files && i.files[0]; i.remove(); if (!f) return;
      try { var c = window.AadhaarTools.certFromFile(await f.arrayBuffer()); c.name = f.name.replace(/\.[^.]+$/, ''); await saveCerts((S.me.certs || []).concat([c])); }
      catch (e) { toast((e && e.message) || 'That file is not a certificate', true); }
    });
    document.body.appendChild(i); i.click();
  }
  async function openAdd() {
    await loadDd();
    if (!S.classes) { try { var b = await rpc('hr_bootstrap'); S.classes = (b.classes || []).map(function (c) { return c.code; }).filter(Boolean); if (!S.classes.length) S.classes = null; } catch (e) { S.classes = null; } }
    A = newForm(); push({ title: 'New employee · ' + S.unit, full: true, render: paintAdd });
  }
  function repaintForm() { if (A && A.edit) paintEdit(); else paintAdd(); }   // A.edit = the short form; A.isEdit = the full five steps
  /* the employee's own photo: the phone's NORMAL camera (front camera, no wide / passport frame; 2026-12-20 the passport-frame camera was removed here) */
  function livePhoto(key) { pickFile(key, 'user'); }
  function pickFile(key, cam) {
    var i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*';
    if (cam) i.setAttribute('capture', cam); i.setAttribute('data-up', key === 'photo' ? 'ed-photo' : 'ed-aadhaar'); i.style.display = 'none';
    i.addEventListener('change', async function () {
      var f = i.files && i.files[0]; i.remove(); if (!f) return;
      var raw = await new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { res(String(fr.result)); }; fr.readAsDataURL(f); });
      var d = await downscale(raw, 1000, 0.82); if (!d) return toast('That picture could not be read', true);
      collect(); A.photos[key] = d; repaintForm();
    });
    document.body.appendChild(i); i.click();
  }
  async function saveEmployee() {
    collect();
    for (var i = 0; i < STEPS.length; i++) { var err = stepError(i); if (err) { A.step = i; paintAdd(); toast(err, true); return; } }
    var btns = [].slice.call(document.querySelectorAll('[data-act="asave"]')), btn = btns[btns.length - 1]; btns.forEach(function (b) { b.disabled = true; }); if (btn) btn.textContent = 'Saving…';
    try {
      var up1 = async function (key) { var v = A.photos[key]; if (!v) return ''; if (window.sarvIsPhotoLink && window.sarvIsPhotoLink(v)) return v; var l = window.sarvPhotoUpload ? await window.sarvPhotoUpload(v, 'hr-employee') : null; return l || v; };
      var ph = await up1('photo'), af = await up1('aadhaar_front'), ab = await up1('aadhaar_back');
      var p = Object.assign({}, A.p); p.emp_code = up(p.emp_code);
      p.extra = Object.assign({}, A.extra || {}, { reporting_to: A.reporting_to || '', photo: ph, aadhaar_front: af, aadhaar_back: ab, nominees: A.noms, district: p.district || '', pincode: p.pincode || '' });
      delete p.district; delete p.pincode;   // not hr_employees columns: kept in extra
      if (A.aqr) p.extra.aadhaar_qr = A.aqr;
      var st = (A.sal.duty !== '' && A.sal.duty != null) ? { effective_from: A.sal.from, duty_hours: A.sal.duty, monthly_salary: A.sal.sal } : null;
      var r = await rpc('hr_save_employee', { p_emp: p, p_structure: st });
      toast('Saved ' + (r.emp_code || p.emp_code));
      var wasEdit = A.isEdit; A = null;
      if (wasEdit) { await loadAll(); S.photos.clear(); S.stack.pop(); show(); } else { S.stack = []; await loadAll(); S.photos.clear(); openMenu(); }
    } catch (e) { toast(errText(e), true); btns.forEach(function (x) { x.disabled = false; }); if (btn) btn.textContent = A && A.isEdit ? 'Save changes' : 'Save employee'; }
  }

  /* ── 6b. EDIT AN EMPLOYEE (HR / Admin / GM: the server checks it again in ed_save) ──
     Only the details shown in this app are edited here; salary, bank, Aadhaar, PF / ESI and nominees stay in HR & Payroll. */
  var EDIT_KEYS = ['name', 'father_name', 'gender', 'religion', 'dob', 'mobile', 'city', 'state', 'district', 'pincode', 'address', 'status', 'doj', 'doe', 'department', 'sub_department', 'designation', 'unit', 'emp_category', 'emp_type', 'lwf_id', 'shift_from', 'shift_to'];
  var FULL_KEYS = ['emp_code', 'name', 'father_name', 'gender', 'religion', 'dob', 'mobile', 'aadhaar', 'pan', 'address', 'city', 'state', 'status', 'doj', 'doe', 'department', 'sub_department', 'designation', 'unit', 'lwf_id', 'salary_class', 'emp_category', 'emp_type', 'shift_from', 'shift_to', 'pf_flag', 'esi_flag', 'welfare_flag', 'uan', 'esic_no', 'bank_name', 'bank_ac', 'ifsc', 'remarks'];
  /* EDIT = the SAME five steps as a new employee, filled from the HR & Payroll record (hr_employee_detail) and saved by hr_save_employee, so every HR rule and right is the same.
     A login without the HR Employees right cannot read that record: it gets the shorter form below (ed_save). */
  async function openEditFull(code) {
    await loadDd();
    if (!S.classes) { try { var b = await rpc('hr_bootstrap'); S.classes = (b.classes || []).map(function (c) { return c.code; }).filter(Boolean); if (!S.classes.length) S.classes = null; } catch (e) { S.classes = null; } }
    var d = await rpc('hr_employee_detail', { p_code: code }), e = d && d.employee; if (!e) throw new Error('NOT_FOUND');
    var ex = (e.extra && typeof e.extra === 'object') ? e.extra : {}, p = {};
    FULL_KEYS.forEach(function (k) { var v = e[k]; p[k] = (k === 'pf_flag' || k === 'esi_flag' || k === 'welfare_flag') ? !!v : (v == null ? '' : String(v)); });
    ['dob', 'doj', 'doe'].forEach(function (k) { p[k] = p[k].slice(0, 10); }); ['shift_from', 'shift_to'].forEach(function (k) { p[k] = p[k].slice(0, 5); });
    p.district = String(ex.district || ''); p.pincode = String(ex.pincode || '');
    var cur = '', best = null; (d.structures || []).forEach(function (x) { if (!best || String(x.effective_from) > String(best.effective_from)) best = x; });
    if (best) cur = '₹' + Number(best.monthly_salary || 0).toLocaleString('en-IN') + ' for ' + best.duty_hours + ' hrs / day from ' + String(best.effective_from).slice(0, 7);
    A = { isEdit: true, code: p.emp_code, step: 0, p: p, orig: clone(p), extra: ex, curSal: cur,
      photos: { photo: ex.photo || '', aadhaar_front: ex.aadhaar_front || '', aadhaar_back: ex.aadhaar_back || '' },
      noms: Array.isArray(ex.nominees) ? ex.nominees.map(function (n) { return { name: n.name || '', relation: n.relation || '', contact: n.contact || '', aadhaar: n.aadhaar || '' }; }) : [],
      sal: { from: '', duty: '', sal: '' }, reporting_to: ex.reporting_to || '' };
    push({ title: 'Edit · ' + (p.name || code), full: true, render: paintAdd });
  }
  async function openEdit(code) {
    try { toast('Opening…'); await openEditFull(code); return; }
    catch (e0) { toast('The full HR record could not be opened (' + errText(e0) + '): the short edit form is shown.'); }
    try {
      await loadDd();
      var d = await rpc('ed_one', { p_code: code }), r = d.row || {}, p = {};
      EDIT_KEYS.forEach(function (k) { var v = r[k]; p[k] = v == null ? '' : String(v); });
      ['dob', 'doj', 'doe'].forEach(function (k) { p[k] = p[k].slice(0, 10); }); ['shift_from', 'shift_to'].forEach(function (k) { p[k] = p[k].slice(0, 5); });
      p.emp_code = r.emp_code || code;
      A = { edit: true, code: p.emp_code, p: p, orig: clone(p), photos: { photo: r.photo || '' }, origPhoto: r.photo || '', noms: [], sal: {}, reporting_to: '' };
      push({ title: 'Edit · ' + (r.name || code), full: true, render: paintEdit });
    } catch (e) { toast(errText(e), true); }
  }
  function paintEdit() {
    setBody('<div class="note">Employee Code <b>' + esc(A.code) + '</b> cannot be changed. Salary, bank, Aadhaar, PF / ESI and nominee details are changed in HR &amp; Payroll.</div>'
      + phBox('photo', 'Employee photo', 'user', true)
      + '<div class="fgrid">' + inp('name', 'Name', { req: 1 }) + inp('father_name', 'Father name') + inp('gender', 'Gender', { type: 'select', opts: [['', ''], 'MALE', 'FEMALE', 'OTHER'] })
      + inp('religion', 'Religion', { type: 'dd' }) + inp('dob', 'Date of birth', { type: 'date' }) + inp('mobile', 'Mobile', { type: 'text', mode: 'numeric', len: 10, ph: '10 digits' })
      + inp('address', 'Address') + addrHtml() + '</div>'
      + '<div class="fsec">Job</div><div class="fgrid">' + inp('status', 'Status', { type: 'select', opts: ['ACTIVE', 'IN-ACTIVE', 'HOLD', 'LEFT'] }) + inp('doj', 'Date of joining', { type: 'date' }) + inp('doe', 'Date of exit', { type: 'date' })
      + inp('department', 'Department', { type: 'dd' }) + inp('sub_department', 'Sub department', { type: 'dd', list: subOpts(A.p.department) }) + inp('designation', 'Designation', { type: 'dd', list: desigOpts(A.p.department, A.p.sub_department) })
      + inp('unit', 'Unit', { type: 'dd', list: ['UNIT-1', 'UNIT-2'] }) + inp('lwf_id', 'LWF ID') + inp('emp_category', 'Casual / On roll', { type: 'select', opts: [['ON ROLL', 'On Roll'], ['CASUAL', 'Casual']] })
      + inp('emp_type', 'Type', { type: 'select', opts: [['COMPANY', 'Company'], ['CONTRACTOR', 'Contractor']] }) + inp('shift_from', 'Shift from', { type: 'time' }) + inp('shift_to', 'Shift to', { type: 'time' }) + '</div>');
    setFoot('<button type="button" class="btn primary" data-act="esave" style="flex:1">Save changes</button>');
    pinPrime();
  }
  async function saveEdit() {
    collect();
    var p = A.p, e = '';
    if (!String(p.name || '').trim()) e = 'Name is required.';
    if (!e && window.EmpRules) ['father_name', 'gender', 'religion', 'dob', 'mobile', 'address', 'city', 'state', 'doj', 'doe', 'department', 'sub_department', 'designation', 'unit', 'lwf_id', 'shift_from', 'shift_to'].forEach(function (k) {
      if (!e && rq_(k) && !String(p[k] == null ? '' : p[k]).trim()) e = EmpRules.label(k) + ' is required.'; });   // the Admin's "Mandatory · New + Update" boxes
    if (!e && rq_('photo') && !A.photos.photo) e = 'Employee photo is required.';
    if (e) { /* stopped above */ }
    else if (p.mobile && !/^\d{10}$/.test(p.mobile)) e = 'Mobile must be exactly 10 digits.';
    else if (p.pincode && p.pincode !== A.orig.pincode && !/^\d{6}$/.test(p.pincode)) e = 'PIN code must be exactly 6 digits.';
    ['department', 'sub_department', 'designation'].forEach(function (k) {
      if (e || !p[k] || p[k] === A.orig[k]) return; var l = k === 'department' ? ddList(k) : k === 'sub_department' ? subOpts(p.department) : desigOpts(p.department, p.sub_department);
      if (l.length && l.indexOf(p[k]) < 0) e = k.replace('_', ' ') + ' "' + p[k] + '" is not in the Dropdown Master list.';
    });
    if (e) return toast(e, true);
    var chg = {}, n = 0; EDIT_KEYS.forEach(function (k) { if (String(p[k] || '') !== String(A.orig[k] || '')) { chg[k] = p[k]; n++; } });
    var photoChanged = A.photos.photo !== A.origPhoto;
    if (!n && !photoChanged) return toast('Nothing was changed.');
    var btn = document.querySelector('[data-act="esave"]'); if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    try {
      if (photoChanged) {
        var v = A.photos.photo, link = v;
        if (v && !(window.sarvIsPhotoLink && window.sarvIsPhotoLink(v)) && window.sarvPhotoUpload) link = (await window.sarvPhotoUpload(v, 'hr-employee')) || v;
        chg.photo = link || '';
      }
      await rpc('ed_save', { p_code: A.code, p_emp: chg });
      toast('Saved ' + A.code); var code = A.code; A = null; S.photos.delete(S.unit + '|' + code);
      await loadAll(); S.stack.pop(); show();
    } catch (er) { toast(errText(er), true); if (btn) { btn.disabled = false; btn.textContent = 'Save changes'; } }
  }

  /* ── 7. ID CARD TEMPLATES (Admin) ──────────────────────────────────────── */
  var E = null;   // {cfg, tid, emp, sel (the slot being edited), step (mm of one arrow press)}
  function ov(tid) { E.cfg.tpl = E.cfg.tpl || {}; var o = E.cfg.tpl[tid] = E.cfg.tpl[tid] || {}; o.pal = o.pal || {}; o.slots = o.slots || {}; return o; }
  function slotVal(spec, sid, k) { return spec.slots[sid][k]; }
  var COLS = [['t', 'Text'], ['t2', 'Muted'], ['p', 'Primary'], ['a', 'Accent'], ['#ffffff', 'White'], ['#000000', 'Black']];
  function previewSvg() { var spec = IC.resolve(E.tid, E.cfg); return IC.svg(spec, E.emp, { photo: S.photos.get(pk(E.emp)) || '', logo: S.logo || '' }, 'ed', { sel: E.sel || '' }); }
  function repaintPreview() { var p = $('edPv'); if (p) p.innerHTML = previewSvg(); }
  function slotHtml(spec, sid) {
    var s = spec.slots[sid], nm = IC.SLOT_NAMES[sid] || sid, num = function (k, l, st) { return '<div><label>' + l + '</label><input class="inp" type="number" step="' + (st || 0.1) + '" data-e="' + sid + '|' + k + '" value="' + esc(s[k] == null ? '' : s[k]) + '"></div>'; };
    var h = '<details class="slot" data-sid="' + sid + '"' + (E.sel === sid ? ' open' : '') + '><summary><input type="checkbox" data-e="' + sid + '|on" ' + (s.on === false ? '' : 'checked') + ' onclick="event.stopPropagation()"><span>' + esc(nm) + '</span></summary><div class="sb">';
    var pb = function (act, d, t) { return '<button type="button" class="btn sm soft" data-act="' + act + '" data-s="' + sid + '" data-d="' + d + '">' + t + '</button>'; };
    h += '<div class="full"><label>Move &amp; size (or drag it on the card)</label><div class="padrow">' + pb('nudge', 'l', '◀') + pb('nudge', 'u', '▲') + pb('nudge', 'd', '▼') + pb('nudge', 'r', '▶')
      + pb('grow', '-1', s.t === 'text' ? 'A−' : '− Smaller') + pb('grow', '1', s.t === 'text' ? 'A+' : '+ Bigger') + (s.t === 'text' ? '' : pb('centre', 'x', '↔ Centre')) + '</div></div>';
    if (s.t === 'text') {
      h += '<div class="full"><label>Employee Master data shown here</label><select class="inp" data-e="' + sid + '|field">' + IC.FIELDS.map(function (f) { return '<option value="' + f.k + '"' + (f.k === s.field ? ' selected' : '') + '>' + esc(f.l) + '</option>'; }).join('') + '</select></div>';
      if (s.field === '_text') h += '<div class="full"><label>Text</label><input class="inp" data-e="' + sid + '|text" value="' + esc(s.text || '') + '"></div>';
      h += '<div><label>Label before it</label><input class="inp" data-e="' + sid + '|label" value="' + esc(s.label || '') + '" placeholder="e.g. Dept."></div>'
        + num('lw', 'Label width (mm, 0 = none)') + num('size', 'Text size (mm)') + num('x', 'X (mm)') + num('y', 'Y (mm)') + num('w', 'Max width (mm)')
        + '<div><label>Align</label><select class="inp" data-e="' + sid + '|align">' + [['l', 'Left'], ['c', 'Centre'], ['r', 'Right']].map(function (a) { return '<option value="' + a[0] + '"' + (s.align === a[0] ? ' selected' : '') + '>' + a[1] + '</option>'; }).join('') + '</select></div>'
        + '<div><label>Colour</label><select class="inp" data-e="' + sid + '|color">' + COLS.map(function (c) { return '<option value="' + c[0] + '"' + (s.color === c[0] ? ' selected' : '') + '>' + c[1] + '</option>'; }).join('') + '</select></div>'
        + '<div><label>Capitals</label><select class="inp" data-e="' + sid + '|upper"><option value="1"' + (s.upper ? ' selected' : '') + '>Yes</option><option value="0"' + (s.upper ? '' : ' selected') + '>As saved</option></select></div>'
        + '<div><label>Long text</label><select class="inp" data-e="' + sid + '|wrap"><option value="0"' + (s.wrap ? '' : ' selected') + '>Shrink to one line</option><option value="1"' + (s.wrap ? ' selected' : '') + '>Wrap to the next line</option></select></div>'
        + num('lines', 'Max lines when wrapped', 1);
    } else {
      h += num('x', 'X (mm)') + num('y', 'Y (mm)') + num('w', 'Width (mm)') + num('h', 'Height (mm)');
      if (s.t === 'logo') h += '<div class="full"><label>Box behind the logo</label><select class="inp" data-e="' + sid + '|bg"><option value="white"' + (s.bg === 'none' ? '' : ' selected') + '>White box</option><option value="none"' + (s.bg === 'none' ? ' selected' : '') + '>No box (transparent logo)</option></select></div>';
    }
    return h + '</div></details>';
  }
  function paintEd() {
    var spec = IC.resolve(E.tid, E.cfg), pal = spec.pal, c = E.cfg;
    var order = ['company', 'logo', 'photo', 'name', 'emp_code', 'department', 'sub_department', 'designation', 'dob', 'mobile', 'unit'].filter(function (k) { return spec.slots[k]; });
    setBody('<div class="ed"><div class="pv"><div class="cardwrap"><div class="idc" id="edPv">' + previewSvg() + '</div></div>'
      + '<div class="hintline">Drag the photo, logo or any text on the card with your finger / mouse, or use the arrows under it. Arrow step:</div><div class="stepchips" id="edSteps">' + [0.2, 0.5, 1, 2].map(function (v) { return '<button type="button" class="chip" data-act="estep" data-v="' + v + '" aria-pressed="' + ((E.step || 0.5) === v) + '">' + v + ' mm</button>'; }).join('') + '</div>'
      + '<div class="fg"><label>Preview with</label><select class="inp" id="edEmp" data-iosdd-search>' + unitRows().slice(0, 300).map(function (r) { return '<option value="' + esc(r.emp_code) + '"' + (r.emp_code === E.emp.emp_code ? ' selected' : '') + '>' + esc(r.name) + ' (' + esc(r.emp_code) + ')</option>'; }).join('') + '</select></div></div>'
      + '<div><div class="fg"><label>Template</label><select class="inp" id="edTpl">' + IC.ORDER.map(function (id) { return '<option value="' + id + '"' + (id === E.tid ? ' selected' : '') + '>' + id + ' · ' + esc(IC.TEMPLATES[id].name) + '</option>'; }).join('') + '</select></div>'
      + '<div class="fgrid"><div class="fg"><label>Default template for everyone</label><select class="inp" id="edDef">' + IC.ORDER.map(function (id) { return '<option value="' + id + '"' + (id === (c.def || 'T01') ? ' selected' : '') + '>' + id + ' · ' + esc(IC.TEMPLATES[id].name) + '</option>'; }).join('') + '</select></div>'
      + '<div class="fg"><label>Company name on the card</label><input class="inp" id="edCo" value="' + esc(c.company || 'Sarv India Home Furnishing') + '"></div></div>'
      + '<div class="fsec">Colours of this template</div><div class="pal">' + [['p', 'Primary'], ['a', 'Accent'], ['bg', 'Card background'], ['t', 'Text'], ['t2', 'Muted text']].map(function (x) { return '<div><label>' + x[1] + '</label><input type="color" data-pal="' + x[0] + '" value="' + esc(pal[x[0]]) + '"></div>'; }).join('') + '</div>'
      + '<div class="fsec">What shows where (tap a line to open it)</div>' + order.map(function (sid) { return slotHtml(spec, sid); }).join('')
      + '<div class="note" style="margin-top:14px">The Unit (UNIT-1 / UNIT-2) of the employee is written at the bottom of the card. The company name and the unit come from here; the rest comes from the Employee Master (HR &amp; Payroll).</div></div></div>');
    setFoot('<button type="button" class="btn soft" data-act="edreset">Reset this template</button><button type="button" class="btn primary" data-act="edsave" style="flex:1">Save (Admin PIN)</button>');
  }
  /* arrows, size buttons and dragging on the card: they write the same x / y / w / h / size the boxes below show */
  function r2(v) { return Math.round(v * 100) / 100; }
  function slotOf(sid) { return IC.resolve(E.tid, E.cfg).slots[sid]; }
  function setSlot(sid, o2) { var o = ov(E.tid); o.slots[sid] = Object.assign(o.slots[sid] || {}, o2); E.sel = sid; repaintPreview(); syncInputs(sid); }
  function syncInputs(sid) {
    var s = slotOf(sid); if (!s) return;
    document.querySelectorAll('[data-e^="' + sid + '|"]').forEach(function (el) {
      var k = el.dataset.e.split('|')[1]; if (el.type === 'checkbox' || el.tagName === 'SELECT' || s[k] == null) return; if (document.activeElement !== el) el.value = r2(s[k]);
    });
  }
  function nudge(sid, d) {
    var s = slotOf(sid), st = E.step || 0.5, x = Number(s.x) || 0, y = Number(s.y) || 0;
    if (d === 'l') x -= st; else if (d === 'r') x += st; else if (d === 'u') y -= st; else y += st;
    setSlot(sid, { x: r2(x), y: r2(y) });
  }
  function grow(sid, dir) {
    var s = slotOf(sid), st = E.step || 0.5;
    if (s.t === 'text') return setSlot(sid, { size: r2(Math.max(1, (Number(s.size) || 3) + dir * 0.1 * Math.max(1, st * 2))) });
    var w = Number(s.w) || 10, h = Number(s.h) || 10, nw = Math.max(4, r2(w + dir * st * 2)), nh = r2(nw * h / w);
    setSlot(sid, { w: nw, h: nh, x: r2((Number(s.x) || 0) - (nw - w) / 2), y: r2((Number(s.y) || 0) - (nh - h) / 2) });
  }
  function centre(sid) { var s = slotOf(sid); setSlot(sid, { x: r2((IC.W - (Number(s.w) || 0)) / 2) }); }
  var DRAG = null;
  document.addEventListener('pointerdown', function (e) {
    if (!E) return; var g = e.target.closest && e.target.closest('#edPv [data-slot]'); if (!g) return;
    var sid = g.dataset.slot, sv = $('edPv').querySelector('svg'), rc = sv.getBoundingClientRect(), s = slotOf(sid);
    DRAG = { sid: sid, x0: e.clientX, y0: e.clientY, sx: Number(s.x) || 0, sy: Number(s.y) || 0, k: IC.W / rc.width, moved: false };
    E.sel = sid; var d = document.querySelector('details.slot[data-sid="' + sid + '"]'); if (d && !d.open) d.open = true;
    document.querySelectorAll('details.slot').forEach(function (x) { if (x !== d && x.open) x.open = false; });
    repaintPreview(); e.preventDefault();
  });
  document.addEventListener('pointermove', function (e) {
    if (!DRAG || !E) return; var dx = (e.clientX - DRAG.x0) * DRAG.k, dy = (e.clientY - DRAG.y0) * DRAG.k;
    if (!DRAG.moved && Math.abs(dx) + Math.abs(dy) < 0.3) return; DRAG.moved = true;
    setSlot(DRAG.sid, { x: r2(DRAG.sx + dx), y: r2(DRAG.sy + dy) });
  });
  ['pointerup', 'pointercancel'].forEach(function (ev) { document.addEventListener(ev, function () { DRAG = null; }); });
  function openEditor(code) {
    var rows = unitRows(), emp = rows.filter(function (r) { return r.emp_code === code; })[0] || rows[0] || { emp_code: '0000', name: 'Employee Name', unit: S.unit, department: 'DEPARTMENT', sub_department: 'SUB DEPARTMENT', designation: 'DESIGNATION', dob: '1990-01-01', mobile: '9999999999' };
    E = { cfg: clone(S.me.cfg || { v: 1 }), tid: defTpl(), emp: emp };
    E.cfg.v = 1;
    Promise.all([logoData(), photoOf(emp)]).then(function () { if (E) repaintPreview(); });
    push({ title: 'ID card templates', full: true, render: paintEd });
  }
  function askPin(why) {
    return new Promise(function (resolve) {
      var ov2 = document.createElement('div'); ov2.style.cssText = 'position:fixed;inset:0;z-index:70;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:18px';
      ov2.innerHTML = '<div style="background:var(--sheet);border-radius:24px;padding:20px;width:min(360px,100%)"><div style="font-size:20px;font-weight:800">Admin PIN</div><div style="color:var(--label2);padding:4px 0 12px">' + esc(why || 'Type your own PIN to save the templates.') + '</div>'
        + '<input class="inp" id="pinIn" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password" data-pin placeholder="PIN"><div style="display:flex;gap:10px;margin-top:14px"><button type="button" class="btn soft" id="pinNo" style="flex:1">Cancel</button><button type="button" class="btn primary" id="pinOk" style="flex:1">Save</button></div></div>';
      document.body.appendChild(ov2); var i = ov2.querySelector('#pinIn'); setTimeout(function () { i.focus(); }, 50);
      var done = function (v) { ov2.remove(); resolve(v); };
      ov2.querySelector('#pinNo').onclick = function () { done(null); }; ov2.querySelector('#pinOk').onclick = function () { done(i.value.trim() || null); };
      i.addEventListener('keydown', function (e) { if (e.key === 'Enter') done(i.value.trim() || null); if (e.key === 'Escape') done(null); });
    });
  }
  async function saveCfg() {
    var pin = await askPin(); if (!pin) return;
    var b = document.querySelector('[data-act="edsave"]'); if (b) { b.disabled = true; b.textContent = 'Saving…'; }
    try {
      await rpc('ed_cfg_save', { p_pin: pin, p_cfg: E.cfg });
      S.me.cfg = clone(E.cfg); S.tpl = ''; try { localStorage.removeItem(K_TPL); } catch (e) { }
      toast('Templates saved'); pop();
    } catch (e) { toast(errText(e), true); if (b) { b.disabled = false; b.textContent = 'Save (Admin PIN)'; } }
  }

  /* ── events ────────────────────────────────────────────────────────────── */
  var qTimer = 0;
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-act]'); if (!a) return;
    var act = a.dataset.act;
    if (act === 'unit') pickUnit(a.dataset.u);
    else if (act === 'chunit') { S.unit = ''; try { localStorage.removeItem(K_UNIT); } catch (x) { } openUnit(); }
    else if (act === 'off') { S.showOff = !S.showOff; show(); }
    else if (act === 'search') openSearch();
    else if (act === 'list') openList();
    else if (act === 'add') openAdd();
    else if (act === 'tplpick') { S.tpl = a.dataset.t; write(K_TPL, S.tpl); var w = S.stack[S.stack.length - 1]; if (w) w.render(); }
    else if (act === 'tpls') openEditor('');
    else if (act === 'tpl-edit') openEditor(a.dataset.code);
    else if (act === 'card') openCard(a.dataset.code);
    else if (act === 'pdf') downloadPdf(a.dataset.code);
    else if (act === 'more') { S.lf.n += 120; paintList(true); }
    else if (act === 'lvclear') { S.lf = { q: '', dept: '', sub: '', des: '', n: 120 }; var q = $('lvq'); if (q) q.value = ''; paintList(false); }
    else if (act === 'cam') { collect(); if (a.dataset.key === 'photo') livePhoto('photo'); else pickFile(a.dataset.key, 'environment'); }
    else if (act === 'edit') openEdit(a.dataset.code);
    else if (act === 'aqr') { collect(); scanAadhaar(); }
    else if (act === 'formrules') { if (window.EmpRules) EmpRules.openAdmin(function (ok) { if (ok) toast('Form rules saved. They apply to the next form you open.'); }); }
    else if (act === 'aqcert') push({ title: 'Aadhaar QR certificate', render: paintCerts });
    else if (act === 'certadd') addCert();
    else if (act === 'certscan') testScan();
    else if (act === 'certdel') { var cl = (S.me.certs || []).slice(); cl.splice(+a.dataset.i, 1); saveCerts(cl, 'Type your own PIN to remove the certificate.'); }
    else if (act === 'esave') saveEdit();
    else if (act === 'gal') { collect(); pickFile(a.dataset.key, ''); }
    else if (act === 'anext') { collect(); var er = stepError(A.step); if (er) return toast(er, true); A.step++; paintAdd(); $('sbody').scrollTop = 0; }
    else if (act === 'aback') { collect(); A.step--; paintAdd(); }
    else if (act === 'asave') saveEmployee();
    else if (act === 'nomadd') { collect(); A.noms.push({ name: '', relation: '', contact: '', aadhaar: '' }); paintAdd(); }
    else if (act === 'nomdel') { collect(); A.noms.splice(+a.dataset.i, 1); paintAdd(); }
    else if (act === 'nudge') nudge(a.dataset.s, a.dataset.d);
    else if (act === 'grow') grow(a.dataset.s, +a.dataset.d);
    else if (act === 'centre') centre(a.dataset.s);
    else if (act === 'estep') { E.step = +a.dataset.v; document.querySelectorAll('#edSteps .chip').forEach(function (c) { c.setAttribute('aria-pressed', String(+c.dataset.v === E.step)); }); }
    else if (act === 'edreset') { delete (E.cfg.tpl || {})[E.tid]; paintEd(); }
    else if (act === 'edsave') saveCfg();
  });
  document.addEventListener('input', function (e) {
    var t = e.target;
    if ((t.id === 'f_aadhaar' || t.id === 'f_mobile') && A && !A.edit) { A.p[t.id.slice(2)] = t.value.trim(); paintAqHint(); }
    else if (t.id === 'f_pincode' && A) { var pv = t.value.replace(/\D/g, '').slice(0, 6); if (pv !== t.value) t.value = pv; A.p.pincode = pv; pinTyped(pv); }
    else if (t.id === 'sq') { S.sq = t.value; clearTimeout(qTimer); qTimer = setTimeout(paintSearch, 120); }
    else if (t.id === 'lvq') { S.lf.q = t.value; S.lf.n = 120; clearTimeout(qTimer); qTimer = setTimeout(function () { paintList(false); }, 150); }
    else if (t.dataset && t.dataset.e && E) {
      var p = t.dataset.e.split('|'), sid = p[0], k = p[1], o = ov(E.tid); o.slots[sid] = o.slots[sid] || {};
      var v = t.type === 'checkbox' ? t.checked : t.value;
      if (['x', 'y', 'w', 'h', 'size', 'lw', 'lines'].indexOf(k) >= 0) v = v === '' ? undefined : Number(v);
      if (k === 'upper' || k === 'wrap') v = v === '1'; if (k === 'on') v = !!t.checked;
      if (v === undefined) delete o.slots[sid][k]; else o.slots[sid][k] = v;
      repaintPreview();
    } else if (t.dataset && t.dataset.pal && E) { ov(E.tid).pal[t.dataset.pal] = t.value; repaintPreview(); }
    else if (t.id === 'edCo' && E) { E.cfg.company = t.value; repaintPreview(); }
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'fDept') { S.lf.dept = t.value; S.lf.n = 120; paintList(false); } else if (t.id === 'fSub') { S.lf.sub = t.value; S.lf.n = 120; paintList(false); } else if (t.id === 'fDes') { S.lf.des = t.value; S.lf.n = 120; paintList(false); }
    else if (t.dataset && t.dataset.pin && A) pinChange(t);
    else if (t.dataset && t.dataset.dd === 'department' && A) { collect(); A.p.sub_department = ''; A.p.designation = ''; repaintForm(); }
    else if (t.dataset && t.dataset.dd === 'sub_department' && A) { collect(); A.p.designation = ''; repaintForm(); }
    else if (t.id === 'edTpl' && E) { E.tid = t.value; paintEd(); }
    else if (t.id === 'edDef' && E) { E.cfg.def = t.value; }
    else if (t.id === 'edEmp' && E) { var r = byCode(t.value); if (r) { E.emp = r; photoOf(r).then(repaintPreview); repaintPreview(); } }
    else if (t.dataset && t.dataset.e && E && (t.tagName === 'SELECT') && t.dataset.e.split('|')[1] === 'field') { var o = ov(E.tid), sid = t.dataset.e.split('|')[0]; o.slots[sid] = o.slots[sid] || {}; o.slots[sid].field = t.value; paintEd(); }
  });
  $('shX').addEventListener('click', closeAll); $('scrim').addEventListener('click', function () { var w = S.stack[S.stack.length - 1]; if (w && !w.noClose) closeAll(); });
  $('shBack').addEventListener('click', pop);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.stack.length && !$('pinIn')) { var w = S.stack[S.stack.length - 1]; if (S.stack.length > 1) pop(); else if (!w.noClose) closeAll(); } });
  (function theme() {
    var btn = $('themeBtn'), root = document.documentElement, mq = matchMedia('(prefers-color-scheme: dark)'), hold = 0, held = false;
    var paintT = function (t) { root.setAttribute('data-theme', t); try { document.querySelector('meta[name="theme-color"]').content = t === 'dark' ? '#000000' : '#f2f2f7'; } catch (e) { } };
    btn.addEventListener('pointerdown', function () { held = false; hold = setTimeout(function () { held = true; try { localStorage.removeItem('sarv_theme'); } catch (e) { } paintT(mq.matches ? 'dark' : 'light'); toast('Theme follows this device'); }, 600); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) { btn.addEventListener(ev, function () { clearTimeout(hold); }); });
    btn.addEventListener('click', function () { if (held) return; var t = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('sarv_theme', t); } catch (e) { } paintT(t); });
  })();

  window.__ED = { S: S, openCard: openCard, A: function () { return A; }, E: function () { return E; } };
  (async function start() {
    try { var user = await SARV_GATE.boot({ url: SUPABASE_URL, key: SUPABASE_ANON, app: APP_KEY, label: 'Employee Data' }); if (!user) return; }
    catch (e) { console.error('[Employee Data] gate', e); return; }
    SB = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON, { auth: { persistSession: false }, global: { fetch: function (u, o) {
      o = o || {}; var h = new Headers(o.headers || {}); if (S.unit) h.set('x-hr-unit', S.unit === 'UNIT-1' ? 'U1' : 'U2'); o.headers = h; return fetch(u, o); } } });
    if (window.sarvSsoPrebootDone) window.sarvSsoPrebootDone();
    paintHome(); openUnit();
    try { if (window.EmpRules) await EmpRules.load(true); } catch (e) { /* the last copy on this device (or the built-in rules) is used */ }
    try { await loadAll(); } catch (e) { return; }
    if (S.stack.length === 1 && S.stack[0].noClose) S.stack[0].render();   // the unit buttons now show the counts
    paintHome();
  })();
})();
