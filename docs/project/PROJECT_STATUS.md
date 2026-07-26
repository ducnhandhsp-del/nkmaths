# TOAN NK Manager - Current Project Status

Cap nhat: 26/07/2026
Chi tiet canonical: `docs/project/AI_HANDOFF_CURRENT.md`

## Ket luan nhanh

- App production hien tai van la Vercel + GAS + Google Sheets.
- Firebase la app/doc lap tren worktree `QUAN_LY_TOAN_NK_FIREBASE`.
- Firebase Foundation va cac domain Admin chinh da duoc trien khai dev/staging.
- Gate AG dat readiness ky thuat.
- Chua cutover production; staging dang khoa ghi.
- Parent Portal Firebase de sau khi Admin app hoan thanh pilot/on dinh.

## Tien do theo cum

| Cum | Trang thai |
| --- | --- |
| Firebase Foundation, Auth, App Check, Rules, Functions, Hosting | Dat |
| Hoc sinh, Lop, Giao vien | Dev/staging da migrate va parity |
| Lich day, Buoi hoc, Chuyen can | Dev/staging da migrate va parity |
| Diem so | Read/write backend va UI AC-AF da hoan thanh |
| Hoc phi, Thu chi | Dev/staging da migrate va parity |
| Bao cao | Dev/staging da migrate va parity |
| Thue phong | Firebase flow, E2E va recovery drill da dat |
| Admin app Firebase staging | Hoat dong, hien khoa ghi |
| Backup/rollback/monitoring | Dat readiness ky thuat |
| Parent Portal Firebase | Deferred |
| Production cutover | Chua thuc hien |

## Gate summary

- F2: Firebase foundation.
- A-G: schema/migration/read model cho cac domain Admin.
- H: Admin read profile va parity.
- I-O: write foundation, Functions/domain writes va ket noi Admin.
- P-X: environment guard, routing, backup, rollback, candidate QA va cutover rehearsal.
- Y/Z/AB: lifecycle UI, van hanh va dong bo/cache/auth refinements.
- AC-AF: tai cau truc Diem so, lifecycle, canh bao, thong ke va lien ket.
- AG: delta moi 26/07, parity 12/12, backup va final readiness.

Bao cao co bang chung moi nhat:

```text
docs/specs/FIREBASE_GATE_AG_PRODUCTION_READINESS_REPORT_2026_07_26.md
```

## Du lieu staging da doi soat

```text
85 hoc sinh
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

- 148 attendance row lich su chua resolve duoc enrollment.
- Can pilot ghi that co kiem soat va quan sat toi thieu 7 ngay.
- Can delta/parity moi ngay cutover vi Vercel/GAS van tiep tuc phat sinh du lieu.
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
