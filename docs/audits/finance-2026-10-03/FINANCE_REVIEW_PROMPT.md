# Prompt bàn giao cho model phân tích cao hơn

Bạn là reviewer cấp cao cho audit màn **Học phí & Thu chi** của app Firebase Standalone. Hãy phân tích các file sau, không tự ý sửa code hay deploy:

1. `docs/audits/finance-2026-10-03/FINANCE_AUDIT_REPORT.md`
2. `docs/audits/finance-2026-10-03/FINANCE_FLOW_MAP.md`
3. `docs/audits/finance-2026-10-03/FINANCE_AUDIT_EVIDENCE.json`
4. `docs/specs/FINANCE_FULL_SCREEN_AUDIT_SPEC_2026_10_03.md`
5. `src/useDomains.ts`, `src/data/adapters/firebase/adminWriteBridge.ts`, `src/data/adapters/firebase/adminDataBridge.ts`, `src/useAppData.ts`, `src/FinanceTab.tsx`, `src/ModalFinance.tsx`, `src/App.tsx`
6. `functions/src/finance/service.ts`, `functions/src/shared/idempotency.ts`, các test Functions finance/monthly tuition.

## Nhiệm vụ phân tích

Hồ sơ này đã đạt tiêu chí hoàn tất ở mức `COMPLETE_WITH_LIMITATIONS`; không được diễn giải nhãn này thành application PASS. Sáu case trong JSON có status `PASS`; mọi `NOT_RUN`/`BLOCKED` phải được giữ nguyên cho tới khi có fixture, mutation và read-back độc lập. WR-03 chỉ chứng minh retry/idempotency của contract hiện tại, không chứng minh direct edit confirmed đã được triển khai.

- Xác minh finding FI-001/FI-002: owner muốn mở phiếu đã xác nhận, sửa và lưu cùng ID; hãy phân biệt rõ thiếu khả năng với lỗi dữ liệu.
- Thiết kế contract `updatePayment` và `updateExpense` an toàn: quyền, expectedVersion, requestId/idempotency, before/after, changedFields, documentSnapshot.
- Nêu transaction invariant cho các trường hợp: đổi amount, đổi ngày, đổi tuitionPeriod, đổi student, nhiều phiếu cùng kỳ, refund/transfer/adjustment, void.
- Đề xuất field nào được sửa trực tiếp, field nào phải khóa hoặc yêu cầu workflow riêng.
- Kiểm tra cách bảo toàn công nợ: `amountPaid`, `balance`, `status`, account/cycle aggregates, tổng tiền theo tháng và báo cáo.
- Chỉ ra test emulator cần bổ sung để biến các case `NOT_RUN/BLOCKED` thành bằng chứng hợp lệ; không coi fixture thiếu hoặc optimistic state là PASS. Đã có harness `tests/firebase/consistency/financeDirectEdit.audit.cjs` cho RC-03/EX-01 rejection/read-back và WR-03 client-abort/retry.
- Đề xuất cách tạo fixture monthly staging và runbook mở/khóa ghi, không dùng production mutation.
- Đánh giá cảnh báo bundle khoảng 1 MB và lập kế hoạch đo cold/warm/read/request trước khi tối ưu.
- Kiểm tra từng assertion trong `FINANCE_AUDIT_EVIDENCE.json`: expected/actual/pass phải truy được về evidence có source commit; không dùng hai giá trị thiếu, optimistic UI hoặc số liệu UI đã làm tròn làm oracle.

## Format kết quả mong muốn

Trả về:

1. `Decision`: `APPROVE_FOR_IMPLEMENTATION`, `NEEDS_OWNER_DECISION`, hoặc `BLOCKED`.
2. Bảng finding: `id`, `severity`, `evidence`, `impact`, `recommendation`.
3. Contract JSON mẫu cho `updatePayment` và `updateExpense`.
4. Transaction invariant dạng checklist.
5. Test plan theo đúng case ID trong spec, với fixture và read-back assertion cụ thể.
6. Gate rõ ràng trước staging pilot và trước production deploy.

Ràng buộc: không đề xuất xóa lịch sử, không biến receipt/expense cũ thành dữ liệu khác ID, không ghi đè production, không dùng `undefined` hoặc thiếu bằng chứng để kết luận PASS.
