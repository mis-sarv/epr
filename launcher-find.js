/* ════════════════════════════════════════════════════════════════════
   LAUNCHER › FIND AN APP (2026-12-04)
   ────────────────────────────────────────────────────────────────────
   A floating search bar at the bottom middle of the home screen. Typing
   lists the matching app buttons in a panel just above the bar; tapping one
   (or Enter on the first / the one chosen with ↑ ↓) opens that app exactly as
   its own button would.

   It reads the buttons that are already on the page, so every tile (the
   APPS list, My SOPs, Notepad, Leave, the approval tiles, also the ones moved
   into the All Approvals popup) is found with no list of its own here: a
   new tile is searchable by itself. Matched on the button's name, its
   (hidden) description line and its page name; every word typed must be
   found somewhere, in any order.

   Opening: a synthetic click with the flag __lsFind, which the CAROUSEL click
   handler lets through, so an app that is not at the front of the wheel opens
   at once instead of only turning to the front.

   Shown only while the home screen is (#homeWrap visible). Keys: "/" or
   Ctrl + K = the bar; ↑ ↓ choose; Enter opens; Esc clears / leaves the bar.
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.top !== window) return;

  var css = ''
    + '.lf-wrap{position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);'
    + 'z-index:7900;width:min(440px,calc(100vw - 32px));display:none}'
    + '.lf-wrap.on{display:block}'
    + 'body:has(#rcBtn) .lf-wrap{bottom:calc(70px + env(safe-area-inset-bottom))}'
    + '.lf-bar{display:flex;align-items:center;gap:8px;height:50px;padding:0 8px 0 16px;border-radius:999px;'
    + 'background:var(--bg);border:1px solid var(--hairline-s);box-shadow:0 14px 40px -10px rgba(0,0,0,.55);color:var(--txt)}'
    + '@supports (background: color-mix(in srgb, red 50%, transparent)){.lf-bar,.lf-res{background:color-mix(in srgb, var(--bg) 82%, transparent);'
    + 'backdrop-filter:blur(18px) saturate(160%);-webkit-backdrop-filter:blur(18px) saturate(160%)}}'
    + '.lf-bar:focus-within{border-color:var(--accent);box-shadow:0 14px 40px -10px rgba(0,0,0,.55),0 0 0 3px rgba(56,189,248,.22)}'
    + '.lf-bar svg{flex:0 0 auto;color:var(--txt-3)}'
    + '.lf-bar input{flex:1;min-width:0;height:100%;border:0;outline:0;background:transparent;color:var(--txt);font:inherit;font-size:16px}'
    + '.lf-bar input::placeholder{color:var(--txt-3)}'
    + '.lf-x{flex:0 0 auto;width:34px;height:34px;border-radius:50%;border:0;background:var(--surface-2);color:var(--txt-2);'
    + 'font-size:15px;cursor:pointer;display:none;align-items:center;justify-content:center}'
    + '.lf-x.on{display:flex}.lf-x:hover{color:var(--txt)}'
    + '.lf-key{flex:0 0 auto;font-size:11px;font-weight:700;color:var(--txt-3);border:1px solid var(--hairline-s);border-radius:6px;padding:2px 7px;margin-right:6px}'
    + '@media (hover:none){.lf-key{display:none}}'
    + '.lf-res{position:absolute;left:0;right:0;bottom:calc(100% + 8px);max-height:min(52vh,380px);overflow:auto;'
    + 'border-radius:16px;background:var(--bg);border:1px solid var(--hairline-s);box-shadow:0 18px 44px -12px rgba(0,0,0,.6);'
    + 'padding:6px;display:none;animation:lfIn .18s cubic-bezier(.22,1,.36,1)}'
    + '.lf-res.on{display:block}'
    + '@keyframes lfIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}'
    + '.lf-it{display:flex;align-items:center;gap:11px;width:100%;min-height:48px;padding:7px 10px;border:0;border-radius:11px;'
    + 'background:transparent;color:var(--txt);font:inherit;text-align:left;cursor:pointer}'
    + '.lf-it.sel,.lf-it:hover{background:var(--surface-2)}'
    + '.lf-ic{width:34px;height:34px;border-radius:10px;flex:0 0 auto;display:flex;align-items:center;justify-content:center;'
    + 'color:var(--a);background:rgba(255,255,255,.06);border:1px solid var(--hairline)}'
    + '.lf-ic svg{width:19px;height:19px}'
    + '.lf-nm{flex:1;min-width:0;font-size:14px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '.lf-nm mark{background:rgba(56,189,248,.28);color:inherit;border-radius:3px;padding:0 1px}'
    + '.lf-in{font-size:11px;font-weight:600;color:var(--txt-3);white-space:nowrap}'
    + '.lf-cnt{flex:0 0 auto;min-width:22px;height:22px;padding:0 7px;border-radius:999px;background:#f59e0b;color:#1f1300;'
    + 'font-size:11.5px;font-weight:800;display:flex;align-items:center;justify-content:center}'
    + '.lf-none{padding:16px 12px;text-align:center;font-size:13px;color:var(--txt-2)}'
    + '#homeWrap{padding-bottom:84px}'
    + '@media (prefers-reduced-motion: reduce){.lf-res{animation:none}}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  var wrap = document.createElement('div');
  wrap.className = 'lf-wrap';
  wrap.innerHTML = '<div class="lf-res" id="lfRes" role="listbox" aria-label="Apps found"></div>'
    + '<div class="lf-bar">'
    + '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>'
    + '<input id="lfQ" type="search" placeholder="Search apps" autocomplete="off" spellcheck="false" enterkeyhint="go" data-no-caps '
    + 'role="combobox" aria-expanded="false" aria-controls="lfRes" aria-label="Search apps">'
    + '<span class="lf-key" aria-hidden="true">/</span>'
    + '<button type="button" class="lf-x" id="lfX" aria-label="Clear search">✕</button>'
    + '</div>';

  var q, res, xb, list = [], sel = 0;

  function homeOn() { var h = document.getElementById('homeWrap'); return !!(h && h.style.display === 'block'); }
  function syncShown() {
    var on = homeOn() && !document.querySelector('.ls-lock,.ls-saver');   // not over the Lock screen / Screen Saver
    if (wrap.classList.contains('on') !== on) { wrap.classList.toggle('on', on); if (!on) clear(); }
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9ऀ-ॿ]+/g, ' ').trim(); }

  /* Every app button on the page, once each: the home grid, then the ones parked in the All Approvals popup. */
  function tiles() {
    var out = [], seen = [];
    var g = document.getElementById('appGrid'), h = document.getElementById('apList');
    [g, h].forEach(function (box) {
      if (!box) return;
      [].forEach.call(box.querySelectorAll('a.app'), function (el) {
        if (seen.indexOf(el) >= 0) return; seen.push(el);
        var t = el.querySelector('.t'), s = el.querySelector('.s'), c = el.querySelector('.cnt');
        var name = t ? t.textContent.trim() : el.textContent.trim();
        if (!name) return;
        var href = (el.getAttribute('href') || '').replace(/[?#].*$/, '').replace(/\.html$/, '').replace(/[-_]/g, ' ');
        out.push({ el: el, name: name, inAp: box === h, hay: norm(name + ' ' + (s ? s.textContent : '') + ' ' + href),
          cnt: c && !c.classList.contains('ok') ? c.textContent.trim() : '', ico: el.querySelector('.tile') });
      });
    });
    return out;
  }

  function hilite(name, words) {
    var out = esc(name);
    words.forEach(function (w) {
      if (!w) return;
      var re = new RegExp('(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
      out = out.replace(/(<[^>]*>)|([^<]+)/g, function (m, tag, txt) { return tag ? tag : txt.replace(re, '<mark>$1</mark>'); });
    });
    return out;
  }

  function paint() {
    var raw = q.value, words = norm(raw).split(' ').filter(Boolean);
    xb.classList.toggle('on', !!raw);
    if (!words.length) { res.classList.remove('on'); q.setAttribute('aria-expanded', 'false'); list = []; return; }
    var all = tiles();
    list = all.filter(function (a) { return words.every(function (w) { return a.hay.indexOf(w) >= 0; }); });
    // the name starting with what was typed first, then the name containing it, then the rest
    var w0 = words[0];
    list.sort(function (a, b) {
      var sa = norm(a.name), sb = norm(b.name);
      var ra = sa.indexOf(w0) === 0 ? 0 : sa.indexOf(w0) > 0 ? 1 : 2, rb = sb.indexOf(w0) === 0 ? 0 : sb.indexOf(w0) > 0 ? 1 : 2;
      return ra - rb || sa.localeCompare(sb);
    });
    if (sel >= list.length) sel = 0;
    if (!list.length) {
      res.innerHTML = '<div class="lf-none">No app found for "' + esc(raw.trim()) + '"</div>';
    } else {
      res.innerHTML = list.map(function (a, i) {
        var col = a.el.style.getPropertyValue('--a') || 'var(--accent)';
        return '<button type="button" class="lf-it' + (i === sel ? ' sel' : '') + '" role="option" aria-selected="' + (i === sel) + '" data-i="' + i + '" style="--a:' + esc(col) + '">'
          + '<span class="lf-ic">' + (a.ico ? a.ico.innerHTML : '') + '</span>'
          + '<span class="lf-nm">' + hilite(a.name, words) + (a.inAp ? ' <span class="lf-in">· in All Approvals</span>' : '') + '</span>'
          + (a.cnt ? '<span class="lf-cnt">' + esc(a.cnt) + '</span>' : '')
          + '</button>';
      }).join('');
    }
    res.classList.add('on'); q.setAttribute('aria-expanded', 'true');
  }

  function open(i) {
    var a = list[i]; if (!a) return;
    var el = a.el;
    clear(); q.blur();
    var ev = new MouseEvent('click', { bubbles: true, cancelable: true, view: window });
    ev.__lsFind = true;               // the CAROUSEL click handler lets this one open the app straight away
    el.dispatchEvent(ev);
  }
  function clear() { if (!q) return; q.value = ''; sel = 0; paint(); }
  function move(d) {
    if (!list.length) return;
    sel = (sel + d + list.length) % list.length;
    [].forEach.call(res.querySelectorAll('.lf-it'), function (b, i) { b.classList.toggle('sel', i === sel); b.setAttribute('aria-selected', String(i === sel)); });
    var b = res.querySelector('.lf-it.sel'); if (b && b.scrollIntoView) b.scrollIntoView({ block: 'nearest' });
  }

  function start() {
    document.body.appendChild(wrap);
    q = document.getElementById('lfQ'); res = document.getElementById('lfRes'); xb = document.getElementById('lfX');
    q.addEventListener('input', function () { sel = 0; paint(); });
    q.addEventListener('focus', function () { if (q.value) paint(); });
    q.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); open(sel); }
      else if (e.key === 'Escape') { e.preventDefault(); if (q.value) clear(); else q.blur(); }
    });
    xb.addEventListener('click', function () { clear(); q.focus(); });
    res.addEventListener('mousedown', function (e) { e.preventDefault(); });   // keep the cursor in the box
    res.addEventListener('click', function (e) { var b = e.target.closest('.lf-it'); if (b) open(+b.getAttribute('data-i')); });
    document.addEventListener('pointerdown', function (e) { if (!wrap.contains(e.target) && res.classList.contains('on')) { res.classList.remove('on'); q.setAttribute('aria-expanded', 'false'); } });
    document.addEventListener('keydown', function (e) {
      if (!wrap.classList.contains('on')) return;
      var t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      if (document.querySelector('.ls-sheet')) return;                        // a sheet / popup is open
      if ((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K'))) { e.preventDefault(); q.focus(); q.select(); }
    });
    // a count changing or a tile arriving while the list is open: draw the list again
    var g = document.getElementById('appGrid');
    if (g && window.MutationObserver) new MutationObserver(function () { if (q.value) paint(); }).observe(g, { childList: true, subtree: true, characterData: true });
    var h = document.getElementById('homeWrap');
    if (h && window.MutationObserver) new MutationObserver(syncShown).observe(h, { attributes: true, attributeFilter: ['style'] });
    if (window.MutationObserver) new MutationObserver(syncShown).observe(document.body, { childList: true });
    syncShown();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  window.LauncherFind = { open: function () { if (q) q.focus(); }, _tiles: tiles, _paint: function () { paint(); return list; } };
})();
