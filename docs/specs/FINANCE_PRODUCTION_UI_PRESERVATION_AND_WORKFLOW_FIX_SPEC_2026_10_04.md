# SPEC — Sửa nghiệp vụ Học phí, giữ giao diện production

Ngày: 04/10/2026, Asia/Saigon. Trạng thái: đặc tả theo yêu cầu owner; chưa phải kết quả triển khai, nghiệm thu hay lệnh deploy production.

## 1. Quyết định sản phẩm

Giao diện production tại https://ltnk-prod-20260728.web.app/app là chuẩn. Giữ bố cục và cách thao tác quen thuộc; chỉ sửa thuật ngữ tại vị trí hiện có và cơ chế xử lý nghiệp vụ phía sau.

Spec này thay thế yêu cầu thiết kế lại bảng, toolbar hai hàng, panel Lọc thêm, hàng export và khối chi tiết mới trong:

- [Spec đồng bộ UI/kỳ tháng 03/10](FINANCE_UI_AND_MONTHLY_DEBT_CONSISTENCY_SPEC_2026_10_03.md).
- [Spec công nợ tổng hợp và lưu đơn giản](FINANCE_DEBT_AND_SIMPLE_SAVE_SPEC_2026_10_03.md).

Giữ các yêu cầu về tính đúng của tiền, mức cá nhân, kỳ tháng, Sửa/Lưu, bảo toàn dữ liệu, quyền, retry và audit nếu không mâu thuẫn với spec này. Staging hiện tại không phải mẫu giao diện để triển khai tiếp.

Baseline tài liệu: [release production](../project/RELEASE_BASELINE_2026_10_03.md), Hosting `dae3c2b`, Functions `327ff54`. Trước triển khai phải xác minh lại source/artifact live; không coi commit ghi trong tài liệu là bằng chứng runtime tuyệt đối.

## 2. Bằng chứng và giới hạn khảo sát

Đã xem trực tiếp Tổng quan, Công nợ và Phiếu thu production ngày 04/10/2026. Công nợ có toolbar gộp tiêu đề, ba tab, tháng, lớp, tìm học sinh, Đối soát và Thêm phiếu thu; tiếp theo là bốn KPI và bảng. Cột Số buổi hiện chứa T10/2026 nên tên và nội dung chưa khớp. Phiếu thu có cột Kỳ phí, bộ lọc Tháng/Lớp/tìm học sinh hoặc phiếu.

Production hiển thị mức 500.000đ cho các hồ sơ như HS046, HS058, HS012. Đây là quan sát UI, không thay thế kiểm tra agreement/snapshot kỳ hoặc chứng từ. Không suy ra mọi phiếu 500.000đ đều đã đủ tiền.

Chưa xác minh đầy đủ Phiếu chi, tất cả form và mobile trong lượt khảo sát này. Phải chụp/ghi nhận các bề mặt đó trước khi sửa. Số liệu staging thiếu agreement/kỳ không dùng để kết luận dữ liệu production hỏng.

## 3. Hợp đồng giữ giao diện

Giữ nguyên sidebar, ba tab Công nợ/Phiếu thu/Phiếu chi, cấu trúc toolbar, thứ tự và vị trí filter, bốn KPI, bảng, phân trang, icon, màu, font, spacing, độ rộng cột và các breakpoint của prod. Giữ hành vi bấm hàng, mở chi tiết, biên lai, modal và mobile card.

Các thay đổi UI được phép trong đợt này:

1. Đổi chữ tại control/cột/trạng thái hiện có theo mục 4.
2. Đổi giá trị trong cột Số kỳ và số liệu KPI theo cùng phạm vi nghiệp vụ.
3. Thêm lựa chọn Tất cả kỳ vào bộ chọn tháng hiện có để xem nợ nhiều kỳ, không tạo control mới.
4. Dùng trạng thái/thông báo lỗi hiện có để giải thích trường hợp thiếu căn cứ hoặc lưu chưa hoàn tất.

Không đưa lại panel Lọc thêm, thanh filter tách riêng, hàng nút export mới, khối chi tiết kỳ chèn vào trang, KPI mới hoặc bố cục mới từ staging. Chức năng đã có trên prod tiếp tục được giữ; yêu cầu export/chi tiết kỳ được kiểm thử qua vị trí hiện có, phần mở rộng chưa có để đợt riêng.

Không phục hồi cả file từ commit cũ hoặc reset worktree để lấy UI: phải tách phần render/style cần khôi phục khỏi sửa lỗi nghiệp vụ, mapping người thu, ngày/kỳ, retry và trường ẩn. Mọi diff ngoài danh sách được phép phải được giải thích trước khi nghiệm thu.

## 4. Thuật ngữ tại vị trí hiện có

