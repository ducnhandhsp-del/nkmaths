# Firebase Test & Release Spec

**Sản phẩm:** Lớp Toán NK

**Gate:** B — Thiết kế hệ thống

**Trạng thái:** Đặc tả trước triển khai; chưa viết Firebase code, chưa tạo cloud project

**Nguồn quyết định:** Toàn bộ bộ tài liệu Gate B, đặc biệt `FIREBASE_CONTRACT_REPOSITORY_SPEC.md`, `FIREBASE_MIGRATION_TOOLING_SPEC.md`, `FIREBASE_OBSERVABILITY_RECOVERY_SPEC.md`

## 1. Mục tiêu

Định nghĩa cách chứng minh mỗi bước chuyển sang Firebase:

- giữ nguyên công thức và invariant nghiệp vụ đang chạy;
- không làm frontend/backend lệch contract;
- không mất hoặc ghi trùng giao dịch khi timeout, retry hay rollback;
- không mở quyền sai cho admin hoặc Parent Portal;
- không cắt nguồn trước khi dữ liệu và vận hành đạt gate;
- có thể rollback về trạng thái an toàn trong tối đa 2 giờ.

## 2. Phạm vi và nguyên tắc

### 2.1. Trong phạm vi

- Unit, contract, Rules, Emulator integration, migration, reconciliation, UI/E2E và performance tests.
- CI cho admin, portal, Functions, Rules, indexes và migration tools.
- Release dev → staging → production.
- Thứ tự deploy, compatibility gate, cutover, monitoring và rollback.
- Pilot Thuê phòng và Parent Portal V1; khung test áp dụng cho các miền sau đó.

### 2.2. Không thuộc phạm vi

- Viết test/code ở Gate B.
- Tạo Firebase/Vercel environment mới.
- Thay đổi dữ liệu production.
- Dùng production làm môi trường thử nghiệm phá hủy.

### 2.3. Nguyên tắc bất biến

- Không release trực tiếp từ máy cá nhân nếu chưa qua pipeline/gate tương ứng.
- Backend tương thích phải đi trước frontend sử dụng contract mới.
- Indexes đi trước query, Rules đi trước mở dữ liệu, backend đi trước client.
- Migration luôn snapshot → dry-run → staging import → reconciliation → production batch.
- Không browser dual-write.
- Không tự fallback mutation từ Firebase về GAS.
- Một gate thất bại dừng release; không “deploy trước rồi sửa”.

## 3. Mô hình môi trường

| Môi trường | Dữ liệu | Mục đích | Được phép phá hủy |
|---|---|---|---|
| Emulator/local | fixture tổng hợp, không PII | Unit, Rules, integration, failure injection | Có |
| Dev | dữ liệu giả hoặc đã ẩn danh | Tích hợp dài ngày, thử tooling | Có, theo batch |
| Staging | snapshot production đã kiểm soát/ẩn dữ liệu theo chính sách | Rehearsal migration, E2E, restore drill, release candidate | Có kiểm soát; không gửi tác động ra ngoài |
| Production | dữ liệu thật | Vận hành | Không |

Admin và portal dùng Firebase web app/config riêng ở mỗi project. Không được dùng production config trong test bundle, preview deployment hoặc local emulator.

## 4. Test pyramid bắt buộc

### 4.1. Unit/domain tests

Mỗi quy tắc nghiệp vụ giữ dạng hàm xác định và có test cho:

- ngày, tháng, timezone `Asia/Ho_Chi_Minh`;
- số tiền nguyên VND và làm tròn;
- trạng thái, chuyển trạng thái và quyền thao tác;
- rental: lịch cố định, số buổi trong tháng, bảng giá 60.000/70.000, kỳ tháng, thu đủ, đến hạn/quá hạn;
- enrollment/roster theo thời gian;
- sessions/attendance;
- assessment/score, chốt/mở lại/xóa;
- học phí/công nợ theo `startDate`, `endDate`, `thangHP`, `namHP`;
- summary/read model;
- normalize ID/string/phone nhưng không làm mất số 0 đầu.

