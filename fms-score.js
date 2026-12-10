/* ════════════════════════════════════════════════════════════════════════════════════════════════
   FMS TRACKING: SCORE MASTER   (fms-tracking.html#score; loaded before the page's own script)
   ────────────────────────────────────────────────────────────────────────────────────────────────
   Per user and date period, over the steps of ALL FMS (ten):
     1) % work not done           = (Planned tasks / Actual Done tasks) x 100 - 100
     2) % work not done on time   = (Planned tasks / On-time Actual Done tasks) x 100 - 100
   + Excel (live formulas) and PDF "Plan vs Actual" reports with every number traceable.
   Spec: docs/superpowers/specs/2026-12-10-fms-score-master-design.md. No server change: the rows come from the same fmt_* reads as the
   flows, steps are worked out by the page's evalRow (with the ORIGINAL plan: a follow-up promise does not count here).
   A planned task = a step with a planned time whose IST date is inside the period and that is due (planned time passed) or done.
   Not tasks: not needed / skipped / information steps, steps without a plan (start steps), steps not due yet.
   The page's helpers (S, FLOWS, FLOW_KEYS, evalRow, optsOf, askWith, esc, fmt, p2, ymdOf, addDays, today, toast, $) are used only when a
   function RUNS, never while this file loads.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */
const SC = { tasks: [], users: [], from: '', to: '', unit: '', at: null, errors: [], busy: false, by: '' };
const SC_NONE = '(No name recorded)', SC_MAX_DAYS = 31, SC_LOOKBACK = 14;

/* a person's name: the shift in brackets taken off, the first of several */
const scName = v => String(v == null ? '' : v).split(/\s*[,;]\s*/)[0].replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+/g, ' ').trim();
const scPct = (planned, n) => n > 0 ? (planned / n) * 100 - 100 : null;
const scR2 = v => (Math.round(v * 100) / 100).toFixed(2);
/* the written calculation: "(10 / 8 x 100) - 100 = 25.00%" or why it cannot be worked out */
function scFormula(planned, n, what) {
  if (!planned) return 'No planned task';
  if (!n) return 'Not calculable: 0 ' + what + ' (' + planned + ' planned)';
  return '(' + planned + ' / ' + n + ' x 100) - 100 = ' + scR2(scPct(planned, n)) + '%';
}
const scFull = d => d ? p2(d.getDate()) + '-' + p2(d.getMonth() + 1) + '-' + d.getFullYear() + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) : '';

/* Every planned task of the period from the rows of each flow ({flow: rows[]}); `now` decides what is due */
function scTasks(rowsByFlow, now, from, to) {
  const out = [];
  Object.keys(rowsByFlow).forEach(f => {
    const F = FLOWS[f]; if (!F) return;
    const names = optsOf(f).who || {};
    (rowsByFlow[f] || []).forEach(r => {
      const ev = evalRow(f, r, now, true);   // true = the original plan, follow-up promises ignored
      ev.steps.forEach(s => {
        if (s.st === 'na' || s.st === 'skip' || s.st === 'info' || !s.plan) return;
        const y = ymdOf(s.plan); if (y < from || y > to) return;
        const done = s.st === 'done';
        if (!done && s.plan > now) return;   // not due yet: counted against nobody
        const user = scName(done ? s.by : (names[s.code] || s.who)) || SC_NONE;
        out.push({ user, flow: f, flowLabel: F.label, no: F.title(r), party: F.party(r), code: s.code, step: s.label, planned: s.plan, actual: s.at || null,
          done, onTime: done && !s.late, late: done && s.late ? s.late : 0, state: s.st });
      });
    });
  });
  return out;
}
function scAggregate(tasks) {
  const m = {};
  tasks.forEach(t => {
    const k = t.user.toUpperCase();
    const u = m[k] || (m[k] = { user: t.user, planned: 0, done: 0, onTime: 0, tasks: [] });
    u.planned++; if (t.done) u.done++; if (t.onTime) u.onTime++; u.tasks.push(t);
  });
  const list = Object.keys(m).map(k => m[k]);
  list.forEach(u => { u.tasks.sort((a, b) => a.planned - b.planned); u.pNotDone = scPct(u.planned, u.done); u.pNotOnTime = scPct(u.planned, u.onTime); });
  list.sort((a, b) => (a.user === SC_NONE) - (b.user === SC_NONE) || a.user.localeCompare(b.user));
  return list;
}
const scTotal = users => { const t = { user: 'ALL USERS', planned: 0, done: 0, onTime: 0 }; users.forEach(u => { t.planned += u.planned; t.done += u.done; t.onTime += u.onTime; }); t.pNotDone = scPct(t.planned, t.done); t.pNotOnTime = scPct(t.planned, t.onTime); return t; };

