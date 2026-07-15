# Firebase Contract and Repository Spec

**Decision ID:** `FB-B-CONTRACT-001`

**Phạm vi:** API envelope, capability handshake, repository interfaces, adapters, feature routing, cache, conflicts, retry và error taxonomy

## 1. Mục tiêu

- UI không biết dữ liệu đến từ GAS hay Firebase.
- Contract được version độc lập theo domain.
- Frontend mới gặp backend cũ phải khóa ghi, không đoán.
- Timeout/retry không tạo giao dịch trùng.
- Cache tăng tốc hiển thị nhưng không cấp quyền ghi.
- Shadow compare không ảnh hưởng kết quả người dùng.
- Migration hook diễn ra theo domain, không thay `useAppData` toàn bộ một lần.

## 2. Contract layers

```text
UI components
  -> domain hooks/view models
  -> repository interfaces
  -> repository factory/routing
  -> GAS adapter hoặc Firebase adapter
  -> GAS endpoint / Firestore query / Cloud Function
```

Types được chia:

- `domain model`: dữ liệu nghiệp vụ canonical;
- `transport DTO`: request/response versioned;
- `legacy raw`: field Sheets/GAS;
- `view model`: định dạng riêng UI.

Không truyền raw Sheet row vào UI sau repository boundary.

## 3. Common response envelope

Cloud Function/HTTP response:

```ts
interface ApiEnvelope<T> {
  ok: boolean;
  contractVersion: string;
  requestId: string;
  correlationId: string;
  serverTime: string; // ISO UTC
  data?: T;
  error?: ApiError;
}

interface ApiError {
  code: ErrorCode;
  message: string;       // safe for user/log policy
  retryable: boolean;
  fieldErrors?: Record<string, string>;
  currentVersion?: number | string;
  details?: Record<string, unknown>; // allowlisted, no stack/PII
}
```

Quy tắc:

- HTTP/callable transport success không đồng nghĩa business success.
- Chỉ `ok === true` và đúng minimum contract mới thành công.
- Error production không trả stack trace.
- `requestId` echo lại client ID hoặc server ID với read request.
- `correlationId` nối client, Function, audit và log.

## 4. Contract versions

Version format:

```text
system-capabilities-v1
training-v1
enrollment-v1
operations-v1
scores-v3-firestore
finance-v1
rental-v6-firestore
portal-v2-firestore
reports-v1
```

Tên version đích không có nghĩa code hiện tại đã triển khai. Exact version được khóa trong implementation spec/domain release.

Compatibility:

- major khác: không ghi;
- missing capability: không ghi;
- reader có thể hỗ trợ current và one previous version trong migration window;
- writer chỉ gửi current version;
- contract không dùng feature detection bằng việc “thử ghi xem có lỗi không”.

## 5. Capability handshake

Sau Auth, client gọi/read capability:

```ts
interface SystemCapabilities {
  contractVersion: 'system-capabilities-v1';
  environment: 'dev' | 'staging' | 'prod';
  region: 'asia-southeast1';
  serverTime: string;
  maintenance: {
    globalWriteLocked: boolean;
    message?: string;
    expectedEndAt?: string;
  };
  domains: Record<DomainKey, {
    state: DomainState;
    readContract: string;
    writeContract?: string;
    writesEnabled: boolean;
    calculationVersion?: string;
  }>;
}
```

Client xác minh environment/project khớp build. Mismatch phải hiển thị lỗi cấu hình và khóa ghi.

## 6. Repository interfaces

### 6.1 Common query types

```ts
interface PageRequest {
  limit: number;
  cursor?: string;
}

interface PageResult<T> {
  items: T[];
  nextCursor?: string;
  hasMore: boolean;
  source: 'cache' | 'server';
  fetchedAt: string;
  contractVersion: string;
}

interface MutationOptions {
  requestId: string;
  expectedVersion?: number | string;
}
```

Cursor là opaque token; UI không tự dựng document path/raw offset.

### 6.2 Training repository

```ts
interface TrainingRepository {
  listStudents(query: StudentQuery): Promise<PageResult<Student>>;
  getStudent(id: string): Promise<StudentDetail>;
  saveStudent(input: SaveStudentInput, options: MutationOptions): Promise<Student>;
  setStudentStatus(input: SetStudentStatusInput, options: MutationOptions): Promise<Student>;
  listClasses(query: ClassQuery): Promise<PageResult<ClassRecord>>;
  saveClass(input: SaveClassInput, options: MutationOptions): Promise<ClassRecord>;
  listTeachers(query: TeacherQuery): Promise<PageResult<Teacher>>;
  saveTeacher(input: SaveTeacherInput, options: MutationOptions): Promise<Teacher>;
}
```

