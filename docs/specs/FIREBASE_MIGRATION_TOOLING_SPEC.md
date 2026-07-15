# Firebase Migration Tooling and Reconciliation Spec

**Decision ID:** `FB-B-MIGRATION-001`

**Phạm vi:** Snapshot, extract, transform, mapping, dry-run, import, mirror, delta, reconciliation, cutover support và rollback support

## 1. Mục tiêu

- Không làm mất hoặc nhân đôi dữ liệu.
- Mọi document đích truy được về sheet/row nguồn.
- Dry-run và apply dùng cùng transformer code.
- Import có thể resume an toàn.
- Mọi tiền/count/relation được đối soát tự động.
- Không xuất PII vào Git/log.
- Migration từng domain độc lập nhưng tôn trọng dependency.
- Không dùng frontend browser để dual-write hoặc import production.

## 2. Non-goals

- Không sửa nghiệp vụ trong transformer.
- Không “làm sạch” production bằng suy đoán.
- Không tạo document khi source ambiguity chưa được phân loại.
- Không xóa Sheets/legacy rows.
- Không chạy production migration trong Gate B.
- Không dùng manual copy-paste Firebase Console làm phương pháp import.

## 3. Migration architecture

```text
Google Sheets snapshot
  -> immutable raw extract
  -> normalize transport formats
  -> validate schema/invariants
  -> transform canonical documents
  -> generate mapping + reconciliation plan
  -> dry-run report
  -> approved batch import
  -> post-import verification
  -> shadow compare
  -> cutover delta
  -> post-cutover monitoring
```

Mỗi stage tạo artifact/fingerprint riêng; stage sau ghi input fingerprint để không dùng nhầm snapshot.

## 4. Tooling layout

```text
scripts/migration/
  shared/
    types.ts
    snapshot.ts
    normalize.ts
    validate.ts
    hashing.ts
    mappingRegistry.ts
    batchRunner.ts
    firestoreWriter.ts
    reconciliation.ts
    redaction.ts
  baseline/
  training/
  enrollment/
  rental/
  scores/
  operations/
  finance/
  reports/

reports/migration/
  <environment>/<batchId>/
    manifest.json
    summary.json
    mapping.redacted.csv
    issues.redacted.csv
    reconciliation.json
    approval.json
```

Raw snapshots và unredacted mapping nằm ngoài Git trong encrypted/local restricted storage.

## 5. Snapshot specification

### 5.1 Snapshot scope

Snapshot batch luôn lấy:

- toàn bộ sheet thuộc domain;
- dependency reference sheets cần validate;
- header row;
- source row number;
- cell display/raw value khi date/number ambiguity cần;
- spreadsheet timezone/locale metadata;
- extraction timestamp.

Rental snapshot vẫn chụp tất cả rental legacy sheets dù V5 chỉ import `TP_*` active data.

### 5.2 Snapshot manifest

```ts
interface SnapshotManifest {
  snapshotId: string;
  environment: 'staging' | 'prod';
  spreadsheetIdHash: string;
  extractedAt: string;
  extractorVersion: string;
  timezone: 'Asia/Ho_Chi_Minh';
  sheets: Array<{
    name: string;
    headerHash: string;
    rowCount: number;
    orderedRowHash: string;
  }>;
  overallHash: string;
}
```

Không lưu spreadsheet ID thật trong report/Git.

### 5.3 Snapshot immutability

- Raw snapshot không sửa tại chỗ.
- Normalize tạo artifact mới.
- Re-run với cùng input/version phải cho cùng normalized hash.
- Nếu Sheets thay đổi sau snapshot, apply bị chặn cho đến delta/new snapshot.

## 6. Data stages

### 6.1 Raw

Giữ nguyên giá trị nguồn + row number; không dùng trực tiếp để import.

### 6.2 Normalized

Chỉ normalize format:

- trim theo policy;
- ngày về canonical date với parse evidence;
- phone về string/digits;
- tiền về integer;
- status về enum explicit;
- empty markers về null/empty theo field policy;
- Unicode normalization cho compare key.

Không tính lại business status ở stage này.

### 6.3 Canonical transformed

Map sang document model, relation IDs và derived fields được phép theo exact calculation version.

### 6.4 Derived/rebuild

Tuition accounts, rental periods, summaries và portal lookup hashes được tạo bằng domain engine server/shared versioned code, không bằng công thức ad-hoc trong CSV.

## 7. Mapping registry

Mọi source row có outcome:

```text
imported
merged_duplicate
archive_only
not_in_v1
blocked_needs_review
rejected_invalid
```

Mapping item:

```ts
interface MappingItem {
  sourceSheet: string;
  sourceRow: number;
  sourceKeyHash: string;
  sourceEntityId?: string;
  outcome: MappingOutcome;
  targetCollection?: string;
  targetDocumentId?: string;
  mergeGroupId?: string;
  reasonCode?: string;
}
```

