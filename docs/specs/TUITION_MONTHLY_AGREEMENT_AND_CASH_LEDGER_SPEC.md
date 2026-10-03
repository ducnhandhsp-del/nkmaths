# Tuition Monthly Agreement And Cash Ledger Spec

Last updated: 2026-09-22  
Status: Approved business decision; integration into the legacy Finance screen is in progress on staging; real-data dry-run, parity, and owner-approved cutover remain pending
Scope: Firebase Standalone tuition, tuition collection, cash ledger, receipts, expenses, refunds and migration from attendance cycles

## 1. Purpose

This document defines the next tuition and cash-management model for Lop Toan NK.

The model must be simple enough for daily use while supporting different tuition amounts for different students. Tuition is charged by a monthly service period anchored to the student's agreement date. Attendance remains reference information and does not create, close or change a tuition debt.

The central decisions are:

```text
Tuition obligation = agreed amount for a dated service period
Payment allocation = explicit tuitionPeriodId selected on the receipt
Cash reporting     = actual receipt, expense and refund date
Attendance         = reference information inside the service period
```

This specification supersedes the 4/8/12-attendance-cycle business rules in the following documents for the new tuition engine:

- `TUITION_CYCLE_BUSINESS_DECISION_SPEC.md`
- `TUITION_FIXED_ATTENDANCE_CYCLE_SPEC.md`
- `TUITION_CYCLE_SUMMARY_AND_COLLECTION_UX_SPEC.md`
- `TUITION_CYCLE_MODAL_FINANCE_PARENT_PORTAL_SPEC.md`
- `TUITION_CYCLE_CLASSES_TEACHERS_SPEC.md`
- `TUITION_CYCLE_PHASE_2_REPORTING_REVIEW_SPEC.md`
- `TUITION_CYCLE_PHASE_3_HISTORICAL_SNAPSHOT_SPEC.md`
- `TUITION_CYCLE_RELEASE_HARDENING_SPEC.md`

The existing production engine and historical cycle documents remain authoritative until the new model has passed migration, parity verification and owner-approved cutover. This specification does not authorize deleting or rewriting historical records.

## 2. Business language

### 2.1 Tuition agreement

A tuition agreement records the recurring amount and monthly anchor accepted for one student enrollment.

Examples:

```text
600,000 VND - regular tuition
2,000,000 VND - private tutoring, agreed with parent
550,000 VND - sibling rate
0 VND for one period - waived period with a recorded reason
```

An agreed amount is the student's actual tuition rate. It is not an adjustment from a center-wide standard rate.

### 2.2 Tuition period

A tuition period is a dated service interval with a frozen amount due.

Periods use a half-open interval internally:

```text
periodStart <= service date < periodEndExclusive
```

The UI displays the inclusive last service date.

Example:

```text
Stored:    2026-08-10 <= date < 2026-09-10
Displayed: 10/08/2026-09/09/2026
```

### 2.3 Receipt date

The receipt date records when money was received. It controls cash reports and does not identify the tuition period.

### 2.4 Reference attendance

Attendance within a tuition period is displayed to explain delivered lessons to a parent. It never changes the period amount, balance or payment status.

## 3. Tuition amount decisions

### 3.1 The 600,000 VND amount

`600,000 VND` is a configurable suggestion for creating a new tuition agreement.

It must not be:

- hard coded in a debt calculation;
- used as an automatic fallback when an agreement is missing;
- used as the baseline for labeling another valid amount as adjusted;
- silently applied to an existing student;
- used to rewrite a frozen historical period.

The setting should be presented as `Suggested tuition amount`. If no setting is available, the agreement amount field remains empty.

When a student has no valid agreement, the UI displays `Tuition not configured` and does not create an amount due.

### 3.2 Agreement amount

The amount stored on the active agreement is the canonical recurring rate.

Example:

