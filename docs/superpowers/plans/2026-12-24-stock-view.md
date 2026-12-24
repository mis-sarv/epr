# Stock View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A phone-first launcher app that shows each item's Balance Qty and Pending PR / PO Qty, category by category, with full details.

**Architecture:** `stock-view.html` loads store-core.js headless (as store-transfer.html does) and `stock-view.js` draws the UI. Figures come
from the ERP's own rules: balance = Σ inward_lines.qty − Σ outward_lines.qty per store (no store = STORE 2), zero for `sarvItemStocked_(it)`
false; Pending PR / PO = `imLoadPipeline_(items)` → `sarvImPipe` (Map id → {po, pr, total, docs[{type,no,date,status,party,ref,qty,done,pending,due,url,unit}]}).
No SQL except the tab_visibility default row.

**Tech Stack:** vanilla JS (classic script, shares store-core's top-level scope), supabase-js 2.119.2, iOS CSS in the page.

**Spec:** docs/superpowers/specs/2026-12-24-stock-view-design.md

## Global Constraints
- App key `HOME_STOCK_VIEW`; default roles `ADMIN_PIN`, `USER_IC_PIN`, `PURCHASER`.
- No rates, no stock value anywhere.
- Store chips Store 1 / Store 2 / Both; default the login's store (`sarvUserStore_()`), Admin / none = Both.
- Read only. Search = `IosDropdown.search.score` when loaded, else `sarvSearchMatch`.

## Review Focus
- An item with a category of blanks / no category → listed under "(No Category)".
- A non-stock item → "Non-stock", never a balance, never in "Zero / Negative / Below MSV".
- Pending loader fails (`sarvImPipeErr`) → balances still shown, pending cells "—" with a note.
- An Inactive item → hidden until "Show inactive".
- No internet on open → last snapshot from localStorage `stock_view_cache_v1`, banner "Offline · data of <time>".

---

### Task 1: Pure logic (`stock-view.js` top, exported as `window.StockViewLogic`)
**Files:** Create `stock-view.js`; Test: scratchpad `sv/logic.test.js` (node).
**Produces:** `svBuild(items, inLines, outLines, pipeMap) -> rows[{it, cat, noStock, s1, s2, tot, msv, soq, po, pr, pend}]`;
`svFilter(rows, {store, q, filters:Set, cat, showInactive}) -> rows`; `svSort(rows, key)`; registries `SV_FILTERS`, `SV_SORTS`, `SV_FIELDS`.
- [ ] Test: balances per store / total; non-stock = 0 and flagged; pend from pipe; filters zero / negative / belowMsv / pending / nonstock; inactive hidden.
- [ ] Implement, run tests, PASS.

### Task 2: Page + UI
**Files:** Create `stock-view.html`. 
- [ ] Head like store-transfer.html (offline-sync, sync-button, sso, theme, supabase, ios-dialog/dropdown), then series-cfg, fabric-fields, brand-fields, store-core, stock-view.js.
- [ ] Boot: `SARV_GATE.boot({app:'HOME_STOCK_VIEW'})`, load, cache, category grid, category sheet, item detail sheet (stores, MSV / SOQ, PR / PO docs with PDF, last 20 movements with bill PDF), filters sheet, sort, CSV, refresh, pull-down.
- [ ] jsdom smoke test with stubbed data: grid, sheet, detail render.

### Task 3: Registration
**Files:** Modify `store-core.js` (SARV_APP_KEYS, SARV_TABS row, label map, SARV_APP_EXTERNAL, access group ERP & Store, App Switch list), `offline-sync.js` APPS, `launcher.html` APPS; Create `../sql/STOCK_VIEW_APP_MIGRATION.sql` (tab_visibility default row).
- [ ] Grep each list shows HOME_STOCK_VIEW; `node --check`; apply the SQL.
