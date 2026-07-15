# Firebase Migration Spec V1

**Sản phẩm:** Lớp Toán NK

**Ngày:** 15/07/2026

**Trạng thái:** Gate A hoàn tất; sẵn sàng viết Firebase Foundation Spec

**Phạm vi:** Kiến trúc dữ liệu, nghiệp vụ, bảo mật, migration, đối soát, cutover và rollback

## 1. Tóm tắt quyết định

Lớp Toán NK sẽ chuyển backend theo lộ trình tăng dần từ Google Apps Script/Google Sheets sang Firebase, không viết lại toàn bộ app trong một lần.

Kiến trúc đích V1:

```text
React/Vite trên Vercel
        |
        +-- Firebase Authentication: tài khoản và vai trò
        +-- Cloud Firestore: dữ liệu nghiệp vụ và truy vấn theo miền
        +-- Cloud Functions: command quan trọng và giao dịch nguyên tử
        +-- Firebase App Check: giảm request không hợp lệ
        +-- Firebase Emulator Suite: kiểm thử local/staging
        +-- Backup/PITR/Export: phục hồi và đối soát

Google Sheets trong giai đoạn chuyển đổi
        |
        +-- nguồn chính tạm thời trước cutover
        +-- bản đối soát/read-only sau cutover
        +-- không duy trì ghi hai chiều lâu dài
```

Các quyết định khóa:

1. Giữ Vercel cho frontend trong V1.
2. Dùng Cloud Firestore, không dùng Realtime Database làm kho dữ liệu nghiệp vụ chính.
3. Không để frontend tự ghi đồng thời vào Firestore và Sheets.
4. Mỗi thời điểm, mỗi miền nghiệp vụ chỉ có một nguồn ghi chính thức.
5. Thu tiền, chốt/mở điểm, chuyển lớp, xóa dữ liệu quan trọng và điều chỉnh công nợ phải đi qua Cloud Functions.
6. Migration không được thay đổi công thức nghiệp vụ. Kết quả mới phải khớp production trước khi bật.
7. Triển khai backend, Rules, indexes và smoke test trước frontend.
8. Thuê phòng là miền pilot; Tài chính/học phí chuyển cuối cùng.
9. Hệ thống chỉ phục vụ một trung tâm và hai người dùng tin cậy: chủ trung tâm và vợ.
10. Đăng nhập V1 chỉ dùng Google; không duy trì mã admin dùng chung.
11. Cả hai tài khoản được thực hiện toàn bộ thao tác nghiệp vụ nhạy cảm; tài khoản chính giữ quyền quản trị người dùng/cấu hình hệ thống.
12. Chấp nhận Firebase Blaze Billing; chi phí phải có budget alert và theo dõi usage.
13. Cutover từng miền khóa ghi dự kiến 15–30 phút và không được làm mất giao dịch đã xác nhận.
14. Sau cutover, Sheets chỉ phục vụ mirror/đối soát/xuất; sau 60 ngày chuyển quyền truy cập sang read-only.
15. V1 giữ nguyên toàn bộ công thức nghiệp vụ production khi migration.
16. Parent Portal chuyển sang Firebase trong V1, nhưng vẫn là bundle/domain tách khỏi app quản trị.
17. Production bật daily backup và PITR ngay từ pilot Thuê phòng.
18. RTO sự cố nghiêm trọng tối đa 2 giờ; RPO bằng 0 cho giao dịch đã xác nhận.
19. Hai người dùng thiết bị cá nhân riêng; app quản trị được phép dùng persistent cache có kiểm soát.
20. Parent Portal giữ cách tra cứu `Mã học sinh + Số điện thoại phụ huynh`, không yêu cầu tài khoản Google trong V1.
21. Firestore và Cloud Functions đặt tại `asia-southeast1` (Singapore).

## 2. Mục tiêu và tiêu chí thành công

### 2.1 Mục tiêu sản phẩm

- Màn hình mở nhanh bằng dữ liệu đúng phạm vi thay vì tải toàn bộ hệ thống.
- Nhiều người có thể vận hành đồng thời mà không ghi đè dữ liệu.
- Mỗi người dùng có tài khoản, vai trò và nhật ký thao tác riêng.
- Các nghiệp vụ quan trọng có tính nguyên tử, chống gửi lặp và chống sửa bằng phiên cũ.
- Báo cáo tháng có số liệu ổn định, truy xuất được nguồn hình thành.
- Có quy trình sao lưu, phục hồi, đối soát và rollback rõ ràng.

### 2.2 Chỉ số nghiệm thu hệ thống

- Không mất hoặc nhân đôi bản ghi sau migration.
- Tổng số học sinh, lớp, enrollment, buổi học, điểm danh, bài kiểm tra, điểm, phiếu thu, phiếu chi và dữ liệu thuê phòng khớp bảng đối soát.
- Tổng tiền theo từng tháng và toàn kỳ khớp trước/sau; mọi chênh lệch phải có mapping giải thích.
- Không còn dùng mã admin dùng chung để xác thực request production.
- 100% command quan trọng có `requestId`, actor, timestamp và audit log.
- Frontend cũ gặp backend mới vẫn đọc được trong giai đoạn tương thích; frontend mới gặp backend chưa đạt contract phải khóa ghi.
- Có thể tắt feature flag và quay lại nguồn cũ trong cửa sổ rollback mà không mất giao dịch.

### 2.3 Không thuộc V1

- Không thiết kế lại toàn bộ UI.
- Không đổi công thức học phí, điểm số, chuyên cần hoặc thuê phòng trong chính batch migration.
- Không xây LMS/học liệu.
- Không bỏ Vercel.
- Không duy trì Sheets và Firestore như hai nguồn ghi ngang hàng.
- Không cho phép thao tác tài chính quan trọng khi offline.
- Không tự động xóa Sheets ngay sau cutover.

## 3. Nguyên tắc thiết kế hệ thống

### 3.1 Chuyển dần theo miền nghiệp vụ

Dùng mô hình strangler: mỗi miền được chuyển, đối soát và bật độc lập. Miền chưa chuyển tiếp tục dùng GAS/Sheets.

```text
UI -> Domain Repository -> GAS adapter hoặc Firebase adapter
                         -> chọn bằng feature flag theo miền
```

