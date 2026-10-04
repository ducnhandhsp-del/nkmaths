# SPEC — Đồng bộ UI Học phí và công nợ theo kỳ tháng

> Cập nhật 04/10/2026: owner yêu cầu giữ UI production. Phần bố cục/toolbar/filter mới trong tài liệu này được thay thế bởi [spec giữ UI prod và sửa nghiệp vụ](FINANCE_PRODUCTION_UI_PRESERVATION_AND_WORKFLOW_FIX_SPEC_2026_10_04.md). Không dùng staging đã redesign làm mẫu UI; yêu cầu nghiệp vụ chỉ tiếp tục áp dụng khi không mâu thuẫn spec mới.

Ngày: 03/10/2026. Trạng thái: đề xuất triển khai theo yêu cầu owner; chưa phải bằng chứng đã thực hiện hoặc release PASS.

## 1. Mục tiêu và thứ tự ưu tiên

Giữ UI hiện tại gồm Công nợ / Phiếu thu / Phiếu chi, sidebar, bảng, modal và hành vi mở chi tiết. Sửa nguồn tính công nợ và cách trình bày trong bố cục đó. Không tạo màn tổng hợp mới.

Ưu tiên P0: kỳ tháng, mức riêng, phạm vi số kỳ/tiền/KPI và thu kỳ cũ. P1: toolbar đồng bộ, nhãn rõ, mobile, export và hiệu năng.

Spec này thay thế phần bố cục bảng mới, hiển thị chuỗi kỳ trên hàng và fallback tính nợ theo buổi trong mục 4 của [spec trước](FINANCE_DEBT_AND_SIMPLE_SAVE_SPEC_2026_10_03.md). Giữ nguyên contract Sửa/Lưu, retry, audit, quyền, hủy và hoàn tiền của spec đó. Áp dụng quy tắc kỳ neo ngày tại [monthly agreement spec](TUITION_MONTHLY_AGREEMENT_AND_CASH_LEDGER_SPEC.md), không đổi kỳ thành tháng dương lịch.

## 2. Phát hiện cần khắc phục

- Ảnh staging T9 và T10 cùng 21,2 triệu, 35 học sinh, 37 kỳ. Số giống nhau tự nó không chứng minh lỗi; mã hiện tại gọi nhánh legacy không truyền ngày chốt nên chưa chứng minh lọc lịch sử đúng.
- Nhánh legacy vẫn tạo/đếm kỳ từ attendance; đổi tên cột thành Số kỳ chưa đổi được nghiệp vụ.
- Nhánh monthly hiển thị số kỳ từ toàn bộ kỳ mở nhưng tiền lấy kỳ tháng chọn, có thể lệch phạm vi.
- Nút thu/Zalo bị giới hạn vào tháng hiện tại.
- Toolbar ba tab có chiều cao/vị trí khác nhau; T10/2026 bị cắt; nhãn Tháng không rõ cơ sở thời gian.
- Báo cáo staging trước tuyên bố kỳ không theo buổi và khoản 600.000đ còn lại của HS046 hợp lệ vượt quá bằng chứng. Chỉ giữ kết quả pilot service trong phạm vi đã kiểm thử, chưa chốt audit toàn màn.

## 3. Nguồn dữ liệu và mức học phí

Firestore là nguồn chuẩn. Khoản phải thu của kỳ đã tồn tại lấy snapshot mức đã chốt và điều chỉnh hợp lệ của chính kỳ đó. Agreement có hiệu lực dùng để tạo kỳ mới; không lấy mức agreement hiện tại ghi đè kỳ lịch sử. Backend, adapter, UI và export dùng cùng công thức, không sửa riêng số hiển thị để che dữ liệu lệch.

`amountDue = max(0, originalAmountDue + confirmedAdjustmentTotal)`

`netPaid = confirmedReceiptTotal - confirmedRefundTotal`

`balance = max(0, amountDue - netPaid)`

Sự kiện phải thuộc đúng kỳ và đúng thời điểm báo cáo. Không cộng draft/voided. Nếu netPaid vượt amountDue từ dữ liệu lịch sử, hiển thị cần đối chiếu khoản dư; không tự phân bổ sang kỳ khác.

600.000đ chỉ là gợi ý khi lập thỏa thuận, không là fallback tính nợ. Một phiếu 500.000đ không tự chứng minh kỳ đủ tiền: kỳ mức 500.000đ thu 500.000đ thì đủ; kỳ mức 600.000đ thu 500.000đ thì còn 100.000đ, trừ khi có mức riêng/điều chỉnh được xác minh.

