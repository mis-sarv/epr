/* ════════════════════════════════════════════════════════════════════════════════════════════════
   FMS TRACKING: SHUTDOWN FMS   (loaded after fms-flows-gate.js, before the page's own script)
   ────────────────────────────────────────────────────────────────────────────────────────────────
   A plant shutdown is a work list of physical checks, so its steps are completed BY HAND (the other FMS read ERP records):
   Start Shutdown (Shutdown date, Unit, Shift, Reason) -> 7 checks by DHARMA -> the worker report by SHYAM SUNDAR to the MD.
     - Start Shutdown = the button right FMT_SD_START of Users › Manage access (everybody until the Admin switches it OFF), server-checked.
     - A step is marked Done by its To do person (login name or Emp Code), the person who started the shutdown, or the Admin; Undo needs a reason.
     - The To do person of ANY step can be changed for ONE shutdown (chosen from the logins); the new person then marks it.
     - Cancel (starter / Admin, reason). Everything is in the append-only log shown on the row.
   Server: sql/FMS_TRACKING_SHUTDOWN_MIGRATION.sql (fmt_shutdown, fmt_shutdown_start / _done / _undo / _doer / _cancel, fmt_users_list).
   The page's helpers (S, FLOWS, rpc, esc, fmt, tim, dmy, toast, openSheet, closeSheet, showRow, load, paint, fuKey) are used only when a function RUNS.
   Steps are NOT skipped when a later one is done (flag noSkip): a check that was not marked stays open.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */
