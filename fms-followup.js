/* ════════════════════════════════════════════════════════════════════════════════════════════════
   FMS TRACKING: FOLLOW-UP on any step of any FMS        (fms-tracking.html loads this BEFORE its own script)
   ────────────────────────────────────────────────────────────────────────────────────────────────
   Call / WhatsApp / Notify / Note to the person a step is stuck on, each logged (who, when, channel, remark, promised date).
   Server: sql/FMS_TRACKING_GATE_FLOWS_MIGRATION.sql (fmt_followups table, fmt_followup_save / fmt_notify_send /
   fmt_followup_list / fmt_contact_list). Spec: docs/superpowers/specs/2026-12-10-fms-tracking-gate-flows-design.md.
     - Whom: the record's own name first (step.who: chosen approver, assigned unloader ...), else the step's "To do" name from
       Settings (step.doer). Several names (A, B) are offered one by one. The mobile comes from the Employee Master through
       fmt_contact_list; it can always be typed. Notify needs the person's Emp Code (a login with the app).
     - Call = tel: link, WhatsApp = wa.me link with the message; both are logged when pressed. Notify = push (2 min cooldown).
     - A promised date moves that step's planned time (evalRow reads S.fu), and shows on the row.
   The page's own helpers (S, FLOWS, rpc, esc, fmt, tim, dmy, toast, openSheet, closeSheet, showRow, paint, evalRow) are used
   only when a function RUNS, never while this file loads.
   ═════════════════════════════════════════════════════════════════════════════ */
const FU = { cands: [], sel: 0, e: null, code: '', busy: false, flow: '', ext: false };
/* FU.flow / FU.ext (2026-12-29): the popup can be opened for a flow that is NOT the open screen's (the Follow-ups screen, fms-followups.js): fuFlow() is its flow, the Back button
   closes the popup there (fuBack) and a finished action asks the screen to draw its cards again (window.fpAfter) instead of repainting a flow. */
const fuFlow = () => FU.flow || S.flow;
const fuBack = () => FU.ext ? closeSheet() : showRow(FU.e);

/* ── EMPLOYEE MASTER SEARCH (2026-12-11, sql/FMS_TRACKING_WHO_CONTACT_MIGRATION.sql, fmt_employee_search) ──
   Used by the Follow-up popup (mobile box blank) and by Settings › To do: type a person name, every word anywhere in the name /
   Emp Code, tap a result. onPick gets {emp, name, mobile, dept, desig, active}. */
function fuEmpPicker(input, box, onPick) {
  let t = null, seq = 0, list = [];
  const draw = html => { box.innerHTML = html; };
  input.addEventListener('input', () => {
    clearTimeout(t); const q = input.value.trim();
    if (q.length < 2) { draw(''); return; }
    t = setTimeout(async () => {
      const my = ++seq;
      try {
        const d = await rpc('fmt_employee_search', { p_q: q }); if (my !== seq) return; list = d.list || [];
        draw(list.length ? list.map((x, i) => '<button type="button" class="emp-res" data-i="' + i + '"><b>' + esc(x.name) + '</b>' + (x.active === false ? ' <span class="pill">Inactive</span>' : '')
            + '<small>' + esc([x.emp, x.dept, x.desig].filter(Boolean).join(' · ')) + ' · ' + (x.mobile ? esc(x.mobile) : '<span style="color:var(--orange)">no contact number</span>') + '</small></button>').join('')
          : '<div class="empty" style="padding:10px">No employee found in the Employee Master</div>');
      } catch (e) { if (my === seq) draw('<div class="empty" style="padding:10px">' + esc(e.missing ? 'Not set up on the server yet: run sql/FMS_TRACKING_WHO_CONTACT_MIGRATION.sql' : e.message) + '</div>'); }
    }, 300);
  });
  box.addEventListener('click', ev => { const b = ev.target.closest('[data-i]'); if (!b) return; const x = list[Number(b.getAttribute('data-i'))]; if (!x) return; draw(''); onPick(x); });
}