```text
Student: HS001
Amount: 2,000,000 VND
Label: Private tutoring - agreed rate
Effective from: 2026-08-10
Anchor date: 2026-08-10
Cadence: monthly
```

The first period is `10/08/2026-09/09/2026` for `2,000,000 VND`. The system must not create a `600,000 VND` period plus a `1,400,000 VND` adjustment.

### 3.3 Suggested values

When creating an agreement, the UI may suggest an amount in this order:

1. the student's most recent agreement amount;
2. the class suggested amount;
3. the center suggested amount;
4. empty.

A suggestion becomes authoritative only after the user saves the agreement.

### 3.4 Changing an amount

A recurring price change creates a new version of the agreement with an effective date. It does not edit the old agreement or existing periods.

By default, a new amount starts at the next period boundary. A current-period exception is recorded as a period-level adjustment with a required reason.

## 4. Monthly period rules

### 4.1 Anchor date

The first agreement date establishes the monthly anchor.

Examples:

```text
Anchor 01/08 -> 01/08-31/08 -> 01/09-30/09
Anchor 10/08 -> 10/08-09/09 -> 10/09-09/10
Anchor 15/06 -> 15/06-14/07 -> 15/07-14/08
```

The service period is identified by `periodStart` and `periodEndExclusive`, never by a month number alone.

### 4.2 Month-end anchors

For anchors on day 29, 30 or 31, each boundary is calculated from the original anchor day. If the target month does not contain that day, use the last valid day of the target month without permanently changing the original anchor.

Example:

```text
Anchor 31/01
Period 1: 31/01-27/02 in a non-leap year
Period 2 starts on 28/02
The following target boundary returns to 31/03 when valid.
```

Date calculation must use the project's canonical date helpers and local business dates. It must not be derived through UTC string slicing that can shift a date.

### 4.3 Mid-month enrollment

A student beginning on 10/08 receives a full monthly service period from 10/08 through 09/09. The system does not prorate by calendar days or attendance.

If the first period requires a special amount, the operator enters that amount explicitly when confirming the first period or agreement.

### 4.4 Leaving during a period

The system stops creating future periods after the enrollment end date.

If an end date falls inside an existing unpaid or partially paid period, the period is marked `reviewRequired`. The operator chooses one of:

- keep the full amount;
- reduce the amount with a reason;
- waive the period with a reason;
- cancel the period if it was created in error.

No automatic prorating is performed.

### 4.5 Class transfer

A class transfer does not split the current tuition period and does not create a second charge.

The existing agreement continues by default. A different rate starts from the next period boundary through a new agreement version, unless the operator explicitly adjusts the current period.

Class and teacher data on an existing period remain frozen snapshots for historical display.

### 4.6 Pausing and resuming

A pause does not depend on attendance. The operator closes or suspends the agreement with an effective date and resolves any overlapping open period.

Resuming creates or reactivates an agreement with an explicit anchor date. The system does not infer a new anchor from the first attendance after the pause.

## 5. Tuition period financial model

Each tuition period stores immutable identity and frozen billing context:

```text
studentId
enrollmentId
agreementId
periodStart
periodEndExclusive
originalAmountDue
adjustmentTotal
amountDue
amountPaid
refundedAmount
balance
status
classSnapshot
agreementSnapshot
reviewRequired
```

Money values are positive integer VND amounts. A waived period may have `amountDue = 0` only when a waiver reason is recorded.

The canonical calculations are:

```text
amountDue = max(0, originalAmountDue + confirmedAdjustmentTotal)
netPaid   = confirmedReceiptTotal - confirmedRefundTotal
balance   = max(0, amountDue - netPaid)
```

### 5.1 Legacy Finance screen integration

The existing `FinanceTab` and receipt modal keep their current layout and actions. When a student has an active tuition agreement, the modal resolves the dated service period from the agreement anchor and receipt context, ensures that period exists, and saves the receipt with `tuitionPeriodId`. The legacy `tuitionCycleId`, `thangHP` and `namHP` fields remain compatibility metadata only.

