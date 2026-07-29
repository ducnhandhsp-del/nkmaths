# Audit Bước 3: Table, Card và CSS Responsive Legacy

Ngày: 29/07/2026

Phạm vi:

- Lịch sử học sinh.
- Bảng nhập điểm và lịch sử điểm.
- `AppComponents` table legacy.
- CSS desktop/mobile cũ trong Tài chính và Thuê phòng.

Chế độ: chỉ đọc và phân tích. Báo cáo này không cleanup code, không đổi dữ liệu và không thay đổi Firebase.

## Kết luận nhanh

Không phát hiện lỗi Critical. Có một lỗi High có thể làm biến mất toàn bộ danh sách Thuê phòng ở chiều rộng 721–767 px. Lịch sử đóng phí của học sinh chưa có mobile view. Bảng nhập điểm và lịch sử điểm là table tự dựng nhưng hiện có lý do nghiệp vụ và đã tách desktop/mobile đúng; không nên thay cơ học bằng `DataTable`.

## Phát hiện

### S3-01 — High — Danh sách Thuê phòng biến mất ở viewport 721–767 px

- Code liên quan:
  - `src/uiSystem.tsx:407`, `src/uiSystem.tsx:461-472`.
  - `src/RoomRentalTab.tsx:446`, `src/RoomRentalTab.tsx:472-479`.
  - `src/RoomRentalTab.tsx:506-529`.
- Kịch bản lỗi:
  1. Mở Thuê phòng ở thiết bị hoặc cửa sổ rộng từ 721 đến 767 px.
  2. `ResponsiveDataViews` chọn nhánh mobile vì breakpoint canonical là `max-width: 767px`.
  3. CSS mặc định vẫn áp dụng `.rental-mobile-list { display:none }`.
  4. Rule bật lại `display:grid` chỉ chạy ở `max-width:720px`.
  5. Nhánh desktop không được React render, nhánh mobile bị CSS ẩn; người dùng thấy không có bảng/card dù dữ liệu tồn tại.
- Nguyên nhân gốc: hai cơ chế chuyển view cùng tồn tại và dùng breakpoint khác nhau: React 767 px, CSS 720 px.
- Ảnh hưởng production: không làm mất hoặc ghi sai Firestore, nhưng có thể khiến người vận hành hiểu nhầm không có suất thuê/công nợ và bỏ sót thao tác thu tiền.
- Sửa tối thiểu, an toàn: để `ResponsiveDataViews` là nguồn quyết định duy nhất; bỏ hai rule CSS ẩn/hiện `.rental-desktop-table` và `.rental-mobile-list`, đồng thời giữ layout grid của mobile list bằng style/class không phụ thuộc breakpoint.
- Test cần bổ sung:
  - Render Thuê phòng tại 720, 721, 767 và 768 px.
  - Mỗi kích thước phải có đúng một data view hữu hình.
  - Xác nhận số card/row bằng số bản ghi và row/card click vẫn mở cùng detail.

### S3-02 — Medium — Lịch sử đóng phí trong chi tiết học sinh chỉ có raw table

- Code liên quan: `src/ModalStudent.tsx:400-444`.
- Kịch bản lỗi: học sinh có nhiều phiếu hoặc nội dung dài; trên mobile, bảng bốn cột bị ép trong chiều rộng modal, không có mobile card và wrapper ngoài dùng `overflow:hidden`. Cột nội dung có thể làm các cột khác khó đọc hoặc buộc nội dung co quá mức.
- Nguyên nhân gốc: phần lịch sử được viết trực tiếp bằng `<table>` trước khi có `ResponsiveDataViews`, chưa dùng contract table/card chung.
- Ảnh hưởng production: không đổi dữ liệu, nhưng tăng rủi ro đọc nhầm ngày, hình thức hoặc số tiền khi đối soát học phí trên mobile.
- Sửa tối thiểu, an toàn: giữ nguyên `allPayments`, thứ tự và formatter; bọc desktop table và mobile payment cards trong `ResponsiveDataViews`. Không đổi truy vấn hoặc phép tính `totalPaid`.
- Test cần bổ sung:
  - Desktop hiển thị đủ bốn cột.
  - Mobile hiển thị đủ ngày, nội dung, hình thức, số tiền cho từng phiếu.
  - Tổng tiền và số lần giống nhau giữa hai view.
  - Trường mô tả/hình thức rỗng vẫn dùng cùng fallback.

