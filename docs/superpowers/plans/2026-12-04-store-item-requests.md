# Store Item Requests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** My Requests gets a "Request Items" form (description + qty rows) whose rows reach the Store Incharge in Task Manager › Store Requests Tasks (Issue / New PR / Reject), with full tracking for the asker.

**Architecture:** Store requests are `cmp_item_requests` rows with `domain = 'store'`, no complaint, grouped by `batch_no` (SRQ-0001). Existing Store RPCs keep working; the complaint-only spots learn the no-complaint case. New requester RPCs `mr_sir_*` (token via `mr_ctx_`) and Store RPC `scr_reject_save`.

**Tech Stack:** Supabase Postgres (plpgsql, security definer, token RPCs), vanilla JS pages, jsdom page tests, rolled-back live SQL tests.

**Spec:** `docs/superpowers/specs/2026-12-04-store-item-requests-design.md`

## Global Constraints
- Migration file `sql/STORE_ITEM_REQUEST_MIGRATION.sql`, idempotent, runs after `CMP_ITEM_REQUEST_MIGRATION.sql`.
- Batch number `SRQ-` + at least 4 digits, never cut (`lpad(n, greatest(4, length(n)))`).
- Rows per send 1-30; text 3-500 letters; qty > 0, ≤ 1,000,000, at most 3 decimals.
- Reject / withdraw reason 5-300 letters (withdraw: 3-300 as the complaint withdraw).
- New PR only for roles `USER_IC_PIN`, `PURCHASER`, `ADMIN_PIN` (page AND server, NEW branch only; edit untouched).
- Every helper ending in `_` revoked from public / anon / authenticated; RPCs granted to anon, authenticated.
- Write RPC names carry `save` / `cancel` (offline-sync.js WRITE_RPC); read ones are added to `RPC_READ` in my-requests.html.
- No emojis; escape every user text (`esc`); inline SVG / plain glyphs only.
- Plain Indian English comments explaining why.

## Review Focus
1. A store row must never touch a complaint: `cmp_ir_recalc_` / `cmp_ir_sync_` with `complaint_id` null → no error, no complaint update.
2. Requester sees only own rows: another user's token never lists / withdraws / opens photos of them.
3. Reject after a part issue: issued qty stays, state Rejected, no PR can be raised afterwards (state not Open).
4. Complaint rows unchanged: Store cannot reject a complaint row (`NOT_STORE_REQUEST`); `scr_list` / Issue / PR on complaint rows give the same answers as before.
5. A user without one of the three roles gets `NEW_PR_NOT_ALLOWED` from `mr_pr_save` for a new PR, but can still edit an own PR.

---

### Task 1: Database

**Files:**
- Create: `../sql/STORE_ITEM_REQUEST_MIGRATION.sql`
- Test: `../sql/tests/STORE_ITEM_REQUEST_TEST.sql` (run as `begin; <migration>; <test>` on live; ends with an exception carrying the results, so it rolls back)

**Interfaces (produces):**
- `cmp_item_requests`: domain `'store'`, `complaint_id` nullable, state `'Rejected'`, columns `batch_no text`, `decided_by_name text`, `decided_at timestamptz`; check `(domain = 'store') = (complaint_id is null)`.
- `mr_sir_save(p_token text, p_items jsonb) → {success, batchNo, count}`; items `[{text, qty}]`; errors `NO_ITEMS`, `TOO_MANY_ITEMS`, `TEXT:<n>`, `QTY:<n>`, `NO_EMP_CODE`.
- `mr_sir_list(p_token text) → {success, batches:[{batchNo, requestedAt, unit, items:[{id, text, qty, state, issuedQty, balance, issues:[{qty, by, at, lines, hasPhoto}], prs:[{reqNo, state, qty}], decidedBy, decidedAt, closedNote, closedAt}]}]}` (own Emp Code; open ones + closed in 90 days; newest batch first).
- `mr_sir_cancel(p_token text, p_request_id bigint, p_reason text) → {success}`; errors `NOT_FOUND` (not own / not store), `ALREADY_DONE`, `BAD_REASON`.
- `mr_sir_photo(p_token text, p_request_id bigint) → {success, photos:[{image, at}]}` (issue photos of an own row).
- `scr_reject_save(p_token text, p_request_id bigint, p_reason text) → {success, state}`; errors `NOT_STORE_REQUEST`, `ALREADY_DONE`, `BAD_REASON`.
- `cmp_ir_json_` adds `source`, `batchNo`, `decidedBy`, `decidedAt`; `scr_list` done list includes Rejected; `scr_request_track` gives `complaint: null` for a store row; `scr_pr_save` notes "For store request <batch>" + snapshot `raisedVia 'STORE_ITEM_REQUEST'`, `storeRequestRef`.
- `mr_pr_save` patched from its live text (marker `/*sir-newpr*/`): new PR (empty `p_req_no`) needs `mr_can_new_pr_(p_token)`.

