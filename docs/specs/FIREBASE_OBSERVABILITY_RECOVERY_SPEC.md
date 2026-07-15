# Firebase Observability & Recovery Spec

**Sản phẩm:** Lớp Toán NK

**Gate:** B — Thiết kế hệ thống

**Trạng thái:** Đặc tả trước triển khai; chưa tạo Firebase project, chưa cấu hình cloud

**Nguồn quyết định:** `FIREBASE_MIGRATION_SPEC_V1.md`, `FIREBASE_FOUNDATION_SPEC.md`, `FIREBASE_IDENTITY_SECURITY_SPEC.md`, `FIREBASE_CONTRACT_REPOSITORY_SPEC.md`, `FIREBASE_MIGRATION_TOOLING_SPEC.md`

## 1. Mục tiêu

Thiết kế khả năng quan sát và phục hồi để:

- không mất hoặc ghi trùng giao dịch đã được hệ thống xác nhận;
- phát hiện sớm lỗi contract, lỗi phân quyền, sai lệch dữ liệu và tăng chi phí bất thường;
- phân biệt lỗi trình duyệt, Functions, Firestore, migration và dữ liệu nghiệp vụ;
- đưa app về trạng thái an toàn trong tối đa 2 giờ khi có sự cố nghiêm trọng;
- lưu đủ bằng chứng để đối soát với snapshot và Google Sheets;
- không ghi dữ liệu nhạy cảm vào log.

## 2. Phạm vi và không thuộc phạm vi

### 2.1. Trong phạm vi

- Admin app, Parent Portal, Cloud Functions và Firestore.
- Pipeline snapshot/import/reconciliation.
- Theo dõi contract, lệnh ghi, read model, cache và routing theo miền.
- Backup hằng ngày, Point-in-Time Recovery (PITR), export kiểm toán và diễn tập restore.
- Runbook incident, chế độ bảo trì/chỉ đọc, rollback ứng dụng và khôi phục dữ liệu.
- Theo dõi chi phí Firebase/Vercel liên quan đến V1.

### 2.2. Không thuộc phạm vi

- Mua công cụ APM bên thứ ba trong V1.
- Thiết kế multi-region active-active.
- Tự động sửa dữ liệu production khi phát hiện lệch.
- Gửi PII production vào công cụ phân tích hành vi.
- Tự tắt billing hoặc backend khi vượt ngân sách.

## 3. Mô hình trách nhiệm

| Vai trò | Trách nhiệm vận hành |
|---|---|
| Owner | Nhận cảnh báo nghiêm trọng, duyệt restore/rollback dữ liệu, quản lý cloud/IAM/billing, quyết định kết thúc incident |
| Admin | Xác nhận tác động nghiệp vụ, ngừng thao tác khi app cảnh báo, hỗ trợ đối soát; không tự thay Rules, backup hoặc routing cloud |
| Hệ thống | Ghi log có cấu trúc, audit mutation, chống lặp, đo health, phát hiện drift và khóa ghi khi contract không an toàn |

Owner và admin đều được thao tác nghiệp vụ. Quyền vận hành cloud và phục hồi dữ liệu chỉ dành cho owner hoặc tài khoản kỹ thuật được owner cấp tạm thời theo nguyên tắc tối thiểu.

## 4. Các lớp quan sát

### 4.1. Trình duyệt admin

Ghi nhận các sự kiện kỹ thuật tối thiểu:

- khởi tạo app và phiên bản frontend;
- trạng thái Google Auth/App Check;
- domain route đang dùng;
- thời gian tải read model;
- cache hit/miss/stale;
- command bắt đầu/thành công/thất bại;
- lỗi contract/version mismatch;
- chuyển sang maintenance/read-only;
- lỗi không bắt được bởi UI boundary.

Không ghi nội dung điểm, số tiền chi tiết, số điện thoại, CCCD, token, request payload đầy đủ hoặc dữ liệu Parent Portal.

