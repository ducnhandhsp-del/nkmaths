# Triển khai đồng bộ Học phí — 03/10/2026

Spec: [UI và công nợ tháng](../../specs/FINANCE_UI_AND_MONTHLY_DEBT_CONSISTENCY_SPEC_2026_10_03.md).

## Kết quả và giới hạn

Đã triển khai selector kỳ tháng, cùng scope số kỳ/tiền/KPI, ngày chốt lịch sử, mức snapshot từng kỳ, toolbar ba tab, Lọc thêm, chi tiết kỳ và export. Bỏ fallback điểm danh trong bảng Công nợ. Chứng từ sửa sau ngày chốt mà chưa có dữ liệu revision để tái dựng được đưa vào review; không tuyên bố số hiện tại là lịch sử đã xác minh.

**Chưa chốt full audit hoặc production release.** Staging inventory có 86 document học sinh thô, 0 agreement, 0 kỳ tháng, 61 phiếu thu và 3 phiếu chi. Bridge hiển thị 85 học sinh; UI đã hiển thị 85 hồ sơ cần kiểm tra thay vì dựng công nợ theo buổi. Không apply correction/migration cho dữ liệu thật.

Inventory chỉ đọc: `output/audits/finance-2026-10-03/monthly-consistency-staging-inventory.json`. Manifest 18 mức riêng production được dùng để inventory; staging không có các agreement/period tương ứng. Không suy diễn mức cá nhân từ tiền một phiếu.

## File và lý do

- `src/financeDebtScope.ts`: scope theo periodStart, ngày chốt, map theo học sinh, trạng thái live riêng và guard lịch sử.
- `src/FinanceTab.tsx`: giữ ba tab/bảng, dùng scope monthly; nút thu không bị giới hạn tháng; bộ lọc phụ, chi tiết kỳ, CSV và cảnh báo thiếu kỳ tháng.
- `src/data/adapters/firebase/tuitionPeriodReadBack.ts`: đọc server kỳ trước khi mở thu; chặn kỳ đã đóng hoặc không hợp lệ.
- `src/data/adapters/firebase/adminDataBridge.ts`, `src/monthlyTuitionReporting.ts`: mức frozen monthly thắng metadata cycle cũ; giữ timestamp cho guard lịch sử.
- `src/App.tsx`: truyền agreement thật, bỏ remount và bỏ reset tháng khi đổi tab để giữ filter/mặc định tất cả kỳ.
- `src/OverviewTab.tsx`: dùng chung selector monthly với Công nợ; bỏ fallback attendance, hiển thị thiếu dữ liệu/review thay vì số nợ suy diễn.
- `src/useDomains.ts`: mặc định phạm vi tất cả kỳ.
- `src/types.ts`: timestamp kỳ; giữ metadata tương thích.
- `scripts/financeConsistencyInventory.ts`: inventory staging chỉ đọc, không command repair/routing.
- `tests/financeDebtScope.test.ts`, `tests/monthlyTuitionReporting.test.ts`, `package.json`: regression monthly, mức riêng, lịch sử và scope.
- `tests/fixtures/finance-consistency.*`: fixture UI local, không thuộc artifact Hosting; không ghi Firestore.

Các thay đổi service/ModalFinance/adminWriteBridge/measures và integration tests đã có trong dirty worktree trước đợt này được bảo toàn; không quy toàn bộ diff thành thay đổi của đợt này.

## Bằng chứng đã chạy