- [ ] **Step 1: Write the test file** with tests (each a `pg_temp.t_*` function, own data, sessions in `app_sessions`):
  `t_create_batch` (2 rows → one SRQ no., both Open, domain store, unit from app_users.store), `t_create_checks` (0 rows, 31 rows, text 2 letters, qty 0 / 1.2345 → errors), `t_list_own_only` (other token sees no batch), `t_withdraw` (own Open → Withdrawn; after an issue → ALREADY_DONE; other user → NOT_FOUND),
  `t_reject` (store IC rejects → Rejected + decided_by; reason 4 letters → BAD_REASON; complaint row → NOT_STORE_REQUEST; part-issued then rejected keeps issued_qty), `t_issue_store_row` (scr_issue_save full → Received, no complaint error), `t_pr_store_row` (scr_pr_save on store row → PR in asker's name, note "For store request", snapshot raisedVia STORE_ITEM_REQUEST; request PR Raised),
  `t_sync_store_row` (cmp_ir_sync_ with an open store-row PR link: no error, returns ≥ 0), `t_scr_list_has_store` (open list has the row with source 'store' + batchNo), `t_newpr_gate` (CMP_USER token: mr_pr_save new → NEW_PR_NOT_ALLOWED; USER_IC_PIN token passes the gate (any later form error is fine)).
- [ ] **Step 2: Run it against the live database before the migration exists in it** (`begin; <migration placeholder empty>; <test>`): expect failures (functions missing).
- [ ] **Step 3: Write the migration** (alter table + constraints, sequence `store_item_request_no_seq`, patched `cmp_ir_recalc_` early return for store, `cmp_ir_json_`, `scr_list`, `scr_request_track`, `scr_pr_save` (store-aware text), new functions, `mr_pr_save` live-text patch, grants / revokes).
- [ ] **Step 4: Run `begin; migration; test`** on live via execute_sql: every line PASS; then run the migration twice in one transaction + test: still PASS (idempotent).

### Task 2: Task Manager › Store Requests

**Files:** Modify `task_manager.html` (STORE REQUESTS section ~6155-6400). Test: scratchpad `pg/sqpage.js` (jsdom, evaluates the section with stubbed `tmRpc`).

**Interfaces (consumes):** `scr_list` rows with `source`, `batchNo`; `scr_reject_save`.

- [ ] **Step 1: Write the test:** a store row renders batch no. + "My Requests" tag and Issue / New PR / Reject buttons; a complaint row has no Reject; `sqReject(id)` with reason "ok" (too short) does not call the RPC, with "item not stocked" calls `scr_reject_save` with that reason; search "SRQ-0007" finds the row; filter `Rejected` exists; Details of a store row hides the complaint sections.
- [ ] **Step 2: Run** `node pg/sqpage.js` → FAIL.
- [ ] **Step 3: Implement** in the section: card line, Reject button + `sqReject` (reason sheet in `sqSheet`), `SQ_ERR` entries, hay includes `batchNo`, `Rejected` chip + filter option, `sqTrack` skips complaint sections when `d.complaint` is null.
- [ ] **Step 4: Run** → PASS.

### Task 3: My Requests

**Files:** Modify `my-requests.html`. Test: scratchpad `pg/sirpage.js` (jsdom with stubbed `SB.rpc` / `SARV_GATE`).

**Interfaces (consumes):** `mr_sir_save`, `mr_sir_list`, `mr_sir_cancel`, `mr_sir_photo`; `NEW_PR_NOT_ALLOWED`.

- [ ] **Step 1: Write the test:** New PR button hidden for a CMP_USER, shown for USER_IC_PIN; Request Items sheet adds / removes rows, refuses a row with text < 3 or qty ≤ 0 before calling the server, sends `p_items` of the filled rows, draft kept in `mr_sir_draft:<emp>` and cleared after send; Item Requests tab badge = open items; a card shows each item's step (Waiting / Issued / PR raised / Received / Rejected with reason / Withdrawn); Withdraw only on Open with nothing issued and no PR; `mr_sir_list` is in `RPC_READ`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement:** header buttons (`+ Request Items` for all, `+ New PR` by role), the sheet (`sirOpen`, `sirAddRow`, `sirSend`), the tab `items` in `TABS` with its own renderer (`sirRender`), `load()` reads `mr_sir_list` into `SIR` (part of the sync signature), Withdraw (`sirCancel`), photo view (`sirPhoto`), `ERR` entries.
- [ ] **Step 4: Run** → PASS, plus the existing my-requests suites (`fbrmr.js`).

### Task 4: Wrap-up
- [ ] CLAUDE.md rows of `my-requests.html` / `task_manager.html` updated (Store Item Requests); version stamps where the pages load changed files; all suites re-run; hand-off text with the SQL to run and files to upload.
