# Gate A — Training identity contract

## Phạm vi

Gate này khóa contract và định danh dùng chung trước khi import Học sinh, Giáo viên, Lớp và Đăng ký lớp. Không import dữ liệu thật, không thay routing và không deploy production.

## Contract

- Training: `training-v1`.
- Enrollment: `enrollment-v1`.
- Collections: `students`, `teachers`, `classes`, `enrollments`.
- Quan hệ dùng document ID ổn định; tên chỉ là dữ liệu hiển thị hoặc fallback migration.

## Chính sách ID

- `MaHS`, `MaGV`, `MaLop`, `MaDangKy` được trim, NFC và uppercase khi so sánh.
- Mã chỉ gồm `A-Z`, `0-9`, `_`, `-`, tối đa 128 ký tự được giữ làm document ID.
- Mã không an toàn nhận ID xác định `<entity>-<sha256 24 ký tự>`.
- Không sửa mã trong Google Sheets trong cùng migration.
- Mọi fallback ID phải có mapping source → target trong migration plan.
- New entity sau cutover dùng server-generated ID; display code có reservation `uniqueKeys` trong transaction.

## Quan hệ

- Lớp ưu tiên liên kết giáo viên bằng `MaGV`/`teacherId`.
- Nếu adapter legacy đặt tên hiển thị vào field `MaGV`, chỉ fallback khi tên chuẩn hóa khớp đúng một giáo viên; mã sai hoặc tên ambiguous vẫn bị chặn.
- Chỉ fallback theo tên khi đúng một giáo viên khớp sau normalize dấu và khoảng trắng.
- Thiếu, trùng hoặc ambiguous giáo viên là lỗi chặn.
- Đăng ký lớp bắt buộc tham chiếu Học sinh và Lớp tồn tại.
- Gate B không được mở nếu còn duplicate ID, document collision hoặc orphan reference.

## Bất biến dữ liệu cho các gate sau

- Phone luôn là string.
- Business date là `YYYY-MM-DD` theo Asia/Ho_Chi_Minh.
- Money là integer VND an toàn.
- `currentClassId` chỉ là pointer hiện tại; roster lịch sử luôn dựng từ `enrollments`.
- Teacher relation dùng `teacherId`, không dùng tên làm khóa sau migration.
- Enrollment có lịch sử Vận hành/Điểm số/Học phí không hard delete.

## Exit gate

- Contract compile.
- Identity tests đạt với safe ID, hashed fallback, deterministic enrollment ID.
- Duplicate/orphan/ambiguous tests fail-closed.
- Functions tests, TypeScript lint và production build đạt.
- Production vẫn GAS và Firebase write gate vẫn khóa.
