# Audit học phí Firebase production — 2026-10-01

- Project: `ltnk-prod-20260728`
- Thời điểm đối chiếu: `2026-10-01`
- Chế độ: **read-only**, không ghi/xóa dữ liệu.

## Quy mô dữ liệu

| Đối tượng | Số lượng |
|---|---:|
| students | 98 |
| classes | 10 |
| agreements | 93 |
| periods | 323 |
| cycles | 185 |
| payments | 172 |
| appDefaultTuition | 0 |

## Kết quả theo nhóm yêu cầu

| Nhóm audit | Số trường hợp |
|---|---:|
| Học sinh có mức cá nhân | 81 |
| Học sinh chỉ có mức lớp | 12 |
| Chỉ còn cycle cũ | 5 |
| Có cả cycle cũ và kỳ tháng | 83 |
| Kỳ 600.000đ nhưng mức kỳ vọng khác | 0 |
| Kỳ 700.000đ nhưng thỏa thuận cá nhân 500.000đ | 0 |
| Phiếu thu thiếu tuitionPeriodId | 1 |
| Phiếu thu tháng 8/2026 phân bổ vào kỳ T6/T7 | 33 |
| Phiếu thu tháng 8/2026 có metadata T6/T7 nhưng thiếu kỳ tháng | 0 |
| Cycle cũ có mức 700.000đ | 0 |
| Cycle cũ còn phải thu đúng 700.000đ (sau khi trừ đã thu) | 0 |
| Cycle cũ đã điều chỉnh thủ công xuống 500.000đ | 18 |

## Phạm vi dữ liệu

- Phiếu thu từ 24/06/2026 đến 01/10/2026; tháng 8/2026 có **61** phiếu trong lịch sử, trong đó còn hiệu lực **61** phiếu.
- Kỳ tháng hiện có: **323**; thỏa thuận cá nhân hiện có: **93**.
- production đã có dữ liệu kỳ tháng/thỏa thuận; các nhóm kỳ 600/700 được đối chiếu theo mức cá nhân tại ngày bắt đầu kỳ và mức lớp. Phiếu tháng 8 có 61 phiếu còn hiệu lực sau khi loại phiếu voided.

## Chẩn đoán bổ sung về mức 700.000đ

Phân bố mức phải thu của 185 cycle cũ: 500.000đ (18), 600.000đ (160), 800.000đ (2), 900.000đ (1), 1.000.000đ (3), 1.200.000đ (1).

_Không có trường hợp._

### Các cycle còn lại đúng 700.000đ

_Không có trường hợp._

## Dấu vết mức 500.000đ trong dữ liệu legacy

| Mã HS | Học sinh | Mã lớp | Lớp | Điều chỉnh legacy |
|---|---|---|---|---|
| HS004 | Đinh Như Cát Tường | 6A | 6A | cycle-001 · mức gốc 600.000đ · mức kỳ 500.000đ · điều chỉnh -100.000đ · legacy_manual |
| HS007 | Lê Thị Bảo Vy | 12A | 12A | cycle-001 · mức gốc 600.000đ · mức kỳ 500.000đ · điều chỉnh -100.000đ · legacy_manual |
| HS012 | Bảo Hân | 12A | 12A | cycle-001 · mức gốc 600.000đ · mức kỳ 500.000đ · điều chỉnh -100.000đ · legacy_manual |
| HS046 | Huỳnh Thị Quỳnh Như | 11A | 11A | cycle-001 · mức gốc 600.000đ · mức kỳ 500.000đ · điều chỉnh -100.000đ · legacy_manual |
| HS047 | Nguyễn Thị Ngọc Hà | 12C | 12C | cycle-001 · mức gốc 600.000đ · mức kỳ 500.000đ · điều chỉnh -100.000đ · legacy_manual |
| HS048 | Nguyễn Phương An | 12C | 12C | cycle-001 · mức gốc 600.000đ · mức kỳ 500.000đ · điều chỉnh -100.000đ · legacy_manual |
| HS049 | Nguyễn Thái Phương Anh | 12C | 12C | cycle-001 · mức gốc 600.000đ · mức kỳ 500.000đ · điều chỉnh -100.000đ · legacy_manual |
| HS050 | Hà Thị Thuỳ Nhiên | 12C | 12C | cycle-001 · mức gốc 600.000đ · mức kỳ 500.000đ · điều chỉnh -100.000đ · legacy_manual |
| HS051 | Hà Thị Thanh Thương | 12C | 12C | cycle-001 · mức gốc 600.000đ · mức kỳ 500.000đ · điều chỉnh -100.000đ · legacy_manual |
| HS052 | Quách Ngọc Quỳnh Anh | 12C | 12C | cycle-001 · mức gốc 600.000đ · mức kỳ 500.000đ · điều chỉnh -100.000đ · legacy_manual |
| HS053 | Bùi Quang Huy | 12C | 12C | cycle-001 · mức gốc 600.000đ · mức kỳ 500.000đ · điều chỉnh -100.000đ · legacy_manual |
| HS054 | Lê Ngọc Bảo Trân | 12C | 12C | cycle-001 · mức gốc 600.000đ · mức kỳ 500.000đ · điều chỉnh -100.000đ · legacy_manual |
| HS055 | Nguyễn Trần Minh Nhân | 12C | 12C | cycle-001 · mức gốc 600.000đ · mức kỳ 500.000đ · điều chỉnh -100.000đ · legacy_manual |
| HS056 | Đào Hoàng Hiệp | 12C | 12C | cycle-001 · mức gốc 600.000đ · mức kỳ 500.000đ · điều chỉnh -100.000đ · legacy_manual |
| HS057 | Lê Anh Khoa | 12C | 12C | cycle-001 · mức gốc 600.000đ · mức kỳ 500.000đ · điều chỉnh -100.000đ · legacy_manual |
| HS058 | Lê Thị Thanh Thảo | 12A | 12A | cycle-001 · mức gốc 600.000đ · mức kỳ 500.000đ · điều chỉnh -100.000đ · legacy_manual |
| HS059 | Trần Hữu Hoàng Nguyên | 12C | 12C | cycle-001 · mức gốc 600.000đ · mức kỳ 500.000đ · điều chỉnh -100.000đ · legacy_manual |
| HS086 | Trần Đức Sơn | 12C | 12C | cycle-001 · mức gốc 600.000đ · mức kỳ 500.000đ · điều chỉnh -100.000đ · legacy_manual |