Client log chỉ phục vụ chẩn đoán cục bộ và gửi lỗi đã sanitize. Lệnh nghiệp vụ không được coi là thành công từ log client; nguồn xác nhận là response backend kèm `commandId`, `auditId` và trạng thái commit.

### 4.2. Parent Portal

Chỉ đo:

- số request theo outcome tổng hợp;
- latency;
- tỷ lệ App Check hợp lệ;
- rate-limit/rejected lookup;
- lỗi backend theo mã chung.

Không log mã học sinh, số điện thoại, HMAC lookup, document ID trả về hoặc nội dung hồ sơ. Không dùng persistent cache cho dữ liệu portal.

### 4.3. Cloud Functions

Mọi Function ghi log có cấu trúc cho:

- `request_received`;
- `auth_decision`;
- `validation_result`;
- `idempotency_decision`;
- `transaction_committed` hoặc `transaction_failed`;
- `response_sent`;
- `reconciliation_result`;
- `scheduled_job_result`.

Một request phải dùng cùng `traceId`; một lệnh ghi phải có `commandId`; một mutation thành công phải có `auditId`. Không log request body thô.

### 4.4. Firestore và hạ tầng

Theo dõi tối thiểu:

- số document read/write/delete;
- số listener và read do listener;
- Functions invocation, error, duration, cold start và retry;
- lỗi Rules/Auth/App Check;
- dung lượng Firestore, backup, PITR và export;
- network egress;
- index build/error;
- quota/rate-limit;
- Vercel deployment/error/latency cho hai bundle admin và portal.

### 4.5. Nghiệp vụ và đối soát

Đây là lớp bắt buộc, tách khỏi health kỹ thuật:

- giao dịch thu/chi theo `commandId` phải có đúng một audit record;
- tổng tiền nguồn bằng tổng payment/expense đích trong cùng phạm vi;
- số suất thuê, kỳ tháng, phiếu thu và số buổi hợp lệ khớp reconciliation spec;
- roster, enrollment, session, assessment và score không vi phạm invariant;
- summary khớp phép tính lại từ source documents;
- domain ở `SHADOW_COMPARE` có drift report theo batch/window.

Job phát hiện sai lệch chỉ ghi báo cáo và cảnh báo; không tự sửa production.

## 5. Chuẩn log có cấu trúc

Mỗi log backend dùng JSON với các trường:

```text
timestamp             server timestamp
severity              DEBUG | INFO | WARNING | ERROR | CRITICAL
environment           dev | staging | prod
service               admin | portal | function | migration | reconciliation
releaseId             mã release backend/frontend/tool
contractVersion       phiên bản contract
schemaVersion         phiên bản schema liên quan
eventName              tên sự kiện chuẩn
traceId               định danh chuỗi xử lý
commandId             nullable, bắt buộc với mutation
auditId               nullable, có sau commit
domain                rental | portal | scores | operations | finance | ...
operation             action/command/query chuẩn
actorType             owner | admin | portal | system | migration
actorIdHash           hash ổn định; không dùng email/UID thô ở log xuất ngoài
routeState            trạng thái route miền tại thời điểm xử lý
durationMs            thời gian xử lý
outcome               success | rejected | failed | duplicate | degraded
errorCode             mã lỗi contract, nullable
retryCount            số lần retry
documentCount         số document ảnh hưởng, không kèm nội dung
metadata              allowlist các thuộc tính không nhạy cảm
```

Quy tắc:

- dùng server timestamp;
- không đưa secret, token, email, số điện thoại, CCCD, nhận xét học sinh hoặc payload nghiệp vụ vào log;
- stack trace chỉ ở log hạn chế quyền, vẫn phải redact biến nhạy cảm;
- error message hiển thị người dùng không thay thế `errorCode`;
- không dựa vào log để tái tạo giao dịch; audit/idempotency collection mới là bằng chứng bền vững.

## 6. Audit trail và idempotency

### 6.1. Audit record

Mỗi mutation nghiệp vụ thành công ghi một audit record bất biến trong cùng transaction khi khả thi, gồm:

