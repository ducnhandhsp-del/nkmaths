# Parent Portal Firebase Spec

**Gate:** C — Public read pilot

**Nguồn hiện hành:** `ParentPortal.tsx`, `lookupStudentPortal`, `PARENT_PORTAL_MVP_V1_1_SPEC.md`

**Mục tiêu:** Chuyển cổng tra cứu sang Firebase security boundary mà giữ nguyên nội dung nghiệp vụ đang hiển thị.

## 1. Phạm vi

### 1.1. Có trong V1

- Portal-only Vercel bundle và project/domain riêng.
- Tra cứu bằng mã học sinh + số điện thoại phụ huynh.
- Firebase App Check.
- HTTPS/callable Function `portalLookupStudent` tại `asia-southeast1`.
- Rate limit và response lỗi chung.
- Firestore server-only `portalLookups` và `portalSnapshots`.
- Học phí hiện tại, phiếu thu gần đây, tổng quan điểm danh và 10 buổi gần nhất.
- Đồng bộ read model từ nguồn legacy trong giai đoạn các miền phụ thuộc chưa cutover.
- Shadow compare GAS response với Firebase response trước cutover.

### 1.2. Không có trong V1

- Tài khoản/Google login cho phụ huynh.
- Firestore SDK đọc dữ liệu nghiệp vụ trực tiếp từ portal browser.
- Tra cứu danh sách hoặc tìm theo tên.
- Điểm số/bài kiểm tra.
- QR/thanh toán online.
- Ghi dữ liệu từ portal.
- Persistent cache, offline data hoặc notification.

## 2. Bất biến nghiệp vụ

1. Chỉ trả kết quả khi mã học sinh và phone đã normalize cùng khớp.
2. Sai mã, sai phone, học sinh không tồn tại, lookup bị tắt và lỗi nội bộ đều trả cùng thông báo public.
3. Không trả phone, địa chỉ, trường, ghi chú nội bộ, roster hoặc dữ liệu học sinh khác.
4. Dữ liệu học phí phải dùng cùng logic canonical production, không suy đoán theo tháng đơn giản.
5. Chuyên cần chỉ có `Có mặt`, `Vắng`, `Có phép`.
6. Tỷ lệ hiện diện = `Có mặt / tổng bản ghi chuyên cần hợp lệ`.
7. Hiển thị tối đa 8 phiếu gần nhất và 10 buổi gần nhất.
8. `generatedAt`/độ mới dữ liệu phải hiển thị; snapshot stale không được giả là realtime.
9. Portal không ghi hoặc ảnh hưởng ledger.

## 3. Kiến trúc

```text
Portal browser
  -> portal-only bundle
  -> App Check token
  -> portalLookupStudent Function
       -> validate/rate-limit
       -> portalLookups/{studentId}
       -> HMAC phone compare
       -> portalSnapshots/{studentId}
       -> redact/version response
  -> in-memory result
```

Trong giai đoạn legacy mirror:

```text
Google Sheets/GAS source of truth
  -> restricted snapshot reader
  -> canonical domain calculations
  -> buildPortalSnapshot
  -> write changed portalSnapshots/portalLookups
  -> reconciliation report
```

Browser không dual-read và không fallback sang GAS. Sau portal cutover, lỗi Firebase hiển thị thông báo thử lại/bảo trì.

## 4. Read model

### 4.1. `portalLookups/{studentId}`

```ts
interface PortalLookupDocument {
  schemaVersion: 1;
  studentId: string;
  parentPhoneHash: string;
  enabled: boolean;
  authzVersion: number;
  sourceFingerprint: string;
  updatedAt: Timestamp;
}
```

- `parentPhoneHash` là HMAC-SHA256 của phone canonical bằng pepper trong Secret Manager.
- Không lưu phone raw hoặc hash không pepper.
- Student inactive/ended vẫn có thể được tra cứu nếu policy source bật; V1 mặc định `enabled = true` cho hồ sơ hợp lệ có phone, trừ khi owner vô hiệu hóa.
- Đổi phone hoặc trạng thái tra cứu tăng `authzVersion`.

### 4.2. `portalSnapshots/{studentId}`

