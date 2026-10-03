# Finance Flow Map — 2026-10-03

## Luồng đọc

```text
Firestore
  ├─ payments
  ├─ expenses
  ├─ financeAdjustments
  ├─ tuitionAccounts/{student}/periods
  └─ tuitionAccounts/{student}/cycles (legacy)
        ↓
adminDataBridge.ts
        ↓
useAppData.ts (cache + transform + summary)
        ↓
App.tsx
        ├─ FinanceTab: Công nợ / Phiếu thu / Phiếu chi
        ├─ OverviewTab: KPI/tổng quan
        └─ FinanceDetailModal / InvoiceModal / ExpenseModal
```

`Firestore` là source of truth. Cache/local optimistic state chỉ là trạng thái hiển thị tạm thời.

## Luồng ghi hiện tại

| UI intent | Frontend | Firebase bridge | Functions action hiện chạy | Guard/kết quả |
|---|---|---|---|---|
| Tạo/sửa phiếu nháp | `useDomains.handleSaveFee` | `savePayment` hoặc map `updatePayment → savePayment` | `savePayment` | Cho phép draft, `expectedVersion`, idempotency |
| Sửa phiếu thu confirmed | `updatePayment` | map thành `savePayment` | `savePayment` | Từ chối ở `service.ts:121-123` |
| Hủy phiếu thu | `deletePayment` | `voidPayment` | `voidPayment` | Cập nhật status/period trong transaction, guard adjustment |
| Tạo/sửa phiếu chi nháp | `handleSaveExpense` | `saveExpense` hoặc map `updateExpense → saveExpense` | `saveExpense` | Cho phép draft, `expectedVersion` |
| Sửa phiếu chi confirmed | `updateExpense` | map thành `saveExpense` | `saveExpense` | Từ chối ở `service.ts:1075-1076` |
| Hủy phiếu chi | `deleteExpense` | `voidExpense` | `voidExpense` | Chuyển status voided, audit command |
| Điều chỉnh học phí/refund/transfer | adjustment UI | `saveAdjustment`/`reverseAdjustment` | adjustment service | Không phải direct edit receipt |
| Đối soát | FinanceTab | `reconcileFinance` | reconciliation | Read/report integrity |

## Luồng save UI

```text
form submit
  → validate required fields
  → withSave(scope)
  → optimistic setPayments/setExpenses
  → adminWriteBridge (requestId + payload + expectedVersion)
  → financeWrite callable
  → Firestore transaction + idempotency/audit
  → response
  → requestReloadAfterSave
```

Điểm cần giữ khi sửa: optimistic update không được đóng modal và báo success trước response; exception phải propagate để draft còn nguyên. Direct edit mới phải thêm read-back rõ ràng trước khi coi là hoàn tất.

## Nguồn tính công nợ

- Monthly path: `tuitionPeriods` + `buildTuitionAsOfReport`.
- Legacy path: `tuitionCycles`/legacy payment mapping khi không có period.
- `FinanceTab`, `OverviewTab` và `MonthlyFinanceTab` đều là consumer cần chạy XS-01 sau direct edit để chứng minh cùng scope tháng/lớp.
- Payment attribution dựa trên `tuitionPeriodId`/`tuitionCycleId`; receipt date dùng cho dòng tiền thực nhận.

## Khoảng trống direct edit cần đóng

```text
confirmed receipt/expense
  → load same ID + current version
  → validate field policy and related adjustment/refund
  → transaction:
       write updated document + documentSnapshot
       reverse old allocation
       apply new allocation
       update period/account/cycle aggregates
       write audit before/after + changedFields
       write idempotency key
  → read-back Firestore
  → refresh all consumers
```

Không được dùng `void + replacement` cho sửa thông thường sau khi owner chốt direct edit; void/reversal vẫn giữ cho hủy nghiệp vụ, refund và adjustment có lý do.

