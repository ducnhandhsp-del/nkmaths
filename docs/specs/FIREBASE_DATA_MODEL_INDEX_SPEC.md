# Firebase Data Model and Index Spec

**Decision ID:** `FB-B-DATA-001`

**Phạm vi:** Collection, document, ID, field type, aggregate, relation, denormalization, derived data và indexes

## 1. Modeling principles

1. Firestore là document database, không mô phỏng từng sheet thành collection một cách máy móc.
2. Aggregate boundary theo command atomic và query UI.
3. Dữ liệu gốc tách dữ liệu dẫn xuất.
4. Existing business IDs được giữ khi hợp lệ để truy vết migration.
5. Không dùng phone, tên hoặc email làm document ID.
6. Tiền là integer VND.
7. Business date và server timestamp là hai khái niệm riêng.
8. History không bị ghi đè bởi trạng thái hiện tại.
9. Document list không chứa field highly restricted.
10. Không có document “appData” hoặc mảng lịch sử tăng vô hạn.

## 2. Common document contract

Mọi business document mutable có:

```ts
interface DocumentMeta {
  schemaVersion: number;
  version: number;
  createdAt: Timestamp;
  createdBy: string;
  updatedAt: Timestamp;
  updatedBy: string;
  migrationBatchId?: string;
  legacyRef?: string;
}
```

Quy tắc:

- `createdAt/updatedAt` do server đặt.
- `version` tăng đúng 1 cho mutation thành công.
- Client gửi `expectedVersion`, không gửi version mới.
- `migrationBatchId/legacyRef` chỉ tồn tại khi cần đối soát; không dùng làm business relation.
- `schemaVersion` phục vụ document migration, khác contract version API.

## 3. ID policy

### 3.1 Existing data

Nếu legacy ID khớp:

```text
^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$
```

thì dùng làm document ID sau khi giữ nguyên case được quyết định theo entity. Không trim/normalize khiến hai ID khác nhau thành một mà không có collision report.

Nếu legacy ID không hợp lệ:

- tạo deterministic safe ID từ entity prefix + hash;
- lưu raw legacy ID ở `legacyRef` trong dữ liệu migration restricted;
- xuất mapping bắt buộc;
- không sửa ID ở Sheets trong cùng migration.

### 3.2 New data

New ID do server tạo, có prefix theo entity và random/time-sortable suffix; không dùng counter toàn cục nếu không cần display sequence.

Display code có thể tách khỏi document ID:

```text
studentId/documentId = stable internal ID
studentCode          = mã HS phụ huynh dùng tra cứu
receiptNumber        = số chứng từ hiển thị
```

V1 cho phép existing `MaHS` vừa là document ID vừa là `studentCode` nếu unique/hợp lệ. New student code phải do server cấp và uniqueness được transaction bảo vệ.

### 3.3 Composite uniqueness

Firestore không có unique constraint. Dùng reservation documents:

```text
uniqueKeys/studentCode_<normalizedCode>
uniqueKeys/receiptNumber_<normalizedNumber>
uniqueKeys/lessonBusinessKey_<hash>
```

Tạo/xóa reservation trong cùng transaction với entity. Reservation server-only.

## 4. Date, time và money

### 4.1 Date fields

```ts
type BusinessDate = string; // YYYY-MM-DD, Asia/Ho_Chi_Minh
type MonthKey = string;     // YYYY-MM
type LocalTime = string;    // HH:mm, 24h
```

Field date-only không lưu JS Date/UTC midnight để tránh lệch ngày.

Event có thời điểm thật lưu cả:

```text
businessDate
occurredAt/startAt/paidAt: Timestamp
```

### 4.2 Money

- Integer VND, `Number.isSafeInteger`.
- Không lưu chuỗi `600.000đ`.
- Không float.
- Số âm chỉ dùng cho transaction type adjustment/refund được cho phép.
- Summary tiền luôn có source version/computedAt.

## 5. Top-level collection map

