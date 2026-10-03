# Release hai lỗi mapping — 03/10/2026

## Kết quả

Production Hosting đã deploy từ `dae3c2bbf52d239f606388bd99030e5ce8329848` (`dae3c2b`). Functions không thay đổi, giữ runtime `327ff5404927dc4dda8d15413c4a8fe72e2d7eef`. Không deploy Rules/indexes, không migration, không mở khóa staging, không sửa kỳ lệch hoặc ghi phiếu thật.

Hai bản sửa: giữ người thu qua bridge/transform/form và option người thu lịch sử; ô kỳ phí desktop/mobile dùng tháng học phí, cash filter vẫn theo ngày thu. Chi tiết files/reasons/tests trong [báo cáo bản sửa](MAPPING_FIX_AND_VOUCHER_REVIEW.md).

## Bằng chứng release

- Lint, test:domain và build PASS; build:admin:production PASS. Domain rules, monthly reporting và finance UI mapping tests đều đạt. Build vẫn cảnh báo chunk >500KB và static/dynamic Firestore import; không claim performance PASS.
- Safe wrapper production hosting:production-admin: preflight exit 0, deploy exit 0; clean commit `dae3c2b`, project `ltnk-prod-20260728`, manual fallback=false.
- URL https://ltnk-prod-20260728.web.app/app.
- Remote verified `2026-10-03T13:55:36.241Z` (20:55:36 giờ Việt Nam): `/assets/app-CdNsl2UG.js`; SHA256 `61a8c553737cd708062d04031f0a2c84f8695eacba9b1e72d6af8f909300f2eb`; cache-control=no-store.
- Config bundle `/assets/rental-C3FfyZjj.js`, SHA256 `30508ed52c45bf26987d9f822c9d4d1e6f16d762c306eb0020b9e5f04ec34143`, đúng Firebase project.
- Không thực hiện authenticated UI save/read-back cho bản mới trong lượt này. Mapping regression/unit và remote artifact identity không thay thế bằng chứng đó; không tuyên bố toàn audit PASS.

## Chưa thay đổi

Kỳ lệch 600.000đ giữ nguyên, chờ chứng từ gốc/owner quyết định. Bảng công nợ tổng hợp, nhãn Sửa/Lưu thống nhất, bỏ nháp khỏi thao tác thường, nhóm nháp cũ và chuyển khoản thu là [spec triển khai tiếp](../../specs/FINANCE_DEBT_AND_SIMPLE_SAVE_SPEC_2026_10_03.md), **không nằm trong tính năng runtime lần deploy này**. Giữ bảo vệ backend/audit/revisions và không tự xác nhận phiếu cũ.

Tài liệu release được cập nhật sau deployment, không nằm trong runtime artifact đã phát hành.