The integration must satisfy these rules:

- An active student agreement takes precedence over class or center suggested tuition.
- A receipt for an agreement student must never silently create a legacy attendance-cycle charge.
- A missing period is created idempotently from `agreementId` and `periodStart` before the receipt is saved.
- Existing receipts keep their original period/cycle linkage; integration does not rewrite history.
- If no agreement exists, the legacy path remains available and the operator receives an explicit `Tuition not configured` signal before a new monthly period can be created.
- The receipt date is the cash date. The service period is the dated period selected/resolved from the agreement, not the receipt month label.

### 5.2 Acceptance examples

```text
Agreement 2,000,000 VND effective 2026-08-10
Receipt entered 2026-08-10 -> period 2026-08-10 <= date < 2026-09-10, amountDue 2,000,000

Agreement effective 2026-06-15, first period still unpaid
Receipt received 2026-07-15 -> allocate to the oldest open period 2026-06-15 <= date < 2026-07-15;
the receipt date does not silently move the payment into 2026-07-15 <= date < 2026-08-15

Two receipts 500,000 + 1,500,000 for one period -> status paid, amountPaid 2,000,000
Receipt 2,500,000 for one period -> status paid, balance 0, actual receipts total 2,500,000
```

Aggregated account totals are derived from periods. An account summary document may be maintained as a cache, but it is not an independent source of truth.

## 6. Period status

The period status is derived from dates and balance:

```text
upcoming     today < periodStart
waived       amountDue = 0 and a confirmed waiver exists
paid         amountDue > 0 and balance = 0
partial      0 < netPaid < amountDue
unpaid       active period, netPaid = 0
overdue      today >= periodEndExclusive and balance > 0
cancelled    period was created in error and has no active receipt
```

`partial` may also be overdue. The UI gives overdue visual priority while retaining the paid and remaining amounts.

The reminder list includes active students whose current or earlier period has `balance > 0`. Attendance progress is not a prerequisite for collection.

The old center setting `tuitionDueDay` does not determine the new status. The end of the service period is the default overdue boundary. A later explicit due-date policy requires a separate business decision.

## 7. Receipt allocation

### 7.1 Explicit period selection

Every tuition receipt must reference exactly one `tuitionPeriodId`.

The system must not infer the period from:

- receipt date;
- `ThangHP/NamHP`;
- payment order;
- attendance count;
- current class.

When opening the collection form, the oldest period with a positive balance is selected by default. The operator may select the current or next generated period to record an advance payment.

### 7.2 Example for a receipt dated 15/07

For a student anchored on 15/06, the selectable periods may be:

```text
15/06-14/07 - remaining 2,000,000 VND
15/07-14/08 - upcoming/current, 2,000,000 VND
```

The receipt date `15/07` is not enough to select either period. The chosen `tuitionPeriodId` is authoritative.

### 7.3 Partial and multiple receipts

A period may have multiple receipts. Saving a positive receipt does not automatically mark the period paid.

The form defaults the receipt amount to the remaining balance. A lower positive amount is permitted and leaves the period `partial`.

### 7.4 Overpayment

The first implementation blocks a receipt amount greater than the selected period balance. Credits carried to another period and a single receipt split across multiple periods are outside the first implementation scope.

An operator who receives money for two periods creates one receipt for each period. The UI may provide a later batch action, but the stored allocations remain one receipt to one period.

### 7.5 Receipt lifecycle

- Draft receipts may be edited.
- Confirmed receipts support same-ID direct edits under [the 03/10/2026 direct-edit contract](FINANCE_CONFIRMED_DIRECT_EDIT_CONTRACT_2026_10_03.md), with version guard, audit, private revisions and Firestore read-back.
- Ordinary amount/date/method/name/note corrections use edit/save. Linkage changes, refunds and transfers retain their dedicated workflows; void/replacement remains available when appropriate.
- A voided receipt remains visible in history and does not contribute to paid totals.
- A refund is a separate immutable cash-out record linked to the original receipt and tuition period.

