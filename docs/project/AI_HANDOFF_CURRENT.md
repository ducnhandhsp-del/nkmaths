# AI Handoff - Current Project State
> 18/10/2026: [checklist sửa 2 lỗi chức năng + 9 UI và xác minh hướng dẫn](../audits/UI_AUDIT_FIX_CHECKLIST_2026_10_18.md) đã hoàn tất local trên branch cô lập `codex/ui-audit-fixes-20261018`, worktree phase3-finance-only nền `a61600e`; không trộn main dirty. Giữ giờ thực, review-only nhật ký nghi lệch; giữ teacherId và fallback loại trừ theo phiếu lịch sử; nhãn/phạm vi, mobile search/filter/report header, mã HS, hệ số, đếm nghỉ, hướng dẫn legacy/cảnh báo đã sửa. RED4→GREEN8, presentation/domain/contracts/lint/build/admin build PASS; browser fixture component thật320/390/1280 và Diary callback9h30 PASS. Chưa deploy/ghi Prod, chưa parity dữ liệu thật với code mới; không sửa kỳ nộp vượt/HS074. Bước sau owner review bản vá Hosting, đọc lại đối soát sau phát hành; bố cục modal hiện có vẫn là nhóm cải tiến kế tiếp.

> Chỉ đạo owner 04/10/2026: giữ giao diện production; chỉ sửa thuật ngữ và cơ chế Học phí. [Spec hiện hành](../specs/FINANCE_PRODUCTION_UI_PRESERVATION_AND_WORKFLOW_FIX_SPEC_2026_10_04.md) thay phần redesign staging trước. Hosting staging đã deploy, audit dữ liệu staging đạt có điều kiện; Hosting production đã deploy từ release `092aa44`, bundle `app-CndfY04L.js`, remote hash khớp. Functions production đã deploy từ release `d089218`, artifact SHA-256 `f1592f6e9bc9994cd4c340a53b35c883b57d9e569e0bdf7eae8308b54e0a35c3`.


> Trạng thái production mới nhất: [Baseline 03/10/2026](RELEASE_BASELINE_2026_10_03.md). Hosting `092aa44`, Functions `d089218`. Hai lỗi mapping và bản sửa Công nợ đã được phát hành qua Hosting; luồng ghi một bước và `financeWrite` đã phát hành qua Functions. Audit full pilot staging ghi rõ giới hạn do staging khóa ghi. Các gate tháng 7 và release `871b69e` / docs `eca040c` là lịch sử.

Cap nhat: 03/10/2026

Follow-up đã deploy Hosting production `dae3c2b`: sửa mapping người thu qua bridge/txPayments/form và
ô tháng học phí desktop/mobile (giữ lọc tiền thực thu theo ngày thu). Kỳ lệch đã
đối chiếu chỉ đọc: phiếu vẫn draft, confirmedAt=null, không revision; audit có
savePayment SUCCESS nhưng chưa thấy confirm. Chờ sao kê/biên nhận gốc và phương án
owner duyệt, chưa repair. Xem [bản sửa và chứng từ](../audits/finance-2026-10-03/MAPPING_FIX_AND_VOUCHER_REVIEW.md).
Đề xuất, chưa triển khai: [công nợ tổng hợp và thuật ngữ](../specs/FINANCE_DEBT_OVERVIEW_PROPOSAL_2026_10_03.md).
Release evidence: [hai lỗi mapping](../audits/finance-2026-10-03/MAPPING_FIX_PRODUCTION_RELEASE.md).
Spec đã viết theo yêu cầu owner, chưa triển khai luồng mới:
[công nợ tổng hợp, Sửa/Lưu một bước và xử lý nháp cũ](../specs/FINANCE_DEBT_AND_SIMPLE_SAVE_SPEC_2026_10_03.md).

Lịch sử audit trước bản sửa mapping: runtime **staging** Functions + Hosting `edd98db` đã triển khai
direct edit phiếu thu/chi confirmed cùng ID. Monthly controlled pilot và full S6
regression đạt `verified=true`; fixture đã dọn, staging đã khóa lại. Production đã deploy
Functions + Hosting từ `327ff54`. Audit Edge read-only phát hiện người thu không được
khởi tạo trong form sửa confirmed, cột kỳ phí lấy ngày thu, và một period paid lệch
phiếu confirmed (pre-existing). Không lưu phiếu thật, không repair production. Chưa đủ evidence UI
staging authenticated/mobile/export/performance. Xem
[deployment và audit production](../audits/finance-2026-10-03/DIRECT_EDIT_PRODUCTION_DEPLOY_AUDIT_REPORT.md) và
[báo cáo direct edit staging](../audits/finance-2026-10-03/DIRECT_EDIT_STAGING_REPORT.md).
Nguon trang thai canonical: file nay, `docs/project/FIREBASE_STANDALONE_PLAN.md`, `PROJECT_CONTEXT.md` va bao cao Gate AG.