### S3-03 — Medium — Bảng nhập điểm là implementation riêng, có nguy cơ lệch contract nếu refactor thiếu test hành vi

- Code liên quan:
  - `src/ScoresTab.tsx:420-454`.
  - `src/ScoresTab.tsx:722-732`.
  - `tests/firebase/contracts/scoresUi.test.ts:30-39`.
- Kịch bản lỗi: khi sửa riêng desktop table hoặc mobile card, thao tác Enter, trạng thái Vắng/Miễn, khóa khảo sát đã chốt, nhận xét hoặc thứ tự roster có thể chỉ còn đúng ở một view.
- Nguyên nhân gốc: đây là editor tương tác cao nên không phù hợp trực tiếp với `DataTable`; desktop row và mobile card phải render control riêng. Contract test hiện chủ yếu dò source, chưa thao tác DOM.
- Ảnh hưởng production: nếu một lần cleanup sau này làm lệch hai nhánh, người dùng có thể nhập/chốt kết quả sai hoặc tưởng đã nhập đủ. Hiện chưa thấy lỗi dữ liệu cụ thể trong diff.
- Sửa tối thiểu, an toàn: giữ `ScoreEditor` và `ResponsiveDataViews`; chỉ tách control dùng chung ở mức hàng/card khi chứng minh không đổi keyboard, validation và lock contract. Không thay cơ học bằng `DataTable`.
- Test cần bổ sung:
  - Component test desktop và mobile với cùng roster.
  - Enter chuyển đúng input kế tiếp.
  - Vắng/Miễn xóa điểm và khóa input tương ứng.
  - Khảo sát finalized khóa mọi control ở cả hai view.
  - Payload save của hai view giống nhau.

### S3-04 — Low — Lịch sử điểm dùng raw table/card nhưng đã chuyển view canonical

- Code liên quan:
  - `src/ScoresTab.tsx:490-510`.
  - `src/ScoresTab.tsx:726-732`.
- Kịch bản lỗi: khi thêm một field vào table mà quên thêm vào card, desktop/mobile có thể hiển thị khác nhau.
- Nguyên nhân gốc: markup table và card được duy trì song song.
- Ảnh hưởng production: chỉ ảnh hưởng khả năng quan sát; không có action ghi trong lịch sử điểm và hiện các field nghiệp vụ chính đã parity.
- Sửa tối thiểu, an toàn: chưa cần refactor. Có thể tạo một view-model thuần dùng chung cho ngày, tên khảo sát, lớp, kết quả, hệ số và nhận xét; hai renderer chỉ lo layout.
- Test cần bổ sung: cùng một assessment/entry phải tạo đủ sáu giá trị nghiệp vụ ở desktop và mobile; kiểm tra trạng thái scored/absent/exempt/missing.

### S3-05 — Low — `AppTable` và các style helper là dead legacy code

- Code liên quan:
  - `src/AppComponents.tsx:21-72`.
  - `src/AppComponents.tsx:120-160`.
  - `src/App.tsx:23`.
- Bằng chứng lần theo import: toàn bộ `src` chỉ import `ErrorBoundary` và `MobileActionFab` từ `AppComponents`; không có consumer của `AppTable`, `TABLE_WRAP`, `TH_SHARED`, `TD_SHARED` hoặc `trStyle`.
- Kịch bản lỗi: developer nhìn thấy hai table system (`AppTable` và `DataTable`) và dùng nhầm legacy component cho màn mới, tạo thêm responsive behavior khác chuẩn.
- Nguyên nhân gốc: consumer cũ đã migrate nhưng export và CSS kèm theo chưa được xóa.
- Ảnh hưởng production hiện tại: không có runtime path, chủ yếu tăng bundle/source noise và nguy cơ tái sử dụng nhầm.
- Sửa tối thiểu, an toàn: sau khi duyệt audit, xóa riêng block table legacy và các constant chỉ phục vụ block đó; giữ nguyên các export còn được `App.tsx` dùng.
- Test cần bổ sung: TypeScript, production build và kiểm tra `rg` không còn import/usage trước khi xóa.

