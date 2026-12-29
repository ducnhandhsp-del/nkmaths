# Audit tính duy nhất và nguồn số liệu · 12/2026

Nhánh `release/student-360-v1-2` · nền `f538c14`. Đọc mã Admin, Portal, các adapter, Functions và đặc tả 360. Chỉ dùng dữ liệu giả lập. Không truy cập dự án Firebase, sửa dữ liệu cũ, đổi schema, giao diện hay routing.

## Khóa ghi và thử lại

Các lệnh ghi Admin dùng `runIdempotentCommand` trong transaction. Gửi lại cùng UUID, người ghi, thao tác và payload trả kết quả cũ. Đổi payload với cùng UUID bị từ chối. UUID mới vẫn phải qua các kiểm tra sau.

| Nghiệp vụ | Kết quả |
|---|---|
| Học sinh | Mã chuẩn hóa viết hoa và kiểm tra phiên bản đã có. Bổ sung tra `normalizedName` và so số HS/PH dạng chuỗi sau khi bỏ dấu phân cách, quy +84 hoặc 9 chữ số về đầu 0. Chặn khi trùng tên chuẩn hóa, có số trùng và không có hai ngày sinh khác nhau. Cho phép anh chị em khác tên dùng chung số. |
| Đăng ký | ID theo HS, lớp, ngày vào. Bổ sung kiểm tra cả lịch sử đã đóng khi tạo, chuyển lớp và sửa ngày nghỉ. Hai đầu khoảng đều tính, lớp cũ kết thúc trước ngày chuyển một ngày. |
| Buổi học | Ngoài ID buổi và liên kết lịch, kiểm tra lớp + ngày nghiệp vụ + giờ bắt đầu trong transaction, kể cả khi truyền ID khác. Bỏ qua buổi hủy. Điểm danh theo đường dẫn buổi/HS, chặn mã lặp kể cả khác hoa thường. |
| Điểm | Kiểm tra lớp + ngày + tên chuẩn hóa + nguồn, phân biệt bài tập theo lượt nộp. Mỗi bài có một document điểm/HS, kiểm tra roster và phiên bản bài. Lưu một phần tính lại bộ đếm từ các điểm còn giữ và phần vừa ghi. Không khóa cả tháng vì một lớp có thể có nhiều bài. |
| Phiếu tháng | `monthlyReports` dùng hash của tháng + lớp + HS, chạy lại dùng cùng khóa. Chuyển lớp có hai phiếu hợp lệ theo [đặc tả mục 2](../specs/STUDENT_360_MONTHLY_REPORT_V1_1.md). Đếm HS duy nhất riêng. `MonthlyNoticeModal` là bản xem của cá nhân, không tạo thêm document. |
| Thu/chi | Form giữ số phiếu, khóa thao tác đang lưu. Bổ sung tra số chứng từ trong từng collection khi ID khác, tránh cộng hai lần bản tạm và bỏ giờ gửi thay đổi khỏi payload Firebase. Hai số phiếu khác nhau vẫn có thể là hai lần thu từng phần hợp lệ. |

## Đối chiếu cùng phạm vi

- **Sĩ số** dùng `isStudentActive` cho hiện tại, `classRoster` và `isStudentActiveInMonth` cho tháng. Sửa roster điểm để lớp hiện tại chỉ là dự phòng khi thiếu đăng ký lớp đó. Bảng sĩ số tháng trong Reports vẫn dùng lớp hiện tại của hồ sơ, không tái dựng lớp cũ sau chuyển lớp.
- **Chuyên cần** dùng `attendanceIndex` cho Overview, Operations và Reports. Ưu tiên dòng điểm danh, chỉ dùng tổng đã xác minh khi chưa tải chi tiết. Loại nghỉ, lịch dự kiến, bản trùng xung đột, trạng thái sai và điểm danh lặp. Tổng vận hành bao gồm lượt học thêm. Tỷ lệ cá nhân lớp chính tách lượt học thêm. 360, phiếu tháng và Attention dùng `calculateStudent360`, tính mỗi buổi một lần và báo khoảng đăng ký chồng lấn. Đã sửa cờ `deferredAttendance`. Phiếu cuối tháng dùng lịch sử 360 khi đã tải đăng ký, nếu thiếu thì chỉ tính dòng thường hợp lệ. CC01 theo chuỗi lớp hiện tại, có thể qua tháng.
- **Điểm** dùng trung bình có trọng số sau quy đổi thang 10. Sổ điểm chỉ xét bài đã chốt, không báo thiếu bài ngoài roster. Các ngưỡng phân bố là 5, 6,5 và 8. Học lực hồ sơ là trường nhập tay. Không tự coi điểm thủ công là điểm NK đã xác minh. Phiếu tháng và Attention không suy diễn điểm khi thiếu nguồn.
- **Tài chính** dùng `buildFinanceDebtScope` và `isCollectibleDebt` cho khoản cần thu. Hồ sơ và phiếu cuối tháng dùng cùng `studentDebt` tại ngày hiện tại. Attention chỉ xét quá hạn thuộc lớp, lấy mốc kết thúc kỳ như `tuitionStatus`. Lịch sử tra kỳ theo đúng HS. Thực thu theo ngày thu, kỳ học phí theo tháng/năm học phí. Đảo hoàn làm giảm chi. Lớp ghi trên phiếu ưu tiên hơn lớp hiện tại.
- **Portal** chuẩn hóa trạng thái, bỏ buổi nghỉ và bản lặp, lọc phiếu đã xác nhận. `ParentPortal.tsx` vẫn gọi `lookupStudentPortal` qua `scriptUrl`. Payload chỉ có chu kỳ cũ, thiếu kỳ phí, thỏa thuận, điều chỉnh và điểm chính thức. Chưa thể xác nhận nợ Portal bằng nợ tháng Firestore. Không thay nguồn hoặc mở quyền đọc.

## Kiểm chứng và giới hạn

`tests/crossScreenConsistency.test.ts` kiểm tra các hàm màn hình và render tĩnh Overview/Reports. Mẫu có 1 có mặt, 1 vắng, 1 có phép, tỷ lệ 33%, điểm 8/10, thu 350.000đ, chi ròng 50.000đ và nợ 200.000đ. `functions/src/shared/uniqueness.test.ts` chạy các service với transaction giả lập, gồm replay, ID khác, phiên bản cũ và tổng hợp lại tháng.

| Kiểm tra cục bộ | Kết quả |
|---|---|
| `lint`, `build`, `build:admin`, `build:portal`, `functions:build` | PASS |
| `test:offline` | PASS 36/36, hai script đọc giả lập và Functions 26/26 |
| `test:audit:health` | PASS 20/20 |

Các truy vấn kiểm tra tăng lượt đọc theo ngày, tên, số chứng từ, lịch sử HS và số điểm trong bài. Dữ liệu cũ thiếu khóa chuẩn hóa cần đối soát riêng. Chưa kiểm thử tranh chấp đồng thời trên Firestore hoặc kiểm chứng dữ liệu thực. Không suy ra dữ liệu đang vận hành đã hết trùng từ kết quả offline.
