# Spec gọn — Thống nhất cách tính học phí

Ngày: 02/10/2026. Trạng thái: đã triển khai phần tính toán đọc chung và guard ghi; chưa thay đổi dữ liệu production.

## 1. Mục tiêu và phạm vi

Cùng học sinh, kỳ, phạm vi lọc và ngày chốt phải cho cùng số tiền/trạng thái ở Học phí, Dashboard, Báo cáo, Học sinh, Lớp, Giáo viên và modal chi tiết/thu tiền.

Giữ bố cục và thao tác hiện tại. Không refactor rộng, không đổi schema nếu chưa cần, không thêm bước duyệt phiếu/chốt công nợ. Parent Portal tách riêng sau khi xác minh đường chạy production. Không sửa lịch sử, archive thêm cycle hay deploy trong bước viết spec.

## 2. Quy tắc chuẩn

- Ngày nghiệp vụ: múi giờ Asia/Ho_Chi_Minh; ngày chốt bao gồm cả ngày được chọn. Khoảng dịch vụ là `[periodStart, periodEndExclusive)`.
- Tháng nghiệp vụ: dùng metadata tháng/năm trên kỳ; thiếu metadata mới suy từ ngày cuối dịch vụ. Kỳ 15/06–14/07 thuộc T7. Ngày thu độc lập với tháng nghiệp vụ.
- Mức cá nhân ưu tiên mức lớp khi tạo kỳ. Kỳ đã tồn tại giữ mức đã ghi nhận; đổi mức hiện tại không tự tính lại kỳ cũ. Không fallback 600.000đ cho kỳ monthly.
- `actualReceived`: tổng phiếu thu hợp lệ theo ngày thu trong phạm vi chọn. Hoàn tiền được trình bày riêng; thu ròng = thực thu − hoàn ròng. Bao gồm tiền thu trước cho kỳ tương lai.
- `amountDue`: `max(0, originalAmountDue + tổng điều chỉnh có hiệu lực đến ngày chốt)`.
- `netAllocated`: tổng phiếu thu hợp lệ gắn đúng học sinh/kỳ đến ngày chốt − hoàn tiền + đảo hoàn tiền có hiệu lực đến ngày chốt.
- `outstanding`: `max(0, amountDue − netAllocated)` theo từng kỳ rồi cộng. Công nợ chỉ gồm kỳ đã bắt đầu; kỳ tương lai chưa thành nợ.
- `overpaymentAmount`: `max(0, netAllocated − amountDue)` theo từng kỳ. Hiển thị riêng; không tự bù sang kỳ khác.
- `overdue`: kỳ đã bắt đầu, còn nợ và ngày chốt >= `dueDate`; thiếu dueDate dùng periodEndExclusive. Hiện kỳ được tạo với dueDate = periodEndExclusive.
- `status`: giữ cancelled/waived/reviewRequired hợp lệ; còn lại paid nếu số dư bằng 0, upcoming nếu chưa bắt đầu và còn số dư, overdue nếu qua hạn, partial nếu netAllocated > 0, còn lại unpaid. Thu dư là paid kèm số dư có, không mất thông tin.
- Học sinh nghỉ vẫn giữ khoản nợ hợp lệ trước ngày nghỉ; không sinh nghĩa vụ mới ngoài thời gian học. Kỳ cắt ngang ngày nghỉ cần xác định mức cuối kỳ theo thỏa thuận, không tự chia tiền theo buổi/ngày.
- Thu nhiều lần và mọi số tiền nguyên dương được phép. Kỳ còn nợ mặc định đúng remainingAmount; kỳ đã đủ để trống tiền. Không effect mức lớp/cá nhân nào ghi đè tiền thu bổ sung.

### Nguồn monthly/legacy

Quyết định theo từng học sinh. Có kỳ monthly chưa cancelled thì dùng monthly cho công nợ hiện hành; không cộng cycle lần nữa. Cycle archived/historicalOnly chỉ là lịch sử. Legacy-only chưa archive giữ quy tắc hiện hành và được nhận diện riêng. Nếu chỉ còn kỳ cancelled hoặc cycle archived thì không tự tái tạo công nợ legacy; đưa vào nhóm thiếu dữ liệu cần kiểm tra.

### Phạm vi và lịch sử

“Công nợ T7” lọc theo tháng nghiệp vụ; “Công nợ đến hôm nay” cộng mọi kỳ đã bắt đầu. Hai tổng khác phạm vi được phép khác nhau và phải có nhãn rõ. “Học phí phải thu theo kỳ” không được gọi là doanh thu dịch vụ đã thực hiện theo ngày.

Báo cáo ngày chốt không được lấy snapshot hiện tại thay cho lịch sử. Phải xét cả thời điểm hủy phiếu/đảo chứng từ khi tái dựng lịch sử; thiếu dữ liệu thời điểm thì báo thiếu lịch sử, không khẳng định parity. Thay đổi trạng thái nghỉ học hiện tại không tự xóa công nợ lịch sử.

