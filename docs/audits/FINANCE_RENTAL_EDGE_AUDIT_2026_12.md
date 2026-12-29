# Kiểm toán học phí, công nợ, thu chi và thuê phòng · 12/2026

**Phạm vi kiểm chứng** · NK Manager, Firebase Standalone, mức R2. Kiểm tra ngày 28–29/12/2026 trên checkout `codex/firebase-foundation`, nền `43fe78c` cùng thay đổi cục bộ. Checkout có nhiều tệp chưa commit và có thay đổi đồng thời trong lúc kiểm tra. Kết quả chỉ áp dụng cho mã tại máy. Dữ liệu ví dụ dưới đây đều do test tạo.

Đã đối chiếu [README NK_ECOSYSTEM](https://docs.google.com/document/d/19bHh5E2qepxpquzXofTpouIEN6qXadQA/edit), [kiến trúc](https://docs.google.com/document/d/1rZVGHCBSVfEU0QKHHPTUQPUxpxy5JfiH/edit), [ma trận](https://docs.google.com/document/d/1UOh-FNJclDXE08kHJO3tB2_Qn_HT2oBL/edit) và [chuẩn kiểm chứng](https://docs.google.com/document/d/1VMjHPn39LrW4dIGteZl6Vx0B2exjITql/edit). Manager phụ trách A08 học phí, A09 thu chi và công nợ, A10 thuê phòng, A11 báo cáo điều hành. Firestore giữ bản chính. Dùng lại transaction, phiên bản, requestId, lịch sử điều chỉnh và đối soát hiện có. Không thay đổi schema, giao diện, routing, lịch chạy hoặc dữ liệu thật.

## Cơ sở đối chiếu

- Mỗi kỳ thuộc một học sinh. Khóa ghép là `studentId/tuitionPeriodId`. Lấy tiền phải thu gốc cộng các điều chỉnh đã xác nhận có hiệu lực đến ngày chốt. Lấy tổng phiếu hợp lệ trừ hoàn tiền, cộng lại phần đảo hoàn. Nợ và dư là hai phần dương đối dấu của hiệu giữa phải thu và thực nộp ròng. Không bù dư sang kỳ khác.
- Phạm vi công nợ tháng dựa trên ngày **bắt đầu kỳ**. Tháng học phí trên phiếu lấy từ kỳ đã chọn, ưu tiên tháng/năm lưu sẵn, dự phòng bằng ngày dịch vụ cuối cùng. Phiếu cũ dùng `thangHP` và `namHP`. Sổ quỹ dùng **ngày giao dịch**. Một phiếu tháng chỉ có một liên kết kỳ. Thu nhiều kỳ bằng các phiếu riêng hoặc chuyển cả phiếu bằng thao tác sửa hiện có.
- Ngày bắt đầu được tính, ngày kết thúc kỳ được loại trừ. Kỳ đã bắt đầu có thể mang nhãn tháng học phí kế tiếp. Kỳ chưa bắt đầu chưa phát sinh nợ dù đã có tiền thu trước. Quy tắc theo [đặc tả công nợ](../specs/FINANCE_UI_AND_MONTHLY_DEBT_CONSISTENCY_SPEC_2026_10_03.md), [sổ quỹ](../specs/TUITION_MONTHLY_AGREEMENT_AND_CASH_LEDGER_SPEC.md) và [chốt phí thực tế](../specs/FINANCE_ACTUAL_FEE_COLLECTION_SPEC_2026_10_06.md).
- Thuê phòng tính cả ngày thuê cuối cùng. Hai ca nối đuôi được phép. Kỳ đã đóng băng giữ nguyên số buổi và đơn giá theo [đặc tả sửa và kết thúc suất](../specs/RENTAL_EDIT_END_SLOT_SPEC_2026_10_10.md).

## Sai lệch đã xử lý

| Mã | Bằng chứng và tác động | Sửa tại nguồn |
|---|---|---|
| A08-1 | Trong mẫu nghỉ rồi học lại, kỳ bắt đầu sau khi thỏa thuận cũ hết hiệu lực bị cộng thêm 500.000đ. Xác nhận kiểm tra tài khoản còn bị chặn bởi kỳ trước nhập học. | Dùng chung phạm vi ngày học và thỏa thuận. Giữ khoản cũ bắt đầu khi còn hiệu lực, tách kỳ trong khoảng nghỉ để kiểm tra. Kỳ được miễn bằng điều chỉnh vẫn bằng 0. Kiểm tra tài khoản dùng `effectiveUntil` và cùng khoảng ngày trên cả hai phía. |
| A08-2 | Khi tạo kỳ thủ công, form gửi phiên bản thỏa thuận nhưng backend so với phiên bản của kỳ chưa tồn tại. Mã RATE có phần chữ thường còn bị đổi thành chữ hoa. Một kỳ có ID khác vẫn có thể trùng dịch vụ. | Kiểm tra phiên bản trên đúng thỏa thuận, giữ nguyên ID, chuẩn hóa ngày, chặn chồng kỳ và kỳ vượt hạn thỏa thuận. Chặn điều chỉnh làm sống lại kỳ đã hủy. |
| A08-3 | Đúng ngày hết kỳ, một số nhánh ghi vẫn trả về chưa đến hạn. Hoàn hết tiền vẫn có thể bị coi là thu một phần. Đổi mức phải thu sau hoàn có thể cho trạng thái đã đủ khi vẫn còn dư nợ. | Dùng ngày Việt Nam, mốc `periodEndExclusive` và số thu ròng cho trạng thái. Bảo toàn yêu cầu kiểm tra khi thu, sửa, hủy, hoàn và đảo hoàn. Dừng dùng mức cũ tại biên đổi thỏa thuận. |
| A09-1 | Sau khi đảo hoàn, chứng từ gốc còn trong lịch sử làm cho hủy phiếu luôn bị từ chối. Khi số đã thu trên kỳ bị cũ, trừ trực tiếp tiền phiếu còn có thể xóa số thực nộp của phiếu khác. | Chặn khi còn điều chỉnh hiệu lực. Khi hủy phiếu tháng, cộng lại những phiếu còn hiệu lực trong cùng transaction. Vẫn kiểm tra quyền, phiên bản, lý do và replay. |
| A09-2 | Lọc tháng 10 cho bảng 500.000đ nhưng tổng trả về 600.000đ do còn 100.000đ của tháng 9. Thiếu dòng điều chỉnh thay đổi mức phí cũng có thể biến mức cũ thành nợ. | Lọc kỳ trước khi tổng hợp, giữ tra cứu hiện tại cho mọi kỳ. Tách kỳ lệch giữa mức gốc cộng lịch sử và mức hiện lưu khỏi nợ chắc chắn. |
| A10-1 | Hai lịch thứ Ba giao thời hạn từ thứ Tư đến thứ Hai bị báo trùng. Quy tắc không có ngày kết thúc có thể chặn người thuê sau khi suất đã hết hạn. Đối soát cũ chỉ kiểm tra từng quy tắc. | Giới hạn theo thời hạn suất, kiểm tra có ngày đúng thứ trong phần giao và có giao giờ thật. Đối soát kiểm tra cả trong và giữa các suất của tháng, báo `SCHEDULE_CONFLICT`. |
| A10-2 | Rút ngắn suất tới 30/04 rồi tính lại tháng 5 vẫn còn 540.000đ. Tính lại còn ghi đè kỳ đóng băng. Tổng tháng sai vẫn có thể qua đối soát. | Chặn thu theo số liệu đã lỗi thời. Khi tính lại, đưa kỳ hết buổi về 0, bỏ qua kỳ đóng băng, chặn kỳ đã có tiền mà chưa đóng băng. So sánh số buổi, phải thu, đã thu và số dư tháng với các kỳ. Báo `SUMMARY_MISMATCH` hoặc `MISSING_SUMMARY`. |

## Các ca giữ nguyên và điểm cần quyết định

- **Nghỉ giữa kỳ và học lại.** Dùng mô hình [hồ sơ học lại đã xác nhận](SUONG_RESUME_REPAIR_2026_10_14.md) với ngày nhập học gốc, thỏa thuận cũ đã đóng, kỳ nghỉ được miễn và thỏa thuận mới có ngày neo riêng. Không cho phép bật lại trạng thái bằng lưu hồ sơ thông thường. Chưa có căn cứ tự chia phí theo ngày hoặc số buổi, hay tự miễn một khoảng trống không có lịch sử. Kỳ cắt ngang ngày nghỉ còn nghĩa vụ dương được tách kiểm tra.
- **Chuyển lớp và đổi phí.** Kỳ đã có tiền giữ lớp cũ. Mức riêng giữ nguyên. Theo lớp áp dụng từ biên kỳ tiếp theo, không suy mức từ tổng phiếu. Khi lớp hẹn mức mới trong tương lai nhưng hồ sơ chưa có thỏa thuận, nhánh khởi tạo theo lớp có thể áp mức nhập cho cả các kỳ từ ngày nhập học. Cần chốt cách xác định mức cũ và thời điểm khởi tạo trước khi thay quy tắc này. Xem [đặc tả mức cố định](../specs/FIXED_TUITION_RATE_SETTINGS_SPEC_2026_10_09.md) và [khởi tạo](../specs/TUITION_SETUP_COMPLETION_2026_10_14.md).
- **Chốt phí và hủy phiếu.** Chốt phí tạo điều chỉnh riêng. Hủy phiếu thay đổi dòng tiền và số dư theo mức đã chốt. Chưa có quy tắc tự đảo cả mức phí đã chốt hoặc chia một phiếu lẻ cho nhiều kỳ. Phiếu không có liên kết kỳ không tự tất toán chỉ dựa vào nhãn tháng.
- **Lịch sử và giá thuê.** Khi thiếu căn cứ dựng lại phiếu trước sửa, tiếp tục đánh dấu kiểm tra. Sửa lịch thuê vẫn cần tính lại kỳ mở bị ảnh hưởng. Không tự chia đơn giá giữa tháng, hoàn tiền hoặc viết lại kỳ đã đóng băng. Sweep kiểm tra các tháng xuất hiện trong tổng, kỳ hoặc phiếu. Nếu cả ba nguồn cùng thiếu một tháng thì cần chọn tháng đó để đối soát trực tiếp.
- **Giới hạn triển khai.** Việc tính lại khóa kiểm tra có thể làm xác nhận cũ hết hiệu lực nếu thỏa thuận có ngày kết thúc. Truy vấn phiếu khi hủy và đọc thời hạn suất khi kiểm tra xung đột tăng số lượt đọc theo số chứng từ hoặc suất liên quan. Bản vá không sửa hồi tố dữ liệu. Kiểm tra production, xác nhận của chủ lớp và phát hành nằm ngoài đợt này.

## Tệp và bằng chứng

- `functions/src/finance/tuitionPeriodState.ts` dùng chung cho `src/monthlyTuition.ts`, `src/monthlyTuitionReporting.ts`, `src/financeDebtScope.ts`, `functions/src/finance/monthlyTuition.ts`, `service.ts` và `tuitionReviewState.ts`. Các điểm nối là `tuitionAccountReview.ts`, `src/data/adapters/firebase/adminDataBridge.ts` và mốc quá hạn trong `initialTuition.ts`.
- `functions/src/rental/domain.ts`, `service.ts` và `integrity.ts` xử lý giao lịch, thu, tính lại và đối soát. `domain.test.ts` kiểm tra giao theo thứ, giờ và ngày cuối. `endSlot.emulator.ts` dùng suất thứ hai có lịch thật để tránh fixture mồ côi khi xác minh tổng tháng.
- `tests/financeDebtScope.test.ts`, `tests/monthlyTuitionReporting.test.ts` và `tests/tuitionAccountReview.test.ts` kiểm tra số dư, ngày chốt, chuyển năm, nghỉ rồi học lại, năm nhuận, phí cũ, hoàn và đảo hoàn. `tests/appSaveSafety.test.ts` gọi trực tiếp bộ kiểm tra UUID của server để tránh phụ thuộc cách viết biểu thức trong tệp nguồn.
- `tests/firebase/integration/financeRentalEdges.cjs` được nối vào `test:firebase:integration` trong `package.json`. Năm kịch bản dùng project demo riêng, đọc lại tài liệu Firestore sau giao dịch, kể cả hai lần hủy cạnh tranh và replay. Chuyển phiếu 400.000đ từ kỳ tháng 12 sang tháng 1, dời ngày thu từ tháng 2 sang tháng 3, hoàn 100.000đ rồi đảo và hủy phải giữ 300.000đ tháng 2, đưa thu và hoàn ròng tháng 3 về 0.

## Kết quả kiểm chứng

Đã chạy thành công **57/57 tệp `*.test.*`** trong `tests` và `functions/src` trên Node.js 22. Đây là số tệp riêng biệt, chưa bao gồm các kịch bản emulator bổ sung.

| Nhóm | Kết quả | Căn cứ |
|---|---|---|
| Kiểm tra tĩnh và bản dựng | Đạt | `npm.cmd run lint`, `npm.cmd run build` và `npm.cmd run functions:build`. Vite cảnh báo có gói lớn hơn 500 kB sau khi nén mã. |
| Nghiệp vụ và luồng đọc | Đạt | `test:domain`, `test:student360`, `test:firebase:reads` và `test:firebase:contracts`, gồm cả test trong Functions. |
| Firebase Emulator | Đạt trên cổng riêng | Cả hai bộ Rules, Functions, `writeGuards`, khôi phục thuê phòng, tự động hóa tháng và `financeRentalEdges` đều trả mã 0. |
| 12 tệp ngoài các lệnh trên và bộ tích hợp | Đạt | Trạng thái và hiển thị phiếu, lịch sử học phí, hai test thuê phòng, hai hợp đồng admin, ba test CJS, `collectionSettlement` và `onlineExam/security`. |
| Kiểm tra chuyên sâu | Đạt | 5/5 ca mới, 16/16 ca Phase 3, sáu kịch bản emulator trong `functions/src/finance`, kết thúc suất, đối soát thuê phòng qua 102 tháng và xác nhận tài khoản học phí. |

Lệnh `npm.cmd run test:firebase:local` qua phần biên dịch và hợp đồng rồi dừng khi cổng mặc định bị chiếm (`EADDRINUSE`). Đã chạy đủ các bước còn lại của `test:firebase:emulated` trên project demo với các cổng riêng cho Firestore (18374), Auth (19372) và Functions (15376). Ba tệp test có địa chỉ cố định dùng bản sao tạm chỉ chỉnh địa chỉ và đường dẫn import. Các phép kiểm tra giữ nguyên. Lượt chạy cuối hoàn tất với mã 0. Cấu hình Firebase của dự án giữ nguyên.

Các ca chủ động làm sai số dư hoặc tạo lịch trùng phải phát hiện sai lệch. Log `RENTAL_MONTH_DRIFT` trong các ca này là kết quả mong đợi. Các test kiểm tra cả mã lỗi và kết quả đọc lại sau khi sửa dữ liệu giả.