### S3-06 — Low — CSS chuyển desktop/mobile cũ trong Tài chính đã dư sau migration

- Code liên quan:
  - `src/FinanceTab.tsx:897-902`.
  - `src/FinanceTab.tsx:952-955`.
  - Nhánh canonical: `src/FinanceTab.tsx:814-891`, `src/FinanceTab.tsx:904-946`, `src/FinanceTab.tsx:956-990`.
- Kịch bản lỗi: hiện tại React chỉ render một nhánh nên CSS ẩn/hiện không gây lỗi. Tuy nhiên, một thay đổi breakpoint CSS sau này có thể che nhánh đang được `ResponsiveDataViews` render.
- Nguyên nhân gốc: migration sang `ResponsiveDataViews` giữ lại CSS switch của implementation cũ.
- Ảnh hưởng production hiện tại: chưa thấy sai dữ liệu hoặc mất view vì cả CSS và hook cùng dùng 767 px; rủi ro là regression tương tự S3-01.
- Sửa tối thiểu, an toàn: bỏ riêng các rule `.fin-ledger-*` và `.fin-expense-*` dùng để ẩn/hiện. Giữ `.finance-transaction-section` và block `.finance-desktop-only/.finance-mobile-only` ở toolbar vì chúng vẫn có consumer tại `src/FinanceTab.tsx:692-717`.
- Test cần bổ sung: 767/768 px chỉ có đúng một ledger/expense view; pager, row/card action và empty state parity.

### S3-07 — Low — CSS Thuê phòng đang trộn layout detail với switching data view

- Code liên quan: `src/RoomRentalTab.tsx:444-488`.
- Kịch bản lỗi: cleanup rộng tay toàn bộ media block để sửa S3-01 sẽ làm mất responsive geometry của toolbar, form lịch, detail summary và receipt.
- Nguyên nhân gốc: các rule chuyển table/card và các rule layout thực sự cần thiết nằm chung một chuỗi CSS.
- Ảnh hưởng production: nếu cleanup không khoanh vùng, modal/detail Thuê phòng có thể tràn hoặc khó thao tác trên mobile.
- Sửa tối thiểu, an toàn: chỉ xóa hai selector switching đã nêu ở S3-01; giữ và test các rule toolbar, schedule, detail, payment và receipt.
- Test cần bổ sung: smoke mobile form suất thuê, detail, lập phiếu thu và receipt ở 390 px; không thực hiện submit trong test production-data.

## Thứ tự cleanup đề xuất sau khi được duyệt

1. Sửa gap 721–767 px của Thuê phòng và thêm regression test.
2. Chuẩn hóa lịch sử đóng phí học sinh sang `ResponsiveDataViews`.
3. Xóa CSS switching dư trong Tài chính, không đụng toolbar responsive.
4. Xóa `AppTable` cùng helper dead code.
5. Giữ nguyên ScoreEditor; bổ sung test hành vi trước khi cân nhắc tách view-model lịch sử điểm.

Mỗi mục nên là một thay đổi nhỏ, chạy TypeScript, domain tests, scores contract và production build trước khi chuyển mục tiếp theo.

## Trạng thái xử lý

Đã xử lý ngày 29/07/2026:

- S3-01: bỏ CSS switching lệch breakpoint; `ResponsiveDataViews` là nguồn quyết định duy nhất.
- S3-02: lịch sử đóng phí dùng desktop table/mobile card từ cùng `allPayments`.
- S3-03: giữ nguyên `ScoreEditor`, bổ sung test hành vi chuyển focus và Vắng/Miễn.
- S3-05: xóa `AppTable` và các helper không còn consumer.
- S3-06: xóa CSS switching dư của ledger/expense, giữ CSS toolbar đang được dùng.
- S3-07: chỉ sửa selector switching, giữ nguyên responsive geometry của form/detail/receipt Thuê phòng.

S3-04 chưa cần refactor vì lịch sử điểm đã dùng `ResponsiveDataViews` và không có action ghi.
