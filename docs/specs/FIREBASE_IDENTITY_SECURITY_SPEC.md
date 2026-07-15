# Firebase Identity and Security Spec

**Decision ID:** `FB-B-SECURITY-001`

**Phạm vi:** Authentication, authorization, IAM, Security Rules, App Check, Parent Portal, PII, cache và threat controls

## 1. Security objectives

- Chỉ hai tài khoản Google được phép vào admin app V1.
- Đăng nhập Google thành công chưa đồng nghĩa có quyền app.
- Client không trực tiếp ghi business collections.
- Mọi mutation critical xác thực actor, quyền, request ID và version trên server.
- Parent Portal không thể liệt kê học sinh hoặc đọc Firestore trực tiếp.
- CCCD và dữ liệu định danh nhạy cảm không đi qua list query thông thường.
- Cache persistent chỉ dùng sau khi admin được xác thực trên thiết bị cá nhân.
- Mọi thay đổi quyền và dữ liệu critical có audit.
- Không secret nào nằm trong frontend/Git.

## 2. Actors và trust boundaries

| Actor | Authentication | Quyền |
|---|---|---|
| App owner | Google Auth + allowlist + custom claims | Toàn bộ nghiệp vụ, quản trị user/routing |
| App admin | Google Auth + allowlist + custom claims | Toàn bộ nghiệp vụ, không quản trị IAM/routing cấp hệ thống |
| Parent/student visitor | Không có account V1; App Check context | Chỉ gọi portal lookup Function |
| Cloud Function | Service identity + IAM | Admin SDK trong đúng project |
| Scheduled job | Dedicated service identity | Chỉ job được cấu hình |
| Migration operator | Owner-authenticated ADC/controlled function | Import theo batch và thời gian giới hạn |
| CI deploy identity | Workload identity/service identity | Deploy Rules/Indexes/Functions theo môi trường |

Trust boundaries:

```text
Browser admin ----- Auth/App Check ----- Firebase
Browser portal ---- App Check ---------- Portal Function
Functions --------- Admin SDK ---------- Firestore/Auth
CI ---------------- IAM ---------------- Deploy surface
Migration tool ---- short-lived auth ---- staging/prod
```

## 3. Firebase project IAM và app authorization

Đây là hai lớp độc lập.

### 3.1 Project IAM

- Tài khoản chính của chủ trung tâm là project owner/billing administrator.
- Tài khoản admin ứng dụng không cần project Owner/Editor mặc định.
- Nếu cần khả năng phục hồi quản trị, cấp role Firebase Viewer hoặc role tối thiểu sau decision riêng; không cấp Owner chỉ vì người đó là app admin.
- CI dùng identity riêng, không dùng refresh token của owner.
- Không tạo service-account key dài hạn nếu Workload Identity/ADC đáp ứng.

### 3.2 App authorization

Custom claims tối thiểu:

```ts
interface AppClaims {
  appAccess: true;
  role: 'owner' | 'admin';
  authzVersion: number;
}
```

`users/{uid}`:

```ts
interface AppUser {
  uid: string;
  emailLower: string;
  displayName: string;
  role: 'owner' | 'admin';
  status: 'active' | 'disabled';
  authzVersion: number;
  createdAt: Timestamp;
  createdBy: string;
  updatedAt: Timestamp;
  updatedBy: string;
  lastLoginAt?: Timestamp;
}
```

Email thật chỉ đi vào Auth/user document production, không commit vào spec, fixture hoặc source code.

## 4. Bootstrap hai tài khoản

### 4.1 Owner bootstrap

1. Owner đăng nhập Google lần đầu.
2. Auth user được tạo nhưng chưa có app access.
3. One-time bootstrap tool chạy bằng project owner ADC, so khớp email với `BOOTSTRAP_OWNER_EMAIL` nằm trong secret/local secure input.
4. Tool tạo `users/{uid}`, set custom claims owner và ghi audit.
5. Bootstrap flag được khóa vĩnh viễn sau thành công.

Không có public Function “make me owner”.

### 4.2 Admin invitation