(function (G) {
  'use strict';
  const UNIT = { 'UNIT-1': 'Unit 1', 'UNIT-2': 'Unit 2', BOTH: 'Both units' }, SHIFT = { DAY: 'Day shift', NIGHT: 'Night shift', FULL: 'Full day' };
  const SD_ERR = { NOT_ALLOWED: 'You are not allowed to do this. Only the To do person of the step, the person who started the shutdown or the Admin can; starting a shutdown is a right of Users › Manage access.',
    ALREADY_STARTED: 'A shutdown for this date, unit and shift is already running.', ALREADY_DONE: 'This step is already done (or has been just now). Refresh.', CANCELLED: 'This shutdown is cancelled.',
    REASON_REQUIRED: 'Write the reason (a few words at least).', NOT_DONE: 'This step is not marked done.', BAD_DATE: 'Choose a date from 30 days back to 120 days ahead.', BAD_DATA: 'Something in the form is not valid.', NOT_FOUND: 'The shutdown was not found. Refresh.' };
  const STEP = (code, label, doer) => ({ code, label, doer, read: r => {
    const s = (r.steps || {})[code], d = (r.doers || {})[code] || {};
    const chg = d.changed ? ['To do changed for this shutdown: ' + d.name + (d.by ? ' (by ' + d.by + ')' : '') + (d.why ? ' · ' + d.why : '')] : [];
    if (s) return { st: 'done', at: tim(s.at), by: s.by, lines: (s.remarks ? ['Remarks: ' + s.remarks] : []).concat(chg) };
    return { st: 'wait', who: d.name || doer, lines: chg };
  } });
  const flow = {
    label: 'Shutdown', color: '#ff6b35', noun: 'shutdowns', one: 'shutdown', head: 'Shutdown', noSkip: true,
    about: 'Lights off → leakage checks → work checks → UPS → gas → worker report',
    chips: { all: 'All', list: [['UNIT-1', 'Unit 1'], ['UNIT-2', 'Unit 2'], ['BOTH', 'Both units']], of: r => r.unit },
    info: r => [['Shutdown date', dmy(r.date)], ['Unit', UNIT[r.unit] || r.unit], ['Shift', SHIFT[r.shift] || r.shift], ['Reason', r.reason || '-'],
      ['Started by', (r.startedBy || '-') + ' · ' + fmt(tim(r.startedAt))]].concat(r.cancelled ? [['Cancelled', (r.cancelBy || '-') + ' · ' + fmt(tim(r.cancelAt)) + ' · ' + (r.cancelReason || '')]] : []),
    steps: [
      { code: 'START', label: 'Shutdown started', doer: 'Whoever started it', read: r => ({ st: 'done', at: tim(r.startAt), by: r.startedBy,
          lines: ['Shutdown ' + dmy(r.date) + ' · ' + (UNIT[r.unit] || r.unit) + ' · ' + (SHIFT[r.shift] || r.shift), 'Reason: ' + (r.reason || '-')] }) },
      STEP('LIGHTS', 'All machine lights off', 'DHARMA'), STEP('WATER', 'Any water leakage check', 'DHARMA'), STEP('AIR', 'Any air leakage check', 'DHARMA'),
      STEP('MAINT', 'Shutdown maintenance work check', 'DHARMA'), STEP('ELEC', 'Shutdown electrical work check', 'DHARMA'),
      STEP('UPS', 'UPS must be on', 'DHARMA'), STEP('GAS', 'Gas line must be off', 'DHARMA'),
      STEP('REPORT', 'All present workers report submitted to MD Sir', 'SHYAM SUNDAR')
    ],
    title: r => 'Shutdown ' + dmy(r.date),
    sub: r => [UNIT[r.unit], SHIFT[r.shift], 'by ' + (r.startedBy || '-')].filter(Boolean).join(' · '),
    party: r => r.reason || '-',
    hay: r => [r.date, r.unit, r.shift, r.reason, r.startedBy].concat(Object.keys(r.doers || {}).map(k => (r.doers[k] || {}).name)),
    /* the Start Shutdown button above the list (the page puts actions() into #flowAct) */
    actions: () => { const me = (typeof S !== 'undefined' && (S.sdMe || S.me)) || {};
      return me.canStart === false ? '<span style="font-size:12px;color:var(--muted)">You do not have the right to start a shutdown (Admin: Users › Manage access › FMS Tracking buttons).</span>'
        : '<button type="button" class="btn blue" data-fa="start">Start Shutdown</button>'; },
    onAction: act => { if (act === 'start') sdStartForm(); },
    /* buttons inside the row sheet: per step (Mark done / Undo / Change To do), per row (Cancel) */
    stepActions: (e, s) => {
      if (s.code === 'START' || s.st === 'na' || e.r.cancelled) return '';
      const can = sdCan(e.r, s.code), done = s.st === 'done';
      return '<div class="ln">' + (done ? (can ? '<button type="button" class="mini-btn" data-sd="undo:' + s.code + '">Undo</button> ' : '')
        : (can ? '<button type="button" class="mini-btn" data-sd="done:' + s.code + '" style="background:var(--green);color:#fff">Mark Done</button> ' : '<span class="pill p-gray">Only ' + esc(s.who || s.doer || 'the To do person') + ', the starter or the Admin can mark this</span> ')
          + '<button type="button" class="mini-btn" data-sd="doer:' + s.code + '">Change To do</button> ') + '</div>';
    },
    rowActions: e => (e.r.cancelled || !sdCanRow(e.r)) ? '' : '<div class="sec">Shutdown</div><div class="card kv"><div class="r"><button type="button" class="mini-btn" data-sd="cancel" style="color:var(--red)">Cancel this shutdown</button></div></div>'
      + sdLog(e.r),
    onSheetAction: (e, token) => sdAct(e, token)
  };
  G.flows = G.flows || {}; G.tat = G.tat || {};
  G.flows.shutdown = flow;
  G.tat.shutdown = { LIGHTS: 2, WATER: 1, AIR: 1, MAINT: 2, ELEC: 2, UPS: 1, GAS: 1, REPORT: 2 };
  G.sdErr = SD_ERR; G.sdUnit = UNIT; G.sdShift = SHIFT;
})(window.FMS_GATE = window.FMS_GATE || {});

