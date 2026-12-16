# 03 · Cần quan tâm — ngưỡng cảnh báo và theo dõi xử lý

NK Manager · V1.1 · 16/12/2026 · Ưu tiên rất cao · Dự thảo nghiệp vụ, chưa triển khai.

[02 Hồ sơ](STUDENT_360_PROFILE_V1_1.md) · **03 Cần quan tâm** · [04 Phiếu tháng](STUDENT_360_MONTHLY_REPORT_V1_1.md)

Đối chiếu [Hồ sơ 360° V1](https://docs.google.com/document/d/13dZ-gM5w17NQZucYmuxbw931YAgl1OSi/edit), [kiến trúc NK](https://docs.google.com/document/d/1rZVGHCBSVfEU0QKHHPTUQPUxpxy5JfiH/edit) và [ma trận chức năng](https://docs.google.com/document/d/1UOh-FNJclDXE08kHJO3tB2_Qn_HT2oBL/edit). Firestore của Manager giữ bản chính nghiệp vụ quản lý. Drive chỉ phục vụ đối chiếu khi phát triển.

## 1. Mục tiêu và phạm vi

Mỗi tuần, giáo viên mở Trang chủ và biết học sinh nào cần hỗ trợ, nguyên nhân, lần xử lý gần nhất và việc phải làm tiếp. Một học sinh có một dòng trong phạm vi được xem. Ghi nhận tiến bộ ở khu vực riêng để giáo viên quyết định tuyên dương.

Đây là phần mở rộng A11 trong NK Manager. Dùng quy ước tính, đăng ký theo thời điểm và cách phân quyền ở mục 3–4 của spec 02. Không tự liên hệ phụ huynh, thay đổi điểm, điểm danh hoặc học phí.

## 2. Màn hình và thao tác

**Trang chủ → Cần quan tâm** hiển thị tuần đang xem, mốc cập nhật, số học sinh duy nhất, số em đến hạn xem lại và tối đa 5 dòng. Xem tất cả mở danh sách đầy đủ trong cùng chức năng.

| Thành phần | Quy tắc |
|---|---|
| Bộ lọc | Tuần, lớp, lý do, mức độ, người phụ trách, trạng thái xử lý, đến hạn. Tìm theo tên hoặc mã HS |
| Dòng học sinh | Tên, mã, lớp, mức cao nhất bằng chữ, lý do kèm số liệu và ngày, hành động gần nhất, ngày hẹn |
| Sắp xếp | Ưu tiên cao trước, tiếp đến quá hẹn, số lý do đang mở, thời điểm phát sinh sớm nhất rồi mã HS |
| Chi tiết | Chạm tên mở hồ sơ 360°. Chạm lý do mở danh sách bằng chứng và đường dẫn về từng buổi hoặc bài |
| Tích cực | Nhãn Tiến bộ kèm hai kỳ và mức tăng. Có thể xuất hiện cùng cảnh báo. Không cộng vào số cần xử lý |
| Di động | Thẻ một cột, nút Xử lý và Xem bằng chứng ngay trên thẻ. Giữ bộ lọc khi quay về |

Ví dụ giả định · HS001, lớp 12A, ưu tiên cao. Vắng 2 buổi ngày 08/12 và 10/12, không làm BTVN 2 lần ngày 03/12 và 05/12. Giáo viên có thể xử lý riêng việc vắng hoặc chọn cả hai lý do để ghi một lần trao đổi.

## 3. Thời gian tổng hợp

- Theo giờ Việt Nam, tuần từ thứ Hai đến hết Chủ nhật. Đề xuất chốt bản tổng hợp tuần trước lúc 06:00 thứ Hai. Hiện tuần cập nhật sau khi lưu, sửa, hủy nguồn hoặc khi đến hạn. Bản tuần ghi số liệu tại thời điểm chốt và phiên bản cấu hình.
- Tuần là kỳ xem, không cắt chuỗi tại đầu tuần hoặc đầu tháng. Tính lùi đủ dữ liệu trước kỳ, theo mã HS và lớp có đăng ký hợp lệ. Khi chuyển lớp, kết thúc chuỗi của lớp cũ, giữ lịch sử hỗ trợ theo quyền.
- Tuần hiện tại gồm lý do mới, lý do còn hiệu lực từ trước và việc hẹn đến hạn. Tuần đã chốt cho xem phát sinh, đã xử lý và còn mở tại cuối tuần. Sửa dữ liệu muộn hiển thị dấu có điều chỉnh và cho xem kết quả hiện hành.
- Tác vụ tuần chạy phía Firebase, chạy lại cùng kỳ không nhân đôi. Nếu lỗi, giữ mốc thành công gần nhất, hiện dữ liệu chưa cập nhật và cho chạy bù theo quyền. Không phụ thuộc giáo viên mở trình duyệt.

## 4. Bộ ngưỡng mặc định đề xuất

Các giá trị sau phục vụ thử nghiệm V1.1, chưa phải cấu hình đã duyệt. Quy tắc thiếu nguồn chuyển sang “Chưa đủ dữ liệu”, không sinh vi phạm.

| Mã | Mức | Điều kiện mở | Điều kiện hết hiệu lực |
|---|---|---|---|
| CC01 | Cao | 2 buổi Vắng liên tiếp của em, bỏ buổi lớp nghỉ. Có phép mặc định ngắt chuỗi | Có mặt hoặc Có phép theo cấu hình mặc định |
| CC02 | Theo dõi | Đi trễ từ 3 buổi trong tháng | Sang tháng mới hoặc sửa còn dưới ngưỡng |
| BT01 | Cao | 2 lần kiểm tra liên tiếp Không làm. Chưa đủ ngắt chuỗi theo mặc định | Lần kiểm tra tiếp theo nằm ngoài nhóm vi phạm |
| BT02 | Theo dõi | Tỷ lệ Đầy đủ dưới 70% trong tháng, ít nhất 4 lần kiểm tra | Đạt 70%, không đủ mẫu hoặc hết tháng |
| CT01 | Theo dõi | 2 lần liên tiếp Chưa thuộc trong các lần kiểm tra công thức | Thuộc hoặc Chưa vững ở lần kế tiếp |
| DS01 | Cao | Bài kiểm tra NK chính thức gần nhất dưới 5 trên thang 10 gốc | Bài hợp lệ tiếp theo đạt ngưỡng |
| DS02 | Theo dõi | 3 bài NK tương đương gần nhất giảm nghiêm ngặt, đầu trừ cuối từ 1 điểm trên thang 10 | Chuỗi mới không còn thỏa mãn |
| LT01 | Theo dõi | Còn ít nhất 2 đề đã quá hạn chưa nộp, bỏ đề hủy hoặc miễn | Số đề còn thiếu xuống dưới ngưỡng |
| KT01 | Lưu ý | Sai cùng mã dạng bài ở ít nhất 3 câu khác nhau trong 30 ngày | Dưới ngưỡng trong cửa sổ hiện tại |
| HP01 | Theo quyền tài chính | Nghiệp vụ học phí xác định quá hạn | Nguồn xác nhận hết quá hạn |
| TB01 | Tích cực | TB kiểm tra NK tháng hoàn tất tăng ít nhất 1 điểm so với tháng liền trước, tối thiểu 2 điểm hợp lệ mỗi tháng | Thay bằng kết quả cặp tháng tiếp theo hoặc sửa nguồn |

Quy tắc chi tiết:

- CC01 có thể chọn tính cả Có phép. Đi trễ là Có mặt. Không tính học bù ngoài danh sách chính vào chuỗi. Thiếu trạng thái ở buổi bắt buộc điểm danh thì chưa kết luận chuỗi đi qua buổi đó.
- BT01 mặc định giữ đúng V1. Thầy có thể chọn “Chưa đủ hoặc Không làm” để áp dụng ngưỡng chưa hoàn thành rộng hơn. Buổi nghỉ, không giao, chưa kiểm tra bỏ qua với BT01 và CT01, không tăng hoặc xóa chuỗi. Không suy trạng thái từ ghi chú trống.
- DS01 loại điểm trung bình môn và thang khác 10. DS02 dùng điểm đã chốt theo spec 02, cùng nhóm so sánh, xếp theo thời gian làm bài. 8 → 7 → 6 đạt, 8 → 7 → 7 không đạt. Nếu thiếu thứ tự tin cậy, yêu cầu kiểm tra nguồn.
- LT01 cần danh sách giao, hạn và lượt nộp từ Learning. KT01 cần mã dạng, mã câu và kết quả chấm có thể truy vết. Chấm lại cùng câu không tăng số lần. Không đoán dạng bài từ tên đề.
- HP01 chỉ đọc kết quả quá hạn của Manager. Người thiếu quyền không thấy lý do, mức ưu tiên, số đếm hay lịch sử tài chính. TB01 chỉ gợi ý, bấm Xác nhận tuyên dương mới tạo thành tích một lần ở hồ sơ 360°.

## 5. Cấu hình của thầy

**Cài đặt → Theo dõi học tập** cho phép người có quyền quản lý cấu hình chung và ghi đè từng lớp. Giá trị lớp ưu tiên hơn mặc định chung. Nút Khôi phục mặc định có xem trước. Giáo viên phụ trách được xem quy tắc đang áp dụng.

1. Chọn phạm vi, bật hoặc tắt từng quy tắc và chỉnh mức ưu tiên, số lần, khoảng ngày, tỷ lệ, mẫu tối thiểu hoặc mức giảm phù hợp từng quy tắc. HP01 chỉ bật hiển thị theo quyền.
2. Kiểm tra số lần và số ngày là số nguyên dương, chuỗi giảm ít nhất 3 bài, tỷ lệ trong 0–100%, ngưỡng điểm trong 0–10, mức tăng giảm lớn hơn 0 đến 10. Không lưu khi thiếu tham số hoặc sai đơn vị.
3. Xem trước số HS mới vào, còn lại và ra khỏi danh sách theo quyền. Không thay đổi dữ liệu khi xem thử.
4. Xác nhận lưu phiên bản, người sửa và thời điểm hiệu lực. Tính lại hiện tại, giữ lịch sử tuần đã chốt. Nếu người khác vừa lưu, yêu cầu tải lại trước khi ghi đè.

## 6. Xử lý từng lý do

Tách **hiệu lực điều kiện** khỏi **tiến độ hỗ trợ**. Đã nhắc không làm biến mất vi phạm còn đúng.

| Thao tác | Kết quả |
|---|---|
| Lý do mới | Mở đợt Chưa xử lý. Cùng chuỗi kéo dài chỉ cập nhật bằng chứng |
| Đã nhắc học sinh / Đã trao đổi phụ huynh | Ghi thời điểm, người thực hiện, nội dung ngắn, lý do liên quan. Chuyển Đã liên hệ |
| Tiếp tục theo dõi | Chọn người phụ trách, ngày xem lại từ hôm nay, ghi việc cần làm. Đến hẹn hiện ở đầu nhóm ưu tiên tương ứng |
| Đã cải thiện | Ghi nhận kết quả hỗ trợ. Nếu dữ liệu vẫn vượt ngưỡng, giữ lý do và nêu rõ số liệu còn hiệu lực |
| Nguồn được sửa, hết ngưỡng hoặc tắt quy tắc | Đóng lý do tương ứng, lưu nguyên nhân, không xóa lịch sử hoặc hẹn chưa hoàn tất |
| Tái diễn sau khi đã đóng | Tạo đợt mới, không dùng lại trạng thái Đã liên hệ của lần trước |

Mỗi đợt xác định theo mã HS, lớp, quy tắc và lần phát sinh. Một thao tác chọn nhiều lý do ghi một sự kiện hỗ trợ liên kết nhiều đợt. Ghi chú nội bộ không xuất sang phiếu tháng. Khi lưu lỗi giữ bản nhập và cho thử lại an toàn. Chỉ người được phân công và có quyền lớp mới được xử lý. Kiểm tra quyền tại dịch vụ kể cả khi mở trực tiếp.

## 7. Tái sử dụng và nghiệm thu

Tận dụng [frequentAbsentees](../../src/OverviewTab.tsx#L367), [calcStudentAbsenceStreak](../../src/measures.ts#L311) và [metricFor](../../src/ScoresTab.tsx#L150). Hiện Tổng quan lọc theo tháng và phép tính giảm điểm có ngưỡng cố định. Cần kiểm thử riêng cho chuỗi vượt kỳ và cấu hình động. A06/A07, A08/A09, B04 do Manager giữ. B05 và F02/F03 cần nguồn Classroom và Learning.

| Ca giả lập | Kết quả |
|---|---|
| Vắng 30/11 và 02/12, xen buổi lớp nghỉ | CC01 xuất hiện một lần dù khác tháng |
| Vắng, Có phép, Vắng | Mặc định không báo CC01. Bật tính Có phép thì có cảnh báo |
| Không làm, chưa kiểm tra, Không làm | BT01 mở. Thay lần cuối thành Chưa đủ thì mặc định đóng |
| 4,9 và 5,0 theo hai ca độc lập | Chỉ 4,9 mở DS01 |
| 8 → 7,8 → 7,5 rồi giảm ngưỡng tổng xuống 0,5 | Ban đầu không báo. Xem trước có thay đổi, chỉ áp dụng sau lưu |
| Một em có CC01 và BT01, sửa lại điểm danh | Còn một dòng với BT01, giữ lịch sử đã liên hệ |
| Giảm từ 2 đề quá hạn xuống 1 sau nộp muộn | LT01 đóng, không mất nhật ký |
| Hai tháng tăng đúng 1 điểm, đủ mẫu | Chỉ có gợi ý tích cực, chưa tăng số tuyên dương |
| Hai người cùng xử lý, tác vụ tuần chạy lại | Không mất ghi nhận, không nhân đôi cùng yêu cầu hoặc bản tuần |
| Tài khoản không có quyền tài chính | HP01 không xuất hiện trong danh sách, bộ đếm, tìm kiếm hoặc liên kết |
