/* ════════════════════════════════════════════════════════════════════════════════════════════════
   FMS REPORT   (fms-tracking.html, 2026-12-17)   window.FmsReport
   ────────────────────────────────────────────────────────────────────────────────────────────────
   The report popup of the Gates (gate-reports.js) for ONE FMS: the download button of the top bar opens it. Same controls:
     - Rows: what is ON SCREEN (the filters / search / quick chips of the page) or ALL rows loaded; optional From / To narrowing by the date the
       document started;
     - Columns as toggle buttons: the document columns (Document, Details, Party, Status, Waiting at, To do, Delay, Follow-ups, Latest promise,
       Started, Completed), for EVERY step its Planned / Actual / By / Late by / Details, and every data line of the record (the row sheet's
       lines, found by themselves: a new FMS or a new line needs nothing here);
     - Arrange column order (hold and drag / arrows) with a name box per column (the heading used in the file) and the PDF header (title line);
     - Sort by any column + direction; PDF orientation (compulsory for PDF / WhatsApp, nothing pre-chosen) + binding margin with the '+' punching
       mark; PDF text size; CSV / Excel / PDF / WhatsApp;
     - PREVIEW (full screen): the real PDF page exactly as it will be downloaded (same makePdf), with orientation, text size and each column's
       WIDTH (mm) adjustable on the left, and a table view for devices that cannot show a PDF inside the page.
     - The ADMIN fixes the defaults of an FMS for everybody (columns in their order, headings, PDF header, text size, margin, orientation, Sort
       by): Admin PIN, app_settings 'fms_report_defaults' = {flow: {...}} through admin_save_setting (no SQL file); read by everyone straight from
       app_settings and kept in localStorage fmt_rcfg_v1.
   Uses the page's globals at call time: S, FLOWS, filtered, stepsOf, evalRow, late, fuColumns, esc, $, toast, SUPABASE_URL, SUPABASE_ANON.
   A new plain column = one entry in baseCols(); nothing else changes.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var LIBS = {
    pdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
    table: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js',
    xlsx: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
  };
  var MAX_ROWS = 20, FS_MIN = 8, FS_MAX = 16, FS_DEF = 10, BIND_DEF = 1.25, BIND_MIN = 0.5, BIND_MAX = 2.5, MM_IN = 25.4, PV_MAX = 300, KEY = 'fms_report_defaults', LSK = 'fmt_rcfg_v1';
  var STATUS = { run: 'Running', over: 'Delayed', done: 'Completed', hold: 'On Hold', rej: 'Rejected', cancel: 'Cancelled' };
  var R = { flow: '', scope: 'screen', from: '', to: '', dateOn: false, cols: {}, order: [], labels: {}, title: '', fs: FS_DEF, orient: '', bind: BIND_DEF, widths: {}, sortKey: '', sortDir: 'asc', touched: false, busy: false, ev: [], all: [], colsCache: null };
  var CFG = { byFlow: {}, at: 0, busy: null, ok: false };
  try { var cc = JSON.parse(localStorage.getItem(LSK) || 'null'); if (cc && typeof cc === 'object') CFG.byFlow = cc; } catch (e) { }

  /* ── helpers ── */
  var z = function (n) { return String(n).padStart(2, '0'); };
  function dayStr(d) { return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); }
  function full(d) { if (!d) return ''; d = d instanceof Date ? d : new Date(d); return isNaN(d) ? '' : z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); }
  function dmyS(s) { var p = String(s || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : s; }
  function E(s) { return window.esc ? window.esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function Q(id) { return document.getElementById(id); }
  function say(m, bad) { try { toast(m, bad); } catch (e) { alert(m); } }
  function isAdmin() { try { return !!(S.me && S.me.admin); } catch (e) { return false; } }
  function lateTxt(ms, flow) { try { return late(ms, flow || R.flow); } catch (e) { return Math.round(ms / 60000) + ' min'; } }
  function pdfText(v) { return String(v == null ? '' : v).replace(/₹/g, 'Rs ').replace(/[^\x20-\x7E -ÿ]/g, '?'); }

  /* ── columns ── */
  function baseCols() {
    var flow = R.flow, F = FLOWS[flow];
    return [
      { k: 'doc', h: F.head || 'Document', on: 1, v: function (e) { return F.title(e.r); } },
      { k: 'details', h: 'Details', on: 1, v: function (e) { return F.sub(e.r); } },
      { k: 'party', h: 'Party / Machine', on: 1, v: function (e) { return F.party(e.r); } },
      { k: 'status', h: 'Status', on: 1, v: function (e) { return STATUS[e.status] || e.status; } },
      { k: 'waiting', h: 'Waiting at', on: 1, v: function (e) { return e.cur ? e.cur.label : ''; } },
      { k: 'todo', h: 'To do', on: 1, v: function (e) { return e.cur ? (e.cur.who || e.cur.doer || '') : ''; } },
      { k: 'delay', h: 'Delay', on: 1, v: function (e) { return e.delay ? lateTxt(e.delay, flow) : ''; } },
      { k: 'fu', h: 'Follow-ups', v: function (e) { return e.cur && e.cur.fu ? e.cur.fu.n : ''; } },
      { k: 'promise', h: 'Latest promise', v: function (e) { return e.cur && e.cur.fu && e.cur.fu.revised ? dmyS(String(e.cur.fu.revised).slice(0, 10)) : ''; } },
      { k: 'started', h: 'Started', v: function (e) { return full(e.startAt); } },
      { k: 'ended', h: 'Completed on', v: function (e) { return full(e.endAt); } }
    ];
  }
  function stepCols() {
    var out = [], flow = R.flow;
    stepsOf(flow).forEach(function (s, i) {
      var st = function (e) { return e.steps[i] || {}; }, L = s.label;
      out.push({ k: 's:' + s.code + ':p', h: L + ' · Planned', grp: L, v: function (e) { var x = st(e); return x.plan ? full(x.plan) : ''; } });
      out.push({ k: 's:' + s.code + ':a', h: L + ' · Actual', grp: L, v: function (e) { var x = st(e); return x.st === 'na' ? 'n/a' : x.st === 'skip' ? 'skipped' : x.at ? full(x.at) : ''; } });
      out.push({ k: 's:' + s.code + ':b', h: L + ' · By', grp: L, v: function (e) { return st(e).by || ''; } });
      out.push({ k: 's:' + s.code + ':l', h: L + ' · Late by', grp: L, v: function (e) { var x = st(e); return x.late ? lateTxt(x.late, flow) : x.over ? lateTxt(x.over, flow) + ' (still waiting)' : ''; } });
      out.push({ k: 's:' + s.code + ':d', h: L + ' · Details', grp: L, v: function (e) { return (st(e).lines || []).join(' · '); } });
    });
    return out;
  }
  function infoCol(flow, slug, h) {
    return { k: 'i:' + slug, h: h || slug, grp: 'Data', slug: slug, v: function (e) { var cs = []; try { cs = fuColumns(flow, e.r) || []; } catch (x) { cs = []; } var f = cs.filter(function (y) { return y[0] === slug; })[0]; return f ? f[2] : ''; } };
  }
  function infoCols() {   // every data line of the record, by the heading of the row sheet
    var seen = {}, out = [], flow = R.flow;
    (R.all || []).forEach(function (e) {
      var cs = []; try { cs = fuColumns(flow, e.r) || []; } catch (x) { cs = []; }
      cs.forEach(function (c) { if (!seen[c[0]]) { seen[c[0]] = 1; out.push(infoCol(flow, c[0], c[1])); } });
    });
    return out;
  }
  // the same columns for the column filter of the page (fms-colfilter.js): they do not touch the report popup's own state
  function withFlow(flow, all, fn) { var sf = R.flow, sa = R.all, sc = R.colsCache; R.flow = flow; R.all = all || []; R.colsCache = null; try { return fn(); } finally { R.flow = sf; R.all = sa; R.colsCache = sc; } }
  function colsFor(flow, all) { return withFlow(flow, all, function () { return baseCols().concat(stepCols(), infoCols()); }); }
  function colByKey(flow, key) {
    if (String(key).indexOf('i:') === 0) return infoCol(flow, String(key).slice(2), '');
    return withFlow(flow, [], function () { return baseCols().concat(stepCols()).filter(function (c) { return c.k === key; })[0] || null; });
  }
  function colsOf() { if (!R.colsCache) R.colsCache = baseCols().concat(stepCols(), infoCols()); return R.colsCache; }
  function cell(c, e) { var v = ''; try { v = c.v(e); } catch (x) { v = ''; } return String(v == null ? '' : v).replace(/\s*[\r\n]+\s*/g, ' ').trim(); }
  function orderedCols() {
    var all = colsOf(), by = {}, out = [], seen = {};
    all.forEach(function (c) { by[c.k] = c; });
    (R.order || []).forEach(function (k) { if (by[k] && !seen[k]) { seen[k] = 1; out.push(by[k]); } });
    all.forEach(function (c) { if (!seen[c.k]) out.push(c); });
    return out;
  }
  function chosenCols() {
    var L = R.labels || {};
    return orderedCols().filter(function (c) { return R.cols[c.k]; }).map(function (c) { return Object.assign({}, c, { h: (L[c.k] && String(L[c.k]).trim()) || c.h, h0: c.h }); });
  }
  function setOrder(keys) { var rest = orderedCols().filter(function (c) { return !R.cols[c.k]; }).map(function (c) { return c.k; }); R.order = keys.concat(rest); R.touched = true; }

  /* ── the Admin's defaults of an FMS ── */
  function cfgOf() { return CFG.byFlow[R.flow] || null; }
  function defaultCols() {
    var o = {}, cfg = cfgOf(), valid = colsOf(), set = {}, any = false;
    if (cfg && cfg.cols && cfg.cols.length) { cfg.cols.forEach(function (k) { set[k] = 1; }); valid.forEach(function (c) { o[c.k] = !!set[c.k]; if (o[c.k]) any = true; }); if (any) return o; o = {}; }
    valid.forEach(function (c) { o[c.k] = !!c.on; });
    return o;
  }
  function defaultOrder() { var cfg = cfgOf(), v = {}; if (!(cfg && cfg.cols && cfg.cols.length)) return []; colsOf().forEach(function (c) { v[c.k] = 1; }); return cfg.cols.map(String).filter(function (k) { return v[k]; }); }
  function defaultLabels() { var cfg = cfgOf(), o = {}, L = cfg && cfg.labels && typeof cfg.labels === 'object' ? cfg.labels : null; if (!L) return o; colsOf().forEach(function (c) { var v = L[c.k]; if (typeof v === 'string' && v.trim() && v.trim() !== c.h) o[c.k] = v.trim().slice(0, 60); }); return o; }
  function defaultTitle() { var cfg = cfgOf(); return cfg && cfg.pdfTitle ? String(cfg.pdfTitle).slice(0, 120) : ''; }
  function defaultFs() { var cfg = cfgOf(), f = cfg ? Math.round(+cfg.fs) : 0; return f >= FS_MIN && f <= FS_MAX ? f : FS_DEF; }
  function defaultBind() { var cfg = cfgOf(), b = cfg && cfg.bind != null && cfg.bind !== '' ? +cfg.bind : NaN; return isFinite(b) && b >= BIND_MIN && b <= BIND_MAX ? b : BIND_DEF; }
  function defaultOrient() { var cfg = cfgOf(), o = cfg && cfg.orient ? String(cfg.orient).toLowerCase() : ''; return o === 'landscape' || o === 'portrait' ? o : ''; }
  function defaultSort() { var cfg = cfgOf(), k = cfg && cfg.sortKey ? String(cfg.sortKey) : ''; return k && colsOf().some(function (c) { return c.k === k; }) ? { k: k, d: cfg.sortDir === 'desc' ? 'desc' : 'asc' } : { k: '', d: 'asc' }; }
  function applyDefaults() {
    R.cols = defaultCols(); R.order = defaultOrder(); R.labels = defaultLabels(); R.title = defaultTitle(); R.fs = defaultFs(); R.bind = defaultBind(); R.orient = defaultOrient();
    var s = defaultSort(); R.sortKey = s.k; R.sortDir = s.d; R.widths = {}; R.touched = false;
  }
  function settingsRest(method, body) {
    var h = { apikey: SUPABASE_ANON, Authorization: 'Bearer ' + SUPABASE_ANON };
    if (body) h['Content-Type'] = 'application/json';
    return fetch(SUPABASE_URL + (method === 'GET' ? '/rest/v1/app_settings?key=eq.' + KEY + '&select=value' : '/rest/v1/rpc/admin_save_setting'), { method: method, headers: h, body: body ? JSON.stringify(body) : undefined });
  }
  function cfgLoad(force) {
    if (!force && CFG.ok && Date.now() - CFG.at < 5 * 60000) return Promise.resolve(false);
    if (CFG.busy) return CFG.busy;
    if (navigator.onLine === false) return Promise.resolve(false);
    CFG.busy = settingsRest('GET').then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      CFG.busy = null;
      if (!Array.isArray(d)) return false;
      var v = d[0] && d[0].value && typeof d[0].value === 'object' ? d[0].value : {};
      var changed = JSON.stringify(v) !== JSON.stringify(CFG.byFlow);
      CFG.byFlow = v; CFG.at = Date.now(); CFG.ok = true;
      try { localStorage.setItem(LSK, JSON.stringify(v)); } catch (e) { }
      return changed;
    }, function () { CFG.busy = null; return false; });
    return CFG.busy;
  }

  /* ── rows ── */
  function readRows() {
    var f = filtered();   // the page's own filter: { all, list }
    R.all = f.all; R.ev = R.scope === 'all' ? f.all.slice().sort(function (a, b) { return (b.startAt || 0) - (a.startAt || 0); }) : f.list;
    if (window.FmsCF) R.ev = FmsCF.apply(R.flow, R.ev);   // the filters by column count in both choices (the screen list has them already)
  }
  function rowsNow() {
    var list = R.ev;
    if (R.dateOn && (R.from || R.to)) list = list.filter(function (e) { if (!e.startAt) return true; var d = dayStr(new Date(e.startAt)); return (!R.from || d >= R.from) && (!R.to || d <= R.to); });
    var c = R.sortKey ? colsOf().filter(function (x) { return x.k === R.sortKey; })[0] : null;
    if (!c) return list;
    var desc = R.sortDir === 'desc', tag = list.map(function (e, i) { return { e: e, i: i, k: sortVal(cell(c, e)) }; });
    tag.sort(function (a, b) {
      if (!a.k && !b.k) return a.i - b.i; if (!a.k) return 1; if (!b.k) return -1;
      var r = a.k.t !== b.k.t ? a.k.t - b.k.t : a.k.t === 0 ? a.k.n - b.k.n : a.k.s.localeCompare(b.k.s, undefined, { numeric: true });
      if (desc) r = -r; return r || (a.i - b.i);
    });
    return tag.map(function (t) { return t.e; });
  }
  function sortVal(s) {
    s = String(s == null ? '' : s).trim(); if (!s || s === 'n/a') return null;
    var m = /^(\d{2})\/(\d{2})\/(\d{4})(?:[ ,]+(\d{1,2}):(\d{2}))?/.exec(s);
    if (m) return { t: 0, n: new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)).getTime() };
    var x = s.replace(/,/g, ''); if (/^[+-]?\d+(\.\d+)?$/.test(x)) return { t: 0, n: parseFloat(x) };
    return { t: 1, s: s.toUpperCase() };
  }
  function matrix(list, cols) { return list.map(function (e) { return cols.map(function (c) { return cell(c, e); }); }); }
  function flowName() { return FLOWS[R.flow] ? FLOWS[R.flow].label : R.flow; }
  function pvTitle() { return (R.title && String(R.title).trim()) || ('SARV INDIA FMS TRACKING · ' + flowName() + ' Report'); }
  function rangeTxt() { return dmyS(S && document.getElementById('fFrom') ? Q('fFrom').value : '') + ' to ' + dmyS(Q('fTo') ? Q('fTo').value : ''); }
  function baseName(ext) { return 'SARV_INDIA_FMS_' + R.flow.toUpperCase() + '_' + (Q('fFrom') ? Q('fFrom').value : '') + '_to_' + (Q('fTo') ? Q('fTo').value : '') + '.' + ext; }

  /* ── files ── */
  var loading = {};
  function lib(url, test) {
    if (test()) return Promise.resolve();
    if (loading[url]) return loading[url];
    loading[url] = new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = url; s.async = true;
      s.onload = function () { test() ? ok() : no(new Error('library did not start')); };
      s.onerror = function () { delete loading[url]; no(new Error('could not load ' + url.split('/').pop() + ' (internet?)')); };
      document.head.appendChild(s);
    });
    return loading[url];
  }
  function pdfReady() {
    return lib(LIBS.pdf, function () { return !!(window.jspdf && window.jspdf.jsPDF); })
      .then(function () { return lib(LIBS.table, function () { return !!(window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API && window.jspdf.jsPDF.API.autoTable); }); });
  }
  function isNative() { try { return !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()); } catch (e) { return false; } }
  function save(blob, name) {
    if (window.sarvSavePdf && /\.pdf$/i.test(String(name || ''))) { window.sarvSavePdf(blob, name).catch(function () { }); return; }
    function go(href) { var a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
    if (isNative()) { var fr = new FileReader(); fr.onload = function () { go(fr.result); }; fr.readAsDataURL(blob); }
    else { var u = URL.createObjectURL(blob); go(u); setTimeout(function () { URL.revokeObjectURL(u); }, 20000); }
  }
  function csvCell(v) { var s = String(v == null ? '' : v); if (/^[=+@]/.test(s) || /^-[^0-9.]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }
  function makeCsv(cols, rows) { return '﻿' + [cols.map(function (c) { return csvCell(c.h); }).join(',')].concat(rows.map(function (r) { return r.map(csvCell).join(','); })).join('\r\n'); }
  var xlsFallback = false;
  function makeXlsx(cols, rows) {
    var head = cols.map(function (c) { return c.h; });
    return lib(LIBS.xlsx, function () { return !!window.XLSX; }).then(function () {
      var X = window.XLSX, ws = X.utils.aoa_to_sheet([head].concat(rows)), wb = X.utils.book_new();
      ws['!cols'] = head.map(function (h, i) { var m = h.length; rows.forEach(function (r) { m = Math.max(m, Math.min(60, String(r[i] || '').length)); }); var w = +R.widths[cols[i].k]; return { wch: w > 0 ? Math.max(4, Math.round(w * 54) / 100) : Math.max(8, m + 2) }; });
      X.utils.book_append_sheet(wb, ws, flowName().replace(/[\\\/?*\[\]:]/g, '-').slice(0, 31) || 'Report');
      return new Blob([X.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    }).catch(function () {
      var h = '<html><head><meta charset="utf-8"></head><body><table border="1"><tr>' + head.map(function (x) { return '<th>' + E(x) + '</th>'; }).join('') + '</tr>'
        + rows.map(function (r) { return '<tr>' + r.map(function (v) { return '<td>' + E(v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></body></html>';
      xlsFallback = true; return new Blob(['﻿' + h], { type: 'application/vnd.ms-excel' });
    });
  }
  // A4 PDF: the same layout rules as the gates' report (binding margin, '+' mark, fitted widths, at most 20 rows a page, typed widths kept)
  function makePdf(cols, rows, fs, orient, bindIn) {
    var land = orient !== 'portrait', bind = Math.min(BIND_MAX, Math.max(BIND_MIN, bindIn || BIND_DEF)) * MM_IN;
    var J = window.jspdf.jsPDF, doc = new J({ orientation: land ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
    var PW = land ? 297 : 210, PH = land ? 210 : 297, ML = land ? 8 : bind, MR = 8, TOPM = land ? bind : 8, TOP = TOPM + 13, BOT = 12, W = PW - ML - MR, PX = 1.5, PY = 1.4, LH = 1.15, PT = 0.352778;
    var data = rows.map(function (r) { return r.map(pdfText); }), head = cols.map(function (c) { return pdfText(c.h); }), n = cols.length, i;
    doc.setFontSize(fs);
    var minW = [], want = [];
    for (i = 0; i < n; i++) {
      doc.setFont('helvetica', 'bold');
      var hw = 0; head[i].split(/\s+/).forEach(function (w) { hw = Math.max(hw, doc.getTextWidth(w)); });
      doc.setFont('helvetica', 'normal');
      var widths = data.map(function (r) { return doc.getTextWidth(r[i]); }).sort(function (a, b) { return a - b; });
      var p90 = widths.length ? widths[Math.min(widths.length - 1, Math.floor(widths.length * 0.9))] : 0;
      var lw = 0; data.forEach(function (r) { String(r[i]).split(/\s+/).forEach(function (w) { lw = Math.max(lw, doc.getTextWidth(w)); }); });
      minW[i] = Math.max(hw, Math.min(lw, 38)) + 2 * PX + 0.8;
      want[i] = Math.max(minW[i], Math.min(Math.max(p90, hw), 80) + 2 * PX + 0.8);
    }
    var cw = [], fixedI = [], autoI = [], scaledFix = false;
    for (i = 0; i < n; i++) { var ov = R.widths && +R.widths[cols[i].k]; if (ov > 0) fixedI.push(i); else autoI.push(i); }
    var fixW = function (ix) { return Math.min(W, Math.max(6, +R.widths[cols[ix].k])); };
    var sumF = fixedI.reduce(function (a, ix) { return a + fixW(ix); }, 0), availF = Math.max(6 * fixedI.length, W - autoI.length * 14);
    var kF = sumF > availF ? availF / sumF : 1; if (kF < 1) scaledFix = true;
    fixedI.forEach(function (ix) { cw[ix] = fixW(ix) * kF; });
    var Wa = W - fixedI.reduce(function (a, ix) { return a + cw[ix]; }, 0);
    if (autoI.length) {
      var sumMin = autoI.reduce(function (a, ix) { return a + minW[ix]; }, 0), sumWant = autoI.reduce(function (a, ix) { return a + want[ix]; }, 0);
      if (sumWant <= Wa) autoI.forEach(function (ix) { cw[ix] = want[ix] * Wa / sumWant; });
      else if (sumMin < Wa) { var k = (Wa - sumMin) / (sumWant - sumMin); autoI.forEach(function (ix) { cw[ix] = minW[ix] + (want[ix] - minW[ix]) * k; }); }
      else autoI.forEach(function (ix) { cw[ix] = minW[ix] * Wa / sumMin; });
    }
    function lines(txt, w, bold) { doc.setFont('helvetica', bold ? 'bold' : 'normal'); return Math.max(1, doc.splitTextToSize(String(txt), Math.max(2, w - 2 * PX)).length); }
    var lineH = fs * LH * PT, headH = Math.max.apply(null, head.map(function (h, j) { return lines(h, cw[j], true); })) * lineH + 2 * PY;
    var rowH = data.map(function (r) { return Math.max.apply(null, r.map(function (v, j) { return lines(v, cw[j], false); })) * lineH + 2 * PY; });
    var room = PH - TOP - BOT - headH - 3, pages = [], cur = [], used = 0;
    rowH.forEach(function (h, idx) { if (cur.length && (cur.length >= MAX_ROWS || used + h > room)) { pages.push(cur); cur = []; used = 0; } cur.push(idx); used += h; });
    if (cur.length) pages.push(cur);
    var title = pvTitle(), sub = rangeTxt() + ' · ' + data.length + ' record' + (data.length === 1 ? '' : 's');
    var colStyles = {}; for (i = 0; i < n; i++) colStyles[i] = { cellWidth: cw[i] };
    pages.forEach(function (idxs, p) {
      if (p) doc.addPage('a4', land ? 'landscape' : 'portrait');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(15, 23, 42); doc.text(pdfText(title), ML, TOPM + 5);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(100, 116, 139); doc.text(pdfText(sub), ML, TOPM + 10.5);
      doc.autoTable({
        head: [head], body: idxs.map(function (ix) { return data[ix]; }), startY: TOP - 2, margin: { left: ML, right: MR, top: TOP - 2, bottom: BOT }, tableWidth: W,
        theme: 'grid', columnStyles: colStyles, rowPageBreak: 'avoid',
        styles: { font: 'helvetica', fontSize: fs, cellPadding: { top: PY, bottom: PY, left: PX, right: PX }, overflow: 'linebreak', valign: 'top', lineWidth: 0.1, lineColor: [170, 178, 189], textColor: [15, 23, 42], lineHeightFactor: LH },
        headStyles: (window.SarvReportStyle ? SarvReportStyle.head('fms') : { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold', halign: 'left' }), alternateRowStyles: { fillColor: [247, 248, 250] }
      });
    });
    var total = doc.getNumberOfPages(), stamp = full(new Date()), who = (S.me && S.me.name) || '';
    for (var pg = 1; pg <= total; pg++) {
      doc.setPage(pg); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 116, 139);
      doc.text(pdfText('Generated ' + stamp + (who ? ' by ' + who : '')), ML, PH - 6);
      doc.text('Page ' + pg + ' of ' + total, PW - MR, PH - 6, { align: 'right' });
      var px = land ? PW / 2 : bind / 2, py = land ? bind / 2 : PH / 2;
      doc.setDrawColor(30, 41, 59); doc.setLineWidth(0.35); doc.line(px - 4, py, px + 4, py); doc.line(px, py - 4, px, py + 4);
    }
    return { blob: doc.output('blob'), pages: total, cw: cw, W: W, scaled: scaledFix };
  }
  async function sendWhatsApp(blob, name, n) {
    var text = pvTitle() + ' · ' + rangeTxt() + ' · ' + n + ' record' + (n === 1 ? '' : 's') + ((S.me && S.me.name) ? ' · ' + S.me.name : '');
    try {
      var file = new File([blob], name, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name, text: text }); say('Choose WhatsApp in the share list'); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    save(blob, name); say('PDF downloaded. WhatsApp opens: attach the file there.');
    setTimeout(function () { window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank'); }, 700);
  }
  async function run(kind) {
    if (R.busy) return;
    var cols = chosenCols(), list = rowsNow();
    if (!cols.length) return say('Choose at least one column', true);
    if (!list.length) return say('No records to download', true);
    if ((kind === 'pdf' || kind === 'wa') && R.orient !== 'landscape' && R.orient !== 'portrait') {
      var ob = Q('frOrient'); if (ob) { ob.classList.add('need'); if (ob.scrollIntoView) ob.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      return say('Choose Landscape or Portrait first', true);
    }
    R.busy = true; paintBusy();
    try {
      var rows = matrix(list, cols);
      if (kind === 'preview') { showPreview(cols, rows); return; }
      if (kind === 'csv') { save(new Blob([makeCsv(cols, rows)], { type: 'text/csv;charset=utf-8' }), baseName('csv')); say('CSV downloaded (' + rows.length + ' records)'); }
      else if (kind === 'xlsx') { xlsFallback = false; say('Making the Excel file...'); var xb = await makeXlsx(cols, rows); save(xb, baseName(xlsFallback ? 'xls' : 'xlsx')); say('Excel downloaded (' + rows.length + ' records)'); }
      else { say('Making the PDF...'); await pdfReady(); var p = makePdf(cols, rows, R.fs, R.orient, R.bind), name = baseName('pdf'); if (kind === 'pdf') { save(p.blob, name); say('PDF downloaded · ' + R.orient + ' · ' + p.pages + ' page' + (p.pages === 1 ? '' : 's')); } else await sendWhatsApp(p.blob, name, rows.length); }
    } catch (e) { say('Not done: ' + (e && e.message ? e.message : e), true); }
    finally { R.busy = false; paintBusy(); }
  }

  /* ── CSS ── */
  function css() {
    if (Q('frCss')) return;
    var s = document.createElement('style'); s.id = 'frCss';
    s.textContent = '#frModal{position:fixed;inset:0;z-index:90;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center}'
      + '@media(min-width:768px){#frModal{align-items:center;padding:16px}}'
      + '#frBox{background:var(--bg);color:var(--text);width:100%;max-width:560px;max-height:94vh;overflow:auto;border-radius:18px 18px 0 0;padding:16px;box-shadow:0 20px 60px rgba(0,0,0,.35)}'
      + '@media(min-width:768px){#frBox{border-radius:18px}}'
      + '#frModal .hd,#frPrev .hd{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}'
      + '#frModal h2{margin:0;font-size:17px}#frModal .sub{font-size:12px;color:var(--muted);margin-top:2px}'
      + '.fr-x{width:32px;height:32px;border-radius:50%;border:0;background:var(--fill);color:var(--text);cursor:pointer;font-size:16px;flex:none}'
      + '.fr-sec{margin-top:12px}.fr-lbl{font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.3px;margin-bottom:5px;display:flex;justify-content:space-between;align-items:center}'
      + '.fr-lbl button{border:0;background:none;color:var(--blue);font:inherit;font-weight:700;cursor:pointer;text-transform:none}'
      + '.fr-card{background:var(--card);border-radius:12px;padding:10px 12px;box-shadow:var(--shadow)}'
      + '.fr-seg{display:flex;gap:6px}.fr-seg button,.fr-chip{border:1px solid var(--sep);background:var(--card);color:var(--text);font:600 12.5px/1 inherit;font-family:inherit;padding:9px 11px;border-radius:999px;cursor:pointer}'
      + '.fr-seg button{flex:1;border-radius:10px}.fr-on{background:var(--blue)!important;border-color:var(--blue)!important;color:#fff!important}'
      + '.fr-chips{display:flex;flex-wrap:wrap;gap:6px}.fr-chips .gh{width:100%;font-size:11px;font-weight:700;color:var(--muted);margin-top:4px}'
      + '.fr-row{display:flex;gap:8px;align-items:center}.fr-row>*{min-width:0}'
      + '.fr-in{width:100%;font:inherit;font-size:14px;color:var(--text);background:var(--fill2);border:1px solid var(--sep);border-radius:9px;padding:8px 10px;outline:none}'
      + '.fr-ord{display:flex;align-items:center;gap:6px;background:var(--card);border:1px solid var(--sep);border-radius:10px;padding:5px 6px;margin-top:5px}'
      + '.fr-ord .n{width:22px;text-align:center;font-size:11px;font-weight:800;color:var(--blue)}.fr-ord .gr{width:26px;text-align:center;color:var(--muted);cursor:grab;touch-action:none;font-weight:800}'
      + '.fr-ord button{width:26px;height:26px;border:0;border-radius:7px;background:var(--fill);color:var(--text);cursor:pointer;font-size:11px}.fr-ord button:disabled{opacity:.3}'
      + '.fr-act{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}.fr-b{border:0;border-radius:12px;padding:12px;font:700 13px/1 inherit;font-family:inherit;color:#fff;cursor:pointer}'
      + '.fr-b:disabled{opacity:.4}.fr-b.pv{background:var(--blue);grid-column:1/-1}.fr-b.pdf{background:#d93025}.fr-b.wa{background:#25D366}.fr-b.csv{background:#0f9d58}.fr-b.xls{background:#188038}'
      + '.fr-warn{font-size:12px;font-weight:700;color:var(--orange);margin-top:6px}.need{outline:2px solid var(--red);border-radius:12px}'
      + '.fr-adm{background:color-mix(in srgb,var(--orange) 14%,var(--card));border:1px solid color-mix(in srgb,var(--orange) 40%,transparent);border-radius:12px;padding:10px 12px}'
      + '.fr-note{font-size:11px;color:var(--muted);margin-top:4px;line-height:1.35}'
      + '#frPrev{position:fixed;inset:0;z-index:95;background:var(--bg);color:var(--text);display:flex;flex-direction:column}'
      + '#frPrev .hd{padding:10px 16px;border-bottom:1px solid var(--sep);background:var(--card);flex:none}'
      + '#frPrev .body{flex:1;min-height:0;display:flex;flex-direction:column}@media(min-width:900px){#frPrev .body{flex-direction:row}}'
      + '#frPvSide{overflow:auto;padding:12px;background:var(--fill2);border-bottom:1px solid var(--sep);max-height:42vh;flex:none}'
      + '@media(min-width:900px){#frPvSide{width:320px;max-height:none;border-bottom:0;border-right:1px solid var(--sep)}}'
      + '#frPvView{flex:1;min-width:0;min-height:0;background:#8e8e93}#frPvView iframe{width:100%;height:100%;border:0}'
      + '.fr-tbl{height:100%;overflow:auto;background:var(--card)}.fr-tbl table{border-collapse:collapse;font-size:12px;min-width:100%}'
      + '.fr-tbl th{position:sticky;top:0;background:var(--fill);text-align:left;padding:6px 8px;border:1px solid var(--sep);white-space:nowrap}.fr-tbl td{padding:5px 8px;border:1px solid var(--sep);vertical-align:top}'
      + '.fr-wr{display:flex;align-items:center;gap:6px;background:var(--card);border:1px solid var(--sep);border-radius:8px;padding:4px 8px;margin-top:4px}.fr-wr span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px;font-weight:600}'
      + '.fr-wr input{width:66px;font:inherit;font-size:13px;text-align:center;border:1px solid var(--sep);border-radius:6px;background:var(--fill2);color:var(--text);padding:4px}';
    document.head.appendChild(s);
  }

  /* ── the popup ── */
  function chip(on, txt, attr) { return '<button type="button" ' + attr + ' class="fr-chip' + (on ? ' fr-on' : '') + '" aria-pressed="' + !!on + '">' + (on ? '&#10003; ' : '') + E(txt) + '</button>'; }
  function paintCols() {
    var box = Q('frCols'); if (!box) return;
    var all = colsOf(), base = all.filter(function (c) { return !c.grp; }), groups = [], gm = {};
    all.filter(function (c) { return c.grp; }).forEach(function (c) { if (!gm[c.grp]) { gm[c.grp] = []; groups.push(c.grp); } gm[c.grp].push(c); });
    box.innerHTML = '<div class="gh">Document</div>' + base.map(function (c) { return chip(R.cols[c.k], c.h, 'data-fr-c="' + E(c.k) + '"'); }).join('')
      + groups.map(function (g) { return '<div class="gh">' + E(g === 'Data' ? 'Data of the record' : 'Step · ' + g) + '</div>' + gm[g].map(function (c) { return chip(R.cols[c.k], c.grp === 'Data' ? c.h : c.h.replace(g + ' · ', ''), 'data-fr-c="' + E(c.k) + '"'); }).join(''); }).join('');
    paintOrder(); paintCount();
  }
  function paintOrder() {
    var h = Q('frOrdList'); if (!h) return;
    var cs = chosenCols(), pt = Q('frTitle'); if (pt && document.activeElement !== pt) pt.value = R.title || '';
    h.innerHTML = cs.map(function (c, i) {
      return '<div class="fr-ord" data-fr-k="' + E(c.k) + '"><span class="gr" title="Hold and drag">&#8801;</span><span class="n">' + (i + 1) + '</span>'
        + '<input class="fr-in" type="text" data-fr-lbl="' + E(c.k) + '" maxlength="60" value="' + E((R.labels && R.labels[c.k]) || '') + '" placeholder="' + E(c.h0) + '" style="padding:5px 8px;font-size:12.5px">'
        + '<button type="button" data-fr-mv="-1"' + (i === 0 ? ' disabled' : '') + '>&#9650;</button><button type="button" data-fr-mv="1"' + (i === cs.length - 1 ? ' disabled' : '') + '>&#9660;</button></div>';
    }).join('');
  }
  function paintCount() {
    var c = Q('frCount'); if (!c) return;
    var n = rowsNow().length, cn = chosenCols().length;
    c.textContent = n + ' record' + (n === 1 ? '' : 's') + ' · ' + cn + ' column' + (cn === 1 ? '' : 's') + ' · ' + (R.scope === 'all' ? 'all loaded rows' : 'as on the screen');
    ['frPv', 'frCsv', 'frXls', 'frPdf', 'frWa'].forEach(function (id) { var b = Q(id); if (b) b.disabled = !n || R.busy; });
  }
  function paintBusy() { paintCount(); }
  function paintOpts() {
    var q = Q('frBox'); if (!q) return;
    [].forEach.call(q.querySelectorAll('[data-fr-or]'), function (b) { b.classList.toggle('fr-on', R.orient === b.getAttribute('data-fr-or')); });
    [].forEach.call(q.querySelectorAll('[data-fr-scope]'), function (b) { b.classList.toggle('fr-on', R.scope === b.getAttribute('data-fr-scope')); });
    var bl = Q('frBindRow'); if (bl) bl.style.display = R.orient ? '' : 'none';
    var lb = Q('frBindLbl'); if (lb) lb.textContent = (R.orient === 'portrait' ? 'Left' : 'Top') + ' margin (binding)';
    var bi = Q('frBind'); if (bi && document.activeElement !== bi) bi.value = R.bind;
    var f = Q('frFsVal'); if (f) f.textContent = R.fs;
    var sk = Q('frSortKey'); if (sk) { sk.innerHTML = '<option value="">Default · newest first</option>' + colsOf().map(function (c) { return '<option value="' + E(c.k) + '"' + (c.k === R.sortKey ? ' selected' : '') + '>' + E(c.h) + '</option>'; }).join(''); }
    var sd = Q('frSortDir'); if (sd) { sd.textContent = R.sortDir === 'desc' ? 'Z-A ↓' : 'A-Z ↑'; sd.disabled = !R.sortKey; }
    var df = Q('frDateFrom'), dt = Q('frDateTo'); if (df) df.value = R.from; if (dt) dt.value = R.to;
    var on = Q('frDateOn'); if (on) on.className = 'fr-chip' + (R.dateOn ? ' fr-on' : ''); if (on) on.textContent = R.dateOn ? '✓ Narrow by Started date' : 'Narrow by Started date';
  }
  function paintAdm() {
    var n = Q('frAdmNote'); if (!n) return;
    var cfg = cfgOf();
    n.textContent = cfg ? 'Fixed for everyone: ' + (cfg.cols || []).length + ' columns, PDF text ' + cfg.fs + ', ' + (cfg.orient || 'orientation not fixed') + (cfg.by ? ' · by ' + cfg.by : '') + (cfg.at ? ' · ' + full(cfg.at) : '') + '.'
      : 'Built-in default is in use. Arrange the columns, headings, PDF header, text size and orientation above, then Save as default: this FMS then opens with them for everyone.';
  }
  function open() {
    css();
    var f = S.flow; if (!f || !FLOWS[f]) return say('Open an FMS first', true);
    R.flow = f; R.colsCache = null; R.scope = 'screen'; R.busy = false;
    var fr = Q('fFrom') ? Q('fFrom').value : '', to = Q('fTo') ? Q('fTo').value : ''; R.from = fr; R.to = to; R.dateOn = false;
    readRows(); applyDefaults();
    var m = Q('frModal');
    if (!m) { m = document.createElement('div'); m.id = 'frModal'; m.innerHTML = '<div id="frBox" role="dialog" aria-modal="true"></div>'; document.body.appendChild(m); wire(m); }
    var ad = isAdmin();
    Q('frBox').innerHTML = '<div class="hd"><div><h2>' + E(flowName()) + ' · Download report</h2><div class="sub">' + E(rangeTxt()) + ' · data range of the page</div></div><button type="button" class="fr-x" id="frClose" aria-label="Close">&#10005;</button></div>'
      + '<div class="fr-sec"><div class="fr-lbl">Rows</div><div class="fr-seg"><button type="button" data-fr-scope="screen">On the screen (filters)</button><button type="button" data-fr-scope="all">All loaded rows</button></div>'
      + '<div class="fr-row" style="margin-top:8px"><button type="button" id="frDateOn" class="fr-chip">Narrow by Started date</button><input type="date" class="fr-in" id="frDateFrom"><input type="date" class="fr-in" id="frDateTo"></div>'
      + '<div class="fr-lbl" style="margin-top:10px">Filter by column</div><div id="frCfBar"></div>'
      + '<div id="frCount" style="font-size:13px;font-weight:700;margin-top:8px"></div></div>'
      + '<div class="fr-sec"><div class="fr-lbl"><span>Columns (tap to add / remove)</span><button type="button" id="frColDef">Reset</button></div><div class="fr-chips" id="frCols"></div></div>'
      + '<details class="fr-sec fr-card" id="frOrdBox"><summary style="cursor:pointer;font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase">Arrange column order · headings · PDF header</summary>'
      + '<div class="fr-note">Hold &#8801; and drag a column, or use &#9650; &#9660;. Type in a column box to rename its heading in the file (empty = the original name).</div>'
      + '<div class="fr-lbl" style="margin-top:8px">PDF header (title line)</div><input class="fr-in" id="frTitle" maxlength="120" placeholder="' + E('SARV INDIA FMS TRACKING · ' + flowName() + ' Report') + '"><div id="frOrdList"></div></details>'
      + '<div class="fr-sec fr-card"><div class="fr-lbl">Sort by</div><div class="fr-row"><select class="fr-in" id="frSortKey"></select><button type="button" class="fr-chip" id="frSortDir" style="flex:none"></button></div></div>'
      + '<div class="fr-sec fr-card" id="frOrient"><div class="fr-lbl">PDF orientation <span style="color:var(--red)">*</span><span style="text-transform:none;font-weight:600">choose one for PDF / WhatsApp</span></div>'
      + '<div class="fr-seg"><button type="button" data-fr-or="landscape">Landscape</button><button type="button" data-fr-or="portrait">Portrait</button></div>'
      + '<div class="fr-row" id="frBindRow" style="margin-top:8px;display:none"><span id="frBindLbl" style="flex:1;font-size:12.5px;font-weight:600"></span><input type="number" class="fr-in" id="frBind" min="' + BIND_MIN + '" max="' + BIND_MAX + '" step="0.05" style="width:80px;text-align:center"><span style="font-size:12px;color:var(--muted)">inch</span></div></div>'
      + '<div class="fr-sec fr-card fr-row" style="justify-content:space-between"><span class="fr-lbl" style="margin:0">PDF text size</span><span class="fr-row"><button type="button" class="fr-x" data-fr-fs="-1">&minus;</button><b id="frFsVal" style="min-width:26px;text-align:center"></b><button type="button" class="fr-x" data-fr-fs="1">+</button></span></div>'
      + (ad ? '<div class="fr-sec fr-adm"><div class="fr-lbl" style="color:var(--orange)">Admin · default for this FMS</div><div class="fr-note" id="frAdmNote" style="margin:0 0 8px"></div>'
        + '<input class="fr-in" type="password" id="frPin" inputmode="numeric" autocomplete="new-password" placeholder="Admin PIN">'
        + '<div class="fr-act"><button type="button" class="fr-b" id="frAdmSave" style="background:var(--orange)">Save as default</button><button type="button" class="fr-b" id="frAdmClear" style="background:var(--gray)">Built-in default</button></div></div>' : '')
      + '<div class="fr-act"><button type="button" class="fr-b pv" id="frPv"><b>&#128065;</b> Preview before download</button>'
      + '<button type="button" class="fr-b csv" id="frCsv">Download CSV</button><button type="button" class="fr-b xls" id="frXls">Download Excel</button>'
      + '<button type="button" class="fr-b pdf" id="frPdf">Download PDF</button><button type="button" class="fr-b wa" id="frWa">Send WhatsApp</button></div>'
      + '<div class="fr-note">PDF: A4, fitted to the page width, at most ' + MAX_ROWS + ' rows a page; a "+" punching mark is printed at the centre of the binding margin on every page.</div>';
    m.style.display = 'flex'; paintCols(); paintOpts(); paintAdm(); paintCount();
    try {   // table header colours of the PDF: white / black unless the Admin chose others (report-style.js)
      if (window.SarvReportStyle) {
        SarvReportStyle.load(SUPABASE_URL, SUPABASE_ANON);
        var admBox = Q('frBox').querySelector('.fr-adm');
        if (admBox) admBox.appendChild(SarvReportStyle.widget('fms', { url: SUPABASE_URL, key: SUPABASE_ANON, onChange: function () { if (Q('frPrev')) pvRender(); } }));
      }
    } catch (e) { }
    if (window.FmsCF) { FmsCF.setAll(R.all); FmsCF.paintBar(R.all); FmsCF.onChange = function () { readRows(); paintCount(); }; }
    cfgLoad(false).then(function (changed) { if (changed && !R.touched && Q('frModal') && Q('frModal').style.display !== 'none') { applyDefaults(); paintCols(); paintOpts(); paintAdm(); } else paintAdm(); });
  }
  function close() { var m = Q('frModal'); if (m) m.style.display = 'none'; if (window.FmsCF) FmsCF.onChange = null; }
  function wire(m) {
    m.addEventListener('mousedown', function (e) { if (e.target === m) close(); });
    document.addEventListener('keydown', function (e) { var pv = Q('frPrev'); if (e.key === 'Escape' && !pv && m.style.display !== 'none') close(); });
    var drag = null;
    m.addEventListener('click', function (ev) {
      var t = ev.target.closest && ev.target.closest('button'); if (!t) return;
      var c = t.getAttribute('data-fr-c'), sc = t.getAttribute('data-fr-scope'), or = t.getAttribute('data-fr-or'), fs = t.getAttribute('data-fr-fs'), mv = t.getAttribute('data-fr-mv');
      if (t.id === 'frClose') return close();
      if (c) { if (R.cols[c] && chosenCols().length <= 1) return say('At least one column must stay selected', true); R.cols[c] = !R.cols[c]; R.touched = true; paintCols(); paintOpts(); }
      else if (sc) { R.scope = sc; readRows(); paintOpts(); paintCount(); }
      else if (or) { R.orient = or; R.touched = true; var o = Q('frOrient'); if (o) o.classList.remove('need'); paintOpts(); }
      else if (fs) { R.fs = Math.min(FS_MAX, Math.max(FS_MIN, R.fs + (+fs))); R.touched = true; paintOpts(); }
      else if (mv) { var row = t.closest('.fr-ord'), keys = chosenCols().map(function (x) { return x.k; }), k = row.getAttribute('data-fr-k'), i = keys.indexOf(k), j = i + (+mv); if (i < 0 || j < 0 || j >= keys.length) return; keys.splice(j, 0, keys.splice(i, 1)[0]); setOrder(keys); paintOrder(); }
      else if (t.id === 'frColDef') { applyDefaults(); paintCols(); paintOpts(); }
      else if (t.id === 'frDateOn') { R.dateOn = !R.dateOn; paintOpts(); paintCount(); }
      else if (t.id === 'frSortDir') { R.sortDir = R.sortDir === 'desc' ? 'asc' : 'desc'; paintOpts(); }
      else if (t.id === 'frPv') run('preview'); else if (t.id === 'frCsv') run('csv'); else if (t.id === 'frXls') run('xlsx'); else if (t.id === 'frPdf') run('pdf'); else if (t.id === 'frWa') run('wa');
      else if (t.id === 'frAdmSave') admSave(false); else if (t.id === 'frAdmClear') admSave(true);
    });
    m.addEventListener('input', function (ev) {
      var t = ev.target, k = t.getAttribute && t.getAttribute('data-fr-lbl');
      if (k) { var v = String(t.value || '').trim(); if (v) R.labels[k] = v; else delete R.labels[k]; R.touched = true; return; }
      if (t.id === 'frTitle') { R.title = String(t.value || '').trim().slice(0, 120); R.touched = true; }
      else if (t.id === 'frBind') { var b = parseFloat(t.value); if (isFinite(b)) { R.bind = Math.min(BIND_MAX, Math.max(BIND_MIN, b)); R.touched = true; } }
    });
    m.addEventListener('change', function (ev) {
      var t = ev.target;
      if (t.id === 'frSortKey') { R.sortKey = t.value; R.touched = true; paintOpts(); }
      else if (t.id === 'frDateFrom') { R.from = t.value; R.dateOn = true; paintOpts(); paintCount(); }
      else if (t.id === 'frDateTo') { R.to = t.value; R.dateOn = true; paintOpts(); paintCount(); }
      else if (t.id === 'frBind') paintOpts();
    });
    // hold-and-drag on the grip of the order list
    m.addEventListener('pointerdown', function (ev) {
      var g = ev.target.closest && ev.target.closest('.gr'); if (!g) return; var row = g.closest('.fr-ord'); if (!row) return;
      ev.preventDefault(); drag = row; row.style.opacity = '.6'; try { g.setPointerCapture(ev.pointerId); } catch (e) { }
    });
    m.addEventListener('pointermove', function (ev) {
      if (!drag) return; var list = Q('frOrdList'), rows = [].slice.call(list.querySelectorAll('.fr-ord'));
      for (var i = 0; i < rows.length; i++) { var r = rows[i]; if (r === drag) continue; var b = r.getBoundingClientRect(); if (ev.clientY >= b.top && ev.clientY <= b.bottom) { if (drag.compareDocumentPosition(r) & 4) list.insertBefore(drag, r.nextSibling); else list.insertBefore(drag, r); break; } }
    });
    function drop() { if (!drag) return; drag = null; var keys = [].map.call(Q('frOrdList').querySelectorAll('.fr-ord'), function (r) { return r.getAttribute('data-fr-k'); }); setOrder(keys); paintOrder(); }
    m.addEventListener('pointerup', drop); m.addEventListener('pointercancel', drop);
  }
  async function admSave(reset) {
    if (!isAdmin()) return;
    var pin = (Q('frPin') && Q('frPin').value || '').trim();
    if (!/^\d{4,}$/.test(pin)) return say('Type the Admin PIN', true);
    if (navigator.onLine === false) return say('No internet: the default is saved on the server only', true);
    var keys = chosenCols().map(function (c) { return c.k; });
    if (!reset && !keys.length) return say('Choose at least one column', true);
    try {
      var cur = {}; var g = await settingsRest('GET'); if (g.ok) { var d = await g.json(); if (Array.isArray(d) && d[0] && d[0].value && typeof d[0].value === 'object') cur = d[0].value; }
      if (reset) delete cur[R.flow];
      else {
        var lab = {}; keys.forEach(function (k) { var v = R.labels && R.labels[k] ? String(R.labels[k]).trim() : ''; if (v) lab[k] = v; });
        cur[R.flow] = { cols: keys, fs: R.fs, bind: Math.round(Math.min(BIND_MAX, Math.max(BIND_MIN, +R.bind || BIND_DEF)) * 100) / 100, orient: R.orient === 'landscape' || R.orient === 'portrait' ? R.orient : '',
          sortKey: R.sortKey || '', sortDir: R.sortKey ? R.sortDir : 'asc', labels: lab, pdfTitle: R.title || '', by: (S.me && S.me.name) || '', at: new Date().toISOString() };
      }
      var r = await settingsRest('POST', { p_key: KEY, p_value: cur, p_admin_pin: pin });
      var ok = r.ok ? await r.json() : null;
      if (ok !== true) return say(r.ok ? 'Incorrect Admin PIN!' : 'Not saved (the server refused it)', true);
      await cfgLoad(true); if (Q('frPin')) Q('frPin').value = '';
      applyDefaults(); paintCols(); paintOpts(); paintAdm();
      say(reset ? flowName() + ': built-in default restored' : flowName() + ': default saved (' + keys.length + ' columns)');
    } catch (e) { say('Not saved: ' + (e && e.message ? e.message : e), true); }
  }

  /* ── PREVIEW: the real PDF page, full screen ── */
  var PV = { cols: null, rows: null, url: '', tab: 'pdf', timer: 0, seq: 0 };
  function pvPdfOk() { if (isNative()) return false; return !(navigator.pdfViewerEnabled === false); }
  function pvTable() {
    var hs = window.SarvReportStyle ? SarvReportStyle.style('fms') : { bg: '#ffffff', text: '#000000' }, hcss = ' style="background:' + hs.bg + ';color:' + hs.text + '"';
    return '<div class="fr-tbl"><table><thead><tr><th' + hcss + '>#</th>' + PV.cols.map(function (c) { return '<th' + hcss + '>' + E(c.h) + '</th>'; }).join('') + '</tr></thead><tbody>'
      + PV.rows.slice(0, PV_MAX).map(function (r, i) { return '<tr><td>' + (i + 1) + '</td>' + r.map(function (v) { return '<td>' + E(v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>'
      + (PV.rows.length > PV_MAX ? '<p style="padding:8px;font-weight:700;color:var(--muted)">First ' + PV_MAX + ' rows shown; the file has all ' + PV.rows.length + '.</p>' : '') + '</div>';
  }
  function pvSide() {
    return '<div class="fr-lbl">PDF orientation <span style="color:var(--red)">*</span></div><div class="fr-seg"><button type="button" data-pv-or="landscape">Landscape</button><button type="button" data-pv-or="portrait">Portrait</button></div>'
      + '<div class="fr-row fr-card" style="margin-top:8px;justify-content:space-between"><span class="fr-lbl" style="margin:0">Text size</span><span class="fr-row"><button type="button" class="fr-x" data-pv-fs="-1">&minus;</button><b id="frPvFs" style="min-width:24px;text-align:center"></b><button type="button" class="fr-x" data-pv-fs="1">+</button></span></div>'
      + '<div class="fr-seg" style="margin-top:8px"><button type="button" data-pv-tab="pdf">PDF page</button><button type="button" data-pv-tab="table">Table</button></div>'
      + '<div class="fr-lbl" style="margin-top:12px"><span>Column width (mm)</span><button type="button" id="frPvWReset">All automatic</button></div><div class="fr-note" id="frPvWNote"></div>'
      + PV.cols.map(function (c) { return '<label class="fr-wr"><span title="' + E(c.h) + '">' + E(c.h) + '</span><input type="number" min="6" max="290" step="1" inputmode="decimal" data-pv-w="' + E(c.k) + '" value="' + (R.widths[c.k] ? E(R.widths[c.k]) : '') + '" placeholder="auto"></label>'; }).join('')
      + '<div class="fr-act"><button type="button" class="fr-b pdf" data-pv-do="pdf">Download PDF</button><button type="button" class="fr-b wa" data-pv-do="wa">WhatsApp</button><button type="button" class="fr-b csv" data-pv-do="csv">CSV</button><button type="button" class="fr-b xls" data-pv-do="xlsx">Excel</button></div>'
      + '<div class="fr-note">The page on the right is exactly the PDF that is downloaded. Widths are only for this download.</div>';
  }
  function pvPaint() {
    var side = Q('frPvSide'); if (!side) return;
    [].forEach.call(side.querySelectorAll('[data-pv-or]'), function (b) { b.classList.toggle('fr-on', R.orient === b.getAttribute('data-pv-or')); });
    [].forEach.call(side.querySelectorAll('[data-pv-tab]'), function (b) { b.classList.toggle('fr-on', PV.tab === b.getAttribute('data-pv-tab')); });
    var f = Q('frPvFs'); if (f) f.textContent = R.fs;
    var h = Q('frPvTitle'); if (h) h.textContent = pvTitle();
    var i = Q('frPvInfo'); if (i) i.textContent = rangeTxt() + ' · ' + PV.rows.length + ' record' + (PV.rows.length === 1 ? '' : 's') + ' · ' + PV.cols.length + ' column' + (PV.cols.length === 1 ? '' : 's');
  }
  async function pvRender() {
    var view = Q('frPvView'); if (!view) return; var my = ++PV.seq; pvPaint();
    var have = R.orient === 'landscape' || R.orient === 'portrait';
    if (PV.tab !== 'pdf' || !pvPdfOk() || !have) {
      var why = PV.tab !== 'pdf' ? '' : !pvPdfOk() ? 'This device cannot show the PDF page inside the app: the table is shown. The downloaded PDF is made the same way.' : 'Choose Landscape or Portrait on the left to see the PDF page layout.';
      view.innerHTML = (why ? '<div style="padding:8px 14px;font-size:12px;font-weight:700;color:#92400e;background:#fffbeb">' + why + '</div>' : '') + '<div style="height:' + (why ? 'calc(100% - 34px)' : '100%') + '">' + pvTable() + '</div>'; return;
    }
    try {
      await pdfReady(); if (my !== PV.seq) return;
      var p = makePdf(PV.cols, PV.rows, R.fs, R.orient, R.bind); if (my !== PV.seq) return;
      var old = PV.url; PV.url = URL.createObjectURL(p.blob);
      var fr = view.querySelector('iframe'); if (!fr) { view.innerHTML = '<iframe title="PDF preview"></iframe>'; fr = view.querySelector('iframe'); }
      fr.src = PV.url + '#view=FitH'; if (old) setTimeout(function () { try { URL.revokeObjectURL(old); } catch (e) { } }, 3000);
      var side = Q('frPvSide'), tot = 0;
      PV.cols.forEach(function (c, i) { tot += p.cw[i] || 0; var inp = side && side.querySelector('[data-pv-w="' + c.k + '"]'); if (inp) inp.placeholder = (p.cw[i] || 0).toFixed(1); });
      var n = Q('frPvWNote'); if (n) n.textContent = 'Page ' + R.orient + ': table width ' + p.W.toFixed(0) + ' mm, now ' + tot.toFixed(0) + ' mm, ' + p.pages + ' page' + (p.pages === 1 ? '' : 's') + '.' + (p.scaled ? ' The typed widths were reduced to fit the page.' : '');
    } catch (e) { view.innerHTML = '<div style="padding:14px;font-weight:700;color:var(--red)">Could not make the preview: ' + E(e && e.message ? e.message : e) + '</div>'; }
  }
  function pvClose() { var m = Q('frPrev'); if (m) m.remove(); PV.seq++; var u = PV.url; PV.url = ''; if (u) try { URL.revokeObjectURL(u); } catch (e) { } paintCount(); }
  function showPreview(cols, rows) {
    PV.cols = cols; PV.rows = rows; PV.tab = 'pdf';
    var m = Q('frPrev'); if (m) m.remove();
    m = document.createElement('div'); m.id = 'frPrev';
    m.innerHTML = '<div class="hd"><div><div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase">Preview · exactly the file that is downloaded</div><div id="frPvTitle" style="font-size:15px;font-weight:800"></div><div id="frPvInfo" style="font-size:11.5px;color:var(--muted)"></div></div>'
      + '<button type="button" class="fr-chip fr-on" id="frPvX">&#10005; Close preview</button></div><div class="body"><div id="frPvSide"></div><div id="frPvView"></div></div>';
    document.body.appendChild(m);
    document.addEventListener('keydown', escOnce, true);
    function escOnce(e) { if (e.key === 'Escape') { e.stopPropagation(); document.removeEventListener('keydown', escOnce, true); pvClose(); } }
    Q('frPvX').addEventListener('click', function () { document.removeEventListener('keydown', escOnce, true); pvClose(); });
    var side = Q('frPvSide'); side.innerHTML = pvSide();
    side.addEventListener('click', function (ev) {
      var t = ev.target.closest && ev.target.closest('button'); if (!t) return;
      var o = t.getAttribute('data-pv-or'), f = t.getAttribute('data-pv-fs'), tb = t.getAttribute('data-pv-tab'), d = t.getAttribute('data-pv-do');
      if (o) { R.orient = o; R.touched = true; paintOpts(); pvRender(); }
      else if (f) { R.fs = Math.min(FS_MAX, Math.max(FS_MIN, R.fs + (+f))); R.touched = true; paintOpts(); pvRender(); }
      else if (tb) { PV.tab = tb; pvRender(); }
      else if (t.id === 'frPvWReset') { R.widths = {}; [].forEach.call(side.querySelectorAll('[data-pv-w]'), function (i) { i.value = ''; }); pvRender(); }
      else if (d) { if ((d === 'pdf' || d === 'wa') && R.orient !== 'landscape' && R.orient !== 'portrait') return say('Choose Landscape or Portrait first', true); run(d); }
    });
    side.addEventListener('input', function (ev) {
      var t = ev.target, k = t && t.getAttribute && t.getAttribute('data-pv-w'); if (!k) return;
      var v = parseFloat(t.value); if (isFinite(v) && v > 0) R.widths[k] = Math.min(290, Math.max(6, v)); else delete R.widths[k];
      clearTimeout(PV.timer); PV.timer = setTimeout(pvRender, 450);
    });
    pvRender();
  }

  window.FmsReport = { colsFor: colsFor, colByKey: colByKey, cell: cell, open: open, close: close, _R: R, _cols: colsOf, _rows: rowsNow, _makePdf: makePdf, _cfg: CFG, _admSave: admSave };
})();
