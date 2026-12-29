/* ═════════════════════════════════════════════════════════════════════════════════════════════════
   FMS TRACKING: FOLLOW-UPS   (fms-tracking.html#followups; loaded after fms-score.js, before the page's own script)
   ─────────────────────────────────────────────────────────────────────────────────────────────────
   One screen for every FMS: each step that is DELAYED NOW (its planned time has passed and it is still waiting) with its follow-up state,
   so the delayed steps can be chased and checked off record by record:
     Follow-up PENDING   = no follow-up has been made since the step became late, or the promised date the last follow-up gave has passed;
     Follow-up COMPLETED = a follow-up (Call / WhatsApp / Notify / EA task / Note) was made after the step became late and its promise (if any) still holds.
   Per card: "Mark follow-up done" (a Note with the remarks + optional promised date) and "Follow-up…" (the full popup of fms-followup.js:
   Call / WhatsApp / Notify / Assign EA task / Note, which is opened for the card's own FMS through FU.flow).
   The delay is judged on the ORIGINAL plan (evalRow(…, true)): a promised date moves the plan on the flow screens, but here it only decides the state.
   No server change: rows come from the same fmt_* reads as the flows (askWith), follow-ups from fmt_followup_list (fuLoad).
   The page's helpers (S, FLOWS, FLOW_KEYS, evalRow, optsOf, askWith, fuLoad, fuGet, fuKey, fuOpen, rpc, esc, fmt, dmy, late, p2, today, addDays,
   openSheet, closeSheet, toast, $) are used only when a function RUNS, never while this file loads.
   ═════════════════════════════════════════════════════════════════════════════════════════════════ */
const FP = { items: [], errors: [], at: null, from: '', to: '', unit: '', busy: false, st: 'pending', flow: '', user: '', q: '', by: '', steps: null, stepOpen: false };
const FP_MAX_DAYS = 62, FP_LOOKBACK = 10, FP_NONE = '(No name recorded)';

const fpName = v => String(v == null ? '' : v).split(/\s*[,;]\s*/)[0].replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+/g, ' ').trim();
const fpFull = d => d && !isNaN(d) ? p2(d.getDate()) + '-' + p2(d.getMonth() + 1) + '-' + d.getFullYear() + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) : '';
const fpCh = { CALL: 'Call', WHATSAPP: 'WhatsApp', NOTIFY: 'Notify', NOTE: 'Note', EA: 'EA task' };

/* every delayed step of the rows of each flow ({flow: rows[]}) */
function fpBuild(rowsByFlow, now) {
  const out = [];
  Object.keys(rowsByFlow).forEach(f => {
    const F = FLOWS[f]; if (!F) return;
    const names = optsOf(f).who || {};
    (rowsByFlow[f] || []).forEach(r => {
      if (r.cancelled) return;
      evalRow(f, r, now, true).steps.forEach(s => {   // true = the original plan, a promised date is ignored here
        if (s.st !== 'wait' || !(s.over > 0)) return;
        out.push({ flow: f, flowLabel: F.label, key: fuKey(r), r, no: F.title(r), party: F.party(r), sub: F.sub(r), code: s.code, step: s.label,
          who: fpName(names[s.code] || s.who || s.doer) || FP_NONE, plan: s.plan, over: s.over });
      });
    });
  });
  return out;
}
/* pending / done for one delayed step, from the follow-ups loaded now (S.fu) */
function fpState(it) {
  const fu = fuGet(it.flow, it.r, it.code);
  if (!fu || !fu.n) return { k: 'pending', fu: null };
  const l = fu.last || {}, at = l.at ? new Date(l.at) : null;
  if (!at || isNaN(at) || (it.plan && at < it.plan)) return { k: 'pending', fu, early: true };   // made before the step became late: it does not count
  const prom = fu.revised ? String(fu.revised).slice(0, 10) : '';
  if (prom && prom < today()) return { k: 'pending', fu, broke: true, prom };   // the promised date passed and the step is still waiting: chase again
  if (prom) return { k: 'promised', fu, prom };   // a promised date that has not passed yet: its own group, not pending
  return { k: 'done', fu, prom };
}
const fpMatch = (it, q) => !q || fpLike(q, [it.no, it.party, it.sub, it.step, it.who, it.flowLabel]);
function fpLike(q, arr) { const hay = arr.join(' ').toLowerCase(); return String(q).toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.indexOf(w) >= 0); }
/* the cards the filters leave (the Follow-up state filter is applied by the caller) */
function fpBase() {
  return FP.items.filter(it => (!FP.flow || it.flow === FP.flow) && (!FP.user || it.who === FP.user) && fpMatch(it, FP.q) && fpStepOn(fpSk(it)))
    .map(it => ({ it, s: fpState(it) }));
}


