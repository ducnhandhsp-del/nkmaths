# Spec hoàn thiện tab Điểm số

## Mục tiêu

- GAS là nguồn duy nhất xác định danh sách học sinh của từng bài kiểm tra.
- Không cho một phiên cũ ghi đè kết quả vừa được phiên khác cập nhật.
- Chốt điểm, mở lại và xóa bài đều có xác nhận, kiểm tra phiên bản và nhật ký.
- Giao diện nhập điểm dùng modal chuẩn của app, thao tác nhanh trên mobile và không mất dữ liệu chưa lưu.
- Sổ điểm và Cảnh báo có phạm vi tháng; cảnh báo có bằng chứng và mở được lịch sử học sinh.

## Contract `scores-v2`

`getScores` trả thêm:

```ts
{
  contractVersion: "scores-v2";
  rosters: Record<assessmentId, studentId[]>;
  versions: Record<assessmentId, string>;
}
```

Frontend không tự suy luận roster để lưu điểm. Khi contract chưa sẵn sàng, màn vẫn xem được dữ liệu cache nhưng khóa thao tác ghi/chốt điểm.

Mọi mutation trên bài kiểm tra hiện hữu gửi `expectedUpdatedAt` và `expectedVersion`. `expectedVersion` là dấu vân tay của bài kiểm tra cùng toàn bộ kết quả hiện tại, nên vẫn phát hiện xung đột khi hai lần ghi xảy ra trong cùng một giây. GAS trả `SCORE_CONFLICT` nếu phiên đã cũ.

`saveScores` tiếp tục nhận `expectedStudentIds`, nhưng GAS phải so sánh chính xác với roster hiện tại. Nếu khác, trả `ROSTER_CHANGED`, không xóa hay ghi dòng điểm nào.

## Quy tắc nghiệp vụ

- `scored`: có điểm số từ `0` đến `DiemToiDa`.
- `absent`: vắng, không tự tính thành 0.
- `exempt`: miễn, không tham gia trung bình.
- Trung bình quy đổi về thang 10 và dùng hệ số của bài kiểm tra.
- Chỉ cảnh báo trung bình thấp khi có ít nhất 2 bài có điểm.
- Cảnh báo giảm khi ba điểm cuối giảm liên tiếp và tổng mức giảm ít nhất 1 điểm trên thang 10.
- Vắng nhiều khi có ít nhất 2 bài vắng trong phạm vi đang chọn.
- Khi không chọn tháng, Sổ điểm hiển thị tối đa 8 bài đã chốt gần nhất; khi chọn tháng, hiển thị các bài trong tháng đó.

## An toàn mutation

- Chốt điểm: xác nhận tổng Có điểm/Vắng/Miễn trước khi ghi.
- Mở lại: xác nhận rõ bài sẽ được mở khóa; ghi lý do mặc định vào nhật ký.
- Xóa: chỉ cho bài chưa chốt; sao lưu đối tượng bài và các dòng điểm, rollback nếu một bước xóa thất bại.
- Đóng modal khi đã sửa: hỏi xác nhận bỏ thay đổi.

## Giao diện

### Bài kiểm tra

- Subtab: `Bài kiểm tra | Sổ điểm | Cảnh báo`.
- Desktop dùng DataTable; hiển thị ngày, bài, lớp, thang/hệ số, tiến độ, trạng thái và thao tác.
- Mobile dùng card gọn; banner bài chờ là lối vào ghi điểm chính, không lặp nút lớn.

### Modal nhập điểm

- Dùng `DetailModal` để có focus trap, Escape, ARIA và nút đóng chuẩn.
- Mobile: tên + điểm + trạng thái trên vùng gọn; nhận xét chỉ mở khi cần.
- Thanh lọc cuộn ngang; footer cố định.
- Hiển thị thống kê Có điểm/Vắng/Miễn/Chưa nhập.

### Sổ điểm và Cảnh báo

- Có bộ lọc lớp và tháng.
- Bấm học sinh mở modal lịch sử gồm ngày, bài, lớp, kết quả, hệ số và nhận xét.
- Cảnh báo hiển thị chuỗi điểm gần nhất hoặc các ngày vắng làm bằng chứng.

## Kiểm thử bắt buộc

1. Roster đúng với học sinh chuyển lớp/ngừng học theo ngày kiểm tra.
2. Hai phiên cùng mở một bài: phiên lưu sau nhận `SCORE_CONFLICT`.
3. Roster thay đổi trước khi lưu: nhận `ROSTER_CHANGED` và dữ liệu cũ còn nguyên.
4. Chốt đủ các trạng thái Có điểm/Vắng/Miễn; không chốt khi còn thiếu.
5. Xóa lỗi giữa chừng phải rollback bài và điểm.
6. Modal mobile 390px không tràn ngang, thanh hành động luôn truy cập được.
7. `npm.cmd run lint` và `npm.cmd run build` thành công.
