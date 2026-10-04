# Audit cuối Học phí/Công nợ staging — 04/10/2026

## Kết luận

**Đạt có điều kiện.** Bundle staging, read-only UI, dữ liệu kỳ tháng, HS041, mức học phí cá nhân 500.000đ và loại trừ phiếu nháp đều đạt. Chưa thể tuyên bố full pilot ghi đạt vì staging đang khóa ghi theo runbook.

Production không bị ghi hoặc thay đổi trong audit này.

## Phạm vi và phiên bản

- Môi trường: `ltnk-staging-20260715`.
- URL: `https://ltnk-staging-20260715.web.app/app`.
- Bundle: `app-DHQuKJ2F.js`.
- Bundle SHA-256: `0469be41142df32fcca46e879f7bdb8495405699af9b7fb4b731d7cd7198103f`.
- Routing tại thời điểm audit: `globalWriteLocked=true`, `readyRouting.mode=locked`.
- Audit dữ liệu: read-only; không mở khóa, không tạo, sửa, hủy hoặc rebuild.

## Kết quả kiểm tra

| Hạng mục | Kết quả | Bằng chứng |
|---|---|---|
| Hosting `/` và `/app` trả HTTP 200 | PASS | `final-candidate-qa-staging.json` |
| Hosting đúng Firebase staging, không Vercel, production cutover tắt | PASS | Candidate QA `verified=true` |
| Công nợ hiển thị theo kỳ tháng, không còn chi tiết chu kỳ/buổi với học sinh monthly | PASS | Ảnh UI staging sau deploy; modal hiển thị “Kỳ học phí hiện tại” |
| HS041: phiếu confirmed, kỳ đã thu đủ, số dư 0 | PASS | `final-finance-data-audit-staging.json` |
| Học sinh mức 500.000đ không phát sinh nợ giả 100.000đ | PASS | 10 kỳ mẫu, `falseHundredThousandDebt=[]` |
| Phiếu nháp không tính vào tiền đã thu | PASS | 1 phiếu nháp được loại khỏi tập confirmed |
| Staging có 107 học sinh, 195 phiếu, 323 kỳ | PASS | Audit read-only Firestore |
| Tạo phiếu thu / Thu học phí | BLOCKED có chủ đích | Routing locked nên `financeCanCreate=false` |

## Đối chiếu nghiệp vụ chính

### HS041

- Phiếu: `PT-260809-HS041-MS3M`.
- Trạng thái: `confirmed`.
- Số tiền: `600.000đ`.
- Kỳ: `period-2026-08-29`.
- Kỳ phải thu: `600.000đ`.
- Đã thu: `600.000đ`.
- Còn thiếu: `0đ`.

### Mức học phí cá nhân 500.000đ

Audit đã tìm thấy các kỳ có mức phải thu 500.000đ và đã thu đủ, gồm HS004, HS007, HS012 và HS046. Không có kỳ nào trong tập này bị tính còn thiếu 100.000đ.

## Giới hạn còn lại

Ảnh UI hiện tại cho thấy thao tác tạo phiếu/thu không xuất hiện ở cột Thao tác và trong modal chỉ còn Biên lai. Đây là kết quả đúng của trạng thái staging khóa ghi, không phải lỗi tính Công nợ.

Để đóng audit full pilot, cần một lượt mở staging theo runbook với thời hạn rõ ràng, sau đó kiểm tra tối thiểu:

1. Tạo phiếu thu từ nút chung.
2. Bấm Thu học phí trên một kỳ còn thiếu.
3. Read-back payment/tuition period Firestore.
4. Reload UI và kiểm tra số kỳ, số tiền, trạng thái.
5. Replay cùng `requestId` và kiểm tra không tạo trùng.
6. Khóa staging lại và ghi nhận audit log.

## Artifact

- [Candidate QA staging](C:/Users/Admin/QUAN_LY_TOAN_NK_FIREBASE/output/audits/finance-2026-10-04/final-candidate-qa-staging.json)
- [Finance data audit staging](C:/Users/Admin/QUAN_LY_TOAN_NK_FIREBASE/output/audits/finance-2026-10-04/final-finance-data-audit-staging.json)
- [HS041 read-only check](C:/Users/Admin/QUAN_LY_TOAN_NK_FIREBASE/output/audits/finance-2026-10-04/staging-hs041-finance-readonly-check.json)