```text
users
students
teachers
classes
enrollments
lessonSessions
assessments
tuitionAccounts
payments
expenses
financeAdjustments
rentalSlots
rentalPeriods
rentalPayments
rentalPrivateProfiles
monthlySummaries
settings
auditLogs
idempotencyKeys
migrationBatches
portalLookups
portalSnapshots
uniqueKeys
rateLimits
```

Subcollections:

```text
lessonSessions/{sessionId}/attendance/{studentId}
assessments/{assessmentId}/scores/{studentId}
tuitionAccounts/{studentId}/cycles/{cycleId}
rentalSlots/{slotId}/scheduleRules/{ruleId}
migrationBatches/{batchId}/issues/{issueId}
```

## 6. Identity và settings

### 6.1 `users/{uid}`

Theo Identity/Security Spec. Không lưu token, provider secret hoặc billing permission.

### 6.2 `settings/center`

```ts
{
  schemaVersion: 1;
  centerName: string;
  publicPhone?: string;
  businessTimezone: 'Asia/Ho_Chi_Minh';
  currency: 'VND';
  defaultTuition?: number;
  updatedAt: Timestamp;
  updatedBy: string;
}
```

### 6.3 `settings/backendRouting`

Chứa routing theo Foundation Spec. Client read-only; owner Function write.

### 6.4 `settings/calculationVersions`

```ts
{
  tuition: string;
  scores: string;
  rental: string;
  reports: string;
  updatedAt: Timestamp;
}
```

Không thay calculation version ngầm trong deploy; release phải ghi migration/recompute impact.

## 7. Training domain

### 7.1 `students/{studentId}`

```ts
interface StudentDocument extends DocumentMeta {
  studentCode: string;
  name: string;
  normalizedName: string;
  dob?: BusinessDate;
  branch?: string;
  grade?: string;
  school?: string;
  parentName?: string;
  parentPhone?: string;
  studentPhone?: string;
  address?: string;
  mathLevel?: string;
  goal?: string;
  supportNeeds?: string;
  status: 'active' | 'inactive';
  startDate: BusinessDate;
  endDate?: BusinessDate;
  exitReason?: string;
  facebookUrl?: string;
  note?: string;
  currentClassId?: string;
  baseTuition?: number;
}
```

Invariants:

- active không có `endDate` trong quá khứ nếu không có review reason.
- inactive có `endDate` đáng tin cậy.
- `currentClassId` là denormalized pointer, không dùng để dựng roster lịch sử.
- `normalizedName` chỉ phục vụ sort/prefix search nội bộ.
- Phone là string; raw phone không đưa vào audit diff.

### 7.2 `teachers/{teacherId}`

```ts
interface TeacherDocument extends DocumentMeta {
  teacherCode: string;
  name: string;
  normalizedName: string;
  phone?: string;
  email?: string;
  status: 'active' | 'inactive';
  specialty?: string;
  perSessionRate?: number;
  baseSalary?: number;
  allowance?: number;
  note?: string;
}
```

Teacher relation dùng `teacherId`; name snapshot chỉ lưu ở receipt/report khi cần lịch sử hiển thị.

### 7.3 `classes/{classId}`

```ts
interface ClassDocument extends DocumentMeta {
  classCode: string;
  name: string;
  normalizedName: string;
  schoolYear?: string;
  grade?: string;
  branch?: string;
  teacherId?: string;
  status: 'active' | 'inactive';
  defaultTuition?: number;
  sessionsPerWeek: 1 | 2 | 3;
  tuitionCycleTarget: 4 | 8 | 12;
  schedule: Array<{
    ruleId: string;
    weekday: 1 | 2 | 3 | 4 | 5 | 6 | 7;
    startTime: LocalTime;
    endTime: LocalTime;
  }>;
  startDate?: BusinessDate;
  endDate?: BusinessDate;
  note?: string;
}
```

Class schedule tối đa ba rule nên embed array để đọc một document. Khi thay schedule/target, historical tuition không tự viết lại.

## 8. Enrollment domain

### 8.1 `enrollments/{enrollmentId}`

