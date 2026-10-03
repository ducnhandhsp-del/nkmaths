# PROJECT_CONTEXT.md


> Trang thai production moi nhat: [Baseline 03/10/2026](docs/project/RELEASE_BASELINE_2026_10_03.md). Code da deploy: `facd779`; audit: `008ad41`. Cac so lieu/gate 26/07 ben duoi la lich su, khong phai snapshot production hien tai.

Cap nhat trang thai: 26/07/2026. Doc `docs/project/AI_HANDOFF_CURRENT.md` va `docs/project/FIREBASE_STANDALONE_PLAN.md` truoc file nay trong mot cuoc tro chuyen moi.

## Overview

Day la app quan ly noi bo cho **LOP TOAN NK**. App tap trung vao van hanh lop hoc hang ngay, quan ly hoc sinh/lop/giao vien, ghi buoi hoc, diem danh, hoc phi, thu chi va bao cao nhanh.

App nay la app quan ly van hanh, khong phai LMS/hoc lieu. Hoc lieu khong nam trong navigation hien tai.

Repo nay la app **Firebase Standalone**. Firebase Hosting, Auth, App Check, Firestore va Cloud Functions tao thanh mot he thong tu chu, khong phu thuoc runtime vao Vercel/GAS/Google Sheets.

Google Sheets chi la nguon snapshot de import theo lenh owner. Import phai co preview, conflict guard, backup, idempotency, audit va doi soat; khong dong bo nen va khong ghi nguoc ve Sheets.

## Product Direction

Quy trinh san pham nen xoay quanh viec dieu hanh lop hoc thuc te:

```text
Tong quan
-> Dao tao
-> Diem so
-> Van hanh
-> Tai chinh
-> Bao cao
-> He thong
```

Nguyen tac nghiep vu chinh:

- Don vi thao tac trung tam la **buoi hoc**.
- Diem danh va nhat ky buoi hoc duoc gom trong thao tac **Ghi buoi hoc**.
- Tai chinh uu tien xu ly hoc phi/cong no theo ky hien tai, sau do moi xem lich su thu/chi.
- Bao cao chi dung de xem/in/xuat, khong chua thao tac nghiep vu chinh.

## Current Technical Status

Repo hien tai:

```text
C:\Users\Admin\QUAN_LY_TOAN_NK_FIREBASE
```

Trang thai Standalone:

```text
- Firebase dev/staging da co Auth, App Check, Rules, Functions, Hosting va monitoring.
- Cac domain Admin chinh da nap snapshot va parity dev/staging 12/12 ngay 26/07.
- Gate AG dat readiness ky thuat.
- Gates S1-S7 da dat: boundary, data authority, import safety, controlled apply, pilot va regular-use readiness.
- Staging dang o mode `standalone`; 7/7 domain doc/ghi Firebase va co lenh khoa ghi khan cap.
- Dot dong thieu sot he thong 26/07 da dat: pagination/field mapping/cache guard, Settings/Bao cao Firestore, Diem so desktop/mobile, adapter-Rules integration va pilot ghi co cleanup.
- `settings/app.bankAccount` da cau hinh la `1065519252`, version 1, co audit log.
- Sua loi van hanh 26/07: Thue phong da mo hoat dong; Hoc phi cho thu truoc moi nguong; lich su Diem so dung lop; Bao cao uu tien/rebuild snapshot Firebase live.
- Admin Firebase co the dung thuong xuyen tai `https://ltnk-staging-20260715.web.app/app`.
- Vercel/GAS khong nam trong pham vi van hanh hay dieu kien Go/No-Go.
- Parent Portal de sau khi Admin app Firebase on dinh.
```

Snapshot Sheets da doi soat va trang thai Firebase hien tai:

```text
85 hoc sinh tu snapshot + 1 record Firebase-only duoc bao ton; 2 giao vien; 10 lop; 126 buoi hoc
1.002 attendance canonical
59 phieu thu = 36.100.000 VND
3 phieu chi = 2.663.000 VND
3 bai khao sat; 14 ket qua diem; 20 monthly summaries theo domain/thang
```

Trang thai check can xac minh lai sau moi thay doi:

```text
npm.cmd run lint
npm.cmd run build
```

Build co the co warning bundle size lon hon 500 kB. Do la rui ro toi uu hieu nang, khong phai loi release.

## Stack

- React 19
- Vite
- TypeScript
- TailwindCSS
- Express
- better-sqlite3
- Firebase / Firestore / Cloud Functions
- Google Sheets snapshot importer theo yeu cau
- LocalStorage cache
- lucide-react
- recharts
- react-hot-toast

## Current IA

### Desktop Sidebar

Desktop dung sidebar phang co nhom:

```text
TONG QUAN
- Tong quan