/* ── STEP FILTER: a dropdown with tick boxes (many steps at once). FP.steps = null: every step; else a Set of 'flow|code' ── */
const fpSk = it => it.flow + '|' + it.code;
function fpStepOpts() {   // every delayed step that exists in the data, with its FMS (FLOW_KEYS order, then the step order of the FMS)
  const m = {};
  FP.items.forEach(it => { if (!m[fpSk(it)]) m[fpSk(it)] = { k: fpSk(it), flow: it.flow, code: it.code, label: it.step }; });
  const ord = f => FLOWS[f] ? FLOWS[f].steps.findIndex(s => s.code === (m[f] || {}).code) : 0;
  return Object.keys(m).map(k => m[k]).sort((a, b) => FLOW_KEYS.indexOf(a.flow) - FLOW_KEYS.indexOf(b.flow)
    || (FLOWS[a.flow] ? FLOWS[a.flow].steps.findIndex(s => s.code === a.code) : 0) - (FLOWS[b.flow] ? FLOWS[b.flow].steps.findIndex(s => s.code === b.code) : 0));
}
const fpStepOn = k => !FP.steps || FP.steps.has(k);
function fpStepsPaint() {
  const w = $('fpSteps'); if (!w) return;
  if (!w.dataset.built) {
    w.dataset.built = '1';
    w.innerHTML = '<button type="button" class="inp fp-stbtn" data-fps="toggle" aria-haspopup="listbox"><span data-fps-lbl></span><span aria-hidden="true">▾</span></button>'
      + '<div class="fp-stpanel" data-fps-panel hidden><div class="fp-sthead"><input class="inp" data-fps-q placeholder="Search a step…" autocomplete="off" aria-label="Search a step">'
      + '<button type="button" class="mini" data-fps="all">Select all</button><button type="button" class="mini" data-fps="none">Select none</button><button type="button" class="mini on" data-fps="close">Done</button></div><div data-fps-list></div></div>';
    w.addEventListener('click', ev => {
      const b = ev.target.closest('[data-fps]'); if (!b) return;
      const a = b.getAttribute('data-fps');
      if (a === 'toggle') FP.stepOpen = !FP.stepOpen; else if (a === 'close') FP.stepOpen = false;
      else if (a === 'all') FP.steps = null; else if (a === 'none') FP.steps = new Set();
      else if (a === 'grp') { const f = b.getAttribute('data-f'), ks = fpStepOpts().filter(o => o.flow === f).map(o => o.k), all = ks.every(fpStepOn);
        const cur = new Set(FP.steps || fpStepOpts().map(o => o.k)); ks.forEach(k => all ? cur.delete(k) : cur.add(k)); FP.steps = cur; }
      fpStepNorm(); fpRender();
    });
    w.addEventListener('change', ev => {
      const c = ev.target.closest('[data-fps-k]'); if (!c) return;
      const k = c.getAttribute('data-fps-k'), cur = new Set(FP.steps || fpStepOpts().map(o => o.k));
      if (c.checked) cur.add(k); else cur.delete(k);
      FP.steps = cur; fpStepNorm(); fpRender();
    });
    w.querySelector('[data-fps-q]').addEventListener('input', () => fpStepsPaint());
    document.addEventListener('click', ev => { if (FP.stepOpen && !w.contains(ev.target)) { FP.stepOpen = false; fpStepsPaint(); } });
  }
  const opts = fpStepOpts(), q = (w.querySelector('[data-fps-q]').value || '').trim();
  // the counts follow the other filters (FMS, person, search, Follow-up state), not the step ticks themselves
  const cnt = {}; FP.items.filter(it => (!FP.flow || it.flow === FP.flow) && (!FP.user || it.who === FP.user) && fpMatch(it, FP.q))
    .forEach(it => { if (FP.st === 'all' || fpState(it).k === FP.st) cnt[fpSk(it)] = (cnt[fpSk(it)] || 0) + 1; });
  const sel = opts.filter(o => fpStepOn(o.k)).length;
  w.querySelector('[data-fps-lbl]').textContent = !opts.length ? 'All steps' : sel === opts.length ? 'All steps (' + opts.length + ')' : !sel ? 'No step selected'
    : sel === 1 ? opts.find(o => fpStepOn(o.k)).label : sel + ' of ' + opts.length + ' steps selected';
  const panel = w.querySelector('[data-fps-panel]'); panel.hidden = !FP.stepOpen;
  w.querySelector('[data-fps]').setAttribute('aria-expanded', String(!!FP.stepOpen));
  if (!FP.stepOpen) return;
  const list = w.querySelector('[data-fps-list]'), st = list.scrollTop;
  const vis = opts.filter(o => (!FP.flow || o.flow === FP.flow) && (!q || fpLike(q, [o.label, FLOWS[o.flow] ? FLOWS[o.flow].label : o.flow])));
  let h = '', last = '';
  vis.forEach(o => {
    if (o.flow !== last) { last = o.flow; const ks = vis.filter(x => x.flow === o.flow), all = ks.every(x => fpStepOn(x.k));
      h += '<div class="fp-stg"><span>' + esc(FLOWS[o.flow] ? FLOWS[o.flow].label : o.flow) + '</span><button type="button" class="mini" data-fps="grp" data-f="' + esc(o.flow) + '">' + (all ? 'Untick all' : 'Tick all') + '</button></div>'; }
    h += '<label class="fp-sto"><input type="checkbox" data-fps-k="' + esc(o.k) + '"' + (fpStepOn(o.k) ? ' checked' : '') + '><span class="t">' + esc(o.label) + '</span><span class="c">' + (cnt[o.k] || 0) + '</span></label>';
  });
  list.innerHTML = h || '<div class="empty" style="padding:12px">' + (opts.length ? 'No step matches.' : 'Press Generate first: the steps come from the delayed items.') + '</div>';
  list.scrollTop = st;
}
function fpStepNorm() { if (FP.steps && FP.steps.size === fpStepOpts().length && fpStepOpts().every(o => FP.steps.has(o.k))) FP.steps = null; }


