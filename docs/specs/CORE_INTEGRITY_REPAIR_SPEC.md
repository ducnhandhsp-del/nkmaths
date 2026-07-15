# Core Data Integrity Repair Spec

## 1. Mục tiêu

Sửa và ngăn tái phát ba lỗi production:

1. Hai buổi học cùng lớp, ngày và khoảng giờ được lưu bằng hai mã khác nhau.
2. Đăng ký lớp cũ và mới chồng lấn khi chuyển lớp.
3. Học sinh đã nghỉ nhưng đăng ký lớp vẫn ở trạng thái `active`.

Phạm vi bổ sung gồm các chốt an toàn trực tiếp liên quan: API phải xác nhận `ok: true`, xóa dữ liệu phải kiểm tra liên kết, và báo cáo sức khỏe dữ liệu phải nhìn thấy các lỗi trên.

Không đổi schema Google Sheets và không thay đổi công thức học phí hiện hành.

## 2. Quy tắc nghiệp vụ

### 2.1 Buổi học

- Khóa nghiệp vụ của buổi thường là `Ngày + Mã lớp + khoảng giờ`.
- Hai buổi cùng lớp có giờ bắt đầu cách nhau dưới 90 phút được xem là xung đột.
- Khi tạo hoặc sửa, GAS phải từ chối nếu đã có buổi khác xung đột.
- Migration chỉ tự gộp các dòng có cùng ngày, lớp và giờ đã chuẩn hóa; trường hợp chỉ gần giờ nhưng không trùng hoàn toàn phải để người dùng đối soát.
- Khi gộp, giữ buổi có mã khớp khóa chuẩn; hợp nhất điểm danh theo `MaHS`, ưu tiên dữ liệu ở buổi chuẩn; cập nhật liên kết bài kiểm tra nếu có rồi mới xóa buổi dư.

### 2.2 Chuyển lớp

- `transferDate` là ngày đầu tiên học sinh thuộc lớp mới.
- Enrollment lớp cũ kết thúc vào ngày liền trước `transferDate`.
- Enrollment lớp mới bắt đầu đúng `transferDate`.
- Không cho tạo khoảng ngày có `NgayRa < NgayVao`.
- Chuyển nhiều học sinh dùng một action batch thay vì nhiều request độc lập.

### 2.3 Nghỉ và học lại

- Khi học sinh chuyển sang `inactive`, mọi enrollment đang mở phải đóng bằng `endDate` của học sinh.
- Khi kích hoạt lại, tạo enrollment mới từ ngày kích hoạt lại; không mở ngược về ngày bắt đầu ban đầu.
- Enrollment đã đóng vẫn được giữ để phục vụ điểm số và báo cáo lịch sử.

## 3. Migration production

Action `repairCoreIntegrity` có hai chế độ:

- `dryRun: true`: chỉ trả mapping và số lượng, không ghi Sheets.
- `dryRun: false`: chỉ ghi khi số lỗi khớp kỳ vọng do client gửi, có `requestId` và nhật ký hệ thống.

Mapping production dự kiến:

- 1 nhóm buổi 10A ngày 30/06/2026 được gộp.
- 2 enrollment chồng lấn được tách theo bằng chứng điểm danh lớp mới.
- 4 enrollment của học sinh đã nghỉ được đóng theo `endDate`.

Sau migration phải đạt:

- Không còn nhóm buổi trùng chính xác.
- Không còn enrollment chồng lấn.
- Không còn học sinh `inactive` có enrollment mở.
- Tổng lượt điểm danh duy nhất không giảm ngoài các bản ghi trùng thật sự.

## 4. Contract và an toàn

- Frontend chỉ coi request thành công khi JSON trả `ok === true`.
- Response rỗng, sai JSON hoặc thiếu `ok` là lỗi và phải rollback optimistic state bằng reload.
- Xóa học sinh, lớp hoặc giáo viên bị chặn nếu còn dữ liệu nghiệp vụ tham chiếu.
- Báo cáo sức khỏe dữ liệu bổ sung: buổi trùng, điểm danh mồ côi, enrollment chồng lấn và enrollment mở của học sinh đã nghỉ.

## 5. Kiểm thử bắt buộc

- `npm.cmd run lint`
- `npm.cmd run build`
- `npm.cmd run gas:check`
- `npm.cmd run test:domain`
- GAS smoke test sau deploy.
- Dry-run trước và đối soát lại sau commit.
