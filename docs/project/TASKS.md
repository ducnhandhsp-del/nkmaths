# Current Tasks

Cap nhat: 26/07/2026
Nguon trang thai: `docs/project/AI_HANDOFF_CURRENT.md`

## Current milestone

Muc tieu hien tai khong phai build them domain lon. Muc tieu la dua Firebase Admin tu readiness ky thuat sang pilot van hanh an toan, trong khi Vercel/GAS van la production.

## Done

- [x] Firebase dev/staging tach rieng.
- [x] Auth Google owner/admin.
- [x] App Check, Security Rules, Functions va Hosting staging.
- [x] Migration va parity Admin domains.
- [x] Firebase write Functions cho cac domain chinh.
- [x] Admin UI doc Firebase.
- [x] Tai cau truc Diem so AC-AF.
- [x] Emulator E2E va idempotent replay.
- [x] Snapshot delta 26/07 migrate dev/staging.
- [x] Dev/staging parity `12/12`.
- [x] Managed backup va artifact rollback.
- [x] Cutover rehearsal khong production mutation.
- [x] Gate AG readiness ky thuat.

## P0 - Truoc pilot ghi

- [ ] Lay mau va kiem tra 148 `ATTENDANCE_ENROLLMENT_UNRESOLVED`.
- [ ] Chon cac giao dich pilot de nhan dien/xoa-huy duoc.
- [ ] Xac nhan khong nhap cung giao dich tren Vercel va Firebase.
- [ ] Tao backup moi neu snapshot da thay doi.
- [ ] Ghi lai routing status truoc pilot.

## P0 - Pilot ngan

- [ ] Mo ghi Firebase staging trong cua so 15-30 phut.
- [ ] Thu mot giao dich cho tung domain duoc phep.
- [ ] Kiem tra response, UI cache, reload va report summary.
- [ ] Replay cung request de xac minh idempotency.
- [ ] Doi soat Firestore voi giao dich pilot.
- [ ] Khoa ghi lai neu ket thuc dot thu.
- [ ] Huy/void/cleanup du lieu test theo runbook.

## P0 - Quan sat

- [ ] Theo doi toi thieu 7 ngay khong co loi nghiem trong.
- [ ] Ghi nhan Auth/App Check/session/cache/network.
- [ ] Kiem tra Functions 4xx/5xx va audit logs.
- [ ] Kiem tra dashboard/bao cao sau du lieu moi.
- [ ] Doi soat delta GAS/Sheets dinh ky.

## P0 - Dieu kien ngay cutover

- [ ] Co lenh cutover ro rang cua owner.
- [ ] Chon cua so it su dung.
- [ ] Khoa giao dich dang do.
- [ ] Extract snapshot GAS/Sheets moi.
- [ ] Migrate dev va parity `12/12`.
- [ ] Migrate staging va parity `12/12`.
- [ ] Managed backup `SUCCESSFUL`.
- [ ] Smoke desktop/mobile/Auth/doc/ghi/report/idempotency.
- [ ] Mo write Firebase theo routing duoc duyet.
- [ ] Co nguoi quan sat va rollback command san sang.

## Deferred

- [ ] Parent Portal Firebase sau khi Admin app on dinh.
- [ ] App Hoc tap/Bai tap ve nha rieng:
  - upload PDF;
  - ba dang cau hoi;
  - hoc sinh nop dap an;
  - cham diem tu dong;
  - ghi ket qua vao domain hoc tap va chuyen diem tong hop khi duoc duyet.
- [ ] Lazy loading/code splitting cho bundle lon.
- [ ] Refactor file lon theo task rieng, khong tron voi pilot/cutover.

## Khong duoc tu dong lam

- [ ] Khong deploy Vercel.
- [ ] Khong sua production GAS/Sheets contract.
- [ ] Khong mo production Firebase write.
- [ ] Khong cutover.
- [ ] Khong xoa artifact/worktree tam.

Tat ca cac hanh dong tren chi duoc lam khi owner ra lenh ro rang.
