/* item-bulk-add.js (2026-12-23): ERP › Item Master › "Bulk Add".
   A sheet like Google Sheets: one row per NEW item, the columns of the Add New Item form in its order (Item Name, UOM, Stock
   Yes / No, Description, Category, MSV, Rate, Avg Value, Make, GST %, Item Size, Material Type, Std Order Qty, PO Excess %).
   The dropdown columns offer exactly the lists of that form (UOM / Category / GST from its <select>, Description / Make / Size /
   Material from its datalists = the values the Item Master already holds); a column can be hidden (Columns button, kept per
   browser; Item Name, UOM and Stock always stay). Stock = NO locks the rest of the row, as on the form (a name only).
   Paste a block from Excel / Google Sheets into any cell (it fills from there, rows are added); Enter = the cell below;
   Tab / Shift + arrows come from grid-keys.js. Unsent rows are kept on this device (draft per user).
   SAVE: the Admin adds the rows to the Item Master at once (as his single Add does); everyone else SENDS the sheet as ONE batch
   of Item Requests to ONE approver (item_req_create_batch, sql/ITEM_BULK_ADD_MIGRATION.sql: all rows checked, nothing is sent
   while one is wrong, every wrong row is named here); the approver decides the whole batch in one go on the launcher (Item
   Requests › the batch card, one PIN: launcher-itemreq.js). Loaded after store-core.js (uses its globals). */