```ts
interface EnrollmentDocument extends DocumentMeta {
  studentId: string;
  classId: string;
  startDate: BusinessDate;
  endDate?: BusinessDate;
  status: 'active' | 'closed';
  tuitionTargetSnapshot?: 4 | 8 | 12;
  tuitionAmountSnapshot?: number;
  source: 'initial' | 'transfer' | 'reactivation' | 'migration';
  previousEnrollmentId?: string;
  note?: string;
}
```

Invariants server-side:

- không overlap cho cùng student;
- `endDate >= startDate`;
- active không có endDate hoặc endDate chưa đóng theo policy;
- transfer đóng cũ ngày trước ngày mở mới;
- inactive student không có enrollment active;
- referenced student/class tồn tại;
- enrollment có attendance/scores/finance reference không hard delete.

## 9. Operations domain

### 9.1 `lessonSessions/{sessionId}`

```ts
interface LessonSessionDocument extends DocumentMeta {
  classId?: string;
  teacherId?: string;
  businessDate: BusinessDate;
  startTime: LocalTime;
  endTime: LocalTime;
  startAt: Timestamp;
  endAt: Timestamp;
  lessonType: 'regular' | 'extra';
  status: 'scheduled' | 'recorded' | 'cancelled';
  content?: string;
  homework?: string;
  teacherNote?: string;
  businessKey: string;
  attendanceCount: {
    present: number;
    absent: number;
    excused: number;
    total: number;
  };
}
```

`attendanceCount` là derived snapshot cập nhật cùng record command; có thể rebuild từ subcollection.

`classId` chỉ được phép thiếu với buổi `extra` legacy không gắn lớp. Migration phải đánh dấu `legacyClassUnassigned=true`; không tạo lớp giả để lấp reference. Học sinh chỉ còn trong lịch sử điểm danh nhưng không còn canonical student row được giữ bằng student tombstone `inactive`, `visibility='historical-only'` để tránh orphan và phải bị ẩn khỏi danh sách vận hành hiện tại.

### 9.2 Attendance subcollection

`lessonSessions/{sessionId}/attendance/{studentId}`:

```ts
interface AttendanceDocument extends DocumentMeta {
  studentId: string;
  enrollmentId?: string;
  status: 'present' | 'absent' | 'excused';
  attendanceType: 'regular' | 'extra';
  note?: string;
}
```

Document ID bằng studentId tạo uniqueness trong buổi. Collection-group query chỉ dùng cho các báo cáo đã có index/phạm vi rõ.

### 9.3 `leaveRequests/{leaveRequestId}`

```ts
interface LeaveRequestDocument extends DocumentMeta {
  studentId: string;
  classId?: string;
  lessonSessionId?: string;
  businessDate: BusinessDate;
  reason?: string;
  status: 'pending' | 'approved' | 'rejected';
  approvedBy?: string;
  approvedAt?: Timestamp;
}
```

`studentId + businessDate` là business reference nhưng không ép unique vì một học sinh có thể có nhiều ca trong ngày. `lessonSessionId` chỉ được gắn khi source xác định duy nhất một buổi; migration không đoán khi ambiguous.

## 10. Scores domain

### 10.1 `assessments/{assessmentId}`

```ts
interface AssessmentDocument extends DocumentMeta {
  title: string;
  classId: string;
  lessonSessionId?: string;
  assessmentDate: BusinessDate;
  type: string;
  topic?: string;
  scale: number;
  weight: number;
  teacherId?: string;
  status: 'draft' | 'entering' | 'finalized';
  note?: string;
  rosterStudentIds: string[];
  rosterFingerprint: string;
  resultVersion: string;
  scoreCount: {
    scored: number;
    absent: number;
    exempt: number;
    missing: number;
  };
  finalizedAt?: Timestamp;
  finalizedBy?: string;
  reopenedAt?: Timestamp;
  reopenedBy?: string;
  reopenReason?: string;
}
```

