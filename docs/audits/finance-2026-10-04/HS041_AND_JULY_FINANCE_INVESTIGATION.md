# Điều tra HS041 và chênh lệch báo cáo tháng7

Ngày04/10/2026. **Kết quả: xác minh được bất nhất HS041 và giải thích đủ chênh lệch6,6triệu của snapshot tháng7. Chỉ điều tra, chưa sửa dữ liệu.**

## 1. Phạm vi và bằng chứng

Firestore production `ltnk-prod-20260728`, transaction `{readOnly:true}`, hoàn tất `2026-10-04T05:35:49.824Z` (12:35:49 Asia/Saigon). Đọc kỳ/thỏa thuận/phiếuHS041, các paymentsHS041, cycles, revisions, audit exactentityId, báo cáo tháng7, toàn bộ phiếu theo paidDate tháng7 và financeAdjustments. Không confirm, void, repair, rebuild, copy, thay routing hoặc deploy.

Artifact nội bộ: `output/audits/finance-2026-10-04/hs041-july-investigation.private.json`, SHA256`7cabad7c41476918e086577b3b1fe7a53bb6ebde935248562a87b7bcfd1e1ba6`. ChứaPII, git-ignore. Công cụ: `scripts/firebase-standalone/investigate-hs041-july.mjs`.

Đối chiếu thêm artifact migration01/10 và source công cụ tương ứng. Chứng cứ database được phân biệt với suy luận từ source; không coi source hiện tại là bằng chứng binary Functions production.

## 2. HS041 — số dư kỳ cộng nhầm phiếu nháp trong migration

Học sinhHS041, Đinh Nhi Như Ý, lớp11A. Kỳ `tuitionAccounts/HS041/periods/period-2026-08-29`, khoảng **29/08/2026 đến trước29/09/2026**, mức600.000đ. Metadata tháng học phí hiện làT9/2026, nguồn`period_end_exclusive`; không gọi đây là tháng thu8 hoặc suy ra phân bổ đúng chỉ từ tiêu đề phiếu.

| Thuộc tính | Kỳ | Phiếu `PT-260809-HS041-MS3M` |
|---|---|---|
| Số tiền |amountDue600.000đ|amount600.000đ|
| Ghi nhận thu |amountPaid600.000đ|statusdraft|
| Số dư/trạng thái |balance0/statuspaid|documentSnapshot.statusdraft|
| Liên kết |agreement`migration-HS041-2026-06-29`|tuitionPeriodId`period-2026-08-29`, cyclecũ`cycle-002`|
| Version |1|1|
| Ngày thu ghi trên phiếu |Không dùng ngày thu làm ngày bắt đầu kỳ|09/08/2026|
| paidAt/confirmedAt |Không phải chứng từ|paidAtnull; confirmedAt không có trường|

Phương thức ghi trên phiếu:bank; người thuNguyễn Thị Kiên; note rỗng. Tên người nộp/description không chứng minh đã nhận tiền thực tế. Cycle002 lưu lịch sử códraftPaymentId trỏ chính phiếu, statusnot_due và historicalOnlytrue; không phải cycle đã xác nhận thu.

Audit exactentityId: **1 log** `finance.savePayment`, SUCCESS, version0→1, `2026-08-09T08:03:21.668Z`. Revisions: **0**. Không thấy confirm trong kết quảquery; đây là thành công lưu phiếu, không bằng chứng chuyển nháp thành đã nhận tiền. Không có financeAdjustments trong collection ở thời điểm kiểm tra.

Theo contract hiện hành: chỉ phiếu confirmed (hoặc legacy thiếustatus được contract chấp nhận) cộng thực thu. Kỳ này có confirmed receipt total0, refundedAmount0, adjustmentTotal0. **Theo chứng từ hiện lưu, số dư tính lại600.000đ**, không phải0. Điều này chưa chứng minh học sinh thực tế chưa nộp: còn cần sao kê/biên nhận.

### Timeline và nguyên nhân có bằng chứng

1. 09/08: tạo phiếu draft600k và cycle002 draftPaymentId; audit savePaymentSUCCESS.
2. Manifest dry-run migration01/10 đưa chính phiếu vào mappingstatusproposed, method`legacy_tuition_month_metadata`, candidate`period-2026-08-29`, amount600k.
3. Artifactapply01/10 ghi applied/writePerformedtrue, appliedAt`2026-10-01T10:13:28.609Z`; planHash`d5771dfed82c6036f0d47d805593c86dd57000e33b8e88e867c486f9209089e0`, **trùng migrationPlanHash live** của kỳ/phiếu.
4. Source `tuitionMigrationDryRunProduction.cjs`: paymentIsVoided chỉ kiểm statusvoided; vòng mapping bỏ duy nhấtphiếuvoided; biếnconfirmedPayments cũng lấy `!paymentIsVoided` (dòng305). Draft vì vậy không bị loại.
5. Source `tuitionMigrationApplyProduction.cjs`: guard cũng chỉ loạivoided; mapping.amount được cộng vào paidByPeriod rồi tạo amountPaid/balance/statuspaid. **Không có guardconfirmed trước cộng tiền.** Đây là đường xử lý khớp plan và dữ liệu live.
6. Verify/smoke cũ cũng đặt tênliveConfirmed nhưng lọc`!voided`, nên có thể báo parity đạt trên cùng công thức sai. Kết quả parity cũ không chứng minh loại được nháp.
7. Kỳ tạo bởi`tuition-production-apply`, lần cập nhật metadata bởi`tuition-period-month-migration`; đổi tháng không phảiconfirm phiếu.