- `auditId`, `commandId`, `domain`, `operation`;
- actor UID và role nội bộ;
- entity type/ID;
- phiên bản trước/sau;
- danh sách field thay đổi đã redact;
- server timestamp;
- release/contract/schema version;
- reason bắt buộc với thao tác nhạy cảm như xóa, mở lại/chốt điểm, hủy kỳ, sửa giao dịch.

Không lưu toàn bộ CCCD hoặc số điện thoại vào diff audit. Với field nhạy cảm chỉ ghi “changed” và hash kiểm tra nếu thật sự cần đối soát.

### 6.2. Idempotency record

- Mọi command ghi từ client có UUID `commandId` tạo trước khi gửi.
- Backend transaction kiểm tra `idempotencyKeys/{commandId}`.
- Cùng command + cùng canonical payload trả lại kết quả đã commit.
- Cùng command + payload khác bị từ chối bằng `IDEMPOTENCY_CONFLICT`.
- Timeout phía client không cho phép tạo command mới khi chưa truy vấn trạng thái command cũ.
- Record giữ tối thiểu lâu hơn cửa sổ retry/offline; thời hạn chi tiết được khóa ở Gate C theo miền, nhưng giao dịch tài chính không được dọn trước thời hạn audit tài chính.

Đây là cơ chế chính đáp ứng RPO 0 ở tầng giao dịch đã được xác nhận, không phải backup.

## 7. Chỉ số, SLI và mục tiêu vận hành

### 7.1. SLI bắt buộc

| Nhóm | Chỉ số |
|---|---|
| Khả dụng | Tỷ lệ query/command thành công không tính lỗi validation đúng |
| Độ trễ | P50/P95/P99 theo query/command và theo domain |
| Chính xác | Số idempotency conflict, duplicate audit, orphan audit, summary drift |
| Migration | Snapshot age, batch progress, rejected rows, checksum mismatch, source-target drift |
| Bảo mật | Auth deny, App Check reject, portal rate-limit, allowlist reject, Rules deny bất thường |
| Chi phí | Reads/writes/deletes, Function invocation/duration, storage/backup/PITR, egress |
| Trải nghiệm | Cache hit, stale read, read-only sessions, contract mismatch, frontend error |

### 7.2. Mục tiêu V1

- Mutation đã trả `committed`: 100% có idempotency record và audit record.
- Duplicate business transaction do retry: 0.
- Critical reconciliation drift chưa được owner xác nhận: 0 trước cutover và trước mỗi release mở ghi.
- P95 query nội bộ sau warm cache: tối đa 2 giây ở kết nối bình thường.
- P95 command thông thường: tối đa 3 giây, không tính export/import batch.
- Parent Portal P95 server response: tối đa 3 giây ở tải vận hành dự kiến.
- Scheduled integrity job thành công mỗi ngày; chậm quá 24 giờ phải cảnh báo.
- Backup gần nhất không quá 26 giờ; restore drill không quá 90 ngày.
- Incident nghiêm trọng: khôi phục dịch vụ an toàn hoặc rollback trong 2 giờ.

Đây là mục tiêu vận hành ban đầu, không phải cam kết thương mại. Sau pilot Thuê phòng, số liệu thật được dùng để điều chỉnh ngưỡng nhưng không được hạ yêu cầu toàn vẹn giao dịch.

## 8. Dashboard tối thiểu

### 8.1. System Health

- request/command theo outcome;
- P50/P95 latency;
- Functions errors/retries;
- Rules/Auth/App Check rejects;
- version distribution;
- số phiên maintenance/read-only.

### 8.2. Data Integrity

- command committed so với audit/idempotency;
- duplicate/orphan count;
- reconciliation theo domain;
- summary drift;
- snapshot/import batch status;
- lần chạy integrity job gần nhất.

### 8.3. Security & Portal

- login allowlist reject;
- owner/admin access anomaly;
- App Check invalid;
- portal lookup success/not-found/rate-limited dạng tổng hợp;
- rate-limit hot key theo hash, chỉ người có quyền vận hành xem.

