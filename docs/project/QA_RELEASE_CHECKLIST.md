# QA Release Checklist - LOP TOAN NK

Cap nhat: 26/07/2026
Muc tieu: xac nhan Firebase Admin staging an toan de pilot/cutover, khong lam hong Vercel/GAS/Sheets production.

## 1. Guard va environment

- [ ] Dung worktree `QUAN_LY_TOAN_NK_FIREBASE`.
- [ ] Dev/staging project ID khop `.firebaserc`.
- [ ] Region `asia-southeast1`.
- [ ] `productionCutover=false`.
- [ ] Vercel khong bi deploy/thay doi.
- [ ] Routing status duoc luu truoc va sau dot test.

## 2. Build va contract

- [ ] `npm.cmd run lint`.
- [ ] `npm.cmd run build`.
- [ ] `npm.cmd run build:admin:staging`.
- [ ] `npm.cmd run test:firebase:contracts`.
- [ ] Functions tests dat.
- [ ] Firestore Rules tests dat.
- [ ] Emulator Auth/Functions E2E dat.
- [ ] Idempotent replay dat.

## 3. Auth, App Check va cache

- [ ] Chua dang nhap hien man Google Login ro rang.
- [ ] Dang nhap dung owner/admin.
- [ ] Khong hien email tai vi tri da yeu cau an.
- [ ] Auth khong bi App Check chan vo ly.
- [ ] Cache mo app nhanh trong khi Firestore dong bo nen.
- [ ] Khi cache cu, UI hien ro trang thai/thoi diem dong bo.
- [ ] Mat mang ngan khong tao ghi trung.

## 4. Navigation desktop/mobile

- [ ] Desktop co Tong quan, Dao tao, Diem so, Van hanh, Tai chinh, Bao cao, Cai dat.
- [ ] Mobile co 6 vung: Tong quan, Dao tao, Diem so, Van hanh, Tai chinh, Bao cao.
- [ ] Khong tran ngang tai viewport 390x844.
- [ ] Click tung vung khong man trang/console error.
- [ ] Room Rental mo dung trong Van hanh.

## 5. Dao tao

- [ ] Danh sach 85 hoc sinh, 10 lop, 2 giao vien khop snapshot.
- [ ] SDT giu string/so 0 dau.
- [ ] Student/Class/Teacher modal dung lifecycle, khong hard delete lich su.
- [ ] Chuyen lop/ghi trang thai nghi khong tao orphan.
- [ ] Mo Diem so tu modal Lop/Hoc sinh dung bo loc.

## 6. Van hanh va chuyen can

- [ ] Lich day hien 126 buoi theo snapshot.
- [ ] Ghi buoi hoc dung lop/ngay/ca/giao vien/noi dung.
- [ ] Chuyen can chi co Co mat, Vang, Co phep.
- [ ] Sua/replay khong tao trung lesson/attendance.
- [ ] Canh bao chuyen can nam gan workflow lich day.
- [ ] Lay mau kiem tra warning `ATTENDANCE_ENROLLMENT_UNRESOLVED`.

## 7. Diem so

- [ ] Co 3 bai khao sat va 14 ket qua theo snapshot.
- [ ] Bo loc lop/thoi gian dung chung va giu state khi doi vung.
- [ ] Mobile co nut Ghi diem va bo loc khong tran ngang.
- [ ] Lifecycle draft/finalize/reopen/void dung quyen.
- [ ] Khong hard delete bai da co lich su.
- [ ] Canh bao thieu diem/vang/diem thap phan biet ro.
- [ ] Phan bo diem va source/thoi diem dong bo hien dung.

## 8. Tai chinh

- [ ] 59 phieu thu, tong 36.100.000 VND.
- [ ] 3 phieu chi, tong 2.663.000 VND.
- [ ] Khong tinh no truoc `startDate`, sau `endDate` hoac thang tuong lai.
- [ ] Ton trong `thangHP`, `namHP` va billable status.
- [ ] Save/replay payment/expense khong trung giao dich.
- [ ] Payment confirmed dung void/adjustment, khong hard delete.

## 9. Bao cao va thue phong

- [ ] 8 monthly summaries khop snapshot.
- [ ] Bao cao khong loi `duplicateLessonGroups`.
- [ ] Summary rebuild/replay idempotent.
- [ ] Rental create slot -> rebuild -> collect -> replay -> reconcile dat.
- [ ] Rental rollback/recovery drill dat.

## 10. Parity, backup va rollback

- [ ] Snapshot GAS/Sheets moi duoc extract.
- [ ] Dev parity `12/12`.
- [ ] Staging dung cung checksum va parity `12/12`.
- [ ] Managed backup operation `SUCCESSFUL`.
- [ ] Artifact rollback hash restored khop legacy hash.
- [ ] Cutover rehearsal xac nhan `productionMutation=false`.
- [ ] Final readiness verifier dat.

## 11. Pilot ghi

- [ ] Giao dich pilot co danh dau/nhan dien ro.
- [ ] Khong nhap cung giao dich tren Vercel va Firebase.
- [ ] Moi domain duoc thu mot luong ghi co the void/cleanup.
- [ ] Audit log co actor/action/requestId/result.
- [ ] Ket thuc pilot thi khoa ghi lai neu chua cutover.

## 12. Dieu kien Go production

- [ ] Owner ra lenh cutover ro rang.
- [ ] Da quan sat toi thieu 7 ngay khong co loi nghiem trong.
- [ ] Delta/parity/backup/smoke duoc lam moi ngay cutover.
- [ ] Khong co giao dich dang do.
- [ ] Rollback command va nguoi quan sat san sang.

Neu mot check bat buoc sai: **No-Go**, khoa ghi va dieu tra; khong co gang cutover.