```ts
interface PortalSnapshotDocument {
  schemaVersion: 1;
  contractVersion: 'portal-v2-firestore';
  studentId: string;
  student: {
    code: string;
    name: string;
    className?: string;
    status: 'active' | 'inactive';
  };
  tuition: {
    status: 'paid' | 'due' | 'overdue' | 'needs_review' | 'not_due' | 'no_schedule' | 'not_started' | 'inactive';
    currentCycleIndex: number;
    doneSessions: number;
    targetSessions: number;
    collectionThreshold: number;
    outstandingCycleCount: number;
    outstandingAmount: number;
    lastPayment?: {
      date: string;
      amount: number;
    };
  };
  recentPayments: Array<{
    id: string;
    date: string;
    amount: number;
    method: 'cash' | 'bank';
    tuitionMonth?: string;
    adjusted: boolean;
  }>;
  attendanceSummary: {
    total: number;
    present: number;
    absent: number;
    excused: number;
    attendanceRate: number;
  };
  recentAttendance: Array<{
    sessionId: string;
    date: string;
    className: string;
    timeLabel?: string;
    status: 'present' | 'absent' | 'excused';
    publicContent?: string;
  }>;
  sourceMode: 'legacy-mirror' | 'firebase-native';
  sourceBatchId: string;
  sourceFingerprint: string;
  calculationVersion: string;
  generatedAt: Timestamp;
  sourceUpdatedAt: Timestamp;
  status: 'fresh' | 'stale' | 'error';
}
```

Giới hạn document:

- `recentPayments.length <= 8`;
- `recentAttendance.length <= 10`;
- không có phone, parent name, address, school, note nội bộ hoặc raw attendance/payment document;
- `publicContent` chỉ là nội dung buổi được whitelist/sanitize, có thể để trống;
- snapshot là derived cache, không là source of truth.

## 5. Tạo snapshot

### 5.1. Canonical input

Builder đọc đúng phạm vi của một học sinh:

- student canonical;
- active/historical enrollment cần cho trạng thái hiện tại;
- class schedule/tuition setting;
- tuition payments của học sinh;
- lesson sessions và attendance của học sinh;
- configuration/calculation versions.

Không dùng response hiện tại của frontend làm source. Logic ở `measures.ts` phải được tách/đóng gói thành pure domain module dùng chung hoặc được port kèm parity tests trước khi portal Firebase trả production.

### 5.2. Legacy mirror

Trong khi các miền phụ thuộc vẫn `LEGACY_ONLY`/`MIRROR_READ`:

- Scheduled server job chạy mỗi 5 phút.
- Job đọc snapshot nguồn có quyền hạn, không gọi public portal action cho từng học sinh.
- Canonical hash xác định hồ sơ thay đổi; chỉ ghi document thay đổi.
- Một full reconciliation chạy hằng ngày.
- Admin có privileged command `refreshPortalSnapshots` để refresh toàn bộ hoặc một student khi cần đối soát.
- Mỗi run có `batchId`, counts, checksum, rejected records và source timestamp.
- Browser không kích hoạt direct source sync để tránh enumeration/DoS.

Mục tiêu freshness khi còn legacy mirror: 95% snapshot không cũ quá 10 phút. UI hiển thị `generatedAt`. Snapshot quá 30 phút được đánh dấu stale; Function vẫn có thể trả với cờ stale nếu không có lỗi toàn vẹn, kèm thông báo “Dữ liệu cập nhật lúc…”. Snapshot quá 24 giờ hoặc status error không trả dữ liệu học phí; response public vẫn là lỗi chung.

### 5.3. Firebase-native

Khi source domains đã `FIREBASE_WRITE`, mutation liên quan đánh dấu snapshot stale trong transaction/outbox. Worker rebuild idempotent ngay sau đó; scheduled job vẫn là safety net. Không build snapshot trực tiếp trong browser.

## 6. Lookup contract

### 6.1. Request

```ts
interface PortalLookupRequest {
  contractVersion: 'portal-v2-firestore';
  requestId: string;
  studentCode: string;
  parentPhone: string;
}
```

Validation:

- request body size giới hạn;
- `studentCode` trim/uppercase, charset và length theo student ID policy;
- phone chỉ giữ digit theo canonical Vietnam phone helper, giữ số 0 đầu;
- field thừa bị bỏ hoặc reject theo runtime schema;
- `requestId` chỉ dùng trace/rate-limit, không tạo audit business transaction.

### 6.2. Success

