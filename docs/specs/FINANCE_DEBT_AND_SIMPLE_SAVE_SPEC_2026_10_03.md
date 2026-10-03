# SPEC — Công nợ tổng hợp và lưu phiếu đơn giản

Ngày: 03/10/2026 (giờ Việt Nam). Yêu cầu owner đã chốt; **spec để triển khai tiếp, chưa phải chức năng đã phát hành**.

## 1. Phạm vi và ranh giới release

Release hiện tại chỉ sửa giữ người thu khi sửa phiếu và hiển thị đúng tháng học phí trên desktop/mobile. Không đổi luồng tạo phiếu, không tạo bảng công nợ mới, không chuyển nháp cũ thành đã thu, không repair kỳ lệch.

Spec này cụ thể hóa [đề xuất bảng công nợ](FINANCE_DEBT_OVERVIEW_PROPOSAL_2026_10_03.md) và bổ sung luồng vận hành bên dưới. Khi triển khai, spec này ưu tiên cho hành vi UI; [contract direct edit](FINANCE_CONFIRMED_DIRECT_EDIT_CONTRACT_2026_10_03.md) tiếp tục quy định integrity/backend. Không đổi tên action/schema chỉ để đổi chữ trên màn hình.

## 2. Trải nghiệm phiếu thu/chi

### 2.1 Luồng hàng ngày

- Tạo phiếu mới: nhập → **Lưu**. Sau thành công là chứng từ đã ghi nhận, không yêu cầu người dùng lưu nháp rồi duyệt.
- Phiếu đã ghi nhận: mở → **Sửa** → **Lưu**. Không copy phiếu, không đổi mã, không chuyển lại thành nháp, không bắt nhập lý do. Ghi chú tùy chọn.
- Dùng nút Hủy/Đóng để rời form; **Hủy phiếu** là thao tác nghiệp vụ khác và phải có xác nhận rõ. Đóng form không làm hủy chứng từ.
- Phiếu chi thông thường được sửa trực tiếp. Chứng từ chi sinh từ hoàn tiền/đảo hoàn tiền dùng workflow nguồn, không sửa độc lập.
- Không thêm popup xác nhận cho lưu/sửa thường. Khi tiền đã ghi nhận thì lịch sử trước/sau được lưu tự động phía sau, không bắt người dùng giữ bản cũ.

### 2.2 Điều kiện quyền, xác thực và tính nguyên tử

Bỏ bước duyệt **không** bỏ capability/server gates. Người được phép tạo và xác nhận dùng một nút Lưu. Người thiếu quyền không được âm thầm tạo nháp rồi báo thành công; ẩn/disable Lưu và giải thích Chưa được cấp quyền ghi nhận thu/chi. Không tự mở rộng quyền admin khi đổi UI.

Tạo và xác nhận phải hoàn tất atomically: không gửi hai command saveDraft → confirm không có bảo đảm chung. Ưu tiên tái sử dụng action savePayment/saveExpense hiện có nếu server đã hỗ trợ tạo confirmed atomically; kiểm chứng khả năng này trước coding. Nếu thiếu, bổ sung contract có phiên bản, idempotency và tests đồng bộ Functions/bridge/types; không chỉ set status ở client. Không thêm bước bấm cho người dùng.

Code hiện tại đã chọn confirmed khi actor có finance.confirm, ngược lại draft trong savePayment/saveExpense (`functions/src/finance/service.ts`). Vì vậy implementation ưu tiên giữ transaction hiện có, đổi UI/capability gate và kiểm thử mọi nhánh monthly/legacy/expense; không tạo một approval service mới. Với nháp cũ, save lại có expectedVersion dưới quyền confirm là hướng tái sử dụng cần kiểm thử, không tự gắn confirmed ở client.

Mã phiếu/requestId ổn định trong cùng một lần thao tác. Retry cùng payload/version dùng cùng requestId; payload thay đổi sau khi kết quả chưa rõ cần xác minh command cũ trước, không tạo receipt mới hoặc mất định danh retry. expectedVersion bắt buộc khi sửa; không last-write-wins.

### 2.3 Trường và nghiệp vụ sửa

Phiếu thu: ngày thu, số tiền, hình thức, người nộp, người thu, nội dung, ghi chú. Phiếu chi: ngày chi, số tiền, hạng mục, người chi, hình thức, nội dung, ghi chú.

Giữ ID/số phiếu/status/linkage/trường ẩn/created metadata. Người thu cũ phải có option để không mất dữ liệu; giá trị canonical thắng snapshot, giá trị rỗng có chủ ý không bị hồi sinh từ snapshot. Không tự thay người thu bằng giáo viên hiện tại khi sửa.