Unredacted mapping có PII/reference thật không commit. Report Git chỉ giữ count/hash/reason và safe IDs được duyệt.

## 8. Batch model

`migrationBatches/{batchId}`:

```ts
interface MigrationBatch {
  domain: string;
  environment: 'staging' | 'prod';
  mode: 'dry-run' | 'apply' | 'verify' | 'rollback';
  status:
    | 'planned'
    | 'extracting'
    | 'validated'
    | 'approved'
    | 'applying'
    | 'verifying'
    | 'completed'
    | 'failed'
    | 'rolled_back';
  sourceSnapshotId: string;
  sourceFingerprint: string;
  transformerVersion: string;
  schemaVersion: number;
  calculationVersion?: string;
  startedAt: Timestamp;
  completedAt?: Timestamp;
  startedBy: string;
  approvalId?: string;
  counts: Record<string, number>;
  reconciliation: Record<string, number | string>;
  errorCode?: string;
}
```

Batch status chỉ server/operator tool được đổi. `approved` không suy ra từ “dry-run không crash”; cần approval artifact.

## 9. Dry-run

Dry-run phải:

- đọc snapshot, không đọc live Sheets sau extract;
- không ghi Firestore production;
- tạo target document plan và hash;
- validate ID collisions;
- validate references;
- validate date/money/status;
- chạy domain invariants;
- tính count/sum/fingerprint;
- xuất issues theo severity;
- cho kết quả deterministic.

Severity:

```text
critical: mất/nhân đôi tiền, orphan, collision không giải quyết
high: enrollment overlap, roster ambiguity, duplicate lesson
medium: missing optional mapping, name fallback, stale timestamp
low: formatting/empty note/legacy field unused
```

Apply bị chặn khi critical/high > 0, trừ từng issue có approved resolution mapping; không có blanket ignore.

## 10. Approval artifact

```ts
interface MigrationApproval {
  approvalId: string;
  batchId: string;
  dryRunHash: string;
  snapshotHash: string;
  approvedCounts: Record<string, number>;
  approvedMoneyTotals?: Record<string, number>;
  approvedIssueIds: string[];
  approvedBy: string;
  approvedAt: string;
}
```

Nếu snapshot, transformer, schema, calculation version hoặc plan hash đổi, approval hết hiệu lực.

## 11. Import order

Dependency order toàn hệ thống:

```text
settings/users bootstrap
teachers/classes/students
enrollments
rental slots + rules + periods + payments (pilot độc lập)
assessments + scores
lesson sessions + attendance
tuition payments/expenses
tuition derived accounts/cycles
monthly summaries
portal lookup hashes/public projection inputs
```

Rental pilot có thể chạy sau minimum user/settings và không chờ core training data vì domain độc lập.

Finance không import trước operations/attendance nếu engine công nợ phụ thuộc attendance Firestore.

## 12. Firestore writer

Writer requirements:

- authenticated operator identity;
- explicit `--project` và environment confirmation;
- default dry-run;
- production apply cần two-step confirmation/approval file;
- precondition create/update policy;
- chunk theo official limits tại implementation time;
- rate/backoff bounded;
- mỗi document có batch ID/legacy ref theo policy;
- progress checkpoint để resume;
- không log document payload raw.

### 12.1 Idempotent apply

Document plan có deterministic target ID và content hash.

- target absent: create;
- target exists cùng batch/content hash: skip as already applied;
- target exists khác content: stop `TARGET_CONFLICT`;
- không overwrite production document ngoài batch bằng `set merge` mù.

### 12.2 Resume

Batch checkpoint theo chunk:

```text
lastCompletedChunk
documentCount
contentHash
completedAt
```

Resume revalidate snapshot/plan hash trước tiếp tục.

## 13. One-way mirror

### 13.1 Before cutover

```text
GAS/Sheets = write source
Firestore  = mirror target
```

Mirror nhận canonical change theo request/batch ID hoặc scheduled delta scan. Browser không ghi mirror.

### 13.2 After cutover

```text
Firestore/Functions = write source
Sheets              = export/mirror for verification
```

Sheets mirror không được dùng để sửa ngược production. Manual edit được coi là external drift và report, không auto import.

### 13.3 Mirror failure

- Source transaction giữ nguyên.
- Event/outbox/retry record giữ trạng thái pending.
- Retry idempotent.
- Alert nếu lag vượt SLO.
- Không rollback source payment chỉ vì mirror/export lỗi.

## 14. Delta capture và cutover

Quy trình domain:

1. Full snapshot/import staging.
2. Full snapshot/import production mirror.
3. Shadow compare trong thời gian duyệt.
4. Đặt maintenance write lock domain.
5. Chờ in-flight requests có trạng thái rõ.
6. Chụp delta/final snapshot.
7. Apply delta idempotent.
8. Reconcile count/money/relation.
9. Chuyển routing read.
10. Smoke read.
11. Chuyển routing write.
12. Smoke critical command với dữ liệu test/controlled operation.
13. Mở write lock.
14. Theo dõi 24–72 giờ tùy domain.

