# UI Modal And Table Consistency Spec

Ngày: 29/07/2026
Phạm vi: Firebase Admin, desktop và mobile
Loại thay đổi: UI consistency; không đổi schema, payload, validation hay business logic

## Mục tiêu

Chuẩn hóa trải nghiệm ghi dữ liệu, xem chi tiết và duyệt bảng giữa Đào tạo, Điểm số, Vận hành, Tài chính và Thuê phòng. Thay đổi phải giữ nguyên nguồn dữ liệu, handler, optimistic update, row/card click và quyền ghi hiện có.

## Thứ tự triển khai

### 1. Chuẩn hóa modal ghi

Mọi modal tạo/sửa nghiệp vụ dùng chung `ModalForm` hoặc phần khung dùng chung của `ModalForm`.

Contract bắt buộc:

- `role="dialog"`, `aria-modal="true"` và tên truy cập bằng `aria-label` hoặc `aria-labelledby`;
- focus chuyển vào modal khi mở và trả về vị trí cũ khi đóng;
- focus trap khi nhấn Tab/Shift+Tab;
- Escape đóng modal khi không bận lưu;
- khóa cuộn `body`;
- backdrop và z-index thống nhất;
- desktop là panel giữa màn hình, mobile là panel sát đáy với chiều cao tối đa theo `100dvh`;
- header/body/footer cố định về cấu trúc;
- không thay đổi field, giá trị mặc định, validation, submit handler hoặc nhãn nghiệp vụ.

Phạm vi ưu tiên:

- Học sinh, lớp, chuyển lớp, giáo viên;
- ghi buổi học;
- phiếu thu, phiếu chi;
- tạo/sửa suất thuê, thu tiền thuê và hủy phiếu thuê.

### 2. Chuẩn hóa `MoneyText compact`

Định dạng rút gọn dùng tiếng Việt:

- `1.250.000.000` → `1,3 tỷ`;
- `36.700.000` → `36,7 triệu`;
- `700.000` → `700 nghìn`;
- dưới `1.000` giữ hậu tố `đ`.

Không còn `M`, `K`, `tr` trong `MoneyText compact`. `MoneyText` đầy đủ vẫn giữ phân tách hàng nghìn và hậu tố `đ`.

### 3. Chuẩn hóa ngày giờ chi tiết giáo viên

- Ngày dùng `formatDate`;
- giờ/ca dùng helper ca dạy hiện có;
- không in trực tiếp `YYYY-MM-DD` nếu màn hình còn lại dùng `DD/MM/YYYY`.

### 4. Chuẩn hóa chuyển đổi table/card

- Desktop dùng `DataTable`;
- mobile dùng card tương ứng;
- việc chọn đúng view đi qua `ResponsiveDataViews`;
- chỉ mount một view tại một thời điểm;
- giữ nguyên row click, action click, empty state, pagination và filter.

Áp dụng cho các màn còn tự rẽ nhánh: Tài chính và Thuê phòng. Các bảng đặc thù nằm trong modal được giữ nếu không phải danh sách chính.

### 5. Làm rõ trường chỉnh nhanh trong chi tiết học sinh

Giữ tính năng lưu Facebook và nhận xét, nhưng gom vào khu vực có tiêu đề `Cập nhật nhanh`. Không để textbox chen giữa các section chỉ đọc mà không giải thích. Không đổi handler hoặc payload.

### 6. Dọn nhiễu

- Bỏ cột `Thao tác` rỗng ở bảng lớp; row click vẫn mở chi tiết;
- không hiển thị internal lesson document ID trong subtitle modal buổi học;
- giữ business ID như mã học sinh, mã giáo viên, mã phiếu nếu có ý nghĩa vận hành.

## Acceptance criteria

1. Không có modal ghi chính nào thiếu dialog semantics.
2. Tab không thoát focus ra nền khi modal đang mở.
3. Escape và backdrop không đóng modal khi modal đang `busy`; các nút nghiệp vụ vẫn giữ điều kiện `disabled/loading` hiện có.
4. Desktop/mobile không đồng thời mount cả table và card.
5. `MoneyText compact` không xuất `M` hoặc `K`.
6. Chi tiết giáo viên hiển thị ngày dạng Việt.
7. Các trường có thể ghi ngay trong chi tiết học sinh được gắn nhãn `Cập nhật nhanh`.
8. Bảng lớp không còn cột thao tác rỗng.
9. Chi tiết buổi học không lộ internal document ID.
10. TypeScript, domain tests và build đạt.

## Ngoài phạm vi

- Không đổi Firestore, Cloud Functions, Security Rules hoặc importer.
- Không đổi công thức học phí, điểm danh, báo cáo hoặc thuê phòng.
- Không thêm thư viện.
- Không deploy trong task này nếu chưa có lệnh riêng của owner.