UI không được biết dữ liệu đến từ Sheets hay Firestore. Các tab chỉ gọi interface miền, ví dụ `StudentRepository`, `ScoreRepository`, `RentalRepository`.

### 3.2 Một nguồn sự thật cho mỗi khái niệm

- Dữ liệu gốc: document nghiệp vụ chuẩn.
- Dữ liệu tổng hợp: document dẫn xuất và có thể dựng lại.
- Cache trên trình duyệt: chỉ phục vụ hiển thị, không phải nguồn sự thật.
- Sheets sau cutover: bản đối soát/xuất báo cáo, không được sửa để thay đổi production.

### 3.3 Tách command và query

**Query** dùng để đọc danh sách, chi tiết, KPI và báo cáo. Query phải giới hạn theo lớp, tháng, trạng thái hoặc phân trang.

**Command** làm thay đổi nghiệp vụ và phải kiểm tra quyền, dữ liệu hiện tại, version, idempotency và ràng buộc liên miền.

Ví dụ:

```text
Query: getAssessmentsByMonth, getRentalPeriodsByMonth
Command: finalizeAssessment, collectTuition, transferStudent
```

### 3.4 Dữ liệu tài chính là append-first

- Phiếu thu/chi đã xác nhận không bị sửa im lặng.
- Sai sót tài chính dùng giao dịch điều chỉnh/hoàn tiền có liên kết bản gốc.
- Nếu V1 vẫn cho sửa phiếu theo nghiệp vụ hiện tại, phải lưu đầy đủ `before`, `after`, người sửa và lý do.
- Không dùng xóa cứng cho giao dịch đã ảnh hưởng báo cáo, trừ migration có batch ID và snapshot.

### 3.5 Dẫn xuất có thể tái tạo

KPI, công nợ, tổng tháng, tiến độ kỳ và cảnh báo là dữ liệu dẫn xuất. Mỗi kết quả phải có:

- `calculationVersion`
- `computedAt`
- khóa phạm vi như `monthKey`, `classId`, `studentId`
- dữ liệu nguồn hoặc dấu vân tay đủ để đối soát

### 3.6 Giữ tương thích contract

Mỗi response cấp miền có:

```ts
interface ApiEnvelope<T> {
  ok: boolean;
  contractVersion: string;
  requestId: string;
  serverTime: string;
  data?: T;
  error?: {
    code: string;
    message: string;
    retryable: boolean;
    details?: unknown;
  };
}
```

### 3.7 Thiết kế đúng quy mô một trung tâm

V1 không thêm `centerId` vào mọi document vì hệ thống đã được xác nhận chỉ có một trung tâm. Thông tin trung tâm nằm tại `settings/center`. Không xây multi-tenant, phân quyền theo chi nhánh hoặc cơ chế mời nhiều tổ chức trong V1.

Quyết định này làm schema, Rules và query đơn giản hơn. Nếu sau này mở trung tâm thứ hai, phải có migration multi-tenant riêng; không tự dùng `branch` hiện tại như một tenant ID.

Frontend chỉ coi mutation thành công khi `ok === true`. Thiếu version, sai JSON hoặc contract cũ hơn mức ghi an toàn phải khóa mutation.

## 4. Ranh giới miền nghiệp vụ

### 4.1 Identity & Access

Quản lý người dùng, vai trò, trạng thái tài khoản và phạm vi truy cập. Không chứa dữ liệu hồ sơ học sinh.

### 4.2 Training Master Data

Quản lý học sinh, lớp, giáo viên và dữ liệu liên hệ cơ bản. Đây là dữ liệu gốc được nhiều miền tham chiếu.

### 4.3 Enrollment History

Quản lý lịch sử học sinh thuộc lớp theo thời gian. Enrollment là nguồn xác định roster theo ngày, không suy diễn từ lớp hiện tại của học sinh.

### 4.4 Operations

Quản lý buổi học, nhật ký và điểm danh. Đơn vị trung tâm là buổi học.

### 4.5 Scores

Quản lý bài kiểm tra, roster snapshot, kết quả, trạng thái chốt, version và cảnh báo điểm.

### 4.6 Tuition & Finance

Quản lý kỳ học phí, phân bổ phiếu thu, công nợ, phiếu chi và báo cáo tiền. Đây là miền chuyển cuối vì rủi ro cao nhất.

### 4.7 Room Rental

Quản lý suất thuê cố định, kỳ tháng, số buổi tháng và phiếu thu riêng. Doanh thu thuê phòng không cộng vào doanh thu học phí nếu quyết định sản phẩm hiện tại vẫn giữ nguyên.

### 4.8 Reporting

Chỉ đọc dữ liệu gốc hoặc summary đã tính. Không chứa thao tác nghiệp vụ chính.

## 5. Mô hình dữ liệu Firestore V1

### 5.1 Quy ước chung

- Collection/document dùng tên tiếng Anh `camelCase`.
- ID là chuỗi ổn định, không dùng tên người hoặc số điện thoại làm khóa.
- Tiền lưu số nguyên VND, không dùng số thực.
- Số điện thoại lưu chuỗi.
- Timestamp hệ thống dùng Firestore Timestamp UTC.
- Ngày nghiệp vụ có thêm khóa `YYYY-MM-DD` theo múi giờ `Asia/Ho_Chi_Minh` khi cần lọc chính xác.
- Tháng nghiệp vụ dùng `YYYY-MM`.
- Document ghi được có `createdAt`, `createdBy`, `updatedAt`, `updatedBy`, `version`.
- Không lưu `undefined`; nullable phải được mô tả rõ.
- Không tạo document tổng chứa toàn bộ app.

### 5.2 Cấu trúc collection

```text
users/{uid}
students/{studentId}
classes/{classId}
teachers/{teacherId}
enrollments/{enrollmentId}
lessonSessions/{sessionId}
lessonSessions/{sessionId}/attendance/{studentId}
assessments/{assessmentId}
assessments/{assessmentId}/scores/{studentId}
tuitionAccounts/{studentId}
tuitionAccounts/{studentId}/cycles/{cycleId}
payments/{paymentId}
expenses/{expenseId}
rentalSlots/{slotId}
rentalSlots/{slotId}/scheduleRules/{ruleId}
rentalPeriods/{periodId}
rentalPayments/{paymentId}
monthlySummaries/{summaryId}
settings/{settingId}
auditLogs/{logId}
idempotencyKeys/{requestId}
migrationBatches/{batchId}
```