(function () {
  'use strict';
  const COLS = [
    { k: 'name', l: 'Item Name', t: 'text', req: 1, lock: 1, w: 230 },
    { k: 'uom', l: 'UOM', t: 'sel', src: 'mi_uom', req: 1, lock: 1, w: 92 },
    { k: 'track_stock', l: 'Stock (Yes / No)', t: 'sel', opts: ['YES', 'NO'], req: 1, lock: 1, w: 96 },
    { k: 'description', l: 'Description', t: 'text', list: 'dl-mi-itemDesc', w: 190 },
    { k: 'category', l: 'Category', t: 'sel', src: 'mi_category', w: 160 },
    { k: 'sub_category', l: 'Min Stock Qty (MSV)', t: 'num', w: 90 },
    { k: 'rate', l: 'Rate (₹)', t: 'num', w: 86 },
    { k: 'avg_value_uom', l: 'Avg Value per UOM (₹)', t: 'num', w: 96 },
    { k: 'make', l: 'Make / Brand', t: 'text', list: 'dl-mi-make', w: 140 },
    { k: 'gst_pct', l: 'GST %', t: 'sel', src: 'mi_gst', def: '18', w: 70 },
    { k: 'item_size', l: 'Item Size', t: 'text', list: 'dl-mi-itemSize', w: 120 },
    { k: 'material_type', l: 'Material Type', t: 'text', list: 'dl-mi-materialType', w: 120 },
    { k: 'std_order_qty', l: 'Std Order Qty', t: 'num', w: 86 },
    { k: 'excess_tol_pct', l: 'PO Excess Allowed %', t: 'num', def: '5', w: 90 }
  ];
  const ERRS = {
    DUPLICATE_IN_SHEET: 'The same name is on another row of this sheet', ALREADY_IN_MASTER: 'Already in the Item Master',
    ALREADY_REQUESTED: 'A request for this name is already waiting for approval', NAME_REQUIRED: 'Item Name is required',
    NAME_TOO_LONG: 'Item Name is too long (200 characters at most)', BAD_RATE: 'Rate must be a number (0 or more)', BAD_GST: 'GST % must be a number',
    BAD_PERCENT: 'GST % and PO Excess % must be 0 to 100', BAD_TOLERANCE: 'PO Excess Allowed % must be a number',
    BAD_STD_ORDER_QTY: 'Standard Order Qty must be a number', BAD_AVG_VALUE: 'Avg Value per UOM must be a number'
  };
  const K_COLS = 'sarv_im_bulk_cols_v1', START_ROWS = 10, MAX_ROWS = 300;
  const B = { rows: [], hidden: new Set(), srvErr: {}, busy: false };
  const up = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toUpperCase();
  const nameKey = v => up(v);
  const draftKey = () => 'sarv_im_bulk_draft_v1:' + ((typeof sarvCurrentUser !== 'undefined' && sarvCurrentUser && sarvCurrentUser.id) || 'x');
  const blank = () => { const o = {}; COLS.forEach(c => { o[c.k] = c.def || ''; }); return o; };
  const isEmpty = r => COLS.every(c => !String(r[c.k] || '').trim() || (c.def && String(r[c.k]) === c.def));
  function optsOf(c) {
    if (c.opts) return c.opts.slice();
    const s = document.getElementById(c.src);
    return s ? [...s.options].map(o => String(o.value || '').trim()).filter(Boolean) : [];
  }
  function save() {
    try { localStorage.setItem(draftKey(), JSON.stringify(B.rows.filter(r => !isEmpty(r)))); } catch (e) { }
  }
  function loadDraft() {
    try { const a = JSON.parse(localStorage.getItem(draftKey()) || '[]'); if (Array.isArray(a)) return a.map(x => Object.assign(blank(), x)); } catch (e) { }
    return [];
  }
  function loadHidden() { try { const a = JSON.parse(localStorage.getItem(K_COLS) || '[]'); B.hidden = new Set(a.filter(k => !COLS.find(c => c.k === k && c.lock))); } catch (e) { B.hidden = new Set(); } }
  function saveHidden() { try { localStorage.setItem(K_COLS, JSON.stringify([...B.hidden])); } catch (e) { } }
  const shown = () => COLS.filter(c => !B.hidden.has(c.k));

  /* ── checks (the same rules as the Add New Item form; the server checks again) ── */
  function masterNames() {
    const s = new Set();
    try { (sarvItemCatalog || []).forEach(it => { if (it && it.name) s.add(nameKey(it.name)); }); } catch (e) { }
    return s;
  }
  function rowErrors() {
    const out = B.rows.map(() => ({})), seen = {}, master = masterNames();
    B.rows.forEach((r, i) => {
      if (isEmpty(r)) return;
      const e = out[i], nm = nameKey(r.name), no = up(r.track_stock) === 'NO';
      if (!nm) e.name = ERRS.NAME_REQUIRED;
      else if (nm.length > 200) e.name = ERRS.NAME_TOO_LONG;
      else if (master.has(nm)) e.name = ERRS.ALREADY_IN_MASTER;
      else if (seen[nm] != null) { e.name = ERRS.DUPLICATE_IN_SHEET + ' (row ' + (seen[nm] + 1) + ')'; }
      if (nm && seen[nm] == null) seen[nm] = i;
      if (!up(r.uom)) e.uom = 'UOM is compulsory';
      else if (!optsOf(COLS[1]).map(up).includes(up(r.uom))) e.uom = 'Not in the UOM list';
      if (!['YES', 'NO'].includes(up(r.track_stock))) e.track_stock = 'Choose Yes or No';
      if (!no) COLS.forEach(c => {
        const v = String(r[c.k] == null ? '' : r[c.k]).trim();
        if (!v) return;
        if (c.t === 'num' && !/^\d+(\.\d+)?$/.test(v)) e[c.k] = 'A number, 0 or more';
        if (c.k === 'gst_pct' || c.k === 'excess_tol_pct') { if (/^\d+(\.\d+)?$/.test(v) && +v > 100) e[c.k] = '0 to 100'; }
        if (c.t === 'sel' && c.k !== 'uom' && c.k !== 'track_stock' && !optsOf(c).map(up).includes(up(v))) e[c.k] = 'Not in the list';
      });
      const s = B.srvErr[nm]; if (s && !e.name) e.name = s;
    });
    return out;
  }

  /* ── the sheet ── */
  function css() {
    if (document.getElementById('ibCss')) return;
    const st = document.createElement('style'); st.id = 'ibCss';
    st.textContent = '#ibOv{position:fixed;inset:0;z-index:40050;background:rgba(15,23,42,.45);display:flex;align-items:stretch;justify-content:center;padding:14px}'
      + '#ibOv .ib-card{background:#fff;border-radius:14px;box-shadow:0 20px 50px rgba(0,0,0,.25);width:100%;max-width:1600px;display:flex;flex-direction:column;overflow:hidden}'
      + '#ibOv .ib-hd{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 14px;border-bottom:1px solid #e2e8f0;background:#f8fafc}'
      + '#ibOv .ib-hd h3{margin:0;font-size:15px;font-weight:800;color:#0f172a;flex:1;min-width:180px}'
      + '#ibOv .ib-b{height:30px;padding:0 12px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;font-size:12px;font-weight:700;color:#334155;cursor:pointer;white-space:nowrap}'
      + '#ibOv .ib-b:hover{background:#f1f5f9}#ibOv .ib-b.pri{background:#0369a1;border-color:#0369a1;color:#fff}#ibOv .ib-b.pri:disabled{opacity:.5;cursor:default}'
      + '#ibOv .ib-wrap{flex:1;overflow:auto;position:relative}'
      + '#ibOv table{border-collapse:separate;border-spacing:0;font-size:12px;min-width:100%}'
      + '#ibOv th{position:sticky;top:0;z-index:2;background:#e0f2fe;color:#075985;font-size:10px;font-weight:800;text-transform:uppercase;text-align:left;padding:6px;border-bottom:1px solid #bae6fd;border-right:1px solid #e0f2fe;white-space:nowrap}'
      + '#ibOv th .rq{color:#dc2626}#ibOv td{border-bottom:1px solid #e2e8f0;border-right:1px solid #f1f5f9;padding:0;background:#fff}'
      + '#ibOv td.no{position:sticky;left:0;z-index:1;background:#f8fafc;color:#64748b;font-size:11px;text-align:center;min-width:34px;font-weight:700}'
      + '#ibOv td input,#ibOv td select{width:100%;height:30px;border:2px solid transparent;background:transparent;padding:0 6px;font-size:12px;color:#0f172a;outline:none;box-sizing:border-box;border-radius:0}'
      + '#ibOv td input:focus,#ibOv td select:focus{border-color:#0284c7;background:#f0f9ff}'
      + '#ibOv td.err{background:#fef2f2}#ibOv td.err input,#ibOv td.err select{border-color:#fca5a5}'
      + '#ibOv td.off{background:#f1f5f9}#ibOv td.off input,#ibOv td.off select{color:#94a3b8}'
      + '#ibOv td.x button{border:0;background:none;color:#94a3b8;font-size:14px;cursor:pointer;width:28px;height:30px}#ibOv td.x button:hover{color:#dc2626}'
      + '#ibOv .ib-ft{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 14px;border-top:1px solid #e2e8f0;background:#f8fafc;font-size:12px;color:#334155}'
      + '#ibOv .ib-ft .sp{flex:1}#ibOv .ib-err{color:#b91c1c;font-weight:700}'
      + '#ibOv .ib-cols{position:absolute;z-index:5;background:#fff;border:1px solid #cbd5e1;border-radius:10px;box-shadow:0 12px 30px rgba(0,0,0,.15);padding:8px;display:grid;grid-template-columns:1fr 1fr;gap:2px 12px;font-size:12px;width:380px}'
      + '#ibOv .ib-cols label{display:flex;gap:6px;align-items:center;padding:3px 2px;cursor:pointer}#ibOv .ib-cols label.lk{color:#94a3b8;cursor:default}'
      + '#ibOv .ib-tip{font-size:11px;color:#64748b;padding:6px 14px 0}';
    document.head.appendChild(st);
  }
  function cellHtml(c, r, i, err, off) {
    const v = r[c.k] == null ? '' : String(r[c.k]);
    const cls = (err ? 'err' : '') + (off ? ' off' : '');
    const t = err ? ' title="' + escText(err) + '"' : '';
    const da = ' data-r="' + i + '" data-k="' + c.k + '"' + (off ? ' disabled' : '');
    if (c.t === 'sel') {
      const o = optsOf(c), has = !v || o.map(up).includes(up(v));
      return '<td class="' + cls + '"' + t + '><select' + da + ' data-iosdd-search><option value="">' + (c.req ? 'Choose' : '—') + '</option>'
        + (has ? '' : '<option value="' + escText(v) + '" selected>' + escText(v) + ' (not in the list)</option>')
        + o.map(x => '<option value="' + escText(x) + '"' + (up(x) === up(v) ? ' selected' : '') + '>' + escText(x) + '</option>').join('') + '</select></td>';
    }
    return '<td class="' + cls + '"' + t + '><input' + da + ' type="text"' + (c.t === 'num' ? ' inputmode="decimal"' : '') + (c.list ? ' list="' + c.list + '"' : '')
      + ' value="' + escText(v) + '" autocomplete="off" spellcheck="false"></td>';
  }
  function render(keepFocus) {
    const ov = document.getElementById('ibOv'); if (!ov) return;
    const act = keepFocus && document.activeElement && document.activeElement.closest && document.activeElement.closest('#ibOv td') ? { r: document.activeElement.dataset.r, k: document.activeElement.dataset.k } : null;
    const cols = shown(), errs = rowErrors();
    ov.querySelector('thead').innerHTML = '<tr><th>#</th>' + cols.map(c => '<th style="min-width:' + c.w + 'px">' + escText(c.l) + (c.req ? ' <span class="rq">*</span>' : '') + '</th>').join('') + '<th></th></tr>';
    ov.querySelector('tbody').innerHTML = B.rows.map((r, i) => {
      const off = up(r.track_stock) === 'NO';
      return '<tr><td class="no">' + (i + 1) + '</td>' + cols.map(c => cellHtml(c, r, i, errs[i][c.k], off && !c.lock)).join('')
        + '<td class="x"><button type="button" data-del="' + i + '" title="Remove this row" aria-label="Remove row ' + (i + 1) + '">✕</button></td></tr>';
    }).join('');
    paintFoot(errs);
    if (act) { const el = ov.querySelector('[data-r="' + act.r + '"][data-k="' + act.k + '"]'); if (el) el.focus(); }
  }
  // only the red marks and the footer, so the cell being typed in keeps its cursor
  function paintMarks() {
    const ov = document.getElementById('ibOv'); if (!ov) return;
    const errs = rowErrors();
    ov.querySelectorAll('td [data-r]').forEach(el => {
      const td = el.parentElement, e = errs[+el.dataset.r] && errs[+el.dataset.r][el.dataset.k];
      td.classList.toggle('err', !!e); if (e) td.title = e; else td.removeAttribute('title');
    });
    paintFoot(errs);
  }
  function paintFoot(errs) {
    const ov = document.getElementById('ibOv'); if (!ov) return;
    const filled = B.rows.filter(r => !isEmpty(r)).length, bad = errs.filter((e, i) => !isEmpty(B.rows[i]) && Object.keys(e).length).length;
    ov.querySelector('.ib-cnt').innerHTML = '<b>' + filled + '</b> item' + (filled === 1 ? '' : 's') + ' filled'
      + (bad ? ' · <span class="ib-err">' + bad + ' row' + (bad === 1 ? '' : 's') + ' to correct (red cells, the mouse over one says why)</span>' : '');
    const go = ov.querySelector('.ib-go');
    go.disabled = B.busy || !filled || !!bad;
    go.textContent = B.busy ? 'Saving…' : (isAdmin() ? 'Add ' + filled + ' item' + (filled === 1 ? '' : 's') + ' to Item Master' : 'Send ' + filled + ' item' + (filled === 1 ? '' : 's') + ' for approval');
  }
  function addRows(n) { for (let i = 0; i < n && B.rows.length < MAX_ROWS; i++) B.rows.push(blank()); }

  window.sarvItemBulkOpen = function () {
    if (!sarvGuard('ADD_ITEM')) return;
    if (!SB_READY) { showToast('Please configure Supabase', 'warn'); return; }
    css(); loadHidden();
    let ov = document.getElementById('ibOv');
    if (ov) ov.remove();
    B.rows = loadDraft(); B.srvErr = {};
    if (B.rows.length < START_ROWS) addRows(START_ROWS - B.rows.length);
    ov = document.createElement('div'); ov.id = 'ibOv';
    ov.innerHTML = '<div class="ib-card" role="dialog" aria-modal="true" aria-label="Bulk Add Items">'
      + '<div class="ib-hd"><h3>Bulk Add Items · Item Master</h3>'
      + '<button type="button" class="ib-b" data-a="cols">Columns ▾</button><button type="button" class="ib-b" data-a="add">+ 10 rows</button>'
      + '<button type="button" class="ib-b" data-a="clear">Clear sheet</button><button type="button" class="ib-b" data-a="close">Close</button></div>'
      + '<div class="ib-tip">One row per new item. Paste a block straight from Excel / Google Sheets into any cell. Enter = the cell below, Tab = the next cell.'
      + ' Stock = NO keeps only Item Name and UOM (a name to order by). ' + (isAdmin() ? 'You are the Admin: the rows are added to the Item Master at once.'
        : 'The whole sheet goes to ONE approver, who approves it in one go on the launcher (Item Requests).') + ' Unsent rows stay on this device.</div>'
      + '<div class="ib-wrap"><table><thead></thead><tbody></tbody></table></div>'
      + '<div class="ib-ft"><span class="ib-cnt"></span><span class="sp"></span><button type="button" class="ib-b" data-a="mine">My Requests</button>'
      + '<button type="button" class="ib-b pri ib-go" data-a="go">Send</button></div></div>';
    document.body.appendChild(ov);
    render();
    ov.addEventListener('input', e => {
      const el = e.target; if (!el.dataset || el.dataset.r == null) return;
      const r = B.rows[+el.dataset.r]; if (!r) return;
      r[el.dataset.k] = el.value;
      delete B.srvErr[nameKey(r.name)];
      save();
      if (el.dataset.k === 'track_stock') render(true); else paintMarks();
    });
    ov.addEventListener('change', e => {
      const el = e.target; if (!el.dataset || el.dataset.r == null) return;
      const r = B.rows[+el.dataset.r]; if (!r) return;
      r[el.dataset.k] = el.value; save();
      if (el.dataset.k === 'track_stock') {
        if (up(el.value) === 'NO') COLS.forEach(c => { if (!c.lock) r[c.k] = c.def || ''; });
        render(true);
      } else paintMarks();
    });
    ov.addEventListener('keydown', e => {
      const el = e.target;
      if (e.key === 'Escape' && !document.querySelector('.iosdd-pop, .iosdd-sheet')) { e.preventDefault(); close(); return; }
      if (e.key !== 'Enter' || !el.dataset || el.dataset.r == null || el.tagName !== 'INPUT') return;
      e.preventDefault();
      const i = +el.dataset.r + 1;
      if (i >= B.rows.length) { addRows(1); render(); }
      const nx = ov.querySelector('[data-r="' + i + '"][data-k="' + el.dataset.k + '"]'); if (nx) nx.focus();
    });
    ov.addEventListener('paste', e => {
      const el = e.target; if (!el.dataset || el.dataset.r == null) return;
      const txt = (e.clipboardData || window.clipboardData).getData('text') || '';
      if (!/[\t\n]/.test(txt.replace(/\n$/, ''))) return;   // a single value: the box takes it as it is
      e.preventDefault();
      const lines = txt.replace(/\r/g, '').replace(/\n$/, '').split('\n').map(l => l.split('\t'));
      const cols = shown(), c0 = cols.findIndex(c => c.k === el.dataset.k), r0 = +el.dataset.r;
      lines.forEach((cells, di) => {
        const ri = r0 + di; if (ri >= MAX_ROWS) return;
        while (B.rows.length <= ri) B.rows.push(blank());
        cells.forEach((v, dj) => {
          const c = cols[c0 + dj]; if (!c) return;
          let val = String(v || '').trim();
          if (c.t === 'sel') { const m = optsOf(c).find(o => up(o) === up(val)); if (m) val = m; else if (c.k === 'track_stock') val = /^(Y|YES|TRUE|1)$/i.test(val) ? 'YES' : /^(N|NO|FALSE|0)$/i.test(val) ? 'NO' : val; }
          B.rows[ri][c.k] = val;
        });
      });
      save(); render();
      showToast(lines.length + ' row(s) pasted');
    });
    ov.addEventListener('click', e => {
      const d = e.target.closest('[data-del]');
      if (d) { B.rows.splice(+d.dataset.del, 1); if (!B.rows.length) addRows(1); save(); render(); return; }
      const b = e.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a;
      if (a === 'close') return close();
      if (a === 'add') { addRows(10); render(); return; }
      if (a === 'clear') { if (!B.rows.some(r => !isEmpty(r)) || confirm('Clear every row of the sheet?')) { B.rows = []; addRows(START_ROWS); B.srvErr = {}; save(); render(); } return; }
      if (a === 'cols') return colsMenu(b);
      if (a === 'mine') { if (typeof sarvItemReqMine_ === 'function') sarvItemReqMine_(); return; }
      if (a === 'go') return go();
    });
    setTimeout(() => { const f = ov.querySelector('[data-k="name"]'); if (f) f.focus(); }, 60);
  };
  function close() { const ov = document.getElementById('ibOv'); if (ov) ov.remove(); }
  function colsMenu(btn) {
    const ov = document.getElementById('ibOv'), old = ov.querySelector('.ib-cols');
    if (old) { old.remove(); return; }
    const m = document.createElement('div'); m.className = 'ib-cols';
    m.innerHTML = COLS.map(c => '<label class="' + (c.lock ? 'lk' : '') + '"><input type="checkbox" data-col="' + c.k + '"' + (B.hidden.has(c.k) ? '' : ' checked') + (c.lock ? ' disabled' : '') + '>' + escText(c.l) + '</label>').join('')
      + '<div style="grid-column:1/-1;font-size:10px;color:#64748b;padding:4px 2px 0">Hidden columns are sent empty (the server puts its default: GST 18, PO Excess 5, Rate 0). Item Name, UOM and Stock always stay.</div>';
    const r = btn.getBoundingClientRect(), cr = ov.querySelector('.ib-card').getBoundingClientRect();
    m.style.top = (r.bottom - cr.top + 4) + 'px'; m.style.left = Math.max(8, r.left - cr.left - 200) + 'px';
    ov.querySelector('.ib-card').style.position = 'relative';
    ov.querySelector('.ib-card').appendChild(m);
    m.addEventListener('change', e => {
      const k = e.target.dataset.col; if (!k) return;
      if (e.target.checked) B.hidden.delete(k); else B.hidden.add(k);
      saveHidden(); render();
    });
    setTimeout(() => document.addEventListener('mousedown', function off(ev) { if (!m.contains(ev.target) && ev.target !== btn) { m.remove(); document.removeEventListener('mousedown', off); } }), 0);
  }

  /* ── save / send ── */
  // one row as the Add New Item form saves it (Stock = NO: only the name, the UOM and the flag)
  function payloadOf(r) {
    const no = up(r.track_stock) === 'NO';
    const num = v => { const s = String(v == null ? '' : v).trim(); return s === '' ? null : Number(s); };
    if (no) return { name: up(r.name), uom: up(r.uom), track_stock: false };
    return {
      name: up(r.name), description: up(r.description) || null, category: up(r.category) || null, sub_category: String(r.sub_category || '').trim() || null,
      rate: num(r.rate) || 0, uom: up(r.uom), make: up(r.make) || null, gst_pct: num(r.gst_pct) == null ? SARV_DEFAULT_GST : num(r.gst_pct),
      item_size: up(r.item_size) || null, material_type: up(r.material_type) || null, std_order_qty: num(r.std_order_qty),
      excess_tol_pct: num(r.excess_tol_pct) == null ? 5 : num(r.excess_tol_pct), avg_value_uom: num(r.avg_value_uom), track_stock: true
    };
  }
  async function go() {
    if (B.busy) return;
    const errs = rowErrors(), idx = [];
    B.rows.forEach((r, i) => { if (!isEmpty(r)) idx.push(i); });
    if (!idx.length) return showToast('Fill at least one row', 'warn');
    const bad = idx.filter(i => Object.keys(errs[i]).length);
    if (bad.length) { showToast('Correct the red cells first (row ' + bad.slice(0, 8).map(i => i + 1).join(', ') + (bad.length > 8 ? ' …' : '') + ')', 'warn'); return; }
    const items = idx.map(i => payloadOf(B.rows[i]));
    B.busy = true; paintFoot(errs);
    try {
      if (isAdmin()) await addDirect(items, idx); else await sendBatch(items, idx);
    } catch (e) { showToast('Not saved: ' + escText(e.message || String(e)), 'warn'); }
    B.busy = false; paintFoot(rowErrors());
  }
  // everyone but the Admin: ONE batch of Item Requests to ONE approver
  async function sendBatch(items, idx) {
    const who = await sarvItemReqPick_(items.length + ' new item' + (items.length === 1 ? '' : 's'), true);
    if (!who) return;
    const args = { p_token: srsToken_(), p_items: items, p_note: null };
    if (who.emp) args.p_approver = who.emp;
    const r = await SB.rpc('item_req_create_batch', args);
    if (r.error) {
      if (sarvRpcMissing_(r.error, 'item_req_create_batch')) throw new Error('The server needs sql/ITEM_BULK_ADD_MIGRATION.sql (Admin, Supabase SQL Editor). Nothing was sent.');
      throw new Error(r.error.message || String(r.error));
    }
    const d = r.data || {};
    if (d.success === false) {
      if (d.error === 'ROWS') {
        B.srvErr = {};
        (d.rows || []).forEach(x => { const i = idx[x.row - 1]; if (i != null) B.srvErr[nameKey(B.rows[i].name)] = ERRS[x.error] || x.error; });
        render();
        showToast((d.rows || []).length + ' row(s) were refused by the server (red). Nothing was sent: correct them and send again.', 'warn');
        return;
      }
      throw new Error((SARV_ITEMREQ_ERR && SARV_ITEMREQ_ERR[d.error]) || ERRS[d.error] || d.error);
    }
    clearDone(idx);
    showToast('<b>' + d.count + ' item(s)</b> sent for approval as batch <b>' + escText(d.batchNo || '') + '</b>' + (d.approvers ? ' to <b>' + escText(d.approvers) + '</b>' : '')
      + '.<br>They are added to the Item Master when the approver approves them on the launcher (Item Requests).', 'success');
  }
  // the Admin: straight into the Item Master (as his single Add does), names checked against a fresh read first
  async function addDirect(items, idx) {
    if (!confirm('Add ' + items.length + ' item(s) to the Item Master now?')) return;
    const all = await fetchAllRows('items', 'id,name', 'name', null, { live: true });
    const have = new Set((all || []).map(x => nameKey(x.name)));
    const clash = items.filter(p => have.has(nameKey(p.name)));
    if (clash.length) {
      B.srvErr = {}; clash.forEach(p => { B.srvErr[nameKey(p.name)] = ERRS.ALREADY_IN_MASTER; });
      render(); showToast(clash.length + ' name(s) are already in the Item Master (red). Nothing was added.', 'warn'); return;
    }
    const t0 = Date.now();
    const rows = items.map((p, i) => Object.assign({ item_code: (p.name.replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28) || 'ITEM') + '-' + String(t0 + i).slice(-4) }, p));
    const ok = [], failed = [];
    for (let s = 0; s < rows.length; s += 100) {
      const part = rows.slice(s, s + 100);
      const r = await SB.from('items').insert(part);
      if (!r.error) { ok.push(...part); continue; }
      // one bad row or a missing optional column: one at a time, the way the single Add saves
      for (const p of part) {
        const x = await saveItemRow_(p, null);
        if (x.error) failed.push({ name: p.name, why: x.error.message || String(x.error) });
        else { ok.push(p); if (typeof warnItemColumnsMissing_ === 'function') warnItemColumnsMissing_(x.dropped); }
      }
    }
    const okNames = new Set(ok.map(p => nameKey(p.name)));
    clearDone(idx.filter(i => okNames.has(nameKey(B.rows[i].name))));
    if (typeof loadItemMaster === 'function') await loadItemMaster();
    if (failed.length) { failed.forEach(f => { B.srvErr[nameKey(f.name)] = f.why; }); render(); }
    showToast(ok.length + ' item(s) added to the Item Master' + (failed.length ? '; ' + failed.length + ' not added (red)' : ''), failed.length ? 'warn' : 'success');
  }
  function clearDone(idx) {
    const drop = new Set(idx);
    B.rows = B.rows.filter((r, i) => !drop.has(i));
    if (B.rows.length < START_ROWS) addRows(START_ROWS - B.rows.length);
    save(); render();
  }
  window.SarvItemBulk = { COLS, rowErrors: () => rowErrors(), payloadOf, state: B };
})();
