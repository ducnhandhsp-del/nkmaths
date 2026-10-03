# Báo cáo triển khai kiểm thử cơ chế ghi — 03/10/2026

Test run: `consistency-2026-10-03`. Spec: [Write and cross-screen consistency](FIREBASE_WRITE_AND_CROSS_SCREEN_CONSISTENCY_TEST_SPEC_2026_10_03.md).

## Kết luận

**NO-GO cho tuyên bố mọi màn đã đồng bộ.** Đây là đợt audit và kiểm thử tự động đầu tiên; chưa hoàn tất ma trận UI desktop/mobile và staging. Không sửa runtime, đổi schema, mở khóa staging, ghi production hay deploy trong đợt này.

## Kiểm thử mới có thể chạy lại

```powershell
node tests/firebase/consistency/bridgeConsistency.audit.cjs
node tests/firebase/consistency/classSaveConsistency.audit.cjs
```

Hai runner transpile và chạy source thực tế bằng TypeScript hiện có, thay network bằng stub. Runner hook dùng hook shim quyết định, không mô phỏng DOM, React lifecycle/effects hay trình duyệt. Có FAIL thì exit khác 0; không biến lỗi đã biết thành PASS. JSON sinh tại `output/consistency/consistency-2026-10-03/` là artifact local bị ignore, không phải bằng chứng staging.

| Lớp kiểm thử | PASS | FAIL | Phạm vi |
| --- | ---: | ---: | --- |
| Frontend bridge | 7 | 1 | Mapping lớp, điện thoại, điểm 0, version, assessment teacherId, roster ID, trường ẩn và retry identity |
| Hook lưu lớp | 3 | 7 | Giáo viên, version, học phí 0, năm học/ngày/ghi chú/trạng thái và lỗi trả về caller |

Số FAIL là số assertion, không phải tám lỗi độc lập.

## Findings đã tái hiện

| ID / case spec | Kết quả và bằng chứng | Ưu tiên xử lý |
| --- | --- | --- |
| W01 / C02 | `useDomains.handleSaveClass` bỏ `schoolYear`, `startDate`, `endDate`, `note`, `status` khỏi payload. Hook fixture có đủ các trường nhưng payload không có. `training/service.ts` tạo lại document với giá trị mặc định và `transaction.set(ref, doc)` không merge: có nguy cơ xóa/đổi thông tin không được người dùng sửa. Chưa read-back fixture này trên Firestore emulator/staging. | P0 trước pilot ghi thành công |
| W02 / C02 | Form đưa `defaultTuition=0`, lớp cũ 600000; payload thực tế vẫn 600000 vì fallback bằng `\|\|`. Mapper bridge độc lập giữ 0 đúng, lỗi nằm ở hook. | P1 |
| W03 / C10 | Stub ghi ném lỗi conflict nhưng `handleSaveClass` resolve, không reject. App đóng form trong `.then(...)`, nên lỗi ghi vẫn có thể đóng form. Không có success toast trong fixture lỗi. Chưa kiểm thử DOM giữ draft. | P1 |
| W04 / C08–C09 | Gọi mapper hai lần với cùng `requestId`: cả hai command sinh UUID khác nhau và khác ID được cấp. Chưa mô phỏng mất response sau commit. Không nhầm lỗi này với retry Auth trong callable, vốn dùng lại payload. | P1 |

Đạt trong fixture: chọn tên giáo viên mới ghi `MaGV=GV0001` thay ID cũ `GV0002`; update gửi `expectedVersion=4`; bridge giữ teacherId, điện thoại có số 0 đầu, điểm số 0, và version chuỗi được chuẩn hóa.

## Regression và môi trường

- `npm.cmd run test:domain`: PASS.
- `npm.cmd run test:firebase:contracts`: PASS, gồm Functions contract tests.
- Lần chạy emulator đầu: Rules và adminDataBridge integration PASS; suite callable dừng ở kỳ vọng tài chính cũ: thu 500000 cho kỳ 600000 nhưng mong `paid`/nợ 0. Đã sửa riêng assertion thành `due`/nợ 100000; không thay logic tài chính.
- Emulator dùng Node 22, project `demo-nk-local`, Auth/Firestore/Functions local. Không dùng kết quả emulator để xác nhận runtime staging. Emulator có cảnh báo ADC; không chạy import, deploy hoặc dịch vụ cloud không emulated.
- Lần chạy lại emulator: Rules và adminDataBridge integration PASS; assertion thu thiếu đã PASS. Suite callable **FAIL** tại `functions.integration.test.ts:244`: owner `voidPayment` phiếu `PT001` trả HTTP 500/INTERNAL thay vì 200. Rental recovery drill và phần suite phía sau chưa chạy, không tính PASS.
- W05 / FI03: lỗi hủy phiếu thu cycle legacy tái hiện trên emulator. Rà soát `functions/src/finance/service.ts` cho thấy nhánh này gọi `transaction.update(ref, ...)` ở dòng 393 rồi `transaction.get(...)` ở dòng 400. Đây là dấu hiệu vi phạm yêu cầu đọc trước ghi của Firestore transaction, nguyên nhân nghi vấn mạnh; chưa có stack trace nội bộ xác nhận và chưa sửa runtime. Không suy rộng sang nhánh kỳ học phí monthly khi chưa kiểm thử.
- `npm.cmd run lint`: PASS (`tsc --noEmit`).
- `npm.cmd run build`: PASS sau khi chạy ngoài sandbox do esbuild bị chặn đọc thư mục cha; có cảnh báo bundle lớn hiện có.