DAO TAO
- Dao tao

DIEM SO
- Diem so

VAN HANH
- Lich day & Van hanh

TAI CHINH
- Hoc phi & Thu chi

BAO CAO
- Bao cao & Thong ke

HE THONG
- Cai dat
```

### Mobile Navigation

Mobile bottom nav:

```text
Tong quan | Dao tao | Diem so | Van hanh | Tai chinh | Bao cao
```

`Cai dat` thuoc nhom He thong, khong phai workflow chinh tren bottom nav.

### Navigation Types

Theo `src/types.ts`:

```ts
export type Screen =
  | 'overview'
  | 'operations'
  | 'scores'
  | 'training'
  | 'finance'
  | 'reports'
  | 'settings';

export type TrainingSub = 'students' | 'classes' | 'teachers';
export type OperationsSub = 'schedule' | 'lessons' | 'attendance' | 'rental';
export type FinanceSub = 'ledger' | 'debt' | 'expense';
export type ReportsSub = 'training' | 'operations' | 'finance';
export type ScoresSub = 'assessments' | 'gradebook' | 'insights';
```

Sub keys co the van duoc giu de handler cu khong vo, nhung UI chinh khong nen render them tang tab lap khi sidebar da chon dung man.

## Source Map

```text
src/
  App.tsx
  Layout.tsx
  OverviewTab.tsx
  LearningTab.tsx
  StudentsTab.tsx
  ClassesTab.tsx
  TeachersTab.tsx
  OperationsTab.tsx
  RoomRentalTab.tsx
  ScoresTab.tsx
  FinanceTab.tsx
  ReportsTab.tsx
  SettingsTab.tsx
  ModalStudent.tsx
  ModalClass.tsx
  ModalTeacher.tsx
  ModalFinance.tsx
  ModalDiary.tsx
  useAppData.ts
  useDomains.ts
  useCommands.ts
  helpers.ts
  rules.ts
  types.ts
  dsComponents.tsx
  AppComponents.tsx
  uiSystem.tsx
