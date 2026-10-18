# Kết quả sửa lỗi chức năng và UI — 18/10/2026

## Phạm vi và trạng thái

**Đã sửa và nghiệm thu local. Chưa deploy, chưa ghi Production.** Đây là bản vá tăng dần cho màn hiện có theo `toan-nk-ui`, không phải thay toàn bộ giao diện.

Code nằm trong checkout cô lập `C:/Users/Admin/.codex/worktrees/phase3-finance-only/QUAN_LY_TOAN_NK_FIREBASE`, branch `codex/ui-audit-fixes-20261018`, nền sạch `a61600e`. Không trộn các thay đổi đang dở trong checkout chính vào bản vá.

- Nhóm chức năng: commit `fbc7c87`.
- Nhóm trình bày, hướng dẫn và fixture: commit `311abfb`.
- Bằng chứng local: `output/ready/ui-fixes-2026-10-18/` tại checkout chính. Browser dùng component thật với dữ liệu tổng hợp giả lập, không chạy App/auth hoặc gọi API.
- Báo cáo đối chiếu trước sửa: [UI evidence verification](UI_EVIDENCE_VERIFICATION_2026_10_18.md).

## Checklist nghiệm thu

PASS trong bảng dưới là **PASS local trong phạm vi bằng chứng đã nêu**, không phải nghiệm thu ghi Production.

