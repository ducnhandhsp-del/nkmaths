# Không thu theo kỳ — sửa read-back và lý do, 10/10/2026

## Kết luận

Đã sửa local, CHƯA DEPLOY. Production vẫn ở release 4aecf79. Không sửa dữ liệu production, Rules, Functions hoặc mức phí. Giữ UI hiện có theo toan-nk-ui, chỉ rút gọn lý do.

## Nguyên nhân và phạm vi

- Ledger adjustments yêu cầu list có limit <= 100; read-back trước đây gọi collection không limit nên bị từ chối sau khi server đã ghi.
- HS023 / period-2026-07-15 đã được kiểm tra đọc trước đó: waived, amountDue=0, balance=0, version=2, lý do Nghỉ. Không cần áp dụng miễn lại.
- adminWriteBridge.ts: đọc server từng trang limit(100), orderBy(documentId()), startAfter; đọc hết ledger và giữ xác minh version/amountDue.
- ModalFinance.tsx: chỉ lớp lưu chung báo lỗi, form giữ lựa chọn khi lỗi. Dropdown Miễn / Khác / Học thử; bỏ input lý do Khác. Không sửa lý do lịch sử.
- tests/appSaveSafety.test.ts: hợp đồng nguồn cho pagination, một nơi báo lỗi và dropdown không có input thêm.
- tests/firebase/rules/firestore.rules.test.ts: tái hiện query không limit bị từ chối; query mới đọc đủ 101 bản ghi qua 2 trang, không trùng. Anonymous đọc và client ghi trực tiếp vẫn bị chặn.
- Spec đã cập nhật. Bản sửa cũng được đưa vào checkout release riêng, không mang tính năng học phí pending trong workspace chính vào release.

## Bằng chứng kiểm thử

- Main: npm.cmd run lint, npm.cmd run build, npm.cmd run test:domain PASS.
- Main emulator demo-nk-local: test:firebase:rules (Rules + adminDataBridge integration) PASS. Các log PERMISSION_DENIED ở assertFails là tình huống kiểm thử chủ động.
- Checkout release: lint, build, test:domain, git diff --check PASS.
- Build còn cảnh báo bundle lớn/dynamic import có sẵn; không phải lỗi build.
- Chưa kiểm thử UI đăng nhập thật, mobile hoặc bấm lưu thật production; không tuyên bố đã xác minh các tương tác này.

## Phát hành tiếp theo

Khi owner duyệt deploy: chỉ Hosting từ checkout release đã kiểm thử, dùng deploy-safe và xác minh artifact remote. Hotfix này không cần deploy Rules/Functions. Pilot một kỳ thử được duyệt, đọc lại và tải lại trang; không apply lại HS023 hoặc miễn hàng loạt.
