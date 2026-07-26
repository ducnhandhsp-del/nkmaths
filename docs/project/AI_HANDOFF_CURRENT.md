# AI Handoff - Current Project State

Cap nhat: 26/07/2026  
Nguon trang thai canonical: file nay, `PROJECT_CONTEXT.md`, `docs/project/FIREBASE_READY_FOR_CUTOVER.md` va bao cao Gate AG.

## 1. Doc truoc khi lam viec

AI/cuoc tro chuyen moi phai doc theo thu tu:

1. `AGENTS.md`
2. `docs/project/AI_HANDOFF_CURRENT.md`
3. `PROJECT_CONTEXT.md`
4. `docs/project/FIREBASE_READY_FOR_CUTOVER.md`
5. `docs/project/DOCUMENTATION_INDEX.md`
6. Tai lieu domain lien quan den task trong `docs/specs/`

Khong dung `docs/project/TASKS.md`, `docs/project/PROJECT_STATUS.md` hoac bao cao gate cu ma bo qua file handoff nay.

## 2. Hai worktree va vai tro

### App production hien tai

```text
C:\Users\Admin\QUAN_LY_TOAN_NK
branch: main
```

- Vercel/GAS/Google Sheets van la he thong production dang duoc su dung.
- Khong deploy Vercel, khong sua GAS production va khong cutover neu owner chua ra lenh ro rang.
- Cac thu muc `_gate*_patch`, `gated_*` va file patch trong worktree main la artifact tam; khong tu y xoa.

### Firebase migration

```text
C:\Users\Admin\QUAN_LY_TOAN_NK_FIREBASE
branch: codex/firebase-foundation
checkpoint Gate AG: b8046f9
```

- Day la worktree phat trien Firebase tach rieng.
- Firebase dev: `ltnk-dev-20260715`.
- Firebase staging: `ltnk-staging-20260715`.
- Region: `asia-southeast1`.
- Admin staging: `https://ltnk-staging-20260715.web.app/app`.

## 3. Trang thai hien tai

### Production

- Vercel/GAS/Sheets van la source of truth van hanh.
- Khong co production cutover Firebase.
- Firebase khong duoc phep thay doi app Vercel neu khong co lenh rieng.

### Firebase staging

- Firebase Auth bang Google owner/admin.
- App Check tach cho Admin va Parent Portal.
- Firestore, Cloud Functions, Security Rules, Hosting, monitoring va budget alert da co.
- Admin app doc du lieu Firebase.
- Toan bo ghi staging hien dang khoa.
- `productionCutover=false`.
- Parent Portal Firebase chua nam trong cutover Admin va tiep tuc de sau khi Admin app on dinh.

### Gate AG

Gate AG dat readiness ky thuat, chua Go production:

- Dev parity `12/12`.
- Staging parity `12/12`.
- Contract, lint, build, Functions tests, Security Rules va Emulator E2E dat.
- Idempotent replay cac domain dat.
- Recovery emulator khoi phuc `8/8`.
- Artifact rollback dat.
- Managed Firestore export thanh cong.
- Cutover rehearsal khong mutation production dat.
- Vercel khong bi deploy/thay doi.

Bao cao chi tiet:

```text
docs/specs/FIREBASE_GATE_AG_PRODUCTION_READINESS_REPORT_2026_07_26.md
```

## 4. Snapshot du lieu canonical 26/07/2026

| Chi so | GAS/Sheets | Firebase staging |
| --- | ---: | ---: |
| Hoc sinh | 85 | 85 |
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
| Bao cao thang | 8 | 8 |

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

- 148 warning `ATTENDANCE_ENROLLMENT_UNRESOLVED` trong du lieu chuyen can lich su.
- 3 attendance trung identical da duoc collapse.
- 1 historical student tombstone va 1 extra lesson khong gan lop duoc bao ton.
- Bundle JavaScript co chunk lon hon 500 kB.
- Auth/App Check va cache da cai thien, nhung van can quan sat tren mang thuc.
- Managed export da dat; restore that tren project tach rieng chua duoc dung lam quy trinh hang ngay.
- Khong nhap cung mot giao dich that tren ca Vercel va Firebase trong pilot, neu khong se tao hai source khac nhau.

## 8. Viec con lai truoc cutover

1. Kiem tra mau cac warning chuyen can/enrollment.
2. Mo pilot ghi Firebase staging theo cua so ngan co kiem soat.
3. Doi soat giao dich pilot va khoa ghi lai sau moi dot neu can.
4. Quan sat toi thieu 7 ngay khong co loi nghiem trong.
5. Ngay cutover phai extract delta moi tu GAS/Sheets.
6. Migrate dev, parity dev `12/12`.
7. Migrate staging, parity staging `12/12`.
8. Tao backup moi va smoke Auth/doc/ghi/idempotency/report/mobile.
9. Chi cutover khi owner ra lenh ro rang.

## 9. Lenh kiem tra bat buoc

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd run build:admin:staging
npm.cmd run test:firebase:contracts
npx.cmd --yes node@22 scripts/run-firebase-emulator-tests.mjs
npm.cmd run firebase:ready:validate
```

Readiness:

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
- Khong danh dau Go production chi vi lint/build/parity dat.
- Khong mo ghi, deploy production, cutover, xoa artifact hay don worktree main neu owner chua cho phep.
