# Gate F — Học phí & Thu chi

## Kết quả

Gate F hoàn tất ngày 18/07/2026 theo thứ tự contract/migration test → Firestore Rules Emulator → snapshot thật → dry-run → parity độc lập với engine UI → apply/verify dev → apply/verify staging. Production tiếp tục dùng GAS; domain `finance` trên Firebase chỉ đọc và khóa ghi.

| Kiểm tra | Dev | Staging |
|---|---:|---:|
| Phiếu thu nguồn/đích | 41/41 | 41/41 |
| Tổng thu nguồn/đích | 24.800.000đ / 24.800.000đ | 24.800.000đ / 24.800.000đ |
| Phiếu chi nguồn/đích | 3/3 | 3/3 |
| Tổng chi nguồn/đích | 2.663.000đ / 2.663.000đ | 2.663.000đ / 2.663.000đ |
| Tuition accounts | 84 | 84 |
| Tuition cycles | 88 | 88 |
| Cycle đã đóng | 41 | 41 |
| Cycle cần thu | 33 | 33 |
| Tổng cần thu | 19.800.000đ | 19.800.000đ |
| Attendance unique dùng tính chu kỳ | 678 | 678 |
| Document kiểm tra/khớp | 216/216 | 216/216 |
| Mismatch | 0 | 0 |
| Lỗi critical/high | 0 | 0 |
| Control gate | Đạt | Đạt |

Phân loại account tại snapshot: 31 `due`, 2 `overdue`, 4 `inactive`; không có `needs_review`, `no_schedule` hoặc `not_started`.

## Bằng chứng không chứa PII

- Source checksum: `e0ae67f2d5343607d8dacc4eed84ff31c217a3242d66b82d63eaa15049478530`.
- Plan hash: `3a94cdac661258e47a4c9551cb6efa3bd5a89af4114ed8ecfb566f9ba497b56f`.
- Target checksum: `053cd8a0ab6115240555e3b225ae944d3d3ee5bf4bbf846ab1e83072c0570d73`.
- Calculation version: `tuition-cycle-v1-2026-07-11`.
- Snapshot/report máy nằm trong `output/migration/finance/`, được Git ignore.
- Report sanitize không chứa tên học sinh, người nộp, người chi, nội dung hoặc ghi chú.

## Parity với engine production

- Script parity gọi trực tiếp `getTuitionAccountState` hiện dùng trong UI và so sánh aggregate với transformer Firebase.
- Lần chạy đầu đã chặn apply; chẩn đoán buộc oracle mô phỏng đúng adapter class của UI và sửa aggregate transformer từng tính dư 16 attendance ở nhóm target 0. Dữ liệu chưa được ghi khi phát hiện.
- Sau sửa, UI và transformer khớp: 84 accounts, 88 cycles, 33 collectible cycles, 19.800.000đ outstanding.
- `NgàyThu` vẫn quyết định doanh thu; `ThangHP/NamHP` chỉ là nhãn đối soát. Không tạo nợ theo việc sang tháng mới.
- Mỗi phiếu thu dương đóng một cycle; tiền thực thu khác mức chuẩn không bị tự phân bổ hoặc suy diễn thiếu/thừa.

## Guardrail và kiểm thử

- Số dòng và tổng tiền thu/chi phải khớp tuyệt đối; tiền là số nguyên VND dương.
- Chỉ attendance `present` unique theo `lesson + student`, trong vòng đời học sinh và không thuộc buổi nghỉ, được tính tiến độ.
- ID trùng, orphan reference, ngày/tiền/phương thức/trạng thái sai đều chặn toàn batch.
- Staging apply bắt buộc dùng dev verification cùng source checksum và plan hash.
- Functions tests, UI parity test và Firestore Rules Emulator đều đạt.
- Rules finance đã có từ foundation: owner/admin chỉ đọc có giới hạn, mọi ghi trực tiếp từ browser bị chặn. Gate F không deploy production Rules/Functions/Hosting.
- Một warning có kiểm soát: `baseTuition=600.000đ` được lấy từ consensus duy nhất của toàn bộ lớp, đúng mức mặc định hiện tại.

## Exit gate

- Dev và staging verify độc lập `216/216`, mismatch `0`, control gate đạt.
- Domain routing `finance` là `FIREBASE_READ`, contract `finance-v1`, `writesEnabled=false`.
- Production GAS, giao diện app production và Parent Portal không thay đổi.
- Gate G chỉ mở sau checkpoint Git Gate F.
