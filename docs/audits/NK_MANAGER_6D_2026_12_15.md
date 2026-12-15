# 6D · Tải điểm danh theo nhu cầu · 15/12/2026

Bản thử cục bộ dựa trên 6C `cf2fce45`. Ma trận NK Ecosystem A06 và A07 thuộc NK Manager. Firestore giữ dữ liệu chính thức. Không đổi hợp đồng ghi, quy tắc tài chính, trạng thái buổi hay dữ liệu sản xuất.

## Cách hoạt động

- `attendanceWindow.ts` giữ thông tin mọi buổi chưa hủy. Chỉ hoãn dòng điểm danh của các buổi có ngày ISO dạng YYYY-MM-DD trước tháng hiện tại theo đồng hồ của Tổng quan. Ngày tương lai hoặc định dạng khác vẫn đọc. Không bật cách đọc này trong tải thủ công, tải sau lưu hay chế độ cũ.
- `adminDataBridge.ts` giữ ánh xạ điểm danh của 6C, tách sự kiện đo `nk:attendance-read` cho lịch sử khỏi `nk:core-read`.
- `useAppData.ts` chỉ lưu bản đầy đủ vào cache. Nếu chỉ xem Tổng quan, lần mở tiếp theo có thể dùng bản đầy đủ cũ còn hạn hoặc phải chờ máy chủ. Tác vụ cũ không được ghi đè kết quả của lần tải mới.
- `App.tsx` và `LoadingScreen.tsx` yêu cầu tải đủ khi rời Tổng quan, mở biểu mẫu liên quan hoặc chuyển tháng. Khóa ghi đến khi đủ. Các yêu cầu đồng thời dùng chung lần tải. Khi lỗi, thử lại những buổi chưa thành công.

## Kết quả

Đọc trường cần thiết từ Firestore bằng Admin SDK, so sánh trong bộ nhớ 6C và 6D trên cùng tập dữ liệu. Số truy vấn dưới đây là số lần bộ đọc gọi theo buổi trong chạy thử, không phải chi phí truy vấn của chính tập lệnh kiểm thử.

| Phạm vi | Buổi đọc điểm danh | Dòng điểm danh |
| --- | ---: | ---: |
| 6C mở app | 568 | 4.489 |
| 6D mở Tổng quan | 11 | 91 |
| Đọc bổ sung khi cần | 557 | 4.398 |
| 6D sau khi tải đủ | 568 | 4.489 |

So sánh sâu dữ liệu nhật ký sau chuyển đổi cho 568 buổi thuộc 7 kỳ tháng, cùng kết quả chuyên cần và chuỗi vắng của 115 học sinh trong tháng 12 và toàn lịch sử. Không thấy sai khác. Đây là đối chiếu dữ liệu đầu vào cho báo cáo trên các trường đã đọc, chưa kiểm tra từng bản in hay CSV. Chưa thử thay đổi đồng thời từ thiết bị khác giữa hai giai đoạn đọc.

Nếu các nhóm khác giữ nguyên như lần đo Admin ngày 15/12, dự kiến số tài liệu chính lúc mở là 6.476 − 4.398 = 2.078. Chưa đo thời gian và Cloud Monitoring của 6D trên production. Độ trễ lần chuyển màn đầu tiên có thể tăng, kể cả khi vào màn chưa cần lịch sử. Chưa triển khai.

- `node_modules/.bin/tsx.cmd --test scripts/attendanceWindow.test.ts` đạt 3/3.
- Chrome Playwright với 3 buổi giả lập, một truy vấn lỗi. Không lưu cache thiếu. Thử lại đúng một buổi. Mở hồ sơ và báo cáo thành công, không đọc điểm danh trùng sau khi tải đủ.
- `npm.cmd run lint`, `npm.cmd run build`, `npm.cmd run build:admin` đạt. Vite còn cảnh báo kích thước gói.
- Trước khi phát hành cần sao lưu Hosting, thử bản dựng production và đo riêng thời gian mở Tổng quan, lần chuyển màn đầu tiên, hồ sơ và báo cáo. Mốc quay lại là bản 6C.