### 6.3 Enrollment repository

```ts
interface EnrollmentRepository {
  listStudentHistory(studentId: string): Promise<Enrollment[]>;
  listClassRoster(classId: string, asOfDate: string): Promise<EnrollmentRoster>;
  transferStudent(input: TransferStudentInput, options: MutationOptions): Promise<TransferResult>;
  reactivateStudent(input: ReactivateStudentInput, options: MutationOptions): Promise<TransferResult>;
}
```

### 6.4 Operations repository

```ts
interface OperationsRepository {
  listSessions(query: SessionQuery): Promise<PageResult<LessonSession>>;
  getSession(id: string): Promise<LessonSessionDetail>;
  recordLesson(input: RecordLessonInput, options: MutationOptions): Promise<LessonSessionDetail>;
  cancelLesson(input: CancelLessonInput, options: MutationOptions): Promise<LessonSession>;
}
```

### 6.5 Scores repository

```ts
interface ScoresRepository {
  listAssessments(query: AssessmentQuery): Promise<PageResult<Assessment>>;
  getAssessment(id: string): Promise<AssessmentSnapshot>;
  saveAssessment(input: SaveAssessmentInput, options: MutationOptions): Promise<AssessmentSnapshot>;
  saveScores(input: SaveScoresInput, options: ScoreMutationOptions): Promise<AssessmentSnapshot>;
  finalizeAssessment(input: FinalizeAssessmentInput, options: ScoreMutationOptions): Promise<AssessmentSnapshot>;
  reopenAssessment(input: ReopenAssessmentInput, options: ScoreMutationOptions): Promise<AssessmentSnapshot>;
  deleteDraftAssessment(input: DeleteAssessmentInput, options: ScoreMutationOptions): Promise<void>;
}

interface ScoreMutationOptions extends MutationOptions {
  expectedRosterFingerprint: string;
  expectedResultVersion: string;
}
```

### 6.6 Finance repository

```ts
interface FinanceRepository {
  listTuitionAccounts(query: TuitionAccountQuery): Promise<PageResult<TuitionAccount>>;
  getTuitionAccount(studentId: string, asOfDate?: string): Promise<TuitionAccountDetail>;
  collectTuition(input: CollectTuitionInput, options: MutationOptions): Promise<PaymentReceipt>;
  voidPayment(input: VoidPaymentInput, options: MutationOptions): Promise<PaymentReceipt>;
  listPayments(query: PaymentQuery): Promise<PageResult<PaymentReceipt>>;
  saveExpense(input: SaveExpenseInput, options: MutationOptions): Promise<Expense>;
  voidExpense(input: VoidExpenseInput, options: MutationOptions): Promise<Expense>;
}
```

### 6.7 Rental repository

```ts
interface RentalRepository {
  listSlots(monthKey: string): Promise<RentalMonthSnapshot>;
  getSlotDetail(slotId: string, monthKey: string): Promise<RentalSlotDetail>;
  saveSlot(input: SaveRentalSlotInput, options: MutationOptions): Promise<RentalSlotDetail>;
  collectPeriod(input: CollectRentalPeriodInput, options: MutationOptions): Promise<RentalReceipt>;
}
```

### 6.8 Portal repository

Portal bundle không dùng admin repository:

```ts
interface ParentPortalRepository {
  lookup(input: PortalLookupInput): Promise<PortalStudentSnapshot>;
}
```

## 7. Query contracts

Mỗi query type phải giới hạn phạm vi. Ví dụ:

```ts
interface AssessmentQuery {
  classId?: string;
  monthKey: string;
  status?: 'draft' | 'entering' | 'finalized';
  page: PageRequest;
}

interface SessionQuery {
  fromDate: string;
  toDate: string;
  classId?: string;
  status?: string;
  page: PageRequest;
}
```

Không cung cấp repository method kiểu `getAllData()` cho Firebase adapter.

Bounded exceptions:

- active settings;
- tối đa bốn rental slots hiện tại;
- active class/teacher list nhỏ khi UI cần selector.

Ngay cả exception vẫn phải có maximum/contract assertion.

## 8. Command contract

Mọi mutation request có:

```ts
interface CommandRequest<T> {
  contractVersion: string;
  requestId: string;
  expectedVersion?: number | string;
  payload: T;
}
```

Server sequence:

```text
authorize
validate contract/input
claim/check idempotency key
read current entity and version
check domain invariants
execute transaction/batch
write audit
finalize idempotency result
return canonical entity/result
```