/* ── TABLE VIEW (the same cards as rows; click a heading to sort, click a row for the full pipeline) ── */
const FP_PREF = 'fms_fp_prefs_v1';
const fpPrefGet = () => { try { return JSON.parse(localStorage.getItem(FP_PREF) || '{}') || {}; } catch (e) { return {}; } };
const fpPrefSet = () => { try { localStorage.setItem(FP_PREF, JSON.stringify({ view: FP.view, sk: FP.sk, sd: FP.sd })); } catch (e) { /* no storage: the choice is kept for this visit only */ } };
(function () { const p = fpPrefGet(); FP.view = p.view === 'cards' || p.view === 'table' ? p.view : (typeof window !== 'undefined' && window.innerWidth >= 1100 ? 'table' : 'cards'); FP.sk = p.sk || 'over'; FP.sd = p.sd === 1 ? 1 : -1; })();
function fpSetView(v) { FP.view = v === 'table' ? 'table' : 'cards'; fpPrefSet(); fpRender(); }
function fpSetSort(k) { if (FP.sk === k) FP.sd = -FP.sd; else { FP.sk = k; FP.sd = (k === 'over' || k === 'n' || k === 'last') ? -1 : 1; } fpPrefSet(); fpRender(); }
const FP_COLS = [['flow', 'FMS'], ['no', 'Number'], ['party', 'Party'], ['step', 'Delayed step'], ['who', 'Stuck with'], ['plan', 'Planned'], ['over', 'Late by'],
  ['state', 'Follow-up'], ['n', 'Follow-ups'], ['last', 'Last follow-up'], ['prom', 'Promised'], ['rem', 'Remarks']];
function fpSortVal(x, k) {
  const it = x.it, fu = x.s.fu, l = (fu && fu.last) || {};
  switch (k) {
    case 'flow': return it.flowLabel; case 'no': return it.no; case 'party': return it.party; case 'step': return it.step; case 'who': return it.who;
    case 'plan': return it.plan ? +it.plan : 0; case 'over': return it.over; case 'state': return { pending: 0, promised: 1, done: 2 }[x.s.k];
    case 'n': return fu ? fu.n : 0; case 'last': return l.at ? +new Date(l.at) : 0; case 'prom': return fu && fu.revised ? String(fu.revised).slice(0, 10) : ''; case 'rem': return l.remarks || '';
  }
  return '';
}
function fpSorted(list) {
  const k = FP.sk, d = FP.sd;
  return list.slice().sort((a, b) => { const x = fpSortVal(a, k), y = fpSortVal(b, k); const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true }); return c * d || b.it.over - a.it.over; });
}
function fpTable(list) {
  const head = FP_COLS.map(c => '<th data-fp-sort="' + c[0] + '" style="cursor:pointer" title="Sort by ' + esc(c[1]) + '">' + esc(c[1]) + (FP.sk === c[0] ? (FP.sd > 0 ? ' ▲' : ' ▼') : '') + '</th>').join('') + '<th>Actions</th>';
  const rows = list.map(x => {
    const it = x.it, s = x.s, fu = s.fu, l = (fu && fu.last) || {};
    const pill = s.k === 'done' ? '<span class="pill p-green">Completed</span>' : s.k === 'promised' ? '<span class="pill p-blue">Promised</span>' : '<span class="pill p-orange">' + (s.broke ? 'Promise missed' : 'Pending') + '</span>';
    return '<tr data-fp="' + FP.items.indexOf(it) + '"><td>' + esc(it.flowLabel) + '</td><td><b>' + esc(it.no) + '</b>' + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</td><td>' + esc(it.party) + '</td>'
      + '<td><span class="pill p-red">' + esc(it.step) + '</span></td><td>' + esc(it.who) + '</td><td>' + esc(it.plan ? fmt(it.plan) : '') + '</td><td class="c-over">' + esc(late(it.over, it.flow)) + '</td>'
      + '<td>' + pill + '</td><td class="num">' + (fu ? fu.n : 0) + '</td>'
      + '<td>' + (fu && fu.n ? esc(fpCh[l.channel] || l.channel || '') + (l.by ? ' · ' + esc(l.by) : '') + (l.at ? '<small>' + esc(fmt(new Date(l.at))) + '</small>' : '') : '<span style="color:var(--muted)">None</span>') + '</td>'
      + '<td>' + (fu && fu.revised ? esc(dmy(fu.revised)) : '') + '</td><td class="wrap">' + esc(l.remarks || '') + '</td>'
      + '<td><button type="button" class="mini on" data-fp-do="row">Pipeline</button> <button type="button" class="mini on" data-fp-do="mark">' + (s.k === 'pending' ? 'Mark done' : 'Add note') + '</button> <button type="button" class="mini" data-fp-do="open">Follow-up…</button>'
      + (fu && fu.n ? ' <button type="button" class="mini" data-fp-do="hist">History · ' + fu.n + '</button>' : '') + '</td></tr>';
  }).join('');
  return '<div class="card tblwrap"><table class="tb fp-tb"><thead><tr>' + head + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
}