Với quy mô hiện tại roster array an toàn và giúp atomic roster verification. Nếu một lớp có nguy cơ vượt document limit, cần ADR đổi snapshot model trước khi triển khai; V1 không tự phân mảnh.

### 10.2 Scores subcollection

`assessments/{assessmentId}/scores/{studentId}`:

```ts
interface ScoreDocument extends DocumentMeta {
  studentId: string;
  status: 'scored' | 'absent' | 'exempt';
  score?: number;
  comment?: string;
}
```

Không lưu `score=0` cho absent. Score finalized vẫn giữ trong subcollection; assessment status quyết định mutability.

### 10.3 Gate E migration invariants

- `getScores` phải đúng contract `scores-v2` và cung cấp roster/version cho mọi assessment; thiếu một trong hai thì fail-closed.
- Assessment phải liên kết được class; lesson/teacher nếu source có mã thì cũng phải liên kết được.
- Roster được snapshot theo mã học sinh canonical, sắp xếp ổn định và băm thành `rosterFingerprint`.
- Score chỉ được nhập cho học sinh thuộc roster. `scored` bắt buộc nằm trong `0..scale`; `absent`/`exempt` không mang giá trị điểm.
- Assessment `finalized` phải có `scoreCount.missing = 0`.
- Duplicate hoàn toàn theo `assessment + student` được collapse có cảnh báo và vẫn phải đối soát về số dòng nguồn; duplicate xung đột chặn apply.
- Gate E chỉ bật Firebase read cho domain `scores`; write vẫn khóa và production tiếp tục dùng GAS.

## 11. Tuition and finance domain

### 11.1 `tuitionAccounts/{studentId}`

Đây là derived read model, document ID bằng studentId:

```ts
interface TuitionAccountDocument extends DocumentMeta {
  studentId: string;
  status: 'not_started' | 'paid' | 'not_due' | 'due' | 'overdue' | 'needs_review' | 'inactive' | 'no_schedule';
  currentCycleId?: string;
  currentCycleOrdinal?: number;
  currentProgress: number;
  cycleTarget?: 4 | 8 | 12;
  paidCycleCount: number;
  collectibleCycleCount: number;
  outstandingAmount: number;
  oldestUnpaidCycleId?: string;
  lastPaymentAt?: Timestamp;
  calculationVersion: string;
  sourceFingerprint: string;
  computedAt: Timestamp;
  reviewReasons?: string[];
}
```

### 11.2 Tuition cycles

`tuitionAccounts/{studentId}/cycles/{cycleId}`:

```ts
interface TuitionCycleDocument extends DocumentMeta {
  studentId: string;
  ordinal: number;
  target: 0 | 4 | 8 | 12;
  collectionThreshold: number;
  attendanceSessionIds: string[];
  progress: number;
  amountDue: number;
  adjustedAmountDue?: number;
  paymentId?: string;
  actualPaidAmount?: number;
  netAppliedAmount?: number;
  refundedAmount?: number;
  feeAdjustmentTotal?: number;
  status: 'not_started' | 'not_due' | 'due' | 'overdue' | 'paid' | 'transferred' | 'needs_review' | 'inactive' | 'no_schedule';
  snapshotVersion?: 'tuition-cycle-snapshot-v1';
  classSnapshot?: Record<string, unknown>;
  tuitionSnapshot?: Record<string, unknown>;
  scheduleSnapshot?: Record<string, unknown>;
  calculationVersion: string;
  sourceFingerprint: string;
}
```

Cycle là read model có thể rebuild từ attendance/enrollment/payment theo calculation version. Payment relation không tự suy diễn lại khác production khi migration.

### 11.3 `payments/{paymentId}`

```ts
interface PaymentDocument extends DocumentMeta {
  receiptNumber: string;
  studentId: string;
  classId?: string;
  tuitionCycleId: string;
  paidDate: BusinessDate;
  paidAt: Timestamp;
  tuitionMonth?: number;
  tuitionYear?: number;
  amount: number;
  method: 'cash' | 'bank';
  payerName?: string;
  collectorName?: string;
  status: 'draft' | 'confirmed' | 'voided';
  templateVersion?: string;
  documentSnapshot?: Record<string, unknown>;
  note?: string;
  voidedAt?: Timestamp;
  voidedBy?: string;
  voidReason?: string;
  adjustmentOf?: string;
}
```

