# Gate G - Bao cao & Thong ke

Ngay thuc hien: 18/07/2026

## Ket qua

Gate G da hoan thanh read model `monthlySummaries` cho 4 mien `training`, `operations`, `finance`, `scores` tren Firebase dev va staging. Production van dung GAS/Google Sheets; Parent Portal chua duoc chuyen; moi write path cua reports van bi khoa.

- Snapshot GAS: 84 hoc sinh, 100 buoi hoc, 41 phieu thu, 3 phieu chi, 1 bai kiem tra, 0 dong diem.
- Khoang tong hop: 06/2026 va 07/2026.
- 8/8 monthly summary duoc doi soat va doc lai khop tren dev.
- 8/8 monthly summary duoc doi soat va doc lai khop tren staging.
- UI parity: 8/8 summary, 100%.
- Critical/high issue: 0.
- Routing: `reports = FIREBASE_READ`, contract `reports-v1`, `writeSource = locked`, `writesEnabled = false`.
- Khong ghi de cac document `rental_*` da co.

## KPI thang 07/2026

- Dao tao: 84 hoc sinh hoat dong, 13 hoc sinh moi, 10 lop, 38 hoc sinh co phieu thu.
- Van hanh: 66 buoi, 65 buoi tinh chuyen can, 546 luot diem danh, ty le co mat 90%.
- Tai chinh: thu 22.700.000d, chi 2.663.000d, thu rong 20.037.000d.
- Cong no tai ngay snapshot: 19.800.000d; den han 18.600.000d; qua han 1.200.000d; 33 chu ky can thu.
- Diem so: 1 bai kiem tra dang nhap diem, hien chua co dong diem.

## Kiem thu

- Functions TypeScript build: dat.
- Unit tests Gate G: 2/2 dat, gom deterministic plan va checksum tamper gate.
- Firebase Emulator local: dat toan bo Auth, Firestore Rules, Functions integration, rental idempotency/reconcile va recovery drill.
- Security Rules: doc theo quyen voi `limit <= 50`; query vuot gioi han va moi client write deu bi tu choi.
- `npm.cmd run lint`: dat.
- `npm.cmd run build`: dat; chi con canh bao Vite chunk lon da ton tai.

## Tep va cong cu

- `functions/src/reports/migration.ts`: planner va tinh KPI theo thang; cong no tai su dung engine Gate F theo ngay chot.
- `functions/src/reports/migrationCli.ts`: dry-run/apply/verify, project allowlist, approval hash, dev-before-staging gate, target ownership va readback verification.
- `functions/src/reports/migration.test.ts`: unit tests.
- `scripts/migration/reports/extract-gas.mjs`: snapshot chi-doc tu GAS, token chi nhan qua environment.
- `scripts/migration/reports/verify-ui-parity.ts`: doi chieu voi logic `ReportsTab`/`measures.ts`.
- `tests/firebase/rules/firestore.rules.test.ts`: coverage Rules cho `monthlySummaries`.

## Gioi han va buoc tiep theo

Gate G hoan thanh schema, snapshot, migration va parity; man `ReportsTab` cua app production chua doi data source va van dung GAS. Buoc tiep theo nen la Gate H hoan thien adapter/doc du lieu Firebase cho app dev/staging theo tung domain, kiem tra desktop/mobile va chay song song Firebase-Sheets. Sau khi app admin hoan thien va co rollback drill toan ban phat han moi chuyen Parent Portal; production cutover van chua duoc phep.
