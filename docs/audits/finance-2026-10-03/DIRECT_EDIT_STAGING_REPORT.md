# Direct edit confirmed — triển khai và pilot staging

> Follow-up: production đã deploy từ `327ff54`; [audit production chưa PASS](DIRECT_EDIT_PRODUCTION_DEPLOY_AUDIT_REPORT.md). Trạng thái production bên dưới là tại thời điểm báo cáo staging, không phải trạng thái hiện tại.

Ngày: 03/10/2026. Runtime staging: `edd98dbe28055bc7f6350a95c92e2a97e7f80ade`.
Production vẫn là `871b69e` / docs baseline `eca040c`; **không deploy production** trong lượt này.

## Kết luận

Direct edit phiếu thu và phiếu chi confirmed cùng ID đã được triển khai ở UI,
bridge và Functions, theo [contract đã chốt](../../specs/FINANCE_CONFIRMED_DIRECT_EDIT_CONTRACT_2026_10_03.md).
Monthly finance pilot staging và full S6 regression đều `verified=true`.
Fixture đã dọn; staging đã khóa lại, HTTP/candidate QA đạt.

Đây là PASS của implementation + kiểm thử tự động backend/bridge/hook, **không
phải PASS toàn bộ audit màn Học phí**. Chưa có kiểm thử lưu trên UI staging có
Google owner/admin + App Check, mobile, export, empty/error và performance profile.
Browser kiểm tra lúc 12:31 UTC vẫn ở màn Đăng nhập Admin; đã yêu cầu owner đăng nhập.
Không lấy domain-service pilot thay thế bằng chứng deployed callable/UI.

## Thay đổi

- `functions/src/finance/service.ts`: updatePayment/updateExpense, expectedVersion,
  finance.edit, giữ ID/confirmed/trường ẩn, transaction công nợ + cash summaries,
  private revisions; chặn amount edit khi có dependency hoặc kỳ đóng/lưu trữ.
- `permissions.ts`, capabilities và `index.ts`: quyền admin phải được ủy quyền;
  SUCCESS audit có version/fields/hashes; callable rejection có FAILED audit an toàn.
- `App.tsx`, `ModalFinance.tsx`: Sửa và lưu → Lưu thay đổi; không bắt copy/hủy phiếu
  trước. Khóa lựa chọn kỳ; không tự thay người thu cũ bằng giáo viên hiện tại.
- Bridge, useDomains/useAppData/types: đọc lại Firestore server trước đóng form;
  giữ requestId khi chưa xác minh; rollback row khi lỗi, giữ draft; note/method chi.
- Harness monthly và S6: fixture safety, read-back, snapshot/hash, cleanup/lock;
  spec lifecycle cũ đã cập nhật exception, không còn mâu thuẫn blanket immutable.

## Deploy và backup

- Lint, root build, staging build: exit 0. Bundle-size warning vẫn còn; chưa có
  profile đủ để kết luận performance toàn màn.
- Deploy: `node scripts/firebase-ready/deploy-safe.mjs staging functions,hosting:staging-admin`,
  exit 0, worktree sạch tại runtime commit; 19 Functions cập nhật thành công.
- Hosting: `/assets/app-CzlMMMMn.js`, SHA-256
  `f73b3c9404f234df2564cf29672b583383598b9429227e5e42e2190219cf0c87`;
  remote bundle và project config khớp artifact; verified 12:29:46 UTC.
- Managed backup: `gs://ltnk-staging-20260715-firestore-backup/ready-20261003T1230`.
  Operation `ASA4ZGYzYzkyMDUxMzEtMzU2YS0wNTk0LTc3MDEtMjEzZThmMGEkGnNlbmlsZXBpcAkKMxI`
  được **describe độc lập**, `done=true`, `operationState=SUCCESSFUL`, 1.970 documents,
  kết thúc 12:31:02 UTC. Không chỉ dựa vào completed=true của wrapper.

## Kết quả tự động

