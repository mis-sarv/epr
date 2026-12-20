/* grid-keys.js (2026-12-19): spreadsheet-style keys for every entry grid of the project.
   Loaded by index.html (ERP: Inward, Inward NB, Issue / Outward, PR, PO, Vendor Info ... every table with boxes), mobile.html (Vendor Info grid) and previous-stock.html.

     Tab / Shift+Tab        next / previous ENTRY BOX of the grid (read-only boxes, buttons and tabindex=-1 are skipped, so Tab goes straight to the next thing to type)
     Shift + Arrow Down/Up  the same column, next / previous row
     Shift + Arrow Right/Left  next / previous box in the row

   A grid = a <table> row (<tr>), or any element marked data-grow inside a container marked data-groot (previous-stock cards).
   The column is found by POSITION on screen (the nearest box to the same x), so colspans, hidden columns and rows with a different layout still land well.
   Opt out: data-no-gridkeys on the box or a container. Works in capture phase because ios-dropdown.js also listens to ArrowDown on list boxes.
   Shift + Arrow no longer selects text inside a grid box (Ctrl+A and the mouse still do). */
(function () {
  'use strict';
  if (window.__sarvGridKeys) return; window.__sarvGridKeys = true;
  var FIELD = 'input,select,textarea';
  var SKIP_TYPES = { hidden: 1, checkbox: 1, radio: 1, button: 1, submit: 1, reset: 1, file: 1, image: 1, range: 1, color: 1 };

  function visible(el) { return !!(el.offsetWidth || el.offsetHeight || (el.getClientRects && el.getClientRects().length)); }
  function usable(el) {
    if (!el || !el.matches || !el.matches(FIELD)) return false;
    // read-only boxes are skipped, except those marked data-gk (a read-only box that works as a button, e.g. the Item cell of Previous Stock)
    if (el.disabled || (el.readOnly && !el.hasAttribute('data-gk')) || (el.tabIndex < 0 && el.getAttribute('tabindex') != null)) return false;
    var t = (el.type || '').toLowerCase(); if (SKIP_TYPES[t]) return false;
    if (el.closest('[data-no-gridkeys]')) return false;
    return visible(el);
  }
  function rowOf(el) { return el.closest('tr,[data-grow]'); }
  function rootOf(row) { return row.closest('table,[data-groot]') || row.parentElement; }
  function rowsOf(root, row) {
    var all = row.tagName === 'TR' ? [].slice.call(root.rows || root.querySelectorAll('tr')) : [].slice.call(root.querySelectorAll('[data-grow]'));
    return all.filter(function (r) { return r.tagName === row.tagName || r.hasAttribute('data-grow'); });
  }
  function fieldsIn(row) { return [].slice.call(row.querySelectorAll(FIELD)).filter(usable); }
  function cx(el) { var r = el.getBoundingClientRect(); return r.left + r.width / 2; }
  function go(el) {
    if (!el) return false;
    try { el.focus({ preventScroll: false }); } catch (e) { try { el.focus(); } catch (x) { return false; } }
    try { if (el.select && /^(text|search|number|tel|email|url|password)?$/i.test(el.type || '')) el.select(); } catch (e) { }
    try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { }
    return document.activeElement === el;
  }
  // vertical: the box of the next / previous row that sits nearest to this box's horizontal position
  function vertical(el, dir) {
    var row = rowOf(el); if (!row) return false; var root = rootOf(row); var rows = rowsOf(root, row), i = rows.indexOf(row), x = cx(el);
    for (var k = i + dir; k >= 0 && k < rows.length; k += dir) {
      var fs = fieldsIn(rows[k]); if (!fs.length) continue;
      var best = fs[0], bd = Infinity; fs.forEach(function (f) { var d = Math.abs(cx(f) - x); if (d < bd) { bd = d; best = f; } });
      return go(best);
    }
    return false;
  }
  function horizontal(el, dir) {
    var row = rowOf(el); if (!row) return false; var fs = fieldsIn(row), i = fs.indexOf(el); if (i < 0) return false;
    return go(fs[i + dir]);
  }
  // Tab: next usable box in DOM order inside the same grid (skips read-only boxes and buttons); none left = the browser's own Tab
  function tabMove(el, dir) {
    var row = rowOf(el); if (!row) return false; var root = rootOf(row);
    var all = [].slice.call(root.querySelectorAll(FIELD)), i = all.indexOf(el); if (i < 0) return false;
    for (var k = i + dir; k >= 0 && k < all.length; k += dir) if (usable(all[k])) return go(all[k]);
    return false;
  }
  document.addEventListener('keydown', function (e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    var el = e.target; if (!el || !el.matches || !el.matches(FIELD) || !rowOf(el) || el.closest('[data-no-gridkeys]')) return;
    var k = e.key, done = false;
    if (e.shiftKey && (k === 'ArrowDown' || k === 'ArrowUp')) done = vertical(el, k === 'ArrowDown' ? 1 : -1);
    else if (e.shiftKey && (k === 'ArrowRight' || k === 'ArrowLeft')) done = horizontal(el, k === 'ArrowRight' ? 1 : -1);
    else if (k === 'Tab') done = tabMove(el, e.shiftKey ? -1 : 1);   // an open list (ios-dropdown.js) closes by itself when the focus leaves its box
    else return;
    if (done) { e.preventDefault(); e.stopPropagation(); }
    else if (k !== 'Tab') { e.preventDefault(); e.stopPropagation(); }   // Shift+Arrow at the edge of the grid: stay put (no accidental text selection / list opening)
  }, true);
})();