## 8. Period adjustments and waivers

An amount adjustment belongs to a tuition period, not to a receipt.

An adjustment stores:

```text
tuitionPeriodId
direction: increase | decrease | waive
amount
effectiveDate
reason
status
createdBy
createdAt
```

The UI uses task language:

- `Change amount due`
- `Waive this period`
- `Reverse latest change`

Technical labels such as `cycle_transfer`, `fee_adjustment` and `reversal` are not shown in the daily workflow.

## 9. Attendance reference

For each tuition period, reference attendance is calculated from lesson dates within the half-open period interval and the student's enrollment dates.

The detail view may show:

```text
Scheduled or held lessons
Present
Absent
Excused
Make-up or extra sessions
```

Attendance is read-only in the finance domain. Changing attendance must not mutate `amountDue`, `amountPaid`, `balance` or period status.

## 10. Finance information architecture

The Finance screen has two subtabs.

### 10.1 Tuition

Purpose: identify students to collect from, record payment and remind parents.

The primary table contains:

```text
Student
Class
Current or selected service period
Agreed amount
Paid amount
Remaining balance
Status
Actions
```

Primary filters:

- reference date/current service period;
- class;
- unpaid;
- partial;
- overdue;
- paid;
- tuition not configured;
- student search.

Primary actions:

- collect tuition;
- open student tuition detail;
- send or copy reminder;
- create/change tuition agreement.

The screen does not show `CK1`, `4/8`, `8/12`, collection thresholds or attendance-cycle transfer actions.

The student tuition detail contains:

- current agreement;
- period history;
- receipts for each period;
- adjustments and refunds;
- reference attendance for the selected period.

### 10.2 Cash ledger

Purpose: review actual money received and paid by transaction date.

The ledger combines:

- confirmed and draft tuition receipts;
- manual expenses;
- tuition refunds;
- voided documents for audit display.

The combined view is derived from source documents. It is not a new writable ledger collection.

Columns:

```text
Transaction date
Type: tuition receipt | expense | tuition refund
Document number
Student, payee or content
Cash in
Cash out
Status
```

Filters:

- date range or calendar month;
- all | receipts | expenses | refunds;
- document status;
- class for tuition receipts;
- expense category;
- student, content or document-number search.

Cash KPIs include confirmed documents only:

```text
Total cash in
Total cash out
Net cash flow
```

The `Collect tuition` action originates from the Tuition subtab so that the receipt is linked to a period. The `Record expense` action originates from the Cash ledger.

## 11. Expense workflow

The expense form remains task-specific and separate from the tuition receipt form.

Required fields:

```text
expenseDate
amount
category
content
```

Optional fields:

```text
spenderName or payee
paymentMethod
classId or teacherId when relevant
note
```

Suggested categories may be provided, but custom text remains allowed. Ordinary confirmed expenses support same-ID direct edits under the 03/10/2026 direct-edit contract. Refund-derived expenses are excluded. Void/replacement remains a separate operation, not the mandatory edit flow.

A tuition refund appears as cash out in the Cash ledger but remains linked to its source receipt. It is not treated as an ordinary operating expense in category reports.

## 12. Reporting semantics

Reports must label their time basis explicitly.

### 12.1 Cash report

Uses actual transaction dates:

```text
Cash received during date range
Operating expenses during date range
Tuition refunds during date range
Net cash flow
```

### 12.2 Tuition report

Uses tuition periods and an as-of date:

```text
Amount due from periods
Amount collected against those periods
Remaining balance
Overdue balance
Students without an agreement
```

A receipt dated 15/07 applied to period `15/06-14/07` contributes to July cash receipts and closes the selected June-July service period. These are separate, valid facts.

The UI must not present a single ambiguous `Month` filter that mixes receipt month, legacy tuition label and current debt state.

