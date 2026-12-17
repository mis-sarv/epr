/* ════════════════════════════════════════════════════════════════════════════════════════════════
   FMS COLUMN FILTER   (fms-tracking.html, 2026-12-17)   window.FmsCF
   ────────────────────────────────────────────────────────────────────────────────────────────────
   Filter the rows of an FMS by ANY column, like the filter of a spreadsheet. The "Filter by any column" line of the filters has
   "+ Filter by column": pick a column, then tick the values you want (each with its count, a search box over them), and / or type
   a text it must contain, and for a date column a From / To date. Several columns can be filtered together (all must match);
   each active filter is a chip under the line: tap it to change it, × removes it, "Clear all" removes every one.
   The columns are the SAME as the report's (fms-report.js colsFor / colByKey): the document columns, every step's Planned /
   Actual / By / Late by / Details, and every data line of the record, so a new FMS or a new step needs nothing here.
   Hooked into the page by two lines: filtered() calls FmsCF.apply(flow, list) and paint() calls FmsCF.paintBar(all). The
   report popup downloads what is shown, so it follows these filters too. Filters live while the page is open (per FMS).
   ════════════════════════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var CF = {};   // flow -> [{k, h, vals: [..] | null, text: '', from: '', to: ''}]
  var M = { flow: '', all: [], cols: [], k: '', counts: null, vals: {}, text: '', from: '', to: '', q: '', dateLike: false };
  function Q(id) { return document.getElementById(id); }
  function E(s) { return window.esc ? window.esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var DATE_RE = /^(\d{2})\/(\d{2})\/(\d{4})(?: \d{2}:\d{2})?$/;
  function keyOf(v) { var s = String(v == null ? '' : v); var m = DATE_RE.exec(s); return m ? m[1] + '/' + m[2] + '/' + m[3] : s; }
  function iso(v) { var m = DATE_RE.exec(String(v || '')); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; }
  // the page's S is a const of its script (not a property of window): read it through typeof
  function curFlow() { try { return (typeof S !== 'undefined' && S && S.flow) || ''; } catch (e) { return ''; } }
  function list(flow) { return CF[flow] || (CF[flow] = []); }

  /* ── the engine ── */
  function pass(f, col, e) {
    var raw = window.FmsReport.cell(col, e), low = raw.toUpperCase();
    if (f.vals && f.vals.length && f.vals.indexOf(keyOf(raw)) < 0) return false;
    if (f.text) { var words = f.text.toUpperCase().split(/\s+/).filter(Boolean); for (var i = 0; i < words.length; i++) if (low.indexOf(words[i]) < 0) return false; }
    if (f.from || f.to) { var d = iso(raw); if (!d) return false; if (f.from && d < f.from) return false; if (f.to && d > f.to) return false; }
    return true;
  }
  function apply(flow, rows) {
    var fs = list(flow).filter(function (f) { return (f.vals && f.vals.length) || f.text || f.from || f.to; });
    if (!fs.length || !window.FmsReport) return rows;
    var cols = fs.map(function (f) { return window.FmsReport.colByKey(flow, f.k); });
    return rows.filter(function (e) { for (var i = 0; i < fs.length; i++) { if (!cols[i]) continue; if (!pass(fs[i], cols[i], e)) return false; } return true; });
  }

  /* ── the line under "Filter by any column" ── */
  function summary(f) {
    var parts = [];
    if (f.vals && f.vals.length) parts.push(f.vals.slice(0, 2).map(function (v) { return v === '' ? '(Blank)' : v; }).join(', ') + (f.vals.length > 2 ? ' +' + (f.vals.length - 2) : ''));
    if (f.text) parts.push('contains "' + f.text + '"');
    if (f.from || f.to) parts.push((f.from ? f.from.split('-').reverse().join('/') : '…') + ' to ' + (f.to ? f.to.split('-').reverse().join('/') : '…'));
    return parts.join(' · ');
  }
  // the line of buttons + chips; drawn under the page's filters (#cfBar) and inside the report popup (#frCfBar)
  function barHtml(flow) {
    var fs = flow ? list(flow) : [];
    return '<div class="cf-row"><button type="button" class="chip" data-cf-act="add">+ Filter by column</button>'
      + fs.map(function (f, i) { return '<span class="chip on cf-chip" data-cf-edit="' + i + '" title="Change this filter"><b>' + E(f.h) + ':</b> ' + E(summary(f)) + '<button type="button" class="cf-x" data-cf-del="' + i + '" aria-label="Remove this filter">&#10005;</button></span>'; }).join('')
      + (fs.length > 1 ? '<button type="button" class="chip" data-cf-act="clear">Clear all</button>' : '') + '</div>';
  }
  function paintBar(all) {
    css();
    if (all) M.all = all;
    var flow = curFlow(), h = barHtml(flow);
    ['cfBar', 'frCfBar'].forEach(function (id) { var bar = Q(id); if (bar) bar.innerHTML = h; });
  }

  /* ── the popup ── */
  function css() {
    if (Q('cfCss')) return;
    var s = document.createElement('style'); s.id = 'cfCss';
    s.textContent = '.cf-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.cf-chip{display:inline-flex;gap:5px;align-items:center;max-width:100%}.cf-chip b{font-weight:700}'
      + '.cf-x{border:0;background:rgba(255,255,255,.28);color:inherit;width:18px;height:18px;border-radius:50%;cursor:pointer;font-size:10px;line-height:1;padding:0}'
      + '#cfModal{position:fixed;inset:0;z-index:92;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center}@media(min-width:768px){#cfModal{align-items:center;padding:16px}}'
      + '#cfBox{background:var(--bg);color:var(--text);width:100%;max-width:520px;max-height:92vh;display:flex;flex-direction:column;border-radius:18px 18px 0 0;box-shadow:0 20px 60px rgba(0,0,0,.35)}@media(min-width:768px){#cfBox{border-radius:18px}}'
      + '#cfBox .hd{padding:14px 16px 8px;display:flex;justify-content:space-between;align-items:center;gap:10px}#cfBox h2{margin:0;font-size:17px}'
      + '#cfBox .bd{padding:0 16px 8px;overflow:auto;flex:1;min-height:0}#cfBox .ft{padding:10px 16px 14px;display:flex;gap:8px;border-top:1px solid var(--sep)}'
      + '#cfBox .x{width:32px;height:32px;border-radius:50%;border:0;background:var(--fill);color:var(--text);cursor:pointer}'
      + '#cfBox .lb{font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;margin:10px 0 5px;display:flex;justify-content:space-between;align-items:center}'
      + '#cfBox .lb button{border:0;background:none;color:var(--blue);font:inherit;font-weight:700;cursor:pointer;text-transform:none}'
      + '#cfBox .in{width:100%;font:inherit;font-size:14px;color:var(--text);background:var(--fill2);border:1px solid var(--sep);border-radius:9px;padding:8px 10px;outline:none}'
      + '#cfBox .vals{background:var(--card);border-radius:12px;max-height:38vh;overflow:auto;box-shadow:var(--shadow)}'
      + '#cfBox .v{display:flex;align-items:center;gap:9px;padding:8px 12px;border-bottom:1px solid var(--sep);cursor:pointer;font-size:14px}#cfBox .v:last-child{border-bottom:0}'
      + '#cfBox .v span.t{flex:1;min-width:0;word-break:break-word}#cfBox .v small{color:var(--muted);font-weight:700}#cfBox .v input{width:18px;height:18px;flex:none}'
      + '#cfBox .row2{display:flex;gap:8px}#cfBox .row2>*{flex:1;min-width:0}'
      + '#cfBox .b{flex:1;border:0;border-radius:12px;padding:12px;font:700 14px/1 inherit;font-family:inherit;cursor:pointer}'
      + '#cfBox .b.ok{background:var(--blue);color:#fff}#cfBox .b.no{background:var(--fill);color:var(--text)}#cfBox .b.rm{background:none;color:var(--red);flex:none;padding:12px 6px}';
    document.head.appendChild(s);
  }
  function colSelectHtml() {
    var groups = [], gm = {};
    M.cols.forEach(function (c) { var g = c.grp ? (c.grp === 'Data' ? 'Data of the record' : 'Step · ' + c.grp) : 'Document'; if (!gm[g]) { gm[g] = []; groups.push(g); } gm[g].push(c); });
    return '<select class="in" id="cfCol"><option value="">Choose a column…</option>' + groups.map(function (g) {
      return '<optgroup label="' + E(g) + '">' + gm[g].map(function (c) { return '<option value="' + E(c.k) + '"' + (c.k === M.k ? ' selected' : '') + '>' + E(c.grp && c.grp !== 'Data' ? c.h.replace(c.grp + ' · ', '') : c.h) + '</option>'; }).join('') + '</optgroup>';
    }).join('') + '</select>';
  }
  function readCounts() {
    var col = M.cols.filter(function (c) { return c.k === M.k; })[0]; M.counts = null; M.dateLike = false;
    if (!col) return;
    var map = {}, n = 0, dl = 0, nonBlank = 0;
    M.all.forEach(function (e) { var raw = window.FmsReport.cell(col, e), k = keyOf(raw); map[k] = (map[k] || 0) + 1; n++; if (raw) { nonBlank++; if (DATE_RE.test(raw)) dl++; } });
    M.dateLike = nonBlank > 0 && dl >= nonBlank * 0.8;
    M.counts = Object.keys(map).sort(function (a, b) { if (a === '') return 1; if (b === '') return -1; return a.localeCompare(b, undefined, { numeric: true }); }).map(function (k) { return [k, map[k]]; });
  }
  function paintVals() {
    var box = Q('cfVals'); if (!box) return;
    var q = M.q.toUpperCase(), rows = (M.counts || []).filter(function (r) { return !q || (r[0] === '' ? '(BLANK)' : r[0].toUpperCase()).indexOf(q) >= 0; });
    var shown = rows.slice(0, 400);
    box.innerHTML = shown.length ? shown.map(function (r) {
      return '<label class="v"><input type="checkbox" data-cf-v="' + E(r[0]) + '"' + (M.vals[r[0]] ? ' checked' : '') + '><span class="t">' + E(r[0] === '' ? '(Blank)' : r[0]) + '</span><small>' + r[1] + '</small></label>';
    }).join('') + (rows.length > 400 ? '<div class="v"><span class="t" style="color:var(--muted)">' + (rows.length - 400) + ' more: type in the search box to narrow</span></div>' : '') : '<div class="v"><span class="t" style="color:var(--muted)">Nothing matches</span></div>';
    var c = Q('cfSel'); if (c) c.textContent = Object.keys(M.vals).filter(function (k) { return M.vals[k]; }).length + ' ticked';
  }
  function paintBody() {
    var b = Q('cfBody'); if (!b) return;
    if (!M.k) { b.innerHTML = '<div class="lb">Pick a column above, then tick the values to keep.</div>'; return; }
    b.innerHTML = '<div class="lb"><span>Values (<span id="cfSel"></span>)</span><span><button type="button" id="cfAll">Tick all shown</button> <button type="button" id="cfNone">Clear</button></span></div>'
      + '<input class="in" id="cfQ" placeholder="Search the values…" autocomplete="off" value="' + E(M.q) + '" style="margin-bottom:6px"><div class="vals" id="cfVals"></div>'
      + '<div class="lb">Or the text must contain</div><input class="in" id="cfText" placeholder="Words (all must be found)" autocomplete="off" value="' + E(M.text) + '">'
      + (M.dateLike ? '<div class="lb">Date from / to</div><div class="row2"><input type="date" class="in" id="cfFrom" value="' + E(M.from) + '"><input type="date" class="in" id="cfTo" value="' + E(M.to) + '"></div>' : '');
    paintVals();
  }
  function pick(k, existing) {
    M.k = k; M.q = ''; M.vals = {}; M.text = ''; M.from = ''; M.to = '';
    readCounts();
    if (existing) { (existing.vals || []).forEach(function (v) { M.vals[v] = true; }); M.text = existing.text || ''; M.from = existing.from || ''; M.to = existing.to || ''; }
    paintBody();
    var rm = Q('cfRemove'); if (rm) rm.style.display = existing ? '' : 'none';
  }
  function openModal(editIdx) {
    css();
    var flow = curFlow(); if (!flow || !window.FmsReport) return;
    M.flow = flow; M.cols = window.FmsReport.colsFor(flow, M.all); M.k = '';
    var ex = editIdx != null ? list(flow)[editIdx] : null;
    var m = Q('cfModal');
    if (!m) { m = document.createElement('div'); m.id = 'cfModal'; m.innerHTML = '<div id="cfBox" role="dialog" aria-modal="true"></div>'; document.body.appendChild(m); wire(m); }
    Q('cfBox').innerHTML = '<div class="hd"><h2>Filter by column</h2><button type="button" class="x" id="cfClose" aria-label="Close">&#10005;</button></div>'
      + '<div class="bd"><div class="lb">Column</div>' + colSelectHtml() + '<div id="cfBody"></div></div>'
      + '<div class="ft"><button type="button" class="b rm" id="cfRemove" style="display:none">Remove</button><button type="button" class="b no" id="cfCancel">Cancel</button><button type="button" class="b ok" id="cfApply">Apply</button></div>';
    m.style.display = 'flex';
    if (ex) { Q('cfCol').value = ex.k; M.editing = editIdx; pick(ex.k, ex); } else { M.editing = null; paintBody(); }
  }
  function close() { var m = Q('cfModal'); if (m) m.style.display = 'none'; }
  function apply1() {
    if (!M.k) return close();
    var vals = Object.keys(M.vals).filter(function (k) { return M.vals[k]; }), col = M.cols.filter(function (c) { return c.k === M.k; })[0];
    var f = { k: M.k, h: col ? col.h : M.k, vals: vals.length ? vals : null, text: String(M.text || '').trim(), from: M.from || '', to: M.to || '' };
    var fl = list(M.flow), at = fl.findIndex(function (x) { return x.k === M.k; });
    if (!f.vals && !f.text && !f.from && !f.to) { if (at >= 0) fl.splice(at, 1); }   // nothing chosen = no filter on that column
    else if (at >= 0) fl[at] = f; else fl.push(f);
    close(); redraw();
  }
  function redraw() { try { paint(); } catch (e) { paintBar(); } paintBar(); if (typeof api.onChange === 'function') { try { api.onChange(); } catch (e) { } } }
  function wire(m) {
    m.addEventListener('mousedown', function (e) { if (e.target === m) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && m.style.display !== 'none') close(); });
    m.addEventListener('click', function (ev) {
      var t = ev.target.closest && ev.target.closest('button'); if (!t) return;
      if (t.id === 'cfClose' || t.id === 'cfCancel') close();
      else if (t.id === 'cfApply') apply1();
      else if (t.id === 'cfRemove') { var fl = list(M.flow), at = fl.findIndex(function (x) { return x.k === M.k; }); if (at >= 0) fl.splice(at, 1); close(); redraw(); }
      else if (t.id === 'cfAll') { var q = M.q.toUpperCase(); (M.counts || []).forEach(function (r) { if (!q || (r[0] === '' ? '(BLANK)' : r[0].toUpperCase()).indexOf(q) >= 0) M.vals[r[0]] = true; }); paintVals(); }
      else if (t.id === 'cfNone') { M.vals = {}; paintVals(); }
    });
    m.addEventListener('change', function (ev) {
      var t = ev.target;
      if (t.id === 'cfCol') { var ex = list(M.flow).filter(function (x) { return x.k === t.value; })[0]; pick(t.value, ex || null); }
      else if (t.getAttribute && t.getAttribute('data-cf-v') != null) { M.vals[t.getAttribute('data-cf-v')] = t.checked; var c = Q('cfSel'); if (c) c.textContent = Object.keys(M.vals).filter(function (k) { return M.vals[k]; }).length + ' ticked'; }
      else if (t.id === 'cfFrom') M.from = t.value; else if (t.id === 'cfTo') M.to = t.value;
    });
    m.addEventListener('input', function (ev) {
      var t = ev.target;
      if (t.id === 'cfQ') { M.q = t.value; paintVals(); } else if (t.id === 'cfText') M.text = t.value;
    });
  }
  function init() {
    document.addEventListener('click', function (ev) {
      var t = ev.target.closest && ev.target.closest('#cfBar button, #cfBar .cf-chip, #frCfBar button, #frCfBar .cf-chip'); var cf = curFlow(); if (!t || !cf) return;
      var act = t.getAttribute && t.getAttribute('data-cf-act');
      if (act === 'add') return openModal(null);
      if (act === 'clear') { CF[cf] = []; return redraw(); }
      var del = t.getAttribute && t.getAttribute('data-cf-del');
      if (del != null) { ev.stopPropagation(); list(cf).splice(+del, 1); return redraw(); }
      var ed = t.getAttribute && t.getAttribute('data-cf-edit');
      if (ed != null) openModal(+ed);
    });
  }
  init();
  var api = window.FmsCF = { setAll: function (a) { M.all = a || []; }, onChange: null, apply: apply, paintBar: paintBar, open: openModal, clear: function (flow) { CF[flow || curFlow()] = []; }, _CF: CF, _M: M };
})();