| Lớp | Kết quả |
|---|---|
| Domain tests | PASS: mức 500k, thu 500k/600k partial, receipt sau ngày chốt, kỳ tháng, future, missing period, edited-history và timezone Việt Nam |
| TypeScript | PASS sau tăng Node heap lên 8 GiB; lần đầu heap 2 GiB không đủ |
| Build thường | PASS; còn warning chunk lớn và static/dynamic import |
| Functions compile | PASS; không deploy Functions trong đợt này |
| Monthly service pilot staging | 6/6 PASS, verified=true; đây là compiled service gọi Firestore, không phải browser/deployed callable |
| Pilot cleanup | Fingerprint trước/sau giống nhau; cleanupVerified=true; stagingLockVerified=true |
| Browser local desktop | Bộ lọc tháng 9, search HS0, số kỳ/500k/KPI cùng scope; mở chi tiết kỳ thành công |
| Browser local mobile | 390x844 và 360x800: đủ search/Lọc thêm, labels Tháng thu/Tháng chi; pageWidth không vượt viewport |
| Export tổng hợp | File tải thực tế `cong-no-2026-10-03.csv`: HS0, 1 kỳ, balance 500000, khớp bảng |
| Export chi tiết | Blob CSV từ nút browser được đối chiếu bằng fixture capture: HS0/P-10, 01/10–31/10, due 500000, paid 0, balance 500000. Chưa chứng minh file chi tiết tải xuống thực tế vì browser không lưu lần tải tiếp theo |

Pilot artifact: `output/audits/finance-2026-10-03/staging-direct-edit-FINEDIT_F81641EB.json`; receipt version 2, amount/periodPaid 550000, balance 50000; expense version 2, amount 120000. Fixture bị dọn sau pilot, không phải dữ liệu vận hành mới.

## Hiệu năng

Edge local Vite dev, viewport 1366x768, 30 thay đổi search mỗi dataset. Đo input event → React layout commit, **không gồm paint/network**:

| Fixture | p50 | p95 | max |
|---|---|---|---|
| 85 HS / 170 kỳ | 33,9ms | 52,2ms | 61,4ms |
| 850 HS / 1700 kỳ | 99ms | 145,2ms | 1476,1ms |

p95 dưới 200ms, nhưng spike 1476ms chưa được phân tích long-task attribution. Chưa đo cold production/network hoặc đầy đủ hiệu năng, nên PERF-01 vẫn PARTIAL, không PASS toàn bộ. Không dùng latency của tool làm số đo browser.

## Release và phần còn cần xác minh

Hosting staging đã phát hành bản cuối ngày 04/10/2026 (giờ Việt Nam). Lần đầu kiểm tra ngay sau deploy nhận bundle cũ; `--verify-only` sau đó PASS. Bản bổ sung cảnh báo review trong Việc cần xử lý đã deploy và xác minh PASS lúc `2026-10-03T23:27:57.795Z`: bundle `/assets/app-B0Do7MDz.js`, SHA-256 `60a1e5f8fcefbfac6f8a2b3bbea22d94b172c4fd49c877860bfa94680f5afa90`, Cache-Control `no-store`, project staging đúng. Candidate QA verified=true, HTTP 200 và routing locked. Browser xác nhận Tổng quan hiển thị thiếu dữ liệu/review85; Công nợ mặc định Tất cả kỳ, review85, không còn số nợ fallback. Production không triển khai trong đợt này.

Chưa có full browser save pilot trên deployed callable với fixture monthly giữ trong thời gian QA, chưa có đủ timeout trước/sau commit, cache-only/error UI, viewport 1440x900 và cold/performance attribution. Các kết quả service không thay thế các ca browser đó.

Dữ liệu staging monthly cần được chuẩn bị bằng kế hoạch riêng có dry-run/backup/guard trước khi nghiệm thu dữ liệu thật. Sau đó mới đối chiếu 18 mức riêng và các hồ sơ review, không sửa hàng loạt theo giả định.

Source chưa commit: HEAD `b297220d29a85375e3be5fdc7f23386e95bde8ca`; hash nội dung chính: FinanceTab `2ac6db7b8aa2651e02ac14c52d301f4a6530af69f5fe3d956ceb3868b0633d51`, financeDebtScope `34b6ca7e98db59977ae702efd9eb7ad75ecc8d5f44bfa6a93b1b66b7aaf3fda3`, monthlyTuitionReporting `4adf351006c5ba8f11be31b7771d94bd09cdfc37c7df03d69d2bb061d07def10`. Hash FinanceTab cần lấy lại ở release cuối vì có bổ sung cảnh báo thiếu dữ liệu sau lần hash này.