Client không tự ghép canonical result từ input. Sau success dùng response server hoặc targeted refetch.

## 9. Request ID và idempotency

Request ID là cryptographically random UUID do client tạo cho một user intent.

Quy tắc:

- Không chứa action, email, student ID hoặc timestamp dễ đoán như dữ liệu chính.
- Một lần bấm/submit tạo một request ID.
- Retry cùng intent giữ request ID và payload.
- User sửa payload tạo request ID mới.
- Server hash canonical payload + actor + action.
- Cùng request ID/payload trả kết quả trước.
- Cùng request ID/payload khác trả `IDEMPOTENCY_CONFLICT`.

Không dùng document ID/receipt number làm request ID.

## 10. Error taxonomy

```ts
type ErrorCode =
  | 'AUTH_REQUIRED'
  | 'AUTH_REAUTH_REQUIRED'
  | 'FORBIDDEN'
  | 'USER_DISABLED'
  | 'APP_CHECK_FAILED'
  | 'CONTRACT_MISMATCH'
  | 'ENVIRONMENT_MISMATCH'
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'DEPENDENCY_EXISTS'
  | 'VERSION_CONFLICT'
  | 'ROSTER_CHANGED'
  | 'ENROLLMENT_OVERLAP'
  | 'DUPLICATE_SESSION'
  | 'ALREADY_PAID'
  | 'PAYMENT_EXCEEDS_BALANCE'
  | 'PAYMENT_AMOUNT_MISMATCH'
  | 'PERIOD_NOT_COLLECTIBLE'
  | 'IDEMPOTENCY_CONFLICT'
  | 'REQUEST_IN_PROGRESS'
  | 'RATE_LIMITED'
  | 'MAINTENANCE'
  | 'BACKEND_UNAVAILABLE'
  | 'INTERNAL_ERROR';
```

Retry policy:

| Code | Auto retry |
|---|---|
| `BACKEND_UNAVAILABLE` read | Có, bounded backoff |
| `REQUEST_IN_PROGRESS` | Poll status bằng same requestId |
| Transport timeout mutation | Không gửi ID mới; query request status |
| Validation/forbidden/conflict | Không |
| `RATE_LIMITED` | Chờ `retryAfter`, không loop |
| `INTERNAL_ERROR` | Không mutation auto retry nếu chưa biết commit state |

## 11. Conflict handling

### 11.1 Generic entity

Client gửi `expectedVersion`. Nếu khác current:

- server không ghi;
- trả `VERSION_CONFLICT` và current version;
- UI giữ draft người dùng, tải bản mới và cho review/nhập lại;
- không merge tự động field critical.

### 11.2 Scores

Cần cả:

- expected assessment version;
- expected roster fingerprint;
- expected result version.

Bất kỳ mismatch nào không ghi score row nào.

### 11.3 Payment

Payment không dựa riêng version từ UI. Transaction đọc current cycle/period và idempotency/payment relation. Hai phiên cùng thu: chỉ một thành công.

## 12. GAS adapter

GAS adapter chịu trách nhiệm:

- thêm admin token trong legacy phase;
- map canonical input sang action payload;
- kiểm tra `ok === true`;
- normalize ngày, trạng thái, phone, money;
- map error text legacy sang error code giới hạn;
- không để UI đọc raw aliases;
- giữ current cache behavior trong domain chưa chuyển.

GAS adapter không được thêm logic nghiệp vụ mới để “làm giống Firebase”; business result phải đến từ backend hiện hành.

## 13. Firebase adapter

Firebase adapter:

- đọc Firestore query bounded;
- decode runtime document shape và schema version;
- gọi Functions cho mutation;
- chuyển Firebase/Functions error thành taxonomy;
- gắn source/cache metadata;
- không chứa business invariant chỉ server mới quyết định.

Runtime validation phải tồn tại dù TypeScript compile pass. Không tự thêm validation library nếu chưa được duyệt; có thể dùng validator thuần có test.

## 14. Repository factory và routing

```ts
createRepositories({
  backendProfile,
  capabilities,
  authContext,
  environment,
})
```

Factory trả repository theo domain state:

| State | Primary UI read | Shadow read | Write |
|---|---|---|---|
| `LEGACY_ONLY` | GAS | Không | GAS |
| `MIRROR_READ` | GAS | Firebase optional telemetry | GAS |
| `SHADOW_COMPARE` | GAS | Firebase bắt buộc compare | GAS |
| `FIREBASE_READ` | Firebase | GAS compare có thời hạn | locked hoặc GAS theo cutover plan |
| `FIREBASE_WRITE` | Firebase | Không | Firebase |
| `LEGACY_READ_ONLY` | Firebase | GAS audit only | Firebase |
| `RETIRED` | Firebase | Không | Firebase |