## 1. Học sinh có mức cá nhân

| Mã HS | Học sinh | Mã lớp | Lớp | Mức cá nhân |
|---|---|---|---|---|
| HS002 | Hoàng Nhã Phương | 6A | 6A | 600.000đ từ 27/06/2026 |
| HS003 | Võ Nguyễn Bình An | 6A | 6A | 600.000đ từ 27/06/2026 |
| HS004 | Đinh Như Cát Tường | 6A | 6A | 500.000đ từ 27/06/2026 |
| HS005 | Lê Gia Bảo | 6A | 6A | 600.000đ từ 27/06/2026 |
| HS006 | Gia Huy | 6A | 6A | 600.000đ từ 27/06/2026 |
| HS007 | Lê Thị Bảo Vy | 12A | 12A | 500.000đ từ 15/06/2026 |
| HS008 | Lê Ngọc Khánh An | 12A | 12A | 600.000đ từ 15/06/2026 |
| HS009 | Phạm Trần Nhật Huy | 12A | 12A | 600.000đ từ 15/06/2026 |
| HS010 | Trần Lê Anh Thy | 12A | 12A | 600.000đ từ 15/06/2026 |
| HS011 | Trương Hoàng Bảo Ngọc | 12A | 12A | 600.000đ từ 15/06/2026 |
| HS012 | Bảo Hân | 12A | 12A | 500.000đ từ 15/06/2026 |
| HS014 | Trương Đức Hân | 12A | 12A | 600.000đ từ 15/06/2026 |
| HS015 | Đặng Khánh Giang | 12A | 12A | 600.000đ từ 15/06/2026 |
| HS016 | Phan Hoàng Thảo Nguyên | 12A | 12A | 600.000đ từ 15/06/2026 |
| HS017 | Võ Minh Thư | 12A | 12A | 600.000đ từ 15/06/2026 |
| HS018 | Ngô Đức Tuấn Hưng | 12A | 12A | 600.000đ từ 15/06/2026 |
| HS019 | Đoàn Ngọc Hân | 12B | 12B | 600.000đ từ 15/06/2026 |
| HS020 | Nguyễn Phúc Nguyên | 12A | 12A | 600.000đ từ 15/06/2026 |
| HS021 | Đào Duy Khánh Toàn | 12B | 12B | 600.000đ từ 15/06/2026 |
| HS022 | Trần Hữu Tài | 12B | 12B | 600.000đ từ 15/06/2026 |
| HS024 | Võ Đại Quốc Khánh | 12B | 12B | 600.000đ từ 15/06/2026 |
| HS025 | Trần Ngọc Khánh Thi | 12B | 12B | 600.000đ từ 15/06/2026 |
| HS026 | Lê Phước Nhã Uyên | 10A | 10A | 600.000đ từ 27/06/2026 |
| HS027 | Lâm Châu Uyên Phương | 10A | 10A | 600.000đ từ 27/06/2026 |
| HS030 | Trần Thị Hương Giang | 10A | 10A | 600.000đ từ 27/06/2026 |
| HS031 | Ngô Trần Huyền Trang | 10A | 10A | 600.000đ từ 27/06/2026 |
| HS032 | Lê Bá Bảo Hân | 10A | 10A | 600.000đ từ 27/06/2026 |
| HS034 | Phạm Lê Anh Thư (Nguyệt) | 10A | 10A | 600.000đ từ 30/06/2026 |
| HS037 | Đỗ Hoàng Quỳnh Anh | 11A | 11A | 600.000đ từ 29/06/2026 |
| HS038 | Phùng Hữu Tiến Đạt | 11A | 11A | 600.000đ từ 29/06/2026 |
| HS040 | Trần Thanh Nhàn | 11A | 11A | 600.000đ từ 15/06/2026 |
| HS041 | Đinh Nhi Như Ý | 11A | 11A | 600.000đ từ 29/06/2026 |
| HS042 | Hoàng Thị Thảo | 11A | 11A | 600.000đ từ 15/06/2026 |
| HS044 | Hoàng Thị Thảo Tiên | 11A | 11A | 600.000đ từ 15/06/2026 |
| HS046 | Huỳnh Thị Quỳnh Như | 11A | 11A | 500.000đ từ 03/06/2026 |
| HS047 | Nguyễn Thị Ngọc Hà | 12C | 12C | 500.000đ từ 16/06/2026 |
| HS048 | Nguyễn Phương An | 12C | 12C | 500.000đ từ 16/06/2026 |
| HS049 | Nguyễn Thái Phương Anh | 12C | 12C | 500.000đ từ 16/06/2026 |
| HS050 | Hà Thị Thuỳ Nhiên | 12C | 12C | 500.000đ từ 16/06/2026 |
| HS051 | Hà Thị Thanh Thương | 12C | 12C | 500.000đ từ 16/06/2026 |
| HS052 | Quách Ngọc Quỳnh Anh | 12C | 12C | 500.000đ từ 16/06/2026 |
| HS053 | Bùi Quang Huy | 12C | 12C | 500.000đ từ 16/06/2026 |
| HS054 | Lê Ngọc Bảo Trân | 12C | 12C | 500.000đ từ 16/06/2026 |
| HS055 | Nguyễn Trần Minh Nhân | 12C | 12C | 500.000đ từ 16/06/2026 |
| HS056 | Đào Hoàng Hiệp | 12C | 12C | 500.000đ từ 16/06/2026 |
| HS057 | Lê Anh Khoa | 12C | 12C | 500.000đ từ 16/06/2026 |
| HS058 | Lê Thị Thanh Thảo | 12A | 12A | 500.000đ từ 04/06/2026 |
| HS059 | Trần Hữu Hoàng Nguyên | 12C | 12C | 500.000đ từ 09/06/2026 |
| HS060 | Nguyễn Minh Khôi | 9A | 9A | 600.000đ từ 15/06/2026 |
| HS061 | Hồ Ngọc Hưng | 9A | 9A | 600.000đ từ 15/06/2026 |
| HS062 | Đỗ Lê Nguyên Phúc | 9A | 9A | 600.000đ từ 15/06/2026 |
| HS063 | Đào Thị Khánh Huyền | 9A | 9A | 600.000đ từ 15/06/2026 |
| HS064 | Ngô Vân Khánh | 9A | 9A | 600.000đ từ 15/06/2026 |
| HS065 | Lê Tâm Hiếu | 7A | 7A | 600.000đ từ 01/07/2026 |
| HS066 | Trương Quốc Hưng | 6A | 6A | 600.000đ từ 01/07/2026 |
| HS068 | Trần Lê Uyên Như | 12B | 12B | 600.000đ từ 10/06/2026 |
| HS069 | Trung Hiếu | 8A | 8A | 600.000đ từ 29/06/2026 |
| HS070 | Minh Hoàng | 8A | 8A | 600.000đ từ 29/06/2026 |
| HS071 | Lâm Thị | 8A | 8A | 600.000đ từ 29/06/2026 |
| HS073 | Đặng Bảo | 10B | 10B | 600.000đ từ 29/06/2026 |
| HS074 | Ngọc Hân | 10B | 10B | 600.000đ từ 01/07/2026 |
| HS075 | Võ Hà Khánh Xuân | 10A | 10A | 600.000đ từ 29/06/2026 |
| HS076 | Đoàn Ngọc Ngân | 10B | 10B | 600.000đ từ 01/07/2026 |
| HS077 | Lê Trần Tuấn Kiệt | 7A | 7A | 600.000đ từ 15/06/2026 |
| HS078 | Trần Khánh Phong | 10A | 10A | 600.000đ từ 03/07/2026 |
| HS079 | Đoàn Phương Nhi | 11A | 11A | 600.000đ từ 06/07/2026 |
| HS080 | Nguyễn Bá Quân | 9A | 9A | 600.000đ từ 15/06/2026 |
| HS082 | Bảo Vân | 10B | 10B | 600.000đ từ 03/07/2026 |
| HS083 | Nguyễn Thị Ngọc Linh | 12C | 12C | 600.000đ từ 07/07/2026 |
| HS084 | Võ Khánh Trang | 12C | 12C | 600.000đ từ 07/07/2026 |
| HS086 | Trần Đức Sơn | 12C | 12C | 500.000đ từ 14/07/2026 |
| HS087 | Nguyễn Văn Bảo Nguyên | 6A | 6A | 600.000đ từ 22/07/2026 |
| HS088 | Châu Quỳnh Như | 10A | 10A | 600.000đ từ 28/07/2026 |
| HS089 | Nguyễn Minh Quân | 11A | 11A | 600.000đ từ 31/07/2026 |
| HS090 | Bảo Ngọc | 11A | 11A | 600.000đ từ 03/08/2026 |
| HS091 | Lê Trung Dũng | 10A | 10A | 600.000đ từ 15/08/2026 |
| HS092 | Mai Thanh Nhật Quang | 12B | 12B | 600.000đ từ 27/08/2026 |
| HS093 | Phương Đông | 10A | 10A | 600.000đ từ 13/09/2026 |
| HS097 | Bạn Phương Đông | 10A | 10A | 600.000đ từ 13/09/2026 |
| HS099 | Hồng Nhung | 12A | 12A | 600.000đ từ 16/09/2026 |
| HS100 | Thanh Huyền | 12A | 12A | 600.000đ từ 16/09/2026 |

