# Diff từng trường, đối chiếu tiền/liên kết và backup staging

Ngày 04/10/2026. **Đã hoàn tất field diff và backup; chưa duyệt/apply sao chép. Không kết luận dữ liệu nguồn sạch.**

Follow-up đã xác minh bằng transaction production: [điều tra HS041 và chênh lệch tháng 7](HS041_AND_JULY_FINANCE_INVESTIGATION.md). Có bằng chứng lỗi lọc draft trong tooling migration; 9 phiếu nhập sau giải thích đủ chênh6,6triệu của snapshot cũ. Chưa repair/rebuild.

## Bằng chứng

Đọc trực tiếp 05:22:42–05:25:08 UTC: production6.463/staging2.030 documents, toàn roots/subcollections tìm thấy. Đây là sequential live capture, không phải snapshot nguồn nguyên tử. Không ghi production/staging, không đổi routing hoặc deploy. Chỉ tạo backup trong bucket staging theo yêu cầu owner.

- `output/audits/prod-staging-copy-2026-10-04/field-snapshot.private.json`: full values phục vụ diff, **có dữ liệu cá nhân**, git-ignore, giữ nội bộ. SHA256 `ee682d4385dfc07a7818215ece2d920239fe54de37c534077cb14f239978d253`.
- `output/audits/prod-staging-copy-2026-10-04/field-diff-and-reconciliation.private.json`: 300 conflict documents; trường thiếu phân biệt với null, arrays diff nguyên mảng. SHA256 `d95e56fbf633b06c94b9c1836a3c6063c911ac2c26e62c148e304b915f9abfa8`.
- 108 documents chỉ staging trên toàn inventory, gồm audit/idempotency/import jobs; không phải108 chứng từ và không có lệnh xóa.
- Công cụ: `prod-staging-copy-dry-run.mjs`, `analyze-copy-preview.mjs`. Không có API ghi Firestore.

## Tiền theo ngày giao dịch, chỉ trạng thái đã ghi nhận

| Tháng thu | Prod: số phiếu / tiền | Staging: số phiếu / tiền |
|---|---:|---:|
|06/2026|3 /2.100.000đ|3 /2.100.000đ|
|07/2026|66 /41.200.000đ|57 /34.600.000đ|
|08/2026|64 /38.550.000đ|0 /0đ|
|09/2026|52 /31.100.000đ|0 /0đ|
|10/2026|6 /3.600.000đ|0 /0đ|
|Tổng|191 /116.550.000đ|60 /36.700.000đ|

Prod còn2 phiếu nháp tổng1.200.000đ và1 phiếu hủy600.000đ, không cộng thực thu. Staging1 phiếu hủy600.000đ, không cộng. Phiếu chi đã ghi nhận prod6/6.095.000đ, staging3/2.663.000đ. Đây là tổng raw receipts/expenses, không tổng hợp thêm điều chỉnh hoàn tiền hoặc thuê phòng.

Thu thuê phòng: prod8 phiếu/4.380.000đ; staging4/1.740.000đ. Kiểm tra46 rental periods mỗi môi trường theo confirmed collection: số đã thu và số dư khớp các phiếu trong phạm vi đã kiểm tra.

## Đối chiếu học phí và liên kết

Prod323 monthly periods; staging0. Prod71 kỳ mức gốc500k (45 kỳ đủ theo phiếu),245 kỳ mức gốc600k (124 kỳ đủ theo phiếu);7 kỳ mức khác, không ép về600k. Frozen amount được giữ, không thay bằng học phí lớp. 322/323 kỳ khớp amountPaid/balance theo phiếu đã ghi nhận và refundedAmount lưu trên kỳ.

**Ngoại lệ nguồn cần đối chiếu:** `tuitionAccounts/HS041/periods/period-2026-08-29`: amountDue600k, amountPaid600k, balance0, statuspaid; phiếu `PT-260809-HS041-MS3M`600k vẫn draft/version1. Tổng phiếu đã ghi nhận của kỳ0, balance tính theo phiếu600k. Không có quyền tự confirm/void/repair production trong task này. Đây là lỗi nguồn có sẵn, không phải do copy.

**Snapshot báo cáo cũ:** `monthlySummaries/2026-07-finance` paymentTotal34.600.000đ, còn receipts theo paidDate41.200.000đ, chênh6.600.000đ. Snapshot tháng6 khớp. Không coi snapshot cũ là source of truth; cần rebuild staging riêng sau copy được duyệt, production không sửa.

Không thấy thiếu student/class/period/cycle ở payments production trong các trường được kiểm tra. Staging có1 phiếu confirmed thiếu period/cycle: `payments/PT-260728-HS062-CHB7`; prod đã có mapping mới trong nhóm59 conflict. Staging có occurrence `occurrence-733b4faeee83d57fff3d642d` tham chiếu `classes/S6CLASS`, `teachers/S6TEACHER` không tồn tại; không thấy lỗi tương ứng tại production trong kiểm tra explicit references/roster.

Giới hạn: chưa tái dựng độc lập chuỗi refund/reversal, kiểm thử đầy đủ cycles lịch sử/chuyên cần hoặc xác minh chứng từ ngân hàng; rental check chỉ cộng confirmed transactionTypecollection. Không gọi đây là full finance audit PASS.

## Phương án xử lý xung đột chốt để trình duyệt

