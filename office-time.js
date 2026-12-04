/* office-time.js  (2026-12-04)
   ONE rule for "late" in every app: time counts only while the person's office
   is open. Set in Task Manager › 11. Leave / Holiday › Office Timing and kept in
   tm_settings 'office_hours' (sql/OFFICE_TIME_MIGRATION.sql):
     company:   {days: {"0".."6": {on, from "HH:MM", to, lunchFrom?, lunchTo?}}}, 0 = Sunday
     users:     {EMP_CODE: {days}}    a person's own shift, replaces the company week
     applyFrom: "YYYY-MM-DD"          before it the old 24-hour count stays (applies())
   A day is closed for a person when its weekday is off, or a Leave / Holiday /
   Emergency (any kind) is marked for all employees ('*') or for that person.
   All times are India time (UTC+5:30, no daylight saving).

   The SAME rule is office_secs_ in SQL (Field Boy purchase score); one set of test
   vectors runs against both, so KEEP THE TWO IN STEP.

   API (window.OfficeTime):
     load(fetcher)      fetcher() → the tm_office_hours_get answer {success, cfg, offs, cmpEmp};
                        read once per 10 minutes, a device copy (localStorage) opens it offline
     use(answer)        the same, from an answer the page already has
     ready              true once settings are in; before that every call answers the 24-hour value
     ms(emp, a, b)      office milliseconds of `emp` between a and b (Date / ms / ISO text)
     add(emp, a, ms)    the moment `ms` office milliseconds after a
     days(emp, a, b)    office DAYS of `emp` that have started between a and b (a day counts once
                        any of its office minutes has passed)
     isOpen(emp, t)     is the office of `emp` open at t
     applies(ymd)       office time is used for a task / complaint / step dated ymd
     empOfCmp(id)       a complaint profile id → Emp Code (null when unknown)
   Day-offs are read for today − 60 to today + 60; outside that span a day counts as a normal day. */
