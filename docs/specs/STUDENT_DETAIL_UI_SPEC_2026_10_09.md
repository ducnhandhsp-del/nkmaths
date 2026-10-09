# Spec chi tiết học sinh – thông tin duy nhất, thao tác gọn

Ngày: 09/10/2026. Trạng thái: đặc tả đã chốt để triển khai; chưa sửa UI/deploy trong đợt viết spec.

## 1. Mục tiêu và phạm vi

Tối ưu `StudentDetailModal`: xem nhanh hồ sơ, học tập và học phí; mỗi thông tin có một vị trí chính và một nguồn tính thống nhất. Giữ phong cách production, tận dụng `DetailModal`, Button, StatusBadge và các control hiện có theo `toan-nk-ui`.

Phạm vi là màn chi tiết học sinh và điều hướng từ màn này. Danh sách học sinh, form sửa hồ sơ, nghiệp vụ thu phí và schema Firestore không được đổi ngoài những nối dữ liệu/callback cần thiết. Lớp và giáo viên chỉ được định hướng theo khung chung; triển khai ở đợt riêng.

## 2. Vấn đề hiện tại đã đối chiếu ảnh/code

- Tên/mã/lớp xuất hiện ở đầu màn rồi lặp lại trong hồ sơ hoặc ô thống kê.
- Trạng thái và chuyên cần chiếm ô lớn; chuyên cần tiếp tục xuất hiện thành khối lớn phía dưới.
- Các trường trống vẫn chiếm ô; nhiều khung và tiêu đề làm nội dung dài.
- Facebook và nhận xét luôn mở ô nhập, có nhiều nút Lưu trong màn đọc.
- Lịch sử học phí nằm sâu, dùng description trực tiếp nên có nội dung trống hoặc nhãn kỳ cũ.
- Code tổng tiền hiện lọc theo studentId rồi cộng amount; cần kiểm tra trạng thái phiếu bằng predicate thống nhất, không mặc định nguồn đầu vào đã loại nháp/hủy.
- Callback chuyển lớp có trong component nhưng chưa được nối ở điểm render trong App; khi triển khai cần nối đúng luồng hiện hữu.

## 3. Quy tắc duy nhất của thông tin

“Duy nhất” có hai nghĩa: một vị trí trình bày chính trong chi tiết học sinh; một nguồn dữ liệu/cách tính dùng chung giữa các màn. Cùng một học sinh xuất hiện ở màn Công nợ hay Lớp là hợp lệ, nhưng số liệu phải có cùng định nghĩa và cùng phạm vi.

| Thông tin | Vị trí chính | Nguồn / quy tắc |
| --- | --- | --- |
| Tên, mã, lớp hiện tại, trạng thái | Đầu màn | Student canonical; lớp hiện tại theo liên kết đang hiệu lực |
| Ngày sinh, trường, ngày bắt đầu/nghỉ học, phụ huynh, liên hệ | Tổng quan | Student; format ngày/điện thoại bằng helper hiện có |
| Giáo viên phụ trách, cơ sở | Tổng quan | Resolve lớp hiện tại → giáo viên/cơ sở bằng helper; fallback dữ liệu cũ chỉ khi thiếu liên kết, không ghi ngược |
| Nhận xét chung | Tổng quan | Student.notes được lưu qua luồng Firebase hiện hữu |
| Học lực, mục tiêu | Học tập | Student.academicLevel/goal; không lặp trong Tổng quan |
| Chuyên cần | Học tập | `calcStudentAttendance`; cùng phạm vi buổi và công thức với nghiệp vụ hiện có |
| Kết quả khảo sát | Học tập | Nguồn Điểm số hiện có; điều hướng vào đúng học sinh/lớp |
| Mức phí, nguồn mức, ngày hiệu lực | Học phí | Agreement đang hiệu lực + resolver học phí chung; không lấy tiền một phiếu làm mức cố định |
| Kỳ cần thu, số kỳ, số tiền, trạng thái | Học phí | `monthlyTuitionReporting`/nguồn kỳ canonical; cùng ngày đối chiếu và định nghĩa với Công nợ |
| Ngày thu, kỳ của phiếu, tiền thu, người thu, biên lai | Học phí | Payment + kỳ liên kết; helper/predicate/renderer dùng chung với màn tài chính |

