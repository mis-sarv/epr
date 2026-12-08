# Store Item Requests from My Requests — design (2026-12-04)

## Why
Most people who raise a PR from my-requests.html only need an item from the Store. A PR form (Item Master
item, machine, purchaser, required-by, priority) is too much for them and makes wrong items / double PRs.
They should just say WHAT they need and HOW MUCH; the Store Incharge decides: issue it from stock, raise a PR
in the asker's name, or reject it with a reason. The asker follows every step on their phone.

## Goals
- my-requests.html: a **Request Items** form: rows of *Item description / specification* + *Qty*, "+ Add item",
  × to remove, 1-30 rows in one send. No photo, no UOM, no Item Master pick.
- Every row lands in Task Manager › My Tasks › **Store Requests Tasks** (the list the complaint's Request Item
  uses), where the Store Incharge does **Issue** / **New PR** (as today) or **Reject** (new, reason compulsory).
- My Requests: new tab **Item Requests**: one card per send (request no. `SRQ-0001`), each item with its line
  *Waiting at Store → Issued (qty, by, when, proof photo) / PR raised (PR no., tap = the PR's own tracking) →
  Received*, or *Rejected (reason, by, when)* / *Withdrawn*. The asker can **Withdraw** an item before the Store acts.
- **New PR** button stays only for Store Incharge (`USER_IC_PIN`), Purchaser (`PURCHASER`) and Admin (`ADMIN_PIN`)
  (user's choice B). Everyone sees **Request Items**.

## Non-goals
- No change to the complaint app's Request Item flow or to the complaint statuses.
- No Store-side form change for Issue / New PR (same popups).
- No push notification (not asked).

## Anti-goals
- A request must never move a complaint (it has none).
- A PR raised for a request must look exactly like today's PRs in the asker's My Requests (same tracking).

## Approach (chosen: 1 of 2)
1. **Chosen — same table, new kind.** `cmp_item_requests` gets `domain = 'store'` rows with no complaint; one
   send = one `batch_no`. Store list, Issue, New PR and the PR → Received sync (`cmp_ir_sync_`) work unchanged;
   only the spots that read the complaint learn the "no complaint" case.
2. Rejected — a separate table and Store list: Issue / PR / sync rebuilt, and two lists for the Store.

## What changes

### Database (`sql/STORE_ITEM_REQUEST_MIGRATION.sql`, after CMP_ITEM_REQUEST_MIGRATION.sql)
- `cmp_item_requests`: domain check + `'store'`; `complaint_id` nullable with check
  `(domain = 'store') = (complaint_id is null)`; state check + `'Rejected'`; new columns `batch_no text`,
  `decided_by_name text`, `decided_at timestamptz`. Index on `(requested_by_emp_code, requested_at)`.
- Number: sequence → `SRQ-` + 4 digits (more digits when it grows), one per send.
- `cmp_ir_recalc_`: returns at once for `domain = 'store'` (and the sync loop skips those).
- `cmp_ir_json_`: + `source` ('complaint' / 'store'), `batchNo`, `decidedBy`, `decidedAt`; subject for a store row =
  "My Requests · <batch no>".
- `scr_list`: done list also has `Rejected`.
- `scr_request_track`: a store row returns `complaint: null` and empty complaint parts (page hides those sections).
- `scr_pr_save`: for a store row the PR note says "For store request <batch no>", snapshot
  `raisedVia 'STORE_ITEM_REQUEST'` + `storeRequestRef {batchNo, requestId}` instead of `complaintRef`.
- New `scr_reject_save(p_token, p_request_id, p_reason)`: Store rights (`scr_ctx_`), only a `store` row in state
  `Open`, reason 5-300 letters → state `Rejected`, `closed_note`, `decided_by_name`, `decided_at`, `closed_at`.
  A part already issued stays issued; the rest is rejected.
- Requester RPCs (session via `mr_ctx_`, own Emp Code only):
  - `mr_sir_save(p_token, p_items jsonb)` → 1-30 rows {text 3-500 letters, qty > 0, ≤ 3 decimals}; one
    `batch_no`; unit from the login's `app_users.store` (STORE 1 = Unit-1, else Unit-2); returns the batch no.
  - `mr_sir_list(p_token)` → own batches: every open one + those closed in the last 90 days, each item with
    issues (qty, lines, by, at, has photo), PR links (reqNo, state, qty) and the decision.
  - `mr_sir_cancel(p_token, p_request_id, p_reason)` → own `store` row, `Open`, nothing issued, no PR → `Withdrawn`.
  - `mr_sir_photo(p_token, p_request_id)` → the Store's issue proof photos of an own row.
- `mr_pr_save` NEW-PR branch refuses anyone but Store Incharge / Purchaser / Admin (`NEW_PR_NOT_ALLOWED`); edit of
  an existing own PR is not touched.
- RLS: no new policy; every new function is token-checked; helpers ending in `_` revoked from anon.

### my-requests.html
- Header: **+ Request Items** for all; **+ New PR** only for the three roles (`SARV_GATE.hasRole`).
- Request Items sheet (same sheet style as the PR form): rows, + Add item, ×, Send; unsent rows kept in
  localStorage `mr_sir_draft:<emp code>`; after Send a toast with the SRQ no. and the Item Requests tab opens.
- Tab **Item Requests** (badge = items still open) with the cards above; Withdraw asks a reason; PR no. opens that
  PR's detail (already in the list, it is in the asker's name); issue photo opens on tap.
- `load()` also reads `mr_sir_list` (in the 5-second sync and the read retry list).

### task_manager.html (Store Requests)
- Card shows the batch no. + "My Requests" tag for a store row instead of complaint no. / subject.
- **Reject** button next to Issue / New PR on a store row in state Open → reason box → `scr_reject_save`.
- Search also covers the batch no.; filter gains Rejected; Details hides the complaint sections when there is none.

## Left to the builder
- Exact wording of chips / toasts; card layout inside the existing styles.
- Tests: SQL in PGlite like `fbrtest.js` (create / list / withdraw / reject / issue / PR / sync / guards),
  page tests in jsdom.