```ts
interface PortalLookupResponse {
  ok: true;
  contractVersion: 'portal-v2-firestore';
  requestId: string;
  data: PortalStudentSnapshot;
  freshness: {
    generatedAt: string;
    stale: boolean;
  };
}
```

`PortalStudentSnapshot` là canonical DTO, map status code sang nhãn tiếng Việt tại UI.

### 6.3. Failure

Public response:

```json
{
  "ok": false,
  "contractVersion": "portal-v2-firestore",
  "errorCode": "PORTAL_LOOKUP_FAILED",
  "message": "Không tìm thấy thông tin phù hợp. Vui lòng kiểm tra mã học sinh và số điện thoại phụ huynh."
}
```

Các lỗi sau không phân biệt message/status theo cách giúp enumeration:

- student không tồn tại;
- wrong phone;
- lookup disabled;
- snapshot missing/error;
- App Check/rate limit ở public response.

Backend log nội bộ dùng reason code đã redact.

## 7. Security flow

Thứ tự Function bắt buộc:

1. Kiểm tra method/content length/origin.
2. Verify App Check.
3. Normalize input server-side.
4. Claim rate-limit counters bằng transaction.
5. Đọc lookup document theo exact student ID.
6. HMAC phone với environment pepper.
7. Constant-time compare.
8. Kiểm tra enabled/authz version.
9. Đọc snapshot cùng student ID.
10. Validate schema/freshness.
11. Trả DTO whitelist với `Cache-Control: no-store`.

Không ghi input raw vào log. IP chỉ dùng keyed hash rút gọn và TTL.

## 8. Rate limit

Ngưỡng ban đầu theo Gate B:

- 5 lần sai / student ID + IP hash / 15 phút;
- 20 lần sai / IP hash / 15 phút;
- 30 request / App Check/session context / 1 giờ;
- cooldown tăng dần khi lặp.

Success không xóa toàn bộ counter tức thời. Counter có TTL. Owner có dashboard tổng hợp nhưng không có màn xem phone/IP raw.

## 9. App Check và origins

- Portal dùng registration/site key riêng admin app.
- Dev dùng Emulator/debug token không commit.
- Staging chỉ cho staging/preview origins đã duyệt.
- Production chỉ cho portal production origins.
- Chạy monitor trước, sau đó enforce trước public cutover.
- App Check không thay HMAC hoặc rate limit.

Exact production hostname là environment configuration; phải được owner xác nhận và đăng ký trước staging release candidate, không hard-code trong source.

## 10. Cache và dữ liệu phía client

- Kết quả chỉ trong React memory.
- Không LocalStorage, IndexedDB, service-worker data cache hoặc Firestore persistence.
- Refresh/close/logout xóa result.
- Input phone không đưa vào URL/query string.
- Response `Cache-Control: no-store, private`.
- Vercel/CDN không cache Function response.
- Form có thể giữ giá trị trong component khi request lỗi nhưng không persist.

## 11. UI compatibility

Giữ bố cục/nghiệp vụ hiện tại:

- form mã học sinh + phone;
- trạng thái học phí hiện tại;
- tiến độ chu kỳ;
- số tiền cần thu;
- tối đa 8 phiếu gần đây;
- KPI chuyên cần và tối đa 10 buổi gần nhất;
- generated time/freshness.

Thay đổi bắt buộc:

- `ParentPortal.tsx` gọi repository/Function, không gọi `scriptUrl` GAS;
- frontend không tự tính lại tuition từ raw payments/attendance sau cutover;
- status và money dùng canonical DTO;
- thêm trạng thái maintenance/stale;
- không import admin Firebase Auth/repositories.

## 12. Mapping từ response GAS hiện tại

| GAS field | Portal DTO |
|---|---|
| `student.id` | `student.code` |
| `student.name` | `student.name` |
| `student.classId` | `student.className` |
| `student.status/startDate/endDate` | Input tính `student.status` và tuition state; không trả ngày nếu không cần UI |
| `tuitionAmount`, `tuitionCycle`, payments, attendance | Canonical tuition calculation → `tuition` |
| `payments[0..7]` | `recentPayments` whitelist |
| attendance aggregation | `attendanceSummary` |
| attendance `[0..9]` | `recentAttendance` whitelist |
| `generatedAt` | Firestore/server timestamp ISO |

Parity test chạy cùng fixture giữa response hiện tại và snapshot mới; chênh lệch money/status/count bằng 0 trước cutover.