## 2. Học sinh chỉ có mức lớp

| Mã HS | Học sinh | Mã lớp | Lớp | Mức lớp |
|---|---|---|---|---|
| HS013 | Lê Xuân Ngọc Sương | 12A | 12A | Mức lớp 600.000đ |
| HS023 | Tôn Nữ Như Huyền | 12B | 12B | Mức lớp 600.000đ |
| HS039 | Hà Đình Quyền | 12B | 12B | Mức lớp 600.000đ |
| HS043 | Hoàng Hữu Minh Khang | 11A | 11A | Mức lớp 600.000đ |
| HS067 | Phạm Lê Thanh Nhàn | 7A | 7A | Mức lớp 600.000đ |
| HS072 | Ngọc Quyên | 10B | 10B | Mức lớp 600.000đ |
| HS081 | Minh Tiên | 12B | 12B | Mức lớp 600.000đ |
| HS085 | Ngân Phạm | 9A | 9A | Mức lớp 600.000đ |
| HS094 | Thanh Huyền | 10A | 10A | Mức lớp 600.000đ |
| HS095 | Hồng Nhung | 12C | 12C | Mức lớp 600.000đ |
| HS096 | Thanh Huyền | 12C | 12C | Mức lớp 600.000đ |
| HS098 | Hồng Nhung | 12A | 12A | Mức lớp 600.000đ |