Kết luận kỹ thuật: **lỗi lọc trạng thái trong tooling migration/verify là nguyên nhân được source, manifest, planHash và dữ liệu live hỗ trợ**. Không phải bằng chứng thao tác thu tiền mới hay lỗiUI trong lượt kiểm tra này. Không quy lỗi cho `planMonthlyTuitionCutover` mặc định tạoamountPaid0; lỗi nằm công cụ migrationproduction cộng mappings.

### Quyết định nghiệp vụ và phương án đã chuẩn bị

Sau khi hoàn tất điều tra, owner đã xác nhận trong trao đổi ngày 04/10/2026 rằng **HS041 đã nộp 600.000đ**. Đây là căn cứ nghiệp vụ để chuẩn hóa trạng thái của đúng phiếu hiện có; không phải căn cứ để tạo phiếu mới, đổi số tiền, đổi ngày thu hoặc đổi phân bổ kỳ.

Dry-run repair riêng đã xác thực cùng target/version:

- Phiếu `payments/PT-260809-HS041-MS3M`: `draft`, version 1, 600.000đ, ngày thu 09/08/2026, liên kết HS041 và `period-2026-08-29`.
- Kỳ `tuitionAccounts/HS041/periods/period-2026-08-29`: đã đủ 600.000đ, số dư 0, version 1. Aggregate này **không bị ghi lại** trong repair, tránh ghi đè số liệu đúng.
- Repair được phép chỉ đổi `status`/`documentSnapshot.status` sang `confirmed`, gắn thời điểm xác nhận, version và audit; sau đó read-back cả phiếu, kỳ và audit.
- Cash month bị tác động là 08/2026. Preview trước repair là 64 phiếu / 38.550.000đ; sau repair dự kiến 65 phiếu / 39.150.000đ. Đây là dự báo, phải query lại ngay trước rebuild.
- Preview không phát hiện snapshot finance tháng 08/2026; rebuild tháng 08 là thao tác tạo snapshot mới qua luồng reports có audit, không sửa tay một ô tổng.

Artifact nội bộ: `output/audits/finance-2026-10-04/hs041-repair-preview.json`.

### Phương án thực thi, chưa ghi production

- Trước mọi repair: sửa/retest lọc trạng thái ở công cụ migration/verify/smoke đểdraft/voided không góp thực thu; không sửa enum/schema hoặc UI.
- Nếu chưa nhận tiền: owner duyệt repairaggregate kỳ theo confirmed receipts; giữ phiếu draft, không xóa lịch sử.
- Nếu đã nhận đúng kỳ: owner đã xác nhận; dùng repair contract có transaction, backup, routing lock, audit và read-back. Không chỉ set status bằng Admin SDK và không tính lại aggregate vốn đã đúng.
- Nếu đã nhận cho kỳ khác: phải xác minh/chuyển phân bổ riêng, không đoán từdescription hoặc legacyMonth8.
- Mỗi phương án cần backup **production** riêng, dry-run exacttarget/version, guard/idempotency/audit/read-back. Backupstaging vừa tạo không thay backupproduction.

## 3. Báo cáo tháng7 — snapshot cũ chưa bao gồm9 phiếu nhập sau

Document `monthlySummaries/2026-07-finance`:57phiếu/34.600.000đ, rebuiltAt`2026-07-28T13:51:20.700Z` (20:51:20 ngày28/7), rebuiltByreport-repair, sourcefirebase-live. UpdateTime cuối`2026-07-28T14:48:35.417Z` không thay đổi số liệu trong snapshot hiện tại; không coi labelsourcefirebase-live là đảm bảo realtime.

Query live paidDate từ01/07 đến trước01/08, lọcstatusconfirmed theo contract: **66phiếu/41.200.000đ**. Chênh **9phiếu/6.600.000đ**. Không phải lệch do lấy tháng học phí, thuê phòng hay nhápHS041: đây là cùng trụcpaidDate tháng7. HS041draft cópaidDate09/08 nên không góp chênh tháng7.

### Danh sách9phiếu giải thích đủ chênh lệch

