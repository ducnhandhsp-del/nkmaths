# 04 · Báo cáo học tập tháng — tạo tự động, so sánh và xuất ảnh/PDF

NK Manager · V1.1 · 16/12/2026 · Ưu tiên rất cao · Dự thảo nghiệp vụ, chưa triển khai.

[02 Hồ sơ](STUDENT_360_PROFILE_V1_1.md) · [03 Cần quan tâm](STUDENT_360_ATTENTION_V1_1.md) · **04 Phiếu tháng**

Đối chiếu [Hồ sơ 360° V1](https://docs.google.com/document/d/13dZ-gM5w17NQZucYmuxbw931YAgl1OSi/edit), [kiến trúc NK](https://docs.google.com/document/d/1rZVGHCBSVfEU0QKHHPTUQPUxpxy5JfiH/edit) và [ma trận chức năng](https://docs.google.com/document/d/1UOh-FNJclDXE08kHJO3tB2_Qn_HT2oBL/edit). Firestore của Manager giữ bản chính nghiệp vụ quản lý. Drive chỉ phục vụ đối chiếu khi phát triển.

## 1. Đầu ra và trách nhiệm

Cuối mỗi tháng, NK Manager tự tạo bản nháp cá nhân cho từng học sinh thuộc phạm vi báo cáo. Giáo viên kiểm tra số liệu, chỉnh lời nhắn, duyệt và chủ động gửi cho phụ huynh qua Zalo. Hỗ trợ ảnh PNG, PDF và văn bản ngắn. Không tự gửi tin, không tạo cổng phụ huynh.

F04 là quy trình giáo viên gửi báo cáo. A02, A06, A07 và B04 thuộc Manager. B05 dùng minh chứng phân tích từ Classroom, F02/F03 lấy lượt luyện từ Learning khi đã kết nối. Điểm chấm Classroom chỉ thành điểm chính thức khi giáo viên duyệt vào Manager.

## 2. Kỳ, đối tượng và cơ chế tạo

- Theo giờ Việt Nam, báo cáo tháng 12/2026 lấy dữ liệu từ 00:00 ngày 01/12/2026 đến trước 00:00 ngày 01/01/2027. Đề xuất Firebase tạo nháp lúc 06:00 ngày đầu tháng sau để đủ dữ liệu ngày cuối.
- Mặc định một phiếu cho mỗi mã HS × mã lớp × tháng. Lấy đăng ký giao với kỳ, kể cả học sinh vừa nghỉ hoặc chuyển lớp. Chỉ tính trong thời gian thuộc lớp. Nếu chuyển lớp giữa tháng, tạo hai phần theo hai lớp dưới dạng hai phiếu riêng có ghi khoảng ngày, đánh dấu cần giáo viên kiểm tra trước khi gửi. Không tự trộn dữ liệu giữa lớp.
- Nếu một em có nhiều giai đoạn đăng ký cùng lớp trong tháng, lấy hợp các khoảng có hiệu lực. Loại trùng buổi và bài theo mã gốc. Khi không xác định được đăng ký, đưa vào hàng chờ xác minh.
- Giáo viên có thể tạo thử trong tháng. Gắn nhãn “Tạm tính đến ngày …”, không cho xác nhận là phiếu tháng chính thức. Khi hết tháng, cập nhật cùng bản nháp và giữ phần giáo viên đã sửa.
- Tạo theo lớp hoặc toàn bộ lớp trong phạm vi được phép. Có tiến độ, số thành công, thiếu dữ liệu, lỗi và nút Thử lại mục lỗi. Tác vụ định kỳ chạy lại cùng khóa không nhân bản và không ghi đè bản đã duyệt.
- Không có dữ liệu học tập hợp lệ thì hiện “Chưa đủ dữ liệu” trong danh sách, không sinh nhận xét hoặc cho duyệt phiếu trống. Thiếu nguồn tùy chọn chỉ bỏ mục tương ứng. Lỗi đọc khác với không phát sinh dữ liệu, phải tải lại trước khi duyệt.

## 3. Hai lối vào, cùng một phiếu

**Hồ sơ 360° → Học tập → Báo cáo tháng** mở phiếu của em, cho chọn kỳ và xem phiên bản đã gửi.

**Báo cáo & Thống kê → Đào tạo → Báo cáo tháng** mở danh sách theo tháng, lớp, trạng thái, tìm theo tên hoặc mã. Dùng lại điều hướng hiện có.

| Học sinh | Chuyên cần | BTVN | TB NK | So với tháng trước | Trạng thái |
|---|---|---|---|---|---|
| Nguyễn Văn A · HS001 | 11/12 | 10/11 | 7,8 | +1,3 | Đã duyệt |
| Trần Thị B · HS002 | 8/10 | Chưa ghi nhận | 6,5 | Chưa đủ dữ liệu | Cần xem |

Dữ liệu trên là giả định. Các bộ đếm Nháp, Cần xem, Đã duyệt, Đã gửi và Lỗi tính theo phiếu, không chồng lặp. Hiển thị thêm số học sinh duy nhất. Desktop dùng bảng, điện thoại dùng thẻ. Chọn một em để xem trước, sửa nhận xét, duyệt và chuyển em tiếp theo. Giữ vị trí khi quay lại.

## 4. Mẫu phiếu gửi phụ huynh

> **LỚP TOÁN NK**  
> **PHIẾU THEO DÕI HỌC TẬP THÁNG 12/2026**  
> Nguyễn Văn A · Lớp 12A

Ví dụ bên dưới sử dụng dữ liệu giả định. Tiêu đề chính thức ghi kỳ, tên học sinh và lớp. Chỉ hiện khoảng học thực tế khi không đủ tháng.

| Tiêu chí | Tháng 11 | Tháng 12 | Thay đổi |
|---|---:|---:|---:|
| Chuyên cần | 10/12 | 11/12 | +8,3 điểm % |
| Đi trễ | 3 buổi | 2 buổi | Giảm 1 buổi |
| Hoàn thành đầy đủ BTVN | 8/10 | 10/11 | +10,9 điểm % |
| Thuộc công thức | 6/9 | 9/10 | +23,3 điểm % |
| Hoàn thành đề luyện | 4/6 | 5/6 | +16,7 điểm % |
| Điểm TB kiểm tra NK | 6,5 | 7,8 | +1,3 điểm |
| Tuyên dương | 1 lần | 3 lần | Tăng 2 lần |

**Kiến thức cần củng cố**

- Tiệm cận của đồ thị hàm số.
- Xác suất có điều kiện.
- Bài toán tọa độ trong không gian.

**Nhận xét của giáo viên**

Trong tháng 12, điểm trung bình kiểm tra NK của em tăng từ 6,5 lên 7,8. Em hoàn thành đầy đủ 10 trong 11 lần kiểm tra bài tập về nhà. Em cần chú ý đi học đúng giờ và hoàn thành đề luyện còn lại.

**Hướng hỗ trợ tháng tới**

Thầy sẽ cùng em ôn xác suất có điều kiện và luyện thêm các bài toán tọa độ trong không gian.

## 5. Quy tắc tính và so sánh

Áp dụng bảng chỉ số trong mục 3 của spec 02 cho cả hồ sơ, danh sách lớp, bản xem trước, văn bản và file xuất. Hiển thị số lần kiểm tra làm mẫu số, không lấy số buổi có mặt thay thế.

| Trường hợp | Quy tắc |
|---|---|
| Kỳ đối chiếu | Tháng dương lịch liền trước, kể cả tháng 1 so với tháng 12 năm trước. Cùng học sinh, lớp, nhóm điểm và phương pháp tính. Không tự lùi đến tháng gần nhất có điểm |
| Tỷ lệ | Lấy tỷ lệ tháng này trừ tỷ lệ tháng trước rồi nhân 100, ghi đơn vị điểm phần trăm. Hiện cả hai phân số |
| Số lần | Lấy hiệu số lần. Giảm đi trễ là cải thiện, giảm tuyên dương không tự suy ra sa sút |
| Điểm | Dùng TB theo trọng số của điểm NK chính thức đã chốt. Ghi số bài từng tháng. Tách điểm trường, thi thử, trung bình môn và luyện tập thành mục riêng nếu có |
| Mức tiến bộ | Tính từ số chưa làm tròn, hiển thị một chữ số thập phân, dấu tăng giảm kèm chữ. Chỉ gắn nhãn nổi bật khi thỏa TB01 ở spec 03, không tự cộng tuyên dương |
| Thiếu kỳ đối chiếu | Hiện kết quả hiện có, ghi “Chưa đủ dữ liệu để so sánh”. Không thay số thiếu bằng 0 |
| Mẫu nhỏ | Vẫn hiện điểm hợp lệ. Đề xuất dưới 2 bài mỗi kỳ thì không kết luận xu hướng điểm. Kỳ học không trọn tháng có chú thích và để giáo viên duyệt so sánh |
| Kiến thức | Lấy chủ đề có bằng chứng từ bài, lần kiểm tra công thức hoặc do giáo viên chọn. Giáo viên xác nhận từng mục đưa vào phiếu. Không suy ra yếu chuyên đề chỉ từ điểm tổng |
| Dữ liệu không đầy đủ | Không tự hiểu BTVN trống là hoàn thành, không coi chưa tích hợp đề luyện là chưa nộp. Phân biệt số 0 đã xác minh và chưa ghi nhận |

Điểm TB và chênh lệch chỉ dùng các bài tương đương. Nếu phương pháp hoặc nguồn thay đổi khiến hai kỳ không so sánh được, không hiển thị mức tăng giảm. Với chênh lệch làm tròn thành 0, ghi “Ổn định ở mức hiển thị”.

## 6. Nhận xét mẫu có thể sửa

Tạo bằng quy tắc xác định, không cần AI. Mỗi câu gắn với số liệu hoặc lựa chọn đã xác nhận. Bản xem trước của giáo viên cho mở bằng chứng. Bản gửi gia đình chỉ chứa nội dung đã duyệt.

| Điều kiện | Câu gợi ý |
|---|---|
| Đủ mẫu, điểm tăng | Điểm trung bình kiểm tra NK của em tăng từ {trước} lên {nay}. |
| Đủ mẫu, điểm giảm | Điểm trung bình kiểm tra NK của em tháng này là {nay}, giảm {mức} điểm so với tháng trước. |
| Chỉ có điểm tháng này | Trong tháng, em đạt trung bình {điểm}/10 qua {số bài} bài kiểm tra NK. |
| Có kiểm tra BTVN | Em hoàn thành đầy đủ {đủ}/{đã kiểm tra} lần kiểm tra bài tập về nhà. |
| Có ghi nhận đi trễ | Tháng này em đi trễ {số buổi} buổi. Thầy mong em chú ý đến lớp đúng giờ. |
| Tuyên dương đã xác nhận | Em được tuyên dương {số lần} lần trong tháng. |
| Giáo viên chọn hướng hỗ trợ | Tháng tới, thầy sẽ hỗ trợ em củng cố {chuyên đề đã chọn}. |

Ưu tiên một câu kết quả, một điểm tích cực có căn cứ và tối đa hai việc cần cải thiện. Bỏ câu thiếu biến. Không suy đoán thái độ, hoàn cảnh hoặc nguyên nhân. Không hứa thay giáo viên. Cho phép sửa, xóa, viết mới và khôi phục mẫu sau khi xem trước khác biệt. Lưu riêng phần giáo viên đã sửa để lần tổng hợp tiếp theo không làm mất nội dung.

## 7. Duyệt, gửi và lưu lịch sử

1. **Nháp** được tạo tự động hoặc thủ công. Ghi thời điểm tổng hợp, phạm vi, nguồn và phiên bản quy tắc.
2. **Cần xem** khi thiếu dữ liệu quan trọng, thay đổi lớp, phát hiện nguồn sửa, hoặc nhận xét thủ công có số liệu cũ. Cho xem chênh lệch và mở bản gốc. Không cho sửa trực tiếp con số trên phiếu.
3. **Đã duyệt** khi giáo viên có quyền xác nhận bản xem trước. Lưu phiên bản nội dung, số liệu, người duyệt và thời điểm. Khi nguồn thay đổi trước gửi, yêu cầu cập nhật và duyệt lại.
4. **Đã gửi** chỉ khi giáo viên bấm Xác nhận đã gửi, chọn kênh và ngày gửi. Sao chép, tải file, mở Zalo hoặc đóng màn hình đều không đổi trạng thái này. Bấm lại cùng yêu cầu không tạo thêm sự kiện.
5. Nếu sửa sau gửi, giữ nguyên phiên bản đã gửi, tạo bản điều chỉnh liên kết bản trước. Hiển thị cả hai trong cùng sự kiện tháng trên hồ sơ. Không tự gửi lại. Khi hai người cùng sửa, báo xung đột và giữ nội dung của người đang nhập.

## 8. Xuất ảnh, PDF và Zalo

| Đầu ra | Tiêu chí |
|---|---|
| PNG | Ảnh dọc rộng 1080 px, nền trắng, chữ tiếng Việt rõ trên điện thoại. Tự tăng chiều cao hoặc tách ảnh theo phần có đánh số, không cắt hàng |
| PDF cá nhân | A4 dọc, lề đề xuất 12 mm, ưu tiên một trang. Nội dung dài sang trang mới, lặp tên, kỳ và số trang. Không tách tiêu đề khỏi nội dung, không ép chữ nhỏ |
| PDF cả lớp | Chỉ cho người có quyền xuất cả lớp, chọn các phiếu đã duyệt, xem trước số lượng và danh sách bị bỏ qua. Mỗi em bắt đầu trang mới. Đánh dấu tài liệu nội bộ, không dùng cho nút gửi cá nhân |
| Văn bản Zalo | Kỳ, tên, lớp, chuyên cần, BTVN, điểm và thay đổi nếu có, lời nhắn đã duyệt. Giữ xuống dòng, không kèm liên kết nội bộ |

Tên file cá nhân đề xuất NK_2026-12_12A_HS001_v1.pdf hoặc .png, thêm số trang khi cần. Tạo từ cùng bản đã duyệt. Bản nháp chỉ xem trước với dấu Nháp. Khi xuất lỗi, giữ trạng thái, báo mục lỗi và cho thử lại. Kiểm tra font trước khi kết xuất, không đưa dữ liệu học sinh qua dịch vụ chuyển đổi bên ngoài.

Chỉ đưa các trường được phép vào mẫu xuất. Loại ghi chú nội bộ, thông tin liên hệ, tài chính, lý do cảnh báo riêng, dữ liệu học sinh khác và lịch sử xử lý. Kiểm tra quyền đọc, duyệt và xuất tại dịch vụ. Không tạo URL công khai. Không lưu file xuất vào Drive tự động.

## 9. Tích hợp và nghiệm thu

Dùng lại [StudentProfileDetail](../../src/StudentProfileDetail.tsx), [ReportsTab](../../src/ReportsTab.tsx), [ScoresTab](../../src/ScoresTab.tsx) và [measures](../../src/measures.ts). Đánh giá html2canvas đã có trong dự án cho PNG và bố cục in của trình duyệt cho PDF. Chưa phê duyệt thêm thư viện hay đổi schema.

| Ca giả lập | Kết quả |
|---|---|
| Tác vụ tạo tháng 12 chạy hai lần ngày 01/01 | Mỗi HS và lớp có một nháp tháng 12, không lấy buổi ngày 01/01 |
| 8/10 lên 10/11 và 6,5 lên 7,8 | Tăng 10,9 điểm phần trăm và 1,3 điểm. Phiếu, danh sách và hồ sơ khớp |
| Có điểm nháp, vắng thi và điểm luyện | Cả ba không lọt vào TB NK |
| Chỉ có một tháng, chưa kết nối Learning | Không sinh mức giảm, không kết luận thiếu đề |
| Sửa một điểm sau khi giáo viên viết lời nhắn | Giữ lời nhắn, đánh dấu cần xem, yêu cầu duyệt lại |
| Chuyển lớp giữa kỳ hoặc đăng ký cùng lớp hai đợt | Đúng khoảng ngày, không đếm trùng, không lộ dữ liệu lớp ngoài quyền |
| Xuất PNG/PDF với tên dài, 3 chuyên đề, lời nhắn dài | Đủ dấu, đủ hàng, không cắt chữ. PDF lớp tách trang đúng em |
| Sao chép rồi đóng, xuất lỗi hoặc bấm xác nhận hai lần | Chỉ có một lần gửi khi thực sự xác nhận |
| Bản đã gửi có điều chỉnh | Xem lại được nguyên văn bản cũ và bản mới, không gửi tự động |
| Hồ sơ có ghi chú riêng, công nợ và thông tin em khác | Kiểm tra ảnh, PDF cá nhân và văn bản đều không có dữ liệu này |