1. Owner nhập email admin trong màn quản trị hoặc controlled CLI.
2. Server tạo pending allowlist record.
3. Admin đăng nhập Google đúng email.
4. Server liên kết UID, set claims admin và audit.
5. Pending invite hết hạn nếu không dùng.

V1 có thể dùng controlled CLI thay UI invite vì chỉ có hai người dùng. Dù dùng cách nào, email không hard-code trong bundle.

### 4.3 Disable/revoke

Khi disable user:

- cập nhật `users.status=disabled`;
- disable Firebase Auth user;
- tăng `authzVersion`;
- revoke refresh tokens;
- ghi audit;
- client đang mở phải khóa mutation khi token refresh/command bị từ chối.

## 5. Session policy

- Google Sign-In là provider duy nhất cho admin V1.
- Không bật Email/Password, Phone Auth hoặc anonymous Auth cho admin.
- UI không lưu ID token trong LocalStorage thủ công.
- Dùng Firebase Auth persistence chuẩn; thiết bị được xác nhận là thiết bị cá nhân.
- Mutation critical có thể yêu cầu recent authentication nếu phiên quá cũ hoặc action đặc biệt nhạy cảm.
- Khi logout: unsubscribe listeners, clear repository cache, clear Firestore persistence nếu kiến trúc SDK cho phép an toàn, xóa dữ liệu UI theo UID/project.
- Không dùng query string/localStorage để đổi role hoặc environment.

## 6. Authorization model

### 6.1 Owner và admin

| Capability | Owner | Admin |
|---|---:|---:|
| Đọc toàn bộ dữ liệu nghiệp vụ | Có | Có |
| CRUD học sinh/lớp/giáo viên | Có | Có |
| Ghi buổi/điểm danh | Có | Có |
| Nhập/chốt/mở điểm | Có | Có |
| Thu/hủy/điều chỉnh tài chính | Có | Có |
| Quản lý thuê phòng | Có | Có |
| Xem hồ sơ thuê nhạy cảm | Có | Có |
| Thay đổi app users/role | Có | Không |
| Thay đổi backend routing | Có | Không |
| Chạy migration/repair production | Có, qua runbook | Không |
| Quản trị Firebase project/billing | IAM riêng | Không mặc định |

### 6.2 Server enforcement

Mọi Function dùng chung middleware:

```text
verify Firebase ID token
verify App Check where applicable
verify appAccess claim
verify role
verify user not disabled/authzVersion when critical
validate input schema
check requestId/version/invariants
execute transaction
write audit
return stable envelope
```

Admin SDK bypass Security Rules nên Function không được dựa vào Rules để kiểm tra quyền.

## 7. Client read/write policy

### 7.1 Client reads

Admin được đọc trực tiếp các collection cần cho UI nếu Rules cho phép và query đúng phạm vi.

Restricted documents như private identity, idempotency, migration, full audit payload không cho client direct read; dùng privileged Function/detail endpoint khi cần.

### 7.2 Client writes

V1 mặc định:

- deny direct client writes vào business collections;
- mọi create/update/delete qua Cloud Functions;
- client chỉ được ghi dữ liệu không nghiệp vụ nếu được duyệt riêng, ví dụ user UI preference giới hạn field.

Điều này giảm logic Rules phức tạp và bảo đảm audit/idempotency cho app chỉ có hai người dùng.

## 8. Security Rules design

Pseudo helpers:

```text
isSignedIn()
hasAppAccess()
isOwner()
isAdminOrOwner()
isSelf(uid)
isAllowedQueryShape()
```

Collection matrix:

