# NK Manager · Kế hoạch triển khai Hồ sơ học sinh 360° V1.1

16/12/2026 · Đã hoàn thành local [Đợt 0 kiểm tra nguồn](../audits/STUDENT_360_PHASE_0_2026_12_16.md), [Đợt 1 bộ tính chỉ số](../audits/STUDENT_360_PHASE_1_2026_12_16.md), [Đợt 2 hồ sơ chỉ đọc](../audits/STUDENT_360_PHASE_2_2026_12_16.md) và [Đợt 3 lịch sử có ghi](../audits/STUDENT_360_PHASE_3_2026_12_16.md). Quyền lịch sử mới đã thử trên Firebase Emulator. Chưa cấp quyền thật hoặc deploy. [Đợt 4 phát hiện và cấu hình cảnh báo](../audits/STUDENT_360_PHASE_4_2026_12_16.md) đã kiểm thử local với 11 quy tắc. CC01 và HP01 đã nối nguồn, 9 quy tắc còn chờ dữ liệu. [Đợt 5 xử lý và chốt tuần](../audits/STUDENT_360_PHASE_5_2026_12_16.md) đã qua kiểm thử local và Emulator. Lịch thật chưa triển khai. [Đợt 6 lập nháp phiếu tháng](../audits/STUDENT_360_PHASE_6_2026_12_16.md) đã kiểm thử local và Emulator. [Đợt 7 duyệt và xuất](../audits/STUDENT_360_PHASE_7_2026_12_16.md) đã kiểm thử local, Emulator và tệp mẫu. [Đợt 8 tự động hóa](../audits/STUDENT_360_PHASE_8_2026_12_16.md) đã hoàn thành local, kiểm thử đơn vị, Firebase Emulator và giao diện desktop/mobile. Chưa deploy Firebase thật hoặc kích hoạt Cloud Scheduler thật.

| Phạm vi | Kết quả bàn giao | Đợt |
|---|---|---|
| [02 · Hồ sơ 360°](../specs/STUDENT_360_PROFILE_V1_1.md) | Chỉ số truy được về nguồn, lịch sử học tập và ghi nhận có phân quyền | 1–3 |
| [03 · Cần quan tâm](../specs/STUDENT_360_ATTENTION_V1_1.md) | Danh sách theo học sinh, ngưỡng theo lớp, theo dõi và tổng hợp tuần | 4–5 |
| [04 · Báo cáo tháng](../specs/STUDENT_360_MONTHLY_REPORT_V1_1.md) | Nháp theo lớp, phê duyệt, xuất bản cá nhân và tạo nháp định kỳ | 6–8 |

Mốc dùng thử đầu tiên là **mở hồ sơ, xem chuyên cần và điểm đã chốt, chạm để kiểm tra từng buổi hoặc bài**. Giao diện Ghi buổi học mới nằm ngoài ba spec. Triển khai trước phần có nguồn tin cậy. Ghi rõ chức năng chờ nguồn, chưa tính là đã nghiệm thu đầy đủ.

## Đợt 0 · Xác nhận đầu vào và lập bộ dữ liệu kiểm thử

- Ghi lại commit, danh sách file liên quan đang sửa và mốc phát hành trước khi code. Checkout lúc lập kế hoạch ở `43fe78c` với nhiều thay đổi cục bộ. Đối chiếu [handoff](AI_HANDOFF_CURRENT.md) và [kế hoạch Firebase](FIREBASE_STANDALONE_PLAN.md). Tách thay đổi 360° khỏi các phần khác khi kiểm tra và phát hành.
- Lập bảng cho từng chỉ số và từng nhóm sự kiện gồm nguồn đọc, nơi ghi, khóa chống trùng, ngày nghiệp vụ, điều kiện chốt, quyền lớp, độ phủ lịch sử và cách hiển thị khi thiếu. Đối chiếu [types](../../src/types.ts), [useAppData](../../src/useAppData.ts), [useDomains](../../src/useDomains.ts), Functions và [Firestore rules](../../firestore.rules). Không thay đổi các luồng lưu trong đợt này.
- Xác minh liệu dữ liệu thật có phân biệt kiểm tra NK với khảo sát, lần thi thay thế, trạng thái chốt buổi và đăng ký lịch sử hay không. Dữ liệu chưa phân loại được phải loại khỏi chỉ số liên quan và ghi lý do. Không suy từ tên bài hoặc lớp hiện tại.
- Tạo bộ dữ liệu giả dùng chung cho hai lớp, hai tháng liền kề, một tuần qua ranh giới tháng, học sinh trùng tên, chuyển lớp, nghỉ phép, thiếu nguồn, điểm 0 và bài chưa chốt. Kèm kết quả tính tay, tài khoản đủ quyền, giáo viên một lớp và người thiếu quyền tài chính.

