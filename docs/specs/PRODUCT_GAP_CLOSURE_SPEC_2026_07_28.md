# Spec đóng thiếu sót sản phẩm - 28/07/2026

## Mục tiêu

Đưa Firebase staging về một cách tính và một luồng nghiệp vụ thống nhất, không che lỗi dữ liệu bằng UI. Firestore là nguồn chính; dữ liệu tổng hợp chỉ là cache có thể dựng lại.

## Quyết định nghiệp vụ đã chốt

- Một học sinh chỉ có một lớp tại một thời điểm; chuyển lớp phải có lịch sử ghi danh.
- Mỗi lần học dự kiến có một `scheduleOccurrence`; buổi thực tế liên kết bằng `scheduleOccurrenceId`.
- Buổi tăng cường được tính; buổi nghỉ vẫn tạo session để ghi nhận nghỉ.
- `Có phép` nằm trong mẫu số chuyên cần.
- Sáu buổi lịch sử quên điểm danh giữ `attendanceState = missing` và cảnh báo mở để người vận hành tự bổ sung; không tự suy diễn học sinh có mặt/vắng.
- Học phí có thể khác 600K theo từng học sinh/chu kỳ, nhưng mỗi phiếu phải thu đủ số tiền của chu kỳ; phiếu nhập sai được sửa có audit.
- Doanh thu giáo viên tính từ phiếu thu thực tế; doanh thu phòng tách riêng khỏi doanh thu trung tâm.
- Hủy thay vì xóa phiếu; mọi sửa/hủy tài chính, điểm, điểm danh đều có audit.

## Gate 1 - Lịch dạy, buổi học và chỉ số

- `scheduleOccurrence` có ID ổn định, `classId`, `teacherId`, `shiftId`, `startAt`, trạng thái.
- Session chính thức có `scheduleOccurrenceId`; unique guard bảo đảm tối đa một session chính thức/occurrence.
- Form Ghi buổi bị khóa nếu thiếu ID và nêu đúng trường/bản ghi lỗi.
- Một selector dùng chung định nghĩa: theo lịch, đã ghi, sắp tới, quá hạn chưa ghi, thiếu điểm danh, nghỉ/hủy.
- Tổng quan, Vận hành, Báo cáo cho cùng kết quả; sắp xếp theo `startAt`.

Nghiệm thu: ca 9A 27/07/2026 14:00 mở và ghi đúng; buổi tăng cường/nghỉ đúng mẫu; không còn lệch 94/95.

## Gate 2 - Sức khỏe dữ liệu

- Data Health phát hiện thiếu liên kết, trùng, thiếu điểm danh, legacy, cache lệch, tham chiếu không tồn tại.
- Kiểm tra điểm danh theo enrollment tại ngày học, không theo roster hiện tại.
- Cảnh báo nghiệp vụ ở màn cần xử lý; chẩn đoán kỹ thuật chuyển vào Cài đặt.
- Không full-scan toàn Firestore khi mở app; dùng kiểm tra khi ghi, issue store và full audit theo lệnh.

Nghiệm thu: 6 buổi legacy không còn bị báo như lỗi có thể sửa; 3 lệch học sinh được phân loại bằng lịch sử ghi danh.

## Gate 3 - Tài chính

- Chu kỳ lưu `amountDue`; phiếu liên kết chu kỳ và phải bằng đúng `amountDue`.
- Công thức duy nhất: `Phải thu - Đã thu = Còn thu`.
- Công nợ hiển thị gọn `CKn · x/y`; thu xong chuyển sang chu kỳ kế.
- Doanh thu giáo viên dùng snapshot giáo viên/lớp tại thời điểm thu; phần chưa phân bổ được cảnh báo.
- Tiền compact dùng `K/M` và dấu phẩy (`600K`, `1,2M`); form/biên lai dùng số chính xác.

Nghiệm thu: tổng doanh thu giáo viên cộng đúng doanh thu học phí; doanh thu phòng không nhập vào tổng trung tâm.

## Gate 4 - UI desktop/mobile

- Khảo sát: hàng mở chi tiết; bỏ cột Thao tác; sửa/hủy trong modal; cột ngày đủ rộng.
- Sổ điểm: bỏ dòng tổng hợp và 4 chip phân bố; 4 KPI trở thành bộ lọc.
- Tài chính: bỏ cột chu kỳ dư thừa; thao tác nguy hiểm nằm trong modal chi tiết.
- Tab/subtab không rò giữa Thuê phòng và Chuyên cần; không nút/FAB che nội dung.
- Modal/form không tràn ở 390x844 và desktop 1366x768; thông báo là tiếng Việt nghiệp vụ.

Nghiệm thu: click-through toàn bộ tab, KPI, hàng, modal và form; không horizontal overflow, không console error nghiêm trọng.

## Gate 5 - Dữ liệu và phát hành

- Tạo backup mới và migration preview trước mọi sửa dữ liệu lịch sử.
- Preview nêu create/update/skip/conflict, checksum và rollback artifact.
- Chỉ apply đúng phạm vi đã duyệt; chạy lại idempotent không tạo bản ghi trùng.
- Lint, build, contracts, Functions tests, Rules, emulator và smoke desktop/mobile đều đạt.
- Deploy staging từ commit xác định; lưu báo cáo đối soát sau deploy.

## Điều kiện kết thúc