[Spec mức cá nhân](TUITION_PERSONAL_RATE_CORRECTION_SPEC_2026_10_01.md) ghi nhận correction production cho 18 agreement và 71 kỳ. Đây là bằng chứng tài liệu cần đối chiếu read-back hiện tại; không suy ra staging đã có cùng correction. Không mở rộng quy tắc thu dương kỳ nhập học sang engine monthly. Ngoại lệ lịch sử phải giữ nguồn chứng minh và đúng kỳ được duyệt.

Thiếu agreement, kỳ chưa được tạo, mapping không rõ hoặc snapshot lệch: hiện Cần kiểm tra / Chưa thiết lập học phí, không dựng nợ theo học phí lớp hoặc số buổi, không hiển thị Đã đủ chỉ vì không có kỳ.

## 4. Kỳ tháng và phạm vi bộ lọc

Kỳ là khoảng dịch vụ neo ngày, ví dụ 15/06–14/07; định danh bằng tuitionPeriodId. Số kỳ là số ID kỳ hợp lệ còn balance > 0 trong phạm vi, không đếm phiếu thu, số buổi hay distinct tháng. Điểm danh chỉ là tham khảo.

Đề xuất mặc định Công nợ là **Tất cả kỳ còn thiếu**, ngày chốt hôm nay theo Asia/Saigon. Bao gồm kỳ đã bắt đầu đến ngày chốt; kỳ tương lai không vào nợ. Học sinh đã nghỉ vẫn hiện nợ hợp lệ trước ngày nghỉ. Kỳ ngoài thời gian học, miễn/hủy, thiếu căn cứ hoặc reviewRequired không vào nợ chắc chắn.

Giữ bộ chọn tháng, với lựa chọn Tất cả kỳ và các tháng. Khi chọn T9/2026: chỉ lấy kỳ có ngày bắt đầu trong tháng 9; ngày chốt là cuối 30/09/2026. Chọn tháng hiện tại: chốt đến hôm nay. Nhãn phụ nhỏ ghi rõ phạm vi/ngày chốt; chi tiết kỳ luôn có khoảng ngày. Đây là báo cáo tại thời điểm, không dùng số dư hôm nay cho tháng cũ. Không lấy thu tháng 10 để làm giảm nợ tại 30/09.

Nếu lịch sử sửa/hủy không đủ tái dựng thời điểm, gắn Cần kiểm tra lịch sử và tách khoản đó khỏi tổng xác minh; không coi document hiện tại là snapshot lịch sử đã chứng minh. Bộ lọc tháng không được thay đổi việc phân bổ phiếu.

Mọi hàng, Số kỳ, Còn thiếu, trạng thái, KPI công nợ và export dùng chung tập kỳ sau bộ lọc ngày/lớp/tìm kiếm/trạng thái, trước phân trang. Mặc định sort quá hạn trước, sau đó hạn sớm, mã học sinh. Đếm học sinh unique; một học sinh có cả kỳ đến hạn và quá hạn được xuất hiện trong cả hai nhóm, không cộng số học sinh của hai nhóm để ra tổng.

KPI giữ bố cục hiện tại:

- Tổng cần thu = tổng balance kỳ hợp lệ trong phạm vi.
- Đến hạn = phần chưa quá hạn; Quá hạn = phần có ngày chốt >= periodEndExclusive. Tổng cần thu = Đến hạn + Quá hạn.
- Đã thu trong tháng là tiền thực thu theo ngày giao dịch, nhãn ghi rõ tháng; ở Tất cả kỳ dùng tháng hiện tại. KPI này dùng chung lớp/tìm kiếm nhưng không bị filter trạng thái nợ loại mất phiếu đã thu. Không dùng nó làm vế đối soát trực tiếp với nợ.
- Cần kiểm tra hiện bằng chỉ báo compact cạnh bảng/bộ lọc, có số hồ sơ và đường mở danh sách; không giấu khoản chưa xác minh.

## 5. Bố cục và thuật ngữ

Giữ cột Công nợ: Mã HS | Tên học sinh | Lớp | Số kỳ | Còn thiếu | Trạng thái | Thao tác. Số kỳ chỉ hiện N kỳ; bấm số kỳ mở chi tiết có khoảng ngày, mức phải thu, đã đóng, còn thiếu và phiếu liên quan. Tooltip chỉ bổ trợ, mobile phải mở được cùng chi tiết.

Ba tab dùng chung cấu trúc toolbar: hàng tiêu đề/tab/action; hàng filter compact ngay dưới. Dùng cùng khoảng cách, chiều cao control, vị trí đầu hàng; không căn filter lơ lửng giữa màn. Ở desktop 1366px hai hàng có chủ đích và nhất quán; màn rộng có thể gộp nhưng ba tab dùng chung breakpoint. Dùng component hiện có, không sửa UI system toàn app chỉ để xử lý màn này.

