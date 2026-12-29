/* ═══════════════════════════════════════════════════════════════════════════════
   LAUNCHER: House Keeping rating for the Host   (launcher.html; server sql/HOUSEKEEPING_RATING_MIGRATION.sql)       2026-12-30
   ───────────────────────────────────────────────────────────────────────────────
   When a user Confirms a House Keeping complaint with a star rating, the Host who finished it sees it HERE, on the launcher, with a win sound:
   a full-screen card "YOU GOT 5 STAR" (gold stars, confetti, a short fanfare). Several new ratings come one after another. The Host closes each one
   (hk_rating_seen_save), so it is shown once; a rating given again after the user took the confirmation back is new again.
   hk_rating_inbox(token) answers only the ratings of complaints this login finished (host_uid); a login without the House Keeping app gets nothing.
   The sound is made with Web Audio (no file). A phone may keep the sound muted until the first touch: then it plays at the first tap.
   Never shown on the login screen or while the Lock screen is on; re-read every 30 s while the page is visible and when it comes back.
   Plain classic script, same style as launcher-visout.js.
   ═══════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.self !== window.top) return;

  var K_TOKEN = 'sarv_sso_token', K_LOCK = 'sarv_launcher_locked';
  var POLL_MS = 30000;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function tok() { try { return localStorage.getItem(K_TOKEN) || ''; } catch (e) { return ''; } }
  function locked() { try { return !!localStorage.getItem(K_LOCK); } catch (e) { return false; } }
  function loggedIn() { var h = $('homeWrap'); return !!tok() && !!h && h.style.display !== 'none'; }
  function sbc() { try { return SB; } catch (e) { return null; } }
  function buzz(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { } }
  function when(iso) {
    var d = new Date(iso); if (isNaN(d)) return '';
    try { return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) + ', ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }); } catch (e) { return d.toString(); }
  }

  /* ── the win sound (Web Audio): 4-5 stars a full fanfare, 1-3 stars a softer rising chime ── */
  var ctx = null, pending = 0;
  function audio() {
    if (ctx) return ctx;
    try { var A = window.AudioContext || window.webkitAudioContext; if (A) ctx = new A(); } catch (e) { ctx = null; }
    return ctx;
  }
  function note(c, f, t0, dur, vol, type) {
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || 'triangle'; o.frequency.setValueAtTime(f, t0);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  function fanfare(stars) {
    var c = audio(); if (!c) return false;
    if (c.state === 'suspended') { try { c.resume(); } catch (e) { } }
    if (c.state !== 'running') return false;
    var t = c.currentTime + 0.03, C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5, E6 = 1318.5, G6 = 1568;
    if (stars >= 4) {
      // da-da-da-DAAA, then a sparkle: the "you won" tune
      note(c, C5, t, 0.16, 0.22); note(c, C5, t + 0.16, 0.16, 0.22); note(c, C5, t + 0.32, 0.16, 0.22);
      note(c, G5, t + 0.48, 0.5, 0.26); note(c, E5, t + 0.48, 0.5, 0.18, 'sine'); note(c, C6, t + 0.48, 0.5, 0.14, 'sine');
      note(c, C6, t + 1.0, 0.7, 0.26); note(c, E6, t + 1.0, 0.7, 0.2, 'sine'); note(c, G6, t + 1.0, 0.7, 0.14, 'sine');
      for (var i = 0; i < (stars === 5 ? 9 : 5); i++) note(c, 1760 + (i % 4) * 330, t + 1.15 + i * 0.07, 0.25, 0.07, 'sine');
    } else {
      note(c, C5, t, 0.2, 0.2); note(c, E5, t + 0.2, 0.2, 0.2); note(c, G5, t + 0.4, 0.45, 0.22); note(c, C6, t + 0.4, 0.45, 0.1, 'sine');
    }
    return true;
  }
  // a phone may keep the sound muted until the first touch: play it then
  function playOrWait(stars) {
    if (fanfare(stars)) { pending = 0; return; }
    pending = stars;
    var once = function () { document.removeEventListener('pointerdown', once, true); document.removeEventListener('keydown', once, true); if (pending) { var s = pending; pending = 0; setTimeout(function () { fanfare(s); }, 60); } };
    document.addEventListener('pointerdown', once, true); document.addEventListener('keydown', once, true);
  }

  /* ── styles (own, prefix hkr-) ── */
  function css() {
    if ($('hkr-css')) return;
    var s = document.createElement('style'); s.id = 'hkr-css';
    s.textContent =
      '#hkr-ov{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.62);display:flex;align-items:center;justify-content:center;padding:18px;opacity:0;transition:opacity .3s;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}' +
      '#hkr-ov.in{opacity:1}' +
      '.hkr-card{position:relative;width:100%;max-width:380px;border-radius:26px;padding:26px 22px 20px;text-align:center;overflow:hidden;color:#4a3300;background:linear-gradient(160deg,#fffbe8,#ffe9a0 55%,#ffd24d);border:2px solid #e0a800;box-shadow:0 20px 60px rgba(0,0,0,.45),0 0 0 6px rgba(255,210,77,.25);transform:scale(.85) translateY(20px);transition:transform .45s cubic-bezier(.2,.9,.25,1.15)}' +
      '#hkr-ov.in .hkr-card{transform:none}' +
      '.hkr-top{font-size:12px;font-weight:800;letter-spacing:.14em;color:#8a6200;margin-bottom:6px}' +
      '.hkr-stars{display:flex;justify-content:center;gap:4px;margin:6px 0 10px}' +
      '.hkr-stars svg{width:46px;height:46px;stroke:#a87400;stroke-width:1.2;stroke-linejoin:round;fill:rgba(168,116,0,.12);opacity:0;transform:scale(.2) rotate(-40deg)}' +
      '.hkr-stars svg.on{fill:url(#hkr-gold);filter:drop-shadow(0 3px 5px rgba(160,110,0,.55))}' +
      '#hkr-ov.in .hkr-stars svg{animation:hkrPop .5s cubic-bezier(.2,.9,.25,1.3) forwards}' +
      '@keyframes hkrPop{to{opacity:1;transform:none}}' +
      '.hkr-big{font-size:30px;font-weight:900;letter-spacing:.02em;line-height:1.1;color:#5a3d00;text-shadow:0 1px 0 rgba(255,255,255,.7)}' +
      '.hkr-area{margin-top:10px;font-size:18px;font-weight:800}' +
      '.hkr-sub{margin-top:3px;font-size:13px;font-weight:600;color:#7a5600}' +
      '.hkr-score{display:inline-block;margin-top:10px;padding:4px 12px;border-radius:99px;background:rgba(90,61,0,.12);font-size:13px;font-weight:800}' +
      '.hkr-btn{margin-top:16px;width:100%;min-height:50px;border:0;border-radius:14px;font:inherit;font-weight:900;font-size:17px;color:#fff;background:linear-gradient(180deg,#34c759,#1faa45);box-shadow:0 4px 12px rgba(31,170,69,.45);cursor:pointer}' +
      '.hkr-n{margin-top:8px;font-size:12px;font-weight:700;color:#8a6200;min-height:14px}' +
      '.hkr-conf{position:absolute;top:-12px;width:9px;height:14px;border-radius:2px;opacity:0;animation:hkrFall 2.6s ease-in forwards}' +
      '@keyframes hkrFall{0%{opacity:1;transform:translateY(0) rotate(0)}100%{opacity:1;transform:translateY(520px) rotate(620deg)}}' +
      '@media(prefers-reduced-motion:reduce){.hkr-conf{display:none}#hkr-ov.in .hkr-stars svg{animation:none;opacity:1;transform:none}.hkr-card{transition:none}}';
    document.head.appendChild(s);
  }
  var STAR = '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>';
  function confetti(card) {
    var cols = ['#ff3b30', '#34c759', '#007aff', '#ff9500', '#af52de', '#ffffff', '#ff2d92'];
    for (var i = 0; i < 34; i++) {
      var e = document.createElement('i'); e.className = 'hkr-conf';
      e.style.left = (Math.random() * 100) + '%'; e.style.background = cols[i % cols.length];
      e.style.animationDelay = (Math.random() * 0.9).toFixed(2) + 's'; e.style.animationDuration = (2 + Math.random() * 1.6).toFixed(2) + 's';
      card.appendChild(e);
    }
  }

  /* ── the queue ── */
  var queue = [], shown = {}, open = false, polling = false;
  function showNext() {
    if (open) return;
    var r = queue.shift(); if (!r) return;
    open = true; css();
    var stars = Math.max(1, Math.min(5, +r.stars || 1));
    var ov = document.createElement('div'); ov.id = 'hkr-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    var sv = '';
    for (var i = 1; i <= 5; i++) sv += '<svg viewBox="0 0 24 24" class="' + (i <= stars ? 'on' : '') + '" style="animation-delay:' + (0.18 + i * 0.12).toFixed(2) + 's" aria-hidden="true">' + STAR + '</svg>';
    ov.innerHTML = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="hkr-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0a0"/><stop offset=".5" stop-color="#ffc400"/><stop offset="1" stop-color="#d58a00"/></linearGradient></defs></svg>' +
      '<div class="hkr-card"><div class="hkr-top">HOUSE KEEPING RATING</div><div class="hkr-stars">' + sv + '</div>' +
      '<div class="hkr-big">YOU GOT ' + stars + ' STAR</div>' +
      '<div class="hkr-area">' + esc(r.area || '') + '</div>' +
      '<div class="hkr-sub">' + esc(r.no || '') + (r.unit ? ' · ' + esc(r.unit) : '') + '<br>Rated by ' + esc(r.by || 'the user') + (r.ratedAt ? ' · ' + esc(when(r.ratedAt)) : '') + '</div>' +
      (r.score != null ? '<div class="hkr-score">Your score ' + esc(r.score) + ' / 100' + (r.delayDays ? ' · ' + esc(r.delayDays) + ' day' + (r.delayDays > 1 ? 's' : '') + ' late' : ' · on time') + '</div>' : '') +
      '<button class="hkr-btn" type="button">' + (queue.length ? 'Next' : 'Great!') + '</button>' +
      '<div class="hkr-n">' + (queue.length ? (queue.length + ' more rating' + (queue.length > 1 ? 's' : '') + ' waiting') : '') + '</div></div>';
    document.body.appendChild(ov);
    requestAnimationFrame(function () { ov.classList.add('in'); });
    if (stars >= 3) confetti(ov.querySelector('.hkr-card'));
    playOrWait(stars); buzz(stars >= 4 ? [60, 40, 60, 40, 140] : [60]);
    var closed = false;
    function onKey(e) { if (e.key === 'Escape' || e.key === 'Enter') close(); }
    function close() {
      if (closed) return; closed = true; document.removeEventListener('keydown', onKey);
      ov.classList.remove('in');
      var sb = sbc();
      try { if (sb) sb.rpc('hk_rating_seen_save', { p_token: tok(), p_ids: [r.id] }).then(function () { }, function () { }); } catch (e) { }
      setTimeout(function () { ov.remove(); open = false; showNext(); }, 280);
    }
    ov.querySelector('.hkr-btn').addEventListener('click', close);
    document.addEventListener('keydown', onKey);
  }
  async function poll() {
    if (polling || open || document.hidden || locked() || !loggedIn()) return;
    var sb = sbc(); if (!sb) return;
    polling = true;
    try {
      var r = await sb.rpc('hk_rating_inbox', { p_token: tok() });
      if (!r.error && r.data && r.data.success && r.data.rows) {
        r.data.rows.forEach(function (x) { if (shown[x.id] !== x.ratedAt) { shown[x.id] = x.ratedAt; queue.push(x); } });   // a rating given again later has a new time, so it is new again
        showNext();
      }
    } catch (e) { }
    polling = false;
  }
  setTimeout(poll, 2500);
  setInterval(poll, POLL_MS);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(poll, 600); });
  window.hkRatingCheck = poll;   // for a console check
})();