| Hiện tại hoặc thuật ngữ kỹ thuật | Nội dung người dùng thấy | Quy tắc |
|---|---|---|
| Số buổi trong bảng công nợ | Số kỳ | Hiện N kỳ còn thiếu trong phạm vi; không chỉ đổi nhãn nhưng giữ giá trị tháng |
| Thành tiền của khoản còn nợ | Còn thiếu | Tiền còn phải thu của cùng tập kỳ; chế độ đã thu dùng nhãn Đã thu nếu cột đổi ý nghĩa |
| Kỳ phí trên phiếu thu | Tháng học phí | Lấy kỳ học phí, giữ khoảng ngày neo ngày trong chi tiết hiện có |
| Ngày trên phiếu thu/chi | Ngày thu / Ngày chi | Ngày giao dịch |
| Tháng trên filter phiếu thu/chi | Tháng thu / Tháng chi | Đổi nhãn/placeholder tại control hiện có, không thêm hàng nhãn |
| direct edit, sửa confirmed, cập nhật thu/chi | Sửa / Lưu | Một thao tác sửa, một lần lưu |
| confirmed, draft, voided | Đã ghi nhận / Chưa xác nhận / Đã hủy | Chỉ đổi hiển thị; giữ enum và contract backend |
| Thu phí | Thu học phí | Giữ icon và vị trí; cập nhật tooltip/accessible label nếu nút chỉ có icon |
| Lỗi version, requestId, routing | Dữ liệu đã thay đổi; vui lòng tải lại / Chưa thể lưu lúc này | Chi tiết kỹ thuật chỉ ở log; giữ nội dung đã nhập |

Không đổi tên trường/API/schema để Việt hóa giao diện. Phiếu đã ghi nhận không có nghĩa kỳ đã đóng đủ. Nội dung khoản chi vẫn bắt buộc khi tạo/sửa; chỉ bỏ yêu cầu lý do sửa thông thường, không bỏ thông tin nghiệp vụ của phiếu.

## 5. Cơ chế công nợ và bộ lọc

Firestore là nguồn chuẩn. Kỳ học phí là kỳ tháng neo ngày theo [contract monthly](TUITION_MONTHLY_AGREEMENT_AND_CASH_LEDGER_SPEC.md), không đổi thành chu kỳ theo số buổi hoặc tự ép về tháng dương lịch.

- Kỳ cũ lấy mức snapshot đã chốt và điều chỉnh hợp lệ; kỳ mới lấy agreement có hiệu lực. Thay mức hiện tại không sửa ngược lịch sử.
- Phải thu = max(0, mức gốc kỳ + điều chỉnh đã ghi nhận). Đã đóng ròng = phiếu thu đã ghi nhận − hoàn tiền đã ghi nhận. Còn thiếu = max(0, phải thu − đã đóng ròng).
- Không cộng phiếu nháp/hủy, không ghi đè mức cá nhân bằng học phí lớp. Kỳ 500k thu 500k: đủ; kỳ 600k thu 500k: thiếu 100k nếu không có điều chỉnh hợp lệ.
- Không tính nợ trước nhập học, sau nghỉ hoặc kỳ chưa bắt đầu. Học sinh đã nghỉ vẫn có thể còn nợ hợp lệ trước ngày nghỉ. Attendance không thay số kỳ hoặc tiền nợ.
- Thiếu agreement/kỳ hoặc liên kết mâu thuẫn: dùng trạng thái Cần kiểm tra và giá trị chưa xác định; không tự dựng nợ 600k, cũng không kết luận Đã đủ.

Mặc định bộ chọn tháng hiện có chọn Tất cả kỳ để đáp ứng yêu cầu theo dõi nợ nhiều kỳ. Đây là thay đổi phạm vi dữ liệu, không phải thay bố cục. Chọn tháng cụ thể lấy kỳ bắt đầu trong tháng đó; ngày chốt là cuối tháng đã qua hoặc hôm nay cho tháng hiện tại. Kỳ tương lai không vào nợ. Không tự xóa bộ lọc khi chuyển tab.

Số kỳ đếm tuitionPeriodId có nợ hợp lệ duy nhất. Một kỳ nhiều phiếu chỉ đếm một lần. Số kỳ, Còn thiếu, trạng thái và ba KPI công nợ lấy cùng tập dữ liệu sau lọc, trước phân trang. Tổng cần thu = Đến hạn + Quá hạn; dùng quy tắc hạn hiện có đã được kiểm chứng, không thay hạn khi đổi nhãn.

KPI Đã thu theo ngày thu, độc lập tháng học phí; tại Tất cả kỳ dùng tháng hiện tại. Đổi nhãn KPI tại chỗ để rõ tháng đang tính. Tổng quan/Báo cáo dùng cùng công thức; số khác nhau do phạm vi phải giải thích được, không buộc các màn luôn bằng số.

