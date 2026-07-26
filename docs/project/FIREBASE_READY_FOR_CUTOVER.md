# Firebase Ready for Cutover

> HO SO LICH SU: Tu 26/07/2026, du an chuyen sang mo hinh **Firebase Standalone**. Khong dung file nay lam ke hoach hien tai. Doc `docs/project/AI_HANDOFF_CURRENT.md` va `docs/project/FIREBASE_STANDALONE_PLAN.md`.

Trang thai tong hop va thu tu doc cho AI moi: `docs/project/AI_HANDOFF_CURRENT.md`.

Trang thai cap nhat 26/07/2026: **READY FOR CUTOVER COMMAND ve ky thuat**, chua cutover production va chua ket thuc pilot quan sat.

## Pham vi da san sang

- Firebase dev/staging tach biet, Firestore tai `asia-southeast1`.
- Auth, App Check, Security Rules, Cloud Functions va Hosting staging.
- Du lieu Admin: hoc sinh, lop/giao vien, van hanh, diem so, hoc phi/thu chi, bao cao va thue phong.
- Parity dev/staging 12/12 tren snapshot GAS/Sheets ngay 26/07/2026.
- Backup Firestore managed export, lifecycle 30 ngay va recovery drill.
- Monitoring, dashboard, canh bao 5xx va ngan sach tong 200.000 VND/thang.
- Pilot/lock routing, idempotency, conflict guard va rollback artifact.
- QA Firebase Hosting desktop/mobile.

## Trang thai an toan hien tai

- Staging doc Firebase nhung toan bo ghi dang khoa.
- `productionCutover=false`.
- App Vercel/GAS hien tai khong bi sua, khong deploy va van la he thong dang su dung.
- Parent Portal khong nam trong lenh cutover Admin hien tai.

## Lenh kiem tra truoc cutover

```powershell
npm.cmd run firebase:ready:validate
npm.cmd run functions:build
node scripts/firebase-ready/parity.mjs --env staging --snapshot <fresh-snapshot> --dev-verification <fresh-dev-report>
node scripts/firebase-ready/verify-ready.mjs --env staging
npm.cmd run lint
npm.cmd run build
```

## Dieu kien bat buoc ngay cutover

1. Tao backup moi khi staging dang khoa ghi.
2. Extract delta moi nhat tu GAS/Sheets; migrate delta vao dev, parity 100%, sau do staging parity 100%.
   Khi target da thuoc batch cu, chi dung `--allow-verified-supersede`; migrator se chan neu batch cu chua verified, sai domain/project hoac ghi chua khoa.
3. Xac nhan khong co giao dich dang do va chon thoi diem it su dung.
4. Chi mo Firebase write khi owner ra lenh cutover ro rang.
5. Smoke test Auth, doc, ghi, replay idempotent, bao cao va mobile.
6. Neu bat ky check nao sai: khoa routing ngay va khoi phuc artifact/du lieu theo runbook.

## Rollback

- Khoa tat ca domain bang `firebase:routing --mode lock`.
- Khong thay doi Vercel trong qua trinh chuan bi, nen app cu van la duong lui van hanh.
- Dung managed backup khi can khoi phuc Firestore; muc tieu RTO toi da 120 phut.

Ho so nay xac nhan ha tang **san sang cho mot lenh chuyen trong tuong lai**, khong tu dong cho phep production va khong thay the buoc delta/parity moi ngay cutover.

Bao cao Gate AG: `docs/specs/FIREBASE_GATE_AG_PRODUCTION_READINESS_REPORT_2026_07_26.md`.
