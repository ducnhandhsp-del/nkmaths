# Firebase Foundation Spec

**Decision ID:** `FB-B-FOUNDATION-001`

**Phạm vi:** Môi trường, project, region, module, runtime, emulator, cấu hình và feature routing

## 1. Mục tiêu

Tạo nền tảng Firebase có thể dùng dần theo domain mà không làm app production hiện tại phụ thuộc Firebase trước cutover.

Foundation phải bảo đảm:

- môi trường cô lập;
- cùng một codebase nhưng không dùng chung dữ liệu;
- backend deploy trước frontend;
- domain có thể chuyển riêng;
- không auto fallback mutation sang nguồn khác;
- local development chạy được bằng Emulator;
- không cần Firebase Hosting trong V1.

## 2. Non-goals

- Không viết business logic domain trong Foundation.
- Không import dữ liệu production.
- Không tạo Firebase project trong Gate B.
- Không thay đổi Vercel production.
- Không cài SDK trước khi Gate B được duyệt.
- Không thiết kế multi-tenant.
- Không bật Analytics, Remote Config, Cloud Storage hoặc Messaging nếu domain chưa cần.

## 3. Topology môi trường

```text
Local worktree
  Admin Vite + Portal Vite
  Firebase Emulator Suite
  Dữ liệu fixture/ẩn danh

Firebase dev project
  Dùng cho integration ngoài emulator khi cần
  Không chứa production PII

Firebase staging project
  Gần production về Rules/Functions/Indexes
  Dữ liệu snapshot đã ẩn danh hoặc dataset QA được duyệt

Firebase production project
  Dữ liệu thật
  Blaze + backup + PITR
  Chỉ tạo sau Foundation và Gate C được duyệt
```

### 3.1 Project naming

Tên logic:

```text
toan-nk-dev-<unique-suffix>
toan-nk-staging-<unique-suffix>
toan-nk-prod-<unique-suffix>
```

Project ID là public identifier và không đổi sau khi tạo. Hậu tố chỉ được chọn khi kiểm tra availability. Không đưa email, năm sinh, số điện thoại hoặc secret vào project ID.

### 3.2 Firebase web apps trong mỗi project

Mỗi project đăng ký hai web apps:

```text
toan-nk-admin
toan-nk-parent-portal
```

Hai app dùng cùng Auth/Firestore/Functions của project nhưng có App Check registration, authorized domains và bundle riêng.

Không đăng ký portal như một route của admin bundle.

## 4. Region và thời gian

- Firestore: `asia-southeast1` Singapore.
- Cloud Functions: `asia-southeast1` Singapore.
- Business timezone: `Asia/Ho_Chi_Minh`.
- Server timestamp: UTC Firestore Timestamp.
- Business date: `YYYY-MM-DD` tính theo `Asia/Ho_Chi_Minh`.
- Month key: `YYYY-MM` theo business timezone.

Function không được dựa vào timezone mặc định của runtime. Mọi date boundary phải dùng helper chung và test các thời điểm gần 00:00.

## 5. Firebase products V1

| Product | Dùng trong V1 | Vai trò |
|---|---:|---|
| Firebase Authentication | Có | Google Sign-In admin; tùy chọn anonymous/App Check context cho portal |
| Cloud Firestore Standard | Có | Dữ liệu và query theo domain |
| Cloud Functions 2nd gen | Có | Commands, public portal lookup, jobs |
| App Check | Có | Bảo vệ admin/portal web clients |
| Emulator Suite | Có | Auth, Firestore, Functions, Rules tests |
| Backup/PITR | Production | RPO/RTO |
| Firebase Hosting | Không | Vercel tiếp tục host |
| Cloud Storage | Không mặc định | Chỉ thêm khi có file domain được duyệt |
| Analytics | Không | Không cần cho app nội bộ V1 |
| Remote Config | Không | Backend routing dùng config có kiểm soát |
| Realtime Database | Không | Không có use case V1 |

## 6. Repository layout

Thêm dần sau khi được phép code:

