/* hr-sheet.js (2026-12-25): HR & Payroll › Employees › SHEET EDIT = every employee of the page's unit in an Excel-like grid.
   Server: sql/HR_EMPLOYEE_BULK_EDIT_MIGRATION.sql (hr_employees_bulk_save); without it each changed employee is saved with
   hr_save_employee (slower, same rules).

   FUTURE PROOF: the columns are NOT written here. They come from the Employee form's own list EMP_FIELDS (hr-payroll.html), so a
   field added there (with its type: text / digits / pan / dd / select / class / check / date / time) appears in the sheet with the
   same editor and the same checks (hrFieldErr). The few columns that are not in EMP_FIELDS are the lines of HS_MORE below
   (salary, district, PIN code): a new one = one line there. A column that must never be changed here = one key in HS_LOCK.

   Excel keys: click / arrows / Tab / Enter / Home / End / PageUp / PageDown move; Shift + arrows or Shift + click select a range;
   typing or F2 / Enter / double-click edits (Esc cancels); Delete empties the selection; Ctrl+C / Ctrl+V copy and paste a block
   (from Excel too: a single value pastes into the whole selection); Ctrl+D fills the selection down from its first row;
   Ctrl+Z / Ctrl+Y undo / redo; Ctrl+S saves; Space ticks a check cell. Changed cells are yellow, wrong ones red (the reason in
   their tooltip); Save writes only the changed employees and the rows that pass the checks. Loaded after hr-payroll.html's script
   (shared top-level names: S, BOOT, EMP_FIELDS, ddList, hrFieldErr, rpc, toast, esc, dmy, monthLabel, HR_UNIT_LABEL ...). */