## Coverage chưa hoàn tất

| Nhóm trong spec | Bằng chứng hiện có của đợt này | Chưa xác minh |
| --- | --- | --- |
| Đào tạo | Hook lớp và mapper; contract training; integration callable trong suite | UI học sinh/giáo viên; read-back bảo toàn lớp; conflict và khóa staging từng action |
| Vận hành | Contract operations; integration callable trong suite | UI buổi học/điểm danh và chéo lịch/giáo viên |
| Điểm số | Mapper version/điểm 0/teacherId/roster; contracts và integration trong suite | Draft UI, lỗi reload và chéo gradebook/insights |
| Tài chính | Domain/contracts; sửa kỳ vọng fixture thu thiếu | Toàn bộ matrix UI, đối chiếu công nợ giữa các màn |
| Báo cáo/Cài đặt | Reports contracts | Live settings, rebuild snapshot và read-back UI |
| Thuê phòng | Rental contracts | UI tạo/sửa kỳ, thu tiền, partial success và retry |

Chưa chạy trọn C01–C13 theo từng action hoặc X01–X09, chưa bấm desktop/mobile, chưa kiểm tra toàn bộ audit FAILED/version/changed-fields. Backend test PASS không đồng nghĩa UI action PASS. Kết quả pilot giáo viên trước đây là evidence lịch sử trong spec, không tính thành pilot mới.

## Thứ tự tiếp tục

### Cập nhật sau sửa đường lưu lớp — 03/10/2026

- W01–W03 đã sửa ở frontend: `adminDataBridge.ts` và `useAppData.txClasses` giữ năm học, ngày, ghi chú và schedule qua tầng đọc; `useDomains.handleSaveClass` truyền các trường ẩn/trạng thái, dùng nullish fallback để giữ học phí 0 và bật propagateError riêng scope class. Dependency callback đã bổ sung teachers/schoolYear/reload callback.
- Hook giữ schedule gốc khi các buổi không đổi; `adminWriteBridge.ts` nhận schedule đó thay vì tái tạo ID/giờ kết thúc. Nếu người dùng thay lịch, mapper vẫn dùng cơ chế lịch hiện có.
- `ModalClass.tsx` không reset draft khi isSaving đổi; bắt rejection từ onSave để không có unhandled rejection. App chỉ đóng khi promise lưu resolve thành công. Toast lỗi vẫn do hook chịu trách nhiệm.
- Regression lớp: **12 PASS / 0 FAIL**, gồm hook → mapper thực tế, trường ẩn, schedule với giờ kết thúc 19:00, học phí 0, expectedVersion và rejection khi ghi lỗi. Không phải kiểm thử DOM hoặc Firestore read-back.
- Sau sửa: lint PASS, build PASS, toàn bộ `test:firebase:contracts` PASS. Không thay Functions/schema, không deploy, không mở ghi staging. W04 retry identity và W05 finance 500 chưa sửa, kết quả FAIL trước đó vẫn còn hiệu lực. Pilot staging và xác minh modal bằng trình duyệt chưa thực hiện.

1. Sửa có phạm vi W01–W03, thêm regression bảo toàn dữ liệu và giữ draft; không refactor rộng hooks.
2. Chuẩn hóa request identity theo một thao tác người dùng, giữ ID khi retry cùng payload; payload đổi phải có command mới. Kiểm thử replay và timeout sau commit.
3. Chạy fixture emulator từ hook → bridge → backend → read-back để xác nhận cả trường sửa và trường không sửa.
4. Khi gate bảo toàn đạt, chạy staging theo runbook bằng fixture có backup/cleanup, khóa lại sau pilot. Hoàn tất matrix từng action và X01–X09 trước kết luận đồng bộ toàn app.

## Cập nhật sửa retry identity và hủy phiếu thu — 03/10/2026