| Layer | Kết quả và phạm vi |
| --- | --- |
| Domain + Functions + contract suites | exit 0; domain/monthly/cutover/cycle và contract regression |
| Firestore Rules + integration/recovery | exit 0; Functions integration; recovery 8/8 |
| Bridge harness | 11 PASS; server read-back failure giữ retry ID, không gửi linkage để sửa |
| Finance hook harness | 2 nhóm PASS; rollback/edit-context, không success toast khi lỗi, giữ hidden/class/collector/note/method |
| Emulator callable | updatePayment/updateExpense 200; conflict 409 và FAILED audit; locked 400 và FAILED audit; abort=true, retry 200, version 1, SUCCESS audit count 1 |
| Monthly service pilot emulator | 6/6 nhóm PASS, cleanup verified |
| Monthly service pilot staging | 6/6 nhóm PASS, cleanupVerified=true, stagingLockVerified=true |
| Full S6 service regression staging | 10/10 checks true, verified=true, preexistingRentalIssues=[] |
| Post-pilot candidate QA | / và /app 200, routingExpected=true, verified=true lúc 12:36:47 UTC |

Monthly fixture `FINEDIT_961F1BA4`: agreement 600.000đ; thu 500.000 → 550.000đ,
phiếu v1→v2, kỳ amountPaid=550.000, balance=50.000. Chi 100.000 → 120.000đ,
v1→v2. Chuyển cashDate từ tháng 1 sang tháng 2/2001: tháng cũ thu/chi=0,
tháng mới thu=550.000, chi=120.000; attribution kỳ dịch vụ giữ nguyên.
Compatibility cycle historicalOnly không đổi. Metadata edit của delegated admin
đạt; active dependency amount edit bị chặn; replay chỉ một revision/SUCCESS audit.

Counts/hash ngoài fixture giữ nguyên ở 8 collections: students 86, classes 10,
agreements 0, accounts 85, payments 61, expenses 3, adjustments 0, summaries 28.
Audit/idempotency evidence của finance pilot được giữ riêng; không phải business
receipts/expenses. Fixture và private revisions đã được dọn chính xác; backup
không bị xóa. Monthly staging thực tế vẫn không có agreement business sau cleanup.

Full S6 counts trước=sau: students 86, teachers 2, classes 10, enrollments 88,
lessons 129, assessments 3, payments 61, expenses 3, rental slots 4, periods 46,
payments 4. Có replay, void, rental fixture/reconcile và cleanup. Tier này thực thi
compiled service trên Firestore staging, không đi qua deployed Auth/App Check.

## Lượt không đạt và sửa harness

Lượt `FINEDIT_BB513F7B` đạt 6 ca và cleanup/hash nhưng `verified=false` vì oracle
khóa ghi đếm tất cả domain và gặp 8 thay vì 7. Staging đã khóa thực sự. Harness được
sửa thành kiểm tra từng domain training/enrollment/operations/scores/finance/reports/
rental và không domain phụ nào còn writable. Chạy lại bằng fixture mới đạt; giữ
artifact lượt lỗi, không đổi verdict cũ thành PASS.

## Evidence

Raw artifact local (ignored output), checksum SHA-256:

| File trong `output/audits/finance-2026-10-03/` | SHA-256 |
| --- | --- |
| staging-direct-edit-FINEDIT_961F1BA4.json | 63B3704BF5508E31E97433A2D66C87E054DC092506F5216B374A42D044A6F027 |
| emulator-direct-edit-FINEDIT_9D122E5E.json | E9023D8AEF5166DDED0EBF2A6AF0A84D67BCBA52ECE4580C6E869272296D2464 |
| staging-direct-edit-full-s6.json | 2DECC6EFBA564BAB3F9F0215F1F449D8CC024956ACD95FEB2116C2048415ABC5 |
| staging-direct-edit-backup.json | 8552B642B5009D531833BC7BF9D158C6BDDF326F0562F807627E0B0941003761 |
| finance-hook-direct-edit.json | 313A94F8FD33FF3273F14608E9710CFB238EBF545661EEC0ECA4DB58251955DB |

Staging monthly elapsed mỗi nhóm 886–1.974ms là thời gian harness gồm nhiều
reads/writes/assertions, không phải latency UI, SLA hay performance p95.

## Gate tiếp theo

1. Owner đăng nhập UI staging; tạo fixture có kiểm soát và chạy save/reload/read-back
   qua deployed callable, xác minh draft khi conflict/locked/network error.
2. Bổ sung mobile/export/empty/error và performance measurement theo audit spec.
3. Chỉ sau đó chốt audit/release gate; production rollout cần yêu cầu riêng.
