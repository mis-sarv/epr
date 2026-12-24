/* ═══ CALCULATOR POPUP (2026-12-22) ═══
   F10 on any page (the ERP, every external app) opens / closes a small calculator that floats over the page and can be
   dragged by its title bar (mouse, finger or pen; it stays inside the screen, the place is remembered per device).
   F10 itself is caught by a small block in offline-sync.js (first script of every page) which loads THIS file on first use;
   an ERP panel (iframe) opens it in the top window, so it floats over the whole ERP.
   ALWAYS CORRECT: the arithmetic is EXACT. Every number is a fraction of two BigInts (0.1 + 0.2 is exactly 0.3, 1 / 3 * 3 is
   exactly 1), only the DISPLAY is rounded (up to 12 decimals, half away from zero, trailing zeros dropped), so there is no
   floating-point error anywhere and a long number never turns into 1e+21. Operators + - × ÷ with the usual order, ( ), unary
   minus and %. % rule: "200 + 10%" = 220 and "200 - 10%" = 180 (a percentage of the left side, like a desk calculator),
   "50%" alone, "200 × 10%" or "10% of" style = x / 100.
   Keys while the calculator has the cursor: 0-9 . + - * / x ( ) %, Enter or = (result), Backspace, Delete / Esc-C (clear), Esc closes.
   GST button (under =): amount WITH GST + rate (0 / 0.25 / 3 / 5 / 12 / 18 / 28 / 40 %) -> GST value and amount WITHOUT GST, to the paisa, exact (gstSplit).
   Avg Wt/pcs button (beside GST): total weight and total pcs -> per pcs weight (exact division, shown to 4 decimals, the 12-decimal value under it).
   Date diff button (2026-12-24): Start and End date & time (End = Now by default, running) -> days + hours + minutes + seconds, the calendar
   count (years, months, days ...) and the total in Years / Months / Weeks / Days / Hours / Minutes / Seconds (dtDiff, exact; see there).
   A result can be copied; the last 8 results are listed (tap one to use it). The big result is shown in Indian grouping (12,34,567.89).
   Opt out: localStorage sarv_calc = 0. Console: sarvCalc.toggle() / open() / close().  Also exported for tests (module.exports). */