**Hoàn tất khi** có bảng nguồn, danh sách khoảng trống và bộ ca đối chiếu tái sử dụng được. Chưa cần sửa giao diện, schema, dữ liệu thật hoặc cài thêm thư viện.

## Thứ tự công việc và điều kiện chuyển đợt

Mỗi đợt chia thành thay đổi nhỏ theo một nhóm nghiệp vụ. Tách phần tính toán, giao diện và ghi dữ liệu khi có thể kiểm tra độc lập.

| Đợt | Công việc | Điều kiện nghiệm thu |
|---|---|---|
| 1 · Chỉ số | Chuẩn hóa phạm vi HS, lớp, kỳ và nguồn trong hàm tính dùng chung. Đối chiếu [measures](../../src/measures.ts) và [metricFor](../../src/ScoresTab.tsx). Trả cả mẫu số, bằng chứng và tình trạng thiếu nguồn. Kiểm tra cách dùng cùng phép tính ở frontend và Functions | Khớp kết quả tính tay. Có mặt 11/12, BTVN 2/4 trên dữ liệu giả. Bài nháp, lớp nghỉ và bản trùng không làm lệch kết quả. Trống khác 0 |
| 2 · Hồ sơ chỉ đọc | Nâng cấp [StudentProfileDetail](../../src/StudentProfileDetail.tsx). Giữ ba tab, thêm kỳ, chỉ số, danh sách chi tiết và dòng thời gian phân trang từ nguồn đã có. Giữ đường dẫn khảo sát và hành vi quay lại | Xem được lớp cũ đúng quyền. Mở đúng buổi, bài. Màn 360 px không tràn. Tab Học phí và thao tác danh sách không đổi |
| 3 · Lịch sử có ghi | Chốt hợp đồng dữ liệu cho mục tiêu, trao đổi, ghi chú riêng và tuyên dương. Hoàn thành kiểm tra quyền phía dịch vụ trước khi mở form. Bổ sung lịch sử, xử lý xung đột và thử lại | Hai lần lưu cùng yêu cầu tạo một sự kiện. Mục tiêu giữ phiên bản. Ghi chú cũ nguyên văn. Người ngoài lớp không đọc được qua liên kết hoặc dịch vụ |
| 4 · Phát hiện và cấu hình | Tách kiểm tra 11 quy tắc khỏi [OverviewTab](../../src/OverviewTab.tsx). Tính chuỗi qua ranh giới tuần, tháng. Thêm danh sách một dòng mỗi HS, lọc và mở bằng chứng. Thêm cấu hình chung, ghi đè từng lớp, xem trước và lưu phiên bản | Từng quy tắc có test dưới, đúng và vượt ngưỡng. Một em nhiều lý do chỉ tính một lần. TB01 ở khu tích cực. HP01 không lộ cả trong số đếm |
| 5 · Xử lý và chốt tuần | Ghi hành động cho một hoặc nhiều lý do, hẹn lại, đóng và tái diễn. Liên kết dòng thời gian. Kiểm thử tổng hợp tuần bằng ngày giả lập trước khi nối lịch Firebase | Sửa một lý do giữ các lý do còn lại. Không mất lịch sử sau khi sửa nguồn. Chạy bù cùng tuần không tạo bản trùng. Tuần hiện tại phản ánh thay đổi mới |
| 6 · Phiếu tháng thủ công | Dùng kết quả đợt 1 lập nháp theo HS × lớp × tháng từ hồ sơ và [ReportsTab](../../src/ReportsTab.tsx). So sánh tháng trước, sinh câu mẫu, hiển thị thiếu nguồn, kiểm tra lớp chuyển giữa tháng | Hai lối vào mở cùng phiếu. TB 6,5 lên 7,8 cho +1,3. BTVN 8/10 lên 10/11 cho +10,9 điểm phần trăm. Không tự suy diễn khi thiếu kỳ trước |
| 7 · Duyệt và xuất | Lưu nội dung sửa riêng, duyệt phiên bản, xuất PNG, PDF cá nhân, PDF lớp và văn bản Zalo. Ghi nhận đã gửi bằng xác nhận chủ động. Gắn phiên bản vào hồ sơ | Đủ dấu, không cắt chữ. Ảnh, PDF và văn bản khớp bản duyệt. Không lộ nội dung nội bộ. Sao chép không đánh dấu đã gửi. Sửa sau gửi giữ bản cũ |
| 8 · Tự động hóa | Dùng lại đúng quy trình tạo thủ công cho tác vụ tháng. Xử lý từng phiếu, lưu tiến độ, thử lại mục lỗi, chống chạy trùng. Kiểm tra lịch tuần và tháng cùng ngày. Hoàn thiện liên kết ở cả ba màn | Chạy khi trình duyệt đóng trong môi trường thử được phép. Hai lần chạy cùng kỳ chỉ tạo một nháp mỗi khóa. Không ghi đè lời nhắn hoặc bản đã duyệt. Không tự gửi |