/* ── MESSAGE TEMPLATES per FMS step (2026-12-12; Settings of each FMS, "Follow-up message", opts.<flow>.msg.<STEP> via fmt_settings_save) ──
   The Message box of the Follow-up popup (WhatsApp and Notify send it) starts from the template the Admin wrote for THAT step of THAT FMS,
   with {words} replaced by the record's own data: the standard ones below and every data column of the record (the lines of its row sheet,
   F.info: Vehicle, Party, PO ... written as {vehicle}, {party}, {po}). A word that is not known stays as it is (so a typing mistake is seen).
   No template for the step = the built-in message, as before. */
const fuSlug = x => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
const FU_STD = [['flow', 'Name of this FMS'], ['doc', 'Number of the record (the bold title)'], ['details', 'The line under the title'], ['party', 'Party / machine'], ['step', 'Name of this step'],
  ['step_no', 'Position of this step'], ['planned', 'Planned time of this step'], ['delay', 'How late it is now (empty when not late)'], ['since', 'Since when it waits (previous step done)'],
  ['prev_step', 'Previous step'], ['todo', 'Who this step is stuck on'], ['person', 'The person chosen in the popup'], ['my_name', 'Your name'], ['today', 'Today'],
  ['followups', 'Follow-ups already made on this step'], ['promised', 'Latest promised date'],
  ['greeting', 'Good Morning / Good Afternoon / Good Evening, by the time now'], ['salutation', 'The greeting + the person\'s name, e.g. Good Morning, Ramesh']];
/* DEFAULT MESSAGE (2026-12-14): a step with no template of its own starts with this grid (a "| label | value |" table that reads the same in
   WhatsApp and in a push), a time-based salutation to the person it is sent to and the sender's name. A row whose value is empty is left out
   (fuFill), so a step with no delay or no party shows no blank row. The Admin edits it per step in Settings › Follow-up message (that box
   starts with this text; a box left at this text is not saved, so a later change of the default reaches every step that was not customised). */
