# Finance Flow Map — 2026-10-03

## Nguyên tắc chung

Firestore là source of truth. Cache/local optimistic state chỉ là trạng thái hiển thị tạm thời; một thao tác chỉ được coi là thành công sau callable response, commit transaction và read-back. Mọi command phải kiểm tra `liveReady`, capability, routing, `requestId`, `action`, `payload`, `expectedVersion`; audit ghi `SUCCESS/FAILED`, version trước/sau và changed fields.

## Luồng đọc và consumer

```text
Firestore
  ├─ payments
  ├─ expenses
  ├─ financeAdjustments
  ├─ tuitionAccounts/{student}/periods
  └─ tuitionAccounts/{student}/cycles (legacy)
        ↓
adminDataBridge.ts  (canonical mapping)
        ↓
useAppData.ts  (cache + transform + summary)
        ↓
App.tsx / consumers
  ├─ FinanceTab: công nợ / phiếu thu / phiếu chi
  ├─ OverviewTab: KPI/tổng quan
  ├─ Reports: snapshot và báo cáo
  └─ hồ sơ học sinh/lớp/giáo viên: dữ liệu liên quan
```

`tuitionPeriodId` quyết định phân bổ kỳ tháng; `paidDate`/`expenseDate` quyết định dòng tiền theo thời điểm. Không suy ra kỳ từ ngày thu, lớp hiện tại hoặc tháng legacy khi đã có period.

## Inventory action và sequence ghi hiện tại

| UI intent | Frontend | Bridge | Functions action | Guard/kết quả hiện tại |
|---|---|---|---|---|
| Tạo/sửa phiếu nháp | `useDomains.handleSaveFee` | `savePayment` | `savePayment` | Cho phép draft, expectedVersion, idempotency |
| Sửa phiếu thu confirmed | `updatePayment` | map thành `savePayment` | `savePayment` | Từ chối ở `service.ts:121-123`; chưa có direct edit |
| Hủy phiếu thu | `deletePayment` | `voidPayment` | `voidPayment` | Nghiệp vụ riêng, có guard adjustment |
| Điều chỉnh/refund/transfer | adjustment UI | adjustment command | `saveAdjustment`/`reverseAdjustment` | Không phải sửa phiếu trực tiếp |
| Tạo/sửa phiếu chi nháp | `handleSaveExpense` | `saveExpense` | `saveExpense` | Cho phép draft, expectedVersion, idempotency |
| Sửa phiếu chi confirmed | `updateExpense` | map thành `saveExpense` | `saveExpense` | Từ chối ở `service.ts:1073-1076` |
| Hủy phiếu chi | `deleteExpense` | `voidExpense` | `voidExpense` | Chuyển voided và ghi audit |
| Đối soát | FinanceTab | finance bridge | `reconcileFinance` | Read/report integrity |

Mapping `updatePayment → savePayment` và `updateExpense → saveExpense` là alias tương thích hiện tại, không phải implementation của direct edit. Không được đổi tên action đơn thuần để mở confirmed record.

## Canonical field/status/permission mapping

| Màn/ý nghĩa | UI field | Canonical Firestore/backend field | Status/permission |
|---|---|---|---|
| Phiếu thu | `soCT`, `maHS`, `date`, `soTien`, `thangHP`, `namHP`, `tuitionPeriodId` | `receiptNumber`, `studentId`, `paidDate`, `amount`, `tuitionMonth`, `tuitionYear`, `tuitionPeriodId` | `draft/confirmed/voided`; confirmed hiện immutable |
| Phiếu chi | `soCT`, `date`, `amount`, `description`, `spender`, `category` | `voucherNumber`, `expenseDate`, `amount`, `content`, `spenderName`, `category` | `draft/confirmed/voided`; confirmed hiện immutable |
| Adjustment | loại, amount, effective date, link | `type`, `amount`, `effectiveDate`, `linkedPaymentId`/period | capability adjustment; không đồng nhất với edit |
| Command | form request | `requestId`, `action`, `payload`, `expectedVersion` | liveReady + capability + routing + idempotency |
| Audit | kết quả UI | actor, action, result, previous/next version, changedFields, before/after | `SUCCESS` hoặc `FAILED`; không lấy optimistic state làm oracle |

