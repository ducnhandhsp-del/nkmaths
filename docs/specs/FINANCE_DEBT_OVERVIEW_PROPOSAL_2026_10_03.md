# Đề xuất công nợ tổng hợp và thuật ngữ finance

Ngày 03/10/2026. Trạng thái: **đề xuất, chưa triển khai bảng mới hoặc đổi cách tính**.

> Đã cụ thể hóa theo yêu cầu owner trong [spec công nợ và lưu phiếu đơn giản](FINANCE_DEBT_AND_SIMPLE_SAVE_SPEC_2026_10_03.md). Spec mới ưu tiên cho implementation; tài liệu này giữ phân tích/đề xuất ban đầu.

## Mục tiêu và vấn đề hiện tại

Không cần bấm từng tháng để biết một học sinh còn những kỳ nào. Giữ bảng làm trung tâm, thống kê compact, tái sử dụng DataTable/StatusBadge/MoneyText và mobile cards theo `toan-nk-ui`; không tạo UI system mới.

Trong `FinanceTab.tsx`, bảng hiện có Mã HS, Tên học sinh, Lớp, Số buổi, Thành tiền, Trạng thái, Thao tác. Cột Số buổi hiển thị tháng với monthly model nhưng hiển thị chu kỳ/số buổi với dữ liệu cũ. Thành tiền đổi ý nghĩa theo filter (đã thu/cần thu); người dùng khó biết số này thuộc kỳ đang chọn hay tất cả kỳ. Tổng cần thu ở KPI có thể rộng hơn phạm vi bảng theo tháng. Cần ghi rõ phạm vi, không cộng nhầm các nhóm.

## Mặc định đề xuất: Tổng hợp các kỳ còn thiếu đến ngày xem

Hai chế độ cùng màn Công nợ: **Tổng hợp** (mặc định) và **Theo tháng học phí** (giữ cách xem hiện tại). Tổng hợp không bị giới hạn bởi tháng đang chọn ở chế độ Theo tháng. Bộ lọc dùng chung lớp, giáo viên, tìm học sinh; mỗi chế độ giữ lựa chọn riêng.

Thống kê trên bảng, cùng phạm vi lớp/tìm kiếm và ngày chốt:

- Học sinh còn thiếu: số học sinh duy nhất có ít nhất một kỳ đủ điều kiện còn thiếu.
- Kỳ còn thiếu: tổng kỳ chưa đóng và đóng một phần; ghi riêng số kỳ đóng một phần.
- Còn phải thu: tổng số còn thiếu của những kỳ trên.
- Quá hạn: số kỳ quá hạn và số tiền; là **tập con** của còn phải thu, không cộng thêm.
- Cần kiểm tra: số học sinh/kỳ thiếu thông tin hoặc lệch chứng từ; nhóm riêng, không tự coi là đã đóng hay nợ chắc chắn.

KPI cập nhật theo lớp/search nhưng trước filter trạng thái để click trạng thái vẫn có ngữ cảnh; badge kết quả bảng ghi số học sinh sau filter trạng thái. Không trộn toàn trường với lớp đang xem. Không gọi mọi kỳ còn thiếu là quá hạn.

## Bảng tổng hợp theo học sinh

| Cột | Nội dung |
| --- | --- |
| Học sinh | Tên, mã HS; giữ liên kết chi tiết hiện có |
| Lớp | Lớp học; thiếu lớp ghi Chưa có lớp |
| Kỳ còn thiếu | Ví dụ `3 kỳ · T7, T8, T9/2026`; badge riêng Đóng một phần nếu có |
| Còn phải thu | Tổng thiếu đến ngày xem, không dùng nhãn Thành tiền |
| Quá hạn | Số kỳ và tiền quá hạn; không chỉ hiển thị một trạng thái chung |
| Hạn sớm nhất | Hạn thanh toán của kỳ còn thiếu sớm nhất; thiếu hạn ghi Chưa có hạn |
| Cần kiểm tra | Lý do ngắn: Chưa có mức học phí / Phiếu và kỳ chưa khớp |
| Thao tác | Thu học phí, xem các kỳ, xem phiếu thu; giữ kiểm tra quyền |

Các kỳ hiển thị trực tiếp trong ô, không bắt click để biết tháng nào. Nếu dài: hiện 3 kỳ đầu và `+N kỳ`; mở rộng ngay trong hàng để xem đủ khoảng ngày, phải thu, đã đóng, còn thiếu, hạn, trạng thái. Trên mobile hiển thị tên/lớp, tổng thiếu, chuỗi kỳ và action tương ứng, không bảng cuộn ngang lớn.

Thu học phí mở bộ chọn kỳ **cụ thể**, gợi ý kỳ đến hạn sớm nhất, số tiền còn thiếu của kỳ; không đưa tổng nợ nhiều kỳ vào một phiếu gắn một kỳ. Thu nhiều kỳ là workflow riêng, không nằm trong thay đổi này. Cho phép chọn kỳ cũ đủ điều kiện mà không buộc đổi tháng màn hình; không bỏ server gates hoặc giới hạn nghiệp vụ.

## Bảng chi tiết theo kỳ

Một dòng/kỳ: Học sinh, Lớp, Tháng học phí, Thời gian tính học phí, Phải thu, Đã đóng, Còn thiếu, Hạn thanh toán, Trạng thái, Phiếu liên quan, Thao tác. Hiển thị T9/2026 cùng `29/08–28/09` để phân biệt tháng quy thuộc với khoảng ngày. Có thể nhóm theo học sinh; không thêm 12 cột tháng cố định vì nặng mobile và khó xem nhiều năm.

