# AI Handoff - Current Project State

Cap nhat: 26/07/2026  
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
- Staging dang o `readyRouting.mode=standalone`; 7/7 domain doc/ghi Firebase.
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
- Routing staging hien la `standalone`; `globalWriteLocked=false`, 7/7 domain ghi Firebase.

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
- `RoomRentalTab` nam trong Van hanh.
- Hoc lieu/bai tap ve nha khong thuoc app quan ly hien tai; neu phat trien thi tach thanh app hoc tap rieng.
- Diem so hien dung cho bai khao sat chat luong/danh gia dinh ky; bai tap hoc sinh lam truc tuyen la domain sau.

## 6. Cac thay doi nghiep vu gan nhat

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