/* ── screen ── */
function scOpen() {
  if (!$('scFrom').value) { $('scTo').value = today(); $('scFrom').value = addDays(today(), -6); }
  if (!SC.at) $('scOut').innerHTML = '<div class="card empty">Choose the period and press <b>Generate</b>. All FMS are read, so it takes a few seconds.</div>';
  else scRender();
}
async function scRun() {
  if (SC.busy) return;
  const from = $('scFrom').value, to = $('scTo').value, unit = $('scUnit').value;
  if (!from || !to || from > to) return toast('Choose a valid period (From not after To)', true);
  if ((new Date(to) - new Date(from)) / 86400000 + 1 > SC_MAX_DAYS) return toast('Choose at most ' + SC_MAX_DAYS + ' days', true);
  SC.busy = true; $('scGo').disabled = true;
  const rows = {}, errors = []; let cfgSet = false;
  const readFrom = addDays(from, -SC_LOOKBACK);
  try {
    for (let i = 0; i < FLOW_KEYS.length; i++) {
      const f = FLOW_KEYS[i];
      $('scOut').innerHTML = '<div class="card empty">Reading ' + esc(FLOWS[f].label) + ' (' + (i + 1) + ' of ' + FLOW_KEYS.length + ')…</div>';
      try { const d = await askWith(f, readFrom, to, unit); rows[f] = d.rows || []; if (!cfgSet && d.cfg !== undefined) { S.cfg = d.cfg || null; cfgSet = true; } }
      catch (e) { errors.push(FLOWS[f].label + ': ' + (e.missing ? 'not set up on the server yet' : e.message)); rows[f] = []; }
    }
    SC.tasks = scTasks(rows, new Date(), from, to);
    SC.users = scAggregate(SC.tasks);
    Object.assign(SC, { from, to, unit, at: new Date(), errors, by: (S.me && S.me.name) || '' });
    scRender();
  } finally { SC.busy = false; $('scGo').disabled = false; }
}
const scShown = () => { const u = $('scUser').value; return u ? SC.users.filter(x => x.user === u) : SC.users; };
function scRender() {
  const sel = $('scUser'), keep = sel.value;
  sel.innerHTML = '<option value="">All users</option>' + SC.users.map(u => '<option value="' + esc(u.user) + '">' + esc(u.user) + '</option>').join('');
  sel.value = SC.users.some(u => u.user === keep) ? keep : '';
  const users = scShown(), tot = scTotal(users);
  const pct = (v, p, n, what) => '<td class="num"><b>' + (v == null ? (p ? 'n/a' : '-') : scR2(v) + '%') + '</b><small>' + esc(scFormula(p, n, what)) + '</small></td>';
  const rowHtml = (u, cls) => '<tr class="' + (cls || '') + '"' + (u.tasks ? ' data-sc-user="' + esc(u.user) + '"' : '') + '><td><b>' + esc(u.user) + '</b></td><td class="num">' + u.planned + '</td><td class="num">' + u.done + '</td><td class="num">' + u.onTime + '</td><td class="num">' + (u.planned - u.done) + '</td>'
    + pct(u.pNotDone, u.planned, u.done, 'tasks done') + pct(u.pNotOnTime, u.planned, u.onTime, 'tasks done on time') + '</tr>';
  let h = '<div class="note" style="margin-top:0">' + esc(dmy(SC.from)) + ' to ' + esc(dmy(SC.to)) + (SC.unit ? ' · Unit ' + esc(SC.unit) : ' · Both units') + ' · made ' + esc(scFull(SC.at)) + (SC.by ? ' by ' + esc(SC.by) : '')
    + '<br>Planned = steps planned inside the period that are due (or done). Done = completed. On time = completed at or before the planned time. Steps not due yet, "not needed" and skipped steps are not counted.</div>';
  if (SC.errors.length) h += '<div class="note">Some FMS could not be read, so they are not in these numbers:<br>' + SC.errors.map(esc).join('<br>') + '</div>';
  h += '<div class="card tblwrap"><table class="tb"><thead><tr><th>User</th><th class="num">Planned</th><th class="num">Actual Done</th><th class="num">On-time Done</th><th class="num">Not done</th><th class="num">% work not done</th><th class="num">% not done on time</th></tr></thead><tbody>'
    + (users.length ? users.map(u => rowHtml(u)).join('') + (users.length > 1 ? rowHtml(tot, 'sc-tot') : '') : '<tr><td colspan="7" class="empty">No planned task in this period.</td></tr>') + '</tbody></table></div>';
  h += '<div class="sec">Plan vs Actual: the steps behind every number</div>' + users.map(u => scDetailHtml(u)).join('');
  $('scOut').innerHTML = h;
  $('scXls').disabled = $('scPdf').disabled = !users.length;
}
function scDetailHtml(u) {
  return '<details class="card sc-det"' + (scShown().length === 1 ? ' open' : '') + '><summary><b>' + esc(u.user) + '</b> · ' + u.planned + ' planned · ' + u.done + ' done · ' + u.onTime + ' on time</summary><div class="tblwrap"><table class="tb"><thead><tr><th>FMS</th><th>No.</th><th>Party</th><th>Step</th><th>Planned</th><th>Actual</th><th>Done</th><th>On time</th><th>Late by</th></tr></thead><tbody>'
    + u.tasks.map(t => '<tr><td>' + esc(t.flowLabel) + '</td><td>' + esc(t.no) + '</td><td>' + esc(t.party) + '</td><td>' + esc(t.step) + '</td><td>' + esc(scFull(t.planned)) + '</td><td>' + esc(scFull(t.actual)) + '</td>'
      + '<td class="' + (t.done ? 'c-done' : 'c-over') + '">' + (t.done ? 'Yes' : 'No') + '</td><td class="' + (t.onTime ? 'c-done' : t.done ? 'c-late' : 'c-na') + '">' + (t.done ? (t.onTime ? 'Yes' : 'No') : '-') + '</td><td>' + (t.late ? esc(late(t.late, t.flow)) : '') + '</td></tr>').join('')
    + '</tbody></table></div></details>';
}

