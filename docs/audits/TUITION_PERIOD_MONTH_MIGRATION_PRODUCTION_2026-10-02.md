# Migration metadata tháng học phí production — 2026-10-02

- Project: `ltnk-prod-20260728`
- Chế độ: dry-run read-only; chưa ghi Firestore
- Plan hash: `7ef197cef4ef1c35c0013aec68dd5d061cc2a43d8c9d0c736e32c5e573a922d9`

## Phạm vi

- Kỳ cần cập nhật metadata: **323**
- Phiếu cần cập nhật metadata: **159**
- Phiếu hợp lệ: 172; tổng: 105.350.000đ
- Phiếu không có kỳ (giữ nguyên, gồm HS045 nếu còn): 1

## Quy tắc

- Tháng nghiệp vụ = tháng của ngày dịch vụ cuối cùng (`periodEndExclusive - 1 ngày`).
- Chỉ cập nhật `tuitionMonth/tuitionYear` của kỳ và phiếu đã có kỳ xác định.
- Giữ nguyên số tiền, ngày thu, trạng thái, mã phiếu, `tuitionPeriodId` và lịch sử.
- Cập nhật cùng metadata trong `documentSnapshot` của phiếu để biên lai truy nguyên nhất quán.

## Điều kiện apply

- Production phải khóa ghi toàn cục.
- Count/tổng tiền live phải khớp baseline.
- Mỗi bản ghi chỉ được ở trạng thái before hoặc target; trạng thái khác sẽ dừng job.
- Có backup Firestore mới trong 24 giờ và có `gs://` URI.