Báo cáo tháng cũ phải tái dựng tại ngày chốt. Thu tháng 10 không làm giảm nợ tại 30/9. Nếu thiếu lịch sử để tái dựng, đánh dấu cần kiểm tra, không dùng document hiện tại làm bằng chứng lịch sử. Không tạo revision lịch sử giả để làm báo cáo đạt.

## 6. Sửa và lưu phiếu trong form prod

Giữ modal, vị trí trường và các thao tác mở form hiện tại. Phiếu mới: nhập → Lưu. Phiếu đã ghi nhận: mở → Sửa → Lưu. Thành công giữ cùng ID/mã phiếu; lưu lịch sử trước/sau tự động. Không yêu cầu lưu phiếu cũ, tạo bản sao, chuyển nháp hay chờ duyệt trong thao tác hằng ngày. Ghi chú sửa là tùy chọn.

Sửa tiền cập nhật số đã đóng/còn thiếu và báo cáo liên quan. Sửa ngày thu/chi cập nhật tháng tiền cũ/mới, giữ tháng học phí và liên kết kỳ. Giữ đúng người thu/người chi, kể cả người cũ không còn trong danh sách; giữ trường ẩn và metadata không thuộc form.

Không cho vô tình chuyển học sinh/kỳ trong form sửa thường. Chuyển khoản thu là nghiệp vụ riêng theo contract riêng; không thêm nút/màn chuyển mới trong đợt này khi backend chưa được nghiệm thu. Hủy phiếu vẫn có xác nhận; hoàn tiền dùng thao tác riêng. Phiếu chi tạo từ hoàn tiền theo workflow nguồn.

Nháp cũ giữ nguyên trạng thái và không cộng thực thu/chi. Hiển thị Chưa xác nhận tại vị trí trạng thái/chi tiết hiện có. Chỉ ghi nhận sau đối chiếu chứng từ bằng thao tác hiện có được phân quyền; không tự chuyển toàn bộ nháp khi phát hành.

Thu từ kỳ cũ phải đọc lại số dư server trước khi mở/lưu. Nếu đã thanh toán sau thời điểm báo cáo, ngăn thu trùng và thông báo trong luồng hiện có. Một phiếu gắn một kỳ; không lấy tổng nhiều kỳ tự gắn vào kỳ đầu. Ngày thu mặc định hôm nay. Bảo toàn nghiệp vụ thu bổ sung đang được prod hỗ trợ; số tiền bổ sung phải nhập rõ và qua validation, không tự đề xuất bằng tổng nợ kỳ khác.

## 7. Bảo toàn dữ liệu phía sau một nút Lưu

Tái sử dụng transaction/command hiện có khi đủ contract. Kiểm tra liveReady, quyền, routing và expectedVersion ở cả client/server; người thiếu quyền nhận thông báo rõ, không bị âm thầm lưu thành nháp.

Ghi chứng từ, aggregate kỳ và audit phải nhất quán nguyên tử theo contract. Read-back Firestore server xác nhận ID, trạng thái, version và các trường đã sửa trước khi báo thành công. Optimistic update không phải bằng chứng lưu thành công.

Retry cùng nội dung dùng cùng requestId. Timeout sau commit phải xác minh kết quả cũ trước khi tạo thao tác khác. Double click/replay không tạo phiếu/audit thành công trùng. Conflict/lỗi mạng giữ nội dung form, không ghi đè phiên bản mới. Audit giữ changed fields, version trước/sau và SUCCESS/FAILED phù hợp với kết quả thực tế.

## 8. Triển khai có kiểm soát

1. Ghi nhận artifact prod đang chạy và ảnh baseline desktop/mobile của ba tab, form tạo/sửa, trạng thái rỗng/lỗi. Không thao tác ghi chứng từ thật khi lấy baseline.
2. Lập diff prod ↔ candidate, khôi phục riêng bố cục prod; phân loại từng thay đổi còn lại là thuật ngữ hoặc nghiệp vụ. Giữ nguyên sửa lỗi mapping đã phát hành.
3. Triển khai theo mục 4–7, dùng component hiện có. Không nâng thư viện hoặc refactor module lớn ngoài phạm vi.
4. Chuẩn bị fixture monthly staging: mức500/mức600, nhiều kỳ, partial, lịch sử thu khác tháng, nháp cũ và conflict. Ghi rõ fixture/cleanup; không dùng staging thiếu kỳ để kết luận prod sai.
5. Chạy lint/build, regression đúng phạm vi và pilot browser qua Functions đã deploy staging. Service pilot riêng không thay thế browser save/read-back.
6. Bàn giao ảnh cùng viewport/bộ lọc, diff, ma trận bằng chứng và artifact candidate. Production chỉ phát hành sau khi candidate đạt và có yêu cầu deploy; spec này chưa cấp lệnh sửa dữ liệu hay deploy.