Subcollection được dùng khi dữ liệu luôn thuộc một aggregate và thường được tải cùng phạm vi cha. Các báo cáo xuyên aggregate dùng collection-group query hoặc summary riêng, không quét toàn hệ thống trên client.

### 5.3 `users/{uid}`

Trường chính:

```ts
{
  displayName: string;
  email: string;
  role: 'owner' | 'admin' | 'teacher' | 'viewer'; // V1 chỉ kích hoạt owner/admin
  teacherId?: string;
  status: 'active' | 'disabled';
  lastLoginAt?: Timestamp;
}
```

Role dùng cho phân quyền. Thông tin hồ sơ chi tiết không đặt trong custom claims.

### 5.4 `students/{studentId}`

```ts
{
  legacyId?: string;
  name: string;
  normalizedName: string;
  dob?: string;                 // YYYY-MM-DD
  phone?: string;
  parentName?: string;
  parentPhone?: string;
  branch?: string;
  startDate: string;
  endDate?: string;
  status: 'active' | 'inactive';
  currentClassId?: string;      // tiện hiển thị, không thay thế enrollment
  baseTuition?: number;
  searchableTokens?: string[];  // chỉ nếu thực sự cần tìm kiếm V1
}
```

`currentClassId` là dữ liệu dẫn xuất/denormalized. Roster lịch sử luôn dùng enrollment.

### 5.5 `classes/{classId}`

```ts
{
  legacyId?: string;
  name: string;
  teacherId?: string;
  schedule: Array<{
    weekday: number;
    startTime: string;
    endTime: string;
  }>;
  sessionsPerWeek: 1 | 2 | 3;
  tuitionCycleTarget: 4 | 8 | 12;
  status: 'active' | 'inactive';
}
```

Nếu lịch hoặc target thay đổi, lịch sử học phí không được tự viết lại. Về dài hạn, target lịch sử phải được snapshot vào enrollment/cycle.

### 5.6 `enrollments/{enrollmentId}`

```ts
{
  studentId: string;
  classId: string;
  startDate: string;
  endDate?: string;
  status: 'active' | 'closed';
  tuitionTargetSnapshot?: 4 | 8 | 12;
  source: 'initial' | 'transfer' | 'reactivation' | 'migration';
  sourceEnrollmentId?: string;
}
```

Ràng buộc:

- Không có hai enrollment của cùng học sinh chồng ngày.
- `transferDate` là ngày đầu của lớp mới.
- Enrollment cũ kết thúc ngày liền trước `transferDate`.
- Học sinh inactive không có enrollment mở.
- Enrollment đã đóng không được xóa nếu có buổi học, điểm hoặc tài chính tham chiếu.

Firestore Rules không đủ để kiểm tra toàn bộ khoảng ngày an toàn; `transferStudent` và các thay đổi lịch sử phải chạy trong Cloud Function transaction.

### 5.7 `lessonSessions/{sessionId}`

```ts
{
  classId: string;
  teacherId?: string;
  businessDate: string;
  startTime: string;
  endTime: string;
  startAt: Timestamp;
  endAt: Timestamp;
  lessonType: 'regular' | 'extra';
  topic?: string;
  note?: string;
  status: 'scheduled' | 'recorded' | 'cancelled';
  businessKey: string;
}
```

`businessKey` chuẩn hóa theo lớp, ngày và khoảng giờ để phát hiện trùng. Cloud Function phải kiểm tra xung đột trước khi tạo/sửa.

Điểm danh:

```ts
lessonSessions/{sessionId}/attendance/{studentId} {
  studentId: string;
  enrollmentId?: string;
  status: 'present' | 'absent' | 'excused';
  attendanceType: 'regular' | 'extra';
  note?: string;
}
```

Chỉ ba trạng thái chuyên cần được phép. Khóa document theo `studentId` đảm bảo một học sinh chỉ có một kết quả trong một buổi.

### 5.8 `assessments/{assessmentId}`

```ts
{
  classId: string;
  title: string;
  assessmentDate: string;
  scale: number;
  weight: number;
  type: string;
  status: 'draft' | 'entering' | 'finalized';
  rosterStudentIds: string[];
  rosterFingerprint: string;
  resultVersion: string;
  finalizedAt?: Timestamp;
  finalizedBy?: string;
  reopenedAt?: Timestamp;
  reopenReason?: string;
}
```

Điểm:

```ts
assessments/{assessmentId}/scores/{studentId} {
  studentId: string;
  status: 'scored' | 'absent' | 'exempt';
  score?: number;
  comment?: string;
}
```

Ràng buộc:

- `scored` có điểm từ 0 đến `scale`.
- `absent` không tự chuyển thành 0.
- `exempt` không tham gia trung bình.
- Roster được xác định theo enrollment tại `assessmentDate` và được snapshot.
- Mọi ghi điểm gửi `expectedVersion` và `expectedRosterFingerprint`.
- Bài đã chốt chỉ sửa qua `reopenAssessment` có quyền và lý do.
- Xóa bài đã chốt bị chặn; nếu nghiệp vụ cho phép thì dùng archive/void có audit.

### 5.9 Học phí và thanh toán

`tuitionAccounts/{studentId}` là snapshot đọc nhanh, không phải sổ cái:

```ts
{
  studentId: string;
  currentCycleId?: string;
  currentProgress: number;
  cycleTarget?: number;
  paidCycleCount: number;
  collectibleCycleCount: number;
  outstandingAmount: number;
  status: 'not_due' | 'due' | 'overdue' | 'needs_review' | 'inactive';
  calculationVersion: string;
  computedAt: Timestamp;
}
```

`tuitionAccounts/{studentId}/cycles/{cycleId}`:

```ts
{
  ordinal: number;
  target: number;
  attendanceSessionIds: string[];
  progress: number;
  amountDue: number;
  paymentId?: string;
  actualPaidAmount?: number;
  status: 'not_due' | 'due' | 'overdue' | 'paid' | 'needs_review' | 'inactive';
  calculationVersion: string;
}
```

