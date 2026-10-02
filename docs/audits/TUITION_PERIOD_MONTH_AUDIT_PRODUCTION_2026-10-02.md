# Audit tháng học phí production (2026-10-02)

- Project: `ltnk-prod-20260728`
- Chế độ: read-only; không ghi Firestore
- Audit lúc: 2026-10-02T05:49:11.082Z

## Kết quả

- Kỳ học phí: 323; thiếu metadata: 0; lệch metadata: 0
- Phiếu hợp lệ: 172; đã gắn kỳ: 171; chưa gắn kỳ: 1
- Phiếu đã gắn kỳ thiếu tháng: 0; lệch tháng: 0; kỳ không tồn tại: 0
- Tổng phiếu hợp lệ: 105.350.000đ

## Kỳ cần xử lý

_Không có trường hợp._

## Phiếu cần xử lý

_Không có trường hợp._

## Khuyến nghị

Chỉ migration metadata của kỳ/phiếu có tuitionPeriodId và expectedMonth xác định; giữ nguyên amount, paidDate, receipt id, status và tuitionPeriodId. Phiếu chưa gắn kỳ cần audit legacy riêng.

