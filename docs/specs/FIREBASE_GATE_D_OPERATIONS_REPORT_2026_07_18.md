# Gate D — Lịch dạy & Vận hành

## Kết quả

Gate D hoàn tất ngày 18/07/2026 theo thứ tự contract/Rules test → snapshot → dry-run → apply/verify dev → dry-run → apply/verify staging. Production tiếp tục dùng GAS; domain `operations` trên Firebase khóa ghi.

| Kiểm tra | Dev | Staging |
|---|---:|---:|
| Buổi học | 100 | 100 |
| Dòng điểm danh nguồn | 769 | 769 |
| Document điểm danh unique | 766 | 766 |
| Duplicate identical đã collapse | 3 | 3 |
| Học sinh tombstone lịch sử | 1 | 1 |
| Yêu cầu nghỉ học | 0 | 0 |
| Document kiểm tra/khớp | 867/867 | 867/867 |
| Mismatch | 0 | 0 |
| Lỗi critical/high | 0 | 0 |
| Control gate | Đạt | Đạt |

## Bằng chứng không chứa PII

- Source checksum: `7b1589ba0a3f258ded73599dcca545c8d4df218e374557442d79058d87547d0a`.
- Plan hash: `eded3a917ad3ead93a455392f1d9d261a6fb9c96ca169ed5cd284e6ac87353ee`.
- Target checksum: `e043d45fe4138e3a4c263ed6228f92c493600613f9aec888ecce08483f9b0e91`.
- Snapshot/report chi tiết nằm trong `output/migration/operations/` và được Git ignore.
- Report sanitize không chứa tên, nội dung buổi học, bài tập, lý do nghỉ hoặc ghi chú điểm danh.

## Ngoại lệ legacy được bảo toàn

- 148 attendance không có enrollment bao phủ đúng ngày. `enrollmentId` là optional nên attendance vẫn được giữ đầy đủ, gắn `legacyEnrollmentUnresolved=true`; migration không kéo lùi ngày enrollment hoặc gán sang lớp khác.
- 3 dòng nguồn trùng hoàn toàn theo `lessonSession + student` được collapse thành một document vì Firestore dùng student ID làm khóa. Outcome `766 + 3 = 769` khớp nguồn.
- Một student code chỉ còn trong điểm danh lịch sử được tạo tombstone `inactive`, `visibility=historical-only`; Gate H phải ẩn tombstone khỏi danh sách học sinh hiện tại.
- Một buổi không có lớp nhưng toàn bộ attendance là `extra` được giữ dưới dạng lesson `extra`, `legacyClassUnassigned=true`; không tạo lớp giả.
- `CaDay` chỉ có giờ bắt đầu nên end time được suy ra sau 90 phút và đánh dấu `scheduleEndTimeDerived=true`.
- Source hiện có 0 leave request. Collection và Rules vẫn được tạo để không bỏ chức năng Vận hành ở các delta sau.

## Guardrail và kiểm thử

- Orphan lớp của buổi regular, trạng thái điểm danh sai, duplicate xung đột, business-key trùng và dependency thiếu đều fail-closed.
- Apply kiểm tra dependency từ Gate B/C trước khi ghi.
- Staging apply bắt buộc dùng dev verification cùng source checksum và plan hash.
- Functions contract/migration tests đạt.
- Firestore Rules Emulator đạt; browser đọc có limit nhưng không được ghi `leaveRequests`.
- Rules đã deploy riêng lên `ltnk-dev-20260715` và `ltnk-staging-20260715`; không deploy production, Functions hoặc Hosting.

## Exit gate

- Dev và staging verify độc lập `867/867`, mismatch `0`.
- Source attendance outcome đối soát `766 unique + 3 duplicate identical = 769 rows`.
- Firebase write vẫn khóa và production GAS không thay đổi.
- Gate E chỉ mở sau checkpoint Git Gate D.
