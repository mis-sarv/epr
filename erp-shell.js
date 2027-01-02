/* erp-shell.js — the ERP navigation shell for Store.html.
 * ---------------------------------------------------------------------------
 * Sidebar + top bar + dashboard, laid out to the `erp-kpi-dashboard-ui` skill
 * and seeded with the full module map from `sarv-erp-suite-blueprint`.
 *
 * TWO RULES THIS FILE OBEYS, because the brief was "features, functionality &
 * interface will be the same as it is":
 *
 *  1. It never reimplements a screen. A sidebar leaf that maps to something
 *     that already works does ONE thing: it clicks that module's original
 *     button on the old tile home, which is still in the DOM (hidden by
 *     erp-shell.css). So the Inward (NB) passkey, the Nature-of-Inward
 *     chooser, the per-role Tab Visibility checks and sarvNavigateFromHome's
 *     own locking all still run, unchanged, from the one code path they always
 *     ran from. Nothing here could make a form behave differently, because
 *     nothing here opens a form.
 *
 *  2. It never patches store-core.js. The two places it has to join in —
 *     "going Home" and "navigating out of Home" — are wrapped at the window
 *     level (both are function declarations, so internal callers resolve to
 *     the wrapper too). Delete this file and the two <link>/<script> tags and
 *     the app is byte-for-byte the app it was.
 *
 * Loaded LAST, after store-core.js, because it wraps functions that file
 * declares.
 */