Adapter expense map canonical là `voucherNumber → MaPhieuChi`, `expenseDate → NgayChi`, `content → NoiDung`, `spenderName → NguoiChi`. Không dùng `docNum` làm field oracle trong audit.

## Luồng save UI và boundaries

```text
form submit
  → validate required fields
  → check liveReady/capability/routing
  → withSave(scope)
  → optimistic setPayments/setExpenses
  → adminWriteBridge (requestId + payload + expectedVersion)
  → financeWrite callable
  → Firestore transaction + idempotency/audit
  → response
  → read-back Firestore
  → requestReloadAfterSave / invalidate consumers
```

Boundary bất đồng bộ là callable response, Firestore commit/read-back và silent reload. Khi lỗi, optimistic state phải rollback hoặc bị thay bằng source read-back; modal phải giữ draft. Khi conflict, không tự ghi đè và phải hiển thị version conflict.

## Formula catalog

| Công thức/selector | Input | Filter/status/time basis | Consumer | Source location | Khác biệt cần lưu ý |
|---|---|---|---|---|---|
| `monthlyAmountDue` | mức lớp/cá nhân, period, effective adjustments | period active, enrollment, effective date; không kỳ tương lai | FinanceTab, Reports | `src/monthlyTuitionReporting.ts` | Mức lịch sử không bị áp ngược bởi mức hiện tại |
| `collectedForPeriod` | confirmed payments, `studentId`, `tuitionPeriodId` | confirmed; period key; paidDate/as-of khi báo cáo dòng tiền | FinanceTab, Overview, Reports | `src/monthlyTuitionReporting.ts` | Không cộng legacy cycle nếu đã có period |
| `balance` | due, collected, refund/waiver/adjustment | cùng student/period và effective date | Công nợ, hồ sơ | `src/monthlyTuitionReporting.ts` | Phải phân biệt collectible, review và thiếu cấu hình |
| `overpayment` | paid, refund, due | confirmed payments và adjustment hiệu lực | Công nợ/đối soát | monthly reporting + finance service | Policy nộp dư còn cần owner chốt; không suy ra từ UI round |
| `actualReceived` | confirmed payments | `paidDate <= asOf`, không nhất thiết cùng tháng kỳ | KPI dòng tiền, Reports | `src/monthlyTuitionReporting.ts` | Ngày thu khác tháng kỳ là case RC-02 |
| `collectible` | enrollment, start/end, agreement, review/cancel | không trước start, sau end, kỳ tương lai, cancelled/review | Debt list | `src/monthlyTuitionReporting.ts`, `tests/domainRules.test.ts` | Attendance không tự tạo nợ |
| `legacyEvidence` | legacy cycle/payment/attendance/agreement | chỉ fallback khi không có period evidence | Legacy debt compatibility | `tests/domainRules.test.ts` | Receipt có period không kích hoạt legacy fallback |
| `expenseTotal` | confirmed expenses | `expenseDate` scope, status confirmed, category | FinanceTab, Reports | finance adapters/report selectors | Canonical key là `voucherNumber`; void/refund không gộp tùy tiện |

## Invalidation và parity cần giữ

| Sau command | Phải read-back/invalidates | Parity cần xác nhận |
|---|---|---|
| save/update payment | payment, period/account/cycle, debt, overview, reports | ID/status/version, allocation cũ-mới, total tháng |
| void/refund/adjustment | payment/adjustment, linked period, debt, reports | không double-count; nghiệp vụ riêng |
| save/update expense | expense, expense totals, reports | `voucherNumber`, amount/date/category/content và tổng tháng |
| any failed/conflict | form draft + error state; không reset ngoài ý muốn | không optimistic success; không partial write |
| reload/chuyển màn | all consumers cùng scope | FinanceTab/Overview/Reports/profile nhìn cùng Firestore truth |

## Khoảng trống direct edit và luồng đích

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
  → invalidate all consumers
```

Receipt/expense confirmed hiện chưa đi được luồng này. Khi implement, phải có whitelist field, expectedVersion và policy đổi student/period/amount/date riêng. Không dùng `void + replacement` cho sửa thường sau khi owner chốt direct edit; void/reversal vẫn giữ cho hủy nghiệp vụ, refund và adjustment có lý do.