## 1. Doc truoc khi lam viec

AI/cuoc tro chuyen moi phai doc theo thu tu:

1. `AGENTS.md`
2. `docs/project/AI_HANDOFF_CURRENT.md`
3. `docs/project/FIREBASE_STANDALONE_PLAN.md`
4. `PROJECT_CONTEXT.md`
5. `docs/project/DOCUMENTATION_INDEX.md`
6. Tai lieu domain lien quan den task trong `docs/specs/`

Khong dung `docs/project/TASKS.md`, `docs/project/PROJECT_STATUS.md` hoac bao cao gate cu ma bo qua file handoff nay.

## 2. Ranh gioi he thong

### Worktree Vercel cu - ngoai pham vi

```text
C:\Users\Admin\QUAN_LY_TOAN_NK
branch: main
```

- App Vercel/GAS/Google Sheets la he thong rieng, khong phai thanh phan cua Firebase Standalone.
- Khong deploy Vercel, khong sua GAS va khong tao runtime dependency vao he thong nay.
- Cac thu muc `_gate*_patch`, `gated_*` va file patch trong worktree main la artifact tam; khong tu y xoa.

### Firebase Standalone

```text
C:\Users\Admin\QUAN_LY_TOAN_NK_FIREBASE
branch: codex/firebase-foundation
checkpoint Gate AG: b8046f9
```

- Day la worktree cua app Firebase doc lap.
- Firebase dev: `ltnk-dev-20260715`.
- Firebase staging: `ltnk-staging-20260715`.
- Region: `asia-southeast1`.
- Admin staging: `https://ltnk-staging-20260715.web.app/app`.

### Post-release 03/10/2026

- Runtime release production: `871b69e`; documentation commit: `eca040c`.
- Staging controlled repair: 9 rental period `unpaid → overdue`, version `1→2`, có backup/guard/audit/read-back.
- Rental integrity sau repair: `12/12` tháng đạt, `driftMonths=0`.
- Full S6 staging post-deploy: `verified=true`, gồm replay, rental fixture/reconcile, void, cleanup và count trước/sau.
- Staging đã khóa ghi sau pilot: `globalWriteLocked=true`, 7/7 domain `FIREBASE_READ`.
- Candidate QA staging sau deploy đạt `verified=true`, `candidateArtifact=true`.
- Production health sau deploy đạt HTTP 200, `environment=prod`, contract `system-capabilities-v1`.
- Chi tiết và artifact: `docs/specs/FIREBASE_WRITE_CONSISTENCY_EXECUTION_REPORT_2026_10_03.md`.

## 3. Trang thai hien tai

### Data authority

- Firestore la source of truth cua app Firebase khi bat dau van hanh.
- Vercel/GAS/Sheets khong nam trong runtime va khong phai dieu kien Go/No-Go.
- Sheets chi duoc doc de import khi owner ra lenh.
- Khong dong bo nen, khong dong bo hai chieu va khong ghi nguoc Firebase ve Sheets.

### Firebase staging

- Firebase Auth bang Google owner/admin.
- App Check tach cho Admin va Parent Portal.
- Firestore, Cloud Functions, Security Rules, Hosting, monitoring va budget alert da co.
- Admin app doc du lieu Firebase.
- Staging dang o `readyRouting.mode=locked` sau post-deploy pilot; 7/7 domain doc Firebase, ghi dang khoa.
- Flag legacy `productionCutover=false` van co the ton tai nhu environment guard, nhung cutover khong con la muc tieu san pham.
- Parent Portal Firebase tiep tuc de sau khi Admin app on dinh.

### Gate AG

Gate AG dat readiness ky thuat. Day la baseline de tiep tuc cac gate Standalone S1-S7:

