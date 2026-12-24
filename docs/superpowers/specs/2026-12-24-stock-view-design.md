# Stock View app — design (2026-12-24)

## Intent
A phone-first launcher app to CHECK stock quickly: category buttons → items of that category → each item's
Balance Qty and Pending PR / PO Qty → full details of one item. iOS look. Read only.

## Goals
- Same figures as ERP › Item Master (balance = Inward − Outward per store; Pending PR / PO = open POs not yet
  received + open PRs not yet on a PO). One rule, never a second calculation.
- Category-wise popup buttons; search; filters; sort; CSV; offline with the last data; dark / light.
- Item detail: balance Store 1 / Store 2 / total, MSV, Std Order Qty, pending PR and PO list (number, date,
  vendor / requester, qty, PDF), last movements (In / Out / Issue) with their bill PDFs.
- Future proof: filters, sort keys, detail sections and item fields are registries (one entry = one more).

## Non-goals / anti-goals
- No rates, no stock value (the users were not named; safe default). No writing of anything.
- Not a replacement for the ERP Item Master or Item Tracker.

## Approach (picked)
A. Load store-core.js headless in the page (as store-transfer.html does) and reuse its own loaders
   (`fetchAllRows` for items / inward_lines / outward_lines, `imLoadPipeline_` for Pending PR / PO,
   `buildItemLedger`-style movements). Same numbers as the ERP, no new SQL. Cost: 1.4 MB first load (cached).
Rejected: B. a new SQL function (fast, but a second copy of the pending rule that would drift);
C. a copy of the rules in the page (same drift).

## Decided
- App key HOME_STOCK_VIEW, page `stock-view.html` + `stock-view.js`; default Admin, Store Incharge, Purchaser;
  registered like the other launcher apps (SARV_TABS, launcher APPS, offline-sync APPS, App Switch list, its
  tab_visibility row so the server is not open by default).
- Store chips Store 1 / Store 2 / Both; default = the login's own store (Admin / no store = Both).
- Non-stock items: "Non-stock", PR / PO only. Inactive items hidden unless "Show inactive".

## Left to the builder
- Exact card layout, icon, the number of movements shown (20), caching details.