Đề xuất áp dụng khi fix: phiếu thu/hoàn tiền mới chỉ có ngày <= hôm nay; thu trước vẫn ghi ngày thực nhận và gắn kỳ tương lai. Adjustment có hiệu lực tương lai chưa hỗ trợ trong đợt này: chặn tạo mới; dữ liệu tương lai đã tồn tại phải xuất audit riêng, không tự sửa.

## 3. Nguồn tính và patch tối thiểu

- `src/monthlyTuitionReporting.ts`: mở rộng bộ tính thuần theo học sinh/kỳ/ngày chốt; trả số tiền, trạng thái, thu dư và cờ thiếu dữ liệu. Tái sử dụng phép tính số dư/trạng thái; không duy trì công thức riêng trong từng màn.
- `src/monthlyTuition.ts`: giữ helper ngày/tháng kỳ; trạng thái dùng kết quả tiền chuẩn của bộ tính chung.
- `functions/src/finance/service.ts`, `monthlyTuition.ts`: giữ quyền ghi, validation, transaction và idempotency. Backend và frontend phải đạt cùng fixture tiền/trạng thái; không xây service mới chỉ để thay cấu trúc.
- Không bắt đầu bằng việc thay tất cả lời gọi getTuitionAccountState: chỉ thay nhánh tính học phí monthly thực sự được sử dụng; giữ phần attendance/history cần thiết.

| Màn | Thay đổi tối thiểu |
|---|---|
| Học phí | Số dư/trạng thái và nút thu theo kỳ được chọn; không lấy latest receipt làm đại diện ngầm |
| Dashboard | Resolver theo từng học sinh; tổng tiền và số học sinh dùng cùng tập dữ liệu, kể cả nợ hợp lệ của HS nghỉ |
| Báo cáo | Thực thu theo ngày thu; nghĩa vụ theo kỳ; công nợ theo ngày chốt; lịch sử cycle được ghi nhãn riêng |
| Học sinh/Lớp/Giáo viên | Badge và số HS còn nợ lấy bộ tính chung; “có thu trong tháng” không đồng nghĩa “đã trả đủ” |
| Modal | Chi tiết khớp bảng; cho chọn kỳ cũ/đã đủ, HS nghỉ; giữ context kỳ và quy tắc mặc định tiền |

## 4. Reconcile chỉ đọc

Đối chiếu mỗi `studentId + tuitionPeriodId`: phiếu hợp lệ, tổng thu, refund/reversal, adjustment, balance và trạng thái tính lại. Kiểm tra liên kết thiếu/sai, snapshot lệch, refund vượt phiếu, thu dư, ngày tương lai và khả năng cộng trùng legacy.

Tách chênh lệch thật khỏi chênh lệch do phạm vi/ngày chốt. HS045 là ngoại lệ lịch sử đã biết, vẫn ghi trong báo cáo; không tự gắn kỳ. Không dùng số lượng 323/159/172 làm hằng số nghiệm thu vì production tiếp tục phát sinh giao dịch.

Không auto-repair. Nếu cần sửa production: lập dry-run với diff cụ thể, backup, apply idempotent được duyệt và parity riêng.

## 5. Thứ tự triển khai

1. Tạo fixture tái hiện chênh lệch và bộ tính đọc chung; chạy reconcile read-only.
2. Vá các màn theo bảng trên; giữ nguyên UI hiện có.
3. Trong transaction thêm phiếu monthly, tính tổng đã thu từ phiếu hợp lệ, không ưu tiên snapshot cũ; thêm guard ngày tương lai và đối chiếu refund/adjustment liên quan.
4. Regression, lint/build, báo cáo diff và giới hạn đã kiểm chứng; chỉ đề xuất deploy khi đạt gate.

## 6. Nghiệm thu bắt buộc

- 500.000đ cá nhân, lớp 600.000đ; bắt đầu 10/08; kỳ 15/06–14/07 thuộc T7.
- Phiếu tháng 8 gắn kỳ T6/T7; thu trước kỳ tương lai không sinh công nợ hiện tại.
- Kỳ còn thiếu, đã đủ, thu nhiều lần, thu dư; nhập số tiền bất kỳ; hai phiếu đồng thời và retry cùng request không ghi trùng.
- Refund/đảo refund, adjustment; ngày chốt trước/sau hiệu lực; phiếu bị hủy sau ngày chốt.
- HS nghỉ còn nợ, HS nghỉ nhập lịch sử; kỳ cuối được điều chỉnh; monthly + legacy, legacy-only, cancelled-only, HS045.
- Cùng fixture/phạm vi/ngày chốt: tiền và trạng thái giữa các màn chênh lệch 0. Kiểm tra rõ dueDate và ngày Việt Nam tại ranh giới ngày.
- Chạy regression finance liên quan, `npm.cmd run lint`, `npm.cmd run build` và kiểm tra Functions nếu có thay đổi backend.
- Không thêm quy trình duyệt/chốt; không thay số tiền/ngày/mã phiếu/liên kết lịch sử ngoài migration riêng được duyệt. Reconcile không ghi dữ liệu.

Release gate: không còn lỗi sai tiền/sai liên kết đã tái hiện trong phạm vi; kiểm thử đạt và các chênh lệch audit được giải thích. Không dùng portal chưa xác minh để kết luận chặn toàn bộ admin app.
