/* ═════════════════════════════════════════════════════════════════════
   LAUNCHER: Pending Approvals, one by one   (launcher.html, with launcher-visitor.css + launcher-lock.css)
   ─────────────────────────────────────────────────────────────────────
   Every approval the logged-in user has to decide (the Gate approvals the user is Whom to Meet / Approver for, Item,
   Machine, Brand, Edit / Cancel and Duplicate requests; the Leave, Frame and PR / PO tiles as one line each) comes up as
   ONE card at a time, with a sound:
     • when the home screen opens or is refreshed (after the approval tiles have read their lists),
     • and again every 5 minutes while anything is still waiting (nothing waiting = no popup, no sound).
   The card shows which approval it is (1 of N) and has  Open & approve  (opens that entry in its own sheet: the PIN,
   the photos and the checks are exactly the module's own),  Next  (the next entry) and  Later  (asks again in 5 minutes).
   When the entry is decided, its sheet closes by itself and the next one comes up. Closing the sheet without deciding
   ends the round (asked again in 5 minutes).
   Sounds are made here (Web Audio, no files): a three-note chime for a card, a tick for Next, a falling pair for Later,
   a happy arpeggio when an entry is decided, a chord when the queue is empty. A browser only lets a page make sound after
   the first tap / key: until then the chime waits and plays at that first touch. The Sound button mutes it (kept on this
   phone, sarv_aprq_mute).
   A module joins with  AprQ.reg(name, { label, items(), open(id), refresh() })  (loaded BEFORE the modules); items() =
   [{id, title, sub, since}] of what THIS user has to decide. Plain classic script.
   ═════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.self !== window.top) return;

  var EVERY = 300000;            // 5 minutes
  var FIRST_AFTER = 2500;        // the first round, a moment after the page opened (the tiles read their lists first)
  var K_MUTE = 'sarv_aprq_mute', K_LOCK = 'sarv_launcher_locked', K_TOKEN = 'sarv_sso_token';

  var MODS = {}, ORDER = [];
  window.AprQ = { reg: function (name, api) { if (!MODS[name]) ORDER.push(name); MODS[name] = api; } };

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { } return null; }
  function loggedIn() { var h = $('homeWrap'); return !!ls(K_TOKEN) && !!h && h.style.display !== 'none'; }
  function locked() { return !!ls(K_LOCK); }
  function buzz(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { } }
  function ago(iso) {
    var t = iso ? new Date(iso).getTime() : NaN; if (!isFinite(t)) return '';
    var m = Math.max(0, Math.round((Date.now() - t) / 60000));
    return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago';
  }

  /* ── sounds ─────────────────────────────────────────────────────────── */
  var AC = null, PENDING_SOUND = null;
  function muted() { return ls(K_MUTE) === '1'; }
  function ctx() {
    if (AC) return AC;
    try { var C = window.AudioContext || window.webkitAudioContext; if (C) AC = new C(); } catch (e) { AC = null; }
    return AC;
  }
  // one soft note: sine + a little triangle, quick attack, smooth fall
  function note(freq, at, dur, vol) {
    var c = AC; if (!c) return;
    var t0 = c.currentTime + at;
    [['sine', 1, 1], ['triangle', 2, 0.18]].forEach(function (w) {
      var o = c.createOscillator(), g = c.createGain();
      o.type = w[0]; o.frequency.value = freq * w[1];
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * w[2]), t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.05);
    });
  }
  var SOUNDS = {
    card: function () { note(659.25, 0, 0.55, 0.20); note(783.99, 0.13, 0.55, 0.20); note(1046.5, 0.26, 0.9, 0.22); },   // E5 G5 C6: something is waiting
    next: function () { note(880, 0, 0.12, 0.12); },
    later: function () { note(523.25, 0, 0.28, 0.14); note(392, 0.14, 0.4, 0.14); },
    done: function () { note(523.25, 0, 0.3, 0.17); note(659.25, 0.09, 0.3, 0.17); note(783.99, 0.18, 0.3, 0.17); note(1046.5, 0.27, 0.8, 0.2); },
    empty: function () { note(523.25, 0, 1.1, 0.13); note(659.25, 0, 1.1, 0.12); note(783.99, 0, 1.1, 0.12); }
  };
  function play(name) {
    if (muted()) return;
    var c = ctx(); if (!c) return;
    var go = function () { try { SOUNDS[name](); } catch (e) { } };
    if (c.state === 'running') { go(); return; }
    // no tap on this page yet: the browser keeps it silent (resume() stays pending). Keep the sound; it plays at the first tap / key.
    PENDING_SOUND = name;
    var p; try { p = c.resume(); } catch (e) { }
    if (p && p.then) p.then(function () { if (c.state === 'running' && PENDING_SOUND === name) { PENDING_SOUND = null; go(); } }, function () { });
  }
  function unlock() {
    var c = ctx(); if (!c) return;
    try { c.resume(); } catch (e) { }
    if (PENDING_SOUND && !muted()) { var n = PENDING_SOUND; PENDING_SOUND = null; setTimeout(function () { if (POP) play(n); }, 60); }
    else PENDING_SOUND = null;
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { window.addEventListener(ev, unlock, { capture: true, passive: true }); });

  /* ── what is waiting ────────────────────────────────────────────────── */
  // Tiles that have no entry list here (Leave, Frame changes, PR / PO in the mobile app): one line each, from the tile's own count.
  var TILES = [
    { id: 'lvTile', label: 'Leave Approval' },
    { id: 'dfTile', label: 'Frame Approvals' },
    { href: 'mobile.html', label: 'PR / PO Approvals' }
  ];
  function tileEl(t) { return t.id ? $(t.id) : document.querySelector('a.app[href="' + t.href + '"]'); }
  function tileCount(el) {
    var c = el && el.querySelector('.cnt');
    return c && !c.classList.contains('ok') && !c.classList.contains('none') ? parseInt(c.textContent, 10) || 0 : 0;
  }
  function gather() {
    var out = [];
    ORDER.forEach(function (n) {
      var m = MODS[n], list = [];
      try { list = m.items() || []; } catch (e) { }
      list.forEach(function (it) { out.push({ mod: n, label: m.label, id: it.id, title: it.title, sub: it.sub, since: it.since, key: n + ':' + it.id }); });
    });
    TILES.forEach(function (t) {
      var el = tileEl(t), n = tileCount(el);
      if (n) out.push({ tile: t, label: t.label, id: 'tile', title: t.label, sub: n + (n === 1 ? ' approval is' : ' approvals are') + ' waiting for you', key: 'tile:' + (t.id || t.href) });
    });
    return out;
  }
  function stillWaiting(e) {
    if (e.tile) return tileCount(tileEl(e.tile)) > 0;
    var m = MODS[e.mod]; if (!m) return false;
    try { return (m.items() || []).some(function (it) { return it.id === e.id; }); } catch (x) { return false; }
  }
  function refreshAll() {
    var jobs = ORDER.map(function (n) { var m = MODS[n]; try { return m.refresh ? Promise.resolve(m.refresh()) : null; } catch (e) { return null; } }).filter(Boolean);
    return Promise.race([Promise.all(jobs).catch(function () { }), new Promise(function (ok) { setTimeout(ok, 7000); })]);
  }

  /* ── the card ───────────────────────────────────────────────────────── */
  var style = document.createElement('style');
  style.textContent = '#aprq .lv-pop-card{max-width:400px}'
    + '#aprq .aq-top{display:flex;align-items:center;gap:8px;margin:0 4px 6px}'
    + '#aprq .aq-top .lv-pop-step{margin:0;flex:1}'
    + '#aprq .aq-snd{border:0;border-radius:999px;background:var(--ls-fill2);color:var(--ls-txt2);font:600 12px var(--ls-font);padding:6px 11px;cursor:pointer}'
    + '#aprq .aq-dots{display:flex;gap:5px;margin:0 4px 12px;flex-wrap:wrap}'
    + '#aprq .aq-dots i{width:7px;height:7px;border-radius:50%;background:var(--ls-fill);display:block}'
    + '#aprq .aq-dots i.on{background:var(--ls-blue);transform:scale(1.25)}'
    + '#aprq .aq-chip{display:inline-block;font:700 11px var(--ls-font);letter-spacing:.04em;text-transform:uppercase;color:var(--ls-blue);background:rgba(10,132,255,.14);border-radius:999px;padding:3px 10px;margin:0 4px 8px}'
    + '#aprq .aq-since{font-size:12px;color:var(--ls-txt2);margin:0 4px 12px}'
    + '#aprq .aq-card{animation:aqIn .32s var(--ls-spring)}'
    + '@keyframes aqIn{from{opacity:.2;transform:translateX(16px)}to{opacity:1;transform:none}}'
    + '@media (prefers-reduced-motion:reduce){#aprq .aq-card{animation:none}}';
  document.head.appendChild(style);

  var POP = null, ROUND = null, due = Date.now() + FIRST_AFTER, watching = null;

  function popClose(now) {
    var p = POP; POP = null; if (!p) return;
    p.classList.remove('in');
    setTimeout(function () { if (p.parentNode) p.remove(); }, now ? 0 : 220);
    document.removeEventListener('keydown', onKey, true);
  }
  function onKey(e) {
    if (!POP) return;
    if (e.key === 'Escape') { e.preventDefault(); later(); }
    else if (e.key === 'Enter') { e.preventDefault(); openCur(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); nextOne(); }
  }
  function draw(first) {
    var R = ROUND; if (!R) return;
    var e = R.list[R.i], n = R.list.length;
    if (!POP) {
      POP = document.createElement('div'); POP.id = 'aprq'; POP.className = 'lv-pop'; POP.setAttribute('role', 'dialog'); POP.setAttribute('aria-modal', 'true'); POP.setAttribute('aria-label', 'Pending approval');
      document.body.appendChild(POP);
      requestAnimationFrame(function () { requestAnimationFrame(function () { if (POP) POP.classList.add('in'); }); });
      document.addEventListener('keydown', onKey, true);
    }
    var dots = '';
    if (n <= 14) for (var k = 0; k < n; k++) dots += '<i class="' + (k === R.i ? 'on' : '') + '"></i>';
    POP.innerHTML = '<div class="lv-pop-card aq-card">'
      + '<div class="aq-top"><p class="lv-pop-step">Pending approval · ' + (R.i + 1) + ' of ' + n + '</p>'
      + '<button type="button" class="aq-snd" data-a="snd">' + (muted() ? 'Sound off' : 'Sound on') + '</button></div>'
      + (dots ? '<div class="aq-dots">' + dots + '</div>' : '')
      + '<span class="aq-chip">' + esc(e.label) + '</span>'
      + '<h3 class="lv-pop-h">' + esc(e.title || '-') + '</h3>'
      + '<p class="lv-pop-sub">' + esc(e.sub || '') + '</p>'
      + (e.since && ago(e.since) ? '<p class="aq-since">Waiting since ' + esc(ago(e.since)) + '</p>' : '')
      + '<div class="lv-pop-two">'
      + '<button type="button" class="lv-pop-btn green big" data-a="open">Open &amp; approve</button>'
      + '<button type="button" class="lv-pop-btn blue big" data-a="next">' + (R.i + 1 < n ? 'Next ›' : 'Last one') + '</button>'
      + '</div>'
      + '<div class="lv-pop-foot"><button type="button" class="ls-btn gray" data-a="later" style="flex:1">Later · ask again in 5 min</button></div>'
      + '</div>';
    POP.onclick = function (ev) {
      var b = ev.target.closest && ev.target.closest('[data-a]');
      if (!b) { if (ev.target === POP) later(); return; }
      var a = b.getAttribute('data-a');
      if (a === 'open') openCur(); else if (a === 'next') nextOne(); else if (a === 'later') later();
      else if (a === 'snd') { ls(K_MUTE, muted() ? null : '1'); b.textContent = muted() ? 'Sound off' : 'Sound on'; if (!muted()) play('next'); }
    };
    if (first) { play('card'); buzz([30, 60, 30]); }
  }
  function endRound(msg) {
    popClose();
    ROUND = null; due = Date.now() + EVERY;
    if (watching) { clearInterval(watching); watching = null; }
  }
  function later() { play('later'); endRound(); }
  function nextOne() {
    var R = ROUND; if (!R) return;
    if (R.i + 1 < R.list.length) { R.i++; play('next'); draw(false); }
    else { play('later'); endRound(); }   // that was the last one: asked again in 5 minutes
  }

  /* open the entry in its own sheet and watch it: decided = next card; sheet closed by hand = the round ends */
  function openCur() {
    var R = ROUND; if (!R) return;
    var e = R.list[R.i];
    popClose(true);
    play('next');
    try {
      if (e.tile) { var el = tileEl(e.tile); if (el) el.click(); else { endRound(); return; } }
      else MODS[e.mod].open(e.id);
    } catch (x) { endRound(); return; }
    var t0 = Date.now(), seen = false;
    if (watching) clearInterval(watching);
    watching = setInterval(function () {
      if (!ROUND) { clearInterval(watching); watching = null; return; }
      var open = !!document.querySelector('.ls-sheet');
      if (open) seen = true;
      if (e.tile) {   // no entry to follow: when its sheet is closed (or the page left) the round ends
        if ((seen && !open) || (!seen && Date.now() - t0 > 5000)) endRound();
        return;
      }
      if (seen && !stillWaiting(e)) {   // decided (by this user or by somebody else meanwhile)
        clearInterval(watching); watching = null;
        var scrim = document.querySelector('.ls-scrim'); if (scrim) scrim.click();   // the module's sheet closes
        play('done'); buzz(20);
        R.list.splice(R.i, 1);
        setTimeout(function () { afterDecision(R); }, 900);
        return;
      }
      if ((seen && !open) || (!seen && Date.now() - t0 > 6000)) endRound();   // closed without deciding
    }, 600);
  }
  async function afterDecision(R) {
    if (ROUND !== R) return;
    await refreshAll();
    // what is waiting now (the entry just decided is gone; a new one is added at the end)
    var have = {}; R.list.forEach(function (x) { have[x.key] = 1; });
    gather().forEach(function (x) { if (!have[x.key]) R.list.push(x); });
    R.list = R.list.filter(stillWaiting);
    if (!R.list.length) { play('empty'); endRound(); return; }
    if (R.i >= R.list.length) R.i = 0;
    if (!ready(true)) { endRound(); return; }
    draw(true);
  }

  /* ── when ───────────────────────────────────────────────────────────── */
  // nothing else on screen: no sheet / popup / lock screen / saver, a visible page, somebody logged in
  function ready(ignoreMine) {
    if (!loggedIn() || locked() || document.visibilityState !== 'visible') return false;
    if (document.querySelector('.ls-sheet,.lv-pop:not(#aprq),.ls-lock,.ls-saver')) return false;
    if (!ignoreMine && POP) return false;
    return true;
  }
  async function startRound() {
    if (ROUND) return;
    ROUND = { list: [], i: 0, busy: true };
    var R = ROUND;
    await refreshAll();
    if (ROUND !== R) return;
    var list = gather();
    if (!list.length) { ROUND = null; due = Date.now() + EVERY; return; }
    if (!ready()) { ROUND = null; due = Date.now() + 20000; return; }   // something opened meanwhile: try again soon
    R.list = list; R.i = 0; R.busy = false;
    draw(true);
  }
  setInterval(function () {
    if (ROUND || Date.now() < due) return;
    if (!ready()) { return; }
    startRound();
  }, 4000);
  // the user left the screen and came back, or the page came back from the back / forward cache: look again at once
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && !ROUND && Date.now() >= due - EVERY + 60000) due = Math.min(due, Date.now() + 1500); });
  window.addEventListener('pageshow', function (e) { if (e.persisted && !ROUND) due = Date.now() + 1500; });
  // the Lock screen came on: the card steps aside
  setInterval(function () { if (POP && locked()) endRound(); }, 2000);
  // a fresh login on this page: the first round soon after the home screen appears
  var wasIn = false;
  setInterval(function () { var n = loggedIn(); if (n && !wasIn && !ROUND) due = Math.min(due, Date.now() + FIRST_AFTER); wasIn = n; }, 1500);
})();
