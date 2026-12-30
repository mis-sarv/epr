/* HELP DESK · the app behind help-desk.html (2026-12-30)
   ─────────────────────────────────────────────────────────────────────────────────────────────
   Every query raised with the gear button of any page (help-widget.js) is followed here:
     • a USER sees only their own queries, the ADMIN sees everyone's (the server decides: help_list
       answers "mine" to a user even when the page asks for "all");
     • the Admin answers in the thread and marks it "Resolve & revert"; every later message about the
       same issue stays in the SAME query, so the whole story is in one place;
     • ONLY the user who raised it can CLOSE it, and only with a 1-5 star rating; a closed query is
       locked for ever, and "Ask again" raises a NEW query that names the closed one (a chain).
   Server: sql/HELP_DESK_MIGRATION.sql (help_list / help_get / help_reply_save / help_status_save /
   help_close_save / help_create / help_seen_save / help_counts; all token-checked).

   FUTURE PROOF: a new tab = one entry in TABS; a new status = one entry in ST (+ its rule in the
   SQL); a new line on a card = one line in cardHtml. Nothing here knows about any single app. */
(function () {
  'use strict';
  var HOST = 'jdlzgjgxxjkjejkhvdij.supabase.co';
  var ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpkbHpnamd4eGpramVqa2h2ZGlqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwODUwMDcsImV4cCI6MjEwNTY2MTAwN30.ow4i6e78i-dGoJJh2-N4FX6EQE7f2FRQDgCMJHpxAWk';
  var POLL = 15000, CNT = 'sarv_help_cnt_v1';

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  var ls = function (k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };

  /* ── state ─────────────────────────────────────────────────────────── */
  var S = { rows: [], admin: false, me: null, tab: '', q: '', open: null, msgs: [], busy: false, loaded: false, err: '', stars: 0, shot: null };

  /* the tabs: who sees which, and which rows they keep. One entry = one tab. */
  var TABS = [
    { k: 'todo',   label: 'To answer', admin: true,  keep: function (r) { return r.status !== 'CLOSED' && (r.status === 'OPEN' || r.newForAdmin); } },
    { k: 'open',   label: 'Open',      admin: false, keep: function (r) { return r.status !== 'CLOSED'; } },
    { k: 'allopen',label: 'All open',  admin: true,  keep: function (r) { return r.status !== 'CLOSED'; } },
    { k: 'mine',   label: 'Raised by me', admin: true, keep: function (r) { return r.mine; } },
    { k: 'closed', label: 'Closed',    admin: null,  keep: function (r) { return r.status === 'CLOSED'; } }
  ];
  var ST = {
    OPEN:        { label: 'Waiting for the Admin', cls: 'b-open' },
    IN_PROGRESS: { label: 'Admin is on it',        cls: 'b-prog' },
    RESOLVED:    { label: 'Resolved · please check and close', cls: 'b-res' },
    CLOSED:      { label: 'Closed',                cls: 'b-closed' }
  };
  var stOf = function (s) { return ST[s] || { label: s || '-', cls: 'b-closed' }; };

  /* ── server ────────────────────────────────────────────────────────── */
  function rpc(fn, body) {
    var tok = ls('sarv_sso_token');
    if (!tok) return Promise.reject(new Error('NO_SESSION'));
    body = body || {}; body.p_token = tok;
    return fetch('https://' + HOST + '/rest/v1/rpc/' + fn, {
      method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + ANON, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json().catch(function () { return null; }); })
      .then(function (d) {
        if (d && d.success) return d;
        var e = (d && (d.error || d.message)) || 'FAILED';
        if (/function|does not exist|schema cache/i.test(String(e))) e = 'NOT_SET_UP';
        throw new Error(e);
      });
  }
  var WHY = {
    NOT_SET_UP: 'The Help Desk is not set up on the server yet: run sql/HELP_DESK_MIGRATION.sql.',
    NO_SESSION: 'You are not logged in any more. Open the Apps page and log in again.',
    NOT_ALLOWED: 'This query is not yours.', RAISER_ONLY: 'Only the person who raised the query can close it.',
    STARS_REQUIRED: 'Give 1 to 5 stars to close it.', ANSWER_REQUIRED: 'Write the answer for the user first.',
    CLOSED: 'This query is closed. Use "Ask again" to raise a new one.', ALREADY_CLOSED: 'It is already closed.',
    ADMIN_ONLY: 'Only the Admin can do that.', EMPTY: 'Write something (or attach a picture).',
    REMARKS_SHORT: 'Write a little more (at least 5 letters).', BAD_SHOT: 'That picture could not be saved.',
    USER_INACTIVE: 'This login is switched off. Ask the Admin.'
  };
  var say = function (e) { var k = String((e && e.message) || e || ''); return WHY[k] || k || 'Something went wrong'; };

  function toast(msg, kind) {
    var box = $('toasts'); if (!box) return;
    var d = document.createElement('div');
    d.className = 'toast' + (kind ? ' ' + kind : '');
    d.innerHTML = msg;
    box.appendChild(d);
    setTimeout(function () { d.remove(); }, kind === 'error' ? 6000 : 3600);
  }
  function saveCounts() {
    rpc('help_counts').then(function (d) {
      try { localStorage.setItem(CNT, JSON.stringify({ at: Date.now(), mineReply: d.mineReply || 0, adminTodo: d.adminTodo || 0, mineOpen: d.mineOpen || 0, admin: !!d.admin })); } catch (e) {}
    }, function () {});
  }

  /* ── pictures ──────────────────────────────────────────────────────── */
  function big(src) {
    var d = document.createElement('div');
    d.className = 'big';
    d.innerHTML = '<img alt="Screenshot">';
    d.querySelector('img').src = src;
    d.addEventListener('click', function () { d.remove(); });
    document.body.appendChild(d);
  }
  function shrinkFile(file) {
    return new Promise(function (res) {
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          var MAX = 1600, w = img.width, h = img.height, s = Math.min(1, MAX / Math.max(w, h));
          var cv = document.createElement('canvas');
          cv.width = Math.round(w * s); cv.height = Math.round(h * s);
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          try { res(cv.toDataURL('image/jpeg', 0.82)); } catch (e) { res(null); }
        };
        img.onerror = function () { res(null); };
        img.src = fr.result;
      };
      fr.onerror = function () { res(null); };
      fr.readAsDataURL(file);
    });
  }
  function upload(dataUrl) {
    if (!dataUrl) return Promise.resolve(null);
    if (!window.sarvPhotoUpload) return Promise.resolve(dataUrl);
    return window.sarvPhotoUpload(dataUrl, 'help').then(function (l) { return l || dataUrl; }, function () { return dataUrl; });
  }

  /* ── dates ─────────────────────────────────────────────────────────── */
  function when(v) {
    if (!v) return '';
    var d = new Date(v); if (isNaN(d)) return '';
    var t = Date.now() - d.getTime();
    if (t < 60000) return 'just now';
    if (t < 3600000) return Math.round(t / 60000) + ' min ago';
    if (t < 86400000) return Math.round(t / 3600000) + ' h ago';
    return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
  var starTxt = function (n) { return n ? '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n) : ''; };

  /* ── search ────────────────────────────────────────────────────────── */
  function hay(r) {
    return [r.no, r.title, r.remarks, r.by, r.byEmp, r.pageTitle, r.page, r.appKey, r.status, r.takenBy, r.closedBy].filter(Boolean).join(' ').toUpperCase();
  }
  function match(r, q) {
    if (!q) return true;
    var h = hay(r);
    return q.toUpperCase().split(/\s+/).filter(Boolean).every(function (w) { return h.indexOf(w) >= 0; });
  }

  /* ── the list ──────────────────────────────────────────────────────── */
  function tabsFor() { return TABS.filter(function (t) { return t.admin === null || t.admin === S.admin; }); }
  function rowsOf(tab) {
    var t = TABS.filter(function (x) { return x.k === tab; })[0];
    return S.rows.filter(function (r) { return (!t || t.keep(r)) && match(r, S.q); });
  }
  function cardHtml(r) {
    var st = stOf(r.status), wait = r.newForUser && r.mine, waitA = r.newForAdmin && S.admin && !r.mine;
    return '<button type="button" class="card" data-id="' + r.id + '">'
      + (r.shot ? '<img class="thumb" data-shot="' + esc(r.shot) + '" alt="">' : '')
      + '<div class="r1"><span class="no">' + esc(r.no) + '</span>'
      + '<span class="badge ' + st.cls + '">' + esc(st.label) + '</span>'
      + ((wait || waitA) ? '<span class="dot" title="New message"></span>' : '')
      + (r.stars ? '<span class="stars">' + starTxt(r.stars) + '</span>' : '')
      + '</div>'
      + '<div class="ttl">' + esc(r.title || r.remarks || '') + '</div>'
      + '<div class="meta">'
      + (S.admin && !r.mine ? esc(r.by || '') + (r.byEmp ? ' (' + esc(r.byEmp) + ')' : '') + ' · ' : '')
      + (r.pageTitle ? esc(r.pageTitle) + ' · ' : '')
      + when(r.at) + (r.msgs ? ' · ' + r.msgs + ' message' + (r.msgs > 1 ? 's' : '') : '')
      + (r.lastAt && r.msgs ? ' · last ' + when(r.lastAt) : '')
      + (r.parentNo ? ' · after ' + esc(r.parentNo) : '')
      + '</div></button>';
  }
  function paintList() {
    var tabs = tabsFor();
    if (!S.tab || !tabs.some(function (t) { return t.k === S.tab; })) S.tab = tabs[0].k;
    var counts = {};
    tabs.forEach(function (t) { counts[t.k] = S.rows.filter(function (r) { return t.keep(r) && (t.k === 'todo' || t.k === 'open' ? true : true); }).length; });
    var todoN = S.rows.filter(function (r) { return S.admin ? (r.status === 'OPEN' || r.newForAdmin) && r.status !== 'CLOSED' : r.mine && r.newForUser && r.status !== 'CLOSED'; }).length;
    var rows = rowsOf(S.tab);
    $('app').innerHTML =
      '<div class="nav"><div class="nav-top">'
      + '<button type="button" class="nbtn" id="bApps">Apps</button>'
      + '<span class="t">Help Desk</span>'
      + '<button type="button" class="nbtn" id="bRefresh">Refresh</button>'
      + '</div></div>'
      + '<div class="large"><h1>Help Desk</h1><p>'
      + (S.admin ? 'Every user\'s query. Answer it, then the user closes it with a rating.'
                 : 'Your queries. Tap the gear button on any screen to raise a new one.') + '</p></div>'
      + '<div class="seg">' + tabs.map(function (t) {
          var n = t.k === 'todo' || (t.k === 'open' && !S.admin) ? todoN : 0;
          return '<button type="button" data-tab="' + t.k + '" class="' + (t.k === S.tab ? 'on' : '') + '">' + esc(t.label)
            + (n ? '<span class="n">' + n + '</span>' : '') + '</button>';
        }).join('') + '</div>'
      + '<div class="search"><span style="opacity:.5">🔍</span><input id="q" type="search" placeholder="Search number, text, user, screen" value="' + esc(S.q) + '" autocomplete="off" data-no-caps></div>'
      + '<div class="err' + (S.err ? ' on' : '') + '">' + esc(S.err) + '</div>'
      + '<div class="list">' + (rows.length ? rows.map(cardHtml).join('')
          : '<div class="empty">' + (S.loaded
              ? (S.q ? 'Nothing matches “' + esc(S.q) + '”.' : (S.tab === 'closed' ? 'No closed query yet.' : S.admin ? 'Nothing is waiting. 👍' : 'No query yet.<br><br>Open any screen and tap the floating gear button to report a problem with its screenshot.'))
              : '<span class="spin"></span>Loading…') + '</div>') + '</div>';
    wireList();
  }
  function wireList() {
    $('bApps').addEventListener('click', function () { location.href = 'launcher.html'; });
    $('bRefresh').addEventListener('click', function () { load(true); });
    [].forEach.call(document.querySelectorAll('[data-tab]'), function (b) {
      b.addEventListener('click', function () { S.tab = b.getAttribute('data-tab'); paintList(); });
    });
    var q = $('q');
    q.addEventListener('input', function () { S.q = q.value; var at = q.selectionStart; paintList(); var n = $('q'); if (n) { n.focus(); try { n.setSelectionRange(at, at); } catch (e) {} } });
    [].forEach.call(document.querySelectorAll('.card'), function (c) {
      c.addEventListener('click', function (e) {
        var sh = e.target && e.target.getAttribute && e.target.getAttribute('data-shot');
        if (sh) { e.stopPropagation(); big(sh); return; }
        openThread(+c.getAttribute('data-id'));
      });
    });
    [].forEach.call(document.querySelectorAll('.thumb[data-shot]'), function (im) { im.src = im.getAttribute('data-shot'); });
  }

  /* ── the thread ────────────────────────────────────────────────────── */
  function msgHtml(m) {
    if (m.kind === 'SYSTEM') return '<div class="msg sys">' + esc(m.body || '') + '</div>';
    var mine = (m.kind === 'USER') === !!(S.open && S.open.mine);
    return '<div class="msg' + (mine ? ' me' : '') + '">'
      + '<div class="who">' + esc(m.by || (m.kind === 'ADMIN' ? 'Admin' : 'User')) + ' · ' + when(m.at) + '</div>'
      + (m.body ? '<div class="bd">' + esc(m.body) + '</div>' : '')
      + (m.shot ? '<img data-shot="' + esc(m.shot) + '" alt="Picture">' : '')
      + '</div>';
  }
  function paintThread() {
    var r = S.open, st = stOf(r.status), inf = r.info || {};
    var canWrite = r.status !== 'CLOSED';
    var html =
      '<div class="nav"><div class="nav-top">'
      + '<button type="button" class="nbtn" id="bBack">‹ Back</button>'
      + '<span class="t">' + esc(r.no) + '</span>'
      + '<button type="button" class="nbtn" id="bRefresh">Refresh</button>'
      + '</div></div>'
      + '<div class="th">'
      + '<div class="q-head">'
      +   '<div class="r1"><span class="badge ' + st.cls + '">' + esc(st.label) + '</span>'
      +   (r.stars ? ' <span class="stars">' + starTxt(r.stars) + '</span>' : '') + '</div>'
      +   '<h2>' + esc(r.remarks || r.title || '') + '</h2>'
      +   '<div class="meta">'
      +     'Raised by ' + esc(r.by || '') + (r.byEmp ? ' (' + esc(r.byEmp) + ')' : '') + ' · ' + when(r.at) + '<br>'
      +     (r.pageTitle ? 'Screen: ' + esc(r.pageTitle) + '<br>' : '')
      +     (r.page ? 'Page: ' + esc(r.page) + '<br>' : '')
      +     (S.admin && (inf.ua || inf.view) ? 'Device: ' + esc([inf.view, inf.apk ? 'app' : 'browser', (inf.ua || '').replace(/^Mozilla\/[\d.]+ /, '').slice(0, 70)].filter(Boolean).join(' · ')) + '<br>' : '')
      +     (r.takenBy ? 'With: ' + esc(r.takenBy) + '<br>' : '')
      +     (r.resolvedBy ? 'Resolved by ' + esc(r.resolvedBy) + ' · ' + when(r.resolvedAt) + '<br>' : '')
      +     (r.closedBy ? 'Closed by ' + esc(r.closedBy) + ' · ' + when(r.closedAt) + (r.closeRemarks ? ' · ' + esc(r.closeRemarks) : '') : '')
      +   '</div>'
      +   (r.shot ? '<img class="shot" data-shot="' + esc(r.shot) + '" alt="Screenshot of the screen">' : '')
      + '</div>'
      + S.msgs.map(msgHtml).join('')
      + '<div class="act">';

    if (canWrite) {
      html += '<textarea class="rep" id="rep" placeholder="' + (S.admin && !r.mine ? 'Answer for the user…' : 'Write here if the issue is not over, or add what else happens…') + '" maxlength="4000"></textarea>'
        + '<div class="shotbox"><label class="btn gray row" style="flex:0 0 auto;padding:0 14px">Add a picture<input id="pic" type="file" accept="image/*" hidden></label>'
        + '<span id="picPrev"></span></div>'
        + '<div class="brow"><button type="button" class="btn" id="bSend">Send</button>'
        + (S.admin && !r.mine ? '<button type="button" class="btn ok" id="bRes">Resolve &amp; revert</button>' : '') + '</div>';
      if (r.mine) html += '<button type="button" class="btn sec2" id="bClose">Close this query with a rating</button>';
    } else {
      html += '<div class="note">This query is closed' + (r.stars ? ' with ' + r.stars + ' star' + (r.stars > 1 ? 's' : '') : '') + '. Nothing can be written on it any more — the record stays as it is.</div>'
        + (r.mine ? '<button type="button" class="btn sec2" id="bAgain">Ask again (a new query, linked to this one)</button>' : '');
    }
    html += '</div></div>';
    $('app').innerHTML = html;
    wireThread();
  }
  function wireThread() {
    var r = S.open;
    $('bBack').addEventListener('click', backToList);
    $('bRefresh').addEventListener('click', function () { openThread(r.id, true); });
    [].forEach.call(document.querySelectorAll('[data-shot]'), function (im) {
      im.src = im.getAttribute('data-shot');
      im.addEventListener('click', function () { big(im.getAttribute('data-shot')); });
    });
    var pic = $('pic');
    if (pic) pic.addEventListener('change', function () {
      var f = pic.files && pic.files[0]; if (!f) return;
      shrinkFile(f).then(function (d) {
        S.shot = d;
        var p = $('picPrev');
        if (p) {
          p.innerHTML = d ? '<img alt="Picture"><button type="button" class="btn gray row" style="padding:0 12px;width:auto;display:inline-flex;margin-left:8px" id="picX">Remove</button>' : 'Could not read that picture';
          if (d) {
            p.querySelector('img').src = d;
            p.querySelector('img').addEventListener('click', function () { big(d); });
            $('picX').addEventListener('click', function () { S.shot = null; p.innerHTML = ''; pic.value = ''; });
          }
        }
      });
    });
    if ($('bSend')) $('bSend').addEventListener('click', function () { reply(false); });
    if ($('bRes')) $('bRes').addEventListener('click', function () { reply(true); });
    if ($('bClose')) $('bClose').addEventListener('click', closeSheet);
    if ($('bAgain')) $('bAgain').addEventListener('click', againSheet);
  }

  function reply(resolve) {
    if (S.busy) return;
    var r = S.open, ta = $('rep'), txt = (ta && ta.value || '').trim();
    if (resolve && txt.length < 3) { toast('Write the answer for the user first.', 'warn'); if (ta) ta.focus(); return; }
    if (!resolve && txt.length < 2 && !S.shot) { toast('Write something (or add a picture).', 'warn'); if (ta) ta.focus(); return; }
    S.busy = true;
    var bs = $('bSend'), br = $('bRes');
    if (bs) bs.disabled = true; if (br) br.disabled = true;
    upload(S.shot).then(function (link) {
      return resolve
        ? rpc('help_status_save', { p_id: r.id, p_status: 'RESOLVED', p_text: txt, p_shot: link })
        : rpc('help_reply_save', { p_id: r.id, p_text: txt, p_shot: link });
    }).then(function () {
      S.shot = null;
      toast(resolve ? 'Marked resolved and sent to the user.' : 'Sent.');
      saveCounts();
      return openThread(r.id, true);
    }).catch(function (e) {
      toast(esc(say(e)), 'error');
      if (bs) bs.disabled = false; if (br) br.disabled = false;
    }).then(function () { S.busy = false; });
  }

  /* close: the raiser only, 1-5 stars */
  function closeSheet() {
    var r = S.open;
    S.stars = 0;
    var ov = document.createElement('div');
    ov.className = 'big';
    ov.style.cursor = 'auto';
    ov.innerHTML = '<div style="background:var(--card);color:var(--txt);border-radius:16px;max-width:380px;width:92%;padding:16px;box-shadow:0 20px 60px rgba(0,0,0,.45)">'
      + '<div style="font-weight:700;font-size:17px;text-align:center">Close ' + esc(r.no) + '</div>'
      + '<div style="font-size:13px;color:var(--sub);text-align:center;margin-top:6px">How well was it solved? Give a rating (1-5) to close it. After that nothing more can be written on it.</div>'
      + '<div class="rate" id="rate">' + [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" data-s="' + n + '" aria-label="' + n + ' star">★</button>'; }).join('') + '</div>'
      + '<div style="text-align:center;font-size:12.5px;color:var(--sub);min-height:18px" id="rateTxt"></div>'
      + '<textarea class="rep" id="cRem" placeholder="Anything to add (optional)" maxlength="2000" style="margin-top:10px;min-height:66px"></textarea>'
      + '<div class="brow" style="margin-top:12px"><button type="button" class="btn gray" id="cX">Cancel</button>'
      + '<button type="button" class="btn ok" id="cGo" disabled>Close with rating</button></div></div>';
    document.body.appendChild(ov);
    var WORDS = ['', 'Not solved', 'Partly solved', 'Okay', 'Good', 'Very good'];
    [].forEach.call(ov.querySelectorAll('[data-s]'), function (b) {
      b.addEventListener('click', function () {
        S.stars = +b.getAttribute('data-s');
        [].forEach.call(ov.querySelectorAll('[data-s]'), function (x) { x.classList.toggle('on', +x.getAttribute('data-s') <= S.stars); });
        ov.querySelector('#rateTxt').textContent = WORDS[S.stars] || '';
        ov.querySelector('#cGo').disabled = false;
      });
    });
    ov.querySelector('#cX').addEventListener('click', function () { ov.remove(); });
    ov.querySelector('#cGo').addEventListener('click', function () {
      if (!S.stars) return;
      var go = ov.querySelector('#cGo'); go.disabled = true; go.textContent = 'Closing…';
      rpc('help_close_save', { p_id: r.id, p_stars: S.stars, p_text: (ov.querySelector('#cRem').value || '').trim() })
        .then(function () { ov.remove(); toast('Closed with ' + S.stars + ' star' + (S.stars > 1 ? 's' : '') + '. Thank you.'); saveCounts(); return openThread(r.id, true); })
        .catch(function (e) { toast(esc(say(e)), 'error'); go.disabled = false; go.textContent = 'Close with rating'; });
    });
  }

  /* ask again: a NEW query that names the closed one */
  function againSheet() {
    var r = S.open;
    var ov = document.createElement('div');
    ov.className = 'big'; ov.style.cursor = 'auto';
    ov.innerHTML = '<div style="background:var(--card);color:var(--txt);border-radius:16px;max-width:420px;width:94%;padding:16px;box-shadow:0 20px 60px rgba(0,0,0,.45)">'
      + '<div style="font-weight:700;font-size:17px">Ask again</div>'
      + '<div style="font-size:13px;color:var(--sub);margin-top:6px">A NEW query is raised and it names ' + esc(r.no) + ', so the Admin sees what was done last time.</div>'
      + '<textarea class="rep" id="aTxt" placeholder="What is happening now?" maxlength="4000" style="margin-top:10px"></textarea>'
      + '<div class="brow" style="margin-top:12px"><button type="button" class="btn gray" id="aX">Cancel</button>'
      + '<button type="button" class="btn" id="aGo">Raise it</button></div></div>';
    document.body.appendChild(ov);
    ov.querySelector('#aX').addEventListener('click', function () { ov.remove(); });
    ov.querySelector('#aGo').addEventListener('click', function () {
      var txt = (ov.querySelector('#aTxt').value || '').trim();
      if (txt.length < 5) { toast('Write a little more (at least 5 letters).', 'warn'); return; }
      var go = ov.querySelector('#aGo'); go.disabled = true; go.textContent = 'Sending…';
      rpc('help_create', { p_remarks: txt, p_page: r.page, p_title: r.pageTitle, p_info: { appKey: r.appKey, again: r.no }, p_parent: r.no })
        .then(function (d) { ov.remove(); toast('Raised as <b>' + esc(d.no) + '</b>.'); saveCounts(); return load(true).then(function () { openThread(d.id, true); }); })
        .catch(function (e) { toast(esc(say(e)), 'error'); go.disabled = false; go.textContent = 'Raise it'; });
    });
  }

  /* ── open / back / load ────────────────────────────────────────────── */
  function openThread(id, quiet) {
    if (!quiet) $('app').innerHTML = '<div id="boot"><span class="spin"></span>Opening…</div>';
    return rpc('help_get', { p_id: id }).then(function (d) {
      S.open = d.row; S.msgs = d.msgs || []; S.admin = !!d.admin;
      try { location.hash = '#q=' + encodeURIComponent(d.row.no); } catch (e) {}
      paintThread();
      rpc('help_seen_save', { p_id: id }).then(function () { saveCounts(); }, function () {});
      // the row in the list behind it keeps the new state
      S.rows = S.rows.map(function (r) { return r.id === d.row.id ? d.row : r; });
    }, function (e) {
      toast(esc(say(e)), 'error');
      backToList();
    });
  }
  function backToList() {
    S.open = null; S.msgs = []; S.shot = null;
    try { location.hash = ''; } catch (e) {}
    paintList();
    load(true);
  }
  function load(quiet) {
    if (!quiet) S.err = '';
    return rpc('help_list', { p_scope: 'all', p_limit: 500 }).then(function (d) {
      S.rows = d.rows || []; S.admin = !!d.admin; S.me = d.me || null; S.loaded = true; S.err = '';
      if (!S.open) paintList();
      // the widget's badge on every page follows this read
      try { localStorage.setItem(CNT, JSON.stringify({ at: Date.now(),
        mineReply: S.rows.filter(function (r) { return r.mine && r.newForUser && r.status !== 'CLOSED'; }).length,
        adminTodo: S.admin ? S.rows.filter(function (r) { return !r.mine && r.status !== 'CLOSED' && (r.status === 'OPEN' || r.newForAdmin); }).length : 0,
        mineOpen: S.rows.filter(function (r) { return r.mine && r.status !== 'CLOSED'; }).length, admin: S.admin })); } catch (e) {}
    }, function (e) {
      S.loaded = true; S.err = say(e);
      if (!S.open) paintList();
    });
  }

  /* ── start ─────────────────────────────────────────────────────────── */
  function hashId() {
    var m = /[#&]id=(\d+)/.exec(location.hash || '');
    return m ? +m[1] : 0;
  }
  function hashNo() {
    var m = /[#&]q=([A-Za-z0-9/._-]+)/.exec(location.hash || '');
    return m ? decodeURIComponent(m[1]) : '';
  }
  function boot() {
    load().then(function () {
      var id = hashId(), no = hashNo();
      if (!id && no) { var r = S.rows.filter(function (x) { return String(x.no).toUpperCase() === no.toUpperCase(); })[0]; if (r) id = r.id; }
      if (id) openThread(id);
    });
    // every 15 s while the page is on screen and online (the same rule as the other apps)
    var ms = POLL;
    try { if (window.sarvSyncMs) ms = window.sarvSyncMs('help_desk', POLL); } catch (e) {}
    setInterval(function () {
      if (document.hidden || navigator.onLine === false || S.busy) return;
      if (document.querySelector('.big')) return;                        // a sheet / picture is open
      if (S.open) { rpc('help_get', { p_id: S.open.id }).then(function (d) {
          if (!S.open || d.row.id !== S.open.id) return;
          if ((d.msgs || []).length === S.msgs.length && d.row.status === S.open.status) return;   // nothing new
          var ta = $('rep'), keep = ta ? ta.value : '';
          S.open = d.row; S.msgs = d.msgs || []; paintThread();
          if (keep && $('rep')) $('rep').value = keep;
        }, function () {}); return; }
      var q = $('q');
      if (q && q === document.activeElement && q.value) return;          // typing a search
      load(true);
    }, Math.max(5000, ms));
    addEventListener('hashchange', function () {
      var id = hashId(), no = hashNo();
      if (!id && no) { var r = S.rows.filter(function (x) { return String(x.no).toUpperCase() === no.toUpperCase(); })[0]; if (r) id = r.id; }
      if (id && (!S.open || S.open.id !== id)) openThread(id);
      else if (!id && S.open) backToList();
    });
  }

  if (window.SARV_GATE && SARV_GATE.boot) {
    // no app key: every logged-in user has the Help Desk (like My Notepad / Leave Approval)
    SARV_GATE.boot({ url: 'https://' + HOST, key: ANON, app: null, label: 'Help Desk' }).then(boot, function () {});
  } else {
    document.addEventListener('DOMContentLoaded', boot);
  }
  window.SarvHelpDesk = { load: load, open: openThread, state: S };
})();
