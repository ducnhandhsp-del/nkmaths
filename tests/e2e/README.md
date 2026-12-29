# E2E cục bộ

Chạy `npm run test:e2e:emulator` từ gốc repo sau khi cài phụ thuộc ở gốc và `functions/`. Cần Java 21 và Chrome hoặc Chromium của Playwright. Nếu chưa có trình duyệt, chạy `npx playwright@1.66.1 install chromium`. Lần đầu npm và Firebase CLI có thể cần mạng để tải công cụ và Firestore Emulator. Không cần đăng nhập Firebase hay Google.

Lệnh build Functions, dùng Node 22 và Playwright qua npm exec, khởi động Auth (9099), Firestore (8080), Functions (5001) và Vite preview (4189) trên loopback. Để các cổng này trống. Firebase CLI tự dừng Emulator sau khi chạy xong. Vite build riêng vào `output/playwright/preview`. Khi lỗi, xem `output/playwright/failure.png` và `failure.txt`.

Mỗi kích thước màn hình có browser context riêng. Seed xóa dữ liệu Auth và Firestore của **demo-nk-e2e trên Emulator** rồi tạo lại owner, ba học sinh và kỳ học phí tháng hiện tại theo giờ Việt Nam. Không chạy seed trực tiếp. Trang fixture chỉ có trong bản build test. Fixture đăng nhập email/mật khẩu trên Auth Emulator, sau đó trang Admin thật khôi phục phiên và gọi Functions bằng token của owner.

Portal dùng bộ xử lý cục bộ của Playwright cho `lookupStudentPortal`, đối chiếu mã và số điện thoại với Firestore Emulator. Mục này kiểm tra giao diện và hợp đồng yêu cầu/phản hồi của Portal. Dịch vụ tra cứu bên ngoài, OAuth Google thật, tải font và nội dung VietQR không thuộc phạm vi kiểm thử.

Luồng bình thường phải không có lỗi console hay ngoại lệ chưa xử lý. Phần kiểm tra phục hồi chủ động gây lỗi render và ngắt một lượt tải chunk trong bản build Vite. Test kiểm tra tài liệu vẫn giữ nguyên sau khi thử lại và chỉ thay đổi khi người dùng bấm tải lại trang.
