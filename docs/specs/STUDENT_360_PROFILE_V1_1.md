# 02 · Hồ sơ học sinh 360° — chỉ số, lịch sử và dòng thời gian

NK Manager · V1.1 · 16/12/2026 · Ưu tiên rất cao · Dự thảo nghiệp vụ, chưa triển khai.

**02 Hồ sơ** · [03 Cần quan tâm](STUDENT_360_ATTENTION_V1_1.md) · [04 Phiếu tháng](STUDENT_360_MONTHLY_REPORT_V1_1.md)

Đối chiếu [Hồ sơ 360° V1](https://docs.google.com/document/d/13dZ-gM5w17NQZucYmuxbw931YAgl1OSi/edit), [kiến trúc NK](https://docs.google.com/document/d/1rZVGHCBSVfEU0QKHHPTUQPUxpxy5JfiH/edit) và [ma trận chức năng](https://docs.google.com/document/d/1UOh-FNJclDXE08kHJO3tB2_Qn_HT2oBL/edit). Firestore của Manager giữ bản chính nghiệp vụ quản lý. Drive chỉ phục vụ đối chiếu khi phát triển.

## 1. Kết quả cần đạt

Khi mở một học sinh trên điện thoại, giáo viên biết ngay em đang học thế nào, việc nào cần xử lý và bằng chứng nằm ở đâu. Có thể xem từ ngày nhập học đến hiện tại, kể cả khi em đã chuyển lớp hoặc nghỉ học.

Phạm vi gồm hai tab Tổng quan và Học tập trong hồ sơ hiện hữu. Giữ nguyên tab Học phí, cách mở từ danh sách, chỉnh sửa, chuyển lớp, tính kỳ và phiếu thu. Không tạo danh sách học sinh thứ hai. Chức năng nhập nhanh trong buổi học là đầu vào riêng.

## 2. Trải nghiệm và điều hướng

| Vị trí | Nội dung theo thứ tự | Tương tác |
|---|---|---|
| Đầu hồ sơ | Tên, mã HS, lớp hiện tại hoặc lớp cuối, trạng thái | Giữ menu hiện có. Thu gọn hành chính và liên hệ |
| Tổng quan | Tháng hiện tại, chuyên cần, BTVN, điểm gần nhất kèm ngày và nguồn, mục tiêu | Đổi tháng. Chạm chỉ số mở đúng chi tiết Học tập cùng kỳ |
| Cần lưu ý | Lý do còn hiệu lực từ spec 03 và khu vực ghi nhận tích cực riêng | Mở bằng chứng hoặc lần xử lý gần nhất |
| Dòng thời gian | 5 sự kiện mới nhất toàn hành trình, ghi rõ phạm vi này khác kỳ chỉ số | Xem thêm từng 20 sự kiện, lọc theo nhóm, năm học, lớp cũ và khoảng ngày |
| Học tập | Đầu vào, mục tiêu, chuyên cần, bài tập, công thức, điểm theo nguồn, thành tích, báo cáo | Chọn năm học, tháng hoặc toàn hành trình. Giữ Xem kết quả khảo sát. Mở phiếu tháng theo spec 04 |

- Khi mở độc lập, Học tập mặc định năm học hiện tại theo cấu hình. Nếu thiếu cấu hình, hiện toàn hành trình cùng nhãn rõ ràng. Khi đi từ chỉ số, ưu tiên kỳ đã chọn.
- Trên màn hình 360 px, hai chỉ số đầu nằm cạnh nhau khi đủ chỗ, tên dài xuống dòng, không cuộn ngang. Màu luôn đi kèm chữ. Desktop dùng bảng cho chi tiết nhiều dòng.
- Quay lại từ nguồn giữ tab, bộ lọc và vị trí cuộn. Khi nguồn không còn quyền xem, ẩn nội dung và khóa thao tác. Khi tải lỗi, hiện Thử lại, không thay bằng số 0.

## 3. Quy ước tính dùng chung cho cả ba spec

Tính theo mã HS ổn định, mã lớp tại ngày phát sinh và mã bản ghi gốc. Xác định đăng ký có hiệu lực tại từng ngày bằng lịch sử đăng ký của Manager. Dùng helper ngày hiện có, múi giờ Asia/Ho_Chi_Minh, từ đầu ngày đầu kỳ đến trước đầu ngày kế tiếp sau cuối kỳ. Không ghép theo tên, không gán lịch sử cũ cho lớp mới.

| Chỉ số | Cách tính và nguồn |
|---|---|
| Chuyên cần | Số buổi Có mặt / số buổi thực học đã chốt có trạng thái hợp lệ của em. Mẫu số gồm Có mặt, Vắng, Có phép. Hiện riêng từng loại. Loại buổi lớp nghỉ, lịch dự kiến và bản ghi trùng. Thiếu điểm danh hiện số buổi cần xác minh |
| Đi trễ | Đếm buổi Có mặt có dấu đi trễ rõ ràng. Vẫn tính có mặt. Không suy từ giờ ghi nhật ký |
| BTVN | Số lần Đầy đủ / tổng Đầy đủ + Chưa đủ + Không làm. Loại nghỉ, không giao, chưa kiểm tra và dữ liệu chưa xác minh. Mở chi tiết thấy từng trạng thái và số bài nếu có |
| Công thức | Số lần Thuộc / tổng Thuộc + Chưa vững + Chưa thuộc. Đếm theo lần kiểm tra có chủ đề, bỏ qua lần chưa kiểm tra |
| Đề luyện | Số đề đã hoàn thành / số đề được giao có hạn trong kỳ, tính một lần theo mã giao bài. Loại đề hủy và miễn. Chỉ dùng khi Learning có dữ liệu đầy đủ |
| Điểm gần nhất | Điểm hợp lệ mới nhất theo ngày làm bài, ghi tên bài, nguồn, điểm gốc và thang. Giữ lịch sử từng lần thi |
| Điểm TB kiểm tra NK | Chỉ bài NK chính thức đã chốt, trạng thái scored, thang và trọng số dương. Quy về 10, lấy tổng điểm quy đổi nhân trọng số chia tổng trọng số. Loại nháp, hủy, vắng, miễn. Điểm 0 thực vẫn tính |
| Tuyên dương | Số ghi nhận tích cực đã được giáo viên xác nhận, có ngày và minh chứng. Gợi ý tiến bộ chưa xác nhận không được tính |

Mỗi buổi chỉ đếm một lần cho một em. Buổi học thêm ngoài danh sách thường xuyên hiển thị riêng, không tự cộng vào tỷ lệ lớp chính. Nếu chưa xác định được buổi đã chốt hoặc đăng ký lịch sử, đánh dấu cần xác minh. Không đổi số liệu học phí theo các chỉ số này.

Mẫu số 0 hiện “Chưa ghi nhận”. Nguồn chưa tích hợp hiện “Chưa có nguồn dữ liệu”. Nếu chỉ có một phần lịch sử, ghi rõ phạm vi đã ghi nhận. Không suy BTVN đầy đủ từ ô trống hoặc chuyển ghi chú cũ thành kết quả. Tỷ lệ và điểm TB hiển thị tối đa một chữ số thập phân, so sánh trên số chưa làm tròn.

Tách kiểm tra NK, GK1/HK1/GK2/HK2 ở trường, thi thử, tuyển sinh, tốt nghiệp, trung bình môn học kỳ/cả năm, khảo sát và luyện tập. Mỗi kết quả có ngày, năm học, nguồn, loại, thang và lần thi. Không cộng trung bình môn vào điểm bài kiểm tra. Thi lại giữ cả hai lần, chỉ dùng lần được duyệt cho phép tính thay thế. Khi chưa rõ nguồn hoặc lần chính thức, bỏ khỏi tổng hợp và nêu lý do.

## 4. Lịch sử và quyền ghi

| Nhóm sự kiện | Nguồn và hành động khi mở |
|---|---|
| 1. Nhập học, chuyển lớp, bảo lưu, nghỉ học | Xem đăng ký và lớp đúng thời điểm |
| 2. Vắng, đi trễ, thiếu bài, chưa thuộc công thức | Mở buổi học và đúng học sinh. Gộp các vấn đề cùng buổi |
| 3. Kiểm tra và thi | Mở kết quả bài và lần thi tương ứng |
| 4. Nhận xét, hỗ trợ, ghi chú riêng | Mở ghi nhận của giáo viên hoặc hồ sơ xử lý ở spec 03 |
| 5. Trao đổi phụ huynh | Ngày, người ghi, kênh, tóm tắt và việc hẹn tiếp theo |
| 6. Báo cáo | Mở bản tháng đã duyệt, bản học kỳ có sẵn hoặc báo cáo gắn bài kiểm tra. Hiện trạng thái gửi |
| 7. Mục tiêu | Xem mục tiêu trước, sau, ngày hiệu lực và người sửa |
| 8. Thành tích và tuyên dương | Xem nội dung, ngày và minh chứng đã xác nhận |

Sắp xếp theo thời điểm phát sinh giảm dần, cùng thời điểm dùng mã nguồn ổn định. Khóa sự kiện gồm mã HS, nhóm, loại nguồn và mã gốc. Tạo dòng thời gian từ nguồn, sửa cùng bản ghi chỉ cập nhật dòng tương ứng. Nguồn bị hủy loại khỏi chỉ số và dòng hoạt động, giữ dấu vết theo quyền. Buổi bình thường ở Học tập, phiếu thu ở Học phí.

Giáo viên có quyền ghi được thêm nhận xét, trao đổi, mục tiêu và tuyên dương từ hồ sơ. Yêu cầu ngày, nội dung và người ghi, riêng tuyên dương cần minh chứng. Lưu lại cùng yêu cầu không nhân đôi. Sửa mục tiêu tạo phiên bản có ngày hiệu lực. Tách mong muốn phụ huynh khỏi ghi chú nội bộ. Giữ nguyên văn ghi chú cũ. Chỉ dùng học lực làm đầu vào khi xác minh đúng nghĩa.

Kiểm tra quyền cả tại nguồn đọc/ghi và khi mở đường dẫn trực tiếp. Chỉ hiển thị lớp và khoảng lịch sử được cấp quyền. Quyền lớp mới không tự mở ghi chú riêng lớp cũ. Khóa nội dung tài chính và ghi chú riêng theo quyền độc lập, kể cả số đếm và bản xem trước. Ghi lỗi giữ nội dung đang nhập, báo chưa lưu, cho thử lại.

## 5. Điểm tích hợp

- A02, A06, A07 và B04 thuộc Manager. Dùng lại [StudentProfileDetail](../../src/StudentProfileDetail.tsx), [ModalDiary](../../src/ModalDiary.tsx), [measures](../../src/measures.ts) và [metricFor](../../src/ScoresTab.tsx). Kiểm tra phân loại nguồn trước khi dùng lại phép tính.
- B05 thuộc Classroom và Manager theo vai trò. Chỉ điểm đã được giáo viên duyệt vào Manager mới là điểm chính thức. F02/F03 thuộc Learning.
- Có thể triển khai hồ sơ và lịch sử từ nguồn hiện có trước. Đi trễ, BTVN ba mức, công thức và minh chứng mới chỉ bật khi có dữ liệu tương ứng. Các thông tin cần lưu mới là yêu cầu nghiệp vụ, chưa chốt schema Firestore.

## 6. Nghiệm thu bằng dữ liệu giả

| Ca | Kết quả bắt buộc |
|---|---|
| 10 có mặt đúng giờ, 1 trễ, 1 có phép, 1 lớp nghỉ | 11/12 có mặt, 1 trễ, 1 có phép |
| 2 đủ, 1 thiếu, 1 không làm, 1 nghỉ, 1 chưa kiểm tra | BTVN 2/4. Ghi chú trống cũ không tăng tử hoặc mẫu |
| 8/10 hệ số 2, 15/20 hệ số 1, 1 bài nháp | TB NK 7,8. Bài nháp không xuất hiện trong kết quả chính thức |
| Chuyển lớp giữa tháng, hai HS trùng tên | Đúng lịch sử từng mã và từng lớp. Không đếm hai lần |
| Sửa buổi học, đổi mục tiêu, mở lại hồ sơ | Sự kiện buổi học cập nhật một lần, còn hai phiên bản mục tiêu |
| Tên dài, màn hình 360 px, chưa có điểm | Đọc được chỉ số và nhãn trống, mở được chi tiết, không tràn ngang |
| Tài khoản thiếu quyền hoặc nguồn tải lỗi | Không lộ nội dung bị hạn chế, không báo nhầm học sinh không có dữ liệu |
| Bật cho hồ sơ cũ | Ghi chú, kỳ phí, công nợ, phiếu thu và lịch sử không đổi |
