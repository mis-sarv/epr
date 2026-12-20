/* ════════════════════════════════════════════════════════════════════
   COMPLAINT REPORTS   (complaint.html › Reports tab; 2026-12-03)
   ────────────────────────────────────────────────────────────────────
   The Reports tab (every Complaint App role EXCEPT User: Admin, Host, Maintenance, Production Manager) shows two
   reports. Each opens a popup in the style of the gates' Reports (gate-reports.js):
     1) MACHINE-WISE REPORT  (Machine Complaint register): filter = one machine or All machines (+ Unit for a login that
        sees every unit). Default columns: Machine No., Machine Name, Complaint Date, Complaint Resolved Date, Complaint
        Description, Maintenance Info. Rows go machine by machine, oldest complaint first.
     2) COMPLAINTS REPORT  (Machine or Fabric register, the one on screen first): filter = Status, several at once (the
        app's tabs: Pending, In-progress, Pending for Material, Material Received, Maintenance Info, Awaiting OK, Completed)
        (+ Unit). Default columns: Sr., Complaint Date & Time, Complaint No., Status, Unit, Name, Department, Machine Name,
        Machine No., Complaint Description, Complaint Type, Assign Host Date & Time, Assign Host Name, Expected Completion
        Date & Time, Expected Completion Hours Required (expected − assigned), Expected Completion Delay (fixed or now −
        expected; "On time" / "Not due yet"). The Fabric register names its subject columns Process / Fabric · Lot.
   Every popup: From / To (by the complaint date, quick ranges), the columns as toggle buttons (Reset), PDF ORIENTATION
   (nothing pre-selected, compulsory for a PDF / WhatsApp), BINDING MARGIN (default 1.25 inch: top of a landscape page,
   left of a portrait page, with a '+' punching mark at its centre on every page), PDF text size 8-16, Download CSV /
   Excel / PDF / Send WhatsApp. PDF = A4, columns fitted to the width, at most 20 rows a page (fewer when text wraps),
   header row + title on every page, "Page n of N". The PDF font is Latin only: Hindi text prints as [Hindi] there (the
   popup says so), CSV / Excel keep it.
   DATA: read when the popup opens / its dates change, straight from the register's table with the page's own client,
   so RLS decides what comes back exactly as on the lists (a Host gets his types only, a triager his unit unless "All
   units"); a login that is only a User in that register (roleIn) gets the complaints he raised or was given. Maintenance
   Info from cmp_maint_info (light columns, never the photo); "Maintenance Info" vs "Awaiting OK" follows the page's own
   rule (cmp_maint_info_cfg.required_from). Nothing is written anywhere. Libraries from cdnjs on first use (jsPDF 2.5.1 +
   autotable 3.8.2, SheetJS 0.18.5), the same as the gates.
   INCHARGE REPORTS (2026-12-19): three more kinds, 'inc_cleaning' / 'inc_part' / 'inc_repair', opened from the Incharge tab of
   complaint.html (Cleaning, Part Installation, Repair entries of the Maintenance Incharge, sql/CMP_INCHARGE_MIGRATION.sql). Same
   popup, dates (by the entry date), Unit (login that sees every unit), Machine filter, columns, orientation, CSV / Excel / PDF /
   WhatsApp; the rows come from the RPC cmp_incharge_list (the server already limits them to the login's unit); no photo inside.
   A new Incharge entry type = one INCOLS block + one REPORTS entry + its `kind` in the SQL.
   Called by the React page as window.CmpReports.open(kind, ctx), ctx = { sb, profile, units, allUnits, unitDefault,
   domains, domain, machines, roleIn(k), domainTitle(k), toast(msg, bad) }.
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var LIBS = {
    pdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
    table: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js',
    xlsx: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
  };
  var MAX_ROWS = 20, FS_MIN = 8, FS_MAX = 16, FS_DEF = 10, BIND_DEF = 1.25, BIND_MIN = 0.5, BIND_MAX = 2.5, MM_IN = 25.4;
  var TABLES = { machine: 'cmp_machine_complaints', fabric: 'cmp_fabric_complaints' };
  var COMMON = 'id,complaint_no,entered_by,department,problem_date,created_at,status,unit,problem_desc,complaint_type,assigned_at,assigned_by_name,host_name,host_user_id,raised_by_user_id,expected_completion,completed_at,closed_at,completion_remarks';
  var SUBJECT = { machine: 'machine_name,machine_no,other_machine_name', fabric: 'process_name,fabric_quality,lot_card_no' };

  /* The status filter = the app's own tabs (TABS in complaint.html), in the same order and words. "Completed" in the
     table is split by the Maintenance Info rule exactly like the page (Maintenance Info pending / Awaiting OK). */
  var STATUS = [
    { k: 'Pending', l: 'Pending' },
    { k: 'In Progress', l: 'In-progress' },
    { k: 'MatPending', l: 'Pending for Material' },
    { k: 'MatReceived', l: 'Material Received' },
    { k: 'MaintInfo', l: 'Maintenance Info' },
    { k: 'Awaiting', l: 'Awaiting OK' },
    { k: 'Closed', l: 'Completed' }
  ];
  function stKey(r) {
    switch (r.status) {
      case 'Pending': return 'Pending';
      case 'In Progress': return 'In Progress';
      case 'Pending for Material': return 'MatPending';
      case 'Material Received': return 'MatReceived';
      case 'Completed': return r._needInfo ? 'MaintInfo' : 'Awaiting';
      case 'Closed': return 'Closed';
      default: return 'X:' + String(r.status || '');
    }
  }
  function stLabel(r) {
    var k = stKey(r), f = STATUS.filter(function (s) { return s.k === k; })[0];
    return f ? f.l : String(r.status || '');
  }

  /* ── small helpers ─────────────────────────────────────────────────── */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function z(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); }
  function dmy(s) { var p = String(s || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : s; }
  function fmt(iso) {
    if (!iso) return '';
    var d = new Date(iso); if (isNaN(d.getTime())) return String(iso);
    return z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + z(d.getHours()) + ':' + z(d.getMinutes());
  }
  function today() { return ymd(new Date()); }
  function monthStart(off) { var d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + (off || 0)); return ymd(d); }
  function monthEnd(off) { var d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + (off || 0) + 1); d.setDate(0); return ymd(d); }
  function daysAgo(n) { var d = new Date(); d.setDate(d.getDate() - n); return ymd(d); }
  function hrs(h) { return (Math.round(h * 10) / 10).toFixed(1); }
  function norm(s) { return String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function say(m, bad) { try { if (C && C.toast) return C.toast(m, !!bad); } catch (e) { } try { alert(m); } catch (e) { } }
  function who() { try { return (C && C.profile && C.profile.name) || ''; } catch (e) { return ''; } }

  /* ── what a complaint is about ─────────────────────────────────────── */
  function machineName(r) { return (r.machine_name === 'Other' && r.other_machine_name) ? r.other_machine_name : (r.machine_name || ''); }
  function subjName(r) { return S.dk === 'fabric' ? (r.process_name || '') : machineName(r); }
  function subjNo(r) {
    if (S.dk !== 'fabric') return r.machine_no || '';
    return [r.fabric_quality != null && r.fabric_quality !== '' ? 'Fabric ' + r.fabric_quality : '', r.lot_card_no ? 'Lot ' + r.lot_card_no : ''].filter(Boolean).join(' · ');
  }
  // one machine = unit + number + name (a number such as "1" is on many machines, and each unit has its own)
  function machineKey(unit, no, name) { return (unit || '') + '|' + norm(no) + '|' + norm(name); }
  function rowMachineKey(r) { return machineKey(r.unit, r.machine_no, machineName(r)); }

  /* ── figures ───────────────────────────────────────────────────────── */
  function resolvedAt(r) { return r.completed_at || r.closed_at || ''; }
  /* OFFICE TIME (office-time.js, Task Manager › Leave / Holiday › Office Timing): from its Apply-from date
     on, Hours Required and Delay count only the HOST's office hours (own or company timing, lunch out,
     Leave / Holiday / Emergency closed); the host = his ERP login's Emp Code (cmpEmp), unknown = the
     company week. Older complaints, or no settings, keep the 24-hour count. */
  function istDay(v) { var t = Date.parse(v); return isFinite(t) ? new Date(t + 19800000).toISOString().slice(0, 10) : ''; }
  function spanH(r, a, b) {
    var OT = window.OfficeTime;
    if (OT && OT.applies(istDay(r.problem_date || r.created_at))) {
      var sign = b >= a ? 1 : -1;
      return sign * OT.ms(OT.empOfCmp(r.host_user_id), Math.min(a, b), Math.max(a, b)) / 3.6e6;
    }
    return (b - a) / 3.6e6;
  }
  function hoursRequired(r) {
    var a = Date.parse(r.assigned_at), e = Date.parse(r.expected_completion);
    if (!isFinite(a) || !isFinite(e)) return '';
    return hrs(spanH(r, a, e));
  }
  function delayOf(r) {
    var e = Date.parse(r.expected_completion); if (!isFinite(e)) return '';
    var done = Date.parse(resolvedAt(r)), end = isFinite(done) ? done : Date.now(), h = spanH(r, e, end);
    if (h <= 0) return isFinite(done) ? 'On time' : 'Not due yet';
    return hrs(h) + ' h late' + (isFinite(done) ? '' : ' (still open)');
  }
  function downtime(r) {
    var s = Date.parse(r.problem_date), e = Date.parse(resolvedAt(r));
    if (!isFinite(s)) return '';
    return hrs(((isFinite(e) ? e : Date.now()) - s) / 3.6e6) + (isFinite(e) ? '' : ' (open)');
  }
  function miText(r) {
    var list = (S.mi[r.id] || []).slice().sort(function (a, b) { return (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0); });
    return list.map(function (m) {
      var item = [m.item_name, m.item_code ? '(' + m.item_code + ')' : ''].filter(Boolean).join(' ');
      var q = m.qty != null && m.qty !== '' ? (+Number(m.qty).toFixed(3)) + (m.uom ? ' ' + m.uom : '') : '';
      return [m.action_type, item, q].filter(Boolean).join(' · ') + (m.by_name ? ' (by ' + m.by_name + ')' : '');
    }).join(' | ');
  }
  function resolvedText(r) { var t = resolvedAt(r); return t ? fmt(t) : 'Not resolved (' + stLabel(r) + ')'; }

  /* ── the columns ───────────────────────────────────────────────────── */
  var MCOLS = [
    { k: 'mno', h: 'Machine No.', on: 1, v: function (r) { return r.machine_no || ''; } },
    { k: 'mname', h: 'Machine Name', on: 1, v: machineName },
    { k: 'date', h: 'Complaint Date', on: 1, v: function (r) { return fmt(r.problem_date); } },
    { k: 'resolved', h: 'Complaint Resolved Date', on: 1, v: resolvedText },
    { k: 'desc', h: 'Complaint Description', on: 1, v: function (r) { return r.problem_desc; } },
    { k: 'mi', h: 'Maintenance Info.', on: 1, v: miText },
    { k: 'cno', h: 'Complaint No.', v: function (r) { return r.complaint_no; } },
    { k: 'status', h: 'Status', v: stLabel },
    { k: 'unit', h: 'Unit', v: function (r) { return r.unit || ''; } },
    { k: 'type', h: 'Complaint Type', v: function (r) { return r.complaint_type || 'Type pending'; } },
    { k: 'host', h: 'Host Name', v: function (r) { return r.host_name || ''; } },
    { k: 'down', h: 'Down Time (hours)', v: downtime },
    { k: 'closed', h: 'Closed (User OK) Date', v: function (r) { return fmt(r.closed_at); } },
    { k: 'remarks', h: 'Completion Remarks', v: function (r) { return r.completion_remarks || ''; } }
  ];
  var CCOLS = [
    { k: 'sr', h: 'Sr.', on: 1, sr: 1 },
    { k: 'dt', h: 'Complaint Date & Time', on: 1, v: function (r) { return fmt(r.problem_date); } },
    { k: 'cno', h: 'Complaint No.', on: 1, v: function (r) { return r.complaint_no; } },
    { k: 'status', h: 'Status', on: 1, v: stLabel },
    { k: 'unit', h: 'Unit', on: 1, v: function (r) { return r.unit || ''; } },
    { k: 'name', h: 'Name', on: 1, v: function (r) { return r.entered_by || ''; } },
    { k: 'dept', h: 'Department', on: 1, v: function (r) { return r.department || ''; } },
    { k: 'mname', h: 'Machine Name', hf: 'Process Name', on: 1, v: subjName },
    { k: 'mno', h: 'Machine No.', hf: 'Fabric / Lot No.', on: 1, v: subjNo },
    { k: 'desc', h: 'Complaint Description', on: 1, v: function (r) { return r.problem_desc; } },
    { k: 'type', h: 'Complaint Type', on: 1, v: function (r) { return r.complaint_type || 'Type pending'; } },
    { k: 'asgAt', h: 'Assign Host Date & Time', on: 1, v: function (r) { return fmt(r.assigned_at); } },
    { k: 'asgName', h: 'Assign Host Name', on: 1, v: function (r) { return r.host_name || ''; } },
    { k: 'exp', h: 'Expected Completion Date & Time', on: 1, v: function (r) { return fmt(r.expected_completion); } },
    { k: 'expHrs', h: 'Expected Completion Hours Required', on: 1, v: hoursRequired },
    { k: 'delay', h: 'Expected Completion Delay', on: 1, v: delayOf },
    { k: 'assignedBy', h: 'Assigned By', v: function (r) { return r.assigned_by_name || ''; } },
    { k: 'completed', h: 'Completed Date & Time', v: function (r) { return fmt(r.completed_at); } },
    { k: 'closed', h: 'Closed (User OK) Date & Time', v: function (r) { return fmt(r.closed_at); } },
    { k: 'mi', h: 'Maintenance Info.', v: miText },
    { k: 'remarks', h: 'Completion Remarks', v: function (r) { return r.completion_remarks || ''; } }
  ];
  /* INCHARGE entries (cmp_incharge_logs). Task Manager task state of a Cleaning: the task is made by the server when its Next Due date comes. */
  function incWhen(r) { return fmt(r.created_at); }
  function incTask(r) {
    if (r.task_no) return 'Task ' + r.task_no + ' given to ' + (r.task_emp || '') + (r.task_at ? ' on ' + fmt(r.task_at) : '');
    if (r.task_error) return 'Task not made: ' + r.task_error;
    return r.next_due_date ? 'Task will be given on ' + dmy(r.next_due_date) : '';
  }
  var INC_BASE = [
    { k: 'sr', h: 'Sr.', on: 1, sr: 1 },
    { k: 'dt', h: 'Date & Time', on: 1, v: incWhen },
    { k: 'unit', h: 'Unit', on: 1, v: function (r) { return r.unit || ''; } },
    { k: 'mno', h: 'Machine No.', on: 1, v: function (r) { return r.machine_no || ''; } },
    { k: 'mname', h: 'Machine Name', on: 1, v: function (r) { return r.machine_name || ''; } }
  ];
  var INC_BY = { k: 'by', h: 'Entered By', on: 1, v: function (r) { return (r.created_by_name || '') + (r.created_by_emp ? ' (' + r.created_by_emp + ')' : ''); } };
  var INCOLS = {
    inc_cleaning: INC_BASE.concat([
      { k: 'work', h: 'Work Description', on: 1, v: function (r) { return r.work_desc || ''; } },
      { k: 'days', h: 'Next Due (Days)', on: 1, v: function (r) { return r.next_due_days == null ? '' : String(r.next_due_days); } },
      { k: 'due', h: 'Next Due Date', on: 1, v: function (r) { return r.next_due_date ? dmy(r.next_due_date) : ''; } },
      INC_BY,
      { k: 'task', h: 'Auto Task', v: incTask }
    ]),
    inc_part: INC_BASE.concat([
      { k: 'item', h: 'Item Name', on: 1, v: function (r) { return r.item_name || ''; } },
      { k: 'qty', h: 'Quantity', on: 1, v: function (r) { return r.qty == null ? '' : String(Number(r.qty)) + (r.uom ? ' ' + r.uom : ''); } },
      INC_BY
    ]),
    inc_repair: INC_BASE.concat([
      { k: 'task', h: 'Task Performed', on: 1, v: function (r) { return r.task_performed || ''; } },
      { k: 'who', h: 'Who Did', on: 1, v: function (r) { return (r.done_by_name || '') + (r.done_by_emp ? ' (' + r.done_by_emp + ')' : ''); } },
      INC_BY
    ])
  };
  var REPORTS = {
    machine: { title: 'Machine-wise Report', cols: MCOLS },
    complaints: { title: 'Complaints Report', cols: CCOLS },
    inc_cleaning: { title: 'Cleaning Report', cols: INCOLS.inc_cleaning, inc: 'CLEANING', file: 'CLEANING_REPORT', text: 'Cleaning entries of the Incharge' },
    inc_part: { title: 'Part Installation Report', cols: INCOLS.inc_part, inc: 'PART_INSTALL', file: 'PART_INSTALLATION_REPORT', text: 'Part Installation entries of the Incharge' },
    inc_repair: { title: 'Repair Report', cols: INCOLS.inc_repair, inc: 'REPAIR', file: 'REPAIR_REPORT', text: 'Repair entries of the Incharge' }
  };
  function isInc(k) { return !!(REPORTS[k || S.kind] && REPORTS[k || S.kind].inc); }
  function noun(n) { return isInc() ? (n === 1 ? 'entry' : 'entries') : (n === 1 ? 'complaint' : 'complaints'); }
  function colsOf() { return REPORTS[S.kind].cols; }
  function headOf(c) { return S.dk === 'fabric' && c.hf ? c.hf : c.h; }
  function chosenCols() { return colsOf().filter(function (c) { return S.cols[c.k]; }); }

  /* ── state ─────────────────────────────────────────────────────────── */
  var C = null;   // the page's context (see the top)
  var S = { kind: 'machine', dk: 'machine', from: '', to: '', unit: 'All', machine: '', status: {}, cols: {}, fs: FS_DEF, orient: '', bind: BIND_DEF,
            busy: false, loading: false, err: '', rows: [], mi: {}, seq: 0 };
  var CACHE = {};   // dk|from|to -> { at, rows, mi }

  /* ── data ──────────────────────────────────────────────────────────── */
  function isoStart(d) { return new Date(d + 'T00:00:00').toISOString(); }
  function isoAfter(d) { var x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + 1); return x.toISOString(); }
  async function readAll(build) {
    var out = [];
    for (var off = 0; ; off += 1000) {
      var r = await build().range(off, off + 999);
      if (r.error) throw r.error;
      out = out.concat(r.data || []);
      if (!r.data || r.data.length < 1000) break;
    }
    return out;
  }
  function officeLoad() {
    var OT = window.OfficeTime; if (!OT || !C.sb) return Promise.resolve(false);
    return OT.load(function () {
      var tok = (window.SARV_GATE && SARV_GATE.token) || (function () { try { return localStorage.getItem('sarv_sso_token'); } catch (e) { return null; } })();
      return C.sb.rpc('tm_office_hours_get', { p_token: tok }).then(function (r) { return r && !r.error ? r.data : null; });
    }).catch(function () { return false; });
  }
  async function loadInc() {
    var R = REPORTS[S.kind];
    var r = await C.sb.rpc('cmp_incharge_list', { p_kind: R.inc, p_from: S.from, p_to: S.to, p_unit: null, p_limit: 5000 });
    if (r.error) throw new Error(/cmp_incharge_list|schema cache|does not exist/i.test(r.error.message || '') ? 'The server needs sql/CMP_INCHARGE_MIGRATION.sql (Admin).' : r.error.message);
    if (!r.data || r.data.success === false) throw new Error((r.data && r.data.error) || 'not allowed');
    return { at: Date.now(), rows: r.data.rows || [], mi: {} };
  }
  async function loadData() {
    if (isInc()) return loadInc();
    await officeLoad();
    var key = S.dk + '|' + S.from + '|' + S.to, hit = CACHE[key];
    if (hit && Date.now() - hit.at < 60000) return hit;
    var sb = C.sb, table = TABLES[S.dk], cols = COMMON + ',' + SUBJECT[S.dk], from = S.from, to = S.to;
    var rows = await readAll(function () {
      return sb.from(table).select(cols).gte('problem_date', isoStart(from)).lt('problem_date', isoAfter(to))
        .order('problem_date', { ascending: true }).order('id', { ascending: true });
    });
    // Maintenance Info: the entries of these complaints (light columns, never the photo) + the page's "required from" rule
    var mi = {}, miFrom = null, miRows = [];
    try {
      var cfg = await sb.from('cmp_maint_info_cfg').select('required_from').eq('id', 1).maybeSingle();
      if (!cfg.error && cfg.data && cfg.data.required_from) miFrom = Date.parse(cfg.data.required_from);
      var ids = rows.map(function (r) { return r.id; });
      for (var i = 0; i < ids.length; i += 150) {
        var part = ids.slice(i, i + 150);
        var got = await readAll(function () {
          return sb.from('cmp_maint_info').select('id,complaint_id,completed_at,action_type,item_code,item_name,uom,qty,by_name,created_at')
            .eq('domain', S.dk === 'fabric' ? 'fabric' : 'machine').in('complaint_id', part).order('id');
        });
        miRows = miRows.concat(got);
      }
    } catch (e) { console.warn('[Complaint reports] Maintenance Info not read:', e && (e.message || e)); miFrom = null; }
    var done = {};
    miRows.forEach(function (m) {
      (mi[m.complaint_id] = mi[m.complaint_id] || []).push(m);
      done[String(m.complaint_id) + '|' + Date.parse(m.completed_at)] = 1;
    });
    rows.forEach(function (r) {   // the page's own rule (loadRows): a Completed round on / after required_from without its entry
      var t = Date.parse(r.completed_at);
      r._needInfo = miFrom !== null && isFinite(miFrom) && r.status === 'Completed' && isFinite(t) && t >= miFrom && !done[String(r.id) + '|' + t];
    });
    hit = CACHE[key] = { at: Date.now(), rows: rows, mi: mi };
    return hit;
  }
  // the rows of the popup after its filters (who / unit / machine / status)
  function filtered() {
    var pid = C.profile && C.profile.id, onlyMine = false;
    try { onlyMine = C.roleIn(S.dk) === 'User'; } catch (e) { }
    var list = S.rows.filter(function (r) {
      if (onlyMine && r.raised_by_user_id !== pid && r.host_user_id !== pid) return false;
      if (C.allUnits && S.unit !== 'All' && r.unit !== S.unit) return false;
      if ((S.kind === 'machine' || isInc()) && S.machine && rowMachineKey(r) !== S.machine) return false;
      if (S.kind === 'complaints' && !S.status[stKey(r)]) return false;
      return true;
    });
    if (S.kind === 'machine') {   // machine by machine (number, then name), then the complaint date
      list.sort(function (a, b) {
        var ka = (a.unit || '') + '|' + (a.machine_no || '~') + '|' + machineName(a), kb = (b.unit || '') + '|' + (b.machine_no || '~') + '|' + machineName(b);
        var c = ka.localeCompare(kb, undefined, { numeric: true, sensitivity: 'base' });
        return c || ((Date.parse(a.problem_date) || 0) - (Date.parse(b.problem_date) || 0));
      });
    }
    if (isInc()) list.sort(function (a, b) { return (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0); });
    return list;
  }
  function matrix(list, cols) {
    return list.map(function (r, i) {
      return cols.map(function (c) {
        if (c.sr) return String(i + 1);
        var v = ''; try { v = c.v(r); } catch (x) { v = ''; }
        return String(v == null ? '' : v).replace(/\s*[\r\n]+\s*/g, ' ').trim();
      });
    });
  }

  /* ── files ─────────────────────────────────────────────────────────── */
  function isNative() { try { return !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()); } catch (e) { return false; } }
  function save(blob, name) {
    function go(href) { var a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
    if (isNative()) { var r = new FileReader(); r.onload = function () { go(r.result); }; r.readAsDataURL(blob); }
    else { var u = URL.createObjectURL(blob); go(u); setTimeout(function () { URL.revokeObjectURL(u); }, 20000); }
  }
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
  function reportTitle() { return isInc() ? REPORTS[S.kind].title : S.kind === 'machine' ? 'Machine-wise Complaint Report' : (S.dk === 'fabric' ? 'Fabric ' : 'Machine ') + 'Complaints Report'; }
  function filterLine() {
    var p = [];
    if (S.kind === 'machine' || isInc()) p.push('Machine: ' + (S.machine ? machineLabelOf(S.machine) : 'All machines'));
    if (S.kind === 'complaints') {
      var on = STATUS.filter(function (s) { return S.status[s.k]; });
      p.push('Status: ' + (on.length === STATUS.length ? 'All' : on.map(function (s) { return s.l; }).join(', ')));
    }
    if (C.allUnits) p.push('Unit: ' + (S.unit === 'All' ? 'All units' : S.unit));
    return p.join(' · ');
  }
  function baseName(ext) {
    var k = isInc() ? REPORTS[S.kind].file : S.kind === 'machine' ? 'MACHINE_WISE_REPORT' : (S.dk === 'fabric' ? 'FABRIC' : 'MACHINE') + '_COMPLAINTS_REPORT';
    return 'SARV_INDIA_' + k + '_' + S.from + (S.to !== S.from ? '_to_' + S.to : '') + '.' + ext;
  }
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (!/^[+-]?\d+(\.\d+)?$/.test(s) && (/^[=+@]/.test(s) || /^-[A-Za-z0-9(]/.test(s))) s = "'" + s;   // never read as a formula by Excel
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function makeCsv(cols, rows) {
    return '﻿' + [cols.map(function (c) { return csvCell(headOf(c)); }).join(',')].concat(rows.map(function (r) { return r.map(csvCell).join(','); })).join('\r\n');
  }
  var xlsFallback = false;
  function makeXlsx(cols, rows) {
    var head = cols.map(headOf);
    return lib(LIBS.xlsx, function () { return !!window.XLSX; }).then(function () {
      var X = window.XLSX, ws = X.utils.aoa_to_sheet([head].concat(rows)), wb = X.utils.book_new();
      ws['!cols'] = head.map(function (h, i) { var m = h.length; rows.forEach(function (r) { m = Math.max(m, Math.min(60, String(r[i] || '').length)); }); return { wch: Math.max(8, m + 2) }; });
      X.utils.book_append_sheet(wb, ws, (isInc() ? REPORTS[S.kind].title.replace(' Report', '') : S.kind === 'machine' ? 'Machine-wise' : 'Complaints'));
      return new Blob([X.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    }).catch(function () {
      var h = '<html><head><meta charset="utf-8"></head><body><table border="1"><tr>' + head.map(function (x) { return '<th>' + esc(x) + '</th>'; }).join('') + '</tr>'
        + rows.map(function (r) { return '<tr>' + r.map(function (v) { return '<td>' + esc(v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></body></html>';
      xlsFallback = true;
      return new Blob(['﻿' + h], { type: 'application/vnd.ms-excel' });
    });
  }

  /* PDF text: the built-in font is Latin only. A run of Hindi (Devanagari) becomes "[Hindi]" (counted, the popup says
     so), the rupee sign "Rs", anything else outside Latin-1 "?". */
  var hindiHits = 0;
  function pdfText(v) {
    var s = String(v == null ? '' : v).replace(/₹/g, 'Rs ');
    s = s.replace(/[ऀ-ॿ][ऀ-ॿ\s]*/g, function (m) { hindiHits++; return '[Hindi]' + (/\s$/.test(m) ? ' ' : ''); });
    return s.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
  }
  // the same page layout as the gates' reports (gate-reports.js makePdf): binding margin, punching mark, fitted widths
  function makePdf(cols, rows, fs, orient, bindIn, title, sub) {
    var land = orient !== 'portrait', bind = Math.min(BIND_MAX, Math.max(BIND_MIN, bindIn || BIND_DEF)) * MM_IN;
    var J = window.jspdf.jsPDF, doc = new J({ orientation: land ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
    var PW = land ? 297 : 210, PH = land ? 210 : 297, ML = land ? 8 : bind, MR = 8, TOPM = land ? bind : 8, TOP = TOPM + 13, BOT = 12, W = PW - ML - MR, PX = 1.5, PY = 1.4, LH = 1.15, PT = 0.352778;
    var data = rows.map(function (r) { return r.map(pdfText); });
    var head = cols.map(function (c) { return pdfText(headOf(c)); });
    var n = cols.length, i;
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
    var sumMin = minW.reduce(function (a, b) { return a + b; }, 0), sumWant = want.reduce(function (a, b) { return a + b; }, 0), cw = [];
    if (sumWant <= W) { for (i = 0; i < n; i++) cw[i] = want[i] * W / sumWant; }
    else if (sumMin < W) { var k = (W - sumMin) / (sumWant - sumMin); for (i = 0; i < n; i++) cw[i] = minW[i] + (want[i] - minW[i]) * k; }
    else { for (i = 0; i < n; i++) cw[i] = minW[i] * W / sumMin; }
    function lines(txt, w, bold) { doc.setFont('helvetica', bold ? 'bold' : 'normal'); return Math.max(1, doc.splitTextToSize(String(txt), Math.max(2, w - 2 * PX)).length); }
    var lineH = fs * LH * PT, headH = Math.max.apply(null, head.map(function (h, j) { return lines(h, cw[j], true); })) * lineH + 2 * PY;
    var rowH = data.map(function (r) { return Math.max.apply(null, r.map(function (v, j) { return lines(v, cw[j], false); })) * lineH + 2 * PY; });
    var room = PH - TOP - BOT - headH - 3, pages = [], cur = [], used = 0;
    rowH.forEach(function (h, idx) {
      if (cur.length && (cur.length >= MAX_ROWS || used + h > room)) { pages.push(cur); cur = []; used = 0; }
      cur.push(idx); used += h;
    });
    if (cur.length) pages.push(cur);
    var colStyles = {}; for (i = 0; i < n; i++) colStyles[i] = { cellWidth: cw[i] };
    pages.forEach(function (idxs, p) {
      if (p) doc.addPage('a4', land ? 'landscape' : 'portrait');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(15, 23, 42); doc.text(pdfText(title), ML, TOPM + 5);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(100, 116, 139);
      doc.text(doc.splitTextToSize(pdfText(sub), W)[0] || '', ML, TOPM + 10.5);
      doc.autoTable({
        head: [head], body: idxs.map(function (ix) { return data[ix]; }), startY: TOP - 2, margin: { left: ML, right: MR, top: TOP - 2, bottom: BOT }, tableWidth: W,
        theme: 'grid', columnStyles: colStyles, rowPageBreak: 'avoid',
        styles: { font: 'helvetica', fontSize: fs, cellPadding: { top: PY, bottom: PY, left: PX, right: PX }, overflow: 'linebreak', valign: 'top', lineWidth: 0.1, lineColor: [170, 178, 189], textColor: [15, 23, 42], lineHeightFactor: LH },
        headStyles: (window.SarvReportStyle ? SarvReportStyle.head('complaints') : { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold', halign: 'left' }),
        alternateRowStyles: { fillColor: [247, 248, 250] }
      });
    });
    var total = doc.getNumberOfPages(), stamp = fmt(new Date().toISOString());
    for (var pg = 1; pg <= total; pg++) {
      doc.setPage(pg); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 116, 139);
      doc.text(pdfText('Generated ' + stamp + (who() ? ' by ' + who() : '')), ML, PH - 6);
      doc.text('Page ' + pg + ' of ' + total, PW - MR, PH - 6, { align: 'right' });
      var px = land ? PW / 2 : bind / 2, py = land ? bind / 2 : PH / 2;   // the punching mark at the centre of the binding margin
      doc.setDrawColor(30, 41, 59); doc.setLineWidth(0.35);
      doc.line(px - 4, py, px + 4, py); doc.line(px, py - 4, px, py + 4);
    }
    return { blob: doc.output('blob'), pages: total };
  }

  /* ── the popup ─────────────────────────────────────────────────────── */
  function css() {
    if ($('crpCss')) return;
    var st = document.createElement('style'); st.id = 'crpCss';
    st.textContent = [
      '#crpModal{position:fixed;inset:0;z-index:120;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;}',
      '#crpModal.crp-hide{display:none;}',
      '@media(min-width:640px){#crpModal{align-items:center;padding:16px;}}',
      '#crpBox{background:#fff;width:100%;max-width:560px;max-height:94vh;overflow-y:auto;border-radius:22px 22px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 20px 50px rgba(0,0,0,.25);color:#0f172a;}',
      '@media(min-width:640px){#crpBox{border-radius:22px;padding:20px;}}',
      '.crp-hd{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding-bottom:12px;margin-bottom:12px;border-bottom:1px solid #f1f5f9;}',
      '.crp-hd h2{margin:0;font-size:16px;font-weight:800;line-height:1.25;}',
      '.crp-hd p{margin:3px 0 0;font-size:11.5px;font-weight:600;color:#64748b;}',
      '.crp-x{width:32px;height:32px;border-radius:50%;border:none;background:#f1f5f9;color:#475569;font-size:16px;font-weight:700;cursor:pointer;flex:none;}',
      '.crp-lbl{display:block;font-size:10.5px;font-weight:800;color:#94a3b8;text-transform:uppercase;letter-spacing:.04em;margin-bottom:5px;}',
      '.crp-grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px;}',
      '.crp-in{width:100%;box-sizing:border-box;padding:9px 11px;border:1px solid #e2e8f0;border-radius:11px;font-size:14px;background:#fff;color:#0f172a;}',
      '.crp-sec{margin-top:13px;}',
      '.crp-row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px;}',
      '.crp-chips{display:flex;flex-wrap:wrap;gap:6px;}',
      '.crp-chip{padding:6px 11px;border-radius:999px;border:1px solid #e2e8f0;background:#fff;color:#64748b;font-size:11.5px;font-weight:700;cursor:pointer;line-height:1.2;}',
      '.crp-chip.on{background:#2563eb;border-color:#2563eb;color:#fff;}',
      '.crp-chip.q{background:#f8fafc;}',
      '.crp-link{border:none;background:none;color:#2563eb;font-size:11.5px;font-weight:800;cursor:pointer;padding:0 0 0 8px;}',
      '.crp-box{background:#f8fafc;border:1px solid #f1f5f9;border-radius:15px;padding:10px 12px;}',
      '.crp-box.bad{box-shadow:0 0 0 2px #f87171;}',
      '.crp-seg{display:grid;grid-template-columns:1fr 1fr;gap:8px;}',
      '.crp-seg button{padding:9px;border-radius:11px;border:1px solid #e2e8f0;background:#fff;color:#475569;font-size:12.5px;font-weight:800;cursor:pointer;}',
      '.crp-seg button.on{background:#2563eb;border-color:#2563eb;color:#fff;}',
      '.crp-count{margin:10px 0 0;font-size:12.5px;font-weight:800;color:#334155;}',
      '.crp-warn{margin:4px 0 0;font-size:11.5px;font-weight:600;color:#b45309;}',
      '.crp-err{margin:4px 0 0;font-size:11.5px;font-weight:700;color:#b91c1c;}',
      '.crp-fs{display:flex;align-items:center;gap:8px;}',
      '.crp-fs button{width:32px;height:32px;border-radius:50%;border:1px solid #e2e8f0;background:#fff;font-size:16px;font-weight:800;color:#334155;cursor:pointer;}',
      '.crp-fs button:disabled{opacity:.4;}',
      '.crp-fs span{min-width:2rem;text-align:center;font-size:14px;font-weight:800;}',
      '.crp-acts{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:16px;}',
      '.crp-acts button{padding:12px 8px;border-radius:15px;border:none;color:#fff;font-size:13px;font-weight:800;cursor:pointer;}',
      '.crp-acts button:disabled{opacity:.4;cursor:default;}',
      '.crp-csv{background:#059669;}.crp-xls{background:#15803d;}.crp-pdf{background:#dc2626;}.crp-wa{background:#25D366;}',
      '.crp-note{font-size:10.5px;font-weight:600;color:#94a3b8;margin:10px 0 0;line-height:1.4;}',
      '.crp-bind{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:9px;}',
      '.crp-bind span{font-size:11.5px;font-weight:700;color:#475569;}',
      '.crp-bind input{width:4.6rem;padding:6px;border:1px solid #e2e8f0;border-radius:9px;font-size:14px;text-align:center;}'
    ].join('\n');
    document.head.appendChild(st);
  }
  function ensureModal() {
    var m = $('crpModal'); if (m) return m;
    css();
    m = document.createElement('div'); m.id = 'crpModal'; m.className = 'crp-hide'; m.setAttribute('data-no-caps', '1');
    m.innerHTML = '<div id="crpBox" role="dialog" aria-modal="true"></div>';
    document.body.appendChild(m);
    m.addEventListener('mousedown', function (e) { if (e.target === m) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !m.classList.contains('crp-hide')) close(); });
    return m;
  }
  function close() { var m = $('crpModal'); if (m) m.classList.add('crp-hide'); S.seq++; }

  // the machine choices: the Machine Master + any machine found in the data, by number then name
  var MLAB = {};
  function machineOptions() {
    var seen = {}, list = [];
    function add(unit, no, name) {
      var k = machineKey(unit, no, name); if (!name && !no) return;
      if (C.allUnits && S.unit !== 'All' && unit && unit !== S.unit) return;
      if (seen[k]) return; seen[k] = 1;
      var lab = (no ? no + ' — ' : '') + (name || '') + (C.allUnits && unit ? ' (' + unit + ')' : ''); MLAB[k] = lab; list.push({ k: k, l: lab, no: no || '~', name: name || '' });
    }
    (C.machines || []).forEach(function (m) { if (C.allUnits || !m.unit || !C.profile || m.unit === C.profile.unit) add(m.unit, m.machine_no, m.machine_name); });
    S.rows.forEach(function (r) { add(r.unit, r.machine_no, machineName(r)); });
    list.sort(function (a, b) { return (a.no + '|' + a.name).localeCompare(b.no + '|' + b.name, undefined, { numeric: true, sensitivity: 'base' }); });
    return list;
  }
  function machineLabelOf(k) { return MLAB[k] || k; }

  function open(kind, ctx) {
    C = ctx || {};
    if (!C.sb) return say('Reports could not start: the page is not ready yet.', true);
    S.kind = REPORTS[kind] ? kind : 'machine';
    var doms = C.domains || ['machine'];
    S.dk = (S.kind === 'machine' || isInc()) ? 'machine' : (doms.indexOf(C.domain) >= 0 ? C.domain : doms[0]);
    S.from = monthStart(0); S.to = today();
    S.unit = C.allUnits && C.unitDefault && (C.units || []).some(function (u) { return u.code === C.unitDefault; }) ? C.unitDefault : 'All';
    S.machine = ''; S.status = {}; STATUS.forEach(function (s) { S.status[s.k] = true; });
    S.fs = FS_DEF; S.orient = ''; S.bind = BIND_DEF; S.cols = {}; colsOf().forEach(function (c) { S.cols[c.k] = !!c.on; });
    S.rows = []; S.mi = {}; S.err = '';
    var m = ensureModal(); m.classList.remove('crp-hide');
    paint();
    reload();
  }
  function paint() {
    var R = REPORTS[S.kind], doms = C.domains || ['machine'];
    var scope = '';
    try { scope = C.roleIn(S.dk) === 'User' ? 'your own complaints' : (C.allUnits ? 'every unit you can see' : 'the complaints you can see'); } catch (e) { }
    var h = '<div class="crp-hd"><div style="min-width:0"><h2>' + esc(R.title) + '</h2><p>' + esc(isInc() ? R.text + ' · ' + (C.allUnits ? 'every unit you can see' : 'your unit') : (S.dk === 'fabric' ? 'Fabric' : 'Machine') + ' Complaint register · ' + scope) + '</p></div>'
      + '<button type="button" class="crp-x" id="crpClose" aria-label="Close">×</button></div>';
    if (S.kind === 'complaints' && doms.length > 1) {
      h += '<div class="crp-sec" style="margin-top:0"><span class="crp-lbl">Register</span><div class="crp-seg">'
        + doms.map(function (k) { return '<button type="button" data-crp-dk="' + k + '" class="' + (k === S.dk ? 'on' : '') + '">' + esc(C.domainTitle ? C.domainTitle(k) : k) + '</button>'; }).join('') + '</div></div>';
    }
    h += '<div class="crp-sec"><div class="crp-grid2">'
      + '<label><span class="crp-lbl">From date (' + (isInc() ? 'entry' : 'complaint') + ')</span><input type="date" id="crpFrom" class="crp-in"></label>'
      + '<label><span class="crp-lbl">To date</span><input type="date" id="crpTo" class="crp-in"></label></div>'
      + '<div class="crp-chips" style="margin-top:8px">'
      + [['today', 'Today'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['m0', 'This month'], ['m1', 'Last month'], ['m3', 'Last 3 months']]
        .map(function (q) { return '<button type="button" class="crp-chip q" data-crp-q="' + q[0] + '">' + q[1] + '</button>'; }).join('') + '</div></div>';
    if (S.kind === 'machine' || isInc()) {
      h += '<div class="crp-sec"><span class="crp-lbl">Machine</span><select id="crpMachine" class="crp-in" data-iosdd-search><option value="">All machines</option></select></div>';
    }
    if (C.allUnits) {
      h += '<div class="crp-sec"><span class="crp-lbl">Unit</span><select id="crpUnit" class="crp-in"><option value="All">All units</option>'
        + (C.units || []).map(function (u) { return '<option value="' + esc(u.code) + '">' + esc(u.name || u.code) + '</option>'; }).join('') + '</select></div>';
    }
    if (S.kind === 'complaints') {
      h += '<div class="crp-sec"><div class="crp-row"><span class="crp-lbl" style="margin:0">Status (tap to choose, several at once)</span>'
        + '<span><button type="button" class="crp-link" id="crpStAll">All</button><button type="button" class="crp-link" id="crpStNone">None</button></span></div>'
        + '<div class="crp-chips" id="crpStatus"></div></div>';
    }
    h += '<p class="crp-count" id="crpCount"></p><p class="crp-err" id="crpErr" style="display:none"></p>'
      + '<div class="crp-sec"><div class="crp-row"><span class="crp-lbl" style="margin:0">Columns (tap to add / remove)</span><button type="button" class="crp-link" id="crpColDef">Reset</button></div>'
      + '<div class="crp-chips" id="crpCols"></div></div>'
      + '<div class="crp-sec crp-box" id="crpOrientBox"><div class="crp-row"><span class="crp-lbl" style="margin:0">PDF orientation <span style="color:#ef4444">*</span></span><span style="font-size:10.5px;font-weight:600;color:#94a3b8">choose one for PDF / WhatsApp</span></div>'
      + '<div class="crp-seg"><button type="button" data-crp-or="landscape">Landscape</button><button type="button" data-crp-or="portrait">Portrait</button></div>'
      + '<div class="crp-bind" id="crpBindRow" style="display:none"><span id="crpBindLbl"></span><span><input type="number" id="crpBind" min="' + BIND_MIN + '" max="' + BIND_MAX + '" step="0.05" inputmode="decimal"> inch</span></div></div>'
      + '<div class="crp-sec crp-box crp-row" style="margin-bottom:0"><span class="crp-lbl" style="margin:0">PDF text size</span>'
      + '<div class="crp-fs"><button type="button" id="crpFsMinus" aria-label="Smaller">−</button><span id="crpFsVal"></span><button type="button" id="crpFsPlus" aria-label="Larger">+</button></div></div>'
      + '<div class="crp-acts">'
      + '<button type="button" class="crp-csv" data-crp-do="csv">Download CSV</button>'
      + '<button type="button" class="crp-xls" data-crp-do="xlsx">Download Excel</button>'
      + '<button type="button" class="crp-pdf" data-crp-do="pdf">Download PDF</button>'
      + '<button type="button" class="crp-wa" data-crp-do="wa">Send WhatsApp</button></div>'
      + '<p class="crp-note">PDF: A4, fitted to the page width, at most ' + MAX_ROWS + ' rows a page; long text wraps and the row grows. A "+" punching mark is printed at the centre of the binding margin on every page. Hindi text prints as [Hindi] in the PDF (the PDF font has no Hindi); CSV and Excel keep it.</p>';
    $('crpBox').innerHTML = h;
    wire();
    try {   // table header colours of the PDF: white / black unless the Admin chose others (report-style.js); the colour box is for the Admin only
      if (window.SarvReportStyle && C && C.sb) {
        var u = C.sb.supabaseUrl || 'https://jdlzgjgxxjkjejkhvdij.supabase.co', k = C.sb.supabaseKey || '';
        SarvReportStyle.load(u, k);
        var acts = $('crpBox').querySelector('.crp-acts');
        if (acts && C.profile && C.profile.role === 'Admin') acts.parentNode.insertBefore(SarvReportStyle.widget('complaints', { url: u, key: k }), acts);
      }
    } catch (e) { }
  }
  function wire() {
    var B = $('crpBox');
    $('crpClose').addEventListener('click', close);
    var f = $('crpFrom'), t = $('crpTo');
    f.value = S.from; t.value = S.to;
    function dates() {
      var a = f.value || today(), b = t.value || a;
      if (b < a) { var x = a; a = b; b = x; }
      if (a !== S.from || b !== S.to) { S.from = a; S.to = b; f.value = a; t.value = b; reload(); }
    }
    ['change', 'blur'].forEach(function (ev) { f.addEventListener(ev, dates); t.addEventListener(ev, dates); });
    [].forEach.call(B.querySelectorAll('[data-crp-q]'), function (b) {
      b.addEventListener('click', function () {
        var q = b.getAttribute('data-crp-q'), a = today(), z2 = today();
        if (q === '7') a = daysAgo(6); else if (q === '30') a = daysAgo(29);
        else if (q === 'm0') a = monthStart(0); else if (q === 'm1') { a = monthStart(-1); z2 = monthEnd(-1); }
        else if (q === 'm3') a = monthStart(-2);
        f.value = a; t.value = z2; dates();
      });
    });
    [].forEach.call(B.querySelectorAll('[data-crp-dk]'), function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-crp-dk'); if (k === S.dk) return;
        S.dk = k; S.rows = []; S.mi = {}; paint(); reload();
      });
    });
    var ms = $('crpMachine');
    if (ms) ms.addEventListener('change', function () { S.machine = ms.value; count(); });
    var us = $('crpUnit');
    if (us) { us.value = S.unit; us.addEventListener('change', function () { S.unit = us.value; paintMachines(); count(); }); }
    var sa = $('crpStAll'), sn = $('crpStNone');
    if (sa) sa.addEventListener('click', function () { STATUS.forEach(function (s) { S.status[s.k] = true; }); paintStatus(); count(); });
    if (sn) sn.addEventListener('click', function () { STATUS.forEach(function (s) { S.status[s.k] = false; }); paintStatus(); count(); });
    $('crpColDef').addEventListener('click', function () { colsOf().forEach(function (c) { S.cols[c.k] = !!c.on; }); paintCols(); count(); });
    $('crpFsMinus').addEventListener('click', function () { S.fs = Math.max(FS_MIN, S.fs - 1); paintFs(); });
    $('crpFsPlus').addEventListener('click', function () { S.fs = Math.min(FS_MAX, S.fs + 1); paintFs(); });
    [].forEach.call(B.querySelectorAll('[data-crp-or]'), function (b) { b.addEventListener('click', function () { S.orient = b.getAttribute('data-crp-or'); S.bind = BIND_DEF; paintOrient(); }); });
    var bi = $('crpBind');
    bi.addEventListener('input', function () { var v = parseFloat(bi.value); if (isFinite(v)) S.bind = Math.min(BIND_MAX, Math.max(BIND_MIN, v)); });
    bi.addEventListener('change', function () { bi.value = S.bind; });
    [].forEach.call(B.querySelectorAll('[data-crp-do]'), function (b) { b.addEventListener('click', function () { run(b.getAttribute('data-crp-do')); }); });
    paintMachines(); paintStatus(); paintCols(); paintFs(); paintOrient(); count();
  }
  function paintMachines() {
    var ms = $('crpMachine'); if (!ms) return;
    var opts = machineOptions();
    if (S.machine && !opts.some(function (o) { return o.k === S.machine; })) S.machine = '';
    ms.innerHTML = '<option value="">All machines (' + opts.length + ')</option>' + opts.map(function (o) { return '<option value="' + esc(o.k) + '">' + esc(o.l) + '</option>'; }).join('');
    ms.value = S.machine;
  }
  function paintStatus() {
    var host = $('crpStatus'); if (!host) return;
    var n = {}; S.rows.forEach(function (r) { var k = stKey(r); n[k] = (n[k] || 0) + 1; });
    host.innerHTML = STATUS.map(function (s) {
      var on = !!S.status[s.k];
      return '<button type="button" class="crp-chip' + (on ? ' on' : '') + '" data-crp-st="' + s.k + '" aria-pressed="' + on + '">' + (on ? '✓ ' : '') + esc(s.l) + ' <span style="opacity:.7">' + (n[s.k] || 0) + '</span></button>';
    }).join('');
    [].forEach.call(host.querySelectorAll('[data-crp-st]'), function (b) {
      b.addEventListener('click', function () { var k = b.getAttribute('data-crp-st'); S.status[k] = !S.status[k]; paintStatus(); count(); });
    });
  }
  function paintCols() {
    var host = $('crpCols'); if (!host) return;
    host.innerHTML = colsOf().map(function (c) {
      var on = !!S.cols[c.k];
      return '<button type="button" class="crp-chip' + (on ? ' on' : '') + '" data-crp-col="' + c.k + '" aria-pressed="' + on + '">' + (on ? '✓ ' : '') + esc(headOf(c)) + '</button>';
    }).join('');
    [].forEach.call(host.querySelectorAll('[data-crp-col]'), function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-crp-col');
        if (S.cols[k] && chosenCols().length <= 1) return say('At least one column must stay selected', true);
        S.cols[k] = !S.cols[k]; paintCols(); count();
      });
    });
  }
  function paintFs() { var v = $('crpFsVal'); if (v) v.textContent = S.fs; $('crpFsMinus').disabled = S.fs <= FS_MIN; $('crpFsPlus').disabled = S.fs >= FS_MAX; }
  function paintOrient() {
    [].forEach.call(document.querySelectorAll('#crpBox [data-crp-or]'), function (b) { b.className = b.getAttribute('data-crp-or') === S.orient ? 'on' : ''; });
    var row = $('crpBindRow'), lbl = $('crpBindLbl'), inp = $('crpBind');
    row.style.display = S.orient ? '' : 'none';
    if (S.orient) { lbl.textContent = S.orient === 'landscape' ? 'Top margin (punching side)' : 'Left margin (punching side)'; inp.value = S.bind; }
    $('crpOrientBox').classList.remove('bad');
  }
  function count() {
    var c = $('crpCount'), e = $('crpErr'); if (!c) return;
    var n = S.loading ? null : filtered().length, k = chosenCols().length;
    c.textContent = S.loading ? 'Reading the ' + (isInc() ? 'entries' : 'complaints') + '...' : n + ' ' + noun(n) + ' · ' + dmy(S.from) + (S.to !== S.from ? ' to ' + dmy(S.to) : '') + ' · ' + k + ' column' + (k === 1 ? '' : 's');
    e.style.display = S.err ? '' : 'none'; e.textContent = S.err ? 'Could not read the ' + (isInc() ? 'entries' : 'complaints') + ': ' + S.err : '';
    [].forEach.call(document.querySelectorAll('#crpBox [data-crp-do]'), function (b) { b.disabled = S.loading || S.busy || !n; });
  }
  async function reload() {
    var my = ++S.seq;
    S.loading = true; S.err = ''; count();
    try {
      var d = await loadData();
      if (my !== S.seq) return;
      S.rows = d.rows; S.mi = d.mi;
    } catch (e) {
      if (my !== S.seq) return;
      S.rows = []; S.mi = {}; S.err = (e && (e.message || e.details)) || String(e);
    }
    S.loading = false;
    paintMachines(); paintStatus(); count();
  }

  async function run(kind) {
    if (S.busy || S.loading) return;
    var cols = chosenCols(), list = filtered();
    if (!cols.length) return say('Choose at least one column', true);
    if (!list.length) return say('No ' + (isInc() ? 'entries' : 'complaints') + ' for these filters', true);
    if ((kind === 'pdf' || kind === 'wa') && S.orient !== 'landscape' && S.orient !== 'portrait') {
      var ob = $('crpOrientBox'); if (ob) { ob.classList.add('bad'); if (ob.scrollIntoView) ob.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      return say('Choose Landscape or Portrait first', true);
    }
    S.busy = true; count();
    try {
      var rows = matrix(list, cols);
      if (kind === 'csv') { save(new Blob([makeCsv(cols, rows)], { type: 'text/csv;charset=utf-8' }), baseName('csv')); say('CSV downloaded (' + rows.length + ' ' + noun(rows.length) + ')'); }
      else if (kind === 'xlsx') {
        xlsFallback = false;
        var xb = await makeXlsx(cols, rows);
        save(xb, baseName(xlsFallback ? 'xls' : 'xlsx'));
        say(xlsFallback ? 'Excel sheet downloaded (offline format .xls, Excel may ask to confirm)' : 'Excel downloaded (' + rows.length + ' ' + noun(rows.length) + ')');
      } else {
        await pdfReady();
        hindiHits = 0;
        var sub = dmy(S.from) + (S.to !== S.from ? ' to ' + dmy(S.to) : '') + ' · ' + filterLine() + ' · ' + rows.length + ' ' + noun(rows.length);
        var p = makePdf(cols, rows, S.fs, S.orient, S.bind, 'SARV INDIA · ' + reportTitle(), sub), name = baseName('pdf');
        var hn = hindiHits ? ' · ' + hindiHits + ' Hindi text(s) printed as [Hindi], see CSV / Excel' : '';
        if (kind === 'pdf') { save(p.blob, name); say('PDF downloaded · ' + S.orient + ' · ' + p.pages + ' page' + (p.pages === 1 ? '' : 's') + hn); }
        else await sendWhatsApp(p.blob, name, rows.length);
      }
    } catch (e) {
      say('Not done: ' + (e && e.message ? e.message : e), true);
    } finally { S.busy = false; count(); }
  }
  async function sendWhatsApp(blob, name, n) {
    var text = 'SARV INDIA · ' + reportTitle() + ' · ' + dmy(S.from) + (S.to !== S.from ? ' to ' + dmy(S.to) : '') + ' · ' + n + ' ' + noun(n) + (who() ? ' · ' + who() : '');
    try {
      var file = new File([blob], name, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name, text: text });
        say('Choose WhatsApp in the share list');
        return;
      }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    save(blob, name);
    say('PDF downloaded. WhatsApp opens: attach the file there.');
    setTimeout(function () { window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank'); }, 700);
  }

  window.CmpReports = {
    open: open, close: close,
    // for tests
    _state: S, _stKey: stKey, _delayOf: delayOf, _hoursRequired: hoursRequired, _miText: miText, _filtered: filtered, _matrix: matrix,
    _setCtx: function (c) { C = c; }, _makePdf: makePdf, _pdfText: pdfText, MCOLS: MCOLS, CCOLS: CCOLS, INCOLS: INCOLS
  };
})();