```text
firebase.json
.firebaserc
firestore.rules
firestore.indexes.json

src/firebase/
  app.ts
  auth.ts
  firestore.ts
  functions.ts
  appCheck.ts
  persistence.ts

src/data/contracts/
  common.ts
  training.ts
  operations.ts
  scores.ts
  finance.ts
  rental.ts
  portal.ts

src/data/repositories/
  interfaces.ts
  repositoryFactory.ts

src/data/adapters/gas/
  ...

src/data/adapters/firebase/
  ...

functions/
  package.json
  tsconfig.json
  src/index.ts
  src/shared/
  src/domains/auth/
  src/domains/training/
  src/domains/operations/
  src/domains/scores/
  src/domains/finance/
  src/domains/rental/
  src/domains/portal/
  src/jobs/

tests/firebase/
  rules/
  contracts/
  integration/
  fixtures/

scripts/migration/
  shared/
  rental/
  scores/
  operations/
  finance/

reports/migration/
```

Không di chuyển file UI hiện tại trong Foundation. Các hook được bọc qua repository theo domain, không refactor toàn bộ `useAppData.ts`/`useDomains.ts` trong một lượt.

## 7. Runtime và dependency policy

- Firebase client SDK dùng modular imports.
- Firebase modules phải lazy-load theo domain hoặc sau authentication; không đưa toàn SDK vào initial admin bundle nếu không cần.
- Functions dùng TypeScript và runtime LTS được Firebase hỗ trợ tại thời điểm triển khai; version phải pin trong `engines`, lockfile và CI.
- Không dùng dependency mới nếu SDK/Firebase API chính thức đã đáp ứng.
- Admin SDK chỉ tồn tại trong Functions/migration environment, không import vào frontend.
- Không bundle service-account credential.

Trước khi khóa runtime version, Foundation implementation phải kiểm tra tài liệu Firebase hiện hành và ghi version vào release record. Spec này không dùng từ “latest” làm dependency range.

## 8. Emulator Suite

Port mặc định dự kiến, có thể đổi nếu xung đột local:

```text
Emulator UI   4000
Functions     5001
Firestore     8080
Auth          9099
```

Quy tắc:

- Dev mặc định kết nối emulator khi `VITE_FIREBASE_ENV=local`.
- Emulator config không được tồn tại trong production bundle như một route có thể bật từ query string.
- Fixture không chứa PII production.
- Mỗi test suite xóa/reset emulator state.
- Rules tests chạy với authenticated contexts riêng cho owner/admin/anonymous/disabled.
- Functions integration tests dùng emulator endpoints, không gọi production.

## 9. Environment configuration

Biến frontend tối thiểu:

```text
VITE_FIREBASE_ENV
VITE_FIREBASE_API_KEY
VITE_FIREBASE_AUTH_DOMAIN
VITE_FIREBASE_PROJECT_ID
VITE_FIREBASE_APP_ID
VITE_FIREBASE_FUNCTIONS_REGION
VITE_BACKEND_PROFILE
VITE_APP_CHECK_SITE_KEY
```

Firebase web config không được coi là secret. Bảo mật dựa vào Auth, Rules, App Check và server authorization.

Secrets server-side dùng secret manager/config của Functions, ví dụ:

```text
PORTAL_LOOKUP_PEPPER
MIGRATION_SIGNING_SECRET
ALERT_WEBHOOK_SECRET (nếu sau này có)
```

Không lưu secrets trong `.env.example`, GitHub log, Vercel public env hoặc Firestore.

### 9.1 Vercel mapping

| Vercel target | Firebase target |
|---|---|
| Local/preview cá nhân | Emulator hoặc dev |
| Preview branch có QA | staging khi được duyệt |
| Production admin | prod sau cutover |
| Production portal | prod sau portal cutover |

Không liên kết preview deployment với prod Firebase.

## 10. Backend routing và feature flags

### 10.1 Domain keys

```text
training
enrollment
operations
scores
finance
rental
reports
portal
```

### 10.2 Domain states

```text
LEGACY_ONLY
MIRROR_READ
SHADOW_COMPARE
FIREBASE_READ
FIREBASE_WRITE
LEGACY_READ_ONLY
RETIRED
```

Mỗi domain có:

```ts
interface DomainRouting {
  domain: string;
  state: DomainState;
  readSource: 'gas' | 'firebase';
  writeSource: 'gas' | 'firebase' | 'locked';
  minReadContract: string;
  minWriteContract: string;
  updatedAt: Timestamp;
  updatedBy: string;
  changeId: string;
}
```

