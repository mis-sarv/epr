# Packing Slip Cancel / Restore — design (2026-12-04)

## Why
A wrong packing slip must stop counting everywhere (order packed / pending, stock, dispatch and amount reports,
Tempo-Bill / freight / labour, the gates' loaded weight) while staying on record, so cancelled slips have their own
report. Today there is no cancel: only `packing.cancel_packing_slip`, which DELETES the slip (+ charges / expenses by
cascade) and hands its number out again, and which `anon` can execute.

## Decisions (user, 2026-12-04)
- Cancel button per slip in packing.html › Verify, for **Admin and MD** only (page and server).
- Cancelled slips count **nowhere**; the order's packed qty goes back to **Pending**.
- A slip on a saved **Tempo-Bill** or one whose vehicle has **left the gate** CAN be cancelled (the saved Tempo-Bill
  stays as saved: it is locked; the confirm says so).
- Reports show the type as **"Billed · Cancelled"** / **"Non-Bill · Cancelled"**; `packing_type` itself is NOT changed
  (it drives the PS- / NB- series and the gap-filling next number).
- **Restore** by the **Admin** only.

## Approach (chosen)
Flag, never delete: `packing_slips.cancelled_at / cancelled_by / cancelled_by_name / cancel_reason`, and a copy on each
item `packing_slip_items.slip_cancelled` (cheap filter, and the item update is what re-counts the order).
- Page reads (29 in packing.html) and the 7 report views (all `security_invoker`) are filtered by RESTRICTIVE RLS
  policies for `authenticated` (cancelled slip / its items invisible): no page code to change for exclusion.
- SECURITY DEFINER readers (owner bypasses RLS) are patched from their live text: each `from|join packing_slips X` /
  `packing_slip_items X` becomes a live-only subquery with the same alias (marker `/*cxl*/`): fn_update_packed_qty,
  fn_order_edit_guard, it_dispatched_, ot_dispatched_, pk_stock_balance, dfu_mark, fmt_dispatch, gate_dk_loaded_,
  gate_masters, pk_dispatch_report, pk_order_vs_dispatch; save_packing_slip only in its duplicate check (numbering
  keeps counting cancelled slips, so a number is never given twice).
- Guard triggers: a cancelled slip and its items cannot be changed or deleted, and the cancel columns cannot be set,
  except inside cancel / restore (transaction flag `packing.cxl_op`). This also stops Edit Slip, Save Rates, etc.
- Rejected alternatives: moving cancelled slips to another table (frees the number → reused; cascades delete
  charges); a view replacing the table (Realtime, PostgREST and 22 functions bound to the table).

## Server (`sql/PACKING_SLIP_CANCEL_MIGRATION.sql`)
- `packing.slip_cancel_log` (append-only, RLS no policy): action CANCEL / RESTORE, slip id / no / type, reason, who, when, totals.
- `packing.slip_cancel_info(p_slip_id)` → slip details + `tempoBills` (bill_no where slip_id = any(slip_ids)), rates saved, invoice no.
- `packing.cancel_slip(p_slip_id, p_reason)` → role ADMIN / MD (`pk_role_()`), reason 5-300 → flags + log.
- `packing.restore_slip(p_slip_id, p_reason)` → role ADMIN.
- `packing.pk_cancelled_slips(p_from, p_to)` → ADMIN / MD / PACKING_INCHARGE: cancelled slips (by slip date) with
  `typeLabel` "Billed · Cancelled", totals, amount, who / when / why, + the log.
- `packing.cancel_packing_slip(text, text)` (the deleting one): EXECUTE revoked from public / anon / authenticated.

## Page (packing.html › Verify)
- "Cancel" link next to Edit on each card (Admin / MD): info first (Tempo-Bill warning, rates / invoice note), reason
  (prompt), then `cancel_slip`; the list reloads.
- "Cancelled slips" button in the Verify filter bar (Admin / MD / Packing Incharge): overlay with date range, table
  (Slip, Packing Type label, date, party, dispatch to, tempo, packs, pcs, weight, amount, cancelled by / at, reason),
  CSV, and Restore (Admin, reason).

## Not covered
- PDFs already made are not stamped CANCELLED; the ERP mirror (`pdf_documents`) keeps them.
- A saved Tempo-Bill is not changed (locked by design).
