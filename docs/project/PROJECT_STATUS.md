# TOAN NK Manager - Current Project Status

Cap nhat: 26/07/2026
Chi tiet canonical: `docs/project/AI_HANDOFF_CURRENT.md`

## Ket luan nhanh

- Du an da chot mo hinh **Firebase Standalone**.
- Firebase la app doc lap tren worktree `QUAN_LY_TOAN_NK_FIREBASE`; Firestore se la source of truth cua app nay.
- Vercel/GAS la he thong rieng, ngoai pham vi va khong phai dieu kien de mo Firebase.
- Sheets chi la nguon import theo lenh owner; khong dong bo nen/hai chieu.
- Firebase Foundation va cac domain Admin chinh da duoc trien khai dev/staging.
- Gate AG dat readiness ky thuat.
- Gates S1-S7 da dat ngay 26/07/2026.
- Staging dang o mode `standalone`; 7/7 domain doc/ghi Firebase va san sang su dung thuong xuyen.
- Parent Portal Firebase de sau khi Admin app hoan thanh pilot/on dinh.

## Tien do theo cum

| Cum | Trang thai |
| --- | --- |
| Firebase Foundation, Auth, App Check, Rules, Functions, Hosting | Dat |
| Hoc sinh, Lop, Giao vien | Dev/staging da nap snapshot va parity |
| Lich day, Buoi hoc, Chuyen can | Dev/staging da nap snapshot va parity |
| Diem so | Read/write backend va UI AC-AF da hoan thanh |
| Hoc phi, Thu chi | Dev/staging da nap snapshot va parity |
| Bao cao | Dev/staging da nap snapshot va parity |
| Thue phong | Firebase flow, E2E va recovery drill da dat |
| Admin app Firebase staging | Hoat dong, mode Standalone, ghi da mo |
| Backup/rollback/monitoring | Dat readiness ky thuat |
| Standalone boundary | Gate S1 dat |
| Standalone data authority | Gate S2 dat |
| Sheets Import on Demand | Gates S3-S5 dat |
| Standalone usage pilot | Gate S6 dat |
| Ready for regular use | Gate S7 dat |
| Parent Portal Firebase | Deferred |

## Gate summary

- F2: Firebase foundation.
- A-G: schema, initial snapshot va read model cho cac domain Admin.
- H: Admin read profile va parity.
- I-O: write foundation, Functions/domain writes va ket noi Admin.
- P-X: environment guard, routing, backup, rollback, candidate QA va safety rehearsal.
- Y/Z/AB: lifecycle UI, van hanh va dong bo/cache/auth refinements.
- AC-AF: tai cau truc Diem so, lifecycle, canh bao, thong ke va lien ket.
- AG: delta moi 26/07, parity 12/12, backup va final readiness.
- S1-S7: boundary Standalone, data authority, import on demand, conflict safety, controlled apply, pilot va regular-use readiness.

S1-S7 da dat ngay 26/07/2026. Cong viec tiep theo la su dung thuc te/bao tri; Parent Portal va app Hoc tap van deferred.

Bao cao co bang chung moi nhat:

```text
docs/specs/FIREBASE_GATE_AG_PRODUCTION_READINESS_REPORT_2026_07_26.md
docs/specs/FIREBASE_GATE_S2_STANDALONE_DATA_AUTHORITY_REPORT_2026_07_26.md
docs/specs/FIREBASE_GATE_S7_REGULAR_USE_READINESS_REPORT_2026_07_26.md
```

## Du lieu staging da doi soat

```text
85 hoc sinh snapshot + 1 record Firebase-only duoc bao ton
2 giao vien
10 lop
126 buoi hoc
1.002 ban ghi chuyen can canonical
59 phieu thu = 36.100.000 VND
3 phieu chi = 2.663.000 VND
3 bai khao sat
14 ket qua diem
8 monthly summaries
parity: 12/12
```

## Current IA

Desktop:

```text
Tong quan
Dao tao
Diem so
Lich day & Van hanh
Hoc phi & Thu chi
Bao cao & Thong ke
Cai dat
```

Mobile:

```text
Tong quan | Dao tao | Diem so | Van hanh | Tai chinh | Bao cao
```

## Rui ro chua dong

- 148 attendance row lich su chua resolve duoc enrollment; da xac minh la warning lien ket, khong mat attendance canonical.
- Loi thuc te moi neu phat sinh se xu ly theo runbook va khoa ghi khi can.
- Bundle co chunk lon hon 500 kB.
- Worktree production con artifact patch tam; khong tu y don.

## Build/test gate

Lan Gate AG:

```text
lint: pass
build: pass
admin staging build: pass
contracts: pass
functions tests: pass
Firestore Rules: pass
Emulator E2E: pass
dev parity: 12/12
staging parity: 12/12
candidate QA: pass
backup: successful
rollback rehearsal: pass
```

Sau thay doi quan trong van bat buoc chay:

```powershell
npm.cmd run lint
npm.cmd run build
```