### 10.3 Hai lớp bảo vệ

1. `VITE_BACKEND_PROFILE` xác định khả năng tối đa của build: `legacy`, `hybrid`, `firebase`.
2. `settings/backendRouting` xác định trạng thái từng domain trong giới hạn build.

Build `legacy` không khởi tạo Firebase data adapter. Build `hybrid` có thể đọc hai nguồn nhưng chỉ một write source. Build `firebase` không được gọi mutation GAS cho domain đã retired.

### 10.4 Failure policy

- Không tải được routing config: khóa mutation Firebase-sensitive và hiển thị lỗi; không tự chuyển write sang GAS.
- Timeout command: tra `requestId` trước khi retry.
- Firebase read lỗi trong `SHADOW_COMPARE`: UI tiếp tục dùng GAS và ghi telemetry.
- Firebase read lỗi sau `FIREBASE_WRITE`: hiển thị cache/read-only nếu có; không tạo giao dịch ở legacy.
- Chỉ owner thay đổi routing qua privileged Function có audit.

## 11. Initialization flow

### 11.1 Admin

```text
Load shell
  -> restore non-sensitive UI cache
  -> initialize Firebase Auth
  -> verify Google user + allowlist
  -> load routing/capabilities
  -> initialize repositories cần cho màn hiện tại
  -> render data cache-first
  -> verify server snapshot
  -> unlock allowed mutations
```

### 11.2 Parent Portal

```text
Load portal-only bundle
  -> initialize App Check
  -> render lookup form
  -> submit to portal Cloud Function
  -> render minimal response in memory
  -> clear result on refresh/close
```

Portal không tải admin Auth state, admin repositories hoặc backend routing cho domain nội bộ.

## 12. Function organization

Public exports phải có tên ổn định, prefix domain:

```text
authSetUserRole
trainingSaveStudent
enrollmentTransferStudent
operationsRecordLesson
scoresFinalizeAssessment
financeCollectTuition
rentalSaveSlot
rentalCollectPayment
portalLookupStudent
jobsRebuildMonthlySummaries
```

Quy tắc:

- Callable/HTTP Function xác thực actor ở đầu request.
- Business logic thuần đặt trong module domain và unit test được.
- Firestore transaction chỉ bọc phần cần atomic.
- Function không trả stack trace production.
- Mọi Function đặt explicit region Singapore.
- Public portal Function không chia sẻ handler admin.

## 13. Configuration ownership

| Cấu hình | Nguồn | Người đổi |
|---|---|---|
| Firebase project/region | Cloud project | Project owner |
| App allowlist/role | Auth + `users` | App owner qua Function |
| Domain routing | `settings/backendRouting` | App owner qua Function |
| Business settings | `settings/*` | Owner/admin theo quyền |
| Vercel env | Vercel project | Project owner |
| Secrets | Secret manager | Project owner/deploy identity |
| Rules/indexes/functions | Git + CI/deploy | Approved release workflow |

Không sửa Rules/Indexes trực tiếp trên console rồi bỏ qua Git.

## 14. Local worktree policy

- Main workspace giữ baseline/production support.
- Firebase worktree dùng branch `codex/firebase-foundation`.
- `.env.local` của main không tự copy sang worktree.
- Worktree Firebase không liên kết `.vercel` production trong Foundation.
- `node_modules`, emulator data, logs và migration reports chứa PII phải ignored.
- Chỉ fixture ẩn danh mới được commit.

## 15. Acceptance Gate

Foundation design đạt khi:

- Ba môi trường và hai web apps mỗi project có mapping rõ.
- Region/timezone được khóa.
- Products dùng/không dùng được quyết định.
- Repository layout không yêu cầu refactor UI lớn.
- Emulator có config/test policy.
- Không có secret cần commit.
- Feature routing chặn browser dual-write và unsafe fallback.
- Initialization admin/portal tách biệt.
- Function naming/region/authorization policy rõ.
- Có cách đưa Firebase SDK vào mà không tăng initial bundle không kiểm soát.
- Không bước nào trong spec tự tạo cloud project hoặc deploy production.
