/* item-picker.js (2026-12-19): the Item Name box of the ERP entry grids opens ONE big pick window instead of the small suggestion list.
   Boxes: Inward / Inward NB (.item-name), Outward / Issue (.out-item-name), PR (.col-name).

     - a click (or ArrowDown / F4 / Enter, or typing a letter, or a paste) in the box opens the window; the letters typed go into its search box
     - every row: a tick box + the FULL item name on ONE line (never wrapped, never cut) + a grey line with what tells same-named items apart
       (category, description, make, size, material). The Item Code is NOT shown and not searched.
     - search = the Google-style matcher of ios-dropdown.js (any word, any order, dots / commas ignored, small spelling mistakes forgiven)
     - tick as many items as needed: the first goes into the row that was clicked, the rest into the empty rows below it, new rows are added when
       there are not enough (the row's own + button is pressed)
     - a pick is written the way the old list did (value, then input + change), so applyItemAutofill / lockToMasterList / every stock and total
       check run exactly as before
   Only Active Item Master items are offered (sarvItemCatalog). Opt out for one box: data-no-itempick. Loaded BEFORE ios-dropdown.js so that its
   own datalist list never opens on these boxes (they get data-native-dd and lose their list= attribute the first time they are touched). */
(function () {
  'use strict';
  if (window.SarvItemPick) return;
  var SEL = 'input.item-name, input.out-item-name, input.col-name';
  var KIND = { 'item-name': 'inward', 'out-item-name': 'outward', 'col-name': 'purchase' };
  var NAME_SEL = { inward: '.item-name', outward: '.out-item-name', purchase: '.col-name' };
  var ADD_FN = { inward: 'addNewRow', outward: 'addOutwardItemRow', purchase: 'addPurchaseMainRow' };
  var P = null;            // the open window's state
  var quiet = 0;           // a box that was just given back the focus must not open the window again

  /* ── styles ─────────────────────────────────────────────────────────── */
  function css() {
    if (document.getElementById('ipkCss')) return;
    var s = document.createElement('style'); s.id = 'ipkCss';
    s.textContent =
      '.ipk-ov{position:fixed;inset:0;z-index:99990;background:rgba(15,23,42,.45);display:flex;align-items:center;justify-content:center;padding:14px;font-family:inherit;animation:ipkIn .14s ease-out}' +
      '@keyframes ipkIn{from{opacity:0}to{opacity:1}}' +
      '.ipk-card{background:#fff;color:#0f172a;width:min(980px,100%);height:min(86vh,760px);border-radius:16px;box-shadow:0 24px 70px rgba(15,23,42,.38);display:flex;flex-direction:column;overflow:hidden}' +
      '.ipk-head{display:flex;align-items:center;gap:10px;padding:14px 18px 8px}' +
      '.ipk-head h3{margin:0;font-size:17px;font-weight:800;flex:1}' +
      '.ipk-head .ipk-n{font-size:12px;font-weight:700;color:#475569;background:#f1f5f9;border-radius:999px;padding:3px 10px}' +
      '.ipk-x{border:0;background:#f1f5f9;color:#334155;width:32px;height:32px;border-radius:50%;font-size:18px;line-height:1;cursor:pointer}' +
      '.ipk-sbar{padding:0 18px 10px;display:flex;gap:8px;align-items:center}' +
      '.ipk-search{flex:1;min-width:0;border:1.5px solid #cbd5e1;border-radius:10px;padding:10px 12px;font-size:15px;outline:none;background:#fff;color:#0f172a}' +
      '.ipk-search:focus{border-color:#2563eb;box-shadow:0 0 0 3px rgba(37,99,235,.15)}' +
      '.ipk-tgl{border:1.5px solid #cbd5e1;background:#fff;color:#334155;border-radius:10px;padding:9px 12px;font-size:12.5px;font-weight:700;cursor:pointer;white-space:nowrap}' +
      '.ipk-tgl.on{background:#2563eb;border-color:#2563eb;color:#fff}' +
      '.ipk-list{flex:1;overflow:auto;border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;background:#fff}' +
      '.ipk-row{display:grid;grid-template-columns:34px max-content minmax(0,1fr);align-items:center;column-gap:14px;padding:9px 18px;cursor:pointer;border-bottom:1px solid #f1f5f9;min-width:max-content}' +
      '.ipk-row:hover,.ipk-row.act{background:#eff6ff}' +
      '.ipk-row.sel{background:#dbeafe}' +
      '.ipk-row input{width:19px;height:19px;margin:0;accent-color:#2563eb;cursor:pointer}' +
      '.ipk-nm{font-size:14.5px;font-weight:700;white-space:nowrap;color:#0f172a}' +
      '.ipk-dt{font-size:12.5px;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}' +
      '.ipk-in{display:inline-block;margin-left:8px;font-size:10.5px;font-weight:700;color:#92400e;background:#fef3c7;border-radius:999px;padding:1px 7px;vertical-align:1px}' +
      '.ipk-in.cur{color:#1e40af;background:#dbeafe}' +
      '.ipk-msg{padding:22px 18px;color:#64748b;font-size:14px}' +
      '.ipk-foot{display:flex;align-items:center;gap:10px;padding:12px 18px}' +
      '.ipk-hint{flex:1;font-size:11.5px;color:#64748b}' +
      '.ipk-b{border:0;border-radius:10px;padding:11px 18px;font-size:14px;font-weight:800;cursor:pointer}' +
      '.ipk-b.go{background:#2563eb;color:#fff}.ipk-b.go:disabled{background:#cbd5e1;cursor:not-allowed}' +
      '.ipk-b.no{background:#f1f5f9;color:#334155}' +
      '.ipk-b.clr{background:#fff;color:#b91c1c;border:1.5px solid #fecaca}' +
      '@media (max-width:760px){.ipk-ov{padding:0;align-items:flex-end}.ipk-card{width:100%;height:92vh;border-radius:16px 16px 0 0}.ipk-hint{display:none}}';
    document.head.appendChild(s);
  }

  /* ── helpers ────────────────────────────────────────────────────────── */
  function fold(s) { var q = window.IosDropdown && window.IosDropdown.search; return q ? q.fold(s) : String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(); }
  function mk(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function good(v) { v = String(v == null ? '' : v).trim(); return v && !/^(NA|N\/A|NIL|NONE|-|--)$/i.test(v) ? v : ''; }
  function usable(el) { return !!(el && el.matches && el.matches(SEL) && !el.readOnly && !el.disabled && !el.hasAttribute('data-no-itempick') && !el.closest('[data-no-itempick]')); }
  function kindOf(el) { for (var k in KIND) if (el.classList.contains(k)) return KIND[k]; return ''; }
  function isDown(fn) { try { return typeof window[fn] === 'function'; } catch (e) { return false; } }
  // take the box away from ios-dropdown / the browser's own list (once)
  function prep(el) {
    if (!el || el.dataset.ipkPrep) return;
    el.dataset.ipkPrep = '1';
    el.setAttribute('data-native-dd', '');                       // ios-dropdown.js leaves it alone
    var l = el.getAttribute('list'); if (l) { el.setAttribute('data-ipk-list', l); el.removeAttribute('list'); }
    el.setAttribute('autocomplete', 'off');
  }
  function catalog() { try { return (typeof sarvItemCatalog !== 'undefined' && sarvItemCatalog) || []; } catch (e) { return []; } }

  function buildEntries() {
    var items = catalog().filter(function (it) { return it && it.is_active !== false && String(it.name || '').trim(); });
    var dup = (typeof itemDuplicateNames === 'function') ? itemDuplicateNames(items) : new Set();
    var out = items.map(function (it) {
      var name = String(it.name).trim().replace(/\s+/g, ' ');
      var bits = [], seen = {};
      [it.category, it.description, it.make, it.item_size, it.material_type, it.sub_category].forEach(function (v) {
        v = good(v); if (v && !seen[v.toUpperCase()]) { seen[v.toUpperCase()] = 1; bits.push(v); }
      });
      var value = (typeof itemDropdownValue === 'function') ? itemDropdownValue(it, dup) : name;
      return { it: it, id: String(it.id == null ? name : it.id), name: name, detail: bits.join(' · '), value: value, sh: { text: name, sub: bits.join(' '), group: '', value: name } };
    });
    out.sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) || a.detail.localeCompare(b.detail); });
    return out;
  }

  function nextNameRow(tr, sel) {
    var n = tr.nextElementSibling;
    while (n && !n.querySelector(sel)) { if (n.classList && n.classList.contains('po-info-row')) { n = n.nextElementSibling; continue; } return null; }
    return n;
  }
  function inEntryIds(tr, sel) {
    var ids = {}, tb = tr.parentNode; if (!tb) return ids;
    Array.prototype.forEach.call(tb.querySelectorAll('tr'), function (r) {
      if (r === tr) return; var i = r.querySelector(sel); if (i && String(i.value || '').trim() && r.dataset.itemId) ids[String(r.dataset.itemId)] = 1;
    });
    return ids;
  }

  /* ── the window ─────────────────────────────────────────────────────── */
  function open(input, firstText) {
    if (!usable(input) || P) return;
    var kind = kindOf(input), tr = input.closest('tr'); if (!kind || !tr) return;
    if (!catalog().length) { try { showToast('The Item Master list is still loading: try again in a moment', 'warn'); } catch (e) { } return; }
    css(); prep(input);
    var entries = buildEntries(), inForm = inEntryIds(tr, NAME_SEL[kind]);
    var cur = null; try { cur = (tr.dataset.itemId && catalog().find(function (it) { return String(it.id || '') === String(tr.dataset.itemId); })) || (typeof lookupItem === 'function' ? lookupItem(input.value) : null); } catch (e) { }
    P = { input: input, tr: tr, kind: kind, entries: entries, inForm: inForm, picked: [], only: false, act: 0, shown: [], q: '', cur: cur, timer: 0 };
    P.curId = cur ? String(cur.id == null ? cur.name : cur.id) : '';

    var ov = mk('div', 'ipk-ov'); ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    var card = mk('div', 'ipk-card'); ov.appendChild(card);
    var head = mk('div', 'ipk-head'); head.appendChild(mk('h3', '', 'Select Item Name'));
    var cnt = mk('span', 'ipk-n', ''); head.appendChild(cnt);
    var x = mk('button', 'ipk-x', '×'); x.type = 'button'; x.title = 'Close (Esc)'; head.appendChild(x); card.appendChild(head);
    var sbar = mk('div', 'ipk-sbar');
    var sr = mk('input', 'ipk-search'); sr.type = 'search'; sr.placeholder = 'Search item name: any word, any order'; sr.autocomplete = 'off'; sr.setAttribute('data-native-dd', ''); sr.setAttribute('data-no-itempick', ''); sr.setAttribute('data-no-gridkeys', ''); sr.setAttribute('autocapitalize', 'characters');
    var tg = mk('button', 'ipk-tgl', 'Ticked only'); tg.type = 'button';
    sbar.appendChild(sr); sbar.appendChild(tg); card.appendChild(sbar);
    var list = mk('div', 'ipk-list'); card.appendChild(list);
    var foot = mk('div', 'ipk-foot');
    var hint = mk('div', 'ipk-hint', 'Click an item (or arrow down + Enter) to add it at once. Use the tick boxes only to choose several: Shift+Enter ticks, Enter adds the ticked.');
    var clr = mk('button', 'ipk-b clr', 'Clear this row'); clr.type = 'button'; clr.style.display = String(input.value || '').trim() ? '' : 'none';
    var no = mk('button', 'ipk-b no', 'Cancel'); no.type = 'button';
    var go = mk('button', 'ipk-b go', 'Add'); go.type = 'button';
    foot.appendChild(hint); foot.appendChild(clr); foot.appendChild(no); foot.appendChild(go); card.appendChild(foot);
    document.body.appendChild(ov);
    P.ov = ov; P.list = list; P.sr = sr; P.cnt = cnt; P.go = go; P.tg = tg; P.prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';

    function stat() {
      var n = P.picked.length;
      cnt.textContent = n ? n + ' ticked' : entries.length + ' items';
      go.textContent = n > 1 ? 'Add ' + n + ' items' : n === 1 ? 'Select this item' : 'Select';
      go.disabled = !n;
      tg.classList.toggle('on', P.only); tg.textContent = 'Ticked only' + (n ? ' (' + n + ')' : '');
    }
    P.stat = stat;
    function paint() {
      var q = fold(sr.value), ws = q ? q.split(' ') : [], S = window.IosDropdown && window.IosDropdown.search, ranked = [];
      P.q = q;
      entries.forEach(function (e, ix) {
        if (P.only && P.picked.indexOf(e.id) < 0) return;
        var sc = 0;
        if (ws.length) {
          if (S) sc = S.score(e.sh, q, ws);
          else { var h = fold(e.name + ' ' + e.detail); sc = ws.every(function (w) { return h.indexOf(w) >= 0; }) ? 2 : -1; }
        }
        if (sc >= 0) ranked.push({ e: e, sc: sc, ix: ix });
      });
      if (ws.length) ranked.sort(function (a, b) { return a.sc - b.sc || a.ix - b.ix; });
      var CAP = 250, rows = ranked.slice(0, CAP).map(function (r) { return r.e; });
      P.shown = rows; list.textContent = '';
      if (!rows.length) { list.appendChild(mk('div', 'ipk-msg', P.only ? 'Nothing is ticked yet.' : 'No item matches "' + sr.value + '". Try fewer or different words.')); P.act = -1; stat(); return; }
      var frag = document.createDocumentFragment();
      rows.forEach(function (e, i) {
        var on = P.picked.indexOf(e.id) >= 0;
        var r = mk('div', 'ipk-row' + (on ? ' sel' : '') + (i === P.act ? ' act' : '')); r.setAttribute('data-i', i); r.setAttribute('role', 'option');
        var cb = mk('input'); cb.type = 'checkbox'; cb.checked = on; cb.tabIndex = -1; r.appendChild(cb);
        var nm = mk('span', 'ipk-nm', e.name);
        if (e.id === P.curId) nm.appendChild(mk('span', 'ipk-in cur', 'this row now'));
        else if (inForm[e.id]) nm.appendChild(mk('span', 'ipk-in', 'already in this entry'));
        r.appendChild(nm);
        var dt = mk('span', 'ipk-dt', e.detail); if (e.detail) dt.title = e.detail; r.appendChild(dt);
        frag.appendChild(r);
      });
      if (ranked.length > CAP) frag.appendChild(mk('div', 'ipk-msg', (ranked.length - CAP) + ' more: type a few letters to narrow down'));
      list.appendChild(frag); stat();
    }
    P.paint = paint;
    function toggle(i) {
      var e = P.shown[i]; if (!e) return; var at = P.picked.indexOf(e.id);
      if (at >= 0) P.picked.splice(at, 1); else P.picked.push(e.id);
      var r = list.children[i]; if (r && r.classList.contains('ipk-row')) { var on = P.picked.indexOf(e.id) >= 0; r.classList.toggle('sel', on); r.firstChild.checked = on; }
      stat();
    }
    function mark(i) {
      var rs = list.querySelectorAll('.ipk-row'); if (!rs.length) return;
      i = Math.max(0, Math.min(rs.length - 1, i));
      var old = list.querySelector('.ipk-row.act'); if (old) old.classList.remove('act');
      P.act = i; rs[i].classList.add('act'); try { rs[i].scrollIntoView({ block: 'nearest' }); } catch (e) { }
    }
    list.addEventListener('click', function (ev) {
      var r = ev.target.closest('.ipk-row'); if (!r) return; P.act = +r.getAttribute('data-i');
      var tick = ev.target.tagName === 'INPUT';
      if (tick || P.picked.length) { P.touched = true; toggle(P.act); return; }   // several: the tick box, or any click once a tick exists
      var e = P.shown[P.act]; if (e) { P.picked = [e.id]; confirm(); }            // one: a click on the item adds it at once
    });
    sr.addEventListener('input', function () { clearTimeout(P.timer); P.timer = setTimeout(function () { P.act = 0; paint(); list.scrollTop = 0; }, 50); });
    tg.addEventListener('click', function () { P.only = !P.only; P.act = 0; paint(); });
    x.addEventListener('click', function () { close(); });
    no.addEventListener('click', function () { close(); });
    clr.addEventListener('click', function () { var inp = P.input; close(); setVal(inp, ''); });
    go.addEventListener('click', function () { confirm(); });
    ov.addEventListener('mousedown', function (ev) { if (ev.target === ov) close(); });
    ov.addEventListener('keydown', function (ev) {
      var k = ev.key;
      if (k === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); return; }
      if (k === 'ArrowDown') { ev.preventDefault(); mark(P.act + 1); }
      else if (k === 'ArrowUp') { ev.preventDefault(); mark(P.act - 1); }
      else if (k === 'Enter') {
        ev.preventDefault(); ev.stopPropagation();
        var e = P.act >= 0 ? P.shown[P.act] : null;
        if (ev.shiftKey) { if (e) { P.touched = true; toggle(P.act); } return; }         // Shift+Enter ticks / unticks the highlighted item (several by keyboard)
        if (ev.ctrlKey || ev.metaKey || P.picked.length) { confirm(); return; }          // something is ticked: Enter adds the ticked items
        if (e) { P.picked = [e.id]; confirm(); }                                         // nothing ticked: Enter adds the highlighted item at once
      } else if (k === 'Tab') { ev.preventDefault(); }
      ev.stopPropagation();
    }, true);
    P.touched = false;
    sr.value = firstText || ''; P.act = 0; paint();
    setTimeout(function () { try { sr.focus(); if (firstText) sr.setSelectionRange(sr.value.length, sr.value.length); else sr.select(); } catch (e) { } }, 0);
  }

  function close(keepFocus) {
    if (!P) return; var st = P; P = null; clearTimeout(st.timer);
    document.documentElement.style.overflow = st.prevOverflow || '';
    if (st.ov && st.ov.parentNode) st.ov.parentNode.removeChild(st.ov);
    if (keepFocus !== false) { quiet = Date.now(); try { st.input.focus({ preventScroll: true }); } catch (e) { } }
  }
  function setVal(el, v) {
    var d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    if (d && d.set) d.set.call(el, v); else el.value = v;
    var a = new Event('input', { bubbles: true }), c = new Event('change', { bubbles: true }); a.__iosdlg = []; c.__iosdlg = [];
    el.dispatchEvent(a); el.dispatchEvent(c);
  }
  function confirm() {
    if (!P || !P.picked.length) return;
    var st = P, byId = {}; st.entries.forEach(function (e) { byId[e.id] = e; });
    var chosen = st.picked.map(function (id) { return byId[id]; }).filter(Boolean);
    if (!chosen.length) { close(); return; }
    close(false);
    var sel = NAME_SEL[st.kind], tr = st.tr, last = null;
    chosen.forEach(function (e, i) {
      var row = tr;
      if (i > 0) {
        var nx = nextNameRow(tr, sel), ni = nx && nx.querySelector(sel);
        if (!(nx && ni && !String(ni.value || '').trim() && !ni.readOnly && !ni.disabled)) {
          var btn = tr.querySelector('.add-row-btn');
          if (btn) btn.click(); else if (isDown(ADD_FN[st.kind])) window[ADD_FN[st.kind]](tr);
          nx = nextNameRow(tr, sel);
        }
        row = nx; if (!row) return;
      }
      var inp = row.querySelector(sel); if (!inp) return;
      prep(inp); tr = row; last = inp;
      if (i === 0 && st.cur && String(st.cur.id) === e.id && String(inp.value || '').trim()) return;   // the row already holds this item
      setVal(inp, e.value);
    });
    quiet = Date.now(); try { (last || st.input).focus({ preventScroll: true }); } catch (e) { }
  }

  /* ── hooks on the boxes (capture phase, registered before ios-dropdown.js) ── */
  function box(e) { var t = e.target; return t && t.matches && t.matches(SEL) && usable(t) ? t : null; }
  document.addEventListener('pointerdown', function (e) { var b = box(e); if (b) prep(b); }, true);
  document.addEventListener('focusin', function (e) { var b = box(e); if (b) prep(b); }, true);
  document.addEventListener('click', function (e) {
    var b = box(e); if (!b || P) return; if (Date.now() - quiet < 400) return;
    if (String(b.value || '').trim()) return;     // a box that already holds a name: the click only puts the cursor in it, to edit it
    e.preventDefault(); open(b);
  }, true);
  // double-click on a filled box: the window opens with its name in the search
  document.addEventListener('dblclick', function (e) {
    var b = box(e); if (!b || P) return; if (Date.now() - quiet < 400) return;
    e.preventDefault(); open(b, String(b.value || '').trim());
  }, true);
  /* What the box would hold after this key, so the search window starts from it: Backspace / Delete (Ctrl = a whole word) on a wrongly picked
     item, or a letter typed after / over it, carry the box's own text into the search instead of starting from nothing. */
  function nextText(b, k, ctrl) {
    var v = String(b.value || ''), s = b.selectionStart, e = b.selectionEnd;
    if (s == null || e == null) { s = e = v.length; }
    if (s !== e) return v.slice(0, s) + (k.length === 1 ? k : '') + v.slice(e);          // a selection is replaced / removed
    if (k === 'Backspace') return ctrl ? v.slice(0, s).replace(/[ ]*[^ ]+[ ]*$/, '') + v.slice(s) : v.slice(0, Math.max(0, s - 1)) + v.slice(s);
    if (k === 'Delete') return ctrl ? v.slice(0, s) + v.slice(s).replace(/^[ ]*[^ ]+[ ]*/, '') : v.slice(0, s) + v.slice(s + 1);
    return v.slice(0, s) + k + v.slice(s);
  }
  document.addEventListener('keydown', function (e) {
    var b = box(e); if (!b || P) return; prep(b);
    if (e.metaKey || e.altKey || e.defaultPrevented) return;
    var k = e.key;
    if (k === 'Backspace' || k === 'Delete') {
      if (!String(b.value || '').length) return;
      e.preventDefault(); e.stopPropagation(); open(b, nextText(b, k, e.ctrlKey)); return;
    }
    if (e.ctrlKey) return;
    if (k === 'ArrowDown' || k === 'F4' || (k === 'Enter' && !e.shiftKey)) { e.preventDefault(); e.stopPropagation(); open(b, String(b.value || '').trim()); }
    else if (k.length === 1) { e.preventDefault(); e.stopPropagation(); open(b, nextText(b, k, false)); }
  }, true);
  document.addEventListener('paste', function (e) {
    var b = box(e); if (!b || P) return; var tx = ''; try { tx = (e.clipboardData || window.clipboardData).getData('text') || ''; } catch (x) { }
    e.preventDefault(); open(b, tx.trim());
  }, true);

  window.SarvItemPick = { open: open, close: close };
})();
