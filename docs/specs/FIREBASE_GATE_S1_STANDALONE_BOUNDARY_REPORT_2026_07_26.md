# Gate S1 - Firebase Standalone Boundary Report

Ngay: 26/07/2026  
Trang thai: **DAT**

## Muc tieu

Xac nhan Firebase Admin la runtime doc lap:

- khong dung GAS/admin token de dang nhap hoac van hanh;
- Admin dev/staging bat buoc dung `VITE_BACKEND_PROFILE=firebase`;
- giao dien Firebase khong hien nhan migration/cutover/Vercel;
- Vercel/GAS/Sheets khong bi deploy hay mutation.

## Thay doi

- Them `assertStandaloneAdminConfig` va goi ngay tai Firebase Admin entry.
- `vite.admin.config.ts` tu choi build Admin neu profile khac `firebase`.
- Environment validator bat buoc ca dev va staging Admin dung Firebase profile.
- Profile local dev Admin tren may da chuyen tu `hybrid` sang `firebase`.
- `.env.example` ghi ro Firebase Admin Standalone dung Firebase profile.
- Settings nhan biet data source Firebase:
  - khong yeu cau admin token hay Script URL;
  - hien `Firebase da ket noi` va `Du lieu moi tu Firebase`;
  - xoa dung Firebase cache;
  - reset local settings khong goi y xoa/anh huong Sheets;
  - khong luu lai legacy admin token/Script URL tren Firebase origin.
- Loading/error, Diem so va Thue phong bo cac thong bao GAS/staging legacy khoi be mat Firebase.
- Tieu de Admin doi thanh `Lop Toan NK - Firebase`.

Ma tuong thich GAS va cac migration/import tool van duoc bao ton trong repo cho cong cu Sheets Import on Demand. Chung khong the duoc chon boi Firebase Admin entry vi profile guard bat buoc `firebase`.

## Bang chung

### Environment boundary

```text
firebase:ready:validate: PASS
dev Admin profile: firebase
staging Admin profile: firebase
Vercel deployment allowed: false
production deployment allowed: false
```

### Build va contract

```text
npm.cmd run lint: PASS
npm.cmd run build: PASS
npm.cmd run build:admin:dev: PASS
npm.cmd run build:admin:staging: PASS
npm.cmd run test:firebase:contracts: PASS
```

Contract moi xac minh:

- profile `hybrid` bi `assertStandaloneAdminConfig` tu choi;
- profile `firebase` duoc chap nhan.

### Emulator E2E

Chay bang Node 22:

```text
npx.cmd --yes node@22 scripts/run-firebase-emulator-tests.mjs
```

Ket qua:

- Firestore Rules: PASS.
- Auth/Functions integration: PASS.
- Training, Operations, Scores, Finance, Reports, Rental writes: PASS.
- Idempotent replay: PASS.
- Rental recovery: restored `8/8`, verified `8/8`.

### Desktop/mobile smoke

Artifact: `dist/firebase-staging-admin`

Desktop va iPhone 15:

- title `Lop Toan NK - Firebase`;
- hien `Dang nhap Admin`;
- hien nut `Dang nhap bang Google`;
- khong hien admin token;
- khong hien migration/cutover/Vercel.

Anh kiem tra local:

```text
output/playwright/gate-s1-login-desktop.png
output/playwright/gate-s1-login-mobile.png
```

Loi console duy nhat la `favicon.ico` 404 tren local preview, khong anh huong Auth hay app.

## Rui ro con lai

- Bundle van chua cac nhanh compatibility GAS nen con mot so chuoi legacy trong JavaScript artifact, nhung Admin entry khong the chay profile do.
- Chunk JavaScript lon hon 500 kB van la warning hieu nang da biet.
- Gate S1 khong mo ghi staging va khong thay doi du lieu cloud.
- Kiem tra authenticated full-app tren staging se nam trong Gate S2/S6; smoke S1 chi xac minh boundary va Google Login surface.

## Ket luan

Gate S1 **DAT**. Firebase Admin dev/staging da co boundary cau hinh bat buoc, khong con phu thuoc GAS/admin token trong runtime duoc phep. Gate tiep theo la **S2 - Standalone data authority**.

