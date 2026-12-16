/* ═══════════════════════════════════════════════════════════════════════
   WORKFLOW CATALOG   (window.WF_CATALOG)                           2026-12-16
   The ERP's business workflows as DATA, the starting content of the Workflow Slides (sop.html#flows, workflow-deck.js).
   The Admin can add any of them to a deck ("Add slides › ERP workflows") and then edit the copy freely; nothing here is
   read at presentation time, a deck keeps its own copy.
   A workflow:  { key, group, title, about, lanes:[names], steps:[ { id, label, lane, desc, tat, kind, next } ] }
     lane  = who does it (one of lanes, drawn as a swimlane when the workflow has lanes)
     kind  = 'start' | 'step' | 'decision' | 'auto' | 'end'      (default 'step'; 'auto' = the system does it)
     next  = ids of the steps that follow: 'b' | ['b', 'c'] | [['b','Yes'], ['c','No']]. Left out = the step written next.
     tat   = the time it should take, as text ("4 h", "same day")
   To add a workflow: one more object in FLOWS below (keep ids short and unique inside the workflow). The FMS step flows
   (Inward, Dispatch, the complaint flows ...) are NOT written here: they are read live from FMS Tracking when the Admin
   uses "Add slides › FMS flows (live)", so a new FMS step shows up there by itself.
   ═══════════════════════════════════════════════════════════════════════ */