`payments/{paymentId}`:

```ts
{
  studentId: string;
  cycleId?: string;
  receiptNumber: string;
  paidAt: Timestamp;
  paidDate: string;
  tuitionMonth?: number;
  tuitionYear?: number;
  amount: number;
  method: 'cash' | 'bank';
  status: 'confirmed' | 'voided';
  note?: string;
  adjustmentOf?: string;
}
```

Quy tắc học phí tại cutover phải khớp đúng engine production/phiên bản đã được duyệt. Migration không được dùng ngày thu làm mốc chu kỳ nếu engine được chốt theo thứ tự buổi có mặt. Các trường hợp không đủ bằng chứng phải `needs_review`, không tự suy diễn.

### 5.10 `expenses/{expenseId}`

```ts
{
  voucherNumber: string;
  expenseDate: string;
  expenseAt: Timestamp;
  category: string;
  amount: number;
  method: 'cash' | 'bank';
  status: 'confirmed' | 'voided';
  note?: string;
  adjustmentOf?: string;
}
```

### 5.11 Thuê phòng

`rentalSlots/{slotId}`:

```ts
{
  name: string;
  renterName: string;
  phone: string;
  room: string;
  startDate: string;
  endDate: string;
  unitPrice: number;
  airConditioning: boolean;
  status: 'active' | 'inactive';
  privateProfileId?: string;
}
```

`rentalSlots/{slotId}/scheduleRules/{ruleId}`:

```ts
{
  weekday: number;
  startTime: string;
  endTime: string;
  activeFrom: string;
  activeTo?: string;
}
```

Mỗi khung lịch là một dòng/rule riêng để UI hiển thị rõ và sửa độc lập.

`rentalPeriods/{periodId}`:

```ts
{
  slotId: string;
  monthKey: string;
  startDate: string;
  endDate: string;
  plannedSessions: number;
  billableSessions: number;
  unitPrice: number;
  amountDue: number;
  amountPaid: number;
  balance: number;
  status: 'running' | 'due' | 'overdue' | 'paid';
  dueDate: string;
  calculationVersion: string;
}
```

`rentalPayments/{paymentId}`:

```ts
{
  slotId: string;
  periodId: string;
  amount: number;
  paidAt: Timestamp;
  paidDate: string;
  method: 'cash' | 'bank';
  status: 'confirmed' | 'voided';
  receiptNumber: string;
}
```

Quy tắc V1:

- Kỳ và số tiền tính theo nghiệp vụ production tại thời điểm cutover.
- Có thể cho thu trước nếu kỳ đã xác định số phải thu và nghiệp vụ hiện tại cho phép.
- Nộp tiền là nộp đủ số còn thu; không hỗ trợ thu thiếu trong UI V1.
- Không được thu vượt.
- CCCD/ngày cấp nếu còn cần lưu phải đặt trong collection bảo vệ riêng, không trả về query danh sách suất thuê.
- Thuê phòng độc lập với doanh thu học phí; báo cáo tổng hợp chỉ gộp khi sau này có quyết định nghiệp vụ riêng.

### 5.12 Summary và báo cáo

```text
monthlySummaries/finance_2026-07
monthlySummaries/operations_2026-07
monthlySummaries/training_2026-07
monthlySummaries/rental_2026-07
```

Summary có `sourceVersion`, `computedAt`, tổng và số lượng nguồn. Giao dịch quan trọng cập nhật summary trong cùng command hoặc phát sự kiện cập nhật idempotent. Có job định kỳ tái tính để phát hiện drift.

### 5.13 Audit và idempotency

`auditLogs/{logId}` là append-only:

```ts
{
  actorUid: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  requestId: string;
  occurredAt: Timestamp;
  before?: unknown;       // lọc bỏ dữ liệu nhạy cảm
  after?: unknown;
  reason?: string;
  source: 'web' | 'migration' | 'scheduled-job';
}
```

`idempotencyKeys/{requestId}`:

```ts
{
  actorUid: string;
  action: string;
  payloadHash: string;
  status: 'processing' | 'completed' | 'failed';
  resultRef?: string;
  expiresAt: Timestamp;
}
```

Cùng `requestId` và payload trả lại kết quả cũ. Cùng `requestId` nhưng payload khác phải bị từ chối.

## 6. Command nghiệp vụ bắt buộc chạy server-side

| Command | Kiểm tra bắt buộc | Kết quả nguyên tử |
|---|---|---|
| `transferStudent` | quyền, enrollment hiện tại, ngày chuyển, không chồng lấn | đóng enrollment cũ, tạo enrollment mới, cập nhật currentClassId, audit |
| `recordLesson` | lớp tồn tại, business key, xung đột thời gian, roster | buổi học + điểm danh + audit |
| `finalizeAssessment` | roster fingerprint, version, đủ trạng thái, thang điểm | ghi điểm, chốt bài, version mới, audit |
| `reopenAssessment` | quyền cao, version, lý do | mở bài, version mới, audit |
| `collectTuition` | cycle còn thu, chưa có payment, không duplicate | phiếu thu, liên kết cycle, account/summary, audit |
| `voidTuitionPayment` | quyền, bản gốc tồn tại, lý do | void/adjustment, tính lại account/summary, audit |
| `saveExpense` | quyền, số tiền hợp lệ, requestId | phiếu chi, summary, audit |
| `collectRentalPayment` | period tồn tại, số còn thu, không thu vượt | phiếu thu, period/summary, audit |
| `deleteCriticalEntity` | quyền, version, kiểm tra tham chiếu | archive hoặc từ chối; không để orphan |

Mỗi command phải trả error code ổn định, ví dụ:

```text
AUTH_REQUIRED
FORBIDDEN
CONTRACT_MISMATCH
VALIDATION_ERROR
VERSION_CONFLICT
ROSTER_CHANGED
ENROLLMENT_OVERLAP
DUPLICATE_SESSION
ALREADY_PAID
PAYMENT_EXCEEDS_BALANCE
DEPENDENCY_EXISTS
IDEMPOTENCY_CONFLICT
```

## 7. Xác thực, phân quyền và bảo vệ dữ liệu

### 7.1 Vai trò V1

