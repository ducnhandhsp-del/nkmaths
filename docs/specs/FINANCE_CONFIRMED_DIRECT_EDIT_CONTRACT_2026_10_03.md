# Confirmed receipt/expense direct edit — 03/10/2026

Status: owner-requested implementation contract. Supersedes the old blanket
"confirmed is immutable" rule ONLY for the actions below. Void, refund, transfer
and tuition-period adjustments remain separate business operations.

## User flow and fields

Open a confirmed document → **Sửa và lưu** → edit → **Lưu thay đổi**.
No manual copy, void/recreate or mandatory reason is required for an ordinary edit.
The document ID, number and confirmed status stay unchanged.

| Action | Editable fields | Immutable linkage/metadata |
| --- | --- | --- |
| `updatePayment` | paidDate, amount, method, payerName, collectorName, description, note | receiptNumber, studentId, classId, tuitionPeriodId, tuitionCycleId/effectiveTuitionCycleId, created/confirmed metadata |
| `updateExpense` | expenseDate, amount, category, content, spenderName, method, note | voucherNumber, classId, teacherId, sourceType, linkedPaymentId, created/confirmed metadata |

Only ordinary expenses can be edited; refund-derived documents use their refund
workflow. Student/class/period moves do not belong in this edit form. Unknown
fields are never merged from client payload. Existing hidden fields and snapshot
fields are preserved. Existing expense description/spender aliases stay aligned.
Optional expense method/note use existing fields; importer inputs remain compatible.

## Write contract and permission

- Callable: `financeWrite`, contract `finance-write-v1`, routing `finance-v1`.
- Envelope: `{action, command:{requestId, payload, expectedVersion}}`.
- `expectedVersion` is mandatory and positive for either update action.
- Separate `finance.edit` permission: owner gets it; admin needs explicit delegation.
  Read/create permissions alone cannot edit confirmed documents.
- Auth, App Check and routing gates apply before mutations. Expired pilot or
  global/domain lock rejects writes. Client capability/liveReady checks are not
  substitutes for server gates.
- Same request ID and identical payload/version replay the saved result. Reusing
  that ID with changed payload/version is an idempotency conflict.
- Draft create/edit still uses savePayment/saveExpense. These actions cannot
  silently overwrite confirmed records.

## Monetary invariants

- Positive integer VND; receipt payment method cash/bank; valid business dates;
  receipt date must not be future. Existing expense-date policy is unchanged.
- Amount edits on receipts with active refund/transfer/adjustment dependencies
  are rejected; metadata-only edits are permitted. Reversed dependencies are
  resolved by the active adjustment chain, not by mere document existence.
- Amount edits require a valid linked period/cycle. Closed/waived/cancelled or
  historical-only cycles require reconciliation rather than reactivating debt.
- Monthly receipts update ONLY the monthly period even if a compatibility cycle
  field exists. Recompute confirmed payment total, balance and period status in
  the transaction. Keep amountDue, refunds, agreement/class snapshots intact.
- Legacy-cycle edits recompute cycle paid/net amounts and account totals, excluding
  historical-only cycles. Existing overpayment policy remains unchanged: no
  artificial negative debt is created.
- Rebuild cash-month totals for BOTH original and new transaction dates within
  the same transaction. Tuition attribution continues to follow tuition period,
  not the new cash date. Refund/reversal cash dates remain independent.
- Optimistic UI is provisional. On failure restore the previous row, retain the
  form draft and let the user retry. Firestore server read-back must exist, be
  confirmed and match the returned version before success closes the form.
- Network or read-back uncertainty retains retry request identity. Concurrent
  later edits may make exact-version read-back fail; reload before further edits.

## History, audit and reporting

- Each successful update writes a private `revisions/{nextVersion}` under the
  same document with before/after and actor/request/version metadata atomically.
  No duplicate business receipt/expense is created. Client access remains denied
  by existing Rules; history is private operational evidence, not a new UI screen.
- SUCCESS audit includes changedFields, previous/nextVersion and before/after
  hashes. Callable rejections for authenticated direct edits write FAILED audit
  with safe error code and expectedVersion; no rejected payload/PII is logged.
  Failed-audit persistence failure is logged and is an operational limitation.
- Live reports reflect the current edited document. Existing immutable/as-of
  reporting snapshots are not retroactively rewritten; rebuild is explicit.

## Verification and staging safety

Required: same-ID receipt and expense edits; monthly and legacy aggregates;
hidden-field preservation; replay with single revision/SUCCESS audit; conflict;
permission; lock; aborted client retry; read-back uncertainty; cash old/new months.

`scripts/firebase-standalone/finance-direct-edit-pilot.mjs` uses unique fixtures,
isolated cash months, an absence check, preflight artifact, outside-fixture hashes,
exact-target cleanup and runbook lock in finally. Cloud target is fixed to staging.
Domain-service pilot, emulator callable test and authenticated deployed UI test
are different evidence layers and MUST NOT be reported as interchangeable.
Mobile/export/empty/error/performance audit cases still need their own evidence.
Production rollout is a separate authorization and gate, not implied here.