Sửa số tiền: tính lại đúng kỳ liên quan, số đã đóng/số dư/trạng thái, không ghi vào cả monthly và compatibility cycle. Kỳ đóng/miễn/hủy hoặc chứng từ có dependency hoàn/chuyển/điều chỉnh active phải theo guard hiện có; có thể chặn sửa tiền với thông báo nghiệp vụ, không buộc tạo nháp. Metadata-only sửa vẫn theo contract.

Sửa ngày thu/chi: cập nhật báo cáo tiền thực thu/chi của **cả tháng cũ và mới**, trong cùng transaction như chứng từ và aggregate. Ngày thu không đổi tháng học phí/quy thuộc kỳ. Báo cáo live cập nhật; báo cáo đã chốt theo thời điểm không bị ghi đè ngầm, cần thể hiện trạng thái/chức năng cập nhật bản chốt riêng.

### 2.4 Lưu, lỗi và xác minh

Một lần bấm Lưu, khóa double-submit, hiển thị Đang lưu/Đang xác minh. Chỉ đóng form/toast thành công sau server read-back cùng ID/status/version và dữ liệu vừa sửa. Optimistic row không là bằng chứng cuối.

Lỗi/timeout/read-back chưa chắc chắn: giữ toàn bộ draft trong form, không tạo phiếu nháp persisted; rollback row theo cơ chế hiện có. Thông báo Chưa xác minh được kết quả lưu, cho Thử lại an toàn. Conflict: Dữ liệu đã được cập nhật ở nơi khác, tải lại và so sánh, không tự ghi đè. Khi đóng/reload có nội dung chưa lưu cần cảnh báo mất nội dung; không ngầm submit.

Mọi thành công ghi revision/audit before-after, actor, changedFields, requestId, version trong transaction. FAILED audit theo chính sách bảo vệ PII hiện tại; không hiển thị mã kỹ thuật trong thông báo thường.

## 3. Chuyển khoản thu, hủy và hoàn tiền

- Đổi học sinh hoặc kỳ học phí không nằm trong form Sửa. Dùng action **Chuyển khoản thu**, mô tả rõ Đây là chuyển phân bổ học phí, không phải chuyển khoản ngân hàng.
- Hiện nguồn/đích, số tiền, kỳ/học sinh và ảnh hưởng trước khi xác nhận. Chặn đích không hợp lệ, double allocation, kỳ không đủ điều kiện và dependency chưa xử lý. Không tự đổi payer/collector/cash date để giả lập chuyển.
- Backend hiện có cycle_transfer cho dữ liệu theo buổi; **không mặc định coi là đã hỗ trợ chuyển giữa monthly periods hoặc giữa học sinh**. Hai trường hợp mới phải có contract/domain command riêng được review trước implementation: atomic cập nhật nguồn/đích và ledger phân bổ, version guards, quyền finance.transfer, audit, reversal, read-back; giữ receipt ID và tiền thực thu không tăng/giảm. Không hard-delete hoặc sửa thẳng studentId/tuitionPeriodId.
- Hủy phiếu: popup ghi mã, tiền, tác động kỳ/báo cáo; thực hiện void có audit, không xóa vật lý. Hoàn tiền là thao tác riêng tạo chứng từ/điều chỉnh nguồn theo contract; không sửa tiền phiếu để che hoàn tiền.
- Lý do không bắt buộc cho sửa thường. Chuyển/hủy/hoàn vẫn giữ yêu cầu lý do của workflow hiện tại nếu có; không bỏ guard bằng thay nhãn.

## 4. Bảng công nợ mới

### 4.1 Chế độ và phạm vi

Mặc định **Tổng hợp các kỳ còn thiếu đến [ngày xem]**. Có chế độ **Theo tháng học phí** để giữ nhu cầu xem lịch sử. Không buộc chọn từng tháng để tìm nợ; đổi chế độ không mất lớp/giáo viên/search, giữ month state riêng.

Không tính tháng/kỳ tương lai là nợ. Kỳ hợp lệ đến ngày xem theo engine hiện có, tôn trọng billable/startDate/endDate; waived/cancelled/outside enrollment/thiếu dữ liệu phải tách, không đưa vào tổng chắc chắn. Học sinh đã nghỉ vẫn có khoản hợp lệ trước ngày nghỉ. Không tạo nợ vì điểm danh, vì thiếu thỏa thuận, hoặc nhân học phí hiện tại với số tháng cũ.