(function () {
  'use strict';
  // columns that are shown but never edited in the sheet: the identity (Emp. Code + Unit; a unit move is done on the employee form)
  var HS_LOCK = { emp_code: 'The Emp. Code is the employee: it is not changed here.', unit: 'Move an employee to the other unit from the employee form.' };
  // columns that are not fields of EMP_FIELDS: [key, label, type, options, section]
  var HS_MORE = [
    ['district', 'District', 'text', { extra: 1 }, 'Identity'],
    ['pincode', 'PIN code', 'digits', { len: 6, extra: 1 }, 'Identity'],
    ['duty_hours', 'Duty hours', 'num', { sal: 1, min: 1, max: 24, int: 1 }, 'Salary'],
    ['monthly_salary', 'Salary (month)', 'num', { sal: 1, min: 0, ph: 'Rs per month' }, 'Salary']
  ];
  // the INPUT FORMAT of a column, beyond its type: what may be typed (allow, one character), how many characters (max),
  // capitals (up) and the format shown as a placeholder (ph). A field that needs its own = one line here.
  var HS_FMT = {
    uan: { allow: /\d/, max: 12, ph: '12 digits' },
    esic_no: { allow: /\d/, max: 17, ph: '10 / 17 digits' },
    bank_ac: { allow: /\d/, max: 20, ph: 'Digits only' },
    ifsc: { allow: /[A-Za-z0-9]/, max: 11, up: 1, ph: 'ABCD0123456' },
    lwf_id: { ph: 'LWF ID' }
  };
  var K_COLS = 'hr_sheet_hidden_v1', K_W = 'hr_sheet_w_v1';
  /* The editor of each column follows its data type (fmtOf):
       date  = the DD/MM/YYYY box of date-dmy.js with its CALENDAR (opens by itself), typing DD/MM/YYYY also works
       time  = the browser's time box (HH:MM)
       num   = figures and one point only        digits = digits only, at most the field's length
       pan   = ABCDE1234F, capitals, 10           list = a dropdown (Gender, Status, Department, Salary Class ...)
       combo = text with suggestions (City / State: the PIN code master may give names the Dropdown Master lacks)
       check = ticked with a click / Space        text = free text
     The format is shown as a placeholder in the editor, in an empty cell and under the column name. */
  function fmtOf(c) {
    if (c._fmt) return c._fmt;
    var o = c.o, own = HS_FMT[c.k] || {}, f;
    if (PIN_RANK[c.k] != null && pinOn()) return (c._fmt = { kind: 'pin', ph: c.k === 'pincode' ? '6 digits' : 'Choose' });
    if (c.type === 'check') f = { kind: 'check', ph: 'Tick: click / Space' };
    else if (c.type === 'date') f = { kind: 'date', ph: 'DD/MM/YYYY' };
    else if (c.type === 'time') f = { kind: 'time', ph: 'HH:MM' };
    else if (c.type === 'num') f = { kind: 'num', allow: /[\d.]/, max: 12, ph: o.ph || (o.min != null && o.max != null ? o.min + ' to ' + o.max : 'Number') };
    else if (c.type === 'digits') f = { kind: 'digits', allow: /\d/, max: o.len || 20, ph: o.len ? o.len + ' digits' : 'Digits only' };
    else if (c.type === 'pan') f = { kind: 'pan', allow: /[A-Za-z0-9]/, max: 10, up: 1, ph: 'ABCDE1234F' };
    else if (c.type === 'select' || c.type === 'class') f = { kind: 'list', ph: 'Choose' };
    else if (c.type === 'dd') f = (c.k === 'city' || c.k === 'state') ? { kind: 'combo', ph: 'Type or choose' } : { kind: 'list', ph: 'Choose' };
    else f = { kind: 'text', ph: '' };
    Object.keys(own).forEach(function (k) { f[k] = own[k]; });
    if (own.allow && f.kind === 'text') f.kind = 'code';
    return (c._fmt = f);
  }

  var H = null;   // the open sheet
  function read(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  function up(v) { return String(v == null ? '' : v).trim().toUpperCase(); }

  /* ── columns ─────────────────────────────────────────────────────────────── */
  function cols() {
    var out = [], sec = '';
    EMP_FIELDS.forEach(function (f) {
      if (f.length === 1) { sec = f[0]; return; }
      out.push({ k: f[0], label: f[1], type: f[2] || 'text', opt: f[3], sec: sec, f: f });
    });
    HS_MORE.forEach(function (m) { out.push({ k: m[0], label: m[1], type: m[2], opt: m[3], sec: m[4], f: [m[0], m[1], m[2], m[3]], more: 1 }); });
    out.forEach(function (c) { c.lock = HS_LOCK[c.k] || ''; c.o = (c.opt && !Array.isArray(c.opt)) ? c.opt : {}; });
    // State, District, City, PIN code side by side, in that order, where the first of them stands
    var grp = PIN_KEYS.map(function (k) { return out.find(function (c) { return c.k === k; }); }).filter(Boolean);
    if (grp.length > 1) { var at = Math.min.apply(null, grp.map(function (c) { return out.indexOf(c); })); out = out.filter(function (c) { return grp.indexOf(c) < 0; }); out.splice.apply(out, [at, 0].concat(grp)); }
    return out;
  }
  function visibleCols() { var hid = H.hidden; return H.cols.filter(function (c) { return !hid[c.k] || c.k === 'emp_code' || c.k === 'name'; }); }

  /* ── values ──────────────────────────────────────────────────────────────── */
  function baseVal(e, c) {
    if (c.o.extra) { var x = (e.extra && typeof e.extra === 'object') ? e.extra : {}; return x[c.k] == null ? '' : x[c.k]; }
    var v = e[c.k];
    if (c.type === 'check') return !!v;
    if (v == null) return '';
    if (c.type === 'date') return String(v).slice(0, 10);
    if (c.type === 'time') return String(v).slice(0, 5);
    if (c.type === 'num') return v === '' ? '' : Number(v);
    return v;
  }
  function curVal(code, c) { var ed = H.edits[code]; if (ed && Object.prototype.hasOwnProperty.call(ed, c.k)) return ed[c.k]; return baseVal(H.base[code], c); }
  function same(a, b, c) {
    if (c.type === 'check') return !!a === !!b;
    if (c.type === 'num') return (a === '' || a == null ? '' : Number(a)) === (b === '' || b == null ? '' : Number(b));
    return up(a) === up(b);
  }
  // typed / pasted text -> the stored value (undefined = not readable: the cell is marked wrong)
  function parse(c, raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (c.type === 'check') { if (typeof raw === 'boolean') return raw; return /^(Y|YES|TRUE|1|✓|TICK|ON)$/i.test(s); }
    if (s === '') return '';
    if (c.type === 'date') {
      // a real date only (31/02 is refused); DD/MM/YYYY, DD-MM-YY, DD.MM.YYYY and YYYY-MM-DD are understood
      var m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})$/.exec(s), y, mo, dd;
      if (m) { y = +(m[3].length === 2 ? '20' + m[3] : m[3]); mo = +m[2]; dd = +m[1]; }
      else if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) { y = +m[1]; mo = +m[2]; dd = +m[3]; }
      else return undefined;
      if (!(mo >= 1 && mo <= 12 && dd >= 1 && dd <= new Date(y, mo, 0).getDate() && y >= 1900 && y <= 2100)) return undefined;
      return y + '-' + ('0' + mo).slice(-2) + '-' + ('0' + dd).slice(-2);
    }
    if (c.type === 'time') { var t = /^(\d{1,2})[:.]?(\d{2})?\s*(AM|PM)?$/i.exec(s); if (!t) return undefined; var h = +t[1], mi = +(t[2] || 0);
      if (/PM/i.test(t[3] || '') && h < 12) h += 12; if (/AM/i.test(t[3] || '') && h === 12) h = 0; if (h > 23 || mi > 59) return undefined;
      return ('0' + h).slice(-2) + ':' + ('0' + mi).slice(-2); }
    if (c.type === 'num') { var n = Number(s.replace(/[,\s₹]/g, '')); return isNaN(n) ? undefined : n; }
    if (c.type === 'digits') { var d = s.replace(/[\s\-.]/g, ''); if (/^\+91\d{10}$/.test(d)) d = d.slice(3); return /^\d+$/.test(d) ? d : undefined; }
    if (c.type === 'pan') return s.toUpperCase().replace(/[^A-Z0-9]/g, '');
    var hf = HS_FMT[c.k]; if (hf && hf.allow) { var t2 = s.replace(/[\s\-]/g, ''); if (t2.split('').some(function (ch) { return !hf.allow.test(ch); })) return undefined; return hf.up ? t2.toUpperCase() : t2; }
    if (c.type === 'select') { var opts = (c.opt || []).map(function (o) { return Array.isArray(o) ? o : [o, o]; });
      var hit = opts.find(function (o) { return up(o[0]) === up(s) || up(o[1]) === up(s); }); return hit ? hit[0] : up(s); }
    return up(s);
  }
  function show(c, v) {
    if (c.type === 'check') return v ? '✓' : '';
    if (v === '' || v == null) return '';
    if (c.type === 'date') return dmy(v);
    if (c.type === 'select') { var o = (c.opt || []).find(function (x) { return (Array.isArray(x) ? x[0] : x) === v; }); return o ? (Array.isArray(o) ? o[1] : o) : String(v); }
    if (c.type === 'num') return String(v);
    return String(v);
  }
  function copyText(c, v) { if (c.type === 'check') return v ? 'YES' : 'NO'; return show(c, v); }

  /* ── checks: the employee form's rules, per changed row ─────────────────── */
  function checkRow(code) {
    var e = H.base[code], ed = H.edits[code], er = {};
    delete H.errs[code];
    if (!ed || !Object.keys(ed).length) return;
    var p = {}; H.cols.forEach(function (c) { p[c.k] = curVal(code, c); });
    var keepOf = function (k) { var c = H.colMap[k]; return c ? up(baseVal(e, c)) : ''; };
    var dctx = HR_FORM_CTX.dept, sctx = HR_FORM_CTX.sub;
    HR_FORM_CTX.dept = up(p.department); HR_FORM_CTX.sub = up(p.sub_department);
    try {
      Object.keys(ed).forEach(function (k) {
        var c = H.colMap[k]; if (!c) return;
        if (ed[k] === undefined) { er[k] = c.label + ': not in the right format (' + (fmtOf(c).ph || 'see the column') + ').'; return; }
        var fm = fmtOf(c); if ((fm.kind === 'code' || fm.kind === 'digits') && fm.max && String(p[k] == null ? '' : p[k]).length > fm.max) { er[k] = c.label + ': at most ' + fm.max + ' characters.'; return; }
        if (c.more) {
          if (c.type === 'digits' && p[k] !== '' && !new RegExp('^\\d{' + c.o.len + '}$').test(p[k])) er[k] = c.label + ' must be exactly ' + c.o.len + ' digits.';
          if (c.type === 'num' && p[k] !== '') {
            if (c.o.int && !Number.isInteger(p[k])) er[k] = c.label + ' must be a whole number.';
            else if (c.o.min != null && p[k] < c.o.min) er[k] = c.label + ' must be ' + c.o.min + ' or more.';
            else if (c.o.max != null && p[k] > c.o.max) er[k] = c.label + ' must be at most ' + c.o.max + '.';
          }
          return;
        }
        var m = (typeof hrFieldErr === 'function') ? hrFieldErr(c.f, p, false, keepOf) : '';
        if (m) er[k] = m;
      });
      // the form's cross-field rules
      if ((ed.pf_flag !== undefined || ed.uan !== undefined) && p.pf_flag && !String(p.uan || '').trim()) er.uan = 'PF is ticked, so UAN No. is required.';
      if ((ed.esi_flag !== undefined || ed.esic_no !== undefined) && p.esi_flag && !String(p.esic_no || '').trim()) er.esic_no = 'ESI is ticked, so ESIC No. is required.';
      if ((Object.prototype.hasOwnProperty.call(ed, 'duty_hours') || Object.prototype.hasOwnProperty.call(ed, 'monthly_salary')) && (p.duty_hours === '' || p.monthly_salary === ''))
        er[p.duty_hours === '' ? 'duty_hours' : 'monthly_salary'] = 'Duty hours and Salary go together: fill both.';
      if (p.doj && p.doe && p.doe < p.doj && (ed.doj !== undefined || ed.doe !== undefined)) er.doe = 'Date of Exit is before the Date of Joining.';
    } finally { HR_FORM_CTX.dept = dctx; HR_FORM_CTX.sub = sctx; }
    if (Object.keys(er).length) H.errs[code] = er;
  }

  /* ── setting values (one undo step per action) ──────────────────────────── */
  function setCell(code, c, v, step) {
    if (c.lock) return false;
    var old = curVal(code, c);
    if (v !== undefined && same(old, v, c)) return false;
    var ed = H.edits[code] || (H.edits[code] = {});
    var had = Object.prototype.hasOwnProperty.call(ed, c.k), was = ed[c.k];
    if (v !== undefined && same(baseVal(H.base[code], c), v, c)) delete ed[c.k]; else ed[c.k] = v;
    if (!Object.keys(ed).length) delete H.edits[code];
    step.push({ code: code, k: c.k, had: had, was: was });
    return true;
  }
  function commitStep(step) {
    if (!step.length) return;
    H.undo.push(step); if (H.undo.length > 200) H.undo.shift(); H.redo = [];
    var rows = {}; step.forEach(function (s) { rows[s.code] = 1; });
    Object.keys(rows).forEach(checkRow);
    paintCells(step.map(function (s) { return [s.code, s.k]; })); paintBar();
  }
  function undoRedo(redo) {
    var st = (redo ? H.redo : H.undo).pop(); if (!st) return;
    var back = [];
    st.slice().reverse().forEach(function (s) {
      var ed = H.edits[s.code] || (H.edits[s.code] = {});
      back.push({ code: s.code, k: s.k, had: Object.prototype.hasOwnProperty.call(ed, s.k), was: ed[s.k] });
      if (s.had) ed[s.k] = s.was; else delete ed[s.k];
      if (!Object.keys(ed).length) delete H.edits[s.code];
    });
    (redo ? H.undo : H.redo).push(back);
    var rows = {}; st.forEach(function (s) { rows[s.code] = 1; }); Object.keys(rows).forEach(checkRow);
    paintCells(st.map(function (s) { return [s.code, s.k]; })); paintBar();
  }

  /* ── rows on screen (filters) ───────────────────────────────────────────── */
  function rowsShown() {
    var q = up(H.f.q).split(/\s+/).filter(Boolean);
    return Object.keys(H.base).filter(function (code) {
      var e = H.base[code];
      if (H.f.dept && up(curVal(code, H.colMap.department)) !== H.f.dept) return false;
      if (H.f.status && up(curVal(code, H.colMap.status)) !== H.f.status) return false;
      if (H.f.only === 'changed' && !H.edits[code]) return false;
      if (H.f.only === 'errors' && !H.errs[code]) return false;
      if (q.length) { var hay = up([e.emp_code, e.name, e.father_name, e.department, e.sub_department, e.designation, e.mobile, e.city].join(' '));
        if (!q.every(function (w) { return hay.indexOf(w) >= 0; })) return false; }
      return true;
    }).sort(function (a, b) { return (/^\d+$/.test(a) && /^\d+$/.test(b)) ? a - b : a < b ? -1 : a > b ? 1 : 0; });
  }

  /* ── drawing ────────────────────────────────────────────────────────────── */
  function css() {
    if (document.getElementById('hsCss')) return;
    var st = document.createElement('style'); st.id = 'hsCss';
    st.textContent = '#hsOv{position:fixed;inset:0;z-index:9000;background:#f8fafc;display:flex;flex-direction:column;font:13px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a}'
      + '#hsOv .hs-top{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 14px;background:#0b3a5c;color:#fff}'
      + '#hsOv .hs-top h2{font-size:15px;margin:0 8px 0 0;font-weight:700}#hsOv .hs-top .sp{flex:1}'
      + '#hsOv .hs-top input,#hsOv .hs-top select{height:32px;border-radius:7px;border:1px solid #cbd5e1;padding:0 9px;font:inherit;color:#0f172a;background:#fff}'
      + '#hsOv .hb{height:32px;padding:0 12px;border-radius:7px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.12);color:#fff;font:inherit;font-weight:600;cursor:pointer}'
      + '#hsOv .hb:hover{background:rgba(255,255,255,.22)}#hsOv .hb.ok{background:#16a34a;border-color:#16a34a}#hsOv .hb.ok:disabled{opacity:.45;cursor:default}'
      + '#hsOv .hs-info{padding:6px 14px;font-size:12px;color:#475569;background:#e2e8f0;display:flex;gap:14px;flex-wrap:wrap}#hsOv .hs-info b{color:#0f172a}'
      + '#hsOv .hs-info .e{color:#b91c1c}#hsOv .hs-info .c{color:#92400e}'
      + '#hsOv .hs-wrap{flex:1;overflow:auto;position:relative;outline:none}'
      + '#hsOv table{border-collapse:separate;border-spacing:0;table-layout:fixed}'
      + '#hsOv th,#hsOv td{border-right:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;padding:0 7px;height:30px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:#fff;box-sizing:border-box}'
      + '#hsOv thead th{position:sticky;top:0;z-index:3;background:#f1f5f9;font-weight:700;font-size:12px;text-align:left;height:auto;padding:5px 7px}'
      + '#hsOv thead th small{display:block;font-weight:500;color:#64748b;font-size:10px}'
      + '#hsOv thead tr.g th{top:0;background:#e2e8f0;font-size:11px;color:#334155;text-transform:uppercase;letter-spacing:.4px;padding:3px 7px}'
      + '#hsOv thead tr.l th{top:23px}'
      + '#hsOv .fz{position:sticky;z-index:2}#hsOv thead .fz{z-index:4}'
      + '#hsOv td.rn,#hsOv th.rn{width:44px;text-align:right;color:#94a3b8;font-size:11px;background:#f8fafc}'
      + '#hsOv td.lk{background:#f8fafc;color:#475569}'
      + '#hsOv td.ch{background:#fef9c3}#hsOv td.er{background:#fee2e2;box-shadow:inset 0 0 0 1px #ef4444}'
      + '#hsOv td.sel{background-image:linear-gradient(rgba(37,99,235,.12),rgba(37,99,235,.12))}'
      + '#hsOv td.act{box-shadow:inset 0 0 0 2px #2563eb}#hsOv td.ck{text-align:center;font-weight:700;color:#16a34a}'
      + '#hsOv td .ph{color:#94a3b8;font-style:italic;font-size:12px}#hsOv td.dl{padding-right:16px;position:relative}#hsOv td.dl:not(.ed)::after{content:"▾";position:absolute;right:5px;color:#94a3b8;font-size:10px}'
      + '#hsOv td.ed input::placeholder{color:#94a3b8;font-style:italic}#hsOv td.ed input[data-dmy]{padding-right:30px}#sarvDmyCal{z-index:9200 !important}'
      + '#hsOv td.n{text-align:right;font-variant-numeric:tabular-nums}'
      + '#hsOv td.ed{padding:0;overflow:visible}#hsOv td.ed input,#hsOv td.ed select{width:100%;height:30px;border:0;outline:2px solid #2563eb;padding:0 6px;font:inherit;box-sizing:border-box;background:#fff}'
      + '#hsOv .rz{position:absolute;right:0;top:0;bottom:0;width:6px;cursor:col-resize}'
      + '#hsOv thead th{position:sticky}#hsOv thead th .rz{z-index:5}'
      + '#hsCols{position:fixed;z-index:9100;background:#fff;border:1px solid #cbd5e1;border-radius:10px;box-shadow:0 10px 30px rgba(15,23,42,.18);padding:10px;max-height:70vh;overflow:auto;width:300px;color:#0f172a;font:13px system-ui,sans-serif}'
      + '#hsCols h4{margin:8px 0 4px;font-size:11px;text-transform:uppercase;color:#64748b}#hsCols label{display:flex;gap:7px;align-items:center;padding:3px 0}'
      + '#hsCols .bt{display:flex;gap:6px;margin-bottom:6px}#hsCols .bt button{flex:1;height:28px;border:1px solid #cbd5e1;background:#f8fafc;border-radius:6px;cursor:pointer;font:inherit}'
      + '@media (max-width:640px){#hsOv .hs-top input{flex:1 1 100%}}';
    document.head.appendChild(st);
  }
  function widthOf(c) { var w = H.w[c.k]; if (w) return w; if (c.k === 'name' || c.k === 'father_name' || c.k === 'address') return 180; if (c.type === 'check') return 64; if (c.type === 'date') return 124; if (c.type === 'time') return 80; if (c.k === 'emp_code') return 84; return 132; }
  function draw() {
    var vc = H.vc = visibleCols(), rows = H.rows = rowsShown();
    var left = 44, lefts = {};
    vc.forEach(function (c) { if (c.k === 'emp_code' || c.k === 'name') { lefts[c.k] = left; left += widthOf(c); } });
    var groups = [], last = null;
    vc.forEach(function (c) { if (!last || last.sec !== c.sec) { last = { sec: c.sec, n: 0 }; groups.push(last); } last.n++; });
    var fz = function (c, th) { return lefts[c.k] != null ? ' fz" style="left:' + lefts[c.k] + 'px;width:' + widthOf(c) + 'px;min-width:' + widthOf(c) + 'px' : '" style="width:' + widthOf(c) + 'px;min-width:' + widthOf(c) + 'px'; };
    var tw = 44; vc.forEach(function (c) { tw += widthOf(c); });   // a fixed-layout table keeps its column widths only with its own width
    var h = '<table style="width:' + tw + 'px"><colgroup><col style="width:44px">' + vc.map(function (c) { return '<col style="width:' + widthOf(c) + 'px">'; }).join('') + '</colgroup><thead>'
      + '<tr class="g"><th class="rn fz" style="left:0"></th>' + groups.map(function (g) { return '<th colspan="' + g.n + '">' + esc(g.sec) + '</th>'; }).join('') + '</tr>'
      + '<tr class="l"><th class="rn fz" style="left:0">#</th>' + vc.map(function (c, i) {
        return '<th class="' + fz(c) + '" title="' + esc(c.lock || c.label) + '">' + esc(c.label) + (c.lock ? ' <small>locked</small>' : '<small>' + esc(hdrHint(c)) + '</small>') + '<span class="rz" data-rz="' + i + '"></span></th>'; }).join('') + '</tr></thead><tbody>';
    h += rows.map(function (code, r) {
      return '<tr><td class="rn fz" style="left:0">' + (r + 1) + '</td>' + vc.map(function (c, ci) {
        return '<td data-r="' + r + '" data-c="' + ci + '" class="' + cellCls(code, c) + (lefts[c.k] != null ? ' fz" style="left:' + lefts[c.k] + 'px' : '') + '" title="' + esc(cellTip(code, c)) + '">' + cellHtml(code, c) + '</td>'; }).join('') + '</tr>';
    }).join('');
    h += '</tbody></table>' + (rows.length ? '' : '<div style="padding:30px;text-align:center;color:#64748b">No employee matches.</div>');
    H.wrap.innerHTML = h;
    H.act.r = Math.min(H.act.r, Math.max(0, rows.length - 1)); H.act.c = Math.min(H.act.c, Math.max(0, vc.length - 1));
    H.anc = { r: H.act.r, c: H.act.c };
    paintSel(); paintBar();
  }
  function hdrHint(c) {
    var f = fmtOf(c);
    if (c.o.sal) return (f.ph ? f.ph + ' · ' : '') + 'from ' + monthLabel(S.month);
    if (f.kind === 'pin') return { state: 'Dropdown', district: 'Dropdown · by State', city: 'Dropdown · by District', pincode: '6 digits · fills the rest' }[c.k];
    return f.kind === 'list' ? 'Dropdown' : f.kind === 'combo' ? 'Type or choose' : f.kind === 'check' ? 'Tick' : f.kind === 'date' ? 'DD/MM/YYYY · calendar' : (f.ph || 'Text');
  }
  // the cell's text; an empty cell shows its format in grey, a dropdown cell a small arrow
  function cellHtml(code, c) {
    var t = show(c, curVal(code, c)), f = fmtOf(c);
    if (t === '' && !c.lock && f.ph && f.kind !== 'check' && f.kind !== 'text') return '<span class="ph">' + esc(f.ph) + '</span>';
    return esc(t);
  }
  function cellCls(code, c) {
    var cl = [], ed = H.edits[code], er = H.errs[code];
    if (c.lock) cl.push('lk');
    if (c.type === 'check') cl.push('ck');
    var fk = fmtOf(c).kind; if (!c.lock && (fk === 'list' || fk === 'combo' || fk === 'pin')) cl.push('dl'); if (!c.lock && fk === 'date') cl.push('dt');
    if (c.type === 'num') cl.push('n');
    if (er && er[c.k]) cl.push('er'); else if (ed && Object.prototype.hasOwnProperty.call(ed, c.k)) cl.push('ch');
    return cl.join(' ');
  }
  function cellTip(code, c) {
    var er = H.errs[code];
    if (er && er[c.k]) return er[c.k];
    if (c.lock) return c.lock;
    var ed = H.edits[code];
    if (ed && Object.prototype.hasOwnProperty.call(ed, c.k)) return 'Was: ' + (show(c, baseVal(H.base[code], c)) || '(empty)');
    return show(c, curVal(code, c));
  }
  function td(r, c) { return H.wrap.querySelector('td[data-r="' + r + '"][data-c="' + c + '"]'); }
  function paintCells(list) {
    list.forEach(function (x) {
      var r = H.rows.indexOf(x[0]), ci = H.vc.findIndex(function (c) { return c.k === x[1]; });
      if (r < 0 || ci < 0) return;
      var el = td(r, ci); if (!el) return; var c = H.vc[ci];
      var keepFz = el.classList.contains('fz');
      el.className = cellCls(x[0], c) + (keepFz ? ' fz' : ''); el.title = cellTip(x[0], c); el.innerHTML = cellHtml(x[0], c);
    });
    // a row's error can sit on a cell that was not touched (UAN after PF): repaint the whole rows
    var seen = {};
    list.forEach(function (x) { if (seen[x[0]]) return; seen[x[0]] = 1; var r = H.rows.indexOf(x[0]); if (r < 0) return;
      H.vc.forEach(function (c, ci) { var el = td(r, ci); if (!el) return; var keepFz = el.classList.contains('fz'); el.className = cellCls(x[0], c) + (keepFz ? ' fz' : ''); el.title = cellTip(x[0], c); }); });
    paintSel();
  }
  function range() { return { r1: Math.min(H.anc.r, H.act.r), r2: Math.max(H.anc.r, H.act.r), c1: Math.min(H.anc.c, H.act.c), c2: Math.max(H.anc.c, H.act.c) }; }
  function paintSel() {
    H.wrap.querySelectorAll('td.sel,td.act').forEach(function (el) { el.classList.remove('sel'); el.classList.remove('act'); });
    if (!H.rows.length) return;
    var g = range();
    if ((g.r2 - g.r1 + 1) * (g.c2 - g.c1 + 1) <= 6000) for (var r = g.r1; r <= g.r2; r++) for (var c = g.c1; c <= g.c2; c++) { var el = td(r, c); if (el) el.classList.add('sel'); }
    var a = td(H.act.r, H.act.c); if (a) { a.classList.add('act'); keepInView(a); }
  }
  function keepInView(el) {
    var w = H.wrap, er = el.getBoundingClientRect(), wr = w.getBoundingClientRect();
    var frozen = 44; H.vc.forEach(function (c) { if (c.k === 'emp_code' || c.k === 'name') frozen += widthOf(c); });
    if (er.top < wr.top + 50) w.scrollTop -= (wr.top + 50 - er.top);
    else if (er.bottom > wr.bottom - 4) w.scrollTop += (er.bottom - wr.bottom + 4);
    if (!el.classList.contains('fz')) { if (er.left < wr.left + frozen) w.scrollLeft -= (wr.left + frozen - er.left); else if (er.right > wr.right - 4) w.scrollLeft += (er.right - wr.right + 4); }
  }
  function paintBar() {
    var ch = Object.keys(H.edits).length, cells = 0, er = Object.keys(H.errs).length;
    Object.keys(H.edits).forEach(function (k) { cells += Object.keys(H.edits[k]).length; });
    H.info.innerHTML = '<span><b>' + H.rows.length + '</b> of ' + Object.keys(H.base).length + ' employees · ' + esc(HR_UNIT_LABEL) + '</span>'
      + (ch ? '<span class="c"><b>' + cells + '</b> changed cell' + (cells === 1 ? '' : 's') + ' in ' + ch + ' employee' + (ch === 1 ? '' : 's') + '</span>' : '<span>No changes</span>')
      + (er ? '<span class="e"><b>' + er + '</b> with a mistake (red): fix it or it is not saved</span>' : '')
      + '<span>Salary changes apply from <b>' + esc(monthLabel(S.month)) + '</b> (the Month at the top)</span>'
      + '<span style="color:#64748b">Excel keys: arrows, Tab, Enter, F2, Ctrl+C / V, Ctrl+D, Ctrl+Z / Y, Ctrl+S</span>';
    H.saveBtn.disabled = !(ch - er > 0);
    H.saveBtn.textContent = 'Save ' + (ch ? (ch - er) + ' employee' + ((ch - er) === 1 ? '' : 's') : '');
  }

  /* ── editing in a cell ──────────────────────────────────────────────────── */
  // the native value setter (date-dmy.js redefines .value on a date box: this writes the shown text itself)
  var NATIVE_VAL = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  function dmyCal() { return document.getElementById('sarvDmyCal'); }
  function dmyCalOpen() { var cal = dmyCal(); return !!cal && cal.style.display === 'block'; }
  // a typed character that the column takes as its first one (a letter does not start a Mobile / date edit)
  function startsWith(c, ch) {
    var f = fmtOf(c);
    if (f.kind === 'pin') return c.k !== 'pincode' || /\d/.test(ch);
    if (f.kind === 'date') return /[\d]/.test(ch);
    if (f.kind === 'time') return /\d/.test(ch);
    if (f.allow) return f.allow.test(ch);
    return true;
  }
  function startEdit(first) {
    if (H.editing || !H.rows.length) return;
    var code = H.rows[H.act.r], c = H.vc[H.act.c], f = fmtOf(c);
    if (c.lock) { toast(c.lock, 'err'); return; }
    if (f.kind === 'check') { var st = []; setCell(code, c, !curVal(code, c), st); commitStep(st); return; }
    if (f.kind === 'pin') {
      if (first != null && !startsWith(c, first)) { toast(c.label + ': ' + (f.ph || 'this format') + ' only', 'err'); return; }
      if (HR_PIN.on === null) { if (!H.pinWait) { H.pinWait = 1; hrPinGet('states').then(function () { if (!H) return; H.pinWait = 0; H.cols.forEach(function (x) { if (PIN_RANK[x.k] != null) delete x._fmt; }); draw(); startEdit(first); }); } return; }
      if (HR_PIN.on) return pinEdit(code, c, first);
      delete c._fmt; f = fmtOf(c);   // no PIN code master: the box as before
    }
    if (first != null && !startsWith(c, first)) { toast(c.label + ': ' + (f.ph || 'this format') + ' only', 'err'); return; }
    var el = td(H.act.r, H.act.c); if (!el) return;
    var v = curVal(code, c), html;
    if (f.kind === 'list') {
      var opts = c.type === 'class' ? (BOOT.classes || []).map(function (x) { return [x.code, x.code]; })
        : c.type === 'dd' ? optList(code, c).map(function (o) { return [o, o]; })
        : (c.opt || []).map(function (o) { return Array.isArray(o) ? o : [o, o]; });
      if (v && !opts.some(function (o) { return o[0] === v; })) opts.unshift([v, v + ' (not in list)']);
      var hasEmpty = opts.some(function (o) { return o[0] === ''; });
      html = '<select data-native-dd>' + (hasEmpty ? '' : '<option value="">-- ' + esc(c.label) + ' --</option>')
        + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === v ? ' selected' : '') + '>' + esc(o[1] || '--') + '</option>'; }).join('') + '</select>';
    } else if (f.kind === 'date') {
      html = '<input type="date" placeholder="DD/MM/YYYY" title="DD/MM/YYYY · Alt+Down / F4 = calendar">';
    } else if (f.kind === 'time') {
      html = '<input type="time" title="HH:MM">';
    } else {
      var lid = '';
      if (f.kind === 'combo') { lid = 'hsDl'; var dl = document.getElementById('hsDl'); if (!dl) { dl = document.createElement('datalist'); dl.id = 'hsDl'; document.body.appendChild(dl); }
        dl.innerHTML = optList(code, c).map(function (o) { return '<option value="' + esc(o) + '">'; }).join(''); }
      var mode = f.kind === 'num' ? 'decimal' : (f.kind === 'digits' || (f.allow && String(f.allow) === String(/\d/))) ? 'numeric' : '';
      html = '<input autocomplete="off" ' + (lid ? 'list="' + lid + '" ' : '') + (mode ? 'inputmode="' + mode + '" ' : '')
        + (f.max ? 'maxlength="' + f.max + '" ' : '') + 'placeholder="' + esc(f.ph || c.label) + '"' + (f.up ? ' data-no-caps style="text-transform:uppercase"' : '') + '>';
    }
    el.classList.add('ed'); el.innerHTML = html;
    var inp = el.firstChild; H.editing = { el: el, inp: inp, code: code, c: c, f: f };
    if (f.kind === 'date') {
      if (window.SARV_DMY) SARV_DMY.convert(inp);
      if (first != null) NATIVE_VAL.set.call(inp, first); else inp.value = v || '';
    } else if (f.kind === 'time') inp.value = v || '';
    else if (inp.tagName === 'INPUT') inp.value = first != null ? first : show(c, v);
    inp.focus();
    if (inp.tagName === 'INPUT') { var n = NATIVE_VAL.get.call(inp).length; try { inp.setSelectionRange(n, n); } catch (e) { } }
    // a date opens its calendar at once (typing DD/MM/YYYY still works); a dropdown opens its list
    if (f.kind === 'date' && first == null) setTimeout(function () { if (H && H.editing && H.editing.inp === inp) inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'F4', bubbles: false })); }, 0);
    if (f.kind === 'list' && first == null) setTimeout(function () { try { if (H && H.editing && H.editing.inp === inp && inp.showPicker) inp.showPicker(); } catch (e) { } }, 0);
    // only what the column takes can be typed (figures for a number, digits for Mobile / Aadhaar, A-Z 0-9 for PAN / IFSC)
    if (f.allow) inp.addEventListener('input', function () {
      var t = NATIVE_VAL.get.call(inp), out = '';
      for (var i = 0; i < t.length; i++) if (f.allow.test(t[i])) out += t[i];
      if (f.kind === 'num') { var p1 = out.indexOf('.'); if (p1 >= 0) out = out.slice(0, p1 + 1) + out.slice(p1 + 1).replace(/\./g, ''); }
      if (f.up) out = out.toUpperCase();
      if (f.max) out = out.slice(0, f.max);
      if (out !== t) { NATIVE_VAL.set.call(inp, out); try { inp.setSelectionRange(out.length, out.length); } catch (e) { } }
    });
    inp.addEventListener('keydown', function (ev) {
      ev.stopPropagation();   // the sheet's own key handler must not see the editor's keys (Enter would open the next cell at once)
      if (ev.key === 'Escape' && ev.defaultPrevented) return;   // the calendar took this Esc (it closes first; a second Esc cancels)
      if (ev.key === 'Enter') { ev.preventDefault(); finishEdit(true); move(ev.shiftKey ? -1 : 1, 0, false); }
      else if (ev.key === 'Tab') { ev.preventDefault(); finishEdit(true); move(0, ev.shiftKey ? -1 : 1, false); }
      else if (ev.key === 'Escape') { ev.preventDefault(); finishEdit(false); }
      else if (inp.tagName === 'SELECT' && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) { ev.preventDefault(); finishEdit(true); move(0, ev.key === 'ArrowLeft' ? -1 : 1, false); }
    });
    // a pick in the dropdown or the calendar ends the edit
    if (inp.tagName === 'SELECT' || f.kind === 'date') inp.addEventListener('change', function () {
      if (f.kind === 'date' && !inp.value) return;   // cleared / half typed: wait for Enter / leaving the box
      setTimeout(function () { if (H && H.editing && H.editing.inp === inp) finishEdit(true); }, 0);
    });
    var onBlur = function () {
      setTimeout(function () {
        if (!H || !H.editing || H.editing.inp !== inp) return;
        var cal = dmyCal();
        if (f.kind === 'date' && cal && dmyCalOpen() && cal.contains(document.activeElement)) {   // the calendar's month / year box
          document.activeElement.addEventListener('blur', onBlur, { once: true }); return;
        }
        if (document.activeElement === inp) return;
        finishEdit(true);
      }, 150);
    };
    inp.addEventListener('blur', onBlur);
  }
  /* ── STATE › DISTRICT › CITY › PIN CODE (2026-12-25): side by side, each a popup list that follows the one before it ──
     Data = the India PIN code master through hr-payroll.html's own cache and reads (HR_PIN, hrPinGet: pin_states /
     pin_districts / pin_places; pin_find for a typed PIN). Choosing a State empties District / City / PIN of that row,
     choosing a District empties City / PIN, a City fills its PIN, a PIN (picked or typed, 6 digits) fills all four, as
     the employee form does. Without the master (HR_PIN.on false: SQL / data not loaded) the four are typed as before
     (State / City with the Dropdown Master suggestions). Paste / Ctrl+D fill exactly what is given. */
  var PIN_KEYS = ['state', 'district', 'city', 'pincode'];
  var PIN_RANK = { state: 0, district: 1, city: 2, pincode: 3 };
  function pinOn() { return typeof HR_PIN !== 'undefined' && HR_PIN.on !== false && typeof hrPinGet === 'function'; }
  async function pinStates() { if (HR_PIN.states == null) await hrPinGet('states'); return HR_PIN.on ? HR_PIN.states.slice() : null; }
  async function pinDist(st) { if (!HR_PIN.dist[st]) await hrPinGet('dist', st); return HR_PIN.dist[st] || []; }
  async function pinPlaces(st, di) { var k = st + '|' + di; if (!HR_PIN.places[k]) await hrPinGet('places', st, di); return HR_PIN.places[k] || []; }

  function popCss() {
    if (document.getElementById('hsPopCss')) return;
    var st = document.createElement('style'); st.id = 'hsPopCss';
    st.textContent = '#hsPop{position:fixed;z-index:9150;width:320px;max-width:calc(100vw - 16px);background:#fff;border:1px solid #cbd5e1;border-radius:10px;box-shadow:0 14px 34px rgba(15,23,42,.22);font:13px system-ui,sans-serif;color:#0f172a;display:flex;flex-direction:column;overflow:hidden}'
      + '#hsPop .hp-h{padding:8px 10px 4px;font-size:11px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:.3px}'
      + '#hsPop .hp-h span{font-weight:500;text-transform:none;letter-spacing:0;color:#64748b}'
      + '#hsPop input{margin:0 8px 6px;height:32px;border:1px solid #cbd5e1;border-radius:7px;padding:0 9px;font:inherit;outline:none}#hsPop input:focus{border-color:#2563eb;box-shadow:0 0 0 2px rgba(37,99,235,.15)}'
      + '#hsPop .hp-l{overflow:auto;max-height:280px;border-top:1px solid #e2e8f0}'
      + '#hsPop .hp-i{padding:7px 10px;cursor:pointer;display:flex;gap:8px;align-items:baseline;border-bottom:1px solid #f1f5f9}'
      + '#hsPop .hp-i b{font-weight:600}#hsPop .hp-i small{color:#64748b;margin-left:auto;font-size:11px;white-space:nowrap}'
      + '#hsPop .hp-i.on{background:#dbeafe}#hsPop .hp-i.cur b::after{content:" ✓";color:#16a34a}'
      + '#hsPop .hp-n{padding:12px 10px;color:#64748b}#hsPop .hp-f{padding:5px 10px;font-size:11px;color:#94a3b8;border-top:1px solid #e2e8f0}';
    document.head.appendChild(st);
  }
  function popClose(refocus) {
    var P = H && H.pop; if (!P) return;
    H.pop = null; P.el.remove(); document.removeEventListener('mousedown', P.out, true);
    if (P.cell) P.cell.classList.remove('ed');
    if (refocus !== false && H) H.wrap.focus({ preventScroll: true });
  }
  // the popup: a search box + a list of {label, sub, val}; load() gives the items (may wait for the server)
  function popOpen(cell, o) {
    popClose(false); popCss();
    var el = document.createElement('div'); el.id = 'hsPop';
    el.innerHTML = '<div class="hp-h">' + esc(o.title) + (o.note ? ' <span>· ' + esc(o.note) + '</span>' : '') + '</div>'
      + '<input autocomplete="off" data-no-caps placeholder="' + esc(o.ph || 'Search') + '"' + (o.numeric ? ' inputmode="numeric"' : '') + '>'
      + '<div class="hp-l"><div class="hp-n">Loading…</div></div><div class="hp-f">↑ ↓ choose · Enter pick · Esc close</div>';
    document.body.appendChild(el);
    var r = cell.getBoundingClientRect(), h = 380;
    el.style.left = Math.max(8, Math.min(window.innerWidth - el.offsetWidth - 8, r.left)) + 'px';
    el.style.top = (r.bottom + h > window.innerHeight - 8 && r.top - h > 8 ? r.top - Math.min(h, el.offsetHeight) - 4 : r.bottom + 2) + 'px';
    cell.classList.add('ed');
    var inp = el.querySelector('input'), list = el.querySelector('.hp-l');
    var P = H.pop = { el: el, cell: cell, items: null, shown: [], i: 0, o: o, inp: inp };
    P.out = function (ev) { if (!el.contains(ev.target)) popClose(false); };
    document.addEventListener('mousedown', P.out, true);
    function paint() {
      if (!P.items) { list.innerHTML = '<div class="hp-n">Loading…</div>'; return; }
      var q = up(inp.value).split(/\s+/).filter(Boolean);
      P.shown = P.items.filter(function (it) { var hay = up(it.label + ' ' + (it.sub || '')); return q.every(function (w) { return hay.indexOf(w) >= 0; }); }).slice(0, 400);
      if (P.i >= P.shown.length) P.i = 0;
      list.innerHTML = P.shown.length ? P.shown.map(function (it, i) {
        return '<div class="hp-i' + (i === P.i ? ' on' : '') + (it.cur ? ' cur' : '') + '" data-i="' + i + '"><b>' + esc(it.label) + '</b>' + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</div>'; }).join('')
        : '<div class="hp-n">' + esc(P.items.length ? 'Nothing matches "' + inp.value + '".' : (o.empty || 'Nothing to choose.')) + '</div>';
      var on = list.querySelector('.hp-i.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
    }
    P.paint = paint;
    P.set = function (items) { if (H && H.pop === P) { P.items = items; var c = items.findIndex(function (x) { return x.cur; }); P.i = c >= 0 && !inp.value ? c : 0; paint(); } };
    function pick(it) { if (!it) return; popClose(); o.onPick(it); }
    inp.addEventListener('input', function () { P.i = 0; if (o.onType) o.onType(inp.value, P); paint(); });
    inp.addEventListener('keydown', function (ev) {
      ev.stopPropagation();
      if (ev.key === 'ArrowDown') { ev.preventDefault(); if (P.shown.length) { P.i = (P.i + 1) % P.shown.length; paint(); } }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); if (P.shown.length) { P.i = (P.i - 1 + P.shown.length) % P.shown.length; paint(); } }
      else if (ev.key === 'Enter') { ev.preventDefault(); if (P.shown[P.i]) pick(P.shown[P.i]); else if (o.onEnter) o.onEnter(inp.value, P); }
      else if (ev.key === 'Escape') { ev.preventDefault(); popClose(); }
      else if (ev.key === 'Tab') { ev.preventDefault(); popClose(); move(0, ev.shiftKey ? -1 : 1, false); }
    });
    list.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
    list.addEventListener('click', function (ev) { var t = ev.target.closest('.hp-i'); if (t) pick(P.shown[+t.getAttribute('data-i')]); });
    if (o.first) inp.value = o.first;
    inp.focus(); paint();
    Promise.resolve().then(o.load).then(function (items) { P.set(items || []); if (o.first && o.onType) o.onType(inp.value, P); })
      .catch(function (e) { list.innerHTML = '<div class="hp-n">Could not read the list: ' + esc((e && e.message) || e) + '</div>'; });
    return P;
  }
  // put several cells of one row in ONE undo step
  function setMany(code, vals) {
    var st = []; Object.keys(vals).forEach(function (k) { var c = H.colMap[k]; if (c) setCell(code, c, vals[k], st); }); commitStep(st);
  }
  function pinEdit(code, c, first) {
    var cell = td(H.act.r, H.act.c); if (!cell) return;
    var st = up(curVal(code, H.colMap.state)), di = up(curVal(code, H.colMap.district)), ci = up(curVal(code, H.colMap.city)), pin = String(curVal(code, H.colMap.pincode) || '');
    var row = H.base[code], who = row.emp_code + ' · ' + row.name;
    if (c.k === 'state') popOpen(cell, { title: 'State', note: who, ph: 'Search state', first: first,
      load: function () { return pinStates().then(function (l) { return (l || []).map(function (s) { return { label: s, val: s, cur: s === st }; }); }); },
      onPick: function (it) { if (it.val === st) return; setMany(code, { state: it.val, district: '', city: '', pincode: '' }); toast('District, City and PIN code emptied: choose them for ' + it.val); } });
    else if (c.k === 'district') {
      if (!st) { toast('Choose the State first.', 'err'); H.act.c = H.vc.findIndex(function (x) { return x.k === 'state'; }); if (H.act.c < 0) return; H.anc = { r: H.act.r, c: H.act.c }; paintSel(); return pinEdit(code, H.colMap.state); }
      popOpen(cell, { title: 'District', note: st, ph: 'Search district', first: first,
        load: function () { return pinDist(st).then(function (l) { return l.map(function (s) { return { label: s, val: s, cur: s === di }; }); }); },
        onPick: function (it) { if (it.val === di) return; setMany(code, { district: it.val, city: '', pincode: '' }); } });
    } else if (c.k === 'city') {
      if (!st || !di) { toast('Choose the ' + (!st ? 'State' : 'District') + ' first.', 'err'); var k2 = !st ? 'state' : 'district'; H.act.c = H.vc.findIndex(function (x) { return x.k === k2; }); if (H.act.c < 0) return; H.anc = { r: H.act.r, c: H.act.c }; paintSel(); return pinEdit(code, H.colMap[k2]); }
      popOpen(cell, { title: 'City / Area', note: di + ', ' + st, ph: 'Search city / area or PIN', first: first,
        load: function () { return pinPlaces(st, di).then(function (l) { return l.map(function (x) { return { label: x.city, sub: x.pin + (x.block ? ' · ' + x.block : ''), val: x.city, pin: x.pin, cur: x.city === ci && String(x.pin) === pin }; }); }); },
        onPick: function (it) { setMany(code, { city: it.val, pincode: String(it.pin || '') }); } });
    } else {
      // PIN code: the PINs of the row's District, or type any 6-digit PIN to find its State / District / City
      var findPin = function (v, P) {
        if (!/^\d{6}$/.test(v) || P.lastFind === v) return; P.lastFind = v; P.items = null; P.paint();
        rpc('pin_find', { p_pin: v }).then(function (r) {
          if (!H || H.pop !== P || P.inp.value.replace(/\D/g, '') !== v) return;
          var rows = (r && r.found && r.rows) || [];
          P.set(rows.map(function (x) { return { label: v + ' · ' + x.city, sub: x.district + ', ' + x.state, val: v, all: x }; }));
          if (!rows.length) P.el.querySelector('.hp-l').innerHTML = '<div class="hp-n">PIN code ' + v + ' is not in the India Post list.</div>';
        }).catch(function (e) { P.set([]); });
      };
      popOpen(cell, { title: 'PIN code', note: di ? di + ', ' + st : 'type the 6 digits', ph: 'Type 6 digits or search', numeric: true, first: first,
        empty: 'Type the 6-digit PIN code: State, District and City fill themselves.',
        load: function () { return st && di ? pinPlaces(st, di).then(function (l) { return l.map(function (x) { return { label: x.pin + ' · ' + x.city, sub: di, val: String(x.pin), all: { state: st, district: di, city: x.city }, cur: String(x.pin) === pin && x.city === ci }; }); }) : []; },
        onType: function (v, P) { findPin(v.replace(/\D/g, ''), P); },
        onEnter: function (v, P) { findPin(v.replace(/\D/g, ''), P); },
        onPick: function (it) { var a = it.all || {}; setMany(code, { state: a.state || st, district: a.district || di, city: a.city || ci, pincode: it.val }); } });
    }
  }

  function optList(code, c) {
    var dept = up(curVal(code, H.colMap.department)), sub = H.colMap.sub_department ? up(curVal(code, H.colMap.sub_department)) : '';
    if (c.k === 'sub_department' && typeof hrSubOpts === 'function') return hrSubOpts(dept);
    if (c.k === 'designation' && typeof hrDesigOpts === 'function') return hrDesigOpts(dept, sub);
    return typeof ddList === 'function' ? ddList(c.k) : [];
  }
  function finishEdit(save) {
    var E = H.editing; if (!E) return; H.editing = null;
    var raw = E.inp.value;
    if (E.f && E.f.kind === 'date') {
      // DD/MM/YYYY typed: .value is '' while it is not a real date; DD/MM alone takes this year (as date-dmy.js does)
      var txt = NATIVE_VAL.get.call(E.inp).trim(), m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-]?$/.exec(txt);
      if (m && window.SARV_DMY) raw = SARV_DMY.toIso(m[1] + '/' + m[2] + '/' + new Date().getFullYear()) || txt;
      else if (!raw) raw = txt ? (window.SARV_DMY && SARV_DMY.toIso(txt)) || txt : '';
      if (dmyCalOpen()) dmyCal().style.display = 'none';
    }
    E.el.classList.remove('ed'); E.el.innerHTML = cellHtml(E.code, E.c);
    if (save) { var st = []; setCell(E.code, E.c, parse(E.c, raw), st); commitStep(st); }
    H.wrap.focus({ preventScroll: true });
  }

  /* ── moving / selecting ─────────────────────────────────────────────────── */
  function move(dr, dc, extend) {
    if (!H.rows.length) return;
    H.act.r = Math.max(0, Math.min(H.rows.length - 1, H.act.r + dr));
    H.act.c = Math.max(0, Math.min(H.vc.length - 1, H.act.c + dc));
    if (!extend) H.anc = { r: H.act.r, c: H.act.c };
    paintSel();
  }
  function cellsOf(g) { var out = []; for (var r = g.r1; r <= g.r2; r++) for (var c = g.c1; c <= g.c2; c++) out.push([r, c]); return out; }

  /* ── clipboard / fill ───────────────────────────────────────────────────── */
  function copySel() {
    var g = range(), lines = [];
    for (var r = g.r1; r <= g.r2; r++) { var row = []; for (var c = g.c1; c <= g.c2; c++) row.push(copyText(H.vc[c], curVal(H.rows[r], H.vc[c])).replace(/\t|\n/g, ' ')); lines.push(row.join('\t')); }
    return lines.join('\n');
  }
  function parseTsv(t) {
    t = String(t || '').replace(/\r\n?/g, '\n'); if (t.endsWith('\n')) t = t.slice(0, -1);
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < t.length; i++) { var ch = t[i];
      if (q) { if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; continue; }
      if (ch === '"' && cell === '') { q = true; continue; }
      if (ch === '\t') { row.push(cell); cell = ''; } else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch; }
    row.push(cell); rows.push(row); return rows;
  }
  function paste(text) {
    var data = parseTsv(text); if (!data.length) return;
    var g = range(), st = [], skipped = 0;
    var single = data.length === 1 && data[0].length === 1;
    if (single && (g.r2 > g.r1 || g.c2 > g.c1)) {
      cellsOf(g).forEach(function (x) { var c = H.vc[x[1]]; if (c.lock) { skipped++; return; } setCell(H.rows[x[0]], c, parse(c, data[0][0]), st); });
    } else {
      data.forEach(function (line, i) { var r = g.r1 + i; if (r >= H.rows.length) return;
        line.forEach(function (v, j) { var ci = g.c1 + j; if (ci >= H.vc.length) return; var c = H.vc[ci]; if (c.lock) { skipped++; return; } setCell(H.rows[r], c, parse(c, v), st); }); });
      H.anc = { r: g.r1, c: g.c1 }; H.act = { r: Math.min(H.rows.length - 1, g.r1 + data.length - 1), c: Math.min(H.vc.length - 1, g.c1 + data[0].length - 1) };
    }
    commitStep(st);
    toast(st.length + ' cell' + (st.length === 1 ? '' : 's') + ' pasted' + (skipped ? ' · ' + skipped + ' locked cell(s) left as they are' : ''), st.length ? 'ok' : '');
  }
  function fillDown() {
    var g = range(); if (g.r2 === g.r1) return;
    var st = [];
    for (var c = g.c1; c <= g.c2; c++) { var col = H.vc[c]; if (col.lock) continue; var v = curVal(H.rows[g.r1], col);
      for (var r = g.r1 + 1; r <= g.r2; r++) setCell(H.rows[r], col, v, st); }
    commitStep(st);
  }
  function clearSel() {
    var st = [];
    cellsOf(range()).forEach(function (x) { var c = H.vc[x[1]]; if (c.lock) return; setCell(H.rows[x[0]], c, c.type === 'check' ? false : '', st); });
    commitStep(st);
  }

  /* ── saving ─────────────────────────────────────────────────────────────── */
  function payloadOf(code) {
    var e = H.base[code], ed = H.edits[code], p = { emp_code: e.emp_code, _ver: e.updated_at || '' };
    var extra = null, sal = false;
    Object.keys(ed).forEach(function (k) {
      var c = H.colMap[k], v = ed[k];
      if (c.o.extra) { if (!extra) extra = Object.assign({}, (e.extra && typeof e.extra === 'object') ? e.extra : {}); extra[k] = v === '' ? '' : v; return; }
      if (c.o.sal) { sal = true; return; }
      p[k] = (v === '' ? null : v);
    });
    if (extra) p.extra = extra;
    if (sal) { p.duty_hours = curVal(code, H.colMap.duty_hours); p.monthly_salary = curVal(code, H.colMap.monthly_salary); }
    return p;
  }
  async function save() {
    if (H.editing) finishEdit(true);
    var codes = Object.keys(H.edits).filter(function (c) { return !H.errs[c]; });
    if (!codes.length) { toast(Object.keys(H.errs).length ? 'Fix the red cells first.' : 'Nothing changed.', 'err'); return; }
    var hasSal = codes.some(function (c) { return Object.prototype.hasOwnProperty.call(H.edits[c], 'duty_hours') || Object.prototype.hasOwnProperty.call(H.edits[c], 'monthly_salary'); });
    var msg = 'Save the changes of ' + codes.length + ' employee' + (codes.length === 1 ? '' : 's') + ' (' + HR_UNIT_LABEL + ')?'
      + (hasSal ? '\n\nThe salary changes apply from ' + monthLabel(S.month) + '.' : '')
      + (Object.keys(H.errs).length ? '\n\n' + Object.keys(H.errs).length + ' employee(s) with red cells are NOT saved.' : '');
    var ok = window.IosDialog && IosDialog.confirm ? await IosDialog.confirm(msg) : window.confirm(msg);
    if (!ok) return;
    H.saveBtn.disabled = true; H.saveBtn.textContent = 'Saving…';
    var res = { ok: [], bad: {} }, rows = codes.map(payloadOf), useBulk = H.bulk !== false;
    try {
      for (var i = 0; i < rows.length; i += 100) {
        var part = rows.slice(i, i + 100), d = null;
        if (useBulk) {
          try { d = await rpc('hr_employees_bulk_save', { p_rows: part, p_month: S.month }); }
          catch (e) { if (e && e.setup) { H.bulk = false; useBulk = false; } else throw e; }
        }
        if (d) (d.rows || []).forEach(function (x) { if (x.ok) res.ok.push(x.emp_code); else res.bad[x.emp_code] = x.error || 'Not saved'; });
        else for (var j = 0; j < part.length; j++) {   // no bulk function on the server yet: the employee form's save, one by one
          var p = part[j], e = H.base[p.emp_code], full = Object.assign({}, e, p);
          ['_ver', 'duty_hours', 'monthly_salary', 'effective_from', 'unit_key', 'created_at', 'updated_at', 'updated_by', 'ukey'].forEach(function (k) { delete full[k]; });
          var st = Object.prototype.hasOwnProperty.call(p, 'duty_hours') ? { effective_from: S.month, duty_hours: p.duty_hours, monthly_salary: p.monthly_salary } : null;
          try { await rpc('hr_save_employee', { p_emp: full, p_structure: st }); res.ok.push(p.emp_code); }
          catch (e2) { res.bad[p.emp_code] = (e2 && e2.message) || String(e2); }
        }
        H.saveBtn.textContent = 'Saving… ' + Math.min(rows.length, i + 100) + ' / ' + rows.length;
      }
    } catch (e) { toast('Not saved: ' + ((e && e.message) || e), 'err'); }
    // reload the unit's employees; the saved rows take the new values, the refused ones keep their edits + the reason
    try { await loadEmployees(); } catch (e) { }
    var keepEdits = {}; Object.keys(H.edits).forEach(function (c) { if (res.ok.indexOf(c) < 0) keepEdits[c] = H.edits[c]; });
    H.base = {}; S.emps.forEach(function (e) { H.base[e.emp_code] = e; });
    H.edits = {}; Object.keys(keepEdits).forEach(function (c) { if (H.base[c]) H.edits[c] = keepEdits[c]; });
    H.errs = {}; Object.keys(H.edits).forEach(checkRow);
    Object.keys(res.bad).forEach(function (c) { if (!H.edits[c]) return; var er = H.errs[c] || (H.errs[c] = {}); var k = Object.keys(H.edits[c])[0];
      er[k] = 'Not saved: ' + String(res.bad[c]).replace(/^[A-Z_]+:\s*/, ''); if (/CHANGED/.test(res.bad[c])) { delete H.edits[c]; delete H.errs[c]; } });
    H.undo = []; H.redo = [];
    draw();
    var nb = Object.keys(res.bad).length;
    toast(res.ok.length + ' employee' + (res.ok.length === 1 ? '' : 's') + ' saved' + (nb ? ' · ' + nb + ' not saved (see the red cells' + (Object.values(res.bad).some(function (x) { return /CHANGED/.test(x); }) ? '; someone else had changed some of them: they were reloaded' : '') + ')' : ''), nb ? 'err' : 'ok');
    if (typeof drawEmps === 'function' && document.getElementById('empTbl')) drawEmps();
  }

  /* ── columns popup ──────────────────────────────────────────────────────── */
  /* ── CUSTOM COLUMNS (2026-12-25, sql/HR_CUSTOM_FIELDS_MIGRATION.sql): + Column = add / change / hide the HR team's own
     employee columns. The list and the save are hr-payroll.html's (HR_CF, hrCfLoad, hr_custom_field_save); a saved
     column becomes an EMP_FIELDS entry, so it is in the sheet, the Employee form, Profile, Import and Export at once.
     The data type is fixed once made; Hide keeps the values. Right: HR_SETTINGS (the server checks it). */
  var CF_SECS = ['Identity', 'Job', 'Statutory & bank'];
  function cfTypeName(t) { var x = (typeof HR_CF_TYPES !== 'undefined' ? HR_CF_TYPES : []).find(function (y) { return y[0] === t; }); return x ? x[1] : t; }
  function cfRebuild() {
    H.cols = cols(); H.colMap = {}; H.cols.forEach(function (c) { H.colMap[c.k] = c; });
    Object.keys(H.edits).forEach(function (code) { Object.keys(H.edits[code]).forEach(function (k) { if (!H.colMap[k]) delete H.edits[code][k]; });
      if (!Object.keys(H.edits[code]).length) delete H.edits[code]; });
    H.errs = {}; Object.keys(H.edits).forEach(checkRow); H.undo = []; H.redo = [];
    draw();
  }
  function cfCss() {
    if (document.getElementById('hsCfCss')) return;
    var st = document.createElement('style'); st.id = 'hsCfCss';
    st.textContent = '#hsCf{position:fixed;inset:0;z-index:9300;background:rgba(15,23,42,.45);display:flex;align-items:center;justify-content:center;padding:12px;font:13px system-ui,sans-serif;color:#0f172a}'
      + '#hsCf .cf-box{background:#fff;border-radius:14px;width:760px;max-width:100%;max-height:92vh;display:flex;flex-direction:column;box-shadow:0 20px 50px rgba(15,23,42,.3)}'
      + '#hsCf .cf-h{display:flex;align-items:center;gap:8px;padding:12px 16px;border-bottom:1px solid #e2e8f0}#hsCf .cf-h h3{margin:0;font-size:15px;flex:1}'
      + '#hsCf .cf-b{overflow:auto;padding:12px 16px}#hsCf table{width:100%;border-collapse:collapse;margin-bottom:14px}'
      + '#hsCf th,#hsCf td{text-align:left;padding:6px 8px;border-bottom:1px solid #f1f5f9;font-size:12.5px}#hsCf th{color:#64748b;font-weight:600;font-size:11px;text-transform:uppercase}'
      + '#hsCf tr.off td{color:#94a3b8}#hsCf .cf-f{border:1px solid #e2e8f0;border-radius:10px;padding:12px;background:#f8fafc}'
      + '#hsCf .cf-f h4{margin:0 0 10px;font-size:13px}#hsCf .cf-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px}'
      + '#hsCf label{display:flex;flex-direction:column;gap:4px;font-size:11.5px;font-weight:600;color:#334155}'
      + '#hsCf input,#hsCf select,#hsCf textarea{height:34px;border:1px solid #cbd5e1;border-radius:7px;padding:0 9px;font:inherit;font-weight:400;color:#0f172a;background:#fff}'
      + '#hsCf textarea{height:84px;padding:6px 9px;resize:vertical}#hsCf label.ck{flex-direction:row;align-items:center;gap:7px;font-weight:500}#hsCf label.ck input{height:auto}'
      + '#hsCf .cf-k{font-family:ui-monospace,monospace;font-size:11px;color:#64748b}#hsCf .cf-n{font-size:11.5px;color:#64748b;margin-top:8px}'
      + '#hsCf .b{height:32px;padding:0 12px;border-radius:7px;border:1px solid #cbd5e1;background:#fff;font:inherit;font-weight:600;cursor:pointer}'
      + '#hsCf .b.pri{background:#2563eb;border-color:#2563eb;color:#fff}#hsCf .b.sm{height:26px;padding:0 8px;font-size:12px}#hsCf .cf-foot{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}';
    document.head.appendChild(st);
  }
  function cfOpen(editKey) {
    if (typeof HR_CF === 'undefined' || !HR_CF.on) { toast('Custom columns need the server file sql/HR_CUSTOM_FIELDS_MIGRATION.sql (run it once).', 'err'); return; }
    if (!HR_CF.canManage) { toast('Adding a column needs the HR Settings right (HR_SETTINGS).', 'err'); return; }
    cfCss();
    var old = document.getElementById('hsCf'); if (old) old.remove();
    var cur = editKey ? HR_CF.list.find(function (f) { return f.key === editKey; }) : null;
    var f = cur || { label: '', type: 'text', options: {}, section: 'Job', sort: 100, required: false, active: true };
    var o = f.options || {};
    var ov = document.createElement('div'); ov.id = 'hsCf';
    var rows = HR_CF.list.map(function (x) {
      return '<tr class="' + (x.active === false ? 'off' : '') + '"><td><b>' + esc(x.label) + '</b><div class="cf-k">' + esc(x.key) + '</div></td><td>' + esc(cfTypeName(x.type))
        + (x.type === 'digits' ? ' · ' + (x.options || {}).len : x.type === 'select' ? ' · ' + ((x.options || {}).list || []).length + ' choices' : '') + '</td><td>' + esc(x.section) + '</td>'
        + '<td>' + (x.required ? 'New: required' : '—') + '</td><td>' + (x.used || 0) + '</td><td>' + (x.active === false ? 'Hidden' : 'Shown') + '</td>'
        + '<td style="white-space:nowrap"><button class="b sm" data-ed="' + esc(x.key) + '">Edit</button> <button class="b sm" data-tg="' + esc(x.key) + '">' + (x.active === false ? 'Show' : 'Hide') + '</button></td></tr>';
    }).join('');
    ov.innerHTML = '<div class="cf-box" role="dialog" aria-label="Custom columns"><div class="cf-h"><h3>Employee columns of your own</h3><button class="b" data-x="1">Close</button></div><div class="cf-b">'
      + (rows ? '<table><thead><tr><th>Column</th><th>Data type</th><th>Section</th><th>Required</th><th>Filled</th><th>Status</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>'
        : '<p class="cf-n" style="margin:0 0 12px">No column of your own yet. Add one below: it appears in this sheet, the New / Edit Employee form, Profile, Import and Export.</p>')
      + '<div class="cf-f"><h4>' + (cur ? 'Change column ' + esc(cur.label) : 'Add a column') + '</h4><div class="cf-g">'
      + '<label>Column name *<input id="cfL" maxlength="40" value="' + esc(f.label) + '" placeholder="e.g. BLOOD GROUP"></label>'
      + '<label>Data type *<select id="cfT"' + (cur ? ' disabled title="The data type cannot change once the column is made"' : '') + '>' + HR_CF_TYPES.map(function (t) { return '<option value="' + t[0] + '"' + (t[0] === f.type ? ' selected' : '') + '>' + esc(t[1]) + '</option>'; }).join('') + '</select></label>'
      + '<label>Show in section<select id="cfS">' + CF_SECS.map(function (s) { return '<option' + (s === f.section ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select></label>'
      + '<label>Order in the section<input id="cfO" type="text" inputmode="numeric" value="' + esc(f.sort == null ? 100 : f.sort) + '" placeholder="100"></label>'
      + '<label data-for="digits">Number of digits *<input id="cfLen" type="text" inputmode="numeric" maxlength="2" value="' + esc(o.len || '') + '" placeholder="e.g. 8"></label>'
      + '<label data-for="num">Lowest value<input id="cfMin" type="text" inputmode="decimal" value="' + esc(o.min == null ? '' : o.min) + '" placeholder="optional"></label>'
      + '<label data-for="num">Highest value<input id="cfMax" type="text" inputmode="decimal" value="' + esc(o.max == null ? '' : o.max) + '" placeholder="optional"></label>'
      + '<label data-for="num" class="ck"><input id="cfInt" type="checkbox"' + (o.int ? ' checked' : '') + '> Whole numbers only</label>'
      + '<label data-for="text">Longest text (characters)<input id="cfTx" type="text" inputmode="numeric" value="' + esc(o.max || '') + '" placeholder="500"></label>'
      + '<label data-for="select" style="grid-column:1/-1">Choices of the dropdown * (one per line)<textarea id="cfList" placeholder="A+&#10;B+&#10;O+">' + esc((o.list || []).join('\n')) + '</textarea></label>'
      + '<label class="ck" style="grid-column:1/-1"><input id="cfR" type="checkbox"' + (f.required ? ' checked' : '') + '> Required for a NEW employee (old employees are never blocked)</label>'
      + '</div><div class="cf-n">The values are saved in the database with the employee. A column is never deleted: Hide takes it off the screens and keeps what was filled.</div>'
      + '<div class="cf-foot">' + (cur ? '<button class="b" data-new="1">Add a new column instead</button>' : '') + '<button class="b pri" data-sv="1">' + (cur ? 'Save changes' : 'Add column') + '</button></div></div></div></div>';
    document.body.appendChild(ov);
    var $q = function (id) { return ov.querySelector('#' + id); };
    var syncType = function () { var t = $q('cfT').value; ov.querySelectorAll('[data-for]').forEach(function (el) { el.style.display = el.getAttribute('data-for') === t ? '' : 'none'; }); };
    syncType(); $q('cfT').addEventListener('change', syncType); setTimeout(function () { $q('cfL').focus(); }, 0);
    ov.addEventListener('keydown', function (ev) { ev.stopPropagation(); if (ev.key === 'Escape') ov.remove(); });
    ov.addEventListener('click', async function (ev) {
      var t = ev.target;
      if (t === ov || t.getAttribute('data-x')) { ov.remove(); return; }
      if (t.getAttribute('data-ed')) { cfOpen(t.getAttribute('data-ed')); return; }
      if (t.getAttribute('data-new')) { cfOpen(); return; }
      var tg = t.getAttribute('data-tg');
      if (tg) { var x = HR_CF.list.find(function (y) { return y.key === tg; }); await cfSave(Object.assign({}, x, { active: x.active === false }), t); cfOpen(); return; }
      if (t.getAttribute('data-sv')) {
        var type = $q('cfT').value, opt = {};
        if (type === 'digits') opt.len = $q('cfLen').value.trim();
        if (type === 'num') { opt.min = $q('cfMin').value.trim(); opt.max = $q('cfMax').value.trim(); opt.int = $q('cfInt').checked; }
        if (type === 'text') opt.max = $q('cfTx').value.trim();
        if (type === 'select') opt.list = $q('cfList').value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
        var lab = $q('cfL').value.trim();
        if (!lab) { toast('Give the column a name.', 'err'); $q('cfL').focus(); return; }
        if (type === 'digits' && !/^\d{1,2}$/.test(opt.len)) { toast('Number of digits: 1 to 30.', 'err'); $q('cfLen').focus(); return; }
        if (type === 'select' && !opt.list.length) { toast('Give the choices of the dropdown, one per line.', 'err'); $q('cfList').focus(); return; }
        var okd = await cfSave({ key: cur ? cur.key : '', label: lab, type: type, options: opt, section: $q('cfS').value, sort: $q('cfO').value.trim() || 100, required: $q('cfR').checked }, t);
        if (okd) { ov.remove(); toast('Column ' + lab.toUpperCase() + (cur ? ' saved.' : ' added: it is in this sheet and in the New / Edit Employee form.'), 'ok'); }
      }
    });
  }
  async function cfSave(field, btn) {
    if (btn) btn.disabled = true;
    try {
      await rpc('hr_custom_field_save', { p_field: field });
      await hrCfLoad(); cfRebuild();
      return true;
    } catch (e) { toast('Not saved: ' + String((e && e.message) || e).replace(/^[A-Z_]+:\s*/, ''), 'err'); return false; }
    finally { if (btn) btn.disabled = false; }
  }

  function colsPopup(btn) {
    var old = document.getElementById('hsCols'); if (old) { old.remove(); return; }
    var p = document.createElement('div'); p.id = 'hsCols';
    var secs = {}; H.cols.forEach(function (c) { (secs[c.sec] = secs[c.sec] || []).push(c); });
    p.innerHTML = '<div class="bt"><button data-a="all">Show all</button><button data-a="none">Only Code + Name</button></div>'
      + Object.keys(secs).map(function (s) { return '<h4>' + esc(s) + '</h4>' + secs[s].map(function (c) {
        var fixed = c.k === 'emp_code' || c.k === 'name';
        return '<label><input type="checkbox" data-k="' + esc(c.k) + '"' + (H.hidden[c.k] && !fixed ? '' : ' checked') + (fixed ? ' disabled' : '') + '> ' + esc(c.label) + '</label>'; }).join(''); }).join('');
    document.body.appendChild(p);
    var r = btn.getBoundingClientRect(); p.style.top = (r.bottom + 6) + 'px'; p.style.left = Math.max(8, Math.min(window.innerWidth - 310, r.left)) + 'px';
    p.addEventListener('change', function (ev) { var k = ev.target.getAttribute('data-k'); if (!k) return; if (ev.target.checked) delete H.hidden[k]; else H.hidden[k] = 1; write(K_COLS, H.hidden); draw(); });
    p.addEventListener('click', function (ev) { var a = ev.target.getAttribute('data-a'); if (!a) return; H.hidden = {};
      if (a === 'none') H.cols.forEach(function (c) { if (c.k !== 'emp_code' && c.k !== 'name') H.hidden[c.k] = 1; });
      write(K_COLS, H.hidden); p.remove(); draw(); });
    setTimeout(function () { document.addEventListener('mousedown', function off(ev) { if (!p.contains(ev.target) && ev.target !== btn) { p.remove(); document.removeEventListener('mousedown', off); } }); }, 0);
  }

  /* ── CSV of what is on screen ───────────────────────────────────────────── */
  function csv() {
    var q = function (v) { v = String(v == null ? '' : v); if (/^[=+@]/.test(v) || /^-[^\d]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    var lines = [H.vc.map(function (c) { return q(c.label); }).join(',')].concat(H.rows.map(function (code) { return H.vc.map(function (c) { return q(copyText(c, curVal(code, c))); }).join(','); }));
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv' }));
    a.download = 'employees-' + HR_UNIT_LABEL.replace(/\W+/g, '') + '-sheet.csv'; document.body.appendChild(a); a.click(); a.remove();
  }

  /* ── open / close ───────────────────────────────────────────────────────── */
  async function open() {
    if (typeof can === 'function' && !can('HR_EMPLOYEES')) { toast('You do not have the Employees right (HR_EMPLOYEES).', 'err'); return; }
    try { if (typeof loadDropdowns === 'function') await loadDropdowns(); } catch (e) { }
    try { await loadEmployees(); } catch (e) { toast('The employees could not be read: ' + ((e && e.message) || e), 'err'); return; }
    css();
    H = { cols: cols(), colMap: {}, base: {}, edits: {}, errs: {}, undo: [], redo: [], act: { r: 0, c: 0 }, anc: { r: 0, c: 0 }, editing: null,
      hidden: read(K_COLS) || {}, w: read(K_W) || {}, f: { q: '', dept: '', status: '', only: '' }, bulk: null };
    H.cols.forEach(function (c) { H.colMap[c.k] = c; });
    S.emps.forEach(function (e) { H.base[e.emp_code] = e; });
    var depts = {}; S.emps.forEach(function (e) { if (e.department) depts[up(e.department)] = 1; });
    var ov = document.createElement('div'); ov.id = 'hsOv'; ov.setAttribute('data-no-caps', '');
    ov.innerHTML = '<div class="hs-top"><h2>Employees · Sheet edit · ' + esc(HR_UNIT_LABEL) + '</h2>'
      + '<input id="hsQ" placeholder="Search code / name / department / mobile" style="min-width:230px">'
      + '<select id="hsDept"><option value="">All departments</option>' + Object.keys(depts).sort().map(function (d) { return '<option>' + esc(d) + '</option>'; }).join('') + '</select>'
      + '<select id="hsSt"><option value="">Any status</option>' + ['ACTIVE', 'IN-ACTIVE', 'HOLD', 'LEFT'].map(function (s) { return '<option>' + s + '</option>'; }).join('') + '</select>'
      + '<select id="hsOnly"><option value="">All rows</option><option value="changed">Only changed</option><option value="errors">Only with a mistake</option></select>'
      + '<button class="hb" id="hsColsBtn">Columns</button>' + ((typeof can === 'function' && can('HR_SETTINGS')) ? '<button class="hb" id="hsCfBtn" title="Add your own employee column with a data type">+ Column</button>' : '') + '<button class="hb" id="hsUndo" title="Ctrl+Z">Undo</button><button class="hb" id="hsRedo" title="Ctrl+Y">Redo</button>'
      + '<button class="hb" id="hsCsv">CSV</button><span class="sp"></span>'
      + '<button class="hb" id="hsDiscard">Discard changes</button><button class="hb ok" id="hsSave" title="Ctrl+S">Save</button><button class="hb" id="hsClose">Close</button></div>'
      + '<div class="hs-info" id="hsInfo"></div><div class="hs-wrap" id="hsWrap" tabindex="0"></div>';
    document.body.appendChild(ov);
    H.ov = ov; H.wrap = ov.querySelector('#hsWrap'); H.info = ov.querySelector('#hsInfo'); H.saveBtn = ov.querySelector('#hsSave');
    var f = function (id, k) { ov.querySelector(id).addEventListener('input', function (ev) { H.f[k] = k === 'q' ? ev.target.value : up(ev.target.value) || ''; if (k === 'only') H.f.only = ev.target.value; draw(); }); };
    f('#hsQ', 'q'); f('#hsDept', 'dept'); f('#hsSt', 'status'); f('#hsOnly', 'only');
    ov.querySelector('#hsColsBtn').addEventListener('click', function (ev) { colsPopup(ev.currentTarget); });
    var cfb = ov.querySelector('#hsCfBtn'); if (cfb) cfb.addEventListener('click', function () { cfOpen(); });
    ov.querySelector('#hsUndo').addEventListener('click', function () { undoRedo(false); });
    ov.querySelector('#hsRedo').addEventListener('click', function () { undoRedo(true); });
    ov.querySelector('#hsCsv').addEventListener('click', csv);
    ov.querySelector('#hsSave').addEventListener('click', save);
    ov.querySelector('#hsDiscard').addEventListener('click', async function () {
      if (!Object.keys(H.edits).length) return;
      var ok = window.IosDialog && IosDialog.confirm ? await IosDialog.confirm('Throw away every change on the sheet?') : window.confirm('Throw away every change on the sheet?');
      if (!ok) return; H.edits = {}; H.errs = {}; H.undo = []; H.redo = []; draw(); });
    ov.querySelector('#hsClose').addEventListener('click', close);
    H.wrap.addEventListener('mousedown', onDown);
    H.wrap.addEventListener('dblclick', function (ev) { var t = ev.target.closest('td[data-r]'); if (t) startEdit(); });
    H.wrap.addEventListener('keydown', onKey);
    H.wrap.addEventListener('scroll', function () { if (H && H.pop) popClose(false); });
    if (typeof hrPinGet === 'function' && HR_PIN.states == null) hrPinGet('states').then(function () { if (!H) return; H.cols.forEach(function (x) { if (PIN_RANK[x.k] != null) delete x._fmt; }); if (!H.editing && !H.pop) draw(); });
    document.addEventListener('copy', onCopy); document.addEventListener('paste', onPaste); document.addEventListener('cut', onCut);
    window.addEventListener('beforeunload', onLeave);
    draw(); H.wrap.focus();
  }
  async function close() {
    if (!H) return;
    popClose(false);
    if (H.editing) finishEdit(true);
    if (Object.keys(H.edits).length) {
      var ok = window.IosDialog && IosDialog.confirm ? await IosDialog.confirm('Close the sheet without saving the changes?') : window.confirm('Close the sheet without saving the changes?');
      if (!ok) return;
    }
    document.removeEventListener('copy', onCopy); document.removeEventListener('paste', onPaste); document.removeEventListener('cut', onCut);
    window.removeEventListener('beforeunload', onLeave);
    var p = document.getElementById('hsCols'); if (p) p.remove();
    H.ov.remove(); H = null;
    if (typeof drawEmps === 'function' && document.getElementById('empTbl')) drawEmps();
  }
  function onLeave(ev) { if (H && Object.keys(H.edits).length) { ev.preventDefault(); ev.returnValue = ''; } }
  function inSheet(ev) { return H && !H.editing && (document.activeElement === H.wrap || H.wrap.contains(document.activeElement)); }
  function onCopy(ev) { if (!inSheet(ev)) return; ev.preventDefault(); ev.clipboardData.setData('text/plain', copySel()); toast('Copied'); }
  function onCut(ev) { if (!inSheet(ev)) return; ev.preventDefault(); ev.clipboardData.setData('text/plain', copySel()); clearSel(); }
  function onPaste(ev) { if (!inSheet(ev)) return; ev.preventDefault(); paste(ev.clipboardData.getData('text/plain')); }
  function onDown(ev) {
    var rz = ev.target.closest('.rz');
    if (rz) { ev.preventDefault(); var c = H.vc[+rz.getAttribute('data-rz')], x0 = ev.clientX, w0 = widthOf(c);
      var mv = function (e2) { H.w[c.k] = Math.max(50, Math.min(500, w0 + e2.clientX - x0)); }, upf = function () { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', upf); write(K_W, H.w); draw(); };
      document.addEventListener('mousemove', mv); document.addEventListener('mouseup', upf); return; }
    var t = ev.target.closest('td[data-r]'); if (!t) return;
    if (H.editing && H.editing.el === t) return;
    if (H.editing) finishEdit(true);
    ev.preventDefault();
    H.act = { r: +t.getAttribute('data-r'), c: +t.getAttribute('data-c') };
    if (!ev.shiftKey) H.anc = { r: H.act.r, c: H.act.c };
    paintSel(); H.wrap.focus({ preventScroll: true });
    var drag = function (e2) { var u = document.elementFromPoint(e2.clientX, e2.clientY), cell = u && u.closest && u.closest('#hsWrap td[data-r]');
      if (cell) { H.act = { r: +cell.getAttribute('data-r'), c: +cell.getAttribute('data-c') }; paintSel(); } };
    var stop = function () { document.removeEventListener('mousemove', drag); document.removeEventListener('mouseup', stop); };
    document.addEventListener('mousemove', drag); document.addEventListener('mouseup', stop);
  }
  function onKey(ev) {
    if (H.editing) return;
    var k = ev.key, ctl = ev.ctrlKey || ev.metaKey;
    if (ctl && (k === 'z' || k === 'Z')) { ev.preventDefault(); undoRedo(ev.shiftKey); return; }
    if (ctl && (k === 'y' || k === 'Y')) { ev.preventDefault(); undoRedo(true); return; }
    if (ctl && (k === 'd' || k === 'D')) { ev.preventDefault(); fillDown(); return; }
    if (ctl && (k === 's' || k === 'S')) { ev.preventDefault(); save(); return; }
    if (ctl && (k === 'a' || k === 'A')) { ev.preventDefault(); H.anc = { r: 0, c: 0 }; H.act = { r: H.rows.length - 1, c: H.vc.length - 1 }; paintSel(); return; }
    if (ctl) return;   // Ctrl+C / V / X: the copy / paste events
    var page = Math.max(1, Math.floor(H.wrap.clientHeight / 31) - 2);
    var nav = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], PageUp: [-page, 0], PageDown: [page, 0] };
    if (nav[k]) { ev.preventDefault(); move(nav[k][0], nav[k][1], ev.shiftKey); return; }
    if (k === 'Home') { ev.preventDefault(); move(0, -H.vc.length, ev.shiftKey); return; }
    if (k === 'End') { ev.preventDefault(); move(0, H.vc.length, ev.shiftKey); return; }
    if (k === 'Tab') { ev.preventDefault(); move(0, ev.shiftKey ? -1 : 1, false); return; }
    if (k === 'Enter' || k === 'F2') { ev.preventDefault(); startEdit(); return; }
    if (k === 'Delete' || k === 'Backspace') { ev.preventDefault(); clearSel(); return; }
    if (k === ' ' && H.vc[H.act.c] && H.vc[H.act.c].type === 'check') { ev.preventDefault(); startEdit(); return; }
    if (k === 'Escape') { ev.preventDefault(); H.anc = { r: H.act.r, c: H.act.c }; paintSel(); return; }
    if (k.length === 1 && !ev.altKey) { var c = H.vc[H.act.c], fk = c && fmtOf(c).kind; if (!c || c.lock || fk === 'check') return;
      ev.preventDefault(); if (fk === 'list') startEdit(); else startEdit(k); }
  }

  window.HrSheet = { open: open, close: close, _t: { cols: cols, parse: parse, show: show, parseTsv: parseTsv, get: function () { return H; } } };
})();
