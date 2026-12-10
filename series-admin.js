/* series-admin.js  =  window.SarvSeriesAdmin                                                     (2026-12-10)
   ERP > Admin Panel > Number Series: the Admin edits, for every document series, its FORMAT (text + {FY} {FY2} {YYYY} {YY}),
   the pinned financial year, the number of DIGITS and the FIRST number. Saved in app_settings 'number_series' with the Admin PIN
   (admin_save_setting), read by series-cfg.js (ERP, mobile) and, through the `rules` it carries, by the server (sql/NUMBER_SERIES_MIGRATION.sql).
   Loaded last in index.html; uses store-core.js globals (SB, byId, escText, showToast, askSecret, isAdmin, srsToken_). */
(function (g) {
  'use strict';
  var NS = { draft: {}, ready: null, busy: false, loaded: false, savedBy: '', savedAt: '', last: {} };
  var TOKENS = ['{FY}', '{FY2}', '{YYYY}', '{YY}', '{CY}'];

  function $(id) { return document.getElementById(id); }
  function esc(s) { return (g.escText ? g.escText(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; })); }
  function toast(m, t) { if (g.showToast) g.showToast(m, t); }
  function SS() { return g.SarvSeries; }
  // SB / sarvCurrentUser are top-level const / let of store-core.js: visible by name to this classic script, not as window.* properties
  function sb() { return typeof SB !== 'undefined' ? SB : null; }
  function who() { try { if (typeof sarvCurrentUser !== 'undefined' && sarvCurrentUser) return sarvCurrentUser.name || sarvCurrentUser.user_name || 'Admin'; } catch (e) {} return 'Admin'; }

  function styles() {
    if ($('nsStyle')) return;
    var s = document.createElement('style'); s.id = 'nsStyle';
    s.textContent = '#ap_nsPane .ns-note{background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:9px 12px;font-size:12px;color:#1e3a8a;margin-bottom:10px;line-height:1.5;}'
      + '#ap_nsPane .ns-warn{background:#fffbeb;border-color:#fde68a;color:#92400e;}#ap_nsPane .ns-bad{background:#fef2f2;border-color:#fecaca;color:#991b1b;}'
      + '#ap_nsPane h4{margin:14px 0 6px;font-size:13px;color:#0f172a;}'
      + '#ap_nsPane .ns-wrap{overflow-x:auto;}'
      + '#ap_nsPane table{width:100%;min-width:1000px;table-layout:fixed;border-collapse:collapse;font-size:12px;background:#fff;}'   /* ONE column grid for every group table: the inputs line up vertically from the first table to the last */
      + '#ap_nsPane th{background:#f1f5f9;text-align:left;padding:6px 8px;font-size:11px;color:#334155;white-space:nowrap;}'
      + '#ap_nsPane td{padding:6px 8px;border-top:1px solid #f1f5f9;vertical-align:top;}'
      + '#ap_nsPane input.ns-in{padding:5px 7px;border:1px solid #cbd5e1;border-radius:6px;font-family:ui-monospace,Consolas,monospace;font-size:12px;text-transform:uppercase;}'
      + '#ap_nsPane input.ns-in{box-sizing:border-box;width:100%;}#ap_nsPane td,#ap_nsPane th{overflow:hidden;text-overflow:ellipsis;}#ap_nsPane td:nth-child(6){overflow:visible;}'
      + '#ap_nsPane tr.ns-chg td{background:#fffbe6;}#ap_nsPane tr.ns-err td{background:#fef2f2;}'
      + '#ap_nsPane .ns-ex{font-family:ui-monospace,Consolas,monospace;font-weight:800;color:#0f172a;white-space:nowrap;}'
      + '#ap_nsPane .ns-sub{font-size:10.5px;color:#64748b;margin-top:2px;}#ap_nsPane .ns-e{font-size:11px;color:#b91c1c;font-weight:700;margin-top:3px;}'
      + '#ap_nsPane .ns-tk{display:inline-block;margin:0 4px 0 0;padding:2px 8px;border-radius:999px;border:1px solid #cbd5e1;background:#f8fafc;font-size:11px;font-weight:800;cursor:pointer;font-family:ui-monospace,Consolas,monospace;}'
      + '#ap_nsPane .ns-btn{padding:6px 12px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;font-weight:800;font-size:12px;cursor:pointer;}'
      + '#ap_nsPane .ns-btn.go{background:#2563eb;border-color:#2563eb;color:#fff;}#ap_nsPane .ns-btn:disabled{opacity:.45;cursor:not-allowed;}';
    document.head.appendChild(s);
  }

  // effective values of one row: the draft over what is saved
  function val(d) {
    var base = SS().one(d.key), dr = NS.draft[d.key] || {};
    return {
      tpl: dr.tpl != null ? dr.tpl : base.tpl,
      fy: dr.fy != null ? dr.fy : base.fy,
      pad: dr.pad != null ? dr.pad : base.pad,
      start: dr.start != null ? dr.start : base.start
    };
  }
  function exOf(v) { var p = SS().render(v.tpl, v.fy), n = Math.max(1, parseInt(v.start, 10) || 1), t = String(n); while (t.length < (parseInt(v.pad, 10) || 3)) t = '0' + t; return p + t; }
  function errOf(d, v) {
    var e = SS().problem(v.tpl, v.fy, d);
    if (e) return e;
    var pad = parseInt(v.pad, 10), st = parseInt(v.start, 10);
    if (!(pad >= 1 && pad <= 10)) return 'Digits must be between 1 and 10.';
    if (!(st >= 1)) return 'The first number must be 1 or more.';
    if (d.idBased && st !== 1) return 'The First number of this series stays 1: its figure is the record\'s own id.';
    var mine = SS().render(v.tpl, v.fy), dup = null;
    SS().DEFS.forEach(function (o) { if (o.key !== d.key && !dup && SS().render(val(o).tpl, val(o).fy) === mine) dup = o; });
    if (dup) return 'Same prefix as "' + dup.label + '": two series would share numbers.';
    // one prefix must not start with another's: the server picks digits by the longest base
    var base = String(v.tpl).split('{')[0], clash = null;
    SS().DEFS.forEach(function (o) {
      if (o.key === d.key || clash) return;
      var ob = String(val(o).tpl).split('{')[0];
      if (ob === base) clash = o;
    });
    if (clash) return 'The text before the first {token} is the same as in "' + clash.label + '": give each series its own starting text.';
    return '';
  }
  function changed(d) {
    var base = SS().one(d.key), dr = NS.draft[d.key]; if (!dr) return false;
    var v = val(d);
    return v.tpl !== base.tpl || v.fy !== base.fy || +v.pad !== base.pad || +v.start !== base.start;
  }

  function rowHtml(d) {
    var v = val(d), e = errOf(d, v), ch = changed(d), old = SS().one(d.key);
    var cur = SS().render(old.tpl, old.fy) + String(Math.max(old.start, 1)).padStart(old.pad, '0');
    return '<tr data-k="' + esc(d.key) + '" class="' + (e ? 'ns-err' : ch ? 'ns-chg' : '') + '">'
      + '<td><b>' + esc(d.label) + '</b><div class="ns-sub">' + esc(d.where) + '</div></td>'
      + '<td><input class="ns-in ns-tpl" data-f="tpl" value="' + esc(v.tpl) + '" spellcheck="false" autocomplete="off"></td>'
      + '<td><input class="ns-in ns-fy" data-f="fy" value="' + esc(v.fy) + '" placeholder="auto" title="Empty = follows the date (April to March). Type 2027-28 to pin the year until you change it." spellcheck="false" autocomplete="off"></td>'
      + '<td><input class="ns-in ns-num" data-f="pad" type="number" min="1" max="10" value="' + esc(v.pad) + '"></td>'
      + '<td><input class="ns-in ns-num" data-f="start" type="number" min="1" value="' + esc(v.start) + '"></td>'
      + '<td><div class="ns-ex" data-ex>' + esc(e ? '—' : exOf(v)) + '</div>'
      + (ch && !e ? '<div class="ns-sub">now: ' + esc(cur) + '</div>' : '')
      + '<div class="ns-sub" data-last>' + (NS.last[d.key] ? esc(NS.last[d.key]) : d.chk ? '<a href="#" data-chk="' + esc(d.key) + '">Check last number used</a>' : '') + '</div>'
      + (e ? '<div class="ns-e">' + esc(e) + '</div>' : '') + '</td>'
      + '<td><button type="button" class="ns-btn" data-reset="' + esc(d.key) + '"' + (ch || (NS.saved && NS.saved.series && NS.saved.series[d.key]) ? '' : ' disabled') + '>Default</button></td></tr>';
  }

  function paint() {
    var box = $('ap_nsPane'); if (!box) return;
    styles();
    if (!SS()) { box.innerHTML = '<div class="ns-note ns-bad">series-cfg.js did not load. Keep it in the same folder as the ERP.</div>'; return; }
    if (typeof g.isAdmin === 'function' && !g.isAdmin()) { box.innerHTML = '<div class="ns-note ns-bad">Only an Admin can change the number series.</div>'; return; }
    var groups = {}; SS().DEFS.forEach(function (d) { (groups[d.grp] = groups[d.grp] || []).push(d); });
    var anyErr = false, anyChg = false;
    SS().DEFS.forEach(function (d) { if (errOf(d, val(d))) anyErr = true; if (changed(d)) anyChg = true; });
    var h = '';
    if (NS.ready === false) h += '<div class="ns-note ns-bad"><b>One-time setup needed.</b> Run <b>sql/NUMBER_SERIES_MIGRATION.sql</b> once in the Supabase SQL Editor. Until then nothing can be saved here (the server would not know the new digits / formats). After that, every change is made on this screen.</div>';
    h += '<div class="ns-note"><b>How it works.</b> A number = <b>prefix</b> + <b>digits</b>. Write the prefix as a format: plain text plus <b>{FY}</b> (2026-27), <b>{FY2}</b> (26-27), <b>{YYYY}</b> (2026, the year the financial year starts), <b>{YY}</b> (26), <b>{CY}</b> (the calendar year). '
      + 'When the financial year changes, the prefix changes, so the numbers <b>start again from the First number</b> by themselves (no manual reset). '
      + 'A format without a year token keeps counting on. <b>Fixed year</b> pins the year (e.g. 2027-28) until you change it. '
      + 'Changes affect <b>new</b> numbers only: saved bills, PDFs and Print History keep the numbers they have.</div>';
    h += '<div class="ns-note ns-warn">Allowed characters: CAPITAL letters, digits and  /  -  _  .  Suffix text after the digits is not available: Bill Check, the Missing Bill No. report, Print History and the gate pages read the last digits of a number. <b>Gate series:</b> the number is kept per prefix, so a new year token or a new text starts it again from the First number. <b>Tempo-Bill and Leave</b> must keep a year token (they count per financial year); <b>Store Item Request</b> is a running sequence (no year token); Waste Sale and Issue Return formats must end with  /.</div>';
    ['Store 1', 'Store 2', 'Purchase', 'Packing', 'Gate-2', 'Gate-1', 'Other series'].forEach(function (gname) {
      if (!groups[gname]) return;
      h += '<h4>' + esc(gname) + '</h4><div class="ns-wrap"><table><colgroup><col style="width:220px"><col style="width:250px"><col style="width:110px"><col style="width:80px"><col style="width:100px"><col><col style="width:90px"></colgroup><thead><tr><th>Series</th><th>Format (prefix)</th><th>Fixed year</th><th>Digits</th><th>First no.</th><th>Next number looks like</th><th></th></tr></thead><tbody>'
        + groups[gname].map(rowHtml).join('') + '</tbody></table></div>';
    });
    h += '<div style="margin:10px 0 4px;">Insert into the Format box you are editing: ' + TOKENS.map(function (t) { return '<span class="ns-tk" data-tk="' + esc(t) + '">' + esc(t) + '</span>'; }).join('') + '</div>';
    h += '<div style="margin:12px 0;display:flex;gap:8px;align-items:center;flex-wrap:wrap;">'
      + '<button type="button" class="ns-btn go" id="ns_save"' + (anyErr || !anyChg || NS.ready === false || NS.busy ? ' disabled' : '') + '>Save changes (Admin PIN)</button>'
      + '<button type="button" class="ns-btn" id="ns_undo"' + (anyChg ? '' : ' disabled') + '>Undo unsaved changes</button>'
      + '<button type="button" class="ns-btn" id="ns_reload">Reload</button>'
      + '<span class="ns-sub">' + (NS.savedBy ? 'Last saved by ' + esc(NS.savedBy) + (NS.savedAt ? ' · ' + esc(NS.savedAt) : '') : 'Nothing saved yet: every series is as it always was.') + '</span></div>';
    h += '<h4>Still numbered outside this screen</h4><div class="ns-note">Amazon, Unloader / Approval request numbers and the Complaint numbers are not on this screen yet. Their current formats are unchanged.</div>';
    // keep the cursor where it was while retyping (the table is redrawn on every key)
    var a = document.activeElement, keep = null;
    if (a && a.closest && a.closest('#ap_nsPane') && a.dataset && a.dataset.f) {
      var tr = a.closest('tr'); keep = { k: tr && tr.dataset.k, f: a.dataset.f, s: a.selectionStart, e: a.selectionEnd };
    }
    box.innerHTML = h;
    if (keep && keep.k) {
      var el = box.querySelector('tr[data-k="' + keep.k + '"] [data-f="' + keep.f + '"]');
      if (el) { el.focus(); try { el.setSelectionRange(keep.s, keep.e); } catch (x) {} }
    }
  }

  function onInput(el) {
    var tr = el.closest('tr'); if (!tr || !el.dataset.f) return;
    var k = tr.dataset.k, f = el.dataset.f, v = el.value;
    var dr = NS.draft[k] = NS.draft[k] || {};
    dr[f] = (f === 'tpl' || f === 'fy') ? v.toUpperCase().replace(/\s+/g, '') : v;
    paint();
  }

  async function load() {
    styles();
    var box = $('ap_nsPane'); if (!box) return;
    if (!sb()) { box.innerHTML = '<div class="ns-note ns-bad">The database is not connected.</div>'; return; }
    box.innerHTML = '<div class="ap-empty">Loading…</div>';
    NS.draft = {}; NS.last = {};
    try {
      var r = await sb().from('app_settings').select('value').eq('key', 'number_series').maybeSingle();
      NS.saved = (r && !r.error && r.data && r.data.value) || null;
      if (SS()) SS().set(NS.saved);
      NS.savedBy = (NS.saved && NS.saved.savedBy) || ''; NS.savedAt = (NS.saved && NS.saved.savedAt) || '';
    } catch (e) { NS.saved = null; }
    try {
      var s = await sb().rpc('series_status', { p_token: g.srsToken_ ? g.srsToken_() : '' });
      NS.ready = !s.error && s.data && s.data.success === true;
    } catch (e) { NS.ready = false; }
    NS.loaded = true;
    paint();
  }

  async function check(key) {
    var d = SS().def(key); if (!d) return;
    var v = val(d), p = SS().render(SS().one(key).tpl, SS().one(key).fy);   // the CURRENT prefix (what is saved today)
    try {
      var r = await sb().rpc('series_last_', { p_token: g.srsToken_ ? g.srsToken_() : '', p_prefix: p });
      var dd = r.data || {};
      NS.last[key] = (r.error || dd.success === false) ? 'Could not read (run the SQL first)' : (dd.last ? 'Last used: ' + dd.lastNo : 'None used yet under ' + p);
    } catch (e) { NS.last[key] = 'Could not read'; }
    paint();
  }

  async function save() {
    if (NS.busy) return;
    var defs = SS().DEFS, errs = defs.filter(function (d) { return errOf(d, val(d)); });
    if (errs.length) return toast('Fix the red rows first: ' + errs[0].label, 'warn');
    var lines = defs.filter(changed).map(function (d) {
      var o = SS().one(d.key), v = val(d);
      return d.label + ':  ' + SS().render(o.tpl, o.fy) + String(o.start).padStart(o.pad, '0') + '  →  ' + exOf(v);
    });
    if (!lines.length) return;
    var pin = await g.askSecret({ title: 'Confirm with Admin PIN', subtitle: 'Save Number Series', recordInfo: lines.join('\n') + '\n\nOnly NEW numbers follow this; saved bills keep theirs.', label: 'Admin PIN', confirmText: 'Save' });
    if (pin == null) return;
    // build the whole setting: every series that differs from its built-in default is kept, plus the rules the server reads
    var series = {};
    defs.forEach(function (d) {
      var v = val(d);
      if (v.tpl !== d.tpl || v.fy || +v.pad !== d.pad || +v.start !== 1) series[d.key] = { tpl: v.tpl, fy: v.fy || '', pad: parseInt(v.pad, 10), start: parseInt(v.start, 10) };
    });
    var by = who();
    var now = new Date(), z = function (n) { return String(n).padStart(2, '0'); };
    var value = { v: 1, series: series, rules: SS().rulesOf(series), savedBy: by, savedAt: z(now.getDate()) + '-' + z(now.getMonth() + 1) + '-' + now.getFullYear() + ' ' + z(now.getHours()) + ':' + z(now.getMinutes()) };
    NS.busy = true; paint();
    try {
      var r = await sb().rpc('admin_save_setting', { p_key: 'number_series', p_value: value, p_admin_pin: String(pin).trim() });
      if (r.error) throw r.error;
      if (r.data === false) { toast('Incorrect Admin PIN: nothing was saved', 'error'); return; }
      SS().set(value);
      toast('Number Series saved. New numbers follow it from now on.');
      NS.draft = {}; NS.saved = value; NS.savedBy = by; NS.savedAt = value.savedAt; NS.last = {};
    } catch (e) { toast('Not saved: ' + esc(e.message || e), 'error'); }
    finally { NS.busy = false; paint(); }
  }

  function bind() {
    var box = $('ap_nsPane'); if (!box || box.dataset.nsBound) return;
    box.dataset.nsBound = '1';
    box.addEventListener('input', function (e) { if (e.target && e.target.matches && e.target.matches('input[data-f]')) onInput(e.target); });
    box.addEventListener('click', function (e) {
      var t = e.target;
      var tk = t.closest && t.closest('[data-tk]');
      if (tk) {
        var a = box.querySelector('input[data-f="tpl"]:focus') || (NS.lastKey && box.querySelector('tr[data-k="' + NS.lastKey + '"] input[data-f="tpl"]'));
        if (a) { var p = a.selectionStart == null ? a.value.length : a.selectionStart; a.value = a.value.slice(0, p) + tk.dataset.tk + a.value.slice(p); onInput(a); }
        else toast('Click inside a Format box first', 'warn');
        return;
      }
      var c = t.closest && t.closest('[data-chk]'); if (c) { e.preventDefault(); return check(c.dataset.chk); }
      var r = t.closest && t.closest('[data-reset]');
      if (r) { var d = SS().def(r.dataset.reset); NS.draft[d.key] = { tpl: d.tpl, fy: '', pad: d.pad, start: 1 }; return paint(); }
      if (t.id === 'ns_save') return save();
      if (t.id === 'ns_undo') { NS.draft = {}; return paint(); }
      if (t.id === 'ns_reload') return load();
    });
    box.addEventListener('focusin', function (e) { if (e.target && e.target.dataset && e.target.dataset.f === 'tpl') { var tr = e.target.closest('tr'); NS.lastKey = tr && tr.dataset.k; } });
    box.addEventListener('mousedown', function (e) { if (e.target.closest && e.target.closest('[data-tk]')) e.preventDefault(); });   // the click must not take the cursor out of the Format box
  }
  g.SarvSeriesAdmin = { load: function () { bind(); return load(); }, state: NS };
  if (document.readyState !== 'loading') bind(); else document.addEventListener('DOMContentLoaded', bind);
})(window);
