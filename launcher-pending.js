/* ═════════════════════════════════════════════════════════════════════════════════════════════════
   LAUNCHER › PENDING-TASKS POPUP   (loaded by launcher.html after launcher-lock.js)
   ─────────────────────────────────────────────────────────────────────────────────────────────────
   The same popup the Task Manager shows when My Tasks opens, on the launcher home page: a list of the user's PENDING tasks (nothing else)
   that beeps until Confirm, then comes back after the time the Admin set in Task Manager › Score Master › Sounds & Alerts › Pending-tasks popup.
     * the data comes from the Task Manager itself: a hidden frame task_manager.html#pending-bridge answers by postMessage with the user's own
       myPendingToday() list and the popup settings (cfg: enabled, repeatMin, repeatOn 'delayed' | 'pending', beep, launcher, tune), so this popup can never
       disagree with My Tasks; the frame stays and is asked again (sarvPendAsk) for each repeat;
     * the popup comes ONLY when a pending task is already delayed or will be delayed within 15 minutes (LEAD_MIN), and it lists just those tasks; with none of
       them nothing is shown and the next look is timed for the first task to enter the 15-minute window; after Confirm it comes back after the Admin's repeat time;
     * nothing is shown while the Lock screen or the Screen Saver is up, on a hidden tab, or to a user without the My Tasks tile;
     * the sound is a WebAudio tune (no file); a browser keeps it silent until the first tap, which the popup says.
   ═════════════════════════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.top !== window) return;
  var K_TOKEN = 'sarv_sso_token';
  var LEAD_MIN = 15;   // a pending task is shown from 15 minutes before its target time
  var DEF = { enabled: true, repeatMin: 15, repeatOn: 'delayed', beep: true, launcher: true, tune: 'alert' };
  var TUNES = {   // the same tunes as the Task Manager (TM_TUNES)
    beep: [{ f: 1800, d: 0.14, type: 'sine' }],
    double: [{ f: 1800, d: 0.1, type: 'sine' }, { f: 1800, d: 0.1, type: 'sine', gap: 0.08 }],
    alert: [{ f: 3200, d: 0.11, type: 'square' }, { f: 3200, d: 0.11, type: 'square', gap: 0.07 }, { f: 3200, d: 0.11, type: 'square', gap: 0.07 }],
    chime: [{ f: 784, d: 0.12, type: 'sine' }, { f: 1046, d: 0.12, type: 'sine', gap: 0.02 }, { f: 1318, d: 0.2, type: 'sine', gap: 0.02 }],
    ding: [{ f: 1200, d: 0.28, type: 'sine' }],
    ping: [{ f: 1600, d: 0.07, type: 'sine' }, { f: 2100, d: 0.12, type: 'sine', gap: 0.02 }],
    melody: [{ f: 659, d: 0.1, type: 'triangle' }, { f: 880, d: 0.1, type: 'triangle', gap: 0.03 }, { f: 1175, d: 0.22, type: 'triangle', gap: 0.03 }],
    siren: [{ f: 800, f2: 1500, d: 0.3, type: 'sawtooth' }, { f: 1500, f2: 800, d: 0.3, type: 'sawtooth' }],
    buzzer: [{ f: 300, d: 0.42, type: 'sawtooth', g: 0.25 }]
  };
  var armed = false, firstDue = false, timer = null, frame = null, pop = null, beepT = null, ac = null, cfg = Object.assign({}, DEF), asking = false;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function store(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function homeUp() { var h = $('homeWrap'); return !!store(K_TOKEN) && !!h && h.style.display !== 'none'; }
  function hasTile() { return !!document.querySelector('a.app[href^="task_manager.html#my-tasks"]'); }
  function covered() { return !!document.querySelector('.ls-lock, .ls-saver'); }
  function later(ms) { clearTimeout(timer); timer = setTimeout(check, Math.max(1000, ms)); }
  function repeatMs() { return Math.min(240, Math.max(1, Math.round(Number(cfg.repeatMin) || 15))) * 60000; }

  /* ── the hidden Task Manager frame ── */
  function ask() {
    return new Promise(function (resolve) {
      var to, done = false;
      var fin = function (v) { if (done) return; done = true; clearTimeout(to); window.removeEventListener('message', on); resolve(v); };
      var on = function (e) { var d = e.data; if (frame && e.source === frame.contentWindow && d && d.sarvPending) fin(d); };
      window.addEventListener('message', on);
      to = setTimeout(function () { dropFrame(); fin({ ok: false, error: 'TIMEOUT', items: [] }); }, 40000);
      if (frame && frame.__ready) { try { frame.contentWindow.postMessage({ sarvPendAsk: true }, '*'); } catch (e) { dropFrame(); fin({ ok: false, error: 'FRAME', items: [] }); } return; }
      dropFrame();
      frame = document.createElement('iframe'); frame.src = 'task_manager.html#pending-bridge'; frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1;
      frame.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
      frame.addEventListener('load', function () { if (frame) frame.__ready = true; });
      document.body.appendChild(frame);
    });
  }
  function dropFrame() { if (frame) { try { frame.remove(); } catch (e) {} frame = null; } }

  /* ── the check ── */
  async function check() {   // shows the popup only for tasks already delayed or due within LEAD_MIN minutes
    clearTimeout(timer);
    if (!armed) return;
    if (!homeUp() || !hasTile()) return later(15000);
    if (pop || asking) return later(5000);
    if (covered() || document.hidden) return later(10000);
    asking = true; var r;
    try { r = await ask(); } finally { asking = false; }
    if (!armed) return;
    if (!r || !r.ok) return later(60000);
    cfg = Object.assign({}, DEF, r.cfg || {});
    if (cfg.enabled === false || cfg.launcher === false) return later(5 * 60000);   // switched off: look again for a change in a few minutes
    firstDue = false;
    var now = Date.now(), lead = LEAD_MIN * 60000, all = r.items || [];
    var isLate = function (x) { return x.state === 'overdue' || x.state === 'missed'; };
    var list = all.filter(function (x) { return isLate(x) || (x.due && x.due - now <= lead); });
    if (!list.length) {   // nothing delayed or near its time: look again when the first task enters the 15-minute window (at most 5 minutes from now: the list can change)
      var nxt = all.filter(function (x) { return x.due; }).map(function (x) { return x.due - lead - now; }).sort(function (a, b) { return a - b; })[0];
      return later(Math.min(5 * 60000, Math.max(30000, nxt == null ? 5 * 60000 : nxt)));
    }
    if (covered() || document.hidden) return later(10000);
    show(list, list.filter(isLate).length);
  }

  /* ── the popup ── */
  function css() {
    if ($('lpCss')) return;
    var s = document.createElement('style'); s.id = 'lpCss';
    s.textContent = '.lp-ov{position:fixed;inset:0;z-index:99990;display:flex;align-items:center;justify-content:center;padding:12px;background:rgba(15,23,42,.72);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}'
      + '.lp-card{background:#fff;color:#0f172a;border:2px solid #ef4444;border-radius:18px;box-shadow:0 24px 60px rgba(0,0,0,.45);width:100%;max-width:440px;max-height:90vh;display:flex;flex-direction:column;overflow:hidden;font-family:inherit}'
      + '.lp-h{background:#dc2626;color:#fff;padding:14px 18px;display:flex;gap:12px;align-items:center}.lp-h .ic{width:44px;height:44px;border-radius:12px;background:rgba(255,255,255,.15);border:1px solid rgba(255,255,255,.3);display:flex;align-items:center;justify-content:center;flex:none;animation:lpRing 1s infinite}'
      + '.lp-h h3{margin:0;font-size:18px;font-weight:800;line-height:1.2}.lp-h p{margin:3px 0 0;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#fecaca}'
      + '.lp-snd{background:#fffbeb;border-bottom:1px solid #fde68a;color:#78350f;font-size:12px;font-weight:700;padding:8px 18px}'
      + '.lp-l{padding:12px;overflow-y:auto;background:#f8fafc;flex:1;display:flex;flex-direction:column;gap:8px}'
      + '.lp-i{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:10px 12px;display:flex;gap:10px;align-items:flex-start;box-shadow:0 1px 2px rgba(0,0,0,.05)}.lp-i.late{border-color:#fca5a5}'
      + '.lp-dot{width:10px;height:10px;border-radius:50%;background:#ef4444;margin-top:5px;flex:none;animation:lpBlink .45s infinite alternate}.lp-i.up .lp-dot{background:#f59e0b;animation-duration:1s}'
      + '.lp-t{font-weight:800;font-size:14px;line-height:1.25;word-break:break-word}.lp-c{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}'
      + '.lp-c span{font-size:10px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;padding:2px 6px;border-radius:6px;border:1px solid #e2e8f0;background:#f8fafc;color:#475569}.lp-c .d{background:#fef2f2;border-color:#fecaca;color:#b91c1c}.lp-c .u{background:#fffbeb;border-color:#fde68a;color:#92400e}'
      + '.lp-f{padding:14px 16px;border-top:1px solid #e2e8f0;background:#fff;display:flex;flex-direction:column;gap:8px}'
      + '.lp-ok{border:0;border-radius:12px;background:#dc2626;color:#fff;font:inherit;font-weight:800;font-size:15px;letter-spacing:.06em;text-transform:uppercase;padding:15px;cursor:pointer}.lp-ok:active{transform:scale(.97)}'
      + '.lp-go{border:1.5px solid #cbd5e1;border-radius:12px;background:#fff;color:#334155;font:inherit;font-weight:700;font-size:13px;padding:11px;cursor:pointer}'
      + '.lp-n{margin:0;text-align:center;font-size:10px;font-weight:700;color:#94a3b8}'
      + '@keyframes lpBlink{from{opacity:1}to{opacity:.2}}@keyframes lpRing{0%,100%{transform:rotate(0)}20%{transform:rotate(-14deg)}40%{transform:rotate(12deg)}60%{transform:rotate(-8deg)}}';
    document.head.appendChild(s);
  }
  function dur(ms) { var m = Math.max(1, Math.round(ms / 60000)); if (m < 60) return m + ' min'; var h = Math.floor(m / 60); if (h < 24) return h + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : ''); var d = Math.floor(h / 24); return d + ' day' + (d === 1 ? '' : 's'); }
  function tm(ms) { try { return new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } }
  function dsTxt(ds) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ds || ''); if (!m) return ''; try { return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }); } catch (e) { return ds; } }
  function show(list, lateN) {
    css(); var now = Date.now();
    var today = (function () { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); })();
    var rows = list.map(function (x) {
      var late = x.state === 'overdue' || x.state === 'missed';
      var when = late ? 'Delayed' + (x.due ? ' ' + dur(now - x.due) : '') : 'Due in ' + dur(Math.max(60000, x.due - now)) + (x.due ? ' · ' + tm(x.due) : '');
      return '<div class="lp-i ' + (late ? 'late' : 'up') + '"><span class="lp-dot"></span><div style="min-width:0"><div class="lp-t">' + esc(x.d) + '</div><div class="lp-c">'
        + (x.kind ? '<span>' + esc(x.kind) + '</span>' : '') + '<span class="' + (late ? 'd' : 'u') + '">' + esc(when) + '</span>' + (x.ds && x.ds !== today ? '<span>plan date ' + esc(dsTxt(x.ds)) + '</span>' : '') + '</div></div></div>';
    }).join('');
    var rm = Math.round(repeatMs() / 60000), every = rm === 60 ? 'hour' : rm + ' minute' + (rm === 1 ? '' : 's');
    var el = document.createElement('div'); el.className = 'lp-ov'; el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-label', 'Pending tasks');
    el.innerHTML = '<div class="lp-card"><div class="lp-h"><div class="ic"><svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M12 2a6 6 0 00-6 6v3.6L4.3 15.2A1 1 0 005.2 17h13.6a1 1 0 00.9-1.8L18 11.6V8a6 6 0 00-6-6zm-2.5 17a2.5 2.5 0 005 0h-5z"/></svg></div>'
      + '<div style="min-width:0"><h3>' + (lateN ? 'Delayed Tasks' : 'Tasks Due Soon') + '</h3><p>' + (lateN ? lateN + ' delayed' + (list.length > lateN ? ' · ' + (list.length - lateN) + ' due within ' + LEAD_MIN + ' min' : '') : list.length + ' due within ' + LEAD_MIN + ' minutes') + '</p></div></div>'
      + '<div class="lp-snd" id="lpSnd" hidden>Tap anywhere on this box to turn the alarm sound on.</div><div class="lp-l">' + rows + '</div>'
      + '<div class="lp-f"><button type="button" class="lp-ok" id="lpOk">Confirm</button><button type="button" class="lp-go" id="lpGo">Open My Tasks</button>'
      + '<p class="lp-n">' + (lateN ? 'While a task is delayed, this alarm comes back every ' + every + '.' : 'Finish them before the target time to keep full points.') + '</p></div></div>';
    document.body.appendChild(el); pop = el;
    $('lpOk').addEventListener('click', function () { close(); later(repeatMs()); });
    $('lpGo').addEventListener('click', function () { close(); location.href = 'task_manager.html#my-tasks'; });
    if (cfg.beep !== false) { stopBeep(); beep(); beepT = setInterval(beep, 1000); }
    setTimeout(function () { var b = $('lpOk'); if (b) b.focus(); }, 50);
  }
  function close() { stopBeep(); if (pop) { pop.remove(); pop = null; } }

  /* ── the sound ── */
  function audio() {
    if (!ac) { var C = window.AudioContext || window.webkitAudioContext; if (!C) return null; try { ac = new C(); } catch (e) { return null; } }
    if (ac.state === 'suspended') ac.resume().catch(function () {});
    return ac;
  }
  function stopBeep() { clearInterval(beepT); beepT = null; if (navigator.vibrate) try { navigator.vibrate(0); } catch (e) {} }
  function beep() {
    if (!pop) return stopBeep();
    if (!homeUp() || covered()) { close(); return later(30000); }   // the Lock screen / Screen Saver came up, or the user logged out: no sound behind it
    var a = audio(), ok = a && a.state === 'running', n = $('lpSnd'); if (n) n.hidden = !!ok || !a;
    if (navigator.vibrate) try { navigator.vibrate([150, 80, 150, 80, 150]); } catch (e) {}
    if (!ok) return;
    var t = a.currentTime + 0.02;
    (TUNES[cfg.tune] || TUNES.alert).forEach(function (nt) {
      t += (nt.gap || 0);
      var o = a.createOscillator(), g = a.createGain(), gain = nt.g || 0.3;
      o.type = nt.type || 'square'; o.frequency.setValueAtTime(nt.f, t); if (nt.f2) o.frequency.linearRampToValueAtTime(nt.f2, t + nt.d);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.012); g.gain.setValueAtTime(gain, Math.max(t + 0.012, t + nt.d - 0.03)); g.gain.exponentialRampToValueAtTime(0.0001, t + nt.d);
      o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + nt.d + 0.03); t += nt.d;
    });
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { document.addEventListener(ev, function () { if (pop) audio(); }, { capture: true, passive: true }); });

  /* ── when the home page is up (also after a log out and in without a reload) ── */
  function watch() {
    var up = homeUp();
    if (up && !armed) { armed = true; firstDue = true; clearTimeout(timer); timer = setTimeout(check, 2500); }
    else if (!up && armed) { armed = false; clearTimeout(timer); close(); dropFrame(); }
  }
  function boot() { setInterval(watch, 1500); watch(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  window.LauncherPending = { check: function () { firstDue = true; return check(); }, close: close };
})();