The monthly tuition report has its own explicit `as-of date`. It includes periods whose start is on or before that date, calculates the due amount from the original frozen amount plus confirmed adjustments effective by that date, and totals confirmed receipt/refund cash events whose transaction dates are on or before that date. The report labels the service-period basis separately from the cash-date basis. Active students without an effective agreement are listed separately and are never assigned the suggested amount.

Older period documents whose amount was changed before effective-dated adjustment events were introduced are marked for manual historical review. Their current amount is not presented as a proven historical amount.

Periods marked `reviewRequired`, overlapping the student's enrollment start, or outside enrollment dates appear in a separate review balance and do not enter collectible/overdue totals until resolved. The report never counts periods before `startDate` or after `endDate` as confirmed debt.

## 13. Proposed Firestore contracts

The exact schema must be implemented consistently in `types.ts`, frontend adapters, repositories, Cloud Functions, Firestore rules, migration tools and tests.

### 13.1 Tuition agreements

Suggested path:

```text
tuitionAgreements/{agreementId}
```

Required business fields:

```text
studentId
enrollmentId
amount
label
effectiveFrom
effectiveUntil
anchorDate
cadence: monthly
status: active | closed
version
audit fields
```

Only one agreement may be active for the same student and effective date range. Historical agreements are never overwritten.

### 13.2 Tuition periods

Suggested path:

```text
tuitionAccounts/{studentId}/periods/{periodId}
```

Suggested canonical period ID:

```text
period-YYYY-MM-DD
```

The ID uses `periodStart`. Period generation must be idempotent.

### 13.3 Receipts, expenses and refunds

Existing `payments` and `expenses` collections remain document sources. New tuition receipts reference `tuitionPeriodId` and no longer require attendance-cycle fields.

Refunds may remain dedicated adjustment documents internally, but their canonical financial references are `paymentId` and `tuitionPeriodId`. They must not depend on a cycle ordinal.

### 13.4 Legacy compatibility

The following fields remain readable for historical documents but are not authoritative for new periods:

```text
thangHP
namHP
tuitionCycleId
tuitionCycleOrdinal
target
collectionThreshold
attendanceSessionIds
```

New writes must not create an attendance cycle merely to save a receipt.

## 14. Generation and consistency rules

Period generation runs through an idempotent backend command.

For an agreement version whose effective date range overlaps the generation window, the command may ensure:

- every period from the approved cutover boundary through the current date exists;
- the next period exists when advance collection is requested;
- no period exists before the agreement effective date;
- no future period starts on or after a closed agreement or enrollment end boundary;
- a previously created period is never repriced by rerunning generation.

Concurrent requests for the same student and boundary must produce one canonical period document.

The cutover batch command applies a strict boundary: for each reviewed active agreement it creates anchored periods whose `periodStart >= cutoverDate` and `periodStart <= asOfDate`. If cutover falls inside an already-open anchored period, that partial pre-cutover interval is skipped; the next anchored period is the first generated obligation. It never backfills a period before the boundary or prorates the skipped days. Every run has a stable plan hash; matching documents are preserved, mismatched period facts block the run, and reruns create no duplicate period.

The account summary is recalculated after confirmed receipt, void, refund, period adjustment, waiver or agreement lifecycle change.

## 15. Permissions and audit

Existing finance permission separation remains:

- create draft document;
- confirm document;
- void confirmed document;
- adjust a tuition period;
- refund a receipt;
- reconcile finance data.

Confirmed receipts and ordinary expenses support the scoped direct-edit exception above. Other confirmed financial operations remain immutable. Edits create auditable revisions with actor, timestamp, version and changed fields automatically; an ordinary edit does not require a manually entered reason.

The daily UI hides actions that the current actor cannot perform. Technical reconciliation remains available to authorized owners/admins and is not part of normal collection flow.

## 16. Migration and cutover

Migration must follow the Firebase Standalone safety rules: dry-run, backup, conflict report, idempotent apply and parity verification before owner-approved cutover.