## 3. Chỉ còn dữ liệu cycle cũ

| Mã HS | Học sinh | Mã lớp | Lớp | Dữ liệu cũ |
|---|---|---|---|---|
| HS028 | Nguyễn Thị Ngọc Hân | — | — | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS033 | Ngô Gia Kiệt | — | — | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS035 | Đinh Ngọc Ánh | — | — | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS036 | Nguyễn Thị Nhã Uyên | — | — | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS045 | Đặng Nguyễn Nhật Minh | — | — | 1 cycle · 0 cycle còn trạng thái cần thu |

## 4. Có cả cycle cũ và kỳ tháng

| Mã HS | Học sinh | Mã lớp | Lớp | Dữ liệu trộn |
|---|---|---|---|---|
| HS002 | Hoàng Nhã Phương | 6A | 6A | 2 cycle + 4 kỳ tháng |
| HS003 | Võ Nguyễn Bình An | 6A | 6A | 2 cycle + 4 kỳ tháng |
| HS004 | Đinh Như Cát Tường | 6A | 6A | 2 cycle + 4 kỳ tháng |
| HS005 | Lê Gia Bảo | 6A | 6A | 2 cycle + 4 kỳ tháng |
| HS006 | Gia Huy | 6A | 6A | 2 cycle + 4 kỳ tháng |
| HS007 | Lê Thị Bảo Vy | 12A | 12A | 2 cycle + 4 kỳ tháng |
| HS008 | Lê Ngọc Khánh An | 12A | 12A | 3 cycle + 4 kỳ tháng |
| HS009 | Phạm Trần Nhật Huy | 12A | 12A | 3 cycle + 4 kỳ tháng |
| HS010 | Trần Lê Anh Thy | 12A | 12A | 3 cycle + 4 kỳ tháng |
| HS011 | Trương Hoàng Bảo Ngọc | 12A | 12A | 3 cycle + 4 kỳ tháng |
| HS012 | Bảo Hân | 12A | 12A | 3 cycle + 4 kỳ tháng |
| HS013 | Lê Xuân Ngọc Sương | 12A | 12A | 1 cycle + 3 kỳ tháng |
| HS014 | Trương Đức Hân | 12A | 12A | 2 cycle + 4 kỳ tháng |
| HS015 | Đặng Khánh Giang | 12A | 12A | 3 cycle + 4 kỳ tháng |
| HS016 | Phan Hoàng Thảo Nguyên | 12A | 12A | 3 cycle + 4 kỳ tháng |
| HS017 | Võ Minh Thư | 12A | 12A | 2 cycle + 4 kỳ tháng |
| HS018 | Ngô Đức Tuấn Hưng | 12A | 12A | 3 cycle + 4 kỳ tháng |
| HS019 | Đoàn Ngọc Hân | 12B | 12B | 3 cycle + 4 kỳ tháng |
| HS020 | Nguyễn Phúc Nguyên | 12A | 12A | 3 cycle + 4 kỳ tháng |
| HS021 | Đào Duy Khánh Toàn | 12B | 12B | 3 cycle + 4 kỳ tháng |
| HS022 | Trần Hữu Tài | 12B | 12B | 2 cycle + 4 kỳ tháng |
| HS023 | Tôn Nữ Như Huyền | 12B | 12B | 1 cycle + 3 kỳ tháng |
| HS024 | Võ Đại Quốc Khánh | 12B | 12B | 2 cycle + 4 kỳ tháng |
| HS025 | Trần Ngọc Khánh Thi | 12B | 12B | 2 cycle + 4 kỳ tháng |
| HS026 | Lê Phước Nhã Uyên | 10A | 10A | 2 cycle + 4 kỳ tháng |
| HS027 | Lâm Châu Uyên Phương | 10A | 10A | 2 cycle + 4 kỳ tháng |
| HS030 | Trần Thị Hương Giang | 10A | 10A | 3 cycle + 4 kỳ tháng |
| HS031 | Ngô Trần Huyền Trang | 10A | 10A | 2 cycle + 4 kỳ tháng |
| HS032 | Lê Bá Bảo Hân | 10A | 10A | 1 cycle + 4 kỳ tháng |
| HS034 | Phạm Lê Anh Thư (Nguyệt) | 10A | 10A | 1 cycle + 4 kỳ tháng |
| HS037 | Đỗ Hoàng Quỳnh Anh | 11A | 11A | 2 cycle + 4 kỳ tháng |
| HS038 | Phùng Hữu Tiến Đạt | 11A | 11A | 2 cycle + 4 kỳ tháng |
| HS039 | Hà Đình Quyền | 12B | 12B | 2 cycle + 3 kỳ tháng |
| HS040 | Trần Thanh Nhàn | 11A | 11A | 2 cycle + 4 kỳ tháng |
| HS041 | Đinh Nhi Như Ý | 11A | 11A | 2 cycle + 4 kỳ tháng |
| HS042 | Hoàng Thị Thảo | 11A | 11A | 3 cycle + 4 kỳ tháng |
| HS043 | Hoàng Hữu Minh Khang | 11A | 11A | 2 cycle + 2 kỳ tháng |
| HS044 | Hoàng Thị Thảo Tiên | 11A | 11A | 2 cycle + 4 kỳ tháng |
| HS046 | Huỳnh Thị Quỳnh Như | 11A | 11A | 2 cycle + 4 kỳ tháng |
| HS047 | Nguyễn Thị Ngọc Hà | 12C | 12C | 2 cycle + 4 kỳ tháng |
| HS048 | Nguyễn Phương An | 12C | 12C | 3 cycle + 4 kỳ tháng |
| HS049 | Nguyễn Thái Phương Anh | 12C | 12C | 3 cycle + 4 kỳ tháng |
| HS050 | Hà Thị Thuỳ Nhiên | 12C | 12C | 3 cycle + 4 kỳ tháng |
| HS051 | Hà Thị Thanh Thương | 12C | 12C | 2 cycle + 4 kỳ tháng |
| HS052 | Quách Ngọc Quỳnh Anh | 12C | 12C | 3 cycle + 4 kỳ tháng |
| HS053 | Bùi Quang Huy | 12C | 12C | 3 cycle + 4 kỳ tháng |
| HS054 | Lê Ngọc Bảo Trân | 12C | 12C | 3 cycle + 4 kỳ tháng |
| HS055 | Nguyễn Trần Minh Nhân | 12C | 12C | 3 cycle + 4 kỳ tháng |
| HS056 | Đào Hoàng Hiệp | 12C | 12C | 3 cycle + 4 kỳ tháng |
| HS057 | Lê Anh Khoa | 12C | 12C | 3 cycle + 4 kỳ tháng |
| HS058 | Lê Thị Thanh Thảo | 12A | 12A | 2 cycle + 4 kỳ tháng |
| HS059 | Trần Hữu Hoàng Nguyên | 12C | 12C | 3 cycle + 4 kỳ tháng |
| HS060 | Nguyễn Minh Khôi | 9A | 9A | 3 cycle + 4 kỳ tháng |
| HS061 | Hồ Ngọc Hưng | 9A | 9A | 1 cycle + 4 kỳ tháng |
| HS062 | Đỗ Lê Nguyên Phúc | 9A | 9A | 2 cycle + 4 kỳ tháng |
| HS063 | Đào Thị Khánh Huyền | 9A | 9A | 3 cycle + 4 kỳ tháng |
| HS064 | Ngô Vân Khánh | 9A | 9A | 2 cycle + 4 kỳ tháng |
| HS065 | Lê Tâm Hiếu | 7A | 7A | 2 cycle + 4 kỳ tháng |
| HS066 | Trương Quốc Hưng | 6A | 6A | 2 cycle + 4 kỳ tháng |
| HS067 | Phạm Lê Thanh Nhàn | 7A | 7A | 2 cycle + 3 kỳ tháng |
| HS068 | Trần Lê Uyên Như | 12B | 12B | 2 cycle + 4 kỳ tháng |
| HS069 | Trung Hiếu | 8A | 8A | 1 cycle + 4 kỳ tháng |
| HS070 | Minh Hoàng | 8A | 8A | 2 cycle + 4 kỳ tháng |
| HS071 | Lâm Thị | 8A | 8A | 2 cycle + 4 kỳ tháng |
| HS072 | Ngọc Quyên | 10B | 10B | 1 cycle + 2 kỳ tháng |
| HS073 | Đặng Bảo | 10B | 10B | 3 cycle + 4 kỳ tháng |
| HS074 | Ngọc Hân | 10B | 10B | 1 cycle + 4 kỳ tháng |
| HS075 | Võ Hà Khánh Xuân | 10A | 10A | 1 cycle + 4 kỳ tháng |
| HS076 | Đoàn Ngọc Ngân | 10B | 10B | 2 cycle + 4 kỳ tháng |
| HS077 | Lê Trần Tuấn Kiệt | 7A | 7A | 3 cycle + 4 kỳ tháng |
| HS078 | Trần Khánh Phong | 10A | 10A | 2 cycle + 3 kỳ tháng |
| HS079 | Đoàn Phương Nhi | 11A | 11A | 3 cycle + 3 kỳ tháng |
| HS080 | Nguyễn Bá Quân | 9A | 9A | 3 cycle + 4 kỳ tháng |
| HS081 | Minh Tiên | 12B | 12B | 1 cycle + 3 kỳ tháng |
| HS082 | Bảo Vân | 10B | 10B | 2 cycle + 3 kỳ tháng |
| HS083 | Nguyễn Thị Ngọc Linh | 12C | 12C | 1 cycle + 3 kỳ tháng |
| HS084 | Võ Khánh Trang | 12C | 12C | 2 cycle + 3 kỳ tháng |
| HS085 | Ngân Phạm | 9A | 9A | 2 cycle + 3 kỳ tháng |
| HS086 | Trần Đức Sơn | 12C | 12C | 1 cycle + 3 kỳ tháng |
| HS087 | Nguyễn Văn Bảo Nguyên | 6A | 6A | 2 cycle + 3 kỳ tháng |
| HS088 | Châu Quỳnh Như | 10A | 10A | 1 cycle + 3 kỳ tháng |
| HS089 | Nguyễn Minh Quân | 11A | 11A | 1 cycle + 3 kỳ tháng |
| HS090 | Bảo Ngọc | 11A | 11A | 1 cycle + 2 kỳ tháng |

