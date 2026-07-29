# UI Modal Registry And Settings/Scores Audit

Ngày: 29/07/2026
Phạm vi: toàn bộ modal Admin UI; audit sâu Settings và Điểm số
Chế độ: chỉ đọc và phân tích; chưa sửa UI, handler, schema hoặc Firebase

## 1. Phương pháp

Audit không kết luận theo tên component. Với mỗi modal ghi, luồng được lần theo từ state mở modal, props đầu vào, state form, validation, submit handler, domain hook, Firebase adapter đến Functions transaction khi có ghi Firestore.

Các tiêu chí đối chiếu:

- primitive modal và geometry desktop/mobile;
- accessible name, dialog semantics, focus trap, Escape, backdrop và trả focus;
- busy/loading và chống đóng hoặc submit lặp;
- dirty-state và nguy cơ mất dữ liệu chưa lưu;
- nguồn dữ liệu, validation, payload và conflict guard;
- code tự dựng có trùng primitive chung hay có lý do nghiệp vụ.

## 2. Registry modal

| Khu vực | Modal | Loại | Primitive hiện tại | Có ghi | Ghi chú |
|---|---|---|---|---:|---|
| Học sinh | StudentModal | Tạo/sửa | FormModalBoundary | Có | Form nghiệp vụ riêng |
| Học sinh | StudentDetailModal | Chi tiết/cập nhật nhanh | DetailModal | Có một phần | Facebook, nhận xét, trạng thái |
| Lớp | ClassModal | Tạo/sửa | FormModalBoundary | Có | Form nghiệp vụ riêng |
| Lớp | BulkTransferModal | Chuyển lớp | FormModalBoundary | Có | Ghi hàng loạt |
| Lớp | ClassDetailModal | Chi tiết | DetailModal | Không trực tiếp | Chuyển sang modal sửa/xác nhận |
| Giáo viên | TeacherModal | Tạo/sửa | FormModalBoundary | Có | Form nghiệp vụ riêng |
| Giáo viên | Chi tiết giáo viên | Chi tiết | DetailModal | Không trực tiếp | Action mở sửa/ngừng dạy |
| Vận hành | DiaryModal | Ghi/sửa buổi | FormModalBoundary | Có | Gồm điểm danh |
| Vận hành | DiaryDetailModal | Chi tiết | DetailModal | Không trực tiếp | Có action mở sửa |
| Vận hành | Xác nhận nghỉ buổi | Xác nhận ghi | FormModalBoundary | Có | Modal nhỏ đặc thù |
| Tài chính | PaymentFormModal | Phiếu thu | FormModalBoundary qua FinanceFormShell | Có | Form nghiệp vụ riêng |
| Tài chính | ExpenseFormModal | Phiếu chi | FormModalBoundary qua FinanceFormShell | Có | Form nghiệp vụ riêng |
| Tài chính | FABModal | Thu/chi nhanh | FormModalBoundary | Có | Form hợp nhất |
| Tài chính | InvoiceModal | Biên lai | Overlay receipt riêng | Không | Phục vụ xem/in |
| Tài chính | ExpenseModal | Phiếu chi | Overlay receipt riêng | Không | Phục vụ xem/in |
| Tài chính | FinanceDetailModal | Chi tiết học sinh | DetailModal | Không trực tiếp | Chỉ xem |
| Thuê phòng | PaymentModal | Thu tiền thuê | FormModalBoundary | Có | Form riêng |
| Thuê phòng | VoidPaymentModal | Hủy phiếu | ModalForm | Có | Có lý do audit |
| Thuê phòng | SlotFormModal | Tạo/sửa suất | ModalForm | Có | Form chuẩn |
| Thuê phòng | RentalReceiptModal | Biên lai | Overlay receipt riêng | Không | Phục vụ xem/in |
| Thuê phòng | Chi tiết suất thuê | Chi tiết | DetailModal | Không trực tiếp | Action mở form khác |
| Điểm số | AssessmentModal | Tạo/sửa khảo sát | DetailModal | Có | Dùng detail shell làm form |
| Điểm số | ScoreEditor | Nhập/chốt/mở lại | DetailModal | Có | Form ma trận đặc thù |
| Điểm số | ScorePickerModal | Chọn khảo sát | DetailModal | Không | Selector |
| Điểm số | StudentScoreHistory | Lịch sử | DetailModal | Không | Chỉ xem |
| Điểm số | Chi tiết khảo sát | Chi tiết/action | DetailModal | Không trực tiếp | Mở sửa, ghi điểm hoặc hủy |
| Cài đặt | QRModal | Xem trước | ModalWrap/ModalBase cũ | Không | Legacy modal |
| Cài đặt | TemplateModal | Tạo/sửa mẫu local | ModalWrap/ModalBase cũ | Có local state | Chưa ghi Firestore ngay |
| Toàn app | DeleteModal | Xóa/hủy/lifecycle | ModalWrap/ModalBase cũ | Có | Destructive flow |
| Dùng chung | ConfirmDialog | Xác nhận | uiSystem ConfirmDialog | Không tự ghi | Được gọi từ useConfirm |