| Mã | Nhóm | Đã sửa | Bằng chứng / trạng thái |
| --- | --- | --- | --- |
| UI01 — P1 | Giờ học | Giữ phút thực tế thay vì ép vào ca cố định; bỏ đổi 9h→9h15 và 13h30→14h. Tổng quan và Vận hành dùng cùng parser. Buổi cũ nghi lệch giờ hiện cảnh báo và mở để kiểm tra; không tự coi là đúng giờ hoặc gợi ý ghi thêm từ dòng đó. | PASS: kiểm thử 7h45, 9h, 9h30, 13h30, 19h15; exact-match/date/class; form thật lưu bản nháp local giữ 9h30. Backend write E2E NOT TESTED lượt này. |
| UI03 — P2 | Phiếu thuộc hai GV | Giữ `teacherId` từ dữ liệu nguồn; ưu tiên ID giáo viên trên phiếu, sau đó lớp trên phiếu. Chỉ fallback lớp hiện tại khi phiếu thiếu liên kết lớp; không fallback khi ID rõ nhưng không khớp. Danh sách lớp cũ trên GV không lấn át chủ lớp canonical. | PASS: fixture chuyển 10B→10A, phiếu 600k chỉ thuộc một GV cả khi thiếu teacherId nhưng còn lớp lịch sử; ID/lớp lạ không bị gán sang người khác; draft/voided không tính doanh thu. |
| UI02 — P2 | Nhãn bảng Lớp | “HS còn nợ” và “Đã thu T10/2026” tách rõ đơn vị và kỳ; tiền thực thu chỉ cộng phiếu confirmed/legacy hợp lệ, số dương. | PASS: SSR và browser desktop; không cộng phiếu nháp vào tiền thực thu. Mobile ghi “Còn nợ: … HS”. |
| UI04 — P2 | Phạm vi Giáo viên | Hiện “HS trong tháng”, “Đã thu T…/…” và chú thích HS có học trong tháng, thu theo ngày phiếu. | PASS: SSR và browser desktop/mobile. Không đổi định nghĩa sĩ số canonical hoặc ép số HS trong tháng bằng số đang học hôm nay. |
| UI05 — P2 | Điều khiển mobile | Khôi phục search/trạng thái Giáo viên, search Công nợ và Phiếu thu. Giữ handler, filter, phân trang và hành động hiện có. | PASS: browser tìm GV không tồn tại→empty; đổi trạng thái→hiện hai GV; tìm phiếu không tồn tại→empty. Search Công nợ hiện và nhập được; chưa nghiệm thu đủ tập công nợ trên Prod. |
| UI06 — P2 | Header Báo cáo | Mobile tách hàng chọn tháng, hàng ngày đối soát, hàng CSV/In; giữ toàn bộ hành động. Nút In dùng màu trung tính. | PASS: đo DOM ở 320/390 không chồng input/nút, không tràn trang; desktop1280 giữ điều khiển. Không thử máy điện thoại vật lý hoặc hộp thoại in. |
| UI08 — P2 | Cảnh báo Cài đặt | Tên dễ hiểu cho ba lỗi kỳ phí, hướng dẫn theo nguyên nhân; overpayment yêu cầu owner chọn trước chỉnh; hiển thị số **mục cảnh báo** và thời điểm đối soát. Link kỳ đúng đường dẫn; lỗi chưa biết dùng mô tả chung an toàn. | PASS: unit test label/count/path/target/remedy. Không biến số cảnh báo thành số kỳ độc nhất, không khẳng định cảnh báo cũ còn đúng hiện tại. |
| UI09 — P3 | Hệ số | “Thang / Hệ số”, “Hệ số …” thay chữ HS mơ hồ trên bảng, thẻ và sổ điểm. | PASS: browser mobile + scores UI contracts. Không đổi điểm, trọng số hoặc công thức trung bình. |
| UI10 — P2 | Đếm buổi | Tách buổi học và buổi nghỉ bằng cùng `isLessonOffLog` mà phần chuyên cần đang dùng. | PASS: fixture 1 buổi học + 1 nghỉ→hiện riêng 1/1; SSR và browser. Không sửa nhật ký. |
| UI11 — P3 | Thuật ngữ Tài chính | Sidebar “Tài chính” khớp vùng mobile; tiêu đề con Công nợ/Phiếu thu/Phiếu chi rõ nghiệp vụ. | PASS source/SSR; không đổi route hoặc quyền. Toàn bộ shell trên Prod sau phát hành NOT TESTED. |
| UI12 — P3 | Mã HS mobile | Thẻ thêm mã HS cạnh thông tin phụ huynh, hiện trạng thái và điện thoại rõ ràng. | PASS browser320. Giữ row/card click và action chuyển lớp. |
| UI07 — xác minh trước sửa | Hướng dẫn học phí cũ | Đã truy consumer trước khi sửa chữ; ghi rõ kỳ hiện tại dùng ngày đến hạn trên kỳ/thỏa thuận, cấu hình hạn đóng cũ chỉ giữ tương thích. | PASS source trace; không đổi field, hạn kỳ, cơ chế lưu settings hay cách tính lịch sử. |

## Nguyên nhân gốc và hợp đồng giữ lại

### 1. Nhận diện buổi phải giữ thời gian thật

Trước sửa, Operations chọn ca gần nhất từ sáu ca cố định; helper còn tự đổi hai giờ cũ. Các màn không cùng cách nhận diện nên giờ hiển thị và giờ truyền vào form lệch lịch gốc.

Sau sửa, `scheduleClock.ts` dùng ngày/lớp/giờ thực tế để khớp nhật ký. Bộ ca cũ chỉ dùng phát hiện khả năng chuyển đổi lịch sử để yêu cầu kiểm tra, không dùng để sửa dữ liệu. Nhật ký cũ có thể thuộc một buổi hợp lệ riêng; cảnh báo chỉ là nghi vấn, không tự kết luận hoặc repair. Form thủ công toàn cục vẫn tồn tại; bản vá không thay thế kiểm soát trùng ở server.

### 2. Gắn doanh thu theo liên kết lịch sử của phiếu

`txPayments` bỏ teacherId trong khi UI fallback theo nhiều nguồn, khiến một phiếu của lớp cũ còn khớp giáo viên/lớp hiện tại. Bản vá giữ liên kết nguồn và dùng thứ tự fallback loại trừ. `teacherPaymentAttribution.ts` dùng chung một quy tắc cho lọc phiếu của từng GV.