/* ── screen ── */
function fpOpen() {
  if (!$('fpFrom').value) { $('fpTo').value = today(); $('fpFrom').value = addDays(today(), -6); }
  $('fpFlow').innerHTML = '<option value="">All FMS</option>' + FLOW_KEYS.map(f => '<option value="' + esc(f) + '">' + esc(FLOWS[f].label) + '</option>').join('');
  $('fpFlow').value = FP.flow;
  fpStepsPaint();
  if (!FP.at) fpRun(); else fpRender();
}
async function fpRun() {
  if (FP.busy) return;
  const from = $('fpFrom').value, to = $('fpTo').value, unit = $('fpUnit').value;
  if (!from || !to || from > to) return toast('Choose a valid period (From not after To)', true);
  if ((new Date(to) - new Date(from)) / 86400000 + 1 > FP_MAX_DAYS) return toast('Choose at most ' + FP_MAX_DAYS + ' days', true);
  FP.busy = true; $('fpGo').disabled = true;
  const rows = {}, errors = []; let cfgSet = false;
  const readFrom = addDays(from, -FP_LOOKBACK), now = new Date();
  // the period is set at once so the list can be drawn after EACH FMS (Pending first; nothing waits for the slowest FMS)
  FP.items = []; FP.errors = errors; FP.prog = ''; Object.assign(FP, { from, to, unit, at: now, by: (S.me && S.me.name) || '' });
  try {
    for (let i = 0; i < FLOW_KEYS.length; i++) {
      const f = FLOW_KEYS[i];
      FP.prog = 'Reading ' + FLOWS[f].label + ' (' + (i + 1) + ' of ' + FLOW_KEYS.length + ')…'; if (i === 0) $('fpOut').innerHTML = '<div class="card empty">' + esc(FP.prog) + '</div>'; else fpRender();
      try {
        const d = await askWith(f, readFrom, to, unit); rows[f] = d.rows || [];
        if (!cfgSet && d.cfg !== undefined) { S.cfg = d.cfg || null; cfgSet = true; }
        await fuLoad(f);
        FP.items = FP.items.concat(fpBuild({ [f]: rows[f] }, now));   // this FMS is ready: it shows at once
      } catch (e) { errors.push(FLOWS[f].label + ': ' + (e.missing ? 'not set up on the server yet' : e.message)); rows[f] = []; }
    }
    FP.prog = ''; FP.at = new Date();
    fpRender();
  } finally { FP.busy = false; $('fpGo').disabled = false; }
}
function fpRender() {
  const base = fpBase();
  // the person box lists everyone with a delayed step
  const sel = $('fpUser'), keep = FP.user;
  const people = [...new Set(FP.items.map(i => i.who))].sort((a, b) => (a === FP_NONE) - (b === FP_NONE) || a.localeCompare(b));
  sel.innerHTML = '<option value="">All persons</option>' + people.map(p => '<option value="' + esc(p) + '">' + esc(p) + '</option>').join('');
  sel.value = people.indexOf(keep) >= 0 ? keep : ''; FP.user = sel.value;
  const nP = base.filter(x => x.s.k === 'pending').length, nD = base.filter(x => x.s.k === 'done').length, nM = base.filter(x => x.s.k === 'promised').length;
  const picked = base.filter(x => FP.st === 'all' || x.s.k === FP.st);
  const shown = FP.view === 'table' ? fpSorted(picked) : picked.sort((a, b) => b.it.over - a.it.over);
  // three separate buttons: Pending / Completed / All (the chosen one is filled)
  const seg = (k, n, l, cls) => '<button type="button" class="fp-b ' + cls + (FP.st === k ? ' on' : '') + '" data-fp-st="' + k + '" aria-pressed="' + (FP.st === k) + '"><span class="n">' + n + '</span><span class="l">' + l + '</span></button>';
  let h = '<div class="fp-seg">' + seg('pending', nP, 'Follow-up Pending', 'pend') + seg('promised', nM, 'Promised (future date)', 'prom') + seg('done', nD, 'Follow-up Completed', 'comp') + seg('all', base.length, 'All delayed steps', 'all') + '</div>';
  // FMS chips (counts follow the Follow-up state filter and the person / search)
  const per = {}; base.filter(x => FP.st === 'all' || x.s.k === FP.st).forEach(x => { per[x.it.flow] = (per[x.it.flow] || 0) + 1; });
  const tot = Object.keys(per).reduce((n, k) => n + per[k], 0);
  h += '<div class="chips" style="margin-top:8px"><button type="button" class="chip' + (!FP.flow ? ' on' : '') + '" data-fp-flow="">All FMS <b>' + tot + '</b></button>'
    + FLOW_KEYS.filter(f => per[f] || FP.flow === f).map(f => '<button type="button" class="chip' + (FP.flow === f ? ' on' : '') + '" data-fp-flow="' + esc(f) + '">' + esc(FLOWS[f].label) + ' <b>' + (per[f] || 0) + '</b></button>').join('') + '</div>';
  h += '<div class="fp-vw"><span>View</span><button type="button" class="mini' + (FP.view === 'cards' ? ' on' : '') + '" data-fp-view="cards" aria-pressed="' + (FP.view === 'cards') + '">Cards</button><button type="button" class="mini' + (FP.view === 'table' ? ' on' : '') + '" data-fp-view="table" aria-pressed="' + (FP.view === 'table') + '">Table</button></div>';
  if (FP.prog) h = '<div class="note" style="margin-top:0"><b>' + esc(FP.prog) + '</b> The list below fills as each FMS is read.</div>' + h;
  h += '<div class="note" style="margin-top:2px">' + esc(dmy(FP.from)) + ' to ' + esc(dmy(FP.to)) + (FP.unit ? ' · Unit ' + esc(FP.unit) : ' · Both units') + ' · made ' + esc(fpFull(FP.at)) + (FP.by ? ' by ' + esc(FP.by) : '')
    + '<br><b>Delayed step</b> = its planned time has passed and it is still waiting. <b>Promised</b> = a follow-up was made after it became late and gave a promised date that has not passed yet. <b>Follow-up completed</b> = a follow-up was made after it became late, with no promised date. Otherwise (no follow-up, or the promised date passed) it is <b>pending</b>.</div>';
  if (FP.errors.length) h += '<div class="note">Some FMS could not be read, so they are not in this list:<br>' + FP.errors.map(esc).join('<br>') + '</div>';
  if (!shown.length) h += '<div class="card empty">' + (FP.prog ? 'Nothing yet in this filter. Still reading…' : base.length ? 'Nothing in this filter.' : 'No delayed step in this period. Nice.') + '</div>';
  else if (FP.view === 'table') h += fpTable(shown);
  else {
    FLOW_KEYS.forEach(f => {
      const list = shown.filter(x => x.it.flow === f); if (!list.length) return;
      h += '<div class="sec">' + esc(FLOWS[f].label) + ' <span class="r">' + list.length + ' delayed</span></div><div class="list">' + list.map(x => fpCard(x)).join('') + '</div>';
    });
  }
  $('fpOut').innerHTML = h;
  fpStepsPaint();
  $('fpCsv').disabled = !shown.length;
  FP.shown = shown;
}
function fpCard(x) {
  const it = x.it, s = x.s, fu = s.fu, l = (fu && fu.last) || {};
  const state = s.k === 'done' ? '<span class="pill p-green">Follow-up completed</span>' : s.k === 'promised' ? '<span class="pill p-blue">Promised for ' + esc(dmy(s.prom)) + '</span>' : '<span class="pill p-orange">' + (s.broke ? 'Promise missed · follow up again' : 'Follow-up pending') + '</span>';
  let fl;
  if (!fu || !fu.n) fl = 'No follow-up yet on this step.';
  else fl = '<b>' + fu.n + ' follow-up' + (fu.n === 1 ? '' : 's') + '</b> · last: ' + esc(fpCh[l.channel] || l.channel || '') + (l.by ? ' by ' + esc(l.by) : '') + (l.at ? ' · ' + esc(fmt(new Date(l.at))) : '')
    + (fu.revised ? ' · promised <b>' + esc(dmy(fu.revised)) + '</b>' : '') + (l.remarks ? '<br>' + esc(l.remarks) : '') + (s.early ? '<br><span style="color:var(--orange)">Made before the step became late.</span>' : '');
  return '<div class="card row fp-card" data-fp="' + FP.items.indexOf(it) + '"><div class="t1"><span class="no">' + esc(it.no) + '</span>' + state + '<span class="tm">' + esc(late(it.over, it.flow)) + ' late</span></div>'
    + '<div class="party">' + esc(it.party) + '</div><div class="meta">' + esc(it.sub) + '</div>'
    + '<div class="now"><span class="pill p-red">Delayed: ' + esc(it.step) + '</span><span style="color:var(--muted)">' + esc(it.who) + (it.plan ? ' · plan ' + esc(fmt(it.plan)) : '') + '</span></div>'
    + '<div class="fp-fu">' + fl + '</div>'
    + '<div class="fp-act"><button type="button" class="mini on" data-fp-do="row">Full pipeline</button><button type="button" class="mini on" data-fp-do="mark">' + (s.k === 'pending' ? 'Mark follow-up done' : 'Add another follow-up note') + '</button><button type="button" class="mini" data-fp-do="open">Follow-up…</button>' + (fu && fu.n ? '<button type="button" class="mini" data-fp-do="hist">History · ' + fu.n + '</button>' : '') + '</div></div>';
}


