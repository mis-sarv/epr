/* NOT LOADED any more (2026-12-12): Store Inter-Transfer is the page store-transfer.html + store-transfer-app.js (same logic, mobile iOS-look page; the ERP sidebar opens it in an iframe, the launcher tile HOME_STORE_TRANSFER opens it full screen). Kept only as a reference of the old popup. */
/* ══════════════════════════════════════════════════════════════════════════
   STORE INTER-TRANSFER   (2026-12-12; replaces the one-step "Store Transfer" of store-core.js)
   ──────────────────────────────────────────────────────────────────────────
   ERP sidebar › Store 1 / Store 2 › Store Inter-Transfer (right HOME_STORE_TRANSFER). Moves stock between the two stores in TWO steps, each
   an ordinary Store record, so stock, Item Tracker, Print History, Bill Check and the PDFs count it with no special case:

     SEND     the giving store makes an OUTWARD (Nature of Dispatch "Transfer", party = the other unit) numbered in its own Inter-Transfer
              series  SIHF-I/TG/OUT/{FY}/  (Store 1)  /  SIHF-II/TG/OUT/{FY}/  (Store 2).  That number is the Store Gate Pass No.: the
              gates (gate_1.html / gate_2.html › Transfer) find the pass by it and track the material with it.
     RECEIVE  the receiving store makes an INWARD NB (Nature of Inward "Transfer", supplier = the sending unit, Gate Pass No. = the TG/OUT
              no.) numbered  SIHF-I/TG/IN/{FY}/  /  SIHF-II/TG/IN/{FY}/ , from the list of Transfers the other store sent that are not received
              yet. The list shows where each one is at the gates (gate_transfer_list: on the way / arrived at the gate).

   The form's Entry Type box says "Transfer to STORE x" (send) or "Transfer from STORE x" (receive) in place of Outward / Inward / Inward NB.
   Numbers: Admin Panel › Number Series (series-cfg.js keys TGOUT1 / TGIN1 / TGOUT2 / TGIN2); numbered by the server's store_outward_save /
   store_inward_save from the prefix this file sends (no new SQL). PDFs: generateStorePdfs (Outward / Inward NB layout), no photos.
   Nature "Transfer" is taken out of the ordinary Outward / Inward forms (store-core.js: populateNatureOfDispatch, sarvNatureOpts_, index.html).
   Classic script loaded after store-core.js: it uses that file's top-level names (sarvStore, SB, SARV_STORES, nextNo, generateStorePdfs ...).
   ══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var KEY_OUT = 'TGO', KEY_IN = 'TGI';
  var ST = { tab: 'send', store: '', items: [], stock: {}, pend: [], sel: null, gate: {}, gateNote: '', track: [], busy: false };

  function other(s) { return s === 'STORE 1' ? 'STORE 2' : 'STORE 1'; }
  function party(s) { return 'SARV INDIA HOME FURNISHING ' + SARV_STORES[s].unit; }
  function loc(s) { return 'PANIPAT ' + SARV_STORES[s].unitNo; }
  function lab(s) { return sarvStoreLabel(s).toUpperCase(); }
  function $(id) { return document.getElementById(id); }
  function dmy(s) { var p = String(s || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(s || ''); }
  /* A Store Inter-Transfer is known by what it IS (Nature Transfer + the note the Send / Receive form writes: "Inter-Transfer ..."), NEVER by the text of its number: the Admin
     can change the series in Number Series (the live ones are SIHF-I/TF/OUT/2026-27/0004: a search for /TG/ found none and Store 2 saw nothing). */
  var NOTE_OUT = '%Inter-Transfer %', NOTE_IN = '%Inter-Transfer received%';
  function tgLike(no, side) { return true; }
  function sentence(s) { return String(s == null ? '' : s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&quot;/g, '"'); }
  function tok() { try { return localStorage.getItem(SARV_SSO_TOKEN_KEY) || ''; } catch (e) { return ''; } }

  /* ── the window ─────────────────────────────────────────────────────── */
  function ensureModal() {
    var m = $('sitModal'); if (m) return m;
    m = document.createElement('div'); m.id = 'sitModal';
    m.style.cssText = 'position:fixed;inset:0;z-index:5000;background:rgba(15,23,42,.55);display:none;align-items:flex-start;justify-content:center;padding:24px 12px;overflow:auto;';
    m.innerHTML = '<div style="background:#fff;border-radius:14px;width:100%;max-width:900px;padding:18px 20px;box-shadow:0 10px 30px rgba(15,23,42,.25);">'
      + '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:6px;">'
      + '<div><h3 style="margin:0;font-size:17px;">Store Inter-Transfer</h3><div id="sitSub" style="font-size:12px;color:#475569;font-weight:700;margin-top:2px;"></div></div>'
      + '<button type="button" id="sitClose" style="border:1px solid #cbd5e1;background:#fff;border-radius:6px;padding:3px 10px;cursor:pointer;">✕</button></div>'
      + '<div id="sitTabs" style="display:flex;gap:6px;margin:10px 0 12px;flex-wrap:wrap;"></div>'
      + '<div id="sitBody"></div>'
      + '<datalist id="sitItemDl"></datalist><datalist id="sitEmpDl"></datalist><datalist id="sitVehDl"></datalist></div>';
    document.body.appendChild(m);
    $('sitClose').addEventListener('click', closeModal);
    m.addEventListener('mousedown', function (e) { if (e.target === m && !ST.busy) closeModal(); });
    return m;
  }
  function closeModal() { var m = $('sitModal'); if (m) m.style.display = 'none'; }
  function tabsHtml() {
    var t = [['send', 'Send  ·  Transfer to ' + lab(other(ST.store))], ['recv', 'Receive  ·  Transfer from ' + lab(other(ST.store))], ['track', 'Track']];
    return t.map(function (x) {
      var on = ST.tab === x[0];
      return '<button type="button" data-sit-tab="' + x[0] + '" style="border:1px solid ' + (on ? '#4f46e5' : '#cbd5e1') + ';background:' + (on ? '#4f46e5' : '#fff') + ';color:' + (on ? '#fff' : '#334155') + ';border-radius:999px;padding:7px 14px;font-weight:800;font-size:12.5px;cursor:pointer;">' + escText(x[1]) + '</button>';
    }).join('');
  }
  function paintTabs() {
    var t = $('sitTabs'); t.innerHTML = tabsHtml();
    [].forEach.call(t.querySelectorAll('[data-sit-tab]'), function (b) { b.addEventListener('click', function () { if (ST.busy) return; ST.tab = b.getAttribute('data-sit-tab'); paint(); }); });
    $('sitSub').textContent = lab(ST.store) + ' · ' + SARV_STORES[ST.store].unit;
  }
  function paint() { paintTabs(); if (ST.tab === 'send') paintSend(); else if (ST.tab === 'recv') paintRecv(); else paintTrack(); }
  var BOX = 'width:100%;padding:7px;margin-top:3px;border:1px solid #cbd5e1;border-radius:6px;';
  var RO = 'background:#f1f5f9;font-weight:700;';
  function field(label, inner) { return '<label style="font-size:12px;font-weight:700;display:block;">' + label + inner + '</label>'; }

  /* ── stock + items ──────────────────────────────────────────────────── */
  async function loadItems() {
    if (ST.items.length) return;
    ST.items = (await fetchAllRows('items', '*', 'name')).filter(function (i) { return i.is_active !== false; });
    labelItems();
  }
  /* EMPLOYEES: Receiver / Sent by (and Received by) is a pick from the Employee Master only, shown as "NAME (EMP CODE)"; a typed name that is no employee
     is thrown back to the last pick, and the entry is not saved without one. Name, Emp Code, Designation and Department go on the record. */
  async function loadEmps() {
    if (!ST.emps || !ST.emps.length) {
      var list = (typeof sarvEmployeeCatalog !== 'undefined' && sarvEmployeeCatalog.length) ? sarvEmployeeCatalog : await fetchAllRows('employees', '*', 'emp_code');
      ST.emps = (list || []).filter(function (e) { return e && e.emp_code && e.person_name && e.is_active !== false; });
    }
    var dl = $('sitEmpDl');
    if (dl) dl.innerHTML = ST.emps.map(function (e) { return '<option value="' + escText(empLabel(e)) + '" label="' + escText([e.designation, e.department].filter(Boolean).join(' · ')) + '">'; }).join('');
  }
  function empLabel(e) { return String(e.person_name || '').trim() + ' (' + String(e.emp_code || '').trim() + ')'; }
  function empOf(v) {
    v = String(v || '').trim().toUpperCase(); if (!v) return null;
    var E = ST.emps || [];
    var hit = E.find(function (e) { return empLabel(e).toUpperCase() === v; }) || E.find(function (e) { return String(e.emp_code || '').trim().toUpperCase() === v; });
    if (hit) return hit;
    var byName = E.filter(function (e) { return String(e.person_name || '').trim().toUpperCase() === v; });
    return byName.length === 1 ? byName[0] : null;
  }
  function wireEmp(inp, info) {
    inp.dataset.pick = '';
    function paintInfo(e) { if (info) info.textContent = e ? [e.designation, e.department].filter(Boolean).join(' · ') : ''; }
    function commit(final) {
      var v = inp.value.trim(), e = empOf(v);
      if (e) { inp.value = empLabel(e); inp.dataset.pick = inp.value; inp.style.borderColor = '#cbd5e1'; paintInfo(e); return; }
      if (!final) return;
      if (v) { inp.style.borderColor = '#dc2626'; showToast('"' + escText(v) + '" is not in the Employee Master. Pick the employee from the list.', 'warn'); setTimeout(function () { inp.style.borderColor = '#cbd5e1'; }, 2500); }
      inp.value = inp.dataset.pick; paintInfo(empOf(inp.value));
    }
    inp.addEventListener('input', function () { commit(false); });
    inp.addEventListener('change', function () { commit(true); });
    inp.addEventListener('blur', function () { commit(true); });
    loadEmps().catch(function (e) { if (info) info.textContent = 'The Employee Master could not be read: ' + (e.message || e); });
  }
  // Balance of every item in this store (its Inward - Outward lines), read live
  async function readStock() {
    var s = ST.store; ST.stock = {};
    var r = await Promise.all([
      fetchAllRows('inward_lines', 'item_id,qty', 'id', function (q) { return q.eq('store', s); }, { live: true }),
      fetchAllRows('outward_lines', 'item_id,qty', 'id', function (q) { return q.eq('store', s); }, { live: true })]);
    r[0].forEach(function (l) { ST.stock[l.item_id] = (ST.stock[l.item_id] || 0) + pNum(l.qty); });
    r[1].forEach(function (l) { ST.stock[l.item_id] = (ST.stock[l.item_id] || 0) - pNum(l.qty); });
  }
  // what the Item Name list shows under each item: its category and description (the list is the search popup of ios-dropdown.js; it searches them too)
  /* VEHICLE / TRANSPORT SUGGESTIONS: the values already saved on earlier Store Inter-Transfers (any store, the newest first, each once) are offered in the box's list;
     a new vehicle can still be typed. */
  async function loadVehicles() {
    var q = await SB.from('outward_entries').select('transport,created_at').eq('nature_of_dispatch', 'Transfer').ilike('notes', NOTE_OUT).not('transport', 'is', null).order('created_at', { ascending: false }).limit(600);
    var seen = {}, list = [];
    (q.error ? [] : (q.data || [])).forEach(function (r) { var v = String(r.transport || '').trim().toUpperCase().replace(/ {2,}/g, ' '); if (v && !seen[v]) { seen[v] = 1; list.push(v); } });
    if (!seen['BY HAND']) list.push('BY HAND');
    var dl = $('sitVehDl'); if (dl) dl.innerHTML = list.map(function (v) { return '<option value="' + escText(v) + '">'; }).join('');
  }
  function itemSub(i) { return [i.category, i.description].map(function (x) { return String(x || '').trim(); }).filter(Boolean).join(' · ').slice(0, 160); }
  /* ITEM = ONE LINE PER ITEM CODE. Items that share a name (different Item Code / description) must each be offered and each be chosen: the list value is
     "NAME (ITEM CODE)" (an item with no code: the name; a clash is made unique with a short id), so the list never folds them into one. A typed value is
     matched by that label, by the Item Code alone, or by the name when only ONE item has it. */
  function labelItems() {
    var seen = {};
    ST.items.forEach(function (i) {
      var nm = String(i.name || '').trim(), cd = String(i.item_code || '').trim(), l = cd ? nm + ' (' + cd + ')' : nm;
      if (seen[l.toUpperCase()]) l = nm + ' (' + (cd || '#' + String(i.id).slice(0, 6)) + (cd ? ' #' + String(i.id).slice(0, 4) : '') + ')';
      seen[l.toUpperCase()] = 1; i._lbl = l;
    });
  }
  function itemsNamed(v) { var n = String(v || '').trim().toUpperCase(); return n ? ST.items.filter(function (i) { return String(i.name || '').trim().toUpperCase() === n; }) : []; }
  function itemOf(v) {
    var n = String(v || '').trim().toUpperCase(); if (!n) return null;
    var hit = ST.items.find(function (i) { return String(i._lbl || '').toUpperCase() === n; }) || ST.items.find(function (i) { return i.item_code && String(i.item_code).trim().toUpperCase() === n; });
    if (hit) return hit;
    var same = itemsNamed(v); return same.length === 1 ? same[0] : null;
  }

  /* ── SEND ───────────────────────────────────────────────────────────── */
  function paintSend() {
    var from = ST.store, to = other(from);
    $('sitBody').innerHTML =
      '<div style="font-size:12px;color:#475569;margin-bottom:10px;">Makes the <b>Outward</b> of ' + escText(lab(from)) + ' to ' + escText(lab(to)) + '. Its number below is the <b>Store Gate Pass No.</b> the gates use. The other store receives it afterwards in the Receive tab.</div>'
      + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin-bottom:12px;">'
      + field('Entry Type', '<input id="sitType" readonly style="' + BOX + RO + 'color:#6d28d9;" value="' + escText('TRANSFER TO ' + lab(to)) + '">')
      + field('Transfer No. (TG / OUT)', '<input id="sitNo" readonly style="' + BOX + RO + '" value="(Auto on Submit)">')
      + field('Invoice No. <span style="color:#dc2626;">*</span>', '<input id="sitInv" maxlength="40" autocomplete="off" style="' + BOX + 'text-transform:uppercase;" placeholder="Invoice number of this Transfer">')
      + field('Date', '<input id="sitDate" type="date" style="' + BOX + '">')
      + field('From', '<input readonly style="' + BOX + RO + '" value="' + escText(lab(from) + ' · ' + party(from)) + '">')
      + field('To', '<input readonly style="' + BOX + RO + '" value="' + escText(lab(to) + ' · ' + party(to)) + '">')
      + field('Receiver / Sent by <span style="color:#dc2626;">*</span>', '<input id="sitWho" list="sitEmpDl" autocomplete="off" style="' + BOX + '" placeholder="Search and pick an employee"><span id="sitWhoInfo" style="display:block;font-size:11px;color:#64748b;font-weight:600;min-height:14px;margin-top:2px;"></span>')
      + field('Vehicle / Transport <span style="color:#dc2626;">*</span>', '<input id="sitVeh" list="sitVehDl" maxlength="60" autocomplete="off" style="' + BOX + 'text-transform:uppercase;" placeholder="Vehicle no. / transport name (BY HAND if none)">') + '</div>'
      + '<table style="width:100%;border-collapse:collapse;font-size:12px;"><thead><tr style="background:#f8fafc;text-align:left;">'
      + '<th style="padding:6px;">Item</th><th style="padding:6px;width:120px;">Stock in ' + escText(lab(from)) + '</th><th style="padding:6px;width:100px;">Qty</th><th style="padding:6px;width:70px;">UOM</th><th style="padding:6px;width:100px;">Weight</th><th style="padding:6px;width:72px;">Wt unit</th><th style="width:30px;"></th></tr></thead><tbody id="sitRows"></tbody></table>'
      + '<button type="button" id="sitAdd" style="margin-top:8px;border:1px dashed #94a3b8;background:#fff;border-radius:6px;padding:6px 12px;cursor:pointer;font-weight:700;">+ Add item</button>'
      + '<label style="display:block;font-size:12px;font-weight:700;margin-top:12px;">Remarks<textarea id="sitRem" rows="2" style="' + BOX + '"></textarea></label>'
      + '<div id="sitErr" style="color:#b91c1c;font-size:12px;font-weight:700;min-height:16px;margin-top:6px;"></div>'
      + '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px;"><button type="button" id="sitCancel" class="btn btn-neutral">Cancel</button>'
      + '<button type="button" id="sitSave" class="btn btn-primary">Submit Transfer</button></div>';
    $('sitDate').value = today();
    wireEmp($('sitWho'), $('sitWhoInfo'));
    $('sitAdd').addEventListener('click', addRow);
    $('sitCancel').addEventListener('click', closeModal);
    $('sitSave').addEventListener('click', saveSend);
    addRow();
    refreshSend();   // items + this store's stock (read again every time the Send tab is opened)
    loadVehicles().catch(function () { });
    nextNo('TGOUT', from).then(function (n) { var e = $('sitNo'); if (e && ST.tab === 'send') e.value = n ? n + '  (next · final on Submit)' : '(Auto on Submit)'; }).catch(function () { });
  }
  /* The details of an Item Master item, shown in a sub-row under its row (Send and Receive): code, description, category, make, size, material, UOM */
  function detailsHtml(it, extra) {
    var f = [['Item Code', it.item_code], ['Description', it.description], ['Category', it.category], ['Make / Brand', it.make], ['Size', it.item_size], ['Material', it.material_type], ['UOM', it.uom]];
    return '<div style="display:flex;flex-wrap:wrap;gap:3px 16px;">' + f.filter(function (v) { return v[1] != null && String(v[1]).trim() !== ''; }).map(function (v) {
      return '<span><b style="color:#64748b;">' + v[0] + ':</b> ' + escText(v[1]) + '</span>'; }).join('') + '</div>' + (extra || '');
  }
  // item-wise weight: unit KGS / GMS / LBS as on the Outward / Inward forms; the PDF's Net Weight adds them up in Kg
  var WUNITS = ['KGS', 'GMS', 'LBS'];
  function toKg(w, u) { w = pNum(w); u = String(u || 'KGS').toUpperCase(); return u === 'GMS' ? w / 1000 : u === 'LBS' ? w * 0.45359237 : w; }
  function unitOpts(sel) { return WUNITS.map(function (u) { return '<option' + (u === (sel || 'KGS') ? ' selected' : '') + '>' + u + '</option>'; }).join(''); }
  var SUB_STYLE = 'padding:5px 8px 7px 14px;font-size:11.5px;color:#334155;background:#f8fafc;border-left:3px solid #6366f1;';
  /* Item Name is a pick from the Item Master only: a typed name that is not an item is thrown back to the last pick (like the gate's lists) */
  function addRow() {
    var tr = document.createElement('tr'), sub = document.createElement('tr');
    tr.className = 'sit-r'; sub.className = 'sit-sub'; sub.style.display = 'none';
    tr.innerHTML = '<td style="padding:4px;"><input class="sit-item" list="sitItemDl" autocomplete="off" style="width:100%;padding:6px;border:1px solid #cbd5e1;border-radius:6px;" placeholder="Search and pick an item from the Item Master"></td>'
      + '<td class="sit-stock" style="padding:4px;color:#475569;font-weight:700;">—</td>'
      + '<td style="padding:4px;"><input class="sit-qty" type="number" min="0" step="any" style="width:100%;padding:6px;border:1px solid #cbd5e1;border-radius:6px;"></td>'
      + '<td class="sit-uom" style="padding:4px;">—</td>'
      + '<td style="padding:4px;"><input class="sit-wt" type="number" min="0" step="any" placeholder="optional" style="width:100%;padding:6px;border:1px solid #cbd5e1;border-radius:6px;"></td>'
      + '<td style="padding:4px;"><select class="sit-wu" style="width:100%;padding:6px;border:1px solid #cbd5e1;border-radius:6px;">' + unitOpts('KGS') + '</select></td>'
      + '<td><button type="button" title="Remove" style="border:0;background:none;cursor:pointer;color:#b91c1c;">✕</button></td>';
    sub.innerHTML = '<td colspan="7" class="sit-det" style="' + SUB_STYLE + '"></td>';
    var inp = tr.querySelector('.sit-item'); inp.dataset.pick = '';
    function commit(final) {
      var v = inp.value.trim(), it = itemOf(v);
      if (it) { inp.value = it._lbl || it.name; inp.dataset.pick = inp.value; inp.style.borderColor = '#cbd5e1'; syncRow(tr); return; }
      if (!final) return;   // still typing: judged when the box is left / a value is chosen
      if (v) { inp.style.borderColor = '#dc2626'; showToast(itemsNamed(v).length > 1 ? '"' + escText(v) + '" is the name of ' + itemsNamed(v).length + ' items (different Item Codes): pick the one you mean from the list.' : '"' + escText(v) + '" is not in the Item Master. Pick the item from the list.', 'warn'); setTimeout(function () { inp.style.borderColor = '#cbd5e1'; }, 2500); }
      inp.value = inp.dataset.pick; syncRow(tr);
    }
    inp.addEventListener('input', function () { commit(false); });
    inp.addEventListener('change', function () { commit(true); });
    inp.addEventListener('blur', function () { commit(true); });
    tr.querySelector('.sit-qty').addEventListener('input', function () { syncRow(tr); });
    tr.querySelector('button').addEventListener('click', function () { sub.remove(); tr.remove(); });
    $('sitRows').appendChild(tr); $('sitRows').appendChild(sub);
    tr._sub = sub;
  }
  function syncRow(tr) {
    var it = itemOf(tr.querySelector('.sit-item').value), sub = tr._sub, det = sub && sub.querySelector('.sit-det');
    var have = it ? pNum(ST.stock[it.id]) : 0, q = pNum(tr.querySelector('.sit-qty').value);
    tr.querySelector('.sit-stock').textContent = it ? nNum_(have) : '—';
    tr.querySelector('.sit-uom').textContent = it ? (it.uom || '') : '—';
    if (!sub) return;
    if (!it) { sub.style.display = 'none'; return; }
    // the same item in two rows counts together against the stock
    var all = 0; [].forEach.call(document.querySelectorAll('#sitRows tr.sit-r'), function (r) { var x = itemOf(r.querySelector('.sit-item').value); if (x && x.id === it.id) all += pNum(r.querySelector('.sit-qty').value); });
    var after = have - all;
    sub.style.display = '';
    det.innerHTML = detailsHtml(it, '<div style="margin-top:3px;font-weight:700;">Stock in ' + escText(lab(ST.store)) + ': ' + escText(nNum_(have)) + ' ' + escText(it.uom || '')
      + (q > 0 ? ' &nbsp;→&nbsp; after this entry: <b>' + escText(nNum_(+after.toFixed(4))) + '</b>' : '') + '</div>');
  }
  async function refreshSend() {
    var err = $('sitErr');
    try { await loadItems(); $('sitItemDl').innerHTML = ST.items.map(function (i) { return '<option value="' + escText(i._lbl || i.name) + '" label="' + escText(itemSub(i)) + '">'; }).join(''); await readStock(); }
    catch (e) { if (err) err.textContent = 'Stock / items could not be read: ' + (e.message || e); }
    [].forEach.call(document.querySelectorAll('#sitRows tr.sit-r'), syncRow);
  }
  function setBusy(btn, on, label) { ST.busy = on; if (btn) { btn.disabled = on; btn.textContent = on ? 'Saving…' : label; } }

  async function saveSend() {
    var err = $('sitErr'); err.textContent = '';
    var from = ST.store, to = other(from);
    var date = $('sitDate').value || today(), whoV = $('sitWho').value, veh = $('sitVeh').value.trim().toUpperCase().replace(/ {2,}/g, ' '), rem = $('sitRem').value.trim();
    var want = new Map(), bad = '';
    [].forEach.call(document.querySelectorAll('#sitRows tr.sit-r'), function (tr) {
      var name = tr.querySelector('.sit-item').value.trim(), qty = pNum(tr.querySelector('.sit-qty').value);
      if (!name && !qty) return;
      var it = itemOf(name);
      if (!it) { bad = bad || ('"' + name + '" is not in the Item Master.'); return; }
      if (!(qty > 0)) { bad = bad || ('Enter the qty for ' + it.name + '.'); return; }
      var wt = pNum(tr.querySelector('.sit-wt').value), wu = tr.querySelector('.sit-wu').value || 'KGS';
      if (wt < 0) { bad = bad || ('The weight of ' + it.name + ' cannot be negative.'); return; }
      var cur = want.get(it.id) || { it: it, qty: 0, wt: 0, wu: wu };
      if (wt > 0 && cur.wt > 0 && cur.wu !== wu) { bad = bad || (it.name + ' is in two rows with different weight units: use one unit.'); return; }
      if (wt > 0 && !(cur.wt > 0)) cur.wu = wu;
      cur.qty += qty; cur.wt += wt; want.set(it.id, cur);
    });
    if (bad) return (err.textContent = bad);
    if (!want.size) return (err.textContent = 'Add at least one item.');
    var inv = ($('sitInv').value || '').trim().toUpperCase().replace(/\s+/g, ' ');
    if (!inv) { $('sitInv').style.borderColor = '#dc2626'; $('sitInv').focus(); return (err.textContent = 'Enter the Invoice No. (compulsory).'); }
    $('sitInv').style.borderColor = '#cbd5e1';
    if (!veh) { $('sitVeh').style.borderColor = '#dc2626'; $('sitVeh').focus(); return (err.textContent = 'Enter the Vehicle / Transport (compulsory).'); }
    $('sitVeh').style.borderColor = '#cbd5e1';
    var emp = empOf(whoV);
    if (!emp) { $('sitWho').style.borderColor = '#dc2626'; return (err.textContent = 'Choose the Receiver / Sent by from the Employee list (compulsory).'); }
    var who = emp.person_name;
    if (!SB_READY) return (err.textContent = 'Please configure the Supabase URL/key.');
    if (await sarvSaveLostCheck_(KEY_OUT)) return;
    var btn = $('sitSave'); setBusy(btn, true, 'Submit Transfer');
    try {
      // no stock condition (the ERP lets an Outward go whatever the balance, like Material Outward): the stock shown in the row is information only
      var items = Array.from(want.values());
      if (!(await sarvStoreReady_())) { err.textContent = sarvStoreLabel() + ' needs sql/STORE1_MIGRATION.sql to be run first. Nothing was saved.'; return; }
      {   // the same Invoice No. on another live Transfer of this store = a repeat
        var dq = await SB.from('outward_entries').select('document_no,notes').eq('store', from).eq('nature_of_dispatch', 'Transfer').ilike('notes', NOTE_OUT).eq('gate_pass_no', inv).limit(20);
        var dup = (!dq.error ? (dq.data || []) : []).filter(function (r) { return !isStoreRecordCancelled_(r.notes); });
        if (dup.length) { err.textContent = 'Invoice No. ' + inv + ' is already on ' + dup.map(function (r) { return r.document_no; }).join(', ') + '. Check it: one Invoice No. is for one Transfer.'; return; }
      }
      setBusy(btn, false, 'Submit Transfer');
      var sign = await sarvSubmitPinGate_('Submit Transfer ' + lab(from) + ' → ' + lab(to));
      if (!sign) return;
      setBusy(btn, true, 'Submit Transfer');
      var note = 'Inter-Transfer ' + lab(from) + ' → ' + lab(to) + (rem ? ' · ' + rem : '') + ' · by ' + (sign.name || '') + ' · receiver ' + empLabel(emp);
      var head = { entry_type: 'OUTWARD', outward_date: date, party_name: party(to), location: loc(to), receiver_name: emp.person_name, receiver_emp_code: emp.emp_code, receiver_designation: emp.designation || null, receiver_department: emp.department || null, transport: veh || null, notes: note,
        nature_of_dispatch: 'Transfer', gate_pass_no: inv, store: from };
      var lines = items.map(function (x) { var l = { item_id: x.it.id, qty: x.qty, uom: x.it.uom || null }; if (x.wt > 0) { l.weight = x.wt; l.weight_unit = x.wu; } return l; });
      var saved = await sarvAtomicSave_('store_outward_save', KEY_OUT, null, SARV_DOC_NO_CFG.TGOUT.prefix(from), head, lines);
      var no = saved.no, id = saved.row.id;
      sarvSaveKeyDrop_(KEY_OUT);
      // the PDF (Outward layout, no photos): a failure here never undoes the saved record
      var pdfs = null, d = { outwardNo: no, entryType: 'OUTWARD', date: date, natureOfDispatch: 'Transfer', partyName: party(to), location: loc(to), targetReturnDate: '', transport: veh,
        gatePass: inv, lotNo: '', interTransfer: true, receiverName: who, designation: emp.designation || '', department: emp.department || '', remarks: rem, trimsLot: null, issuer: null, store: from };
      var rows = items.map(function (x) { return { itemName: x.it.name, itemDesc: x.it.description || '', make: x.it.make || '', category: x.it.category || '', machineName: '', machineNo: '', qty: x.qty, qtyUom: x.it.uom || '', weight: x.wt > 0 ? x.wt : 0, wUnit: x.wt > 0 ? x.wu : '', itemId: x.it.id, issueLotNo: '', trimsSheetOrder: '' }; });
      try { sarvPendingStoreSign = sign; pdfs = await generateStorePdfs('OUTWARD', d, rows, id, null, { images: [] }); }
      catch (e) { console.warn('[SARV] Inter-Transfer PDF:', e); showToast('Transfer ' + no + ' is saved, but its PDF could not be built: ' + (e.message || e) + '. Use Print History › Make PDF.', 'warn'); }
      if (!pdfs || !pdfs.SINGLE || !pdfs.SINGLE.blob) showToast('Transfer ' + no + ' is saved, but its Store Bill PDF was not built. Open it in Print History and press Make PDF (the gate looks for this PDF).', 'warn');
      closeModal();
      showToast('Transfer sent: <b>' + escText(no) + '</b> (' + lab(from) + ' → ' + lab(to) + '). Give this number as the Store Gate Pass No. at the gate.');
      if (pdfs) {
        var b = (pdfs.SINGLE && pdfs.SINGLE.blob) || (pdfs.TWO_PAGE && pdfs.TWO_PAGE.blob);
        showSarvPdfPreview(b, (pdfs.SINGLE && pdfs.SINGLE.name) || storePdfFilename_('OUTWARD', d, 'SINGLE'), b ? '' : ((pdfs.SINGLE && pdfs.SINGLE.html) || (pdfs.TWO_PAGE && pdfs.TWO_PAGE.html) || ''),
          { docNo: no, party: d.partyName, receiver: d.receiverName, pdfUrl: (pdfs.SINGLE && pdfs.SINGLE.url) || (pdfs.TWO_PAGE && pdfs.TWO_PAGE.url) || '', invoiceBlob: null, invoiceName: '',
            text: 'TRANSFER ' + no + ' — ' + lab(from) + ' → ' + lab(to) });
      }
    } catch (e) {
      err.textContent = e && e.sarvSave ? sentence(e.message) : 'Not saved: ' + ((e && e.message) || e);
    } finally { setBusy($('sitSave'), false, 'Submit Transfer'); }
  }

  /* ── RECEIVE ────────────────────────────────────────────────────────── */
  async function loadPending() {
    var me = ST.store, from = other(me);
    var oq = await SB.from('outward_entries').select('id,document_no,outward_date,receiver_name,transport,notes,store,gate_pass_no,created_at')
      .eq('store', from).eq('nature_of_dispatch', 'Transfer').ilike('notes', NOTE_OUT).order('created_at', { ascending: false }).limit(300);
    if (oq.error) throw oq.error;
    var iq = await SB.from('inward_entries').select('document_no,gate_pass_no,notes').eq('store', me).eq('nature_of_inward', 'Transfer').ilike('notes', NOTE_IN).limit(2000);
    if (iq.error) throw iq.error;
    var got = {}; (iq.data || []).forEach(function (r) { if (!isStoreRecordCancelled_(r.notes)) got[String(r.gate_pass_no || '').trim().toUpperCase()] = r.document_no; });
    var outs = (oq.data || []).filter(function (r) { return !isStoreRecordCancelled_(r.notes); });
    var cnt = await countLines(outs.map(function (r) { return r.id; }));
    ST.pend = outs.filter(function (r) { return !got[String(r.document_no || '').trim().toUpperCase()]; }).map(function (r) { r.cnt = cnt[r.id] || { n: 0, q: 0 }; return r; });
  }
  // the item lines of many Outwards at once, 60 at a time (a URL has its limit)
  async function countLines(ids) {
    var cnt = {};
    for (var i = 0; i < ids.length; i += 60) {
      var lq = await SB.from('outward_lines').select('outward_id,qty').in('outward_id', ids.slice(i, i + 60));
      (lq.data || []).forEach(function (l) { var c = cnt[l.outward_id] || (cnt[l.outward_id] = { n: 0, q: 0 }); c.n++; c.q += pNum(l.qty); });
    }
    return cnt;
  }
  /* where each Transfer is at the gates (gate_transfer_list answers the Transfers SENT TO a store): the sending gate's Out while it is on the way, this gate's In once
     it arrived. forStore = the receiving store; the answer is a map TG/OUT no. -> row. */
  async function gateMapOf(forStore) {
    var map = {};
    var t = await SB.rpc('gate_transfer_list', { p_token: tok(), p_store: forStore, p_days: 30 });
    if (t.error) { ST.gateNote = (t.error.code === 'PGRST202' || t.error.code === '42883') ? 'Gate status needs sql/GATE_TRANSFER_IN_LIST_MIGRATION.sql.' : 'Gate status could not be read.'; return map; }
    if (!t.data || t.data.success === false) { ST.gateNote = 'Gate status could not be read.'; return map; }
    (t.data.rows || []).forEach(function (r) {
      var no = String((r.trf && ((r.trf.outward && r.trf.outward.no) || r.trf.ref)) || '').trim().toUpperCase();
      if (no) map[no] = r;
    });
    return map;
  }
  async function loadGate() {
    ST.gate = {}; ST.gateNote = '';
    try { ST.gate = await gateMapOf(ST.store); } catch (e) { ST.gateNote = 'Gate status could not be read.'; }
  }
  var STAMP = function (v) { var d = new Date(v); if (!v || isNaN(d.getTime())) return ''; var z = function (n) { return String(n).padStart(2, '0'); }; return z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); };
  /* THE PIPELINE of one Transfer, four steps in a row, each done / waiting / now (the step the Transfer is AT) / later:
       Store X Outward (TG/OUT) -> Gate X Out -> Gate Y In -> Store Y Inward (TG/IN).
     o = the Outward row (store = X), g = its gate row (gate_transfer_list) or null, rec = its TG/IN Inward row or null.
     "now" on the last step = the gate-in is recorded and the receiving store may Submit its Receipt: the only step the Receive form accepts. */
  function stepsOf(o, g, rec) {
    var from = o.store, to = other(from), t = (g && g.trf) || {}, out = t.out || null, arrived = g && !g.transit ? g : null, cx = isStoreRecordCancelled_(o.notes);
    var fg = t.fromGate || (from === 'STORE 1' ? 'G1' : 'G2'), tg = t.toGate || (to === 'STORE 1' ? 'G1' : 'G2');
    var gn = function (x) { return x === 'G1' ? 'Gate-1' : 'Gate-2'; }, some = function (l) { return l.filter(function (x) { return x; }); };
    var by = rec && /received by ([^·]+)/i.exec(rec.notes || '');
    return [
      { title: lab(from) + ' · Outward', no: o.document_no, at: o.created_at, state: cx ? 'bad' : 'done',
        lines: some([cx ? 'CANCELLED' : '', 'Sent by ' + (o.receiver_name || '-'), 'Invoice No. ' + (o.gate_pass_no || '-') + (o.cnt && o.cnt.n ? ' · ' + o.cnt.n + ' item' + (o.cnt.n === 1 ? '' : 's') : '')]) },
      { title: gn(fg) + ' · Gate Transfer No.', no: out ? out.no : '', at: out ? out.at : '', state: out ? 'done' : (cx || rec ? 'later' : 'wait'),
        lines: out ? some([out.guard ? 'Guard ' + out.guard : '', out.vehicle && out.vehicle !== 'N/A' ? 'Vehicle ' + out.vehicle : '', out.driver ? 'Driver / Person ' + out.driver : '']) : (cx ? [] : rec ? ['Not recorded at the gate'] : ['Waiting for ' + gn(fg) + ' to send it out']) },
      { title: gn(tg) + ' · Gate Receive No.', no: arrived ? arrived.no : '', at: arrived ? arrived.inTime : '', state: arrived ? 'done' : (out && !rec ? 'wait' : 'later'),
        lines: arrived ? some([arrived.guard ? 'Guard ' + arrived.guard : '', arrived.vehicle && arrived.vehicle !== 'N/A' ? 'Vehicle ' + arrived.vehicle : '']) : (rec ? ['Not recorded at the gate'] : out ? ['On the way: not taken in at ' + gn(tg) + ' yet'] : []) },
      { title: lab(to) + ' · Inward (TG / IN)', no: rec ? rec.document_no : '', at: rec ? (rec.created_at || rec.receiving_date) : '', state: rec ? 'done' : (arrived && !cx ? 'now' : 'later'),
        lines: rec ? some([by ? 'Received by ' + by[1].trim() : '']) : (arrived && !cx ? ['Gate-in is done: this store can receive it now'] : (cx ? [] : ['Receive opens after the gate-in'])) }
    ];
  }
  var PCOL = { done: '#15803d', wait: '#d97706', now: '#4f46e5', later: '#cbd5e1', bad: '#b91c1c' };
  // the steps one under the other, a vertical line joining the dots
  function pipeHtml(steps) {
    return '<div style="margin:8px 0 0 4px;">' + steps.map(function (s, i) {
      var c = PCOL[s.state], last = i === steps.length - 1, nx = steps[i + 1];
      var tag = s.state === 'now' ? ' <span style="background:#4f46e5;color:#fff;border-radius:999px;padding:1px 8px;font-size:10.5px;font-weight:800;">YOU ARE HERE</span>'
        : s.state === 'wait' ? ' <span style="background:#fef3c7;color:#92400e;border-radius:999px;padding:1px 8px;font-size:10.5px;font-weight:800;">WAITING</span>' : '';
      return '<div style="display:flex;gap:10px;"><div style="display:flex;flex-direction:column;align-items:center;width:14px;flex:0 0 14px;">'
        + '<span style="width:12px;height:12px;border-radius:50%;box-sizing:border-box;background:' + (s.state === 'done' || s.state === 'bad' ? c : '#fff') + ';border:2px solid ' + c + ';margin-top:3px;"></span>'
        + (last ? '' : '<span style="flex:1;width:2px;min-height:12px;background:' + (nx && nx.state !== 'later' && s.state === 'done' ? '#86efac' : '#e2e8f0') + ';"></span>') + '</div>'
        + '<div style="padding-bottom:9px;font-size:12px;min-width:0;"><b style="color:' + (s.state === 'later' ? '#94a3b8' : '#0f172a') + ';">' + escText(s.title) + '</b>' + (s.no ? ' <span style="font-weight:800;color:#334155;">' + escText(s.no) + '</span>' : '') + tag
        + '<div style="color:#64748b;font-size:11.5px;line-height:1.4;">' + (s.at ? '<span style="font-weight:700;color:#334155;">' + escText(STAMP(s.at)) + '</span>' : '') + s.lines.map(function (l) { return (s.at || l !== s.lines[0] ? '<br>' : '') + escText(l); }).join('') + '</div></div></div>';
    }).join('') + '</div>';
  }
  // one Transfer as a card: its numbers, its status and its pipeline; opts.receive = the Receive list (a button on the step the Transfer is at)
  function cardHtml(o, g, rec, opts) {
    var st = stepsOf(o, g, rec), cx = isStoreRecordCancelled_(o.notes), ready = st[3].state === 'now', done = st[3].state === 'done';
    var pill = cx ? ['Cancelled', '#fee2e2', '#b91c1c'] : done ? ['Received', '#dcfce7', '#166534'] : ready ? ['At the gate · ready to receive', '#e0e7ff', '#3730a3']
      : st[2].state === 'wait' ? ['On the way', '#fef3c7', '#92400e'] : st[1].state === 'wait' ? ['Waiting at the sending gate', '#fef3c7', '#92400e'] : ['In progress', '#f1f5f9', '#475569'];
    return '<div style="border:1px solid ' + (ready && opts && opts.receive ? '#4f46e5' : '#e2e8f0') + ';border-radius:12px;padding:10px 12px;margin-bottom:10px;background:#fff;">'
      + '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;"><b style="font-size:13px;">' + escText(o.document_no) + '</b>'
      + '<span style="font-size:11.5px;color:#475569;font-weight:700;">' + escText(lab(o.store) + ' → ' + lab(other(o.store))) + '</span>'
      + '<span style="font-size:11.5px;color:#475569;">Invoice ' + escText(o.gate_pass_no || '-') + '</span>'
      + '<span style="margin-left:auto;background:' + pill[1] + ';color:' + pill[2] + ';border-radius:999px;padding:2px 10px;font-size:11px;font-weight:800;">' + escText(pill[0]) + '</span></div>'
      + pipeHtml(st)
      + (opts && opts.receive ? '<div style="text-align:right;">' + (ready ? '<button type="button" data-sit-pick="' + escText(o.id) + '" style="border:1px solid #4f46e5;background:#4f46e5;color:#fff;border-radius:8px;padding:7px 16px;font-weight:800;cursor:pointer;">Receive ▸</button>'
        : '<span style="font-size:11.5px;color:#64748b;font-weight:700;">It can be received only when it is at the last step (after the gate-in is recorded).</span>') + '</div>' : '') + '</div>';
  }
  async function paintRecv() {
    var me = ST.store, from = other(me);
    $('sitBody').innerHTML = '<div style="padding:18px;color:#475569;font-weight:700;">Reading the Transfers sent by ' + escText(lab(from)) + '…</div>';
    try { await Promise.all([loadPending(), loadGate(), loadItems()]); }
    catch (e) { $('sitBody').innerHTML = '<div style="padding:12px;color:#b91c1c;font-weight:700;">The Transfers could not be read: ' + escText(e.message || e) + '</div>'; return; }
    if (ST.tab !== 'recv') return;
    ST.sel = null;
    var key = function (r) { return String(r.document_no || '').trim().toUpperCase(); };
    // a Transfer ready to receive first, then the ones on the way, then the ones still at the sending store
    var rank = function (r) { var s = stepsOf(r, ST.gate[key(r)], null); return s[3].state === 'now' ? 0 : s[2].state === 'wait' ? 1 : s[1].state === 'wait' ? 2 : 3; };
    var list = ST.pend.slice().sort(function (a, b) { return rank(a) - rank(b); });
    $('sitBody').innerHTML =
      '<div style="font-size:12px;color:#475569;margin-bottom:8px;">Every Transfer submitted by <b>' + escText(lab(from)) + '</b> to ' + escText(lab(me)) + ' shows here at once, with its pipeline. You can make the <b>Inward NB</b> (TG / IN) of ' + escText(lab(me)) + ' only when the Transfer has reached the last step (the gate-in is recorded).</div>'
      + (ST.gateNote ? '<div style="font-size:11.5px;color:#b45309;font-weight:700;margin-bottom:6px;">' + escText(ST.gateNote) + '</div>' : '')
      + (list.length ? list.map(function (r) { return cardHtml(r, ST.gate[key(r)], null, { receive: true }); }).join('')
        : '<div style="padding:18px;text-align:center;color:#475569;font-weight:700;">Nothing is waiting to be received.</div>')
      + '<div id="sitRecvForm"></div>';
    [].forEach.call($('sitBody').querySelectorAll('[data-sit-pick]'), function (b) { b.addEventListener('click', function () { pickTransfer(b.getAttribute('data-sit-pick')); }); });
  }
  async function pickTransfer(id) {
    var o = ST.pend.find(function (r) { return String(r.id) === String(id); }); if (!o) return;
    var g0 = ST.gate[String(o.document_no || '').trim().toUpperCase()];
    if (!g0 || g0.transit) return showToast(o.document_no + ' has not reached the last step: it can be received only after the gate-in is recorded.', 'warn');
    var box = $('sitRecvForm'); box.innerHTML = '<div style="padding:12px;font-weight:700;color:#475569;">Reading the items…</div>';
    var lq = await SB.from('outward_lines').select('item_id,qty,uom,weight,weight_unit,items(*)').eq('outward_id', o.id).order('id');
    if (lq.error || !(lq.data || []).length) { box.innerHTML = '<div style="padding:12px;color:#b91c1c;font-weight:700;">The items of ' + escText(o.document_no) + ' could not be read.</div>'; return; }
    // the same item on two lines is one line
    var map = new Map();
    lq.data.forEach(function (l) { var c = map.get(l.item_id); if (c) { c.qty += pNum(l.qty); c.weight += pNum(l.weight); } else map.set(l.item_id, { item_id: l.item_id, qty: pNum(l.qty), weight: pNum(l.weight), wu: l.weight_unit || 'KGS', uom: l.uom || (l.items && l.items.uom) || '', it: l.items || {} }); });
    ST.sel = { o: o, lines: Array.from(map.values()) };
    var me = ST.store, from = other(me), g = ST.gate[String(o.document_no || '').trim().toUpperCase()];
    box.innerHTML = '<div style="margin-top:14px;border-top:2px solid #e2e8f0;padding-top:12px;">'
      + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin-bottom:12px;">'
      + field('Entry Type', '<input readonly style="' + BOX + RO + 'color:#6d28d9;" value="' + escText('TRANSFER FROM ' + lab(from)) + '">')
      + field('Transfer No. (TG / IN)', '<input id="sitNoIn" readonly style="' + BOX + RO + '" value="(Auto on Submit)">')
      + field('Against (TG / OUT)', '<input readonly style="' + BOX + RO + '" value="' + escText(o.document_no) + '">')
      + field('Invoice No.', '<input readonly style="' + BOX + RO + '" value="' + escText(o.gate_pass_no || '-') + '">')
      + field('Receiving Date', '<input id="sitRDate" type="date" style="' + BOX + '">')
      + field('Received by <span style="color:#dc2626;">*</span>', '<input id="sitRWho" list="sitEmpDl" autocomplete="off" style="' + BOX + '" placeholder="Search and pick an employee"><span id="sitRWhoInfo" style="display:block;font-size:11px;color:#64748b;font-weight:600;min-height:14px;margin-top:2px;"></span>') + '</div>'
      + '<table style="width:100%;border-collapse:collapse;font-size:12px;"><thead><tr style="background:#f8fafc;text-align:left;"><th style="padding:6px;">Item</th><th style="padding:6px;width:110px;">Sent qty</th><th style="padding:6px;width:120px;">Received qty</th><th style="padding:6px;width:70px;">UOM</th><th style="padding:6px;width:100px;">Sent weight</th><th style="padding:6px;width:120px;">Received weight</th><th style="padding:6px;width:72px;">Wt unit</th></tr></thead><tbody id="sitRRows">'
      + ST.sel.lines.map(function (l, i) {
        return '<tr style="border-top:1px solid #e2e8f0;"><td style="padding:6px;font-weight:700;">' + escText(l.it.name || '') + '</td><td style="padding:6px;">' + escText(nNum_(l.qty)) + '</td>'
          + '<td style="padding:4px;"><input data-sit-rq="' + i + '" type="number" min="0" step="any" value="' + escText(String(l.qty)) + '" style="width:100%;padding:6px;border:1px solid #cbd5e1;border-radius:6px;"></td><td style="padding:6px;">' + escText(l.uom || '') + '</td>'
          + '<td style="padding:6px;">' + (l.weight > 0 ? escText(nNum_(l.weight) + ' ' + l.wu) : '—') + '</td>'
          + '<td style="padding:4px;"><input data-sit-rw="' + i + '" type="number" min="0" step="any" value="' + (l.weight > 0 ? escText(String(l.weight)) : '') + '" placeholder="optional" style="width:100%;padding:6px;border:1px solid #cbd5e1;border-radius:6px;"></td>'
          + '<td style="padding:4px;"><select data-sit-ru="' + i + '" style="width:100%;padding:6px;border:1px solid #cbd5e1;border-radius:6px;">' + unitOpts(l.wu) + '</select></td></tr>'
          + '<tr><td colspan="7" style="' + SUB_STYLE + '">' + detailsHtml(l.it || {}) + '</td></tr>';
      }).join('') + '</tbody></table>'
      + '<div style="font-size:12px;font-weight:800;margin-top:10px;">Pipeline of this Transfer</div>' + pipeHtml(stepsOf(o, g, null))
      + '<label style="display:block;font-size:12px;font-weight:700;margin-top:10px;">Remarks <span style="font-weight:600;color:#64748b;">(compulsory when a received qty is less than the sent qty)</span><textarea id="sitRRem" rows="2" style="' + BOX + '"></textarea></label>'
      + '<div id="sitRErr" style="color:#b91c1c;font-size:12px;font-weight:700;min-height:16px;margin-top:6px;"></div>'
      + '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px;"><button type="button" id="sitRCancel" class="btn btn-neutral">Back</button>'
      + '<button type="button" id="sitRSave" class="btn btn-primary">Submit Receipt</button></div></div>';
    $('sitRDate').value = today();
    wireEmp($('sitRWho'), $('sitRWhoInfo'));
    $('sitRCancel').addEventListener('click', function () { box.innerHTML = ''; ST.sel = null; });
    $('sitRSave').addEventListener('click', saveRecv);
    nextNo('TGIN', me).then(function (n) { var e = $('sitNoIn'); if (e) e.value = n ? n + '  (next · final on Submit)' : '(Auto on Submit)'; }).catch(function () { });
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  /* The pipeline printed on the Receive bill (d.transferPipeline, drawn vertically by drawStoreCopyNative_): Store X (Out no.) -> Gate X (gate out no.) -> Gate Y (gate in no.)
     -> Store Y (In no.), each with its time stamp and details. A gate step with no gate entry (received before / without the gate record) is shown as not recorded. */
  function pipelineOf(o, g, no, from, me, emp, sign) {
    var t = (g && g.trf) || {}, out = t.out || null, inn = g && !g.transit ? g : null;
    var fg = t.fromGate || (from === 'STORE 1' ? 'G1' : 'G2'), tg = t.toGate || (me === 'STORE 1' ? 'G1' : 'G2');
    var gn = function (x) { return x === 'G1' ? 'Gate-1' : 'Gate-2'; };
    var some = function (list) { return list.filter(function (x) { return x; }); };
    return [
      { title: lab(from) + ' · Outward No.', no: o.document_no, at: o.created_at || '', lines: some(['Sent by ' + (o.receiver_name || '-'), 'Invoice No. ' + (o.gate_pass_no || '-') + (o.cnt && o.cnt.n ? ' · ' + o.cnt.n + ' item' + (o.cnt.n === 1 ? '' : 's') : '')]) },
      out ? { title: gn(fg) + ' · Gate Transfer No.', no: out.no || '', at: out.at || '', lines: some([out.guard ? 'Guard ' + out.guard : '', out.vehicle && out.vehicle !== 'N/A' ? 'Vehicle ' + out.vehicle : '', out.driver ? 'Driver / Person ' + out.driver : '']) }
          : { title: gn(fg) + ' · Gate Out', no: '', at: '', ok: false, lines: ['Not recorded at the gate'] },
      inn ? { title: gn(tg) + ' · Gate Receive No.', no: inn.no || '', at: inn.inTime || '', lines: some([inn.guard ? 'Guard ' + inn.guard : '', inn.vehicle && inn.vehicle !== 'N/A' ? 'Vehicle ' + inn.vehicle : '']) }
          : { title: gn(tg) + ' · Gate In', no: '', at: '', ok: false, lines: ['Not recorded at the gate'] },
      { title: lab(me) + ' · Inward No.', no: no, at: new Date().toISOString(), lines: some(['Received by ' + empLabel(emp), 'Entry signed by ' + ((sign && sign.name) || '-')]) }
    ];
  }
  async function saveRecv() {
    var err = $('sitRErr'); err.textContent = '';
    if (!ST.sel) return;
    var me = ST.store, from = other(me), o = ST.sel.o, date = $('sitRDate').value || today(), whoV = $('sitRWho').value, rem = $('sitRRem').value.trim();
    var lines = [], anyShort = false, bad = '';
    ST.sel.lines.forEach(function (l, i) {
      var inp = document.querySelector('[data-sit-rq="' + i + '"]'), q = pNum(inp && inp.value);
      if (q > l.qty + 1e-9) bad = bad || ('Received qty of ' + (l.it.name || 'an item') + ' is more than the sent qty (' + nNum_(l.qty) + ').');
      if (q < 0) bad = bad || 'A received qty cannot be negative.';
      if (q < l.qty - 1e-9) anyShort = true;
      var rw = pNum((document.querySelector('[data-sit-rw="' + i + '"]') || {}).value), ru = (document.querySelector('[data-sit-ru="' + i + '"]') || {}).value || 'KGS';
      if (rw < 0) bad = bad || 'A received weight cannot be negative.';
      if (q > 0) lines.push({ l: l, qty: q, wt: rw, wu: ru });
    });
    if (bad) return (err.textContent = bad);
    if (!lines.length) return (err.textContent = 'Enter the received qty of at least one item.');
    var emp = empOf(whoV);
    if (!emp) { $('sitRWho').style.borderColor = '#dc2626'; return (err.textContent = 'Choose Received by from the Employee list (compulsory).'); }
    if (anyShort && rem.length < 5) return (err.textContent = 'A received qty is less than the sent qty: write the reason in Remarks.');
    var g = ST.gate[String(o.document_no || '').trim().toUpperCase()];
    // the Receipt is made only at the LAST step of the pipeline: the gate-in of this Transfer must be recorded
    if (!g || g.transit) return (err.textContent = 'This Transfer has not reached the last step: it can be received only after the gate-in is recorded (' + (g ? 'it is still on the way' : 'it is not at the gate yet') + ').');
    if (!SB_READY) return (err.textContent = 'Please configure the Supabase URL/key.');
    if (await sarvSaveLostCheck_(KEY_IN)) return;
    var btn = $('sitRSave'); setBusy(btn, true, 'Submit Receipt');
    try {
      // not received meanwhile (another screen / user)
      await loadPending();
      if (!ST.pend.some(function (r) { return String(r.id) === String(o.id); })) { err.textContent = o.document_no + ' was received just now. Go back and refresh the list.'; return; }
      setBusy(btn, false, 'Submit Receipt');
      var sign = await sarvSubmitPinGate_('Receive Transfer ' + o.document_no);
      if (!sign) return;
      setBusy(btn, true, 'Submit Receipt');
      var note = 'Inter-Transfer received ' + lab(from) + ' → ' + lab(me) + ' · against ' + o.document_no + (rem ? ' · ' + rem : '') + ' · by ' + (sign.name || '') + ' · received by ' + empLabel(emp);
      var head = { entry_type: 'INWARD NB', receiving_date: date, supplier_name: party(from), notes: note, nature_of_inward: 'Transfer', gate_pass_no: o.document_no, invoice_no: o.gate_pass_no || null, store: me };
      if (g && !g.transit && g.no) head.gate_entry_no = g.no;
      var ls = lines.map(function (x) { var l = { item_id: x.l.item_id, qty: x.qty, uom: x.l.uom || null, rate: 0, gst_pct: 0, line_total: 0 }; if (x.wt > 0) { l.weight = x.wt; l.weight_unit = x.wu; } return l; });
      var saved = await sarvAtomicSave_('store_inward_save', KEY_IN, null, SARV_DOC_NO_CFG.TGIN.prefix(me), head, ls);
      var no = saved.no, id = saved.row.id;
      sarvSaveKeyDrop_(KEY_IN);
      var pdfs = null, d = { inwardNo: no, entryType: 'INWARD NB', receivingDate: date, supplier: party(from), state: '', poNum: '', prNum: '', invoiceNum: o.gate_pass_no || '', invoiceDate: '', gatePass: o.document_no,
        lotNo: '', machineName: '', natureOfInward: 'Transfer', remarks: rem, baseTotal: 0, totalTax: 0, taxable: 0, finalAmt: 0, gstRate: 0, freightExp: 0, roundOff: 0, netWeight: +lines.reduce(function (a, x) { return a + toKg(x.wt, x.wu); }, 0).toFixed(3), grossWeight: 0,
        freightRate: 0, freightAmt: 0, costOnYarn: 0, unloader: null, supplierRef: true, yarnUlNo: '', gateEntryNo: head.gate_entry_no || '', challan: null, foc: null, interTransfer: true, transferPipeline: pipelineOf(o, g, no, from, me, emp, sign), receivedBy: emp.person_name, receivedDesignation: emp.designation || '', receivedDepartment: emp.department || '', store: me };
      var rows = lines.map(function (x) { var it = x.l.it || {}; return { name: it.name || '', desc: it.description || '', make: it.make || '', cat: it.category || '', qty: x.qty, uom: x.l.uom || it.uom || '', weight: x.wt > 0 ? x.wt : 0, wunit: x.wt > 0 ? x.wu : '',
        listPrice: 0, discountPct: 0, rate: 0, tax: 0, billBasis: 'QTY', poLineId: '', prLineId: '', poOrderedQty: 0, poReceivedQty: 0, poOrderedWeight: 0, poReceivedWeight: 0, poNo: '', poBillBasis: '', poUnitPrice: undefined,
        repairOutNo: '', repairOutQty: 0, repairReceivedQty: 0, repairOutWeight: 0, repairReceivedWeight: 0, itemId: x.l.item_id, prNo: '', fbRoundId: '', prRequiredQty: 0, prReceivedQty: 0, prRequiredWeight: 0, prReceivedWeight: 0,
        savedLine: '', savedRate: undefined, total: 0 }; });
      try { sarvPendingStoreSign = sign; pdfs = await generateStorePdfs('INWARD', d, rows, id, null, { images: [] }); }
      catch (e) { console.warn('[SARV] Inter-Transfer receipt PDF:', e); showToast('Receipt ' + no + ' is saved, but its PDF could not be built: ' + (e.message || e) + '. Use Print History › Make PDF.', 'warn'); }
      if (!pdfs || !pdfs.SINGLE || !pdfs.SINGLE.blob) showToast('Receipt ' + no + ' is saved, but its Store Bill PDF was not built. Open it in Print History and press Make PDF.', 'warn');
      closeModal();
      showToast('Transfer received: <b>' + escText(no) + '</b> against ' + escText(o.document_no) + '.');
      if (pdfs) {
        var b = (pdfs.SINGLE && pdfs.SINGLE.blob) || (pdfs.TWO_PAGE && pdfs.TWO_PAGE.blob);
        showSarvPdfPreview(b, (pdfs.SINGLE && pdfs.SINGLE.name) || storePdfFilename_('INWARD', d, 'SINGLE'), b ? '' : ((pdfs.SINGLE && pdfs.SINGLE.html) || (pdfs.TWO_PAGE && pdfs.TWO_PAGE.html) || ''),
          { docNo: no, party: d.supplier, receiver: '', pdfUrl: (pdfs.SINGLE && pdfs.SINGLE.url) || (pdfs.TWO_PAGE && pdfs.TWO_PAGE.url) || '', invoiceBlob: null, invoiceName: '',
            text: 'TRANSFER RECEIVED ' + no + ' — ' + lab(from) + ' → ' + lab(me) });
      }
    } catch (e) {
      err.textContent = e && e.sarvSave ? sentence(e.message) : 'Not saved: ' + ((e && e.message) || e);
    } finally { setBusy($('sitRSave'), false, 'Submit Receipt'); }
  }

  /* ── TRACK: EVERY Transfer submitted (sent by either store), each with its pipeline ──────────── */
  ST.trk = { dir: 'ALL', st: 'ALL', q: '', rows: [] };
  async function loadTrack() {
    var me = ST.store, oth = other(me); ST.gateNote = '';
    var oq = await SB.from('outward_entries').select('id,document_no,outward_date,receiver_name,notes,store,gate_pass_no,created_at')
      .eq('nature_of_dispatch', 'Transfer').ilike('notes', NOTE_OUT).order('created_at', { ascending: false }).limit(150);
    if (oq.error) throw oq.error;
    var iq = await SB.from('inward_entries').select('document_no,gate_pass_no,receiving_date,notes,created_at,store').eq('nature_of_inward', 'Transfer').ilike('notes', NOTE_IN).limit(2000);
    if (iq.error) throw iq.error;
    var got = {}; (iq.data || []).forEach(function (r) { if (!isStoreRecordCancelled_(r.notes)) got[String(r.gate_pass_no || '').trim().toUpperCase()] = r; });
    var outs = oq.data || [], cnt = await countLines(outs.map(function (r) { return r.id; }));
    var gm = {};
    try { var a = await gateMapOf(me), b = await gateMapOf(oth); gm = Object.assign({}, b, a); } catch (e) { ST.gateNote = 'Gate status could not be read.'; }
    ST.trk.rows = outs.map(function (r) { r.cnt = cnt[r.id] || { n: 0, q: 0 }; var k = String(r.document_no || '').trim().toUpperCase(); return { o: r, g: gm[k] || null, rec: got[k] || null }; });
  }
  function trackList() {
    var me = ST.store, T = ST.trk, q = T.q.trim().toLowerCase();
    var rows = T.rows.filter(function (x) {
      var cx = isStoreRecordCancelled_(x.o.notes), st = stepsOf(x.o, x.g, x.rec);
      if (T.dir === 'SENT' && x.o.store !== me) return false;
      if (T.dir === 'TO' && x.o.store === me) return false;
      if (T.st === 'CANCELLED' && !cx) return false;
      if (T.st === 'RECEIVED' && !(st[3].state === 'done' && !cx)) return false;
      if (T.st === 'OPEN' && (cx || st[3].state === 'done')) return false;
      if (q) { var hay = [x.o.document_no, x.o.gate_pass_no, x.o.receiver_name, x.rec && x.rec.document_no, x.g && x.g.no].join(' ').toLowerCase(); if (!q.split(/\s+/).every(function (w) { return hay.indexOf(w) >= 0; })) return false; }
      return true;
    });
    return rows.length ? rows.map(function (x) { return cardHtml(x.o, x.g, x.rec, {}); }).join('') : '<div style="padding:18px;text-align:center;color:#475569;font-weight:700;">No Transfer matches.</div>';
  }
  function chip(on, attr, label) { return '<button type="button" ' + attr + ' style="border:1px solid ' + (on ? '#4f46e5' : '#cbd5e1') + ';background:' + (on ? '#4f46e5' : '#fff') + ';color:' + (on ? '#fff' : '#334155') + ';border-radius:999px;padding:5px 12px;font-weight:800;font-size:12px;cursor:pointer;">' + escText(label) + '</button>'; }
  function paintTrackBar() {
    var T = ST.trk, me = ST.store;
    $('sitTrBar').innerHTML = '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px;">'
      + [['ALL', 'All Transfers'], ['SENT', 'Sent by ' + lab(me)], ['TO', 'Sent to ' + lab(me)]].map(function (c) { return chip(T.dir === c[0], 'data-sit-dir="' + c[0] + '"', c[1]); }).join('')
      + '<span style="width:10px;"></span>'
      + [['ALL', 'Any status'], ['OPEN', 'Not received yet'], ['RECEIVED', 'Received'], ['CANCELLED', 'Cancelled']].map(function (c) { return chip(T.st === c[0], 'data-sit-st="' + c[0] + '"', c[1]); }).join('')
      + '</div><input id="sitTrQ" value="' + escText(T.q) + '" placeholder="Search number, invoice, person" autocomplete="off" style="' + BOX + 'margin-bottom:8px;">';
    [].forEach.call($('sitTrBar').querySelectorAll('[data-sit-dir]'), function (b) { b.addEventListener('click', function () { T.dir = b.getAttribute('data-sit-dir'); paintTrackBar(); $('sitTrList').innerHTML = trackList(); }); });
    [].forEach.call($('sitTrBar').querySelectorAll('[data-sit-st]'), function (b) { b.addEventListener('click', function () { T.st = b.getAttribute('data-sit-st'); paintTrackBar(); $('sitTrList').innerHTML = trackList(); }); });
    $('sitTrQ').addEventListener('input', function () { T.q = $('sitTrQ').value; $('sitTrList').innerHTML = trackList(); });
  }
  async function paintTrack() {
    $('sitBody').innerHTML = '<div style="padding:18px;color:#475569;font-weight:700;">Reading every Transfer…</div>';
    try { await loadTrack(); }
    catch (e) { $('sitBody').innerHTML = '<div style="padding:12px;color:#b91c1c;font-weight:700;">Could not be read: ' + escText(e.message || e) + '</div>'; return; }
    if (ST.tab !== 'track') return;
    $('sitBody').innerHTML = '<div style="font-size:12px;color:#475569;margin-bottom:8px;">Every Transfer submitted by either store (the newest ' + ST.trk.rows.length + '), with its pipeline: Store → Gate Out → Gate In → Store Inward. The Store Gate Pass No. is the TG / OUT no.</div>'
      + (ST.gateNote ? '<div style="font-size:11.5px;color:#b45309;font-weight:700;margin-bottom:6px;">' + escText(ST.gateNote) + '</div>' : '')
      + '<div id="sitTrBar"></div><div id="sitTrList"></div>';
    paintTrackBar(); $('sitTrList').innerHTML = trackList();
  }

  /* ── open ───────────────────────────────────────────────────────────── */
  async function sarvOpenStoreInterTransfer() {
    if (!SB_READY) return showToast('Please configure the Supabase URL/key', 'warn');
    if (!(await sarvCheckStoreCol_())) return showToast('Store Inter-Transfer needs sql/STORE1_MIGRATION.sql to be run first.', 'warn');
    ST.store = sarvStore; ST.tab = 'send'; ST.sel = null; ST.busy = false;
    var m = ensureModal(); m.style.display = 'flex';
    paint();
  }
  window.sarvOpenStoreInterTransfer = sarvOpenStoreInterTransfer;
  window.SarvInterTransfer = { _state: ST, _tgLike: tgLike };
})();
