# Báo cáo triển khai Thuê phòng Firebase R1-dev

**Ngày:** 16/07/2026  
**Worktree:** `C:\Users\Admin\QUAN_LY_TOAN_NK_FIREBASE`  
**Branch:** `codex/firebase-foundation`  
**Phạm vi:** local/Emulator và Firebase dev; chưa triển khai staging hoặc production.

## 1. Kết luận

R1-dev đã hoàn thành phần schema, Functions, bảo mật, migration dữ liệu thật và đối soát trên Firebase dev.

- Hóa 12 được xác nhận bắt đầu thực tế ngày **14/06/2026**.
- Kỳ Hóa 12 tháng 06/2026 giữ đúng dữ liệu GAS/Sheets: **6 buổi, phải thu 360.000đ, hạn 27/06/2026**.
- Kỳ lịch sử này được khóa (`frozen=true`) để thao tác rebuild không tự đổi thành 7 buổi/420.000đ.
- Dry-run đạt: `critical/high = 0`, chênh lệch tiền `0đ`.
- Import Firebase dev thành công; đọc lại khi apply khớp **78/78 document**.
- Lượt verify độc lập sau import tiếp tục khớp **78/78 document**, mismatch `0`.
- Backend routing Thuê phòng đang ở `FIREBASE_READ`, `writesEnabled=false`, `globalWriteLocked=true`.
- App production vẫn chạy GAS/Google Sheets và không bị ảnh hưởng.

Plan hash đã apply:

`f4117077bbfddc5346cca4cc61c4748dc612373a13cc3e6e8883599033144746`

## 2. Các phần đã làm

### Schema Firestore

| Path | Vai trò |
|---|---|
| `rentalSlots/{slotId}` | Suất thuê, giá snapshot, trạng thái và version |
| `rentalSlots/{slotId}/scheduleRules/{ruleId}` | Lịch tuần có khoảng hiệu lực |
| `rentalPeriods/{slotId}_{YYYY-MM}` | Kỳ thuê tháng dẫn xuất; hỗ trợ khóa lịch sử |
| `rentalPayments/{paymentId}` | Phiếu thu append-only; void thay vì hard delete |
| `rentalPricePlans/{planId}` | Bảng giá backend-authoritative 60.000đ/70.000đ |
| `monthlySummaries/rental_{YYYY-MM}` | Tổng hợp Thuê phòng theo tháng |
| `migrationBatches/{batchId}` | Manifest, checksum, plan hash và kết quả verify |
| `idempotencyKeys/{requestId}` | Chống ghi trùng khi retry |
| `auditLogs/{auditId}` | Nhật ký actor/action/entity/request |
| `uniqueKeys/rentalReceipt_{receipt}` | Khóa duy nhất số phiếu |

Không tạo document theo từng buổi/ngày. Không import `rentalPrivateProfiles` trong pilot này.

### Cloud Functions

Contract `rental-firebase-v1`, calculation `rental-calendar-month-v1`:

- `rentalGetMonth`
- `rentalCreateSlot`
- `rentalUpdateSlot`
- `rentalEndSlot`
- `rentalCollectPeriod`
- `rentalVoidPayment`
- `rentalRebuildPeriods`
- `rentalReconcileMonth`

Mutation có Auth/allowlist, App Check ngoài Emulator, UUID request ID, expected version, transaction, audit và idempotency. Mutation cloud chỉ được mở ở dev khi routing cho phép; staging/prod fail-closed.

### Migration và dữ liệu thật

- Đọc GAS bằng action read-only sau khi Emulator end-to-end đạt.
- Snapshot raw có PII chỉ nằm trong `output/` bị Git ignore.
- Report chỉ có hash, count và số tiền; không chứa token hoặc số điện thoại.
- Target ID không chứa tên hoặc số điện thoại.
- Apply bị giới hạn cứng cho project `ltnk-dev-20260715` và yêu cầu đúng plan hash.
- Existing target thuộc batch khác sẽ chặn apply.
- Quyết định Hóa 12 được lưu thành resolution có ref hash, lý do, người duyệt và thời điểm duyệt.

Dữ liệu đã import vào dev:

- 12 tháng: 06/2026–05/2027.
- 4 suất active.
- 10 schedule rules.
- 46 kỳ tháng.
- 4 phiếu thu.
- 2 bảng giá.
- 12 monthly summaries.
- Tổng cộng 78 planned documents.
- Tổng phải thu source/target: **28.920.000đ / 28.920.000đ**.
- Tổng đã thu source/target: **1.740.000đ / 1.740.000đ**.
- Chênh lệch: **0đ**.

Hai variance lịch sử được giữ có chủ đích:

- Văn 6 tháng 06/2026 đã thu: giữ snapshot 2 buổi/120.000đ.
- Hóa 12 tháng 06/2026 theo xác nhận owner: giữ snapshot 6 buổi/360.000đ, bắt đầu thực tế 14/06/2026.

## 3. Kiểm thử đã đạt

- Functions TypeScript build và test.
- Foundation contract tests.
- Rental calculator fixture tháng 07/2026: 39 buổi, 2.340.000đ.
- Migration plan fixture và test resolution lịch sử.
- Firestore Rules: bounded reads đạt; direct client write bị từ chối.
- Emulator E2E: Auth → create slot → idempotent replay → rebuild → get month → collect → payment replay → reconcile → unauthenticated deny.
- Firebase dev deploy: Rules/Indexes và 8 Rental Functions tại `asia-southeast1`.
- Dev smoke: foundation health HTTP 200; callable thiếu Auth bị từ chối HTTP 401.
- Migration apply readback: 78/78 matched.
- Migration verify độc lập: 78/78 matched.

## 4. Kế hoạch tiếp theo

R1-dev đã đạt điều kiện dữ liệu. Chưa đưa sang staging trong lần này.

1. Chốt checkpoint Git cho R1-dev và lưu plan hash/batch report.
2. Chuẩn bị staging rehearsal bằng snapshot đã phê duyệt; giữ write lock.
3. Deploy schema/Functions lên staging, dry-run và import bằng plan hash riêng của staging.
4. Đối soát staging 100%, chạy callable smoke có Auth/App Check và kiểm tra UI Thuê phòng đọc Firebase.
5. Chỉ mở pilot write trên staging sau khi backup/rollback checklist đạt.
6. Sau pilot ổn định mới lập kế hoạch chạy song song Firebase–Sheets; chưa cutover production.

## 5. Rủi ro còn lại

- Hai kỳ lịch sử Văn 6 và Hóa 12 bị khóa có chủ đích; thay đổi lịch sau này không được phép rebuild ngược hai kỳ này.
- Chưa có staging rehearsal, UI pilot staging, backup/restore drill hoặc parallel run.
- Production chưa chuyển dữ liệu và vẫn dùng GAS/Sheets.