(function (root) {
  'use strict';

  /* ── exact arithmetic: a number is {n: BigInt, d: BigInt > 0}, always reduced ── */
  var B0 = BigInt(0), B1 = BigInt(1), B10 = BigInt(10);
  function babs(x) { return x < B0 ? -x : x; }
  function gcd(a, b) { a = babs(a); b = babs(b); while (b) { var t = a % b; a = b; b = t; } return a || B1; }
  function mk(n, d) {
    if (d === B0) throw new Error('DIV0');
    if (d < B0) { n = -n; d = -d; }
    var g = gcd(n, d); return { n: n / g, d: d / g };
  }
  var add = function (a, b) { return mk(a.n * b.d + b.n * a.d, a.d * b.d); };
  var sub = function (a, b) { return mk(a.n * b.d - b.n * a.d, a.d * b.d); };
  var mul = function (a, b) { return mk(a.n * b.n, a.d * b.d); };
  var div = function (a, b) { if (b.n === B0) throw new Error('DIV0'); return mk(a.n * b.d, a.d * b.n); };
  var neg = function (a) { return { n: -a.n, d: a.d }; };
  var HUNDRED = mk(BigInt(100), B1);

  // "1234.5600" -> exact fraction
  function parseNum(s) {
    var m = /^(\d*)(?:\.(\d*))?$/.exec(s);
    if (!m || (m[1] === '' && (m[2] === undefined || m[2] === ''))) throw new Error('SYNTAX');
    var ip = m[1] || '0', fp = m[2] || '';
    if (ip.length + fp.length > 60) throw new Error('TOOBIG');
    return mk(BigInt(ip + fp), B10 ** BigInt(fp.length));
  }

  /* ── tokens ── */
  function tokenize(src) {
    var s = String(src == null ? '' : src).replace(/[\s,]/g, '').replace(/[×xX*]/g, '*').replace(/[÷\/]/g, '/').replace(/[−–—]/g, '-');
    var out = [], i = 0;
    while (i < s.length) {
      var c = s[i];
      if (/[0-9.]/.test(c)) { var j = i; while (j < s.length && /[0-9.]/.test(s[j])) j++; out.push({ t: 'num', v: parseNum(s.slice(i, j)) }); i = j; continue; }
      if ('+-*/()%'.indexOf(c) >= 0) { out.push({ t: c }); i++; continue; }
      throw new Error('SYNTAX');
    }
    return out;
  }

  /* ── grammar:  expr = term (('+'|'-') term)* ;  term = unary (('*'|'/') unary)* ;  unary = '-' unary | postfix ;  postfix = atom '%'* ;  atom = num | '(' expr ')'
     "a + b%" / "a - b%" : b% means b percent OF a (the running total on the left) */
  function evaluate(src) {
    var tk = tokenize(src), p = 0;
    if (!tk.length) throw new Error('EMPTY');
    var peek = function () { return tk[p] ? tk[p].t : null; };
    function expr() {
      var l = term(); l = l.v || l;                 // a lone "10%" on the left is just 0.1
      while (peek() === '+' || peek() === '-') {
        var op = tk[p++].t, r = term();
        if (r.pct) r = mul(l, r.v);              // a + b%  ->  a + a * b / 100
        else r = r.v || r;
        l = op === '+' ? add(l, r) : sub(l, r);
      }
      return l.v || l;
    }
    function term() {
      var l = unary();
      while (peek() === '*' || peek() === '/') {
        var op = tk[p++].t, r = unary();
        var lv = l.v || l, rv = r.v || r;        // a plain percentage in a product is just x / 100
        l = op === '*' ? mul(lv, rv) : div(lv, rv);
      }
      return l;
    }
    function unary() {
      if (peek() === '-') { p++; var u = unary(); return neg(u.v || u); }
      if (peek() === '+') { p++; var w = unary(); return w.v || w; }
      return postfix();
    }
    function postfix() {
      var a = atom(), k = 0;
      while (peek() === '%') { p++; k++; }
      if (!k) return a;
      var v = a; for (var i = 0; i < k; i++) v = div(v, HUNDRED);
      return k === 1 ? { pct: true, v: v } : v;  // only a single % can be "of the left side"
    }
    function atom() {
      var t = tk[p];
      if (!t) throw new Error('INCOMPLETE');
      if (t.t === 'num') { p++; return t.v; }
      if (t.t === '(') { p++; var v = expr(); if (peek() !== ')') throw new Error('INCOMPLETE'); p++; return v; }
      throw new Error('SYNTAX');
    }
    var res = expr();
    if (p < tk.length) throw new Error('SYNTAX');
    return res.v || res;
  }

  /* ── display: up to `dec` decimals, half away from zero, trailing zeros dropped; Indian grouping for the big number ── */
  function toPlain(r, dec) {
    dec = dec == null ? 12 : dec;
    var sign = r.n < B0 ? '-' : '', n = babs(r.n), scale = B10 ** BigInt(dec);
    var q = (n * scale * BigInt(2) + r.d) / (r.d * BigInt(2));      // round half up of n * scale / d
    var s = q.toString();
    if (dec) { while (s.length <= dec) s = '0' + s; }
    var ip = dec ? s.slice(0, s.length - dec) : s, fp = dec ? s.slice(s.length - dec).replace(/0+$/, '') : '';
    if (!/[1-9]/.test(ip + fp)) sign = '';                          // -0 is 0
    return sign + ip + (fp ? '.' + fp : '');
  }
  function groupIndian(plain) {
    var m = /^(-?)(\d+)(\.\d+)?$/.exec(plain); if (!m) return plain;
    var ip = m[2], last3 = ip.slice(-3), rest = ip.slice(0, -3);
    if (rest) rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',';
    return m[1] + rest + last3 + (m[3] || '');
  }
  var ERR = { DIV0: 'Cannot divide by zero', SYNTAX: 'Check the expression', INCOMPLETE: 'Incomplete', EMPTY: '', TOOBIG: 'Number too big' };
  function calc(src) {      // {ok, plain, text} or {ok:false, error}
    try { var r = evaluate(src), p = toPlain(r, 12); return { ok: true, plain: p, text: groupIndian(p), exact: r }; }
    catch (e) { return { ok: false, error: ERR[e.message] != null ? ERR[e.message] : 'Check the expression', code: e.message }; }
  }

  /* GST: amount WITH gst + rate -> without-gst amount and the gst value, exact fractions, shown to 2 decimals (paise).
     without = with x 100 / (100 + rate), rounded half away from zero to 2 decimals; gst = with - without, so the two always add up to the amount. */
  var GST_SLABS = ['0', '0.25', '3', '5', '12', '18', '28', '40'];
  function round2(r) {
    var sign = r.n < B0 ? -B1 : B1, n = babs(r.n), q = (n * BigInt(200) + r.d) / (r.d * BigInt(2));
    return mk(sign * q, BigInt(100));
  }
  function fix2(r) {
    var neg_ = r.n < B0, n = babs(r.n), q = (n * BigInt(200) + r.d) / (r.d * BigInt(2)), s = q.toString();
    while (s.length < 3) s = '0' + s;
    var out = s.slice(0, -2) + '.' + s.slice(-2);
    return (neg_ && q !== B0 ? '-' : '') + out;
  }
  function gstSplit(withSrc, pctSrc) {   // {ok, withText, without, gst, ...} (plain 2-decimal strings) or {ok:false, error}
    try {
      var w = evaluate(withSrc), g = parseNum(String(pctSrc == null ? '' : pctSrc).trim() || '0');
      var wo = round2(div(mul(w, HUNDRED), add(HUNDRED, g))), gv = sub(w, wo);
      return { ok: true, withAmt: fix2(w), without: fix2(wo), gst: fix2(gv) };
    } catch (e) { return { ok: false, error: ERR[e.message] != null ? ERR[e.message] : 'Check the amount', code: e.message }; }
  }

  /* Avg weight per piece = total weight / total pcs, exact; shown to 4 decimals (the full 12-decimal value is also given) */
  function avgSplit(wSrc, pSrc) {
    try {
      var w = evaluate(wSrc), p = evaluate(pSrc);
      if (p.n === B0) throw new Error('PCS0');
      if (p.n < B0 || w.n < B0) throw new Error('NEG');
      var a = div(w, p);
      return { ok: true, avg: toPlain(a, 4), exact: toPlain(a, 12) };
    } catch (e) { return { ok: false, error: e.message === 'PCS0' ? 'Total pcs cannot be zero' : e.message === 'NEG' ? 'Weight and pcs must be positive' : (ERR[e.message] != null ? ERR[e.message] : 'Check the numbers'), code: e.message }; }
  }

  /* ── DATE & TIME DIFFERENCE (2026-12-24, the "Date diff" button) ──────────────────────────────────────────────────────
     Start and End are LOCAL date & time (the phone / PC clock), to the second (milliseconds dropped, so "Now" and a typed time
     agree). End before Start = the same figures with a minus sign (neg). Every total is an EXACT fraction (BigInt), ROUNDED at the
     end only: years / months / weeks / days / hours / minutes to 2 decimals, seconds to 6 (DT_DEC), so nothing is lost to floating point:
       elapsed   = the real time between the two moments: days, remaining hours, minutes, seconds (1 day = 24 h);
       seconds / minutes / hours / days / weeks total = elapsed ÷ the unit (fixed lengths);
       months / years total = CALENDAR months / years: the whole months that fit (a month later is the same day of the month,
         or that month's last day when it is shorter: 31 Jan + 1 month = 28 / 29 Feb), plus the part of the next month that has
         passed (its own length, 28-31 days), so 15 Jan → 15 Mar is exactly 2 months and leap years count right;
       calendar  = years, months, days, hours, minutes, seconds of that same calendar count (like an age).
     A new unit = one DT_UNITS row (+ its rule in dtTotal_). */
  var DT_UNITS = [['years', 'Years'], ['months', 'Months'], ['weeks', 'Weeks'], ['days', 'Days'], ['hours', 'Hours'], ['minutes', 'Minutes'], ['seconds', 'Seconds']];
  var DT_MS = { seconds: 1000, minutes: 60000, hours: 3600000, days: 86400000, weeks: 604800000 };
  // decimals each total is ROUNDED to (half away from zero, trailing zeros dropped); a unit not listed = 6
  var DT_DEC = { years: 2, months: 2, weeks: 2, days: 2, hours: 2, minutes: 2, seconds: 6 };
  /* SHORT FORM (2026-12-24): a total of these units with MORE THAN 6 digits (before + after the point) is SHOWN in thousands,
     "1234.57K" = 1,234,570 (rounded to 2 decimals from the exact fraction). Only the display: Copy and "Use in the calculator"
     take the full number, which is also shown under the total. */
  var DT_K_UNITS = ['days', 'hours', 'minutes', 'seconds'], DT_K_DIGITS = 6;
  function dtDigits_(t) { return String(t).replace(/[^0-9]/g, '').length; }
  function dtDaysIn_(y, m) { return new Date(y, m + 1, 0).getDate(); }
  function dtAddMonths_(d, n) {
    var m = d.getMonth() + n, ty = d.getFullYear() + Math.floor(m / 12), tm = ((m % 12) + 12) % 12;
    return new Date(ty, tm, Math.min(d.getDate(), dtDaysIn_(ty, tm)), d.getHours(), d.getMinutes(), d.getSeconds(), 0);
  }
  // 'YYYY-MM-DDTHH:MM[:SS]' (a datetime-local value, also with a space) or a Date -> a local Date to the second, else null
  function dtParse(v) {
    if (v instanceof Date) { if (isNaN(v.getTime())) return null; var c = new Date(v.getTime()); c.setMilliseconds(0); return c; }
    var m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(String(v == null ? '' : v).trim());
    if (!m) return null;
    var Y = +m[1], M = +m[2] - 1, D = +m[3], h = +(m[4] || 0), mi = +(m[5] || 0), se = +(m[6] || 0);
    if (h > 23 || mi > 59 || se > 59) return null;
    var d = new Date(Y, M, D, h, mi, se, 0);
    if (d.getFullYear() !== Y || d.getMonth() !== M || d.getDate() !== D) return null;   // 31 Feb etc.
    return d;
  }
  function dtFix_(n) { return String(n).length < 2 ? '0' + n : String(n); }
  function dtValue(d) { return d.getFullYear() + '-' + dtFix_(d.getMonth() + 1) + '-' + dtFix_(d.getDate()) + 'T' + dtFix_(d.getHours()) + ':' + dtFix_(d.getMinutes()) + ':' + dtFix_(d.getSeconds()); }
  function dtDiff(startV, endV) {
    var s = dtParse(startV), e = dtParse(endV);
    if (!s) return { ok: false, error: 'Choose the Start date & time' };
    if (!e) return { ok: false, error: 'Choose the End date & time' };
    var neg = e.getTime() < s.getTime();
    if (neg) { var t = s; s = e; e = t; }
    var ms = e.getTime() - s.getTime(), sec = Math.round(ms / 1000);
    // whole calendar months that fit, then the part of the next month
    var n = (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth());
    while (n > 0 && dtAddMonths_(s, n).getTime() > e.getTime()) n--;
    while (dtAddMonths_(s, n + 1).getTime() <= e.getTime()) n++;
    var mA = dtAddMonths_(s, n), mB = dtAddMonths_(s, n + 1), Yr = Math.floor(n / 12), yA = dtAddMonths_(s, 12 * Yr), yB = dtAddMonths_(s, 12 * Yr + 12);
    var big = function (x) { return BigInt(Math.round(x)); };
    var fr = {
      months: mk(big(n) * big(mB - mA) + big(e - mA), big(mB - mA)),
      years: mk(big(Yr) * big(yB - yA) + big(e - yA), big(yB - yA))
    };
    Object.keys(DT_MS).forEach(function (u) { fr[u] = mk(big(ms), big(DT_MS[u])); });
    var rest = Math.round((e - mA) / 1000);   // what the whole months leave, in seconds
    // DIFFERENCE WITH YEARS (2026-12-24): the whole calendar years, then the rest as days + h + m + s (a day = 24 h)
    var restY = Math.round((e - yA) / 1000);
    var totals = {};
    var shows = {};
    DT_UNITS.forEach(function (u) {
      var f = fr[u[0]], tx = toPlain(f, DT_DEC[u[0]] != null ? DT_DEC[u[0]] : 6), sg = neg && /[1-9]/.test(tx) ? '-' : '';
      totals[u[0]] = sg + tx;
      shows[u[0]] = DT_K_UNITS.indexOf(u[0]) >= 0 && dtDigits_(tx) > DT_K_DIGITS ? sg + groupIndian(toPlain(mk(f.n, f.d * BigInt(1000)), 2)) + 'K' : sg + groupIndian(tx);
    });
    return { ok: true, neg: neg, totalSeconds: neg ? -sec : sec,
      days: Math.floor(sec / 86400), hours: Math.floor(sec % 86400 / 3600), minutes: Math.floor(sec % 3600 / 60), seconds: sec % 60,
      ydhms: { years: Yr, days: Math.floor(restY / 86400), hours: Math.floor(restY % 86400 / 3600), minutes: Math.floor(restY % 3600 / 60), seconds: restY % 60 },
      cal: { years: Yr, months: n % 12, days: Math.floor(rest / 86400), hours: Math.floor(rest % 86400 / 3600), minutes: Math.floor(rest % 3600 / 60), seconds: rest % 60 },
      totals: totals, shows: shows };
  }

  var api = { dtDiff: dtDiff, dtParse: dtParse, dtValue: dtValue, DT_UNITS: DT_UNITS, avgSplit: avgSplit, gstSplit: gstSplit, GST_SLABS: GST_SLABS, fix2: fix2, evaluate: evaluate, calc: calc, toPlain: toPlain, groupIndian: groupIndian, tokenize: tokenize };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SarvCalcMath = api;

  /* ═════════ the popup (browser only) ═════════ */
  if (typeof document === 'undefined') return;
  if (root.sarvCalc) return;
  var POS_KEY = 'sarv_calc_pos_v1', HIST_KEY = 'sarv_calc_hist_v1';
  var ov = null, inp, resEl, preEl, histEl, hist = [];
  function ls(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lset(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }

  function css() {
    if (document.getElementById('sarvCalcCss')) return;
    var s = document.createElement('style'); s.id = 'sarvCalcCss';
    s.textContent =
      '#sarvCalc{position:fixed;z-index:2147483000;width:292px;max-width:calc(100vw - 12px);box-sizing:border-box;background:#1c1c1e;color:#fff;border-radius:18px;box-shadow:0 18px 50px rgba(0,0,0,.45),0 0 0 1px rgba(255,255,255,.08);font:14px/1.2 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;user-select:none;-webkit-user-select:none;touch-action:none;overflow:hidden}'
      + '#sarvCalc *{box-sizing:border-box;font-family:inherit}'
      + '#sarvCalc .cl-h{display:flex;align-items:center;gap:8px;padding:8px 8px 8px 14px;background:#2c2c2e;cursor:move;touch-action:none}'
      + '#sarvCalc .cl-t{flex:1;font-size:12.5px;font-weight:700;letter-spacing:.3px;color:#d1d1d6}'
      + '#sarvCalc .cl-hb{width:28px;height:28px;border:0;border-radius:50%;background:#3a3a3c;color:#fff;font-size:15px;line-height:1;cursor:pointer;padding:0;display:flex;align-items:center;justify-content:center}'
      + '#sarvCalc .cl-hb:hover{background:#48484a}'
      + '#sarvCalc .cl-d{padding:10px 14px 6px;text-align:right}'
      + '#sarvCalc .cl-in{width:100%;border:0;outline:0;background:transparent;color:#a1a1a6;font-size:16px;text-align:right;padding:2px 0;user-select:text;-webkit-user-select:text;touch-action:auto}'
      + '#sarvCalc .cl-pre{min-height:14px;font-size:11.5px;color:#8e8e93;margin-top:1px}'
      + '#sarvCalc .cl-res{font-size:34px;font-weight:300;line-height:1.15;color:#fff;word-break:break-all;margin-top:2px;min-height:40px}'
      + '#sarvCalc .cl-res.err{font-size:15px;color:#ff9f0a;font-weight:600;padding-top:12px}'
      + '#sarvCalc .cl-g{display:grid;grid-template-columns:repeat(4,1fr);gap:7px;padding:6px 10px 10px}'
      + '#sarvCalc .cl-g button{height:46px;border:0;border-radius:23px;background:#505052;color:#fff;font-size:20px;cursor:pointer;padding:0;-webkit-tap-highlight-color:transparent}'
      + '#sarvCalc .cl-g button:active{filter:brightness(1.4)}'
      + '#sarvCalc .cl-g button.fn{background:#a5a5a7;color:#000;font-size:17px}'
      + '#sarvCalc .cl-g button.op{background:#ff9f0a;color:#fff;font-size:24px}'
      + '#sarvCalc .cl-g button.eq{background:#30d158;color:#fff;font-size:24px}'
      + '#sarvCalc .cl-g button.z{grid-column:span 1}'
      + '#sarvCalc .cl-ft{display:flex;gap:6px;padding:0 10px 10px;align-items:center}'
      + '#sarvCalc .cl-cp{flex:0 0 auto;height:30px;padding:0 12px;border:0;border-radius:15px;background:#3a3a3c;color:#fff;font-size:12px;font-weight:700;cursor:pointer}'
      + '#sarvCalc .cl-hist{flex:1;display:flex;gap:5px;overflow-x:auto;scrollbar-width:none;touch-action:pan-x}'
      + '#sarvCalc .cl-hist::-webkit-scrollbar{display:none}'
      + '#sarvCalc .cl-hist button{flex:0 0 auto;max-width:130px;height:30px;padding:0 10px;border:0;border-radius:15px;background:#2c2c2e;color:#d1d1d6;font-size:12px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
      + '#sarvCalc .cl-brow{display:flex;gap:7px;margin:0 10px 8px}'
      + '#sarvCalc .cl-gstb{flex:1;min-width:0;height:40px;border:0;border-radius:20px;background:#0a84ff;color:#fff;font-size:16px;font-weight:700;letter-spacing:.4px;cursor:pointer;padding:0}'
      + '#sarvCalc .cl-gstb:active{filter:brightness(1.25)}'
      + '#sarvCalc .cl-gp{position:absolute;left:0;right:0;top:45px;bottom:0;background:#1c1c1e;padding:12px 14px;display:none;flex-direction:column;gap:7px;overflow:auto;touch-action:auto}'
      + '#sarvCalc .cl-gp.on{display:flex}'
      + '#sarvCalc .cl-gp label{font-size:11.5px;color:#8e8e93;font-weight:600;margin-top:2px}'
      + '#sarvCalc .cl-gp input,#sarvCalc .cl-gp select{width:100%;height:42px;border:1px solid #3a3a3c;border-radius:11px;background:#2c2c2e;color:#fff;font-size:17px;padding:0 12px;outline:0;user-select:text;-webkit-user-select:text}'
      + '#sarvCalc .cl-gp input:focus,#sarvCalc .cl-gp select:focus{border-color:#0a84ff}'
      + '#sarvCalc .cl-gp select{appearance:auto;-webkit-appearance:menulist}'
      + '#sarvCalc .cl-gr{display:flex;align-items:center;gap:8px;background:#2c2c2e;border-radius:12px;padding:8px 10px}'
      + '#sarvCalc .cl-gr>div{flex:1;min-width:0}'
      + '#sarvCalc .cl-gr small{display:block;font-size:11px;color:#8e8e93;font-weight:600}'
      + '#sarvCalc .cl-gr b{display:block;font-size:20px;font-weight:600;word-break:break-all;margin-top:1px}'
      + '#sarvCalc .cl-gr.big b{color:#30d158;font-size:22px}'
      + '#sarvCalc .cl-gr button{flex:0 0 auto;height:28px;padding:0 10px;border:0;border-radius:14px;background:#3a3a3c;color:#fff;font-size:11.5px;font-weight:700;cursor:pointer}'
      + '#sarvCalc .cl-gerr{min-height:15px;font-size:12px;color:#ff9f0a;font-weight:600}'
      + '#sarvCalc .cl-gstb.avg{background:#bf5af2;font-size:14px}'
      + '#sarvCalc .cl-gx{font-size:11.5px;color:#8e8e93;word-break:break-all;min-height:14px}'
      + '#sarvCalc .cl-guse{height:38px;border:0;border-radius:19px;background:#ff9f0a;color:#fff;font-size:13.5px;font-weight:700;cursor:pointer;margin-top:2px}'
      + '#sarvCalc .cl-gstb.dt{background:#64d2ff;color:#00222e;font-size:14px}'
      + '#sarvCalc .cl-dtr{display:flex;gap:6px;align-items:center}#sarvCalc .cl-dtr input{flex:1;min-width:0}'
      + '#sarvCalc .cl-now{flex:0 0 auto;height:42px;padding:0 12px;border:1px solid #3a3a3c;border-radius:11px;background:#2c2c2e;color:#8e8e93;font-size:13px;font-weight:800;cursor:pointer}'
      + '#sarvCalc .cl-now.on{background:#30d158;border-color:#30d158;color:#fff}'
      + '#sarvCalc .cl-dta{display:grid;grid-template-columns:repeat(2,1fr);gap:4px 10px;font-size:12px;color:#d1d1d6;background:#2c2c2e;border-radius:12px;padding:8px 10px}'
      + '#sarvCalc .cl-dta span{display:flex;justify-content:space-between;gap:6px}#sarvCalc .cl-dta i{font-style:normal;color:#8e8e93}'
      + '#sarvCalc input[type=datetime-local]{font-size:15px;color-scheme:dark}'
      + '#sarvCalc .cl-dtg{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin:5px 0 4px}'
      + '#sarvCalc .cl-dtg div{background:#1c1c1e;border-radius:9px;padding:6px 4px;text-align:center}'
      + '#sarvCalc .cl-dtg b{display:block;font-size:20px;font-weight:700;color:#30d158;line-height:1.1;margin:0}'
      + '#sarvCalc .cl-dtg i{display:block;font-style:normal;font-size:10.5px;color:#8e8e93;font-weight:600;margin-top:2px}'
      + '#sarvCalc .cl-dtg.neg b{color:#ff9f0a}'
      + '@media print{#sarvCalc{display:none!important}}';
    document.head.appendChild(s);
  }

  var KEYS = [
    ['C', 'fn', 'clear'], ['( )', 'fn', 'paren'], ['%', 'fn', '%'], ['÷', 'op', '/'],
    ['7', '', '7'], ['8', '', '8'], ['9', '', '9'], ['×', 'op', '*'],
    ['4', '', '4'], ['5', '', '5'], ['6', '', '6'], ['−', 'op', '-'],
    ['1', '', '1'], ['2', '', '2'], ['3', '', '3'], ['+', 'op', '+'],
    ['⌫', 'fn', 'back'], ['0', '', '0'], ['.', '', '.'], ['=', 'eq', '=']
  ];

  function build() {
    css();
    ov = document.createElement('div'); ov.id = 'sarvCalc';
    ov.setAttribute('data-no-caps', ''); ov.setAttribute('data-no-pinclose', ''); ov.setAttribute('data-no-sync', ''); ov.setAttribute('data-native-dd', '');
    ov.setAttribute('aria-label', 'Calculator'); ov.style.display = 'none';
    ov.innerHTML = '<div class="cl-h" data-h><span class="cl-t">Calculator</span><button type="button" class="cl-hb" data-x aria-label="Close" title="Close (F10)">✕</button></div>'
      + '<div class="cl-d"><input class="cl-in" data-in type="text" inputmode="none" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-allow-autofill placeholder="0" aria-label="Expression">'
      + '<div class="cl-pre" data-pre></div><div class="cl-res" data-res>0</div></div>'
      + '<div class="cl-g">' + KEYS.map(function (k) { return '<button type="button" class="' + k[1] + '" data-k="' + k[2] + '">' + k[0] + '</button>'; }).join('') + '</div>'
      + '<div class="cl-brow"><button type="button" class="cl-gstb" data-gst title="GST calculator: amount with GST to without GST">GST</button>'
      + '<button type="button" class="cl-gstb avg" data-avg title="Average weight per piece">Avg Wt/pcs</button>'
      + '<button type="button" class="cl-gstb dt" data-dt title="Difference between two dates & times">Date diff</button></div>'
      + '<div class="cl-ft"><button type="button" class="cl-cp" data-cp>Copy</button><div class="cl-hist" data-hist></div></div>'
      + '<div class="cl-gp" data-gp><label>Amount with GST (₹)</label><input data-gi type="text" inputmode="decimal" autocomplete="off" data-allow-autofill placeholder="e.g. 1180" aria-label="Amount with GST">'
      + '<label>GST %</label><select data-gs aria-label="GST percentage">' + GST_SLABS.map(function (p) { return '<option value="' + p + '">' + p + ' %</option>'; }).join('') + '</select>'
      + '<div class="cl-gerr" data-ge></div>'
      + '<div class="cl-gr"><div><small>GST value</small><b data-gv>0.00</b></div><button type="button" data-gcv>Copy</button></div>'
      + '<div class="cl-gr big"><div><small>Amount without GST</small><b data-gw>0.00</b></div><button type="button" data-gcw>Copy</button></div>'
      + '<button type="button" class="cl-guse" data-guse>Use the without-GST amount in the calculator</button>'
      + '<button type="button" class="cl-hb" data-gback style="width:auto;border-radius:15px;padding:0 14px;height:30px;font-size:12px;font-weight:700;align-self:flex-start">‹ Back to calculator</button></div>'
      + '<div class="cl-gp" data-gp data-avgp><label>Total weight (Kg)</label><input data-av-w type="text" inputmode="decimal" autocomplete="off" data-allow-autofill placeholder="e.g. 1088.65" aria-label="Total weight">'
      + '<label>Total pcs</label><input data-av-p type="text" inputmode="decimal" autocomplete="off" data-allow-autofill placeholder="e.g. 413" aria-label="Total pcs">'
      + '<div class="cl-gerr" data-av-e></div>'
      + '<div class="cl-gr big"><div><small>Per pcs weight (Total weight ÷ Total pcs)</small><b data-av-r>0</b><span class="cl-gx" data-av-x></span></div><button type="button" data-av-c>Copy</button></div>'
      + '<button type="button" class="cl-guse" data-av-use>Use the per pcs weight in the calculator</button>'
      + '<button type="button" class="cl-hb" data-av-back style="width:auto;border-radius:15px;padding:0 14px;height:30px;font-size:12px;font-weight:700;align-self:flex-start">‹ Back to calculator</button></div>'
      + '<div class="cl-gp" data-gp data-dtp><label>1 · Start Date &amp; Time</label><input data-dt-s type="datetime-local" step="1" aria-label="Start date and time">'
      + '<label>2 · End Date &amp; Time</label><div class="cl-dtr"><input data-dt-e type="datetime-local" step="1" aria-label="End date and time"><button type="button" class="cl-now on" data-dt-now title="End = now, it keeps running">Now</button></div>'
      + '<div class="cl-gerr" data-dt-err></div>'
      + '<div class="cl-gr"><div><small>3 · Difference</small><span data-dt-r hidden>-</span><div class="cl-dtg" data-dt-g></div><span class="cl-gx" data-dt-cal></span></div><button type="button" data-dt-cr style="align-self:flex-start">Copy</button></div>'
      + '<div class="cl-dta" data-dt-all title="The whole difference in each unit (K = thousand)"></div>'
      + '<button type="button" class="cl-hb" data-dt-back style="width:auto;border-radius:15px;padding:0 14px;height:30px;font-size:12px;font-weight:700;align-self:flex-start">‹ Back to calculator</button></div>';
    document.body.appendChild(ov);
    inp = ov.querySelector('[data-in]'); resEl = ov.querySelector('[data-res]'); preEl = ov.querySelector('[data-pre]'); histEl = ov.querySelector('[data-hist]');
    try { hist = JSON.parse(ls(HIST_KEY) || '[]').slice(0, 8); } catch (e) { hist = []; }
    paintHist();

    ov.querySelector('[data-x]').addEventListener('click', close);
    ov.querySelector('[data-cp]').addEventListener('click', copyRes);
    ov.querySelector('.cl-g').addEventListener('click', function (e) { var b = e.target.closest('button[data-k]'); if (b) press(b.getAttribute('data-k')); });
    histEl.addEventListener('click', function (e) { var b = e.target.closest('button[data-v]'); if (b) { put(b.getAttribute('data-v')); } });
    inp.addEventListener('input', function () { clean(); live(); });
    inp.addEventListener('keydown', onKey);
    ov.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); var g = ov.querySelector('[data-gp].on'); if (g) gstClose(); else close(); } });
    gstWire(); avgWire(); dtWire();
    drag(ov.querySelector('[data-h]'));
    window.addEventListener('resize', function () { if (ov && ov.style.display !== 'none') clamp(); });
  }

  // ── GST popup (amount with GST + rate -> GST value and amount without GST) ──
  var GST_KEY = 'sarv_calc_gst_v1', gres = null;
  function gstWire() {
    var gp = ov.querySelector('[data-gp]:not([data-avgp])'), gi = gp.querySelector('[data-gi]'), gs = gp.querySelector('[data-gs]');
    var last = ls(GST_KEY); gs.value = (last && GST_SLABS.indexOf(last) >= 0) ? last : '18';
    function calcG() {
      var v = gi.value.trim(), ge = gp.querySelector('[data-ge]');
      gres = null; ge.textContent = '';
      if (!v) { gp.querySelector('[data-gv]').textContent = '0.00'; gp.querySelector('[data-gw]').textContent = '0.00'; return; }
      var r = gstSplit(v, gs.value);
      if (!r.ok) { ge.textContent = r.error || 'Check the amount'; gp.querySelector('[data-gv]').textContent = '-'; gp.querySelector('[data-gw]').textContent = '-'; return; }
      gres = r;
      gp.querySelector('[data-gv]').textContent = groupIndian(r.gst); gp.querySelector('[data-gw]').textContent = groupIndian(r.without);
    }
    gi.addEventListener('input', function () { var c = gi.value.replace(/[xX]/g, '*').replace(/[^0-9.+\-*\/()%×÷−,\s]/g, ''); if (c !== gi.value) gi.value = c; calcG(); });
    gi.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); gstClose(); } else if (e.key === 'Enter') { e.preventDefault(); gs.focus(); } });
    gs.addEventListener('change', function () { lset(GST_KEY, gs.value); calcG(); });
    gs.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); gstClose(); } });
    gp.querySelector('[data-gback]').addEventListener('click', gstClose);
    ov.querySelector('[data-gst]').addEventListener('click', function () { gp.classList.add('on'); if (!isTouch()) gi.focus(); calcG(); });
    function cp(btn, key) { btn.addEventListener('click', function () { if (!gres) return; copyText(gres[key], btn); }); }
    cp(gp.querySelector('[data-gcv]'), 'gst'); cp(gp.querySelector('[data-gcw]'), 'without');
    gp.querySelector('[data-guse]').addEventListener('click', function () { if (!gres) return; inp.value = gres.without; gstClose(); live(); if (!isTouch()) inp.focus(); });
  }
  function gstClose() { dtStop(); if (ov) [].forEach.call(ov.querySelectorAll('[data-gp]'), function (g) { g.classList.remove('on'); }); if (inp && !isTouch()) inp.focus(); }
  // ── Avg Wt/pcs popup (total weight / total pcs) ──
  var ares = null;
  function avgWire() {
    var gp = ov.querySelector('[data-avgp]'), w = gp.querySelector('[data-av-w]'), p = gp.querySelector('[data-av-p]');
    function calcA() {
      var e = gp.querySelector('[data-av-e]'), r = gp.querySelector('[data-av-r]'), x = gp.querySelector('[data-av-x]');
      ares = null; e.textContent = ''; x.textContent = '';
      if (!w.value.trim() || !p.value.trim()) { r.textContent = '0'; return; }
      var a = avgSplit(w.value, p.value);
      if (!a.ok) { e.textContent = a.error || 'Check the numbers'; r.textContent = '-'; return; }
      ares = a; r.textContent = groupIndian(a.avg) + ' Kg';
      if (a.exact !== a.avg) x.textContent = 'Exact: ' + a.exact;
    }
    [w, p].forEach(function (el, i) {
      el.addEventListener('input', function () { var c = el.value.replace(/[xX]/g, '*').replace(/[^0-9.+\-*\/()%×÷−,\s]/g, ''); if (c !== el.value) el.value = c; calcA(); });
      el.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); gstClose(); } else if (e.key === 'Enter') { e.preventDefault(); if (i === 0) p.focus(); } });
    });
    ov.querySelector('[data-avg]').addEventListener('click', function () { gp.classList.add('on'); if (!isTouch()) w.focus(); calcA(); });
    gp.querySelector('[data-av-back]').addEventListener('click', gstClose);
    var cb = gp.querySelector('[data-av-c]'); cb.addEventListener('click', function () { if (ares) copyText(ares.avg, cb); });
    gp.querySelector('[data-av-use]').addEventListener('click', function () { if (!ares) return; inp.value = ares.avg; gstClose(); live(); if (!isTouch()) inp.focus(); });
  }
  // ── Date diff popup (DATE & TIME DIFFERENCE above) ──
  /* (2026-12-24) the "4 · Show the total in" part was taken off the panel at the user's word; dtDiff still works the totals out
     (totals / shows / DT_UNITS), so it can come back as one block of markup + its lines in calcD. */
  var DT_GRID = [['years', 'Years'], ['months', 'Months'], ['days', 'Days'], ['hours', 'Hours'], ['minutes', 'Minutes'], ['seconds', 'Seconds']];
  var dres = null, dtNow = true, dtTimer = null;
  function dtStop() { if (dtTimer) { clearInterval(dtTimer); dtTimer = null; } }
  function dtWire() {
    var gp = ov.querySelector('[data-dtp]'), sI = gp.querySelector('[data-dt-s]'), eI = gp.querySelector('[data-dt-e]'), nowB = gp.querySelector('[data-dt-now]');
    var plural = function (n, one, many) { return n + ' ' + (n === 1 ? one : many); };
    function paintNow() { nowB.classList.toggle('on', dtNow); if (dtNow) eI.value = dtValue(new Date()); }
    function calcD() {
      var er = gp.querySelector('[data-dt-err]'), r = gp.querySelector('[data-dt-r]'), cal = gp.querySelector('[data-dt-cal]'), g = gp.querySelector('[data-dt-g]');
      // DIFFERENCE GRID (2026-12-24): Years · Months · Days / Hours · Minutes · Seconds, one box each (DT_GRID); the one-line text stays for Copy
      // TOTALS TABLE (2026-12-24): the whole difference in each unit (dtDiff shows: 2 decimals, K form), no select, no "Use" button
      var all = gp.querySelector('[data-dt-all]');
      var table = function (d) { all.innerHTML = d ? DT_UNITS.map(function (u) { return '<span title="' + groupIndian(d.totals[u[0]]) + '"><i>' + u[1] + '</i>' + d.shows[u[0]] + '</span>'; }).join('') : ''; all.style.display = d ? '' : 'none'; };
      var grid = function (c, neg) { g.classList.toggle('neg', !!neg); g.innerHTML = DT_GRID.map(function (k) { return '<div><b>' + (c ? (neg && c[k[0]] ? '−' : '') + c[k[0]] : '-') + '</b><i>' + k[1] + '</i></div>'; }).join(''); };
      dres = null; er.textContent = '';
      if (!sI.value) { r.textContent = '-'; cal.textContent = ''; grid(null); table(null); er.textContent = 'Choose the Start date & time'; return; }
      var d = dtDiff(sI.value, dtNow ? new Date() : eI.value);
      if (!d.ok) { er.textContent = d.error; r.textContent = '-'; cal.textContent = ''; grid(null); table(null); return; }
      dres = d;
      var sg = d.neg ? '− ' : '';
      // DIFFERENCE WITH YEARS + MONTHS (2026-12-24): the calendar count (whole years, whole months, then days + h + m + s);
      // the line under it = the real elapsed time in days + h + m + s
      var c = d.cal;
      r.textContent = sg + plural(c.years, 'year', 'years') + ' · ' + plural(c.months, 'month', 'months') + ' · ' + plural(c.days, 'day', 'days') + ' · ' + c.hours + ' h · ' + c.minutes + ' m · ' + c.seconds + ' s';
      grid(c, d.neg); table(d);
      cal.textContent = (d.neg ? 'End is before Start · ' : '') + 'Elapsed: ' + plural(d.days, 'day', 'days') + ' ' + d.hours + ' h ' + d.minutes + ' m ' + d.seconds + ' s';
    }
    function tick() { dtStop(); if (dtNow && gp.classList.contains('on')) dtTimer = setInterval(function () { if (!gp.classList.contains('on')) return dtStop(); paintNow(); calcD(); }, 1000); }
    sI.addEventListener('input', calcD); sI.addEventListener('change', calcD);
    var userEnd = function () { if (eI.value) { dtNow = false; paintNow(); dtStop(); } calcD(); };
    eI.addEventListener('input', userEnd); eI.addEventListener('change', userEnd);
    nowB.addEventListener('click', function () { dtNow = true; paintNow(); calcD(); tick(); });
    [sI, eI].forEach(function (el) { el.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); gstClose(); } }); });
    ov.querySelector('[data-dt]').addEventListener('click', function () {
      gp.classList.add('on'); paintNow();
      if (!sI.value) { var d0 = new Date(); d0.setHours(0, 0, 0, 0); sI.value = dtValue(d0); }   // start: today 00:00:00 until changed
      calcD(); tick(); if (!isTouch()) sI.focus();
    });
    gp.querySelector('[data-dt-back]').addEventListener('click', gstClose);
    var cr = gp.querySelector('[data-dt-cr]'); cr.addEventListener('click', function () { if (dres) copyText(gp.querySelector('[data-dt-r]').textContent, cr); });
  }
  function copyText(t, b) {
    var old = b.textContent, done = function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = old; }, 1200); };
    try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t).then(done, fb); return; } } catch (e) { }
    fb();
    function fb() { try { var ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); done(); } catch (e) { } }
  }

  // only characters the calculator knows stay in the box (letters typed by mistake are dropped, x / X = ×)
  function clean() {
    var v = inp.value, c = v.replace(/[xX]/g, '*').replace(/[^0-9.+\-*\/()%×÷−,\s]/g, '');
    if (c !== v) { var p = inp.selectionStart; inp.value = c; try { inp.setSelectionRange(p, p); } catch (e) { } }
  }
  function live() {
    var v = inp.value.trim();
    resEl.classList.remove('err');
    if (!v) { resEl.textContent = '0'; preEl.textContent = ''; return; }
    var r = calc(v);
    if (r.ok) { resEl.textContent = r.text; preEl.textContent = ''; }
    else if (r.code === 'DIV0' || r.code === 'TOOBIG') { resEl.textContent = r.error; resEl.classList.add('err'); preEl.textContent = ''; }
    else { preEl.textContent = r.error; }   // incomplete while typing: the last good result stays
  }
  function put(s) {
    var st = inp.selectionStart == null ? inp.value.length : inp.selectionStart, en = inp.selectionEnd == null ? st : inp.selectionEnd;
    inp.value = inp.value.slice(0, st) + s + inp.value.slice(en);
    var p = st + s.length; try { inp.setSelectionRange(p, p); } catch (e) { }
    live(); if (document.activeElement !== inp && !isTouch()) inp.focus();
  }
  function isTouch() { try { return matchMedia('(pointer:coarse)').matches; } catch (e) { return false; } }
  function equals() {
    var v = inp.value.trim(); if (!v) return;
    var r = calc(v);
    if (!r.ok) { resEl.textContent = r.error || 'Check the expression'; resEl.classList.add('err'); return; }
    hist.unshift({ e: v, r: r.plain }); hist = hist.filter(function (h, i, a) { return a.findIndex(function (x) { return x.e === h.e && x.r === h.r; }) === i; }).slice(0, 8);
    lset(HIST_KEY, JSON.stringify(hist)); paintHist();
    inp.value = r.plain; resEl.textContent = r.text; resEl.classList.remove('err'); preEl.textContent = v + ' ='; try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (e) { }
  }
  function paintHist() {
    histEl.innerHTML = hist.map(function (h) { return '<button type="button" data-v="' + String(h.r).replace(/"/g, '') + '" title="' + String(h.e).replace(/"/g, '') + ' = ' + String(h.r).replace(/"/g, '') + '">' + groupIndian(h.r) + '</button>'; }).join('');
  }
  function press(k) {
    if (k === 'clear') { inp.value = ''; live(); }
    else if (k === 'back') { var st = inp.selectionStart == null ? inp.value.length : inp.selectionStart, en = inp.selectionEnd == null ? st : inp.selectionEnd;
      if (st !== en) { inp.value = inp.value.slice(0, st) + inp.value.slice(en); try { inp.setSelectionRange(st, st); } catch (e) { } }
      else if (st > 0) { inp.value = inp.value.slice(0, st - 1) + inp.value.slice(st); try { inp.setSelectionRange(st - 1, st - 1); } catch (e) { } }
      live(); }
    else if (k === '=') equals();
    else if (k === 'paren') { var open = (inp.value.match(/\(/g) || []).length, closeN = (inp.value.match(/\)/g) || []).length, last = inp.value.slice(-1);
      put(open > closeN && /[0-9.)%]/.test(last) ? ')' : '('); }
    else put(k);
    if (!isTouch()) inp.focus();
  }
  function onKey(e) {
    if (e.key === 'Enter' || e.key === '=') { e.preventDefault(); equals(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Delete' && !inp.value.slice(inp.selectionStart, inp.selectionEnd)) { if (inp.selectionStart === inp.value.length) { e.preventDefault(); inp.value = ''; live(); } }
    else if (e.key === 'F10') { e.preventDefault(); close(); }
  }
  function copyRes() {
    var r = calc(inp.value || '0'); if (!r.ok) return;
    var t = r.plain, b = ov.querySelector('[data-cp]'), done = function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy'; }, 1200); };
    try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t).then(done, fb); return; } } catch (e) { }
    fb();
    function fb() { try { var ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); done(); } catch (e) { } }
  }

  // ── drag by the title bar (pointer events: mouse, finger, pen); kept inside the screen ──
  function clamp() {
    var r = ov.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
    var x = Math.min(Math.max(0, r.left), Math.max(0, vw - r.width)), y = Math.min(Math.max(0, r.top), Math.max(0, vh - Math.min(r.height, vh)));
    ov.style.left = x + 'px'; ov.style.top = y + 'px'; ov.style.right = 'auto'; ov.style.bottom = 'auto';
  }
  function drag(h) {
    var st = null;
    h.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button')) return;
      var r = ov.getBoundingClientRect(); st = { dx: e.clientX - r.left, dy: e.clientY - r.top, id: e.pointerId };
      try { h.setPointerCapture(e.pointerId); } catch (x) { }
      e.preventDefault();
    });
    h.addEventListener('pointermove', function (e) {
      if (!st || e.pointerId !== st.id) return;
      ov.style.left = (e.clientX - st.dx) + 'px'; ov.style.top = (e.clientY - st.dy) + 'px'; ov.style.right = 'auto'; ov.style.bottom = 'auto'; clamp();
    });
    var end = function (e) {
      if (!st) return; st = null;
      try { h.releasePointerCapture(e.pointerId); } catch (x) { }
      var r = ov.getBoundingClientRect(); lset(POS_KEY, JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top) }));
    };
    h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
  }

  function open() {
    if (!ov || !ov.isConnected) build();
    ov.style.display = '';
    var p = null; try { p = JSON.parse(ls(POS_KEY) || 'null'); } catch (e) { }
    var r = ov.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
    if (p && typeof p.x === 'number') { ov.style.left = p.x + 'px'; ov.style.top = p.y + 'px'; ov.style.right = 'auto'; ov.style.bottom = 'auto'; }
    else { ov.style.left = Math.max(6, vw - r.width - 24) + 'px'; ov.style.top = Math.max(6, Math.min(80, vh - r.height - 6)) + 'px'; }
    clamp();
    if (!isTouch()) { inp.focus(); inp.select(); }
  }
  function close() { dtStop(); if (ov) { ov.style.display = 'none'; [].forEach.call(ov.querySelectorAll('[data-gp]'), function (g) { g.classList.remove('on'); }); } }
  function isOpen() { return !!ov && ov.isConnected && ov.style.display !== 'none'; }
  function toggle() { if (isOpen()) close(); else open(); }

  root.sarvCalc = { open: open, close: close, toggle: toggle, isOpen: isOpen, calc: calc };
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