Các case biên bắt buộc: đầu/cuối tháng, tháng 2 năm nhuận, DST không áp dụng nhưng vẫn dùng timezone chuẩn, ngày nguồn ở các format legacy, bản ghi thiếu tùy chọn, dữ liệu Unicode/không dấu, số tiền 0, trùng command và concurrent update.

### 4.2. Schema và contract tests

Kiểm tra runtime schema cho mọi request/response:

- envelope chuẩn;
- `contractVersion`, `schemaVersion`, `requestId`, `serverTime`;
- nullable/optional rõ ràng;
- enum không bị trôi;
- money/date/month/phone đúng kiểu;
- old field alias chỉ tồn tại trong thời gian compatibility đã định;
- error code ổn định, không phụ thuộc error message.

Contract tests chạy cả:

1. repository với legacy adapter;
2. repository với Firebase adapter;
3. cùng fixture phải trả canonical model tương đương;
4. frontend mới gặp backend cũ;
5. frontend cũ gặp backend mới.

Nếu compatibility không đạt, mutation phải bị khóa với lỗi rõ ràng; không ép lưu bằng contract thiếu dữ liệu.

### 4.3. Firestore Security Rules tests

Rules test chạy bằng Emulator và bao phủ matrix:

| Actor | Direct read | Direct write | Function command |
|---|---|---|---|
| Owner allowlisted | Chỉ collection/query được spec cho phép | Deny | Allow theo command và IAM/backend validation |
| Admin allowlisted | Tương tự owner với dữ liệu nghiệp vụ | Deny | Allow nghiệp vụ, deny quản trị owner-only |
| Google user không allowlist | Deny | Deny | Deny |
| Chưa đăng nhập | Deny | Deny | Chỉ portal Function công khai có kiểm soát |
| Parent Portal | Không có Firestore client read | Deny | Chỉ lookup Function + App Check + rate limit |
| Migration service account | Không qua client Rules | Không qua client Rules | Chỉ quyền collection/batch cần thiết |

Negative tests bắt buộc:

- đọc chéo private rental profile/CCCD;
- list collection portal;
- query không giới hạn;
- direct update payment/score/audit/idempotency/config;
- owner/admin tự nâng role qua client;
- giả UID/email/claim;
- stale token sau khi gỡ allowlist;
- App Check thiếu/sai;
- đọc document bằng ID đoán được;
- staging credential truy cập production.

Rules coverage phải có test cho mọi `match`/nhánh allow; nhánh chưa test không được deploy production.

### 4.4. Emulator integration tests

Chạy Auth Emulator, Firestore Emulator và Functions Emulator để kiểm tra:

- query/read model end-to-end;
- command validation → transaction → audit → idempotency → response;
- optimistic concurrency bằng `version`;
- timeout trước/sau commit;
- retry cùng command;
- hai client ghi đồng thời;
- scheduled summary/integrity jobs;
- route/maintenance/write lock;
- portal lookup generic error và rate limit;
- redaction log;
- index/query failure được mapping đúng error code.

Failure injection tối thiểu:

- Function throw trước transaction;
- Function timeout sau commit nhưng trước response;
- transaction conflict/retry;
- Firestore unavailable;
- App Check/Auth hết hạn;
- config thiếu hoặc contract mismatch;
- summary job chạy lặp;
- migration batch dừng giữa chừng.

### 4.5. Migration tooling tests

Tooling phải có fixture cho từng sheet/domain và test:

- snapshot manifest/checksum;
- parsing mọi định dạng ngày legacy;
- Unicode/không dấu và alias mapping;
- deterministic document ID;
- source row → target document traceability;
- dry-run không ghi;
- rejected/quarantine rows;
- restart/resume cùng batch;
- rerun không nhân đôi;
- partial failure;
- transform version change tạo batch mới;
- reconciliation trước/sau;
- export target để kiểm tra ngược.

Không dùng fixture duy nhất chỉ có dữ liệu “đẹp”. Cần fixture lỗi có chủ đích và fixture từ snapshot production đã được ẩn danh.

### 4.6. Reconciliation tests

Mỗi miền có bộ tổng kiểm độc lập với transformer:

