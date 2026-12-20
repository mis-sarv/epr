/* id-card-templates.js (2026-12-19): the ID-card engine of the Employee Data app (employee-data.html)  ->  window.IdCard
   - 10 corporate PORTRAIT ID-card templates (CR80, 54 x 85.6 mm), each = a palette + a decoration (SVG pieces) + SLOTS (photo, logo, company, name, ID No.,
     department, sub department, designation, date of birth, mobile, unit). Nothing is hard-wired to an employee: a slot says WHICH Employee Master field it shows.
   - svg(spec, emp, assets) returns ONE SVG string (mm units). The screen preview and the PDF use that same string, so they can never differ.
   - resolve(templateId, cfg) = the template with the Admin's changes put on top (cfg = app_settings 'id_card_cfg', saved by ed_cfg_save):
       cfg = { v:1, def:'T01', company:'Sarv India Home Furnishing', tpl:{ T03:{ pal:{p:'#..'}, slots:{ name:{on:false, size:4, x:..., y:..., field:'name', label:'', color:'#..', align:'c'} } } } }
   - toPdf(svg, fileName) rasterises the SVG at 600 dpi into a card-size PDF (jsPDF, loaded on first use) named "<employee code>-<name>.pdf".
   A new template = one T(...) call below; a new employee field = one entry of FIELDS. */
