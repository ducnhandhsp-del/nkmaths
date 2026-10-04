# Triển khai sửa Học phí, giữ UI production — 04/10/2026

Spec: [giữ UI prod và sửa nghiệp vụ](../../specs/FINANCE_PRODUCTION_UI_PRESERVATION_AND_WORKFLOW_FIX_SPEC_2026_10_04.md).

## Kết quả code

FinanceTab khôi phục cấu trúc render toolbar/CSS/filter từ source production `dae3c2b`, đã đối chiếu với màn prod trong lượt khảo sát. Tiêu đề, tabs, bộ chọn tháng/lớp/tìm kiếm và action trở lại toolbar cũ; bốn KPI và bảng tiếp ngay sau. Bỏ panel Lọc thêm, hàng export mới, scope strip, khối chi tiết kỳ chèn giữa trang và action mobile mới. Bấm hàng/số kỳ mở modal tài chính hiện có. Giữ nút thu bổ sung/biên lai mà prod đã có.

Tên cột tại chỗ: Số kỳ, Còn thiếu, Ngày thu/Ngày chi, Tháng học phí. Bộ chọn tháng phiếu thu/chi có nhãn Tháng thu/Tháng chi tại control cũ. Form giữ cấu trúc prod, dùng Sửa phiếu thu/chi và Lưu; Kỳ dịch vụ đổi thành Kỳ học phí.

Cơ chế monthly/snapshot mức riêng, scope số kỳ/tiền/KPI, ngày chốt lịch sử, server read-back trước thu kỳ cũ và read-back sau ghi được giữ từ đợt trước. Mặc định Tất cả kỳ là thay đổi phạm vi nghiệp vụ đã được spec cho phép. Nháp/hủy cũ vẫn xuất hiện trong danh sách cùng badge, không bị lọc mất vì bỏ panel trạng thái mới. Không tự xác nhận chúng; KPI chỉ cộng phiếu đã ghi nhận.

Lỗi retry phát hiện trong đợt này: phiếu mới trước đây để docNum rỗng trong form và domain sinh ID khi submit. Form nay cấp docNum một lần lúc mở, giữ nguyên khi retry. Phiếu mới không có kỳ tháng hợp lệ bị chặn bằng thông báo trong luồng hiện có; không tạo khoản mới dựa vào cycle điểm danh. Phiếu cũ còn giữ khả năng đọc/sửa theo contract hiện hành.

Thay đổi backend một nút Lưu (finance.create + finance.confirm, không tạo nháp âm thầm) đã có trong dirty worktree trước đợt này; được kiểm tra lại và đưa vào candidate staging cùng frontend. Không quy toàn bộ dirty diff thành code mới của lượt này. Mapping người thu, hidden fields, same-ID direct edit và các sửa lỗi trước được bảo toàn.

## File thuộc lượt này

- `src/FinanceTab.tsx`: khôi phục UI prod, bỏ UI mở rộng staging, giữ selector/logic monthly.
- `src/ModalFinance.tsx`: thuật ngữ, mã draft form ổn định khi retry, chặn tạo mới không có kỳ tháng.
- `tests/fixtures/finance-consistency.tsx`: mô phỏng lỗi lưu để kiểm tra form/ID trên browser, không gọi Firebase.
- Tài liệu handoff/report: ghi trạng thái candidate và giới hạn chứng cứ.

## Kiểm tra đã chạy

| Lớp | Kết quả và phạm vi |
|---|---|
| TypeScript | `npm.cmd run lint` PASS, Node heap 8GiB |
| Build | Build thường và Admin staging PASS; warning chunk lớn/static-dynamic import còn tồn tại |
| Domain regression | PASS: mức500, partial600, tháng thu khác tháng học phí, lịch sử và timezone, missing-period/review |
| Functions tests | `npm.cmd --prefix functions test` PASS, gồm monthly/cutover/cycle guards và các regression hiện có |
| Local browser desktop | Toolbar/KPI/bảng trở lại cấu trúc prod; tìm HS0: 1kỳ, 500000, KPI khớp |
| Local browser mobile | Công nợ390×844, Phiếu thu/chi360×800; pageWidth≤viewport, control tháng/lớp/người chi tại vị trí cũ |
| Receipt form lỗi giả lập | Hai lần Lưu cùng mã `PT-20261004-60B44E0F`, amount500000, giữ Người thu cũ; dialog còn mở |
| Expense form lỗi giả lập | Hai lần Lưu cùng mã `PC-20261004-6EE073F5`, amount120000, dialog còn mở |
| Diff whitespace | `git diff --check` PASS; chỉ warning LF/CRLF |