Sau đợt 5 và 7, kiểm tra lại tám nhóm sự kiện của spec 02 với nguồn vừa bổ sung. Không sao chép toàn bộ nhật ký hoặc bảng điểm thành một bộ hồ sơ độc lập.

## Phụ thuộc và quyết định trước khi bật

| Nguồn hoặc quyết định | Phương án trong thời gian chờ | Điều kiện mở |
|---|---|---|
| A02, A06, A07, B04 · Manager | Dùng Firestore, kiểm tra đủ quyền, ngày, nguồn và trạng thái chốt cho từng chỉ số | Đối chiếu kết quả với danh sách buổi và bảng điểm đã duyệt |
| Đi trễ, BTVN ba mức, công thức | Kiểm thử bằng dữ liệu giả. Khi thiếu nguồn, hiện trạng thái thiếu trong hồ sơ, bỏ mục trên phiếu và không kích hoạt CC02, BT01, BT02, CT01 tương ứng | Có dữ liệu cấu trúc theo buổi và HS. Ô “Chưa BTVN” bỏ trống trong [AttendancePicker](../../src/dsComponents.tsx) không chứng minh đã hoàn thành |
| A08/A09 · Học phí | Chỉ đọc quá hạn từ nghiệp vụ hiện hành cho người có quyền. Không tự tính lại công nợ | Xác minh quyền tại nguồn và không lộ qua lịch sử, thống kê hay phiếu |
| B05, F02/F03 · Classroom, Learning | Tạm để KT01, LT01 và số đề ở trạng thái chờ nguồn. Giáo viên có thể chọn chủ đề đã xác minh cho phiếu | Có mã dạng, kết quả từng câu, mã giao đề, hạn nộp, miễn và trạng thái nộp đáng tin cậy |
| Ngưỡng spec 03 | Thử mặc định Có phép ngắt chuỗi, chỉ Không làm tính BT01. Xem trước tác động theo lớp | Chủ lớp duyệt ngưỡng trước khi bật cảnh báo thật |
| Lịch và phạm vi báo cáo | Thử 06:00 thứ Hai và 06:00 ngày 1 theo giờ Việt Nam. Mỗi lớp một phiếu nếu em chuyển lớp giữa tháng | Xác nhận giờ, cách tách phiếu và người được duyệt, xuất cả lớp trước khi bật lịch |

## Quy tắc kỹ thuật và phát hành

1. **Trước khi ghi dữ liệu mới** lập hợp đồng quyền đọc/ghi, phiên bản, khóa chống trùng và xử lý xung đột. Đối chiếu types, adapters, hooks, Functions, rules, chỉ mục và importer. Bảo đảm snapshot cũ không xóa dữ liệu bổ sung. Không tự nhập Sheets hoặc di chuyển dữ liệu lịch sử.
2. **Mỗi thay đổi quan trọng** chạy `npm.cmd run lint` và `npm.cmd run build`. Khi thay đổi tính toán chạy thêm `npm.cmd run test:domain` và các test 360° mới. Với Functions hoặc quyền chạy `npm.cmd run test:firebase:local` trên emulator. Đối chiếu cùng bộ dữ liệu giả giữa giao diện và tác vụ nền.
3. **Trước khi dùng thử** kiểm tra desktop, mobile 360 px, lỗi mạng, thao tác lặp, hai người sửa đồng thời, nội dung PNG/PDF và truy cập trái quyền. Lập bảng từng ca trong ba spec với kết quả đạt, lỗi hoặc chờ nguồn. Các ca chờ nguồn phải giữ tính năng tương ứng tắt.
4. **Lịch định kỳ** tham khảo [onSchedule hiện có](../../functions/src/index.ts). Dùng tác vụ riêng, không sửa lịch học phí. Kiểm tra chi phí đọc theo lớp, thời lượng, lỗi từng mục và khóa chạy đồng thời. Nhật ký vận hành chỉ ghi mã công việc, số lượng, thời gian và mã lỗi.
5. **Mở theo phạm vi sau khi được phép** từ thử nghiệm dữ liệu giả đến một lớp rồi mở rộng. Bật riêng hồ sơ, cảnh báo, báo cáo và từng lịch. Dừng khi sai số liệu, lộ dữ liệu, tạo trùng hoặc ảnh hưởng lưu buổi và học phí. Tắt lịch liên quan trước, khóa ghi mới, quay về giao diện đã xác minh, giữ nguyên lịch sử và bản đã gửi để đối soát. Không tự deploy.

**Bàn giao cuối** gồm kết quả từng ca, danh sách nguồn còn thiếu, cấu hình được duyệt, mẫu PNG/PDF bằng dữ liệu giả và bằng chứng chạy lại an toàn. Chỉ công bố hoàn thành từng hạng mục đã kiểm chứng.