/* ── HISTORY: every follow-up, proper ── */
const FP_CH_CLS = { CALL: 'p-blue', WHATSAPP: 'p-green', NOTIFY: 'p-orange', NOTE: 'p-gray', EA: 'p-red' };
const fpDay = d => d && !isNaN(d) ? p2(d.getDate()) + '-' + p2(d.getMonth() + 1) + '-' + d.getFullYear() : '';
const fpStepLabel = (flow, code) => { const F = FLOWS[flow], s = F && F.steps.find(x => x.code === code); return s ? s.label : code; };
/* one follow-up as an entry (o.flow / o.step / o.rec say what to name on it) */
function fpEntry(x, o) {
  o = o || {};
  const at = x.at ? new Date(x.at) : null;
  const head = [];
  if (o.flow) head.push('<b>' + esc(FLOWS[x.flow] ? FLOWS[x.flow].label : x.flow) + '</b>');
  if (o.rec) head.push('<b>' + esc(o.rec) + '</b>');
  if (o.step) head.push(esc(fpStepLabel(x.flow, x.step)));
  return '<div class="fp-ent"><div class="h"><span class="pill ' + (FP_CH_CLS[x.channel] || 'p-gray') + '">' + esc(fpCh[x.channel] || x.channel || '') + '</span>'
    + '<span>' + esc(at ? fmt(at) : '') + '</span>' + (x.by ? '<span>by <b>' + esc(x.by) + '</b></span>' : '') + (x.to ? '<span>to <b>' + esc(x.to) + '</b>' + (x.toEmp ? ' (' + esc(x.toEmp) + ')' : '') + '</span>' : '') + '</div>'
    + (head.length ? '<div class="fp-fu" style="margin-top:4px">' + head.join(' · ') + '</div>' : '')
    + (x.revised ? '<div class="fp-fu" style="margin-top:4px">Promised date: <b>' + esc(dmy(x.revised)) + '</b></div>' : '')
    + (x.remarks ? '<div class="rm">' + esc(x.remarks) + '</div>' : '') + '</div>';
}
/* entries grouped by day, newest first */
function fpEntries(list, o) {
  if (!list.length) return '<div class="empty" style="padding:14px">No follow-up.</div>';
  let day = '', out = '';
  list.forEach(x => { const d = fpDay(x.at ? new Date(x.at) : null); if (d !== day) { day = d; out += '<div class="fp-day">' + esc(d) + '</div>'; } out += fpEntry(x, o); });
  return out;
}
const fpFuErr = e => e && e.missing ? 'Not set up on the server yet. Admin: run sql/FMS_TRACKING_FOLLOWUP_LOG_MIGRATION.sql in the Supabase SQL Editor.' : (e && e.message) || 'Could not read';
const fpXBtn = '<button class="icon-btn" data-x aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg></button>';

