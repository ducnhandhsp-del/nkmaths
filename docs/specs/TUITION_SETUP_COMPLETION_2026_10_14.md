# Hoàn thiện thiết lập học phí

- Tạo lớp: ngày bắt đầu, học phí mỗi kỳ; lưu thông tin lớp không tạo nợ nếu chưa có học sinh.
- Tạo học sinh: Theo lớp / Mức riêng, số tiền riêng nếu chọn. Cùng transaction hồ sơ/enrollment tạo agreement và kỳ từ ngày nhập học đến hiện tại (tối đa 12 kỳ); không tự suy số tiền từ lịch sử thu. Ngày tương lai chỉ tạo kỳ đầu upcoming.
- Hồ sơ cũ: xem trước/lưu phí. Không có agreement/kỳ/cycle/phiếu nào mới được khởi tạo từ ngày bắt đầu; có lịch sử thì chặn khởi tạo và giữ nguồn mức phí chưa rõ. Không tự khởi tạo chỉ vì mở màn hình.
- Đổi phí có lịch sử: giữ kỳ hiện tại/phiếu cũ; agreement mới từ ranh giới kỳ kế tiếp. Theo lớp nhận phí lớp; mức riêng giữ nguyên. Preview thể hiện applied/preserved/blocked trước lưu, conflict/version/token/idempotency/audit/read-back.
- Chi tiết lớp/học sinh đọc cùng nguồn mức phí; sửa qua form hiện có, không thêm dữ liệu thứ hai.
- Chỉ hoàn thiện thiết lập/khởi tạo; chưa thêm scheduler tự sinh các kỳ tương lai mỗi tháng. Luồng ensureTuitionPeriod hiện có giữ nguyên.
- 11B: owner xác nhận HS102/HS103/HS104 mỗi kỳ 600k từ ngày nhập học 01/10, khoảng đầu 01/10–31/10. Apply riêng phải fresh backup/khóa ghi/transaction/đọc lại; không sửa tiền phiếu lịch sử.
