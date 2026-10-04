# Báo cáo sao chép dữ liệu production sang staging

Ngày 04/10/2026. **Kết quả: COPY PASS trong scope nghiệp vụ được duyệt.** Không ghi production, không mở khóa staging và không xóa tài liệu staging-only.

## Điều khiển và backup

- Source: `ltnk-prod-20260728`; target: `ltnk-staging-20260715`.
- Staging giữ `globalWriteLocked=true`, `readyRouting.mode=locked` trong toàn bộ thao tác.
- Backup trước apply: `gs://ltnk-staging-20260715-firestore-backup/ready-20261004T0723`.
- Firestore export operation độc lập: `done=true`, `operationState=SUCCESSFUL`, 2.030 document, hoàn tất `2026-10-04T07:24:02.920088Z`.
- Policy: production thắng với path chung; staging-only được giữ; settings/routing/users/audit/idempotency/jobs không copy.

## Kết quả apply và read-back

| Hạng mục | Kết quả |
|---|---:|
| Document nghiệp vụ production trong scope | 5.140 |
| Tạo mới trên staging | 3.280 |
| Cập nhật theo snapshot production | 296 |
| Đã giống sẵn | 1.564 |
| Staging-only được giữ, không xóa | 2 |
| Transaction batches | 18 |
| Read-back còn thiếu/khác với source | 0 / 0 |
| Audit staging | `iPFD96hk97b84ZH4d8OO` |

Manifest fingerprint: `5466bc443a1f383bda595b433827d8418e32e7401d7d20804a2063038cc08788`.

Hai document staging-only được giữ theo policy: phiếu QA hủy `payments/PT-260801-HS004-2LAO` và occurrence fixture mồ côi `scheduleOccurrences/occurrence-733b4faeee83d57fff3d642d`.

## Read-back mục tiêu HS041 và finance

- Phiếu `PT-260809-HS041-MS3M` đã có trên staging: draft, version 1, 600.000đ, paidDate 09/08/2026, liên kết `period-2026-08-29`.
- Kỳ HS041 đã có: due/paid 600.000đ, balance 0, status paid, version 1.
- Không tự xác nhận phiếu nháp trong copy; đây là nguyên trạng source và phải được pilot repair riêng.
- T7 staging live: 66 phiếu / 41.200.000đ; snapshot finance cũ vẫn 57 / 34.600.000đ.
- T8 staging live trước repair: 64 phiếu / 38.550.000đ; chưa có snapshot finance.

## Giới hạn và bước kế tiếp

COPY PASS chứng minh parity document trong scope approved copy, không chứng minh nghiệp vụ repair hay báo cáo đã được sửa. Staging vẫn khóa ghi. Bước tiếp theo cần một lệnh riêng: mở staging theo runbook, pilot repair xác nhận phiếu HS041, read-back phiếu/kỳ/audit, rồi rebuild T7 và T8 thành các thao tác riêng, cuối cùng khóa lại staging.

Artifacts nội bộ, git-ignore:

- `output/audits/prod-staging-copy-2026-10-04/copy-preview-current.json`
- `output/audits/prod-staging-copy-2026-10-04/approved-manifest-apply.json`
- `output/audits/prod-staging-copy-2026-10-04/copy-apply.json`
- `output/audits/finance-2026-10-04/staging-hs041-finance-readonly-check.json`