| Collection | Owner/Admin read | Client write | Portal read | Server |
|---|---:|---:|---:|---:|
| `users` | Own profile; owner list | Không | Không | Full |
| `students` | Có | Không | Không | Full |
| `classes` | Có | Không | Không | Full |
| `teachers` | Có | Không | Không | Full |
| `enrollments` | Có | Không | Không | Full |
| `lessonSessions`/attendance | Có | Không | Không | Full |
| `assessments`/scores | Có | Không | Không | Full |
| `tuitionAccounts`/cycles | Có | Không | Không | Full |
| `payments`/`expenses` | Có | Không | Không | Full |
| `rentalSlots`/periods/payments | Có | Không | Không | Full |
| `rentalPrivateProfiles` | Không direct | Không | Không | Full |
| `monthlySummaries` | Có | Không | Không | Full |
| `settings` | Có theo field | Không | Không | Full |
| `auditLogs` | Không direct mặc định | Không | Không | Full |
| `idempotencyKeys` | Không | Không | Không | Full |
| `migrationBatches` | Owner qua Function | Không | Không | Full |
| `portalLookups` | Không | Không | Không | Full |
| `portalSnapshots` | Không direct | Không | Không | Full |

Rules phải kiểm soát query, không chỉ document access. Query không đúng filter/limit được từ chối nếu có thể làm lộ collection rộng.

## 9. App Check

### 9.1 Admin app

- Đăng ký admin Vercel domain và preview domains được duyệt.
- Bật monitor mode trước enforcement.
- Local/emulator dùng debug token không commit.
- Sau khi metric xác nhận client hợp lệ, enforce cho callable Functions và Firestore web access.

### 9.2 Parent Portal

- Registration và site key riêng với admin app.
- Enforce App Check trên portal Function sau monitor.
- App Check không thay thế rate limit hoặc lookup credential.
- Request thiếu/invalid token trả error chung, không tiết lộ rule.

## 10. Parent Portal security

### 10.1 Public flow

```text
Input MaHS + parent phone
  -> normalize locally for UX only
  -> portalLookupStudent Function
  -> verify App Check
  -> rate-limit
  -> normalize server-side
  -> read portal lookup record by studentId
  -> HMAC input phone with server pepper
  -> constant-time compare stored hash
  -> assemble minimal response server-side
  -> return generic success/failure
```

### 10.2 Lookup record

`portalLookups/{studentId}` server-only:

```ts
{
  studentId: string;
  parentPhoneHash: string; // HMAC-SHA256 with secret pepper
  enabled: boolean;
  authzVersion: number;
  updatedAt: Timestamp;
}
```

Không dùng hash không có pepper vì không gian số điện thoại nhỏ và dễ brute force offline.

### 10.3 Minimal response

Được trả:

- mã/tên học sinh;
- lớp hiện tại cần hiển thị;
- trạng thái và tiến độ học phí đã duyệt public;
- phiếu thu gần đây với amount/date/method public-safe;
- tổng quan điểm danh và 10 buổi gần nhất;
- thời điểm dữ liệu được tạo.

Không trả:

- số điện thoại;
- địa chỉ;
- trường học nếu không cần;
- ghi chú nội bộ;
- thông tin học sinh khác;
- roster/lớp khác;
- raw payment metadata/audit;
- CCCD;
- Firestore document path.

### 10.4 Rate limit

Ngưỡng khởi đầu, có thể điều chỉnh dựa trên metric nhưng không được tắt:

```text
5 lần sai cho cùng studentId + IP hash trong 15 phút
20 lần sai cho cùng IP hash trong 15 phút
30 request tổng cho cùng App Check/session context trong 1 giờ
cooldown tăng dần khi lặp thất bại
```

IP chỉ lưu dạng keyed hash rút gọn, không log raw lâu dài. Rate-limit document có TTL/cleanup. Response failure luôn chung; 404 và sai phone không phân biệt.

### 10.5 Portal cache

- Result chỉ ở React memory.
- Không LocalStorage, IndexedDB persistent cache hoặc Firestore persistence.
- Refresh/close xóa result.
- Response có `Cache-Control: no-store`.
- Không ghi input phone vào analytics/log/error tracking.

## 11. PII classification

| Cấp | Ví dụ | Chính sách |
|---|---|---|
| Public-safe | Tên trung tâm, hotline công khai | Có thể ở portal shell |
| Internal | Tên HS, lớp, lịch học | Admin authenticated only |
| Restricted | Phone, địa chỉ, học phí, điểm, nhận xét | Admin only; không log raw |
| Highly restricted | CCCD, ngày cấp, secret, token | Server-only document/secret store |