### 8.4. Cost & Capacity

- Firestore reads/writes/listeners theo ngày và theo route/domain;
- Functions invocation/duration/cold start;
- storage, backups, PITR, exports;
- egress;
- chi phí thực tế so với ngân sách tháng và dự báo.

## 9. Mức cảnh báo

| Mức | Ví dụ | Kênh và thời gian phản ứng |
|---|---|---|
| P0 | Có bằng chứng mất/ghi trùng giao dịch; lộ dữ liệu; ghi sai diện rộng | Cảnh báo ngay; khóa ghi miền bị ảnh hưởng; owner xử lý tức thời; mục tiêu phục hồi ≤ 2 giờ |
| P1 | Command lỗi hàng loạt; Rules khóa nhầm; reconciliation drift nghiêm trọng; portal lộ sai hồ sơ | Cảnh báo ngay; chuyển read-only/rollback trong 30 phút nếu chưa xác định nguyên nhân |
| P2 | P95 vượt ngưỡng kéo dài; scheduled job trễ; backup > 26 giờ; chi phí tăng bất thường | Owner kiểm tra trong ngày |
| P3 | Cache hit thấp; warning đơn lẻ; index/capacity dự báo | Xử lý trong chu kỳ bảo trì tiếp theo |

Một alert phải chứa environment, service, releaseId, domain, errorCode, thời điểm bắt đầu, dashboard/runbook tương ứng; không chứa PII.

## 10. Ngân sách và kiểm soát chi phí

### 10.1. Nguyên tắc

- Bật billing budget và nhiều ngưỡng cảnh báo theo phần trăm ngân sách và dự báo.
- Theo dõi riêng production, staging và dev.
- Gắn nhãn project/service/domain khi nền tảng cho phép.
- Query/listener phải có giới hạn; không tải toàn bộ collection để dựng màn hình.
- Summary/read model được dùng cho dashboard thay vì quét giao dịch.
- Portal không cho phép query tùy ý.

### 10.2. Hành động khi tăng chi phí

1. Xác định service/domain/release gây tăng.
2. Kiểm tra listener lặp, retry storm, query thiếu index, scheduled job hoặc traffic portal.
3. Nếu có rủi ro dữ liệu, chuyển miền sang read-only trước.
4. Rollback release hoặc tắt route gây lỗi theo runbook.
5. Không xóa dữ liệu, tắt billing hoặc vô hiệu hóa backup để giảm chi phí trong incident.

Budget alert không phải hard cap. Tự tắt backend khi vượt ngân sách bị cấm vì có thể làm gián đoạn commit và che khuất trạng thái giao dịch.

## 11. Backup, PITR và export kiểm toán

### 11.1. Production

Ngay khi pilot Thuê phòng bắt đầu ghi production:

- bật lịch backup Firestore hằng ngày;
- bật PITR với thời hạn do dịch vụ hỗ trợ tại thời điểm cấu hình;
- xác minh backup job, quyền restore và vị trí dữ liệu;
- giữ ít nhất một export định kỳ phục vụ kiểm toán ngoài cơ chế backup vận hành;
- ghi manifest cho mỗi export: project, database, thời điểm, schema version, collection scope, checksum và người thực hiện.

Không giả định backup/PITR tự động có thể phục hồi từng document vào cùng production mà không thử nghiệm. Cơ chế restore thật phải được xác minh ở staging trước cutover.

### 11.2. Snapshot nguồn

Snapshot Google Sheets/GAS trước migration được giữ độc lập với Firestore backup. Snapshot là bằng chứng nguồn cho migration; backup Firestore là bằng chứng trạng thái đích. Không dùng một loại thay thế loại còn lại.

### 11.3. Diễn tập restore