Ảnh fixture desktop1366×768: `output/audits/finance-2026-10-04/candidate-fixture-desktop.jpg`. Đây là dữ liệu giả lập local, không phải số liệu production. Fixture tắt quyền tạo trên bảng nên action thu không hiện; không dùng ảnh này để chứng minh đầy đủ action quyền production.

Mô phỏng lỗi bằng callback onSave từ chối trong fixture chỉ chứng minh form không đóng và ID không đổi; không chứng minh timeout mạng trước/sau commit thực, callable replay, aggregate hay audit. Evidence service pilot trước ở `output/audits/finance-2026-10-03/staging-direct-edit-FINEDIT_F81641EB.json` là bằng chứng riêng của compiled service, không thay browser/deployed callable.

## Candidate và giới hạn nghiệm thu

Source HEAD `b297220d29a85375e3be5fdc7f23386e95bde8ca`, dirty worktree; chưa commit. Staging đã phát hành qua safe wrapper:

- Hosting `/assets/app-BLN_zD7x.js`, SHA256 `83177f05766f5c9842d1ce0f63b3ae7052c9c5029f31c040034d713c88da3d46`; remote khớp artifact lúc `2026-10-04T04:58:32.873Z`, Cache-Control no-store.
- Riêng `financeWrite(asia-southeast1)` cập nhật thành công; compiled artifact SHA256 `f1592f6e9bc9994cd4c340a53b35c883b57d9e569e0bdf7eae8308b54e0a35c3`. CLI xác nhận update, wrapper verification=null cho Functions; không tuyên bố đã so hash binary remote.
- Candidate QA verified=true lúc `2026-10-04T05:00:21.550Z`, HTTP200, routing locked.
- Browser live kiểm tra cả3 tab: toolbar theo prod, nhãn Ngày thu/Ngày chi/Tháng học phí, không còn panel mới. Ảnh `output/audits/finance-2026-10-04/staging-restored-debt.jpg`, viewport1358×597, pageWidth1353.
- Source SHA256: FinanceTab `730d38d6c04b0f156980454dbfc75d9919b47c63612dda038477de70defbeb70`; ModalFinance `049b072b9ab49a9801821504cd5def5a716850b92fe8a1bffb1f46c36d79ea36`; finance service `c720b6973058adbaa020bb103585080994294555a489354521542065a6985cf6`.

Pilot service staging sau deploy:6/6 PASS, verified=true, prefix `FINEDIT_0C97CD7B`; read-back phiếu thu cùngID/version2/amount550000, periodPaid550000/balance50000; phiếu chi cùngID/version2/amount120000. Replay/conflict/hidden fields/quyền/dependency guards đạt. CleanupVerified=true và stagingLockVerified=true; fingerprint toàn bộ business collections trước/sau giống nhau. Artifact `output/audits/finance-2026-10-03/staging-direct-edit-FINEDIT_0C97CD7B.json` (script giữ thư mục ngày03). Layer vẫn là compiled service gọi Firestore, không phải browser/deployed callable.

Chưa deploy production. Chỉ xóa fixture của pilot, đã xác minh cleanup; dữ liệu vận hành giữ fingerprint ban đầu. Fixture local chỉ tồn tại dưới tests và không thuộc artifact Hosting.

Staging đã inventory có0 agreement/0kỳ tháng; UI có85 hồ sơ, raw Firestore86 document. Không migration dữ liệu thật trong đợt này. Các hàng thiếu kỳ hiện Cần kiểm tra/—, không dùng attendance để dựng nợ.

Chưa đủ để tuyên bố Full audit PASS: còn cần đối chiếu ảnh prod/candidate cùng dataset/quyền và toàn bộ form/mobile; browser pilot ghi qua callable đã deploy với fixture monthly; timeout thực; performance so baseline và cross-screen read-back tiền. Candidate phục vụ owner review UI trước gate production. Không lấy deploy verified=true làm nghiệm thu dữ liệu.
