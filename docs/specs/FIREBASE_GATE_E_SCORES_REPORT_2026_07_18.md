# Gate E — Điểm số

## Kết quả

Gate E hoàn tất ngày 18/07/2026 theo thứ tự contract/migration test → Firestore Rules Emulator → snapshot thật → dry-run → apply/verify dev → apply/verify staging → verify độc lập sau cùng. Production tiếp tục dùng GAS; domain `scores` trên Firebase chỉ đọc và khóa ghi.

| Kiểm tra | Dev | Staging |
|---|---:|---:|
| Bài kiểm tra nguồn/đích | 1/1 | 1/1 |
| Dòng điểm nguồn/đích | 0/0 | 0/0 |
| Học sinh trong roster | 10 | 10 |
| Bài draft | 0 | 0 |
| Bài đang nhập | 1 | 1 |
| Bài đã chốt | 0 | 0 |
| Kết quả còn thiếu | 10 | 10 |
| Document kiểm tra/khớp | 1/1 | 1/1 |
| Mismatch | 0 | 0 |
| Lỗi/cảnh báo | 0 | 0 |
| Control gate | Đạt | Đạt |

`missing=10` là trạng thái nghiệp vụ hợp lệ vì bài đang ở `entering`, chưa phải `finalized`. Migration không tự tạo điểm, không đổi trạng thái và không coi học sinh chưa nhập là điểm 0.

## Bằng chứng không chứa PII

- Source checksum: `6404af5781c6f5b4aff03dc9c5672059b89494d50d9ac32cece44541f55f0558`.
- Plan hash: `c0908e35068313264a3ce59fbff20cf67341242ff8c4c3ba329c20a86098ae19`.
- Target checksum: `227d882c26e2b1e54fdd0c622d24495894d6b01651f4bda52630a7012cba68f9`.
- Snapshot và report máy nằm trong `output/migration/scores/`, được Git ignore.
- Report sanitize không chứa tên bài, chủ đề, ghi chú, tên học sinh hoặc nhận xét.

## Guardrail và kiểm thử

- Chỉ chấp nhận snapshot `scores-v2` có roster và result version cho mọi assessment.
- Roster GAS được chuyển sang student ID canonical và tự tính lại độc lập từ enrollment, ngày bài kiểm tra và vòng đời học sinh.
- Assessment phải liên kết đúng class; lesson/teacher được kiểm tra nếu source có tham chiếu.
- Score ngoài roster, sai trạng thái, vượt thang điểm hoặc `absent/exempt` mang giá trị đều chặn toàn batch.
- Assessment `finalized` bắt buộc không còn học sinh thiếu kết quả.
- Duplicate điểm giống hệt được collapse có đối soát; duplicate xung đột chặn apply.
- Staging apply bắt buộc dùng dev verification cùng source checksum và plan hash.
- Functions contract/migration tests và Firestore Rules Emulator đạt.
- Rules cho `assessments/scores` đã có từ foundation: owner/admin chỉ đọc có giới hạn, mọi ghi trực tiếp từ browser bị chặn. Gate E không cần thay Rules production.

## Exit gate

- Dev và staging verify độc lập `1/1`, mismatch `0`, control gate đạt.
- Domain routing `scores` là `FIREBASE_READ`, contract `scores-v3-firestore`, `writesEnabled=false`.
- Production GAS, giao diện app production và Parent Portal không thay đổi.
- Gate F chỉ mở sau checkpoint Git Gate E.