(function () {
  'use strict';

  /* ══ ICONS ═══════════════════════════════════════════════════════════
     Line icons drawn as inline SVG. They take the text colour and size of
     wherever they sit (1em square), so the sidebar, the page heading and
     the Quick Nav rows can all share them. */
  const svg_ = d => '<svg class="erp-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>';
  const I = {
    dash:     svg_('M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z'),
    partner:  svg_('M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75'),
    sales:    svg_('M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82zM7 7h.01'),
    purchase: svg_('M9 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM20 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6'),
    store:    svg_('M3 21V8l9-5 9 5v13M7 21v-8h10v8M7 17h10'),
    manuf:    svg_('M2 20h20M4 20V10l5 3v-3l5 3V6l6 3v11'),
    quality:  svg_('M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4'),
    finance:  svg_('M20 7H5a2 2 0 0 1 0-4h13v4M3 5v14a2 2 0 0 0 2 2h15V7M16 14h.01'),
    pm:       svg_('M9 2h6v4H9zM16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 12h6M9 16h4'),
    support:  svg_('M3 18v-6a9 9 0 0 1 18 0v6M21 19a2 2 0 0 1-2 2h-1v-6h3zM3 19a2 2 0 0 0 2 2h1v-6H3z'),
    trend:    svg_('M23 6l-9.5 9.5-5-5L1 18M17 6h6v6'),
    hr:       svg_('M3 4h18v16H3zM9 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5 16a4 4 0 0 1 8 0M15 9h4M15 13h4'),
    folder:   svg_('M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z'),
    box:      svg_('M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8'),
    wrench:   svg_('M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z'),
    file:     svg_('M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8'),
    flask:    svg_('M9 3h6M10 3v6L4 20a1 1 0 0 0 1 1.5h14A1 1 0 0 0 20 20l-6-11V3'),
    target:   svg_('M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'),
    clock:    svg_('M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2'),
    sliders:  svg_('M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6'),
    menu:     svg_('M3 6h18M3 12h18M3 18h18'),
    search:   svg_('M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35'),
    tasks:    svg_('M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11'),
    bell:     svg_('M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0'),
    lock:     svg_('M5 11h14v10H5zM7 11V7a5 5 0 0 1 10 0v4')
  };

  /* The Store menu, once, for either store: Store 1 and Store 2 get exactly
     the same sub-tabs. `store` on every leaf is what select() switches to;
     `itemStock` opens the Item Master showing that store's stock only
     (store-core.js › sarvSetItemMasterStore), with the same rights as the
     Item Master itself. Labels stay the same in both menus, so Quick Nav
     lists each leaf twice, once under each store. */
  /* GROUPS (2026-12-14): the leaves are filed under headings so a user finds them at once: DAILY, INWARD (IN), OUTWARD (OUT), ISSUE,
     TRANSFER, STOCK & TRACKING, REPORTS. `group` is only a heading shown by renderNav() when it changes
     from one leaf to the next, so a group's leaves must stay next to each other here. Labels / routes / rights are unchanged. */
  function storeLeaves(store) {
    return [
      // DAILY
      // The Store Incharge's daily task list (store-mytasks.js).
      { group: 'Daily', label: 'My Day (Daily Tasks)', action: 'wfOpenMyDay', access: 'HOME_MYDAY',
        words: 'my day daily tasks today pending work checklist todo' },
      // INWARD (IN)
      { group: 'Inward (IN)', label: 'Material Inward', go: 'IN' },
      { group: 'Inward (IN)', label: 'Inward (NB) — Non-Billable', go: 'IN_NB' },
      /* Every Gate Entry No. of this store on one kanban board, Fetch Data straight into the Inward form
         (store-core.js › sarvOpenGateBoard, GATE ENTRY BOARD). Same right as Material Inward. */
      { group: 'Inward (IN)', label: 'Gate Entry Board', action: 'sarvOpenGateBoard', access: 'HOME_IN',
        words: 'gate entry board kanban inward fetch data pending return challan store inward no unloading gate 1 gate 2' },
      // OUTWARD (OUT)
      { group: 'Outward (OUT)', label: 'Material Outward', go: 'OUT' },
      { group: 'Outward (OUT)', label: 'Repair Challans', go: 'REPAIR' },
      // ISSUE
      { group: 'Issue', label: 'Issue', go: 'ISSUE' },
      /* Unused material of an Issue of the last 3 days back into this store's
         stock, saved as an ISSUE RETURN inward (store-core.js ›
         sarvOpenIssueReturn, sql/ISSUE_RETURN_MIGRATION.sql). */
      { group: 'Issue', label: 'Issue Return', action: 'sarvOpenIssueReturn', access: 'HOME_ISSUE_RETURN',
        words: 'issue return returned back unused excess material stock add back wapas' },
      // TRANSFER
      /* Store 1 ⇄ Store 2, two steps: the giving store sends (TG/OUT no.), the receiving store receives (TG/IN no.), the gates track the
         TG/OUT no. (its own page store-transfer.html + store-transfer-app.js, an iframe panel). Replaced the one-step Store Transfer and, on 2026-12-12, its popup. */
      { group: 'Transfer', label: 'Store Inter-Transfer', go: store === 'STORE 1' ? 'STORE_TRANSFER_S1' : 'STORE_TRANSFER_S2',
        words: 'store inter transfer inter-transfer tg move stock store 1 store 2 shift send receive gate pass unit transfer' },
      // STOCK & TRACKING
      { group: 'Stock & Tracking', label: 'Item Stock', go: 'MASTER', sub: 'itemMasterSub', tab: 'MD_ITEM', itemStock: true,
        words: 'item stock balance closing stock in out store wise' },
      { group: 'Stock & Tracking', label: 'Item Tracker', go: 'TRACKER' },
      /* The item × date matrix that otherwise opens only from Item Tracker ›
         Stock Ledger. It is a full-screen overlay (#consOverlay) at body
         level, so it opens straight from here (store-core.js ›
         openConsumptionTracker). Same access row as Item Tracker: it reads
         the same entries, so whoever may see one may see the other. */
      { group: 'Stock & Tracking', label: 'Consumption Tracker', action: 'openConsumptionTracker', access: 'HOME_TRACKER',
        words: 'consumption tracker matrix item date daily usage issue stock movement report' },
      // REPORTS
      { group: 'Reports', label: 'Print History / Reports', go: 'REPORTS' },
      ].map(l => Object.assign({ store: store }, l));
  }

  /* ══ MODULE MAP ══════════════════════════════════════════════════════
     Straight from the blueprint, re-mapped to Sarv India's mink-blanket
     workflow. `go` is the data-go key of the original home button that opens
     an EXISTING screen. Screens that are not built are NOT listed (the
     Coming Soon placeholders were removed 2026-12-19); add a leaf only when its
     screen exists.

     Anything that is already live is deliberately filed under the blueprint
     module it belongs to rather than left in a "legacy" group — the point of
     the map is that the Purchase module is where PR and PO live, whatever
     order they happened to get built in. */
  const MODULES = [
    { key: 'DASH', icon: I.dash, label: 'Dashboard', dashboard: true },

    { key: 'SALES', icon: I.sales, label: 'Sales', children: [
      /* Listed first because it is the only built screen in this module.
         Opens order-form.html inside the ERP (#orderFormPanel iframe), the
         same way Manufacturing › Printing Lot Card does, with the ERP login. */
      /* These two always open as their own app in a new browser tab, never in
         the ERP's iframe. `go` stays for the access check (HOME_ORDER_FORM /
         HOME_PACKING); `external` is the page that opens. */
      { label: 'Order Form', go: 'ORDER_FORM', external: 'order-form.html' },
      { label: 'Packing & Dispatch', go: 'PACKING', external: 'packing.html' },
      /* Price List maker (price_list_generator.html) inside the ERP, the
         #priceListPanel iframe, like Catalog Templates. Lists are saved on
         the server date-wise (pl_* RPCs, sql/PRICE_LIST_MIGRATION.sql);
         shown by HOME_PRICE_LIST (Admin / MD / GM by default). */
      { label: 'Price List', go: 'PRICE_LIST' },
      ] },

    { key: 'PURCHASE', icon: I.purchase, label: 'Purchase', children: [
      { label: 'Purchase Requirement (PR)', go: 'PR' },
      /* PO Generation and the Follow-up Report are the same panel, opened in
         two modes (applyPoOnly): Generation shows Build PO + Generated POs,
         the report leaf shows the report alone. */
      { label: 'PO Generation', go: 'PO', poMode: 'build' },
      { label: 'PO Follow-up Report', go: 'PO', poMode: 'report', tab: 'PO_SUB_REPORT',
        words: 'follow up followup pr po inward tracking report status' },
      // Ordered vs received per PO line (store-core.js › openPoDetailsReport).
      // Moved here from Print History / Reports, with the same access row.
      { label: 'PO Details Report', action: 'openPoDetailsReport', access: 'HOME_REPORTS',
        words: 'po details ordered received pending report csv pdf' },
      /* Every saved Trims / Packing Material sheet on the pipeline, lot by lot (purchase-planning.js). */
      { label: 'Purchase Planning', action: 'sarvOpenPurchasePlanning', access: 'HOME_PURCHASE_PLANNING',
        words: 'purchase planning trims packing material lot pipeline required stock bulk pr' },
      { label: 'Approval App (Mobile)', go: 'APPROVAL_APP' },
      ] },

    /* Two stores, the same screens (store-core.js › SARV_STORES,
       sql/STORE1_MIGRATION.sql). Store 2 is the store that was running before
       (key WAREHOUSE kept, so its Tab Visibility row ERP_WAREHOUSE still
       applies); Store 1 is the new one. Every leaf carries `store`, and
       select() switches the Store screens to it before opening (sarvSetStore),
       so an entry is always booked into the store whose menu it was opened from. */
    { key: 'STORE1', icon: I.store, label: 'Store 1', store: 'STORE 1', children: storeLeaves('STORE 1') },
    { key: 'WAREHOUSE', icon: I.store, label: 'Store 2', store: 'STORE 2', children: storeLeaves('STORE 2') },

    { key: 'MANUF', icon: I.manuf, label: 'Manufacturing', children: [
      { label: 'Design Master', go: 'PRODUCTION' },
      { label: 'Printing Lot Card', go: 'PRINTING_LOT' },
      { label: 'Trims Manager', go: 'TRIMS' },
      ] },

    /* The FMS from Nexus 2.0 (Task › FMS Builder / FMS View there). Both
       leaves open the same page, fms.html, in one iframe (#fmsFrame); the leaf
       only picks its #builder / #view. Rights HOME_FMS_BUILDER / HOME_FMS_VIEW,
       module row ERP_TASK. */
    { key: 'TASK', icon: I.tasks, label: 'Task', children: [
      { label: 'FMS Builder', go: 'FMS_BUILDER' },
      { label: 'FMS View', go: 'FMS_VIEW' },
      // Nexus' Task Tracker / Escalations / Scorecard / Plan vs Actual, same page (fms-tasks.js).
      { label: 'Task Tracker', go: 'TASK_TRACKER' },
      { label: 'Escalations', go: 'TT_ESCALATIONS' },
      { label: 'Scorecard', go: 'TT_SCORECARD' },
      { label: 'Plan vs Actual', go: 'TT_PLANACTUAL' } ] },

    { key: 'QUALITY', icon: I.quality, label: 'Quality', children: [
      /* Its own app (emission-live.html, launcher key HOME_EMISSION_LIVE), opened
         in a new tab like HR & Payroll; the leaf carries its own `access` row. */
      { label: 'Stack Emission (Live)', external: 'emission-live.html', access: 'HOME_EMISSION_LIVE',
        words: 'stack emission boiler pollution pm nox so2 ocems cems pcb dhuan chimney surveykshan' },
      // The solar plant (solar-live.html, HOME_SOLAR_LIVE), the same way.
      { label: 'Solar Plant (Live)', external: 'solar-live.html', access: 'HOME_SOLAR_LIVE',
        words: 'solar plant inverter generation kwh grid dg rooftop intello sungrow fault off running' },
      ] },

    { key: 'SUPPORT', icon: I.support, label: 'Support', children: [
      /* Opens complaint.html in its own tab, the same way
         Purchase › Approval App opens mobile.html. */
      { label: 'Complaint App', go: 'COMPLAINT_APP' },
      ] },

    /* HR & Payroll is its own app (hr-payroll.html, launcher key
       HOME_HR_PAYROLL), opened in a new tab like Order Form. It has no button
       on the old tile home, so these leaves carry their `access` row
       themselves (see leafVisible / leafLive) and the #hash picks the screen. */
    { key: 'HR', icon: I.hr, label: 'HR Management', children: [
      { label: 'HR Dashboard', external: 'hr-payroll.html#dashboard', access: 'HOME_HR_PAYROLL',
        words: 'hr payroll dashboard headcount salary cost' },
      { label: 'Employee', external: 'hr-payroll.html#employees', access: 'HOME_HR_PAYROLL',
        words: 'employee master worker staff karigar' },
      { label: 'Attendance', external: 'hr-payroll.html#attendance', access: 'HOME_HR_PAYROLL',
        words: 'attendance hajri hours present absent machine data' },
      { label: 'Salary Calculation', external: 'hr-payroll.html#salary', access: 'HOME_HR_PAYROLL',
        words: 'salary sheet payroll ot overtime payslip tankhwa' },
      { label: 'PF / ESI / LWF', external: 'hr-payroll.html#statutory', access: 'HOME_HR_PAYROLL',
        words: 'pf esi lwf welfare on roll cheque statutory' },
      { label: 'Loans & Salary Advances', external: 'hr-payroll.html#advances', access: 'HOME_HR_PAYROLL',
        words: 'advance loan emi food debit note emp exp' },
      { label: 'HR Import', external: 'hr-payroll.html#import', access: 'HOME_HR_PAYROLL',
        words: 'import csv google sheet employee master' },
      { label: 'HR Config', external: 'hr-payroll.html#settings', access: 'HOME_HR_PAYROLL',
        words: 'hr settings salary class weekly off rule' } ] },

    /* Each Master Data sub-tab is its own leaf. There used to be a single
       leaf that opened the panel on its default (Item Master), and reaching
       the others meant hunting for the tab bar inside.
       Settings is deliberately NOT here: it opens only from Administration ›
       Admin Panel (see below). Dropdown Master is here because it is master
       DATA, not an admin panel. Its MD_DROPDOWN row is visible only to the
       Admin by default, so other roles never see this leaf. */
    { key: 'MASTERS', icon: I.folder, label: 'Masters', children: [
      { label: 'Item Master',     go: 'MASTER', sub: 'itemMasterSub',     tab: 'MD_ITEM' },
      { label: 'Supplier Master', go: 'MASTER', sub: 'supplierMasterSub', tab: 'MD_SUPPLIER' },
      { label: 'Employee Master', go: 'MASTER', sub: 'employeeMasterSub', tab: 'MD_EMPLOYEE' },
      // contractor persons; a Contractor ID can be a login's Emp Code (store-core.js › CONTRACTOR MASTER)
      { label: 'Contractor Master', go: 'MASTER', sub: 'contractorMasterSub', tab: 'MD_CONTRACTOR',
        words: 'contractor master thekedar firm labour contractor person id login user' },
      { label: 'Machine List',    go: 'MASTER', sub: 'machineMasterSub',  tab: 'MD_MACHINE' },
      { label: 'Fabric Master',   go: 'MASTER', sub: 'fabricMasterSub',   tab: 'MD_FABRIC' },
      { label: 'Brand Master',    go: 'MASTER', sub: 'brandMasterSub',    tab: 'MD_BRAND' },
      { label: 'Buyer Master',    go: 'MASTER', sub: 'buyerMasterSub',    tab: 'MD_BUYER' },
      { label: 'Trims & Packing Rate', go: 'MASTER', sub: 'trimRateMasterSub', tab: 'MD_TRIM_RATE' },
      { label: 'Dropdown Master', go: 'MASTER', sub: 'dropdownMasterSub', tab: 'MD_DROPDOWN' },
      /* Its own page in an iframe (sop.html#master), shown by HOME_SOP_MASTER
         (Admin / MD / GM by default). Users read their SOPs from the
         launcher's "My SOPs" tile, not from here. */
      { label: 'SOP Master', go: 'SOP_MASTER' },
      /* catalog_maker.html in an iframe: product catalogs saved as templates
         on the server (cat_* RPCs, sql/CATALOG_TEMPLATES_MIGRATION.sql),
         shown by HOME_CATALOG_MAKER (Admin / MD / GM by default). */
      { label: 'Catalog Templates', go: 'CATALOG_MAKER' },
      /* Rate list of the Item Master's items with revisions kept month by month (price-master.js, sql/PRICE_MASTER_MIGRATION.sql); right HOME_PRICE_MASTER. */
      { label: 'Price Master', action: 'sarvOpenPriceMaster', access: 'HOME_PRICE_MASTER',
        words: 'price master rate list revise revision list price discount gst final price pre date month year' },
      ] },

    /* The single entry point for Settings. Users & Roles, Feature Access,
       Tab Visibility and Change Passwords all live inside the Settings
       sub-tab, and people look for them under Administration, not in the
       list of masters. */
    { key: 'ADMIN', icon: I.sliders, label: 'Administration', children: [
      { label: 'Admin Panel / Users & Roles', go: 'MASTER', sub: 'settingsSub', tab: 'MD_SETTINGS' },
      // Category → Purchaser + which store(s) a category's PRs / POs show in
      // (store-core.js › sarvOpenPrpoMaster, table category_purchasers).
      { label: 'PR-PO Master', action: 'sarvOpenPrpoMaster', access: 'HOME_PRPO_MASTER',
        words: 'pr po master category purchaser store 1 store 2 common inward' },
      ] },
  ];

  /* ══ small helpers ═══════════════════════════════════════════════════ */
  const byId_ = id => document.getElementById(id);
  const esc = v => (typeof escText === 'function') ? escText(v)
    : String(v == null ? '' : v).replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c]));

  /* Does this role get to see the screen behind a leaf? Same question, same
     answer, same function the old tile home used — so switching to the shell
     cannot quietly widen anyone's access. */
  /* A Store 1 / Store 2 leaf asks the store-aware check (store-core.js ›
     sarvStoreTabVisible): the same key, unless the Admin gave this user a
     store-only decision in Manage access. Every other leaf is unchanged. */
  function keyVisible(leaf, key) {
    if (leaf.store && typeof sarvStoreTabVisible === 'function') return sarvStoreTabVisible(leaf.store, key);
    return sarvTabVisible(key);
  }
  function leafVisible(leaf) {
    // A leaf that runs a function rather than opening a screen carries its own
    // access row.
    // So does a standalone app with no tile-home button (HR & Payroll).
    if (leaf.action || (leaf.external && leaf.access)) {
      try { return typeof sarvTabVisible !== 'function' || !leaf.access || keyVisible(leaf, leaf.access); }
      catch (e) { return true; }
    }
    if (!leaf.go) return true;                       // not built yet — harmless
    try {
      if (typeof sarvTabVisible !== 'function') return true;
      // The screen itself (Admin Panel › Tab Visibility › Home Page) …
      if (!keyVisible(leaf, 'HOME_' + leaf.go)) return false;
      /* … and, where a leaf opens one particular sub-tab of that screen, that
         sub-tab's own row too (Master Data › Sub Tabs). So switching off
         "Machine List" for a role takes it out of the sidebar as well as out of
         the panel's tab strip — one switch, both places, and no new keys: these
         are the same MD_* rows the panel has always read. */
      if (leaf.tab && !sarvTabVisible(leaf.tab)) return false;
      return true;
    } catch (e) { return true; }
  }
  function moduleLeaves(mod) { return (mod.children || []).filter(leafVisible); }

  /* Is this MODULE listed in the sidebar for this role? Admin Panel ›
     Tab Visibility › "ERP Shell › Sidebar Modules", one ERP_<key> row per
     module (see SARV_TABS in store-core.js). A module with no row there is
     always shown, so adding a module to MODULES can never make it vanish by
     accident — it just cannot be switched off until its row exists. */
  function moduleVisible(mod) {
    try {
      if (typeof sarvTabVisible !== 'function') return true;
      return sarvTabVisible('ERP_' + mod.key);
    } catch (e) { return true; }
  }
  /* Modules this role may see at all. A non-dashboard module also has to have
     at least one leaf left after the HOME_* screen checks, or it would open as
     an empty submenu. */
  function visibleModules() {
    return MODULES.filter(m => moduleVisible(m) && (m.dashboard || moduleLeaves(m).length));
  }
  // A leaf only counts as live if its original button actually exists.
  function leafLive(leaf) {
    if (leaf.action) return typeof window[leaf.action] === 'function';
    if (leaf.external && leaf.access) return true;   // its own page, always there
    return !!leaf.go && !!document.querySelector('#sarvHomeDashboard .sarv-home-row[data-go="' + leaf.go + '"]');
  }

  let openMenu = null;      // which module's submenu is expanded
  let current = 'DASH';     // selected module
  let currentLeaf = null;   // selected leaf label

  /* ══ MASTER DATA: SHOW ONLY THE TAB YOU CAME FROM ══════════════════
     The Master Data panel has several sub-tabs, and the sidebar has a
     separate leaf for each. Showing both at once gives two ways to navigate
     to the same thing, and the panel's own tab strip also broke the rule
     that Settings does not open from Masters.

     So the panel now shows only the tab of the leaf you came from. The top
     nav already works this way: after entering a section from Home,
     sarvLockNavToSection hides the links to the other sections.

     IMPORTANT: this code only HIDES, it never shows.
     store-core.js's sarvApplySubTabs_ first sets display according to Tab
     Visibility; this runs AFTER it and removes the remaining tabs. That is
     why it can never give a role an extra tab, not even by mistake. */
  let onlySub = null;       // null = no restriction, full strip

  /* The PO Generation panel, the same idea. Opened from "PO Generation" it
     shows Build PO + Generated POs; opened from "PO Follow-up Report" it shows
     the report alone, without the PO KPI cards, the sub-tab strip or the PO
     title. Again this only HIDES buttons store-core has already decided on. */
  let poOnly = null;        // 'build' | 'report' | null
  const PO_SUB_BTNS = { build: ['p_poSubPendingBtn', 'p_poSubListBtn'], report: ['p_poSubReportBtn'] };
  function applyPoOnly() {
    document.body.classList.toggle('erp-po-report-only', poOnly === 'report');
    const t = document.getElementById('p_poTitle'), st = document.getElementById('p_poSubtitle');
    if (t) {
      if (t.dataset.orig == null) t.dataset.orig = t.textContent;
      t.textContent = poOnly === 'report' ? 'PR → PO FOLLOW-UP REPORT' : t.dataset.orig;
    }
    if (st) {
      if (st.dataset.orig == null) st.dataset.orig = st.innerHTML;
      st.innerHTML = poOnly === 'report'
        ? 'From PR to PO to Inward: the full follow-up position of each PR on one line'
        : st.dataset.orig;
    }
    if (!poOnly) return;
    const keep = PO_SUB_BTNS[poOnly] || [];
    Object.keys(PO_SUB_BTNS).forEach(k => PO_SUB_BTNS[k].forEach(id => {
      if (keep.indexOf(id) >= 0) return;
      const b = document.getElementById(id); if (b) b.style.display = 'none';
    }));
  }
  function applyOnlySub() {
    applyPoOnly();
    if (!onlySub) return;   // nothing to show; this file only ever hides
    const mp = document.getElementById('masterDataPanel');
    if (!mp) return;
    mp.querySelectorAll('.master-sub-tab[data-subtab]').forEach(b => {
      if (b.dataset.subtab !== onlySub) b.style.display = 'none';
    });
  }
  /* Set or clear the restriction. When clearing, store-core's own pass is
     run again so the tab strip is rebuilt from the permissions. Restoring it
     here with display='' would also reveal tabs this role must not see. */
  function setOnlySub(sub) {
    onlySub = sub || null;
    if (!onlySub) poOnly = null;   // going Home clears both restrictions
    if (typeof sarvApplySubTabs_ === 'function') sarvApplySubTabs_();
  }

  /* ══ MARKUP ══════════════════════════════════════════════════════════ */
  function build() {
    const shell = document.createElement('div');
    shell.id = 'erpShell';
    shell.innerHTML =
      '<div class="erp-scrim" id="erpScrim"></div>' +
      '<aside class="erp-side">' +
        '<div class="erp-brand">' +
          '<span class="erp-brand-mark">S</span>' +
          '<span class="erp-brand-text"><b>SARV INDIA</b><small>Home Furnishing · ERP</small></span>' +
        '</div>' +
        '<div class="erp-search-wrap">' +
          '<input type="search" class="erp-search" id="erpSearch" placeholder="Search Menus" autocomplete="off">' +
        '</div>' +
        '<nav class="erp-nav" id="erpNav"></nav>' +
      '</aside>' +
      '<div class="erp-main">' +
        '<div class="erp-top">' +
          '<button type="button" class="erp-burger" id="erpBurger" title="Show or hide the sidebar">' + I.menu + '</button>' +
          '<span class="erp-unit" id="erpUnit">Sarv India · Unit-2</span>' +
          // The Quick Nav search sits here while the shell is open (qnPlace).
          '<span class="erp-top-spacer"></span>' +
          '<div class="erp-top-center" id="erpTopCenter"></div>' +
          '<span class="erp-top-spacer"></span>' +
          '<button type="button" class="erp-iconbtn" id="erpBtnTasks" title="Pending tasks">' + I.tasks + '</button>' +
          '<button type="button" class="erp-iconbtn" id="erpBtnHist" title="Print History / Reports">' + I.clock + '</button>' +
          '<button type="button" class="erp-iconbtn" id="erpBtnBell" title="Notifications">' + I.bell + '<span class="dot"></span></button>' +
          '<span class="erp-user" id="erpUser" title="Click to log out">' +
            '<span class="erp-avatar" id="erpAvatar">—</span>' +
            '<span class="erp-user-text" id="erpUserText">—</span>' +
          '</span>' +
        '</div>' +
        '<div class="erp-body" id="erpBody"></div>' +
        '<div class="erp-foot">© ' + new Date().getFullYear() + '. Product of Sarv India Home Furnishing.</div>' +
      '</div>';
    document.body.appendChild(shell);

    byId_('erpBurger').addEventListener('click', () => shell.classList.toggle('side-hidden'));
    // Scrim: in drawer mode it closes the drawer (you stay on the screen you
    // were on); in the full shell it just collapses the sidebar.
    byId_('erpScrim').addEventListener('click', () => {
      if (shell.classList.contains('drawer')) closeDrawer();
      else shell.classList.add('side-hidden');
    });
    byId_('erpSearch').addEventListener('input', renderNav);
    byId_('erpUser').addEventListener('click', () => {
      if (typeof sarvLogout === 'function') sarvLogout();
    });
    byId_('erpBtnHist').addEventListener('click', () => open('REPORTS'));
    // Tasks = My Day, for a role that has it; the Purchase menu otherwise.
    byId_('erpBtnTasks').addEventListener('click', () => {
      const canMyDay = typeof window.wfOpenMyDay === 'function' &&
        (typeof sarvTabVisible !== 'function' || sarvTabVisible('HOME_MYDAY'));
      if (canMyDay) window.wfOpenMyDay(); else select('PURCHASE');
    });
    byId_('erpBtnBell').addEventListener('click', () => { select('DASH'); });
    // Phones start with the menu closed so the dashboard is what you land on.
    if (window.innerWidth <= 860) shell.classList.add('side-hidden');

    /* ── Edge launcher ────────────────────────────────────────────────
       Whatever screen is open, this handle stays on the left edge. Before
       it, reaching another screen meant clicking Home and picking the new
       screen from there; now one click brings up the sidebar and you can go
       anywhere directly. */
    const l = document.createElement('button');
    l.id = 'erpLauncher';
    l.type = 'button';
    l.title = 'ERP menu: open any screen from here';
    l.setAttribute('aria-label', 'Open the ERP menu');
    l.innerHTML = '<span class="erp-l-ico">' + I.menu + '</span><span class="erp-l-txt">MENU</span>';
    l.addEventListener('click', openDrawer);
    document.body.appendChild(l);

    // Escape closes the drawer and you stay on the same screen.
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      const s = byId_('erpShell');
      if (s && s.classList.contains('drawer')) { e.preventDefault(); closeDrawer(); }
    });
    return shell;
  }

  function setLauncher(on) {
    const b = byId_('erpLauncher');
    if (b) b.classList.toggle('on', !!on);
  }
  /* Brings the sidebar over the current screen. The screen is not left: it
     stays open behind, and the scrim, Escape or picking the same screen
     again takes you right back to it. */
  function openDrawer() {
    const s = byId_('erpShell'); if (!s) return;
    document.body.classList.add('erp-shell-open');
    s.classList.add('open', 'drawer');
    s.classList.remove('side-hidden');       // a drawer is by definition an open sidebar
    setLauncher(false);
    syncUser();
    renderNav();
  }
  function closeDrawer() {
    const s = byId_('erpShell'); if (!s) return;
    s.classList.remove('open', 'drawer');
    document.body.classList.remove('erp-shell-open');
    setLauncher(true);                       // the screen is back in front, and so is the handle
  }
  /* The Dashboard or a Coming Soon leaf was picked from the drawer. Both
     need the main column, which is hidden in drawer mode, so the drawer
     expands into the full shell. */
  function exitDrawer() {
    const s = byId_('erpShell'); if (!s) return;
    s.classList.remove('drawer');
    setLauncher(false);
  }

  /* ══ SIDEBAR ═════════════════════════════════════════════════════════ */
  function renderNav() {
    const nav = byId_('erpNav'); if (!nav) return;
    const term = String((byId_('erpSearch') || {}).value || '').trim();
    let html = '', shown = 0;

    visibleModules().forEach(mod => {
      const leaves = moduleLeaves(mod);
      // Google-style (store-core.js sarvSearchMatch): every word, any order. A leaf
      // is matched together with its module's name, so "purchase po" finds
      // Purchase › PO Generation.
      const hitMod = !term || sarvSearchMatch(mod.label, term);
      const hitLeaves = term ? leaves.filter(l => sarvSearchMatch([mod.label, l.label], term)) : leaves;
      if (term && !hitMod && !hitLeaves.length) return;
      // Searching the MODULE's own name ("quality") keeps all of its leaves —
      // narrowing to the leaves that also contain the word would open an empty
      // submenu, which reads as "this module has nothing in it".
      const listLeaves = (term && !hitMod) ? hitLeaves : leaves;
      shown++;
      const liveCount = leaves.filter(leafLive).length;
      const isOpen = (openMenu === mod.key) || (!!term && !!listLeaves.length);

      html += '<button type="button" class="erp-item' +
        (current === mod.key ? ' active' : '') + (isOpen ? ' open' : '') +
        '" data-mod="' + mod.key + '">' +
        '<span class="erp-ico">' + mod.icon + '</span>' +
        '<span class="erp-label">' + esc(mod.label) + '</span>' +
        (mod.dashboard ? '' :
          (liveCount ? '<span class="erp-live" title="' + liveCount + ' screen live">● ' + liveCount + '</span>'
                     : '<span class="erp-soon-dot">SOON</span>') +
          '<span class="erp-chev">▾</span>') +
        '</button>';

      if (mod.dashboard) return;
      html += '<div class="erp-sub' + (isOpen ? ' open' : '') + '" data-sub="' + mod.key + '">';
      let lastGroup = '';
      listLeaves.forEach(leaf => {
        const live = leafLive(leaf);
        // a heading where the group changes (Store 1 / Store 2: Inward, Outward, Issue, Transfer ...); modules without groups show none
        const gcls = leaf.group ? ' g-' + leaf.group.toLowerCase().replace(/[^a-z]+/g, '') : '';   // g-inwardin, g-outwardout, g-issue ... (the colour of the group, erp-shell.css)
        if (leaf.group && leaf.group !== lastGroup) html += '<div class="erp-subhead' + gcls + '">' + esc(leaf.group) + '</div>';
        lastGroup = leaf.group || '';
        html += '<button type="button" class="erp-subitem' + (leaf.group ? ' grouped' + gcls : '') +
          (current === mod.key && currentLeaf === leaf.label ? ' active' : '') +
          '" data-mod="' + mod.key + '" data-leaf="' + esc(leaf.label) + '">' +
          '<span class="erp-label">' + esc(leaf.label) + '</span>' +
          (live ? '<span class="erp-live" title="This screen is live">●</span>' : '') +
          '</button>';
      });
      html += '</div>';
    });

    nav.innerHTML = shown ? html :
      '<div class="erp-nav-empty">No menu matches “' + esc(term) + '”.</div>';

    nav.querySelectorAll('.erp-item[data-mod]').forEach(b =>
      b.addEventListener('click', () => {
        const mod = MODULES.find(m => m.key === b.dataset.mod);
        if (mod && mod.dashboard) { openMenu = null; select('DASH'); return; }
        openMenu = (openMenu === b.dataset.mod) ? null : b.dataset.mod;   // accordion
        renderNav();
      }));
    nav.querySelectorAll('.erp-subitem[data-leaf]').forEach(b =>
      b.addEventListener('click', () => select(b.dataset.mod, b.dataset.leaf)));
  }

  /* ══ ROUTING ═════════════════════════════════════════════════════════ */
  /* ══ BROWSER BACK / FORWARD (address bar per screen) ════════════════
     Every place in the ERP gets its own address, so the browser's Back /
     Forward buttons (and the phone's back gesture) step through the screens
     the user went through, and a reload stays on the same screen:
       #/                                   the Dashboard
       #/sales/price-list                   a sidebar leaf (module / leaf)
       #/master-data/item-master?sub=…      + the Master Data sub-tab
       #/purchase/…?tab=po                  + the Purchase tab (entry / po)
     One entry is added per real step, at the points that already exist:
     a sidebar leaf (select), a screen that opens after its gate (the
     sarvNavigateFromHome wrapper, so a cancelled passkey / Nature chooser adds
     nothing), Home (sarvGoHome), a Master sub-tab and a Purchase tab.
     Going Back replays the SAME leaf through select(), so every access check,
     store switch, sub-tab restriction and gate still applies; nothing is
     opened behind the user's rights. External tabs (Order Form, Packing) and
     popup actions are not steps. The first entry of a visit is a replace, not
     a push, so Back from the first screen leaves the ERP as before.
     Apps inside an ERP iframe (Catalog, Price List, FMS …) keep their own
     history; the browser steps through those first, as it always did. */
  /* idx / top: where this visit stands in its own ERP steps (history.state.i) and the furthest step reached, so the tab
     strip's ‹ › (Back / Forward, like Chrome) know when there is somewhere to go. top is kept for this browser tab only
     (sessionStorage erp_nav_top), so a reload keeps Forward working. */
  /* ══ TAB COPIES (2026-12-24, the user's decision) ══════════════════════════════════════════════════════════════════════════
     One page has ONE Inward form, ONE Outward form …, shared by every tab of that type. So a SECOND tab of the same entry type
     (an edit open in one, a new entry in another) is a COPY of the ERP inside the tab strip: index.html?embed=1#/<screen> in an
     iframe (a separate page = its own form, its own data, nothing shared but the login). Opened when the page's own form is
     busy (an edit open, or data typed: store-core.js › sarvFormBusy_) and the same form is asked for again (sidebar / Print
     History › ✎ Edit; the user chooses New tab / Go to the open one), or by a tab's right-click "New tab of this screen".
     EMBED = this page IS such a copy: no tab strip, no browser history steps (the top window's Back stays the ERP's), its
     screen title goes to the parent (postMessage erp-embed-screen), ?edit=<kind>|<id>|<no> opens that record for edit once
     the login is in place, and no leave-page question. Copies are not kept over a reload of the ERP (max FRAME_MAX at once). */
  const EMBED = (() => { try { return window.parent !== window && new URLSearchParams(location.search).has('embed'); } catch (e) { return false; } })();
  const EMBED_EDIT = (() => { try { return EMBED ? (new URLSearchParams(location.search).get('edit') || '') : ''; } catch (e) { return ''; } })();
  if (EMBED) { window.__ERP_EMBED = true; window.__SARV_NO_LEAVE_ASK = true; try { document.documentElement.classList.add('erp-embed'); } catch (e) {} }
  const FRAME_MAX = 4;
  const NAV = { quiet: 0, restoring: false, ready: false, pending: null, lastLeaf: null, opened: false, idx: 0, top: 0 };
  function navTopSave() { if (EMBED) return; try { sessionStorage.setItem('erp_nav_top', String(NAV.top)); } catch (e) {} }
  function navNavPaint() {
    const b = byId_('erpTabBack'), f = byId_('erpTabFwd');
    if (b) b.disabled = !(NAV.idx > 0);
    if (f) f.disabled = !(NAV.idx < NAV.top);
  }
  /* A screen opened by code, not by its leaf (store-core.js › Gate Entry Board › Fetch Data opens Material Inward):
     the step recorded when it opens (sarvNavigateFromHome wrapper) is that leaf, so Back / reload land on it. */
  window.erpShellMarkLeaf = function (m, l) { NAV.lastLeaf = { m: m, l: l || null }; };
  /* (2026-12-24) A screen code has ALREADY put on show with activatePanel (Print History › ✎ Edit loads the record into
     Material Inward / Outward / Issue): record it as a step of its own NOW, so the tab strip gives it its own tab next to
     the one it came from (Print History stays a tab, one click away) and Back / reload land on that leaf. */
  window.erpShellNoteScreen = function (m, l) {
    if (!m) return;
    const st = { m: m, l: l || null };
    NAV.lastLeaf = st; NAV.opened = true;
    try { navPush(st); } catch (e) { console.warn('[ERP] screen not recorded:', e.message || e); }
  };
  const navSlug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  function navUrl(st) {
    if (!st || !st.m) return '#/';
    const mod = MODULES.find(m => m.key === st.m);
    if (mod && mod.dashboard && !st.l) return '#/';
    const q = [];
    if (st.sub) q.push('sub=' + encodeURIComponent(st.sub));
    if (st.ptab) q.push('tab=' + encodeURIComponent(st.ptab));
    return '#/' + navSlug(st.m) + (st.l ? '/' + navSlug(st.l) : '') + (q.length ? '?' + q.join('&') : '');
  }
  // An address back into a step (a reload, a pasted link); null when it names nothing known.
  function navParse(hash) {
    const h = String(hash || '');
    if (h === '' || h === '#' || h === '#/') { const d = MODULES.find(m => m.dashboard); return d ? { m: d.key, l: null } : null; }
    const mm = /^#\/([^/?]+)(?:\/([^?]*))?(?:\?(.*))?$/.exec(h); if (!mm) return null;
    const mod = MODULES.find(m => navSlug(m.key) === mm[1]); if (!mod) return null;
    const leaf = mm[2] ? (mod.children || []).find(c => navSlug(c.label) === mm[2]) : null;
    const st = { m: mod.key, l: leaf ? leaf.label : null };
    const qs = new URLSearchParams(mm[3] || '');
    if (qs.get('sub')) st.sub = qs.get('sub');
    if (qs.get('tab')) st.ptab = qs.get('tab');
    return st;
  }
  const navSame = (a, b) => !!a && !!b && a.m === b.m && (a.l || null) === (b.l || null)
                            && (a.sub || null) === (b.sub || null) && (a.ptab || null) === (b.ptab || null);
  const navCur = () => (history.state && history.state.erp) || null;
  // EMBED: the screen this copy shows, as its parent's tab title ("Edit <no>" while a record is open for edit)
  function embedTitle() {
    const st = NAV.lastLeaf; let t = '';
    try { t = st ? (shellUp() ? 'Home' : tabTitle(st)) : 'Home'; } catch (e) { t = 'ERP'; }
    try {
      const ed = (typeof sarvEditingInwardNo !== 'undefined' && sarvEditingInwardNo) || (typeof sarvEditingOutwardNo !== 'undefined' && sarvEditingOutwardNo) || '';
      if (ed) t = 'Edit ' + ed + ' · ' + t;
    } catch (e) {}
    return t;
  }
  let embedLast = '';
  function embedTell() {
    if (!EMBED) return;
    const t = embedTitle(); if (t === embedLast) return; embedLast = t;
    try { window.parent.postMessage({ type: 'erp-embed-screen', title: t }, location.origin); } catch (e) {}
  }
  if (EMBED) setInterval(embedTell, 1500);   // an edit saved / cancelled changes the title too
  function navPush(st) {
    if (EMBED) {
      if (!st || NAV.quiet) return;
      if (!NAV.ready) {
        NAV.ready = true;
        if (EMBED_EDIT && typeof window.editStoreRecord === 'function') {
          const p = EMBED_EDIT.split('|'); NAV.pending = null;
          // the item / supplier lists first (the form fills from them), 15 s at most
          const lists = Promise.race([Promise.resolve(window.sarvMastersP).catch(() => {}), new Promise(r => setTimeout(r, 15000))]);
          lists.then(() => { try { window.editStoreRecord(p[0], p[1], p.slice(2).join('|')); } catch (e) { console.warn('[ERP] tab copy edit:', e.message || e); } });
        } else if (NAV.pending && !navSame(NAV.pending, st)) { const pp = NAV.pending; NAV.pending = null; setTimeout(() => navOpen(pp, true), 0); }
        else NAV.pending = null;
      }
      setTimeout(embedTell, 0);
      return;
    }
    // The tab strip follows every real step, a Back / Forward replay included.
    if (st && !NAV.quiet) { try { tabsNote(st); } catch (e) { console.warn('[ERP] tab strip not updated:', e.message || e); } }
    if (!st || NAV.restoring || NAV.quiet) return;
    try {
      if (!NAV.ready) {           // the visit's first place: replace, so Back still leaves the ERP
        // a reload keeps its place in the steps (history.state.i survives a reload)
        const was = history.state && typeof history.state.i === 'number' ? history.state.i : 0;
        let top = 0; try { top = Number(sessionStorage.getItem('erp_nav_top')) || 0; } catch (e) {}
        NAV.idx = was; NAV.top = Math.max(was, was ? top : 0); navTopSave();
        history.replaceState({ erp: st, i: NAV.idx }, '', navUrl(st));
        NAV.ready = true; navNavPaint();
        // Opened with a screen in the address (reload / link): go there now, as a real step.
        if (NAV.pending && !navSame(NAV.pending, st)) { const p = NAV.pending; NAV.pending = null; setTimeout(() => navOpen(p, true), 0); }
        else NAV.pending = null;
        return;
      }
      if (navSame(navCur(), st)) return;
      NAV.idx += 1; NAV.top = NAV.idx; navTopSave();   // a new step drops the old Forward steps, as in a browser
      history.pushState({ erp: st, i: NAV.idx }, '', navUrl(st));
      navNavPaint();
    } catch (e) { console.warn('[ERP] address not updated:', e.message || e); }
  }
  /* Opens a step: Home first (closes overlays, clears Nature locks, puts the
     shell up), then the leaf through the normal select(), then its sub-tab /
     tab. push=false for Back / Forward (the browser has already moved). */
  function navOpen(st, push) {
    const gate = byId_('sarvLoginGate');
    if (gate && gate.style.display !== 'none') { NAV.pending = st; return; }   // not logged in yet
    const mod = MODULES.find(m => m.key === st.m);
    NAV.restoring = !push;
    NAV.inOpen = (NAV.inOpen || 0) + 1;
    try {
      NAV.quiet++;
      try { if (typeof window.sarvGoHome === 'function') window.sarvGoHome(); } finally { NAV.quiet--; }
      if (!mod || !moduleVisible(mod)) { landing(); return; }   // no longer allowed: the normal landing
      select(st.m, st.l || undefined);
      if (st.sub && typeof window.switchMasterSubTab === 'function') {
        const mp = document.getElementById('masterDataPanel');
        if (mp && mp.style.display !== 'none') window.switchMasterSubTab(st.sub);
      }
      if (st.ptab) {
        const b = document.querySelector('#fullPurchasePanel .nav-link[data-tab="' + st.ptab + '"]');
        if (b && b.style.display !== 'none') b.click();
      }
    } finally { NAV.restoring = false; NAV.inOpen--; }
  }
  window.addEventListener('popstate', e => {
    const st = (e.state && e.state.erp) || navParse(location.hash);
    if (e.state && typeof e.state.i === 'number') { NAV.idx = e.state.i; if (NAV.idx > NAV.top) { NAV.top = NAV.idx; navTopSave(); } }
    navNavPaint();
    if (st) navOpen(st, false);
  });

  /* ══ SCREEN TITLE IN THE HEADER LINE ═══════════════════════════════════
     Every screen used to open with its own title row inside the page
     ("MASTER DATA MANAGEMENT", "PRODUCTION", "PRINT HISTORY / REPORTS" …),
     a subtitle line under it and, on the forms, a "Draft Protection Active"
     tag: about 50–60px of height before the real content. That title now
     sits in the dark header line itself (next to the brand, before the
     search box), and the in-page copies are hidden VISUALLY only
     (body.erp-hdr-titles, erp-shell.css): they stay in the page, so the
     code that rewrites them (the store-wise desk titles, the PO / Follow-up
     title, the draft tag) keeps working and the header copy follows every
     change, and screen readers still read them.
     Which title: the first .panel-title of the screen that is on show (the
     visible panel, or the visible Purchase tab). */
  const HT = { queued: false };
  function htFind(root) {
    return [...root.querySelectorAll('.card > .panel-title')].find(t => shownEl(t.parentElement)) || null;
  }
  function htUpdate() {
    HT.queued = false;
    ['storeInterface', 'fullPurchasePanel'].forEach(id => {
      const root = document.getElementById(id);
      const head = root && root.querySelector(':scope > header');
      if (!head) return;
      let box = head.querySelector(':scope > .erp-hdr-title');
      if (!box) { box = document.createElement('div'); box.className = 'erp-hdr-title'; }
      /* Fixed place, on the LEFT: brand · TITLE · search box · the header's
         own links. The title docks right after the brand, and qnPlace docks
         the search box right after the title when there is one, so the two
         never swap places whichever of them runs last. */
      const h1 = head.querySelector(':scope > h1');
      if (h1 ? box.previousElementSibling !== h1 : box.parentNode !== head || box !== head.firstElementChild) {
        if (h1) h1.insertAdjacentElement('afterend', box); else head.insertBefore(box, head.firstChild);
      }
      const t = shownEl(root) ? htFind(root) : null;
      if (!t) { box.hidden = true; return; }
      const card = t.parentElement;
      const sub = card.querySelector(':scope > .panel-subtitle');
      const tag = card.querySelector(':scope > .autosave-tag');
      const title = t.textContent.replace(/\s+/g, ' ').trim();
      const subT = sub ? sub.textContent.replace(/\s+/g, ' ').trim() : '';
      const html = '<span class="erp-hdr-l1"><b>' + esc(title) + '</b>'
                 + (tag && tag.textContent.trim() ? '<span class="erp-hdr-tag">' + esc(tag.textContent.trim()) + '</span>' : '') + '</span>'
                 + (subT ? '<small>' + esc(subT) + '</small>' : '');
      if (box.innerHTML !== html) box.innerHTML = html;
      box.title = title + (subT ? '\n' + subT : '');
      box.hidden = false;
    });
  }
  /* Batched: many changes (a panel switch, a store switch) come together, so
     one update runs after them. A timer, not requestAnimationFrame: rAF does
     not run in a background window, and a missed one would have left the
     "queued" flag set and frozen the header title for good. */
  function htSchedule() {
    if (HT.queued) return;
    HT.queued = true;
    setTimeout(htUpdate, 0);
  }
  function htInit() {
    document.body.classList.add('erp-hdr-titles');
    /* Follow the titles wherever they change: their text (store-wise desk
       titles, PO / Follow-up), and which panel / Purchase tab is on show. */
    const roots = ['storeInterface', 'fullPurchasePanel'].map(id => document.getElementById(id)).filter(Boolean);
    if (window.MutationObserver) {
      const mo = new MutationObserver(muts => {
        for (const m of muts) {
          const n = m.target.nodeType === 1 ? m.target : m.target.parentElement;
          if (!n) continue;
          if (m.type === 'attributes' ? (n.classList.contains('main-panel') || n.classList.contains('tab-content') || n === roots[0] || n === roots[1])
                                      : !!n.closest('.panel-title, .panel-subtitle, .autosave-tag')) { htSchedule(); return; }
        }
      });
      roots.forEach(r => mo.observe(r, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['style', 'class'] }));
    }
    htUpdate();
  }

  /* ══ OPEN SCREENS AS TABS (browser-style strip along the top) ══════════
     Every screen the user opens stays in a strip of tabs at the top of the
     page; a click switches straight back to it, exactly as it was left
     (typed data, scroll, an app's iframe), because the ERP's screens are
     panels that are only hidden, never rebuilt. So a switch does NOT go
     through Home or the passkey / Nature chooser again: it re-shows the
     panel (activatePanel) with the store, Master sub-tab and PO mode the
     tab was on.
     One tab per real screen (`key`): an Inward / Outward / Report panel,
     the Purchase panel's entry / PO side, a Master Data sub-tab, an ERP
     app's iframe. Store 1 and Store 2 share the same Inward form, so
     opening Inward in Store 1 while Store 2's Inward is a tab UPDATES that
     tab (and says so in its title) instead of making a second one: two tabs
     on one form would let a draft typed for one store be saved in the other.
     The Dashboard / Coming Soon pages are the Home button, not tabs.
     The list is kept per user (localStorage), so after a reload or the next
     login the tabs are still there; such a tab opens the normal way (with
     its gates) on its first click, and switches instantly after that.
     Recorded at the same points as Back / Forward (navPush), so anything
     that opens a screen (sidebar, Quick Nav, My Day, a link) makes its tab. */
  const TABS = { list: [], active: null, warm: new Set(), uid: null, max: 12, el: null };
  const shownEl = el => !!el && el.getClientRects().length > 0;
  const shellUp = () => { const s = byId_('erpShell'); return !!s && s.classList.contains('open') && !s.classList.contains('drawer'); };
  const leafOf = st => { const m = MODULES.find(x => x.key === st.m); return m && st.l ? (m.children || []).find(c => c.label === st.l) : null; };
  function tabsUid() { try { return (typeof sarvCurrentUser !== 'undefined' && sarvCurrentUser && sarvCurrentUser.id) || 'anon'; } catch (e) { return 'anon'; } }
  /* Each ERP browser tab / window keeps its OWN strip (sessionStorage: it
     survives a reload of that window only), so two ERP windows side by side
     never overwrite each other's tabs. The last strip saved is also kept in
     localStorage, and a brand-new window (the next login) starts from it.
     A window opened by "Duplicate in new browser tab" (?dup=1) starts with
     just the screen it was opened for. */
  const TAB_DUP = (() => { try { return new URLSearchParams(location.search).has('dup'); } catch (e) { return false; } })();
  function tabsLoad() {
    const uid = String(tabsUid());
    if (TABS.uid === uid) return;
    TABS.uid = uid; TABS.list = []; TABS.active = null; TABS.warm = new Set();
    const read = s => { try { const d = JSON.parse(s || 'null'); return d && Array.isArray(d.list) ? d.list : null; } catch (e) { return null; } };
    let list = null;
    try { list = read(sessionStorage.getItem('erp_tabs_v1:' + uid)); } catch (e) {}
    if (!list && !TAB_DUP) { try { list = read(localStorage.getItem('erp_tabs_v1:' + uid)); } catch (e) {} }
    TABS.list = (list || []).filter(t => t && t.id && t.key && t.route && t.route.m).slice(0, TABS.max);
  }
  /* ── tab copies (see TAB COPIES above): one iframe per copy in #erpFrameHost, under the strip, over the page ── */
  const FR = { host: null };
  const frameActive = () => { const t = TABS.list.find(x => x.id === TABS.active); return !!(t && t.frame && FR.host && FR.host.style.display !== 'none'); };
  function framesHide() { if (FR.host) FR.host.style.display = 'none'; }
  function framesShow(t) {
    if (!FR.host) {
      FR.host = document.createElement('div'); FR.host.id = 'erpFrameHost';
      FR.host.style.cssText = 'position:fixed;top:var(--erp-tabs-h,0px);left:0;right:0;bottom:0;z-index:902;background:#fff;display:none;';
      document.body.appendChild(FR.host);
    }
    if (!t.el || !t.el.isConnected) {
      t.el = document.createElement('iframe');
      t.el.setAttribute('title', t.title || 'ERP tab');
      t.el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;display:none;background:#fff;';
      t.el.src = t.src;
      FR.host.appendChild(t.el);
    }
    Array.prototype.forEach.call(FR.host.children, f => { f.style.display = f === t.el ? 'block' : 'none'; });
    FR.host.style.display = 'block';
    try { t.el.focus(); } catch (e) {}
  }
  // a new tab copy of screen st (optional: {edit:'kind|id|no', title})
  function tabsOpenFrame(st, o) {
    o = o || {};
    if (EMBED) return false;
    tabsLoad();
    if (TABS.list.filter(x => x.frame).length >= FRAME_MAX) {
      if (typeof showToast === 'function') showToast('At most ' + FRAME_MAX + ' extra copies can be open at once. Close one (✕ on its tab) first.', 'warn');
      return false;
    }
    const id = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const qs = '?embed=1' + (o.edit ? '&edit=' + encodeURIComponent(o.edit) : '');
    const t = { id, key: 'frame:' + id, frame: true, route: Object.assign({}, st || {}), title: o.title || ((st && st.m ? tabTitle(st) : 'ERP') + ' (new)'),
                src: location.pathname + qs + (st && st.m ? navUrl(st) : '#/') };
    const at = TABS.list.findIndex(x => x.id === TABS.active);
    TABS.list.splice(at >= 0 ? at + 1 : TABS.list.length, 0, t);
    TABS.warm.add(id);
    TABS.active = id;
    framesShow(t); tabsRender();
    return true;
  }
  window.erpShellOpenFrame = (st, o) => tabsOpenFrame(st, o);
  window.erpShellEmbed = EMBED;
  // a copy tells its screen title
  window.addEventListener('message', e => {
    if (e.origin !== location.origin) return;
    const d = e.data || {};
    if (d.type !== 'erp-embed-screen') return;
    const t = TABS.list.find(x => x.frame && x.el && x.el.contentWindow === e.source); if (!t) return;
    t.title = String(d.title || t.title).slice(0, 120); tabsRender();
  });
  function tabsSave() {
    const s = JSON.stringify({ list: TABS.list.filter(t => !t.frame).map(t => ({ id: t.id, key: t.key, route: t.route, title: t.title, sub: t.sub || '' })) });
    try { sessionStorage.setItem('erp_tabs_v1:' + TABS.uid, s); } catch (e) {}
    try { localStorage.setItem('erp_tabs_v1:' + TABS.uid, s); } catch (e) {}
  }
  /* Duplicate: the same screen in a NEW browser tab. One page can show each
     ERP screen only once (its form is a single panel), so a second copy is a
     second ERP window, opened straight on that screen through its address
     (the same login, no second sign-in). The new copy starts with a fresh
     form; what is typed here stays here. */
  function tabsDuplicate(id) {
    const t = TABS.list.find(x => x.id === id); if (!t) return;
    const url = location.pathname + '?dup=1' + navUrl(t.route || {});
    let w = null;
    try { w = window.open(url, '_blank'); } catch (e) { w = null; }
    if (w) { try { w.opener = null; } catch (e) {} return; }
    if (typeof showToast === 'function')
      showToast('The browser blocked the new tab. Allow pop-ups for this site, or <a href="' + esc(url) + '" target="_blank" rel="noopener">open “' + esc(t.title) + '” here</a>.', 'warn');
  }
  function tabsCloseRight(id) {
    const i = TABS.list.findIndex(x => x.id === id); if (i < 0) return;
    TABS.list.splice(i + 1).forEach(t => { TABS.warm.delete(t.id); if (t.frame) { try { if (t.el) t.el.remove(); } catch (e) {} } });
    if (!TABS.list.some(x => x.frame && x.id === TABS.active)) framesHide();
    if (TABS.active && !TABS.list.some(x => x.id === TABS.active)) tabsActivate(id);
    tabsSave(); tabsRender();
  }
  // Right-click menu of one tab, at the pointer.
  function tabsMenu(id, x, y) {
    const p = byId_('erpTabPop'); if (!p) return;
    const i = TABS.list.findIndex(t => t.id === id);
    p.innerHTML =
        (TABS.list[i] && !TABS.list[i].frame && TABS.list[i].route && TABS.list[i].route.m ? '<button type="button" class="erp-tab-pop-item" data-tabcopy="' + esc(id) + '">&#43;&nbsp; New tab of this screen (a separate form)</button>' : '')
      + '<button type="button" class="erp-tab-pop-item" data-tabdup="' + esc(id) + '">&#10697;&nbsp; Duplicate in new browser tab</button>'
      + '<div class="erp-tab-pop-sep"></div>'
      + '<button type="button" class="erp-tab-pop-item" data-tabclose="' + esc(id) + '">Close tab</button>'
      + '<button type="button" class="erp-tab-pop-item" data-tabmenu="others" data-for="' + esc(id) + '"' + (TABS.list.length > 1 ? '' : ' disabled') + '>Close other tabs</button>'
      + '<button type="button" class="erp-tab-pop-item" data-tabmenu="right" data-for="' + esc(id) + '"' + (i >= 0 && i < TABS.list.length - 1 ? '' : ' disabled') + '>Close tabs to the right</button>';
    p.style.left = Math.max(6, Math.min(x, window.innerWidth - 250)) + 'px';
    p.style.right = 'auto';
    p.hidden = false;
  }
  // Which screen is on show right now (null = the shell, i.e. Home).
  function tabNow(st) {
    if (shellUp()) return null;
    const fp = document.getElementById('fullPurchasePanel');
    if (shownEl(fp)) {
      const a = fp.querySelector('.nav-link[data-tab].active');
      const side = a ? a.dataset.tab : (st.ptab || 'entry');
      return { key: 'fullPurchasePanel:' + side + (side === 'po' ? ':' + (poOnly || 'build') : ''), panel: 'fullPurchasePanel', ptab: side };
    }
    const p = [...document.querySelectorAll('#storeInterface .main-panel')].find(shownEl);
    if (!p || !p.id) return null;
    if (p.id === 'masterDataPanel') {
      const lf = leafOf(st), sub = st.sub || (lf && lf.sub) || onlySub || '';
      return { key: 'masterDataPanel:' + sub, panel: p.id, sub: sub };
    }
    return { key: p.id, panel: p.id };
  }
  function tabTitle(st) {
    const m = MODULES.find(x => x.key === st.m);
    const base = st.l || (m ? m.label : st.m);
    return m && m.store ? base + ' · ' + m.label : base;
  }
  // Called for every recorded step (navPush): adds / updates / activates the screen's tab.
  function tabsNote(st) {
    if (TABS.busy) return;
    tabsLoad();
    framesHide();   // a screen of the page itself is on show now
    const now = tabNow(st);
    if (!now) { TABS.active = null; tabsRender(); return; }
    let t = TABS.list.find(x => x.key === now.key);
    if (!t) {
      t = { id: 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), key: now.key };
      const at = TABS.list.findIndex(x => x.id === TABS.active);
      TABS.list.splice(at >= 0 ? at + 1 : TABS.list.length, 0, t);
      // Too many: the oldest tab that is not this one goes.
      while (TABS.list.length > TABS.max) {
        const drop = TABS.list.findIndex(x => x.id !== t.id && !x.frame);   // a tab copy is closed only by its own ✕
        if (drop < 0) break;
        TABS.warm.delete(TABS.list[drop].id); TABS.list.splice(drop, 1);
      }
    }
    /* The store is part of the tab only for a store screen (a Store 1 / Store 2
       leaf, or a panel store-core counts as a store panel); any other tab
       leaves the current store alone when it is switched to. */
    const mod = MODULES.find(x => x.key === st.m);
    const storeScreen = !!(mod && mod.store) || (typeof SARV_STORE_PANELS !== 'undefined' && SARV_STORE_PANELS.indexOf(now.panel) >= 0);
    Object.assign(t, { route: Object.assign({}, st, now.ptab ? { ptab: now.ptab } : {}), title: tabTitle(st), panel: now.panel, sub: now.sub || '',
                       store: storeScreen && typeof sarvStore !== 'undefined' ? sarvStore : null,
                       imStore: now.panel === 'masterDataPanel' && typeof sarvItemMasterStore !== 'undefined' ? sarvItemMasterStore : null,
                       onlySub: onlySub, poOnly: poOnly });
    TABS.active = t.id; TABS.warm.add(t.id);
    tabsSave(); tabsRender();
  }
  /* Switch to a tab. Warm (opened in this visit): the panel is shown again as
     it was, with its store / sub-tab / PO mode; no Home, no gates. Cold (from
     an earlier visit): opened the normal way through its leaf. */
  function tabsActivate(id) {
    const t = TABS.list.find(x => x.id === id); if (!t) return;
    if (t.frame) { TABS.active = id; framesShow(t); tabsRender(); return; }   // a tab copy: its own page, shown as it was
    const fa = frameActive();
    framesHide();
    if (TABS.active === id && !shellUp() && !fa) return;
    if (TABS.active === id && !shellUp() && fa) { tabsRender(); return; }
    const lf = leafOf(t.route), mod = MODULES.find(x => x.key === t.route.m);
    if (!mod || !moduleVisible(mod) || (lf && !leafVisible(lf))) {   // no longer allowed for this role
      tabsClose(id, true);
      if (typeof showToast === 'function') showToast('“' + t.title + '” is not available for this login any more.', 'warn');
      return;
    }
    if (!TABS.warm.has(id) || !t.panel || typeof window.activatePanel !== 'function') { navOpen(t.route, true); return; }
    TABS.busy = true;
    NAV.quiet++;
    try {
      if (t.store && typeof window.sarvSetStore === 'function' && t.store !== sarvStore) window.sarvSetStore(t.store);
      if (typeof window.sarvSetItemMasterStore === 'function' && t.panel === 'masterDataPanel' && t.imStore !== sarvItemMasterStore) window.sarvSetItemMasterStore(t.imStore);
      onlySub = t.onlySub || null; poOnly = t.poOnly || null;
      window.activatePanel(t.panel);                    // its wrapper takes the shell down
      if (t.panel === 'masterDataPanel') {
        if (typeof sarvApplySubTabs_ === 'function') sarvApplySubTabs_();
        if (t.sub && typeof window.switchMasterSubTab === 'function') window.switchMasterSubTab(t.sub);
        applyOnlySub();
      }
      if (t.panel === 'fullPurchasePanel') {
        const b = document.querySelector('#fullPurchasePanel .nav-link[data-tab="' + (t.route.ptab || 'entry') + '"]');
        if (b && !b.classList.contains('active')) b.click();
        if (t.route.ptab === 'po') openPoMode(); else applyOnlySub();
      }
    } catch (e) {
      console.warn('[ERP] tab switch fell back to a normal open:', e.message || e);
      TABS.busy = false; NAV.quiet--;
      navOpen(t.route, true); return;
    } finally {
      if (TABS.busy) { TABS.busy = false; NAV.quiet--; }
    }
    NAV.lastLeaf = t.route;
    navPush(t.route);          // address + Back / Forward
    TABS.active = id; tabsRender();
  }
  /* Close a tab. Its screen is not reset (the panel is shared and keeps its
     draft until the next visit, as before); if it was the one on show, the
     neighbour takes over, or Home when it was the last. */
  function tabsClose(id, quietly) {
    const i = TABS.list.findIndex(x => x.id === id); if (i < 0) return;
    const ft = TABS.list[i];
    if (ft.frame) {
      if (!quietly && !window.confirm('Close "' + ft.title + '"?\n\nAnything not saved in this tab is lost.')) return;
      const wasOn = TABS.active === id && frameActive();
      try { if (ft.el) ft.el.remove(); } catch (e) {}
      TABS.list.splice(i, 1); TABS.warm.delete(id);
      if (TABS.active === id) TABS.active = null;
      if (!TABS.list.some(x => x.frame)) framesHide();
      tabsRender();
      if (!wasOn) return;
      framesHide();
      const nx = TABS.list[i] || TABS.list[i - 1];
      if (nx) tabsActivate(nx.id); else if (typeof window.sarvGoHome === 'function') window.sarvGoHome();
      return;
    }
    const wasActive = TABS.active === id && !shellUp();
    TABS.list.splice(i, 1); TABS.warm.delete(id);
    if (TABS.active === id) TABS.active = null;
    tabsSave(); tabsRender();
    if (!wasActive || quietly) return;
    const next = TABS.list[i] || TABS.list[i - 1];
    if (next) tabsActivate(next.id);
    else if (typeof window.sarvGoHome === 'function') window.sarvGoHome();
  }
  function tabsCloseOthers(id) {
    TABS.list.filter(x => x.frame && x.id !== id).forEach(x => { try { if (x.el) x.el.remove(); } catch (e) {} });
    if (!TABS.list.some(x => x.frame && x.id === id)) framesHide();
    TABS.list = TABS.list.filter(x => x.id === id);
    [...TABS.warm].forEach(w => { if (w !== id) TABS.warm.delete(w); });
    tabsSave(); tabsRender();
  }
  function tabsBuild() {
    const bar = document.createElement('div');
    bar.id = 'erpTabs';
    bar.setAttribute('role', 'tablist');
    bar.setAttribute('aria-label', 'Open screens');
    // ‹ › = the browser's Back / Forward through the ERP's own steps (popstate replays the screen), like Chrome
    bar.innerHTML =
      '<button type="button" class="erp-tab-nav" id="erpTabBack" data-tabnav="back" title="Back (Alt + ←)" aria-label="Back" disabled>' +
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg></button>' +
      '<button type="button" class="erp-tab-nav" id="erpTabFwd" data-tabnav="fwd" title="Forward (Alt + →)" aria-label="Forward" disabled>' +
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>' +
      '<button type="button" class="erp-tab-home" data-tabhome="1" title="Home (Dashboard)">' + I.dash + '<span>Home</span></button>' +
      '<div class="erp-tab-list" id="erpTabList"></div>' +
      '<button type="button" class="erp-tab-menu" id="erpTabMenuBtn" title="Open screens">&#9662;</button>' +
      '<div class="erp-tab-pop" id="erpTabPop" hidden></div>';
    document.body.appendChild(bar);
    document.body.classList.add('erp-tabs-on');
    TABS.el = bar;
    bar.addEventListener('click', e => {
      const nv = e.target.closest('[data-tabnav]');
      if (nv) { tabsPopHide(); if (!nv.disabled) { if (nv.dataset.tabnav === 'back') history.back(); else history.forward(); } return; }
      if (e.target.closest('[data-tabhome]')) { framesHide(); TABS.active = null; if (typeof window.sarvGoHome === 'function') window.sarvGoHome(); tabsRender(); return; }
      const cp = e.target.closest('[data-tabcopy]');
      if (cp) { e.stopPropagation(); tabsPopHide(); const tt = TABS.list.find(x => x.id === cp.dataset.tabcopy); if (tt) tabsOpenFrame(tt.route); return; }
      const d = e.target.closest('[data-tabdup]');
      if (d) { e.stopPropagation(); tabsPopHide(); tabsDuplicate(d.dataset.tabdup); return; }
      const x = e.target.closest('[data-tabclose]');
      if (x) { e.stopPropagation(); tabsPopHide(); tabsClose(x.dataset.tabclose); return; }
      const mn = e.target.closest('[data-tabmenu]');
      if (mn) {
        tabsPopHide();
        if (mn.dataset.tabmenu === 'others') { tabsActivate(mn.dataset.for); tabsCloseOthers(mn.dataset.for); }
        if (mn.dataset.tabmenu === 'right') tabsCloseRight(mn.dataset.for);
        return;
      }
      const t = e.target.closest('[data-tabid]');
      // Ctrl / Shift / ⌘ + click = duplicate in a new browser tab, as with a link.
      if (t && (e.ctrlKey || e.shiftKey || e.metaKey)) { e.preventDefault(); tabsPopHide(); tabsDuplicate(t.dataset.tabid); return; }
      if (t) { tabsPopHide(); tabsActivate(t.dataset.tabid); return; }
      if (e.target.closest('#erpTabMenuBtn')) { tabsPopToggle(); return; }
      const a = e.target.closest('[data-tabact]');
      if (a) {
        tabsPopHide();
        if (a.dataset.tabact === 'others' && TABS.active) tabsCloseOthers(TABS.active);
        if (a.dataset.tabact === 'all') { const ids = TABS.list.map(t => t.id); ids.forEach(id => tabsClose(id, true)); if (typeof window.sarvGoHome === 'function') window.sarvGoHome(); }
      }
    });
    // Right-click on a tab: its own menu (Duplicate / Close / Close others / Close to the right).
    bar.addEventListener('contextmenu', e => {
      const t = e.target.closest('.erp-tab[data-tabid]'); if (!t) return;
      e.preventDefault();
      tabsMenu(t.dataset.tabid, e.clientX, e.clientY);
    });
    // Middle-click closes a tab, as in a browser.
    bar.addEventListener('auxclick', e => {
      if (e.button !== 1) return;
      const t = e.target.closest('[data-tabid]'); if (t) { e.preventDefault(); tabsClose(t.dataset.tabid); }
    });
    document.addEventListener('click', e => { if (!e.target.closest('#erpTabPop') && !e.target.closest('#erpTabMenuBtn')) tabsPopHide(); });
    // Ctrl + Alt + → / ← : next / previous tab (Ctrl+Tab belongs to the browser).
    document.addEventListener('keydown', e => {
      if (!(e.ctrlKey && e.altKey) || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') || !TABS.list.length) return;
      e.preventDefault();
      const i = TABS.list.findIndex(x => x.id === TABS.active);
      const n = TABS.list.length, j = i < 0 ? 0 : (i + (e.key === 'ArrowRight' ? 1 : n - 1)) % n;
      tabsActivate(TABS.list[j].id);
    });
    tabsLoad(); tabsRender(); navNavPaint();
  }
  function tabsPopHide() { const p = byId_('erpTabPop'); if (p) p.hidden = true; }
  function tabsPopToggle() {
    const p = byId_('erpTabPop'); if (!p) return;
    if (!p.hidden) { p.hidden = true; return; }
    p.style.left = ''; p.style.right = '6px';   // under the ▾ (a right-click menu moved it)
    p.innerHTML = (TABS.list.length
        ? TABS.list.map(t => '<div class="erp-tab-pop-row">'
            + '<button type="button" class="erp-tab-pop-item' + (t.id === TABS.active && !shellUp() ? ' active' : '') + '" data-tabid="' + esc(t.id) + '">' + esc(t.title) + '</button>'
            + '<button type="button" class="erp-tab-pop-dup" data-tabdup="' + esc(t.id) + '" title="Duplicate in new browser tab">&#10697;</button></div>').join('')
        : '<div class="erp-tab-pop-empty">No screens open</div>')
      + '<div class="erp-tab-pop-sep"></div>'
      + '<button type="button" class="erp-tab-pop-item" data-tabact="others"' + (TABS.active ? '' : ' disabled') + '>Close other tabs</button>'
      + '<button type="button" class="erp-tab-pop-item" data-tabact="all"' + (TABS.list.length ? '' : ' disabled') + '>Close all tabs</button>';
    p.hidden = false;
  }
  function tabsRender() {
    const box = byId_('erpTabList'); if (!box) return;
    tabsLoad();
    const fa = frameActive();
    const homeOn = !fa && (shellUp() || !TABS.active);
    const home = TABS.el && TABS.el.querySelector('.erp-tab-home');
    if (home) home.classList.toggle('active', homeOn);
    box.innerHTML = TABS.list.map(t => {
      const on = t.id === TABS.active && !homeOn && (fa ? !!t.frame : !t.frame);
      return '<div class="erp-tab' + (on ? ' active' : '') + (t.frame ? ' copy' : '') + (TABS.warm.has(t.id) ? '' : ' cold') + '" role="tab" aria-selected="' + on + '" data-tabid="' + esc(t.id) + '" title="' + esc(t.title) + (TABS.warm.has(t.id) ? '' : ' (opens fresh)') + '\nRight-click: more · Ctrl+click: duplicate in new browser tab">'
           + (t.frame ? '<span class="erp-tab-cp" title="A separate copy of the form: its data stays in this tab">&#10697;</span>' : '')
           + '<span class="erp-tab-t">' + esc(t.title) + '</span>'
           + '<button type="button" class="erp-tab-x" data-tabclose="' + esc(t.id) + '" title="Close tab" aria-label="Close ' + esc(t.title) + '">&#10005;</button></div>';
    }).join('');
    const act = box.querySelector('.erp-tab.active');
    if (act && act.scrollIntoView) act.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /* select() is the sidebar's one way into a place. The wrapper records the
     step once it has really happened: a Dashboard / Coming Soon page shown
     in the shell, or a screen that opened straight away. A screen that waits
     on a gate is recorded when it opens (sarvNavigateFromHome wrapper). */
  // the forms a second tab copy is offered for (store-core.js › sarvFormBusy_ knows them)
  const FORM_GO = { IN: 1, IN_NB: 1, OUT: 1, ISSUE: 1 };
  async function selectBusyAsk(modKey, leafLabel, leaf, why) {
    const mod = MODULES.find(m => m.key === modKey);
    const name = leaf.label + (mod && mod.store ? ' · ' + mod.label : '');
    const msg = name + '\n\nThe form already in use: ' + why + '.\n\nOpen a NEW tab with its own empty form (the open one stays as it is), or go to the open one?';
    let c = null;
    if (window.IosDialog && IosDialog.choose) c = await IosDialog.choose(msg, [{ label: 'New tab', value: 'new', bold: true }, { label: 'Go to the open one', value: 'go' }, { label: 'Cancel', value: '', cancel: true }], { title: 'Open ' + leaf.label });
    else c = window.confirm(msg + '\n\nOK = New tab, Cancel = go to the open one') ? 'new' : 'go';
    if (c === 'new') { tabsOpenFrame({ m: modKey, l: leafLabel || null }); return; }
    if (c !== 'go') return;
    const panel = (leaf.go === 'OUT' || leaf.go === 'ISSUE') ? 'outwardPanel' : 'inwardPanel';
    const open = TABS.list.find(x => !x.frame && x.key === panel);
    if (open && TABS.warm.has(open.id)) tabsActivate(open.id);
    else { NAV.skipBusy = true; try { select(modKey, leafLabel); } finally { NAV.skipBusy = false; } }
  }
  function select(modKey, leafLabel) {
    /* TAB COPIES: the same form asked for again while the page's own one is busy (an edit open / data typed): ask New tab or
       Go to it. Never for a replay / cold tab / address (navOpen), inside a copy, or after the answer "Go to it". */
    if (!EMBED && !NAV.inOpen && !NAV.skipBusy && !NAV.restoring) {
      const mod0 = MODULES.find(m => m.key === modKey);
      const lf0 = mod0 && leafLabel ? (mod0.children || []).find(l => l.label === leafLabel) : null;
      if (lf0 && FORM_GO[lf0.go] && typeof window.sarvFormBusy_ === 'function') {
        let why = ''; try { why = window.sarvFormBusy_(lf0.go) || ''; } catch (e) { why = ''; }
        if (why) { selectBusyAsk(modKey, leafLabel, lf0, why); return; }
      }
    }
    const st = { m: modKey, l: leafLabel || null };
    NAV.lastLeaf = st; NAV.opened = false;
    NAV.quiet++;
    let r;
    try { r = selectInner(modKey, leafLabel); } finally { NAV.quiet--; }
    const s = byId_('erpShell');
    const shellPage = s && s.classList.contains('open') && !s.classList.contains('drawer')
                      && current === modKey && (currentLeaf || null) === (leafLabel || null);
    if (NAV.opened || shellPage) navPush(st);
    return r;
  }
  function selectInner(modKey, leafLabel) {
    const mod = MODULES.find(m => m.key === modKey); if (!mod) return;
    // Switched off in Tab Visibility while this screen was open — land the
    // user somewhere they are allowed instead of on a module that is gone.
    if (!moduleVisible(mod)) { landing(); return; }
    const leaf = leafLabel ? (mod.children || []).find(l => l.label === leafLabel) : null;

    /* Store 1 / Store 2: switch the Store screens to this leaf's store first.
       Store 1 needs sql/STORE1_MIGRATION.sql; until it has run the leaf says
       so and opens nothing, so no entry can be booked that would land in
       Store 2. The check is asked once, then answered from memory. */
    if (leaf && leaf.store && typeof window.sarvSetStore === 'function') {
      if (leaf.store === 'STORE 1' && typeof sarvHasStoreCol !== 'undefined' && sarvHasStoreCol !== true) {
        if (sarvHasStoreCol === false) {
          if (typeof showToast === 'function') showToast('Store 1 is not set up yet. Admin: run sql/STORE1_MIGRATION.sql in the Supabase SQL Editor.', 'warn');
          return;
        }
        sarvStoreReady_('STORE 1').then(() => select(modKey, leafLabel));
        return;
      }
      window.sarvSetStore(leaf.store);
    }
    /* ITEM MASTER = TWO PAGES (2026-12-19): the sidebar's Item Master first asks Stock item / Non-stock item (store-core.js › sarvAskItemKind), then
       opens that page. Item Stock is always the stock page. A history / reload replay (NAV.restoring) keeps the page the user last had. */
    if (leaf && leaf.go === 'MASTER' && leaf.sub === 'itemMasterSub' && typeof window.sarvImSetKind === 'function') {
      if (leaf.itemStock) window.sarvImSetKind('STOCK');
      else if (window.__imKindPick) window.sarvImSetKind(window.__imKindPick);
      else if (!NAV.restoring && typeof window.sarvAskItemKind === 'function') {
        window.sarvAskItemKind().then(k => {
          if (!k) return;
          window.__imKindPick = k;
          try { select(modKey, leafLabel); } finally { window.__imKindPick = null; }
        });
        return;
      }
    }
    // Item Stock = the Item Master showing one store's stock; any other way into it shows both.
    const imMode = leaf && leaf.itemStock ? leaf.store : null;
    const imChanged = typeof sarvItemMasterStore !== 'undefined' && imMode !== sarvItemMasterStore;
    if (leaf && leaf.go === 'MASTER' && typeof window.sarvSetItemMasterStore === 'function') window.sarvSetItemMasterStore(imMode);

    // Its own app in a new tab (Order Form, Packing), never the ERP iframe.
    if (leaf && leaf.external && leafVisible(leaf)) { openExternal(leaf); return; }
    // A function, not a screen (PO Details Report opens as a popup).
    if (leaf && leaf.action && leafLive(leaf)) { runAction(leaf); return; }
    // A leaf that points at a screen that already exists: hand straight over
    // to that screen's own button. Nothing is reimplemented here.
    if (leaf && leafLive(leaf)) {
      open(leaf.go, leaf.sub, leaf.poMode);
      // The Item Master's figures were read for the other mode: read them again.
      if (leaf.go === 'MASTER' && (imChanged || imMode) && typeof window.loadItemMaster === 'function') {
        const mp = document.getElementById('masterDataPanel');
        if (mp && mp.style.display !== 'none') window.loadItemMaster();
      }
      return;
    }

    /* From here on it is the Dashboard or a Coming Soon page, and both need
       the main column, which is hidden in drawer mode. So if we are in a
       drawer, it expands into the full shell. */
    exitDrawer();
    current = modKey; currentLeaf = leaf ? leaf.label : null;
    if (!mod.dashboard) openMenu = modKey;
    renderNav();
    if (mod.dashboard) renderDashboard(); else renderSoon(mod, leaf);
    const body = byId_('erpBody'); if (body) body.scrollTop = 0;
    if (window.innerWidth <= 860) { const s = byId_('erpShell'); if (s) s.classList.add('side-hidden'); }
  }

  /* Opens an existing module by clicking its ORIGINAL home button. The shell is
     NOT hidden here on purpose: Inward (NB) asks for its passkey and Inward /
     Outward ask for a Nature first, and either can be cancelled — hiding the
     shell up front would drop the user onto a bare app behind it. The shell is
     taken down by the sarvNavigateFromHome wrapper instead, which only runs
     once every gate has passed. */
  /* Order Form / Packing: a new browser tab on the standalone page. Same origin,
     so the page picks up the ERP login from localStorage (sso-gate.js) and
     needs no second login. */
  function openExternal(leaf) {
    let w = null;
    try { w = window.open(leaf.external, '_blank'); } catch (e) { w = null; }
    if (w) { try { w.opener = null; } catch (e) {} return; }
    if (typeof showToast === 'function') {
      showToast('The browser blocked the new tab. Allow pop-ups for this site, or open <a href="' +
        esc(leaf.external) + '" target="_blank" rel="noopener">' + esc(leaf.label) + '</a> here.', 'warn');
    }
  }
  /* After the PO screen opened: land on the sub-panel this leaf is for. The
     panel's own buttons are clicked, so each sub-panel loads its data exactly
     as when it is clicked by hand. */
  function openPoMode() {
    const fp = document.getElementById('fullPurchasePanel');
    if (!fp || fp.style.display === 'none') return;      // a gate stopped it
    applyOnlySub();
    const vis = id => { const b = document.getElementById(id); return b && b.style.display !== 'none' ? b : null; };
    const rep = document.getElementById('p_poReportPanel');
    const onReport = rep && rep.style.display !== 'none';
    if (poOnly === 'report') {
      const b = vis('p_poSubReportBtn'); if (b) b.click();
    } else if (onReport) {
      const b = vis('p_poSubPendingBtn') || vis('p_poSubListBtn'); if (b) b.click();
    }
    applyOnlySub();
  }
  function runAction(leaf) {
    try { window[leaf.action](); }
    catch (e) {
      console.warn('[ERP] ' + leaf.action + ' failed:', e.message || e);
      if (typeof showToast === 'function') showToast(leaf.label + ' could not open: ' + (e.message || e), 'error');
    }
  }

  function open(go, sub, poMode) {
    const btn = document.querySelector('#sarvHomeDashboard .sarv-home-row[data-go="' + go + '"]');
    if (!btn) {
      if (typeof showToast === 'function') showToast('This screen is not available in this build.', 'warn');
      return;
    }
    // Same reason as onlySub below: set BEFORE the click, so the panel's own
    // sarvEnsureVisibleSubTabs_ already sees the restricted strip.
    poOnly = (go === 'PO') ? (poMode || 'build') : null;
    /* The restriction is set BEFORE the click. Inside btn.click(),
       sarvNavigateFromHome runs its own sarvEnsureVisibleSubTabs_; if onlySub
       still held the old value at that point, it would switch to the old
       tab. Setting it first makes that same ensureVisible land on our tab
       (its rule: if the current tab's button is hidden, move to the first
       visible one). */
    onlySub = (go === 'MASTER') ? (sub || null) : null;
    btn.click();
    if (go === 'PO') { openPoMode(); return; }
    if (!sub || typeof switchMasterSubTab !== 'function') return;
    /* Switch the sub-tab only if the panel actually opened. If a gate
       (Inward NB passkey, Nature chooser) stopped in between, switching
       makes no sense. Master Data has no gate today, but we should not
       rely on that. */
    const mp = document.getElementById('masterDataPanel');
    if (mp && mp.style.display !== 'none') {
      switchMasterSubTab(sub);
      applyOnlySub();        // last step, after the switch
    }
  }

  /* Where the shell opens. Normally the Dashboard — but an Admin may switch
     ERP_DASH off for a role, so fall back to that role's first visible module
     rather than rendering a page they were not given. */
  function landing() {
    exitDrawer();     // the landing content goes in the main column
    const vis = visibleModules();
    if (!vis.length) {
      current = null; currentLeaf = null; openMenu = null;
      renderNav();
      byId_('erpBody').innerHTML =
        '<div class="erp-soon"><div class="big">' + I.lock + '</div>' +
        '<h2>No modules are enabled</h2>' +
        '<p>No sidebar module is switched ON for this role. Ask the Admin to enable ' +
        '<b>Master Data › Settings › Admin Panel › Tab Visibility</b> and turn ' +
        '“ERP Shell › Sidebar Modules” ON.</p></div>';
      return;
    }
    const dash = vis.find(m => m.dashboard);
    if (dash) select(dash.key);
    else select(vis[0].key, (moduleLeaves(vis[0])[0] || {}).label);
  }

  function show() {
    const s = byId_('erpShell'); if (!s) return;
    document.body.classList.add('erp-shell-open');
    s.classList.add('open');
    s.classList.remove('drawer');   // full shell, out of drawer mode
    setLauncher(false);             // the shell itself is in front; no handle needed
    syncUser();
    qnPlace();
    const mod = MODULES.find(m => m.key === current);
    // First open, or the module we were on is no longer allowed.
    if (!mod || !moduleVisible(mod)) { landing(); return; }
    renderNav();
    if (mod.dashboard) renderDashboard();
    /* The shell page now in front is a step (Back / Forward). On the first
       show of a visit this is the replace that starts the history; the
       same place twice in a row is never added. */
    navPush({ m: current, l: currentLeaf || null });
  }
  /* The shell goes down because a screen is opening, so the edge handle
     comes up. This is the only place that turns the launcher on, and it is
     the single path for all the live screens (the sarvNavigateFromHome /
     activatePanel wrappers), so no screen can end up without the handle. */
  function hide() {
    const s = byId_('erpShell'); if (!s) return;
    s.classList.remove('open', 'drawer');
    document.body.classList.remove('erp-shell-open');
    setLauncher(true);
    qnPlace();
  }

  /* Deep link: index.html?tt=<filters> opens Task › Task Tracker with those
     filters (fms.html#tasks/<filters>, see ttApplyLink in fms-tasks.js). Sent
     by Task Manager › EA Delegation › "Task Tracker". The login and the Tab
     Visibility matrix may still be on their way when the page opens, so it is
     tried each time the shell comes up or access is applied, until it works
     or DEEP_WAIT has passed; after that the user is told why it did not open. */
  const DEEP_WAIT = 10000;
  let deepTt = null, deepUntil = 0;
  function tryDeepLink() {
    if (deepTt === null || typeof window.erpGoLeaf !== 'function') return;
    const gate = byId_('sarvLoginGate');
    if (gate && gate.style.display !== 'none') return;           // not logged in yet
    // Taken before erpGoLeaf: it goes Home first, and Home calls back in here.
    const p = deepTt; deepTt = null;
    if (window.erpGoLeaf('TASK', 'Task Tracker')) {
      const fr = byId_('fmsFrame');
      if (fr) fr.setAttribute('src', (fr.dataset.src || 'fms.html') + '#tasks/' + encodeURIComponent(p));
      return;
    }
    if (Date.now() < deepUntil) { deepTt = p; return; }
    if (typeof showToast === 'function') showToast('Task Tracker could not open: Task › Task Tracker is not switched on for this login.', 'warn');
  }

  function syncUser() {
    let label = '—';
    try {
      if (typeof sarvLoginLabel_ === 'function') label = sarvLoginLabel_() || '—';
    } catch (e) {}
    const t = byId_('erpUserText'); if (t) t.textContent = label;
    const a = byId_('erpAvatar');
    if (a) {
      const words = String(label).replace(/[^A-Za-z ]/g, ' ').trim().split(/\s+/).filter(Boolean);
      a.textContent = words.length ? words.slice(0, 2).map(w => w[0].toUpperCase()).join('') : '—';
    }
  }

  /* ══ COMING SOON ═════════════════════════════════════════════════════ */
  function renderSoon(mod, leaf) {
    const title = leaf ? leaf.label : mod.label;
    byId_('erpBody').innerHTML =
      '<div class="erp-crumb">Home / <b>' + esc(mod.label) + '</b>' +
        (leaf ? ' / ' + esc(leaf.label) : '') + '</div>' +
      '<div class="erp-pagehead"><h1>' + mod.icon + ' ' + esc(title) + '</h1>' +
        '<span class="sub">' + esc(mod.label) + ' module</span></div>' +
      '<div class="erp-soon">' +
        '<div class="big">' + mod.icon + '</div>' +
        '<div class="mod">' + esc(mod.label) + '</div>' +
        '<h2>' + esc(title) + '</h2>' +
        '<div class="tag">COMING SOON</div>' +
        '<p>This screen will arrive in a future update. Navigation and the module ' +
          'map are ready; the form, list and report are still being built.</p>' +
        (leaf && leaf.hint
          ? '<p style="color:#1d4ed8;font-weight:700;">For now: ' + esc(leaf.hint) + '</p>'
          : '') +
        '<button type="button" class="back" id="erpSoonBack">← Back to Dashboard</button>' +
      '</div>';
    const b = byId_('erpSoonBack'); if (b) b.addEventListener('click', () => select('DASH'));
  }

  /* ══ DASHBOARD ═══════════════════════════════════════════════════════
     Six gradient KPI tiles plus a quick-open grid of every screen that is
     live for this role.

     ON THE NUMBERS: every figure and every sparkline point below is read from
     the database. The skill asks for a week-over-week trend badge and a 7-day
     sparkline; rather than invent either (a made-up trend on a factory MIS is
     worse than no trend), each tile fetches only the last 14 days of its own
     date column — a small, bounded result — and the series and the WoW % are
     computed from that. A tile whose query fails says so and offers a retry;
     none of them ever renders a placeholder figure. */
  const TILES = [
    { key: 'pr_pending', title: 'Pending PRs', grad: 'g0',
      note: 'Trend: new PRs per day',
      count: sb => sb.from('purchase_requirements').select('id', { count: 'exact', head: true }).eq('status', 'Pending'),
      series: { table: 'purchase_requirements', col: 'request_date' } },

    /* Open = still expecting material. Written as a POSITIVE list rather than
       "not in (Received, Cancelled, Rejected, Closed (Short))": the excluded
       set contains "Closed (Short)", and hand-building a PostgREST
       not.in.("…") string around a value with its own parentheses is exactly
       the kind of quoting that silently matches nothing. .in() lets the client
       do the escaping. */
    { key: 'po_open', title: 'Open POs', grad: 'g1',
      note: 'Trend: new POs per day',
      count: sb => sb.from('purchase_orders').select('id', { count: 'exact', head: true })
        .in('status', ['Generated', 'GM/CEO Approved', 'MD Approved', 'Vendor Verified', 'Partially Received']),
      series: { table: 'purchase_orders', col: 'po_date' } },

    { key: 'inward', title: 'Inward (last 7 days)', grad: 'g2', wow: true,
      note: 'Receipts in the last 7 days',
      series: { table: 'inward_entries', col: 'created_at' } },

    { key: 'outward', title: 'Outward (last 7 days)', grad: 'g3', wow: true,
      note: 'Dispatches in the last 7 days',
      series: { table: 'outward_entries', col: 'created_at' } },

    { key: 'designs', title: 'Live Designs', grad: 'g4',
      note: 'Trend: new designs per day',
      count: sb => sb.from('design_master').select('id', { count: 'exact', head: true }).eq('status', 'LIVE'),
      series: { table: 'design_master', col: 'created_at' } },

    { key: 'pr_done', title: 'PR Completed', grad: 'g5',
      note: 'Material received in store',
      count: sb => sb.from('purchase_requirements').select('id', { count: 'exact', head: true }).eq('status', 'Completed'),
      series: { table: 'purchase_requirements', col: 'request_date' } },
  ];

  const dayKey = d => {
    const t = new Date(d);
    return isNaN(t) ? null :
      t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  };
  function lastNDays(n) {
    const out = [], now = new Date();
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      out.push(dayKey(d));
    }
    return out;
  }

  function sparkSvg(data) {
    const w = 200, h = 40;
    if (!data || data.length < 2) return '';
    const max = Math.max.apply(null, data), min = Math.min.apply(null, data);
    const at = i => {
      const x = (i / (data.length - 1)) * w;
      const y = h - ((data[i] - min) / ((max - min) || 1)) * h;
      return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    };
    let pts = '', dots = '';
    for (let i = 0; i < data.length; i++) {
      const p = at(i);
      pts += p[0] + ',' + p[1] + ' ';
      dots += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' +
        (i === data.length - 1 ? 3.6 : 2.2) + '" fill="currentColor"></circle>';
    }
    return '<svg class="kpi-spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' +
      '<polyline points="' + pts.trim() + '" fill="none" stroke="currentColor" stroke-width="2"' +
      'vector-effect="non-scaling-stroke"></polyline>' + dots + '</svg>';
  }

  function tileHtml(t, state) {
    if (state.loading) {
      return '<div class="kpi is-load"><div class="kpi-trend">…</div>' +
        '<div class="kpi-title">' + esc(t.title) + '</div>' +
        '<div class="kpi-value">—</div><div class="kpi-note">Loading…</div></div>';
    }
    if (state.error) {
      return '<div class="kpi is-err"><div class="kpi-title">' + esc(t.title) + '</div>' +
        '<div class="kpi-value">—</div>' +
        '<div class="kpi-note">' + esc(state.error) + '</div>' +
        '<button type="button" class="kpi-retry" data-retry="' + t.key + '">↻ Try again</button></div>';
    }
    const trend = (state.trend == null) ? '' :
      '(' + (state.trend >= 0 ? '+' : '') + state.trend.toFixed(1) + '% ' + (state.trend < 0 ? '↓' : '↑') + ')';
    return '<div class="kpi ' + t.grad + '">' +
      '<div class="kpi-trend">' + (trend || '&nbsp;') + '</div>' +
      '<div class="kpi-title">' + esc(t.title) + '</div>' +
      '<div class="kpi-value">' + esc(state.value) + '</div>' +
      '<div class="kpi-note">' + esc(t.note || '') + '</div>' +
      sparkSvg(state.spark) + '</div>';
  }

  const tileState = {};
  let lastTileLoad = 0;     // throttles the refetch on every return Home
  function paintTiles() {
    const wrap = byId_('erpTiles'); if (!wrap) return;
    wrap.innerHTML = TILES.map(t => tileHtml(t, tileState[t.key] || { loading: true })).join('');
    wrap.querySelectorAll('[data-retry]').forEach(b =>
      b.addEventListener('click', () => loadTile(TILES.find(x => x.key === b.dataset.retry))));
  }

  async function loadTile(t) {
    if (!t) return;
    tileState[t.key] = { loading: true };
    paintTiles();
    const ready = (typeof SB_READY !== 'undefined' && SB_READY && typeof SB !== 'undefined' && SB);
    if (!ready) { tileState[t.key] = { error: 'Supabase is not connected' }; paintTiles(); return; }
    try {
      // 14 days, so the last 7 can be compared with the 7 before them.
      const days = lastNDays(14);
      const since = days[0];
      const q = await SB.from(t.series.table).select(t.series.col + ',notes')
        .gte(t.series.col, since).limit(5000);
      let rows = q.error ? null : (q.data || []);
      // notes only exists on the store tables; retry without it if rejected.
      if (q.error && /notes|column/i.test(q.error.message || '')) {
        const q2 = await SB.from(t.series.table).select(t.series.col).gte(t.series.col, since).limit(5000);
        if (q2.error) throw q2.error;
        rows = q2.data || [];
      } else if (q.error) throw q.error;

      const per = {};
      days.forEach(d => { per[d] = 0; });
      rows.forEach(r => {
        // A cancelled store record is not a receipt — same rule the rest of
        // the app applies through isStoreRecordCancelled_.
        if (typeof isStoreRecordCancelled_ === 'function' && r.notes &&
            isStoreRecordCancelled_(r.notes)) return;
        const k = dayKey(r[t.series.col]);
        if (k && per[k] != null) per[k]++;
      });
      const series = days.map(d => per[d]);
      const last7 = series.slice(7), prev7 = series.slice(0, 7);
      const sum = a => a.reduce((x, y) => x + y, 0);

      let value, trend = null;
      if (t.count) {
        const c = await t.count(SB);
        if (c.error) throw c.error;
        value = c.count == null ? '—' : String(c.count);
      } else {
        value = String(sum(last7));
      }
      if (t.wow) {
        const p = sum(prev7);
        trend = p ? ((sum(last7) - p) / p) * 100 : (sum(last7) ? 100 : 0);
      }
      tileState[t.key] = { value: value, spark: last7, trend: trend };
    } catch (e) {
      const miss = /does not exist|schema cache|Could not find the table/i.test(e.message || '');
      tileState[t.key] = { error: miss ? 'Table not created yet' : (e.message || 'Query failed') };
      console.warn('[ERP] KPI ' + t.key + ' failed:', e.message || e);
    }
    paintTiles();
  }

  function renderDashboard() {
    // Every live screen this role may open, as a quick-open card — the old tile
    // home's job, kept so nothing became harder to reach than it was.
    const quick = [];
    visibleModules().forEach(mod => moduleLeaves(mod).forEach(leaf => {
      if (leafLive(leaf)) quick.push({ mod: mod, leaf: leaf });
    }));

    byId_('erpBody').innerHTML =
      '<div class="erp-crumb">Home / <b>Dashboard</b></div>' +
      '<div class="erp-pagehead"><h1>Production &amp; Store Dashboard</h1>' +
        '<span class="sub">Live figures from Supabase</span></div>' +
      '<div class="erp-tiles" id="erpTiles"></div>' +
      '<div class="erp-pagehead"><h1>Live screens</h1>' +
        '<span class="sub">' + quick.length + ' screens</span></div>' +
      '<div class="erp-quick" id="erpQuick"></div>';

    const qwrap = byId_('erpQuick');
    qwrap.innerHTML = quick.map((q, i) =>
      '<button type="button" data-q="' + i + '">' +
        '<span class="q-ico">' + q.mod.icon + '</span>' +
        '<span class="q-txt"><b>' + esc(q.leaf.label) + '</b><small>' + esc(q.mod.label) + '</small></span>' +
      '</button>').join('') ||
      '<div style="font-size:12px;color:#64748b;">No screens are live for this role.</div>';
    qwrap.querySelectorAll('[data-q]').forEach(b =>
      b.addEventListener('click', () => {
        const q = quick[+b.dataset.q];
        select(q.mod.key, q.leaf.label);
      }));

    paintTiles();
    /* Coming back Home re-renders the dashboard, and refetching six KPIs every
       single time would put the user on a slow connection through a round of
       spinners just for passing through. Refetched when the figures are over a
       minute old, painted from what is already in hand otherwise. */
    const now = Date.now();
    if (now - lastTileLoad > 60000) { lastTileLoad = now; TILES.forEach(loadTile); }
  }

  /* ══ QUICK NAV: top centre search, on every screen ═════════════════
     On any screen (Inward, PO, Master Data, Lot Card ...), a search box at
     the top centre: type "po", "inward" or "brand", press Enter, and that
     screen opens. Reaching another screen used to mean MENU → module →
     leaf; now two or three letters are enough.

     It follows the sidebar's rules, so it can never grant extra access: the
     list comes from visibleModules() / moduleLeaves() (Tab Visibility +
     ERP_* rows), and opening goes through select(), which for a live screen
     clicks its REAL home button (passkey, Nature chooser and so on all
     still apply). Coming Soon leaves are listed too, lower down and tagged
     "SOON".

     There is a single input that moves (qnPlace): in the middle of the
     shell's top bar while the shell is open, otherwise in the middle of
     whichever screen <header> is visible (Store or Purchase). One input
     means the typed text, focus and recent list can never get out of sync.

     Keyboard: Ctrl+K (⌘K on Mac) or "/" from anywhere, including from inside
     the Order Form / Packing / Lot Card iframes in the ERP. ↑ ↓ to choose,
     Enter to open, Esc to close. Focus on an empty box = recently opened. */
  const QN_RECENT_KEY = 'erp_qn_recent';
  // Words people type that are not in the label, like "grn", "indent", "vendor".
  const QN_WORDS = {
    IN: 'inward grn receipt material in maal aaya bill',
    IN_NB: 'inward nb non billable non-billable returnable',
    OUT: 'outward dispatch gate pass maal gaya',
    ISSUE: 'issue store issue material issue department',
    TRACKER: 'item tracker stock ledger balance',
    REPAIR: 'repair challan repair tracker',
    REPORTS: 'print history reports pdf',
    PR: 'pr purchase requirement indent requisition',
    PO: 'po purchase order generate build vendor',
    APPROVAL_APP: 'approval mobile approve sign',
    PRODUCTION: 'design master design catalogue sku shade',
    PRINTING_LOT: 'printing lot card print',
    TRIMS: 'trims packing material manager',
    SOP_MASTER: 'sop standard operating procedure work instruction training designation steps',
    CATALOG_MAKER: 'catalog catalogue maker template brochure product pdf cover page design',
    PRICE_LIST: 'price list rate list pricelist rates wef w.e.f sales blanket price pdf daam rate list banao',
    FMS_BUILDER: 'fms flow management system builder process steps doer tat flow chart workflow',
    FMS_VIEW: 'fms view tracker flow records planned actual delay my steps done pending kaam',
    TASK_TRACKER: 'task tracker all tasks checklist ea delegation complaint pending delayed kaam',
    TT_ESCALATIONS: 'escalation escalations level delayed late ticket',
    TT_SCORECARD: 'scorecard score card performance employee rating',
    TT_PLANACTUAL: 'plan vs actual planned actual tat delay activity',
    ORDER_FORM: 'sales order form so booking',
    PACKING: 'packing dispatch slip',
    COMPLAINT_APP: 'complaint support ticket'
  };
  const QN_SUB_WORDS = {
    itemMasterSub: 'items item code slicer stock msv',
    supplierMasterSub: 'supplier vendor party',
    employeeMasterSub: 'employee staff',
    contractorMasterSub: 'contractor thekedar firm labour',
    machineMasterSub: 'machine',
    fabricMasterSub: 'fabric quality',
    brandMasterSub: 'brand item code rates',
    buyerMasterSub: 'buyer agency party customer',
    trimRateMasterSub: 'trims rate packing rate',
    dropdownMasterSub: 'dropdown slicer list values',
    settingsSub: 'admin settings users roles tab visibility feature access password pin'
  };

  let qnWrap = null, qnInput = null, qnPanel = null, qnFloat = null;
  let qnItems = [], qnSel = 0;

  const qnKeyOf = e => e.mod.key + '|' + (e.leaf ? e.leaf.label : '');
  function qnRecent() {
    try { const a = JSON.parse(localStorage.getItem(QN_RECENT_KEY) || '[]'); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function qnPushRecent(k) {
    const a = qnRecent().filter(x => x !== k); a.unshift(k);
    try { localStorage.setItem(QN_RECENT_KEY, JSON.stringify(a.slice(0, 6))); } catch (e) {}
  }

  /* Rebuilt every time. Tab Visibility can change in between (an Admin's
     Save), and a stale list would leave a path open to a closed screen. */
  function qnIndex() {
    const out = [];
    visibleModules().forEach(mod => {
      if (mod.dashboard) {
        out.push({ mod, leaf: null, label: mod.label, live: true, words: 'home dashboard kpi' });
        return;
      }
      moduleLeaves(mod).forEach(leaf => out.push({
        mod, leaf, label: leaf.label, live: leafLive(leaf),
        words: (leaf.words || QN_WORDS[leaf.go] || '') + ' ' + (QN_SUB_WORDS[leaf.sub] || '')
      }));
    });
    return out;
  }

  /* Every word must match somewhere (AND). A 1-2 letter word only counts at
     the START of a word; otherwise "po" would also hit Re-po-rts and
     Sup-po-rt and bury PO Generation. A label match beats a module /
     keyword match; live and recently opened screens rank higher. */
  function qnScore(e, toks, recent) {
    const label = e.label.toLowerCase();
    const mod = e.mod.label.toLowerCase();
    const words = ' ' + (label + ' ' + mod + ' ' + e.words.toLowerCase()).replace(/[^a-z0-9]+/g, ' ') + ' ';
    const hay = label + ' ' + mod + ' ' + e.words.toLowerCase();
    const wl = ' ' + label.replace(/[^a-z0-9]+/g, ' ');
    let s = 0;
    for (const t of toks) {
      const atStart = words.indexOf(' ' + t) >= 0;
      if (t.length < 3 ? !atStart : hay.indexOf(t) < 0) return -1;
      // Start of any word in the label; the first word gets no extra weight,
      // so "inward" keeps Material Inward (first in the sidebar) above Inward (NB).
      if (wl.indexOf(' ' + t) >= 0) s += 20;
      else if (label.indexOf(t) >= 0) s += 12;
      else if ((' ' + mod).indexOf(' ' + t) >= 0) s += 8;
      else s += 5;
    }
    if (e.live) s += 25;
    const ri = recent.indexOf(qnKeyOf(e));
    if (ri >= 0) s += 8 - ri;
    return s;
  }

  // Bold the matched parts: split the raw text, then escape each piece.
  function qnMark(text, toks) {
    const ts = toks.filter(Boolean).map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!ts.length) return esc(text);
    const re = new RegExp('(' + ts.join('|') + ')', 'ig');
    return String(text).split(re).map((p, i) => i % 2 ? '<mark>' + esc(p) + '</mark>' : esc(p)).join('');
  }

  function qnRender() {
    if (!qnPanel) return;
    const q = qnInput.value.trim().toLowerCase();
    const toks = q.split(/\s+/).filter(Boolean);
    const all = qnIndex(), recent = qnRecent();
    let html = '';
    if (!toks.length) {
      const rec = recent.map(k => all.find(e => qnKeyOf(e) === k)).filter(Boolean).slice(0, 5);
      const live = all.filter(e => e.live && rec.indexOf(e) < 0);
      qnItems = rec.concat(live);
      if (rec.length) html += '<div class="erp-qn-head">Recently opened</div>' + rec.map((e, i) => qnRow(e, i, [])).join('');
      html += '<div class="erp-qn-head">● Live screens</div>' + live.map((e, i) => qnRow(e, rec.length + i, [])).join('');
    } else {
      qnItems = all.map(e => ({ e, s: qnScore(e, toks, recent) }))
        .filter(x => x.s >= 0)
        .sort((a, b) => b.s - a.s)
        .slice(0, 12)
        .map(x => x.e);
      html = qnItems.length
        ? qnItems.map((e, i) => qnRow(e, i, toks)).join('')
        : '<div class="erp-qn-empty">No screen matches “' + esc(q) + '”.<br>' +
          '<small>Try: inward, po, item master, brand, lot card…</small></div>';
    }
    if (qnSel >= qnItems.length) qnSel = 0;
    qnPanel.innerHTML = '<div class="erp-qn-list">' + html + '</div>' +
      '<div class="erp-qn-foot"><span><kbd>↑</kbd><kbd>↓</kbd> to choose</span>' +
      '<span><kbd>Enter</kbd> to open</span><span><kbd>Esc</kbd> to close</span></div>';
    qnHighlight();
  }
  function qnRow(e, i, toks) {
    return '<button type="button" class="erp-qn-row' + (e.live ? '' : ' soon') + '" data-i="' + i + '">' +
      '<span class="erp-qn-ico">' + e.mod.icon + '</span>' +
      '<span class="erp-qn-txt"><b>' + qnMark(e.label, toks) + '</b>' +
        (e.leaf ? '<small>' + qnMark(e.mod.label, toks) + '</small>' : '') + '</span>' +
      (e.live ? '<span class="erp-qn-tag live">● Open</span>' : '<span class="erp-qn-tag">SOON</span>') +
      '</button>';
  }
  function qnHighlight() {
    if (!qnPanel) return;
    qnPanel.querySelectorAll('.erp-qn-row').forEach(r => {
      const on = +r.dataset.i === qnSel;
      r.classList.toggle('sel', on);
      if (on) r.scrollIntoView({ block: 'nearest' });
    });
  }

  // Dropdown right under the input; fixed, because the header's overflow
  // would clip it. Full width on phones.
  function qnPosition() {
    if (!qnPanel || !qnInput) return;
    const r = qnInput.getBoundingClientRect();
    const vw = window.innerWidth;
    const w = Math.min(vw - 16, Math.max(r.width, 420));
    let left = r.left + r.width / 2 - w / 2;
    left = Math.max(8, Math.min(left, vw - w - 8));
    qnPanel.style.left = left + 'px';
    qnPanel.style.top = (r.bottom + 6) + 'px';
    qnPanel.style.width = w + 'px';
    qnPanel.style.maxHeight = Math.max(160, window.innerHeight - r.bottom - 20) + 'px';
  }
  function qnOpenPanel() {
    if (!qnPanel) return;
    qnSel = 0;
    qnRender();
    qnPanel.style.display = 'flex';
    qnPosition();
    qnWrap.classList.add('focus');
  }
  function qnClosePanel() {
    if (qnPanel) qnPanel.style.display = 'none';
    if (qnWrap) qnWrap.classList.remove('focus');
  }

  function qnGo(e) {
    if (!e) return;
    qnPushRecent(qnKeyOf(e));
    qnInput.value = '';
    qnClosePanel();
    qnInput.blur();
    const s = byId_('erpShell');
    /* The Dashboard and Coming Soon pages are drawn in the shell's main
       column. If we are on a screen, go Home first (the same path as the
       Home button: Nature locks cleared, full-screen panel closed), then
       open the leaf. For a live screen, select() clicks its real button
       directly and the shell does not need to open. */
    if (!(e.leaf && leafLive(e.leaf)) && s && !s.classList.contains('open') &&
        typeof window.sarvGoHome === 'function') {
      window.sarvGoHome();
    }
    select(e.mod.key, e.leaf ? e.leaf.label : null);
    setTimeout(qnPlace, 0);
  }

  function qnFocus() {
    qnPlace();
    if (!qnAvailable()) return;
    try { window.focus(); } catch (e) {}
    qnInput.focus();
    qnInput.select();
  }
  function qnAvailable() {
    return !!(qnWrap && qnWrap.parentNode && qnWrap.offsetParent !== null);
  }
  const qnEditable = t => !!t && (t.isContentEditable ||
    /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''));
  function qnKey(ev) {
    const k = ev.key;
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && (k === 'k' || k === 'K')) {
      if (!qnWrap) return;
      ev.preventDefault();
      qnFocus();
      return;
    }
    if (k === '/' && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !qnEditable(ev.target)) {
      if (!qnWrap) return;
      ev.preventDefault();
      qnFocus();
    }
  }

  function qnLoggedIn() {
    const gate = byId_('sarvLoginGate');
    if (!gate) return true;
    return getComputedStyle(gate).display === 'none';
  }
  /* Where the input should sit right now: the full shell (not the drawer)
     → its top bar; otherwise the screen header that is visible. If neither
     exists (a new panel without a header), a small floating box at the top
     centre, so search is never missing. Nowhere before login. */
  function qnHost() {
    if (!qnLoggedIn()) return null;
    const s = byId_('erpShell');
    if (s && s.classList.contains('open')) {
      return s.classList.contains('drawer') ? null : byId_('erpTopCenter');
    }
    const hs = ['#fullPurchasePanel > header', '#storeInterface > header'];
    for (const sel of hs) {
      const h = document.querySelector(sel);
      if (h && h.offsetParent !== null && h.getBoundingClientRect().height > 0) return h;
    }
    return qnFloat;
  }
  function qnPlace() {
    if (!qnWrap) return;
    // Never move it while the user is typing; moving it in the DOM drops focus.
    if (document.activeElement === qnInput) { qnPosition(); return; }
    const host = qnHost();
    document.querySelectorAll('header.erp-qn-host').forEach(h => { if (h !== host) h.classList.remove('erp-qn-host'); });
    if (qnFloat) qnFloat.style.display = (host === qnFloat) ? 'flex' : 'none';
    if (!host) {
      // The drawer is open (it has its own sidebar search) or nobody is logged in.
      if (qnWrap.parentNode) qnWrap.parentNode.removeChild(qnWrap);
      qnClosePanel();
      return;
    }
    if (qnWrap.parentNode !== host) {
      qnClosePanel();
      if (host.tagName === 'HEADER') {
        // After the screen title when the header shows one (brand · title · search), else after the brand.
        const h1 = host.querySelector(':scope > .erp-hdr-title') || host.querySelector(':scope > h1');
        if (h1) h1.insertAdjacentElement('afterend', qnWrap); else host.insertBefore(qnWrap, host.firstChild);
        host.classList.add('erp-qn-host');
      } else {
        host.appendChild(qnWrap);
      }
    }
    qnHookFrames();
  }
  /* Apps opened inside the ERP (Order Form, Packing, Lot Card, Printing Lot,
     Trims) are iframes; when focus is inside one, Ctrl+K never reaches the
     parent. On the same origin we add the same listener to their document;
     on another origin we quietly skip it. Once per new document. */
  function qnHookFrames() {
    document.querySelectorAll('iframe').forEach(f => {
      try {
        const d = f.contentDocument;
        if (d && !d.__erpQnHooked) { d.addEventListener('keydown', qnKey); d.__erpQnHooked = true; }
      } catch (e) {}
    });
  }

  function qnInit() {
    qnWrap = document.createElement('div');
    qnWrap.className = 'erp-qn';
    qnWrap.innerHTML =
      '<span class="erp-qn-mag">' + I.search + '</span>' +
      '<input type="text" class="erp-qn-in" id="erpQnInput" autocomplete="off" spellcheck="false" ' +
        'placeholder="Search screens… (inward, po, item master)" aria-label="ERP screen search">' +
      '<kbd class="erp-qn-kbd" title="From anywhere: Ctrl+K or /">Ctrl K</kbd>';
    qnInput = qnWrap.querySelector('input');
    if (/Mac|iPhone|iPad/.test(navigator.platform || '')) qnWrap.querySelector('kbd').textContent = '⌘K';

    qnPanel = document.createElement('div');
    qnPanel.id = 'erpQnPanel';
    qnPanel.setAttribute('role', 'listbox');
    document.body.appendChild(qnPanel);

    qnFloat = document.createElement('div');
    qnFloat.id = 'erpQnFloat';
    document.body.appendChild(qnFloat);

    qnInput.addEventListener('focus', qnOpenPanel);
    qnInput.addEventListener('input', () => { qnSel = 0; qnRender(); qnPosition(); });
    qnInput.addEventListener('keydown', ev => {
      if (ev.key === 'ArrowDown') { ev.preventDefault(); if (qnItems.length) { qnSel = (qnSel + 1) % qnItems.length; qnHighlight(); } }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); if (qnItems.length) { qnSel = (qnSel - 1 + qnItems.length) % qnItems.length; qnHighlight(); } }
      else if (ev.key === 'Enter') { ev.preventDefault(); qnGo(qnItems[qnSel]); }
      else if (ev.key === 'Escape') {
        ev.preventDefault(); ev.stopPropagation();
        if (qnInput.value) { qnInput.value = ''; qnRender(); } else { qnClosePanel(); qnInput.blur(); }
      }
    });
    // Delay the blur slightly; otherwise the list closes before the click lands.
    qnInput.addEventListener('blur', () => setTimeout(() => {
      if (document.activeElement !== qnInput) { qnClosePanel(); qnPlace(); }
    }, 160));
    qnPanel.addEventListener('mousedown', ev => ev.preventDefault());   // keep focus in the input
    qnPanel.addEventListener('click', ev => {
      const row = ev.target.closest('.erp-qn-row');
      if (row) qnGo(qnItems[+row.dataset.i]);
    });
    qnPanel.addEventListener('mousemove', ev => {
      const row = ev.target.closest('.erp-qn-row');
      if (row && +row.dataset.i !== qnSel) { qnSel = +row.dataset.i; qnHighlight(); }
    });

    document.addEventListener('keydown', qnKey);
    /* There are so many ways to change screen (top nav links, Home buttons,
       links inside panels, login restore) that hooking each one would miss
       something. So: re-check the position one frame after every click, on
       resize, and on a light backstop interval. It is only a few
       querySelector calls and does nothing while the user is typing. */
    document.addEventListener('click', () => requestAnimationFrame(qnPlace), true);
    window.addEventListener('resize', () => { qnPlace(); qnPosition(); });
    window.addEventListener('scroll', () => { if (qnPanel.style.display === 'flex') qnPosition(); }, true);
    setInterval(qnPlace, 1200);
    qnPlace();
  }

  /* ══ JOINING IN ══════════════════════════════════════════════════════
     Two wrappers, no edits to store-core.js. Both targets are function
     DECLARATIONS there, so reassigning the window property also redirects the
     calls store-core.js makes to them internally (unlike a const/let, which
     could not be intercepted this way).

     Done on DOMContentLoaded, after store-core.js has evaluated and after its
     own DOMContentLoaded handler has restored any saved login — so the first
     sarvGoHome() of the session already lands on the shell. */
  document.addEventListener('DOMContentLoaded', () => {
    if (!document.getElementById('sarvHomeDashboard')) {
      console.warn('[ERP] #sarvHomeDashboard not found — shell not installed.');
      return;
    }
    build();
    if (!EMBED) tabsBuild();   // the open-screens tab strip along the top (a tab copy has none: its parent's strip shows it)
    htInit();      // each screen's title in the header line
    /* Opened with a screen in the address (a reload, or a link someone sent):
       remembered BEFORE anything below can show the shell, and opened once the
       login is in place (navPush, at the first place of the visit). The
       Dashboard address needs nothing. */
    try {
      const st = navParse(location.hash);
      const dash = MODULES.find(m => m.dashboard);
      if (st && !(dash && st.m === dash.key && !st.l)) NAV.pending = st;
      // ?dup=1 (a duplicated tab) is read once (TAB_DUP) and taken off the address.
      if (TAB_DUP) {
        const qs = new URLSearchParams(location.search); qs.delete('dup');
        history.replaceState(history.state, '', location.pathname + (qs.toString() ? '?' + qs : '') + location.hash);
      }
    } catch (e) { console.warn('[ERP] address not read:', e.message || e); }
    qnInit();
    document.body.classList.add('erp-shell-on');   // hides the old tile home

    // Going Home now means the shell. The original still runs first: it clears
    // the Nature locks, closes a full-screen Admin Panel / Follow-Up report and
    // re-applies this role's nav visibility, and all of that still has to happen.
    if (typeof window.sarvGoHome === 'function') {
      const orig = window.sarvGoHome;
      window.sarvGoHome = function () {
        const r = orig.apply(this, arguments);
        // Back on Home, the Master Data tab strip is whole again; the next
        // leaf the user comes from sets its own restriction.
        setOnlySub(null);
        show();
        // Home is a step of its own (Back from it returns to the screen just left).
        if (current) navPush({ m: current, l: currentLeaf || null });
        setTimeout(tryDeepLink, 0);   // after the caller has finished, so nothing puts Home back over it
        return r;
      };
    }
    /* Whenever the Master Data tab strip is rebuilt from permissions (login,
       Tab Visibility save, panel switch, sarvEnsureVisibleSubTabs_), the
       restriction is applied again right after. Otherwise an Admin's Save
       would reopen the whole strip. */
    if (typeof window.sarvApplySubTabs_ === 'function') {
      const orig = window.sarvApplySubTabs_;
      window.sarvApplySubTabs_ = function () {
        const r = orig.apply(this, arguments);
        try { applyOnlySub(); }
        catch (e) { console.warn('[ERP] sub-tab lock skipped:', e.message || e); }
        return r;
      };
    }
    // Navigating OUT of Home takes the shell down. Hooked here rather than at
    // the click, so a cancelled passkey or Nature chooser leaves the shell up.
    if (typeof window.sarvNavigateFromHome === 'function') {
      const orig = window.sarvNavigateFromHome;
      window.sarvNavigateFromHome = function () {
        hide();
        const r = orig.apply(this, arguments);
        /* The screen is open now (every gate has passed). Inside select() the
           step is recorded by select's wrapper; a screen that opened later,
           after a passkey or Nature chooser, is recorded here. */
        NAV.opened = true;
        if (!NAV.quiet && NAV.lastLeaf) navPush(NAV.lastLeaf);
        return r;
      };
    }
    /* A Master Data sub-tab and a Purchase tab are steps too, recorded on top
       of the screen they belong to (switching inside one screen). Not while a
       leaf is opening (select sets its own sub-tab) or while Back replays one. */
    if (typeof window.switchMasterSubTab === 'function') {
      const orig = window.switchMasterSubTab;
      window.switchMasterSubTab = function (id) {
        const r = orig.apply(this, arguments);
        const cur = navCur();
        if (cur && !NAV.quiet && !NAV.restoring && id && cur.sub !== id) navPush(Object.assign({}, cur, { sub: id }));
        return r;
      };
    }
    document.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('#fullPurchasePanel .nav-link[data-tab]');
      if (!b || NAV.quiet || NAV.restoring) return;
      // After the tab's own handler has switched it.
      setTimeout(() => {
        const cur = navCur();
        if (cur && cur.ptab !== b.dataset.tab) navPush(Object.assign({}, cur, { ptab: b.dataset.tab }));
      }, 0);
    });
    /* The Tab Visibility save (and login) goes through sarvApplyAccess(), so
       the sidebar is redrawn from there. Switching a module ON or OFF in the
       Admin Panel and pressing Save updates the sidebar with no page reload.
       If the module the user was on has just been turned OFF, landing()
       moves them somewhere they are allowed. */
    if (typeof window.sarvApplyAccess === 'function') {
      const orig = window.sarvApplyAccess;
      window.sarvApplyAccess = function () {
        const r = orig.apply(this, arguments);
        try {
          const s = byId_('erpShell');
          if (s && s.classList.contains('open')) {
            const mod = MODULES.find(m => m.key === current);
            if (!mod || !moduleVisible(mod)) landing();
            else renderNav();
          } else {
            renderNav();
          }
        } catch (e) { console.warn('[ERP] sidebar refresh skipped:', e.message || e); }
        // A different login has its own tabs; rights may have changed what is allowed.
        try { tabsRender(); } catch (e) {}
        setTimeout(tryDeepLink, 0);   // after the caller has finished, so nothing puts Home back over it
        return r;
      };
    }
    // Reaching the app some other way (a direct activatePanel) must not leave
    // the shell sitting over it.
    if (typeof window.activatePanel === 'function') {
      const orig = window.activatePanel;
      window.activatePanel = function () {
        hide();
        const r = orig.apply(this, arguments);
        htSchedule();   // the header shows the new screen's title
        return r;
      };
    }
    // If the login was already restored before this file ran, sarvGoHome has
    // been and gone — put the shell up now.
    const dash = document.getElementById('sarvHomeDashboard');
    const gate = document.getElementById('sarvLoginGate');
    const loggedIn = gate && gate.style.display === 'none';
    if (loggedIn && dash && dash.style.display !== 'none') show();

    window.erpShellShow = show;
    window.erpShellHide = hide;
    /* Open a sidebar leaf from other code, exactly as a click on it would —
       same access checks, same sub-tab restrictions. Used by My Day's "Go"
       buttons (store-mytasks.js). Returns false when the leaf is unknown or
       not visible to this role. */
    window.erpGoLeaf = function (modKey, leafLabel) {
      const mod = MODULES.find(m => m.key === modKey);
      const leaf = mod && (mod.children || []).find(l => l.label === leafLabel);
      if (!leaf || !moduleVisible(mod) || !leafVisible(leaf)) return false;
      // One step, not two: the Home on the way is not recorded.
      NAV.quiet++;
      try { if (typeof window.sarvGoHome === 'function') window.sarvGoHome(); } finally { NAV.quiet--; }
      select(modKey, leafLabel);
      return true;
    };

    /* ═══════════════════ KEYBOARD SHORTCUTS (Chrome-like) 2026-12-07 ═══════════
       Global shortcuts for the ERP shell + per-sidebar-leaf shortcuts an Admin sets
       in Admin Panel › Shortcuts (saved in app_settings 'erp_shortcuts', mirrored to
       window.SARV_SHORTCUTS = { "<mod>\u0001<leaf>": "<combo>" }). The combo string is
       lowercase, modifiers first: e.g. "alt+i", "ctrl+shift+p". A custom combo must
       carry Ctrl or Alt (set in the capture box) so it never clashes with typing.
       Built-ins: Alt+← Back · Alt+→ Forward · Backspace Back (not while typing) ·
       Alt+H Home · Alt+S sidebar · Alt+W close tab · Alt+1..9 jump to tab (9 = last) ·
       Ctrl+Alt+←/→ prev/next tab (wired already) · Ctrl+K or / Quick Nav · ? this help. */
    if (!window.SARV_SHORTCUTS || typeof window.SARV_SHORTCUTS !== 'object') window.SARV_SHORTCUTS = {};
    function scEditable(el) {
      if (!el) return false; if (el.isContentEditable) return true;
      const t = (el.tagName || '').toLowerCase(); return t === 'input' || t === 'textarea' || t === 'select';
    }
    function scCombo(e) {
      const k = e.key; let base;
      if (k === ' ') base = 'space';
      else if (k === 'ArrowLeft') base = 'left'; else if (k === 'ArrowRight') base = 'right';
      else if (k === 'ArrowUp') base = 'up'; else if (k === 'ArrowDown') base = 'down';
      else base = (k || '').toLowerCase();                 // 'backspace','escape','?','h','1'
      const parts = [];
      if (e.ctrlKey) parts.push('ctrl');
      if (e.altKey) parts.push('alt');
      if (e.shiftKey && base !== '?') parts.push('shift');  // '?' already is Shift+/, keep it bare
      if (e.metaKey) parts.push('meta');
      parts.push(base);
      return parts.join('+');
    }
    function scToggleSidebar() { const s = byId_('erpShell'); if (s) s.classList.toggle('side-hidden'); }
    function scKey(e) {
      if (e.defaultPrevented) return;
      const s = byId_('erpShell'); if (!s || !s.classList.contains('open')) return;   // only inside the ERP shell
      const combo = scCombo(e), editable = scEditable(e.target), hasMod = e.ctrlKey || e.altKey || e.metaKey;
      // custom per-leaf shortcuts (always carry a modifier)
      if (hasMod) {
        const map = window.SARV_SHORTCUTS;
        if (map && typeof map === 'object') {
          for (const key in map) {
            if (map[key] === combo) { const i = key.indexOf('\u0001'); if (i > 0) { e.preventDefault(); window.erpGoLeaf(key.slice(0, i), key.slice(i + 1)); return; } }
          }
        }
      }
      switch (combo) {
        case 'alt+left': e.preventDefault(); history.back(); return;
        case 'alt+right': e.preventDefault(); history.forward(); return;
        case 'alt+h': e.preventDefault(); if (typeof window.sarvGoHome === 'function') window.sarvGoHome(); return;
        case 'alt+s': e.preventDefault(); scToggleSidebar(); return;
        case 'alt+w': e.preventDefault(); if (TABS.active) tabsClose(TABS.active); return;
        case '?': if (!editable) { e.preventDefault(); scHelpToggle(); } return;
        case 'backspace': if (!editable) { e.preventDefault(); history.back(); } return;
      }
      // Alt+1..9 → jump to the Nth open tab (9 = last)
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && /^[1-9]$/.test(e.key)) {
        e.preventDefault(); const n = TABS.list.length; if (!n) return;
        const d = +e.key, idx = d === 9 ? n - 1 : Math.min(d - 1, n - 1);
        if (TABS.list[idx]) tabsActivate(TABS.list[idx].id); return;
      }
    }
    document.addEventListener('keydown', scKey);
    // Every sidebar leaf that can be opened (for the Admin Panel › Shortcuts list).
    window.erpShortcutLeaves = function () {
      const out = [];
      visibleModules().forEach(m => moduleLeaves(m).forEach(l => {
        if (l.label && (l.go || l.action || l.external || l.poMode)) out.push({ mod: m.key, modLabel: m.label, leaf: l.label, key: m.key + '\u0001' + l.label });
      }));
      return out;
    };
    // The built-in shortcuts, for the help sheet and the Admin Panel reference.
    window.erpShortcutBuiltins = function () {
      return [['Alt + ←', 'Back'], ['Alt + →', 'Forward'], ['Backspace', 'Back (when not typing)'], ['Alt + H', 'Home'],
        ['Alt + S', 'Show / hide sidebar'], ['Alt + W', 'Close current tab'], ['Alt + 1…9', 'Jump to tab (9 = last)'],
        ['Ctrl + Alt + ← / →', 'Previous / next tab'], ['Ctrl + K  or  /', 'Quick Nav search'], ['?', 'This shortcut list']];
    };
    function scHelpToggle() {
      let o = byId_('erpScHelp');
      if (o) { o.remove(); return; }
      const esc2 = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const rows = window.erpShortcutBuiltins().map(r => '<tr><td class="k">' + esc2(r[0]) + '</td><td>' + esc2(r[1]) + '</td></tr>').join('');
      const map = window.SARV_SHORTCUTS || {}, leaves = window.erpShortcutLeaves();
      const custom = Object.keys(map).map(k => { const l = leaves.find(x => x.key === k); const i = k.indexOf('\u0001');
        const name = l ? (l.modLabel + ' › ' + l.leaf) : (i > 0 ? k.slice(i + 1) : k);
        return '<tr><td class="k">' + esc2(scPretty(map[k])) + '</td><td>' + esc2(name) + '</td></tr>'; }).join('');
      o = document.createElement('div'); o.id = 'erpScHelp';
      o.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(15,23,42,.5);display:flex;align-items:center;justify-content:center;padding:18px;';
      o.innerHTML = '<div style="background:#fff;border-radius:14px;max-width:460px;width:100%;max-height:80vh;overflow:auto;box-shadow:0 20px 60px rgba(0,0,0,.3);font-family:inherit">'
        + '<div style="padding:13px 16px;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;gap:10px"><b style="flex:1;color:#1e293b;font-size:15px">Keyboard shortcuts</b><button type="button" id="erpScHelpX" style="border:0;background:none;font-size:18px;color:#64748b;cursor:pointer">&times;</button></div>'
        + '<div style="padding:12px 16px"><style>#erpScHelp table{width:100%;border-collapse:collapse;font-size:12.5px}#erpScHelp td{padding:5px 6px;border-bottom:1px solid #f1f5f9;color:#334155}#erpScHelp td.k{white-space:nowrap;font-weight:800;color:#1e3a5f;width:42%}#erpScHelp h4{margin:10px 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:.5px;color:#64748b}</style>'
        + '<table>' + rows + '</table>'
        + (custom ? '<h4>Your sidebar shortcuts</h4><table>' + custom + '</table>' : '<h4>Sidebar shortcuts</h4><div style="font-size:12px;color:#64748b">None set yet. Admin can set them in Admin Panel › Shortcuts.</div>')
        + '</div></div>';
      document.body.appendChild(o);
      o.addEventListener('click', ev => { if (ev.target === o || ev.target.id === 'erpScHelpX') o.remove(); });
    }
    window.erpShortcutsHelp = scHelpToggle;
    // Pretty-print a combo for display ("alt+i" → "Alt + I").
    function scPretty(combo) {
      return String(combo || '').split('+').map(p => ({ ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', meta: 'Cmd', left: '←', right: '→', up: '↑', down: '↓', space: 'Space' }[p] || (p.length === 1 ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1)))).join(' + ');
    }
    window.erpShortcutPretty = scPretty;
    window.erpShortcutCombo = scCombo;   // the Admin Panel capture box builds combos the same way

    // ?tt= is read once and taken off the address bar, so a reload lands on the normal home.
    try {
      const qs = new URLSearchParams(location.search);
      if (qs.has('tt')) {
        deepTt = qs.get('tt'); deepUntil = Date.now() + DEEP_WAIT;
        qs.delete('tt');
        // history.state kept: it is the Back / Forward step of this place.
        history.replaceState(history.state, '', location.pathname + (qs.toString() ? '?' + qs : '') + location.hash);
        setTimeout(tryDeepLink, 0);   // after the caller has finished, so nothing puts Home back over it
        setTimeout(tryDeepLink, DEEP_WAIT + 500);   // last try, which also gives the message
      }
    } catch (e) { console.warn('[ERP] deep link skipped:', e.message || e); }
  });
})();