Ngày tạo dưới đây lấycreatedAt, trình bàyUTC để giữ đúng bằng chứng; ngày thu là ngày nghiệp vụ trên phiếu. Mã phiếu/ngày tạo có thể khác ngày thu hợp lệ, không tự đổipaidDate theo mãphiếu.

| ID phiếu | HS | Ngày thu | Tiền | Tạo documentUTC |
|---|---|---|---:|---|
|PT-260730-HS025-Y5PJ|HS025|10/07/2026|600.000đ|30/07 16:19:25|
|PT-260730-HS065-2TDC|HS065|30/07/2026|600.000đ|30/07 14:03:04|
|PT-260730-HS067-1AG7|HS067|29/07/2026|1.200.000đ|30/07 13:33:53|
|PT-260730-HS073-J1ZK|HS073|29/07/2026|600.000đ|30/07 14:15:40|
|PT-260730-HS085-1V68|HS085|29/07/2026|1.200.000đ|30/07 13:34:18|
|PT-260801-HS027-AZC1|HS027|31/07/2026|600.000đ|01/08 16:04:45|
|PT-260801-HS034-C0X0|HS034|31/07/2026|600.000đ|01/08 16:05:32|
|PT-260809-HS026-EP7Z|HS026|20/07/2026|600.000đ|09/08 00:29:10|
|PT-261003-HS076-U5B2|HS076|26/07/2026|600.000đ|03/10 03:51:02|
|**Tổng**|||**6.600.000đ**||

Kiểm chứng:

- 57phiếu confirmed hiện có vớicreatedAt≤rebuiltAt cộng đúng34.600.000đ.
- Cả9phiếu trên được tạo saurebuiltAt, tổng đúng6.600.000đ.
- So với stagingcapture trước đó:57phiếu chung không đổiamount/paidDate/status;9phiếu extra giải thích đủtổng. Staging không phải bản membership lịch sử của snapshot; bằng chứng thời giancreatedAt bổ sung cho so sánh này.
- QueryauditentityId2026-07 có5lầnrebuildSUCCESS, lần mới nhất cùng ngày28/7; không thấy rebuild mới hơn trong kết quảquery.
- Không có financeAdjustments hiện tại để tạo nhánh refund/reversal chênh trong scopequery này.

**Kết luận:** snapshot đúng với tập57phiếu trước mốcbuild theo dữ liệu đang lưu, nhưng đã cũ so với66phiếu hiện tại. Không có bằng chứng9phiếu là trùng/gian lận/chưa nhận tiền chỉ từ thời gian nhập sau. Có5phiếuconfirmed legacy không cóconfirmedAt riêng; status vẫn là căn cứ contract, cần chứng từ nếu muốn audit tiền thực tế.

Hai phiếu1.200.000đ và phiếuHS076 có tháng/kỳ khác ngày thu cần giữ nguyên khi rebuildcash; không tự sửa phân bổ trong task này. Báo cáo học phí/kỳ là trục riêng, không lấytuitionMonth để loại khỏithángthu7.

### Hướng xử lý báo cáo, chưa thực hiện

1. Duyệt rebuild tháng07/2026 theo paidDate và trạng thái chuẩn, dự kiếnpaymentCount66/paymentTotal41.200.000đ tại mốcquery. Kiểm tra lại nguồn/version ngay trước chạy vì số liệu có thể đổi.
2. Dùngreportscommand cóaudit và read-back, không chỉ gánpaymentTotal thủ công. RebuildMonthlySummaries hiện tạo4domain tháng tương ứng: dry-run phải ghi tác động training/operations/scores, không gọi mutation đó là chỉ sửa1ôfinance.
3. Theo dõi freshness/invalidation khi tạo/sửa/hủy/confirm phiếu hoặc nhập ngược ngày về tháng cũ. Cần test cảcreate/confirm/void/refund và ngày qua tháng; không chỉ testsupdatePayment.
4. Verify mới phải đối chiếu snapshot với query cùngscope thay vì chỉ thấysourcefirebase-live hoặc comparing2snapshot cùng stale.

## 4. Trạng thái bàn giao

| Hạng mục | Kết quả |
|---|---|
|Live read-only và đối chiếu2vấn đề|Đạt trong scope nêu trên|
|Giải thích chênh6,6triệu bằngID/số tiền/thời gian|Đạt|
|HS041rootcause tooling migration|Có bằng chứngsource/manifest/hash/live|
|Chứng từ thực nhận600kHS041|Chưa có|
|Sửa tooling/repairHS041/rebuildprod|Chưa thực hiện, chưa được yêu cầu|
|Fullfinancialaudit, cleanup/copyPASS|Không tuyên bố|

Chỉ thêm script điều tra và tài liệu; không đổi UI hoặc code runtime. Syntax check, lint (tsc) và build đều đạt. Cảnh báo build về chunk size và static/dynamic import đã tồn tại.