Không hard delete confirmed payment. Từ 03/10/2026, confirmed receipt và ordinary expense có exception sửa trực tiếp cùng ID theo [direct-edit contract](FINANCE_CONFIRMED_DIRECT_EDIT_CONTRACT_2026_10_03.md), với private revisions/version/audit/read-back. `documentSnapshot` giữ nguyên billing context và field ẩn; chỉ field chứng từ được sửa cập nhật theo phiên bản. Renderer không được thay context bằng lớp, học phí hoặc thông tin học sinh hiện tại. Refund/transfer/void vẫn dùng workflow riêng.

### 11.4 `expenses/{expenseId}`

```ts
interface ExpenseDocument extends DocumentMeta {
  voucherNumber: string;
  expenseDate: BusinessDate;
  expenseAt: Timestamp;
  spenderName?: string;
  category: string;
  amount: number;
  content?: string;
  classId?: string;
  teacherId?: string;
  method?: 'cash' | 'bank';
  status: 'draft' | 'confirmed' | 'voided';
  templateVersion?: string;
  documentSnapshot?: Record<string, unknown>;
  note?: string;
  voidedAt?: Timestamp;
  voidedBy?: string;
  voidReason?: string;
}
```

Phiếu chi mới cũng chốt `documentSnapshot` và `templateVersion`; dữ liệu legacy thiếu snapshot chỉ được hiển thị best-effort từ chính trường đã lưu trên chứng từ.

### 11.5 `financeAdjustments/{adjustmentId}`

Append-only ledger cho các thao tác owner. Chứng từ gốc không bị sửa; cycle hiệu lực được suy ra từ chuỗi adjustment đã xác nhận.

```ts
interface FinanceAdjustmentDocument extends DocumentMeta {
  adjustmentNumber: string;
  type: 'cycle_transfer' | 'fee_adjustment' | 'refund' | 'reversal';
  originalType?: 'cycle_transfer' | 'fee_adjustment' | 'refund';
  reversesAdjustmentId?: string;
  paymentId: string;
  studentId: string;
  sourceCycleId: string;
  targetCycleId?: string;
  amount: number;
  signedAmount: number;
  effectiveDate: BusinessDate;
  reason: string;
  status: 'confirmed';
  paymentSnapshot: Record<string, unknown>;
  beforeSnapshot: Record<string, unknown>;
  afterSnapshot: Record<string, unknown>;
}
```

Cycle chuyển lớp dùng revision ID `cycle-NNN-rNNN`; ordinal nghiệp vụ vẫn là `NNN`. Refund là dòng tiền ra và phải được cộng vào expense/refund total của báo cáo tháng.

Reversal cũng append-only và chỉ được đảo adjustment đang hiệu lực mới nhất (LIFO). Không xóa hoặc đổi trạng thái adjustment gốc; refund reversal được biểu diễn là dòng chi âm trong read model để bảo toàn dòng tiền ròng.

### 11.6 `financeReconciliations/{reconciliationId}`

Kết quả đối soát bất biến do owner chạy, chứa số lượng payment/cycle/account đã kiểm tra, danh sách issue có mã lỗi và mức độ, cùng actor/timestamp. Client chỉ đọc; Cloud Function có capability `finance.reconcile` mới được tạo.

### 11.7 `tuitionMonthlySnapshots/{monthKey}`

Snapshot công nợ theo `YYYY-MM`, lưu `metrics`, các cycle row, snapshot lớp/phí/lịch đã chốt và `quality: exact | best_effort`. Báo cáo lịch sử ưu tiên collection này, không dựng lại bằng lớp hay học phí hiện tại. Legacy thiếu căn cứ phải có `warning`, không tự suy diễn.

### 11.8 Gate F migration invariants

