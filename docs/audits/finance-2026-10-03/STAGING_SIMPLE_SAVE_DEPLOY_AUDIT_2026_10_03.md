# Staging Deploy & Finance Simple-Save Audit — 03/10/2026

## Kết luận

Đính chính sau audit đồng bộ: PASS dưới đây chỉ thuộc pilot service và deployment của đợt cũ. Nhánh legacy lúc đó vẫn tính kỳ từ buổi; khoản 600.000đ còn lại của HS046 chưa đủ căn cứ về mức riêng/tháng áp dụng để khẳng định nợ đúng. Xem [bản triển khai và giới hạn mới](MONTHLY_CONSISTENCY_IMPLEMENTATION_REPORT.md). Full audit màn Học phí chưa hoàn tất.

**PASS có kiểm soát trên staging.** Hosting và Functions đã deploy vào đúng project staging. Pilot finance cô lập đạt `verified=true`, read-back, replay, audit/version, bảo toàn trường ẩn, xử lý conflict và cleanup đều đạt. Routing đã được khóa lại sau pilot; không có mutation production.

Phạm vi pilot là domain service đã compile chạy trực tiếp với Firestore staging, kèm kiểm tra trực quan authenticated trên Edge cho bố cục Học phí sau vòng rollback UI theo phản hồi owner.

## Deployment evidence

| Hạng mục | Kết quả |
|---|---|
| Project | `ltnk-staging-20260715` |
| Source commit lúc deploy | `b297220d29a85375e3be5fdc7f23386e95bde8ca` |
| Worktree | Có thay đổi chưa commit; staging deploy được phép, production không được phép theo safe wrapper |
| Functions | Deploy thành công; artifact SHA `f1592f6e9bc9994cd4c340a53b35c883b57d9e569e0bdf7eae8308b54e0a35c3` |
| Hosting | `https://ltnk-staging-20260715.web.app/app` |
| Hosting bundle mới nhất | `/assets/app-DamunY-8.js`, SHA `a34040fa6a7fd8e290f3274defbe2edfe333ef387f5acbd677252e9d8ff7e2c8` |
| Live verification | SHA khớp, `Cache-Control: no-store`, HTTP 200; xác minh lúc `2026-10-03T15:13:53.879Z` |
| UI visual verification | Edge authenticated staging giữ nguyên UI ban đầu: tab Công nợ/Phiếu thu/Phiếu chi, toolbar tháng/lớp/học sinh, KPI compact và bảng gốc; chỉ thu gọn filter và điều chỉnh cột/nghiệp vụ theo yêu cầu |

## Audit cases

- Tạo phiếu thu/chi và read-back Firestore.
- Sửa cùng ID, cập nhật kỳ công nợ và tháng tiền thực thu.
- Bảo toàn trường ẩn, `createdAt`, `createdBy`, liên kết kỳ/cycle.
- Replay idempotency: không tạo revision/audit trùng.
- Version conflict, thiếu version, immutable linkage và permission denial.
- Sửa metadata với quyền được ủy quyền; chặn sửa tiền khi có adjustment phụ thuộc.
- Cleanup fixture và so khớp fingerprint trước/sau.
- Khóa lại routing sau pilot, không còn domain ghi mở.

Tất cả 6 case pilot: **PASS**. Receipt read-back: version `2`, amount `550000`, period paid `550000`, balance `50000`. Expense read-back: version `2`, amount `120000`.

## Readiness checks

- Candidate QA: `verified=true`; HTTP `/` và `/app` đều 200.
- Routing: `globalWriteLocked=true`, 7/7 domain ghi khóa.
- `productionCutover=false`.
- Parity `12/12`, backup evidence, rehearsal, environment guard và Vercel untouched: PASS.
- `firebase-ready/verify-ready`: `readyForCutoverCommand=true`, `writesRemainLocked=true`.
- Rollback UI theo yêu cầu owner đã được deploy lại lên Hosting staging; `FinanceDebtOverview*` và test riêng cho màn overview đã được loại bỏ.
- Filter của Phiếu thu/Phiếu chi được thu gọn bằng nhãn ngắn và kích thước cố định, không làm tràn toolbar; tooltip/aria-label vẫn giữ ngữ nghĩa “Tháng thu tiền” và “Tháng chi tiền”.
- Cột công nợ đổi thành **Số kỳ** và chỉ hiển thị số lượng kỳ; không còn hiển thị `CKx`, số buổi hoặc tiền theo buổi. Kỳ công nợ được tính theo kỳ/tháng học phí, không theo buổi học.
- Quy tắc học sinh cũ: một khoản thu dương trong kỳ nhập học được coi là hoàn tất kỳ đó theo số tiền thực thu, không tự tạo khoản thiếu phần chênh so với mức học phí chuẩn và không chuyển chênh lệch sang kỳ sau.

## Bằng chứng nghiệp vụ học sinh cũ và read-back

- Học sinh `HS046` (Huỳnh Thị Quỳnh Như) có phiếu `PT-260725-HS046-B97O`, ngày thu `24/07/2026`, kỳ học phí `T6/2026`, số tiền `500000`, trạng thái confirmed.
- Read-back Firestore của `cycle-001`: `amountDue=500000`, `status=paid`, `adjustmentType=legacy_manual`, `adjustmentAmount=-100000`, `baseAmount=600000`.
- Sau khi áp dụng mapping/contract legacy, UI không còn báo thiếu `100000` cho kỳ đã thu 500000. `cycle-002` còn `600000` là một kỳ riêng đang đến hạn/chưa thu, không phải phần thiếu của phiếu 500000.
- Kiểm tra trên Edge authenticated staging xác nhận cột hiển thị `Số kỳ`, không còn chuỗi theo buổi; Phiếu thu vẫn hiển thị `T6/2026` và `500.000đ`.

## Artifact paths

- `output/ready/candidate-qa-staging.json`
- `output/ready/firebase-ready-finance-audit.json`
- `output/audits/finance-2026-10-03/staging-direct-edit-FINEDIT_88B6C857.json`

## Còn cần xác minh

Desktop authenticated UI đã được kiểm tra trực quan trên Edge staging. Audit này vẫn chưa tuyên bố PASS đầy đủ cho mobile, export thực tế và performance measurement; các mục đó cần một vòng QA riêng nếu muốn chốt toàn bộ audit màn Học phí.