(function () {
  'use strict';
  if (window.IdCard) return;
  var W = 54, H = 85.6;
  var FIELDS = [
    { k: 'name', l: 'Name' }, { k: 'emp_code', l: 'Employee Code' }, { k: 'father_name', l: 'Father Name' },
    { k: 'department', l: 'Department' }, { k: 'sub_department', l: 'Sub Department' }, { k: 'designation', l: 'Designation' },
    { k: 'unit', l: 'Unit' }, { k: 'dob', l: 'Date of Birth', date: 1 }, { k: 'doj', l: 'Date of Joining', date: 1 }, { k: 'mobile', l: 'Mobile No.' },
    { k: 'gender', l: 'Gender' }, { k: 'city', l: 'City' }, { k: 'state', l: 'State' }, { k: 'emp_type', l: 'Employee Type' }, { k: '_text', l: 'Fixed text (typed here)' }
  ];
  var SLOT_NAMES = { photo: 'Photo (passport frame)', logo: 'Logo', company: 'Company name', name: 'Name', emp_code: 'ID No.', department: 'Department', sub_department: 'Sub Department',
    designation: 'Designation', dob: 'Date of Birth', mobile: 'Mobile No.', unit: 'Unit (footer)' };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function fmtDate(v) { var m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '-' + m[2] + '-' + m[1] : String(v || ''); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* ── the slots every template starts from (positions in mm); a template changes the layout numbers p ── */
  function base(p) {
    p = Object.assign({ cx: 27, L: 5, RW: 44, logoY: 2, compY: 12, photoY: 14.5, nameY: 50.5, rowsY: 59.5, step: 3.9, footY: 78.5, hd: '#ffffff', ft: '#ffffff', lw: 15 }, p || {});
    var rows = [['department', 'Dept.', 'department'], ['sub_department', 'Sub Dept.', 'sub_department'], ['designation', 'Desig.', 'designation'], ['dob', 'DOB', 'dob'], ['mobile', 'Mobile', 'mobile']];
    var s = {
      logo: { t: 'logo', on: true, x: p.cx - 8, y: p.logoY, w: 16, h: 8.4 },
      company: { t: 'text', on: true, field: '_text', text: 'Sarv India Home Furnishing', x: p.cx, y: p.compY, w: p.RW, size: 3.3, weight: 800, align: 'c', color: p.hd, upper: true },
      photo: { t: 'photo', on: true, x: p.cx - 11.5, y: p.photoY, w: 23, h: 29.6 },
      name: { t: 'text', on: true, field: 'name', x: p.cx, y: p.nameY, w: p.RW, size: 4.3, weight: 800, align: 'c', color: 't', upper: true },
      emp_code: { t: 'text', on: true, field: 'emp_code', label: 'ID No.', x: p.cx, y: p.nameY + 4.1, w: p.RW, size: 2.8, weight: 700, align: 'c', color: 't2' }
    };
    rows.forEach(function (r, i) {
      s[r[0]] = { t: 'text', on: true, field: r[2], label: r[1], lw: p.lw, x: p.L, y: p.rowsY + i * p.step, w: p.RW, size: 2.9, weight: 700, align: 'l', color: 't', lsize: 2.5, lcolor: 't2', upper: r[2] !== 'dob' && r[2] !== 'mobile' };
    });
    s.unit = { t: 'text', on: true, field: 'unit', x: p.cx, y: p.footY + 5.2, w: p.RW, size: 3.3, weight: 800, align: 'c', color: p.ft, upper: true };
    return s;
  }
  var TEMPLATES = {}, ORDER = [];
  function T(id, name, pal, decor, layout, tweak) {
    var slots = base(layout);
    if (tweak) tweak(slots);
    TEMPLATES[id] = { id: id, name: name, w: W, h: H, rx: 2.6, pal: Object.assign({ p: '#0b3a6e', a: '#f59e0b', bg: '#ffffff', t: '#0f172a', t2: '#64748b' }, pal), decor: decor, slots: slots };
    ORDER.push(id);
  }

  /* 1 ─ Corporate Blue: navy header with a curved edge, gold line, navy footer */
  T('T01', 'Corporate Blue', { p: '#0b3a6e', a: '#f5a623' },
    '<path d="M0 0H54V19Q27 26.5 0 19Z" fill="{p}"/><path d="M0 19Q27 26.5 54 19" fill="none" stroke="{a}" stroke-width=".7"/>'
    + '<rect y="78.5" width="54" height="7.1" fill="{p}"/><rect y="78.5" width="54" height="0.8" fill="{a}"/>', {});
  /* 2 ─ Modern Teal: a side stripe and a diagonal accent */
  T('T02', 'Modern Teal', { p: '#0f766e', a: '#fbbf24', t2: '#5b6b73' },
    '<rect width="6.5" height="85.6" fill="{p}"/><path d="M6.5 0H54V15.5L6.5 23Z" fill="{p}"/><path d="M6.5 23L54 15.5V18.2L6.5 25.7Z" fill="{a}"/>'
    + '<rect x="6.5" y="78.5" width="47.5" height="7.1" fill="{p}"/>', { cx: 30.2, L: 10, RW: 41, logoY: 2.2, compY: 13.2, photoY: 16 }, function (s) { s.logo.x = 22.2; });
  /* 3 ─ Classic Maroon: maroon top and bottom bands with fine gold rules */
  T('T03', 'Classic Maroon', { p: '#7f1d1d', a: '#d4a017', t2: '#6b5b5b' },
    '<rect width="54" height="19.5" fill="{p}"/><rect y="19.5" width="54" height="0.9" fill="{a}"/><rect y="21" width="54" height="0.3" fill="{a}"/>'
    + '<rect y="78" width="54" height="7.6" fill="{p}"/><rect y="77" width="54" height="0.9" fill="{a}"/>', { photoY: 15.5, footY: 78 });
  /* 4 ─ Slate Minimal: white card, charcoal header strip, thin lines */
  T('T04', 'Slate Minimal', { p: '#1f2937', a: '#38bdf8', t2: '#6b7280' },
    '<rect width="54" height="11.5" fill="{p}"/><rect y="11.5" width="54" height="0.8" fill="{a}"/><rect x="5" y="57.2" width="44" height="0.3" fill="#cbd5e1"/>'
    + '<rect y="78.5" width="54" height="7.1" fill="{p}"/>', { logoY: 12.8, compY: 7.2, photoY: 17, nameY: 52.5, rowsY: 60.5, step: 3.75 }, function (s) {
      s.logo.y = 1.6; s.logo.w = 11; s.logo.h = 7.8; s.logo.x = 4.5; s.company.x = 35; s.company.w = 31; s.company.size = 2.7; s.company.align = 'c'; });
  /* 5 ─ Green Corporate: green header with a leaf curve */
  T('T05', 'Green Corporate', { p: '#166534', a: '#facc15', t2: '#4b6355' },
    '<path d="M0 0H54V16Q40 27 20 20Q8 16 0 22Z" fill="{p}"/><path d="M0 22Q8 16 20 20Q40 27 54 16V18.2Q40 29.5 20 22.4Q8 19 0 24.3Z" fill="{a}"/>'
    + '<rect y="78.5" width="54" height="7.1" fill="{p}"/>', { photoY: 16.5, nameY: 51.6, rowsY: 60.2, step: 3.85 });
  /* 6 ─ Orange Spark: a bold diagonal header */
  T('T06', 'Orange Spark', { p: '#ea580c', a: '#1e293b', t2: '#6b625c' },
    '<path d="M0 0H54V13L0 25Z" fill="{p}"/><path d="M0 25L54 13V16L0 28Z" fill="{a}"/><rect y="78.5" width="54" height="7.1" fill="{a}"/><rect y="78.5" width="54" height="0.9" fill="{p}"/>',
    { photoY: 17, compY: 12.4, nameY: 52.4, rowsY: 60.9, step: 3.75 }, function (s) { s.logo.y = 1.2; s.logo.h = 7.4; });
  /* 7 ─ Royal Purple: gradient header, round dots */
  T('T07', 'Royal Purple', { p: '#5b21b6', a: '#f0abfc', t2: '#6b6280' },
    '<defs><linearGradient id="gp7{u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{p}"/><stop offset="1" stop-color="#9333ea"/></linearGradient></defs>'
    + '<path d="M0 0H54V21Q27 28 0 21Z" fill="url(#gp7{u})"/><circle cx="48" cy="5" r="6" fill="{a}" opacity=".25"/><circle cx="4" cy="17" r="4" fill="{a}" opacity=".25"/>'
    + '<rect y="78.5" width="54" height="7.1" fill="url(#gp7{u})"/>', { photoY: 16 });
  /* 8 ─ Dark Executive: dark card, gold frame and footer */
  T('T08', 'Dark Executive', { p: '#0f172a', a: '#d4a017', bg: '#0f172a', t: '#f8fafc', t2: '#94a3b8' },
    '<rect x="1.8" y="1.8" width="50.4" height="82" rx="2" fill="none" stroke="{a}" stroke-width=".4"/><rect x="5" y="19" width="44" height="0.3" fill="{a}"/>'
    + '<rect x="1.8" y="78.5" width="50.4" height="5.3" fill="{a}"/>', { photoY: 16, footY: 78.5, hd: '#d4a017', ft: '#0f172a', logoY: 3.5, compY: 14.2, L: 6, RW: 42 },
    function (s) { s.logo.w = 14; s.logo.h = 7.4; s.logo.x = 20; s.unit.y = 82.2; s.photo.y = 22; s.name.y = 56; s.emp_code.y = 60; ['department', 'sub_department', 'designation', 'dob', 'mobile'].forEach(function (k, i) { s[k].y = 64.4 + i * 3.1; s[k].size = 2.6; s[k].lsize = 2.2; }); });
  /* 9 ─ Red Industrial: red and black stripes */
  T('T09', 'Red Industrial', { p: '#b91c1c', a: '#111827', t2: '#6b5f5f' },
    '<rect width="54" height="18" fill="{a}"/><path d="M0 12H54V18H0Z" fill="{p}"/><path d="M0 18Q27 22 54 18V20.2Q27 24.2 0 20.2Z" fill="{p}"/>'
    + '<rect y="78.5" width="54" height="7.1" fill="{a}"/><rect y="77.7" width="54" height="0.8" fill="{p}"/>', { logoY: 1.4, compY: 15.6, photoY: 17, nameY: 52.4, rowsY: 60.9, step: 3.75 }, function (s) { s.logo.h = 7.6; s.logo.w = 14.5; s.logo.x = 19.7; s.company.size = 2.8; s.company.w = 51; s.company.x = 27; });
  /* 10 ─ Sky Wave: light waves top and bottom */
  T('T10', 'Sky Wave', { p: '#0369a1', a: '#38bdf8', bg: '#f8fbff', t2: '#52718a' },
    '<path d="M0 0H54V16Q40 24 27 16Q14 8 0 16Z" fill="{p}"/><path d="M0 16Q14 8 27 16Q40 24 54 16V19.5Q40 27.5 27 19.5Q14 11.5 0 19.5Z" fill="{a}" opacity=".7"/>'
    + '<path d="M0 81.6Q14 76.6 27 81.6Q40 86.6 54 81.6V85.6H0Z" fill="{p}"/><path d="M0 79Q14 74 27 79Q40 84 54 79V81.6Q40 86.6 27 81.6Q14 76.6 0 81.6Z" fill="{a}" opacity=".7"/>',
    { photoY: 17, footY: 79.5, logoY: 1.4, nameY: 52.2, rowsY: 60.2, step: 3.6 }, function (s) { s.unit.y = 84.5; s.logo.w = 14; s.logo.x = 20; s.company.y = 12.4; });

  /* ── the config the Admin saved on top of a template ── */
  function resolve(tid, cfg) {
    var t = clone(TEMPLATES[tid] || TEMPLATES[ORDER[0]]);
    cfg = cfg || {};
    var o = (cfg.tpl && cfg.tpl[t.id]) || {};
    if (o.pal) Object.keys(o.pal).forEach(function (k) { if (o.pal[k]) t.pal[k] = o.pal[k]; });
    if (o.slots) Object.keys(o.slots).forEach(function (sid) { if (t.slots[sid]) Object.assign(t.slots[sid], o.slots[sid]); });
    if (cfg.company && t.slots.company && t.slots.company.field === '_text' && !(o.slots && o.slots.company && o.slots.company.text)) t.slots.company.text = cfg.company;
    return t;
  }
  function colorOf(c, pal) { return pal[c] || c || pal.t; }
  function tok(s, pal, uid) { s = String(s || ''); ['p', 'a', 'bg', 't', 't2'].forEach(function (k) { s = s.split('{' + k + '}').join(pal[k]); }); return s.split('{u}').join(uid); }

  /* the value a text slot shows */
  function valueOf(slot, emp) {
    var f = slot.field, v;
    if (f === '_text') v = slot.text;
    else { v = emp ? emp[f] : ''; var fd = FIELDS.filter(function (x) { return x.k === f; })[0]; if (fd && fd.date) v = fmtDate(v); }
    v = String(v == null ? '' : v).trim();
    if (f === 'unit') v = v.replace(/^UNIT[\s-]*/i, 'UNIT-').toUpperCase();
    return slot.upper ? v.toUpperCase() : v;
  }
  /* fit a line into a width: shrink the type, then cut with an ellipsis */
  function fit(text, size, maxW, weight) {
    var f = weight >= 700 ? 0.6 : 0.54, est = function (s, z) { return s.length * z * f; };
    var z = size;
    if (est(text, z) > maxW) z = Math.max(size * 0.62, size * maxW / est(text, size));
    var out = text;
    while (est(out, z) > maxW && out.length > 3) out = out.slice(0, -2);
    if (out !== text) out = out.replace(/\s+$/, '') + '…';
    return { text: out, size: z };
  }
  /* wrap: cut a text into lines of at most maxW mm (whole words; a longer word is shrunk by fit()); more than maxLines lines end with "..." */
  function wrapLines(text, size, maxW, weight, maxLines) {
    var cw = size * (weight >= 700 ? 0.6 : 0.54), words = String(text).split(' '), lines = [], cur = '';
    words.forEach(function (w) { if (!w) return; var t = cur ? cur + ' ' + w : w; if (!cur || t.length * cw <= maxW) cur = t; else { lines.push(cur); cur = w; } });
    if (cur) lines.push(cur);
    maxLines = Math.max(1, Math.round(maxLines) || 3);
    if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].replace(/\s+$/, '') + '…'; }
    return lines;
  }
  /* the box a text slot covers (for the editor's drag area and its dashed frame), in mm */
  function textBox(slot, emp) {
    var v = valueOf(slot, emp) || ' ', x = num(slot.x, 0), y = num(slot.y, 0), w = num(slot.w, 40), size = num(slot.size, 3), lw = num(slot.lw, 0), n = 1;
    if (slot.wrap) n = wrapLines(v, size, Math.max(4, w - (slot.label && lw > 0 ? lw : 0)), slot.weight || 700, num(slot.lines, 3)).length;
    var left = slot.align === 'c' ? x - w / 2 : slot.align === 'r' ? x - w : x;
    return { x: left, y: y - size * 0.95, w: w, h: size * 1.2 * n + size * 0.2 };
  }
  function textSvg(slot, emp, pal) {
    var v = valueOf(slot, emp); if (!v) return '';
    var x = num(slot.x, 0), y = num(slot.y, 0), w = num(slot.w, 40), size = num(slot.size, 3), weight = slot.weight || 700, out = '';
    var anchor = slot.align === 'c' ? 'middle' : slot.align === 'r' ? 'end' : 'start', col = colorOf(slot.color, pal);
    var lw = num(slot.lw, 0), label = slot.label ? String(slot.label) : '';
    var ff = 'font-family="Segoe UI,Roboto,Helvetica,Arial,sans-serif"';
    if (slot.wrap) {                                     // several lines instead of shrinking the type
      var lh = size * 1.2, lab = label && lw > 0, vw = Math.max(4, w - (lab ? lw : 0)), lines = wrapLines(v, size, vw, weight, num(slot.lines, 3));
      if (lab) out += '<text x="' + x + '" y="' + y + '" font-size="' + num(slot.lsize, size * 0.85) + '" font-weight="600" fill="' + colorOf(slot.lcolor || 't2', pal) + '" ' + ff + '>' + esc(label) + '</text>'
        + '<text x="' + (x + lw - 1.4) + '" y="' + y + '" font-size="' + num(slot.lsize, size * 0.85) + '" font-weight="600" fill="' + colorOf(slot.lcolor || 't2', pal) + '" ' + ff + '>:</text>';
      else if (label) lines[0] = label + ' ' + lines[0];
      lines.forEach(function (ln, i) {
        var f3 = fit(ln, size, vw, weight);
        out += '<text x="' + (lab ? x + lw : x) + '" y="' + (y + i * lh).toFixed(2) + '" font-size="' + f3.size.toFixed(2) + '" font-weight="' + weight + '" text-anchor="' + (lab ? 'start' : anchor) + '" fill="' + col + '" ' + ff + '>' + esc(f3.text) + '</text>';
      });
      return out;
    }
    if (label && lw > 0) {
      out += '<text x="' + x + '" y="' + y + '" font-size="' + num(slot.lsize, size * 0.85) + '" font-weight="600" fill="' + colorOf(slot.lcolor || 't2', pal) + '" ' + ff + '>' + esc(label) + '</text>'
        + '<text x="' + (x + lw - 1.4) + '" y="' + y + '" font-size="' + num(slot.lsize, size * 0.85) + '" font-weight="600" fill="' + colorOf(slot.lcolor || 't2', pal) + '" ' + ff + '>:</text>';
      var ft = fit(v, size, Math.max(4, w - lw), weight);
      return out + '<text x="' + (x + lw) + '" y="' + y + '" font-size="' + ft.size.toFixed(2) + '" font-weight="' + weight + '" fill="' + col + '" ' + ff + '>' + esc(ft.text) + '</text>';
    }
    if (label) v = label + ' ' + v;
    var f2 = fit(v, size, w, weight);
    return '<text x="' + x + '" y="' + y + '" font-size="' + f2.size.toFixed(2) + '" font-weight="' + weight + '" text-anchor="' + anchor + '" fill="' + col + '" ' + ff + '>' + esc(f2.text) + '</text>';
  }
  function photoSvg(slot, a, pal, uid) {
    var x = num(slot.x, 15), y = num(slot.y, 14), w = num(slot.w, 23), h = num(slot.h, 29.6), pad = 0.9;
    var out = '<rect x="' + (x - pad + 0.35) + '" y="' + (y - pad + 0.45) + '" width="' + (w + 2 * pad) + '" height="' + (h + 2 * pad) + '" fill="#000" opacity=".16"/>'
      + '<rect x="' + (x - pad) + '" y="' + (y - pad) + '" width="' + (w + 2 * pad) + '" height="' + (h + 2 * pad) + '" fill="#ffffff" stroke="' + pal.a + '" stroke-width=".55"/>';
    if (a && a.photo) {
      out += '<clipPath id="cph' + uid + '"><rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '"/></clipPath>'
        + '<image x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" preserveAspectRatio="xMidYMid slice" clip-path="url(#cph' + uid + ')" href="' + a.photo + '" xlink:href="' + a.photo + '"/>';
    } else {
      out += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="#e2e8f0"/><circle cx="' + (x + w / 2) + '" cy="' + (y + h * 0.38) + '" r="' + (w * 0.19) + '" fill="#94a3b8"/>'
        + '<path d="M' + (x + w * 0.16) + ' ' + (y + h) + 'Q' + (x + w / 2) + ' ' + (y + h * 0.5) + ' ' + (x + w * 0.84) + ' ' + (y + h) + 'Z" fill="#94a3b8"/>';
    }
    return out;
  }
  function logoSvg(slot, a) {
    if (!a || !a.logo) return '';
    var x = num(slot.x, 19), y = num(slot.y, 2), w = num(slot.w, 16), h = num(slot.h, 8.4);
    return (slot.bg === 'none' ? '' : '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="1.2" fill="' + (slot.bg && slot.bg !== 'white' ? slot.bg : '#ffffff') + '"/>')
      + '<image x="' + (x + 0.6) + '" y="' + (y + 0.5) + '" width="' + (w - 1.2) + '" height="' + (h - 1) + '" preserveAspectRatio="xMidYMid meet" href="' + a.logo + '" xlink:href="' + a.logo + '"/>';
  }
  /* the whole card as ONE svg string: spec = resolve(...), emp = an employee row, assets = {photo, logo} (data URLs) */
  var uidN = 0;
  /* edit (the Admin's template editor only): {sel: slot id} wraps every slot in <g data-slot> with a transparent hit area, so it can be dragged on the preview, and frames the selected one */
  function box(slot, emp) { return slot.t === 'text' ? textBox(slot, emp) : { x: num(slot.x, 0), y: num(slot.y, 0), w: num(slot.w, 10), h: num(slot.h, 10) }; }
  function svg(spec, emp, assets, uid, edit) {
    uid = uid || ('u' + (++uidN));
    var pal = spec.pal, out = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + 'mm" height="' + H + 'mm">';
    out += '<clipPath id="cc' + uid + '"><rect width="' + W + '" height="' + H + '" rx="' + spec.rx + '"/></clipPath><g clip-path="url(#cc' + uid + ')">'
      + '<rect width="' + W + '" height="' + H + '" fill="' + pal.bg + '"/>' + tok(spec.decor, pal, uid);
    var order = ['logo', 'company', 'photo', 'name', 'emp_code', 'department', 'sub_department', 'designation', 'dob', 'mobile', 'unit'];
    Object.keys(spec.slots).forEach(function (k) { if (order.indexOf(k) < 0) order.push(k); });
    order.forEach(function (k) {
      var s = spec.slots[k]; if (!s || s.on === false) return;
      var piece = s.t === 'photo' ? photoSvg(s, assets, pal, uid) : s.t === 'logo' ? logoSvg(s, assets) : textSvg(s, emp, pal);
      if (edit) {
        var b = box(s, emp), pad = 0.6;
        piece = '<g data-slot="' + k + '" style="cursor:move">' + '<rect x="' + (b.x - pad) + '" y="' + (b.y - pad) + '" width="' + (b.w + 2 * pad) + '" height="' + (b.h + 2 * pad) + '" fill="#000" fill-opacity="0"/>' + piece
          + (edit.sel === k ? '<rect x="' + (b.x - pad) + '" y="' + (b.y - pad) + '" width="' + (b.w + 2 * pad) + '" height="' + (b.h + 2 * pad) + '" fill="none" stroke="#0a84ff" stroke-width=".35" stroke-dasharray="1.2 .8" pointer-events="none"/>' : '') + '</g>';
      }
      out += piece;
    });
    return out + '</g></svg>';
  }

  /* ── PDF: the card-size page, the SVG drawn at 600 dpi, file "<code>-<name>.pdf" ── */
  var JSPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
  function loadJsPdf() {
    if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve();
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = JSPDF; s.onload = res; s.onerror = function () { rej(new Error('The PDF library could not be loaded (internet needed the first time)')); };
      document.head.appendChild(s);
    });
  }
  function rasterise(svgText, pxPerMm) {
    return new Promise(function (res, rej) {
      var img = new Image(), blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }), url = URL.createObjectURL(blob);
      img.onload = function () {
        var c = document.createElement('canvas'); c.width = Math.round(W * pxPerMm); c.height = Math.round(H * pxPerMm);
        var g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); res(c.toDataURL('image/png'));
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('The card could not be drawn')); };
      img.src = url;
    });
  }
  function fileName(emp) {
    var n = (String(emp.emp_code || '') + '-' + String(emp.name || '')).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
    return (n || 'ID-Card') + '.pdf';
  }
  async function toPdf(svgText, emp) {
    await loadJsPdf();
    var png = await rasterise(svgText, 23.6);   // 600 dpi
    var doc = new window.jspdf.jsPDF({ unit: 'mm', format: [W, H], orientation: 'portrait', compress: true });
    doc.addImage(png, 'PNG', 0, 0, W, H);
    var name = fileName(emp);
    doc.save(name);
    return name;
  }

  window.IdCard = { W: W, H: H, FIELDS: FIELDS, SLOT_NAMES: SLOT_NAMES, TEMPLATES: TEMPLATES, ORDER: ORDER, resolve: resolve, svg: svg, toPdf: toPdf, fileName: fileName, rasterise: rasterise, valueOf: valueOf, fmtDate: fmtDate, wrapLines: wrapLines, textBox: textBox };
})();
