# Firebase Standalone Plan


> Trang thai production moi nhat: [Baseline 03/10/2026](RELEASE_BASELINE_2026_10_03.md). Code Functions + Hosting da deploy: `d3ad655`; audit: `008ad41`. Cac so lieu/gate 26/07 ben duoi la lich su, khong phai snapshot production hien tai.

Cap nhat: 26/07/2026

## 1. Quyet dinh kien truc

`QUAN_LY_TOAN_NK_FIREBASE` la app quan ly Firebase doc lap. Day khong con la du an cutover hay thay the app Vercel.

```text
Firebase Admin
-> Firebase Hosting
-> Google Auth + App Check
-> Firestore + Cloud Functions
-> Audit log + Monitoring + Backup
```

Vercel, GAS va Google Sheets khong nam trong runtime cua Firebase Standalone. Khong goi GAS trong thao tac hang ngay, khong ghi nguoc ve Sheets va khong deploy Vercel tu worktree nay.

## 2. Nguon du lieu

Sau khi bat dau van hanh, Firestore la source of truth cua Firebase Standalone.

Google Sheets chi la nguon nhap theo yeu cau cua owner. Moi lan nhap phai la mot job ro rang, khong phai dong bo nen va khong tu dong chay theo lich.

### Sheets Import on Demand

Quy trinh bat buoc:

1. Owner ra lenh kiem tra/cap nhat tu Sheets.
2. Extract snapshot chi doc tu Sheets.
3. Validate schema, checksum va cac khoa dinh danh.
4. Dry-run tren dev, tao bao cao `create/update/unchanged/conflict/rejected`.
5. Doi soat dev; khong co loi nghiem trong.
6. Tao managed backup Firestore dich.
7. Dry-run staging voi cung artifact da duyet.
8. Owner phe duyet pham vi import neu co update hoac conflict.
9. Apply staging bang idempotency key va audit log.
10. Doi soat sau import va luu bao cao.

Khong duoc apply truc tiep tu mot snapshot chua qua dev.

## 3. Quy tac giai quyet xung dot

| Truong hop | Hanh dong mac dinh |
| --- | --- |
| Chi co tren Sheets | De xuat tao moi |
| Hai ben giong nhau | Bo qua |
| Chi co tren Firebase | Giu Firebase |
| Firebase moi hon | Giu Firebase |
| Sheets moi hon, Firebase chua thay doi | De xuat cap nhat |
| Hai ben cung thay doi | Danh dau conflict, khong tu merge |
| Khong con trong Sheets | Khong xoa Firebase |

Khong hard-delete Firestore tu job import. Lifecycle nhu nghi hoc, be giang, void/huy phai di qua domain command hop le.

## 4. Cac lop bao ve bat buoc

- Import manifest gom source checksum, thoi gian extract, domain va row counts.
- Stable document ID va idempotency key.
- Dry-run mac dinh; apply la mot lenh rieng.
- Actor, requestId, before/after va ket qua trong audit log.
- Backup truoc apply.
- Gioi han so ban ghi thay doi; vuot nguong thi dung.
- Conflict va rejected rows khong bi nuot.
- Post-import parity theo domain.
- Rollback bang backup/artifact da xac minh.

## 5. Cac gate moi

### Gate S1 - Standalone boundary - DAT 26/07/2026

- Loai bo runtime dependency vao GAS/admin token.
- Xac nhan Firebase Auth, App Check, Firestore va Functions tu chu.
- UI khong hien nhan migration/cutover/Vercel.

Bang chung: `docs/specs/FIREBASE_GATE_S1_STANDALONE_BOUNDARY_REPORT_2026_07_26.md`.

### Gate S2 - Standalone data authority - DAT 26/07/2026

- Firestore la source of truth trong app Firebase.
- Tat ca domain read/write chinh dung Firebase.
- Cache chi la lop hien thi, khong phai source of truth.

Bang chung: `docs/specs/FIREBASE_GATE_S2_STANDALONE_DATA_AUTHORITY_REPORT_2026_07_26.md`.

### Gate S3 - Import preview - DAT 26/07/2026

- Snapshot validator va manifest.
- Dev dry-run.
- Bao cao create/update/unchanged/conflict/rejected.
- Khong mutation khi preview.

Bang chung: `docs/specs/FIREBASE_GATE_S3_IMPORT_PREVIEW_REPORT_2026_07_26.md`.

### Gate S4 - Conflict safety - DAT 26/07/2026

- Phat hien thay doi hai ben.
- Khong tu dong ghi de Firebase moi hon.
- Khong xoa ban ghi Firebase vang tren Sheets.
- Co nguong dung va phe duyet owner.

Bang chung: `docs/specs/FIREBASE_GATE_S4_CONFLICT_SAFETY_REPORT_2026_07_26.md`.

### Gate S5 - Controlled apply - DAT 26/07/2026

- Backup truoc import.
- Apply idempotent.
- Audit log day du.
- Post-import parity va recovery rehearsal.

Bang chung: `docs/specs/FIREBASE_GATE_S5_CONTROLLED_APPLY_REPORT_2026_07_26.md`.

### Gate S6 - Standalone usage pilot - DAT 26/07/2026

- Mo ghi staging theo pham vi duyet.
- Kiem tra desktop/mobile va tung domain.
- Theo doi Auth, App Check, Functions, cache, audit va bao cao.
- Sua loi Firebase doc lap, khong lien ket van hanh voi Vercel.

Bang chung: `docs/specs/FIREBASE_GATE_S6_STANDALONE_USAGE_PILOT_REPORT_2026_07_26.md`.

### Gate S7 - Ready for regular use - DAT 26/07/2026

- Khong co loi nghiem trong trong cua so quan sat.
- Backup/restore va runbook import dat.
- Owner co the su dung Firebase nhu mot app rieng.
- Vercel khong phai dieu kien Go/No-Go.

Bang chung: `docs/specs/FIREBASE_GATE_S7_REGULAR_USE_READINESS_REPORT_2026_07_26.md`.

## 6. Dinh nghia hoan thanh

Firebase Standalone duoc xem la san sang su dung thuong xuyen khi:

- Auth va phan quyen owner/admin on dinh.
- Tat ca domain chinh doc/ghi Firestore dung.
- Emulator, contract, Rules, lint va build dat.
- Desktop/mobile smoke dat.
- Backup va recovery dat.
- Import on demand co preview, conflict guard, audit va parity.
- Khong con runtime dependency vao Vercel/GAS/Sheets.

## 7. Ngoai pham vi

- Khong deploy hay thay doi app Vercel.
- Khong dong bo hai chieu Firebase-Sheets.
- Khong tu dong import theo lich.
- Khong coi Sheets la source of truth sau khi Firebase bat dau van hanh.
- Parent Portal va app Hoc tap/Bai tap ve nha la cac san pham/giai doan rieng.