- Khôi phục vào project/database staging cô lập.
- Chạy schema validation, checksum và reconciliation.
- Không cho staging Function gửi thông báo hoặc ghi ngược production.
- Ghi thời gian phát hiện, bắt đầu restore, hoàn tất restore và hoàn tất đối soát.
- Thực hiện trước pilot production và tối thiểu mỗi 90 ngày sau đó.

## 12. RPO, RTO và trạng thái an toàn

### 12.1. RPO

- Giao dịch đã trả xác nhận commit: RPO 0 ở tầng nghiệp vụ nhờ transaction, idempotency và audit.
- Dữ liệu chưa gửi hoặc chỉ còn trong form/cache trình duyệt không được coi là giao dịch đã xác nhận.
- Khi client timeout, UI phải hiển thị “đang xác minh”, truy vấn `commandId`, không báo thất bại rồi cho tạo lệnh mới ngay.

### 12.2. RTO

Mục tiêu từ lúc xác nhận P0/P1 đến khi có dịch vụ an toàn hoặc rollback: tối đa 2 giờ.

“Dịch vụ an toàn” có thể là:

- frontend cũ + backend tương thích;
- Firebase read-only;
- route miền về nguồn legacy read-only;
- trang bảo trì với dữ liệu cache đã đánh dấu thời điểm;
- restore đã đối soát và mở ghi có kiểm soát.

Không mở ghi chỉ để đạt RTO nếu chưa chứng minh toàn vẹn.

### 12.3. Chế độ bảo trì/chỉ đọc

Config định tuyến có `maintenanceMode`, `writeEnabled`, `minimumClientVersion` và thông báo người dùng. Khi contract, Rules, reconciliation hoặc backend không an toàn:

- khóa nút mutation;
- giữ query/cache khi an toàn;
- hiển thị thời điểm dữ liệu;
- không fallback ngầm sang GAS để ghi;
- lưu command chưa gửi ở trạng thái cục bộ rõ ràng, không tự replay nếu chưa được phép.

## 13. Runbook sự cố

### 13.1. Quy trình chung

1. Phát hiện và gán P0–P3.
2. Ghi incident ID, thời điểm, release, domain, triệu chứng.
3. Chặn lan rộng: khóa ghi route/domain hoặc bật maintenance.
4. Bảo toàn bằng chứng: log, audit, command, backup, snapshot; không sửa trực tiếp.
5. Xác định phạm vi dữ liệu và người dùng bị ảnh hưởng.
6. Chọn rollback ứng dụng, rollback route hoặc restore dữ liệu.
7. Chạy smoke + reconciliation bắt buộc.
8. Owner duyệt mở ghi.
9. Theo dõi tăng cường tối thiểu 24 giờ.
10. Viết post-incident và action phòng ngừa.

### 13.2. Frontend release lỗi

- Dừng quảng bá/cutover release.
- Khóa mutation nếu client có thể gửi contract sai.
- Rollback Vercel về deployment đã kiểm chứng.
- Xác minh `minimumClientVersion`, smoke query/command và không có command treo.

### 13.3. Functions release lỗi

- Khóa write route bị ảnh hưởng.
- Kiểm tra idempotency cho các request timeout.
- Rollback Functions/config về release tương thích.
- Không replay hàng loạt nếu chưa truy vấn từng `commandId`.

### 13.4. Rules quá chặt hoặc lộ quyền

- Nếu quá chặt: giữ read-only, sửa Rules qua release có Rules tests.
- Nếu nghi lộ quyền: khóa client access/route, bảo toàn access log, thu hồi session khi cần, đánh giá phạm vi dữ liệu.
- Không mở Rules tạm thành “allow all”.

### 13.5. Hỏng hoặc ghi sai dữ liệu

- Khóa ghi collection/domain liên quan.
- Xác định time window bằng audit/releaseId.
- Ưu tiên sửa bù bằng command có audit khi phạm vi nhỏ và xác định chắc chắn.
- Restore vào staging để so sánh trước khi restore production.
- Mọi thay đổi phục hồi phải có incident/batch ID và reconciliation trước/sau.

### 13.6. Service/region outage