/* the history of ONE delayed step (and, with the switch, of the whole record: every step) */
async function fpHist(it) {
  const F = FLOWS[it.flow]; let all = null, mode = 'step';
  const sh = openSheet('<div class="sh-h"><h3>Follow-up history</h3>' + fpXBtn + '</div>'
    + '<div class="card kv"><div class="r"><span>' + esc(F.label) + '</span><span>' + esc(it.no) + '</span></div><div class="r"><span>Party</span><span>' + esc(it.party) + '</span></div><div class="r"><span>Delayed step</span><span>' + esc(it.step) + '</span></div><div class="r"><span>Stuck with</span><span>' + esc(it.who) + '</span></div></div>'
    + '<div class="chips" style="margin:8px 0"><button type="button" class="chip on" data-m="step">This step</button><button type="button" class="chip" data-m="rec">Whole record (all steps)</button></div>'
    + '<div class="card" id="fpHBody"><div class="empty" style="padding:14px">Loading…</div></div>'
    + '<div class="fu-btns" style="grid-template-columns:1fr 1fr"><button class="btn blue" id="fpHAdd">Add follow-up…</button><button class="btn gray" data-x>Close</button></div>');
  const body = sh.querySelector('#fpHBody');
  const paint = () => {
    if (!all) return;
    const list = mode === 'step' ? all.filter(x => x.step === it.code) : all;
    body.innerHTML = '<div class="fp-hsum">' + list.length + ' follow-up' + (list.length === 1 ? '' : 's') + (mode === 'step' ? ' on this step' : ' on this record') + '</div>' + fpEntries(list, { step: mode === 'rec' });
  };
  sh.querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', () => {
    mode = b.getAttribute('data-m'); sh.querySelectorAll('[data-m]').forEach(c => c.classList.toggle('on', c === b)); paint();
  }));
  sh.querySelector('#fpHAdd').addEventListener('click', () => fpOpenFu(it));
  try {
    const d = await rpc('fmt_followup_list', { p_flow: it.flow, p_keys: [it.key] });
    all = (d.list || []).map(x => Object.assign({ flow: it.flow }, x)); paint();
  } catch (e) { body.innerHTML = '<div class="empty" style="padding:14px">' + esc(fpFuErr(e)) + '</div>'; }
}

