# Spec: chỉnh sửa suất thuê và bảng giá điều hòa

## Mục tiêu

- Dùng một modal Toán NK cho cả thêm và sửa suất thuê.
- Chọn đơn giá từ bảng giá đang hoạt động; mặc định 60.000đ/buổi, có điều hòa là 70.000đ/buổi.
- Không tải hoặc lưu danh sách ca thuê; số buổi tháng tiếp tục được GAS tính trực tiếp từ lịch tuần.
- Không làm thay đổi kỳ đã thu tiền.

## UI

- Modal `SlotFormModal` nhận `editingSlot` và tự reset dữ liệu mỗi lần mở.
- Ba nhóm trường: thông tin người thuê, thời hạn & bảng giá, lịch cố định.
- Bảng giá hiển thị dạng chọn: `60.000đ — Không điều hòa`, `70.000đ — Có điều hòa`.
- Khi chọn gói điều hòa, hiển thị phép tính `60.000đ + 10.000đ = 70.000đ/buổi`.
- Modal chi tiết có nút `Sửa`; thao tác `Zalo` và `Thu tiền` được giữ nguyên.
- Bảng chính chỉ hiển thị đơn giá cuối cùng trong tiền thuê; chi tiết gói giá nằm trong modal.

## Contract frontend/GAS

### `getRoomRental`

Giữ `contractVersion = 5.0-calendar-month` và trả thêm mảng tùy chọn `pricePlans` gồm các dòng bảng giá đang hoạt động.

### `saveRentalSlot`

Tạo suất mới. Input bổ sung `pricePlanId`; GAS tra bảng giá và quyết định đơn giá cuối cùng. `unitPrice` chỉ là fallback tương thích frontend cũ.

### `updateRentalSlot`

Cập nhật suất theo `id`, kiểm tra trùng phòng nhưng bỏ qua chính suất đang sửa, giữ `CreatedAt`, cập nhật `UpdatedAt` và ghi nhật ký.

## Quy tắc an toàn

- Kỳ đã có tiền thu được đóng băng số buổi, đơn giá và phải thu.
- Kỳ chưa thu được tính lại theo lịch và bảng giá mới sau khi sửa.
- Kỳ đã thu vẫn xuất hiện khi xem lịch sử, kể cả khi ngày bắt đầu/kết thúc của suất được chỉnh lại.
- Backend không tin trực tiếp đơn giá từ client nếu tìm thấy `pricePlanId` hợp lệ.
- Mọi thao tác ghi dùng `requestId` để chống ghi trùng và xóa cache các tháng bị ảnh hưởng.

## Kiểm tra chấp nhận

- Thêm suất bằng gói 60.000đ và 70.000đ tính đúng tiền tháng.
- Sửa tên, người thuê, điện thoại, lịch và bảng giá tải lại đúng.
- Sửa lịch không tự báo trùng với chính suất đang sửa nhưng vẫn chặn xung đột với suất khác.
- Kỳ đã thu không đổi sau khi sửa suất.
- Modal đóng/mở lại không giữ dữ liệu của lần thao tác trước.
- `npm.cmd run lint`, `npm.cmd run build` và kiểm tra GAS bundle đều đạt.