/* ── the report rows, shared by Excel and PDF ── */
function scDetailRows(users) {
  const rows = [];
  users.forEach(u => u.tasks.forEach(t => rows.push([u.user, t.flowLabel, t.no, t.party, t.step, scFull(t.planned), scFull(t.actual), t.done ? 'Yes' : 'No', t.done ? (t.onTime ? 'Yes' : 'No') : '-', t.late ? late(t.late, t.flow) : ''])));
  return rows;
}
const SC_DETAIL_HEAD = ['User', 'FMS', 'Number', 'Party', 'Step', 'Planned', 'Actual', 'Done', 'On time', 'Late by'];
const SC_NOTES = [
  'Score Master: Plan vs Actual',
  '% work not done = (Planned tasks / Actual Done tasks) x 100 - 100',
  '% work not done on time = (Planned tasks / On-time Actual Done tasks) x 100 - 100',
  'Planned task = a step of any FMS (Inward, Dispatch, Machine / Fabric complaint, Gate Inward, Store to Gate Outward, Dispatch to Gate Outward, Visitor, Returnable, Shutdown) whose planned time is inside the period and is due (its planned time has passed) or is already done.',
  'Actual Done = the planned tasks that are completed. On-time Done = completed at or before the planned time (office time rules of each FMS as set in its Settings).',
  'Not counted: steps not due yet, steps not needed for that record, steps not recorded while a later step is done (skipped), and steps without a planned time.',
  'User = the person who did the step; for a step not yet done, the person named for it (Settings: To do, or the name on the record). "' + SC_NONE + '" = no name could be found.',
  'The original plan is used: a promised date given in a Follow-up does not change the score.',
  'If Actual Done (or On-time Done) is 0, the formula divides by zero and the result is shown as n/a.'
];
const scLoad = src => new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error('Could not load ' + src.split('/').pop() + ' (internet needed once)')); document.head.appendChild(s); });
const scFile = ext => 'FMS_Score_Master_' + SC.from + '_to_' + SC.to + '.' + ext;