const FU_DEFAULT_TPL = '{salutation}\n\nFollow-up · {flow}\n\n| Record | {doc} |\n| Party | {party} |\n| Step | {step} |\n| Planned | {planned} |\n| Delay | {delay} |\n| Waiting since | {since} |\n| Follow-ups done | {followups} |\n\nPlease complete this step at the earliest.\nThank you,\n{my_name} · Sarv India';
// Good Morning (before 12), Good Afternoon (12-4 pm), Good Evening (from 5 pm)
function fuGreeting(d) { const h = (d || new Date()).getHours(); return h < 12 ? 'Good Morning' : h < 17 ? 'Good Afternoon' : 'Good Evening'; }
// the data columns of a record: [token, label, value] from the lines of its row sheet (F.info)
function fuColumns(flow, r) {
  const F = FLOWS[flow], out = [], seen = {};
  FU_STD.forEach(x => { seen[x[0]] = 1; });
  let info = []; try { info = F.info(r || {}) || []; } catch (x) { info = []; }
  info.forEach(p => { const k = fuSlug(p[0]); if (k && !seen[k]) { seen[k] = 1; out.push([k, p[0], p[1] == null ? '' : String(p[1])]); } });
  return out;
}
function fuTokens(flow, e, s, person) {
  const F = FLOWS[flow], r = e.r, t = {}, idx = e.steps.findIndex(x => x.code === s.code);
  let prev = null; for (let i = idx - 1; i >= 0; i--) { if (e.steps[i].at) { prev = e.steps[i]; break; } }
  const since = prev ? prev.at : e.startAt, nx = e.steps.slice(idx + 1).find(x => x.st !== 'na' && x.st !== 'skip' && x.st !== 'info');
  const party = F.party ? F.party(r) : '', d = new Date();
  Object.assign(t, { flow: F.label, doc: F.title(r), details: F.sub ? F.sub(r) : '', party: party && party !== '-' ? party : '', step: s.label, step_no: String(idx + 1), planned: s.plan ? fmt(s.plan) : '',
    delay: s.over ? late(s.over) : '', since: since ? fmt(since) : '', prev_step: prev ? prev.label : '', todo: s.who || s.doer || '', person: person || '', my_name: (S.me && S.me.name) || '',
    today: p2(d.getDate()) + '-' + p2(d.getMonth() + 1) + '-' + d.getFullYear(), followups: String(s.fu ? s.fu.n : 0), promised: s.fu && s.fu.revised ? dmy(s.fu.revised) : '', next_step: nx ? nx.label : '' });
  t.greeting = fuGreeting(d); t.salutation = t.greeting + (t.person ? ', ' + t.person : '');
  fuColumns(flow, r).forEach(c => { t[c[0]] = c[2]; });
  return t;
}
function fuFill(tpl, t) {
  return String(tpl || '').replace(/\{\s*([A-Za-z0-9_]+)\s*\}/g, (m, k) => { k = k.toLowerCase(); return k in t ? t[k] : m; })
    .replace(/\(\s*\)/g, '').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n')
    .replace(/^\|[^|\n]*\|[ ]*\|[ ]*(\n|$)/gm, '').replace(/\n{3,}/g, '\n\n').trim();   // a grid row with no value is left out
}
const fuTemplateOf = (flow, code) => { const o = (S.cfg && S.cfg.opts && S.cfg.opts[flow]) || {}; return (o.msg && o.msg[code]) || ''; };
// the message the Follow-up popup starts with: the step's template filled with the record's data, else the built-in text
function fuMessage(e, s, person) {
  const tpl = fuTemplateOf(fuFlow(), s.code);
  // the Admin's template of this step, else the default grid (FU_DEFAULT_TPL)
  return { text: fuFill(tpl || FU_DEFAULT_TPL, fuTokens(fuFlow(), e, s, person)), tpl: true, own: !!tpl };
}

const fuKey = r => String(r && r.key != null ? r.key : r && r.id != null ? r.id : '');
/* S.fu[flow] = { byRow: { key: { STEP: {n, last, revised} } }, at } from fmt_followup_list (the latest follow-up and the count per step) */
async function fuLoad(flow) {
  try {
    const d = await rpc('fmt_followup_list', { p_flow: flow, p_keys: null });
    const by = {};
    (d.list || []).forEach(x => { (by[x.key] = by[x.key] || {})[x.step] = { n: x.n, last: x.last, revised: x.revised }; });
    S.fu = S.fu || {}; S.fu[flow] = { byRow: by, at: Date.now() };
  } catch (e) { S.fu = S.fu || {}; if (!S.fu[flow]) S.fu[flow] = { byRow: {}, at: 0, off: true }; }   // not set up yet: the flow works without it
}
const fuGet = (flow, r, code) => { const m = S.fu && S.fu[flow] && S.fu[flow].byRow[fuKey(r)]; return (m && m[code]) || null; };
// the newest promised date over every step of the row (yyyy-mm-dd) or null
function fuLatest(flow, r) {
  const m = S.fu && S.fu[flow] && S.fu[flow].byRow[fuKey(r)]; if (!m) return null;
  let best = null, bestAt = 0;
  Object.keys(m).forEach(k => { const x = m[k]; if (x.revised && x.last && new Date(x.last.at) >= bestAt) { best = String(x.revised).slice(0, 10); bestAt = new Date(x.last.at); } });
  return best;
}
// Returnable's "Follow-up Revise Dates": information, not a step that waits (st 'info' never blocks or moves a plan)
function fuReviseStep(flow, r) {
  const m = S.fu && S.fu[flow] && S.fu[flow].byRow[fuKey(r)];
  if (!m || !Object.keys(m).length) return { st: 'info', lines: ['No follow-up yet'] };
  const F = FLOWS[flow], items = [], lab = {}; F.steps.forEach(s => { lab[s.code] = s.label; });
  let n = 0;
  Object.keys(m).forEach(k => { n += m[k].n; const l = m[k].last || {};
    items.push({ at: tim(l.at), by: l.by, txt: (lab[k] || k) + ': ' + m[k].n + ' follow-up' + (m[k].n === 1 ? '' : 's') + ' · last by ' + (l.channel || '').toLowerCase() + (l.revised ? ' · promised ' + dmy(l.revised) : '') + (l.remarks ? ' · ' + l.remarks : '') }); });
  items.sort((a, b) => (b.at || 0) - (a.at || 0));
  const lp = fuLatest(flow, r);
  return { st: 'info', lines: [n + ' follow-up' + (n === 1 ? '' : 's') + (lp ? ' · latest promise ' + dmy(lp) : '')], items };
}
// the planned time of a step follows the promised date (called by evalRow for a step that is not done)
const fuPlan = promised => { const d = promised ? new Date(String(promised).slice(0, 10) + 'T23:59:00') : null; return d && !isNaN(d) ? d : null; };