- Số dòng và tổng tiền VND của phiếu thu/phiếu chi phải khớp tuyệt đối giữa source và target; tiền phải là số nguyên dương.
- `NgayThu` quyết định doanh thu, `ThangHP/NamHP` chỉ là nhãn đối soát; migration không tạo nợ theo tháng lịch.
- Read model công nợ được rebuild theo engine chu kỳ `4/8/12` buổi, chỉ đếm attendance `present` duy nhất theo `lesson + student` trong vòng đời học sinh.
- Một phiếu thu dương đóng đúng một cycle theo thứ tự ổn định; số tiền khác mức chuẩn vẫn đóng cycle và giữ số thực thu.
- Nhiều phiếu cùng ngày không có timestamp phân thứ tự được đánh dấu `same_day_receipt_order` để đối soát.
- Payment/expense trùng ID, orphan reference, ngày/tiền/trạng thái sai hoặc tổng tiền mismatch đều chặn apply.
- Gate F chỉ bật Firebase read cho domain `finance`; mọi write trực tiếp từ browser và production Firebase đều khóa.

## 12. Room Rental domain

### 12.1 `rentalSlots/{slotId}`

```ts
interface RentalSlotDocument extends DocumentMeta {
  name: string;
  normalizedName: string;
  renterName: string;
  phone: string;
  roomName: string;
  startDate: BusinessDate;
  endDate: BusinessDate;
  unitPrice: number;
  airConditioning: boolean;
  status: 'active' | 'inactive' | 'ended';
  note?: string;
  privateProfileId?: string;
  scheduleRuleCount: number;
}
```

### 12.2 Schedule rules

`rentalSlots/{slotId}/scheduleRules/{ruleId}`:

```ts
interface RentalScheduleRuleDocument extends DocumentMeta {
  slotId: string;
  weekday: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  startTime: LocalTime;
  endTime: LocalTime;
  activeFrom: BusinessDate;
  activeTo?: BusinessDate;
  status: 'active' | 'inactive';
  order: number;
}
```

V1 mỗi active slot có 2 hoặc 3 active rules. Function sửa suất batch slot + rules, kiểm tra xung đột phòng trước commit.

### 12.3 `rentalPeriods/{periodId}`

```ts
interface RentalPeriodDocument extends DocumentMeta {
  slotId: string;
  slotNameSnapshot: string;
  monthKey: MonthKey;
  startDate: BusinessDate;
  endDate: BusinessDate;
  dueDate: BusinessDate;
  plannedSessions: number;
  billableSessions: number;
  unitPrice: number;
  amountDue: number;
  amountPaid: number;
  balance: number;
  status: 'running' | 'due' | 'overdue' | 'paid';
  paymentId?: string;
  calculationVersion: string;
  sourceFingerprint: string;
  computedAt: Timestamp;
}
```

Period ID deterministic theo slot + month key, ví dụ safe hash/prefix; exact format khóa trong Rental Pilot Spec.

### 12.4 `rentalPayments/{paymentId}`

```ts
interface RentalPaymentDocument extends DocumentMeta {
  receiptNumber: string;
  slotId: string;
  periodId: string;
  paidDate: BusinessDate;
  paidAt: Timestamp;
  amount: number;
  method: 'cash' | 'bank';
  transactionType: 'collection' | 'refund';
  status: 'confirmed' | 'voided';
  note?: string;
  adjustmentOf?: string;
}
```

UI V1 thu đủ balance và không partial payment. Function vẫn validate exact balance tại transaction time.

### 12.5 `rentalPrivateProfiles/{profileId}`

Theo Security Spec; server-only, không index các field CCCD.

## 13. Reporting và system collections

### 13.1 `monthlySummaries/{summaryId}`

```ts
interface MonthlySummaryDocument extends DocumentMeta {
  domain: 'training' | 'operations' | 'scores' | 'finance' | 'rental';
  monthKey: MonthKey;
  metrics: Record<string, number>;
  sourceCount: Record<string, number>;
  calculationVersion: string;
  sourceFingerprint: string;
  computedAt: Timestamp;
  status: 'fresh' | 'stale' | 'rebuilding' | 'error';
}
```

