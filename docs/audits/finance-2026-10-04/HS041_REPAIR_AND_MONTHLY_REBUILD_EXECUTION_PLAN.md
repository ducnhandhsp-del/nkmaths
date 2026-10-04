# Kế hoạch repair HS041 và rebuild báo cáo tháng 7/8

Ngày 04/10/2026. Trạng thái: **dry-run đạt; chưa ghi production**.

## Quyết định và phạm vi

Owner xác nhận HS041 (Đinh Nhi Như Ý, lớp 11A) đã nộp 600.000đ. Chỉ repair phiếu hiện có `PT-260809-HS041-MS3M`; không tạo chứng từ mới, không sửa tiền, ngày thu, học sinh, kỳ, người thu hoặc aggregate của kỳ.

Đã sửa các công cụ migration, verify, smoke và migration metadata tháng để chỉ coi `confirmed` (hoặc legacy không có `status`) là khoản thực thu. `draft`, `voided`, `cancelled` không được cộng vào aggregate hay parity. Unit test đạt.

## Preview đã kiểm tra

| Hạng mục | Kết quả |
|---|---|
| Phiếu HS041 trước repair | draft, v1, 600.000đ, paidDate 09/08/2026 |
| Kỳ HS041 trước repair | paid, v1, due/paid 600.000đ, balance 0 |
| Repair thay đổi | chỉ trạng thái phiếu, timestamp, version, audit |
| Rebuild tháng 07 | 66 phiếu / 41.200.000đ; snapshot cũ 57 / 34.600.000đ |
| Rebuild tháng 08 trước repair | 64 phiếu / 38.550.000đ; chưa có snapshot |
| Rebuild tháng 08 sau repair | dự kiến 65 phiếu / 39.150.000đ |

Artifacts nội bộ (có dữ liệu vận hành, git-ignore):

- `output/audits/finance-2026-10-04/hs041-repair-preview.json`
- `output/audits/finance-2026-10-04/rebuild-2026-07-preview.json`
- `output/audits/finance-2026-10-04/rebuild-2026-08-preview.json`

## Thứ tự apply bắt buộc

1. Khóa ghi production với lý do repair có chủ đích.
2. Tạo và xác minh backup production mới.
3. Chạy repair HS041 với exact target/version guard, transaction, audit và read-back.
4. Rebuild tháng 07/2026 qua reports command; đối soát snapshot finance với query phiếu đã ghi nhận theo `paidDate`.
5. Rebuild tháng 08/2026 qua reports command; query lại sau repair, rồi đối soát tương tự.
6. Kiểm tra audit, version và changed fields của từng thao tác; chỉ sau đó mới mở khóa ghi production.

Mỗi lệnh apply yêu cầu approval token riêng, backup cùng ngày và routing đang khóa. Nếu target/version, số liệu query hoặc backup guard thay đổi, lệnh phải dừng thay vì tự suy diễn.

## Không thuộc phạm vi

- Không sửa 9 phiếu tháng 7: chúng giải thích độ cũ của snapshot, không phải dữ liệu sai.
- Không sửa tuition month, phân bổ kỳ hoặc period rental.
- Không đồng bộ production sang staging trong repair này.
- Không deploy UI hay thay đổi schema.
