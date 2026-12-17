/* ════════════════════════════════════════════════════════════════════════════════════════════════
   REPORT STYLE   window.SarvReportStyle   (2026-12-17)
   ────────────────────────────────────────────────────────────────────────────────────────────────
   The colours of the TABLE HEADER of the PDF reports of the Gates (gate-reports.js), FMS Tracking (fms-report.js), Complaints
   (complaint-reports.js) and the ERP's PO Follow-up report (po-followup-report.js, app key pofu): background WHITE and text BLACK by default (they were a dark slate with white text). The Admin can change
   both colours for an app and keep them as the default for everybody: the small "Table header colours" box (widget) in the Admin part of
   the report popup, Admin PIN, saved in app_settings 'report_header_style' = { gates: {bg, text}, fms: {...}, complaints: {...} } through
   admin_save_setting (no SQL file); read by every login straight from app_settings (open read) and kept in localStorage sarv_rpt_hdr_v1
   (the PDF is made from that copy, so it works offline too).
   API: head(app) = jsPDF-autotable headStyles; style(app) = {bg, text, bgRgb, textRgb}; load(url, anonKey) = read the setting (5 min);
   widget(app, {url, key, onChange}) = the colour box for an Admin; onChange() is called when a colour is tried, so a preview redraws.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var KEY = 'report_header_style', LSK = 'sarv_rpt_hdr_v1', DEF = { bg: '#ffffff', text: '#000000' };
  var ST = { all: {}, at: 0, busy: null };
  try { var c = JSON.parse(localStorage.getItem(LSK) || 'null'); if (c && typeof c === 'object') ST.all = c; } catch (e) { }
  function hex(v, d) { v = String(v || '').trim(); if (/^#[0-9a-f]{3}$/i.test(v)) v = '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3]; return /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d; }
  function rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function style(app) {
    var s = (ST.all && ST.all[app]) || {}, bg = hex(s.bg, DEF.bg), tx = hex(s.text, DEF.text);
    return { bg: bg, text: tx, bgRgb: rgb(bg), textRgb: rgb(tx) };
  }
  function head(app) {
    var s = style(app);
    return { fillColor: s.bgRgb, textColor: s.textRgb, fontStyle: 'bold', halign: 'left', lineWidth: 0.1, lineColor: [120, 128, 140] };
  }
  function headers(url, key, extra) { var h = { apikey: key, Authorization: 'Bearer ' + key }; if (extra) Object.assign(h, extra); return h; }
  function load(url, key, force) {
    if (!url || !key) return Promise.resolve(false);
    if (!force && ST.at && Date.now() - ST.at < 5 * 60000) return Promise.resolve(false);
    if (ST.busy) return ST.busy;
    if (navigator.onLine === false) return Promise.resolve(false);
    ST.busy = fetch(url + '/rest/v1/app_settings?key=eq.' + KEY + '&select=value', { headers: headers(url, key) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        ST.busy = null;
        if (!Array.isArray(d)) return false;
        var v = d[0] && d[0].value && typeof d[0].value === 'object' ? d[0].value : {};
        var changed = JSON.stringify(v) !== JSON.stringify(ST.all);
        ST.all = v; ST.at = Date.now();
        try { localStorage.setItem(LSK, JSON.stringify(v)); } catch (e) { }
        return changed;
      }, function () { ST.busy = null; return false; });
    return ST.busy;
  }
  var NAMES = { gates: 'Gates', fms: 'FMS Tracking', complaints: 'Complaints', pofu: 'PO Follow-up' };
  // the Admin's colour box
  function widget(app, o) {
    o = o || {};
    var box = document.createElement('div');
    box.setAttribute('data-sarv-rs', app);
    box.style.cssText = 'margin-top:10px;padding:10px 12px;border:1px solid rgba(217,119,6,.45);border-radius:12px;background:rgba(245,158,11,.10);font:600 12px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:inherit';
    var s = style(app);
    box.innerHTML = '<div style="font-size:11px;font-weight:800;text-transform:uppercase;color:#b45309">Admin · table header colours (' + NAMES[app] + ' PDF reports)</div>'
      + '<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:8px">'
      + '<label style="display:flex;gap:6px;align-items:center">Background <input type="color" data-rs="bg" value="' + s.bg + '" style="width:44px;height:30px;padding:0;border:1px solid #9ca3af;border-radius:6px;background:none"></label>'
      + '<label style="display:flex;gap:6px;align-items:center">Text <input type="color" data-rs="text" value="' + s.text + '" style="width:44px;height:30px;padding:0;border:1px solid #9ca3af;border-radius:6px;background:none"></label>'
      + '<span data-rs="sample" style="padding:5px 12px;border:1px solid #78808c;font-weight:800;border-radius:4px">Sample header</span></div>'
      + '<input type="password" data-rs="pin" inputmode="numeric" autocomplete="new-password" placeholder="Admin PIN" style="width:100%;margin-top:8px;padding:8px 10px;border:1px solid #9ca3af;border-radius:9px;font:inherit;color:#111;background:#fff;box-sizing:border-box">'
      + '<div style="display:flex;gap:8px;margin-top:8px"><button type="button" data-rs="save" style="flex:1;border:0;border-radius:10px;padding:10px;background:#d97706;color:#fff;font:800 12px/1 inherit;cursor:pointer">Save as default</button>'
      + '<button type="button" data-rs="reset" style="flex:1;border:1px solid #9ca3af;border-radius:10px;padding:10px;background:#fff;color:#374151;font:800 12px/1 inherit;cursor:pointer">White / Black</button></div>'
      + '<div data-rs="note" style="margin-top:6px;font-size:11px;font-weight:600;opacity:.75"></div>';
    var $q = function (k) { return box.querySelector('[data-rs="' + k + '"]'); };
    function sample() { var sp = $q('sample'), bg = $q('bg').value, tx = $q('text').value; sp.style.background = bg; sp.style.color = tx; }
    function tell(m, bad) { var n = $q('note'); n.textContent = m; n.style.color = bad ? '#b91c1c' : ''; }
    function tryNow() { ST.all = Object.assign({}, ST.all); ST.all[app] = { bg: $q('bg').value, text: $q('text').value }; sample(); if (typeof o.onChange === 'function') { try { o.onChange(); } catch (e) { } } }
    sample();
    $q('bg').addEventListener('input', tryNow); $q('text').addEventListener('input', tryNow);
    $q('reset').addEventListener('click', function () { $q('bg').value = DEF.bg; $q('text').value = DEF.text; tryNow(); tell('White background, black text (press Save as default to keep it for everybody).'); });
    $q('save').addEventListener('click', function () {
      var pin = String($q('pin').value || '').trim();
      if (!/^\d{4,}$/.test(pin)) return tell('Type the Admin PIN', true);
      if (!o.url || !o.key) return tell('Cannot reach the server from here', true);
      if (navigator.onLine === false) return tell('No internet', true);
      var mine = { bg: hex($q('bg').value, DEF.bg), text: hex($q('text').value, DEF.text) };
      tell('Saving…');
      fetch(o.url + '/rest/v1/app_settings?key=eq.' + KEY + '&select=value', { headers: headers(o.url, o.key) }).then(function (r) { return r.ok ? r.json() : []; }).then(function (d) {
        var cur = d && d[0] && d[0].value && typeof d[0].value === 'object' ? d[0].value : {};
        cur[app] = mine;
        return fetch(o.url + '/rest/v1/rpc/admin_save_setting', { method: 'POST', headers: headers(o.url, o.key, { 'Content-Type': 'application/json' }), body: JSON.stringify({ p_key: KEY, p_value: cur, p_admin_pin: pin }) })
          .then(function (r) { return r.ok ? r.json() : null; }).then(function (ok) {
            if (ok !== true) return tell(ok === false ? 'Incorrect Admin PIN!' : 'Not saved (the server refused it)', true);
            ST.all = cur; ST.at = Date.now(); try { localStorage.setItem(LSK, JSON.stringify(cur)); } catch (e) { }
            $q('pin').value = ''; tell('Saved: every ' + NAMES[app] + ' PDF report now uses these header colours.');
          });
      }).catch(function () { tell('Not saved (no answer from the server)', true); });
    });
    return box;
  }
  window.SarvReportStyle = { head: head, style: style, load: load, widget: widget, DEF: DEF };
})();