Kết luận registry: có bốn primitive modal hoạt động song song: `FormModalBoundary`, `ModalForm`, `DetailModal` và legacy `ModalBase/ModalWrap`. Các receipt overlay là nhóm thứ năm nhưng có mục đích xem/in riêng, không nên ép vào FormModal.

## 3. Luồng Settings đã kiểm chứng

### 3.1 Settings Firestore

`SettingsTab.handleSaveAll` kiểm tra học phí, hạn đóng, niên khóa và quyền ghi. Với profile Firebase, payload đi qua:

`SettingsTab.handleSaveAll`
→ `App.saveFirebaseSettings`
→ `firebaseReportsWrite.saveAppSettings(payload, expectedVersion)`
→ reload dữ liệu nền.

Ghi chỉ được mở cho owner khi capability `reports` hợp lệ. `expectedVersion` được truyền để bảo vệ ghi đè. Sau khi Firestore thành công, app mới ghi local settings và cập nhật `lastSavedKey`.

Không phát hiện modal Settings nào tự ghi Firestore production ngoài nút lưu toàn bộ.

### 3.2 Mẫu Zalo

`TemplateModal` chỉ gọi `handleSaveTpl`. Handler này cập nhật React state `templates`, chọn mẫu vừa sửa và đóng modal. `localStorage` chỉ được cập nhật sau đó trong `handleSaveAll` qua `saveTemplates(templates)`.

Do đó chữ “Đã lưu mẫu Zalo” hiện tại có nghĩa “đã đưa vào bản nháp của màn Settings”, chưa phải đã lưu bền vững.

## 4. Luồng Điểm số đã kiểm chứng

### 4.1 Tạo/sửa khảo sát

`AssessmentModal.submit`
→ validation tên/lớp/ngày/thang điểm/hệ số
→ `ScoresTab.saveAssessment`
→ `useScores.saveAssessment`
→ kiểm tra live contract và write capability
→ chụp roster từ enrollment hoặc roster hiện hữu
→ Firebase scores bridge
→ `scoresWrite/saveAssessment`
→ Firestore transaction với version check và roster fingerprint
→ reload canonical data.

### 4.2 Nhập/chốt điểm

`ScoreEditor.submit`
→ validate từng điểm và trạng thái
→ bắt buộc đủ kết quả khi chốt
→ confirm chốt
→ `useScores.saveScoreDraft`
→ live-contract guard
→ gửi expected roster, updatedAt và version
→ Functions transaction
→ phát hiện `SCORE_CONFLICT` hoặc `ROSTER_CHANGED`
→ reload canonical data.

Desktop table và mobile card cùng đọc/ghi state `rows`; chúng không phải hai nguồn dữ liệu khác nhau. Bảng nhập điểm tự dựng là form ma trận đặc thù, không phù hợp để thay máy móc bằng `DataTable`.

## 5. Phát hiện

### M-01 — Medium — Legacy ModalBase không có accessible name

Liên quan:

- `src/UIComponents.tsx:133-159`
- `src/SettingsTab.tsx:186-245`

