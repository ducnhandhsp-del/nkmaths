# Không thu theo kỳ — 10/10/2026

## Mục tiêu

Học sinh học thử 1–2 buổi rồi nghỉ được chủ động xác nhận không thu kỳ đã phát sinh. Không dùng số buổi để tự miễn phí; “đã xem” không đồng nghĩa hết nợ.

## Phạm vi

Chi tiết công nợ hiện có: thêm Không thu cạnh Thu; các kỳ Cần kiểm tra cũng được xác nhận; kỳ Không thu có Khôi phục thu. Giữ layout, phiếu thu, học phí riêng, kỳ khác và thỏa thuận tương lai. Lần này xử lý từng kỳ; chọn hàng loạt để sau. Không tự điền ngày nghỉ, miễn các kỳ khác hoặc sửa lịch sử đã thu.

## Hành vi

1. Chọn Không thu → xác nhận đúng khoảng kỳ, chọn lý do Miễn / Khác / Học thử. Không yêu cầu nhập thêm, kể cả Khác. Giữ nguyên lý do đã lưu trong lịch sử.
2. Với kỳ chưa thu/chưa hoàn và không có phiếu confirmed: amountDue=0, balance=0, status=waived. Hiển thị Không thu, không Đã đóng. Không tạo phiếu thu/chi.
3. Kỳ không thu ra khỏi cần thu, quá hạn, danh sách chọn thu và cảnh báo cần kiểm tra; vẫn truy cập trong chi tiết học sinh/công nợ, có lý do.
4. Khôi phục thu lấy previousAmountDue của lần điều chỉnh cuối về 0, không lấy học phí lớp, không mặc định 600k. Lịch sử không đầy đủ thì chặn, không đoán số tiền. Tính lại trạng thái theo thời gian/ngày nghỉ; có thể trở lại Cần kiểm tra nếu nghỉ giữa kỳ.
5. Học sinh nghỉ hẳn vẫn cần xác định ngày nghỉ bằng nghiệp vụ hồ sơ hiện có; không thu một kỳ không tự ngừng nghĩa vụ các kỳ khác.

## Cơ chế và an toàn

- Quyền finance.adjust + finance write gate; server kiểm tra, không chỉ ẩn nút.
- Dùng action mới setTuitionPeriodCollection → existing versioned adjustment transaction. Server cũ không hỗ trợ phải từ chối; không gửi action adjustTuitionPeriod kèm flag mà server cũ có thể bỏ qua.
- Không thêm trường lưu trữ: dùng amountDue/status/adjustmentReason, adjustments và audit hiện có, người/thời điểm ghi trên ledger.
- UUID/idempotency có expectedVersion và reason trong fingerprint. Phải có phiên bản từ lúc mở xác nhận. Server xác minh phiếu liên quan, chặn đã thu/hoàn, kỳ hủy, version conflict.
- Xác nhận đang lưu khóa bấm lặp/đóng modal; khi lỗi giữ lý do và lựa chọn. Read-back từ server xác minh version, amountDue, đọc ledger điều chỉnh trước khi báo thành công. Mạng lỗi giữ identity để gửi lại cùng lệnh.
- Ledger đọc từ server theo trang tối đa 100 bản ghi, sắp xếp theo mã và dùng cursor; đọc hết lịch sử, không nới quyền Firestore. Lỗi lưu chỉ thông báo một lần từ lớp lưu chung, form giữ lựa chọn để thử lại.
- Báo cáo theo ngày hiệu lực: miễn ngày 10/10 không làm biến mất khoản phải thu trong báo cáo chốt trước ngày 10/10. Tổng tiền mặt đã thu không đổi.

## Kiểm thử và phát hành

Emulator: waive/restore mức 250k khác original 500k, thiếu version/quyền, xung đột, replay, có tiền thu, có phiếu thực dù tổng kỳ lệch, không tạo chứng từ. Domain test: hết cảnh báo sau miễn, báo cáo trước ngày hiệu lực giữ mức cũ. Lint/build và Functions build bắt buộc. UI đăng nhập thực cần pilot riêng.

Chưa deploy hoặc sửa production theo yêu cầu viết spec/code. Khi được duyệt: isolate khỏi code học phí pending, deploy financeWrite hỗ trợ action trước Hosting, pilot/read-back, verify artifact; không apply hàng loạt dữ liệu lịch sử.