## 5. Kỳ 600.000đ nhưng lớp/cá nhân có mức khác

_Không có trường hợp._

## 6. Kỳ 700.000đ nhưng học sinh có thỏa thuận 500.000đ

_Không có trường hợp._

## 7. Phiếu thu chưa gắn tuitionPeriodId

| Mã HS | Học sinh | Mã lớp | Lớp | Phiếu thu |
|---|---|---|---|---|
| HS045 | Đặng Nguyễn Nhật Minh | — | — | 17/07/2026 · 600.000đ · cycle-001 · PT-260718-HS045-F5RS |

Phiếu này thuộc HS045, học sinh đã được xác nhận nộp đủ và nghỉ học. Đây là ngoại lệ có chủ đích: giữ nguyên phiếu/cycle lịch sử và không gắn vào kỳ tháng mới.

## 8. Phiếu thu tháng 8/2026 phân bổ cho kỳ T6/T7

| Mã HS | Học sinh | Mã lớp | Lớp | Phiếu thu → kỳ dịch vụ |
|---|---|---|---|---|
| HS032 | Lê Bá Bảo Hân | 10A | 10A | 01/08/2026 · 600.000đ → kỳ 27/07/2026–26/08/2026 · PT-260801-HS032-CQV8 |
| HS039 | Hà Đình Quyền | 12B | 12B | 03/08/2026 · 600.000đ → kỳ 15/07/2026–14/08/2026 · PT-260803-HS039-0Q8O |
| HS074 | Ngọc Hân | 10B | 10B | 03/08/2026 · 600.000đ → kỳ 01/07/2026–31/07/2026 · PT-260803-HS074-XFLT |
| HS069 | Trung Hiếu | 8A | 8A | 08/08/2026 · 600.000đ → kỳ 29/07/2026–28/08/2026 · PT-260808-HS069-RZQ4 |
| HS031 | Ngô Trần Huyền Trang | 10A | 10A | 06/08/2026 · 600.000đ → kỳ 27/07/2026–26/08/2026 · PT-260809-HS031-E7E4 |
| HS075 | Võ Hà Khánh Xuân | 10A | 10A | 09/08/2026 · 600.000đ → kỳ 29/07/2026–28/08/2026 · PT-260809-HS075-DI88 |
| HS008 | Lê Ngọc Khánh An | 12A | 12A | 05/08/2026 · 600.000đ → kỳ 15/07/2026–14/08/2026 · PT-260812-HS008-RXY3 |
| HS012 | Bảo Hân | 12A | 12A | 10/08/2026 · 500.000đ → kỳ 15/07/2026–14/08/2026 · PT-260812-HS012-CICD |
| HS020 | Nguyễn Phúc Nguyên | 12A | 12A | 05/08/2026 · 600.000đ → kỳ 15/07/2026–14/08/2026 · PT-260812-HS020-HAQ4 |
| HS031 | Ngô Trần Huyền Trang | 10A | 10A | 06/08/2026 · 600.000đ → kỳ 27/07/2026–26/08/2026 · PT-260812-HS031-Q54M |
| HS049 | Nguyễn Thái Phương Anh | 12C | 12C | 12/08/2026 · 500.000đ → kỳ 16/07/2026–15/08/2026 · PT-260812-HS049-J9M0 |
| HS050 | Hà Thị Thuỳ Nhiên | 12C | 12C | 11/08/2026 · 500.000đ → kỳ 16/07/2026–15/08/2026 · PT-260812-HS050-BDP6 |
| HS052 | Quách Ngọc Quỳnh Anh | 12C | 12C | 02/08/2026 · 500.000đ → kỳ 16/07/2026–15/08/2026 · PT-260812-HS052-ILRM |
| HS054 | Lê Ngọc Bảo Trân | 12C | 12C | 05/08/2026 · 500.000đ → kỳ 16/07/2026–15/08/2026 · PT-260812-HS054-QXFV |
| HS057 | Lê Anh Khoa | 12C | 12C | 12/08/2026 · 500.000đ → kỳ 16/07/2026–15/08/2026 · PT-260812-HS057-3VWJ |
| HS058 | Lê Thị Thanh Thảo | 12A | 12A | 12/08/2026 · 500.000đ → kỳ 04/07/2026–03/08/2026 · PT-260812-HS058-4TUM |
| HS084 | Võ Khánh Trang | 12C | 12C | 11/08/2026 · 500.000đ → kỳ 07/07/2026–06/08/2026 · PT-260812-HS084-1FSF |
| HS007 | Lê Thị Bảo Vy | 12A | 12A | 17/08/2026 · 500.000đ → kỳ 15/07/2026–14/08/2026 · PT-260817-HS007-79Z5 |
| HS009 | Phạm Trần Nhật Huy | 12A | 12A | 16/08/2026 · 500.000đ → kỳ 15/07/2026–14/08/2026 · PT-260817-HS009-D87F |
| HS011 | Trương Hoàng Bảo Ngọc | 12A | 12A | 17/08/2026 · 800.000đ → kỳ 15/07/2026–14/08/2026 · PT-260817-HS011-CQ6J |
| HS015 | Đặng Khánh Giang | 12A | 12A | 17/08/2026 · 600.000đ → kỳ 15/07/2026–14/08/2026 · PT-260817-HS015-EQRR |
| HS018 | Ngô Đức Tuấn Hưng | 12A | 12A | 16/08/2026 · 600.000đ → kỳ 15/07/2026–14/08/2026 · PT-260817-HS018-DJQG |
| HS021 | Đào Duy Khánh Toàn | 12B | 12B | 16/08/2026 · 1.000.000đ → kỳ 15/07/2026–14/08/2026 · PT-260817-HS021-O6FM |
| HS047 | Nguyễn Thị Ngọc Hà | 12C | 12C | 13/08/2026 · 500.000đ → kỳ 16/07/2026–15/08/2026 · PT-260817-HS047-M112 |
| HS055 | Nguyễn Trần Minh Nhân | 12C | 12C | 13/08/2026 · 500.000đ → kỳ 16/07/2026–15/08/2026 · PT-260817-HS055-MNWF |
| HS063 | Đào Thị Khánh Huyền | 9A | 9A | 16/08/2026 · 1.000.000đ → kỳ 15/07/2026–14/08/2026 · PT-260817-HS063-OOSM |
| HS053 | Bùi Quang Huy | 12C | 12C | 18/08/2026 · 500.000đ → kỳ 16/07/2026–15/08/2026 · PT-260819-HS053-Q6Q6 |
| HS017 | Võ Minh Thư | 12A | 12A | 23/08/2026 · 500.000đ → kỳ 15/07/2026–14/08/2026 · PT-260825-HS017-1414 |
| HS062 | Đỗ Lê Nguyên Phúc | 9A | 9A | 19/08/2026 · 600.000đ → kỳ 15/07/2026–14/08/2026 · PT-260825-HS062-Z3LX |
| HS051 | Hà Thị Thanh Thương | 12C | 12C | 30/08/2026 · 500.000đ → kỳ 16/07/2026–15/08/2026 · PT-260830-HS051-HMCA |
| HS022 | Trần Hữu Tài | 12B | 12B | 31/08/2026 · 600.000đ → kỳ 15/07/2026–14/08/2026 · PT-260831-HS022-VPMV |
| HS056 | Đào Hoàng Hiệp | 12C | 12C | 16/08/2026 · 250.000đ → kỳ 16/07/2026–15/08/2026 · PT-260920-HS056-YT9I |
| HS080 | Nguyễn Bá Quân | 9A | 9A | 10/08/2026 · 600.000đ → kỳ 15/07/2026–14/08/2026 · PT-260920-HS080-O484 |