Kịch bản: mở QR hoặc modal thêm/sửa mẫu Zalo bằng screen reader. Node có `role="dialog"` và `aria-modal="true"` nhưng không có `aria-label` hoặc `aria-labelledby`, nên dialog không có tên truy cập ổn định.

Nguyên nhân gốc: `ModalBase` tách header ra children nhưng API không nhận `title/label`.

Ảnh hưởng production: không làm sai dữ liệu; làm giảm khả năng thao tác bằng công nghệ hỗ trợ và lệch contract modal mới.

Sửa tối thiểu: chuyển QR/Template sang `DetailModal` hoặc `ModalForm`; không tiếp tục mở rộng `ModalBase`.

Test cần bổ sung: render modal và assert `role=dialog` có accessible name.

### M-02 — Medium — ModalBase không có busy contract và khôi phục body scroll không an toàn

Liên quan:

- `src/UIComponents.tsx:133-159`
- `src/UIComponents.tsx:265-296`

Kịch bản 1: modal destructive đang xử lý nhưng Escape hoặc backdrop vẫn gọi `onClose`, vì `ModalBase` không biết `isSaving`.

Kịch bản 2: nếu modal legacy được mở chồng trên modal khác, khi unmount nó gán `document.body.style.overflow=''` thay vì khôi phục giá trị trước đó; modal còn lại có thể mất scroll lock.

Nguyên nhân gốc: legacy primitive tự triển khai focus/scroll/busy, trùng với `DetailModal` và `FormModalBoundary`.

Ảnh hưởng production: thao tác ghi không tự bị hủy, nhưng UI có thể đóng trong khi mutation còn chạy; người dùng khó xác định kết quả và modal stack có thể cuộn nền.

Sửa tối thiểu: chuyển `DeleteModal` sang ConfirmDialog/FormModal phù hợp; loại bỏ consumer của ModalBase trước khi deprecate.

Test cần bổ sung: Escape/backdrop khi busy; nested modal giữ body lock đến khi modal cuối đóng.

### M-03 — Medium — TemplateModal báo “đã lưu” trước khi dữ liệu được persist

Liên quan:

- `src/SettingsTab.tsx:208-245`
- `src/SettingsTab.tsx:358-367`

Kịch bản: thêm hoặc sửa mẫu, thấy toast “Đã lưu mẫu Zalo”, sau đó reload hoặc rời app mà chưa nhấn “Lưu cài đặt”. Thay đổi biến mất vì `saveTemplates()` chưa chạy.

Nguyên nhân gốc: cùng một từ “lưu” được dùng cho cập nhật draft state và persist toàn bộ Settings.

Ảnh hưởng production: không ảnh hưởng Firestore nghiệp vụ, nhưng có thể mất mẫu Zalo người dùng tưởng đã lưu.

Sửa tối thiểu an toàn, chọn một:

1. đổi toast thành “Đã cập nhật bản nháp — nhấn Lưu cài đặt để hoàn tất”; hoặc
2. persist local template ngay trong handler và vẫn giữ nút Lưu cài đặt cho settings Firestore.

Phương án 1 ít thay đổi hành vi nhất.

Test cần bổ sung: thêm/sửa mẫu, xác minh dirty state và nội dung cảnh báo trước khi reload.

### M-04 — Medium — TemplateModal đóng làm mất nội dung sửa mà không cảnh báo

Liên quan:

- `src/SettingsTab.tsx:208-245`

Kịch bản: sửa tên/nội dung mẫu, bấm Escape, backdrop hoặc nút đóng. Modal đóng ngay và state cục bộ bị reset ở lần mở sau.

Nguyên nhân gốc: modal không lưu initial signature và không có dirty-close guard như `AssessmentModal`.

Ảnh hưởng production: mất nội dung người dùng vừa soạn; không làm sai dữ liệu đã persist.

Sửa tối thiểu: thêm initial signature và confirm khi đóng nếu dirty; hoặc chuyển sang `ModalForm` có hook request-close dùng chung.