- count nguồn, accepted, rejected, target;
- key uniqueness;
- tổng tiền;
- quan hệ cha–con;
- state distribution;
- min/max date;
- domain invariant;
- checksum/canonical hash khi áp dụng.

Thuê phòng phải chứng minh ít nhất:

- đúng số suất thuê logic;
- đúng lịch cố định mỗi suất;
- đúng kỳ tháng và số buổi trong tháng;
- đúng bảng giá có/không điều hòa;
- đúng phiếu thu, đã thu/còn thu;
- không sinh các “ca” dư chỉ để tải UI;
- công thức và kết quả bằng bản production đã duyệt.

Parent Portal phải chứng minh hồ sơ trả về đúng học sinh nhưng không làm lộ hồ sơ khi mã/số điện thoại sai.

### 4.7. UI component và interaction tests

Kiểm tra:

- loading, cached, stale, empty, error, maintenance, read-only;
- mutation pending/committed/unknown/failed;
- disable action khi contract không tương thích;
- modal form validation;
- desktop table/mobile card giữ đủ thao tác;
- auth login/logout/allowlist reject;
- không hiển thị PII ngoài phạm vi;
- tiếng Việt, Unicode, tiền/ngày/tháng;
- keyboard/focus/close modal và thao tác chạm.

### 4.8. E2E admin và portal

E2E chạy trên desktop và viewport mobile chuẩn của app cho các luồng:

- Google sign-in owner/admin và người không được cấp quyền;
- mở app từ cache rồi đồng bộ;
- tạo/sửa/xem/thu tiền Thuê phòng theo route Firebase;
- timeout khi thu tiền, reload và xác minh không thu trùng;
- maintenance mode khóa ghi;
- Parent Portal lookup đúng/sai/rate-limited;
- release version mismatch;
- logout xóa dữ liệu nhạy cảm khỏi memory/cache phù hợp;
- domain legacy tiếp tục hoạt động khi pilot Firebase chạy.

Production smoke chỉ dùng account/record kiểm thử đã định nghĩa, không tạo giao dịch giả khó xóa. Mutation smoke production ưu tiên command có khả năng rollback/audit rõ ràng hoặc endpoint health không ghi.

## 5. Kiểm thử hiệu năng và chi phí

### 5.1. Mục tiêu

- P95 query/command theo `FIREBASE_OBSERVABILITY_RECOVERY_SPEC.md`.
- Không query/listener không giới hạn.
- Mỗi màn biết số query và số document đọc dự kiến.
- Không tải toàn bộ lịch/buổi khi bảng chỉ cần summary theo suất/tháng.
- Admin cache giảm tải lại nhưng vẫn hiển thị tuổi dữ liệu.
- Portal không cache persistent và không cho enumeration.

### 5.2. Kịch bản

- cold start và warm cache;
- offline → online;
- hai thiết bị admin;
- chuyển tháng liên tiếp;
- refresh nhiều lần;
- retry storm có kiểm soát;
- portal lookup burst trong giới hạn;
- scheduled jobs cùng thời điểm;
- dữ liệu gấp nhiều lần quy mô hiện tại để phát hiện query scan.

### 5.3. Ngân sách test

Pipeline staging ghi lại:

- số reads/writes/deletes mỗi scenario;
- Function invocations/duration;
- bundle size admin/portal;
- số request ban đầu;
- P50/P95;
- cache hit.

Regression vượt ngưỡng đã duyệt làm fail release hoặc yêu cầu decision record; không bỏ qua vì dữ liệu hiện tại ít.

## 6. CI pipeline

### 6.1. Pull request gate

Theo thứ tự:

1. repository/worktree clean scope check;
2. secret/PII/config scan;
3. TypeScript check (`npm.cmd run lint`);
4. unit/domain tests;
5. contract/schema tests;
6. Rules tests;
7. Emulator integration tests;
8. migration fixture tests;
9. admin build;
10. portal build;
11. bundle/performance budget;
12. preview E2E smoke;
13. artifact manifest và checksums.

Một stage fail chặn merge/release. Artifact của cùng commit được promote giữa môi trường; không rebuild production từ source khác.

### 6.2. Main/staging gate