### 11.1 Rental private profile

CCCD/ngày cấp không đặt trong `rentalSlots`. Dùng:

```text
rentalPrivateProfiles/{profileId}
  legalName
  identityNumber
  identityIssuedDate
  identityNote
  createdAt/updatedAt/audit refs
```

List rental slots chỉ chứa tên liên hệ và phone cần vận hành. Detail nhạy cảm tải qua privileged Function, không cache persistent.

## 12. Input validation

- Server validate mọi field; TypeScript type không phải security boundary.
- ID chỉ cho charset/length được định nghĩa trong Data Model Spec.
- Phone normalize digits, giữ country/local rules explicit.
- Money integer VND, giới hạn hợp lý và không âm trừ adjustment type được phép.
- Date/time parse bằng shared business-time helpers.
- Text trim, giới hạn length; không render HTML từ note.
- Unknown field ở critical command bị từ chối hoặc strip theo schema policy đã định; không spread payload vào Firestore.

## 13. Replay, conflict và CSRF-style controls

- Callable/HTTP mutation cần Auth + App Check + `requestId`.
- `requestId` ràng buộc actor, action và payload hash.
- Version/updatedAt guard cho entity sửa.
- Không dùng GET cho mutation.
- Authorized origins kiểm tra với HTTP portal/admin endpoints.
- Timeout không cho phép client tự phát request ID mới trước khi query trạng thái request cũ.

## 14. Logging và redaction

Không log:

- ID token/App Check token;
- raw phone/CCCD/address;
- secret/pepper;
- full request body finance;
- parent portal credentials;
- Firebase config kèm dữ liệu không liên quan.

Log cho command:

```text
requestId
actorUid
role
action
entityType/entityId
resultCode
durationMs
correlationId
environment
```

Audit `before/after` phải redact restricted fields hoặc chỉ lưu field diff được duyệt.

## 15. Threat model và controls

| Threat | Control chính |
|---|---|
| Người ngoài đăng nhập Google | Allowlist + custom claims + deny-by-default Rules |
| Admin tự nâng quyền | Deny user/claim writes; owner-only Function |
| Token bị lấy | Auth persistence chuẩn, revoke, App Check, recent-auth critical actions |
| Portal enumeration | HMAC phone, generic error, rate limit, App Check, no direct Firestore |
| Duplicate payment do retry | Idempotency key + transaction |
| Stale client overwrite | Expected version/fingerprint |
| Cross-environment write | Project-specific config, CI gates, environment banner/test |
| Service account leak | No long-lived keys; ADC/Workload Identity; secret scanning |
| PII in cache/log | Classification, redaction, portal no-store, logout cleanup |
| Rules bypass by Functions | Shared server authorization middleware |
| Malicious note/HTML | Length/schema validation, text rendering only |

## 16. Retention

- Business/financial source records: không TTL tự động trong V1; retention theo quyết định vận hành/pháp lý riêng.
- Audit business logs: mục tiêu tối thiểu 24 tháng, sau đó archive policy riêng.
- Security/rate-limit logs: 90–180 ngày tùy loại; rate-limit counters TTL ngắn.
- Idempotency keys: giữ đủ cửa sổ retry/audit theo Migration/Contract Spec; TTL không được xóa trước khi command còn có thể retry.
- Portal result: không lưu client; server chỉ log metadata đã redact.

## 17. Security acceptance

- Chỉ hai allowlisted Google users truy cập admin.
- Admin sign-in không cấp project IAM.
- Client direct writes business collections đều bị từ chối trong Rules tests.
- Disabled user mất quyền và token bị revoke.
- Owner-only actions từ admin trả `FORBIDDEN`.
- Parent Portal không có Firestore read path.
- Portal sai ID và sai phone có response không phân biệt.
- Rate limit và App Check có tests.
- CCCD không xuất hiện trong slot list/query/cache/log.
- Không secret/real email trong Git fixtures/spec source.
- Mọi critical Function dùng common authorization middleware và audit.