Summary ID deterministic `domain_monthKey`. Summary là cache, không là ledger.

### 13.2 `auditLogs/{logId}`

```ts
interface AuditLogDocument {
  schemaVersion: 1;
  actorUid: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  requestId: string;
  occurredAt: Timestamp;
  resultCode: string;
  before?: Record<string, unknown>; // redacted diff only
  after?: Record<string, unknown>;
  reason?: string;
  source: 'admin-web' | 'portal' | 'migration' | 'scheduled-job';
  correlationId?: string;
}
```

Append-only, server-only write.

### 13.3 `idempotencyKeys/{requestId}`

```ts
{
  actorUid: string;
  action: string;
  payloadHash: string;
  status: 'processing' | 'completed' | 'failed';
  resultCode?: string;
  resultRef?: string;
  createdAt: Timestamp;
  completedAt?: Timestamp;
  expiresAt: Timestamp;
}
```

### 13.4 `migrationBatches/{batchId}`

Theo Migration Tooling Spec. Issues là subcollection để không làm batch document phình lớn.

### 13.5 `portalSnapshots/{studentId}`

Read model server-only cho Parent Portal, được thêm theo decision `C-001` tại `FIREBASE_GATE_C_INDEX.md`.

Document chỉ chứa DTO public đã giới hạn: student identity tối thiểu, tuition snapshot đã tính, tối đa 8 phiếu thu, attendance summary và tối đa 10 buổi gần nhất. Không chứa phone, address, school, internal note hoặc raw ledger metadata.

Mỗi document có:

```ts
{
  schemaVersion: 1;
  contractVersion: 'portal-v2-firestore';
  studentId: string;
  sourceMode: 'legacy-mirror' | 'firebase-native';
  sourceBatchId: string;
  sourceFingerprint: string;
  calculationVersion: string;
  generatedAt: Timestamp;
  sourceUpdatedAt: Timestamp;
  status: 'fresh' | 'stale' | 'error';
  // bounded public DTO fields theo Parent Portal Firebase Spec
}
```

`portalSnapshots` là derived cache, không là ledger/source of truth. Browser portal và admin đều không đọc trực tiếp; chỉ Portal Function trả whitelist DTO sau khi lookup credential hợp lệ.

## 14. Referential integrity policy

Firestore không có foreign key. Commands phải kiểm tra:

- relation target tồn tại;
- target không archived/disabled nếu action yêu cầu active;
- delete/archive không tạo orphan;
- denormalized pointer cập nhật cùng transaction/batch;
- history reference không bị xóa.

Delete policy:

| Entity | Khi chưa có reference | Khi đã có reference |
|---|---|---|
| Student | Có thể hard delete chỉ khi draft/mới và audit | Archive/inactive, không hard delete |
| Class | Chỉ khi không enrollment/session | Inactive/archive |
| Teacher | Chỉ khi không class/session/payment ref | Inactive/archive |
| Lesson | Chỉ draft/no attendance/no score | Cancel/void, không xóa history |
| Assessment | Draft chưa score | Archive/void policy; finalized không hard delete |
| Payment/expense | Không hard delete confirmed | Void/adjustment |
| Rental slot | Chỉ khi chưa period/payment | End/inactive |

## 15. Derived data policy

Dữ liệu dẫn xuất:

- `student.currentClassId`
- lesson attendance counts
- assessment score counts/version
- tuitionAccounts/cycles
- rentalPeriods
- monthlySummaries
- portalSnapshots

Mỗi derived document có calculation/source version và rebuild command. Nếu rebuild lỗi:

- source transaction vẫn là nguồn thật;
- derived status chuyển stale/error;
- UI không hiển thị số cũ như fresh;
- job retry idempotent;
- không tự sửa source để khớp summary.

## 16. Index plan

Chỉ tạo index phục vụ query được phê duyệt.