## Quy tắc diễn giải

- Mức kỳ vọng được xác định theo thứ tự: thỏa thuận cá nhân đang hiệu lực tại ngày bắt đầu kỳ → mức mặc định của lớp.
- Mức 600.000đ chỉ được đánh dấu bất thường khi đã có mức kỳ vọng khác; không tự động kết luận đó là sai lịch sử.
- Phiếu thiếu `tuitionPeriodId` được giữ nguyên; báo cáo không tự phân bổ lại.
- Trường hợp kỳ 700.000đ / thỏa thuận 500.000đ cần điều chỉnh kỳ hoặc đối soát phiếu thu sau khi chủ tài khoản xác nhận.

## Kết luận audit sau correction

1. Không có kỳ 600.000đ lệch mức kỳ vọng và không có kỳ 700.000đ cần điều chỉnh.
2. 18 mức cá nhân 500.000đ, 33 phiếu tháng 8/T7 và 13 trường hợp thu nhiều lần đều đã đúng.
3. 5 học sinh chỉ còn cycle cũ đều là nhóm đã nộp đủ và nghỉ; không tạo kỳ/công nợ mới.
4. 12 học sinh chỉ còn mức lớp đều đã inactive và agreement đã đóng; không cần bổ sung dữ liệu.
5. Không cần hiệu chỉnh production lúc này. Chỉ cần theo dõi các phiếu mới phát sinh và không xóa cycle cũ.