- Dev parity `12/12`.
- Staging parity `12/12`.
- Contract, lint, build, Functions tests, Security Rules va Emulator E2E dat.
- Idempotent replay cac domain dat.
- Recovery emulator khoi phuc `8/8`.
- Artifact rollback dat.
- Managed Firestore export thanh cong.
- Rehearsal an toan khong mutation he thong ngoai pham vi dat.
- Vercel khong bi deploy/thay doi.

Bao cao chi tiet:

```text
docs/specs/FIREBASE_GATE_AG_PRODUCTION_READINESS_REPORT_2026_07_26.md
```

### Gate S1

Gate S1 Standalone boundary da dat:

- Firebase Admin dev/staging bat buoc profile `firebase`.
- Admin entry tu choi `legacy/hybrid`.
- Google Login la cua vao duy nhat cua Firebase Admin.
- UI Firebase khong yeu cau admin token va khong hien nhan migration/cutover/Vercel.
- Contract, Emulator E2E, dev/staging build va desktop/mobile login smoke dat.

Bao cao:

```text
docs/specs/FIREBASE_GATE_S1_STANDALONE_BOUNDARY_REPORT_2026_07_26.md
```

### Gate S2

Gate S2 Standalone data authority da dat:

- Firebase profile fail closed neu thieu Firebase adapter; khong fallback GAS.
- 7/7 domain dev/staging doc Firebase va 0/7 domain ghi GAS.
- Cache Diem so/Thue phong tach theo Firebase project.
- Admin read bridge doc day du collection/subcollection, khong truncate tai 100.
- 148 warning chuyen can da lay mau: khong mat attendance canonical, khong co loi critical/high.
- Contract, Rules, Emulator E2E, lint, build va authority verifier dev/staging dat.

Bao cao:

```text
docs/specs/FIREBASE_GATE_S2_STANDALONE_DATA_AUTHORITY_REPORT_2026_07_26.md
```

### Gates S3-S7

- S3: manifest va dev preview khong mutation dat.
- S4: conflict/no-delete/threshold/approval guard dat.
- S5: managed backup, controlled apply, audit, replay, parity va recovery dat.
- S6: reversible staging write pilot cho tat ca domain, cleanup va desktop/mobile smoke dat.
- S7: Functions/Hosting health, regression, Cloud Logging, runbook va final verifier dat.
- Routing staging hien la `locked` sau post-deploy S6; `globalWriteLocked=true`, 7/7 domain ghi dang khoa. Mo lai chi theo runbook khi co pilot/repair duoc phe duyet.

### Dot dong thieu sot he thong 26/07/2026

- UI Diem so da sua modal/footer, action bubbling, cot thao tac, mobile overflow va deep-link Dao tao -> Diem so.
- Subtab dung ten `So diem`; noi dung giai thich dong rang chi tong hop cac khao sat da chot.
- Data bridge co pagination cho collection/subcollection, field mapping day du va cache co TTL/version.
- App chi cho ghi khi capability hop le va live snapshot da tai; khong ghi khi chi co cache.
- Cai dat doc/ghi `settings/app`; so tai khoan `1065519252` da duoc ghi co version va audit log.
- Bao cao doc monthly summaries Firestore va hien tinh trang doi soat.
- Lint, build, contracts, Rules, adapter integration va Emulator E2E dat.
- Hosting staging da deploy; pilot ghi tat ca domain dat, replay idempotent dat va cleanup khong con residue.
- Final verifier: `verified=true`, 2 owner/admin active, 7/7 domain Firebase read/write, 20 monthly summaries.
- Artifact:
  - `output/ready/settings-app-staging-apply.json`
  - `output/standalone/final-write-pilot-staging.json`
  - `output/ready/candidate-qa-staging-standalone.json`
  - `output/standalone/s7-readiness-staging.json`

### Dot sua loi van hanh sau mo app 26/07/2026

- Thue phong da bo nhan pilot/tu khoa; man dang hoat dong doc/ghi Firebase.
- Hoc phi cho phep thu bat ky luc nao; nguong 4/6 buoi chi la canh bao, khong khoa thao tac.
- Lich su Diem so bat buoc dung lop cua hoc sinh va roster/ket qua thuc.
- Bao cao uu tien monthly summary `firebase-live`; T7/2026 da rebuild co audit.
- So lieu T7 live: 80 HS active, 92 buoi, 779 luot chuyen can, 56 phieu thu/34.000.000 VND, 3 phieu chi/2.663.000 VND, 2 khao sat da chot.
- Lint, build, contracts, Rules, Emulator E2E, reversible pilot va S7 verifier deu dat.
- Bao cao: `docs/specs/FIREBASE_OPERATIONAL_REPAIR_REPORT_2026_07_26.md`.