- Công nợ: Tất cả kỳ hoặc tháng, Lớp, tìm Học sinh; Lọc thêm chứa trạng thái/giáo viên nếu đã hỗ trợ.
- Phiếu thu: Tháng thu, tìm học sinh/mã phiếu; Lọc thêm chứa Lớp và trạng thái.
- Phiếu chi: Tháng chi, tìm nội dung/mã phiếu; Lọc thêm chứa Người chi, hạng mục và trạng thái.
- Lọc thêm có số bộ lọc đang áp dụng và Xóa lọc; đóng panel không xóa lựa chọn. Mặc định phiếu Đã ghi nhận; Phiếu chưa xác nhận và Đã hủy vẫn truy cập được.
- Đảm bảo đầy đủ T10/2026 và T12/2026, không ép chiều rộng cố định làm cắt chữ. Tìm kiếm đủ đọc, nhãn không phụ thuộc hover.
- Cột Ngày đổi thành Ngày thu / Ngày chi. Phiếu thu giữ Tháng học phí theo kỳ, độc lập Tháng thu.
- Nút Sửa / Lưu, Thu học phí; icon có accessible label và tooltip. Không đưa confirmed, cycle, requestId vào luồng thường.
- Mobile giữ card/actions, filter theo hàng vừa màn, Lọc thêm mở được bằng chạm; không scroll ngang toàn trang, không mất tìm kiếm hay thao tác.

## 6. Thu kỳ cũ và sửa phiếu

Thu học phí có trên mọi khoản hợp lệ còn thiếu, kể cả khi đang xem tháng cũ; quyền và trạng thái ghi quyết định enable, không phải tháng hiện tại. Zalo theo số điện thoại và khoản nợ hiện hành được xác minh, không gửi số dư lịch sử đã được thanh toán sau đó.

Khi mở từ báo cáo lịch sử, tải/read-back kỳ hiện tại trước khi lập phiếu. Nếu kỳ đã thu sau ngày chốt, thông báo Đã thanh toán và cho xem phiếu; không thu trùng từ số dư lịch sử.

Form gợi ý kỳ mở sớm nhất trong phạm vi hàng đang xem, cho chọn kỳ khác của học sinh; hiện khoảng ngày và số dư live. Một phiếu gắn một kỳ; không đưa tổng nhiều kỳ vào một phiếu. Ngày thu mặc định hôm nay, không tự backdate theo tháng filter.

Lưu một bước và Sửa/Lưu cùng ID theo contract trước. Sửa ngày thu cập nhật tháng tiền cũ/mới, giữ kỳ. Sửa tiền cập nhật kỳ và báo cáo atomically. Chuyển học sinh/kỳ dùng Chuyển khoản thu riêng; không mở rộng transfer trong đợt này nếu backend chưa hỗ trợ. Hủy/hoàn dùng workflow riêng.

liveReady, capability, routing và expectedVersion phải được kiểm tra; nút không khả dụng có lý do rõ. Khi lỗi/conflict/timeout giữ draft form, retry identity ổn định, không báo thành công trước read-back. Double-submit/replay không tạo thêm phiếu/audit thành công.

## 7. Dữ liệu cũ và triển khai

1. Inventory chỉ đọc theo môi trường: agreement, kỳ, phiếu, adjustment/refund, kỳ legacy, mức riêng và các liên kết; ghi projectId, thời điểm, version/hash và thiếu dữ liệu.
2. So sánh nhóm 18 mức riêng từ manifest đã duyệt; không đoán danh sách qua số tiền phiếu. Dữ liệu staging thiếu phải có fixture monthly tương ứng trước pilot.
3. Ngừng dùng fallback attendance cho bảng công nợ tháng. Legacy chưa xác minh đưa vào Cần kiểm tra, giữ truy cập lịch sử; không xóa dấu vết hoặc biến mất khỏi báo cáo coverage.
4. Nếu cần sửa dữ liệu: lập dry-run riêng với từng ID, nguồn chứng minh, before/after và tổng ảnh hưởng; backup, version guard, idempotency, read-back, parity tiền và phê duyệt apply theo runbook. Spec này không tự thực hiện repair dữ liệu thật.
5. Sửa selector/adapter/Functions trong phạm vi cần thiết, rồi UI. Nếu đổi contract phải cập nhật types, read/write bridge, backend, importer và tests đồng bộ; ưu tiên schema hiện có.
6. Chạy local/emulator rồi deploy staging theo quy trình, pilot fixture có cleanup và khóa lại. Production là gate riêng sau nghiệm thu.

## 8. Ma trận nghiệm thu

