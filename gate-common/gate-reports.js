/* ════════════════════════════════════════════════════════════════════
   GATE REPORTS   (gate_1.html / gate_2.html, shared; 2026-12-01)
   ────────────────────────────────────────────────────────────────────
   Home › REPORTS (right after HYDRA / JCB INWARD) opens a category list (Inward, Outward, Sample & Other, Visitor, Dharam
   Kanta, Dispatch Packing, Hydra / JCB, Transfer ..., All). A category opens a popup:
     - From / To date (by the entry's In Time, the phone's local date);
     - the columns, as toggle buttons (default: Pass ID, Category, In Entry Type, Name/Party, Vehicle, In Time, Out Time, Guard);
     - PDF ORIENTATION (Landscape / Portrait: nothing is pre-selected, one must be chosen before a PDF or WhatsApp is made;
       CSV and Excel do not need it) and the BINDING MARGIN (default 1.25 inch: the TOP margin of a landscape page, the LEFT
       margin of a portrait page), with a '+' punching mark printed at the centre of that margin on every page;
     - PDF text size 8 to 16 (default 10);
     - Download CSV / Excel / PDF / Send WhatsApp.
   WHO MAY DOWNLOAD WHAT: the Admin any dates; everyone else today and yesterday only (the date boxes are limited and the
   range is clamped again when a file is made). The data is this phone's own register (the entries the gate app holds), so
   this is a screen rule, like the other gate rules.
   PDF: A4 in the chosen orientation, the columns fit the page width, at most 20 rows on a page (fewer when long texts wrap: a row grows
   with its text, a page never runs over), header row on every page, "Page n of N". jsPDF + autotable (cdnjs, loaded on
   first use). Excel: a real .xlsx through SheetJS (cdnjs, on first use), an HTML sheet .xls when it cannot be loaded.
   WhatsApp: the phone's share sheet with the PDF file where the phone allows it, otherwise the PDF is downloaded and
   WhatsApp opens with a summary line to attach it to.
   DISPATCH OUTWARD (its own button, its own columns): one row per Dispatch Packing entry with the figures of the Dispatch Packing
   Slip: Date Time, Outward No., Packing Slip No., Party Name, Items Names, Total Qty, Total Weight, Vehicle No., Tare / Gross / Net /
   Difference Wt, Out Status and the In Date Time of its Dharam Kanta slip (the Tare weighing). The slips behind it (party, items,
   packs, weight) are read from the ERP when the file is made (gate_dk_loaded, needs internet); what the entry itself kept
   (outward no., weights, difference, slip numbers) is used when they cannot be read.
   Uses the page's own globals: gateEntries, GATE_ID, GATE_USER, gateIsAdmin, isInward, inwEntryTypeOf, visApr,
   visAprStatus, showIosBanner. Nothing is written anywhere.
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* SERIES-WISE BUTTONS (2026-12-11): the Reports menu has one button per gate number series, IN, INNB, OUT, PKG, VIS, DK, and ALL
     (it replaced the one-button-per-category list). A button holds every entry whose Pass ID is of that series, whatever its
     category: IN = Inward + Sample & Other (Inward No.), INNB = Inward NB, OUT = Outward + Transfer Out, PKG = Dispatch Packing
     (the Dispatch Outward columns), VIS = Visitor, DK = Dharam Kanta. An entry with no series number (Hydra, Employee, Transfer In)
     is in ALL only. */
  var CATS = [
    ['IN', 'IN · Inward', 'fa-box-open', 'blue'],
    ['INNB', 'INNB · Inward NB', 'fa-box-open', 'rose'],
    ['OUT', 'OUT · Outward', 'fa-truck-fast', 'orange'],
    ['PKG', 'PKG · Dispatch Packing', 'fa-truck-ramp-box', 'teal'],
    ['PKGNB', 'PKG-NB · Dispatch Packing (Non-Bill)', 'fa-truck-ramp-box', 'amber'],
    ['TRN', 'TRN · Transfer Send', 'fa-truck-arrow-right', 'purple'],
    ['RCV', 'RCV · Transfer Receive', 'fa-truck-ramp-box', 'emerald'],
    ['TRF', 'TRF · Transfer (Send + Receive)', 'fa-right-left', 'purple'],   // 2026-12-16: TRN and RCV merged in one report, every step of a Transfer with its time (TRF block below); TRN and RCV stay as they were
    ['VIS', 'VIS · Visitor', 'fa-user-tie', 'emerald'],
    ['DK', 'DK · Dharam Kanta', 'fa-weight-scale', 'cyan'],
    ['WSG', 'WSG · Out From Waste Entry', 'fa-recycle', 'orange'],
    ['WSGNB', 'WSG-NB · Out From Waste Entry (NB)', 'fa-recycle', 'amber'],   // the Non-Bill (Entry Type NB) waste bills only; a tempo with both kinds is in both reports
    //  2026-12-14: the gate's Out From Waste Entry slips (own series; the Dispatch Outward columns, the waste bills as items)
  ];
  var TRF = 'TRF', ALL = 'ALL', DO = 'PKG', DO_NB = 'PKGNB', DO_WS = 'WSG', DO_WSNB = 'WSGNB';   // DO = the report that uses the Dispatch Outward columns + the PS sort; DO_NB = the same for the Non-Bill (NB) slips
  function isDo(c) { return c === DO || c === DO_NB || c === DO_WS || c === DO_WSNB; }
  function isWs(c) { return c === DO_WS || c === DO_WSNB; }   // the two Out From Waste Entry reports (WSG = BILL waste bills, WSG-NB = NB waste bills)
  // every column: key, heading, value of one entry. The first eight are the default
  var COLS = [
    { k: 'id', h: 'Pass ID', on: 1, v: function (e) { return isOutRep() && e.category === 'DISPATCH PACKING' ? (outNoOf(e) || e.id) : e.id; } },   // in the OUT report a Dispatch Packing entry shows its OUT-n here
    { k: 'category', h: 'Category', on: 1, v: function (e) { return e.category; } },
    { k: 'inType', h: 'In Entry Type', on: 1, v: function (e) { return typeof isInward === 'function' && isInward(e) ? inwEntryTypeOf(e) : ''; } },
    { k: 'name', h: 'Name/Party', on: 1, v: function (e) { return partyOf(e); } },
    { k: 'host', h: 'Details/Ref', v: function (e) { return e.host; } },
    { k: 'vehicle', h: 'Vehicle', on: 1, v: function (e) { return e.vehicle || 'N/A'; } },
    { k: 'purpose', h: 'Purpose', v: function (e) { return e.purpose; } },
    { k: 'inTime', h: 'In Time', on: 1, v: function (e) { return fmt(e.inTime); } },
    { k: 'outTime', h: 'Out Time', on: 1, v: function (e) { return exitOf(e).out; } },
    { k: 'status', h: 'Status', v: function (e) { return exitOf(e).status; } },
    { k: 'guard', h: 'Guard', on: 1, v: function (e) { return e.guard; } },
    { k: 'approval', h: 'Host Approval', v: function (e) { return e.needApproval ? (visAprStatus(e) || 'PENDING') : ''; } },
    { k: 'decidedBy', h: 'Approved / Decided By', v: function (e) { return (visApr(e) || {}).decidedBy || ''; } },
    { k: 'decidedAt', h: 'Decided At', v: function (e) { return (visApr(e) || {}).decidedAt ? fmt(visApr(e).decidedAt) : ''; } },
    { k: 'outRemarks', h: 'Out Remarks', v: function (e) { return e.outRemarks; } },
    { k: 'persons', h: 'No. of Persons', v: function (e) { return e.persons || ''; } }
  ];
  /* STORE BILL NO. (2026-12-16): the number of the Store's own bill behind a gate entry, a column of the IN, INNB, OUT, TRN and RCV reports
     (optional in the others). Outward / Transfer Out = the Store Gate Pass No. (the Store Outward number the guard picked, `passNo`);
     Transfer In = the Store Outward number of the sender (`transferRef`); Inward / Sample & Other = the Store Inward number the ERP booked
     against the gate entry, read from the server (`gate_inw_track`, the same answer the Inward Status pipeline shows) when a file is made
     (a Store Inward No. that is taken but not booked yet shows "(not booked)"); a Visitor / Hydra with a Store entry = `storeEntryNo`.
     Empty = no Store bill (yet). */
  var TRK = {};   // entry uid -> { at, store }: the Store side of Inward entries (a booked one never changes, an open one is read again after a minute)
  function isInwCat(e) { return e && (e.category === 'INWARD' || e.category === 'SAMPLE / OTHER'); }
  function trkStoreOf(e) {
    var t = e && e.uid ? ((typeof INW_TRK !== 'undefined' && INW_TRK && INW_TRK[e.uid]) || (TRK[e.uid] && TRK[e.uid].store ? { store: TRK[e.uid].store } : null)) : null;
    return t && t.store ? t.store : null;
  }
  function storeBillOf(e) {
    var c = e.category;
    if (c === 'OUTWARD' || c === 'TRANSFER OUT') return String(e.passNo || e.transferRef || ((/Store Pass: ([^ |]+)/.exec(e.host || '') || [])[1]) || '').trim().toUpperCase();
    if (c === 'TRANSFER IN') return String(e.transferRef || ((/Ref: ([^ |]+)/.exec(e.host || '') || [])[1]) || '').trim().toUpperCase();
    if (isInwCat(e)) {
      var s = trkStoreOf(e);
      if (s && s.booked && s.no) return String(s.no).trim();
      if (s && s.pending && s.pending.no) return String(s.pending.no).trim() + ' (not booked)';
      return String(e.storeEntryNo || '').trim();
    }
    return String(e.storeEntryNo || '').trim();
  }
  // read the Store side of the Inward entries of a list (300 at a time); returns how many could not be read
  async function prefetchStore(list) {
    var need = list.filter(function (e) {
      if (!isInwCat(e) || !e.uid || !e._syncedAt) return false;
      var k = TRK[e.uid]; if (k && k.store && k.store.booked) return false;
      return !(k && Date.now() - k.at < 60000);
    }).map(function (e) { return e.uid; });
    if (!need.length) return 0;
    var off = typeof gateRpc !== 'function' || navigator.onLine === false || (typeof GATE_OFFLINE !== 'undefined' && GATE_OFFLINE);
    if (off) return need.length;
    say('Reading the Store bill numbers of ' + need.length + ' inward entr' + (need.length === 1 ? 'y' : 'ies') + '...', 'info');
    var fail = 0;
    for (var i = 0; i < need.length; i += 300) {
      var chunk = need.slice(i, i + 300);
      try {
        var args = { p_uids: chunk };
        if (typeof gateArgs === 'function') args = gateArgs(args);
        var r = await gateRpc('gate_inw_track', args, { soft: true });
        if (r && r.ok && r.data) { var rows = r.data.rows || {}; chunk.forEach(function (u) { TRK[u] = { at: Date.now(), store: (rows[u] && rows[u].store) || null }; }); }
        else fail += chunk.length;
      } catch (x) { fail += chunk.length; }
    }
    return fail;
  }
  COLS.splice(4, 0, { k: 'storeBill', h: 'Store Bill No.', v: function (e) { return storeBillOf(e); }, onCats: ['IN', 'INNB', 'OUT', 'TRN', 'RCV'] });   // right after Name / Party
  /* ── VISITOR TYPE columns (2026-12-30) ───────────────────────────────────
     The VIS report shows what the New Visitor Pass asked for: the Visitor
     Type, the Firm Name, and the type's two flags FOC (free of cost) and
     Store entry required (the ones the Admin ticks in System Settings >
     Visitor Types). Every one of them is read from the ENTRY's own copy
     (visitorType / visitorTypeLabel / firm / foc / storeEntry, written by the
     visitor form), so a type the Admin renames, re-flags or removes later
     never changes a visitor already made; only an older entry that kept just
     the code falls back to the live list (VIS_TYPES / visTypeOf of the page).
     Empty = not a visitor entry, or a visitor from before the Visitor Type
     was asked for. They are ON by default in the VIS report only (onCats) and
     can be ticked on in any other report. */
  function visTypeTxt(e) {
    if (!e || !e.visitorType) return '';
    var lbl = e.visitorTypeLabel || '';
    if (!lbl) { try { if (typeof VIS_TYPES !== 'undefined' && VIS_TYPES) lbl = VIS_TYPES[e.visitorType] || ''; } catch (x) { } }
    return lbl || e.visitorType;
  }
  // 'foc' / 'storeEntry' of the entry; an older entry without its own copy is read from the type list (WORKING always needs a store entry).
  function visFlagTxt(e, key) {
    if (!e || !e.visitorType) return '';
    if (typeof e[key] === 'boolean') return e[key] ? 'YES' : 'NO';
    try {
      var t = (typeof visTypeOf === 'function') ? visTypeOf(e.visitorType) : null;
      if (t) return (key === 'foc' ? !!t.foc : (!!t.store || e.visitorType === 'WORKING')) ? 'YES' : 'NO';
    } catch (x) { }
    return key === 'storeEntry' && e.visitorType === 'WORKING' ? 'YES' : '';
  }
  COLS.splice(5, 0,
    { k: 'visType',  h: 'Visitor Type',         onCats: ['VIS'], v: function (e) { return visTypeTxt(e); } },
    { k: 'visFirm',  h: 'Firm Name',            onCats: ['VIS'], v: function (e) { return e.firm || ''; } },
    { k: 'visFoc',   h: 'FOC',                  onCats: ['VIS'], v: function (e) { return visFlagTxt(e, 'foc'); } },
    { k: 'visStore', h: 'Store Entry Required', onCats: ['VIS'], v: function (e) { return visFlagTxt(e, 'storeEntry'); } });
  /* ── Dispatch Outward ───────────────────────────────────────────────── */
  var DL = {};   // Dharam Kanta slip id -> { at, data }: the ERP slips on that tempo (gate_dk_loaded), kept 10 minutes
  function dkOf(e) { var m = /DK: ([^ |]+)/.exec(e.host || ''); return m ? m[1] : ''; }
  function dkEntryOf(id) { return entries().filter(function (x) { return x && x.category === 'DHARAM KANTA' && x.id === id && !x.deleted_at; })[0] || null; }
  function uniq(list) { var o = [], seen = {}; list.forEach(function (v) { v = String(v == null ? '' : v).trim(); if (v && !seen[v.toUpperCase()]) { seen[v.toUpperCase()] = 1; o.push(v); } }); return o; }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : null; }
  function kg(v) { var n = num(v); return n == null ? '' : n.toFixed(2); }
  /* NON-BILL SLIPS (2026-12-12): a packing slip of Packing Type Non-Bill has a number of the NB series ("NB-45"), a Billed one of the PS series
     ("PS-3334"). The PKG report lists only the PS numbers, the PKG-NB report only the NB numbers. A dispatch whose tempo carries BOTH kinds
     (Mixed) is in both reports and each shows its own slips (numbers, parties, items, packs, pcs, weight); an NB-only dispatch is only in
     PKG-NB. The kind is read from the slip number (the gate has no Packing Type column), so a different NB prefix set in
     Admin > Number Series (PKS_NB) must be added to gateIsNbSlip (gate_2.html).
     NEW dispatches (from 2026-12-12) are numbered by the gate form itself: NB-only = id PKG-NB-n (own series, no gap in PKG-), Mixed = id PKG-n
     + `nbNo` PKG-NB-n, so those are told apart by the number (pkgKind). Older dispatches keep their PKG-n id and are told apart by their slips. */
  function isNbNo(s) { return typeof gateIsNbSlip === 'function' ? gateIsNbSlip(s) : /^NB(?![A-Z])[\s._-]*\d/i.test(String(s == null ? '' : s).trim()); }   // = gateIsNbSlip of the page (one rule, keep both)
  function kindWant() { return S.cat === DO_NB ? 'NB' : S.cat === DO ? 'PS' : ''; }   // which slips the open report shows ('' = all)
  // 'PS' = only Billed / no slip read, 'NB' = only Non-Bill, 'MIX' = both kinds on the tempo
  function pkgKind(e) {
    if (e && e.directSale) return e.packingKind === 'NB' ? 'NB' : 'PS';   // DIRECT SALE gate out (2026-12-16): its own PKG- / PKG-NB- number by the slip's Bill Type, never Mixed
    if (seriesOf(e) === 'PKGNB') return 'NB';   // numbered PKG-NB-n when it was submitted: Non-Bill slips only
    if (e.nbNo) return 'MIX';                   // it also took a PKG-NB- number: Billed + Non-Bill slips on the tempo
    var d = (DL[dkOf(e)] || {}).data || null, nos = d && d.slips ? d.slips.map(function (s) { return s.slipNo; }) : (e.loadedSlips || []);
    var nb = nos.filter(isNbNo).length, ps = nos.length - nb + ((d && d.waste && d.waste.length) || 0) + (!d && Array.isArray(e.wasteBills) ? e.wasteBills.length : 0);
    return !nb ? 'PS' : ps ? 'MIX' : 'NB';
  }
  // the PKG-NB number of a dispatch: its own PKG-NB-n id, or the nbNo a Mixed one took; '' = none (a Billed one, or an older NB one still on its PKG- number)
  function nbNoOf(e) { return e.nbNo || (seriesOf(e) === 'PKGNB' ? e.id : ''); }
  /* WSG / WSG-NB (2026-12-14): like PKG / PKG-NB, the two reports are told apart by what is on the tempo: the Waste Sale bills' ENTRY TYPE (BILL / NB).
     'BILL' = only BILL bills (or none known, an older entry), 'NB' = only NB bills, 'MIX' = both on the tempo (it is in both reports and each shows its own bills). */
  function wasteBillsOf(e) { var d = (DL[dkOf(e)] || {}).data || null; return d && d.waste && d.waste.length ? d.waste : (Array.isArray(e.wasteBills) ? e.wasteBills : []); }
  function wasteKind(e) {
    var l = wasteBillsOf(e), nb = l.filter(function (b) { return String(b.entryType || 'BILL').toUpperCase() === 'NB'; }).length;
    return !nb ? 'BILL' : nb === l.length ? 'NB' : 'MIX';
  }
  function dispInfo(e) {
    if (e && e.directSale) {   // a Direct Sale gate out has no Dharam Kanta slip, no loaded slips: what the entry kept of the ERP slip
      var dl = Array.isArray(e.dsItems) ? e.dsItems : [];
      return { dk: '', wmixed: false, types: [], bills: 0, parties: ['DIRECT SALE'], items: uniq(dl.map(function (i) { return i.quality; })), qty: e.dsPacks != null ? String(e.dsPacks) : '', pcs: e.dsPcs != null ? e.dsPcs : '', weight: e.dsWeight != null ? e.dsWeight : null, erp: e.erpSlipNo ? [e.erpSlipNo] : [], other: [], mixed: false };
    }
    var id = dkOf(e), d = (DL[id] || {}).data || null, slips = (d && d.slips) || [], waste = (d && d.waste) || [], wb = Array.isArray(e.wasteBills) ? e.wasteBills : [];
    var want = kindWant(), ls0 = Array.isArray(e.loadedSlips) ? e.loadedSlips : [];
    var kind = want ? pkgKind(e) : 'PS', split = !!want && kind === 'MIX';
    function keep(no) { return (want === 'NB') === isNbNo(no); }
    var otherNos = [];
    if (split) {
      otherNos = uniq((ls0.length ? ls0 : slips.map(function (s) { return s.slipNo; })).filter(function (n) { return !keep(n); }));
      slips = slips.filter(function (s) { return keep(s.slipNo); });
      if (want === 'NB') { waste = []; wb = []; }
    }
    var wantW = S.cat === DO_WSNB ? 'NB' : S.cat === DO_WS ? 'BILL' : '', wsplit = false;
    if (wantW && wasteKind(e) === 'MIX') {   // a tempo with BILL and NB waste bills: this report keeps its own kind
      var mine = function (b) { return String(b.entryType || 'BILL').toUpperCase() === wantW; };
      waste = waste.filter(mine); wb = wb.filter(mine); wsplit = true;
    }
    var parties = uniq([split && d ? '' : e.erpParty].concat(slips.map(function (s) { return s.party; }), waste.map(function (w) { return w.party; }), wb.map(function (b) { return b.party; })));
    if (!parties.length) parties = uniq([partyClean(e.name, e.vehicle)]);
    var items = [];
    slips.forEach(function (s) { String(s.qualities || '').split(',').forEach(function (q) { items.push(q); }); });
    waste.forEach(function (w) { (w.items || []).forEach(function (i) { items.push(i.name); }); });
    if (!items.length) wb.forEach(function (b) { String(b.items || '').split(',').forEach(function (t) { items.push(t.replace(/\s+[\d.]+\s*\S*\s*$/, '')); }); });
    var packs = slips.reduce(function (a, s) { return a + (num(s.packs) || 0); }, 0), pcs = slips.reduce(function (a, s) { return a + (num(s.pcs) || 0); }, 0), wq = {};
    waste.forEach(function (w) { (w.items || []).forEach(function (i) { var u = String(i.uom || '').toUpperCase(); wq[u] = (wq[u] || 0) + (num(i.qty) || 0); }); });
    var qty = []; if (packs) qty.push(String(packs));
    if (!qty.length && !waste.length && wb.length) { var wk = wb.reduce(function (a, b) { return a + (num(b.kg) || 0); }, 0); if (wk) qty.push(+wk.toFixed(3) + ' KG'); }   // slips not readable: what the entry kept
    Object.keys(wq).forEach(function (u) { if (wq[u]) qty.push(+wq[u].toFixed(3) + (u ? ' ' + u : '')); });   // waste bills: their quantities per unit (KG / PCS / LTR)
    var tw = e.slipTotalWt != null && e.slipTotalWt !== '' ? e.slipTotalWt : (d && d.weight != null ? d.weight : null);   // what the approval used, else what the ERP says now
    if (split && d) {   // a mixed tempo: this report's own slips (+ waste in PKG) are all it weighs; the approval's figure covers both kinds
      tw = slips.reduce(function (a, s) { return a + (num(s.weight) || 0); }, 0) + waste.reduce(function (a, w) { return a + (num(w.kg) || 0); }, 0);
      tw = +tw.toFixed(2);
    }
    if (wsplit) { tw = +(waste.reduce(function (a, w) { return a + (num(w.kg) || 0); }, 0) + wb.reduce(function (a, b) { return a + (num(b.kg) || 0); }, 0)).toFixed(2); }   // the bills of this kind only
    var base = ls0.length ? (split ? ls0.filter(keep) : ls0) : [];
    if (!base.length) base = slips.map(function (s) { return s.slipNo; });
    var erp = uniq(base.concat(waste.map(function (w) { return w.slipNo; })));
    if (S.sortPs) { erp.sort(function (a, b) { return psCmp(psKey(a), psKey(b)); }); otherNos.sort(function (a, b) { return psCmp(psKey(a), psKey(b)); }); }   // the sort switch also puts the numbers inside the cell in ascending order
    return { dk: id, wmixed: wsplit, types: uniq(waste.map(function (w) { return w.entryType; }).concat(wb.map(function (b) { return b.entryType; }))), bills: waste.length || wb.length, parties: parties, items: uniq(items), qty: qty.join(' + '), pcs: pcs || '', weight: tw, erp: erp, other: otherNos, mixed: split };
  }
  /* ERP Packing Slip No. order: every number is read as series + figures ("PS-3288" = PS, 3288); a dispatch with several slips counts
     by its smallest; one without any slip (waste, none read) goes last; equal numbers keep the date-time order. */
  function psKey(s) { var m = /^(.*?)(\d+)\s*$/.exec(String(s || '').trim()); return m ? { p: m[1].toUpperCase(), n: parseInt(m[2], 10) } : { p: String(s || '').toUpperCase(), n: Infinity }; }
  function psCmp(a, b) { return a.p < b.p ? -1 : a.p > b.p ? 1 : a.n - b.n; }
  function firstPs(e) { var k = dispInfo(e).erp.map(psKey); k.sort(psCmp); return k[0] || null; }
  function sortByPs(list) {
    var tag = list.map(function (e, i) { return { e: e, i: i, k: firstPs(e) }; });
    tag.sort(function (a, b) {
      if (!a.k && !b.k) return a.i - b.i;
      if (!a.k) return 1; if (!b.k) return -1;
      return psCmp(a.k, b.k) || (a.i - b.i);
    });
    return tag.map(function (t) { return t.e; });
  }
  /* PASS ID SERIES ORDER (2026-12-11): the switch "Sort by Pass ID series" puts the report in the order of the gate number series,
     IN, IN-NB, OUT, PKG, VSN (Visitor) and DK, each series by its figure ascending (IN-0001, IN-0002 ... then IN-NB-0001 ...).
     The prefixes are read from the page's GATE_SERIES (so a format the Admin changed in Number Series, and the G1- of Gate-1,
     are followed); the old random visitor numbers (VIS-1234) come right after VSN; any other number (Hydra, Employee ...) goes
     after them by its text; equal numbers keep the date-time order. */
  var SERIES_ORDER = ['IN', 'INNB', 'OUT', 'PKG', 'PKGNB', 'VIS', 'DK', 'TRN', 'RCV', 'WSG'];   // TRN / RCV = the Transfer No. / Receive No. of Unit Transfer (2026-12-12)
  var SERIES_DEF = { IN: 'IN-', INNB: 'IN-NB-', OUT: 'OUT-', PKG: 'PKG-', PKGNB: 'PKG-NB-', VIS: 'VSN-', DK: 'DK-', TRN: 'TRN-', RCV: 'RCV-', WSG: 'WSG-' };
  function seriesList() {
    var live = null; try { live = typeof GATE_SERIES !== 'undefined' ? GATE_SERIES : null; } catch (x) { live = null; }
    var pfx = '', list = [];
    try { pfx = typeof GATE_PFX === 'string' ? GATE_PFX : ''; } catch (y) { pfx = ''; }
    SERIES_ORDER.forEach(function (k, i) { list.push({ p: String((live && live[k]) || (pfx + SERIES_DEF[k])).toUpperCase(), r: i }); });
    list.push({ p: (pfx + 'VIS-').toUpperCase(), r: SERIES_ORDER.indexOf('VIS') + 0.5 });   // visitor passes made before the VSN series
    return list;
  }
  function seriesKey(id, list) {
    var s = String(id || '').trim().toUpperCase();
    for (var i = 0; i < list.length; i++) {
      var p = list[i].p;
      if (s.indexOf(p) === 0 && /^\d+$/.test(s.slice(p.length))) return { r: list[i].r, n: parseInt(s.slice(p.length), 10), s: s };
    }
    return { r: 10, n: 0, s: s };
  }
  // the series an entry belongs to: its Pass ID prefix, else (an id with no series number) its category's own series; '' = none
  var SERIES_BY_CAT = { 'INWARD': 'IN', 'SAMPLE / OTHER': 'IN', 'OUTWARD': 'OUT', 'TRANSFER OUT': 'TRN', 'TRANSFER IN': 'RCV', 'DISPATCH PACKING': 'PKG', 'VISITOR': 'VIS', 'DHARAM KANTA': 'DK' };
  function seriesOf(e) {
    var k = seriesKey(e.id, seriesList());
    if (k.r === 10) return SERIES_BY_CAT[e.category] || '';
    var key = SERIES_ORDER[Math.floor(k.r)];
    return key;
  }
  /* OUT REPORT (2026-12-12): the Outward No. series (OUT-0001 ...) is shared by Out From Store, Transfer Out, Sample return and the
     DISPATCH PACKING entry (whose own Pass ID is PKG-n, its Outward No. is in outwardNo / host "Outward: OUT-n"). The OUT button
     lists ALL of them by their OUT number with the same columns, so a number that is missing between two others shows up
     (the popup names the missing numbers). Pass ID of a dispatch entry shows its OUT-n; its PKG-n is the optional column "Dispatch Packing Slip No.". */
  function outNoOf(e) {
    var v = String(e.outwardNo || '') || (e.category === 'DISPATCH PACKING' ? ((/Outward: ([^ |]+)/.exec(e.host || '') || [])[1] || '') : '') || String(e.id || '');
    var k = seriesKey(v, seriesList());
    return Math.floor(k.r) === 2 ? v.trim().toUpperCase() : '';
  }
  // the OUT numbers that are not in the list between its lowest and highest figure (this phone's register for the chosen dates)
  function outGaps(list) {
    var sl = seriesList(), pre = '', have = {}, mn = Infinity, mx = -1;
    list.forEach(function (e) { var v = outNoOf(e); if (!v) return; var k = seriesKey(v, sl); pre = v.replace(/[0-9]+$/, '') || pre; have[k.n] = 1; if (k.n < mn) mn = k.n; if (k.n > mx) mx = k.n; });
    if (mx < 0 || mx - mn > 3000) return [];
    var width = 0; list.forEach(function (e) { var m = /([0-9]+)$/.exec(outNoOf(e)); if (m && m[1].length > width) width = m[1].length; });
    var out = []; for (var n = mn; n <= mx; n++) if (!have[n]) out.push(pre + String(n).padStart(width, '0'));
    return out;
  }
  function inOut(e) { return !!outNoOf(e) || SERIES_BY_CAT[e.category] === 'OUT'; }
  function isOutRep() { return S.cat === 'OUT' || (S.cat === ALL && S.series === 'OUT'); }
  function sortBySeries(list, keyFn) {
    var sl = seriesList(), kf = keyFn || function (e) { return e.id; };
    var tag = list.map(function (e, i) { return { e: e, i: i, k: seriesKey(kf(e), sl) }; });
    tag.sort(function (a, b) {
      if (a.k.r !== b.k.r) return a.k.r - b.k.r;
      if (a.k.r === 10) return a.k.s < b.k.s ? -1 : a.k.s > b.k.s ? 1 : a.i - b.i;
      return (a.k.n - b.k.n) || (a.i - b.i);
    });
    return tag.map(function (t) { return t.e; });
  }
  /* ALL popup: pick ONE number series (IN, INNB, OUT, PKG, VIS, DK) or ALL (every series, one after another). Either way
     the file is in ascending order of the series and of the figure (sortBySeries). A picked series keeps only its own numbers. */
  var SERIES_CHIPS = [['ALL', 'ALL'], ['IN', 'IN'], ['INNB', 'INNB'], ['OUT', 'OUT'], ['PKG', 'PKG'], ['PKGNB', 'PKG-NB'], ['VIS', 'VIS'], ['DK', 'DK'], ['TRN', 'TRN'], ['RCV', 'RCV'], ['WSG', 'WSG']];
  function pickSeries(list) {
    if (S.cat !== ALL || S.series === 'ALL') return list;
    if (S.series === 'OUT') return list.filter(inOut);
    var idx = SERIES_ORDER.indexOf(S.series), sl = seriesList();
    return list.filter(function (e) { return Math.floor(seriesKey(e.id, sl).r) === idx; });
  }
  function outStatusOf(e) { var x = exitOf(e); return x.status === 'OUT' ? 'OUT · ' + x.out : x.status === 'CLOSED' ? x.out : x.status; }
  // the OUT report: the usual columns; Pass ID of a Dispatch Packing entry shows its OUT-n, its PKG-n is the optional last column
  var OUTCOLS = COLS.concat([{ k: 'pkgNo', h: 'Dispatch Packing Slip No.', v: function (e) { return e.category === 'DISPATCH PACKING' ? e.id : ''; } }]);
  var DCOLS = [
    { k: 'dt', h: 'Date Time', on: 1, v: function (e) { return fmt(e.inTime); } },
    { k: 'outwardNo', h: 'Outward No. (old slips)', on: 0, v: function (e) { return e.outwardNo || ((/Outward: ([^ |]+)/.exec(e.host || '') || [])[1] || ''); } },
    { k: 'pkg', h: 'Gate Dispatch No.', on: 1, v: function (e) { return e.id; } },
    { k: 'erpSlips', h: 'ERP Packing Slip No(s).', v: function (e) { return dispInfo(e).erp.join(', '); } },
    { k: 'party', h: 'Party Name', on: 1, v: function (e) { return dispInfo(e).parties.join(', '); } },
    { k: 'items', h: 'Items Names', on: 1, v: function (e) { return dispInfo(e).items.join(', '); } },
    { k: 'qty', h: 'Total Qty', on: 1, v: function (e) { return dispInfo(e).qty; } },
    { k: 'pcs', h: 'Total Pcs', v: function (e) { return dispInfo(e).pcs; } },
    { k: 'weight', h: 'Total Weight (Kg)', on: 1, v: function (e) { return kg(dispInfo(e).weight); } },
    { k: 'saleType', h: 'Sale Type', on: 1, v: function (e) { return e.directSale ? 'Direct Sale' : 'Against Order'; } },
    { k: 'dsDetails', h: 'Purchaser Details (Direct Sale)', v: function (e) { return e.directSale ? (e.dsRemarks || '') : ''; } },
    { k: 'vehicle', h: 'Vehicle No.', on: 1, v: function (e) { return e.vehicle || 'N/A'; } },
    { k: 'tare', h: 'Tare Wt (Kg)', on: 1, v: function (e) { return kg(e.tareWeight); } },
    { k: 'gross', h: 'Gross Wt (Kg)', on: 1, v: function (e) { return kg(e.grossWeight); } },
    { k: 'net', h: 'Net Wt (Kg)', on: 1, v: function (e) { return kg(e.netWeight != null ? e.netWeight : (num(e.grossWeight) != null && num(e.tareWeight) != null ? e.grossWeight - e.tareWeight : null)); } },
    { k: 'diff', h: 'Difference Wt (Kg)', on: 1, v: function (e) { var n = num(e.wtDiff); return n == null ? '' : (n > 0 ? '+' : '') + n.toFixed(2); } },
    { k: 'outStatus', h: 'Out Status', on: 1, v: function (e) { return outStatusOf(e); } },
    { k: 'dkIn', h: 'In Date Time (Dharam Kanta Tare Wt)', on: 1, v: function (e) { var d = dkEntryOf(dkOf(e)); return d ? fmt(d.inTime) : ''; } },
    { k: 'dkSlip', h: 'Dharam Kanta Slip No.', v: function (e) { return dkOf(e); } },
    { k: 'approval', h: 'Approval', v: function (e) { return e.needApproval ? (typeof visAprStatus === 'function' && visAprStatus(e)) || 'PENDING' : 'Not needed'; } },
    { k: 'guard', h: 'Guard', v: function (e) { return e.guard; } }
  ];
  /* PKG-NB report: the same columns, but "ERP Packing Slip No(s)." holds the Non-Bill (NB) numbers only (on by default), plus
     Packing Type (NB only / Mixed (PS + NB)) and, optionally, the PS numbers of a mixed tempo (they are in the PKG report) */
  var NBCOLS = (function () {
    var o = [];
    DCOLS.forEach(function (c) {
      if (c.k === 'erpSlips') o.push({ k: 'erpSlips', h: 'ERP NB Slip No(s).', on: 1, v: c.v });
      else if (c.k === 'pkg') o.push({ k: 'pkg', h: 'PKG-NB No.', on: 1, v: function (e) { return nbNoOf(e) || e.id; } }, { k: 'pkgMain', h: 'Dispatch Packing Slip No. (PKG-, Mixed)', v: function (e) { return e.nbNo ? e.id : ''; } });
      else o.push(c);
      if (c.k === 'pkg') o.push({ k: 'pkType', h: 'Packing Type', on: 1, v: function (e) { return dispInfo(e).mixed ? 'Mixed (PS + NB)' : 'NB only'; } });
      if (c.k === 'erpSlips') o.push({ k: 'psSlips', h: 'ERP PS Slip No(s). (Mixed, in PKG report)', v: function (e) { return dispInfo(e).other.join(', '); } });
    });
    return o;
  })();
  /* WSG report: the Dispatch Outward columns, the number columns named for a waste slip (Gate Waste Out No., Waste Sale Slip No(s).) */
  /* WSG report (2026-12-14), the Waste Sale twin of the PKG-NB report: one row per Out From Waste Entry slip (Pass ID WSG-n). The Dispatch Outward
     columns, with the number columns named for a waste slip, the Waste Sale slip number(s) and their ENTRY TYPE (BILL / NB, from the waste bills
     on the Dharam Kanta slip), the party / items / quantities (KG, PCS, LTR) of the waste bills, the weighment and the approval. Packing-only
     columns (Outward No. of old slips, Total Pcs) are left out. */
  function wsCols(nb) {
    var o = [];
    DCOLS.forEach(function (c) {
      if (c.k === 'outwardNo' || c.k === 'pcs') return;
      if (c.k === 'pkg') { o.push({ k: 'pkg', h: 'Gate Waste Out No. (WSG)', on: 1, v: c.v }); if (nb) o.push({ k: 'wmix', h: 'Waste Bills on the tempo', on: 1, v: function (e) { return dispInfo(e).wmixed ? 'Mixed (BILL + NB)' : 'NB only'; } }); }
      else if (c.k === 'erpSlips') {
        o.push({ k: 'erpSlips', h: nb ? 'Waste Sale NB Slip No(s).' : 'Waste Sale Slip No(s).', on: 1, v: c.v });
        o.push({ k: 'wtype', h: 'Waste Entry Type (BILL / NB)', on: nb ? 0 : 1, v: function (e) { return dispInfo(e).types.join(' + '); } });
        o.push({ k: 'wbills', h: 'No. of Waste Bills', v: function (e) { return dispInfo(e).bills || ''; } });
      } else o.push(c);
    });
    return o;
  }
  var WSCOLS = wsCols(false), WSNBCOLS = wsCols(true);
  /* ── TRF · the merged Transfer report (2026-12-16, sql/GATE_TRANSFER_REPORT_MIGRATION.sql) ─────────────────────────────────────────
     ONE row per Unit Transfer, whichever gate sent it and whichever received it, with every step and its time stamp:
       1 Store Outward  ->  2 Gate Out (TRN)  ->  3 Gate In (RCV)  ->  4 left the receiving gate  ->  5 Store Inward (NB)
     A gate's own register holds only its half of a Transfer, so the rows come from the server (gate_transfer_report joins the four
     places) and are kept here for a minute; a gate sees only the Transfers it SENT (its own Store Outward; what it received from the other store is not listed). Each row is shown to the rest of this file as a
     pseudo entry { category:'TRANSFER', id, inTime = its first step, _t = the server row }, so dates, Sort by, column order, CSV / Excel / PDF /
     WhatsApp and the Admin's defaults work as for every other report.
     FUTURE: a new step = one key in steps{} of the SQL + one entry in TRF_STEPS below (its columns are made from it); a new plain column = one
     entry in TRF_INFO. Nothing else changes. */
  var TF = { key: '', rows: [], at: 0, busy: null, busyKey: '', err: '', failKey: '', failAt: 0 };
  var TRF_STEPS = [
    // k = column key, step = key in steps{}, num / title = the heading, noH = the number column (null = none), at / by = field names
    { k: 'outward', step: 'outward', num: 1, title: 'Store Outward', noH: null, no: null, at: 'at', by: null, onAt: 1 },   // its number is the first column (Store Gate Pass No.)
    { k: 'gateOut', step: 'gateOut', num: 2, title: 'Gate Out (Send)', noH: 'Transfer No. (TRN)', no: 'no', at: 'at', by: 'guard', onNo: 1, onAt: 1 },
    { k: 'gateIn', step: 'gateIn', num: 3, title: 'Gate In (Receive)', noH: 'Receive No. (RCV)', no: 'no', at: 'at', by: 'guard', onNo: 1, onAt: 1 },
    { k: 'gateInLeft', step: 'gateIn', num: 4, title: 'Left the Receiving Gate', noH: null, no: null, at: 'outAt', by: 'outGuard', onAt: 1 },
    { k: 'storeIn', step: 'storeIn', num: 5, title: 'Store Inward', noH: 'Store Inward No. (Receive bill)', no: 'no', at: 'at', by: null, onNo: 1, onAt: 1 }
  ];
  var TRF_DUR = [   // time taken between two steps (hh mm), as columns of their own
    { k: 'd12', h: 'Time: Store Outward to Gate Out', a: 'outward', b: 'gateOut' },
    { k: 'd23', h: 'Time: Gate Out to Gate In (on the way)', a: 'gateOut', b: 'gateIn', on: 1 },
    { k: 'd35', h: 'Time: Gate In to Store Inward', a: 'gateIn', b: 'storeIn' },
    { k: 'dTot', h: 'Total Time (first step to last step)', a: '*', b: '*', on: 1 }
  ];
  function trfStep(e, name) { return (e && e._t && e._t.steps && e._t.steps[name]) || null; }
  function fmtS(iso) {   // date and time with seconds: a Transfer's steps can be seconds apart
    if (!iso) return '';
    var d = new Date(iso); if (isNaN(d.getTime())) return String(iso);
    return z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds());
  }
  function spanText(ms) {
    if (ms == null || isNaN(ms)) return '';
    var neg = ms < 0, t = Math.abs(Math.round(ms / 1000)), d = Math.floor(t / 86400), h = Math.floor(t % 86400 / 3600), m = Math.floor(t % 3600 / 60), sec = t % 60;
    var out = d ? d + ' d ' + h + ' h' : h ? h + ' h ' + m + ' m' : m ? m + ' m ' + sec + ' s' : sec + ' s';
    return (neg ? '-' : '') + out;
  }
  function trfTimes(e) {   // the time of each step that happened, in step order
    var out = [];
    TRF_STEPS.forEach(function (st) { var s = trfStep(e, st.step), v = s && s[st.at]; if (v && st.k !== 'gateInLeft') out.push(new Date(v).getTime()); });
    return out;
  }
  function trfGap(e, a, b) {
    var t;
    if (a === '*') { t = trfTimes(e); return t.length > 1 ? t[t.length - 1] - t[0] : null; }
    var A = trfStep(e, a), B = trfStep(e, b); if (!A || !B || !A.at || !B.at) return null;
    return new Date(B.at).getTime() - new Date(A.at).getTime();
  }
  var TRF_INFO = [   // plain columns: key, heading, on?, value
    { k: 'dir', h: 'Direction (this gate)', on: 1, v: function (e) { return trfMine(e._t) === 'S' ? 'SENT' : 'RECEIVED'; } },
    { k: 'fromTo', h: 'From → To', on: 1, v: function (e) { return trfUnit(e._t.fromGate) + ' → ' + trfUnit(e._t.toGate); } },
    { k: 'status', h: 'Transfer Status', on: 1, v: function (e) { return e._t.status || ''; } },
    { k: 'items', h: 'Items', v: function (e) { return e._t.items || ''; } },
    { k: 'sentQty', h: 'Qty Sent (Store Outward)', on: 1, v: function (e) { return e._t.sentQty == null ? (e._t.qty || '') : e._t.sentQty; } },
    { k: 'recvQty', h: 'Qty Received (Store Inward)', on: 1, v: function (e) { return e._t.recvQty == null ? '' : e._t.recvQty; } },
    { k: 'vehicle', h: 'Vehicle', v: function (e) { return e._t.vehicle || ''; } },
    { k: 'driver', h: 'Driver / Person', v: function (e) { return e._t.driver || ''; } },
    { k: 'invoice', h: 'Invoice No.', v: function (e) { return e._t.invoice || ''; } },
    { k: 'transport', h: 'Transport', v: function (e) { return e._t.transport || ''; } },
    { k: 'receiver', h: 'Receiver (Store Outward)', v: function (e) { return e._t.receiver || ''; } },
    { k: 'remarks', h: 'Remarks', v: function (e) { return e._t.remarks || ''; } },
    { k: 'fromStore', h: 'From Store', v: function (e) { return e._t.fromStore || ''; } },
    { k: 'toStore', h: 'To Store', v: function (e) { return e._t.toStore || ''; } }
  ];
  function trfUnit(g) { return g === 'G1' ? 'Unit-1 (Gate-1)' : g === 'G2' ? 'Unit-2 (Gate-2)' : (g || '?'); }
  function trfMine(t) { var me = ''; try { me = GATE_ID; } catch (x) { } return t.fromGate === me ? 'S' : 'R'; }
  var TRFCOLS = (function () {
    var cols = [{ k: 'ref', h: 'Store Gate Pass No. (Transfer)', on: 1, v: function (e) { return e._t.ref || (trfStep(e, 'outward') || {}).no || (trfStep(e, 'gateOut') || {}).no || ''; } }];
    TRF_INFO.slice(0, 6).forEach(function (c) { cols.push(c); });   // direction, from-to, status, items, qty sent, qty received
    TRF_STEPS.forEach(function (st) {
      if (st.noH) cols.push({ k: st.k + 'No', h: st.noH, on: st.onNo ? 1 : 0, v: function (e) { var s = trfStep(e, st.step); return s ? (s[st.no] || '') : ''; } });
      cols.push({ k: st.k + 'At', h: st.num + ' · ' + st.title + ' · Date & Time', on: st.onAt ? 1 : 0, v: function (e) { var s = trfStep(e, st.step); return s ? fmtS(s[st.at]) : ''; } });
      if (st.by) cols.push({ k: st.k + 'By', h: st.num + ' · ' + st.title + ' · ' + (st.k === 'gateInLeft' ? 'Guard' : 'Guard'), on: st.onBy ? 1 : 0, v: function (e) { var s = trfStep(e, st.step); return s ? (s[st.by] || '') : ''; } });
    });
    TRF_DUR.forEach(function (d) { cols.push({ k: d.k, h: d.h, on: d.on ? 1 : 0, v: function (e) { return spanText(trfGap(e, d.a, d.b)); } }); });
    TRF_INFO.slice(6).forEach(function (c) { cols.push(c); });
    return cols;
  })();
  function trfRows(from, to) {
    if (TF.key !== from + '|' + to) return [];
    var me = ''; try { me = GATE_ID; } catch (x) { }
    // only what THIS gate SENT (2026-12-17, the user's rule): a Transfer another store sent to this one is that store's Outward, not this gate's
    return TF.rows.filter(function (r) { return !me || r.fromGate === me; }).map(function (r) {
      return { category: 'TRANSFER', id: r.ref || r.key, inTime: r.startAt, _t: r };
    }).filter(function (e) { var d = dayOf(e); return d && d >= from && d <= to; }).sort(function (a, b) { return new Date(a.inTime || 0) - new Date(b.inTime || 0); });
  }
  function trfErrText() {
    return TF.err === 'NO_MIGRATION' ? 'The TRF report needs sql/GATE_TRANSFER_REPORT_MIGRATION.sql on the server (Admin).'
      : TF.err === 'RANGE_TOO_LONG' ? 'Choose at most 92 days for the Transfer report.'
      : 'Could not read the Transfers (' + (TF.err || 'no answer') + '). Check the internet and try again.';
  }
  function trfLoad(from, to, force) {
    var key = from + '|' + to;
    if (!force && TF.key === key && Date.now() - TF.at < 45000) return Promise.resolve(true);
    if (TF.busy && TF.busyKey === key) return TF.busy;
    var off = typeof gateRpc !== 'function' || navigator.onLine === false || (typeof GATE_OFFLINE !== 'undefined' && GATE_OFFLINE);
    if (off) { TF.err = 'offline'; return Promise.resolve(false); }
    TF.busyKey = key;
    TF.busy = gateRpc('gate_transfer_report', { p_from: from, p_to: to }, { soft: true }).then(function (r) {
      TF.busy = null;
      if (r && r.ok && r.data && r.data.success !== false) { TF.key = key; TF.at = Date.now(); TF.rows = r.data.rows || []; TF.err = ''; return true; }
      TF.err = (r && (r.error || (r.data && r.data.error))) || 'FAILED'; TF.failKey = key; TF.failAt = Date.now(); return false;
    }).catch(function (x) { TF.busy = null; TF.err = (x && x.message) || 'FAILED'; TF.failKey = key; TF.failAt = Date.now(); return false; });
    return TF.busy;
  }
  // the popup asks for the rows of its dates (quietly, once; a failure is said in the warning line and not asked again for 30 s)
  function trfEnsure() {
    var f = S.from, t = S.to, key = f + '|' + t;
    if (TF.key === key && Date.now() - TF.at < 45000) return;
    if (TF.busy && TF.busyKey === key) return;
    if (TF.failKey === key && Date.now() - TF.failAt < 30000) return;
    trfLoad(f, t).then(function (ok) {
      if (S.cat !== TRF || S.from !== f || S.to !== t) return;
      if (ok) { if (!S.busy) refresh(); }
      else { var w = $('grWarn'); if (w) { w.textContent = trfErrText(); w.classList.remove('hidden'); } }
    });
  }
  // the columns of the open category
  function colsOf() { return S.cat === TRF ? TRFCOLS : S.cat === DO_WSNB ? WSNBCOLS : S.cat === DO_WS ? WSCOLS : S.cat === DO ? DCOLS : S.cat === DO_NB ? NBCOLS : S.cat === 'OUT' ? OUTCOLS : COLS; }
  // read the ERP slips behind the entries once (4 at a time); returns how many Dharam Kanta slips could not be read
  var TRIED = {};   // quiet background reads: a slip that could not be read is not asked again for a minute
  async function prefetchDispatch(list, quiet) {
    var ids = uniq(list.map(dkOf)).filter(function (id) { return !(DL[id] && Date.now() - DL[id].at < 600000) && !(quiet && TRIED[id] && Date.now() - TRIED[id] < 60000); });
    if (!ids.length) return 0;
    var off = typeof gateRpc !== 'function' || navigator.onLine === false || (typeof GATE_OFFLINE !== 'undefined' && GATE_OFFLINE);
    if (off) return ids.length;
    if (quiet) ids.forEach(function (id) { TRIED[id] = Date.now(); });
    else say('Reading the ERP packing slips of ' + ids.length + ' dispatch' + (ids.length === 1 ? '' : 'es') + '...', 'info');
    var i = 0, fail = 0;
    async function worker() {
      while (i < ids.length) {
        var id = ids[i++];
        try { var r = await gateRpc('gate_dk_loaded', { p_slip: id }); if (r && r.ok && r.data) DL[id] = { at: Date.now(), data: r.data }; else fail++; } catch (x) { fail++; }
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()]);
    return fail;
  }
  var LIBS = {
    pdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
    table: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js',
    xlsx: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
  };
  var MAX_ROWS = 20, FS_MIN = 8, FS_MAX = 16, FS_DEF = 10, BIND_DEF = 1.25, BIND_MIN = 0.5, BIND_MAX = 2.5, MM_IN = 25.4;

  var S = { cat: ALL, from: '', to: '', cols: {}, order: [], fs: FS_DEF, orient: '', bind: BIND_DEF, sortPs: false, sortKey: '', sortDir: 'asc', sortTouched: false, orientTouched: false, series: 'ALL', touched: false, bindTouched: false, busy: false };

  /* SORT BY COLUMN (2026-12-12): the popup's "Sort by" box lists every column of the report (shown or not) and a direction button.
     Empty = the usual order (Pass ID series, each by its figure ascending). A date / time column goes by the date, a figure column
     by the number, a text column A-Z (numbers inside the text by their value, so DK-2 comes before DK-10), the Pass ID / Gate
     Dispatch No. columns by the number series, the ERP Packing Slip No(s). column of PKG by the smallest PS number. An empty
     cell (and N/A) always goes last, whichever way it is sorted; equal values keep the date-time order. The sort is applied to
     the entries before the file is made, so CSV, Excel, PDF and WhatsApp all follow it. */
  function sortVal(s) {
    s = String(s == null ? '' : s).trim();
    if (!s || s === 'N/A') return null;
    var m = /^(\d{2})\/(\d{2})\/(\d{4})(?:[ ,]+(\d{1,2}):(\d{2}))?/.exec(s);
    if (m) return { t: 0, n: new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)).getTime() };
    var x = s.replace(/,/g, '');
    if (/^[+-]?\d+(\.\d+)?$/.test(x)) return { t: 0, n: parseFloat(x) };
    return { t: 1, s: s.toUpperCase() };
  }
  function cmpKey(a, b) {
    if (a.t !== b.t) return a.t - b.t;
    if (a.t === 0) return a.n - b.n;
    if (a.t === 2) return psCmp(a.p, b.p);
    return a.s.localeCompare(b.s, undefined, { numeric: true });
  }
  // the list in the order of the chosen column; null when no (valid) column is chosen
  function sortByColumn(list) {
    if (!S.sortKey) return null;
    var c = colsOf().filter(function (x) { return x.k === S.sortKey; })[0];
    if (!c) return null;
    var desc = S.sortDir === 'desc', out;
    if (c.k === 'id' || c.k === 'pkg') { out = sortBySeries(list, function (e) { return cell(c, e); }); return desc ? out.reverse() : out; }
    var tag = list.map(function (e, i) {
      var k;
      if (isDo(S.cat) && c.k === 'erpSlips') { var p = firstPs(e); k = p ? { t: 2, p: p } : null; } else k = sortVal(cell(c, e));
      return { e: e, i: i, k: k };
    });
    tag.sort(function (a, b) {
      if (!a.k && !b.k) return a.i - b.i;
      if (!a.k) return 1; if (!b.k) return -1;
      var r = cmpKey(a.k, b.k); if (desc) r = -r;
      return r || (a.i - b.i);
    });
    return tag.map(function (t) { return t.e; });
  }

  /* ADMIN DEFAULTS PER REPORT (2026-12-11, sql/GATE_REPORT_DEFAULTS_MIGRATION.sql): the Admin fixes, for each report (category), which
     columns are on when its popup opens and the PDF text size it starts with (button "Save as default for this report" in the popup,
     own ERP PIN; any time, again and again; "Built-in default" removes it). Every gate login reads it (gate_report_cfg_get, kept on the
     phone in localStorage sarv_gate_rcfg_v1 for offline). A column key that no longer exists is ignored; none left = the built-in
     default. The person's own taps in the popup still win for that download (S.touched). */
  var CFG = { byCat: {}, at: 0, server: false, nomig: false, busy: null, lastTry: 0 };
  try { var cc = JSON.parse(localStorage.getItem('sarv_gate_rcfg_v1') || 'null'); if (cc && cc.byCat) CFG.byCat = cc.byCat; } catch (x) { }
  function cfgOf(cat) { return CFG.byCat[cat || S.cat] || null; }
  function defaultCols() {
    var o = {}, cfg = cfgOf(), valid = colsOf(), set = {}, any = false;
    if (cfg && cfg.cols && cfg.cols.length) {
      cfg.cols.forEach(function (k) { set[k] = 1; });
      valid.forEach(function (c) { o[c.k] = !!set[c.k]; if (o[c.k]) any = true; });
      if (any) return o;
      o = {};
    }
    valid.forEach(function (c) { o[c.k] = !!c.on || !!(c.onCats && c.onCats.indexOf(S.cat) >= 0); });
    return o;
  }
  function defaultFs() { var cfg = cfgOf(), f = cfg ? Math.round(+cfg.fs) : 0; return f >= FS_MIN && f <= FS_MAX ? f : FS_DEF; }
  // the Admin's Top / Left margin (inch) for this report (sql/GATE_REPORT_BIND_MIGRATION.sql), else the built-in 1.25
  // the Admin's default Sort by column + direction for this report (sql/GATE_REPORT_SORT_MIGRATION.sql); '' = the usual Pass ID order
  function defaultSortKey() { var cfg = cfgOf(), k = cfg && cfg.sortKey ? String(cfg.sortKey) : ''; return k && colsOf().some(function (c) { return c.k === k; }) ? k : ''; }
  function defaultSortDir() { var cfg = cfgOf(); return defaultSortKey() && cfg && cfg.sortDir === 'desc' ? 'desc' : 'asc'; }
  function applyDefaultSort() { S.sortKey = defaultSortKey(); S.sortDir = defaultSortDir(); S.sortPs = isDo(S.cat) && S.sortKey === 'erpSlips'; S.sortTouched = false; }
  // the Admin's default PDF orientation for this report (sql/GATE_REPORT_ORIENT_MIGRATION.sql); '' = nothing pre-selected
  function defaultOrient() { var cfg = cfgOf(), o = cfg && cfg.orient ? String(cfg.orient).toLowerCase() : ''; return o === 'landscape' || o === 'portrait' ? o : ''; }
  function defaultBind() { var cfg = cfgOf(), b = cfg && cfg.bind != null && cfg.bind !== '' ? +cfg.bind : NaN; return isFinite(b) && b >= BIND_MIN && b <= BIND_MAX ? b : BIND_DEF; }
  function cfgLoad(force) {
    if (!force && CFG.server && Date.now() - CFG.at < 5 * 60000) return Promise.resolve(false);
    if (!force && Date.now() - CFG.lastTry < 60000) return Promise.resolve(false);
    if (typeof gateRpc !== 'function' || navigator.onLine === false) return Promise.resolve(false);
    try { if (typeof GATE_OFFLINE !== 'undefined' && GATE_OFFLINE) return Promise.resolve(false); } catch (e) { }
    if (CFG.busy) return CFG.busy;
    CFG.lastTry = Date.now();
    CFG.busy = gateRpc('gate_report_cfg_get', null, { soft: true }).then(function (r) {
      CFG.busy = null;
      if (r && r.ok && r.data && Array.isArray(r.data.rows)) {
        var by = {}; r.data.rows.forEach(function (x) { if (x && x.cat) by[x.cat] = { cols: x.cols, fs: x.fs, bind: x.bind, sortKey: x.sortKey, sortDir: x.sortDir, orient: x.orient, labels: x.labels, pdfTitle: x.pdfTitle, by: x.updatedBy || '', at: x.updatedAt || '' }; });
        var changed = JSON.stringify(by) !== JSON.stringify(CFG.byCat);
        CFG.byCat = by; CFG.at = Date.now(); CFG.server = true; CFG.nomig = false;
        try { localStorage.setItem('sarv_gate_rcfg_v1', JSON.stringify({ byCat: by })); } catch (e) { }
        return changed;
      }
      if (r && r.error === 'NO_MIGRATION') CFG.nomig = true;
      return false;
    });
    return CFG.busy;
  }
  /* ── small helpers ─────────────────────────────────────────────────── */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function z(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); }
  function dmy(s) { var p = String(s || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : s; }
  function fmt(iso) {
    if (!iso) return '';
    var d = new Date(iso); if (isNaN(d.getTime())) return String(iso);
    return z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + z(d.getHours()) + ':' + z(d.getMinutes());
  }
  function isAdmin() { try { return typeof gateIsAdmin === 'function' && !!gateIsAdmin(); } catch (e) { return false; } }
  function gateName() { try { return GATE_ID === 'G1' ? 'GATE-1' : 'GATE-2'; } catch (e) { return 'GATE-2'; } }
  function who() { try { return (GATE_USER && GATE_USER.name) || ''; } catch (e) { return ''; } }
  function say(m, t) { try { showIosBanner(m, t || 'info'); } catch (e) { alert(m); } }
  function today() { return ymd(new Date()); }
  function yesterday() { var d = new Date(); d.setDate(d.getDate() - 1); return ymd(d); }
  function entries() { try { return Array.isArray(gateEntries) ? gateEntries : []; } catch (e) { return []; } }
  function dayOf(e) { var d = new Date(e.inTime || e.createdAt || e.at || ''); return isNaN(d.getTime()) ? '' : ymd(d); }
  function catLabel(c) { if (c === ALL) return 'ALL · All Series'; var f = CATS.filter(function (x) { return x[0] === c; })[0]; return f ? f[1] : c; }
  // allowed range: the Admin any dates, the others yesterday .. today
  function limits() { return isAdmin() ? { min: '', max: '', admin: true } : { min: yesterday(), max: today(), admin: false }; }
  function clampRange() {
    var L = limits(), f = S.from || today(), t = S.to || f, msg = '';
    if (t < f) { var x = f; f = t; t = x; }
    if (!L.admin) {
      if (f < L.min) { f = L.min; msg = 'Only today and yesterday can be downloaded.'; }
      if (t > L.max) { t = L.max; msg = msg || 'Only today and yesterday can be downloaded.'; }
      if (f > t) { f = t = L.max; }
    }
    return { from: f, to: t, msg: msg };
  }
  function rowsFor(cat, from, to, anyKind) {
    if (cat === TRF) return trfRows(from, to);
    return entries().filter(function (e) {
      if (!e) return false;
      if (cat !== ALL && (cat === 'OUT' ? !inOut(e) : (cat === DO_WSNB ? seriesOf(e) !== DO_WS : cat === DO_NB ? (seriesOf(e) !== DO && seriesOf(e) !== DO_NB) : seriesOf(e) !== cat))) return false;
      if (isWs(cat) && !anyKind && seriesOf(e) === DO_WS) { var wk = wasteKind(e); if (cat === DO_WSNB ? wk === 'BILL' : wk === 'NB') return false; }   // WSG = BILL (and mixed) waste bills, WSG-NB = NB (and mixed)
      if ((cat === DO || cat === DO_NB) && !anyKind) { var pk = pkgKind(e); if (cat === DO_NB ? pk === 'PS' : pk === 'NB') return false; }   // PKG = Billed (and Mixed), PKG-NB = Non-Bill (and Mixed)
      var d = dayOf(e); return d && d >= from && d <= to;
    }).sort(function (a, b) { return new Date(a.inTime || 0) - new Date(b.inTime || 0); });
  }
  /* COLUMN ORDER (2026-12-14): the columns of a file stand in the order the person arranged them (1st, 2nd, 3rd ...), not only in the
     built-in order. S.order = column keys in the wanted order (a key not listed follows after the listed ones in the built-in
     order). The Admin's "Save as default" saves the SELECTED columns in this order (gate_report_cfg.cols is a jsonb array, so the
     server keeps the order; no SQL change) and every popup opens with it; the person can arrange again for one download. */
  function orderedCols() {
    var all = colsOf(), by = {}, out = [], seen = {};
    all.forEach(function (c) { by[c.k] = c; });
    (S.order || []).forEach(function (k) { if (by[k] && !seen[k]) { seen[k] = 1; out.push(by[k]); } });
    all.forEach(function (c) { if (!seen[c.k]) out.push(c); });
    return out;
  }
  /* COLUMN HEADER NAMES + PDF HEADER (2026-12-17): in "Arrange column order" every selected column has its own name box; the file (CSV / Excel / PDF /
     WhatsApp) uses that name as its heading. S.labels = {column key: name} (empty = the built-in heading), S.title = the PDF header line
     ('' = "SARV INDIA GATE-2 · <report> Report"). The Admin's "Save as default" keeps both for the report (gate_report_cfg.labels / pdf_title,
     sql/GATE_REPORT_LABELS_MIGRATION.sql) and every popup opens with them; a person can still change them for one download. */
  function defaultLabels() {
    var cfg = cfgOf(), o = {}, L = cfg && cfg.labels && typeof cfg.labels === 'object' ? cfg.labels : null;
    if (!L) return o;
    colsOf().forEach(function (c) { var v = L[c.k]; if (typeof v === 'string' && v.trim() && v.trim() !== c.h) o[c.k] = v.trim().slice(0, 60); });
    return o;
  }
  function defaultTitle() { var cfg = cfgOf(); return cfg && cfg.pdfTitle ? String(cfg.pdfTitle).slice(0, 120) : ''; }
  function chosenCols() {
    var L = S.labels || {};
    return orderedCols().filter(function (c) { return S.cols[c.k]; }).map(function (c) { return Object.assign({}, c, { h: (L[c.k] && String(L[c.k]).trim()) || c.h, h0: c.h }); });
  }
  // the Admin's saved order of this report ([] = the built-in order)
  function defaultOrder() {
    var cfg = cfgOf(), valid = {}, any = false;
    if (!(cfg && cfg.cols && cfg.cols.length)) return [];
    colsOf().forEach(function (c) { valid[c.k] = 1; });
    var keys = cfg.cols.map(String).filter(function (k) { return valid[k]; });
    return keys.length ? keys : [];
  }
  // the selected columns in the wanted order first, then the rest
  function setOrder(keys) {
    var rest = orderedCols().filter(function (c) { return !S.cols[c.k]; }).map(function (c) { return c.k; });
    S.order = keys.concat(rest);
    S.touched = true;
  }
  function moveCol(k, dir) {
    var keys = chosenCols().map(function (c) { return c.k; }), i = keys.indexOf(k), j = i + dir;
    if (i < 0 || j < 0 || j >= keys.length) return;
    keys.splice(j, 0, keys.splice(i, 1)[0]);
    setOrder(keys); paintOrder();
  }
  function paintOrder() {
    var h = $('grOrdList'); if (!h) return;
    var cs = chosenCols();
    var pt = $('grPdfTitle'); if (pt && document.activeElement !== pt) pt.value = S.title || '';
    h.innerHTML = cs.map(function (c, i) {
      return '<div class="gr-ord flex items-center gap-2 bg-white border border-gray-200 rounded-xl px-2 py-1.5" data-gr-k="' + esc(c.k) + '">'
        + '<span class="gr-grip w-7 h-7 shrink-0 flex items-center justify-center text-gray-400 text-[15px] font-extrabold" style="touch-action:none;cursor:grab" title="Hold and drag">&#8801;</span>'
        + '<span class="w-6 shrink-0 text-center text-[11px] font-extrabold text-blue-600">' + (i + 1) + '</span>'
        + '<input type="text" data-gr-lbl="' + esc(c.k) + '" maxlength="60" value="' + esc((S.labels && S.labels[c.k]) || '') + '" placeholder="' + esc(c.h0) + '" title="Heading used in the file (empty = ' + esc(c.h0) + ')" class="min-w-0 flex-1 px-2 py-1 border border-gray-200 rounded-lg text-[12px] font-bold text-gray-700 bg-white">'
        + '<button type="button" data-gr-mv="-1" class="ios-btn w-7 h-7 rounded-lg bg-gray-100 text-gray-600 text-[11px] font-extrabold' + (i === 0 ? ' opacity-30' : '') + '" aria-label="Move up"' + (i === 0 ? ' disabled' : '') + '>&#9650;</button>'
        + '<button type="button" data-gr-mv="1" class="ios-btn w-7 h-7 rounded-lg bg-gray-100 text-gray-600 text-[11px] font-extrabold' + (i === cs.length - 1 ? ' opacity-30' : '') + '" aria-label="Move down"' + (i === cs.length - 1 ? ' disabled' : '') + '>&#9660;</button></div>';
    }).join('');
  }
  // arrow buttons + hold-and-drag on the grip (mouse and finger), wired once on the static list box
  function wireOrder() {
    var list = $('grOrdList'); if (!list) return;
    var drag = null;
    list.addEventListener('input', function (ev) {   // a column's own heading (kept while typing: no redraw)
      var t = ev.target; if (!t || !t.getAttribute) return;
      var k = t.getAttribute('data-gr-lbl'); if (!k) return;
      var v = String(t.value || '').trim(); S.labels = S.labels || {};
      if (v) S.labels[k] = v; else delete S.labels[k];
      S.touched = true;
    });
    list.addEventListener('click', function (ev) {
      var b = ev.target.closest && ev.target.closest('[data-gr-mv]'); if (!b || b.disabled) return;
      var row = b.closest('.gr-ord'); if (row) moveCol(row.getAttribute('data-gr-k'), +b.getAttribute('data-gr-mv'));
    });
    list.addEventListener('pointerdown', function (ev) {
      var g = ev.target.closest && ev.target.closest('.gr-grip'); if (!g) return;
      var row = g.closest('.gr-ord'); if (!row) return;
      ev.preventDefault();
      drag = row; row.classList.add('opacity-60', 'ring-2', 'ring-blue-300');
      try { g.setPointerCapture(ev.pointerId); } catch (e) { }
    });
    list.addEventListener('pointermove', function (ev) {
      if (!drag) return;
      var rows = [].slice.call(list.querySelectorAll('.gr-ord'));
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i]; if (r === drag) continue;
        var b = r.getBoundingClientRect();
        if (ev.clientY >= b.top && ev.clientY <= b.bottom) {
          if (drag.compareDocumentPosition(r) & 4) list.insertBefore(drag, r.nextSibling); else list.insertBefore(drag, r);
          break;
        }
      }
    });
    function drop() {
      if (!drag) return;
      drag = null;
      var keys = [].map.call(list.querySelectorAll('.gr-ord'), function (r) { return r.getAttribute('data-gr-k'); });
      setOrder(keys); paintOrder();
    }
    list.addEventListener('pointerup', drop);
    list.addEventListener('pointercancel', drop);
  }
  function cell(c, e) { var v = ''; try { v = c.v(e); } catch (x) { v = ''; } return String(v == null ? '' : v).replace(/\s*[\r\n]+\s*/g, ' ').trim(); }
  /* The register keeps the guard as one text "NAME (SHIFT)". In the PDF that column is shown as TWO: Guard Name and Shift
     (CSV / Excel keep the single Guard column). A guard without brackets has a name and an empty shift. */
  function guardParts(v) {
    var m = String(v == null ? '' : v).match(/^(.*?)\s*\(([^()]*)\)\s*$/);
    return m ? [m[1].trim(), m[2].trim()] : [String(v == null ? '' : v).trim(), ''];
  }
  function splitGuard(cols, rows) {
    var gi = -1; cols.forEach(function (c, i) { if (c.k === 'guard') gi = i; });
    if (gi < 0) return { cols: cols, rows: rows };
    var nc = cols.slice(0, gi).concat([{ k: 'guardName', h: 'Guard Name' }, { k: 'guardShift', h: 'Shift' }], cols.slice(gi + 1));
    var nr = rows.map(function (r) { var p = guardParts(r[gi]); return r.slice(0, gi).concat(p, r.slice(gi + 1)); });
    return { cols: nc, rows: nr };
  }
  /* WHERE THE VEHICLE / MATERIAL REALLY IS. The register keeps only status IN until a Mark Out, but several entries never get one:
       - a DHARAM KANTA slip has no Mark Out of its own (dkNoMarkOut): the vehicle leaves with its Dispatch Packing entry
         (host "DK: <slip>"), or through any later Dispatch Packing entry of the same vehicle (the app's own dkDispGone rule);
       - a DISPATCH PACKING entry that needs no approval, or whose approval is Done, lets the vehicle go without a Mark Out;
       - a CLOSED entry (Sample & Other "Inward Done", an Inward sent back) never had a vehicle going out;
       - an entry still waiting for its approver is not inside yet; a Field Boy Inward needs no Out.
     So Out Time / Status are worked out here with the same rules the app uses everywhere else, and say what they are when no
     time was kept ("<time> · via PKG-0115", "Closed · <time>", "Waiting for approval") instead of a blanket "Inside". */
  var CTX = null;
  function vkey(v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function gone(p) {   // a Dispatch Packing entry that lets its vehicle go (dkDispGone)
    if (typeof dkDispGone === 'function') { try { return !!dkDispGone(p); } catch (e) { } }
    return !!p && !p.deleted_at && (p.status === 'OUT' || p.status === 'CLOSED' || !p.needApproval || !!p.dispDoneAt);
  }
  function buildCtx() {
    var disp = {}, goneBy = {}, newest = {};
    entries().forEach(function (e) {
      if (!e || e.deleted_at) return;
      var k = vkey(e.vehicle), t = Date.parse(e.inTime) || 0;
      if (e.category === 'DHARAM KANTA' && k && t > (newest[k] || 0)) newest[k] = t;
      if (e.category !== 'DISPATCH PACKING') return;
      var m = /DK: ([^ |]+)/.exec(e.host || ''); if (m) (disp[m[1]] = disp[m[1]] || []).push(e);
      if (gone(e) && k) (goneBy[k] = goneBy[k] || []).push(e);
    });
    return { disp: disp, goneBy: goneBy, newest: newest };
  }
  /* when a Dispatch Packing entry let its vehicle go: its Out time, else the time its approval was Done, else, when it needed no
     approval, the moment it was SUBMITTED (the gate now notes that as the Out time; older entries kept none) */
  function sentTime(p) { return p.outTime || p.dispDoneAt || (!p.needApproval ? p.inTime : '') || ''; }
  /* Name/Party = the PARTY (or the person) only, never the vehicle number. The register often writes the vehicle into the name:
     a Dispatch Packing entry "PARTY · HR67D4660" or "Vehicle: HR67D4660", a Dharam Kanta slip whose name IS the vehicle number.
     The vehicle number is taken out wherever it stands (spaces / dashes ignored); a Dispatch Packing entry made from an ERP
     Packing Slip uses that slip's party; a Dharam Kanta slip has no party of its own, so it shows the party of the Dispatch
     Packing entry made from it (empty until there is one). */
  function partyClean(name, vehicle) {
    var n = String(name == null ? '' : name).replace(/\s+/g, ' ').trim(), vk = vkey(vehicle);
    if (n && vk) {
      if (vkey(n) === vk) return '';
      var pat = vk.split('').join('[\\s\\-]*');
      n = n.replace(new RegExp('(^|[\\s·|,(:])' + pat + '(?=$|[\\s·|,)])', 'gi'), '$1');
    }
    n = n.replace(/^vehicle\s*:?\s*/i, '').replace(/\(\s*\)|\[\s*\]/g, '').replace(/\s{2,}/g, ' ');
    return n.replace(/^[\s·|,:\-]+|[\s·|,:\-]+$/g, '').trim();
  }
  function partyOf(e) {
    if (!CTX) CTX = buildCtx();
    if (e.category === 'DISPATCH PACKING' && e.erpParty) return String(e.erpParty).trim();
    var n = partyClean(e.name, e.vehicle);
    if (!n && e.category === 'DHARAM KANTA') {
      var ps = CTX.disp[e.id] || [];
      for (var i = 0; i < ps.length && !n; i++) n = ps[i].erpParty ? String(ps[i].erpParty).trim() : partyClean(ps[i].name, ps[i].vehicle);
    }
    return n;
  }
  function via(p) {   // when that Dispatch Packing entry let the vehicle go, as far as the register knows
    var t = sentTime(p);
    return (t ? fmt(t) : 'Left') + ' · via ' + p.id;
  }
  function exitOf(e) {
    if (!CTX) CTX = buildCtx();
    var st = String(e.status || '').toUpperCase(), cat = e.category, apr = '';
    try { apr = String(visAprStatus(e) || '').toUpperCase(); } catch (x) { }
    // a Dharam Kanta slip Exited from the Saved slips list (the vehicle left without loading, entry.dkExitAt)
    if (e.dkExitAt && e.dkExit && e.dkExit.via === 'STORE_OUT') return { out: fmt(e.dkExitAt) + ' · via ' + (e.dkExit.outNo || 'Out From Store') + ' (Out From Store)', status: 'OUT' };
    if (e.dkExitAt) return { out: fmt(e.dkExitAt) + ' · exited without loading', status: 'OUT' };
    if (e.outTime) return { out: fmt(e.outTime), status: st === 'CLOSED' ? 'CLOSED' : 'OUT' };
    if (st === 'CLOSED') { var ct = e.closedAt || e.smpDoneAt || e.inDoneAt || e.visDoneAt || e.dispDoneAt || ''; return { out: 'Closed' + (ct ? ' · ' + fmt(ct) : ''), status: 'CLOSED' }; }
    if (st === 'OUT') return { out: 'Out (time not kept)', status: 'OUT' };
    if (cat === 'DHARAM KANTA') {
      var ps = (CTX.disp[e.id] || []).filter(gone);
      if (ps.length) return { out: via(ps[0]), status: 'OUT' };
      var k = vkey(e.vehicle), t0 = Date.parse(e.inTime) || 0;
      var g = (CTX.goneBy[k] || []).filter(function (p) { return (Date.parse(p.inTime) || 0) >= t0; })[0];
      if (g) return { out: via(g), status: 'OUT' };
      if (k && (CTX.newest[k] || 0) > t0) return { out: 'Replaced by a newer slip', status: 'SUPERSEDED' };
      return { out: 'Inside (dispatch slip pending)', status: 'IN' };
    }
    if (cat === 'DISPATCH PACKING') {
      if (gone(e)) { var gt = sentTime(e); return { out: gt ? fmt(gt) + (e.outTime ? '' : e.dispDoneAt ? ' · allowed out' : ' · on submit') : 'Left', status: 'OUT' }; }
      return { out: 'Waiting for approval', status: 'WAITING APPROVAL' };
    }
    if (apr === 'REJECTED' || apr === 'CANCELLED') return { out: 'Rejected (not inside)', status: 'REJECTED' };
    function wait() { return { out: 'Waiting for approval', status: 'WAITING APPROVAL' }; }
    if (e.category === 'INWARD' && typeof isInwInside === 'function') {
      if (typeof inwNoOut === 'function' && inwNoOut(e) && (!e.needApproval || e.inDoneAt)) return { out: 'No Out needed', status: 'IN (no Out needed)' };
      if (!isInwInside(e)) return wait();
    }
    if (cat === 'VISITOR' && e.needApproval && !e.visDoneAt) return wait();
    if (cat === 'HYDRA / JCB' && e.needApproval && !e.hydDoneAt) return wait();
    if (cat === 'SAMPLE / OTHER' && e.needApproval && !e.smpDoneAt) return wait();
    return { out: 'Inside', status: 'IN' };
  }
  function matrix(rows, cols) {
    CTX = buildCtx();   // read the whole register once per file
    return matrixRows(rows, cols);
  }
  function matrixRows(rows, cols) { return rows.map(function (e) { return cols.map(function (c) { return cell(c, e); }); }); }
  function baseName(ext) {
    var cat = S.cat === ALL ? 'ALL' : S.cat.replace(/[^A-Z0-9]+/gi, '-').replace(/^-|-$/g, '');
    return 'SARV_INDIA_' + gateName() + '_' + cat + '_' + S.from + (S.to !== S.from ? '_to_' + S.to : '') + '.' + ext;
  }
  function isNative() { try { return !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()); } catch (e) { return false; } }
  // a file to the phone: a blob link on a browser, a data link inside the app (the way the CSV of this page always went)
  function save(blob, name) {
    // APK WebView can't save a blob/data download; a PDF goes to the native "Open with" via sarvSavePdf (2026-12-07).
    if (window.sarvSavePdf && /\.pdf$/i.test(String(name || ''))) { window.sarvSavePdf(blob, name).catch(function () {}); return; }
    function go(href) { var a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
    if (isNative()) { var r = new FileReader(); r.onload = function () { go(r.result); }; r.readAsDataURL(blob); }
    else { var u = URL.createObjectURL(blob); go(u); setTimeout(function () { URL.revokeObjectURL(u); }, 20000); }
  }
  var loading = {};
  function lib(url, test) {
    if (test()) return Promise.resolve();
    if (loading[url]) return loading[url];
    loading[url] = new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = url; s.async = true;
      s.onload = function () { test() ? ok() : no(new Error('library did not start')); };
      s.onerror = function () { delete loading[url]; no(new Error('could not load ' + url.split('/').pop() + ' (internet?)')); };
      document.head.appendChild(s);
    });
    return loading[url];
  }
  function pdfReady() {
    return lib(LIBS.pdf, function () { return !!(window.jspdf && window.jspdf.jsPDF); })
      .then(function () { return lib(LIBS.table, function () { return !!(window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API && window.jspdf.jsPDF.API.autoTable); }); });
  }

  /* ── the category list (Home › Reports) ─────────────────────────────── */
  var TONE = {
    blue: ['bg-blue-500/10', 'border-blue-500/20', 'bg-blue-600', 'text-blue-800', 'text-blue-700/80'],
    orange: ['bg-orange-500/10', 'border-orange-500/20', 'bg-orange-500', 'text-orange-800', 'text-orange-700/80'],
    rose: ['bg-rose-500/10', 'border-rose-500/20', 'bg-rose-500', 'text-rose-800', 'text-rose-700/80'],
    emerald: ['bg-emerald-500/10', 'border-emerald-500/20', 'bg-emerald-500', 'text-emerald-800', 'text-emerald-700/80'],
    cyan: ['bg-cyan-500/10', 'border-cyan-500/20', 'bg-cyan-600', 'text-cyan-800', 'text-cyan-700/80'],
    indigo: ['bg-indigo-500/10', 'border-indigo-500/20', 'bg-indigo-600', 'text-indigo-800', 'text-indigo-700/80'],
    amber: ['bg-amber-500/10', 'border-amber-500/25', 'bg-amber-500', 'text-amber-800', 'text-amber-700/80'],
    purple: ['bg-purple-500/10', 'border-purple-500/20', 'bg-purple-600', 'text-purple-800', 'text-purple-700/80'],
    teal: ['bg-teal-500/10', 'border-teal-500/25', 'bg-teal-600', 'text-teal-800', 'text-teal-700/80'],
    slate: ['bg-slate-500/10', 'border-slate-500/20', 'bg-slate-600', 'text-slate-800', 'text-slate-700/80']
  };
  function catBtn(c) {
    var t = TONE[c[3]] || TONE.slate, n = c[0] === TRF ? -1 : rowsFor(c[0], today(), today()).length;
    return '<button type="button" data-gr-cat="' + esc(c[0]) + '" class="ios-btn w-full flex items-center gap-3.5 p-3.5 ' + t[0] + ' border ' + t[1] + ' rounded-[20px] text-left">'
      + '<div class="w-11 h-11 rounded-2xl ' + t[2] + ' text-white flex items-center justify-center text-lg shadow-md shrink-0"><i class="fa-solid ' + c[2] + '"></i></div>'
      + '<div class="min-w-0 flex-1"><span class="block text-[13px] font-extrabold ' + t[3] + ' uppercase tracking-wide">' + esc(c[1]) + '</span>'
      + '<span class="block text-[11px] font-semibold ' + t[4] + '">' + (n < 0 ? 'Every step of a Transfer with its time stamp · CSV / Excel / PDF' : 'Download CSV / Excel / PDF · ' + n + ' today') + '</span></div>'
      + '<i class="fa-solid fa-file-arrow-down text-gray-500 text-sm"></i></button>';
  }
  /* NB SECTIONS SWITCH (2026-12-17): an Admin / MD can hide the NB reports for every gate phone from the launcher (the page's window.gateNbHidden, read from the server):
     INNB (Inward NB), PKGNB (Dispatch Packing Non-Bill) and WSGNB (Out From Waste Entry NB): their menu buttons and the INNB / PKG-NB chips of the ALL popup. Data is untouched. */
  var NB_CATS = ['INNB', 'PKGNB', 'WSGNB'];
  function nbOff(k) { try { return NB_CATS.indexOf(k) >= 0 && typeof window.gateNbHidden === 'function' && !!window.gateNbHidden(); } catch (e) { return false; } }
  function paintMenu() {
    var host = $('grCatList'); if (!host) return;
    try { if (typeof window.gateNbRefresh === 'function') window.gateNbRefresh(); } catch (e) { }
    host.innerHTML = CATS.filter(function (c) { return !nbOff(c[0]); }).map(catBtn).join('')
      + '<button type="button" data-gr-cat="' + ALL + '" class="ios-btn w-full flex items-center gap-3.5 p-3.5 bg-gray-900 text-white rounded-[20px] text-left">'
      + '<div class="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center text-lg shrink-0"><i class="fa-solid fa-layer-group"></i></div>'
      + '<div class="min-w-0 flex-1"><span class="block text-[13px] font-extrabold uppercase tracking-wide">ALL · All Series</span>'
      + '<span class="block text-[11px] font-semibold text-white/70">Every series, one after another</span></div><i class="fa-solid fa-file-arrow-down text-white/70 text-sm"></i></button>';
    cfgLoad(false);
    var note = $('grAccessNote');
    if (note) note.textContent = isAdmin() ? 'Admin: any dates can be downloaded.' : 'You can download today and yesterday only.';
    [].forEach.call(host.querySelectorAll('[data-gr-cat]'), function (b) { b.addEventListener('click', function () { openPopup(b.getAttribute('data-gr-cat')); }); });
  }

  /* ── the popup ──────────────────────────────────────────────────────── */
  function ensureModal() {
    var m = $('grModal'); if (m) return m;
    m = document.createElement('div');
    m.id = 'grModal';
    m.className = 'fixed inset-0 z-40 hidden flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4';
    m.innerHTML = '<div class="bg-white w-full sm:max-w-lg max-h-[94vh] overflow-y-auto rounded-t-[24px] sm:rounded-[24px] p-5 shadow-2xl ios-sheet" role="dialog" aria-modal="true" id="grBox"></div>';
    document.body.appendChild(m);
    m.addEventListener('mousedown', function (e) { if (e.target === m) closePopup(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !m.classList.contains('hidden')) closePopup(); });
    return m;
  }
  function closePopup() { var m = $('grModal'); if (m) m.classList.add('hidden'); }
  function openPopup(cat) {
    if (nbOff(cat)) return;   // hidden by the Admin / MD
    var L = limits();
    S.cat = cat; S.series = 'ALL'; S.fs = FS_DEF; S.orient = defaultOrient(); S.orientTouched = false; S.bind = defaultBind(); S.cols = defaultCols(); S.order = defaultOrder(); S.labels = defaultLabels(); S.widths = {}; S.title = defaultTitle(); S.fs = defaultFs(); S.touched = false; S.bindTouched = false; applyDefaultSort();
    S.from = S.to = yesterday();   // both dates open on the previous day (2026-12-12); the person can still change them
    var m = ensureModal(); m.classList.remove('hidden');
    $('grBox').innerHTML =
      '<div class="flex items-start justify-between gap-3 pb-3 mb-3 border-b border-gray-100">'
      + '<div class="min-w-0"><h2 class="text-[16px] font-extrabold text-gray-900 leading-tight">' + esc(catLabel(cat)) + ' · Report</h2>'
      + '<p class="text-[11px] font-semibold text-gray-500 mt-0.5">' + esc(gateName()) + ' · ' + (L.admin ? 'Admin: all dates' : 'today and yesterday only') + '</p></div>'
      + '<button type="button" id="grClose" class="ios-btn w-8 h-8 rounded-full bg-gray-100 text-gray-600 shrink-0" aria-label="Close"><i class="fa-solid fa-xmark"></i></button></div>'
      + '<div class="grid grid-cols-2 gap-3">'
      + '<label class="block"><span class="block text-[11px] font-bold text-gray-400 uppercase mb-1">From date</span><input type="date" id="grFrom" class="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm bg-white"></label>'
      + '<label class="block"><span class="block text-[11px] font-bold text-gray-400 uppercase mb-1">To date</span><input type="date" id="grTo" class="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm bg-white"></label></div>'
      + '<p id="grCount" class="text-[12px] font-bold text-gray-700 mt-2.5"></p><p id="grWarn" class="text-[11px] font-semibold text-amber-700 hidden"></p><p id="grGap" class="text-[11px] font-bold text-red-600 mt-1 hidden leading-snug"></p>'
      + '<div class="mt-3"><div class="flex items-center justify-between mb-1.5"><span class="text-[11px] font-bold text-gray-400 uppercase">Columns (tap to add / remove)</span>'
      + '<button type="button" id="grColDef" class="text-[11px] font-bold text-blue-600">Reset</button></div><div id="grCols" class="flex flex-wrap gap-1.5"></div></div>'
      + '<details id="grOrdBox" class="mt-2.5 bg-gray-50 border border-gray-100 rounded-2xl px-3 py-2.5"><summary class="cursor-pointer text-[11px] font-bold text-gray-500 uppercase">Arrange column order (1st, 2nd, 3rd ...)</summary>'
      + '<p class="text-[10.5px] font-semibold text-gray-400 mt-1.5">Hold &#8801; and drag a column, or use &#9650; &#9660;. The file follows this order. Type in a column box to rename its heading in the file (empty = the original name).</p>'
      + '<label class="block mt-2"><span class="block text-[10.5px] font-bold text-gray-500 uppercase mb-1">PDF header (title line)</span><input type="text" id="grPdfTitle" maxlength="120" placeholder="SARV INDIA ' + esc(gateName()) + ' · ' + esc(catLabel(cat)) + ' Report" class="w-full px-2.5 py-2 border border-gray-200 rounded-lg text-[12px] font-bold text-gray-700 bg-white"></label>'
      + '<div id="grOrdList" class="mt-2 flex flex-col gap-1"></div></details>'
      + (cat === ALL
        ? '<div class="mt-3.5"><div class="flex items-center justify-between mb-1.5"><span class="text-[11px] font-bold text-gray-400 uppercase">Number series (ascending)</span><span class="text-[10.5px] font-semibold text-gray-400">IN · IN-NB · OUT · PKG · VSN · DK</span></div><div id="grSeries" class="flex flex-wrap gap-1.5"></div></div>'
        : '')
      + '<div class="mt-3.5 bg-gray-50 border border-gray-100 rounded-2xl px-3 py-2.5">'
      + '<div class="flex items-center justify-between mb-2"><span class="text-[11px] font-bold text-gray-500 uppercase">Sort by</span><span id="grSortNote" class="text-[10.5px] font-semibold text-gray-400"></span></div>'
      + '<div class="flex items-center gap-2"><select id="grSortKey" class="min-w-0 flex-1 px-3 py-2.5 border border-gray-200 rounded-xl text-[12.5px] font-bold bg-white"></select>'
      + '<button type="button" id="grSortDir" class="ios-btn shrink-0 px-3 py-2.5 rounded-xl border border-gray-200 bg-white text-[12px] font-extrabold text-gray-700"></button></div></div>'
      + '<div id="grOrientBox" class="mt-3.5 bg-gray-50 border border-gray-100 rounded-2xl px-3 py-2.5">'
      + '<div class="flex items-center justify-between mb-2"><span class="text-[11px] font-bold text-gray-500 uppercase">PDF orientation <span class="text-red-500">*</span></span><span class="text-[10.5px] font-semibold text-gray-400">choose one for PDF / WhatsApp</span></div>'
      + '<div class="grid grid-cols-2 gap-2">'
      + '<button type="button" data-gr-or="landscape" class="ios-btn py-2.5 rounded-xl border text-[12.5px] font-extrabold"><i class="fa-solid fa-tablet-screen-button fa-rotate-90 mr-1.5"></i>Landscape</button>'
      + '<button type="button" data-gr-or="portrait" class="ios-btn py-2.5 rounded-xl border text-[12.5px] font-extrabold"><i class="fa-solid fa-tablet-screen-button mr-1.5"></i>Portrait</button></div>'
      + '<div id="grBindRow" class="hidden mt-2.5 flex items-center justify-between gap-3"><span id="grBindLbl" class="text-[11.5px] font-bold text-gray-600"></span>'
      + '<div class="flex items-center gap-1.5"><input type="number" id="grBind" min="' + BIND_MIN + '" max="' + BIND_MAX + '" step="0.05" inputmode="decimal" class="w-[4.5rem] px-2 py-1.5 border border-gray-200 rounded-lg text-sm text-center bg-white"><span class="text-[11px] font-bold text-gray-500">inch</span></div></div></div>'
      + '<div class="mt-2.5 flex items-center justify-between gap-3 bg-gray-50 border border-gray-100 rounded-2xl px-3 py-2.5">'
      + '<span class="text-[11px] font-bold text-gray-500 uppercase">PDF text size</span>'
      + '<div class="flex items-center gap-2"><button type="button" id="grFsMinus" class="ios-btn w-8 h-8 rounded-full bg-white border border-gray-200 text-gray-700 font-extrabold" aria-label="Smaller">−</button>'
      + '<span id="grFsVal" class="min-w-[2.2rem] text-center text-sm font-extrabold text-gray-900"></span>'
      + '<button type="button" id="grFsPlus" class="ios-btn w-8 h-8 rounded-full bg-white border border-gray-200 text-gray-700 font-extrabold" aria-label="Larger">+</button></div></div>'
      + (L.admin ? '<div id="grAdm" class="mt-2.5 bg-amber-50 border border-amber-100 rounded-2xl px-3 py-2.5">'
        + '<div class="text-[11px] font-bold text-amber-800 uppercase">Admin · default for this report</div>'
        + '<p id="grAdmNote" class="text-[10.5px] font-semibold text-amber-700 mt-0.5 leading-snug"></p>'
        + '<div class="grid grid-cols-2 gap-2 mt-2"><button type="button" id="grAdmSave" class="ios-btn py-2 rounded-xl bg-amber-600 text-white text-[11.5px] font-extrabold">Save as default</button>'
        + '<button type="button" id="grAdmClear" class="ios-btn py-2 rounded-xl bg-white border border-amber-200 text-amber-800 text-[11.5px] font-extrabold">Built-in default</button></div></div>' : '')
      + '<button type="button" data-gr-do="preview" class="ios-btn w-full mt-4 py-3 rounded-2xl bg-blue-600 text-white text-[13px] font-extrabold"><i class="fa-solid fa-eye mr-1.5"></i>Preview before download</button>'
      + '<div class="grid grid-cols-2 gap-2.5 mt-2.5">'
      + '<button type="button" data-gr-do="csv" class="ios-btn py-3 rounded-2xl bg-emerald-600 text-white text-[13px] font-extrabold"><i class="fa-solid fa-file-csv mr-1.5"></i>Download CSV</button>'
      + '<button type="button" data-gr-do="xlsx" class="ios-btn py-3 rounded-2xl bg-green-700 text-white text-[13px] font-extrabold"><i class="fa-solid fa-file-excel mr-1.5"></i>Download Excel</button>'
      + '<button type="button" data-gr-do="pdf" class="ios-btn py-3 rounded-2xl bg-red-600 text-white text-[13px] font-extrabold"><i class="fa-solid fa-file-pdf mr-1.5"></i>Download PDF</button>'
      + '<button type="button" data-gr-do="wa" class="ios-btn py-3 rounded-2xl bg-[#25D366] text-white text-[13px] font-extrabold"><i class="fa-brands fa-whatsapp mr-1.5"></i>Send WhatsApp</button></div>'
      + '<p class="text-[10.5px] font-semibold text-gray-400 mt-2.5 leading-snug">PDF: A4, fitted to the page width, at most ' + MAX_ROWS + ' rows a page; long text wraps and the row grows. A "+" punching mark is printed at the centre of the binding margin on every page.</p>';
    var f = $('grFrom'), t = $('grTo');
    f.value = S.from; t.value = S.to;
    if (!L.admin) { f.min = t.min = L.min; f.max = t.max = L.max; }
    f.addEventListener('change', function () { S.from = f.value || today(); if (!t.value || t.value < S.from) { t.value = S.from; S.to = S.from; } refresh(); });
    t.addEventListener('change', function () { S.to = t.value || S.from; refresh(); });
    $('grClose').addEventListener('click', closePopup);
    $('grColDef').addEventListener('click', function () { S.cols = defaultCols(); S.order = defaultOrder(); S.labels = defaultLabels(); S.widths = {}; S.title = defaultTitle(); S.fs = defaultFs(); S.bind = defaultBind(); S.orient = defaultOrient(); S.touched = false; S.bindTouched = false; S.orientTouched = false; applyDefaultSort(); paintCols(); paintFs(); paintOrient(); paintSort(); refresh(); });
    $('grFsMinus').addEventListener('click', function () { S.fs = Math.max(FS_MIN, S.fs - 1); S.touched = true; paintFs(); });
    $('grFsPlus').addEventListener('click', function () { S.fs = Math.min(FS_MAX, S.fs + 1); S.touched = true; paintFs(); });
    [].forEach.call($('grBox').querySelectorAll('[data-gr-do]'), function (b) { b.addEventListener('click', function () { run(b.getAttribute('data-gr-do')); }); });
    [].forEach.call($('grBox').querySelectorAll('[data-gr-or]'), function (b) { b.addEventListener('click', function () { S.orient = b.getAttribute('data-gr-or'); S.orientTouched = true; S.bind = defaultBind(); S.bindTouched = false; paintOrient(); }); });
    $('grBind').addEventListener('input', function () { var v = parseFloat($('grBind').value); if (isFinite(v)) { S.bind = Math.min(BIND_MAX, Math.max(BIND_MIN, v)); S.bindTouched = true; } });
    $('grBind').addEventListener('change', function () { $('grBind').value = S.bind; });
    var sk = $('grSortKey'); if (sk) sk.addEventListener('change', function () { S.sortKey = sk.value; S.sortTouched = true; S.sortPs = isDo(S.cat) && S.sortKey === 'erpSlips'; paintSort(); });
    var sd = $('grSortDir'); if (sd) sd.addEventListener('click', function () { S.sortDir = S.sortDir === 'desc' ? 'asc' : 'desc'; S.sortTouched = true; paintSort(); });
    var sh = $('grSeries'); if (sh) sh.addEventListener('click', function (ev) { var b = ev.target.closest && ev.target.closest('[data-gr-ser]'); if (!b) return; S.series = b.getAttribute('data-gr-ser'); paintSeries(); refresh(); });
    try {   // table header colours of the PDF (white / black by default): read for everybody, the Admin can change them (report-style.js)
      if (window.SarvReportStyle && typeof SUPABASE_URL !== 'undefined') {
        SarvReportStyle.load(SUPABASE_URL, SUPABASE_ANON_KEY);
        var admBox = $('grAdm');
        if (admBox) admBox.appendChild(SarvReportStyle.widget('gates', { url: SUPABASE_URL, key: SUPABASE_ANON_KEY, onChange: function () { var pv = $('grPrev'); if (pv && !pv.classList.contains('hidden')) pvRender(); } }));
      }
    } catch (e) { }
    var as = $('grAdmSave'); if (as) as.addEventListener('click', function () { admSave(false); });
    var ac = $('grAdmClear'); if (ac) ac.addEventListener('click', function () { admSave(true); });
    wireOrder();
    var pti = $('grPdfTitle'); if (pti) pti.addEventListener('input', function () { S.title = String(pti.value || '').trim().slice(0, 120); S.touched = true; });
    paintCols(); paintFs(); paintOrient(); paintSort(); paintSeries(); paintAdm(); refresh();
    var openCat = cat;   // pick up a default the Admin changed on another phone (never over what this person has already tapped)
    cfgLoad(false).then(function (changed) {
      if (S.cat !== openCat) return;
      if (changed && !S.touched) { S.cols = defaultCols(); S.order = defaultOrder(); S.labels = defaultLabels(); S.widths = {}; S.title = defaultTitle(); S.fs = defaultFs(); paintCols(); paintFs(); refresh(); }
      if (changed && !S.orientTouched) S.orient = defaultOrient();
      if (changed && !S.bindTouched) S.bind = defaultBind();
      if (changed) paintOrient();
      if (changed && !S.sortTouched) { applyDefaultSort(); paintSort(); }
      paintAdm();
    });
  }
  function paintAdm() {
    var n = $('grAdmNote'); if (!n) return;
    var cfg = cfgOf();
    var how = ' Set the columns (arrange their order 1st, 2nd, 3rd ... and their headings), the PDF header, Sort by, PDF orientation, text size and Top / Left margin above, then Save as default (no orientation chosen = nobody gets one pre-selected).';
    n.textContent = CFG.nomig ? 'The server needs GATE_REPORT_DEFAULTS_MIGRATION.sql (run it in the Supabase SQL Editor).'
      : cfg ? 'Fixed for everyone: ' + (cfg.cols || []).length + ' columns, PDF text ' + cfg.fs + ', Top / Left margin ' + defaultBind() + ' inch, ' + (defaultOrient() ? defaultOrient() + ' PDF' : 'PDF orientation not fixed') + ', ' + (defaultSortKey() ? 'sorted by ' + ((colsOf().filter(function (c) { return c.k === defaultSortKey(); })[0] || {}).h || '') + (defaultSortDir() === 'desc' ? ' Z-A' : ' A-Z') : 'default order') + (cfg.by ? ' · by ' + cfg.by : '') + (cfg.at ? ' · ' + fmt(cfg.at) : '') + '.' + how
      : 'Built-in default is in use (margin ' + BIND_DEF + ' inch).' + how + ' This report then opens with them for everyone.';
  }
  function admSave(reset) {
    if (!isAdmin()) return;
    if (typeof gatePinAsk !== 'function' || typeof gateRpc !== 'function') return;
    if (navigator.onLine === false) return say('No internet: the default is saved on the server only', 'error');
    var cat = S.cat, keys = chosenCols().map(function (c) { return c.k; }), fsz = S.fs, bnd = Math.round(Math.min(BIND_MAX, Math.max(BIND_MIN, +S.bind || BIND_DEF)) * 100) / 100, label = catLabel(cat);
    var ori = S.orient === 'landscape' || S.orient === 'portrait' ? S.orient : '', skey = S.sortKey || '', sdir = skey ? S.sortDir : 'asc', skeyH = (colsOf().filter(function (c) { return c.k === skey; })[0] || {}).h || skey;
    if (!reset && !keys.length) return say('Choose at least one column', 'error');
    gatePinAsk('Report Default · PIN Required', (reset ? 'go back to the built-in default of ' : 'save the default columns (in the arranged order), Sort by, PDF orientation, text size and Top / Left margin of ') + label, async function (auth, pin) {
      var base = { p_cat: cat, p_cols: reset ? null : keys, p_fs: reset ? null : fsz, p_pin: pin };
      var args = [   // newest server first; an older server (a missing function = NO_MIGRATION) is tried with what it knows
        { lvl: '', a: { p_bind: reset ? null : bnd, p_sort_key: reset ? null : skey, p_sort_dir: reset ? null : sdir, p_orient: reset ? null : ori } },
        { lvl: 'orient', a: { p_bind: reset ? null : bnd, p_sort_key: reset ? null : skey, p_sort_dir: reset ? null : sdir } },
        { lvl: 'sort', a: { p_bind: reset ? null : bnd } },
        { lvl: 'margin', a: {} }
      ];
      var r = null, older = '';
      for (var ai = 0; ai < args.length; ai++) {
        r = await gateRpc('gate_report_cfg_save', Object.assign({}, base, args[ai].a));
        if (r.ok || r.error !== 'NO_MIGRATION') { older = r.ok ? args[ai].lvl : ''; break; }
      }
      if (!r.ok) {
        say(r.error === 'NO_MIGRATION' ? 'The server needs GATE_REPORT_DEFAULTS_MIGRATION.sql (Admin)'
          : r.error === 'NOT_ALLOWED' ? 'Only an Admin login can fix a report default' : r.error === 'WRONG_PIN' ? 'Incorrect PIN!'
          : 'Not saved: ' + (r.detail || r.error), 'error');
        if (r.error === 'NO_MIGRATION') { CFG.nomig = true; paintAdm(); }
        return;
      }
      var lblMiss = false;
      if (!reset) {   // headings + PDF header ride on the same row (sql/GATE_REPORT_LABELS_MIGRATION.sql); an older server keeps the rest
        var lab = {}; keys.forEach(function (k) { var v = S.labels && S.labels[k] ? String(S.labels[k]).trim() : ''; if (v) lab[k] = v; });
        var rl = await gateRpc('gate_report_labels_save', { p_cat: cat, p_labels: lab, p_pdf_title: S.title ? String(S.title).trim() : '', p_pin: pin });
        if (!rl.ok) { lblMiss = true; if (rl.error !== 'NO_MIGRATION') say('Column headings / PDF header not saved: ' + (rl.detail || rl.error), 'error'); }
      }
      await cfgLoad(true);
      if (lblMiss) say(label + ': saved, but the column headings and PDF header need GATE_REPORT_LABELS_MIGRATION.sql (Admin: run it in the Supabase SQL Editor)', 'info');
      if (S.cat === cat) { S.cols = defaultCols(); S.order = defaultOrder(); S.labels = defaultLabels(); S.widths = {}; S.title = defaultTitle(); S.fs = defaultFs(); S.bind = defaultBind(); S.orient = defaultOrient(); S.touched = false; S.bindTouched = false; S.orientTouched = false; applyDefaultSort(); paintCols(); paintFs(); paintOrient(); paintSort(); refresh(); paintAdm(); }
      var MISS = { orient: 'the PDF orientation default needs GATE_REPORT_ORIENT_MIGRATION.sql', sort: 'the PDF orientation and Sort by defaults need GATE_REPORT_ORIENT_MIGRATION.sql and GATE_REPORT_SORT_MIGRATION.sql', margin: 'the margin, Sort by and PDF orientation defaults need GATE_REPORT_BIND_MIGRATION.sql, GATE_REPORT_SORT_MIGRATION.sql and GATE_REPORT_ORIENT_MIGRATION.sql' };
      if (older && reset) say(label + ': built-in default restored', 'success');
      else if (older) say(label + ': saved, but ' + MISS[older] + ' (Admin: run it in the Supabase SQL Editor)', 'info');
      else say(reset ? label + ': built-in default restored' : label + ': default saved (' + keys.length + ' columns, PDF text ' + fsz + ', margin ' + bnd + ' inch, ' + (ori ? ori + ' PDF' : 'PDF orientation not fixed') + ', ' + (skey ? 'sorted by ' + skeyH + (sdir === 'desc' ? ' Z-A' : ' A-Z') : 'default order') + ')', 'success');
    });
  }
  function paintSeries() {
    var h = $('grSeries'); if (!h) return;
    h.innerHTML = SERIES_CHIPS.filter(function (c) { return !nbOff(c[0]); }).map(function (c) {
      var on = S.series === c[0];
      return '<button type="button" data-gr-ser="' + c[0] + '" aria-pressed="' + on + '" class="ios-btn px-3.5 py-1.5 rounded-full text-[11.5px] font-extrabold border '
        + (on ? 'bg-teal-600 border-teal-600 text-white' : 'bg-white border-gray-200 text-gray-500') + '">' + c[1] + '</button>';
    }).join('');
  }
  function paintSwitch(b, on, mt, title, onTxt, offTxt) {
    if (!b) return;
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.className = 'ios-btn ' + mt + ' w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-2xl border text-left ' + (on ? 'bg-teal-600 border-teal-600 text-white' : 'bg-gray-50 border-gray-100 text-gray-700');
    b.innerHTML = '<span class="min-w-0"><span class="block text-[12px] font-extrabold">' + title + '</span>'
      + '<span class="block text-[10.5px] font-semibold ' + (on ? 'text-white/80' : 'text-gray-400') + '">' + (on ? onTxt : offTxt) + '</span></span>'
      + '<i class="fa-solid ' + (on ? 'fa-toggle-on' : 'fa-toggle-off') + ' text-2xl shrink-0"></i>';
  }
  function paintSort() {
    var sk = $('grSortKey'), sd = $('grSortDir'), nt = $('grSortNote');
    if (sk) {
      if (!colsOf().some(function (c) { return c.k === S.sortKey; })) S.sortKey = '';
      sk.innerHTML = '<option value="">Default · Pass ID series order</option>' + colsOf().map(function (c) { return '<option value="' + esc(c.k) + '">' + esc(c.h) + '</option>'; }).join('');
      sk.value = S.sortKey;
    }
    if (sd) {
      sd.disabled = !S.sortKey; sd.classList.toggle('opacity-40', !S.sortKey);
      sd.innerHTML = S.sortDir === 'desc' ? '<i class="fa-solid fa-arrow-down-wide-short mr-1.5"></i>Z → A · 9 → 0' : '<i class="fa-solid fa-arrow-up-short-wide mr-1.5"></i>A → Z · 0 → 9';
    }
    if (nt) nt.textContent = S.sortKey ? (S.sortDir === 'desc' ? 'descending' : 'ascending') : 'Pass ID, series by series';
  }
  function paintOrient() {
    [].forEach.call(document.querySelectorAll('#grBox [data-gr-or]'), function (b) {
      var on = b.getAttribute('data-gr-or') === S.orient;
      b.className = 'ios-btn py-2.5 rounded-xl border text-[12.5px] font-extrabold ' + (on ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-gray-200 text-gray-600');
    });
    var row = $('grBindRow'), lbl = $('grBindLbl'), inp = $('grBind');
    if (row) row.classList.toggle('hidden', !S.orient);
    if (lbl && S.orient) lbl.textContent = S.orient === 'landscape' ? 'Top margin (punching side)' : 'Left margin (punching side)';
    if (inp && S.orient) inp.value = S.bind;
    var box = $('grOrientBox'); if (box) box.classList.remove('ring-2', 'ring-red-400');
  }
  function paintFs() { var v = $('grFsVal'); if (v) v.textContent = S.fs; var a = $('grFsMinus'), b = $('grFsPlus'); if (a) a.disabled = S.fs <= FS_MIN; if (b) b.disabled = S.fs >= FS_MAX; }
  function paintCols() {
    var host = $('grCols'); if (!host) return;
    host.innerHTML = colsOf().map(function (c) {
      var on = !!S.cols[c.k];
      return '<button type="button" data-gr-col="' + c.k + '" aria-pressed="' + on + '" class="ios-btn px-3 py-1.5 rounded-full text-[11.5px] font-bold border '
        + (on ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-gray-200 text-gray-500') + '">' + (on ? '<i class="fa-solid fa-check mr-1 text-[9px]"></i>' : '') + esc(c.h) + '</button>';
    }).join('');
    [].forEach.call(host.querySelectorAll('[data-gr-col]'), function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-gr-col');
        if (S.cols[k] && chosenCols().length <= 1) { say('At least one column must stay selected', 'error'); return; }
        // a column switched on joins at the END of the order (arrange it below); switched off it leaves the order
        var keys = chosenCols().map(function (c) { return c.k; });
        S.cols[k] = !S.cols[k];
        if (S.cols[k]) keys.push(k); else keys = keys.filter(function (x) { return x !== k; });
        setOrder(keys); paintCols(); refresh();
      });
    });
    paintOrder();
  }
  function refresh() {
    var r = clampRange();
    if (r.from !== S.from || r.to !== S.to) { S.from = r.from; S.to = r.to; if ($('grFrom')) { $('grFrom').value = S.from; $('grTo').value = S.to; } }
    var n = pickSeries(rowsFor(S.cat, S.from, S.to)).length, c = $('grCount'), w = $('grWarn');
    if (c) c.textContent = n + ' record' + (n === 1 ? '' : 's') + ' · ' + dmy(S.from) + (S.to !== S.from ? ' to ' + dmy(S.to) : '') + ' · ' + chosenCols().length + ' column' + (chosenCols().length === 1 ? '' : 's');
    if (w) { w.textContent = r.msg || ''; w.classList.toggle('hidden', !r.msg); }
    if (S.cat === TRF) { trfEnsure(); if (c && TF.busy && TF.busyKey === S.from + '|' + S.to) c.textContent = 'Reading the Transfers...'; }
    var g = $('grGap'); if (g) { var gp = isOutRep() ? outGaps(pickSeries(rowsFor(S.cat, S.from, S.to))) : null; g.textContent = gp && gp.length ? 'Missing OUT numbers (' + gp.length + '): ' + gp.slice(0, 12).join(', ') + (gp.length > 12 ? ' ...' : '') : ''; g.classList.toggle('hidden', !(gp && gp.length)); }
    [].forEach.call(document.querySelectorAll('#grBox [data-gr-do]'), function (b) { b.disabled = !n || S.busy; b.classList.toggle('opacity-40', !n || S.busy); });
    // PKG / PKG-NB: which dispatches are Billed, Non-Bill or Mixed is known only from their ERP slips, so read them quietly and count again
    if (isDo(S.cat) && !S.busy) {
      var cat0 = S.cat, f0 = S.from, t0 = S.to;
      prefetchDispatch(rowsFor(cat0, f0, t0, true), true).then(function () { if (S.cat === cat0 && S.from === f0 && S.to === t0 && !S.busy && pkgSig(cat0, f0, t0) !== S.sig) { S.sig = pkgSig(cat0, f0, t0); refresh(); } }).catch(function () { });
    }
  }
  function pkgSig(cat, f, t) { return cat + '|' + f + '|' + t + '|' + rowsFor(cat, f, t).length; }

  /* ── the files ──────────────────────────────────────────────────────── */
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (!/^[+-]?\d+(\.\d+)?$/.test(s) &&(/^[=+@]/.test(s) || /^-[A-Za-z0-9(]/.test(s))) s = "'" + s;   // never read as a formula by Excel (a plain signed number is a number)
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function makeCsv(cols, rows) {
    return '﻿' + [cols.map(function (c) { return csvCell(c.h); }).join(',')].concat(rows.map(function (r) { return r.map(csvCell).join(','); })).join('\r\n');
  }
  function makeXlsx(cols, rows) {
    var head = cols.map(function (c) { return c.h; });
    return lib(LIBS.xlsx, function () { return !!window.XLSX; }).then(function () {
      var X = window.XLSX, ws = X.utils.aoa_to_sheet([head].concat(rows)), wb = X.utils.book_new();
      ws['!cols'] = head.map(function (h, i) { var m = h.length; rows.forEach(function (r) { m = Math.max(m, Math.min(60, String(r[i] || '').length)); }); var wmm = S.widths && +S.widths[cols[i].k]; if (!(wmm > 0) && cols[i].k === 'guard') wmm = (+(S.widths && S.widths.guardName) || 0) + (+(S.widths && S.widths.guardShift) || 0); return { wch: wmm > 0 ? Math.max(4, Math.round(wmm * 54) / 100) : Math.max(8, m + 2) }; });
      X.utils.book_append_sheet(wb, ws, (S.cat === ALL ? 'All' : catLabel(S.cat)).replace(/[\\\/?*\[\]:]/g, '-').slice(0, 31) || 'Report');
      return new Blob([X.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    }).catch(function () {
      // no internet for the library: an HTML sheet Excel opens too
      var h = '<html><head><meta charset="utf-8"></head><body><table border="1"><tr>' + head.map(function (x) { return '<th>' + esc(x) + '</th>'; }).join('') + '</tr>'
        + rows.map(function (r) { return '<tr>' + r.map(function (v) { return '<td>' + esc(v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></body></html>';
      xlsFallback = true;
      return new Blob(['﻿' + h], { type: 'application/vnd.ms-excel' });
    });
  }
  var xlsFallback = false;

  // A4 landscape. latin only: the built-in PDF font has no Devanagari / the rupee sign
  function pdfText(v) { return String(v == null ? '' : v).replace(/₹/g, 'Rs ').replace(/[^\x20-\x7E -ÿ]/g, '?'); }
  function makePdf(cols, rows, fs, orient, bindIn) {
    var land = orient !== 'portrait', bind = Math.min(BIND_MAX, Math.max(BIND_MIN, bindIn || BIND_DEF)) * MM_IN;   // the binding margin (default 1.25 inch) in mm
    var J = window.jspdf.jsPDF, doc = new J({ orientation: land ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
    /* landscape: the binding margin is the TOP, portrait: the LEFT; the other sides keep the small normal margins. The title starts
       below the top margin, so the margin itself stays empty except for the punching mark. */
    var PW = land ? 297 : 210, PH = land ? 210 : 297, ML = land ? 8 : bind, MR = 8, TOPM = land ? bind : 8, TOP = TOPM + 13, BOT = 12, W = PW - ML - MR, PX = 1.5, PY = 1.4, LH = 1.15, PT = 0.352778;
    var data = rows.map(function (r) { return r.map(pdfText); });
    var head = cols.map(function (c) { return pdfText(c.h); });
    var n = cols.length;
    /* column widths: what the text needs (the 90th percentile of the single-line widths, capped), never below the longest
       word that must not be split (capped), then fitted exactly to the page width */
    doc.setFontSize(fs);
    var minW = [], want = [];
    for (var i = 0; i < n; i++) {
      doc.setFont('helvetica', 'bold');
      var hw = 0; head[i].split(/\s+/).forEach(function (w) { hw = Math.max(hw, doc.getTextWidth(w)); });
      doc.setFont('helvetica', 'normal');
      var widths = data.map(function (r) { return doc.getTextWidth(r[i]); }).sort(function (a, b) { return a - b; });
      var p90 = widths.length ? widths[Math.min(widths.length - 1, Math.floor(widths.length * 0.9))] : 0;
      var lw = 0; data.forEach(function (r) { String(r[i]).split(/\s+/).forEach(function (w) { lw = Math.max(lw, doc.getTextWidth(w)); }); });
      minW[i] = Math.max(hw, Math.min(lw, 38)) + 2 * PX + 0.8;
      want[i] = Math.max(minW[i], Math.min(Math.max(p90, hw), 80) + 2 * PX + 0.8);
    }
    /* widths the person typed in the Preview (S.widths, mm by column key) are kept exactly (scaled down together only when they cannot
       fit the page); the other columns share what is left with the automatic rule above */
    var cw = [], fixedI = [], autoI = [], scaledFix = false;
    for (i = 0; i < n; i++) { var ov = S.widths && +S.widths[cols[i].k]; if (ov > 0) fixedI.push(i); else autoI.push(i); }
    var fixW = function (ix) { return Math.min(W, Math.max(6, +S.widths[cols[ix].k])); };
    var sumF = fixedI.reduce(function (a, ix) { return a + fixW(ix); }, 0), availF = Math.max(6 * fixedI.length, W - autoI.length * 14);
    var kF = sumF > availF ? availF / sumF : 1; if (kF < 1) scaledFix = true;
    fixedI.forEach(function (ix) { cw[ix] = fixW(ix) * kF; });
    var Wa = W - fixedI.reduce(function (a, ix) { return a + cw[ix]; }, 0);
    if (autoI.length) {
      var sumMin = autoI.reduce(function (a, ix) { return a + minW[ix]; }, 0), sumWant = autoI.reduce(function (a, ix) { return a + want[ix]; }, 0);
      if (sumWant <= Wa) autoI.forEach(function (ix) { cw[ix] = want[ix] * Wa / sumWant; });                       // room to spare: spread it by need
      else if (sumMin < Wa) { var k = (Wa - sumMin) / (sumWant - sumMin); autoI.forEach(function (ix) { cw[ix] = minW[ix] + (want[ix] - minW[ix]) * k; }); }   // wrap the long ones
      else autoI.forEach(function (ix) { cw[ix] = minW[ix] * Wa / sumMin; });                                     // too many / too big: shrink all (long words then break)
    }
    // heights, to put at most MAX_ROWS rows on a page and never more than the page holds
    function lines(txt, w, bold) { doc.setFont('helvetica', bold ? 'bold' : 'normal'); return Math.max(1, doc.splitTextToSize(String(txt), Math.max(2, w - 2 * PX)).length); }
    var lineH = fs * LH * PT, headH = Math.max.apply(null, head.map(function (h, j) { return lines(h, cw[j], true); })) * lineH + 2 * PY;
    var rowH = data.map(function (r) { return Math.max.apply(null, r.map(function (v, j) { return lines(v, cw[j], false); })) * lineH + 2 * PY; });
    var room = PH - TOP - BOT - headH - 3, pages = [], cur = [], used = 0;
    rowH.forEach(function (h, idx) {
      if (cur.length && (cur.length >= MAX_ROWS || used + h > room)) { pages.push(cur); cur = []; used = 0; }
      cur.push(idx); used += h;
    });
    if (cur.length) pages.push(cur);
    var title = (S.title && String(S.title).trim()) || ('SARV INDIA ' + gateName() + ' · ' + catLabel(S.cat) + ' Report');
    var sub = dmy(S.from) + (S.to !== S.from ? ' to ' + dmy(S.to) : '') + ' · ' + data.length + ' record' + (data.length === 1 ? '' : 's');
    var colStyles = {}; for (i = 0; i < n; i++) colStyles[i] = { cellWidth: cw[i] };
    pages.forEach(function (idxs, p) {
      if (p) doc.addPage('a4', land ? 'landscape' : 'portrait');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(15, 23, 42); doc.text(pdfText(title), ML, TOPM + 5);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(100, 116, 139); doc.text(pdfText(sub), ML, TOPM + 10.5);
      doc.autoTable({
        head: [head], body: idxs.map(function (ix) { return data[ix]; }), startY: TOP - 2, margin: { left: ML, right: MR, top: TOP - 2, bottom: BOT }, tableWidth: W,
        theme: 'grid', columnStyles: colStyles, rowPageBreak: 'avoid',
        styles: { font: 'helvetica', fontSize: fs, cellPadding: { top: PY, bottom: PY, left: PX, right: PX }, overflow: 'linebreak', valign: 'top', lineWidth: 0.1, lineColor: [170, 178, 189], textColor: [15, 23, 42], lineHeightFactor: LH },
        headStyles: (window.SarvReportStyle ? SarvReportStyle.head('gates') : { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold', halign: 'left' }),
        alternateRowStyles: { fillColor: [247, 248, 250] }
      });
    });
    var total = doc.getNumberOfPages(), stamp = fmt(new Date().toISOString());
    for (var pg = 1; pg <= total; pg++) {
      doc.setPage(pg); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 116, 139);
      doc.text(pdfText('Generated ' + stamp + (who() ? ' by ' + who() : '')), ML, PH - 6);
      doc.text('Page ' + pg + ' of ' + total, PW - MR, PH - 6, { align: 'right' });
      /* the punching mark: a '+' at the centre of the binding margin (landscape: the middle of the top margin, portrait: the
         middle of the left margin), on every page */
      var px = land ? PW / 2 : bind / 2, py = land ? bind / 2 : PH / 2;
      doc.setDrawColor(30, 41, 59); doc.setLineWidth(0.35);
      doc.line(px - 4, py, px + 4, py); doc.line(px, py - 4, px, py + 4);
    }
    return { blob: doc.output('blob'), pages: total, cw: cw, W: W, scaled: scaledFix };
  }

  /* PREVIEW (2026-12-17, v2): the real PDF page, exactly what "Download PDF" makes (same makePdf, same columns / headings / widths / text size / margin),
     full screen, with the controls on the left: orientation, text size, each column's WIDTH in mm, and the download buttons. A change redraws the
     page at once. S.widths = {column key: mm} (empty = automatic): only for this download, nothing is saved. Where the browser cannot show a PDF
     inside the page (the Android app) the table below is shown instead of the page. Nothing is downloaded until a button is pressed. */
  var PV_MAX = 300;
  var PV = { cols: null, rows: null, url: '', tab: 'pdf', timer: 0, seq: 0 };
  function hdrCss() { var h = window.SarvReportStyle ? SarvReportStyle.style('gates') : { bg: '#ffffff', text: '#000000' }; return 'background:' + h.bg + ';color:' + h.text; }
  function pvPdfOk() {
    try { if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) return false; } catch (e) { }
    return !(navigator.pdfViewerEnabled === false);
  }
  function pvTitle() { return (S.title && String(S.title).trim()) || ('SARV INDIA ' + gateName() + ' · ' + catLabel(S.cat) + ' Report'); }
  function pvTableHtml() {
    var c2 = PV.cols, r2 = PV.rows;
    return '<div class="h-full overflow-auto p-3 bg-white"><table class="min-w-full text-[12px] border-collapse"><thead><tr>'
      + '<th class="sticky top-0 bg-gray-100 border border-gray-200 px-2 py-1.5 text-left font-extrabold text-gray-600">#</th>'
      + c2.map(function (c) { return '<th class="sticky top-0 border border-gray-300 px-2 py-1.5 text-left font-extrabold whitespace-nowrap" style="' + hdrCss() + '">' + esc(c.h) + '</th>'; }).join('')
      + '</tr></thead><tbody>'
      + r2.slice(0, PV_MAX).map(function (r, i) { return '<tr class="' + (i % 2 ? 'bg-gray-50' : '') + '"><td class="border border-gray-200 px-2 py-1 text-gray-400 font-bold">' + (i + 1) + '</td>'
        + r.map(function (v) { return '<td class="border border-gray-200 px-2 py-1 text-gray-800 align-top">' + esc(v) + '</td>'; }).join('') + '</tr>'; }).join('')
      + '</tbody></table>' + (r2.length > PV_MAX ? '<p class="text-[11px] font-bold text-gray-500 mt-2">First ' + PV_MAX + ' rows shown; the file has all ' + r2.length + '.</p>' : '') + '</div>';
  }
  function pvSideHtml() {
    var btn = 'ios-btn py-2 rounded-xl border text-[12px] font-extrabold';
    return '<div class="text-[11px] font-bold text-gray-500 uppercase mb-1.5">PDF orientation <span class="text-red-500">*</span></div>'
      + '<div class="grid grid-cols-2 gap-2"><button type="button" data-pv-or="landscape" class="' + btn + '"><i class="fa-solid fa-tablet-screen-button fa-rotate-90 mr-1"></i>Landscape</button>'
      + '<button type="button" data-pv-or="portrait" class="' + btn + '"><i class="fa-solid fa-tablet-screen-button mr-1"></i>Portrait</button></div>'
      + '<div class="mt-2.5 flex items-center justify-between bg-white border border-gray-200 rounded-xl px-3 py-2"><span class="text-[11px] font-bold text-gray-500 uppercase">Text size</span>'
      + '<div class="flex items-center gap-2"><button type="button" data-pv-fs="-1" class="ios-btn w-7 h-7 rounded-full bg-gray-100 text-gray-700 font-extrabold" aria-label="Smaller">−</button>'
      + '<span id="grPvFs" class="min-w-[2rem] text-center text-sm font-extrabold text-gray-900"></span>'
      + '<button type="button" data-pv-fs="1" class="ios-btn w-7 h-7 rounded-full bg-gray-100 text-gray-700 font-extrabold" aria-label="Larger">+</button></div></div>'
      + '<div class="mt-2.5 grid grid-cols-2 gap-2"><button type="button" data-pv-tab="pdf" class="' + btn + '">PDF page</button><button type="button" data-pv-tab="table" class="' + btn + '">Table</button></div>'
      + '<div class="mt-3 flex items-center justify-between"><span class="text-[11px] font-bold text-gray-500 uppercase">Column width (mm)</span><button type="button" id="grPvWReset" class="text-[11px] font-bold text-blue-600">All automatic</button></div>'
      + '<p id="grPvWNote" class="text-[10.5px] font-semibold text-gray-400 mt-0.5 leading-snug"></p>'
      + '<div id="grPvWList" class="mt-1.5 flex flex-col gap-1">'
      + PV.cols.map(function (c) {
        return '<label class="flex items-center gap-2 bg-white border border-gray-200 rounded-lg px-2 py-1"><span class="min-w-0 flex-1 truncate text-[11.5px] font-bold text-gray-700" title="' + esc(c.h) + '">' + esc(c.h) + '</span>'
          + '<input type="number" min="6" max="290" step="1" inputmode="decimal" data-pv-w="' + esc(c.k) + '" value="' + (S.widths && S.widths[c.k] ? esc(S.widths[c.k]) : '') + '" placeholder="auto" class="w-[4.6rem] px-1.5 py-1 border border-gray-200 rounded-md text-[12px] text-center bg-white"></label>';
      }).join('') + '</div>'
      + '<div class="mt-3 grid grid-cols-2 gap-2">'
      + '<button type="button" data-pv-do="pdf" class="ios-btn py-2.5 rounded-xl bg-red-600 text-white text-[12px] font-extrabold"><i class="fa-solid fa-file-pdf mr-1"></i>Download PDF</button>'
      + '<button type="button" data-pv-do="wa" class="ios-btn py-2.5 rounded-xl bg-[#25D366] text-white text-[12px] font-extrabold"><i class="fa-brands fa-whatsapp mr-1"></i>WhatsApp</button>'
      + '<button type="button" data-pv-do="csv" class="ios-btn py-2.5 rounded-xl bg-emerald-600 text-white text-[12px] font-extrabold"><i class="fa-solid fa-file-csv mr-1"></i>CSV</button>'
      + '<button type="button" data-pv-do="xlsx" class="ios-btn py-2.5 rounded-xl bg-green-700 text-white text-[12px] font-extrabold"><i class="fa-solid fa-file-excel mr-1"></i>Excel</button></div>'
      + '<p class="text-[10.5px] font-semibold text-gray-400 mt-2 leading-snug">The page on the right is exactly the PDF that is downloaded. Widths are only for this download.</p>';
  }
  function pvPaintState() {
    var side = $('grPvSide'); if (!side) return;
    [].forEach.call(side.querySelectorAll('[data-pv-or]'), function (b) {
      var on = S.orient === b.getAttribute('data-pv-or');
      b.className = 'ios-btn py-2 rounded-xl border text-[12px] font-extrabold ' + (on ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-gray-200 text-gray-600');
    });
    [].forEach.call(side.querySelectorAll('[data-pv-tab]'), function (b) {
      var on = PV.tab === b.getAttribute('data-pv-tab');
      b.className = 'ios-btn py-2 rounded-xl border text-[12px] font-extrabold ' + (on ? 'bg-gray-800 border-gray-800 text-white' : 'bg-white border-gray-200 text-gray-600');
    });
    var f = $('grPvFs'); if (f) f.textContent = S.fs;
    var h = $('grPvTitle'); if (h) h.textContent = pvTitle();
    var i = $('grPvInfo'); if (i) i.textContent = dmy(S.from) + (S.to !== S.from ? ' to ' + dmy(S.to) : '') + ' · ' + PV.rows.length + ' record' + (PV.rows.length === 1 ? '' : 's') + ' · ' + PV.cols.length + ' column' + (PV.cols.length === 1 ? '' : 's');
  }
  function pvLater() { clearTimeout(PV.timer); PV.timer = setTimeout(pvRender, 450); }
  async function pvRender() {
    var view = $('grPvView'); if (!view) return;
    var my = ++PV.seq;
    pvPaintState();
    var haveOr = S.orient === 'landscape' || S.orient === 'portrait';
    if (PV.tab !== 'pdf' || !pvPdfOk() || !haveOr) {
      var why = PV.tab !== 'pdf' ? '' : !pvPdfOk() ? 'This device cannot show the PDF page inside the app: the table is shown. The downloaded PDF is made the same way.'
        : 'Choose Landscape or Portrait on the left to see the PDF page layout.';
      view.innerHTML = (why ? '<div class="px-4 py-2 text-[12px] font-bold text-amber-800 bg-amber-50 border-b border-amber-100">' + why + '</div>' : '') + '<div style="height:' + (why ? 'calc(100% - 38px)' : '100%') + '">' + pvTableHtml() + '</div>';
      return;
    }
    try {
      await pdfReady();
      if (my !== PV.seq) return;
      var p = makePdf(PV.cols, PV.rows, S.fs, S.orient, S.bind);
      if (my !== PV.seq) return;
      var old = PV.url; PV.url = URL.createObjectURL(p.blob);
      var fr = view.querySelector('iframe');
      if (!fr) { view.innerHTML = '<iframe id="grPvFrame" title="PDF preview" class="w-full h-full border-0 bg-gray-300"></iframe>'; fr = view.querySelector('iframe'); }
      fr.src = PV.url + '#view=FitH';
      if (old) setTimeout(function () { try { URL.revokeObjectURL(old); } catch (e) { } }, 3000);
      // the widths the PDF really uses, shown as the boxes' hint, and what they add up to
      var side = $('grPvSide'), tot = 0;
      PV.cols.forEach(function (c, i) {
        tot += p.cw[i] || 0;
        var inp = side && side.querySelector('[data-pv-w="' + c.k + '"]'); if (inp) inp.placeholder = (p.cw[i] || 0).toFixed(1);
      });
      var n = $('grPvWNote'); if (n) n.textContent = 'Page ' + (S.orient === 'portrait' ? 'portrait' : 'landscape') + ': table width ' + p.W.toFixed(0) + ' mm, now ' + tot.toFixed(0) + ' mm, ' + p.pages + ' page' + (p.pages === 1 ? '' : 's') + '.' + (p.scaled ? ' The typed widths were reduced to fit the page.' : '');
    } catch (e) { view.innerHTML = '<div class="p-4 text-[12px] font-bold text-red-600">Could not make the preview: ' + esc(e && e.message ? e.message : e) + '</div>'; }
  }
  function pvClose() { var m = $('grPrev'); if (m) m.classList.add('hidden'); PV.seq++; var u = PV.url; PV.url = ''; if (u) try { URL.revokeObjectURL(u); } catch (e) { } var v = $('grPvView'); if (v) v.innerHTML = ''; }
  function showPreview(cols, rows) {
    var pc = splitGuard(cols, rows);   // the PDF splits Guard into Guard Name + Shift: the preview shows what the PDF will have
    PV.cols = pc.cols; PV.rows = pc.rows; PV.tab = 'pdf';
    var m = $('grPrev');
    if (!m) {
      m = document.createElement('div'); m.id = 'grPrev';
      m.className = 'fixed inset-0 z-50 bg-white';
      m.innerHTML = '<div class="bg-white w-full h-full flex flex-col overflow-hidden" role="dialog" aria-modal="true">'
        + '<div class="flex items-start justify-between gap-3 px-5 py-3 border-b border-gray-200 bg-gray-50 shrink-0"><div class="min-w-0"><div class="text-[11px] font-bold text-gray-400 uppercase">Preview · exactly the file that is downloaded</div>'
        + '<div id="grPvTitle" class="text-[15px] font-extrabold text-gray-900 leading-tight break-words"></div><div id="grPvInfo" class="text-[11px] font-semibold text-gray-500 mt-0.5"></div></div>'
        + '<button type="button" id="grPrevX" class="ios-btn px-4 h-9 rounded-full bg-gray-800 text-white text-[12px] font-extrabold shrink-0"><i class="fa-solid fa-xmark mr-1.5"></i>Close preview</button></div>'
        + '<div class="flex flex-col md:flex-row flex-1 min-h-0"><div id="grPvSide" class="md:w-80 md:shrink-0 max-h-[42vh] md:max-h-none overflow-y-auto border-b md:border-b-0 md:border-r border-gray-200 bg-gray-50 p-3"></div>'
        + '<div id="grPvView" class="flex-1 min-h-0 min-w-0 bg-gray-200"></div></div></div>';
      document.body.appendChild(m);
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !m.classList.contains('hidden')) { pvClose(); e.stopPropagation(); } }, true);
      $('grPrevX').addEventListener('click', pvClose);
      var side = $('grPvSide');
      side.addEventListener('click', function (ev) {
        var t = ev.target.closest && ev.target.closest('button'); if (!t) return;
        var o = t.getAttribute('data-pv-or'), f = t.getAttribute('data-pv-fs'), tb = t.getAttribute('data-pv-tab'), d = t.getAttribute('data-pv-do');
        if (o) { S.orient = o; S.orientTouched = true; S.bind = defaultBind(); S.bindTouched = false; try { paintOrient(); } catch (e) { } pvRender(); }
        else if (f) { S.fs = Math.min(FS_MAX, Math.max(FS_MIN, S.fs + (+f))); S.touched = true; try { paintFs(); } catch (e) { } pvRender(); }
        else if (tb) { PV.tab = tb; pvRender(); }
        else if (t.id === 'grPvWReset') { S.widths = {}; [].forEach.call(side.querySelectorAll('[data-pv-w]'), function (i) { i.value = ''; }); pvRender(); }
        else if (d) {
          if ((d === 'pdf' || d === 'wa') && S.orient !== 'landscape' && S.orient !== 'portrait') return say('Choose Landscape or Portrait first', 'error');
          run(d);
        }
      });
      side.addEventListener('input', function (ev) {
        var t = ev.target, k = t && t.getAttribute && t.getAttribute('data-pv-w'); if (!k) return;
        var v = parseFloat(t.value); S.widths = S.widths || {};
        if (isFinite(v) && v > 0) S.widths[k] = Math.min(290, Math.max(6, v)); else delete S.widths[k];
        pvLater();
      });
    }
    $('grPvSide').innerHTML = pvSideHtml();
    $('grPvView').innerHTML = '';
    m.classList.remove('hidden');
    pvRender();
  }
  async function run(kind) {
    if (S.busy) return;
    var r = clampRange(); S.from = r.from; S.to = r.to; refresh();
    if (S.cat === TRF) {   // the Transfers are read from the server (every step, both gates) when a file is made
      S.busy = true; refresh(); var okT = false;
      try { okT = await trfLoad(S.from, S.to, true); } finally { S.busy = false; refresh(); }
      if (!okT) return say(trfErrText(), 'error');
    }
    var cols = chosenCols(), list = pickSeries(rowsFor(S.cat, S.from, S.to));
    if (!cols.length) return say('Choose at least one column', 'error');
    if (!list.length) return say('No records in this range', 'info');
    if (r.msg) say(r.msg, 'info');
    if ((kind === 'pdf' || kind === 'wa') && S.orient !== 'landscape' && S.orient !== 'portrait') {
      var ob = $('grOrientBox'); if (ob) { ob.classList.add('ring-2', 'ring-red-400'); if (ob.scrollIntoView) ob.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      return say('Choose Landscape or Portrait first', 'error');
    }
    S.busy = true; refresh();
    try {
      var unread = 0;
      if (isDo(S.cat)) {
        // read the slips of EVERY dispatch of the range first (a Non-Bill / Mixed one is only known from its slips), then keep this report's kind
        var all = rowsFor(S.cat, S.from, S.to, true);
        try { unread = await prefetchDispatch(all); } catch (x) { unread = all.length; }
        list = rowsFor(S.cat, S.from, S.to);
        if (!list.length) { say('No ' + (S.cat === DO_NB ? 'Non-Bill (NB)' : S.cat === DO_WSNB ? 'Out From Waste Entry (NB)' : S.cat === DO_WS ? 'Out From Waste Entry (BILL)' : 'Billed') + ' dispatch records in this range', 'info'); return; }
      }
      // every report goes by its Pass ID, series after series and each by its figure ascending (ALL = IN, INNB, OUT, PKG, VIS, DK); the PKG report may use the ERP Packing Slip No. instead
      // (the popup's "Sort by" column, when one is chosen, wins over that usual order)
      list = sortByColumn(list) || (S.cat === TRF ? list : S.cat === DO_NB ? sortBySeries(list, function (e) { return nbNoOf(e) || e.id; }) : isOutRep() ? sortBySeries(list, outNoOf) : sortBySeries(list));
      var noStore = 0;   // Store Bill No. of Inward entries comes from the server
      if (cols.some(function (c) { return c.k === 'storeBill'; })) { try { noStore = await prefetchStore(list); } catch (x) { noStore = 1; } }
      var rows = matrix(list, cols);
      if (noStore) say('Store Bill No. of some Inward entries could not be read (no internet?): those cells may be empty.', 'info');
      if (unread) say(unread + ' dispatch' + (unread === 1 ? '' : 'es') + ': the ERP packing slips could not be read (no internet?), so Party / Items / Qty come from what the gate entry kept.', 'info');
      if (kind === 'preview') { showPreview(cols, rows); return; }
      if (kind === 'csv') { save(new Blob([makeCsv(cols, rows)], { type: 'text/csv;charset=utf-8' }), baseName('csv')); say('CSV downloaded (' + rows.length + ' records)', 'success'); }
      else if (kind === 'xlsx') {
        say('Making the Excel file...', 'info'); xlsFallback = false;
        var xb = await makeXlsx(cols, rows);
        save(xb, baseName(xlsFallback ? 'xls' : 'xlsx'));
        say(xlsFallback ? 'Excel sheet downloaded (offline format .xls, Excel may ask to confirm)' : 'Excel downloaded (' + rows.length + ' records)', 'success');
      } else {
        say('Making the PDF...', 'info');
        await pdfReady();
        var pc = splitGuard(cols, rows), p = makePdf(pc.cols, pc.rows, S.fs, S.orient, S.bind), name = baseName('pdf');
        if (kind === 'pdf') { save(p.blob, name); say('PDF downloaded · ' + S.orient + ' · ' + p.pages + ' page' + (p.pages === 1 ? '' : 's') + ' · text ' + S.fs, 'success'); }
        else await sendWhatsApp(p.blob, name, rows.length);
      }
    } catch (e) {
      say('Not done: ' + (e && e.message ? e.message : e), 'error');
    } finally { S.busy = false; refresh(); }
  }
  async function sendWhatsApp(blob, name, n) {
    var text = 'SARV INDIA ' + gateName() + ' · ' + catLabel(S.cat) + ' report · ' + dmy(S.from) + (S.to !== S.from ? ' to ' + dmy(S.to) : '') + ' · ' + n + ' record' + (n === 1 ? '' : 's') + (who() ? ' · ' + who() : '');
    try {
      var file = new File([blob], name, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name, text: text });
        say('Choose WhatsApp in the share list', 'info');
        return;
      }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    // this phone cannot hand a file to WhatsApp: the PDF is downloaded and WhatsApp opens with the summary line to attach it to
    save(blob, name);
    say('PDF downloaded. WhatsApp opens: attach the file there.', 'info');
    setTimeout(function () { window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank'); }, 700);
  }

  window.GateReports = { _cols: function () { return colsOf(); }, _outGaps: outGaps, _outNoOf: outNoOf, _rowsFor: rowsFor, _cfg: CFG, _defaultCols: defaultCols, _defaultFs: defaultFs, _sortByPs: function (l) { return sortByPs(l); }, _sortBySeries: function (l) { return sortBySeries(l); }, _sortByColumn: function (l) { return sortByColumn(l); }, _defaultBind: defaultBind, _defaultOrient: defaultOrient, _admSave: admSave, _defaultSort: function () { applyDefaultSort(); return S.sortKey + "|" + S.sortDir + "|" + S.sortPs; }, _pickSeries: function (l) { return pickSeries(l); }, _partyOf: function (e) { CTX = buildCtx(); return partyOf(e); }, _exitOf: function (e) { CTX = buildCtx(); return exitOf(e); }, _guardParts: guardParts, paintMenu: paintMenu, open: openPopup, close: closePopup, _makePdf: makePdf, _dispInfo: function (e) { return dispInfo(e); }, _nbNoOf: nbNoOf, _pkgKind: pkgKind, _prefetch: prefetchDispatch, _trf: { cols: TRFCOLS, rows: trfRows, load: trfLoad, cache: TF, span: spanText }, _state: S };
})();
