# Đã kiểm tra hồ sơ công nợ — kết quả triển khai local

## Kết quả

Spec: ../specs/TUITION_ACCOUNT_REVIEW_SPEC_2026_10_10.md. CHƯA DEPLOY, không xác nhận hoặc thay đổi bất kỳ dữ liệu production nào. Production vẫn Hosting 554da33, financeWrite 00017-biy.

## Files và phạm vi

- functions/src/finance/tuitionReviewState.ts: hợp đồng snapshot thuần dùng chung server/loader; xác nhận chỉ hiệu lực khi snapshot khớp và chưa có khoản cần thu phát sinh.
- functions/src/finance/tuitionAccountReview.ts + service.ts: finance.adjust, transaction/idempotency/audit, snapshot và review version bắt buộc, chặn nợ xác định, lưu người/tên/thời điểm và mở lại. Không ghi kỳ hoặc phiếu.
- functions/src/finance/migrationCli.ts: chặn importer ghi đè account có review; không tự xác nhận từ import.
- src/data/adapters/firebase/adminDataBridge.ts: bounded read account hiện có, suy ra snapshot/eligible/valid cho từng học sinh. Không thêm Rules hoặc collection mới.
- src/data/adapters/firebase/adminWriteBridge.ts: action mới và server read-back version/status/snapshot trước ACK.
- src/types.ts, useAppData.ts, useDomains.ts, App.tsx: giữ field đọc suy ra qua cache, nối action, cập nhật local sau read-back, reload qua luồng hiện có. Không thêm field tuitionReview vào student Firestore.
- ModalFinance.tsx: khối nhỏ trong chi tiết công nợ, Đã kiểm tra → xác nhận Không còn khoản cần thu, không nhập lý do; Mở lại kiểm tra, người/ngày xác nhận. Khóa bấm lặp, không toast lỗi hai lần. Theo toan-nk-ui, không redesign form.
- FinanceTab.tsx: lọc Đã kiểm tra, ẩn review hợp lệ ở phạm vi hiện hành; vẫn giữ nợ thực tế. Historical scope không dùng xác nhận hiện tại để che cảnh báo; desktop/mobile cùng nhãn.
- OverviewTab.tsx: không đếm cảnh báo hồ sơ đã xác nhận hợp lệ nếu không có nợ.
- package.json + tests/tuitionAccountReview.test.ts + tests/firebase/integration/tuitionAccountReview.cjs: kiểm thử trạng thái và transaction.

## Bằng chứng

- npm.cmd run lint, npm.cmd run build, npm.cmd run functions:build PASS.
- test:domain gồm test mới PASS; functions test suite PASS.
- Emulator demo-nk-local: Rules + adminDataBridge integration PASS, review transaction PASS: lưu/read-back, replay, thiếu quyền, version/snapshot conflict, mở lại, chặn nợ 500k, không tạo phiếu/đổi số dư account, 2 lệnh đồng thời chỉ 1 thành công.
- Unit: không kỳ; snapshot đổi; mở lại; kỳ tương lai tới hạn làm mất hiệu lực; waived; partial; thứ tự snapshot ổn định.
- git diff --check PASS; build còn cảnh báo bundle lớn/dynamic import sẵn có.
- UI authenticated/mobile E2E NOT_RUN. Emulator gọi service trực tiếp; chưa chứng nhận end-to-end callable/gate/auth trên production. Quyền/gate callable financeWrite hiện có giữ nguyên.

## Giới hạn và bước tiếp theo

- Không tự ẩn mọi học sinh đã nghỉ: cần xác nhận rõ, tránh giấu nợ. Nếu nút bị khóa vì còn kỳ có tiền phải thu, xử lý Không thu theo kỳ trước.
- Snapshot đổi khi học sinh/phiếu/kỳ/thỏa thuận đổi, kể cả sửa hồ sơ không ảnh hưởng tiền; thiết kế thận trọng, có thể phải kiểm tra lại.
- Xác nhận không sửa báo cáo/chứng từ lịch sử, không thay cho miễn một kỳ hoặc sửa ngày nghỉ.
- Khi owner duyệt deploy: tách patch này từ main dirty sang release 554da33, không kèm học phí pending. Build/kiểm thử lại, Functions financeWrite trước Hosting, pilot UI một hồ sơ owner duyệt và read-back. Không apply hàng loạt.
