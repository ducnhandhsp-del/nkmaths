# Current Tasks

Cap nhat: 26/07/2026
Nguon trang thai: `docs/project/AI_HANDOFF_CURRENT.md`

## Current milestone

Muc tieu hien tai la hoan thien **Firebase Standalone** thanh app tu chu, co cong cu Sheets Import on Demand an toan va du dieu kien dung thuong xuyen. Vercel/GAS khong nam trong ke hoach hay dieu kien hoan thanh.

## Done

- [x] Firebase dev/staging tach rieng.
- [x] Auth Google owner/admin.
- [x] App Check, Security Rules, Functions va Hosting staging.
- [x] Initial snapshot va parity Admin domains.
- [x] Firebase write Functions cho cac domain chinh.
- [x] Admin UI doc Firebase.
- [x] Tai cau truc Diem so AC-AF.
- [x] Emulator E2E va idempotent replay.
- [x] Snapshot 26/07 nap dev/staging.
- [x] Dev/staging parity `12/12`.
- [x] Managed backup va artifact rollback.
- [x] Safety rehearsal khong mutation he thong ngoai pham vi.
- [x] Gate AG readiness ky thuat.

## Gate S1 - Standalone boundary

- [x] Xac nhan runtime Admin khong goi GAS.
- [x] Xac nhan khong con yeu cau admin token cua GAS.
- [x] Xac nhan UI khong hien nhan migration/cutover/Vercel.
- [x] Ghi lai environment/routing status Firebase dev/staging.

Bao cao: `docs/specs/FIREBASE_GATE_S1_STANDALONE_BOUNDARY_REPORT_2026_07_26.md`.

## Gate S2 - Standalone data authority

- [x] Xac nhan tat ca domain read chinh dung Firebase repositories.
- [x] Xac nhan tat ca domain write chinh dung Cloud Functions/Firestore.
- [x] Xac nhan cache chi la lop hien thi, khong ghi de du lieu moi.
- [x] Chay contract, Rules va Emulator E2E.
- [x] Lay mau va kiem tra 148 `ATTENDANCE_ENROLLMENT_UNRESOLVED`.

Bao cao: `docs/specs/FIREBASE_GATE_S2_STANDALONE_DATA_AUTHORITY_REPORT_2026_07_26.md`.

## Gate S3 - Sheets import preview

- [x] Tao import manifest gom checksum, extract time, domain va row counts.
- [x] Validate schema va stable IDs.
- [x] Dev dry-run khong mutation.
- [x] Bao cao `create/update/unchanged/conflict/rejected`.
- [x] Luu artifact va checksum de staging dung dung input da duyet.

Bao cao: `docs/specs/FIREBASE_GATE_S3_IMPORT_PREVIEW_REPORT_2026_07_26.md`.

## Gate S4 - Conflict safety

- [x] Giu Firebase neu chi co tren Firebase hoac Firebase moi hon.
- [x] Khong xoa Firebase khi row vang tren Sheets.
- [x] Hai ben cung thay doi phai conflict, khong tu merge.
- [x] Co threshold dung job khi mutation/conflict vuot nguong.
- [x] Apply can lenh/phe duyet rieng cua owner.

Bao cao: `docs/specs/FIREBASE_GATE_S4_CONFLICT_SAFETY_REPORT_2026_07_26.md`.

## Gate S5 - Controlled apply

- [x] Managed backup `SUCCESSFUL` truoc apply.
- [x] Apply staging bang idempotency key.
- [x] Audit actor/requestId/before/after/result.
- [x] Post-import parity theo domain.
- [x] Replay cung artifact khong tao trung.
- [x] Recovery rehearsal khoi phuc dung checkpoint.

Bao cao: `docs/specs/FIREBASE_GATE_S5_CONTROLLED_APPLY_REPORT_2026_07_26.md`.

## Gate S6 - Standalone usage pilot

- [x] Chon giao dich pilot co the void/cleanup.
- [x] Mo ghi Firebase staging trong cua so ngan.
- [x] Thu read/write tung domain chinh va smoke responsive desktop/mobile.
- [x] Kiem tra cleanup, report va idempotency.
- [x] Theo doi Auth/App Check/Functions/audit bang Emulator E2E, candidate QA va staging service pilot.
- [x] Sua lifecycle Diem so trong pilot: mo lai khao sat truoc khi huy.

Bao cao: `docs/specs/FIREBASE_GATE_S6_STANDALONE_USAGE_PILOT_REPORT_2026_07_26.md`.

## Gate S7 - Ready for regular use

- [x] Khong co loi nghiem trong trong cua so deploy/activation; Cloud Logging 30 phut co 0 entry severity ERROR.
- [x] Smoke Auth/doc/ghi/report/idempotency va responsive desktop/mobile dat.
- [x] Backup/recovery va Sheets Import on Demand runbook dat.
- [x] Dashboard/bao cao co monthly summaries Firestore va verifier dat.
- [x] Firebase staging da mo `standalone`, 7/7 domain ghi Firebase, co the dung nhu app rieng.

Bao cao: `docs/specs/FIREBASE_GATE_S7_REGULAR_USE_READINESS_REPORT_2026_07_26.md`.

## Deferred

- [ ] Parent Portal Firebase sau khi Admin app on dinh.
- [ ] App Hoc tap/Bai tap ve nha rieng:
  - upload PDF;
  - ba dang cau hoi;
  - hoc sinh nop dap an;
  - cham diem tu dong;
  - ghi ket qua vao domain hoc tap va chuyen diem tong hop khi duoc duyet.
- [ ] Lazy loading/code splitting cho bundle lon.
- [ ] Refactor file lon theo task rieng, khong tron voi Standalone gates.

## Khong duoc tu dong lam

- [ ] Khong deploy Vercel.
- [ ] Khong sua GAS/Sheets.
- [ ] Khong import Sheets neu chua co lenh owner va preview.
- [ ] Khong doi routing Standalone/lock neu khong co lenh owner hoac xu ly su co theo runbook.
- [ ] Khong ghi nguoc Firebase ve Sheets.
- [ ] Khong xoa artifact/worktree tam.

Tat ca cac hanh dong tren chi duoc lam khi owner ra lenh ro rang.
