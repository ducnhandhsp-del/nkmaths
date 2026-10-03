# Baseline production — 03/10/2026

> Baseline mới nhất: Hosting production `dae3c2b`, Functions giữ `327ff54`.
> Đã phát hành giữ người thu khi sửa phiếu và tháng học phí desktop/mobile, giữ lọc cash theo ngày thu.
> [Release evidence](../audits/finance-2026-10-03/MAPPING_FIX_PRODUCTION_RELEASE.md).
> Audit finance **chưa PASS toàn bộ**, kỳ lệch 600.000đ không tự sửa. Spec công nợ/lưu một bước chưa triển khai.
> [Audit trước bản sửa mapping](../audits/finance-2026-10-03/DIRECT_EDIT_PRODUCTION_DEPLOY_AUDIT_REPORT.md).
> Staging `edd98db`: monthly pilot/S6 đạt, cleanup/khóa ghi. Phần release `871b69e`
> bên dưới giữ làm lịch sử, không phải runtime hiện tại.

## Bản phát hành trước — lịch sử `871b69e`

- Production: https://ltnk-prod-20260728.web.app/app
- Project: `ltnk-prod-20260728`; branch: `codex/firebase-foundation`.
- Runtime release đã deploy: `871b69ef6ad0d929d2215792f84a5691fff9e982` (`871b69e`). Runtime Functions giữ bản sửa nghiệp vụ từ `d3ad655` và được phát hành lại qua commit release này.
- Functions và Hosting Admin production đã deploy ngày 03/10/2026 từ release `871b69e`.
- Commit tài liệu bàn giao sau deploy: `eca040c`.
- Bundle mới: `/assets/app-jzOiVtQY.js`; SHA-256: `32094e3faf3194ece2e813829c0411278a17c2545db3a7f06a9b4ff05c701343`.
- Functions artifact SHA-256: `982ca5f79c48a5ee99240d91d18555213efaec7eaeb01c1bee39c4038810ecc9`.
- Production release không ghi Firestore và không migration dữ liệu. Staging đã có controlled repair riêng cho 9 rental period, có backup, guard, audit và read-back; safe wrapper xác minh remote Hosting bundle khớp artifact local.
- Đây là baseline để review tiếp; không phải xác nhận toàn app đã hết lỗi.

## Thay đổi đã phát hành

1. Học sinh chưa có kỳ/thỏa thuận không bị tạo nợ legacy chỉ vì có điểm danh. Fallback legacy cần phiếu thu xác nhận, số tiền dương và chưa gắn kỳ tháng.
2. Các màn Tổng quan, Học phí, Báo cáo, Học sinh, Lớp và Giáo viên dùng chung điều kiện bằng chứng legacy trong `src/measures.ts`.
3. `App.tsx` truyền kỳ và thỏa thuận học phí vào Báo cáo, khắc phục báo cáo hiện 0 kỳ dù dữ liệu tồn tại.
4. Lưu giáo viên chỉ báo thành công khi phản hồi Firebase xác nhận đúng ID; pilot trực tiếp lớp `10B` đã xác nhận save, reload, Firestore read-back, bảo toàn lịch/trường ẩn và giữ draft khi staging bị khóa.

## Xác minh sau phát hành — 03/10/2026

- Rental repair staging: 9 period `unpaid → overdue`, version `1→2`; không đổi amount/payment.
- Rental integrity staging: `12/12` tháng, `driftMonths=0`.
- Full S6 staging post-deploy: `verified=true`; replay, rental fixture/reconcile, void, cleanup và count trước/sau đều PASS.
- Staging đã khóa lại: `globalWriteLocked=true`, 7/7 domain `FIREBASE_READ`, `writesEnabled=false`.
- Candidate QA staging sau deploy: `verified=true`, `candidateArtifact=true`.
- Functions production health: HTTP 200, `environment=prod`, `asia-southeast1`, contract `system-capabilities-v1`.
- Bằng chứng chi tiết: [báo cáo consistency và controlled repair](../specs/FIREBASE_WRITE_CONSISTENCY_EXECUTION_REPORT_2026_10_03.md).