Bao cao:

```text
docs/specs/FIREBASE_GATE_S3_IMPORT_PREVIEW_REPORT_2026_07_26.md
docs/specs/FIREBASE_GATE_S4_CONFLICT_SAFETY_REPORT_2026_07_26.md
docs/specs/FIREBASE_GATE_S5_CONTROLLED_APPLY_REPORT_2026_07_26.md
docs/specs/FIREBASE_GATE_S6_STANDALONE_USAGE_PILOT_REPORT_2026_07_26.md
docs/specs/FIREBASE_GATE_S7_REGULAR_USE_READINESS_REPORT_2026_07_26.md
```

## 4. Snapshot du lieu canonical 26/07/2026

| Chi so | Snapshot Sheets 26/07 | Firebase staging |
| --- | ---: | ---: |
| Hoc sinh | 85 | 86 (gom 1 Firebase-only duoc bao ton) |
| Giao vien | 2 | 2 |
| Lop | 10 | 10 |
| Buoi hoc | 126 | 126 |
| Chuyen can canonical | 1.002 | 1.002 |
| Phieu thu | 59 | 59 |
| Tong thu | 36.100.000 VND | 36.100.000 VND |
| Phieu chi | 3 | 3 |
| Tong chi | 2.663.000 VND | 2.663.000 VND |
| Bai khao sat | 3 | 3 |
| Ket qua diem | 14 | 14 |
| Bao cao thang | 8 | 20 (cac summary theo domain/thang) |

Source checksum:

```text
6faa14fea58da3f52ffa7c501e1c46be41a2fceb43c9416c0df21ad4489061c3
```

## 5. Navigation va pham vi san pham

Desktop:

```text
Tong quan
Dao tao
Diem so
Lich day & Van hanh
Hoc phi & Thu chi
Bao cao & Thong ke
Cai dat
```

Mobile:

```text
Tong quan | Dao tao | Diem so | Van hanh | Tai chinh | Bao cao
```

- `Cai dat` thuoc He thong, khong phai bottom-nav item.
- Thue phong da tach vao legacy/room-rental, ngoai ban build. Giu du lieu lich su, Firestore Rules va Cloud Functions. Audit mac dinh bo qua, them --include-rental de kiem tra ca du lieu cu.
- Hoc lieu/bai tap ve nha khong thuoc app quan ly hien tai; neu phat trien thi tach thanh app hoc tap rieng.
- Diem so hien dung cho bai khao sat chat luong/danh gia dinh ky; bai tap hoc sinh lam truc tuyen la domain sau.

## 6. Cac thay doi nghiep vu gan nhat

- Ngay 22/09/2026 da chot spec nghiep vu moi tai `docs/specs/TUITION_MONTHLY_AGREEMENT_AND_CASH_LEDGER_SPEC.md`:
  - `600.000d` chi la muc goi y khi tao thoa thuan, khong la fallback tu dong de tinh no;
  - hoc phi theo thoa thuan tung hoc sinh va ky thang neo theo khoang ngay, vi du `15/06-14/07`;
  - ngay thu tien doc lap voi ky hoc phi; moi phieu thu phai gan ro `tuitionPeriodId`;
  - cho phep thu mot phan va nhieu phieu cho mot ky;
  - so buoi chi de tham khao, khong tao hoac dong cong no;
  - Tai chinh dung hai subtab `Hoc phi` va `So thu chi`.