Test cần bổ sung: close pristine không hỏi; close dirty hỏi; hủy confirm giữ nguyên form.

### L-01 — Low — Settings có breakpoint hook tự dựng

Liên quan:

- `src/SettingsTab.tsx:16-24`

`useIsMobile(640)` trùng vai trò với `useIsMobileViewport` canonical nhưng dùng breakpoint khác 767px. Khoảng 640–766px có thể khiến geometry Settings khác các tab còn lại.

Sửa tối thiểu: sau khi modal legacy được dọn, chuyển sang hook canonical và kiểm tra layout ở 640, 767 và 768px.

### L-02 — Low — Xóa mẫu Zalo dùng confirm inline riêng

Liên quan:

- `src/SettingsTab.tsx:481`

Xác nhận xóa được render như panel inline trong card, trong khi các hành vi destructive khác dùng ConfirmDialog. Không có lỗi dữ liệu vì handler vẫn giữ tối thiểu một mẫu.

Sửa tối thiểu: dùng ConfirmDialog dùng chung nhưng giữ nguyên rule `templates.length > 1`.

### L-03 — Low — AssessmentModal dùng DetailModal như form

Liên quan:

- `src/ScoresTab.tsx:173-267`

Modal có validation và dirty guard tốt, nhưng không có `<form onSubmit>`. Vì vậy Enter trong input không có submit contract như các FormModal khác; thuộc tính HTML `required` không tham gia native submit, dù validation thủ công đã bảo vệ dữ liệu.

Ảnh hưởng production: không làm lọt payload sai; trải nghiệm bàn phím không đồng bộ.

Sửa tối thiểu: thêm chế độ form cho DetailModal hoặc dùng `ModalForm` với layout hai cột. Không đổi payload hay validation.

Test cần bổ sung: Enter submit một lần; busy không submit lặp; Escape dirty mở confirm.

### L-04 — Low — Thuật ngữ modal Điểm số chưa hoàn toàn thống nhất

Trong cùng flow còn xen kẽ “bài kiểm tra” và “khảo sát”, đặc biệt tiêu đề tạo/sửa so với confirm hủy. Đây là lệch nội dung, không phải lỗi dữ liệu.

Sửa tối thiểu: chọn thuật ngữ sản phẩm canonical rồi thay text-only, không đổi type/collection `assessment`.

## 6. Những phần tự dựng nên giữ

- `ScoreEditor` desktop table/mobile card: cùng state, cùng validation và có thao tác nhập ma trận đặc thù.
- `ScorePickerModal`: selector nghiệp vụ, phù hợp DetailModal.
- `StudentScoreHistory`: bảng/card chỉ xem, phù hợp DetailModal.
- Receipt modal Tài chính/Thuê phòng: có paper/print geometry riêng.

Không nên ép các phần này vào DataTable/FormModal nếu việc chuyển đổi không giữ được keyboard flow, sticky header, nhập liên tiếp và in ấn.

## 7. Thứ tự sửa đề xuất

1. Chuyển `TemplateModal` sang modal canonical, thêm dirty-close guard và sửa thông báo draft.
2. Chuyển `QRModal` sang DetailModal nhỏ.
3. Chuyển xác nhận xóa mẫu sang ConfirmDialog.
4. Chuyển `DeleteModal` khỏi ModalBase; sau khi hết consumer, deprecate `ModalWrap/ModalBase`.
5. Chuẩn hóa `AssessmentModal` theo form contract nhưng giữ nguyên validation/payload.
6. Chỉ text-cleanup thuật ngữ Điểm số sau khi owner chọn tên canonical.
7. Giữ nguyên `ScoreEditor`, chỉ bổ sung test keyboard/responsive; không refactor bảng nhập điểm trong phase này.

## 8. Kết luận

Không phát hiện lỗi Critical hoặc High trong luồng modal Settings/Điểm số. Guard production của Điểm số đang đầy đủ ở cả UI, domain hook và Functions transaction. Rủi ro thật tập trung ở legacy modal accessibility/busy contract và khả năng người dùng hiểu nhầm mẫu Zalo đã được lưu bền vững.