## Nghiệp vụ cần giữ khi review

- Firestore là nguồn dữ liệu; cache không phải nguồn ghi.
- Ưu tiên kỳ tháng; không cộng cycle cũ thành nợ trùng khi học sinh đã có kỳ tháng.
- Ngày thu quyết định báo cáo tiền thực thu; tháng nghiệp vụ của kỳ quyết định nhóm học phí. Giữ nguyên khoảng ngày của kỳ.
- Không tính nợ trước ngày bắt đầu, sau ngày kết thúc hoặc kỳ tương lai.
- Mức cá nhân ưu tiên mức lớp; 18 mức cá nhân 500.000đ tiếp tục được giữ.
- Số buổi để tham khảo, không khóa thu. Cho phép nhiều phiếu và số tiền người dùng nhập.
- Kỳ còn nợ mặc định số còn thiếu; kỳ đã đủ phải nhập tiền bổ sung rõ ràng.
- Ngày hiển thị `02/10/2026`; tiền chính xác `600.000đ`, tổng hợp `52,5 triệu`.

## Kiểm chứng đã hoàn tất

- Lint, build, domain tests và Functions tests đạt trong lượt sửa trước khi chốt tài liệu.
- Build Admin production và safe deploy đạt; bundle remote khớp SHA-256.
- Smoke production chỉ đọc đạt: 323 kỳ; 185 cycle trong kiểm tra không trùng nợ; 18/18 mức cá nhân; 33 phiếu tháng 8/kỳ T7; 13 kỳ nhiều phiếu.
- Parity: 172 phiếu xác nhận, tổng 105.350.000đ, khớp số kỳ vọng.
- Bằng chứng: [Smoke production](../audits/TUITION_PRODUCTION_SMOKE_TEST_2026-10-03.json).
- Không có học sinh bắt đầu đúng 10/8 trong production; ca ngày này được kiểm tra bằng dữ liệu giả lập, chưa phải thao tác thực trên production.

## Số liệu quan sát, không phải hằng số

Tại lần kiểm tra ngày 03/10/2026: Tổng quan cần thu 93.750.000đ; 80/81 học sinh trong tập tính học phí cần thu; 88 học sinh đang học/105 hồ sơ. Bộ đếm khác nhau do phạm vi khác nhau, không được tự đồng nhất chúng.

Báo cáo có 7 học sinh thiếu thỏa thuận và 12 kỳ cần rà soát, tổng 6.000.000đ. Đây là danh sách cần xác minh; chưa tự điều chỉnh tiền hoặc lịch sử. Công nợ cộng số dư từng kỳ không nhất thiết bằng tổng phải thu trừ tổng thu khi có nộp dư hoặc phân bổ khác kỳ.

## Việc tiếp theo, theo thứ tự

1. Theo dõi production sau release: health, callable errors, audit `FAILED`, retry/idempotency và rental integrity.
2. Xác minh lớp 11B đang thiếu giáo viên; chỉ phân công khi có thông tin nghiệp vụ đúng.
3. Audit đọc 7 học sinh thiếu thỏa thuận và 12 kỳ cần rà soát; đề xuất riêng trước mọi sửa lịch sử.
4. Regression form thu: mức cá nhân khác lớp, kỳ trả đủ, trả một phần, nhiều phiếu, nhập lịch sử cho học sinh nghỉ.
5. Review từng domain với Source Map và Consistency Matrix; ưu tiên sai tiền, mất/trùng dữ liệu, phân quyền, race condition và regression. Giữ giao diện hiện có.

## Quy tắc phát hành tiếp

- Dùng `scripts/firebase-ready/deploy-safe.mjs`; build production sau build tổng và trước deploy.
- Mỗi sửa code cần lint/build và regression đúng phạm vi.
- Mọi sửa dữ liệu production cần dry-run, backup, apply có guard/idempotency và parity riêng. Chốt baseline này không cho phép thêm migration mới.
- Rollback Hosting chỉ xử lý frontend; không khôi phục Firestore hay Functions. Không restore dữ liệu từ baseline này vì đợt sửa không mutation dữ liệu.