/* ── a mobile number: 10 digits (a leading 91 / 0 is dropped) or null ── */
function fuMobile(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2); else if (d.length === 11 && d[0] === '0') d = d.slice(1);
  return /^\d{10}$/.test(d) ? d : null;
}
// names a step may be chased on: "A, B and C" -> [A, B, C]
const fuNames = s => [...new Set([s && s.who, s && s.doer].filter(Boolean).join(',').split(/\s*(?:,|;|&|\/|\band\b)\s*/i).map(x => x.trim()).filter(Boolean))];
const FU_ERR = { COOLDOWN: 'This person was notified less than 2 minutes ago', NO_APP: 'This person has no phone with the ERP app signed in, so a push cannot reach them. Use Call or WhatsApp.',
  NO_SEND_KEY: 'Push is not set up on the server (the Admin runs the Task Manager notify setup)', SEND_FAILED: 'The push could not be sent just now', NO_EMP: 'This person has no Emp Code, so Notify is not possible',
  REMARKS_REQUIRED: 'Write what happened in the Remarks box first', BAD_DATA: 'Something in the form is not valid',
  BAD_EMP_CODE: 'This Emp Code is not valid for the Task Manager', NOT_IN_EMPLOYEE_MASTER: 'This person is not in the Employee Master, so a Task Manager task cannot be made', DESC_REQUIRED: 'Write the task (at least 3 letters)', BAD_DUE: 'The due date cannot be in the past' };

