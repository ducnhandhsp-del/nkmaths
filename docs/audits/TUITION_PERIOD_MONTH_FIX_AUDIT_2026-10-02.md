# Audit fix tháng học phí — 02/10/2026

## Phạm vi

Đã triển khai quy tắc: tháng học phí của kỳ là tháng/năm của ngày dịch vụ cuối cùng (`periodEndExclusive - 1 ngày`). Ví dụ `15/06–14/07` được xếp vào T7. Ngày thu vẫn độc lập và tiếp tục dùng cho báo cáo tiền thực thu.

Không thay đổi số tiền, ngày thu, mã phiếu, trạng thái, `tuitionPeriodId` hoặc số dư kỳ.

## Thay đổi đã triển khai

- Kỳ mới, kỳ tạo từ cutover và kỳ tạo từ migration ghi `tuitionMonth/tuitionYear`.
- Kỳ cũ chưa có metadata được suy ra từ `periodEndExclusive`, không cần đổi ID kỳ.
- Tab công nợ chọn kỳ theo tháng nghiệp vụ, không theo `periodStart`.
- Khi tải lại dữ liệu, phiếu thu giữ nguyên `tuitionPeriodId` và `documentSnapshot`; không rơi về cycle cũ.
- Số tiền, trạng thái và thao tác ở dòng công nợ cùng dùng tập kỳ của tháng đang chọn; nếu có nhiều kỳ thì không chọn ngầm kỳ mới nhất.
- Phiếu thu mới gắn kỳ nhận tháng/năm từ kỳ ở backend và lưu cả trong snapshot biên lai.
- Báo cáo công nợ hiển thị tháng học phí cùng khoảng ngày dịch vụ.
- Báo cáo tách rõ `Học phí phát sinh` theo tháng của kỳ và `Thực thu` theo ngày thu; không còn gọi toàn bộ tiền thu là doanh thu phát sinh.
- Thêm audit read-only production và test cho kỳ qua năm (`15/12–14/01`).

## Kết quả kiểm tra code

- `npm.cmd run test:domain`: đạt.
- `npm.cmd --prefix functions test`: đạt.
- `npm.cmd run lint`: đạt.
- `npm.cmd run build`: đạt.
- Admin staging build: đạt.
- Functions và Admin Hosting staging: deploy hoàn tất; verify-only xác nhận bundle/hash remote khớp artifact local sau lượt sửa reload, công nợ và báo cáo.

## Kết quả audit production read-only trước migration

Nguồn chi tiết: [TUITION_PERIOD_MONTH_AUDIT_PRODUCTION_2026-10-02.md](TUITION_PERIOD_MONTH_AUDIT_PRODUCTION_2026-10-02.md).

- 323/323 kỳ hiện chưa lưu `tuitionMonth/tuitionYear`; tất cả đều có thể suy ra từ khoảng ngày.
- 172 phiếu hợp lệ; 171 phiếu đã gắn kỳ; 1 phiếu HS045 chưa gắn kỳ và được giữ nguyên để truy nguyên.
- 159/171 phiếu đã gắn kỳ đang có `thangHP/namHP` khác tháng suy ra từ kỳ. Đây là danh sách ứng viên đồng bộ metadata, chưa được tự động sửa.
- Tổng phiếu hợp lệ: 105.350.000đ; không có thao tác ghi hoặc thay đổi tiền trong audit.

## Kết quả migration production

- Dry-run: 323 kỳ, 159 phiếu, plan hash `7ef197cef4ef1c35c0013aec68dd5d061cc2a43d8c9d0c736e32c5e573a922d9`.
- Backup: `gs://ltnk-prod-20260728-firestore-backup/ready-20261001T1012`.
- Apply: 482 cập nhật metadata; không đổi số tiền, ngày thu, mã phiếu, trạng thái hoặc `tuitionPeriodId`.
- Post-apply: 323/323 kỳ và 159/159 phiếu đạt metadata; tổng 172 phiếu vẫn là 105.350.000đ; 171 phiếu có kỳ, HS045 vẫn giữ nguyên chưa gắn kỳ.
- Parity migration nền: 93 thỏa thuận, 323 kỳ, 171 liên kết phiếu, 1 phiếu nhóm đã trả đủ/nghỉ được giữ nguyên.

## Rủi ro còn lại

- HS045 chưa có `tuitionPeriodId`; không được tự gán chỉ dựa trên tháng.
- Các báo cáo thực thu tiếp tục nhóm theo ngày thu; báo cáo học phí/công nợ nhóm theo kỳ và tháng học phí.

## Kết luận

Fix và migration metadata đã được deploy production sau backup, parity và post-verify. Production đang ở chế độ standalone, ghi Firebase đã mở lại. HS045 được giữ nguyên để truy nguyên.