V1 chỉ kích hoạt hai tài khoản Google nằm trong allowlist:

- `owner`: tài khoản chính của chủ trung tâm.
- `admin`: tài khoản của vợ chủ trung tâm.

`teacher` và `viewer` được giữ trong type để có đường mở rộng, nhưng chưa cấp tài khoản và chưa thuộc phạm vi giao diện V1.

| Khả năng | Owner | Admin |
|---|---:|---:|
| Xem toàn bộ dữ liệu vận hành | Có | Có |
| Quản lý học sinh/lớp/giáo viên | Có | Có |
| Ghi buổi học và điểm danh | Có | Có |
| Nhập/chốt/mở điểm | Có | Có |
| Thu, hủy/điều chỉnh tiền | Có | Có |
| Xem dữ liệu nhạy cảm cần thiết | Có | Có |
| Quản trị allowlist/vai trò | Có | Không |
| Thay đổi cấu hình Firebase/hệ thống | Có | Không |

Hai vai trò có quyền nghiệp vụ như nhau. Khác biệt duy nhất là `owner` chịu trách nhiệm quản trị tài khoản và cấu hình để tránh cả hai tài khoản có thể vô tình khóa quyền lẫn nhau.

Quyền thật phải được cưỡng chế tại Rules/Functions. Ẩn nút ở frontend chỉ phục vụ UX.

### 7.2 Nguyên tắc Rules

- Mặc định từ chối.
- Chỉ người đăng nhập và `status=active` được đọc dữ liệu nội bộ.
- Google sign-in thành công chưa đồng nghĩa được vào app; UID/email phải tồn tại trong allowlist `users` và ở trạng thái `active`.
- Rules cho `teacher/viewer` chưa được mở trong V1.
- Client không được tự ghi `role`, `version`, `amountPaid`, `balance`, `calculationVersion`, `createdBy` hoặc audit log.
- Collection tài chính và dữ liệu nhạy cảm hạn chế owner/admin.
- Admin SDK trong Cloud Functions phải tự kiểm tra quyền vì server SDK không bị Security Rules chặn.

### 7.3 PII và dữ liệu nhạy cảm

- Không log CCCD, token, toàn bộ số điện thoại hoặc payload tài chính đầy đủ.
- Tách CCCD/hồ sơ định danh thuê phòng sang document quyền cao.
- Chỉ query và trả về trường cần cho màn hiện tại.
- Không đặt secrets trong frontend hoặc Firestore.
- Thiết lập chính sách thời hạn lưu và quy trình xóa/ẩn danh khi không còn cần thiết.

### 7.4 App Check

- Bật monitor mode trên staging và production trước.
- Kiểm tra request hợp lệ, local development và CI.
- Dùng debug provider cho emulator/CI.
- Chỉ bật enforcement sau khi không còn client hợp lệ bị chặn.

### 7.5 Parent Portal public

Parent Portal thuộc migration V1 nhưng là một bề mặt bảo mật riêng:

- Giữ domain/project Vercel và bundle riêng; không import admin shell hoặc repository quản trị.
- Không dùng role `owner/admin` và không được đọc Firestore trực tiếp.
- Mọi tra cứu đi qua Cloud Function `lookupStudentPortal` có App Check, rate limit và error message chung.
- Function chỉ trả dữ liệu tối thiểu của đúng một học sinh: trạng thái học phí, phiếu thu cần hiển thị và điểm danh gần đây.
- Không trả danh sách học sinh, số điện thoại, địa chỉ, ghi chú nội bộ, CCCD hoặc dữ liệu quản trị.
- Kết quả portal chỉ giữ trong memory của tab; không lưu persistent cache hoặc LocalStorage.
- Log tra cứu không chứa số điện thoại đầy đủ; chỉ lưu hash/phần che và kết quả thành công/thất bại.
- Phải chống dò mã học sinh/số điện thoại bằng rate limit theo App Check token, IP hash và cửa sổ thời gian.

Cơ chế truy cập đã xác nhận cho V1: giữ `Mã học sinh + Số điện thoại phụ huynh`, không buộc phụ huynh có tài khoản Google. Parent account/Google sign-in là phase riêng nếu sau này cần phiên đăng nhập lâu dài hoặc thông báo cá nhân.

## 8. Truy vấn, index, cache và hiệu năng

### 8.1 Quy tắc query

- Không tải toàn bộ collection khi mở app.
- Mỗi màn tải theo phạm vi thực tế: tháng, lớp, ngày hoặc trang.
- Dùng cursor, không dùng offset cho phân trang dài.
- Chỉ dùng realtime listener cho dữ liệu đang cần thay đổi trực tiếp.
- Hủy listener khi rời màn.
- Không mở listener cho toàn bộ lịch sử điểm, buổi học hoặc tài chính.

### 8.2 Phạm vi tải dự kiến

| Màn | Query chính |
|---|---|
| Tổng quan | summary tháng + việc hôm nay + cảnh báo giới hạn |
| Học sinh | trang học sinh + enrollment hiện tại khi cần |
| Lớp | lớp active + giáo viên liên quan |
| Vận hành | buổi học theo khoảng ngày |
| Điểm số | bài theo lớp/tháng; scores chỉ khi mở bài |
| Tài chính | account/cycle cần thu + phiếu theo tháng |
| Thuê phòng | 4 suất + period tháng được chọn |
| Báo cáo | monthly summary; drill-down tải riêng |

### 8.3 Cache

- Firestore cache phục vụ stale-while-revalidate cho query đọc.
- Hiển thị rõ dữ liệu từ cache khi chưa xác nhận server nếu có rủi ro hiểu nhầm.
- Mutation quan trọng chỉ mở sau khi xác nhận Auth, contract và dữ liệu server hiện hành.
- Không coi LocalStorage cũ là bằng chứng để thu tiền hoặc chốt điểm.
- Không bật persistence lâu dài trên thiết bị dùng chung nếu có PII mà chưa có chính sách đăng xuất/xóa cache.
- Với hai thiết bị cá nhân đã xác nhận, app quản trị được bật persistent cache sau đăng nhập; đăng xuất phải xóa dữ liệu cache thuộc phiên.
- Parent Portal không dùng persistent cache dù truy cập từ thiết bị cá nhân.