- deploy indexes/rules/functions/config vào staging;
- staging migration rehearsal từ snapshot bất biến;
- full reconciliation;
- admin + portal E2E desktop/mobile;
- restore drill theo lịch hoặc trước pilot;
- tạo release candidate manifest;
- owner duyệt production khi là cutover/migration.

### 6.3. Production gate

- xác minh backup/PITR và rollback target;
- xác minh release compatibility;
- xác minh maintenance/write-lock có thể bật;
- deploy backend trước;
- smoke backend và Rules;
- chỉ sau đó deploy frontend;
- theo dõi tăng cường và reconciliation.

## 7. Release manifest

Mỗi release có một manifest bất biến:

```text
releaseId
gitCommit
branch
createdAt
approvedBy
adminArtifactChecksum
portalArtifactChecksum
functionsArtifactChecksum
rulesChecksum
indexesChecksum
contractVersion
schemaVersion
migrationToolVersion
featureRoutingVersion
environment
compatibleClientRange
compatibleBackendRange
rollbackReleaseId
snapshotId / migrationBatchId (nếu có)
testRunIds
reconciliationRunIds
```

Không đưa API key bí mật, service account hoặc token vào manifest. Firebase web config không phải secret nhưng vẫn quản lý theo environment và không trộn project.

## 8. Compatibility matrix

Trước mỗi release phải có matrix:

| Client | Backend | Kết quả yêu cầu |
|---|---|---|
| Hiện tại | Hiện tại | Đầy đủ |
| Hiện tại | Mới | Đầy đủ hoặc tương thích ngược có thời hạn |
| Mới | Hiện tại | Query có thể hoạt động; mutation phải khóa nếu contract thiếu |
| Mới | Mới | Đầy đủ |

Quy tắc:

- Backend mới được deploy trước và phải chấp nhận client production hiện tại.
- Frontend mới kiểm tra `contractVersion`/capabilities trước khi mở action.
- Nếu backend thiếu capability, UI hiển thị thông báo cập nhật/bảo trì và khóa ghi.
- Không map im lặng field thiếu sang mặc định có thể làm sai nghiệp vụ.
- Compatibility alias có ngày xóa và test; không giữ vô thời hạn.

## 9. Thứ tự deploy kỹ thuật

Thứ tự chuẩn cho một thay đổi Firebase:

1. Tạo/kiểm tra backup và release rollback target.
2. Deploy composite indexes cần thiết; chờ trạng thái ready.
3. Deploy Security Rules tương thích cả backend/client hiện tại.
4. Deploy Functions/backend contract mới tương thích ngược.
5. Chạy backend health, Auth/App Check/Rules smoke.
6. Nếu có migration: khóa ghi theo miền, snapshot, dry-run, import batch, reconciliation.
7. Đổi route sang `SHADOW_COMPARE`/`FIREBASE_READ` theo kế hoạch.
8. Deploy admin/portal frontend mới.
9. Chạy E2E smoke cả hai bundle.
10. Chỉ bật `FIREBASE_WRITE` khi write gate đạt.
11. Theo dõi tăng cường, chạy reconciliation sau release.

Không deploy frontend dùng query trước khi index ready. Không mở write trước khi Rules, Functions, idempotency, audit và backup đạt.

## 10. Feature routing tests

Mọi trạng thái miền phải có test:

| Trạng thái | Query | Command |
|---|---|---|
| `LEGACY_ONLY` | Legacy | Legacy |
| `MIRROR_READ` | Legacy chính, Firebase quan sát nội bộ | Legacy |
| `SHADOW_COMPARE` | Legacy trả UI, so sánh Firebase | Legacy |
| `FIREBASE_READ` | Firebase | Khóa hoặc legacy theo gate đã định; không tự đoán |
| `FIREBASE_WRITE` | Firebase | Firebase |
| `LEGACY_READ_ONLY` | Legacy chỉ đối soát | Deny |
| `RETIRED` | Không dùng | Deny |

Config không hợp lệ, thiếu, cũ hơn minimum version hoặc route mâu thuẫn phải fail closed cho mutation. Test xác minh domain này không làm domain khác đổi nguồn.

## 11. Gate chuyển trạng thái migration