/* the log of EVERY follow-up of every FMS in a period (read only when this button is pressed) */
const FPL = { list: [], total: 0, cut: false, flow: '', ch: '', q: '', from: '', to: '' };
async function fpLog() {
  FPL.from = FPL.from || FP.from || addDays(today(), -6); FPL.to = FPL.to || FP.to || today();
  const sh = openSheet('<div class="sh-h"><h3>All follow-up history</h3>' + fpXBtn + '</div>'
    + '<div class="card filters" style="margin-bottom:8px"><div class="fl"><label for="flF">From</label><input type="date" class="inp" id="flF" value="' + esc(FPL.from) + '"></div>'
    + '<div class="fl"><label for="flT">To</label><input type="date" class="inp" id="flT" value="' + esc(FPL.to) + '"></div>'
    + '<div class="fl"><label for="flFlow">FMS</label><select class="inp" id="flFlow"><option value="">All FMS</option>' + FLOW_KEYS.map(f => '<option value="' + esc(f) + '">' + esc(FLOWS[f].label) + '</option>').join('') + '</select></div>'
    + '<div class="fl"><label for="flCh">Type</label><select class="inp" id="flCh"><option value="">All types</option>' + Object.keys(fpCh).map(k => '<option value="' + k + '">' + esc(fpCh[k]) + '</option>').join('') + '</select></div>'
    + '<div class="fl" style="grid-column:1/-1"><label for="flQ">Search</label><input class="inp" id="flQ" placeholder="Number, party, person, remarks…" autocomplete="off"></div></div>'
    + '<div class="fu-btns" style="grid-template-columns:1fr 1fr"><button class="btn blue" id="flGo">Show history</button><button class="btn gray" id="flCsv" disabled>Download CSV</button></div>'
    + '<div id="flOut" style="margin-top:8px"><div class="empty" style="padding:14px">Choose the period and press Show history.</div></div>');
  const $$ = id => sh.querySelector('#' + id);
  $$('flFlow').value = FPL.flow; $$('flCh').value = FPL.ch; $$('flQ').value = FPL.q;
  const recOf = x => { const m = FP.items.find(i => i.flow === x.flow && i.key === x.key); return m ? m.no + (m.party ? ' · ' + m.party : '') : String(x.key || ''); };
  let shown = [];
  const paint = () => {
    FPL.flow = $$('flFlow').value; FPL.ch = $$('flCh').value; FPL.q = $$('flQ').value.trim();
    shown = FPL.list.filter(x => (!FPL.flow || x.flow === FPL.flow) && (!FPL.ch || x.channel === FPL.ch)
      && (!FPL.q || fpLike(FPL.q, [x.key, recOf(x), x.by, x.to, x.toEmp, x.remarks, fpStepLabel(x.flow, x.step), FLOWS[x.flow] ? FLOWS[x.flow].label : x.flow])));
    const by = {}; shown.forEach(x => { by[x.channel] = (by[x.channel] || 0) + 1; });
    $$('flOut').innerHTML = '<div class="fp-hsum">' + shown.length + ' follow-up' + (shown.length === 1 ? '' : 's') + ' · ' + Object.keys(by).map(k => esc(fpCh[k] || k) + ' ' + by[k]).join(' · ') + '</div>'
      + (FPL.cut ? '<div class="note">Only the newest ' + FPL.list.length + ' of ' + FPL.total + ' are shown. Choose a shorter period to see the rest.</div>' : '')
      + '<div class="card">' + fpEntries(shown.slice(0, 400), { flow: true, rec: true, step: true }) + '</div>'
      + (shown.length > 400 ? '<div class="note">First 400 shown: narrow it with the filters (the CSV has all ' + shown.length + ').</div>' : '');
    $$('flCsv').disabled = !shown.length;
  };
  $$('flGo').addEventListener('click', async () => {
    const a = $$('flF').value, b = $$('flT').value;
    if (!a || !b || a > b) return toast('Choose a valid period (From not after To)', true);
    if ((new Date(b) - new Date(a)) / 86400000 > 92) return toast('Choose at most 92 days', true);
    FPL.from = a; FPL.to = b; $$('flGo').disabled = true; $$('flOut').innerHTML = '<div class="empty" style="padding:14px">Reading…</div>';
    try {
      const d = await rpc('fmt_followup_log', { p_from: a, p_to: b, p_flow: null, p_limit: 1500 });
      FPL.list = d.list || []; FPL.total = d.total || FPL.list.length; FPL.cut = !!d.cut; paint();
    } catch (e) { $$('flOut').innerHTML = '<div class="empty" style="padding:14px">' + esc(fpFuErr(e)) + '</div>'; }
    finally { $$('flGo').disabled = false; }
  });
  ['flFlow', 'flCh'].forEach(id => $$(id).addEventListener('change', () => FPL.list.length && paint()));
  $$('flQ').addEventListener('input', () => FPL.list.length && paint());
  $$('flCsv').addEventListener('click', () => {
    if (!shown.length) return;
    const cell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@]/.test(s) && isNaN(Number(s))) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const head = ['Date & time', 'FMS', 'Record', 'Step', 'Type', 'Made by', 'To', 'To Emp Code', 'Promised date', 'Remarks'];
    const rows = shown.map(x => [x.at ? fpFull(new Date(x.at)) : '', FLOWS[x.flow] ? FLOWS[x.flow].label : x.flow, recOf(x), fpStepLabel(x.flow, x.step), fpCh[x.channel] || x.channel || '', x.by || '', x.to || '', x.toEmp || '', x.revised ? dmy(x.revised) : '', x.remarks || ''].map(cell).join(','));
    const blob = new Blob(['﻿' + [head.map(cell).join(',')].concat(rows).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'FMS_Follow-up_history_' + FPL.from + '_to_' + FPL.to + '.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('CSV downloaded');
  });
  $$('flGo').click();
}