Monthly dùng buildTuitionAsOfReport/summarizeTuitionRows và nguồn Firestore đầy đủ; legacy theo engine hiện có, gắn nhãn Kỳ theo buổi, không double-count. Nếu dữ liệu chỉ là cache hoặc chưa tải đủ, hiển thị trạng thái và không gọi thống kê là số liệu đã xác minh.

### 4.2 Thống kê cùng scope

Các thống kê compact theo ngày xem/lớp/giáo viên/search, trước filter trạng thái; số kết quả bảng ghi riêng sau filter trạng thái:

1. Học sinh còn thiếu (unique studentId).
2. Kỳ còn thiếu: số chưa đóng và đóng một phần; ghi riêng số đóng một phần.
3. Còn phải thu: tổng balance hợp lệ của các kỳ đó.
4. Quá hạn: số kỳ và số tiền, là tập con của còn phải thu.
5. Cần kiểm tra: số học sinh/kỳ thiếu mức học phí, lệch phiếu/kỳ hoặc lịch sử chưa xác minh. Không cộng thêm tiền review vào nợ chắc chắn; vẫn cho thấy phạm vi khoản chưa xác minh.

### 4.3 Nội dung bảng

| Cột tổng hợp | Hiển thị |
| --- | --- |
| Học sinh | Tên và mã, click chi tiết như hiện tại |
| Lớp | Lớp hoặc Chưa có lớp |
| Kỳ còn thiếu | `3 kỳ · T7, T8, T9/2026`; nếu nhiều năm ghi năm không mơ hồ |
| Còn phải thu | Tổng thiếu hợp lệ, số tiền chính xác |
| Quá hạn | Số kỳ và tiền quá hạn |
| Hạn sớm nhất | Hạn kỳ còn thiếu sớm nhất hoặc Chưa có hạn |
| Cần kiểm tra | Badge/lý do, không hòa vào trạng thái đã đóng |
| Thao tác | Thu học phí, Xem các kỳ, Xem phiếu thu theo quyền |

Chuỗi kỳ thấy ngay trên hàng; tối đa 3 kỳ đầu và +N kỳ, expand tại hàng để xem toàn bộ, không phải đổi tháng. Chi tiết một dòng/kỳ: Tháng học phí, Khoảng thời gian, Phải thu, Đã đóng, Còn thiếu, Hạn, Trạng thái, Phiếu liên quan, Thao tác. Mỗi kỳ đến hạn thiếu được đếm riêng dù cùng tháng; không chỉ đếm unique month.

Mobile dùng card, giữ chuỗi kỳ/tổng thiếu/quá hạn và đủ actions; không ép 12 cột tháng. Desktop dùng DataTable làm chính, không KPI oversized. Tái sử dụng UI hiện có theo toan-nk-ui.

Sort mặc định ưu tiên quá hạn → hạn sớm → số tiền còn thiếu → mã HS; review có filter riêng. Search không query Firestore cho từng cell. Nhóm/memo bằng Map studentId một lần cho mỗi snapshot/filter.

### 4.4 Thu từ bảng

Thu học phí mở bộ chọn kỳ cụ thể của học sinh, gợi ý kỳ đến hạn sớm nhất và số còn thiếu. Hiển thị tháng + khoảng ngày. Người dùng chọn kỳ, nhập/chỉnh tiền và **Lưu** ngay. Không lấy tổng nhiều kỳ đưa vào một phiếu gắn một kỳ; thu nhiều kỳ là scope riêng. Cho phép chọn kỳ lịch sử đủ điều kiện không buộc đổi tháng màn hình, giữ server validation và policy thu thêm hiện có.

Export tổng hợp/chi tiết cùng ngày chốt/filter; số tiền đúng VND, phone giữ string; review đánh dấu rõ, không xuất thành nợ chắc chắn. Empty ghi Không có khoản còn thiếu trong phạm vi này; tải lỗi ghi Không tải được dữ liệu, không hiển thị giả là không có nợ.

## 5. Phiếu nháp cũ

Nhóm **Phiếu chưa xác nhận** trong màn Phiếu thu/Phiếu chi, badge số lượng. Không cộng thực thu/chi hoặc đã đóng. Không bulk tự confirm; không auto sửa kỳ paid lệch khi phát hành UI.

Mở phiếu để đối chiếu chứng từ; người có quyền có thao tác rõ **Ghi nhận đã thu/đã chi** sau khi xác minh. Giữ ID/version và cập nhật aggregate/audit atomically. Không yêu cầu tạo lại phiếu. Chưa xác minh thì giữ nguyên; phiếu sai dùng Hủy phiếu có xác nhận. Nhóm này xử lý tồn lịch sử, không phải bước duyệt bắt buộc cho phiếu mới.

