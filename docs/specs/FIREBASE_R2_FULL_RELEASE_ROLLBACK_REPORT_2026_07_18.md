# Báo cáo diễn tập rollback toàn bản phát hành Firebase R2

Ngày: 18/07/2026
Project: `ltnk-staging-20260715`
Phạm vi: Firestore Rules, Cloud Functions, Admin Hosting và kiểm chứng dữ liệu staging. Production không nằm trong phạm vi.

## Kết luận

Diễn tập rollback và roll-forward toàn bản phát hành đã đạt. Staging kết thúc ở bản hiện tại, Firebase Rental giữ khóa ghi, production tiếp tục dùng GAS/Google Sheets.

- Checkpoint rollback tốt: `2a272f2`.
- Checkpoint hiện tại trước drill: `3c6fdc1`.
- Rollback deploy Rules + 11 Functions + Admin Hosting thành công.
- Job `rentalShadowObservation` được gỡ khi rollback và được tái tạo khi roll-forward, đúng hành vi của rollback toàn release.
- Roll-forward Rules + 12 Functions + Admin Hosting thành công.
- Không có thay đổi dữ liệu nghiệp vụ trong toàn bộ drill.

## Bằng chứng dữ liệu

- Backup trước rollback: 99 tài liệu.
- Checksum trước rollback: `b645510878c9868cf312497e674e936117c5d4b34557a77314075e457e953827`.
- Checksum sau rollback: giống tuyệt đối checksum trước rollback.
- Checksum sau roll-forward: giống tuyệt đối checksum trước rollback.
- Tất cả backup ghi nhận `writeLocked=true`.

## Kiểm tra ở trạng thái rollback

- Foundation health: `ok=true`, environment `staging`, region `asia-southeast1`.
- Admin Hosting `/app`: HTTP 200.
- Callable Thuê phòng không Auth: HTTP 401, bị từ chối đúng thiết kế.
- Rental integrity: 12/12 tháng đạt, drift 0.
- Thời gian deploy rollback: khoảng 128 giây; thấp hơn nhiều mục tiêu phục hồi 2 giờ.

## Kiểm tra sau roll-forward

- Foundation health: đạt.
- Admin Hosting `/app`: HTTP 200.
- Rental integrity: 12/12 tháng đạt, drift 0.
- Firebase–Sheets observation cloud: 78/78 bản ghi khớp, mismatch 0, chênh lệch 0đ, outcome `success`.
- Cloud Scheduler `rentalShadowObservation`: được tái tạo và tiếp tục lịch 03:15 Asia/Ho_Chi_Minh.

## An toàn và bảo mật

- Secret Manager staging đã được bật cho job observation.
- Hai secret version nhập sai đã bị hủy; chỉ version đã xác thực được giữ hoạt động.
- Token không được ghi vào source, report hoặc log parity.
- Không deploy Firebase production, không thay đổi app production và không mở Firebase write gate.

## Gate tiếp theo

Rollback toàn bản phát hành staging đạt. Có thể bắt đầu Parent Portal Firebase trên dev/staging; production portal vẫn giữ nguồn hiện tại cho đến khi import, parity, security, E2E và rollback riêng của Portal đều đạt.
