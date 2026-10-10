# Xác nhận hồ sơ công nợ đã kiểm tra

## Phạm vi

Trong chi tiết công nợ hiện có, thêm Đã kiểm tra → xác nhận Không còn khoản cần thu, không nhập ghi chú. Áp dụng hồ sơ không có khoản nợ xác định, kể cả không có kỳ. Không thay cho Không thu một kỳ; không sửa tiền, phiếu, kỳ hoặc báo cáo lịch sử. Chưa deploy.

## Trạng thái và giao diện

- Xác nhận lưu tại tuitionAccounts/{studentId}.review: version, status, snapshotKey, checkedBy, checkedAt. snapshotKey ghi nhận học sinh, các kỳ/thỏa thuận/phiếu hiện có (không dựa ngày nộp để gắn lại kỳ).
- Hồ sơ chưa có review dùng phiên bản ảo 1, lần ghi đầu version 2 để tương thích expectedVersion dương của write contract hiện có. checkedByName là tên/email để hiển thị, không đưa UID thô ra UI. Student.tuitionReview là dữ liệu đọc suy ra, không ghi field này vào documents students.
- Chỉ ẩn cảnh báo hồ sơ hiện hành khi snapshot còn khớp và không phát sinh khoản cần thu. Thay đổi dữ liệu liên quan hoặc kỳ tương lai đến hạn làm xác nhận hết hiệu lực. Không ẩn cảnh báo trong báo cáo lịch sử hoặc xác nhận lệch dữ liệu thật.
- Bộ lọc Đã kiểm tra giữ khả năng truy cập và Mở lại kiểm tra. Hồ sơ đã nghỉ không còn nợ, sau xác nhận không xuất hiện trong danh sách cần xử lý.
- Không nhập lý do; trước lưu hiện xác nhận rõ Không còn khoản cần thu. Hiện người/thời điểm, lưu lỗi giữ form, một thông báo lỗi, khóa bấm lặp.

## An toàn

- Callable financeWrite/setTuitionAccountReview, finance.adjust và finance write gate. Ghi bằng transaction, expected review version và snapshotKey bắt buộc; UUID/idempotency, audit trước/sau. Server đọc lại toàn bộ dữ liệu liên quan và chặn nếu có nợ xác định. Không chỉ tin số kỳ trên giao diện.
- Xác minh account từ server sau ghi; chỉ báo thành công sau read-back. Không nới Rules: account hiện có đã cho admin đọc, chỉ server ghi.
- Import không tự tạo/xác nhận review; importer finance chặn REVIEW_CONFLICT nếu target account đã có review, không ghi đè. Phải lập lại dry-run/policy trước khi import hồ sơ đã xác nhận.

## Kiểm thử

Không kỳ/không nợ, có nợ bị chặn, kỳ tương lai tới hạn, version conflict, snapshot đổi, replay, mở lại; xác nhận không thay tiền/phiếu. Lint/build, Functions build, unit và emulator. Phát hành cần Functions trước Hosting; UI đăng nhập thật phải pilot riêng.
