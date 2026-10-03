# Finance Full-Screen Audit Report — 2026-10-03

## Kết luận điều hành

Audit đã chạy ở chế độ read-only trên production và staging, kèm static review và test local. **Chưa đủ điều kiện tuyên bố toàn màn Học phí PASS**, và chưa chạy mutation pilot vì staging đang khóa ghi.

Finding chặn mục tiêu mới của owner:

- Phiếu nháp có đường sửa cùng ID.
- Phiếu đã xác nhận hiện vẫn bất biến ở Functions; `updatePayment`/`updateExpense` từ UI được bridge thành `savePayment`/`saveExpense`, sau đó service từ chối bản ghi đã `confirmed`.
- UI production của phiếu thu đã xác nhận chỉ hiển thị `Điều chỉnh` và `Đóng`; phiếu chi đã xác nhận không có nút sửa.
- Vì vậy yêu cầu “mở phiếu → sửa → lưu cùng ID” **chưa được triển khai**, không nên deploy thêm hay pilot mutation trước khi có contract sửa trực tiếp và transaction cập nhật phân bổ/kỳ.

Đây là lỗi thiếu khả năng theo yêu cầu mới, không phải bằng chứng dữ liệu production đang hỏng. Cơ chế hiện tại vẫn nhất quán với spec cũ: phiếu xác nhận bất biến, sửa sai qua hủy/thay thế hoặc adjustment.

## Baseline và phạm vi

| Mục | Giá trị |
|---|---|
| Ngày audit | 03/10/2026 |
| Runtime baseline | `871b69e` |
| Docs baseline | `eca040c` |
| Audit HEAD | `a5e62a7ac15e113c1a5fd2bdc5b760ea1ff164af` |
| Spec | `docs/specs/FINANCE_FULL_SCREEN_AUDIT_SPEC_2026_10_03.md` |
| Production | `ltnk-prod-20260728`, Firebase Standalone, read-only |
| Staging | `ltnk-staging-20260715`, `globalWriteLocked=true`, read-only |
| Mutation/deploy | Không thực hiện trong audit này |

Audit cố ý phân biệt baseline tháng 10 với lịch sử tháng 7; không dùng các báo cáo tháng 7 để kết luận parity hiện tại.

## Coverage và trạng thái ca kiểm thử

`PASS` chỉ dùng khi có bằng chứng đủ cho assertion của ca. Ca có mutation nhưng staging khóa hoặc chưa có fixture được đánh dấu `BLOCKED`/`NOT_RUN`, không nâng thành PASS.

| Case | Trạng thái | Bằng chứng chính | Ghi chú |
|---|---|---|---|
| DE-01 | PASS | `monthlyTuitionReporting.test.ts` | Có kiểm tra thiếu agreement, legacy và không tạo nợ giả. |
| DE-02 | PASS | `monthlyTuitionReporting.test.ts`, Functions monthly tuition tests | Period boundary, amount và adjustment được kiểm tra ở local. |
| DE-03 | PASS | `monthlyTuitionReporting.test.ts` | Ngoài enrollment/kỳ tương lai không thành công nợ. |
| RC-01 | PASS | `monthlyTuitionReporting.test.ts`, `financePaymentUi.test.ts` | Thu đủ/thiếu và số dư UI có test; overpayment live chưa mutation. |
| RC-02 | PASS | `monthlyTuitionReporting.test.ts`, production read-only | Receipt date và tuition period tách nhau; production 193/194 phiếu có period. |
| RC-03 | FAIL | `functions/src/finance/service.ts:121-123`, `src/data/adapters/firebase/adminWriteBridge.ts:51`, production UI | Không sửa confirmed cùng ID; draft path có. Đây là FAIL so với quyết định mới của owner. |
| RC-04 | NOT_RUN | — | Cần mutation amount trên kỳ có nhiều phiếu; staging khóa. |
| RC-05 | NOT_RUN | — | Cần mutation đổi student/period và read-back nguyên tử. |
| RC-06 | FAIL | `functions/src/finance/service.ts:340+`, `src/App.tsx:1007-1010` | Có guard adjustment/void nhưng không có direct edit; `onCorrect` không được nối từ App. |
| EX-01 | FAIL | `functions/src/finance/service.ts:1075-1076`, `src/data/adapters/firebase/adminWriteBridge.ts:59`, production UI | Phiếu chi confirmed không sửa cùng ID; form chỉ mở sửa nháp. |
| EX-02 | BLOCKED | Functions refund/void code review | Chưa chạy mutation refund/void do staging khóa; cần verify không double-count bằng read-back. |
| WR-01 | BLOCKED | Candidate QA staging, routing read-back | Routing lock PASS; chưa được phép thử save để chứng minh optimistic rollback/draft preservation. |
| WR-02 | NOT_RUN | `expectedVersion` static contract | Chưa chạy hai phiên sửa cùng version trên staging. |
| WR-03 | BLOCKED | `functions/src/shared/idempotency.ts`, foundation tests | Shared idempotency PASS local; finance replay live chưa chạy. |
| WR-04 | BLOCKED | `src/useDomains.ts:130-162` | Có `propagateError`; chưa thử transaction error + reload trong finance form. |
| XS-01 | NOT_RUN | — | Cần một save hợp lệ rồi read-back/reload/chuyển màn; staging khóa. |
| UI-01 | BLOCKED | Production desktop read-only | Desktop đã kiểm tra công nợ/thu/chi và paging; mobile, export, empty/error chưa chạy. |
| PF-01 | NOT_RUN | — | Browser session không cung cấp Performance API; chưa có cold/warm profile chuẩn. |

