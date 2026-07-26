# Gate S6 - Standalone Usage Pilot

Ngay: 26/07/2026

Ket luan: **DAT**

## Pham vi

- Firebase project: `ltnk-staging-20260715`.
- Hosting: `https://ltnk-staging-20260715.web.app/app`.
- Khong deploy, sua cau hinh hay goi runtime Vercel/GAS.
- Routing chi mo trong cua so pilot, sau do khoa lai.

## Pilot ghi co the hoan tac

Script `scripts/firebase-standalone/staging-write-pilot.mjs` tao du lieu tam, goi domain service that tren Firestore staging, kiem tra replay idempotent, void/huy va xoa sach du lieu pilot trong `finally`.

Da kiem tra:

- Dao tao: giao vien, lop, hoc sinh, enrollment/chuyen lop.
- Van hanh: buoi hoc va chuyen can.
- Diem so: tao khao sat, ghi diem, chot, mo lai va huy.
- Hoc phi & Thu chi: phieu thu, chi va void.
- Bao cao: rebuild monthly summaries va replay.
- Thue phong: create, rebuild, collect, void va reconcile.

Ket qua artifact `output/standalone/s6-write-pilot-staging.json`:

```text
noRunError          PASS
coreCountsRestored  PASS
lessonReplay        PASS
scoresReplay        PASS
paymentReplay       PASS
reportsReplay       PASS
rentalReplay        PASS
rentalReconciled    PASS
voidsCompleted      PASS
verified            true
```

Tat ca collection count sau cleanup bang baseline truoc pilot. Routing sau pilot:

- `globalWriteLocked = true`
- 7/7 domain doc Firebase
- 7/7 domain ghi `locked`
- `productionCutover = false`

## Deploy va smoke

- Functions va `hosting:staging-admin` deploy thanh cong len Firebase staging.
- Candidate QA: `/` va `/app` HTTP 200, artifact dung Firebase Hosting, khong co Vercel link.
- Desktop `1440x1100`: man Google Login hien dung, khong co admin token, khong tran giao dien.
- Mobile `390x844`: login card responsive, nut Google day du, khong cuon ngang.
- Anh: `output/playwright/gate-s6-staging-desktop.png` va `output/playwright/gate-s6-staging-mobile.png`.
- Auth/App Check va callable flow da duoc bao phu boi Emulator E2E; staging domain write duoc pilot bang service account co actor/audit rieng. Browser headless khong gia mao tai khoan Google owner.

## Regression

```text
npm.cmd run lint                     PASS
npm.cmd run build                    PASS
npm.cmd run test:firebase:contracts  PASS
firebase candidate QA staging        PASS
standalone authority staging         PASS
```

Vite chi canh bao chunk lon; day la follow-up performance da deferred, khong phai loi Gate S6.

## Checkpoint

Checkpoint Git duoc tao sau khi report va task status duoc cap nhat.