Không có state browser write cả hai nguồn.

## 15. Shadow compare

Shadow compare chạy ngoài render result:

- canonicalize hai response;
- bỏ field volatile như fetchedAt/serverTime;
- so count, IDs, amounts, statuses và fingerprints;
- log diff đã redact theo comparison ID;
- không ghi Firebase/Sheets;
- không hiển thị Firebase result cho user khi GAS là primary;
- sampling/config phải tránh tăng read cost không kiểm soát.

Critical compare metrics:

```text
missing IDs
extra IDs
field mismatch
money mismatch
status mismatch
relation mismatch
calculation mismatch
```

## 16. Cache contract

### 16.1 Cache classes

```text
UI preference cache       persistent, non-sensitive
Admin query cache         persistent after auth, keyed project+uid+domain+query
Critical entity draft     local temporary with explicit discard flow
Portal result             memory only
Capability/routing cache  signed/versioned, short TTL; cannot authorize writes alone
```

### 16.2 Cache metadata

```ts
interface CacheMeta {
  environment: string;
  projectId: string;
  uid: string;
  domain: string;
  queryHash: string;
  contractVersion: string;
  schemaVersion: number;
  fetchedAt: string;
  source: 'gas' | 'firebase';
}
```

Không dùng cache của UID/project khác. Logout xóa cache scoped. Cache restore không mở mutation trước live verification.

### 16.3 Stale-while-revalidate

```text
render valid cache
  -> mark source/time subtly
  -> fetch server
  -> validate
  -> replace cache/UI
  -> unlock mutation nếu capability và version đạt
```

Cached finance/score/rental data không được dùng để xác định số tiền/roster cuối cùng trong command; server transaction quyết định.

## 17. Optimistic update policy

Được phép optimistic UI có rollback rõ:

- UI preferences;
- non-critical label/note khi command versioned;
- low-risk status presentation.

Không optimistic “success” cho:

- thu/hủy tiền;
- chuyển lớp;
- ghi/chốt/mở điểm;
- xóa entity có reference;
- thay role/routing;
- migration/repair.

Các action này hiển thị pending, chỉ cập nhật canonical state sau server success.

## 18. Timeout recovery

Mutation flow:

```text
submit requestId
  -> timeout/connection loss
  -> UI state = unknown, not failed
  -> call getRequestStatus(requestId)
  -> completed: apply stored result
  -> processing: poll bounded
  -> not found: cho phép retry cùng requestId
  -> conflict: support flow, không tạo payment mới
```

Không hiện nút “Thử lại” tạo request ID mới cho payment khi status unknown.

## 19. Progressive hook migration

Thứ tự kỹ thuật:

1. Định nghĩa canonical contracts/interfaces.
2. Bọc hành vi hiện tại trong GAS adapters, giữ UI không đổi.
3. Thêm repository factory với profile `legacy` mặc định.
4. Viết Firebase adapter domain pilot.
5. Shadow compare.
6. Cutover domain.
7. Chỉ xóa legacy adapter khi domain `RETIRED` và hết rollback window.

Không đổi toàn bộ hooks trong một PR. Rental và Scores có hook riêng nên ưu tiên; `useAppData/useDomains` được tách dần theo domain sau.

## 20. Parent Portal contract

Request:

```ts
interface PortalLookupInput {
  studentCode: string;
  parentPhone: string;
}
```

Response canonical:

```ts
interface PortalStudentSnapshot {
  contractVersion: 'portal-v2-firestore';
  student: {
    code: string;
    name: string;
    className?: string;
    status: 'active' | 'inactive';
  };
  tuition: PublicTuitionSnapshot;
  recentPayments: PublicPayment[];
  attendanceSummary: PublicAttendanceSummary;
  recentAttendance: PublicAttendance[];
  generatedAt: string;
}
```

Function response header `no-store`; repository không persist.

## 21. Contract acceptance

- UI chỉ phụ thuộc canonical model/repository.
- Mọi read bounded, versioned và có source metadata.
- Mọi mutation có requestId và stable envelope.
- Error taxonomy map được GAS/Firebase mà không mất critical distinction.
- Không auto retry/fallback tạo duplicate write.
- Version/roster/payment conflict có flow cụ thể.
- Cache không cấp quyền hoặc quyết định money/roster.
- Shadow compare không thay primary UI result.
- Parent Portal contract không lộ PII ngoài payload tối thiểu.
- Hook migration theo domain, không big-bang refactor.