/* ── Excel: Summary cells are live formulas over the Plan vs Actual sheet ── */
async function scExcel() {
  const users = scShown(); if (!users.length) return;
  try { if (!window.XLSX) await scLoad('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'); } catch (e) { return toast(e.message, true); }
  const wb = XLSX.utils.book_new(), det = scDetailRows(users), P = "'Plan vs Actual'!";
  // Plan vs Actual sheet
  const ws2 = XLSX.utils.aoa_to_sheet([SC_DETAIL_HEAD].concat(det));
  ws2['!cols'] = [22, 22, 20, 24, 24, 17, 17, 7, 8, 12].map(w => ({ wch: w }));
  // Summary sheet (formulas + the value Excel would show, so it reads right before any recalculation)
  const head = ['User', 'Planned tasks', 'Actual Done', 'On-time Done', 'Not done', '% work not done', '% work not done on time', 'Calculation: not done', 'Calculation: not on time'];
  const ws1 = XLSX.utils.aoa_to_sheet([['Score Master · ' + dmy(SC.from) + ' to ' + dmy(SC.to) + (SC.unit ? ' · Unit ' + SC.unit : ' · Both units')], [], head]);
  const cell = (v, f) => (typeof v === 'number' ? { t: 'n', v, f } : { t: 's', v, f });
  users.forEach((u, i) => {
    const r = 4 + i, c = a => a + r;
    const rowCells = [{ t: 's', v: u.user },
      cell(u.planned, 'COUNTIFS(' + P + '$A:$A,$A' + r + ')'),
      cell(u.done, 'COUNTIFS(' + P + '$A:$A,$A' + r + ',' + P + '$H:$H,"Yes")'),
      cell(u.onTime, 'COUNTIFS(' + P + '$A:$A,$A' + r + ',' + P + '$I:$I,"Yes")'),
      cell(u.planned - u.done, 'B' + r + '-C' + r),
      u.pNotDone == null ? cell('n/a', 'IF(C' + r + '=0,"n/a",(B' + r + '/C' + r + ')*100-100)') : cell(Math.round(u.pNotDone * 100) / 100, 'IF(C' + r + '=0,"n/a",(B' + r + '/C' + r + ')*100-100)'),
      u.pNotOnTime == null ? cell('n/a', 'IF(D' + r + '=0,"n/a",(B' + r + '/D' + r + ')*100-100)') : cell(Math.round(u.pNotOnTime * 100) / 100, 'IF(D' + r + '=0,"n/a",(B' + r + '/D' + r + ')*100-100)'),
      { t: 's', v: scFormula(u.planned, u.done, 'tasks done') }, { t: 's', v: scFormula(u.planned, u.onTime, 'tasks done on time') }];
    rowCells.forEach((c2, k) => { ws1[XLSX.utils.encode_cell({ r: r - 1, c: k })] = c2; });
  });
  const last = 3 + users.length, tot = scTotal(users), tr = last + 1;
  if (users.length > 1) {
    const tc = [{ t: 's', v: 'ALL USERS' }, cell(tot.planned, 'SUM(B4:B' + last + ')'), cell(tot.done, 'SUM(C4:C' + last + ')'), cell(tot.onTime, 'SUM(D4:D' + last + ')'), cell(tot.planned - tot.done, 'B' + tr + '-C' + tr),
      tot.pNotDone == null ? cell('n/a', 'IF(C' + tr + '=0,"n/a",(B' + tr + '/C' + tr + ')*100-100)') : cell(Math.round(tot.pNotDone * 100) / 100, 'IF(C' + tr + '=0,"n/a",(B' + tr + '/C' + tr + ')*100-100)'),
      tot.pNotOnTime == null ? cell('n/a', 'IF(D' + tr + '=0,"n/a",(B' + tr + '/D' + tr + ')*100-100)') : cell(Math.round(tot.pNotOnTime * 100) / 100, 'IF(D' + tr + '=0,"n/a",(B' + tr + '/D' + tr + ')*100-100)'),
      { t: 's', v: scFormula(tot.planned, tot.done, 'tasks done') }, { t: 's', v: scFormula(tot.planned, tot.onTime, 'tasks done on time') }];
    tc.forEach((c2, k) => { ws1[XLSX.utils.encode_cell({ r: tr - 1, c: k })] = c2; });
  }
  ws1['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: (users.length > 1 ? tr : last) - 1, c: 8 } });
  ws1['!cols'] = [24, 13, 12, 13, 10, 16, 20, 40, 40].map(w => ({ wch: w }));
  const ws3 = XLSX.utils.aoa_to_sheet(SC_NOTES.map(t => [t]).concat([[], ['Period', dmy(SC.from) + ' to ' + dmy(SC.to)], ['Made', scFull(SC.at) + (SC.by ? ' by ' + SC.by : '')]]));
  ws3['!cols'] = [{ wch: 140 }];
  XLSX.utils.book_append_sheet(wb, ws1, 'Summary'); XLSX.utils.book_append_sheet(wb, ws2, 'Plan vs Actual'); XLSX.utils.book_append_sheet(wb, ws3, 'Notes');
  XLSX.writeFile(wb, scFile('xlsx'));
  toast('Excel downloaded');
}

/* ── PDF (A4 landscape): definitions, summary with the calculations, then each user's steps ── */
const scLatin = v => String(v == null ? '' : v).replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
async function scPdf() {
  const users = scShown(); if (!users.length) return;
  try {
    if (!(window.jspdf && window.jspdf.jsPDF)) await scLoad('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
    if (!(window.jspdf && window.jspdf.jsPDF.API.autoTable)) await scLoad('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
  } catch (e) { return toast(e.message, true); }
  const doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 10;
  const tot = scTotal(users);
  doc.setFontSize(15); doc.setFont(undefined, 'bold'); doc.text('Score Master - Plan vs Actual', M, 13);
  doc.setFontSize(9); doc.setFont(undefined, 'normal');
  doc.text(scLatin(dmy(SC.from) + ' to ' + dmy(SC.to) + (SC.unit ? '  |  Unit ' + SC.unit : '  |  Both units') + '  |  made ' + scFull(SC.at) + (SC.by ? ' by ' + SC.by : '')), M, 19);
  let y = 25;
  SC_NOTES.slice(1).forEach(t => { const lines = doc.splitTextToSize(scLatin(t), W - 2 * M); doc.text(lines, M, y); y += lines.length * 4 + 1; });
  const fmtP = (p, pl, n) => p == null ? (pl ? 'n/a' : '-') : scR2(p) + '%';
  doc.autoTable({ startY: y + 2, margin: { left: M, right: M }, theme: 'grid', styles: { fontSize: 8, cellPadding: 1.6 }, headStyles: { fillColor: [0, 90, 170] },
    head: [['User', 'Planned', 'Done', 'On time', 'Not done', '% work not done', 'Calculation', '% not done on time', 'Calculation']],
    body: users.concat(users.length > 1 ? [tot] : []).map(u => [scLatin(u.user), u.planned, u.done, u.onTime, u.planned - u.done, fmtP(u.pNotDone, u.planned, u.done), scLatin(scFormula(u.planned, u.done, 'tasks done')), fmtP(u.pNotOnTime, u.planned, u.onTime), scLatin(scFormula(u.planned, u.onTime, 'tasks done on time'))]),
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right', fontStyle: 'bold' }, 7: { halign: 'right', fontStyle: 'bold' } } });
  users.forEach(u => {
    doc.addPage();
    doc.setFontSize(12); doc.setFont(undefined, 'bold'); doc.text(scLatin(u.user), M, 13);
    doc.setFontSize(9); doc.setFont(undefined, 'normal');
    doc.text(scLatin(u.planned + ' planned  |  ' + u.done + ' done  |  ' + u.onTime + ' on time   =>   % work not done: ' + scFormula(u.planned, u.done, 'tasks done') + '   |   % not done on time: ' + scFormula(u.planned, u.onTime, 'tasks done on time')), M, 19);
    doc.autoTable({ startY: 23, margin: { left: M, right: M }, theme: 'striped', styles: { fontSize: 7.5, cellPadding: 1.3 }, headStyles: { fillColor: [0, 90, 170] },
      head: [SC_DETAIL_HEAD.slice(1)], body: scDetailRows([u]).map(r => r.slice(1).map(scLatin)),
      didParseCell: d => { if (d.section === 'body' && d.column.index === 6 && d.cell.raw === 'No') d.cell.styles.textColor = [200, 30, 30]; if (d.section === 'body' && d.column.index === 7 && d.cell.raw === 'No') d.cell.styles.textColor = [200, 120, 0]; } });
  });
  const n = doc.internal.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(120); doc.text('Page ' + i + ' of ' + n, W - M, H - 5, { align: 'right' }); doc.setTextColor(0); }
  doc.save(scFile('pdf'));
  toast('PDF downloaded');
}