| ID | Ca | Kết quả bắt buộc |
|---|---|---|
| RATE-01 | Mức riêng 500k, thu 500k; kỳ sau | Kỳ đủ, nợ 0; kỳ sau dùng agreement hiệu lực 500k |
| RATE-02 | Mức 600k, thu 500k | Còn 100k; không tự miễn vì có phiếu kỳ nhập học |
| RATE-03 | Đổi mức cho kỳ sau | Kỳ cũ giữ snapshot; kỳ mới đúng mức/ngày hiệu lực |
| DATA-01 | Thiếu agreement, lệch kỳ/phiếu, legacy chưa map | Review rõ, không dựng nợ 600k hoặc từ buổi; coverage không mất hồ sơ |
| PERIOD-01 | Neo ngày 15, cuối tháng 29/30/31, năm nhuận | Khoảng kỳ theo helper chuẩn, không trùng/thiếu ngày |
| PERIOD-02 | Thay đổi attendance | Số kỳ/tiền/trạng thái nợ không đổi |
| TIME-01 | Kỳ tháng 9 còn 500k tại 30/9, thu 5/10 | T9 lịch sử còn 500k; hiện tại 0; tiền thu thuộc T10 |
| TIME-02 | T9/T10 có kỳ khác nhau trong fixture | KPI, hàng, số kỳ đúng expected cụ thể; không chỉ yêu cầu số phải khác |
| SCOPE-01 | Nhiều kỳ, nhiều phiếu/kỳ, lọc lớp/search/trạng thái | Đếm kỳ một lần, tiền và KPI cùng tập; tổng bằng chi tiết và export |
| SCOPE-02 | Trước nhập học, sau nghỉ, future, waived/cancelled/review | Không vào nợ chắc chắn; nợ hợp lệ trước nghỉ vẫn hiện |
| COLLECT-01 | Thu kỳ cũ, kỳ đã đóng sau ngày chốt | Kỳ cũ còn nợ thu được; kỳ đã đóng được chặn thu trùng sau read-back |
| SAVE-01 | Sửa thu/chi cùng ID, đổi ngày qua tháng | Giữ người thu cũ/trường ẩn; kỳ và hai tháng báo cáo đúng |
| SAVE-02 | Conflict, replay, timeout trước/sau commit, read-back lỗi | Form giữ dữ liệu, không trùng chứng từ, không false success |
| GATE-01 | Staging khóa, thiếu quyền, cache-only | Nút/gate server nhất quán, không write trái phép |
| UI-01 | 1366x768, 1440x900, 390x844, 360x800 | Toolbar thống nhất, tháng không cắt, không overflow trang, đủ action/filter |
| UI-02 | Empty/error/loading, tên dài, tháng 10/11/12 | Không false zero; nội dung đọc được, bàn phím/chạm thao tác được |
| EXPORT-01 | Tổng hợp và chi tiết | Cùng filter/ngày chốt, tiền VND chính xác; review riêng, phone string |
| PERF-01 | Dataset thực và fixture 10x, cold/warm | Ghi số bản ghi, thiết bị, network, p50/p95, reads; warm filter p95 <=200ms và không query theo cell |

Đo performance ít nhất 30 thao tác filter warm cho mỗi dataset; ghi thời gian browser render, không dùng độ trễ tool làm kết quả. Cold load ghi baseline và ngưỡng nghiệm thu trước pilot. Chạy lint/build và regression finance liên quan; không thay toàn bộ tests bằng kiểm tra source text.

## 9. Bằng chứng audit và điều kiện hoàn tất

Mỗi case có ID, layer (unit/emulator/service/browser), môi trường, source commit + dirty diff hash nếu có, bundle/backend hash, fixture/record IDs, input, expected, actual, PASS/FAIL/BLOCKED/NOT_RUN và đường dẫn artifact. Mutation case có before/after/read-back/version/requestId/audit; che PII trong artifact chia sẻ.

Tách kết quả Deploy, Pilot service, UI, Data correctness và Full audit. verified=true của deployment/pilot không đủ để ghi Full audit PASS. Screenshot phải ghi viewport và filter; đối soát số tiền cần dữ liệu gốc bên cạnh ảnh.

Hoàn tất khi tất cả ca bắt buộc đạt, không còn P0/P1; KPI/bảng/export/read-back khớp, staging fixture sạch và khóa lại. Hồ sơ thật chưa rõ vẫn được liệt kê Cần kiểm tra, không được tuyên bố dữ liệu toàn bộ đã đối soát. Nếu còn mobile/export/performance chưa chạy, Full audit là NOT COMPLETE.

Deliverables: bản sửa có diff; evidence ma trận; inventory và danh sách review; báo cáo staging với artifact đúng bản; đề xuất release/rollback. Spec này chưa thay code, chưa sửa Firestore và chưa deploy.
