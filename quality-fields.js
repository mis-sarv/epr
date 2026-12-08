/* ════════════════════════════════════════════════════════════════════
   quality-fields.js  —  the "New Brand" form (packing.html, and the Admin's approval screen on launcher.html)
   ────────────────────────────────────────────────────────────────────
   Every column of the ERP Brand Master, with its labels, groups and order (store-core.js SARV_BR_FIELDS), the
   same lists (Dropdown Master rows if any, else the defaults below; Fabric Master names) and the same
   compulsory rule (sarvFbmReqNow_). The server checks it again (sql/QUALITY_ADD_APPROVAL_MIGRATION.sql,
   qual_fields_ / qual_insert_). A column added to the Brand Master goes here and in those two SQL functions.
   ITEM CODE = the packing Quality, SLAVE PACKING STANDARD QUANTITY = its Std Pcs: they travel as
   {quality, std_pcs}, everything else as {fields}.
   window.SarvQuality = { GROUPS, COLUMNS, FIELDS, required, missing, options, html, wire, read, text }
   ════════════════════════════════════════════════════════════════════ */
window.SarvQuality = (function () {
  'use strict';
  var GROUPS = [['ident', 'Identity'], ['spec', 'Specification'], ['pack1', 'Packing 1'], ['pack2', 'Packing 2'], ['trims', 'Labels / Tags / Trims']];
  var YN = { dd: 'erp_fbmYesNo', def: ['NO', 'YES', 'NA'] };
  var SLAVE = { dd: 'erp_brandSlavePackType', def: ['BORA', 'BALE', 'BOX', 'BAG', 'INNER BOX', 'LOOSE PCS', 'NA'] };
  var MASTER = { dd: 'erp_brandMasterPackType', def: ['BALE', 'BORA', 'OUTER BOX', 'ROLL', 'NA'] };
  function col(k, l, g, extra) { return Object.assign({ k: k, l: l, g: g }, extra || {}); }
  // the Brand Master's columns, in its order
  var COLUMNS = [
    col('item_code', 'ITEM CODE', 'ident', { as: 'quality' }),
    col('fabric_name', 'FABRIC NAME', 'ident', { fab: true, num: true }),
    col('category', 'CATEGORY', 'ident', { dd: 'erp_brandCategory', def: ['MINK', 'MINK PLUS', 'SUPER CLOUDY', 'SUPER SOFT'] }),
    col('sku_type', 'SKU TYPE', 'ident', { dd: 'erp_brandSkuType', def: ['SARV-FIRST', 'SARV-SECOND', 'SARV-MENDING', 'SARV-BORDERCUT', 'OTHER-BRAND'] }),
    col('blanket_weight', 'BLANKET WEIGHT', 'ident', { num: true, step: '0.001' }),
    col('size', 'SIZE', 'spec', { dd: 'erp_brandSize', def: ['150*200 CM', '150*205 CM', '150*210 CM', '150*220 CM', '160*220 CM', '200*225 CM', '205*230 CM', '210*230 CM', '220*240 CM', '225 CMx45 MTR'] }),
    col('bed_size', 'BED SIZE', 'spec', { dd: 'erp_brandBedSize', def: ['CARPET SIZE', 'DOUBLE BED', 'SINGLE BED'] }),
    col('blanket_ply', 'BLANKET PLY', 'spec', { dd: 'erp_brandPly', def: ['SINGLE PLY', 'DOUBLE PLY', 'THREE PLY'] }),
    col('sattan', 'SATTAN SIZE', 'spec', { dd: 'erp_brandSattan', def: ['4 INCH SATTAN', '5 INCH SATTAN', '6 INCH SATTAN', 'NA'] }),
    col('sattan_type', 'SATTAN TYPE', 'spec', { dd: 'erp_brandSattanType', def: ['STANDARD', 'PREMIUM'] }),
    col('moq', 'MOQ', 'spec', { num: true }),
    col('emboss', 'EMBOSS', 'spec', YN),
    col('notes', 'NOTES', 'spec', { wide: true }),
    col('slave_pack_type', 'SLAVE PACKING TYPE', 'pack1', SLAVE),
    col('packing_pcs', 'SLAVE PACKING STANDARD QUANTITY', 'pack1', { as: 'std_pcs', num: true }),
    col('master_pack_type', 'MASTER PACKING TYPE', 'pack1', MASTER),
    col('outer_box_bora', 'OUTER BOX BORA', 'pack1', Object.assign({ showIf: 'master_pack_type' }, YN)),
    col('slave_pack_type_2', 'SLAVE PACKING TYPE 2', 'pack2', SLAVE),
    col('packing_pcs_2', 'SLAVE PACKING STANDARD QUANTITY 2', 'pack2', { num: true }),
    col('master_pack_type_2', 'MASTER PACKING TYPE 2', 'pack2', MASTER),
    col('outer_box_bora_2', 'OUTER BOX BORA 2', 'pack2', Object.assign({ showIf: 'master_pack_type_2' }, YN))
  ].concat([['tag', 'TAG'], ['bag', 'BAG'], ['inner_box', 'INNER BOX'], ['foam', 'FOAM'], ['micro_label', 'MICRO LABEL'], ['small_label', 'SMALL LABEL'],
            ['big_label', 'BIG LABEL'], ['tag_1', 'TAG 1'], ['tag_2', 'TAG 2'], ['tag_3', 'TAG 3'], ['dori', 'DORI'], ['insert_card', 'INSERT CARD'],
            ['barcode_sticker', 'BARCODE STICKER']].map(function (x) { return col(x[0], x[1], 'trims', YN); }));
  var FIELDS = COLUMNS.filter(function (c) { return !c.as; });   // all but Item Code and Std Qty
  var LIGHT = ['SARV-SECOND', 'SARV-MENDING', 'SARV-BORDERCUT'];
  var up = function (v) { return String(v == null ? '' : v).trim().toUpperCase(); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  var outer = function (v, master) { return up(v[master || 'master_pack_type']) === 'OUTER BOX'; };
  // the compulsory keys (besides Item Code and Std Qty) for these values
  function required(v) {
    var need = ['sku_type', 'category'];
    if (LIGHT.indexOf(up(v.sku_type)) >= 0) return need.concat(['bed_size', 'blanket_ply', 'slave_pack_type', 'master_pack_type']);
    need.push('fabric_name');
    if (outer(v)) need.push('outer_box_bora');
    if (outer(v, 'master_pack_type_2')) need.push('outer_box_bora_2');
    return need;
  }
  // '' or what is wrong with {quality, std_pcs, fields}; basic = only name + Std Pcs
  function missing(d, basic) {
    if (!up(d.quality)) return 'ITEM CODE is required.';
    var n = Number(d.std_pcs);
    if (!n || n < 1 || n !== Math.floor(n)) return 'SLAVE PACKING STANDARD QUANTITY must be a whole number, 1 or more.';
    if (basic) return '';
    var need = required(d.fields);
    for (var i = 0; i < need.length; i++) {
      var f = FIELDS.filter(function (x) { return x.k === need[i]; })[0];
      var val = up(d.fields[f.k]);
      if (!val || (f.fab && val === 'NA')) return f.l + ' is required.';
    }
    return '';
  }
  // {key: [values]} from the Dropdown Master (+ Fabric Master); a read that fails leaves the defaults
  async function options(client) {
    var out = {};
    FIELDS.forEach(function (f) { out[f.k] = (f.def || []).slice(); });
    try {
      var r = await client.from('sales_dropdowns').select('key, value').in('key', FIELDS.filter(function (f) { return f.dd; }).map(function (f) { return f.dd; }));
      FIELDS.forEach(function (f) {
        if (!f.dd) return;
        var rows = (r.data || []).filter(function (x) { return x.key === f.dd && String(x.value || '').trim(); }).map(function (x) { return String(x.value).trim(); });
        if (rows.length) out[f.k] = rows.filter(function (v, i) { return rows.indexOf(v) === i; });
      });
    } catch (e) { /* defaults */ }
    try {
      var fb = await client.from('fabric_master').select('fabric_name, is_active');
      var names = (fb.data || []).filter(function (x) { return x.is_active !== false && x.fabric_name != null; }).map(function (x) { return String(Number(x.fabric_name)); });
      out.fabric_name = names.filter(function (v, i) { return names.indexOf(v) === i; }).sort(function (a, b) { return Number(a) - Number(b); });
    } catch (e) { out.fabric_name = []; }
    return out;
  }
  // one input of the form
  function control(c, d, opts) {
    var qf = c.as || c.k, v = c.as ? d[c.as] : (d.fields || {})[c.k];
    var cur = String(v == null ? '' : v).trim();
    var star = '<i data-star="' + (c.as ? '' : c.k) + '">*</i>';
    var h = '<div class="ir-f' + (c.as === 'quality' || c.wide ? ' full' : '') + '" data-wrap="' + qf + '"><label>' + esc(c.l) + ' ' + star + '</label>';
    if (c.dd || c.fab) {
      var list = ((opts || {})[c.k] || c.def || []).slice();
      if (cur && list.indexOf(cur) < 0) list.unshift(cur);
      h += '<select data-qf="' + qf + '"><option value="">—</option>'
        + list.map(function (o) { return '<option value="' + esc(o) + '"' + (o === cur ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select>';
    } else if (c.num) {
      h += '<input data-qf="' + qf + '" type="number" min="' + (c.as ? '1' : '0') + '" step="' + (c.as ? '1' : (c.step || 'any')) + '" inputmode="' + (c.as ? 'numeric' : 'decimal') + '" value="' + esc(cur) + '">';
    } else {
      h += '<input data-qf="' + qf + '" type="text" maxlength="' + (c.wide ? 500 : 150) + '" autocomplete="off"' + (c.as ? ' style="text-transform:uppercase"' : '') + ' value="' + esc(cur) + '">';
    }
    return h + '</div>';
  }
  // the form, grouped like the Brand Master. d = {quality, std_pcs, fields}; basic = only Item Code + Std Qty
  function html(d, opts, basic) {
    var h = '<div class="ir-form">';
    if (basic) return h + COLUMNS.filter(function (c) { return c.as; }).map(function (c) { return control(c, d, opts); }).join('') + '</div>';
    GROUPS.forEach(function (g) {
      h += '<div class="ir-sec">' + esc(g[1]) + '</div>' + COLUMNS.filter(function (c) { return c.g === g[0]; }).map(function (c) { return control(c, d, opts); }).join('');
    });
    return h + '</div>';
  }
  function read(root) {
    var d = { quality: '', std_pcs: '', fields: {} };
    [].forEach.call(root.querySelectorAll('[data-qf]'), function (e) {
      var k = e.getAttribute('data-qf'), val = String(e.value || '').trim();
      if (k === 'quality') d.quality = val.toUpperCase().replace(/\s+/g, ' ');
      else if (k === 'std_pcs') d.std_pcs = val;
      else if (val) d.fields[k] = val;
    });
    if (!outer(d.fields)) delete d.fields.outer_box_bora;
    if (!outer(d.fields, 'master_pack_type_2')) delete d.fields.outer_box_bora_2;
    return d;
  }
  // the stars and the Outer Box Bora box follow what is chosen
  function wire(root) {
    var paint = function () {
      var v = read(root).fields, need = required(v);
      [].forEach.call(root.querySelectorAll('[data-star]'), function (s) {
        var k = s.getAttribute('data-star');
        if (k) s.style.visibility = need.indexOf(k) >= 0 ? 'visible' : 'hidden';
      });
      COLUMNS.forEach(function (c) {
        if (!c.showIf) return;
        var w = root.querySelector('[data-wrap="' + c.k + '"]');
        if (w) w.style.display = outer(v, c.showIf) ? '' : 'none';
      });
    };
    root.addEventListener('change', paint);
    paint();
  }
  // "MINK · 2.8 · DOUBLE BED" for a list row
  function text(v) {
    v = v || {};
    return ['sku_type', 'category', 'fabric_name', 'bed_size', 'blanket_ply', 'slave_pack_type', 'master_pack_type']
      .map(function (k) { return v[k]; }).filter(Boolean).join(' · ');
  }
  return { GROUPS: GROUPS, COLUMNS: COLUMNS, FIELDS: FIELDS, required: required, missing: missing, options: options, html: html, wire: wire, read: read, text: text };
})();
