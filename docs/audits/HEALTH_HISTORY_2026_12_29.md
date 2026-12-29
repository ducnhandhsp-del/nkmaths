# NK Manager — Ngoại lệ lịch sử của kiểm tra dữ liệu ngày 29/12/2026

Áp dụng cho công cụ audit trên nhánh release/student-360-v1-2 từ nền f2ab75d. Chỉ đọc Firestore. Không thay đổi cách ứng dụng tính công nợ, chuyên cần, Student 360 hay báo cáo tháng. Các lượt ngoài đăng ký vẫn có thể bị bỏ qua trong báo cáo lịch sử.

## Phạm vi đã đối chiếu

| Phát hiện gốc | Lượt | Lý do giữ nguyên dữ liệu |
|---|---:|---|
| CORE lệch ngày chuyển | 28 | Giữ mốc chuyển đã kiểm tra với đăng ký và lịch sử lớp. |
| CORE ngoài đăng ký | 24 | 23 lượt không có đăng ký hiệu lực, 1 lượt ở lớp thứ ba. Không đủ căn cứ đổi ngày hoặc tự gán học bù. |
| CORE lệch lớp lịch sử nhập | 7 | Chủ lớp xác nhận lớp đúng từ đầu trong quyết định đăng ký V2. Giữ điểm danh lịch sử sau hiệu chỉnh lớp. |
| A08-2 khác mức phí thỏa thuận | 2 | Hai kỳ cũ có số phải thu bằng tiền xác nhận và số dư bằng 0. Không thay giá kỳ cũ. |
| A09-2 thiếu lịch sử điều chỉnh | 3 | Có ghi chú xác nhận, mức gốc bằng phải thu, điều chỉnh bằng 0 và thu đủ. Không tạo bút toán giả. |
| A08-3 lệch trạng thái lưu | 1 | Kỳ 16/08 đến trước 16/09 có nhãn unpaid nhưng đã quá hạn. Chủ lớp duyệt tiếp tục thu 500.000 đồng. Không miễn nợ. |

Nguồn đối chiếu nội bộ gồm 01 Học sinh, 02 Đăng ký, 03 Kỳ học phí và 07 Ngoài đăng ký, Duyệt học phí đợt 4 trong 10_DU_LIEU_APP, quyết định đăng ký V2 ngày 13/12 và hồ sơ duyệt tháng 10. 52 lượt nghiêm trọng khớp 52 dòng theo mã buổi, mã học sinh, ngày, lớp, hình thức và trạng thái. Bản chi tiết và JSON có định danh chỉ lưu trong output ngoài Git.

## Kiểm tra và bảo trì

- `npm.cmd run audit:health -- --project production` trả mã 0 khi không còn phát hiện ngoài các ngoại lệ đã nhận diện. Ngày 29/12 có 65 ngoại lệ và không còn mục mới.
- `npm.cmd run audit:health -- --project production --strict` bỏ phân loại, trả mã 2 cho 52 CRITICAL và 13 WARNING gốc. Dùng lệnh này khi cần kiểm tra toàn bộ lịch sử hoặc yêu cầu dữ liệu gốc sạch.
- `npm.cmd run audit:health -- --project production --include-rental` vẫn trả mã 2 với 41 CRITICAL và 1 WARNING ở Thuê phòng. Có thể kết hợp với --strict.
- JSON lưu số gốc trong raw, chi tiết đã phân loại trong exceptions và các mục cần xử lý trong issues. Tổng hợp công nợ 7 tháng khớp trước và sau phân loại.
- Chỉ dự án Production được áp dụng danh sách cố định. Mỗi dấu SHA-256 dùng tối đa một lần, bao gồm phát hiện gốc và dữ liệu truy vấn liên quan. Điểm danh gắn với buổi và các đợt đăng ký. Kỳ phí gắn với thỏa thuận, điều chỉnh, phiếu thu và hoàn tiền. Dữ liệu đổi mà lỗi còn tồn tại thì phải báo lại. Lỗi đã hết không sinh ngoại lệ.
- Không tự bổ sung dấu từ kết quả chạy. Khi có khác biệt, đối chiếu từng trường với nguồn và quyết định cũ. Nếu cần cập nhật danh sách phải duyệt riêng, kiểm tra lại chế độ strict và hồi quy. Không đưa định danh học sinh vào danh sách công khai.
- Ngoại lệ là quyết định phân loại của audit. Không coi kết quả đã lọc là chứng cứ dữ liệu gốc đã sạch hoặc quyền triển khai.