(function () {
  'use strict';
  var KEY = 'sarv_office_time_v1', TTL = 10 * 60 * 1000, IST = 19800000, DAY = 86400000, MAXD = 400;
  var DEF = { '0': { on: false, from: '09:00', to: '19:00' } };
  for (var i = 1; i <= 6; i++) DEF[String(i)] = { on: true, from: '09:00', to: '19:00' };

  var S = { cfg: null, offs: {}, cmp: {}, at: 0, pending: null };
  var OT = { ready: false };

  function toMs(v) { if (v instanceof Date) return v.getTime(); if (typeof v === 'number') return v; var t = Date.parse(v); return isNaN(t) ? NaN : t; }
  function up(e) { return String(e == null ? '' : e).trim().toUpperCase(); }
  function hm(t) { var m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '')); return m ? (+m[1]) * 3600000 + (+m[2]) * 60000 : null; }
  // India-time date of a moment: its day start (as a UTC ms) and its key "YYYY-MM-DD" and weekday
  function dayStart(ms) { return Math.floor((ms + IST) / DAY) * DAY - IST; }
  function dayInfo(ds) { var d = new Date(ds + IST); return { key: d.toISOString().slice(0, 10), dow: d.getUTCDay() }; }

  function weekOf(emp) {
    var c = S.cfg || {}, k = up(emp);
    if (k && c.users && c.users[k] && c.users[k].days) return c.users[k].days;
    if (c.company && c.company.days) return c.company.days;
    if (c.days) return c.days;
    return DEF;
  }
  function closed(emp, key) { return !!(S.offs['*|' + key] || (up(emp) && S.offs[up(emp) + '|' + key])); }
  // The open pieces of one India day (start of day ds) for emp: [[from, to], ...] in ms, lunch taken out.
  function segs(emp, ds) {
    var inf = dayInfo(ds), d = weekOf(emp)[String(inf.dow)];
    if (!d || !d.on || closed(emp, inf.key)) return [];
    var f = hm(d.from), t = hm(d.to); if (f == null || t == null || f >= t) return [];
    var lf = hm(d.lunchFrom), lt = hm(d.lunchTo);
    if (lf != null && lt != null && lf < lt) {
      var out = [];
      if (Math.min(lf, t) > f) out.push([ds + f, ds + Math.min(lf, t)]);
      if (t > Math.max(lt, f)) out.push([ds + Math.max(lt, f), ds + t]);
      return out;
    }
    return [[ds + f, ds + t]];
  }

  OT.ms = function (emp, a, b) {
    a = toMs(a); b = toMs(b);
    if (!(b > a)) return 0;
    if (!OT.ready) return b - a;
    var s = 0, d = dayStart(a), last = dayStart(b);
    if ((last - d) / DAY > MAXD) d = last - MAXD * DAY;
    for (; d <= last; d += DAY) segs(emp, d).forEach(function (g) { s += Math.max(0, Math.min(g[1], b) - Math.max(g[0], a)); });
    return s;
  };
  OT.add = function (emp, a, ms) {
    a = toMs(a);
    if (!(ms > 0)) return new Date(a);
    if (!OT.ready) return new Date(a + ms);
    var left = ms, d = dayStart(a);
    for (var n = 0; n <= MAXD; n++, d += DAY) {
      var g = segs(emp, d);
      for (var j = 0; j < g.length; j++) {
        var from = Math.max(g[j][0], a), room = g[j][1] - from;
        if (room <= 0) continue;
        if (left <= room) return new Date(from + left);
        left -= room;
      }
    }
    return new Date(a + ms);   // no office time for 400 days: plain time
  };
  OT.days = function (emp, a, b) {
    a = toMs(a); b = toMs(b);
    if (!(b > a)) return 0;
    if (!OT.ready) return Math.ceil((b - a) / DAY);
    var n = 0, d = dayStart(a), last = dayStart(b);
    if ((last - d) / DAY > MAXD) d = last - MAXD * DAY;
    for (; d <= last; d += DAY) {
      if (segs(emp, d).some(function (g) { return Math.min(g[1], b) > Math.max(g[0], a); })) n++;
    }
    return n;
  };
  OT.isOpen = function (emp, t) { t = toMs(t); return OT.ready ? OT.ms(emp, t - 1000, t) > 0 : true; };
  OT.applies = function (ymd) { var af = S.cfg && S.cfg.applyFrom; return !!(OT.ready && af && String(ymd || '') >= af); };
  OT.empOfCmp = function (id) { return (id && S.cmp[id]) || null; };
  OT.cfg = function () { return S.cfg; };
  /* The COMPANY week in the FMS engine's shape {open, close, lunchStart, lunchEnd, weeklyOff, holidays}
     (fms-core.js calendar()): one window for every working day = the first open day from Monday on;
     weekly off = the closed weekdays; holidays = the all-employee day-offs ('*'). null until the
     settings were saved once (applyFrom), so FMS keeps its own calendar till then. The FMS engine
     has one calendar for everybody, so a person's own week is not used there. */
  OT.companyCalendar = function () {
    if (!OT.ready || !S.cfg || !S.cfg.applyFrom) return null;
    var wk = (S.cfg.company && S.cfg.company.days) || S.cfg.days || DEF, first = null, off = [];
    [1, 2, 3, 4, 5, 6, 0].forEach(function (k) { var d = wk[String(k)]; if (d && d.on) { if (!first) first = d; } else off.push(k); });
    if (!first) return null;
    var lunch = first.lunchFrom && first.lunchTo;
    return { open: first.from, close: first.to, lunchStart: lunch ? first.lunchFrom : first.to, lunchEnd: lunch ? first.lunchTo : first.to,
             weeklyOff: off.sort(), holidays: Object.keys(S.offs).filter(function (k) { return k.indexOf('*|') === 0; }).map(function (k) { return k.slice(2); }),
             fromOffice: true };
  };

  OT.use = function (ans) {
    if (!ans || ans.success === false || !ans.cfg) return false;
    S.cfg = ans.cfg; S.offs = {}; S.cmp = ans.cmpEmp || {};
    (ans.offs || []).forEach(function (o) { if (o && o.date) S.offs[up(o.emp) + '|' + String(o.date).slice(0, 10)] = o.kind || 'OFF'; });
    OT.ready = true;
    return true;
  };
  function readCopy() { try { var x = JSON.parse(localStorage.getItem(KEY) || 'null'); return x && x.ans ? x : null; } catch (e) { return null; } }
  function keepCopy(ans) { try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), ans: ans })); } catch (e) { } }
  // One read per 10 minutes; the device copy is used at once and refreshed when it is old.
  OT.load = function (fetcher) {
    var copy = readCopy();
    if (copy && !OT.ready) OT.use(copy.ans);
    if (copy && Date.now() - copy.at < TTL) { S.at = copy.at; return Promise.resolve(OT.ready); }
    if (S.pending) return S.pending;
    S.pending = Promise.resolve().then(fetcher).then(function (ans) {
      if (ans && ans.success !== false && ans.cfg) { OT.use(ans); keepCopy(ans); S.at = Date.now(); }
      return OT.ready;
    }).catch(function () { return OT.ready; }).then(function (r) { S.pending = null; return r; });
    return S.pending;
  };

  window.OfficeTime = OT;
})();