### 16.1 Cutover boundary

The owner selects a cutover date. The new engine does not automatically create historical monthly debt before that boundary.

### 16.2 Agreement preparation

Every active student is reviewed for:

```text
agreed amount
agreement label
anchor date
effective date
current class/enrollment
opening balance, if any
```

`600,000 VND` may be suggested during review. It must not be applied automatically to unreviewed students.

Students without a verified amount remain `Tuition not configured` and are excluded from automatic amount-due generation.

### 16.3 Historical documents

- Historical payments and expenses are preserved unchanged.
- Historical attendance cycles remain readable and become legacy records.
- Existing receipt totals and expense totals must match before and after migration.
- A legacy receipt is linked to a new period only when the mapping is unambiguous.
- Ambiguous records are listed for manual review; no mapping is invented from receipt date or `ThangHP/NamHP` alone.
- Opening debt is imported only from an owner-reviewed opening-balance list.

### 16.4 Rollout

Recommended rollout stages:

1. Add contracts, rules and backend commands behind the existing UI.
2. Dry-run agreement and period generation on dev data.
3. Build the Tuition view in read-only comparison mode.
4. Compare receipt totals, expense totals, balances and representative student histories.
5. Apply to staging and run daily-operation acceptance cases.
6. Obtain owner approval for the production cutover boundary.

### 16.5 Implemented dry-run and parity workflow

`npm.cmd run tuition:cutover -- --project <dev-or-staging-project> --cutover-date YYYY-MM-DD --as-of-date YYYY-MM-DD --report <path>` performs a read-only dry-run. Its local JSON report lists planned periods, students without a reviewed active agreement, excluded students, conflicts, a stable plan hash, and a checksum/count/value baseline plus per-document fingerprints for payments, expenses, and finance adjustments. Verification reports added, missing, and changed finance document paths if parity fails. Closed agreement versions are included for periods before their effective end; overlapping periods block apply.

Any active student without an active agreement is a cutover conflict and blocks apply until the tuition responsibility is explicitly reconciled. Period reuse/parity compares every planned business field, including amount, class and review status; receipt totals remain attached to the student as well as the period ID because period IDs repeat across student accounts. Historical report rows with legacy adjustments but no effective-date ledger are placed in the review balance, not represented as verified collectible debt.

Apply requires all of the following: the same unchanged dry-run plan and financial checksum, `--approve-plan <planHash>`, a completed managed-backup report for the same project from the last 24 hours, and global Firestore writes locked. Create the backup report directly with `node scripts/firebase-ready/managed-backup.mjs <dev-or-staging> [--bucket <approved-dev-bucket>] --report <path>`; the command waits for the export and writes JSON to that file. Dev requires an approved bucket argument; staging uses its configured backup bucket. The plan hash covers agreement versions and student roster inputs as well as generated periods, so roster changes invalidate the approval. Apply only creates new period documents. It does not edit legacy payments, expenses, attendance cycles, agreements, or routing. Staging apply additionally requires a verified dev report with the same plan hash. Verify re-reads generated periods and confirms that all legacy finance documents still match the dry-run fingerprints.

Recommended sequence: confirm the owner-selected cutover/as-of dates and reviewed agreements; lock writes; take the managed Firestore backup; run and review dev dry-run; apply to dev; verify; repeat the dry-run/backup/apply/verify sequence on staging; compare reports and representative histories; obtain explicit owner approval before any production cutover. No production apply, routing switch, deploy, or automatic legacy receipt-to-period mapping is included in this implementation.
7. Enable new writes and retain the legacy cycle view as read-only during the observation period.
8. Remove legacy UI and unused compatibility code only after the observation period passes.

## 17. Acceptance cases

### A. Center suggestion is not a debt

```text
Suggested amount = 600,000
Student has no saved agreement
```

Expected:

- status is `Tuition not configured`;
- no 600,000 VND debt is generated;
- collection requires creating or selecting an agreement.