Write-lock window mục tiêu 15–30 phút. Nếu đối soát chưa đạt, không mở Firebase write chỉ vì hết thời gian dự kiến.

## 15. Reconciliation framework

### 15.1 Universal checks

- source row outcome count bằng input row count;
- target IDs unique;
- target count theo outcome;
- không unexpected target document;
- field hashes canonical;
- references resolve;
- schema/calculation version đúng;
- no orphan;
- created/updated metadata hợp lệ.

### 15.2 Money checks

Theo domain/tháng/status/method:

```text
count receipts
sum positive
sum refunds/adjustments
net amount
outstanding amount
voided count/amount
```

Money tolerance: `0đ`. Không dùng rounding tolerance cho integer VND.

### 15.3 Training/enrollment

- count active/inactive;
- one current class pointer per applicable student;
- no overlapping enrollment;
- inactive student no active enrollment;
- history intervals/order preserved.

### 15.4 Operations

- sessions by class/month/status;
- no duplicate business key;
- attendance status counts;
- unique session+student;
- no orphan attendance.

### 15.5 Scores

- assessment count by class/month/status;
- score status counts;
- roster as-of-date equality;
- scale/weight/status equality;
- result version/fingerprint present;
- average/alerts sample equality.

### 15.6 Finance

- payment/expense count and sums by month/method/status;
- tuition cycle/account result by student;
- current/oldest unpaid/total outstanding equality;
- historical as-of snapshots selected;
- no duplicate receipt/request relation.

### 15.7 Rental

- four active slots baseline;
- schedule rules exact;
- periods by month;
- planned/billable sessions;
- unit price/due/paid/balance/status;
- payment relation exact;
- rental money not included in tuition revenue unless report explicitly separate.

## 16. Reconciliation gates

```text
missing/duplicate record             0
money mismatch                       0đ
orphan relation                      0
critical/high unresolved issue       0
unexpected production overwrite      0
schema/contract mismatch              0
needs_review                          allowed only with explicit list and no silent money impact
```

Sample checking không thay full automated reconciliation cho count/money.

## 17. Rollback support

### 17.1 Before Firebase write

Rollback chỉ đổi read routing về GAS; Firestore mirror giữ để điều tra.

### 17.2 After Firebase write

Không chỉ đổi frontend.

1. Khóa Firebase mutation domain.
2. Liệt kê all commands sau cutover bằng audit/request ID.
3. Export delta canonical.
4. Apply reverse/forward compensation vào legacy theo domain runbook.
5. Reconcile money/count.
6. Chuyển GAS write.
7. Mở app.

Không xóa Firebase documents để “rollback” payment. Dùng compensation/void/mirror mapping được audit.

## 18. Parent Portal migration data

Portal lookup hash generation:

- input phone lấy từ canonical student source;
- normalize server-side;
- HMAC bằng environment-specific pepper;
- store `portalLookups/{studentId}`;
- không xuất hash/pepper vào report;
- disabled/inactive lookup policy phải theo Parent Portal Spec;
- test wrong phone/generic error/rate-limit trên staging.

## 19. Data privacy và artifact handling

- Raw snapshot: encrypted/restricted, không Git.
- Unredacted mapping/issues: restricted, thời hạn giữ được định nghĩa trong runbook.
- Git report: chỉ aggregates, hashes, safe IDs/reason codes.
- Console logs: không row payload/phone/address/CCCD.
- Migration workstation: thiết bị owner, disk/user access được kiểm soát.
- Sau migration, revoke operator credential/session theo runbook.

## 20. Tool tests

- deterministic transform same input/version;
- date formats và timezone edges;
- phone leading zero;
- Unicode/không dấu mapping;
- invalid/duplicate IDs;
- reference missing;
- money integer/text/negative adjustment;
- chunk failure/resume;
- target conflict;
- same batch re-run idempotent;
- stale approval rejection;
- redaction/no secret snapshot;
- rollback delta enumeration.

## 21. Acceptance Gate

- Snapshot có manifest/fingerprint và immutable raw.
- Raw/normalized/canonical/derived stages tách rõ.
- Mọi source row có mapping outcome.
- Dry-run và apply dùng cùng plan/transformer.
- Approval bị vô hiệu khi input/version đổi.
- Import order tôn trọng dependency.
- Writer default dry-run và production-safe.
- Resume/retry không nhân đôi.
- Reconciliation có count/money/relation/calculation gates.
- Browser không dual-write.
- Rollback sau Firebase write xử lý delta trước đổi routing.
- Không PII/secret/raw snapshot vào Git/log.