CSV/xuất: cùng filter/ngày chốt, có phiên bản tổng hợp và chi tiết; không xuất PII ngoài nhu cầu nghiệp vụ. Không xuất các khoản chưa xác minh như nợ chắc chắn.

## Thuật ngữ đề xuất (chỉ đổi nhãn hiển thị, không đổi field/key)

| Hiện tại/thuật ngữ kỹ thuật | Nhãn đề xuất | Ghi chú |
| --- | --- | --- |
| Kỳ phí | Tháng học phí | Khi ô chỉ chứa T9/2026; khoảng ngày dùng Thời gian tính học phí |
| Số buổi nhưng ô chứa tháng | Tháng học phí / Tiến độ buổi học | Tách ý nghĩa dữ liệu monthly và chu kỳ cũ |
| Thành tiền | Còn thiếu / Đã đóng | Chọn theo cột cố định, tránh đổi nghĩa ngầm khi filter |
| Đã thu | Đã đóng đủ (kỳ) / Đã xác nhận (phiếu) | Phiếu confirmed không đồng nghĩa kỳ đã đóng đủ |
| Cần thu | Chưa đóng / Đóng một phần | Quá hạn là nhãn bổ sung theo hạn |
| Tổng cần thu | Còn phải thu đến [ngày] | Ghi rõ toàn bộ kỳ đã đến hạn, không chỉ tháng đang xem |
| Thỏa thuận | Mức học phí đã áp dụng | Giữ chữ Thỏa thuận trong hồ sơ nếu có giá trị pháp lý/nghiệp vụ |
| Chu kỳ, CK3 | Kỳ theo buổi 3 | Chỉ với dữ liệu cũ, không áp sang kỳ tháng |
| Legacy | Dữ liệu theo cách tính cũ | Không đưa từ kỹ thuật vào bảng hàng ngày |
| Snapshot | Bản chốt tại [thời điểm] | Phân biệt dữ liệu hiện tại với báo cáo tại thời điểm chốt |
| Reconcile/Đối soát | Kiểm tra khớp phiếu và học phí | Nêu rõ chỉ kiểm tra hay có sửa dữ liệu, không đổi hành vi bằng đổi nhãn |
| liveReady/cache/read-back/version conflict | Đã tải dữ liệu mới / Đang xem dữ liệu lưu tạm / Đang xác minh lưu / Dữ liệu đã được người khác cập nhật | Mã kỹ thuật giữ trong chẩn đoán, không bỏ cảnh báo an toàn |

Các thuật ngữ kỹ thuật ở dòng cuối là quy ước khi gặp, **không khẳng định tất cả đang xuất hiện trên màn Công nợ**. Phiếu thu dùng Ngày thu; phiếu chi dùng Ngày chi thay Ngày. Bộ lọc phiếu thu ghi Tháng thu tiền, bộ lọc công nợ ghi Tháng học phí.

## Dữ liệu và tính đúng

- Dùng report/hàm tổng hợp monthly hiện có (`buildTuitionAsOfReport`, `summarizeTuitionRows`), thêm projection hiển thị, không viết một engine nợ mới. Firestore vẫn nguồn chuẩn; không thêm schema hoặc query từng ô.
- Chốt ngày xem theo ngày nghiệp vụ hiện có. Loại kỳ tương lai, ngoài startDate/endDate, waived/cancelled và khoản không đủ điều kiện billable khỏi tổng cần thu; các ngoại lệ cần kiểm tra được thống kê riêng, không âm thầm bỏ.
- Phiếu nháp/hủy không cộng đã đóng; số tiền hoàn/điều chỉnh theo chuỗi nghiệp vụ hiện có. Kỳ và phiếu lệch phải cảnh báo, không chỉ tin status=paid.
- Không double-count monthly và compatibility cycle. Dữ liệu theo buổi giữ riêng/gắn nhãn cách tính cũ; không tự tạo nợ vì điểm danh hoặc vì chưa có mức học phí.
- Học sinh đã nghỉ vẫn có thể có khoản hợp lệ phát sinh trước ngày nghỉ: không loại tất cả chỉ vì trạng thái hiện tại. Không tạo kỳ sau ngày nghỉ.
- Tính nhóm một lần bằng memo/Map theo studentId, không scan toàn bộ payments cho mỗi cell; không thêm thư viện. Phân trang/sort ưu tiên quá hạn, hạn sớm, tiền còn thiếu; review có nhóm riêng.

## Acceptance trước triển khai/deploy

Fixture nhiều tháng/nhiều năm; kỳ chưa đóng/đóng một phần/đã đủ; thu tháng khác tháng học phí; nháp/hủy; hoàn/điều chỉnh; tháng tương lai; start/end/nghỉ học; thiếu thỏa thuận; monthly + chu kỳ cũ; kỳ lệch. Tổng theo học sinh bằng tổng chi tiết trong cùng scope; KPI/filter/export nhất quán. Desktop/mobile/empty/error/performance và action save/read-back phải có bằng chứng riêng. Không dùng PASS service pilot thay cho UI.

Đề xuất triển khai sau khi duyệt: giai đoạn 1 thống kê tổng hợp + chuỗi kỳ trên hàng; giai đoạn 2 chi tiết mở rộng/export. Sửa hai lỗi mapping là phần code đang thực hiện, không phụ thuộc việc duyệt bảng mới.
