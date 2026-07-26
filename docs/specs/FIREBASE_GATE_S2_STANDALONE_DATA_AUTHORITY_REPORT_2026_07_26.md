# Gate S2 - Standalone Data Authority Report

Ngay: 26/07/2026
Trang thai: **DAT**

## Ket luan

Firebase Admin dev/staging da dung Firestore lam data authority cho cac domain chinh. Trong profile Firebase, app se fail closed neu thieu Firebase adapter; khong con tu dong fallback sang GAS. Cache chi dung de hien thi nhanh va duoc tach theo project Firebase.

Gate nay khong deploy, khong mo ghi staging, khong import Sheets va khong thay doi Vercel/GAS.

## Thay doi chinh

- Them guard `requireAuthorityAdapter`: profile Firebase bat buoc co Firebase adapter cho core, diem so va thue phong.
- Cache Diem so va Thue phong duoc scope theo `authority + Firebase project ID`, ngan dev/staging doc nham cache cua nhau.
- Bo gioi han `100` tai lieu trong Admin Firebase read bridge. Toan bo 126 buoi hoc va cac subcollection chuyen can/diem duoc doc day du.
- Them contract test cho fail-closed va cache scoping.
- Them verifier `firebase:standalone:s2:verify` de doc routing/count Firestore dev/staging va tao report cuc bo.

## Runtime authority

Ca dev va staging:

- 7/7 domain `training`, `enrollment`, `operations`, `scores`, `finance`, `reports`, `rental` co `readSource=firebase`.
- 0/7 domain co `writeSource=gas`.
- `globalWriteLocked=true`; write hien van khoa.
- Client profile va Firebase project ID khop environment.

So luong Firestore raw o ca hai environment:

| Collection | Count |
| --- | ---: |
| students | 86 |
| teachers | 2 |
| classes | 10 |
| enrollments | 87 |
| lessonSessions | 126 |
| payments | 59 |
| expenses | 3 |
| assessments | 3 |
| rentalSlots | 4 |
| monthlySummaries | 20 |

`students=86` gom 85 hoc sinh nghiep vu va 1 historical tombstone. `monthlySummaries=20` gom 8 summary Admin canonical va 12 summary thang Thuê phong; khong co ID la.

## Kiem tra 148 warning chuyen can

Mau tren artifact staging Gate AG:

- 148/148 co code `ATTENDANCE_ENROLLMENT_UNRESOLVED`.
- 148 ref hash rieng, field duy nhat `enrollmentId`, severity duy nhat `warning`.
- 1.005 row nguon thanh 1.002 row canonical vi 3 duplicate identical duoc collapse.
- 854 lien ket enrollment resolve duoc, 148 lien ket lich su khong resolve duoc.
- Tat ca attendance canonical van duoc bao ton; transformer danh dau lien ket legacy chua resolve thay vi loai bo row.
- `criticalOrHigh=0`, `canApply=true`.

Ket luan: day la thieu lien ket enrollment trong lich su, khong phai mat ban ghi chuyen can va khong chan S2. Viec bo sung mapping lich su neu can se la data-cleanup rieng, khong tu suy dien.

## Bang chung kiem thu

```text
npm.cmd run lint                                      PASS (heap 4 GB)
npm.cmd run build                                     PASS
npm.cmd run test:firebase:contracts                   PASS
npm.cmd run firebase:ready:validate                   PASS
npx.cmd --yes node@22 scripts/run-firebase-emulator-tests.mjs
                                                       PASS
npm.cmd run firebase:standalone:s2:verify -- --env dev
                                                       PASS
npm.cmd run firebase:standalone:s2:verify -- --env staging
                                                       PASS
```

Emulator da kiem tra Auth/Rules, Functions domain writes, idempotent replay, rental create/rebuild/collect/void/reconcile va recovery `8/8`.

## Rui ro con lai

- Bundle van co chunk lon hon 500 kB; khong anh huong tinh dung cua S2.
- Full collection reads phu hop quy mo hien tai va loai bo truncation; khi du lieu lon can lam pagination/query optimization trong gate hieu nang rieng.
- Staging van khoa ghi. Mo ghi thuoc Gate S6, khong phai Gate S2.

## Gate tiep theo

Gate S3 - Sheets Import Preview: manifest, schema/stable-ID validation, dev dry-run khong mutation va bao cao `create/update/unchanged/conflict/rejected`.
