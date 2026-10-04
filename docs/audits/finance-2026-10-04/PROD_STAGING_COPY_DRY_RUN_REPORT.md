# Báo cáo dry-run production → staging

Ngày 04/10/2026. Kết quả: **inventory/diff chỉ đọc hoàn tất; CHƯA ĐỦ ĐIỀU KIỆN APPLY**.

Follow-up: [diff từng trường, tiền/liên kết và backup](PROD_STAGING_FIELD_DIFF_AND_BACKUP_REPORT.md) đã hoàn tất khảo sát mở rộng và managed export; có ngoại lệ nguồn HS041 và snapshot tháng7 stale. Chưa apply.

Thực thi khoảng 05:17:14–05:19:35 UTC (12:17–12:19 Asia/Saigon). Nguồn `ltnk-prod-20260728`, đích `ltnk-staging-20260715`. Đọc đủ roots/subcollections đã tìm thấy: production 6.463 document, staging 2.030 document. Không ghi, xóa, đổi routing hoặc deploy. Đây là live sequential inventory, không phải snapshot nguyên tử.

## Chênh lệch chính

| Dữ liệu | Prod | Staging | Mới cần xét | Cùng đường dẫn nhưng khác | Chỉ staging |
|---|---:|---:|---:|---:|---:|
| Học sinh (raw docs) |107|86|21|22|0|
| Lớp |11|10|1|7|0|
| Giáo viên |2|2|0|2|0|
| Thỏa thuận học phí |93|0|93|0|0|
| Phiếu thu (raw docs) |194|61|134|59|1|
| Phiếu chi (raw docs) |6|3|3|0|0|
| Tài khoản học phí, gồm subcollections |596|206|390|189|0|
| Kỳ thuê phòng |46|46|0|9|0|
| Phiếu thu thuê phòng |8|4|4|0|0|
| Tổng hợp tháng |28|28|0|2|0|

Kỳ học phí monthly trực tiếp `tuitionAccounts/{studentId}/periods/{periodId}`: **323 production, 0 staging**. Counts là raw Firestore, không phải số học sinh hiển thị/billable hoặc phiếu đã ghi nhận. Không dùng tổng document để suy ra doanh thu hay chất lượng dữ liệu.

## Quyết định chưa được phép tự động

1. Phiếu chỉ staging: `payments/PT-260801-HS004-2LAO`. Phải đối chiếu nội dung/chứng từ, phân loại và quyết định giữ/cách ly; không tự xóa.
2. 59 phiếu cùng đường dẫn khác hash: chưa xem field-level diff, không kết luận toàn bộ chỉ khác metadata hoặc production luôn đúng hơn.
3. 9 rental period khác hash: có lịch sử repair 9 kỳ staging trong baseline. Chưa chứng minh đây chính là các kỳ đó hoặc diff chỉ là status/version. Không ghi đè để vô tình mất repair; cần diff có chứng cứ.
4. Nguồn có `enrollments`114/88, `lessonSessions`3.457/1.165, `scheduleOccurrences`397/130, `tuitionMonthlySnapshots`2/0. Các roots này hiện được script loại mặc định do allowlist sơ bộ; cần bổ sung vào scope nghiệp vụ sau xác minh contract/dependencies, không bỏ sót khi apply.
5. `uniqueKeys`4/0 và `financeReconciliations`2/0 cần phân loại ràng buộc nghiệp vụ hay dữ liệu vận hành/derived; không tự sao chép hoặc bỏ qua.
6. Settings/users/systemHealth/idempotency/audit/import jobs giữ riêng môi trường. Revision chứng từ nằm dưới root nghiệp vụ đã được inventory đệ quy; không đồng nhất revision với audit vận hành.

## Gate còn thiếu

- Snapshot nguồn bất biến, backup staging có khả năng restore.
- Field-level diff các conflict, tổng tiền và parity liên kết; mức cá nhân500k/600k chưa đối chiếu ở lượt này.
- Chính sách dữ liệu cá nhân và xác minh staging jobs/triggers không gây tác động bên ngoài.
- Manifest apply được owner duyệt, phương án cho staging-only và các dependency roots.
- Guard/checkpoint/replay/rollback apply và read-back sau sao chép chưa triển khai/chưa chạy.

**Không apply với bằng chứng hiện tại.** Bước tiếp theo là mở rộng dry-run thành manifest có field-level diff, kiểm tra tổng tiền/liên kết và đề xuất xử lý các conflict trên; chỉ sau đó tạo backup và trình owner duyệt apply.

## Bằng chứng và kiểm tra

- JSON local: `output/audits/prod-staging-copy-2026-10-04/dry-run.json`, chứa path/hash/updateTime, không phải backup. File nằm trong output git-ignore; đường dẫn có ID nghiệp vụ, cần giữ nội bộ.
- Script: `scripts/firebase-standalone/prod-staging-copy-dry-run.mjs`; không có API ghi Firestore.
- Spec/gates: [kế hoạch dry-run](../../specs/PROD_TO_STAGING_DATA_COPY_DRY_RUN_2026_10_04.md).
- `node --check`, `git diff --check`, `npm.cmd run lint`, `npm.cmd run build`: đạt. Build có cảnh báo chunk size/dynamic import đã tồn tại, không deploy.
- Lần chạy sandbox đầu lỗi kết nối `EACCES`; chạy lại với quyền mạng đọc đã hoàn tất exit0. Không dùng dữ liệu lần đọc thất bại để làm báo cáo.

Dry-run không thay đổi UI/code runtime, không sửa bất kỳ tồn tại dữ liệu nguồn nào và không chứng minh Full audit PASS.