### 11.1. `LEGACY_ONLY` → `MIRROR_READ`

- Foundation và security đã deploy staging/production đúng môi trường.
- Snapshot/import đích đạt reconciliation.
- Firebase chưa ảnh hưởng UI production.

### 11.2. `MIRROR_READ` → `SHADOW_COMPARE`

- Query canonical tương đương.
- So sánh chạy không lộ PII/log payload.
- Có drift thresholds và owner xem được report.

### 11.3. `SHADOW_COMPARE` → `FIREBASE_READ`

- Không có critical drift trong cửa sổ đã định ở Gate C.
- Performance/cost đạt.
- Cache/empty/error states đạt E2E.
- Rollback read route đã diễn tập.

### 11.4. `FIREBASE_READ` → `FIREBASE_WRITE`

- Command integration/idempotency/concurrency tests đạt.
- Rules tests đạt 100% nhánh allow đã sử dụng.
- Backup/PITR hoạt động và restore drill đạt.
- Cutover rehearsal đạt staging.
- Production write lock 15–30 phút đã lên lịch.
- Snapshot ngay trước cutover và reconciliation pre-write đạt.
- Owner duyệt mở ghi.

### 11.5. `FIREBASE_WRITE` → `LEGACY_READ_ONLY`

- Theo dõi tăng cường không có P0/P1.
- Post-cutover reconciliation đạt.
- Sheets/GAS không còn nhận ghi cho miền.
- Có export/đối soát legacy trong 60 ngày.

### 11.6. `LEGACY_READ_ONLY` → `RETIRED`

- Qua tối thiểu 60 ngày đã duyệt.
- Không có nhu cầu rollback ghi legacy.
- Audit, backup, export và runbook Firebase đạt.
- Owner duyệt; không xóa Sheets, chỉ duy trì read-only/export theo quyết định sản phẩm.

## 12. Cutover runbook production

### 12.1. Trước cửa sổ

- Chốt release candidate, manifest, test và reconciliation artifacts.
- Thông báo maintenance 15–30 phút trong app.
- Xác minh hai tài khoản admin, break-glass, billing, backup, PITR.
- Xác minh Vercel rollback và backend rollback release.
- Đảm bảo không còn migration batch/command pending.

### 12.2. Trong cửa sổ

1. Bật maintenance/write lock cho đúng domain.
2. Chờ và kiểm tra command in-flight bằng `commandId`.
3. Snapshot nguồn và ghi checksum.
4. Dry-run cùng tool version đã duyệt.
5. Import production batch có `batchId`.
6. Chạy reconciliation đầy đủ.
7. Deploy/activate route Firebase read.
8. Chạy smoke query/admin/portal nếu liên quan.
9. Bật Firebase write cho miền.
10. Chạy một command kiểm soát có audit/idempotency.
11. Đối soát lại và mở app.

Nếu bước nào fail, giữ write lock và đi theo rollback; không kéo dài maintenance để sửa trực tiếp không có test.

### 12.3. Sau cửa sổ

- Theo dõi realtime ít nhất 2 giờ đầu.
- Reconciliation sau 15 phút, 2 giờ, cuối ngày và ngày kế tiếp.
- Ghi incident nếu có drift dù đã tự hết triệu chứng.
- Giữ legacy read-only và snapshot/export.

## 13. Rollback

### 13.1. Tiêu chí kích hoạt

- Có bằng chứng mất/ghi trùng giao dịch.
- Critical reconciliation drift.
- Tỷ lệ command lỗi hoặc latency vượt ngưỡng kéo dài.
- Rules/Auth/App Check chặn người dùng hợp lệ hoặc lộ quyền.
- Backend/frontend contract không tương thích.
- Không thể xác minh trạng thái command timeout.
- Chi phí tăng do lỗi kỹ thuật không kiểm soát.

### 13.2. Rollback trước khi mở Firebase write

- Giữ/khôi phục route legacy.
- Rollback frontend/backend nếu cần.
- Hủy batch đích theo manifest ở môi trường cho phép; production không xóa nếu chưa có kế hoạch và audit.
- Nguồn legacy vẫn là source of truth.