/* ── the popup ── */
/* A DONE step is not followed up any more (2026-12-16): its popup is the HISTORY only (every call / WhatsApp / notify / note that was made), no form, no buttons. */
function fuReadOnly(e, s) {
  const F = FLOWS[fuFlow()];
  FU.e = e; FU.code = s.code;
  const sh = openSheet('<div class="sh-h"><button class="icon-btn" data-back aria-label="Back"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button><h3>Follow-up history</h3><button class="icon-btn" data-x aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg></button></div>'
    + '<div class="card kv"><div class="r"><span>' + esc(F.label) + '</span><span>' + esc(F.title(e.r)) + '</span></div><div class="r"><span>Step</span><span>' + esc(s.label) + '</span></div>'
    + (s.at ? '<div class="r"><span>Done</span><span>' + esc(fmt(s.at)) + (s.by ? ' · ' + esc(s.by) : '') + '</span></div>' : '') + '</div>'
    + '<div class="note-ro" style="font-size:12px;color:var(--muted);padding:2px 4px 6px">This step is done, so a new follow-up cannot be made. Only the history is shown.</div>'
    + '<div class="sec">History of this step</div><div class="card" id="fuHist"><div class="empty" style="padding:14px">Loading…</div></div>');
  sh.querySelector('[data-back]').addEventListener('click', () => fuBack());
  fuHistory();
}
async function fuOpen(e, code, flow, ext) {
  FU.flow = flow || ''; FU.ext = !!ext;   // flow = the card's own FMS (Follow-ups screen); ext = no pipeline sheet to go Back to (the popup was opened directly)
  const F = FLOWS[fuFlow()], s = e.steps.find(x => x.code === code); if (!s) return;
  if (s.st === 'done') return fuReadOnly(e, s);
  FU.e = e; FU.code = code; FU.sel = 0; FU.cands = [];
  const names = fuNames(s);
  let contacts = [];
  if (names.length) { try { contacts = (await rpc('fmt_contact_list', { p_names: names, p_emps: [] })).list || []; } catch (x) { contacts = []; } }
  names.forEach(nm => {
    const c = contacts.find(x => x.q === nm);
    if (c && c.ambiguous) (c.candidates || []).forEach(k => FU.cands.push({ name: k.name || nm, emp: k.emp || '', mobile: k.mobile || '' }));
    else FU.cands.push({ name: (c && c.name) || nm, emp: (c && c.emp) || '', mobile: (c && c.mobile) || '' });
  });
  // the "To do" person picked from the Employee Master in Settings keeps its Emp Code + number (opts.whoc): used when the name alone found none
  { const o = (S.cfg && S.cfg.opts && S.cfg.opts[fuFlow()]) || {}, w = o.whoc && o.whoc[code], wn = o.who && o.who[code];
    if (w && wn && String(wn).trim().toUpperCase() === String(w.name || '').trim().toUpperCase()) {
      FU.cands.forEach(k => { if (String(k.name || '').trim().toUpperCase() === String(w.name).trim().toUpperCase()) { if (!k.mobile && w.mobile) k.mobile = w.mobile; if (!k.emp && w.emp) k.emp = w.emp; } });
    } }
  if (!FU.cands.length) FU.cands.push({ name: '', emp: '', mobile: '' });
  fuRender();
  fuHistory();
}
const fuOptsHtml = () => FU.cands.map((k, i) => '<option value="' + i + '"' + (i === FU.sel ? ' selected' : '') + '>' + esc((k.name || 'Someone else') + (k.emp ? ' · ' + k.emp : '') + (k.mobile ? ' · ' + k.mobile : ' · no number')) + '</option>').join('');
// the Employee Master search shows only while the mobile box is blank
function fuSyncMob(sh) {
  const blank = !sh.querySelector('#fuMob').value.trim();
  sh.querySelector('#fuSrchBox').style.display = blank ? '' : 'none';
  sh.querySelector('#fuNoNum').style.display = blank ? '' : 'none';
}
/* ASSIGN EA TASK (2026-12-29, sql/FMS_TRACKING_FOLLOWUP_EA_TASK_MIGRATION.sql): a direct EA task in the Task Manager for the person the step is stuck on (needs an Emp Code).
   The text starts from what is stuck; the due date from the step's promised / planned date, else today (never before today); the time 6:00 PM. */
