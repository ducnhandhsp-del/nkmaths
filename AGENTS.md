# AGENTS.md

## Project Status

Day la repo **Firebase Standalone** doc lap. App Firebase khong phu thuoc runtime vao Vercel/GAS/Google Sheets. Uu tien cao nhat la giu dung logic nghiep vu, khong refactor qua tay va khong doi schema neu task khong yeu cau ro.

Firestore la source of truth cua app Firebase khi bat dau van hanh. Google Sheets chi la nguon import theo yeu cau cua owner, phai dry-run, backup, xu ly conflict, apply idempotent va parity sau import. Khong co dong bo nen hoac ghi nguoc ve Sheets.

Trang thai canonical moi nhat nam tai:

```text
docs/project/AI_HANDOFF_CURRENT.md
docs/project/FIREBASE_STANDALONE_PLAN.md
docs/specs/FIREBASE_GATE_AG_PRODUCTION_READINESS_REPORT_2026_07_26.md
docs/specs/FIREBASE_GATE_S1_STANDALONE_BOUNDARY_REPORT_2026_07_26.md
docs/specs/FIREBASE_GATE_S2_STANDALONE_DATA_AUTHORITY_REPORT_2026_07_26.md
docs/specs/FIREBASE_GATE_S7_REGULAR_USE_READINESS_REPORT_2026_07_26.md
```

Gates S1-S7 da dat ngay 26/07/2026. Firebase staging dang o mode `standalone`, 7/7 domain doc/ghi Firebase va co the dung thuong xuyen tai Firebase Hosting. Khong tu dong import Sheets, doi routing, deploy hay thay doi Vercel.

Sau moi thay doi quan trong phai chay:

```bash
npm.cmd run lint
npm.cmd run build
```

Trong do `npm.cmd run lint` la TypeScript check (`tsc --noEmit`). Neu lint hoac build loi, phai sua truoc khi tiep tuc task moi.

## Stack

- React 19
- Vite
- TypeScript
- TailwindCSS
- Express
- better-sqlite3
- Firebase / Firestore / Cloud Functions
- Google Sheets snapshot importer theo yeu cau, khong phai runtime data source
- LocalStorage cache
- lucide-react
- recharts
- react-hot-toast

## Current IA And Navigation

Desktop dung sidebar phang co nhom. Item nghiep vu con duoc bam truc tiep tu sidebar; content khong render them subtab lap lai neu sidebar da chon dung man.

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

Mobile bottom nav hien co 6 vung chinh:

```text
Tong quan | Dao tao | Diem so | Van hanh | Tai chinh | Bao cao
```

`Cai dat` nam trong nhom `He thong`, khong phai item chinh cua bottom nav.

Khong dua lai cac muc demo/cu vao navigation chinh:

- Hoc lieu
- Dashboard demo
- Bao cao tach 3 item rieng
- Diem danh/Hoc phi kieu tab cap chinh cu

## Current Product Decisions

- `LearningTab` la wrapper cho `StudentsTab`, `ClassesTab`, `TeachersTab`.
- `ScoresTab` la man chinh cho diem so.
- `OperationsTab` la mot man gop: `Lich day & Van hanh`.
- Thue phong da tach khoi Admin sang `legacy/room-rental/`. Giu du lieu lich su, Firestore Rules va Cloud Functions cu. Chi audit khi them `--include-rental`.
- `FinanceTab` la mot man gop: `Hoc phi & Thu chi`.
- `ReportsTab` la mot man gop: `Bao cao & Thong ke`.
- Cac key noi bo van duoc giu de tranh doi rong:
  - `TrainingSub = students | classes | teachers`
  - `OperationsSub = schedule | lessons | attendance`
  - `ScoresSub = assessments | gradebook | insights`
  - `FinanceSub = ledger | debt | expense`
  - `ReportsSub = training | operations | finance`
- Hoc lieu khong thuoc app quan ly hien tai. Neu can, sau nay tach thanh app hoc tap rieng.
- Diem danh va nhat ky duoc hieu la mot thao tac chung: `Ghi buoi hoc`.

## Architecture Map

- `App.tsx`: app shell, routing state, settings, modal state, goi hooks, render tabs.
- `Layout.tsx`: desktop sidebar, mobile header, bottom nav, settings nav item.
- `useAppData.ts`: fetch du lieu Firebase, transform data, cache localStorage, auto reload.
- `useDomains.ts`: save/update/delete, optimistic update va Firebase domain repositories.
- `src/firebase/`: Firebase app/auth/app check/firestore/functions bootstrap.
- `src/data/adapters/`: Firebase adapters; GAS adapter cu chi la compatibility/import tooling, khong phai runtime dich den.
- `functions/`: Cloud Functions, import CLI, integrity/observation/recovery tooling.
- `helpers.ts`: date helpers, sanitize, teacher resolving, fetch timeout, export utilities.
- `rules.ts`: business constants, thresholds, pagination, network timing.
- `types.ts`: shared domain types and navigation types.
- `dsComponents.tsx`: UI controls nen nhu Button, Input, Select, SearchBar, TableActions, Pager.
- `AppComponents.tsx`: shared UI cu/bridge nhu StatBlock, StatGrid, TABLE_WRAP, FAB.
- `uiSystem.tsx`: UI system chinh moi hon nhu PageToolbar, DataTable, EmptyState, StatusBadge, MoneyText, DateText, MonthText, MobileCard.

## Safety Rules