### 16.1 Composite indexes dự kiến

```text
students: status ASC, normalizedName ASC
teachers: status ASC, normalizedName ASC
classes: status ASC, normalizedName ASC

enrollments: studentId ASC, startDate DESC
enrollments: studentId ASC, status ASC, startDate DESC
enrollments: classId ASC, status ASC, startDate ASC

lessonSessions: businessDate ASC, startTime ASC
lessonSessions: classId ASC, businessDate DESC
lessonSessions: status ASC, businessDate DESC
lessonSessions: teacherId ASC, businessDate DESC

assessments: classId ASC, assessmentDate DESC
assessments: status ASC, assessmentDate DESC

payments: studentId ASC, paidAt DESC
payments: paidDate DESC, status ASC
payments: tuitionYear DESC, tuitionMonth DESC, paidAt DESC

expenses: expenseDate DESC, status ASC
expenses: category ASC, expenseDate DESC

rentalPeriods: monthKey ASC, status ASC
rentalPeriods: slotId ASC, monthKey DESC
rentalPayments: periodId ASC, paidAt DESC
rentalPayments: paidDate DESC, status ASC

monthlySummaries: domain ASC, monthKey DESC
auditLogs: entityType ASC, entityId ASC, occurredAt DESC
auditLogs: actorUid ASC, occurredAt DESC
migrationBatches: domain ASC, startedAt DESC
```

Collection-group indexes nếu được dùng:

```text
attendance: studentId ASC, business-date-denormalized DESC (chỉ nếu field được thêm)
scores: studentId ASC, assessment-date-denormalized DESC (chỉ nếu field được thêm)
cycles: status ASC, ordinal ASC
scheduleRules: slotId ASC, status ASC, order ASC
```

Không thêm denormalized date vào subcollection chỉ để “có thể dùng sau”; domain query phải chứng minh nhu cầu trước.

### 16.2 Single-field index exemptions

Tắt index cho field không query:

- notes/comments/content/homework dài;
- rosterStudentIds nếu không dùng array query;
- attendanceSessionIds;
- sourceFingerprint/payloadHash/HMAC;
- PII private fields;
- before/after audit maps;
- migration raw mapping/issue details;
- large metrics maps.

## 17. Query-to-index acceptance matrix

Mỗi UI query phải ghi:

```text
screen/domain
collection
filters
orderBy
limit
pagination cursor
required index
expected max result
listener or one-shot
```

Query không có limit ở màn danh sách bị từ chối review, trừ collection bounded được chứng minh như bốn rental slots/settings.

## 18. Data size controls

- Document không tiến gần giới hạn 1 MiB; alert thiết kế ở 500 KiB cho document mutable.
- Không array append vô hạn.
- Audit/migration issues mỗi item là document riêng.
- Scores/attendance dùng subcollection.
- Roster array được giới hạn theo quy mô lớp V1 và có size test.
- Summary map chỉ chứa KPI đã duyệt.
- Batch write/transaction phải chunk theo limit chính thức tại implementation time.

## 19. Schema evolution

- `schemaVersion` integer per document type.
- Reader hỗ trợ current và tối đa một previous version trong migration window.
- Writer chỉ ghi current version.
- Breaking change cần document migration dry-run, count và rollback.
- Không rename field production chỉ bằng frontend mapping.
- Field deprecated giữ read compatibility đến khi toàn bộ queries/functions đã chuyển và reconciliation pass.

## 20. Acceptance Gate

- Mỗi sheet active có collection/field mapping hoặc quyết định archive-only.
- Mọi business ID có policy và uniqueness control.
- Date/time/money không còn mơ hồ.
- Enrollment, scores, payments và rental có aggregate/invariant rõ.
- PII/CCCD tách khỏi list documents.
- Derived data được phân biệt source data và rebuild được.
- Mọi query V1 có index/limit dự kiến.
- Không document/mảng tăng vô hạn.
- Delete policy không tạo orphan hoặc xóa lịch sử tài chính.
- Schema evolution có version và migration gate.