- W04: `adminWriteBridge.ts` giữ ID caller cung cấp ở envelope (bao gồm delete action và Scores), không để requestId lẫn vào payload nghiệp vụ. Khi không được cung cấp ID, command được định danh bằng callable/action/payload/version/reason đã canonical hóa; lỗi chưa rõ kết quả như timeout/unavailable/internal giữ ID để retry cùng command. Thành công hoặc từ chối xác định như permission/conflict/validation xóa pending ID. Payload/version/reason khác là command mới.
- Cache identity chỉ nằm trong bộ nhớ theo Firebase config của phiên trang; không cam kết retry xuyên reload/đóng trình duyệt. Chưa sửa bridge thuê phòng riêng hoặc kiểm thử mất response thực trên mạng staging. Không tự động retry non-auth errors; người dùng retry vẫn đi qua guard/quyền/backend hiện có.
- Regression bridge mới: **10 PASS / 0 FAIL**, gồm explicit ID, retry sau timeout giả lập, reset sau success, payload đổi, definitive rejection và Scores delete. Regression lớp vẫn **12 PASS / 0 FAIL**.
- W05: `functions/src/finance/service.ts` chuyển truy vấn các phiếu thu cùng cycle lên trước `transaction.update`, giải quyết read-after-write trong transaction hủy phiếu legacy cycle. Giữ nguyên quyền, reason, version, xử lý draft và nhánh monthly period; không đổi schema hay công thức công nợ.
- `functions.integration.test.ts` bổ sung replay cùng command hủy phiếu và read-back trạng thái/version, amountPaid và số audit. Lần chạy đầu của regression mới bị trùng tên biến với ca hủy điểm số trước đó; đã sửa tên biến riêng và chạy lại, không bỏ assertion.
- Lint PASS, build PASS, contract suite (bao gồm Functions build/test) PASS. **Emulator cuối PASS, exit 0**: Rules, adminDataBridge integration, toàn bộ callable integration và rental recovery drill (`restored=8 verified=8`). Không deploy hoặc mutation staging/production.
- Read-back fixture hủy phiếu `PT001`: `status=voided`, version 2, cycle actualPaidAmount 0/status due, outstandingAmount 600000. Replay cùng request `00000000-0000-4000-8000-000000000503` trả cùng result, payment version vẫn 2 và chỉ một audit theo requestId. Ca admin không có quyền hủy vẫn bị từ chối.
- W04 và W05 đạt regression trong phạm vi trên; không coi đây là hoàn tất matrix toàn app. Bản sửa W05 nằm ở Functions, bản sửa W04 nằm ở frontend: khi triển khai môi trường thật phải triển khai đúng cả hai tầng, không chỉ Hosting. Trước production vẫn cần staging pilot/read-back theo runbook.

## Kết quả triển khai production

- Commit triển khai: `d3ad65538920f58a57f4437b19479e7bf33c5928`.
- Functions production deploy thành công; `financeWrite`, `trainingWrite`, `scoresWrite`, `operationsWrite`, reports và rental cập nhật thành công.
- Hosting Admin production deploy thành công tại [ltnk-prod-20260728.web.app/app](https://ltnk-prod-20260728.web.app/app). Safe wrapper xác minh bundle `/assets/app-jzOiVtQY.js` và SHA-256 `32094e3faf3194ece2e813829c0411278a17c2545db3a7f06a9b4ff05c701343` khớp remote; project ID đúng production; cache `no-store`.
- Health endpoint Functions trả HTTP 200, environment `prod`, region `asia-southeast1`, contract `system-capabilities-v1`.
- Không có mutation Firestore, migration hoặc pilot production trong đợt deploy. Staging pilot/read-back vẫn là bước kiểm chứng tiếp theo.

## Staging pilot sau deploy

- Trước pilot, routing staging được đọc xác nhận khóa toàn cục và 7/7 domain `FIREBASE_READ`/`writesEnabled=false`.
- Đã mở cửa sổ pilot 15 phút theo runbook, chạy S6 reversible pilot, sau đó khóa lại với `globalWriteLocked=true`, 7/7 domain khóa. Fixture cleanup hoàn tất; count trước/sau khớp: students 86, teachers 2, classes 10, enrollments 88, lessonSessions 129, assessments 3, payments 61, expenses 3, rentalSlots 4, rentalPeriods 46, rentalPayments 4.
- Pilot đạt replay lesson, scores, payment và reports; **không đạt toàn pilot** vì nhánh rental dừng với `Cannot read properties of undefined (reading 'includes')` trước khi tạo fixture rental. Do đó rental replay/void/reconcile chưa được kiểm chứng trong staging. Đây là lỗi harness/nhánh rental cần điều tra tiếp, chưa kết luận lỗi dữ liệu production.
- `firebase:candidate:qa --env staging --expect-routing locked` xác nhận HTTP staging và routing khóa, nhưng `candidateArtifact=false` vì Hosting staging chưa được deploy commit mới; không dùng kết quả đó làm PASS release.
- Bằng chứng local: `output/standalone/s6-write-pilot-staging-20261003.json`, `output/ready/routing-staging-pilot-20261003.json`, `output/ready/routing-staging-lock-after-pilot-20261003.json`. Các artifact output bị ignore, không thay thế read-back production.