- Da co initial implementation trong working tree: agreement/kỳ tháng neo ngày, ghi nhận partial/multiple receipts theo `tuitionPeriodId`, điều chỉnh kỳ có lý do, hoàn/đảo hoàn tiền, và UI Tài chính hai subtab `Học phí`/`Sổ thu chi`; công nợ cycle cũ hiện được tách ở vùng cảnh báo chỉ đọc để rà soát thu trùng.
- Báo cáo đã có chọn `ngày chốt công nợ` riêng: phải thu theo kỳ dịch vụ; thu/hoàn theo ngày giao dịch; học sinh chưa có thỏa thuận được liệt kê riêng và không bị gán mức gợi ý. Các kỳ đã điều chỉnh trước khi có nhật ký effective-date được gắn cảnh báo cần đối chiếu.
- Đã có lệnh `tuition:cutover` tạo preview/apply/verify kỳ tháng từ ngày cutover: chỉ tạo cho agreement active đã duyệt, periodStart phải >= cutover, không sửa phiếu thu/phiếu chi/chu kỳ cũ, có plan hash, conflict guard và fingerprint parity payment/expense/finance adjustments. Apply yêu cầu dev/staging, backup hoàn tất, khóa ghi và hash được duyệt; staging yêu cầu dev verification.
- `managed-backup` hiện chờ Firestore export hoàn tất và ghi `completed: true` để cutover không nhận nhầm backup đang chạy async.
- Ngày 23/09/2026 đã deploy Admin Hosting, Functions, Firestore Rules và Indexes lên Firebase staging `ltnk-staging-20260715`; artifact Hosting được xác minh hash từ URL và Candidate QA trả `verified=true`. Routing vẫn `globalWriteLocked=true`, mọi domain đang read-only.
- Ngày 01/10/2026 đã chạy guarded tuition migration trên `ltnk-prod-20260728`: sau khi production phát sinh thêm 2 phiếu, plan hash chốt là `d5771dfed82c6036f0d47d805593c86dd57000e33b8e88e867c486f9209089e0`; 98 học sinh, 183 cycle, 172 phiếu, 93 thỏa thuận, 323 kỳ ngày. 171 phiếu được gắn `tuitionPeriodId`; 33 phiếu tháng 8/T7 được map theo manifest; 1 phiếu của nhóm đã nộp đủ và nghỉ được giữ nguyên. Parity tiền 105.350.000đ đạt, không sửa amount/ngày thu/trạng thái lịch sử. Production đã khóa ghi, backup tại `gs://ltnk-prod-20260728-firestore-backup/ready-20261001T1012`, apply batch `tuition-production-migration-d5771dfed82c6036f0d47d80` ở trạng thái `applied`. Verifier hậu apply đạt 93 agreement, 323 kỳ, 171 liên kết phiếu và parity.
- Theo quyết định owner, 18 học sinh có mức cá nhân hiện tại 500.000đ đã được correction sau migration: 18 agreement và 71 kỳ cập nhật, không sửa lịch sử phiếu. Backup correction tại `gs://ltnk-prod-20260728-firestore-backup/ready-20261001T1047`; smoke test đạt mức cá nhân, kỳ 15/6, 33 phiếu T7, thu nhiều lần và chống trùng cycle/kỳ. Không có học sinh bắt đầu đúng 10/8 trong production để test trực tiếp. Routing production đã mở lại `standalone`, `globalWriteLocked=false`, các domain ở `FIREBASE_WRITE`. Artifact: `docs/specs/TUITION_PERSONAL_RATE_CORRECTION_SPEC_2026_10_01.md`, `docs/audits/TUITION_PRODUCTION_SMOKE_TEST_2026-10-01.json`.
- Audit read-only sau correction ngày 01/10/2026: 81 học sinh có agreement đang hiệu lực, 12 học sinh chỉ còn mức lớp nhưng đều inactive và agreement đã đóng; 5 học sinh chỉ còn cycle cũ đều đã nộp đủ/nghỉ; 0 lệch kỳ 600/700, 0 cycle 700 còn nợ, 33 phiếu tháng 8/T7 đúng kỳ. 1 phiếu thiếu `tuitionPeriodId` là HS045 thuộc nhóm đã nộp đủ và nghỉ, được giữ nguyên có chủ đích. Cả 10 lớp đều có `defaultTuition=600000`; chưa cần hiệu chỉnh thêm. Artifact: `docs/audits/TUITION_AUDIT_PRODUCTION_2026-10-01.{json,md}`.
- Artifact: `docs/specs/TUITION_PRODUCTION_MIGRATION_DRY_RUN_SPEC_2026_10_01.md`, `docs/audits/TUITION_MIGRATION_PRODUCTION_DRY_RUN_2026-10-01.md`, `docs/audits/TUITION_MIGRATION_PRODUCTION_DRY_RUN_2026-10-01.json`.
- Báo cáo QA sau deploy: `output/ready/candidate-qa-staging-after-tuition-deploy.json`; trạng thái routing được đọc tại `output/ready/routing-staging-post-tuition-deploy.json`.
- Ngày 01/10/2026 theo yêu cầu owner đã trả điểm nối màn Tài chính về `FinanceTab` cũ và giữ nguyên bố cục cũ. Bản mechanics tiếp theo đã phát hành lên Admin staging với bundle `/assets/app-iN0VmeEU.js`, SHA-256 `9acd7cd39879dd4d60177b38543653994619b6675678c04adf8411a245c3175f`; Functions staging đã cập nhật `financeWrite` (artifact SHA-256 `ac4aee62bd135e0a5041530041820182bb6ac0a88f0ef9a02ba4123a9f967adc`). Logic hiện tại cho phép thu ngay trong chu kỳ, cộng dồn nhiều phiếu cùng chu kỳ, nhận số tiền bất kỳ là số nguyên dương và tính dư nợ còn lại không âm; học sinh có thỏa thuận được tự phân giải vào kỳ ngày, tự tạo kỳ còn thiếu trước khi lưu phiếu; buổi học và mức tham khảo chỉ dùng hiển thị. Phần học phí tháng/cutover vẫn chưa chuyển dữ liệu cũ.
- Hoc sinh khong hard delete trong UI van hanh; dung nghi hoc/inactive.
- Lop khong hard delete khi da co lich su; dung cho nghi/be giang/inactive theo lifecycle.
- Giao vien bo thao tac them khong can thiet trong modal chi tiet.
- Van hanh dua canh bao chuyen can gan lich day.
- Diem so da tai cau truc qua AC-AF:
  - gop canh bao vao so diem;
  - dung bo loc chung lop/thoi gian;
  - giu lua chon khi doi vung;
  - mobile khong tran bo loc;
  - co lifecycle draft/finalize/reopen/void;
  - co phan bo diem va canh bao hanh dong;
  - lien ket tu modal Lop/Hoc sinh;
  - hien source va thoi diem dong bo.