Không sửa phiếu 600k, học sinh hoặc lớp để chữa tổng hiển thị. Dữ liệu chỉ có tên legacy vẫn cần tương thích; trường hợp liên kết thiếu/mơ hồ hoặc ID không còn trong danh mục phải được rà riêng, không tự gán doanh thu. Chưa chứng minh parity toàn bộ dữ liệu Prod với bản vá mới; tổng 21,5m/35 phiếu và chênh 600k là bằng chứng audit trước sửa, không phải kết quả readback sau deploy.

### 3. Phép đo và tên gọi khác phạm vi

Số HS trong tháng không cùng tập với HS đang học hiện tại; số HS còn nợ không phải tiền đã thu; buổi nghỉ không phải buổi dạy. Nhãn được gắn đúng đơn vị/phạm vi, giữ cách tính hợp lệ. Lọc phiếu confirmed cho tiền thực thu ở Lớp/GV làm thống nhất với Tổng quan/Báo cáo.

### 4. Nội dung hướng dẫn trộn mô hình

Đối chiếu `tuitionDueDay` trên App/Settings/Finance và allowed settings fields: field được đọc/lưu để tương thích, không tham gia tính ngày đến hạn của kỳ tháng hiện tại. `functions/src/finance/monthlyTuition.ts` dùng `getPeriodBounds`, ngày neo thỏa thuận và `periodEndExclusive` để thiết lập `dueDate`.

`getTuitionAccountState` trong `measures.ts` vẫn phục vụ dữ liệu legacy ở nhiều màn; chu kỳ và ngưỡng thu không thể dùng như mô tả chung cho mô hình tháng. Vì vậy chỉ sửa lời giải thích, giữ field và logic tương thích; không xóa consumer hoặc chuyển đổi lịch sử.

## File thay đổi và lý do

| File trong release checkout | Vai trò |
| --- | --- |
| src/helpers.ts, src/scheduleClock.ts | Chuẩn hóa cách viết giờ, parser và nhận diện buổi chính xác; phát hiện lệch lịch sử để review. |
| src/OperationsTab.tsx, src/OverviewTab.tsx | Cùng giờ/khóa buổi, trạng thái cần kiểm tra và hành động phù hợp. |
| src/useAppData.ts | Bảo toàn teacherId trên Payment DTO; không refactor fetch/cache/reload. |
| src/teacherPaymentAttribution.ts, src/TeachersTab.tsx | Phân bổ phiếu lịch sử, nhãn phạm vi và điều khiển mobile. |
| src/ClassesTab.tsx | Nhãn đơn vị/kỳ thu; chỉ tính tiền phiếu hợp lệ. |
| src/FinanceTab.tsx, src/Layout.tsx | Search mobile và thuật ngữ vùng tài chính. |
| src/ReportsTab.tsx | Header responsive, nhãn số dư tính lại, tách buổi nghỉ và buổi học. |
| src/StudentsTab.tsx, src/ScoresTab.tsx | Mã HS/trạng thái trên mobile; nhãn Hệ số. |
| src/measures.ts, src/SettingsTab.tsx | Diễn giải cảnh báo đúng loại/đơn vị/thời điểm và nội dung học phí đã xác minh. |
| tests/uiAuditFunctional.test.tsx | 8 trường hợp chức năng/SSR/bridge và ngoại lệ. |
| tests/uiAuditPresentation.test.tsx | Diễn giải đối soát, link kỳ, đếm buổi, nhãn báo cáo/lớp và loại phiếu nháp. |
| tests/browser/ui-audit.html, tests/browser/uiAuditFixture.tsx | Fixture component thật để tái lập kiểm tra browser local; không nằm trong entry build phát hành. |

## Kiểm thử đã chạy