## 13. Migration

### 13.1. Dry-run

Xuất report:

- tổng student source;
- số có phone hợp lệ;
- số lookup enabled/disabled;
- số snapshot built/rejected;
- count trạng thái tuition;
- tổng payment/public attendance refs dùng;
- phone HMAC generated count, không xuất hash;
- duplicate/invalid student IDs;
- source/canonical fingerprints;
- response parity sample.

### 13.2. Import order

1. Import/mirror dữ liệu nền cần thiết.
2. Tạo portal snapshots staging.
3. Tạo lookup HMAC bằng staging pepper.
4. Rules/Function tests.
5. Portal E2E staging.
6. Production snapshot và lookup batch.
7. Shadow compare.
8. Frontend portal cutover.

Pepper khác nhau giữa staging và production; không copy lookup hashes qua môi trường.

## 14. Shadow compare

Trong staging và cửa sổ production trước cutover:

- cùng input kiểm thử hợp lệ gọi legacy và Firebase qua công cụ owner-only;
- compare student code/name/class, tuition status/progress/amount, payment count/totals, attendance counts/recent IDs;
- không log input phone hoặc response payload;
- report chỉ có safe student ID, field path và canonical hashes;
- money/count mismatch = 0;
- generic failure parity test cho invalid inputs.

Không cho public browser dual-call hai backend.

## 15. Cutover

1. Portal Firebase backend/Rules/App Check deploy trước.
2. Portal snapshot production freshness < 10 phút, reconciliation sạch.
3. App Check enforce và rate limit smoke đạt.
4. Build portal mới dùng Firebase repository.
5. Deploy Vercel preview và E2E desktop/mobile.
6. Deploy portal production.
7. Xác minh portal bundle không import admin/GAS adapter.
8. Theo dõi latency/failure/rate-limit/freshness ít nhất 24 giờ.

Portal không cần khóa ghi app vì chỉ đọc. Nếu cutover trùng rental migration, thực hiện ở cửa sổ khác để giảm phạm vi sự cố.

## 16. Rollback

### Trước khi public cutover

- Giữ portal Vercel deployment hiện tại.
- Firebase snapshots có thể được giữ để debug; không ảnh hưởng source.

### Sau public cutover

- Ưu tiên rollback Vercel portal về deployment Firebase trước đã ổn định.
- Nếu Firebase backend nghiêm trọng và cần quay lại direct GAS portal, owner phải duyệt exception có thời hạn; GAS public action phải còn security controls tương ứng. Không tự fallback trong browser.
- Read model có thể rebuild từ source; không restore snapshot bằng tay nếu source còn đúng.
- HMAC/lookup corruption: disable lookup, rebuild bằng pepper hiện hành, reconcile rồi mở lại.

## 17. Observability

Theo dõi:

- request success/failure/rate-limited;
- App Check invalid;
- P50/P95 Function latency;
- snapshot age distribution;
- mirror batch duration/rejected/drift;
- reads per lookup;
- response schema/version mismatch;
- public availability.

Không theo dõi student/phone raw. P1 nếu trả nhầm hồ sơ; lập tức disable portal route và điều tra.

## 18. Test matrix

- valid/invalid student code;
- phone có `0`, `+84`, khoảng trắng, ký tự;
- wrong phone/nonexistent/disabled cùng public error;
- App Check missing/invalid;
- rate limit transaction/concurrency;
- HMAC environment isolation;
- stale/missing/error snapshot;
- snapshot max arrays/document size;
- tuition parity các trạng thái;
- attendance 3 trạng thái;
- no-store/no persistent cache;
- desktop/mobile;
- portal bundle dependency audit;
- staging config không truy cập production;
- scheduled mirror retry/idempotency;
- source change khi batch đang chạy;
- security Rules direct read/write denial.

## 19. Acceptance Gate

Portal chỉ được production cutover khi:

- contract `portal-v2-firestore` đạt;
- App Check enforce, rate limit và generic failure đạt;
- direct Firestore portal read/write đều deny;
- lookup HMAC không chứa phone raw;
- snapshot parity money/status/count = 0;
- freshness 95% <= 10 phút trong mirror mode;
- UI không tự tính tuition từ raw data;
- portal bundle không import admin/GAS;
- E2E desktop/mobile và security negative tests đạt;
- rollback deployment đã thử;
- owner duyệt go-live.
