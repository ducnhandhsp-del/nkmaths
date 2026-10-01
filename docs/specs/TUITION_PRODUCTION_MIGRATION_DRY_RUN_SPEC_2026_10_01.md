# Spec — Dry-run migration học phí production

Ngày: 01/10/2026  
Trạng thái: **dry-run đã đạt điều kiện tạo apply manifest; chưa apply**

## Mục tiêu

Chuẩn bị dữ liệu production từ mô hình cycle cũ sang mức theo lớp, mức cá nhân và kỳ học phí neo theo ngày bắt đầu học. Dry-run phải cho phép đối soát trước, giữ nguyên toàn bộ phiếu thu/cycle lịch sử và không tự suy diễn một khoản nợ mới.

## Lệnh

```powershell
npm.cmd run tuition:migration:dry-run
```

Mặc định đọc project production `ltnk-prod-20260728`, thời điểm đối chiếu `2026-10-01` và tạo:

- `docs/audits/TUITION_MIGRATION_PRODUCTION_DRY_RUN_2026-10-01.json`
- `docs/audits/TUITION_MIGRATION_PRODUCTION_DRY_RUN_2026-10-01.md`

Có thể chạy lại bằng biến môi trường `MIGRATION_PROJECT`, `MIGRATION_AS_OF` và `MIGRATION_OUTPUT`. Lệnh chỉ đọc Firestore, không cần mở khóa ghi và không có nhánh apply.

## Quy tắc lập kế hoạch

### Mức theo lớp

1. Giữ mức đã cấu hình ở `classes.defaultTuition` nếu có.
2. Nếu lớp chưa có mức, đề xuất mode của `amountDue/adjustedAmountDue` trong cycle lịch sử.
3. Các amount khác mode được liệt kê là outlier; không tự ép về 600.000đ.

### Mức cá nhân

Cycle có `adjustmentType`/`adjustmentSource = legacy_manual` và mức cuối 500.000đ được đưa vào `personalRateProposals` với cờ `preserved: true`. Đây là 18 học sinh cũ theo quyết định của owner, không phải lỗi dữ liệu để sửa. Dry-run giữ 500.000đ đúng kỳ lịch sử; các amount lệch khác cũng được giữ ở đúng `legacyCycleOverride`, không tạo bước duyệt riêng.

### Thỏa thuận và kỳ ngày

Mỗi học sinh có ngày bắt đầu và mức lớp đề xuất sẽ có một `agreementPlan` chỉ trong report. Các kỳ được sinh theo ngày bắt đầu, lặp theo tháng và hạ ngày cuối tháng khi cần. Kỳ có metadata legacy T6/T7 từ các candidate mapping để truy nguyên. Amount của cycle cũ được áp vào đúng ordinal kỳ tương ứng dưới dạng `legacyCycleOverride`, không làm thay đổi agreement tương lai.

Các outlier lịch sử (gồm 18 trường hợp 500.000đ) được giữ theo từng kỳ bằng `legacyCycleOverride`; không có bước duyệt phiếu trong UI và không ép mức hiện tại của học sinh về 600.000đ. Kỳ trong report chưa phải kỳ đã ghi vào Firestore.

Học sinh được owner xác nhận đã nộp đủ và nghỉ học được đánh dấu `closed_paid_no_current_debt`. Nhóm này giữ phiếu lịch sử, không sinh agreement/kỳ/công nợ mới.

### Candidate mapping phiếu cũ

Mapping được thử theo thứ tự:

1. `thangHP/namHP` hoặc `tuitionMonth/tuitionYear` vào kỳ có `periodStart` cùng tháng/năm.
2. `tuitionCycleOrdinal` hoặc ordinal lấy từ `tuitionCycleId`.
3. Ngày thu chỉ là fallback để review, không phải nguồn sự thật.

Phiếu tháng 8 có metadata T7/2026 được đưa vào `priorityAugustT7` và được manifest chấp nhận mapping theo kỳ T7. Không có phiếu nào được thêm `tuitionPeriodId` trong dry-run.

## Đối soát bắt buộc trước apply

Report phải chứng minh:

- tổng số phiếu còn hiệu lực không đổi;
- tổng tiền phiếu legacy = tổng candidate mapping + tổng chưa map;
- 33 phiếu tháng 8/T7 nằm trong danh sách ưu tiên và đã có quyết định mapping trong manifest;
- toàn bộ lịch sử payments/cycles không bị ghi/xóa;
- plan hash thay đổi nếu roster, mức, ngày bắt đầu, kỳ hoặc mapping thay đổi.

Apply được thực hiện bằng lệnh guarded riêng; bắt buộc có backup, khóa ghi, idempotency, plan hash và parity sau apply. Không được dùng report này để tự động sửa amount/ngày thu/trạng thái lịch sử.

## Kết quả production lần đầu

- 98 học sinh, 81 active, 183 cycle cũ; lần chạy đầu có 170 phiếu, sau đó production phát sinh thêm 2 phiếu trước cutover.
- Đề xuất 93 thỏa thuận, 323 kỳ ngày.
- Bản chốt có 171/172 phiếu có kỳ ứng viên; 1 phiếu thuộc nhóm đã nộp đủ và nghỉ nên được loại khỏi công nợ mới.
- 33 phiếu tháng 8/T7 được tách riêng và đã có quyết định mapping; metadata thực tế là T7/2026.
- Tổng phiếu còn hiệu lực 104.150.000đ; parity tiền đạt.
- `unresolved=0`, `amountParity=true`, `noHistoricalWrites=true`; trạng thái plan: `ready_for_apply_manifest`.
