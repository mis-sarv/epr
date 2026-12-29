/* ════════════════════════════════════════════════════════════════════════════════════════════════
   FMS TRACKING: the five gate / store flows        (fms-tracking.html loads this BEFORE its own script)
   ────────────────────────────────────────────────────────────────────────────────────────────────
   Gate Inward · Store to Gate Outward · Dispatch to Gate Outward · Waste Sale Outward (2026-12-25) · Visitor · Returnable.
   Server: sql/FMS_TRACKING_GATE_FLOWS_MIGRATION.sql (fmt_gate_inward / fmt_store_out / fmt_dispatch_out / fmt_visitor /
   fmt_returnable). Spec: docs/superpowers/specs/2026-12-10-fms-tracking-gate-flows-design.md.
   Same shape as FLOWS in fms-tracking.html: steps { code, label, doer, read(row) → { st, at, by, who, lines, items, planAt } }.
   The helpers tim / fmt / num / dmy / maxAt are the page's own (const in its script), used only when a step is READ, never
   while this file loads. Defaults of the hours are the page's TAT_DEF (Admin changes them in Settings).
   chips = the flow's own filter buttons: { all, list: [[key, label]] | null (= built from the rows), of(row) }.
   ════════════════════════════════════════════════════════════════════════════════════════════════ */