Không có hàng KPI lặp lại lớp/trạng thái/chuyên cần/tổng đã thu. Tổng quan chỉ có liên kết chữ “Xem học phí”, không sao chép số tiền hoặc danh sách kỳ từ mục Học phí.

Các con số tổng hợp và dòng chi tiết có vai trò khác nhau: tổng cần thu được phép đi cùng các kỳ tạo thành tổng, nhưng không trình bày thêm một bản tổng tương tự ở mục khác. Không đặt tổng đã thu ở cả đầu màn lẫn đầu bảng lịch sử.

## 4. Khung màn

```text
Hoàng Nhã Phương                       Sửa hồ sơ   Thao tác khác ▾   ×
HS002 · Lớp 6A · Đang học

Tổng quan   |   Học tập   |   Học phí

Nội dung của mục đang chọn
```

- Mở từ danh sách mặc định Tổng quan. Đầu màn và thanh chọn mục cố định; thân có một vùng cuộn.
- Desktop giữ chiều rộng khoảng 800px, tối đa theo viewport; không mở rộng để nhét thêm thẻ thống kê.
- Đầu màn chỉ Sửa hồ sơ, Thao tác khác, nút đóng. Chuyển lớp/Nghỉ học/Cho học lại ở menu, phù hợp trạng thái và quyền.
- Mobile một cột, ba mục không xuống dòng hoặc bị cắt; mục đang chọn nhận biết bằng chữ/đường nhấn, không chỉ màu.
- Không có footer cố định chỉ để lặp nút Đóng. Khi đang sửa tại chỗ, Lưu/Hủy nằm cạnh trường được sửa.
- Chuyển mục giữ draft và vị trí cuộn từng mục. Đổi học sinh reset nội dung theo ID. Đóng có thay đổi chưa lưu thì hỏi “Bỏ thay đổi?” với Tiếp tục sửa / Bỏ thay đổi.
- Sau xem biên lai, sửa hồ sơ hoặc chuyển sang màn liên quan rồi quay lại, khôi phục học sinh/mục/vị trí đang xem; sau ghi thành công dùng dữ liệu đã reload/read-back.

## 5. Tổng quan

- Desktop hai cột nhãn–giá trị, mobile một cột. Dùng khoảng cách và đường phân nhóm nhẹ, hạn chế khung riêng cho từng giá trị.
- Nhóm thông tin học: bắt đầu học, ngày nghỉ nếu có, trường, giáo viên, cơ sở; ngày sinh là trường phụ.
- Nhóm liên hệ: phụ huynh, điện thoại phụ huynh, điện thoại học sinh, Facebook. Số điện thoại là string; nút Gọi/Zalo theo khả năng hiện có, không tự suy URL/đối tượng liên hệ không có bằng chứng.
- Facebook hiển thị liên kết Mở Facebook và Sửa. Không có link thì hiện Thêm Facebook. Chọn Sửa mới mở input và Lưu/Hủy; không tự mở link người dùng đang nhập khi chưa lưu.
- Nhận xét hiển thị văn bản và Sửa; dài thì thu gọn với Xem thêm. Trống hiện Thêm nhận xét. Không gộp Facebook/nguồn tuyển sinh/học lực thành nhãn nhận xét mới hoặc tự phân tách nội dung cũ.
- Trường phụ trống không tạo ô placeholder lớn; đưa vào phần Thông tin khác khi cần. Liên hệ quan trọng thiếu ghi Chưa có số điện thoại; không dùng hàng loạt `---`.
- Liên kết Xem học phí mở mục Học phí trong cùng màn.

## 6. Học tập

