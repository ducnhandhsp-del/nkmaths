# Chính sách sao chép production sang staging được owner duyệt

Ngày 04/10/2026. Mục tiêu: đưa dữ liệu nghiệp vụ staging về bản chụp production để pilot/save/read-back. Đây là sao chép một chiều, không phải đồng bộ nền và không ghi production.

## Chính sách xung đột

| Trường hợp | Xử lý |
|---|---|
| Document có ở cả hai môi trường nhưng khác | Production thắng; thay toàn bộ document staging bằng đúng snapshot production. |
| Document chỉ có ở production | Tạo trên staging với cùng ID và fields. |
| Document chỉ có ở staging | Giữ nguyên, không xóa; loại khỏi parity business-copy và ghi số lượng vào audit. |
| Rental 5 kỳ staging overdue, production unpaid | Production thắng cả trạng thái/version; không trộn repair staging vào copy. |
| Rental 4 kỳ production đã trả | Copy period, payment và `uniqueKeys/rentalReceipt_*` dependency từ production. |
| Snapshot monthly summaries | Copy snapshot production; rebuild staging là thao tác riêng sau copy/pilot được duyệt. |
| `settings`, users, routing, audit, idempotency, jobs/outbox | Không copy/không ghi đè. |

## Guard và rollback

- Staging bắt buộc `globalWriteLocked=true` và `readyRouting.mode=locked`.
- Backup staging mới hơn hai giờ, đúng project và bucket staging là điều kiện apply.
- Hai lần đọc production phải có cùng hash/updateTime trong cửa sổ capture; khác nhau thì dừng.
- Mỗi chunk apply đọc lại target và dừng nếu target không còn đúng hash/updateTime từ manifest.
- Không hard-delete; rollback bằng managed backup staging mới tạo.
- Sau apply, đọc lại toàn bộ scope: mọi document nguồn phải khớp staging; staging-only phải còn nguyên.
- Audit mới chỉ ghi vào audit staging; audit production không bị copy.

Scope include: training/operations/scores/finance/rental business roots và subcollections; chỉ cho phép `uniqueKeys/rentalReceipt_*` làm dependency. Không copy Firebase Auth, secrets hay cấu hình môi trường.
