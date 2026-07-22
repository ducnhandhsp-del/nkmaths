# CR-I-001 - Firebase write foundation

## Gate

Gate I - Nền tảng ghi Firebase dùng chung.

## Vấn đề

Thuê phòng đã có idempotency, audit và routing guard riêng, nhưng các phân hệ còn lại chưa có contract lệnh ghi và guard dùng chung. Mở khóa trực tiếp sẽ tạo nguy cơ sai contract hoặc ghi sau khi pilot hết hạn.

## Thay đổi được duyệt

- Thêm `write-command-v1` với `requestId`, `payload`, `expectedVersion` và `reason`.
- Thêm guard chung kiểm tra global lock, domain state, nguồn đọc/ghi, contract và thời hạn pilot.
- Chuẩn hóa audit: chỉ lưu danh sách field, version, lý do và hash trước/sau; không lưu payload thô.
- Giữ toàn bộ dev/staging/production ở trạng thái khóa ghi sau Gate I.

## Phạm vi dữ liệu

Không đổi schema nghiệp vụ. Audit log chuyển sang `schemaVersion: 2`; idempotency key giữ nguyên contract hiện tại.

## Kiểm thử

- Unit test contract/guard/audit.
- Firebase Rules test bảo đảm client không thể ghi trực tiếp.
- Emulator integration hiện hữu bảo đảm Auth, idempotent replay và rental E2E không hồi quy.
- `npm.cmd run lint` và `npm.cmd run build`.

## Rollback

Revert commit Gate I. Không cần phục hồi dữ liệu vì gate này không mở khóa hoặc ghi dữ liệu thật.

## Mức thay đổi

Mức vàng: bổ sung contract nền tảng tương thích ngược, không deploy production và không đổi business schema.
