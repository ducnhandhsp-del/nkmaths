# Medium/Low Cleanup Spec

Ngày: 30/07/2026  
Phạm vi: Firebase Admin frontend; không đổi Firestore schema, payload ghi hoặc business logic.

## Mục tiêu

1. Dùng `normalizeClassCode` làm nguồn đọc mã lớp duy nhất ở UI/domain compatibility boundary.
2. Dùng một view-model thuần cho lịch sử điểm để desktop table và mobile card không lệch field.
3. Khóa hành vi đặc thù của `ScoreEditor` bằng test thuần, không ép editor vào `DataTable`.

## Ngoài phạm vi

- Không xóa nhánh GAS/legacy trong `useAppData` và `useDomains`; chúng vẫn là compatibility boundary.
- Không đổi schema `assessment`, roster, score hoặc class.
- Không sửa dữ liệu production.
- Không đoán tên thật cho tombstone `HS029`.

## Thay đổi

### C-01 — Canonical class code

- Mọi consumer nhận class record phải gọi `normalizeClassCode`.
- Helper chấp nhận scalar hoặc record có `MaLop`, `Mã Lớp`, `Ma Lop`, `classId`, `id` và các khóa mojibake đã biết.
- Giá trị trả về được trim, sửa mojibake và uppercase.
- Không dùng fallback `id` ở nơi input không phải class record.

### C-02 — Score history view-model

- Tạo `buildStudentScoreHistoryRows`.
- Một row chứa đủ: assessment id, ngày hiển thị, tên khảo sát, metadata, lớp, kết quả, hệ số và nhận xét.
- Cả desktop và mobile chỉ render từ cùng danh sách row.
- Giữ nguyên thứ tự mới nhất trước và empty state hiện tại.

### C-03 — ScoreEditor behavior contract

- Enter bỏ qua hàng Vắng/Miễn và không wrap.
- Chuyển Vắng/Miễn luôn xóa điểm.
- Assessment finalized khóa input/select và action lưu ở cả hai view.
- Desktop/mobile dùng cùng state và cùng hàm tạo patch.

## Acceptance criteria

1. Không còn helper cục bộ chỉ đọc `record.MaLop` trong các consumer được audit.
2. Test mã lớp bao phủ scalar, `MaLop`, khóa tiếng Việt, `classId`, `id`, chuỗi rỗng và mojibake.
3. Một assessment/entry tạo cùng sáu giá trị nghiệp vụ cho lịch sử điểm desktop/mobile.
4. Không thay đổi payload ghi hoặc collection Firestore.
5. TypeScript, domain tests, Firebase contract tests và production build đều đạt.