- Chuyên cần có đúng một khối compact: “Chuyên cần · [phạm vi]”, tỷ lệ và Có mặt/Vắng/Có phép. Giữ ba trạng thái hiện có và công thức hiện hành.
- Phạm vi phải ghi rõ: ví dụ Toàn bộ buổi có dữ liệu. Không gắn nhãn Tháng này nếu đang tính toàn lịch sử. Nếu chưa có buổi thì ghi Chưa có dữ liệu điểm danh, không hiển thị 0% như kết luận học sinh vắng.
- Học lực và mục tiêu dùng nhãn–giá trị; thiếu thì Chưa cập nhật trong phần này, không suy từ nhận xét.
- Nút Xem kết quả khảo sát dùng điều hướng Điểm số đã có. Chỉ thêm tóm tắt kết quả nếu nối nguồn chính thức; luôn ghi ngày/bài và không tính điểm trung bình riêng tại modal.

## 7. Học phí

- Mức mỗi kỳ, Theo lớp/Mức riêng, ngày hiệu lực xuất hiện một lần. Mức chờ áp dụng nếu có là một dòng riêng ghi ngày; không coi mức chờ là mức hiện tại. Thiếu nguồn thì Chưa xác định mức, không tự gắn Mức riêng hoặc 600k.
- Phần cần thu: một tổng tiền + số kỳ, bên dưới từng kỳ với khoảng ngày, số tiền còn phải thu, trạng thái và Thu. Sắp xếp kỳ cũ trước; chỉ hiển thị kỳ thực sự cần thu theo nguồn Công nợ.
- Tôn trọng các quyết định đã chốt đủ, không thu, học phí riêng, nghỉ học. Không tạo nợ trước bắt đầu học, sau ngày nghỉ hoặc ở kỳ tương lai. Attendance chỉ là thông tin học tập, không dùng để dựng công nợ mới trong modal.
- Nút Thu học phí dùng form tài chính hiện hữu, chọn đúng studentId/periodId; kỳ đã tất toán không được đưa vào danh sách cần thu. Kết quả lưu cập nhật cùng nguồn dữ liệu với Công nợ.
- Lịch sử dùng bảng Ngày thu | Kỳ học phí | Hình thức | Số tiền | Xem phiếu; mobile dòng gọn tương đương. Khoảng kỳ lấy liên kết canonical; ngày thu hiển thị riêng, không dùng ngày thu để suy/gắn lại kỳ.
- Tái sử dụng logic `receiptHistoryTitle`/`periodLabel` và predicate `isConfirmedPayment`; khi cần tách helper dùng chung phải giữ cùng kết quả với tài chính, tránh kéo cả modal tài chính làm dependency của helper.
- Tổng đã thu và số phiếu chỉ tính phiếu đã ghi nhận theo predicate thống nhất. Phiếu nháp/hủy không cộng vào tổng; nếu cần xem, nằm trong phần thu gọn Phiếu khác với trạng thái rõ ràng. Thiếu trạng thái được xử lý bằng contract tương thích hiện có, không tự coi là đã thu.
- Tổng đã thu có nhãn phạm vi Toàn bộ phiếu đã ghi nhận. Nếu hệ thống có hoàn tiền, tách số tiền hoàn và thực thu theo định nghĩa tài chính, không âm thầm trừ hoặc đổi nghĩa tổng.
- Phiếu thiếu liên kết ghi Phiếu chưa gắn kỳ; nội dung gốc có thể xem trong chi tiết phiếu. Không tự gán tháng, không lấy nhãn đối soát cũ làm tiêu đề kỳ.
- Bấm Xem phiếu mở cùng chi tiết/biên lai của tài chính, giữ quyền thao tác; không tạo bộ form sửa/thu/biên lai thứ hai trong học sinh.

## 8. Lưu, trạng thái và truy cập