### 8.4 Index ban đầu

Index được sinh từ màn hình thực tế, không tạo hàng loạt trước. Tối thiểu dự kiến:

```text
enrollments: studentId + startDate + endDate
enrollments: classId + status + startDate
lessonSessions: classId + businessDate
lessonSessions: businessDate + status
assessments: classId + assessmentDate
payments: studentId + paidAt
payments: paidDate + status
expenses: expenseDate + status
rentalPeriods: monthKey + status
rentalPeriods: slotId + startDate
rentalPayments: periodId + paidAt
auditLogs: entityType + entityId + occurredAt
```

## 9. Báo cáo và tính nhất quán

### 9.1 Nguồn báo cáo

- Báo cáo chi tiết đọc giao dịch gốc theo phạm vi.
- KPI đầu màn đọc `monthlySummaries`.
- Summary chỉ là cache server-side và phải có thể tái tính.
- Mọi KPI tiền phải có drill-down hoặc bảng đối soát về các phiếu nguồn.

### 9.2 Job định kỳ

Job định kỳ có thể dùng để:

- Tái tính summary tháng đang mở.
- Phát hiện summary lệch sổ nguồn.
- Cập nhật kỳ thuê đến hạn/quá hạn.
- Phát hiện enrollment chồng lấn, buổi trùng, attendance mồ côi và payment không liên kết.

Job chỉ sửa dữ liệu dẫn xuất hoặc tạo cảnh báo. Không tự sửa giao dịch tài chính gốc nếu chưa có command và audit phù hợp.

## 10. Chiến lược migration

### 10.1 Trình tự miền

```text
0. Nền tảng Firebase, Auth, Rules, Functions, Emulator
1. Dữ liệu nền: học sinh, lớp, giáo viên, enrollment
2. Thuê phòng - pilot ghi production
3. Điểm số
4. Vận hành và chuyên cần
5. Học phí, thu chi và báo cáo tài chính
6. Ngừng ghi GAS/Sheets
```

Lý do:

- Dữ liệu nền là phụ thuộc chung.
- Thuê phòng có ít suất và dễ đối soát nên phù hợp làm pilot.
- Điểm số đã có contract/version riêng nhưng vẫn cần kiểm tra roster nghiêm ngặt.
- Vận hành là nguồn cho học phí nên chuyển trước tài chính.
- Tài chính chuyển cuối để không tính tiền từ hai nguồn buổi học khác nhau.

### 10.2 Các trạng thái của một miền

```text
LEGACY_ONLY
MIRROR_READ
SHADOW_COMPARE
FIREBASE_READ
FIREBASE_WRITE
LEGACY_READ_ONLY
RETIRED
```

Feature flag phải tách `readSource` và `writeSource`, nhưng production không cho phép hai `writeSource` cùng active trên frontend.

### 10.3 Pipeline migration chuẩn

1. Snapshot các sheet nguồn và ghi checksum/thời điểm.
2. Export dữ liệu thô bất biến.
3. Transform sang schema chuẩn bằng script có version.
4. Validate ID, ngày, tiền, enum và quan hệ.
5. Chạy dry-run, không ghi Firestore.
6. Xuất mapping `legacy row -> document ID` và danh sách lỗi.
7. Import staging theo `batchId`.
8. Chạy đối soát tự động và kiểm tra mẫu bằng UI.
9. Import production ở chế độ idempotent.
10. Shadow compare kết quả GAS và Firebase.
11. Chỉ bật đọc/ghi mới khi tất cả gate đạt.

`migrationBatches/{batchId}` lưu:

```ts
{
  domain: string;
  sourceSnapshot: string;
  transformerVersion: string;
  startedAt: Timestamp;
  completedAt?: Timestamp;
  status: 'dry_run' | 'running' | 'completed' | 'failed' | 'rolled_back';
  inputCount: number;
  outputCount: number;
  errorCount: number;
  reconciliation: Record<string, number | string>;
}
```

Mỗi document import có `migrationBatchId` và `legacyRef` trong giai đoạn đối soát.

### 10.4 Chính sách ghi trong chuyển đổi

Không dùng browser dual-write.

Hai chế độ được phép:

**Trước cutover:**

```text
UI -> GAS/Sheets (nguồn ghi)
              -> job mirror idempotent -> Firestore
```

**Sau cutover:**

```text
UI -> Cloud Functions/Firestore (nguồn ghi)
                         -> export/mirror read-only -> Sheets
```

Nếu mirror thất bại, giao dịch nguồn vẫn giữ nguyên và retry bằng request/batch ID. Không rollback giao dịch nguồn chỉ vì bản mirror đối soát thất bại.

## 11. Đối soát bắt buộc

### 11.1 Dữ liệu nền

- Số học sinh active/inactive.
- Số lớp active/inactive.
- Số giáo viên.
- Số enrollment mở/đóng.
- Không enrollment chồng lấn.
- Không học sinh inactive có enrollment mở.
- Mỗi `currentClassId` phù hợp enrollment hiện tại.

### 11.2 Vận hành

- Số buổi theo lớp/tháng.
- Không trùng business key.
- Số lượt `present/absent/excused` theo tháng.
- Không attendance mồ côi.
- Một `sessionId + studentId` chỉ có một attendance.

### 11.3 Điểm số

- Số bài theo lớp/tháng/trạng thái.
- Roster từng bài khớp enrollment theo ngày.
- Số `scored/absent/exempt` khớp.
- Điểm trung bình/cảnh báo khớp engine hiện tại.
- Version/fingerprint tồn tại cho mọi bài có thể ghi.

### 11.4 Học phí và thu chi

- Tổng phiếu thu theo tháng và toàn kỳ.
- Tổng phiếu chi theo tháng và toàn kỳ.
- Tổng tiền theo phương thức thanh toán.
- Số cycle paid/due/overdue/needs_review.
- Tổng công nợ từng học sinh và toàn trung tâm.
- Không phiếu thu trùng hoặc không liên kết.
- Snapshot lịch sử tại các mốc chọn mẫu khớp trước/sau.

### 11.5 Thuê phòng