### B. Private tutoring agreement

```text
Start date = 10/08/2026
Agreement amount = 2,000,000
Label = Private tutoring - agreed rate
```

Expected:

- first period is displayed as `10/08/2026-09/09/2026`;
- amount due is 2,000,000 VND;
- no 600,000 VND baseline or 1,400,000 VND adjustment exists;
- the next period keeps 2,000,000 VND until a new agreement version takes effect.

### C. Receipt date does not select the period

```text
Student anchor = 15/06/2026
Receipt date = 15/07/2026
```

Expected:

- the operator explicitly selects `15/06-14/07` or `15/07-14/08`;
- cash revenue belongs to 15/07;
- the chosen period receives the payment;
- the system does not infer the allocation from the date or legacy month label.

### D. Partial collection

```text
Amount due = 2,000,000
First receipt = 500,000
```

Expected:

- status is `partial`;
- paid amount is 500,000 VND;
- balance is 1,500,000 VND;
- the student remains available in the reminder list.

### E. Multiple receipts

```text
First receipt = 500,000
Second receipt = 1,500,000
```

Expected:

- both receipts reference the same tuition period;
- total paid is 2,000,000 VND;
- balance is zero;
- status is `paid`.

### F. Attendance independence

Changing attendance from six to seven present sessions within a period changes only the reference attendance summary.

Expected:

- amount due is unchanged;
- balance is unchanged;
- payment status is unchanged.

### G. Price change

```text
Old amount = 600,000
New amount = 800,000 effective next period
```

Expected:

- existing period remains 600,000 VND;
- next period is 800,000 VND;
- historical receipts and balances do not change.

### H. Class transfer

A student transfers class inside an active tuition period.

Expected:

- no second period or charge is created;
- current period keeps its snapshots;
- the agreement continues unless an explicit new rate is created for the next boundary.

### I. Cash ledger

For a selected calendar month, the ledger totals confirmed receipts as cash in and confirmed expenses plus tuition refunds as cash out.

Expected:

- drafts and voided documents do not affect KPIs;
- tuition receipt detail still shows its service period;
- refunds do not appear as ordinary operating expenses in category reporting.

### J. Historical month selection

Selecting a past reporting date must show tuition balances as of that date from period and transaction history. It must not combine today's debt state with receipts filtered from the selected month.

## 18. Test requirements

The implementation must include tests for:

- anchor dates 1, 10, 15, 28, 29, 30 and 31;
- leap and non-leap February;
- first period beginning mid-month;
- multiple price levels and agreement version changes;
- student without an agreement;
- partial and multiple receipts;
- receipt void and replacement;
- refund and refund reversal if reversal remains supported;
- class transfer during a period;
- leaving during a period;
- attendance changes not affecting finance;
- cash versus tuition-period reporting;
- idempotent period generation;
- concurrent collection protection;
- migration cash-total parity and unresolved-record reporting.

## 19. Non-goals for the first implementation

The first implementation does not include:

- automatic daily or attendance-based proration;
- automatic credit carry-forward;
- one receipt split across multiple tuition periods;
- automatic pricing from attendance count;
- automatic reinterpretation of historical cycle debt;
- deleting historical cycle, payment, expense or audit documents;
- changing Google Sheets into a runtime data source.

## 20. Definition of done

The new model is ready for regular use only when:

- every active student is either linked to a verified agreement or clearly marked unconfigured;
- period boundaries and frozen amounts are visible in admin and parent-facing views;
- partial and multiple receipts produce the correct balance;
- attendance does not affect financial calculations;
- Tuition and Cash ledger subtabs use their distinct time semantics;
- cash totals match preserved payment, refund and expense documents;
- migration dry-run, backup, conflict report, idempotency and parity checks pass;
- lint and build pass;
- Firebase Functions, Firestore Rules, adapters, UI, reports and tests use the same contract;
- the owner approves the cutover after reviewing representative student cases.
