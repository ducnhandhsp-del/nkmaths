# An toàn thao tác sau audit toàn app

## Phạm vi và thứ tự

1. APP-06: chụp version chứng từ lúc mở xác nhận hủy; truyền expectedVersion; thiếu version thì chặn. Giữ xác nhận/lý do khi lỗi; chỉ đóng sau thành công. Không xóa lạc quan chứng từ trước phản hồi.
2. APP-01/02: await lưu trước đóng form; truyền lỗi tới caller; giữ edit state và toàn bộ draft. Khóa lưu lặp trong lúc gửi. Validation thất bại không được trả thành công.
3. APP-05: giữ requestId qua retry cùng nội dung; tạo suất/tạo kỳ có khả năng phục hồi từng bước. Kiểm thử phản hồi mất sau commit và rebuild lỗi, không tự tạo suất mới.
4. APP-03/04: phân biệt đã xác minh, server đã nhận nhưng chưa tải lại được, và chưa rõ server đã ghi. Không báo thành công khi load trả null; không khuyên gửi lại như một yêu cầu mới. Mở rộng read-back từng domain theo contract hiện có, không refactor toàn bộ cache/reload.
5. APP-10: hoàn thiện/pilot học phí trong form sau cơ chế lưu ổn định; giữ mức riêng và lịch sử owner đã chốt. Không phát hành kèm khi chưa đủ gate.
6. KPI/cảnh báo/Zalo: chỉnh phạm vi và câu chữ theo finding, dùng nguồn chung; không redesign hoặc đổi công thức học phí. Không suy yêu cầu cụ thể từ dòng cuối bị cắt của owner.

## Kiểm thử và phát hành

Regression: version thay đổi sau mở xác nhận; lỗi quyền/offline giữ draft; bấm đúp chỉ gửi một yêu cầu; timeout sau commit dùng identity cũ; load sau mutation lỗi không toast thành công. Mỗi nhóm có báo cáo phạm vi đã sửa/chưa kiểm chứng. Lint/build phải đạt. Không repair dữ liệu, không deploy trong yêu cầu này; pilot staging trước phát hành tính năng pending.

## Chi tiết triển khai

- Version hủy bắt buộc cả frontend và Functions; dấu vân tay idempotency bao gồm version và lý do. Đọc lại version/trạng thái voided trước đóng xác nhận. Không hủy khi version mới hơn version owner đã xem.
- Học sinh: không reset draft vì generatedId/defaultBranch thay đổi trong silent reload. Không đưa bản ghi chưa xác minh vào danh sách. Tạo mới giữ requestId và nội dung gốc khi kết quả chưa rõ; đổi nội dung lúc đó bị chặn.
- Buổi học: giữ requestId/nội dung qua lỗi chưa rõ; chỉ cập nhật danh sách sau read-back. Đóng/Hủy bị khóa trong lúc lưu.
- Read-back riêng từng document/version: học sinh, giáo viên, lớp, buổi học, nghỉ phép, điểm số, cài đặt và hủy chứng từ. Version mới hơn là trạng thái cần đối chiếu, không diễn giải thành chắc chắn chưa lưu. Bulk transfer/rebuild nhiều document vẫn cần gate riêng.
- Thuê phòng: write và rebuild có hai identity cố định. Khi rebuild lỗi không gửi lại bước write; giữ job cho đến tải lại thành công. Chặn nội dung khác trong lúc job chưa rõ. Identity hiện chỉ tồn tại trong phiên app; không tự tuyên bố an toàn qua đóng tab/khởi động lại. Không biến hai transaction thành một transaction trong đợt này.
- Điểm số: server ACK nhưng load thất bại thì thông báo chưa tải lại được, khóa ghi đến lần load live thành công. Không khuyên gửi lại như chưa lưu.
- Cài đặt: khóa lưu lặp riêng; nội dung Zalo dùng bản đang áp dụng từ Firebase khi mở, mẫu local chỉ thay khi chủ động chọn. Dữ liệu server mới không ghi đè bản đang soạn. Giữ ngân sách UI hiện có.
- KPI: học sinh đã nghỉ không bị cảnh báo chỉ vì thiếu thỏa thuận/kỳ; các hàng công nợ thật cần đối chiếu của họ vẫn giữ.
- Học phí trong form: giữ implementation/policy hiện có, khóa đóng form khi đang lưu học phí, kiểm thử emulator lại; chưa phát hành khi chưa pilot UI.