(function (G) {
  'use strict';
  const st_ = (r, k) => (r.steps || {})[k];
  const ago_ = v => v ? fmt(tim(v)) : '';
  const gateName = g => g === 'G1' ? 'Gate-1' : 'Gate-2';
  const approval = (s, doer) => {
    if (!s || s.na) return { st: 'na' };
    if (s.status === 'APPROVED') return { st: 'done', at: tim(s.at), by: s.by, lines: s.remarks ? ['Remarks: ' + s.remarks] : [] };
    if (s.status === 'REJECTED') return { st: 'rej', at: tim(s.at), by: s.by, lines: ['Rejected' + (s.remarks ? ': ' + s.remarks : '')] };
    return { st: 'wait', who: s.host || s.by || doer, lines: [s.host ? 'Waiting for ' + s.host : ''].filter(Boolean) };
  };
  const unloader = r => {
    const s = st_(r, 'UNLOADER');
    if (!s) return { st: 'wait' };
    const ls = [s.assignedTo ? 'Assigned to ' + s.assignedTo + (s.assignedBy ? ' by ' + s.assignedBy : '') + (s.assignedAt ? ' · ' + fmt(tim(s.assignedAt)) : '') : '', s.charge ? 'Unloading ' + s.charge : ''].filter(Boolean);
    if (s.at && /DONE|APPROVED/.test(String(s.status || 'DONE'))) return { st: 'done', at: tim(s.at), by: s.by, lines: ls };
    if (/REJECTED/.test(String(s.status))) return { st: 'rej', at: tim(s.at), by: s.by, lines: ls };
    return { st: 'wait', who: s.assignedTo, lines: ls };
  };
  const ddMmm = v => { const m = String(v || '').match(/^(d{4})-(d{2})-(d{2})/); return m ? m[3] + '-' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+m[2] - 1] + '-' + m[1] : String(v || ''); };
  const dateEnd = d => { const x = d ? new Date(String(d).slice(0, 10) + 'T23:59:00') : null; return x && !isNaN(x) ? x : null; };

  /* ── 1. GATE INWARD ─────────────────────────────────────────────────────────────────────── */
  const KIND = { IN: 'Inward', NB: 'Inward NB', SAMPLE: 'Sample / Other', TRANSFER: 'Unit Transfer In' };
  const ginward = {
    label: 'Gate Inward to Store Bill', color: '#34c759', noun: 'inward entries', one: 'gate inward entry', head: 'Gate Inward No.',
    about: 'Gate → Kanta Gross → Approval → Unloader → Store Bill → Challan Bill (only a challan entry) → Out Tare → Gate Out',
    chips: { all: 'All', list: [['IN', 'IN'], ['NB', 'NB'], ['SAMPLE', 'Sample'], ['TRANSFER', 'Transfer']], of: r => r.kind },
    info: r => [['Gate Inward No.', r.gateNo || '-'], ['Type', KIND[r.kind] || r.kind || '-'], ['Party', r.party || '-'], ['PR / PO', (r.refType ? r.refType + ' ' : '') + (r.ref || '-')],
      ['Vehicle', r.vehicle || '-'], ['Gate', gateName(r.gate)], ['Store entry', (st_(r, 'STORE') || {}).docNo || 'Not booked yet']]
      // CANCELLED by the Admin in the ERP Gate Entry Board (sql/GATE_ENTRY_CANCEL_MIGRATION.sql): who, when and the remarks
      .concat(r.cancelled ? [['CANCELLED', (r.cancelled.by || 'Admin') + (r.cancelled.at ? ' · ' + fmt(tim(r.cancelled.at)) : '') + ' · Remarks: ' + (r.cancelled.remarks || '-')]] : []),
    steps: [
      { code: 'GATE_IN', label: 'Gate Inward', doer: 'Gate guard', read: r => { const s = st_(r, 'GATE_IN');
          return { st: 'done', at: tim(s.at), by: s.by, lines: [r.gateNo + ' · ' + (KIND[r.kind] || '') + (r.vehicle ? ' · ' + r.vehicle : '')].concat(r.cancelled ? ['CANCELLED by ' + (r.cancelled.by || 'Admin') + ' · Remarks: ' + (r.cancelled.remarks || '-')] : []) }; } },
      { code: 'IN_KANTA', label: 'In Kanta Gross', doer: 'Gate guard', read: r => { const s = st_(r, 'IN_KANTA');
          if (!s || s.na) return { st: 'na', lines: ['No Dharam Kanta weighing on this entry'] };
          return { st: 'done', at: tim(s.at), by: s.by, lines: ['Gross ' + num(s.gross) + ' Kg' + (s.slip ? ' · slip ' + s.slip : '')] }; } },
      { code: 'APPR', label: 'Approval', doer: 'Approver', read: r => approval(st_(r, 'APPR'), 'Approver') },
      { code: 'UNLOADER', label: 'Unloader', doer: 'Unloader', read: r => unloader(r) },
      { code: 'STORE', label: 'Store Bill Entry', doer: 'Store', read: r => { const s = st_(r, 'STORE');
          if (!s) return { st: 'wait' };
          return { st: 'done', at: tim(s.at), by: s.by, lines: [(s.docNo || 'Store entry') + (r.party ? ' · ' + r.party : '')] }; } },
      /* CHALLAN BILL (2026-12-29, sql/FMS_TRACKING_CHALLAN_STEP_MIGRATION.sql): only for an Inward booked AGAINST A CHALLAN (the bill comes later). Waiting until the Store books
         the bill (Gate Entry No. › Challan · Bill pending); the planned time is the Bill due date; any other entry: not applicable. */
      { code: 'CHALLAN', label: 'Challan Bill', doer: 'Store', read: r => { const s = st_(r, 'CHALLAN');
          if (!s) return { st: 'na', lines: ['Not a challan entry: the bill came with the material'] };
          const head = ['Challan' + (s.challanNo && s.challanNo !== 'NA' ? ' ' + s.challanNo : '') + ' · Store entry ' + (s.docNo || '-')];
          if (s.billAt) return { st: 'done', at: tim(s.billAt), by: s.billBy, lines: head.concat(['Bill ' + (s.billNo || '-') + (s.billDate ? ' dt. ' + ddMmm(s.billDate) : '') + (s.billDue ? ' · was due ' + ddMmm(s.billDue) : '')]) };
          return { st: 'wait', keep: true, who: 'Store', planAt: dateEnd(s.billDue), lines: head.concat(['Bill pending' + (s.billDue ? ' · due ' + ddMmm(s.billDue) : ''), 'Challan Bill Pending due date : ' + (s.billDue ? ddMmm(s.billDue) : '-')]) }; } },
      { code: 'OUT_TARE', label: 'Out Kanta Tare', doer: 'Gate guard', read: r => { const s = st_(r, 'OUT_TARE'), k = st_(r, 'IN_KANTA');
          if (s) return { st: 'done', at: tim(s.at), by: s.by, lines: ['Tare ' + num(s.tare) + ' Kg' + (s.net != null ? ' · Net ' + num(s.net) + ' Kg' : '')] };
          if (!k || k.na) return { st: 'na', lines: ['No Dharam Kanta weighing on this entry'] };
          return { st: 'wait', lines: ['Gross was ' + num(k.gross) + ' Kg; the empty vehicle is not weighed yet'] }; } },
      { code: 'GATE_OUT', label: 'Gate Out', doer: 'Gate guard', read: r => { const s = st_(r, 'GATE_OUT');
          if (!s) return { st: 'wait' };
          if (s.closed) return { st: 'done', at: tim(s.at), lines: ['Closed at the gate (non-returnable sample): no vehicle out'] };
          if (s.notNeeded) return { st: 'na', lines: ['The approver set Gate Out Required = No: nothing goes out'] };
          return { st: 'done', at: tim(s.at), by: s.by }; } }
    ],
    title: r => r.gateNo || '-',
    sub: r => [KIND[r.kind], gateName(r.gate), r.vehicle, r.ref ? (r.refType || 'Ref') + ' ' + r.ref : ''].filter(Boolean).join(' · '),
    party: r => r.party || '-',
    hay: r => [r.gateNo, r.party, r.vehicle, r.ref, r.refType, KIND[r.kind], (st_(r, 'STORE') || {}).docNo, (st_(r, 'CHALLAN') && !st_(r, 'CHALLAN').billAt ? 'challan bill pending' : '')]
  };

  /* ── 2. STORE TO GATE OUTWARD ──────────────────────────────────────────────────────────── */
  const storeout = {
    label: 'Store to Gate Outward', color: '#af52de', noun: 'outwards', one: 'store outward', head: 'Store Outward',
    about: 'Store entry → Gate Outward',
    chips: { all: 'All', list: null, label: 'Nature of Dispatch', of: r => r.nature || '(none)' },
    info: r => [['Outward No.', r.docNo || '-'], ['Store', r.store || '-'], ['Party', r.party || '-'], ['Nature of Dispatch', r.nature || '-'], ['Receiver', r.receiver || '-'],
      ['Items', r.items || '-'], ['Gate Outward', (st_(r, 'GATE_OUT') || {}).gateNo || 'Not at the gate yet']],
    steps: [
      { code: 'STORE_ENTRY', label: 'Store Entry', doer: 'Store', read: r => { const s = st_(r, 'STORE_ENTRY');
          return { st: 'done', at: tim(s.at), by: s.by, lines: [(r.entryType || 'Outward') + ' ' + (s.docNo || '')] }; } },
      { code: 'GATE_OUT', label: 'Gate Outward', doer: 'Gate guard', read: r => { const s = st_(r, 'GATE_OUT');
          if (!s) return { st: 'wait', lines: ['Not at the gate yet'] };
          const no = [s.gateNo, s.outwardNo && s.outwardNo !== s.gateNo ? s.outwardNo : ''].filter(Boolean).join(' · ');
          if (s.at) return { st: 'done', at: tim(s.at), by: s.by, lines: [no + (s.vehicle ? ' · ' + s.vehicle : '')] };
          return { st: 'wait', lines: ['Gate entry ' + no + ' made ' + ago_(s.inAt) + ', the vehicle is not out yet'] }; } }
    ],
    title: r => r.docNo || '-',
    sub: r => [r.store, r.nature, r.receiver ? 'To ' + r.receiver : ''].filter(Boolean).join(' · '),
    party: r => r.party || '-',
    hay: r => [r.docNo, r.party, r.nature, r.receiver, r.items, (st_(r, 'GATE_OUT') || {}).gateNo]
  };

  /* ── 3. DISPATCH TO GATE OUTWARD ───────────────────────────────────────────────────────── */
  const dispatchout = {
    label: 'Dispatch to Gate Outward', color: '#ff2d55', noun: 'vehicles', one: 'Dharam Kanta slip', head: 'Vehicle / DK',
    about: 'DK → Quick Pack → Slip → Out DK → Tempo Bill → Triplicate → Gate Out → Receiving',
    info: r => [['Vehicle', r.vehicle || '-'], ['Dharam Kanta slip', r.dkNo], ['Gate', gateName(r.gate)], ['Tare', num((st_(r, 'DK') || {}).tare) + ' Kg'],
      ['Dispatch entry', (r.dispNo || '-') + (r.outwardNo ? ' · ' + r.outwardNo : '')], ['Party', r.party || '-']],
    steps: [
      { code: 'DK', label: 'DK No.', doer: 'Gate guard', read: r => { const s = st_(r, 'DK');
          return { st: 'done', at: tim(s.at), by: s.by, lines: ['Slip ' + r.dkNo + ' · Tare ' + num(s.tare) + ' Kg'] }; } },
      { code: 'QUICK_PACK', label: 'Quick Pack', doer: 'Packing', read: r => { const s = st_(r, 'QUICK_PACK');
          if (!s || s.na) return { st: 'na', lines: ['No slip of this trip came from a Quick Pack'] };
          return { st: 'done', at: tim(s.at), by: s.by, lines: [s.n + ' of ' + s.of + ' slip(s) made from a Quick Pack'] }; } },
      { code: 'SLIP', label: 'Packing Slip', doer: 'Packing', read: r => {
          const L = st_(r, 'SLIP') || {}, slips = L.slips || [], waste = L.waste || [];
          const items = slips.map(x => ({ at: tim(x.at), by: x.by, txt: 'Packing slip ' + x.no + ' · ' + (x.party || '-') + (x.to ? ' → ' + x.to : '') + ' · ' + num(x.qty) + ' packs · ' + num(x.weight) + ' Kg' }))
            .concat(waste.map(x => ({ at: tim(x.at), by: x.by, txt: 'Waste Sale ' + x.no + ' · ' + (x.party || '-') + ' · ' + num(x.kg) + ' Kg' }))).sort((a, b) => a.at - b.at);
          const last = items.length ? items[items.length - 1] : null, out = st_(r, 'OUT_DK');
          const lines = items.length ? [items.length + ' slip' + (items.length === 1 ? '' : 's') + ' / bill' + (items.length === 1 ? '' : 's')] : [];
          if (out && !items.length) return { st: 'na', lines: ['Nothing booked on this trip'], items };
          if (out) return { st: 'done', at: last.at, by: [...new Set(items.map(x => x.by).filter(Boolean))].join(', '), lines, items };
          return { st: 'wait', running: !!items.length, lines: items.length ? lines.concat(['Last at ' + fmt(last.at)]) : [], items }; } },
      { code: 'OUT_DK', label: 'Out DK', doer: 'Gate guard', read: r => { const s = st_(r, 'OUT_DK');
          if (!s) return { st: 'wait' };
          const ap = s.approval === 'PENDING' ? 'approval waiting' : s.approval === 'APPROVED' ? 'approved' : s.approval === 'REJECTED' ? 'approval REJECTED' : '';
          const ls = [(r.dispNo || '') + (r.outwardNo ? ' · ' + r.outwardNo : '') + ' · Gross ' + num(s.gross) + ' · Net ' + num(s.net) + ' Kg' + (s.diff != null ? ' · Diff ' + num(s.diff) + ' Kg' : '') + (ap ? ' · ' + ap : '')];
          if (s.approval === 'REJECTED') return { st: 'rej', at: tim(s.at), by: s.by, lines: ls };
          return { st: 'done', at: tim(s.at), by: s.by, lines: ls }; } },
      { code: 'TEMPO_BILL', label: 'Tempo Bill Generate?', doer: 'Packing Incharge', read: r => { const s = st_(r, 'TEMPO_BILL');
          if (s && s.self) return { st: 'na', lines: ['Own vehicle: no Tempo Bill'] };
          if (s && s.billNo) return { st: 'done', at: tim(s.at), lines: ['YES · ' + s.billNo] };
          return { st: 'wait', lines: [st_(r, 'OUT_DK') ? 'NO bill generated yet' : 'Not yet'] }; } },
      { code: 'TRIPLICATE', label: 'Triplicate', doer: 'Packing Incharge', read: r => { const s = st_(r, 'TRIPLICATE');
          if (!s) return { st: 'wait', lines: ['No packing slip yet'] };
          if (s.built >= s.total) return { st: 'done', lines: ['All ' + s.total + ' slip(s) have their Triplicate copy'] };
          return { st: 'wait', lines: [s.built + ' of ' + s.total + ' Triplicate copies built'] }; } },
      { code: 'GATE_OUT', label: 'Gate Out No.', doer: 'Gate guard', read: r => { const s = st_(r, 'GATE_OUT');
          return s ? { st: 'done', at: tim(s.at), by: s.by, lines: [[s.outwardNo, s.gateNo].filter(Boolean).join(' · ')].filter(Boolean) } : { st: 'wait' }; } },
      { code: 'RECEIVING', label: 'Receiving Copy', doer: 'Packing Incharge', read: r => { const s = st_(r, 'RECEIVING');
          if (!s) return { st: 'wait', lines: ['No packing slip yet'] };
          if (s.verified >= s.total) return { st: 'done', at: tim(s.at), by: s.by, lines: ['All ' + s.total + ' slip(s) received and verified'] };
          return { st: 'wait', lines: [s.verified + ' of ' + s.total + ' slip(s) verified'] }; } }
    ],
    title: r => r.vehicle || '-',
    sub: r => ['DK ' + r.dkNo, gateName(r.gate), r.dispNo ? 'Dispatch ' + r.dispNo : ''].filter(Boolean).join(' · '),
    party: r => r.party || 'No slip yet',
    hay: r => { const L = st_(r, 'SLIP') || {}; return [r.vehicle, r.dkNo, r.dispNo, r.outwardNo, r.party].concat((L.slips || []).flatMap(x => [x.no, x.party, x.to, x.by])); }
  };

  /* ── 3b. WASTE SALE OUTWARD (2026-12-25, sql/FMS_TRACKING_WASTE_OUT_MIGRATION.sql) ─────────────────────────────────────
     The Waste Sale vehicles, split out of "Dispatch to Gate Outward": the same report (fmt_dispatch_out, one row per Dharam
     Kanta slip), the page keeps the waste rows here and the others there (isWasteTrip: FLOW_KEEP in fms-tracking.html).
     A trip is WASTE when its Dharam Kanta slip was allotted to Waste Others, or its Out entry was made in Out From Waste Entry
     (WSG), or (an older slip with no allotment) it carries Waste Sale bills and no packing slip.
       DK (Tare) → Waste Sale Bill → Out DK (WSG) → Waste Tempo-Bill → Tempo-Bill Freight → Gate Out */
  const isWasteTrip = r => {
    const L = st_(r, 'SLIP') || {};
    if (r.allot === 'WASTE' || r.dispKind === 'WASTE') return true;
    if (r.allot === 'PACKING' || r.dispKind) return false;
    return !(L.slips || []).length && (L.waste || []).length > 0;
  };
  const wasteBills = r => ((st_(r, 'SLIP') || {}).waste || []);
  const wasteout = {
    label: 'Waste Sale Outward', color: '#8e8e93', noun: 'vehicles', one: 'Dharam Kanta slip', head: 'Vehicle / DK',
    about: 'DK → Waste Sale Bill → Out DK (WSG) → Waste Tempo-Bill → Freight → Gate Out',
    info: r => { const tb = r.wasteTb || {};
      return [['Vehicle', r.vehicle || '-'], ['Dharam Kanta slip', r.dkNo], ['Gate', gateName(r.gate)], ['Tare', num((st_(r, 'DK') || {}).tare) + ' Kg'],
        ['Waste Sale bills', wasteBills(r).map(x => x.no).join(', ') || 'None yet'], ['Party', [...new Set(wasteBills(r).map(x => x.party).filter(Boolean))].join(', ') || r.party || '-'],
        ['Out From Waste Entry', r.dispNo || 'Not at the gate yet'], ['Waste Tempo-Bill', tb.billNo ? tb.billNo + (tb.cancelled ? ' (cancelled)' : '') : 'Not made yet']]; },
    steps: [
      { code: 'DK', label: 'Dharam Kanta (Tare)', doer: 'Gate guard', read: r => { const s = st_(r, 'DK');
          return { st: 'done', at: tim(s.at), by: s.by, lines: ['Slip ' + r.dkNo + ' · Tare ' + num(s.tare) + ' Kg' + (r.allot === 'WASTE' ? ' · allotted to Waste' : '')] }; } },
      { code: 'WASTE_BILL', label: 'Waste Sale Bill', doer: 'Waste Sale', read: r => {
          const items = wasteBills(r).map(x => ({ at: tim(x.at), by: x.by, txt: 'Waste Sale ' + x.no + ' · ' + (x.party || '-') + ' · ' + num(x.kg) + ' Kg' })).sort((a, b) => a.at - b.at);
          const last = items.length ? items[items.length - 1] : null, out = st_(r, 'OUT_DK');
          const lines = items.length ? [items.length + ' bill' + (items.length === 1 ? '' : 's') + ' · ' + num(wasteBills(r).reduce((t, x) => t + (Number(x.kg) || 0), 0)) + ' Kg'] : [];
          if (out && !items.length) return { st: 'na', lines: ['No Waste Sale bill on this trip'], items };
          if (out) return { st: 'done', at: last.at, by: [...new Set(items.map(x => x.by).filter(Boolean))].join(', '), lines, items };
          return { st: 'wait', running: !!items.length, lines: items.length ? lines.concat(['Last at ' + fmt(last.at)]) : ['No bill yet'], items }; } },
      { code: 'OUT_DK', label: 'Out DK (WSG)', doer: 'Gate guard', read: r => { const s = st_(r, 'OUT_DK');
          if (!s) return { st: 'wait', lines: ['Not weighed out at the gate yet (Out From Waste Entry)'] };
          const ap = s.approval === 'PENDING' ? 'approval waiting' : s.approval === 'APPROVED' ? 'approved' : s.approval === 'REJECTED' ? 'approval REJECTED' : '';
          const ls = [(r.dispNo || '') + ' · Gross ' + num(s.gross) + ' · Net ' + num(s.net) + ' Kg' + (s.diff != null ? ' · Diff ' + num(s.diff) + ' Kg' : '') + (ap ? ' · ' + ap : '')];
          if (s.approval === 'REJECTED') return { st: 'rej', at: tim(s.at), by: s.by, lines: ls };
          if (s.approval === 'PENDING') return { st: 'wait', running: true, lines: ls };
          return { st: 'done', at: tim(s.at), by: s.by, lines: ls }; } },
      { code: 'WASTE_TB', label: 'Waste Tempo-Bill', doer: 'Waste Sale', read: r => { const tb = r.wasteTb;
          if (r.self) return { st: 'na', lines: ['Own vehicle: no Tempo-Bill'] };
          if (tb && tb.billNo && !tb.cancelled) return { st: 'done', at: tim(tb.at), by: String(tb.by || '').replace(/^AUTO · /, ''),
            lines: [tb.billNo + (tb.auto ? ' · saved automatically' : '') + (tb.rev ? ' · revised ' + tb.rev + 'x' : '') + (tb.diff != null && Math.abs(Number(tb.diff)) > 25 ? ' · WEIGHT DIFFERENCE ' + num(tb.diff) + ' Kg' : '')] };
          if (tb && tb.cancelled) return { st: 'wait', lines: [tb.billNo + ' was cancelled' + (tb.cancelReason ? ': ' + tb.cancelReason : '') + '; a new bill is made when the trip closes again'] };
          return { st: 'wait', lines: [st_(r, 'OUT_DK') ? 'Made by itself once the trip closes (Kanta Gross in + a bill)' : 'After the Out DK'] }; } },
      { code: 'WASTE_FREIGHT', label: 'Tempo-Bill Freight', doer: 'Waste Sale', read: r => { const tb = r.wasteTb;
          if (r.self) return { st: 'na', lines: ['Own vehicle'] };
          if (!tb || !tb.billNo || tb.cancelled) return { st: 'wait', lines: ['After the Waste Tempo-Bill'] };
          const b = String(tb.freightBasis || '').toUpperCase();
          if (!b || b === 'PENDING') return { st: 'wait', lines: ['Freight not entered yet (WasteEntry › Tempo-Bill)'] };
          if (b === 'NONE') return { st: 'done', at: tim(tb.freightAt), by: tb.freightBy, lines: ['No freight'] };
          return { st: 'done', at: tim(tb.freightAt), by: tb.freightBy, lines: [(b === 'PER_KG' ? 'Rs ' + num(tb.freightRate) + ' per Kg' : 'Fixed') + ' · Rs ' + num(tb.freight)] }; } },
      { code: 'GATE_OUT', label: 'Gate Out', doer: 'Gate guard', read: r => { const s = st_(r, 'GATE_OUT');
          return s ? { st: 'done', at: tim(s.at), by: s.by, lines: [[s.gateNo].filter(Boolean).join(' · ')].filter(Boolean) } : { st: 'wait' }; } }
    ],
    title: r => r.vehicle || '-',
    sub: r => ['DK ' + r.dkNo, gateName(r.gate), r.dispNo ? r.dispNo : '', (r.wasteTb || {}).billNo || ''].filter(Boolean).join(' · '),
    party: r => [...new Set(wasteBills(r).map(x => x.party).filter(Boolean))].join(', ') || 'No bill yet',
    hay: r => [r.vehicle, r.dkNo, r.dispNo, (r.wasteTb || {}).billNo, r.party].concat(wasteBills(r).flatMap(x => [x.no, x.party, x.by]))
  };
  G.isWasteTrip = isWasteTrip;

  /* ── 4. VISITOR ────────────────────────────────────────────────────────────────────────── */
  const visitor = {
    label: 'Visitor', color: '#a2845e', noun: 'visitors', one: 'visitor entry', head: 'Visitor No.', about: 'Visitor in → Approver → Gate Out',
    info: r => [['Vis-In No.', r.visNo || '-'], ['Visitor', r.name || '-'], ['Firm', r.firm || '-'], ['Whom to meet', r.host || '-'], ['Persons', r.persons || '-'], ['Type', r.type || '-'], ['Vehicle', r.vehicle || '-'], ['Gate', gateName(r.gate)]],
    steps: [
      { code: 'VIS_IN', label: 'Visitor In', doer: 'Gate guard', read: r => { const s = st_(r, 'VIS_IN');
          return { st: 'done', at: tim(s.at), by: s.by, lines: [r.visNo + (r.name ? ' · ' + r.name : '') + (r.persons ? ' · ' + r.persons + ' person(s)' : '')] }; } },
      { code: 'APPR', label: 'Approver Done', doer: 'Approver', read: r => approval(st_(r, 'APPR'), r.host || 'Approver') },
      { code: 'GATE_OUT', label: 'Gate Out', doer: 'Gate guard', read: r => { const s = st_(r, 'GATE_OUT');
          return s ? { st: 'done', at: tim(s.at), by: s.by, lines: s.remarks ? ['Remarks: ' + s.remarks] : [] } : { st: 'wait' }; } }
    ],
    title: r => r.visNo || '-',
    sub: r => [r.type, r.host ? 'To meet ' + r.host : '', r.persons ? r.persons + ' person(s)' : '', gateName(r.gate)].filter(Boolean).join(' · '),
    party: r => [r.name, r.firm].filter(Boolean).join(' · ') || '-',
    hay: r => [r.visNo, r.name, r.firm, r.host, r.vehicle, r.type]
  };

  /* ── 5. RETURNABLE ─────────────────────────────────────────────────────────────────────── */
  // the latest promised date of the Follow-ups moves the planned time of the return (fuLatest = fms-followup.js)
  const latestPromise = r => (typeof fuLatest === 'function' ? fuLatest('returnable', r) : null);
  const returnable = {
    label: 'Store Out to Return Inward', color: '#5ac8fa', noun: 'returnables', one: 'returnable outward', head: 'Outward No.',
    about: 'Outward → Target Return → Follow-up → Gate Inward → Unloader → Store Bill',
    info: r => [['Outward No.', r.docNo || '-'], ['Store', r.store || '-'], ['Party', r.party || '-'], ['Nature of Dispatch', r.nature || '-'], ['Items', r.items || '-'],
      ['Quantity sent', num(r.outQty)], ['Target Return', r.target ? dmy(r.target) : 'Not set'], ['Latest promise', (latestPromise(r) ? dmy(latestPromise(r)) : '-')],
      ['Gate Inward', (st_(r, 'GATE_IN') || {}).gateNo || 'Not back yet']],
    steps: [
      { code: 'OUTWARD', label: 'Outward', doer: 'Store', read: r => { const s = st_(r, 'OUTWARD');
          return { st: 'done', at: tim(s.at), by: s.by, lines: [(s.docNo || '') + (r.nature ? ' · ' + r.nature : '') + (r.party ? ' · ' + r.party : '')] }; } },
      { code: 'TARGET', label: 'Target Return', doer: 'Store', read: r => { const s = st_(r, 'TARGET');
          if (!s) return { st: 'wait', lines: ['No target return date on the outward'] };
          return { st: 'done', at: tim(st_(r, 'OUTWARD').at), lines: ['Target return ' + dmy(s.date)] }; } },
      { code: 'REVISE', label: 'Follow-up Revise Dates', doer: 'Store', read: r => (typeof fuReviseStep === 'function' ? fuReviseStep('returnable', r) : { st: 'info' }) },
      { code: 'GATE_IN', label: 'Gate Inward No.', doer: 'Gate guard', read: r => { const s = st_(r, 'GATE_IN'), t = st_(r, 'TARGET');
          const lp = latestPromise(r), planAt = lp ? dateEnd(lp) : t ? dateEnd(t.date) : null;
          if (!s) return { st: 'wait', planAt, lines: [planAt ? (lp ? 'Promised back by ' + dmy(lp) : 'Target return ' + dmy(t.date)) : 'Not back yet'] };
          return { st: 'done', at: tim(s.at), by: s.by, planAt, lines: [s.gateNo + ' · ' + gateName(s.gate)] }; } },
      { code: 'UNLOADER', label: 'Unloader', doer: 'Unloader', read: r => unloader(r) },
      { code: 'STORE', label: 'Store Bill Entry', doer: 'Store', read: r => { const s = st_(r, 'STORE');
          if (!s) return { st: 'wait' };
          const part = r.outQty && Number(s.qty) < Number(r.outQty);
          return { st: part ? 'wait' : 'done', at: tim(s.at), lines: [(s.docNo || 'Store entry') + ' · received ' + num(s.qty) + ' of ' + num(r.outQty) + (part ? ' (part)' : '')] }; } }
    ],
    title: r => r.docNo || '-',
    sub: r => [r.store, r.nature, r.target ? 'Target ' + dmy(r.target) : 'No target date'].filter(Boolean).join(' · '),
    party: r => r.party || '-',
    hay: r => [r.docNo, r.party, r.nature, r.items]
  };

  /* ── 6. STORE TRANSFER (2026-12-17, sql/FMS_TRACKING_STORE_TRANSFER_MIGRATION.sql → fmt_store_transfer) ───────────────────────────
     One row per Store Inter-Transfer from Store X to Store Y (store-transfer.html + the gates' Transfer), every step from the records:
       Store Outward (TF/OUT, store X) → Gate Out (TRN, gate X) → Gate In (RCV, gate Y) → Store Inward (TF/IN, store Y)
     and, as information, when the vehicle left the receiving gate. The four places are joined by the Store Gate Pass No. (the TF/OUT number).
     A step not done yet is the one the row waits at; a Transfer received short shows the short quantity; a cancelled Outward = Cancelled row. */
  const sName = s => s === 'STORE 1' ? 'Store 1' : s === 'STORE 2' ? 'Store 2' : (s || '?');
  const route = r => sName(r.fromStore) + ' → ' + sName(r.toStore);
  const lineTxt = l => (l.item || '-') + ' · ' + num(l.qty) + (l.uom ? ' ' + l.uom : '') + (l.wt ? ' · ' + num(l.wt) + ' Kg' : '') + (l.lot ? ' · Lot ' + l.lot : '');
  const itemsOf = (lines, at, by) => (lines || []).map(l => ({ at: tim(at), by, txt: lineTxt(l) }));
  const stransfer = {
    label: 'Store Transfer', color: '#ff9500', noun: 'transfers', one: 'store transfer', head: 'Transfer No.',
    about: 'Store X Outward → Gate Out → Gate In → Store Y Inward',
    chips: { all: 'All', list: null, label: 'Route', of: r => route(r) },
    info: r => [['Transfer No. (Store Gate Pass)', r.ref || '-'], ['From → To', route(r)], ['Status', r.status || '-'], ['Invoice No.', r.invoice || '-'],
      ['Items sent', (r.outLines || []).map(lineTxt).join(' | ') || '-'], ['Quantity sent / received', num(r.sentQty) + ' / ' + (r.recvQty == null ? 'not received yet' : num(r.recvQty))],
      ['Transport / Vehicle', [r.transport, r.vehicle].filter(Boolean).join(' · ') || '-'], ['Driver / Person', r.driver || '-'], ['Receiver (named at Send)', r.receiver || '-'],
      ['Gate Out (TRN)', (st_(r, 'gateOut') || {}).no || 'Not out yet'], ['Gate In (RCV)', (st_(r, 'gateIn') || {}).no || 'Not at the gate yet'],
      ['Store Inward (Receive)', (st_(r, 'storeIn') || {}).no || 'Not received yet']].concat(r.remarks ? [['Remarks', r.remarks]] : []),
    steps: [
      { code: 'TF_OUT', label: 'Store Outward (Send)', doer: 'Sending store', read: r => { const s = st_(r, 'outward');
          if (!s) return { st: 'na', lines: ['No Store Outward on record for this gate entry'] };
          return { st: 'done', at: tim(s.at), by: s.by, lines: [(s.no || '') + ' · ' + route(r) + (r.cancelled ? ' · CANCELLED' + (s.cancelNote ? ': ' + String(s.cancelNote).replace(/^CANCELLED:?\s*/i, '') : '') : '')], items: itemsOf(r.outLines, s.at, s.by) }; } },
      { code: 'GATE_OUT', label: 'Gate Out (sending gate)', doer: 'Gate guard', read: r => { const s = st_(r, 'gateOut');
          if (!s) return { st: 'wait', lines: ['The vehicle has not gone out of ' + gateName(r.fromGate) + ' yet'] };
          return { st: 'done', at: tim(s.at), by: s.by || s.guard, lines: [(s.no || '') + ' · ' + gateName(s.gate || r.fromGate) + (s.vehicle && s.vehicle !== 'N/A' ? ' · ' + s.vehicle : '') + (s.driver ? ' · ' + s.driver : '')] }; } },
      { code: 'GATE_IN', label: 'Gate In (receiving gate)', doer: 'Gate guard', read: r => { const s = st_(r, 'gateIn');
          if (!s) return { st: 'wait', lines: [st_(r, 'gateOut') ? 'On the way to ' + gateName(r.toGate) : 'Not sent yet'] };
          return { st: 'done', at: tim(s.at), by: s.guard, lines: [(s.no || '') + ' · ' + gateName(s.gate || r.toGate)] }; } },
      { code: 'STORE_IN', label: 'Store Inward (Receive)', doer: 'Receiving store', read: r => { const s = st_(r, 'storeIn');
          if (!s) return { st: 'wait', lines: [st_(r, 'gateIn') ? 'At ' + gateName(r.toGate) + ': ' + sName(r.toStore) + ' can Receive it now' : sName(r.toStore) + ' receives it after the gate-in'] };
          if (s.cancelled) return { st: 'rej', at: tim(s.at), by: s.by, lines: [(s.no || '') + ' · Receipt CANCELLED'] };
          const short = r.sentQty != null && r.recvQty != null ? Number(r.sentQty) - Number(r.recvQty) : 0;
          const ls = [(s.no || '') + ' · received ' + num(r.recvQty) + ' of ' + num(r.sentQty) + (short > 0 ? ' · SHORT ' + num(short) : short < 0 ? ' · EXCESS ' + num(-short) : '')];
          if (s.remarks) ls.push(s.remarks);
          return { st: 'done', at: tim(s.at), by: s.by, lines: ls, items: itemsOf(r.inLines, s.at, s.by) }; } },
      { code: 'GATE_Y_OUT', label: 'Vehicle left the receiving gate', doer: 'Gate guard', read: r => { const s = st_(r, 'gateIn');
          if (!s) return { st: 'na' };
          return s.outAt ? { st: 'info', at: tim(s.outAt), by: s.outGuard, lines: ['Left ' + gateName(s.gate || r.toGate)] } : { st: 'info', lines: ['Still inside ' + gateName(s.gate || r.toGate)] }; } }
    ],
    title: r => r.ref || (st_(r, 'outward') || {}).no || (st_(r, 'gateOut') || {}).no || '-',
    sub: r => [route(r), r.status, (r.outLines || []).slice(0, 2).map(l => l.item).filter(Boolean).join(', ') + ((r.outLines || []).length > 2 ? ' +' + ((r.outLines || []).length - 2) : ''), r.sentQty != null ? 'Qty ' + num(r.sentQty) : ''].filter(Boolean).join(' · '),
    party: r => 'To ' + sName(r.toStore) + (r.receiver ? ' · ' + r.receiver : ''),
    hay: r => [r.ref, r.invoice, r.receiver, r.vehicle, r.transport, r.driver, r.party, r.status, route(r), (r.outLines || []).map(l => l.item).join(' '),
      (st_(r, 'gateOut') || {}).no, (st_(r, 'gateIn') || {}).no, (st_(r, 'storeIn') || {}).no]
  };

  /* ── 8. HOUSE KEEPING (2026-12-29, sql/FMS_TRACKING_HOUSEKEEPING_MIGRATION.sql = fmt_housekeeping; the app is housekeeping.html) ───────────────
     Complaint Raised -> Host Accept (+ the Host's Target Date & Time) -> Work Finished (planned = that Target) -> User Rating (= Confirmed).
     A complaint the user sent back is waiting at Work Finished again. Unit = Unit-1 / Unit-2 (the page's Unit box). */
  const hkWho = (r, d) => r.host || d;
  const housekeeping = {
    label: 'House Keeping', color: '#10b981', noun: 'complaints', one: 'House Keeping complaint', head: 'Complaint No.', about: 'Complaint → Host Accept & Target → Work Finished → User Rating',
    info: r => [['Complaint No.', r.no || '-'], ['Unit', r.unit || '-'], ['Area', r.area || '-'], ['Details', r.details || '-'], ['Raised by', r.raisedBy || '-'], ['Host', r.host || 'Not accepted yet'],
      ['Host Target', r.target ? fmt(tim(r.target)) : '-'], ['Rating', r.rating ? r.rating + ' / 5' : '-'], ['Days late (Host)', r.delayDays == null ? '-' : String(r.delayDays)], ['Sent back', r.sentBack ? r.sentBack + ' time(s)' + (r.sentBackReason ? ': ' + r.sentBackReason : '') : '-'],
      ['Old Complaint No.', r.legacyNo || '-']],
    steps: [
      { code: 'RAISED', label: 'Complaint Raised', doer: 'User', read: r => { const s = st_(r, 'RAISED');
          return { st: 'done', at: tim(s.at), by: s.by, lines: [(r.area || '') + (r.details ? ' · ' + String(r.details).slice(0, 80) : '')].filter(Boolean) }; } },
      { code: 'ACCEPT', label: 'Host Accept & Target', doer: 'Host', read: r => { const s = st_(r, 'ACCEPT');
          if (!s) return { st: 'wait', who: 'House Keeping Host', lines: ['Waiting for the Host to Accept and set the Target Date & Time'] };
          return { st: 'done', at: tim(s.at), by: s.by, lines: ['Target ' + fmt(tim(s.target))] }; } },
      { code: 'FINISH', label: 'Work Finished', doer: 'Host', read: r => { const s = st_(r, 'FINISH'), a = st_(r, 'ACCEPT'), planAt = a && a.target ? tim(a.target) : null;
          if (!s) return { st: 'wait', planAt, who: hkWho(r, 'House Keeping Host'), lines: [a ? 'Target ' + fmt(tim(a.target)) + (r.sentBack ? ' · sent back ' + r.sentBack + ' time(s)' + (r.sentBackReason ? ': ' + r.sentBackReason : '') : '') : 'Not accepted yet'] };
          return { st: 'done', at: tim(s.at), by: s.by, planAt, lines: [r.delayDays ? r.delayDays + ' day(s) late' : 'On time'] }; } },
      { code: 'CONFIRM', label: 'User Rating', doer: 'User', read: r => { const s = st_(r, 'CONFIRM');
          if (!s) return { st: 'wait', who: r.raisedBy || 'User', lines: ['Waiting for the user to rate the work (or send it back)'] };
          return { st: 'done', at: tim(s.at), by: s.by, lines: ['Rating ' + (s.rating || '-') + ' / 5 · Confirmed'] }; } }
    ],
    title: r => r.no || '-',
    sub: r => [r.unit, r.area, r.host ? 'Host ' + r.host : ''].filter(Boolean).join(' · '),
    party: r => r.raisedBy || '-',
    hay: r => [r.no, r.legacyNo, r.area, r.details, r.raisedBy, r.host, r.unit]
  };

  G.flows = { ginward, storeout, dispatchout, wasteout, visitor, returnable, stransfer, housekeeping };
  G.tat = {
    ginward:     { IN_KANTA: 1, APPR: 1, UNLOADER: 2, STORE: 4, CHALLAN: 24, OUT_TARE: 2, GATE_OUT: 1 },
    storeout:    { GATE_OUT: 2 },
    dispatchout: { QUICK_PACK: 2, SLIP: 6, OUT_DK: 2, TEMPO_BILL: 24, TRIPLICATE: 2, GATE_OUT: 1, RECEIVING: 168 },
    wasteout:    { WASTE_BILL: 6, OUT_DK: 2, WASTE_TB: 2, WASTE_FREIGHT: 24, GATE_OUT: 1 },
    visitor:     { APPR: 1, GATE_OUT: 4 },
    returnable:  { TARGET: 24, REVISE: 0, GATE_IN: 720, UNLOADER: 2, STORE: 4 },
    stransfer:   { GATE_OUT: 2, GATE_IN: 8, STORE_IN: 4 },
    housekeeping: { ACCEPT: 4, FINISH: 24, CONFIRM: 24 }
  };
})(window.FMS_GATE = window.FMS_GATE || {});
