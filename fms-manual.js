/* ═══════════════════════════════════════════════════════════════════════════════════
   FMS TRACKING · MANUAL STEPS                     (fms-tracking.html loads this after fms-followup.js)            2026-12-16
   Most steps complete by themselves from the ERP records. A step with `manual: true` has no record behind it: a person presses
   Mark Done (remarks optional) and, if it was a mistake, Undo (reason 5+ letters; the person who marked it, or the Admin).
   First one: Inward FMS › Requester Inform (after Store Gate Entry: the Store tells the requester the material has come).
   Server: sql/FMS_TRACKING_MANUAL_STEP_MIGRATION.sql (fmt_manual_list / _mark / _undo, append only, every line kept).
   A flow step uses:   read: r => mnRead('inward', 'REQ_INFORM', r, { ...rules })      stepActions: mnStepActions      onSheetAction: mnAct
   Rows whose earlier step is older than the date the step was added (`since`, set by the SQL) do not need it ("Before this step was added").
   FUTURE: a manual step in another flow = its pair in fmt_manual_steps_() (SQL), the step in the flow with manual: true and the two hooks above.
   The page's helpers (S, FLOWS, rpc, fuKey, openSheet, closeSheet, paint, showRow, toast, esc, tim, fmt) are used only when called.
   ═══════════════════════════════════════════════════════════════════════════════════ */
const MN_SQL = 'sql/FMS_TRACKING_MANUAL_STEP_MIGRATION.sql';
const MN_ERR = { ALREADY_DONE: 'This step is already marked Done.', NOT_DONE: 'This step is not Done (any more).', REASON_REQUIRED: 'Write the reason (5 letters or more).',
  NOT_ALLOWED: 'Only the person who marked it Done, or the Admin, can undo it.', BAD_DATA: 'Something in the request is not valid.' };
// the manual steps of every row of a flow (latest line of each); never fails the report: without the SQL the step is "not set up" and the flow runs without it
async function mnLoad(flow) {
  try {
    const d = await rpc('fmt_manual_list', { p_flow: flow, p_keys: null });
    const by = {}; (d.rows || []).forEach(x => { (by[x.key] = by[x.key] || {})[x.step] = x; });
    S.mn = S.mn || {}; S.mn[flow] = { by, since: d.since || {}, me: d.me || {}, at: Date.now() };
  } catch (e) { S.mn = S.mn || {}; if (!S.mn[flow] || !S.mn[flow].at) S.mn[flow] = { by: {}, since: {}, me: {}, at: 0, off: !!e.missing, err: e.message }; }
}
const mnGet = (flow, r, code) => { const m = S.mn && S.mn[flow] && S.mn[flow].by[fuKey(r)]; return (m && m[code]) || null; };
/* the step's state. o.needs(r) → a text when the step does not apply to this row (null = applies); o.after(r) → the time of the step before it (null = not yet);
   o.wait(r) → the line for a row that waits at it; o.who = the default To do */
function mnRead(flow, code, r, o) {
  o = o || {};
  const M = S.mn && S.mn[flow], why = o.needs && o.needs(r);
  if (why) return { st: 'na', lines: [why] };
  if (!M || !M.at) return { st: 'na', lines: [M && M.off ? 'Not set up on the server yet: Admin runs ' + MN_SQL : 'Not read yet'] };
  const at = o.after && o.after(r);
  if (!at) return { st: 'wait' };   // the step before it is not done: the row waits there, this one comes later
  const since = M.since[flow + ':' + code];
  if (since && at < new Date(since + 'T00:00:00')) return { st: 'na', lines: ['Before this step was added (' + dmy(since) + ')'] };
  const m = mnGet(flow, r, code);
  if (m && m.action === 'DONE') return { st: 'done', at: tim(m.at), by: m.by, lines: (o.done ? o.done(r) : []).concat(m.remarks ? ['Remarks: ' + m.remarks] : []) };
  return { st: 'wait', who: o.who, lines: o.wait ? o.wait(r) : [] };
}
// the buttons under a manual step in the row sheet
function mnStepActions(flow, code, e, s) {
  if (s.code !== code || s.st === 'na' || e.r.cancelled) return '';
  const M = S.mn && S.mn[flow]; if (!M || !M.at) return '';
  if (s.st === 'done') {
    const m = mnGet(flow, e.r, code), me = M.me || {}, can = me.admin || (m && me.name && m.by === me.name);
    return '<div class="ln">' + (can ? '<button type="button" class="mini-btn" data-sd="mn:undo:' + code + '">Undo</button>' : '<span class="pill p-gray">Only ' + esc((m && m.by) || 'the person who marked it') + ' or the Admin can undo</span>') + '</div>';
  }
  if (e.cur && e.cur.code === code) return '<div class="ln"><button type="button" class="mini-btn" data-sd="mn:mark:' + code + '" style="background:var(--green);color:#fff">Mark Done</button></div>';
  return '';
}
// Mark Done / Undo: a small sheet (remarks / reason), then the row sheet again with the fresh state
function mnAct(flow, e, token) {
  const [, act, code] = token.split(':'), F = FLOWS[flow], s = e.steps.find(x => x.code === code); if (!s) return;
  const undo = act === 'undo';
  const sh = openSheet('<div class="sh-h"><button class="icon-btn" data-back aria-label="Back"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button><h3>' + (undo ? 'Undo' : 'Mark Done') + '</h3><button class="icon-btn" data-x aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg></button></div>'
    + '<div class="card kv"><div class="r"><span>' + esc(F.label) + '</span><span>' + esc(F.title(e.r)) + '</span></div><div class="r"><span>Step</span><span>' + esc(s.label) + '</span></div></div>'
    + '<div class="sec">' + (undo ? 'Why is it undone? (compulsory)' : 'Remarks: whom you told and how (optional)') + '</div><textarea class="inp" id="mnTxt" rows="3" maxlength="500" placeholder="' + (undo ? 'Reason, at least 5 letters' : 'e.g. told Mr. Sharma on phone') + '"></textarea>'
    + '<div class="fu-btns"><button class="btn ' + (undo ? 'gray' : 'blue') + '" id="mnGo">' + (undo ? 'Undo this step' : 'Mark Done') + '</button></div>');
  sh.querySelector('[data-back]').addEventListener('click', () => showRow(e));
  let busy = false;
  sh.querySelector('#mnGo').addEventListener('click', async () => {
    if (busy) return; const txt = sh.querySelector('#mnTxt').value.trim();
    if (undo && txt.length < 5) return toast(MN_ERR.REASON_REQUIRED, true);
    busy = true;
    try {
      await rpc(undo ? 'fmt_manual_undo' : 'fmt_manual_mark', Object.assign({ p_flow: flow, p_key: fuKey(e.r), p_step: code }, undo ? { p_reason: txt } : { p_remarks: txt || null }));
      await mnLoad(flow); paint();
      toast(undo ? 'Step undone' : 'Marked Done');
      const fresh = S.ev.find(x => fuKey(x.r) === fuKey(e.r)); showRow(fresh || e);
    } catch (x) { toast(MN_ERR[x.code] || (x.missing ? 'Not set up on the server yet: Admin runs ' + MN_SQL : x.message), true); }
    finally { busy = false; }
  });
}