- Sửa Facebook/nhận xét tái sử dụng luồng ghi hiện hữu: kiểm tra quyền/liveReady/routing, chặn gửi lặp, giữ draft khi lỗi, chỉ báo Đã lưu sau xác minh theo contract. LocalStorage không được thay Firestore để báo đã lưu hồ sơ trên production; dữ liệu fallback cũ không tự upload.
- Không có dữ liệu, đang tải, tải lỗi là ba trạng thái khác nhau. Tải lỗi học phí không hiển thị 0đ/Đã đủ; hiện Không tải được học phí + Thử lại. Dữ liệu đang xác minh phải có nhãn phù hợp.
- Nếu callback hoặc quyền không có thì ẩn thao tác không dùng được; không có nút chết. Học sinh đã nghỉ xem được lịch sử và Cho học lại nếu đủ quyền.
- Tab có semantics bàn phím; nút có tên dễ hiểu; focus nằm trong modal, Esc/× theo cùng quy tắc draft. Không truyền trạng thái chỉ bằng màu.
- Nút hành động mobile đủ vùng chạm; tên dài, nhận xét dài, số tiền lớn không tràn. Không tạo vùng cuộn con cho bảng dài; phân trang/tải thêm bằng pattern hiện hữu khi cần.

## 9. Phạm vi code khi triển khai

- Chính: `src/ModalStudent.tsx`; wiring `src/App.tsx` để nối class/teacher, agreement/period, trạng thái tải, callback chuyển lớp/thu/xem phiếu cần thiết.
- Ưu tiên primitive/style hiện có trong `uiSystem.tsx` và dsComponents. Có thể bổ sung khung chuyển mục chi tiết dùng chung nhỏ; không tạo UI system mới.
- Helper hiển thị phiếu/kỳ phải dùng chung hoặc tách từ logic tài chính có kiểm thử parity. Không viết công thức công nợ/chuyên cần mới ở component.
- Không sửa Functions, importer, schema, dữ liệu production hoặc deploy trong đợt UI nếu không có yêu cầu riêng. Vấn đề contract phát hiện được phải ghi rõ thay vì chữa bằng suy luận UI.
- Khung header/tab/read-only→edit là nền tảng dùng lại cho lớp/giáo viên. Nội dung từng đối tượng có spec riêng; không tự sửa hai màn đó trong task này.

## 10. Acceptance và bằng chứng bàn giao

| Ca kiểm tra | Điều kiện đạt |
| --- | --- |
| Duy nhất thông tin | Tên/mã/lớp/trạng thái chỉ ở header; chuyên cần chỉ Học tập; mức phí/tổng thu/kỳ thiếu chỉ Học phí; không sao chép KPI |
| Parity tài chính | Cùng HS/ngày/phạm vi, số kỳ và tổng cần thu bằng Công nợ; tiền lịch sử bằng phiếu đã ghi nhận; kỳ của phiếu và biên lai khớp |
| Chủng loại phiếu | Nháp/hủy không cộng tổng; không gán kỳ theo ngày thu; thiếu liên kết hiển thị rõ; phiếu nộp dồn hai kỳ vẫn hai liên kết đúng |
| Mức riêng / ngoại lệ | HS 500k/800k/1,2m/1,4m và kỳ chốt thực tế 250k không phát sinh mức/nợ mới từ màn chi tiết |
| Liên hệ và nhận xét | Chỉ mở input khi sửa; Lưu/Hủy đúng; lỗi giữ từng ô, không báo thành công bằng local cache |
| Trạng thái học sinh | Đang học/tạm nghỉ/đã nghỉ đúng nguồn; chuyển lớp/nghỉ/học lại dùng luồng hiện hữu, giữ xác nhận ngày nghỉ |
| Điều hướng | Khảo sát/thu phí/phiếu và quay lại giữ đúng HS, mục và vị trí; không mất draft âm thầm |
| Desktop/mobile | Kiểm tra 1366×768, 768px, 390px, 360px; đầu màn gọn, không tràn/ngắt tab, một vùng cuộn chính |
| Empty/loading/error | Không đánh đồng thiếu dữ liệu hoặc tải lỗi với số 0/đã đủ/0% |

Khi triển khai: chạy lint/build và kiểm thử nghiệp vụ phù hợp; audit browser có ảnh từng mục, bảng parity số liệu và kết quả thao tác. Ghi PASS/FAILED/NOT_RUN cho từng ca; lint/build không thay bằng chứng UI. Hoàn tất spec này chỉ là hoàn tất đặc tả, chưa phải UI đã được kiểm thử hoặc phát hành.
