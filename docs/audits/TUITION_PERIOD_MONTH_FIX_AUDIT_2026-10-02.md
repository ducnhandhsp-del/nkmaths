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

## Kết quả audit production read-only

Nguồn chi tiết: [TUITION_PERIOD_MONTH_AUDIT_PRODUCTION_2026-10-02.md](TUITION_PERIOD_MONTH_AUDIT_PRODUCTION_2026-10-02.md).

- 323/323 kỳ hiện chưa lưu `tuitionMonth/tuitionYear`; tất cả đều có thể suy ra từ khoảng ngày.
- 172 phiếu hợp lệ; 171 phiếu đã gắn kỳ; 1 phiếu HS045 chưa gắn kỳ và được giữ nguyên để truy nguyên.
- 159/171 phiếu đã gắn kỳ đang có `thangHP/namHP` khác tháng suy ra từ kỳ. Đây là danh sách ứng viên đồng bộ metadata, chưa được tự động sửa.
- Tổng phiếu hợp lệ: 105.350.000đ; không có thao tác ghi hoặc thay đổi tiền trong audit.

## Rủi ro còn lại

- Chưa apply metadata cho 323 kỳ và 159 phiếu production. Đây là bước migration riêng, cần backup và parity sau apply.
- 159 phiếu có metadata tháng cũ vẫn cần dry-run đối soát trước khi đồng bộ; không tự sửa lịch sử trong lượt deploy này.
- Phiếu HS045 chưa có `tuitionPeriodId`; không được tự gán chỉ dựa trên tháng.
- Các báo cáo thực thu tiếp tục nhóm theo ngày thu; báo cáo học phí/công nợ nhóm theo kỳ và tháng học phí.

## Kết luận

Fix đã an toàn để dùng trên staging. Production chưa bị ghi dữ liệu. Bước tiếp theo là lập dry-run migration metadata cho 323 kỳ và 159 phiếu, loại trừ HS045, rồi backup/apply khi danh sách đã được đối soát.