| Nhóm | Bằng chứng | Phương án đề xuất cho manifest, chưa apply |
|---|---|---|
|59 phiếu thu cùngID|Khác tuitionPeriodId/path59; tuitionMonth và snapshot57; metadata migration; không khác amount/status/paidDate trong nhóm|Lấy **trọn document prod và dependencies**, giữID/version; không merge trường staging cũ vào mapping monthly. Mang revisions nghiệp vụ cùng scope.|
|189 account/cycle docs khác|Prod có archive/historicalOnly và account snapshot mới|Lấy cùng bộ prod; không hồi sinh cycle cũ bằng merge. Không dùng cycles archived tính nợ tháng.|
|22 HS,7 lớp,4 enrollment,2 GV|Có thay lớp/trạng thái/ngày/mức/note/schedule cùng metadata|Lấy prod tại mốc duyệt; không tự chọn staging chỉ vì updatedAt mới hơn. Giữ trường ẩn theo snapshot đầy đủ.|
|2 assessment|ChỉupdatedAt/updatedBy|Copy nguyên snapshot nguồn nếu scope nguồn đã duyệt; không sửa kết quả/roster giả.|
|4 rental periods đã paid trên prod|Có4 phiếu thêm, amounts780k/720k/540k/600k; staging có markerrepair03/10|Lấy cả period+payment+receiptunique key của prod. Không giữ overdue staging khi phiếu thật prod đã trả đủ. Archive bằng backup, không xóa lịch sử repair audit.|
|5 rental periods còn unpaid trên prod|Stagingoverdue/version2 và updatedBycontrolledrepair; produnpaid/version1|Chế độ **sao chép nguyên trạng prod**: nhận trạng thái/version nguồn, ghi ngoại lệ overdue vào audit. Không trộn repair vào bản sao rồi gọi là parity. Nếu muốn normalized overdue, cần repair staging riêng sau copy và nghiệm thu riêng.|
|Phiếu chỉ staging `PT-260801-HS004-2LAO`|Note/voidReasonT10QA, đãvoided/version3,600k|Giữ như chứng từ QA đã hủy, loại khỏi parity bộ nghiệp vụ theo manifest rõ; không xác nhận lại/không xóa.|
|Occurrence chỉ staging tham chiếuS6 fixtures đã mất|2 orphanreferences|Giữ backup, đề xuất cách ly khỏi scope nghiệp vụ; không tự sửa tham chiếu hoặc hard-delete. Cách ly cần quyết định và cơ chế cụ thể trước apply.|
|Derived summaries/snapshots|Snapshot tháng7 stale|Không nhận snapshot cũ như báo cáo đã khớp. Lưu evidence nguồn; rebuild staging theo command/runbook riêng sau copy được duyệt; so sánh receipts/balance cùng scope.|
|4 `uniqueKeys/rentalReceipt_*`|entityId trỏ đúng4 rentalPayments mới|Bổ sung dependency allowlist **chỉ4 keys này** để tránh phá uniqueness. Không chép mọi uniqueKeys hoặc idempotencyKeys.|
|Settings/users/audit/idempotency/health/jobs|Khác môi trường/quyền/routing|Giữ staging, không overwrite; audit copy mới phải có batch/source/hash riêng.|
|KỳHS041 lệch phiếu nháp|Nguồn có drift600k|Giữ nguyên evidence, không tự repair. Chưa cho phép công bố COPY/DATA PASS; cần owner chọn copy nguyên trạng có ngoại lệ được ký nhận hay xử lý chứng từ theo taskrepair riêng.|

Không dùng timestamp mới hơn của repair staging làm quy tắc thắng mặc định. Copy exact source có thể giảm version của document staging; chỉ được làm như restore có backup và updateTime/hash guard, không thông qua thao tác sửa thường.

## Backup đã tạo và xác minh

Runbook `node scripts/firebase-ready/managed-backup.mjs staging --report output/audits/prod-staging-copy-2026-10-04/managed-backup.json`.

- URI `gs://ltnk-staging-20260715-firestore-backup/ready-20261004T0522`.
- Operation `ASA4NTU3M2UwNTViNWEtZGUyOC1kZWI0LWY5YzEtNzVjNjQ1MGEkGnNlbmlsZXBpcAkKMxI`.
- Kiểm tra độc lập bằng operationsdescribe: **done=true, SUCCESSFUL**, 2.030 document, kết thúc05:23:03.086988UTC.
- Bucket có14objects/1.619.227bytes, overall metadata và all_kinds metadata cùng12 data shards.
- Overall metadata generation`1791091383057491`, CRC32C`Nj1f1w==`, MD5`9EYBs48LPIUkAd3jkadktg==`. Đây là checksum metadata object, không phải hash toàn backup.
- globalWriteLocked=true lúc runbook preflight và lúc capture staging. Không mở khóa để backup.
- **Restore drill chưa chạy**; không khẳng định backup đã kiểm thử khôi phục. Backup freshness/updateTime cần kiểm tra lại trước apply.

## Gate còn lại trước duyệt sao chép

1. Chấp thuận scope và phương án từng nhóm ở trên, đặc biệt5rentalunpaid, stagedQAorphan và nguồnHS041.
2. Chốt masking/safety jobs môi trường; code không có onDocument triggers trong index đã xem, nhưng live Functions/jobs chưa inventory đủ. Month-end job có routing gate; không suy ra mọi live job đều an toàn.
3. Restore drill vào môi trường cô lập; không restore lên prod hoặc đích staging đang dùng để kiểm thử backup.
4. Snapshot nguồn nhất quán hoặc kiểm tra guard đầy đủ; artifacts JSON chuẩn hóa phục vụ phân tích, **không phải serializer Firestore để restore/apply**. Timestamp/reference/bytes phải giữ kiểu chuẩn trong snapshot apply.
5. Manifest apply chi tiết gồmID/action/hash/updateTime, dependencies, ngoại lệ và rollback được owner duyệt. Chưa có manifest apply đã duyệt hay công cụapply trong task này.

Lint/build, syntax check2scripts, diffcheck: đạt. Không đổi UI hoặc runtime code. Backup hoàn tất không là quyền apply.
