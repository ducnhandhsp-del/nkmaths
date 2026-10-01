# Tuition legacy cycle archive — 2026-10-01

## Mục tiêu

Kỳ học phí theo tháng là nguồn công nợ và phân bổ phiếu thu mới. Cycle điểm danh cũ được giữ để truy nguyên lịch sử nhưng không được dùng để tạo công nợ hoặc thu mới khi học sinh đã có kỳ tháng.

## Quy tắc nhập phiếu

- Form phiếu thu liệt kê mọi học sinh chưa bị tombstone, gồm cả học sinh đã nghỉ để nhập lịch sử.
- Nếu học sinh có ít nhất một kỳ tháng, form luôn dùng `tuitionPeriodId` và cho chọn mọi kỳ chưa bị huỷ: chưa thu, thu một phần, đã đủ, kỳ cũ và kỳ có nhiều phiếu.
- Ngày thu độc lập với khoảng kỳ dịch vụ. Số tiền là số người dùng nhập, không tự lấy 600.000đ làm chuẩn và không giới hạn theo số buổi.
- Nhánh `tuitionCycleId` chỉ còn compatibility cho học sinh chưa có kỳ tháng; cycle đã archive bị từ chối cho phiếu mới.

## Quy tắc archive cycle

- Không xoá cycle và không sửa phiếu thu, điều chỉnh hoặc số tiền lịch sử.
- Cycle được đánh dấu `historicalOnly: true`, `archiveState: archived`, kèm batch, lý do và thời điểm archive.
- Cycle của học sinh đã có kỳ tháng được archive.
- Học sinh chỉ còn cycle được archive khi cycle không còn số dư; nếu còn số dư thì đưa vào `blocked` để rà soát riêng.
- Apply bắt buộc production lock, dry-run hash không đổi, backup Firestore trong 24 giờ và parity số lượng/tổng tiền/digest phiếu thu.

## Kiểm tra sau apply

- Tất cả target cycle có marker archive.
- Không có phiếu thu bị xoá hoặc thay đổi.
- Không thay đổi tổng số phiếu và tổng tiền confirmed.
- Học sinh có kỳ tháng không còn hiển thị công nợ từ cycle cũ.
