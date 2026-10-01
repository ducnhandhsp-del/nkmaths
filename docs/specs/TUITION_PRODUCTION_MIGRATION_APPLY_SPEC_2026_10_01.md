# Spec — guarded apply migration học phí production

Ngày: 01/10/2026  
Trạng thái: **đã apply production và verify hậu apply đạt**

## Mục tiêu

Chuyển dữ liệu học phí production từ cycle cũ sang kỳ tháng neo theo ngày bắt đầu học, giữ nguyên lịch sử thu tiền và cho phép đối soát lại bất kỳ lúc nào. Apply là idempotent: chạy lại cùng `planHash` không tạo thêm thỏa thuận/kỳ và không sửa số tiền, ngày thu hoặc trạng thái của phiếu cũ.

## Phạm vi ghi

Với plan đã apply `d5771dfed82c6036f0d47d805593c86dd57000e33b8e88e867c486f9209089e0`:

- Tạo **93** tài liệu `tuitionAgreements` theo mức lớp đã chốt; mức 500.000đ và các mức lệch lịch sử được giữ ở `legacyCycleOverride` của đúng kỳ cũ, không ép toàn bộ lịch sử về 600.000đ.
- Tạo **323** kỳ tại `tuitionAccounts/{studentId}/periods/{period-YYYY-MM-DD}`. Kỳ có metadata T6/T7 và override cycle cũ để truy nguyên.
- Gắn `tuitionPeriodId`, `tuitionPeriodPath`, phương thức mapping và `migrationPlanHash` cho **171** phiếu đã map. Không đổi `amount`, `paidDate`, `status`, `tuitionMonth` hoặc `tuitionYear`.
- Phiếu của 5 học sinh đã nộp đủ và nghỉ (`HS028`, `HS033`, `HS035`, `HS036`, `HS045`) vẫn giữ nguyên lịch sử; không tạo agreement/kỳ/công nợ mới. Có 1 phiếu 600.000đ thuộc nhóm này được loại khỏi mapping mới.
- Không xóa cycle, không sửa phiếu chi, không tự điều chỉnh amount lịch sử và không thêm màn duyệt trong UI.

## Guard bắt buộc

Lệnh apply chỉ chạy khi đồng thời đạt tất cả điều kiện sau:

1. Project đúng `ltnk-prod-20260728`, report ở trạng thái `ready_for_apply_manifest`, manifest có cùng `planHash` và `applyEligibility=true`.
2. Người vận hành truyền đúng `--approve-plan <planHash>` và token xác nhận đầy đủ:
   `CONFIRM-PRODUCTION-TUITION-MIGRATION-D5771DFED82C`.
3. Production đang `globalWriteLocked=true` và mọi domain ở chế độ `FIREBASE_READ`.
4. Có backup Firestore export thành công trong vòng 24 giờ, đúng project, có URI `gs://...` và báo cáo backup xác nhận routing đã khóa.
5. Số lượng và tổng tiền phiếu còn hiệu lực trên production vẫn là `170` và `104.150.000đ`; payment amount/student/mapping không thay đổi sau dry-run.
6. Không có immutable conflict với agreement/kỳ đã tồn tại. Nếu có conflict, lệnh dừng trước mọi ghi nghiệp vụ.

## Quy trình vận hành

### 1. Kiểm tra preflight, chưa ghi

```powershell
npm.cmd run tuition:migration:apply -- `
  --approve-plan d5771dfed82c6036f0d47d805593c86dd57000e33b8e88e867c486f9209089e0 `
  --output docs/audits/TUITION_MIGRATION_PRODUCTION_APPLY_PREFLIGHT_2026-10-01.json
```

Kết quả phải là `preflight_ready`, conflict bằng 0. Preflight có thể chạy khi routing đang read-only.

### 2. Khóa ghi production

```powershell
node scripts/firebase-ready/routing.mjs `
  --env production --mode lock `
  --reason "Tuition production migration backup and guarded apply 2026-10-01" `
  --approval CONFIRM-PRODUCTION-LOCK `
  --report docs/audits/TUITION_MIGRATION_PRODUCTION_ROUTING_LOCK_2026-10-01.json
```

### 3. Tạo backup trước khi ghi

Bucket production đã xác nhận: `ltnk-prod-20260728-firestore-backup`.

```powershell
node scripts/firebase-ready/managed-backup.mjs production `
  --bucket ltnk-prod-20260728-firestore-backup `
  --report docs/audits/TUITION_MIGRATION_PRODUCTION_BACKUP_2026-10-01.json
```

Chỉ tiếp tục khi report có `completed=true`, đúng project và URI export tồn tại.

### 4. Apply guarded

```powershell
npm.cmd run tuition:migration:apply -- `
  --apply `
  --approve-plan d5771dfed82c6036f0d47d805593c86dd57000e33b8e88e867c486f9209089e0 `
  --backup-report docs/audits/TUITION_MIGRATION_PRODUCTION_BACKUP_2026-10-01.json `
  --ack CONFIRM-PRODUCTION-TUITION-MIGRATION-D5771DFED82C `
  --output docs/audits/TUITION_MIGRATION_PRODUCTION_APPLY_2026-10-01.json
```

Job ghi marker `migrationBatches/tuition-production-migration-d5771dfed82c6036f0d47d80` với trạng thái `applying`, sau đó chuyển thành `applied`. Batch Firestore tối đa 350 writes/lần; ghi lại an toàn nếu phải chạy lại cùng plan.

## Kiểm tra sau apply

- Đọc migration batch, xác nhận `status=applied`.
- Đếm đủ 93 agreement và 323 period theo plan; xác nhận 171 payment có `tuitionPeriodId` đúng kỳ.
- Xác nhận tổng payment vẫn 172 phiếu / 105.350.000đ; 1 phiếu nhóm học sinh đã nghỉ không bị gắn kỳ mới.
- Chạy lại dry-run read-only và lưu report parity sau apply.
- Verifier hậu apply đã đạt: 93 agreement, 323 kỳ, 171 liên kết phiếu, 1 phiếu nhóm nghỉ được giữ nguyên và parity tổng tiền đạt.
- Giữ production ở read-only cho đến khi kiểm tra xong. Việc mở khóa ghi là một thao tác vận hành riêng, không nằm trong migration job.

## Rollback

Không rollback bằng cách sửa/xóa lịch sử trong app. Nếu post-apply verification thất bại, giữ routing khóa, lưu batch ở trạng thái sự cố và khôi phục Firestore export vào project phục hồi riêng để đối chiếu. Việc restore production chỉ thực hiện theo runbook incident có backup và quyết định của owner.
