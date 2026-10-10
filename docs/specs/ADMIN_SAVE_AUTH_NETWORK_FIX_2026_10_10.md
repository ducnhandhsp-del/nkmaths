# Lưu chậm do xác thực mạng

- Không đọc role/claims bằng getIdTokenResult trước mỗi callable. Server tiếp tục kiểm tra quyền; Google Auth và App Check giữ nguyên.
- Chuẩn bị token Auth/App Check từ cache; không ép refresh Auth trừ khi server trả unauthenticated. SDK callable tự gắn token.
- Giới hạn chuẩn bị 10 giây; nếu chậm/lỗi, không gọi ghi, giữ form và báo lỗi kết nối đăng nhập rõ ràng. Promise hoàn thành muộn không được tiếp tục gửi lệnh.
- Timeout HTTP callable 20 giây, không tự retry lỗi mạng/deadline/permission. Chỉ unauthenticated được refresh và thử một lần với cùng payload/requestId.
- Giữ requestId và read-back hiện có; timeout sau khi gửi không đồng nghĩa chưa ghi. Không bỏ xác minh sau lưu, không đổi UI/schema/dữ liệu.
- Test: cache/thành công, refresh một lần, lỗi quyền, lỗi mạng, chuẩn bị treo/hoàn thành muộn, refresh treo. Browser mạng thực chưa xác minh; không tuyên bố sửa được mạng/extension của thiết bị.
- Phát hành chỉ Hosting production trên nền ab69402, không Functions/Rules hoặc pending cài học phí.
