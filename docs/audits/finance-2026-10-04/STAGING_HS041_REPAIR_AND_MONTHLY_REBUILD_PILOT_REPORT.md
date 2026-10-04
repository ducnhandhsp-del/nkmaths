# Pilot staging repair HS041 và rebuild báo cáo tháng 7/8

Ngày 04/10/2026. **Kết quả: PASS trong staging pilot; staging đã khóa lại.**

## Runbook và backup

- Mở pilot staging 15 phút theo routing runbook, toàn bộ 7 domain chuyển sang `FIREBASE_WRITE`.
- Backup trước pilot: `gs://ltnk-staging-20260715-firestore-backup/ready-20261004T0802`.
- Firestore export xác minh độc lập: `done=true`, `operationState=SUCCESSFUL`, 5.311 document.
- Sau read-back, staging đã trở về `globalWriteLocked=true`, `readyRouting.mode=locked`, toàn bộ domain `FIREBASE_READ`.

## Repair HS041

Đúng phiếu `payments/PT-260809-HS041-MS3M` được chuyển `draft` v1 → `confirmed` v2. Không đổi số tiền 600.000đ, ngày thu 09/08/2026, học sinh, người thu hoặc `tuitionPeriodId`.

Kỳ `tuitionAccounts/HS041/periods/period-2026-08-29` được read-back đúng: due 600.000đ, paid 600.000đ, balance 0, status `paid`, version 1. Kỳ không bị ghi lại. Audit repair: `6RZAvkzzBNOY9qtHetMt`.

## Rebuild riêng từng tháng

| Tháng | Thu | Chi | Kết quả |
|---|---:|---:|---|
| 07/2026 | 66 phiếu / 41.200.000đ | 3 / 2.663.000đ | `verified=true` |
| 08/2026 | 65 phiếu / 39.150.000đ | 3 / 3.432.000đ | `verified=true` |

Mỗi tháng đều rebuild qua reports contract, tạo đủ 4 domain summary: training, operations, finance, scores. T8 thay đổi từ preview trước repair 64 / 38.550.000đ thành 65 / 39.150.000đ do xác nhận HS041.

## Bằng chứng

- `output/audits/finance-2026-10-04/staging-hs041-repair-apply.json`
- `output/audits/finance-2026-10-04/staging-rebuild-2026-07-apply.json`
- `output/audits/finance-2026-10-04/staging-rebuild-2026-08-apply.json`
- `output/audits/finance-2026-10-04/staging-hs041-finance-readonly-check.json`
- `output/audits/finance-2026-10-04/routing-staging-hs041-pilot.json`
- `output/audits/finance-2026-10-04/routing-staging-hs041-pilot-lock.json`

Giới hạn: đây là pilot staging, không phải production repair/deploy. Production chưa bị ghi và chưa rebuild theo kết quả này.