```

## Main Responsibilities

### App.tsx

- Quan ly `screen` va cac sub state noi bo.
- Goi `useAppData` va `useDomains`.
- Quan ly modal state.
- Render tab theo screen.
- Truyen handler xuong cac tab.

Khong nen nhoi them business logic moi vao `App.tsx`.

### Layout.tsx

- Desktop sidebar grouped flat navigation.
- Sidebar collapse/expand.
- Mobile header.
- Mobile bottom nav.
- Dieu huong item sidebar sang `screen` va sub key tuong ung.

### useAppData.ts

- Fetch du lieu tu Firebase repositories.
- Transform domain data.
- Cache localStorage.
- Restore cache khi loi mang.
- Auto reload khi online/visibility/interval.

Day la data layer nhay cam. Khong sua neu task chi la UI/navigation. Firebase la source of truth; phai giu data contract va reload/save behavior.

### useDomains.ts

- Save/update/delete hoc sinh, lop, giao vien, hoc phi, chi phi, buoi hoc.
- Goi repository/Cloud Functions Firebase theo domain.
- Optimistic update.
- Chan reload ghi de khi dang save.

Day la domain/business layer nhay cam. Khong refactor manh neu chua co task rieng va khong doi business logic khi chi thay data source.

### Firebase Standalone Areas

- `src/firebase/`: app/auth/app check/firestore/functions bootstrap.
- `src/data/adapters/firebase/`: Firebase repositories.
- `src/data/adapters/gas/`: compatibility/import-only adapters, khong phai runtime target.
- `functions/`: Cloud Functions, import CLI, recovery/integrity/observation tooling.
- `scripts/migration/`: snapshot extract/preview/parity tooling duoc tai su dung cho import on demand.

### helpers.ts

- Date helpers.
- Sanitize input.
- Validate phone/date.
- Resolve teacher aliases.
- Export CSV.
- Fetch timeout.

Luon uu tien `formatDate`, `parseDMY`, va helper resolve teacher co san.

### uiSystem.tsx

UI system chinh hien tai:

- `PageToolbar`
- `DataTable`
- `EmptyState`
- `StatusBadge`
- `MoneyText`
- `DateText`
- `MonthText`
- `MobileCard`
- `ConfirmDialog/useConfirm`
- `notify`

`dsComponents.tsx` va `AppComponents.tsx` van ton tai nhu bridge/legacy. Khong xoa neu chua kiem tra import va rui ro.

## Current Screens

### Tong quan

Vai tro: dashboard dieu hanh hang ngay, khong phai bao cao dai.

Nen uu tien:

- KPI nhanh.
- Viec can xu ly.
- Lich day hom nay.
- Thao tac nhanh.
- Canh bao no phi/vang nhieu/chua ghi buoi neu du lieu co.

### Dao tao

`LearningTab` gom:

- `StudentsTab`
- `ClassesTab`
- `TeachersTab`

Day la vung quan ly du lieu goc. Khong tinh lai logic tai chinh/chuyen can tai day neu khong can.

### Diem so

`ScoresTab` la man chinh quan ly danh gia, nhap diem va insight diem so. Khong tron thay doi diem so voi import/data-source tooling neu task khong yeu cau ro.

### Van hanh

`OperationsTab` hien la man gop **Lich day & Van hanh**.

No nen bao gom:

- Lich day tuan/hom nay.
- Ghi buoi hoc.
- Buoi hoc gan day.
- Canh bao chuyen can.
- Quan ly thue phong qua `RoomRentalTab` khi sub key la `rental`.

Giu dung 3 trang thai diem danh:

```text
Co mat
Vang
Co phep
```

### Tai chinh

`FinanceTab` hien la man gop **Hoc phi & Thu chi**.

No nen bao gom:

- KPI tai chinh thang.
- Cong no can xu ly.
- Phieu thu gan day.
- Phieu chi gan day.
- Them phieu thu.
- Them phieu chi.

Logic cong no phai giu nguyen theo billable, `startDate`, `endDate`, `status`, `thangHP`, `namHP`.

### Bao cao

`ReportsTab` hien la mot man **Bao cao & Thong ke**.

Vai tro:

- Xem thong ke.
- Loc theo thang/nam neu co.
- In/xuat neu handler co san.
- Khong chua thao tac nghiep vu chinh nhu them hoc sinh, thu phi, ghi buoi.

### He thong

`SettingsTab` gom cac nhom:

- Trung tam
- Tai chinh
- Van hanh
- Thong bao
- He thong

Khong dua lai muc `Giao dien` neu chua co gia tri thuc te.

## Data Rules

### Dates

Du lieu ngay trong Firestore hoac snapshot Sheets import co the o nhieu format:

- `DD/MM/YYYY`
- `YYYY-MM-DD`
- ISO UTC string
- timestamp dang chuoi

Dung helper co san. Khong tu parse neu khong can.

### Tuition/Debt

Khi xu ly cong no:

- Khong tinh no truoc `startDate`.
- Khong tinh no sau `endDate`.
- Khong tinh thang tuong lai la no.
- Ton trong `thangHP` va `namHP` neu payment co du lieu.
- Chi tinh hoc sinh billable.

### Teachers

Lien ket giao vien:

- Uu tien `MaGV`.
- Fallback `GiaoVien`/ten de tuong thich du lieu cu.

### Phones

So dien thoai luu string, khong ep number.

### Payments

Hinh thuc thanh toan hien thi chuan:

```text
Chuyen khoan
Tien mat
```

Khong hien `bank/cash` cho nguoi dung.

## Known Risks

- `FinanceTab.tsx`, `OperationsTab.tsx`, `TeachersTab.tsx`, `OverviewTab.tsx`, `useAppData.ts`, `useDomains.ts` van lon.
- `dsComponents.tsx`, `AppComponents.tsx`, `uiSystem.tsx` con song song. Chi don legacy khi chac chan an toan.
- Build warning chunk size lon hon 500 kB can toi uu sau, khong phai bug nghiep vu.
- Cac key subtab cu van duoc giu noi bo. Dung xoa neu chua kiem tra handler/navigation.

## Next Recommended Work

1. Su dung Firebase Admin thuong xuyen va bao loi thuc te neu co.
2. Khoa ghi theo runbook neu co incident nghiem trong.
3. Chi import snapshot Sheets moi khi owner ra lenh.
4. Parent Portal, app hoc tap va bundle splitting de task/giai doan rieng.