Tổng hợp theo JSON: 5 PASS, 3 FAIL, 5 NOT_RUN, 5 BLOCKED. WR-01 được giữ `BLOCKED` vì routing lock đã kiểm tra nhưng chưa được phép chạy mutation để chứng minh đầy đủ guard/draft preservation.

## Bằng chứng dữ liệu read-only

| Environment | Students | Classes | Teachers | Payments | Expenses | Finance adjustments | Tuition periods | Routing |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| staging | 86 | 10 | 2 | 61 | 3 | 0 | 0 | locked |
| production | 106 | 11 | 2 | 194 | 6 | 0 | 323 | standalone |

Production payment invariant tổng hợp: 191 confirmed, 2 draft, 1 voided; 193/194 có `tuitionPeriodId`; không trùng `receiptNumber`; core amount/date/student fields hợp lệ theo query audit. Staging có 60 confirmed và 1 voided, nhưng toàn bộ 61 phiếu là legacy/no `tuitionPeriodId`, nên không dùng làm bằng chứng cho flow monthly edit.

Production expense query: 6 confirmed, amount là số nguyên dương, raw contract dùng `expenseDate/content/spenderName`; adapter map về `date/description/spender` cho UI. Không trùng `docNum` được phát hiện.

## Findings

### FI-001 — Direct edit confirmed receipt chưa tồn tại — P1 / release blocker cho owner target

`useDomains` gọi `updatePayment` khi đang edit, bridge chuyển về `financeWrite/savePayment`. Functions kiểm tra trạng thái và từ chối confirmed: “Phiếu thu đã xác nhận là bất biến; không thể sửa trực tiếp.” `InvoiceModal` cũng chỉ có edit cho draft; App nối confirmed sang `onAdjust`, không nối `onCorrect`.

Hệ quả: sửa note/method/date/amount cùng ID chưa thể kiểm thử PASS; không thể chứng minh cập nhật lại `amountPaid/balance`, tổng tháng cũ/mới, snapshot và audit cùng một transaction.

### FI-002 — Direct edit confirmed expense chưa tồn tại — P1

`updateExpense` được bridge thành `saveExpense`, nhưng service từ chối confirmed. `ExpenseModal` chỉ đưa `onEditDraft` khi status là draft. Đây là cùng một contract gap như phiếu thu.

### FI-003 — Spec cũ và quyết định owner đang xung đột — P1 quyết định nghiệp vụ

Spec cũ quy định confirmed receipt/expense immutable và sửa sai bằng void/replacement. Quyết định mới yêu cầu sửa và lưu cùng ID, nhưng chưa có quy định cuối cho snapshot, lịch sử giá trị cũ, adjustment/refund đang tồn tại, hay quyền sửa amount/period/student. Không được sửa backend chỉ bằng đổi action name.

### FI-004 — Staging không đủ fixture monthly để audit mutation — P1 audit blocker

Staging hiện khóa ghi và read-only query không có `tuitionPeriods`; 61 payment đều legacy. Cần fixture được owner duyệt hoặc mở pilot theo runbook trước khi chạy RC-03/RC-06/EX-01/WR/XS.

### FI-005 — Performance audit chưa có số đo — P2

Cold/warm load và request/read count chưa đo được trong phiên browser hiện tại. Build có cảnh báo chunk lớn: chunk chính khoảng 1,006 kB trước gzip. Đây là tín hiệu tối ưu tiếp theo, không phải bằng chứng regression runtime.

## Khuyến nghị kiến trúc direct edit

1. Giữ cùng document ID và tăng `version`; không tạo void/replacement cho chỉnh sửa thông thường.
2. Thêm action contract rõ ràng `updatePayment` và `updateExpense` ở bridge + Functions, không alias ngầm vào `save*`.
3. Transaction phải đọc bản ghi hiện tại, kỳ/cycle cũ, kỳ/cycle mới, adjustment/refund liên quan; kiểm tra `expectedVersion`; tính delta từ before/after; cập nhật period/account và document snapshot cùng transaction.
4. Ghi audit `UPDATE` gồm `requestId`, actor, previousVersion/nextVersion, changedFields, before/after hash và lý do; idempotency theo command giữ nguyên.
5. Khóa sửa các field nhạy cảm khi đã có refund/transfer/adjustment cho tới khi có policy rõ; không cho đổi student/period nếu chưa có migration allocation.
6. UI chỉ đóng modal sau response + read-back; lỗi giữ nguyên draft, không dùng optimistic state để báo thành công cuối.

## Gate tiếp theo

Audit này **không phê duyệt deploy production**. Trình tự đề nghị:

1. Owner chốt policy direct edit và field-level permissions.
2. Implement contract + transaction + audit/read-back cho receipt và expense.
3. Bổ sung emulator tests RC-03/04/05/06, EX-01/02, WR-02/03/04, XS-01.
4. Tạo fixture monthly staging, mở ghi theo runbook, chạy pilot rồi khóa lại.
5. Chỉ khi JSON audit mới không còn P1 blocker và parity/read-back PASS mới xem xét deploy production.
