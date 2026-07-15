# Room Rental V3 - slots and monthly periods

## Scope

Replace rolling 8/12-session operations with recurring rental slots and monthly periods anchored to each slot start date. Legacy `KyThuePhong` rows remain read-only history.

## Data

- `SuatThuePhong`: `MaSuatThue`, renter/contact, room, start/end, weekly rule, unit price, status and timestamps.
- `KyThueThang`: a slot period with start/end, planned/held/cancelled/make-up counts, due/paid/balance and status.
- `DieuChinhThue`: approved positive/negative adjustment, always linked to a monthly period.
- `LichThuePhong`: gains `MaSuatThue`, `MaKyThueThang`, `LoaiBuoi` (`scheduled|rescheduled|makeup`), `MaBuoiGoc`, and `TrangThai` (`confirmed|completed|cancelled|absent`).

## Rules

1. A slot has exactly 2 or 3 weekly occurrences and its end defaults to 31/05/2027.
2. A monthly period repeats from the slot start-date anchor. If that day does not exist, its end is the last day of the month.
3. Only `completed` sessions, including completed make-ups, are billable. An absent/cancelled session is never billable.
4. A make-up must reference exactly one absent/cancelled original session; an original session can have only one active make-up.
5. A reschedule edits the original session; it is not a make-up.
6. A closed period is immutable. Later corrections use `DieuChinhThue` in the next open period.
7. Payment is linked to `MaKyThueThang` and cannot exceed period due minus net payments plus approved adjustments.
8. A past `confirmed` session is treated as held automatically unless it was marked `absent` or `cancelled`; users only record exceptions.
9. Period status is derived by GAS: `running`, `closing_soon` (0-3 days left), `due`, `overdue` (7 days after close with balance), or `paid`.
10. Running periods show an estimate and never contribute to debt KPIs. Only ended periods contribute to due/debt.

## UI contract

### Slots

Desktop is a table sourced from `SuatThuePhong`, not a grouping of booking rows. Columns: slot, teacher/contact, weekly schedule, current period, monthly progress, status and actions. The monthly progress is calculated for the selected month/period, never the all-time generated-booking count. Mobile uses one card per slot. Zalo opens `https://zalo.me/<normalized phone>`.

### Rent payments

The primary rows are `KyThueThang`. KPIs show running estimate, ended-period due, collected and debt/overdue. Expanding a period shows billable sessions, absences, make-ups, adjustments and receipts. Legacy `KyThuePhong` is not rendered.

## Operational actions

- `saveRentalSlot` / `updateRentalSlot`
- `markRentalSessionAbsent`
- `rescheduleRentalSession`
- `createRentalMakeup`
- `recalculateRentalPeriods`
- `saveRentalMonthlyPayment`

Every session/payment mutation recalculates the affected monthly periods on the server. Closed historical money is corrected through `DieuChinhThue`, not by silently rewriting receipts.

## Acceptance

- Current production shows exactly four slot rows.
- VAN6 shows Tuesday/Saturday 09:15-10:45; the other three schedules show their weekday/time combinations.
- Three days before period end shows `closing_soon`; after end shows `due`; after seven unpaid days shows `overdue`.
- Absence removes one billable session; a completed make-up adds one billable session and references its original.
- A payment cannot be recorded for a running period or exceed its remaining balance.

## Migration

- Snapshot rental sheets first.
- Map VAN6, VAN10, VAN9, HOA bookings to four slots.
- Generate monthly periods from each mapped slot start date.
- Assign all 40 bookings to one monthly period.
- Keep old `KyThuePhong` rows as legacy history; do not count them in V3 balances.
- Dry-run must report 4 slots, 40 assigned bookings, zero unassigned/overlapping bookings and no payment mismatch before apply.