## 7. Canh bao va rui ro con lai

- 148 warning `ATTENDANCE_ENROLLMENT_UNRESOLVED` trong du lieu chuyen can lich su da duoc phan loai: attendance duoc bao ton, chi thieu lien ket enrollment lich su.
- 3 attendance trung identical da duoc collapse.
- 1 historical student tombstone va 1 extra lesson khong gan lop duoc bao ton.
- Bundle JavaScript co chunk lon hon 500 kB.
- Auth/App Check va cache da cai thien, nhung van can quan sat tren mang thuc.
- Managed export da dat; restore that tren project tach rieng chua duoc dung lam quy trinh hang ngay.
- Import on demand da co preview, conflict guard, backup, audit va post-import verification; chi chay khi owner ra lenh.

## 8. Viec con lai theo ke hoach Standalone

1. Su dung Firebase Admin thuong xuyen va bao loi thuc te neu co.
2. Khoa ghi theo runbook neu co incident nghiem trong.
3. Chi import snapshot Sheets moi khi owner ra lenh.
4. Parent Portal va app Hoc tap/Bai tap ve nha la giai doan rieng.

## 9. Lenh kiem tra bat buoc

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd run build:admin:staging
npm.cmd run test:firebase:contracts
npx.cmd --yes node@22 scripts/run-firebase-emulator-tests.mjs
npm.cmd run firebase:ready:validate
```

Import/parity khi owner yeu cau cap nhat tu Sheets:

```powershell
npm.cmd run firebase:parity -- --env dev --snapshot <fresh-snapshot>
npm.cmd run firebase:parity -- --env staging --snapshot <fresh-snapshot> --dev-verification <fresh-dev-report>
npm.cmd run firebase:candidate:qa -- --env staging
npm.cmd run firebase:ready:verify -- --env staging
```

## 10. Quy tac ra quyet dinh

- File handoff nay co uu tien hon cac file status/task cu neu co mau thuan.
- Bao cao gate cu la bang chung lich su, khong phai trang thai runtime hien tai.
- Git, code, Firebase routing status va parity report moi nhat la bang chung thuc thi.
- Gate S7 da dat bang pilot, recovery, smoke, logging va verifier; khong ha cap ket luan chi vi bao cao gate cu.
- Khong doi routing, import Sheets, deploy Firebase Hosting, xoa artifact hay don worktree main neu owner chua cho phep.
- Khong deploy hoac thay doi Vercel tu worktree Firebase.
