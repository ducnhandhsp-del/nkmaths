# Gate C — Giáo viên, Lớp và Đăng ký lớp

## Kết quả

Gate C hoàn tất ngày 18/07/2026 theo thứ tự snapshot → dry-run → apply/verify dev → dry-run → apply/verify staging. Production tiếp tục dùng GAS; các domain `training` và `enrollment` trên Firebase vẫn khóa ghi.

| Kiểm tra | Dev | Staging |
|---|---:|---:|
| Giáo viên | 2 | 2 |
| Lớp | 10 | 10 |
| Đăng ký lớp | 86 | 86 |
| Đăng ký active / closed | 80 / 6 | 80 / 6 |
| Liên kết lớp → giáo viên | 10/10 | 10/10 |
| Liên kết đăng ký → học sinh | 86/86 | 86/86 |
| Liên kết đăng ký → lớp | 86/86 | 86/86 |
| Document kiểm tra/khớp | 98/98 | 98/98 |
| Mismatch | 0 | 0 |
| Lỗi critical/high | 0 | 0 |
| Control gate | Đạt | Đạt |

## Bằng chứng không chứa PII

- Source checksum: `8367883badfa9cb4b55031a814dc2f743b9e202c9a19e2761ddf632428934f0a`.
- Plan hash: `1991629e240e7f4fff2983eb5fe31bc6ef8cbed800cf2e0496d705963d7f25ad`.
- Target checksum: `766cd93e3ac46d290f36f55635473ad1d4a781a0c8ce858a2b5656d4c7918573`.
- Snapshot/report chi tiết nằm trong `output/migration/training/` và được Git ignore.
- Report sanitize không chứa tên, điện thoại, email, ghi chú hoặc payload document.

## Quyết định chuyển đổi

- `MaGV` được ưu tiên như mã. Hai class row legacy đặt tên vào field này được resolve bằng tên chuẩn hóa unique-only; không có override thủ công.
- `Buoi1/Buoi2/Buoi3` chỉ lưu ngày trong tuần và giờ bắt đầu. Firestore cần khoảng thời gian nên migration suy ra giờ kết thúc sau 90 phút và đánh dấu `scheduleEndTimeDerived=true`.
- Số lịch hợp lệ quyết định `sessionsPerWeek` và target chu kỳ `4/8/12`.
- Enrollment `active` giữ mở; `transferred/inactive` chuyển thành `closed` nhưng giữ `legacyStatus`.
- Mỗi enrollment snapshot học phí/target từ lớp để bảo toàn lịch sử cho Gate F.

## Guardrail

- Orphan giáo viên/học sinh/lớp, duplicate ID, nhiều enrollment active, interval overlap và current-class parity mismatch đều fail-closed.
- Apply kiểm tra toàn bộ student dependency đã tồn tại từ Gate B.
- Target có document ngoài batch hiện tại thì dừng.
- Staging apply bắt buộc dùng dev verification cùng source checksum và plan hash.
- Firebase write vẫn khóa; production GAS không thay đổi.

## Phạm vi đối soát

Đối soát 100% áp dụng cho dữ liệu mà protected `getData` và `getScores` hiện cung cấp: 2 giáo viên, 10 lớp và 86 đăng ký. Các field lịch sử của sheet Lớp không có trong response hiện hành không được tự suy đoán, ngoại trừ end time 90 phút được đánh dấu rõ. Full raw-Sheets audit vẫn thuộc Gate I trước mọi quyết định production cutover.