/* ── actions ── */
function fpOpenFu(it) { fuOpen(evalRow(it.flow, it.r, new Date()), it.code, it.flow, true); }
/* the card = the SAME full pipeline sheet as in the FMS (steps, planned / actual, documents, follow-up buttons) */
function fpOpenRow(it) { showRow(evalRow(it.flow, it.r, new Date()), it.flow); }
function fpMark(it) {
  const F = FLOWS[it.flow];
  const sh = openSheet('<div class="sh-h"><h3>Mark follow-up done</h3><button class="icon-btn" data-x aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg></button></div>'
    + '<div class="card kv"><div class="r"><span>' + esc(F.label) + '</span><span>' + esc(it.no) + '</span></div><div class="r"><span>Step</span><span>' + esc(it.step) + '</span></div><div class="r"><span>Stuck with</span><span>' + esc(it.who) + '</span></div></div>'
    + '<div class="sec">What was said / agreed (compulsory)</div><textarea class="inp" id="fpRem" rows="3" maxlength="500" placeholder="e.g. spoke to the person, will do by evening"></textarea>'
    + '<div class="sec">New promised date (optional)</div><input class="inp" type="date" id="fpDate" aria-label="Promised date">'
    + '<div class="fu-btns" style="grid-template-columns:1fr"><button class="btn blue" id="fpSave">Save as follow-up done</button></div>');
  setTimeout(() => { const i = sh.querySelector('#fpRem'); if (i) i.focus(); }, 300);
  sh.querySelector('#fpSave').addEventListener('click', async ev => {
    const rem = sh.querySelector('#fpRem').value.trim(), date = sh.querySelector('#fpDate').value || null;
    if (!rem) return toast('Write what was said / agreed first', true);
    ev.target.disabled = true;
    try {
      await rpc('fmt_followup_save', { p_flow: it.flow, p_key: it.key, p_step: it.code, p_channel: 'NOTE', p_to_name: it.who === FP_NONE ? null : it.who, p_to_emp: null, p_to_mobile: null, p_remarks: rem, p_revised: date });
      await fuLoad(it.flow); closeSheet(); fpRender(); toast('Follow-up saved');
    } catch (e) { ev.target.disabled = false; toast(e.missing ? 'Not set up on the server yet: run sql/FMS_TRACKING_GATE_FLOWS_MIGRATION.sql' : e.message, true); }
  });
}
// the popup of fms-followup.js calls this after a Call / WhatsApp / Notify / EA task / Note: the cards behind it are drawn again from the follow-ups it just reloaded
window.fpAfter = async function () { if (S.fp) fpRender(); };

/* ── CSV of the cards on screen ── */
function fpCsv() {
  const list = FP.shown || []; if (!list.length) return;
  const cell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@]/.test(s) && isNaN(Number(s))) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const head = ['FMS', 'Number', 'Party', 'Details', 'Delayed step', 'Stuck with', 'Planned', 'Late by', 'Follow-up', 'Follow-ups made', 'Last follow-up', 'Last by', 'Last at', 'Promised date', 'Remarks'];
  const rows = list.map(x => { const it = x.it, fu = x.s.fu, l = (fu && fu.last) || {};
    return [it.flowLabel, it.no, it.party, it.sub, it.step, it.who, fpFull(it.plan), late(it.over, it.flow), x.s.k === 'done' ? 'COMPLETED' : x.s.k === 'promised' ? 'PROMISED (' + dmy(x.s.prom) + ')' : (x.s.broke ? 'PENDING (promise missed)' : 'PENDING'),
      fu ? fu.n : 0, fpCh[l.channel] || l.channel || '', l.by || '', l.at ? fpFull(new Date(l.at)) : '', fu && fu.revised ? dmy(fu.revised) : '', l.remarks || ''].map(cell).join(','); });
  const blob = new Blob(['﻿' + [head.map(cell).join(',')].concat(rows).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'FMS_Follow-ups_' + FP.from + '_to_' + FP.to + '.csv';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('CSV downloaded');
}