Kỳ lệch 600.000đ đang audit cần owner đối chiếu sao kê/biên nhận và kỳ thực sự đóng, xem [báo cáo](../audits/finance-2026-10-03/MAPPING_FIX_AND_VOUCHER_REVIEW.md). Phát hành spec hoặc UI không là quyền repair.

## 6. Quy ước chữ trên UI

Nút Sửa/Lưu, không direct edit/confirmed; trạng thái Đã ghi nhận/Phiếu chưa xác nhận/Đã hủy. Kỳ: Chưa đóng/Đóng một phần/Đã đóng đủ, Quá hạn/Cần kiểm tra là thuộc tính riêng. Phiếu confirmed không đồng nghĩa kỳ đủ tiền.

Ngày thu/Ngày chi; Tháng thu tiền khác Tháng học phí; cột chứa tháng không gọi Số buổi. Thay Thành tiền bằng Phải thu/Đã đóng/Còn thiếu phù hợp từng cột cố định. Thuật ngữ chi tiết theo bảng đề xuất; key/action backend vẫn giữ tên kỹ thuật trong code/log.

## 7. Acceptance và bằng chứng

| ID | Ca bắt buộc | Kết quả cần chứng minh |
| --- | --- | --- |
| SAVE-01 | Tạo thu và chi mới | Một lần Lưu, confirmed same ID, không draft persisted/duyệt riêng; receipt+aggregate+audit atomic |
| SAVE-02 | Sửa thu/chi đã ghi nhận | Same ID/status; lý do không bắt buộc; hidden fields và người thu cũ giữ đúng |
| SAVE-03 | Đổi số tiền/ngày khác tháng | Kỳ đúng, cash old/new months đúng, attribution không đổi; dependency guards |
| SAVE-04 | Double click, abort, timeout trước/sau commit, read-back lỗi | Không trùng phiếu/revision/audit thành công; giữ form/retry identity; không false success |
| SAVE-05 | Conflict/thiếu quyền/khóa staging/cache-only | Từ chối an toàn, FAILED evidence phù hợp; giữ nội dung, không tự tạo nháp |
| MOVE-01 | Chuyển nguồn/đích, invalid/dependency/conflict/replay/reversal | Atomic allocation, không đổi tổng cash, không sửa linkage từ form thường |
| VOID-01 | Hủy và hoàn | Xác nhận rõ, audit/aggregate/read-back đúng; không hard-delete |
| OLD-01 | Nháp cũ và kỳ paid lệch | Không tự confirm; nhóm riêng; chứng từ + quyền trước ghi nhận/repair |
| DEBT-01 | Nhiều kỳ/tháng/năm, partial, quá hạn, cùng tháng nhiều kỳ | Chuỗi kỳ đúng, counts theo kỳ; tổng nhóm bằng chi tiết |
| DEBT-02 | Future/start/end/inactive/waived/cancelled/missing agreement/monthly+legacy | Không nợ giả, không đếm trùng; review rõ |
| DEBT-03 | Search/lớp/giáo viên/status/mode/export | Scope nhất quán, không cần click từng tháng, cash != tuition month |
| UI-01 | Desktop/mobile/empty/error | Đủ action, không overflow, labels nghiệp vụ, không false zero |
| PERF-01 | Data hiện tại và fixture 10x, 3 lần cold/warm | Ghi rows/device/viewport/network/tool; p50/p95 render/filter, reads và bundle, không lấy tool latency làm UI latency |

Mục tiêu ban đầu PERF-01: filter/group không phát sinh network query mới; trên máy test thống nhất warm filter p95 <=200ms và không long task >200ms do grouping. Cold/network ghi baseline và ngưỡng trước pilot, không tuyên bố PASS khi chưa đo. Fixture test lớn ở local/emulator, không tạo dữ liệu thật production.

Mỗi ca lưu evidence action/payload sanitized, before-after, version/audit/read-back và layer. Unit/service/emulator/browser là các lớp khác nhau. Gating staging fixture monthly + cleanup + khóa lại theo runbook. Lint/build bắt buộc; không deploy toàn bộ thay đổi chỉ vì spec đã chốt. Release theo giai đoạn: (1) UI labels/one-save + nháp cũ, (2) bảng tổng hợp/chi tiết/export, (3) mở rộng chuyển khoản thu có contract riêng. Mỗi giai đoạn có staging evidence và owner authorization deploy.