- Khong tu y them thu vien moi.
- Khong tu y rename component, function hoac file neu khong can.
- Khong doi UI khi task chi la sua logic.
- Khong doi business logic khi task chi la UI hoac navigation.
- Khong xoa file cu neu chua kiem tra import.
- Khong them runtime dependency vao Vercel/GAS/Sheets.
- Khong apply snapshot Sheets neu chua dry-run dev, backup, conflict report va owner phe duyet.
- Khong doi field du lieu neu chua cap nhat day du o `types.ts`, `useAppData.ts`, `useDomains.ts`, Firestore contract, Functions va importer.
- Khong refactor `useAppData.ts` hoac `useDomains.ts` neu task khong lien quan truc tiep den data flow.

## Refactor Rules

Moi task chi xu ly mot nhom viec:

- Navigation
- Folder structure
- UI cleanup
- Data logic
- Finance
- Teachers
- Operations
- Learning
- Reports
- Performance

Khong gop nhieu muc tieu lon trong cung mot task, vi du vua refactor structure, vua redesign UI, vua sua nghiep vu.

Neu task lon, phai lap plan ngan truoc khi code.

## Data Rules

### Date Handling

Du lieu ngay trong Firestore hoac snapshot Sheets import co the o nhieu dang:

- `DD/MM/YYYY`
- `YYYY-MM-DD`
- ISO UTC string
- timestamp dang chuoi

Luon dung helper co san:

- `formatDate`
- `parseDMY`

Khong tu parse date thu cong neu khong can.

### Tuition And Debt Logic

Khi xu ly hoc phi/cong no:

- Khong tinh no truoc `startDate`.
- Khong tinh no sau `endDate`.
- Khong tinh thang tuong lai la no.
- Phai ton trong `thangHP` va `namHP` neu payment co du lieu thang hoc phi.
- Chi tinh hoc sinh billable theo logic hien co.

### Attendance Logic

Chi dung 3 trang thai chuyen can:

```text
Co mat
Vang
Co phep
```

Khong them trang thai moi neu chua co yeu cau nghiep vu ro.

### Teacher Logic

Giao vien uu tien lien ket bang `MaGV`, fallback theo `GiaoVien`/ten giao vien de tuong thich du lieu cu. Uu tien helper resolve/normalize hien co thay vi so sanh string tho.

### Phone Logic

So dien thoai phai giu dang string de khong mat so `0` dau. Khong ep sang number.

### Save And Reload Logic

`useAppData.ts` va `useDomains.ts` co co che:

- optimistic update
- silent reload
- auto reload
- chan reload khi dang save

Khong refactor vung nay neu task khong lien quan truc tiep den data flow.

## UI Rules

- Uu tien UI ro, nhanh, de thao tac hang ngay.
- Khong tao UI system moi neu `dsComponents.tsx`, `AppComponents.tsx`, hoac `uiSystem.tsx` da co component phu hop.
- App noi bo uu tien it click, ro nghiep vu, de kiem tra du lieu.
- Desktop dung sidebar grouped flat navigation.
- Mobile bottom nav chi chua 6 vung chinh: Tong quan, Dao tao, Diem so, Van hanh, Tai chinh, Bao cao.
- Tranh hieu ung phuc tap neu khong tang gia tri su dung.

## Lop Toan NK UI Rules

- UI task phai giu nguyen data, filter, action, modal behavior va row/card click behavior neu user khong yeu cau doi.
- Khong doi Firebase/API fields, Firestore schema, import contract hoac business logic trong task chi lien quan UI.
- Uu tien dung lai `uiSystem.tsx`, `dsComponents.tsx`, `AppComponents.tsx` va pattern hien co.
- Desktop cua man data-heavy phai lay DataTable lam trong tam. KPI/card chi la thong tin phu, compact.
- Mobile dung card sach, de doc, giu du action va click behavior tuong ung voi row desktop.
- Filter phai ro, compact, nam gan data, khong tao filter panel cong kenh neu khong can.
- Tranh AI slop: khong gradient trang tri, khong hero section, khong oversized cards, khong icon ngau nhien, khong visual noise.
- Thiet ke app noi bo theo huong scan nhanh, it click, on dinh, de kiem tra du lieu.
- Rieng man Hoc sinh: desktop uu tien bang hoc sinh; mobile uu tien student cards; khong doi student schema, API, modal data shape.

## Known Large Files

Cac file dang lon, chua nen refactor manh neu chua co task rieng:

- `FinanceTab.tsx`
- `TeachersTab.tsx`
- `OperationsTab.tsx`
- `OverviewTab.tsx`
- `useAppData.ts`
- `useDomains.ts`

Sau khi on dinh, co the tach dan theo module nho.

## Preferred Workflow

1. Read `AGENTS.md`.
2. Read `docs/project/AI_HANDOFF_CURRENT.md`.
3. Read `docs/project/FIREBASE_STANDALONE_PLAN.md`.
4. Read `PROJECT_CONTEXT.md` and the domain spec relevant to the task.
5. Understand the specific task.
6. Create a short plan before coding.
7. Modify only the required files.
8. Run local verification (Node 22, Java 21):

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd run functions:build
npm.cmd run test:offline
npm.cmd run test:audit:health
npm.cmd run test:e2e:emulator
```

   Kiem tra du lieu chi doc khi duoc phep, chon dung moi truong. Lenh Production khong thuoc bo test local. Khong commit JSON trong `output/`.

```powershell
npm.cmd run audit:health -- --project production
```

   Kiem tra truoc phat hanh tren worktree sach, khong deploy:

```powershell
npm.cmd run build:admin:production
node scripts/firebase-ready/deploy-safe.mjs production functions --preflight-only
node scripts/firebase-ready/deploy-safe.mjs production hosting:production-admin --preflight-only
```

9. Report:
   - files changed
   - reason for each change
   - test/build result
   - any risk or follow-up
