# Cập nhật và hủy suất thuê

- Thêm Sửa/Hủy suất tại bảng, mobile và chi tiết, chỉ khi được phép ghi. Dùng modal/component Toán NK có sẵn; không chồng form lên chi tiết.
- Sửa giữ version từ lúc mở form, chọn Áp dụng từ ngày; giữ nguyên kỳ đã đóng băng/phiếu thu. Giữ draft khi lỗi, chống lưu lặp bằng hook/workflow hiện có.
- Hủy suất là kết thúc sớm: chọn ngày thuê cuối cùng (bao gồm ngày này), lý do chọn sẵn; không xóa suất hay phiếu. Không phải thao tác hủy phiếu thu và không tự hoàn tiền.
- Server rentalEndSlot xử lý version/idempotency/audit: kết thúc suất, tính lại toàn bộ kỳ chưa đóng băng đã có và tổng tháng của tất cả suất trong cùng transaction. Kỳ sau ngày cuối đưa nghĩa vụ về 0, giữ tài liệu lịch sử; kỳ frozen giữ nguyên. Dữ liệu thu tiền mà chưa frozen phải dừng để đối chiếu.
- Giới hạn an toàn: tối đa 120 kỳ/suất, 100 kỳ/tháng; vượt phải xử lý riêng, không áp dụng dở dang. Mọi đọc transaction trước ghi.
- Read-back trạng thái ended/ngày kết thúc trước báo thành công; cùng requestId khi thử lại. Không tự tạo thêm kỳ sau khi kết thúc. Ẩn suất đã kết thúc với kỳ 0 tiền khỏi bảng tháng; khoản nợ thật/phiếu cũ vẫn hiển thị.
- Suất đã kết thúc không sửa/hủy lại từ UI. Chưa hỗ trợ xóa suất nhập nhầm trước ngày bắt đầu hoặc hoàn tiền; ngày kết thúc không trước startDate.
- Đối soát nhận diện kỳ 0 tiền do kết thúc, không báo UNEXPECTED_PERIOD; cache tháng thuê bị vô hiệu sau hủy.
- Chưa deploy trong yêu cầu này. Khi phát hành cần isolate main dirty và cập nhật rentalEndSlot, rentalReconcileMonth, rentalIntegritySweep trước Hosting; không deploy các Functions/tính năng khác. Wrapper hiện cần mở danh sách target đúng phạm vi cho các Functions này, không fallback CLI thủ công.