(function (W) {
  'use strict';
  const S = (id, label, lane, desc, o) => Object.assign({ id, label, lane: lane || '', desc: desc || '' }, o || {});
  const FLOWS = [
    /* ── Big picture ── */
    { key: 'overview', group: 'Big picture', title: 'Order to Dispatch · the big picture',
      about: 'From a buyer\'s order to the vehicle leaving the gate.', lanes: ['Sales', 'Production', 'Store / Purchase', 'Packing', 'Gate', 'Accounts'],
      steps: [
        S('o1', 'Order Form', 'Sales', 'Order taken: party, product, quantity, delivery.', { kind: 'start' }),
        S('o2', 'Lot Card / Printing Lot', 'Production', 'Lot card made from the order: designs, colours, chemicals, packing.'),
        S('o3', 'Trims & Packing Material', 'Store / Purchase', 'Bags, trims and yarn needed for the order; PR raised for what is short.'),
        S('o4', 'Production', 'Production', 'Printing, washing and finishing as per the lot card.'),
        S('o5', 'Packing Slip', 'Packing', 'Goods packed against the order; packing slip made (Original / Duplicate / Triplicate).'),
        S('o6', 'Verify & Save Rates', 'Accounts', 'Slip verified, rates and invoice no. saved.'),
        S('o7', 'Dispatch at the Gate', 'Gate', 'Dharam Kanta weighing, approval, gate pass.'),
        S('o8', 'Tempo Bill & Receiving', 'Accounts', 'Freight bill of the trip; receiving copy checked.', { kind: 'end' })
      ] },

    /* ── Purchase & Store ── */
    { key: 'p2p', group: 'Purchase & Store', title: 'Purchase Requirement to Payment',
      about: 'PR → vendor quotes → PO → MD approval → material → bill check.', lanes: ['Requester', 'Purchaser', 'MD', 'Store', 'Accounts'],
      steps: [
        S('a1', 'Purchase Requirement (PR)', 'Requester', 'Items, quantity, required-by date and machine; signed with own PIN.', { kind: 'start' }),
        S('a2', 'Vendor Info', 'Purchaser', 'Quotes of vendors, rates, PO type (Standard / FOC / OPEN).', { tat: '24 h' }),
        S('a3', 'PO Generated', 'Purchaser', 'One PO per vendor and type, numbered by the server.', { tat: '24 h' }),
        S('a4', 'MD Approval?', 'MD', 'MD checks rates and total on the mobile approval app.', { kind: 'decision', next: [['a5', 'Approved'], ['a2', 'Changes needed']] }),
        S('a5', 'Sent to Vendor', 'Purchaser', 'Approved PO sent to the vendor; follow-up dates tracked.', { tat: '12 h' }),
        S('a6', 'Material at the Gate', 'Store', 'Gate entry, approval, unloading (see Gate Inward).'),
        S('a7', 'Store Inward Entry', 'Store', 'Bill booked against the PO; received quantity updates the PO and PR.'),
        S('a8', 'Bill Check', 'Accounts', 'GM → EA → MD-1 → Accounts check; Debit Note when needed.'),
        S('a9', 'Payment', 'Accounts', 'Bill paid after the check is complete.', { kind: 'end' })
      ] },
    { key: 'fieldboy', group: 'Purchase & Store', title: 'Field Boy purchase (bought over the counter)',
      about: 'Item photo, rate and approval by the requester, in rounds.', lanes: ['Requester', 'Field Boy', 'Store'],
      steps: [
        S('f1', 'PR for a Field Boy item', 'Requester', 'Purchaser FIELD BOY; reference photos can be added.', { kind: 'start' }),
        S('f2', 'Buys the item', 'Field Boy', 'Delivery date within 2 office hours; item photo, rate, supplier, bill basis.'),
        S('f3', 'Send for Approval', 'Field Boy', 'Each round saved at once; score goes down for late hours.'),
        S('f4', 'Requester approves?', 'Requester', 'Approve each item or send it back with a reason (own PIN).', { kind: 'decision', next: [['f5', 'Approved'], ['f2', 'Sent back']] }),
        S('f5', 'Store receives', 'Store', 'Store receives approved items only; Inward booked against the round.'),
        S('f6', 'Receipt confirmed', 'Requester', 'Requester confirms quality, quantity and a photo.', { kind: 'end' })
      ] },
    { key: 'inward', group: 'Purchase & Store', title: 'Gate Inward · material arrives',
      about: 'Gate entry → approval → Unloader → Store entry → Gate Out.', lanes: ['Gate guard', 'Approver', 'Unloader', 'Store'],
      steps: [
        S('g1', 'Gate Inward entry', 'Gate guard', 'Party, PO / PR, vehicle (RTO checked), bill and item photos; Dharam Kanta gross if weighed.', { kind: 'start' }),
        S('g2', 'Approval?', 'Approver', 'Chosen at the gate; decides on the launcher with own PIN. Picks the Unloader and Gate Out Required.', { kind: 'decision', next: [['g3', 'Approved'], ['g9', 'Rejected']] }),
        S('g3', 'Allow Unloading', 'Gate guard', 'Vehicle goes inside; unloading starts.'),
        S('g4', 'Unloader photos', 'Unloader', 'Original invoice and item photos uploaded with own PIN; FOC or Payable chosen.'),
        S('g5', 'Store Inward entry', 'Store', 'Gate Entry No. fetched into the Inward form and booked (Inward / Inward NB).'),
        S('g6', 'Out Tare', 'Gate guard', 'Empty vehicle weighed; Gate Out.'),
        S('g7', 'Gate Out', 'Gate guard', 'Vehicle leaves; the entry is closed.', { kind: 'end', next: [] }),
        S('g9', 'Sent back', 'Gate guard', 'Vehicle sent back with the reason.', { kind: 'end', next: [] })
      ] },
    { key: 'billcheck', group: 'Purchase & Store', title: 'Bill Check pipeline',
      about: 'Every Store bill is checked step by step before it is paid.', lanes: ['Store', 'GM', 'EA', 'MD-1', 'Accounts'],
      steps: [
        S('b1', 'Store bill saved', 'Store', 'Supplier copy PDF made; value checks and reasons recorded.', { kind: 'start' }),
        S('b2', 'GM check', 'GM', 'OKAY / HOLD; signs the Accountant Copy.'),
        S('b3', 'EA check', 'EA', 'OKAY / HOLD; can raise a Debit Note.'),
        S('b4', 'MD-1 check', 'MD-1', 'OKAY / HOLD / DEBIT; signs the copy.'),
        S('b5', 'Debit Note?', 'MD-1', 'Short quantity or rate difference raises a Debit Note.', { kind: 'decision', next: [['b6', 'Raised'], ['b7', 'None']] }),
        S('b6', 'Party Consent', 'Accounts', 'Accountant verifies the Debit Note with proof and the party\'s consent.'),
        S('b7', 'Accounts check', 'Accounts', 'Actual Invoice No. entered; OKAY.'),
        S('b8', 'Print Accountant Copy', 'Accounts', 'Printed with own PIN; a second print is marked DUPLICATE.', { kind: 'end' })
      ] },
    { key: 'issue', group: 'Purchase & Store', title: 'Issue to Production',
      about: 'Store 1 / Store 2 Issue with the Issue Supervisor.', lanes: ['Store', 'Issue Supervisor', 'Auditor'],
      steps: [
        S('i1', 'Issue request', 'Store', 'Items, lot, machine; sent for approval with own PIN.', { kind: 'start' }),
        S('i2', 'Supervisor approves?', 'Issue Supervisor', 'Ticks each item, takes photos, signs with own PIN.', { kind: 'decision', next: [['i3', 'Approved'], ['i1', 'Rejected: correct and resend']] }),
        S('i3', 'Issue posted', 'Store', 'Stock re-checked, issue number given by the server, PDF made.', { kind: 'auto' }),
        S('i4', 'Stock Auditor check', 'Auditor', 'Issue Bill Check step 1.'),
        S('i5', 'Authority sign', 'Auditor', 'Issue Bill Check step 2.', { kind: 'end' })
      ] },
    { key: 'outward', group: 'Purchase & Store', title: 'Store Outward and Out From Store',
      about: 'A Store Outward leaves the gate against its Store Gate Pass.', lanes: ['Store', 'Gate guard'],
      steps: [
        S('x1', 'Store Outward entry', 'Store', 'Party, items, nature of dispatch; Receiver Copy with barcode / QR.', { kind: 'start' }),
        S('x2', 'Bill check (SA / AUTH)', 'Store', 'Outward bill checked like an Issue.'),
        S('x3', 'Out From Store', 'Gate guard', 'Store Gate Pass chosen, Store Bill found by itself, item photo taken.'),
        S('x4', 'Gate Out', 'Gate guard', 'Vehicle leaves; Outward No. in the report.', { kind: 'end' })
      ] },
    { key: 'transfer', group: 'Purchase & Store', title: 'Store Inter-Transfer',
      about: 'Material moves between Store 1 and Store 2 through both gates.', lanes: ['Sending Store', 'Gate (sending)', 'Gate (receiving)', 'Receiving Store'],
      steps: [
        S('t1', 'Send (Outward)', 'Sending Store', 'Invoice No., vehicle, receiver, items; Transfer bill with QR.', { kind: 'start' }),
        S('t2', 'Send to Unit-X', 'Gate (sending)', 'Gate takes a Transfer No. and lets the vehicle go.'),
        S('t3', 'Arriving at the other gate', 'Gate (receiving)', 'Receive No. and arrival photo.'),
        S('t4', 'Receive (Inward NB)', 'Receiving Store', 'Receive only after the gate-in; quantity may be less with a remark.'),
        S('t5', 'Transfer closed', 'Receiving Store', 'Pipeline shows all four steps done.', { kind: 'end' })
      ] },

    /* ── Gates ── */
    { key: 'visitor', group: 'Gates', title: 'Visitor approval',
      about: 'Visitor pass with the host\'s approval.', lanes: ['Gate guard', 'Host'],
      steps: [
        S('v1', 'New visitor entry', 'Gate guard', 'Name, mobile, type (Meeting / Interview / Working), whom to meet.', { kind: 'start' }),
        S('v2', 'Host approves?', 'Host', 'Approves or rejects on the launcher with own PIN.', { kind: 'decision', next: [['v3', 'Approved'], ['v6', 'Rejected']] }),
        S('v3', 'Digital pass', 'Gate guard', 'Pass shown; visitor goes in.'),
        S('v4', 'Existing visitor', 'Gate guard', 'Listed as Inside until the visit ends.'),
        S('v5', 'Out with photo', 'Gate guard', 'Out photo and remarks compulsory.', { kind: 'end', next: [] }),
        S('v6', 'Closed', 'Gate guard', 'Visitor not allowed.', { kind: 'end', next: [] })
      ] },
    { key: 'dispatch', group: 'Gates', title: 'Dispatch at the gate',
      about: 'Dharam Kanta tare → packing slips → gross weight → approval → Gate Out.', lanes: ['Gate guard', 'Packing', 'Approver'],
      steps: [
        S('d1', 'Dharam Kanta (Tare)', 'Gate guard', 'Empty tempo weighed; slip DK-n; vehicle photo from Packing › Vehicles.', { kind: 'start' }),
        S('d2', 'Packing slips', 'Packing', 'Slips saved on that tempo in the ERP; Tempo No. list shows only vehicles with a DK slip.'),
        S('d3', 'Outward Dharam Kanta', 'Gate guard', 'Gross weight and photos on the Dispatch Packing Slip.'),
        S('d4', 'Weight difference?', 'Gate guard', 'Net weight against the packed weight decides if approval is needed.', { kind: 'decision', next: [['d5', 'Over the limit'], ['d6', 'Okay']] }),
        S('d5', 'Group approval', 'Approver', 'Packing Incharge / MD / Admin by the weight band; first decision counts.'),
        S('d6', 'Gate Out', 'Gate guard', 'Green card: the vehicle may go.'),
        S('d7', 'Tempo Bill', 'Packing', 'One bill per DK trip, saved by itself after the grace time.', { kind: 'end' })
      ] },

    /* ── Sales & Packing ── */
    { key: 'packing', group: 'Sales & Packing', title: 'Packing Slip and Verify',
      about: 'From an order to a verified, dispatched packing slip.', lanes: ['Data Entry', 'Packing Incharge', 'Accounts'],
      steps: [
        S('p1', 'Order (sub-orders)', 'Data Entry', 'New Order: party must be in the Party Master; quality must be an active Brand.', { kind: 'start' }),
        S('p2', 'Packing slip request', 'Data Entry', 'Submitted to the Packing Incharge (Data Entry never saves a slip itself).'),
        S('p3', 'Checklist & approve', 'Packing Incharge', 'Every line ticked; Approve saves the slip, or Edit.', { kind: 'decision', next: [['p4', 'Approved'], ['p2', 'Edit']] }),
        S('p4', 'PDF copies', 'Packing Incharge', 'Original, Duplicate; Checked By signed.', { kind: 'auto' }),
        S('p5', 'Verify › Save Rates', 'Accounts', 'Gate pass no., kanta weight and photo filled from the gate; rates, expenses, Triplicate.'),
        S('p6', 'Receiving verification', 'Accounts', 'Receiving attachment and remarks take the slip off the pending list.', { kind: 'end' })
      ] },
    { key: 'waste', group: 'Sales & Packing', title: 'Waste Sale',
      about: 'Scrap sold by weight, with the vehicle through the Dharam Kanta.', lanes: ['Waste Entry', 'Gate guard', 'Accounts'],
      steps: [
        S('w1', 'Waste Sale bill', 'Waste Entry', 'Party, items KG / PCS / LTR, vehicle from the Dharam Kanta slip, gate pass photo.', { kind: 'start' }),
        S('w2', 'Payment status', 'Waste Entry', 'PENDING / PAID / UDHAR with the expected date.', { kind: 'decision', next: [['w3', 'Udhar'], ['w4', 'Paid / pending']] }),
        S('w3', 'Follow-up tasks', 'Accounts', 'An EA task for each employee of the unit on the due date.', { kind: 'auto' }),
        S('w4', 'Out From Waste Entry', 'Gate guard', 'WSG slip: gross weight, photos, approval by weight band.'),
        S('w5', 'Gate Out', 'Gate guard', 'Vehicle leaves.', { kind: 'end' })
      ] },

    /* ── People & Tasks ── */
    { key: 'complaint', group: 'People & Tasks', title: 'Complaint (Machine / Fabric)',
      about: 'Raise, assign, fix, confirm.', lanes: ['User', 'Maintenance / Production Mgr', 'Host', 'Store'],
      steps: [
        S('c1', 'Complaint raised', 'User', 'Machine, unit, description, photo.', { kind: 'start' }),
        S('c2', 'Host assigned', 'Maintenance / Production Mgr', 'Host and expected completion date set.', { tat: '1 h' }),
        S('c3', 'Item needed?', 'Host', 'A spare part or item can be requested from the Store.', { kind: 'decision', next: [['c4', 'Yes'], ['c5', 'No']] }),
        S('c4', 'Request Item', 'Store', 'Store issues it or raises a PR; complaint waits as Pending for Material.'),
        S('c5', 'Mark Completed', 'Host', 'Work done with remarks and photos.'),
        S('c6', 'Maintenance Info', 'Maintenance / Production Mgr', 'Action type, item and live photo (machine complaints).'),
        S('c7', 'User confirms OK?', 'User', 'Closes the complaint, or reopens it.', { kind: 'decision', next: [['c8', 'OK'], ['c2', 'Not resolved']] }),
        S('c8', 'Closed', 'User', 'Status log keeps every move.', { kind: 'end' })
      ] },
    { key: 'leave', group: 'People & Tasks', title: 'Leave approval',
      about: 'Apply, approve step by step, track.', lanes: ['Employee', 'Approvers'],
      steps: [
        S('l1', 'Apply for leave', 'Employee', 'Type, dates, reason, whom to approve (only the Admin\'s list).', { kind: 'start' }),
        S('l2', 'Approval steps', 'Approvers', 'One after another or all at once; own PIN.', { kind: 'decision', next: [['l3', 'All approved'], ['l4', 'Rejected']] }),
        S('l3', 'Leave approved', 'Employee', 'Counted as Leave in the Task Manager and attendance.', { kind: 'end', next: [] }),
        S('l4', 'Rejected', 'Employee', 'Reason shown to the employee.', { kind: 'end', next: [] })
      ] },
    { key: 'tasks', group: 'People & Tasks', title: 'Task Manager and score',
      about: 'Tasks, proof, late hours and the score card.', lanes: ['Manager', 'Doer', 'System'],
      steps: [
        S('k1', 'Task assigned', 'Manager', 'Daily / weekly / monthly / EA task with target time.', { kind: 'start' }),
        S('k2', 'Doer completes', 'Doer', 'Confirm Task Done with proof photo (camera / live photo / location).'),
        S('k3', 'Score worked out', 'System', 'On time = full points; late hours reduce the score; office time only.', { kind: 'auto' }),
        S('k4', 'Late?', 'System', 'Overdue tasks go to the PC follow-up.', { kind: 'decision', next: [['k5', 'Late'], ['k6', 'On time']] }),
        S('k5', 'PC Follow-up', 'Manager', 'Notify rings on the phone until confirmed.'),
        S('k6', 'Score card', 'System', 'Day, month and team score.', { kind: 'end' })
      ] },
    { key: 'sop', group: 'People & Tasks', title: 'SOP: write, assign, read',
      about: 'Everyone reads the way of working and confirms it.', lanes: ['SOP Master', 'Employee'],
      steps: [
        S('s1', 'SOP written', 'SOP Master', 'Steps with photos; sub-SOP per step.', { kind: 'start' }),
        S('s2', 'Assigned', 'SOP Master', 'By designation and / or user.'),
        S('s3', 'Employee reads', 'Employee', 'Swipes the steps, ticks the points, confirms "I have read and understood".'),
        S('s4', 'New version?', 'SOP Master', 'A new version asks everyone to read again.', { kind: 'decision', next: [['s3', 'Yes'], ['s5', 'No']] }),
        S('s5', 'Who-read report', 'SOP Master', 'Shows who has and has not read it.', { kind: 'end' })
      ] },

    /* ── Controls ── */
    { key: 'itemadd', group: 'Controls', title: 'New item / Edit-Cancel approvals',
      about: 'Master data and saved bills change only with an approver\'s own PIN.', lanes: ['Requester', 'Approver'],
      steps: [
        S('m1', 'Request', 'Requester', 'New Item Master item, or Edit / Cancel of a saved bill, with remarks.', { kind: 'start' }),
        S('m2', 'Approver decides?', 'Approver', 'Launcher tile; every field can be corrected before approving.', { kind: 'decision', next: [['m3', 'Approved'], ['m4', 'Rejected']] }),
        S('m3', 'Done by the server', 'Approver', 'Item added / one-time edit opened; logged.', { kind: 'end', next: [] }),
        S('m4', 'Reason shown', 'Requester', 'Rejection reason is visible in My Requests.', { kind: 'end', next: [] })
      ] }
  ];
  const GROUPS = FLOWS.reduce((a, f) => (a.indexOf(f.group) < 0 && a.push(f.group), a), []);
  W.WF_CATALOG = { v: 1, groups: GROUPS, flows: FLOWS };
})(window);