function fuEaText(e, s) {
  const F = FLOWS[fuFlow()];
  return 'FMS follow-up: ' + F.label + ' · ' + F.title(e.r) + ' · step "' + s.label + '" is waiting' + (s.plan ? ' (planned ' + fmt(s.plan) + ')' : '') + '. Please complete it.';
}
function fuEaDate(s) {
  const today = new Date(), z = n => String(n).padStart(2, '0'), td = today.getFullYear() + '-' + z(today.getMonth() + 1) + '-' + z(today.getDate());
  const d = s.fu && s.fu.revised ? String(s.fu.revised).slice(0, 10) : '';
  return d && d >= td ? d : td;
}
function fuRender() {
  const e = FU.e, F = FLOWS[fuFlow()], r = e.r, s = e.steps.find(x => x.code === FU.code), c = FU.cands[FU.sel] || {};
  const mm = fuMessage(e, s, c.name || ''), msg = mm.text;
  FU.msgEdited = false;
  const opts = fuOptsHtml();
  const sh = openSheet('<div class="sh-h"><button class="icon-btn" data-back aria-label="Back"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button><h3>Follow-up</h3><button class="icon-btn" data-x aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg></button></div>'
    + '<div class="card kv"><div class="r"><span>' + esc(F.label) + '</span><span>' + esc(F.title(r)) + '</span></div><div class="r"><span>Step</span><span>' + esc(s.label) + '</span></div>'
    + (s.plan ? '<div class="r"><span>Planned</span><span>' + esc(fmt(s.plan)) + '</span></div>' : '') + '</div>'
    + '<div class="sec">Send to (the person this step is stuck on)</div><div class="card kv"><div class="r"><select class="inp" id="fuTo" aria-label="Person">' + opts + '</select></div>'
    + '<div class="r"><input class="inp" id="fuMob" inputmode="tel" autocomplete="off" placeholder="Mobile number (10 digits)" value="' + esc(c.mobile || '') + '" aria-label="Mobile number"></div>'
    + '<div id="fuNoNum" style="font-size:12px;color:var(--orange);padding:0 0 8px">No number. Type one, or search the Employee Master by person name below.</div>'
    + '<div id="fuSrchBox"><div class="r"><input class="inp" id="fuSrch" autocomplete="off" placeholder="Search Employee Master: person name" aria-label="Search Employee Master"></div><div id="fuRes"></div></div></div>'
    + '<div class="sec">Message (WhatsApp / Notify)' + (mm.tpl ? ' <span class="pill p-gray">' + (mm.own ? 'from the template of this step' : 'default message') + '</span>' : '') + '</div><textarea class="inp" id="fuMsg" rows="' + (mm.tpl ? 11 : 3) + '" maxlength="1000">' + esc(msg) + '</textarea>'
    + '<div class="sec">Remarks: what was said / agreed</div><textarea class="inp" id="fuRem" rows="2" maxlength="500" placeholder="e.g. will do by evening"></textarea>'
    + '<div class="sec">New promised date (optional)</div><input class="inp" type="date" id="fuDate" aria-label="Promised date" value="' + esc(s.fu && s.fu.revised ? String(s.fu.revised).slice(0, 10) : '') + '">'
    + '<div class="sec">EA task in the Task Manager <span class="pill p-gray">optional</span></div>'
    + '<textarea class="inp" id="fuEaDesc" rows="3" maxlength="400" aria-label="EA task">' + esc(fuEaText(e, s)) + '</textarea>'
    + '<div class="fu-ea"><label>Due date<input class="inp" type="date" id="fuEaDate" aria-label="EA task due date" value="' + esc(fuEaDate(s)) + '"></label><label>Due time<input class="inp" type="time" id="fuEaTime" aria-label="EA task due time" value="18:00"></label></div>'
    + '<div class="fu-btns"><button class="btn blue" data-fu-act="CALL">Call</button><button class="btn blue" data-fu-act="WHATSAPP">WhatsApp</button>'
    + '<button class="btn gray" data-fu-act="NOTIFY"' + (c.emp ? '' : ' disabled title="This person has no Emp Code"') + '>Notify</button><button class="btn gray" data-fu-act="NOTE">Save note</button><button class="btn blue" data-fu-act="EA"' + (c.emp ? '' : ' disabled title="This person has no Emp Code"') + '>Assign EA task</button></div>'
    + '<div class="sec">History of this step</div><div class="card" id="fuHist"><div class="empty" style="padding:14px">Loading…</div></div>');
  sh.querySelector('[data-back]').addEventListener('click', () => fuBack());
  sh.querySelector('#fuMsg').addEventListener('input', () => { FU.msgEdited = true; });
  sh.querySelector('#fuTo').addEventListener('change', ev => { FU.sel = Number(ev.target.value) || 0; const k = FU.cands[FU.sel] || {};
    if (!FU.msgEdited && mm.tpl) sh.querySelector('#fuMsg').value = fuMessage(e, s, k.name || '').text;   // {person} follows the person chosen, until the text is edited by hand
    sh.querySelector('#fuMob').value = k.mobile || ''; sh.querySelector('[data-fu-act="NOTIFY"]').disabled = !k.emp; sh.querySelector('[data-fu-act="EA"]').disabled = !k.emp; fuSyncMob(sh); });
  sh.querySelector('#fuMob').addEventListener('input', () => fuSyncMob(sh));
  fuEmpPicker(sh.querySelector('#fuSrch'), sh.querySelector('#fuRes'), x => {
    const k = { name: x.name || '', emp: x.emp || '', mobile: x.mobile || '' };
    let i = FU.cands.findIndex(c => c.emp && c.emp === k.emp);
    if (i < 0) { const cur = FU.cands[FU.sel]; if (cur && !cur.name && !cur.emp && !cur.mobile) { FU.cands[FU.sel] = k; i = FU.sel; } else { FU.cands.push(k); i = FU.cands.length - 1; } }
    else { if (!FU.cands[i].mobile) FU.cands[i].mobile = k.mobile; }
    FU.sel = i; sh.querySelector('#fuTo').innerHTML = fuOptsHtml();
    sh.querySelector('#fuMob').value = FU.cands[i].mobile || ''; sh.querySelector('#fuSrch').value = '';
    sh.querySelector('[data-fu-act="NOTIFY"]').disabled = !FU.cands[i].emp; sh.querySelector('[data-fu-act="EA"]').disabled = !FU.cands[i].emp; fuSyncMob(sh);
    if (!FU.cands[i].mobile) toast((k.name || 'This person') + ' has no contact number in the Employee Master. Type one.', true);
  });
  fuSyncMob(sh);
  sh.querySelectorAll('[data-fu-act]').forEach(b => b.addEventListener('click', () => fuAct(b.getAttribute('data-fu-act'))));
}
async function fuHistory() {
  const el = document.getElementById('fuHist'); if (!el || !FU.e) return;
  try {
    const d = await rpc('fmt_followup_list', { p_flow: fuFlow(), p_keys: [fuKey(FU.e.r)] });
    const list = (d.list || []).filter(x => x.step === FU.code);
    const CH = { CALL: 'Call', WHATSAPP: 'WhatsApp', NOTIFY: 'Notify', NOTE: 'Note', EA: 'EA task' };
    el.innerHTML = list.length ? '<ul class="sub-list" style="padding:8px 12px">' + list.map(x => '<li><b>' + esc(fmt(tim(x.at))) + '</b> · ' + esc(CH[x.channel] || x.channel) + (x.to ? ' to ' + esc(x.to) : '') + (x.by ? ' · by ' + esc(x.by) : '')
        + (x.revised ? ' · promised <b>' + esc(dmy(x.revised)) + '</b>' : '') + (x.remarks ? '<br>' + esc(x.remarks) : '') + '</li>').join('') + '</ul>'
      : '<div class="empty" style="padding:14px">No follow-up on this step yet.</div>';
  } catch (x) { el.innerHTML = '<div class="empty" style="padding:14px">' + esc(x.missing ? 'Not set up on the server yet: run sql/FMS_TRACKING_GATE_FLOWS_MIGRATION.sql' : x.message) + '</div>'; }
}
function fuForm() {
  const c = FU.cands[FU.sel] || {}, g = id => document.getElementById(id);
  return { name: c.name || '', emp: c.emp || '', mob: fuMobile(g('fuMob').value), mobRaw: g('fuMob').value.trim(), msg: g('fuMsg').value.trim(), rem: g('fuRem').value.trim(), date: g('fuDate').value || null,
    eaDesc: g('fuEaDesc').value.trim(), eaDate: g('fuEaDate').value || '', eaTime: g('fuEaTime').value || '18:00' };
}
async function fuAct(ch) {
  if (FU.busy || !FU.e) return;
  const f = fuForm(), key = fuKey(FU.e.r);
  const log = (channel, extra) => rpc('fmt_followup_save', Object.assign({ p_flow: fuFlow(), p_key: key, p_step: FU.code, p_channel: channel, p_to_name: f.name, p_to_emp: f.emp,
    p_to_mobile: f.mob || f.mobRaw || null, p_remarks: f.rem || null, p_revised: f.date }, extra || {}));
  if ((ch === 'CALL' || ch === 'WHATSAPP') && !f.mob) return toast('Type a valid 10-digit mobile number', true);
  if (ch === 'NOTE' && !f.rem) return toast(FU_ERR.REMARKS_REQUIRED, true);
  if (ch === 'EA') {
    if (!f.emp) return toast(FU_ERR.NO_EMP, true);
    if (f.eaDesc.length < 3) return toast(FU_ERR.DESC_REQUIRED, true);
    if (!f.eaDate) return toast('Choose the due date of the EA task', true);
  }
  FU.busy = true;
  try {
    if (ch === 'CALL') { const a = document.createElement('a'); a.href = 'tel:+91' + f.mob; document.body.appendChild(a); a.click(); a.remove(); await log('CALL'); toast('Call logged'); }
    else if (ch === 'WHATSAPP') { window.open('https://wa.me/91' + f.mob + '?text=' + encodeURIComponent(f.msg || ''), '_blank', 'noopener'); await log('WHATSAPP'); toast('WhatsApp logged'); }
    else if (ch === 'NOTIFY') {
      const F = FLOWS[fuFlow()];
      await rpc('fmt_notify_send', { p_flow: fuFlow(), p_key: key, p_step: FU.code, p_emp: f.emp, p_title: F.label + ' · ' + F.title(FU.e.r), p_body: f.msg || '', p_url: 'fms-tracking.html',
        p_to_name: f.name, p_remarks: f.rem || null, p_revised: f.date });
      toast('Notification sent to ' + (f.name || f.emp));
    } else if (ch === 'EA') {
      const r = await rpc('fmt_followup_ea_task', { p_flow: fuFlow(), p_key: key, p_step: FU.code, p_emp: f.emp, p_desc: f.eaDesc, p_due: f.eaDate + 'T' + f.eaTime + ':00', p_to_name: f.name, p_remarks: f.rem || null, p_revised: f.date });
      toast('EA task' + (r && r.taskNo ? ' #' + r.taskNo : '') + ' assigned to ' + (f.name || f.emp) + ' in the Task Manager (due ' + dmy(f.eaDate) + ' ' + f.eaTime + ')');
    } else { await log('NOTE'); toast('Note saved'); }
    await fuLoad(fuFlow());
    if (FU.flow) {   // opened from the Follow-ups screen: its cards are drawn again, the popup stays on the row's fresh evaluation
      try { FU.e = evalRow(FU.flow, FU.e.r, new Date()); } catch (x) { /* keep the old one */ }
      if (window.fpAfter) await window.fpAfter();
    } else {
      const was = FU.e; paint();
      // the row's evaluation moved (a promised date): keep the popup on the fresh one
      const fresh = S.ev.find(x => fuKey(x.r) === fuKey(was.r)); if (fresh) FU.e = fresh;
    }
    document.getElementById('fuRem').value = '';
    fuHistory();
  } catch (e) { toast(FU_ERR[e.code] || (e.missing ? 'Not set up on the server yet: run sql/FMS_TRACKING_GATE_FLOWS_MIGRATION.sql' : e.message), true); }
  finally { FU.busy = false; }
}
