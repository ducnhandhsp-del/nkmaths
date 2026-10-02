# Dry-run migration học phí production — 2026-10-02

- Project: `ltnk-prod-20260728`
- Chế độ: **read-only**; không ghi Firestore, không sửa phiếu/cycle lịch sử.
- Trạng thái: **blocked_for_review**
- Plan hash: `05551fc2d69fb72ba48929c9efc3ee8709c679d9ee78970e0cd655032a56c375`

## Quy mô và chính sách

| Chỉ số | Số lượng |
| --- | --- |
| Học sinh | 104 |
| Học sinh active | 87 |
| Lớp | 11 |
| Cycle cũ | 185 |
| Phiếu thu đọc được | 172 |
| Phiếu thu còn hiệu lực | 172 |
| Thỏa thuận hiện có | 93 |
| Kỳ tháng hiện có | 0 |

- Mức 600.000đ không phải mức chuẩn bắt buộc; chỉ xuất hiện khi đang là mức lớp đã cấu hình hoặc mức chiếm ưu thế trong cycle cũ.
- 18 học sinh có cycle `legacy_manual` 500.000đ được giữ ở đúng kỳ lịch sử; chưa kéo mức 500.000đ sang toàn bộ các kỳ khác nếu chưa có thỏa thuận hiệu lực.
- Các mức lệch khỏi mức lớp chiếm ưu thế được giữ ở danh sách review, không tự điều chỉnh.

## 1. Đề xuất mức theo lớp

| Mã lớp | Lớp | Đang cấu hình | Đề xuất | Quan sát cycle | Trạng thái |
| --- | --- | --- | --- | --- | --- |
| 10A | 10A | 600.000đ | 600.000đ | 600.000đ×23 | proposed |
| 10B | 10B | 600.000đ | 600.000đ | 600.000đ×1 | proposed |
| 11A | 11A | 600.000đ | 600.000đ | 600.000đ×21, 500.000đ×1 | proposed_with_outliers |
| 11B | 11B | 0đ | 0đ |  | needs_manual_rate |
| 12A | 12A | 600.000đ | 600.000đ | 600.000đ×29, 500.000đ×3, 800.000đ×2, 900.000đ×1, 1.000.000đ×1 | proposed_with_outliers |
| 12B | 12B | 600.000đ | 600.000đ | 600.000đ×17, 1.000.000đ×1 | proposed_with_outliers |
| 12C | 12C | 600.000đ | 600.000đ | 600.000đ×25, 500.000đ×13 | proposed_with_outliers |
| 6A | 6A | 600.000đ | 600.000đ | 600.000đ×13, 500.000đ×1 | proposed_with_outliers |
| 7A | 7A | 600.000đ | 600.000đ | 600.000đ×7 | proposed |
| 8A | 8A | 600.000đ | 600.000đ | 600.000đ×4, 1.200.000đ×1 | proposed_with_outliers |
| 9A | 9A | 600.000đ | 600.000đ | 600.000đ×15, 1.000.000đ×1 | proposed_with_outliers |

## 2. Đề xuất mức cá nhân

| Mã HS | Học sinh | Lớp | Mức cá nhân | Xử lý |
| --- | --- | --- | --- | --- |
| HS004 | Đinh Như Cát Tường | 6A | 500.000đ | Giữ nguyên |
| HS007 | Lê Thị Bảo Vy | 12A | 500.000đ | Giữ nguyên |
| HS012 | Bảo Hân | 12A | 500.000đ | Giữ nguyên |
| HS046 | Huỳnh Thị Quỳnh Như | 11A | 500.000đ | Giữ nguyên |
| HS047 | Nguyễn Thị Ngọc Hà | 12C | 500.000đ | Giữ nguyên |
| HS048 | Nguyễn Phương An | 12C | 500.000đ | Giữ nguyên |
| HS049 | Nguyễn Thái Phương Anh | 12C | 500.000đ | Giữ nguyên |
| HS050 | Hà Thị Thuỳ Nhiên | 12C | 500.000đ | Giữ nguyên |
| HS051 | Hà Thị Thanh Thương | 12C | 500.000đ | Giữ nguyên |
| HS052 | Quách Ngọc Quỳnh Anh | 12C | 500.000đ | Giữ nguyên |
| HS053 | Bùi Quang Huy | 12C | 500.000đ | Giữ nguyên |
| HS054 | Lê Ngọc Bảo Trân | 12C | 500.000đ | Giữ nguyên |
| HS055 | Nguyễn Trần Minh Nhân | 12C | 500.000đ | Giữ nguyên |
| HS056 | Đào Hoàng Hiệp | 12C | 500.000đ | Giữ nguyên |
| HS057 | Lê Anh Khoa | 12C | 500.000đ | Giữ nguyên |
| HS058 | Lê Thị Thanh Thảo | 12A | 500.000đ | Giữ nguyên |
| HS059 | Trần Hữu Hoàng Nguyên | 12C | 500.000đ | Giữ nguyên |
| HS086 | Trần Đức Sơn | 12C | 500.000đ | Giữ nguyên |

## 3. Mức cá nhân/thỏa thuận và kỳ ngày

- Thỏa thuận đề xuất: **96**; kỳ đề xuất: **326**; tổng phải thu theo kỳ đến 02/10/2026: **196.300.000đ**.
- Học sinh đã nộp đủ và nghỉ, không tạo công nợ mới: **5**.
- Học sinh thiếu ngày bắt đầu hoặc mức sau khi loại nhóm đã nghỉ: **3**; tổng số hồ sơ cần review do outlier/thiếu dữ liệu: **3**.

## 4. Mapping 170 phiếu cũ

- Phiếu còn hiệu lực: **172**, tổng **105.350.000đ**.
- Candidate mapping: **171**, tổng **104.750.000đ**.
- Được loại khỏi công nợ mới vì đã nộp đủ/nghỉ: **1**, tổng **600.000đ**.
- Chưa có kỳ ứng viên: **0**, tổng **0đ**.
- Cần review thủ công: **1**, tổng **600.000đ**.
- Nhóm ưu tiên tháng 8/T7: **1** phiếu (metadata thực tế được ghi là T7/2026).

## 5. Đối soát tiền trước apply

- Parity số tiền: **ĐẠT** (candidate + unresolved + nhóm đã nghỉ phải bằng tổng phiếu legacy).
- Không tự động sửa lịch sử: **ĐẠT**.

### Học sinh cần review

| Mã HS | Học sinh | SL phiếu | Tổng phiếu | Chưa map | Tiền chưa map | SL kỳ |
| --- | --- | --- | --- | --- | --- | --- |
| HS102 | Thanh Nhàn | 0 | 0đ | 0 | 0đ | 0 |
| HS103 | Thanh Hằng | 0 | 0đ | 0 | 0đ | 0 |
| HS104 | Bảo Anh | 0 | 0đ | 0 | 0đ | 0 |

## 6. Quy trình apply bị chặn

1. Duyệt bảng mức lớp và mức cá nhân; xác nhận các outlier.
2. Duyệt riêng nhóm phiếu tháng 8/T7 trong `priorityAugustT7`.
3. Chốt kỳ ứng viên cho các phiếu `unresolved` hoặc `review_required`.
4. Chạy lại dry-run, đối soát parity và tạo backup.
5. Chỉ sau phê duyệt owner mới viết agreement/period hoặc cập nhật `tuitionPeriodId` bằng job apply idempotent riêng.

Report JSON chứa đầy đủ `classRateProposals`, `personalRateProposals`, `agreementPlans`, `periods`, `receiptMappings`, `priorityAugustT7` và `reconciliation`.