/* ── who may act (the server checks again) ── */
const sdMe = () => (typeof S !== 'undefined' && (S.sdMe || S.me)) || {};
function sdCanRow(r) { const me = sdMe(); return !!(me.admin || (r.startedByUid && String(r.startedByUid) === String(me.uid))); }
function sdCan(r, code) {
  if (sdCanRow(r)) return true;
  const me = sdMe(), d = (r.doers || {})[code] || {};
  return !!(d.name && String(d.name).trim().toUpperCase() === String(me.name || '').trim().toUpperCase()) || !!(d.emp && me.emp && String(d.emp).toUpperCase() === String(me.emp).toUpperCase());
}
function sdLog(r) {
  const L = (r.log || []).slice(0, 12); if (!L.length) return '';
  const T = { START: 'Started', DONE: 'Done', UNDO: 'Undone', DOER: 'To do changed', CANCEL: 'Cancelled' }, lab = {};
  FLOWS.shutdown.steps.forEach(s => { lab[s.code] = s.label; });
  return '<div class="sec">History</div><div class="card"><ul class="sub-list" style="padding:8px 12px">' + L.map(x => {
    const d = x.detail || {};
    const extra = x.ev === 'DOER' ? ' · ' + (d.from || '-') + ' → ' + (d.to || '-') + (d.why ? ' · ' + d.why : '') : x.ev === 'UNDO' ? ' · ' + (d.reason || '') : x.ev === 'DONE' && d.remarks ? ' · ' + d.remarks : x.ev === 'CANCEL' ? ' · ' + (d.reason || '') : '';
    return '<li><b>' + esc(fmt(tim(x.at))) + '</b> · ' + esc(T[x.ev] || x.ev) + (x.step ? ' · ' + esc(lab[x.step] || x.step) : '') + ' · ' + esc(x.by || '') + esc(extra) + '</li>';
  }).join('') + '</ul></div>';
}
const sdErr = e => FMS_GATE.sdErr[e.code] || (e.missing ? 'Not set up on the server yet: run sql/FMS_TRACKING_SHUTDOWN_MIGRATION.sql' : e.message);
const sdX = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>';
/* one small form in the sheet: title, body html, a confirm button; Back returns to the row (or closes when there is none) */
function sdForm(e, title, body, okText, onOk) {
  const sh = openSheet('<div class="sh-h"><button class="icon-btn" data-back aria-label="Back"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button><h3>' + esc(title) + '</h3><button class="icon-btn" data-x aria-label="Close">' + sdX + '</button></div>'
    + body + '<div id="sdErr" class="note" style="display:none"></div><div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:14px"><button class="btn gray" data-back>Cancel</button><button class="btn blue" id="sdOk">' + esc(okText) + '</button></div>');
  sh.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => e ? showRow(e) : closeSheet()));
  const ok = sh.querySelector('#sdOk');
  ok.addEventListener('click', async () => {
    ok.disabled = true; const err = sh.querySelector('#sdErr'); err.style.display = 'none';
    try { await onOk(sh); }
    catch (x) { err.textContent = (x && x.userMsg) || sdErr(x); err.style.display = ''; ok.disabled = false; }
  });
  return sh;
}
// after a change: read the list again and come back to the same row
async function sdAfter(e, msg) {
  S.sig = ''; await load(true); toast(msg);
  const fresh = e && S.ev.find(x => fuKey(x.r) === fuKey(e.r));
  if (fresh) showRow(fresh); else closeSheet();
}
function sdStartForm() {
  const me = sdMe(); if (me.canStart === false) return toast('You do not have the right to start a shutdown', true);
  const t = today();
  sdForm(null, 'Start Shutdown',
    '<div class="sec">Shutdown date</div><input class="inp" type="date" id="sdDate" value="' + t + '" aria-label="Shutdown date">'
    + '<div class="sec">Unit</div><select class="inp" id="sdUnit" aria-label="Unit"><option value="BOTH">Both units</option><option value="UNIT-1">Unit 1</option><option value="UNIT-2">Unit 2</option></select>'
    + '<div class="sec">Shift</div><select class="inp" id="sdShift" aria-label="Shift"><option value="FULL">Full day</option><option value="DAY">Day shift</option><option value="NIGHT">Night shift</option></select>'
    + '<div class="sec">Remarks / reason</div><textarea class="inp" id="sdReason" rows="3" maxlength="400" placeholder="e.g. Diwali holidays, Sunday maintenance shutdown"></textarea>'
    + '<div style="font-size:12px;color:var(--muted);margin:8px 4px">The 8 checks start for the people named in Settings (Dharma, Shyam Sundar). You can change who does a step for this shutdown after it starts.</div>',
    'Start Shutdown', async sh => {
      const reason = sh.querySelector('#sdReason').value.trim();
      if (reason.length < 3) { const x = new Error(); x.code = 'REASON_REQUIRED'; throw x; }
      const d = await rpc('fmt_shutdown_start', { p_date: sh.querySelector('#sdDate').value, p_unit: sh.querySelector('#sdUnit').value, p_shift: sh.querySelector('#sdShift').value, p_reason: reason });
      S.sig = ''; await load(true); toast('Shutdown started'); closeSheet();
    });
}
function sdAct(e, token) {
  const [kind, code] = token.split(':'), F = FLOWS.shutdown, r = e.r, lab = c => ((F.steps.find(s => s.code === c) || {}).label || c);
  if (kind === 'done') return sdForm(e, 'Mark Done', '<div class="card kv"><div class="r"><span>Step</span><span>' + esc(lab(code)) + '</span></div><div class="r"><span>Shutdown</span><span>' + esc(F.title(r)) + '</span></div></div>'
    + '<div class="sec">Remarks (optional)</div><textarea class="inp" id="sdRem" rows="2" maxlength="400" placeholder="e.g. checked, all OK"></textarea>', 'Mark Done',
    async sh => { await rpc('fmt_shutdown_done', { p_id: r.id, p_step: code, p_remarks: sh.querySelector('#sdRem').value.trim() || null }); await sdAfter(e, lab(code) + ' marked done'); });
  if (kind === 'undo') return sdForm(e, 'Undo', '<div class="card kv"><div class="r"><span>Step</span><span>' + esc(lab(code)) + '</span></div></div><div class="sec">Why is it undone? (compulsory)</div><textarea class="inp" id="sdRem" rows="2" maxlength="400"></textarea>', 'Undo this step',
    async sh => { const why = sh.querySelector('#sdRem').value.trim(); if (why.length < 5) { const x = new Error(); x.code = 'REASON_REQUIRED'; throw x; } await rpc('fmt_shutdown_undo', { p_id: r.id, p_step: code, p_reason: why }); await sdAfter(e, 'Step undone'); });
  if (kind === 'cancel') return sdForm(e, 'Cancel this shutdown', '<div class="sec">Why? (compulsory)</div><textarea class="inp" id="sdRem" rows="2" maxlength="400"></textarea>', 'Cancel the shutdown',
    async sh => { const why = sh.querySelector('#sdRem').value.trim(); if (why.length < 5) { const x = new Error(); x.code = 'REASON_REQUIRED'; throw x; } await rpc('fmt_shutdown_cancel', { p_id: r.id, p_reason: why }); await sdAfter(e, 'Shutdown cancelled'); });
  if (kind === 'doer') {
    const cur = ((r.doers || {})[code] || {}).name || '-';
    rpc('fmt_users_list', {}).then(d => {
      const list = d.list || [];
      sdForm(e, 'Change To do', '<div class="card kv"><div class="r"><span>Step</span><span>' + esc(lab(code)) + '</span></div><div class="r"><span>Now</span><span>' + esc(cur) + '</span></div></div>'
        + '<div class="sec">New To do person (for this shutdown only)</div><select class="inp" id="sdWho" aria-label="New To do person"><option value="">— choose —</option>' + list.map((u, i) => '<option value="' + i + '">' + esc(u.name + (u.emp ? ' (' + u.emp + ')' : '')) + '</option>').join('') + '</select>'
        + '<div class="sec">Reason (optional)</div><input class="inp" id="sdRem" maxlength="200" placeholder="e.g. on leave">', 'Change To do',
        async sh => { const i = sh.querySelector('#sdWho').value; if (i === '') { const x = new Error('Choose the person first.'); x.userMsg = 'Choose the person first.'; throw x; }
          const u = list[Number(i)]; await rpc('fmt_shutdown_doer', { p_id: r.id, p_step: code, p_name: u.name, p_emp: u.emp || null, p_reason: sh.querySelector('#sdRem').value.trim() || null }); await sdAfter(e, 'To do changed to ' + u.name); });
    }).catch(x => toast(sdErr(x), true));
  }
}