Nếu backend đổi, deploy Functions tương thích trước frontend qua safe wrapper. Nếu chỉ frontend đổi, không deploy Functions không liên quan. Chỉ phát hành các thay đổi thuộc candidate đã kiểm tra; không đưa toàn bộ dirty worktree lên prod mặc định.

Repair dữ liệu thật là kế hoạch riêng: ID cụ thể, chứng từ, dry-run, backup, version guard, idempotency, read-back và parity. UI rollback không khôi phục dữ liệu. Rollback Hosting dùng artifact prod đã xác minh; Functions cần phương án tương thích nếu thay backend.

## 9. Ma trận nghiệm thu bắt buộc

| ID | Kiểm thử | Điều kiện đạt |
|---|---|---|
| UI-01 | So sánh prod/candidate 1366×768 và 1440×900 | Cùng bố cục, vị trí filter/action/KPI/bảng; chỉ khác chữ và giá trị được spec cho phép |
| UI-02 | Mobile 390×844 và 360×800 | Giữ cấu trúc prod, đủ thao tác, không tràn trang/cắt tháng; không thêm panel |
| UI-03 | Mở hàng, biên lai, form tạo/sửa thu/chi | Giữ hành vi prod; Sửa/Lưu rõ, không thêm bước duyệt/lưu nháp |
| RATE-01 | Kỳ500 thu500; kỳ600 thu500 | Lần lượt dư nợ0 và100; giữ mức cá nhân/kỳ cũ sau đổi agreement |
| DEBT-01 | Nhiều kỳ/nhiều phiếu, lọc tháng/lớp/search | Số kỳ unique; bảng/KPI/chi tiết cùng phạm vi; attendance không đổi nợ |
| DEBT-02 | Trước học/sau nghỉ/future/thiếu căn cứ | Không nợ giả hoặc false zero; nợ hợp lệ trước nghỉ được giữ |
| TIME-01 | Kỳ9, thu10; chỉnh ngày qua tháng | Học phí và thực thu đúng trục thời gian; lịch sử thiếu bằng chứng được báo rõ |
| SAVE-01 | Tạo và sửa thu/chi | Một lần Lưu, cùngID khi sửa, snapshot/read-back đúng; không mất người thu/trường ẩn |
| SAVE-02 | Double click/replay/conflict/timeout trước và sau commit | Không trùng, không false success, giữ form và retry identity |
| SAVE-03 | Kỳ cũ đã được thanh toán sau ngày chốt | Read-back chặn thu trùng; phiếu mới không tự backdate |
| GATE-01 | Khóa staging/thiếu quyền/cache-only | Client/server từ chối đúng; không tự tạo nháp hoặc ghi trái phép |
| OLD-01 | Nháp cũ/hủy/hoàn tiền | Không tự xác nhận; hủy cần xác nhận; hoàn theo workflow riêng |
| CROSS-01 | Reload Công nợ/Tổng quan/Báo cáo | Cùng công thức, khác scope có giải thích; Firestore khớp UI và chứng từ |
| PERF-01 | Cùng dataset/thiết bị trước và sau | Không query theo cell; đo warm filter30 lần, p95 ≤200ms và không hồi quy >20% so baseline; ghi cold/network riêng |

Ảnh UI chứng minh bố cục, không chứng minh số dư đúng. Ca ghi phải có input, expected, actual, ID fixture, version trước/sau, read-back, audit và môi trường/source/artifact. Ghi rõ PASS/FAIL/BLOCKED/NOT_RUN theo từng lớp; không lấy verified=true của deploy/service làm Full audit PASS.

Hoàn tất khi UI candidate giữ chuẩn prod, các ca bắt buộc đạt, fixture đã cleanup và staging khóa lại. Bất kỳ đổi bố cục ngoài mục 3 là lỗi nghiệm thu dù tests nghiệp vụ đạt. Hồ sơ thật còn cần đối chiếu phải bàn giao riêng, không tuyên bố toàn bộ dữ liệu đã sạch.

## 10. Deliverables

- Diff code giới hạn theo spec, cùng bảng liệt kê nhãn trước/sau.
- Ảnh prod/candidate cùng viewport và kịch bản; checklist giữ bố cục có kết quả thực tế.
- Ma trận test và bằng chứng Firestore; danh sách tồn tại về dữ liệu tách khỏi lỗi code.
- Báo cáo staging, artifact/hash candidate, kế hoạch deploy/rollback production.

Lượt viết spec này chỉ cập nhật tài liệu; không thay code ứng dụng, không ghi Firestore và không deploy.