- Chuyển app sang maintenance/read-only với cache có timestamp.
- Không chuyển write sang nguồn thứ hai nếu không có replication/transaction đã thiết kế.
- Theo dõi trạng thái nền tảng và chỉ replay command sau khi kiểm tra idempotency.

### 13.7. Account/owner lockout

- Dùng quy trình khôi phục Google/Firebase đã chuẩn bị ngoài app.
- Duy trì tối thiểu hai tài khoản cloud có MFA, trong đó một tài khoản break-glass được bảo quản an toàn.
- Break-glass không dùng hằng ngày, mọi lần dùng phải ghi incident.

### 13.8. Migration drift

- Dừng batch/cutover.
- Giữ snapshot và staging import hiện tại.
- Xuất bảng mismatch; không tự sửa nguồn.
- Sửa transformer hoặc mapping, tạo batch mới, chạy lại từ snapshot bất biến.

## 14. Retention và quyền truy cập

| Dữ liệu | Chính sách V1 |
|---|---|
| Cloud operational logs | Giữ theo thời hạn đủ điều tra và kiểm soát chi phí; log debug ngắn hơn log lỗi |
| Audit nghiệp vụ | Không xóa tự động trong V1 |
| Idempotency | Theo miền; giao dịch tài chính giữ cùng yêu cầu audit, command thường tối thiểu qua cửa sổ retry/offline |
| Migration manifests/reconciliation | Giữ lâu dài cùng batch và snapshot reference |
| Backup/PITR | Theo chính sách production đã cấu hình và kiểm thử |
| Portal rate-limit keys | TTL ngắn, chỉ hash; không dùng làm hồ sơ người dùng |

Chỉ owner/tài khoản vận hành được xem log/audit đầy đủ. Admin app không cung cấp màn duyệt log cloud hoặc PII riêng tư nếu không có nhu cầu nghiệp vụ cụ thể.

## 15. Health và integrity jobs

### 15.1. Mỗi 5–15 phút

- health endpoint/function;
- contract/schema compatibility;
- route config hợp lệ;
- backend có thể đọc dữ liệu kiểm tra không nhạy cảm.

### 15.2. Hằng ngày

- command–audit–idempotency consistency;
- duplicate transaction keys;
- orphan references quan trọng;
- summary drift;
- rental period/payment totals;
- backup freshness;
- migration/shadow drift nếu còn chạy;
- chi phí và usage anomaly.

### 15.3. Trước và sau release

- smoke của cả admin và portal;
- Rules negative/positive probes ở staging;
- contract version;
- query index;
- reconciliation miền bị ảnh hưởng;
- command timeout/idempotency probe bằng dữ liệu test.

Job không được sửa production. Kết quả có `runId`, releaseId, schemaVersion, startedAt, finishedAt, status, counters và đường dẫn artifact đã redact.

## 16. Tiêu chí nghiệm thu Gate B

Spec đạt khi:

- có log schema và quy tắc PII rõ ràng;
- mỗi mutation được nối từ trace → command → idempotency → audit;
- định nghĩa được SLI, mục tiêu, dashboard và alert severity;
- backup, PITR, snapshot và export có vai trò riêng;
- có restore drill staging và mục tiêu RTO ≤ 2 giờ;
- có cơ chế maintenance/read-only, không unsafe dual-write/fallback;
- có runbook cho release lỗi, Rules, corruption, outage, lockout và migration drift;
- chi phí được theo dõi nhưng không tự ngắt dịch vụ;
- không yêu cầu tạo cloud project hay thay đổi production trong Gate B.

## 17. Điều kiện chuyển sang triển khai

Chỉ triển khai telemetry/backup/recovery sau khi:

1. Gate B được người dùng duyệt.
2. Có task riêng cho Foundation implementation.
3. Project dev/staging/prod được tạo theo Foundation Spec.
4. IAM, billing, App Check và backup được review trước production.
5. Test/Release Spec chứng minh các runbook và restore drill có bài kiểm thử tương ứng.
