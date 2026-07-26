# Gate AG - Production Readiness

Ngay kiem tra: 26/07/2026  
Firebase project: `ltnk-staging-20260715`  
Ket luan: **DAT readiness ky thuat; CHUA cutover production**

## Ket qua chinh

- Snapshot GAS/Sheets moi duoc chup luc `2026-07-26T05:20:03.920Z`.
- Lan parity dau phat hien Firebase dev chi khop `5/12`, chung minh du lieu da thay doi sau checkpoint 22/07.
- Da migrate delta theo thu tu Students -> Training -> Operations -> Scores -> Finance -> Reports tren dev.
- Dev dat parity `12/12`, sau do cung snapshot/plan moi duoc dua sang staging.
- Staging dat parity `12/12`; toan bo ghi van khoa va `productionCutover=false`.
- Firebase Hosting tra HTTP 200 cho `/` va `/app`.
- Vercel/GAS production khong bi deploy, khong thay doi routing va van la he thong dang su dung.

## Snapshot da doi soat

| Chi so | GAS/Sheets | Firebase staging |
| --- | ---: | ---: |
| Hoc sinh | 85 | 85 |
| Giao vien | 2 | 2 |
| Lop | 10 | 10 |
| Buoi hoc | 126 | 126 |
| Ban ghi chuyen can canonical | 1.002 | 1.002 |
| Phieu thu | 59 | 59 |
| Tong thu | 36.100.000 VND | 36.100.000 VND |
| Phieu chi | 3 | 3 |
| Tong chi | 2.663.000 VND | 2.663.000 VND |
| Bai khao sat | 3 | 3 |
| Ket qua diem | 14 | 14 |
| Bao cao thang | 8 | 8 |

Source checksum:
`6faa14fea58da3f52ffa7c501e1c46be41a2fceb43c9416c0df21ad4489061c3`

## Co che delta moi

Gate AG bo sung `--allow-verified-supersede` cho cac migrator. Co che nay chi cho phep snapshot moi thay the du lieu cua batch cu khi:

1. Toan bo ghi dang khoa.
2. Document dich co `migrationBatchId`.
3. Batch cu ton tai va co `status=verified`.
4. Domain, environment va project cua batch cu khop chinh xac.

Document khong thuoc migration, batch chua verified hoac sai domain van bi chan. Audit trail cua batch moi duoc giu rieng theo snapshot ID moi.

## Kiem thu va dien tap

| Hang muc | Ket qua |
| --- | --- |
| TypeScript app | Dat |
| App production build | Dat |
| Firebase Admin staging build | Dat |
| Functions build/test | Dat |
| Contract tests | Dat |
| Firestore Security Rules | Dat |
| Emulator Auth/Functions E2E | Dat |
| Idempotent replay cac domain | Dat |
| Rental recovery emulator | Dat, khoi phuc `8/8` |
| Artifact rollback | Dat, legacy hash sau restore khop truoc rehearsal |
| Candidate QA Firebase Hosting | Dat |
| Desktop login smoke | Dat, khong co console error |
| Mobile 390x844 login smoke | Dat, `scrollWidth=390`, khong tran ngang |
| Cutover rehearsal | Dat, khong production mutation, khong Vercel deployment |

## Backup va rollback

- Managed export thanh cong:
  `gs://ltnk-staging-20260715-firestore-backup/ready-20260726T0549`
- Operation state: `SUCCESSFUL`.
- Export ghi nhan 1.722 document trong lan backup Gate AG.
- Wrapper backup Windows da duoc sua de goi `gcloud.cmd` on dinh va tra loi ro khi command that bai.
- Muc tieu RTO van la toi da 120 phut.
- App Vercel/GAS van con nguyen nen van la duong lui van hanh neu sau nay pilot/cutover Firebase gap loi.

## Canh bao du lieu khong chan migrator

- Operations co 148 canh bao `ATTENDANCE_ENROLLMENT_UNRESOLVED`, 3 ban ghi trung identical duoc collapse, 1 historical tombstone va 1 extra lesson khong gan lop duoc bao ton.
- Finance co 1 canh bao `BASE_TUITION_CLASS_CONSENSUS`; muc dong thuan la 600.000 VND.
- Tat ca canh bao tren la warning, khong co critical/high issue va migration plan van `canApply=true`.
- Bundle JavaScript van co chunk lon hon 500 kB; khong chan readiness nhung nen toi uu lazy loading trong gate hieu nang rieng.

## Go / No-Go

### Ready

- Ha tang, bao mat, backup, rollback, parity va Firebase Hosting da san sang cho mot lenh cutover trong tuong lai.
- Staging dang o trang thai an toan: doc Firebase, ghi khoa.

### Chua duoc tu dong Go production

- Owner chua ra lenh cutover.
- Vercel/GAS van tiep tuc phat sinh du lieu.
- Can mot cua so pilot/quan sat toi thieu 7 ngay su dung binh thuong, khong co loi nghiem trong.
- Ngay cutover phai extract delta moi, migrate dev, parity dev `12/12`, migrate staging, parity staging `12/12`, tao backup moi va smoke lai.

Gate AG vi vay duoc danh dau **DAT KY THUAT**, con quyet dinh **GO PRODUCTION** chi duoc dua ra sau pilot va lenh ro rang cua owner.
