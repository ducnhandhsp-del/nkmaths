# Tự sinh kỳ học phí

- Scheduler kiểm tra 00:15 hằng ngày giờ Việt Nam để đáp ứng mọi ngày neo (không chỉ ngày 1). Kỳ vẫn theo tháng lịch neo ngày nhập học, không cố định 30 ngày.
- Chỉ học sinh active, có lớp active, ngày nhập học hợp lệ/đã đến; không sinh trước ngày học, sau ngày nghỉ/bế giảng hoặc kỳ tương lai. Ngày nghỉ giữa kỳ: bỏ qua để owner xử lý theo thực tế, không tự gán phí đủ kỳ.
- Có agreement hợp lệ: dùng đúng mức đã chốt, gồm mức riêng; mức tương lai có hiệu lực được chọn khi đến kỳ. Không suy phí từ ngày nộp hay tổng phiếu.
- Chưa có agreement và chưa có bất kỳ kỳ/cycle/phiếu: tự thiết lập Theo lớp khi mức lớp rõ ràng, chỉ tạo kỳ đang diễn ra. Không tự truy thu các kỳ lịch sử trống.
- Có lớp nhưng mức phí thiếu, có lịch sử chưa gắn agreement, nguồn mâu thuẫn/chồng kỳ/chuyển lớp chưa xử lý: chặn và ghi lý do vào báo cáo dry-run/log. Không tự dùng 600k hoặc sửa data để hết cảnh báo.
- ID period-ngày-bắt-đầu, transaction đọc lại routing/HS/lớp/agreement/periods; kỳ đã có (kể cả waived/cancelled/paid) giữ nguyên. Kỳ legacy ID khác nhưng trùng khoảng học thì không tạo. Audit deterministic cùng kỳ chống replay/concurrency.
- Kiểm tra khóa ghi và contract finance bên trong từng transaction. Không thay phiếu/tổng tiền thu hoặc snapshot báo cáo lịch sử. Lần chạy lại chỉ tạo kỳ hiện tại thiếu, không bù hàng loạt các kỳ lịch sử.
- Trước bật production: chạy dry-run toàn bộ active HS, báo danh sách blocked, backup và deploy riêng scheduler. Thay đổi này không gồm Hosting/UI.