- Đúng số suất thuê đang hoạt động.
- Lịch cố định từng suất khớp.
- Số buổi tháng, đơn giá, phải thu, đã thu, còn thu khớp.
- Mỗi phiếu thu liên kết đúng suất/kỳ.
- Không thu vượt và không gộp doanh thu học phí ngoài quyết định nghiệp vụ.

### 11.6 Gate chấp nhận chênh lệch

- Chênh lệch tiền: `0đ`, trừ danh sách điều chỉnh đã được người có thẩm quyền duyệt.
- Bản ghi thất lạc/nhân đôi: `0`.
- Quan hệ mồ côi mới: `0`.
- Lỗi mức critical/high: `0`.
- Dòng `needs_review` được phép tồn tại nếu đã có danh sách, lý do và không tự ảnh hưởng tiền.

## 12. Cutover và rollback

### 12.1 Điều kiện trước cutover

- Snapshot thành công và thử restore trên staging.
- Rules test, unit test, integration test và emulator test pass.
- Index production đã ở trạng thái ready.
- Functions/Rules đã deploy và smoke test bằng tài khoản đúng vai trò.
- Shadow compare đạt gate tối thiểu trong khoảng vận hành đã thống nhất.
- Người vận hành đã kiểm tra UI desktop/mobile.
- Có người chịu trách nhiệm quyết định go/no-go.

Mục tiêu cutover đã xác nhận:

- Cửa sổ khóa ghi dự kiến: 15–30 phút cho từng miền.
- RPO cho giao dịch đã báo thành công: `0` — không chấp nhận mất giao dịch.
- Request đang chạy phải hoàn tất hoặc xác minh bằng `requestId` trước khi import delta cuối.
- RTO sự cố production: khôi phục hoặc rollback trong tối đa 2 giờ.

### 12.2 Trình tự cutover

1. Thông báo cửa sổ bảo trì ngắn.
2. Khóa mutation của miền đang chuyển.
3. Chờ request đang chạy hoàn tất.
4. Snapshot và import delta cuối.
5. Chạy đối soát tự động.
6. Bật `FIREBASE_READ`.
7. Smoke test đọc.
8. Bật `FIREBASE_WRITE`.
9. Smoke test command quan trọng.
10. Mở lại UI cho người dùng.
11. Theo dõi lỗi, read/write và số tiền đối soát.
12. Từ ngày cutover đến hết ngày 60, Sheets chỉ nhận mirror/export có kiểm soát và dùng để đối soát; chỉnh sửa tay không được đưa ngược vào Firestore.
13. Sau ngày 60, chuyển quyền Sheets sang read-only và giữ cho mục đích xuất/kiểm tra.

### 12.3 Rollback

Rollback được kích hoạt khi:

- Sai số tiền hoặc công nợ không giải thích được.
- Mất/nhân đôi giao dịch.
- Rules chặn người dùng hợp lệ hoặc cho phép sai quyền.
- Command critical lỗi liên tiếp.
- Frontend không thể đọc dữ liệu ổn định.

Trong cửa sổ rollback:

- Khóa mutation Firebase.
- Xuất các giao dịch đã phát sinh sau cutover theo audit/requestId.
- Áp dụng ngược về nguồn legacy bằng một batch được kiểm soát hoặc hoàn tất thủ công theo runbook.
- Đối soát lại trước khi bật GAS write.
- Chuyển feature flag về nguồn cũ.

Không rollback bằng cách chỉ đổi frontend nếu đã có giao dịch mới trong Firestore; phải reconcile delta trước.

## 13. Deployment và tương thích phiên bản

Thứ tự release bắt buộc:

```text
1. Indexes
2. Security Rules
3. Cloud Functions/backend contract
4. Smoke test Auth + Rules + commands
5. Migration/shadow compare nếu có
6. Frontend Vercel
7. Production smoke test desktop/mobile
```

Frontend mới phải:

- Đọc `contractVersion`.
- Khóa ghi khi backend cũ hoặc thiếu capability.
- Không fallback từ Firebase write sang GAS write sau khi command có thể đã thành công.
- Khi timeout, tra cứu trạng thái bằng `requestId` trước khi cho gửi lại.

Backend mới phải giữ response đọc tương thích trong thời gian chuyển tiếp đã quy định.

## 14. Kiểm thử bắt buộc

### 14.1 Unit/domain tests

- Enrollment không chồng lấn.
- Chuyển lớp đóng/mở đúng ngày.
- Học sinh nghỉ đóng enrollment.
- Chống trùng buổi.
- Attendance chỉ có ba trạng thái.
- Roster đúng tại ngày kiểm tra.
- Điểm và cảnh báo đúng quy tắc.
- Học phí/công nợ đúng snapshot và phiên bản engine.
- Không thu vượt.
- Rental period và trạng thái thu đúng.
- Idempotency với retry/timeout.

### 14.2 Security Rules tests

- Anonymous không đọc dữ liệu nội bộ.
- Viewer không ghi.
- Teacher không đọc lớp ngoài phạm vi hoặc dữ liệu tài chính/CCCD.
- Admin không tự nâng role.
- Client không tự sửa balance, version, audit hoặc summary hệ thống.
- Owner thực hiện đúng command đặc quyền.

### 14.3 Integration tests

- Hai phiên cùng sửa một bản ghi: phiên sau nhận conflict.
- Hai lần gửi cùng `requestId`: chỉ có một giao dịch.
- Timeout sau server commit: retry không nhân đôi.
- Chốt điểm khi roster đổi: không ghi phần nào.
- Thu tiền khi kỳ vừa được phiên khác thu: request sau bị từ chối.
- Chuyển lớp và ghi buổi đồng thời: roster vẫn nhất quán.
- Summary lỗi giữa chừng không làm mất giao dịch gốc và có thể tái dựng.

### 14.4 Release checks

- `npm.cmd run lint`
- `npm.cmd run build`
- Firebase Emulator tests.
- Functions unit/integration tests.
- Rules tests.
- Migration dry-run.
- Reconciliation report.
- Smoke test staging và production.
- Audit desktop/mobile cho miền được chuyển.

## 15. Theo dõi vận hành và chi phí

Theo dõi tối thiểu:

- Tỷ lệ lỗi theo command/error code.
- P50/P95 thời gian query và command.
- Số transaction retry/conflict.
- Read/write/delete theo ngày và theo release.
- Số listener đang hoạt động trên mỗi màn.
- Số request App Check không hợp lệ.
- Số migration/mirror job thất bại.
- Chênh lệch summary so với giao dịch gốc.
- Số dữ liệu `needs_review`.

Thiết lập budget alert trước production. Backup, PITR, export và scheduled Functions được xem là chi phí vận hành có chủ ý, không giả định luôn miễn phí.

Mục tiêu hiệu năng V1 đề xuất, cần đo baseline trước khi khóa SLA:

- Có cache: nội dung chính xuất hiện trong khoảng 300 ms trên thiết bị đã dùng app.
- Không cache: danh sách phạm vi tháng/lớp xuất hiện trong khoảng 2 giây ở mạng bình thường.
- Command thông thường phản hồi trong khoảng 3 giây; trạng thái đang xử lý rõ ràng.
- Không màn nào tải toàn bộ lịch sử chỉ để dựng KPI đầu trang.

## 16. Môi trường và quản trị cấu hình

Tạo ba Firebase project riêng:

```text
toan-nk-dev
toan-nk-staging
toan-nk-prod
```

Mỗi project có Auth, Firestore, Functions, App Check, Rules, indexes và biến môi trường riêng. Không dùng dữ liệu production thật trong dev nếu chưa ẩn danh.

Vị trí đã xác nhận cho Firestore và Cloud Functions là `asia-southeast1` (Singapore), gần người dùng tại Việt Nam và được cả hai dịch vụ hỗ trợ. Phải đặt Functions cùng vùng với Firestore để giảm độ trễ/chi phí liên vùng.

Secrets chỉ nằm trong secret manager/config server-side. Firebase client configuration không được dùng thay cho Security Rules/Auth/App Check.

## 17. Tổ chức mã nguồn đề xuất

Không refactor lớn ngay. Khi bắt đầu triển khai, thêm dần:

```text
src/data/contracts/
src/data/repositories/
src/data/adapters/gas/
src/data/adapters/firebase/
src/firebase/
functions/src/domains/
functions/src/shared/
firebase/firestore.rules
firebase/firestore.indexes.json
tests/firebase/
scripts/migration/
reports/migration/
```

Các hook hiện tại được chuyển sang gọi repository theo từng miền. Không thay toàn bộ `useAppData.ts` và `useDomains.ts` trong một lượt.

## 18. Lộ trình phê duyệt và đầu ra tiếp theo

### Gate A — Duyệt kiến trúc

Đã chốt ngày 15/07/2026:

1. Một trung tâm, hai người dùng Google trong allowlist.
2. Hai người có toàn quyền nghiệp vụ; tài khoản chính là `owner`, tài khoản còn lại là `admin`.
3. Miền pilot là Thuê phòng.
4. Migration giữ nguyên công thức nghiệp vụ production.
5. Chấp nhận Blaze Billing.
6. Cutover khóa ghi 15–30 phút và RPO bằng 0 cho giao dịch đã xác nhận.
7. Sheets dùng đối soát/xuất và chuyển read-only sau 60 ngày.
8. Parent Portal cùng chuyển sang Firebase V1 và tiếp tục tách khỏi admin app.
9. Production bật daily backup và PITR ngay từ pilot.
10. RTO tối đa 2 giờ.
11. Hai người dùng thiết bị cá nhân; admin app được dùng persistent cache.
12. Parent Portal giữ tra cứu bằng mã học sinh và số điện thoại phụ huynh.
13. Firestore và Cloud Functions dùng vùng `asia-southeast1` (Singapore).

Gate A đã hoàn tất. Không còn quyết định kiến trúc bắt buộc trước khi viết Gate B.

### Gate B — Firebase Foundation Spec

Đầu ra tiếp theo:

- Rules matrix chi tiết theo collection/action.
- Function contract chi tiết.
- Index manifest.
- Emulator test plan.
- Cấu hình dev/staging/prod.
- Feature flag và repository interface.

### Gate C — Rental Pilot Migration Spec

- Mapping sheet hiện tại sang `rentalSlots`, `rentalPeriods`, `rentalPayments`.
- Dry-run và reconciliation report.
- Cutover/rollback runbook riêng.

### Gate D — Các miền còn lại

Mỗi miền có spec, migration batch, đối soát và phê duyệt riêng. Không dùng kết quả thành công của Thuê phòng để bỏ kiểm tra Tài chính hoặc Điểm số.

## 19. Definition of Done cho toàn bộ migration

Migration chỉ được coi là hoàn tất khi:

- Tất cả miền production dùng Firebase làm nguồn ghi duy nhất.
- Không còn request production cần mã admin dùng chung.
- Rules và Functions có test bao phủ command critical.
- Toàn bộ dữ liệu và tổng tiền đạt gate đối soát.
- Audit log tra được người, thời gian, hành động và entity.
- Backup/restore đã được thử thực tế.
- Sheets ở chế độ read-only/export và không còn tham gia tính nghiệp vụ.
- GAS legacy được khóa ghi, lưu trữ và có kế hoạch ngừng hẳn.
- Có runbook xử lý sự cố, chi phí và quyền người dùng.

## 20. Tài liệu Firebase tham chiếu

- Firestore pricing: https://firebase.google.com/docs/firestore/pricing
- Firestore transactions: https://firebase.google.com/docs/firestore/manage-data/transactions
- Offline persistence: https://firebase.google.com/docs/firestore/manage-data/enable-offline
- Security Rules conditions: https://firebase.google.com/docs/firestore/security/rules-conditions
- Secure queries: https://firebase.google.com/docs/firestore/security/rules-query
- Authentication custom claims: https://firebase.google.com/docs/auth/admin/custom-claims
- App Check for web: https://firebase.google.com/docs/app-check/web/recaptcha-provider
- Emulator Suite: https://firebase.google.com/docs/emulator-suite
- Aggregation queries: https://firebase.google.com/docs/firestore/query-data/aggregation-queries
- Export/import: https://firebase.google.com/docs/firestore/manage-data/export-import
- Backups: https://firebase.google.com/docs/firestore/backups
- Point-in-time recovery: https://firebase.google.com/docs/firestore/use-pitr
- Scheduled Functions: https://firebase.google.com/docs/functions/schedule-functions
