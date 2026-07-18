# Gate B — Học sinh dev/staging

## Kết quả

Gate B hoàn tất ngày 18/07/2026 theo thứ tự bắt buộc: snapshot GAS → dry-run → apply/verify dev → dry-run → apply/verify staging. Production tiếp tục đọc/ghi qua GAS; Firebase Học sinh chỉ đọc và write gate vẫn khóa.

| Kiểm tra | Dev | Staging |
|---|---:|---:|
| Dòng nguồn | 84 | 84 |
| Document dự kiến | 84 | 84 |
| Lỗi critical/high | 0 | 0 |
| Document kiểm tra | 84 | 84 |
| Khớp nội dung | 84 | 84 |
| Mismatch | 0 | 0 |
| Control gate | Đạt | Đạt |

## Bằng chứng không chứa PII

- Source checksum: `bdea864b335d17d8b4a7a8872a7b41e1e1d0a39c839c3c64c78a55767244548e`.
- Plan hash: `65bcaa6e5982ee9c631462916fa8c456b0fb8aa308c3d3073e624c732b99c2c5`.
- Target checksum: `e6e12ce20b5446ef0b486b6efddea7f5745878fecf2f034f786a2c4bb1571441`.
- Snapshot và report chi tiết nằm trong `output/migration/students/`, được Git ignore vì chứa hoặc liên quan dữ liệu thật.
- Report được sanitize: không ghi tên, số điện thoại, địa chỉ, ghi chú hay payload document.

## Guardrail đã khóa

- ID ổn định theo Gate A; duplicate ID fail-closed.
- Ngày nghiệp vụ chuyển về `YYYY-MM-DD`; ngày sai fail-closed.
- Số điện thoại luôn giữ dạng string.
- Học sinh inactive thiếu ngày kết thúc bị chặn.
- Target có document ngoài migration batch hiện tại thì apply dừng.
- Staging apply bắt buộc có file dev verification cùng source checksum và plan hash, với `84/84` khớp.
- Routing `students` ở dev/staging là `FIREBASE_READ` nhưng `writeSource=locked`, `writesEnabled=false`.

## Phạm vi đối soát

Đối soát 100% ở Gate B là toàn bộ 84 record và các field Học sinh mà protected action `getData` đang cung cấp cho production Admin app. Các quan hệ Lớp/Đăng ký được giữ bằng ID ổn định nhưng chỉ được kiểm tra liên kết đầy đủ ở Gate C. Gate này chưa chuyển thao tác thêm/sửa/xóa Học sinh sang Firebase và chưa đổi UI production.

## Exit gate

- Functions tests đạt, gồm transformer và fail-closed cases.
- TypeScript lint và production build phải đạt tại checkpoint Gate B.
- Dev và staging verify độc lập `84/84`, mismatch `0`.
- Production GAS không thay đổi.
- Gate C chỉ mở sau checkpoint Git của Gate B.
