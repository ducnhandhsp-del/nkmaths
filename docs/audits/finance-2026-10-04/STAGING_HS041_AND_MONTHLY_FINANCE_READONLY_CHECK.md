# Kiểm tra staging: HS041 và báo cáo tài chính tháng 7/8

Ngày 04/10/2026. Kết quả: **staging an toàn để đọc nhưng không có dữ liệu tương đương production để pilot repair HS041**. Không thay đổi Firestore, routing, Functions hay Hosting.

## Bằng chứng read-only

Project `ltnk-staging-20260715`, transaction read-only lúc `2026-10-04T07:11:24.049Z`.

| Hạng mục | Kết quả |
|---|---|
| Routing | `globalWriteLocked=true`, mode `locked` |
| Học sinh HS041 | Có |
| Phiếu production cần repair `PT-260809-HS041-MS3M` | Không có |
| Kỳ production `period-2026-08-29` | Không có |
| Audit của phiếu production | 0 |
| Phiếu HS041 còn lại trên staging | `PT-260713-HS041-XA71`, confirmed, 600.000đ, ngày thu 13/07/2026, không có `tuitionPeriodId`, v1 |
| Live cash tháng 07 | 57 phiếu / 34.600.000đ |
| Snapshot finance tháng 07 | Khớp 57 phiếu / 34.600.000đ |
| Live cash tháng 08 | 0 phiếu ghi nhận; 1 phiếu hủy |
| Snapshot finance tháng 08 | Chưa có |

Artifact nội bộ: `output/audits/finance-2026-10-04/staging-hs041-finance-readonly-check.json`.

## Kết luận

Staging đang là snapshot lịch sử khác production: không có 93 agreement và 323 period của production đã được ghi nhận trong dry-run copy trước đó. Vì vậy không được mở khóa staging rồi tự tạo hoặc sửa phiếu/kỳ HS041 để gọi là tái hiện production: điều đó sẽ tạo dữ liệu giả, không kiểm tra được exact target/version hay read-back tương đương.

T7 staging nhất quán nội bộ tại 34,6 triệu, nhưng đây không phủ định chênh lệch production 41,2 triệu: staging thiếu 9 phiếu được nhập sau snapshot và không phải bản sao production hiện thời.

## Điều kiện trước khi pilot staging HS041

Chọn một trong hai hướng có phê duyệt riêng:

1. Apply bản sao production sang staging theo dry-run đã có, sau backup staging, diff từng trường và policy xung đột; không xóa tài liệu staging-only.
2. Tạo fixture cô lập, gắn nhãn pilot và cleanup bắt buộc, chỉ để kiểm chứng contract repair — không được dùng làm bằng chứng parity dữ liệu production.

Cho đến khi một hướng hoàn tất, repair/rebuild HS041 chỉ có thể preview tại production; không được ghi production dựa trên một pilot staging không cùng dữ liệu.