- RED trước vá: bốn kiểm tra tái hiện chuẩn hóa giờ, lịch Operations, teacherId DTO và phiếu bị cộng cho hai GV đều thất bại như dự kiến.
- GREEN sau vá: `tsx tests/uiAuditFunctional.test.tsx` **8/8 PASS**.
- `tsx tests/uiAuditPresentation.test.tsx`: **PASS**. Fixture ban đầu gắn trạng thái off không đúng hợp đồng hiện tại; đã sửa fixture dùng `content: 'Lớp nghỉ'` để kiểm đúng `isLessonOffLog`, không đổi logic nhận diện nghỉ.
- `npm.cmd run lint`: **PASS**. Lượt đầu UI thiếu import formatDate đã sửa trước khi hoàn tất.
- `npm.cmd run build`: **PASS**.
- `npm.cmd run build:admin:production`: **PASS**, tạo artifact local, **không deploy**.
- `npm.cmd run test:domain`: **6 suite PASS**.
- Contracts `scoresUi`, `studentsFinanceEntry`, `rosterConsistency`: **PASS**.
- `git diff --check`: **PASS**.
- Browser local: tìm/lọc GV, tìm phiếu, search Công nợ, mã HS mobile, nhãn Hệ số, bảng Lớp desktop, header Báo cáo320/390/desktop1280 và callback lưu bản nháp Diary: **PASS trong phạm vi trên**.

Build vẫn có cảnh báo chunk lớn và import động/tĩnh có sẵn. Chưa tối ưu bundle trong nhóm sửa này. Không chạy lại toàn bộ Rules/emulator vì không đổi server/schema/quyền; không coi đây là bằng chứng E2E ghi server, offline/retry hoặc phân quyền.

## Ảnh và bằng chứng

Ảnh dưới là component thật trên fixture local, dữ liệu giả lập; không phải ảnh Prod đã cập nhật.

![Báo cáo mobile sau sửa](C:/Users/Admin/QUAN_LY_TOAN_NK_FIREBASE/output/ready/ui-fixes-2026-10-18/reports-mobile-390.png)

- `reports-mobile-390.json`: tọa độ điều khiển; trang390, nội dung385, input/nút ở các hàng riêng.
- `diary-local-saved-draft.json`: callback từ form thật giữ `caDay: 9h30`, không có request ghi.
- `teachers-mobile.png`, `students-mobile-320.png`, `classes-desktop.png` và các DOM `.txt`: nhãn và điều khiển đã thử.

## Rủi ro còn lại và bước tiếp theo

1. Nghiệm thu bản vá Hosting cô lập, kiểm tra lại chính phiếu HS073 ở chi tiết GV và so tổng GV với nguồn cùng thời điểm. Chỉ phát hành sau khi duyệt; rollback bằng Hosting version trước, không rollback dữ liệu vì bản này không sửa dữ liệu.
2. Sau phát hành, tải lại app và kiểm tra cache/DTO mới; đọc lại nhật ký nghi lệch giờ, lập danh sách review riêng nếu có. Không tự sửa giờ cũ hoặc tạo buổi thay thế.
3. Sắp lại **các modal hiện có** theo nhóm nhỏ: Chi tiết HS/Học phí trước, sau đó Chi tiết Lớp/GV và Ghi buổi. Giữ header ngữ cảnh, nhóm thông tin liên quan, footer hành động ổn định; không đổi field, quyền, filter hoặc thao tác nghiệp vụ.
4. Quan sát thêm local: khi tìm không có phiếu, pager hiện `1–0 / 0 mục` (P3 trình bày, chưa sửa trong phạm vi 9 mục). Có thể xử lý cùng lần rà empty state/pager sau.
5. Bốn kỳ nộp vượt 2,4m giữ quy trình owner rà từng kỳ; cảnh báo mới không phải phê duyệt repair. HS074 vẫn giữ kỳ10B theo quyết định owner.

**Verdict: READY FOR OWNER REVIEW — LOCAL PASS. Production deployment, readback parity và ghi server với bản mới: NOT TESTED / NOT DEPLOYED.**