### 13.3. Rollback sau khi đã có Firebase write

Không chuyển browser ghi ngược legacy. Thực hiện:

1. Khóa Firebase write.
2. Xác minh mọi `commandId` in-flight.
3. Xuất mutation đã commit từ audit kể từ cutover.
4. Chọn một trong hai trạng thái an toàn:
   - Firebase read-only trong khi sửa/restore; hoặc
   - frontend/backend Firebase release trước còn tương thích.
5. Chỉ đưa dữ liệu về legacy nếu có reverse migration riêng, dry-run, reconciliation và owner duyệt. Không có reverse tooling thì legacy không được mở ghi.

Điều này ngăn split-brain và bảo vệ RPO 0.

### 13.4. Hoàn tất rollback

- Smoke + reconciliation đạt.
- App hiển thị route/tuổi dữ liệu đúng.
- Owner duyệt mở lại thao tác phù hợp.
- Theo dõi 24 giờ và viết post-incident.

## 14. Kiểm thử phục hồi

Trước pilot production phải diễn tập tại staging:

- rollback Vercel frontend;
- rollback Functions/backend;
- Rules release lỗi;
- route từ Firebase read về legacy read;
- timeout sau commit và tra cứu `commandId`;
- restore backup/PITR vào môi trường cô lập;
- reconciliation restore;
- maintenance/read-only;
- owner account unavailable và break-glass.

Mỗi drill ghi `runId`, giả định, dữ liệu dùng, thời gian phát hiện, thời gian phục hồi, RPO thực tế, RTO thực tế, bước sai và action khắc phục. Drill không đạt chặn Firebase production write.

## 15. Theo dõi sau release

### 15.1. Hai giờ đầu

- command success/error/unknown;
- audit/idempotency consistency;
- P50/P95;
- Rules/Auth/App Check rejects;
- Firestore reads/writes/listeners;
- portal lookup outcome;
- reconciliation drift;
- frontend version distribution.

### 15.2. 24 giờ đầu

- scheduled jobs;
- backup freshness;
- daily totals;
- cache behavior;
- cost anomaly;
- user-reported workflow issues.

### 15.3. Kết thúc pilot gate

Chỉ mở miền tiếp theo khi Thuê phòng/Portal đạt thời gian ổn định do Gate C quy định, không có P0/P1 mở, reconciliation sạch, chi phí chấp nhận được và rollback drill còn hiệu lực.

## 16. Definition of Done cho một miền

Một miền chỉ hoàn tất migration khi:

- unit/domain/contract/Rules/integration/E2E tests đạt;
- query có index và performance budget;
- migration batch có manifest, checksum và traceability;
- reconciliation trước/sau đạt;
- mỗi command có idempotency/audit và test timeout;
- backup/PITR/restore drill đạt;
- frontend/backend compatibility đạt;
- production smoke desktop/mobile đạt;
- không có P0/P1 mở;
- legacy đã ở đúng trạng thái read-only/retired theo thời hạn;
- tài liệu/runbook/release manifest cập nhật;
- owner ký duyệt gate.

## 17. Tiêu chí nghiệm thu Gate B

Spec này đạt khi:

- test pyramid bao phủ nghiệp vụ, contract, Rules, migration và UI;
- có negative tests cho quyền và contract mismatch;
- có failure injection cho timeout/retry/concurrency;
- CI và thứ tự deploy backend-before-frontend rõ ràng;
- có compatibility matrix và mutation fail-closed;
- có gate cho mọi trạng thái route;
- cutover 15–30 phút có runbook đo được;
- rollback không tạo dual-write/split-brain;
- có restore drill và theo dõi sau release;
- không tạo code, dependency, Firebase project hoặc thay đổi production trong Gate B.

## 18. Điều kiện bắt đầu code

Hoàn thành tài liệu không tự động cho phép triển khai. Chỉ bắt đầu khi:

1. Toàn bộ tám spec Gate B được review chéo.
2. Người dùng duyệt Gate B.
3. Có task riêng ghi rõ phạm vi Foundation implementation.
4. Không có quyết định critical còn mở.
5. Branch/worktree sạch và checkpoint production còn nguyên.
