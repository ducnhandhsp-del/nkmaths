# Audit học phí Firebase staging — 2026-10-01

- Project: `ltnk-staging-20260715`
- Thời điểm đối chiếu: `2026-10-01`
- Chế độ: **read-only**, không ghi/xóa dữ liệu.

## Quy mô dữ liệu

| Đối tượng | Số lượng |
|---|---:|
| students | 85 |
| classes | 10 |
| agreements | 0 |
| periods | 0 |
| cycles | 121 |
| payments | 61 |
| appDefaultTuition | 0 |

## Kết quả theo nhóm yêu cầu

| Nhóm audit | Số trường hợp |
|---|---:|
| Học sinh có mức cá nhân | 0 |
| Học sinh chỉ có mức lớp | 80 |
| Chỉ còn cycle cũ | 85 |
| Có cả cycle cũ và kỳ tháng | 0 |
| Kỳ 600.000đ nhưng mức kỳ vọng khác | 0 |
| Kỳ 700.000đ nhưng thỏa thuận cá nhân 500.000đ | 0 |
| Phiếu thu thiếu tuitionPeriodId | 60 |
| Phiếu thu tháng 8/2026 phân bổ vào kỳ T6/T7 | 0 |
| Phiếu thu tháng 8/2026 có metadata T6/T7 nhưng thiếu kỳ tháng | 0 |
| Cycle cũ có mức 700.000đ | 0 |
| Cycle cũ còn phải thu đúng 700.000đ (sau khi trừ đã thu) | 0 |
| Cycle cũ đã điều chỉnh thủ công xuống 500.000đ | 18 |

## Phạm vi dữ liệu

- Phiếu thu từ 24/06/2026 đến 01/08/2026; tháng 8/2026 có **1** phiếu trong lịch sử, trong đó còn hiệu lực **0** phiếu.
- Kỳ tháng hiện có: **0**; thỏa thuận cá nhân hiện có: **0**.
- staging hiện chưa có `tuitionAgreements` hoặc `tuitionPeriods`, các nhóm “kỳ 600/700” và “thu tháng 8 vào T6/T7” đang là **chưa có dữ liệu kỳ tháng để kiểm tra**, không phải kết luận sạch. Phiếu tháng 8 có 0 phiếu còn hiệu lực sau khi loại phiếu voided.

## Chẩn đoán bổ sung về mức 700.000đ

Phân bố mức phải thu của 121 cycle cũ: 500.000đ (18), 600.000đ (96), 800.000đ (2), 900.000đ (1), 1.000.000đ (3), 1.200.000đ (1).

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

_Không có trường hợp._

## 2. Học sinh chỉ có mức lớp

| Mã HS | Học sinh | Mã lớp | Lớp | Mức lớp |
|---|---|---|---|---|
| HS002 | Hoàng Nhã Phương | 6A | 6A | Mức lớp 600.000đ |
| HS003 | Võ Nguyễn Bình An | 6A | 6A | Mức lớp 600.000đ |
| HS004 | Đinh Như Cát Tường | 6A | 6A | Mức lớp 600.000đ |
| HS005 | Lê Gia Bảo | 6A | 6A | Mức lớp 600.000đ |
| HS006 | Gia Huy | 6A | 6A | Mức lớp 600.000đ |
| HS007 | Lê Thị Bảo Vy | 12A | 12A | Mức lớp 600.000đ |
| HS008 | Lê Ngọc Khánh An | 12A | 12A | Mức lớp 600.000đ |
| HS009 | Phạm Trần Nhật Huy | 12A | 12A | Mức lớp 600.000đ |
| HS010 | Trần Lê Anh Thy | 12A | 12A | Mức lớp 600.000đ |
| HS011 | Trương Hoàng Bảo Ngọc | 12A | 12A | Mức lớp 600.000đ |
| HS012 | Bảo Hân | 12A | 12A | Mức lớp 600.000đ |
| HS013 | Lê Xuân Ngọc Sương | 12A | 12A | Mức lớp 600.000đ |
| HS014 | Trương Đức Hân | 12A | 12A | Mức lớp 600.000đ |
| HS015 | Đặng Khánh Giang | 12A | 12A | Mức lớp 600.000đ |
| HS016 | Phan Hoàng Thảo Nguyên | 12A | 12A | Mức lớp 600.000đ |
| HS017 | Võ Minh Thư | 12A | 12A | Mức lớp 600.000đ |
| HS018 | Ngô Đức Tuấn Hưng | 12A | 12A | Mức lớp 600.000đ |
| HS019 | Đoàn Ngọc Hân | 12B | 12B | Mức lớp 600.000đ |
| HS020 | Nguyễn Phúc Nguyên | 12A | 12A | Mức lớp 600.000đ |
| HS021 | Đào Duy Khánh Toàn | 12B | 12B | Mức lớp 600.000đ |
| HS022 | Trần Hữu Tài | 12B | 12B | Mức lớp 600.000đ |
| HS023 | Tôn Nữ Như Huyền | 12B | 12B | Mức lớp 600.000đ |
| HS024 | Võ Đại Quốc Khánh | 12B | 12B | Mức lớp 600.000đ |
| HS025 | Trần Ngọc Khánh Thi | 12B | 12B | Mức lớp 600.000đ |
| HS026 | Lê Phước Nhã Uyên | 10A | 10A | Mức lớp 600.000đ |
| HS027 | Lâm Châu Uyên Phương | 10A | 10A | Mức lớp 600.000đ |
| HS030 | Trần Thị Hương Giang | 10A | 10A | Mức lớp 600.000đ |
| HS031 | Ngô Trần Huyền Trang | 10A | 10A | Mức lớp 600.000đ |
| HS032 | Lê Bá Bảo Hân | 10A | 10A | Mức lớp 600.000đ |
| HS034 | Phạm Lê Anh Thư (Nguyệt) | 10A | 10A | Mức lớp 600.000đ |
| HS037 | Đỗ Hoàng Quỳnh Anh | 11A | 11A | Mức lớp 600.000đ |
| HS038 | Phùng Hữu Tiến Đạt | 11A | 11A | Mức lớp 600.000đ |
| HS039 | Hà Đình Quyền | 12B | 12B | Mức lớp 600.000đ |
| HS040 | Trần Thanh Nhàn | 11A | 11A | Mức lớp 600.000đ |
| HS041 | Đinh Nhi Như Ý | 11A | 11A | Mức lớp 600.000đ |
| HS042 | Hoàng Thị Thảo | 11A | 11A | Mức lớp 600.000đ |
| HS043 | Hoàng Hữu Minh Khang | 11A | 11A | Mức lớp 600.000đ |
| HS044 | Hoàng Thị Thảo Tiên | 11A | 11A | Mức lớp 600.000đ |
| HS046 | Huỳnh Thị Quỳnh Như | 11A | 11A | Mức lớp 600.000đ |
| HS047 | Nguyễn Thị Ngọc Hà | 12C | 12C | Mức lớp 600.000đ |
| HS048 | Nguyễn Phương An | 12C | 12C | Mức lớp 600.000đ |
| HS049 | Nguyễn Thái Phương Anh | 12C | 12C | Mức lớp 600.000đ |
| HS050 | Hà Thị Thuỳ Nhiên | 12C | 12C | Mức lớp 600.000đ |
| HS051 | Hà Thị Thanh Thương | 12C | 12C | Mức lớp 600.000đ |
| HS052 | Quách Ngọc Quỳnh Anh | 12C | 12C | Mức lớp 600.000đ |
| HS053 | Bùi Quang Huy | 12C | 12C | Mức lớp 600.000đ |
| HS054 | Lê Ngọc Bảo Trân | 12C | 12C | Mức lớp 600.000đ |
| HS055 | Nguyễn Trần Minh Nhân | 12C | 12C | Mức lớp 600.000đ |
| HS056 | Đào Hoàng Hiệp | 12C | 12C | Mức lớp 600.000đ |
| HS057 | Lê Anh Khoa | 12C | 12C | Mức lớp 600.000đ |
| HS058 | Lê Thị Thanh Thảo | 12A | 12A | Mức lớp 600.000đ |
| HS059 | Trần Hữu Hoàng Nguyên | 12C | 12C | Mức lớp 600.000đ |
| HS060 | Nguyễn Minh Khôi | 9A | 9A | Mức lớp 600.000đ |
| HS061 | Hồ Ngọc Hưng | 9A | 9A | Mức lớp 600.000đ |
| HS062 | Đỗ Lê Nguyên Phúc | 9A | 9A | Mức lớp 600.000đ |
| HS063 | Đào Thị Khánh Huyền | 9A | 9A | Mức lớp 600.000đ |
| HS064 | Ngô Vân Khánh | 9A | 9A | Mức lớp 600.000đ |
| HS065 | Lê Tâm Hiếu | 7A | 7A | Mức lớp 600.000đ |
| HS066 | Trương Quốc Hưng | 6A | 6A | Mức lớp 600.000đ |
| HS067 | Phạm Lê Thanh Nhàn | 7A | 7A | Mức lớp 600.000đ |
| HS068 | Trần Lê Uyên Như | 12B | 12B | Mức lớp 600.000đ |
| HS069 | Trung Hiếu | 8A | 8A | Mức lớp 600.000đ |
| HS070 | Minh Hoàng | 8A | 8A | Mức lớp 600.000đ |
| HS071 | Lâm Thị | 8A | 8A | Mức lớp 600.000đ |
| HS072 | Ngọc Quyên | 10B | 10B | Mức lớp 600.000đ |
| HS073 | Đặng Bảo | 10B | 10B | Mức lớp 600.000đ |
| HS074 | Ngọc Hân | 10B | 10B | Mức lớp 600.000đ |
| HS075 | Võ Hà Khánh Xuân | 10B | 10B | Mức lớp 600.000đ |
| HS076 | Đoàn Ngọc Ngân | 10B | 10B | Mức lớp 600.000đ |
| HS077 | Lê Trần Tuấn Kiệt | 7A | 7A | Mức lớp 600.000đ |
| HS078 | Trần Khánh Phong | 10A | 10A | Mức lớp 600.000đ |
| HS079 | Đoàn Phương Nhi | 11A | 11A | Mức lớp 600.000đ |
| HS080 | Nguyễn Bá Quân | 9A | 9A | Mức lớp 600.000đ |
| HS081 | Minh Tiên | 12B | 12B | Mức lớp 600.000đ |
| HS082 | Bảo Vân | 10B | 10B | Mức lớp 600.000đ |
| HS083 | Nguyễn Thị Ngọc Linh | 12C | 12C | Mức lớp 600.000đ |
| HS084 | Võ Khánh Trang | 12C | 12C | Mức lớp 600.000đ |
| HS085 | Ngân Phạm | 9A | 9A | Mức lớp 600.000đ |
| HS086 | Trần Đức Sơn | 12C | 12C | Mức lớp 600.000đ |
| HS087 | Nguyễn Văn Bảo Nguyên | 6A | 6A | Mức lớp 600.000đ |

## 3. Chỉ còn dữ liệu cycle cũ

| Mã HS | Học sinh | Mã lớp | Lớp | Dữ liệu cũ |
|---|---|---|---|---|
| HS002 | Hoàng Nhã Phương | 6A | 6A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS003 | Võ Nguyễn Bình An | 6A | 6A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS004 | Đinh Như Cát Tường | 6A | 6A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS005 | Lê Gia Bảo | 6A | 6A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS006 | Gia Huy | 6A | 6A | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS007 | Lê Thị Bảo Vy | 12A | 12A | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS008 | Lê Ngọc Khánh An | 12A | 12A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS009 | Phạm Trần Nhật Huy | 12A | 12A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS010 | Trần Lê Anh Thy | 12A | 12A | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS011 | Trương Hoàng Bảo Ngọc | 12A | 12A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS012 | Bảo Hân | 12A | 12A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS013 | Lê Xuân Ngọc Sương | 12A | 12A | 1 cycle · 1 cycle còn trạng thái cần thu |
| HS014 | Trương Đức Hân | 12A | 12A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS015 | Đặng Khánh Giang | 12A | 12A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS016 | Phan Hoàng Thảo Nguyên | 12A | 12A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS017 | Võ Minh Thư | 12A | 12A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS018 | Ngô Đức Tuấn Hưng | 12A | 12A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS019 | Đoàn Ngọc Hân | 12B | 12B | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS020 | Nguyễn Phúc Nguyên | 12A | 12A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS021 | Đào Duy Khánh Toàn | 12B | 12B | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS022 | Trần Hữu Tài | 12B | 12B | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS023 | Tôn Nữ Như Huyền | 12B | 12B | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS024 | Võ Đại Quốc Khánh | 12B | 12B | 2 cycle · 1 cycle còn trạng thái cần thu |
| HS025 | Trần Ngọc Khánh Thi | 12B | 12B | 2 cycle · 1 cycle còn trạng thái cần thu |
| HS026 | Lê Phước Nhã Uyên | 10A | 10A | 1 cycle · 1 cycle còn trạng thái cần thu |
| HS027 | Lâm Châu Uyên Phương | 10A | 10A | 1 cycle · 1 cycle còn trạng thái cần thu |
| HS028 | Nguyễn Thị Ngọc Hân | — | — | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS030 | Trần Thị Hương Giang | 10A | 10A | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS031 | Ngô Trần Huyền Trang | 10A | 10A | 1 cycle · 1 cycle còn trạng thái cần thu |
| HS032 | Lê Bá Bảo Hân | 10A | 10A | 1 cycle · 1 cycle còn trạng thái cần thu |
| HS033 | Ngô Gia Kiệt | — | — | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS034 | Phạm Lê Anh Thư (Nguyệt) | 10A | 10A | 1 cycle · 1 cycle còn trạng thái cần thu |
| HS035 | Đinh Ngọc Ánh | — | — | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS036 | Nguyễn Thị Nhã Uyên | — | — | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS037 | Đỗ Hoàng Quỳnh Anh | 11A | 11A | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS038 | Phùng Hữu Tiến Đạt | 11A | 11A | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS039 | Hà Đình Quyền | 12B | 12B | 1 cycle · 1 cycle còn trạng thái cần thu |
| HS040 | Trần Thanh Nhàn | 11A | 11A | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS041 | Đinh Nhi Như Ý | 11A | 11A | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS042 | Hoàng Thị Thảo | 11A | 11A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS043 | Hoàng Hữu Minh Khang | 11A | 11A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS044 | Hoàng Thị Thảo Tiên | 11A | 11A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS045 | Đặng Nguyễn Nhật Minh | — | — | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS046 | Huỳnh Thị Quỳnh Như | 11A | 11A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS047 | Nguyễn Thị Ngọc Hà | 12C | 12C | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS048 | Nguyễn Phương An | 12C | 12C | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS049 | Nguyễn Thái Phương Anh | 12C | 12C | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS050 | Hà Thị Thuỳ Nhiên | 12C | 12C | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS051 | Hà Thị Thanh Thương | 12C | 12C | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS052 | Quách Ngọc Quỳnh Anh | 12C | 12C | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS053 | Bùi Quang Huy | 12C | 12C | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS054 | Lê Ngọc Bảo Trân | 12C | 12C | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS055 | Nguyễn Trần Minh Nhân | 12C | 12C | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS056 | Đào Hoàng Hiệp | 12C | 12C | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS057 | Lê Anh Khoa | 12C | 12C | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS058 | Lê Thị Thanh Thảo | 12A | 12A | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS059 | Trần Hữu Hoàng Nguyên | 12C | 12C | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS060 | Nguyễn Minh Khôi | 9A | 9A | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS061 | Hồ Ngọc Hưng | 9A | 9A | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS062 | Đỗ Lê Nguyên Phúc | 9A | 9A | 1 cycle · 1 cycle còn trạng thái cần thu |
| HS063 | Đào Thị Khánh Huyền | 9A | 9A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS064 | Ngô Vân Khánh | 9A | 9A | 2 cycle · 0 cycle còn trạng thái cần thu |
| HS065 | Lê Tâm Hiếu | 7A | 7A | 1 cycle · 1 cycle còn trạng thái cần thu |
| HS066 | Trương Quốc Hưng | 6A | 6A | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS067 | Phạm Lê Thanh Nhàn | 7A | 7A | 1 cycle · 1 cycle còn trạng thái cần thu |
| HS068 | Trần Lê Uyên Như | 12B | 12B | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS069 | Trung Hiếu | 8A | 8A | 1 cycle · 1 cycle còn trạng thái cần thu |
| HS070 | Minh Hoàng | 8A | 8A | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS071 | Lâm Thị | 8A | 8A | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS072 | Ngọc Quyên | 10B | 10B | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS073 | Đặng Bảo | 10B | 10B | 1 cycle · 1 cycle còn trạng thái cần thu |
| HS074 | Ngọc Hân | 10B | 10B | 1 cycle · 1 cycle còn trạng thái cần thu |
| HS075 | Võ Hà Khánh Xuân | 10B | 10B | 1 cycle · 1 cycle còn trạng thái cần thu |
| HS076 | Đoàn Ngọc Ngân | 10B | 10B | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS077 | Lê Trần Tuấn Kiệt | 7A | 7A | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS078 | Trần Khánh Phong | 10A | 10A | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS079 | Đoàn Phương Nhi | 11A | 11A | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS080 | Nguyễn Bá Quân | 9A | 9A | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS081 | Minh Tiên | 12B | 12B | 1 cycle · 1 cycle còn trạng thái cần thu |
| HS082 | Bảo Vân | 10B | 10B | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS083 | Nguyễn Thị Ngọc Linh | 12C | 12C | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS084 | Võ Khánh Trang | 12C | 12C | 1 cycle · 1 cycle còn trạng thái cần thu |
| HS085 | Ngân Phạm | 9A | 9A | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS086 | Trần Đức Sơn | 12C | 12C | 1 cycle · 0 cycle còn trạng thái cần thu |
| HS087 | Nguyễn Văn Bảo Nguyên | 6A | 6A | 1 cycle · 0 cycle còn trạng thái cần thu |

## 4. Có cả cycle cũ và kỳ tháng

_Không có trường hợp._

## 5. Kỳ 600.000đ nhưng lớp/cá nhân có mức khác

_Không có trường hợp._

## 6. Kỳ 700.000đ nhưng học sinh có thỏa thuận 500.000đ

_Không có trường hợp._

## 7. Phiếu thu chưa gắn tuitionPeriodId

| Mã HS | Học sinh | Mã lớp | Lớp | Phiếu thu |
|---|---|---|---|---|
| HS019 | Đoàn Ngọc Hân | 12B | 12B | 26/06/2026 · 600.000đ · cycle-001 · PT-260628-HS019-5X6W |
| HS009 | Phạm Trần Nhật Huy | 12A | 12A | 02/07/2026 · 600.000đ · cycle-001 · PT-260702-HS009-N1S0 |
| HS052 | Quách Ngọc Quỳnh Anh | 12C | 12C | 02/07/2026 · 500.000đ · cycle-001 · PT-260702-HS052-2DPJ |
| HS055 | Nguyễn Trần Minh Nhân | 12C | 12C | 02/07/2026 · 500.000đ · cycle-001 · PT-260702-HS055-GR6Z |
| HS077 | Lê Trần Tuấn Kiệt | 7A | 7A | 02/07/2026 · 600.000đ · cycle-001 · PT-260702-HS077-SI83 |
| HS012 | Bảo Hân | 12A | 12A | 03/07/2026 · 500.000đ · cycle-001 · PT-260703-HS012-KIRO |
| HS015 | Đặng Khánh Giang | 12A | 12A | 03/07/2026 · 600.000đ · cycle-001 · PT-260703-HS015-L1QW |
| HS042 | Hoàng Thị Thảo | 11A | 11A | 03/07/2026 · 600.000đ · cycle-001 · PT-260703-HS042-ZM3B |
| HS047 | Nguyễn Thị Ngọc Hà | 12C | 12C | 04/07/2026 · 500.000đ · cycle-001 · PT-260704-HS047-4G95 |
| HS049 | Nguyễn Thái Phương Anh | 12C | 12C | 04/07/2026 · 500.000đ · cycle-001 · PT-260704-HS049-6YK7 |
| HS054 | Lê Ngọc Bảo Trân | 12C | 12C | 04/07/2026 · 500.000đ · cycle-001 · PT-260704-HS054-682V |
| HS056 | Đào Hoàng Hiệp | 12C | 12C | 04/07/2026 · 500.000đ · cycle-001 · PT-260704-HS056-YZJH |
| HS057 | Lê Anh Khoa | 12C | 12C | 06/07/2026 · 500.000đ · cycle-001 · PT-260706-HS057-55EA |
| HS080 | Nguyễn Bá Quân | 9A | 9A | 08/07/2026 · 600.000đ · cycle-001 · PT-260708-HS080-HKK2 |
| HS008 | Lê Ngọc Khánh An | 12A | 12A | 09/07/2026 · 600.000đ · cycle-001 · PT-260709-HS008-S3Z1 |
| HS078 | Trần Khánh Phong | 10A | 10A | 09/07/2026 · 600.000đ · cycle-001 · PT-260709-HS078-G6OG |
| HS019 | Đoàn Ngọc Hân | 12B | 12B | 10/07/2026 · 600.000đ · cycle-002 · PT-260710-HS019-GG5U |
| HS048 | Nguyễn Phương An | 12C | 12C | 05/07/2026 · 500.000đ · cycle-001 · PT-260710-HS048-FBSP |
| HS058 | Lê Thị Thanh Thảo | 12A | 12A | 10/07/2026 · 500.000đ · cycle-001 · PT-260710-HS058-BT41 |
| HS060 | Nguyễn Minh Khôi | 9A | 9A | 29/06/2026 · 600.000đ · cycle-001 · PT-260710-HS060-H376 |
| HS076 | Đoàn Ngọc Ngân | 10B | 10B | 10/07/2026 · 600.000đ · cycle-001 · PT-260710-HS076-H6YY |
| HS079 | Đoàn Phương Nhi | 11A | 11A | 10/07/2026 · 600.000đ · cycle-001 · PT-260710-HS079-PEJJ |
| HS010 | Trần Lê Anh Thy | 12A | 12A | 24/06/2026 · 900.000đ · cycle-001 · PT-260712-HS010-C6C4 |
| HS016 | Phan Hoàng Thảo Nguyên | 12A | 12A | 03/07/2026 · 600.000đ · cycle-001 · PT-260712-HS016-J3ON |
| HS020 | Nguyễn Phúc Nguyên | 12A | 12A | 03/07/2026 · 600.000đ · cycle-001 · PT-260712-HS020-8JXI |
| HS037 | Đỗ Hoàng Quỳnh Anh | 11A | 11A | 12/07/2026 · 600.000đ · cycle-001 · PT-260712-HS037-GEY4 |
| HS050 | Hà Thị Thuỳ Nhiên | 12C | 12C | 07/07/2026 · 500.000đ · cycle-001 · PT-260712-HS050-XZX7 |
| HS053 | Bùi Quang Huy | 12C | 12C | 11/07/2026 · 500.000đ · cycle-001 · PT-260712-HS053-U5P6 |
| HS004 | Đinh Như Cát Tường | 6A | 6A | 13/07/2026 · 500.000đ · cycle-001 · PT-260713-HS004-WSN0 |
| HS007 | Lê Thị Bảo Vy | 12A | 12A | 13/07/2026 · 500.000đ · cycle-001 · PT-260713-HS007-133L |
| HS011 | Trương Hoàng Bảo Ngọc | 12A | 12A | 13/07/2026 · 800.000đ · cycle-001 · PT-260713-HS011-ZT5N |
| HS018 | Ngô Đức Tuấn Hưng | 12A | 12A | 13/07/2026 · 600.000đ · cycle-001 · PT-260713-HS018-8L8Y |
| HS041 | Đinh Nhi Như Ý | 11A | 11A | 13/07/2026 · 600.000đ · cycle-001 · PT-260713-HS041-XA71 |
| HS044 | Hoàng Thị Thảo Tiên | 11A | 11A | 13/07/2026 · 600.000đ · cycle-001 · PT-260713-HS044-9KNZ |
| HS059 | Trần Hữu Hoàng Nguyên | 12C | 12C | 13/07/2026 · 500.000đ · cycle-001 · PT-260713-HS059-2W14 |
| HS003 | Võ Nguyễn Bình An | 6A | 6A | 15/07/2026 · 600.000đ · cycle-001 · PT-260715-HS003-2Z2X |
| HS014 | Trương Đức Hân | 12A | 12A | 15/07/2026 · 1.000.000đ · cycle-001 · PT-260715-HS014-225H |
| HS017 | Võ Minh Thư | 12A | 12A | 15/07/2026 · 800.000đ · cycle-001 · PT-260715-HS017-Y1VD |
| HS023 | Tôn Nữ Như Huyền | 12B | 12B | 15/07/2026 · 600.000đ · cycle-001 · PT-260715-HS023-YCS8 |
| HS061 | Hồ Ngọc Hưng | 9A | 9A | 15/07/2026 · 600.000đ · cycle-001 · PT-260715-HS061-3DWW |
| HS071 | Lâm Thị | 8A | 8A | 15/07/2026 · 1.200.000đ · cycle-001 · PT-260715-HS071-0KJM |
| HS002 | Hoàng Nhã Phương | 6A | 6A | 18/07/2026 · 600.000đ · cycle-001 · PT-260718-HS002-FLW3 |
| HS006 | Gia Huy | 6A | 6A | 17/07/2026 · 600.000đ · cycle-001 · PT-260718-HS006-HG8E |
| HS021 | Đào Duy Khánh Toàn | 12B | 12B | 15/07/2026 · 1.000.000đ · cycle-001 · PT-260718-HS021-DPTL |
| HS030 | Trần Thị Hương Giang | 10A | 10A | 18/07/2026 · 600.000đ · cycle-001 · PT-260718-HS030-GK9Q |
| HS045 | Đặng Nguyễn Nhật Minh | — | — | 17/07/2026 · 600.000đ · cycle-001 · PT-260718-HS045-F5RS |
| HS063 | Đào Thị Khánh Huyền | 9A | 9A | 15/07/2026 · 1.000.000đ · cycle-001 · PT-260718-HS063-C8HS |
| HS038 | Phùng Hữu Tiến Đạt | 11A | 11A | 19/07/2026 · 600.000đ · cycle-001 · PT-260719-HS038-4N3X |
| HS043 | Hoàng Hữu Minh Khang | 11A | 11A | 19/07/2026 · 600.000đ · cycle-001 · PT-260719-HS043-M9A9 |
| HS051 | Hà Thị Thanh Thương | 12C | 12C | 21/07/2026 · 500.000đ · cycle-001 · PT-260723-HS051-4NZH |
| HS066 | Trương Quốc Hưng | 6A | 6A | 22/07/2026 · 600.000đ · cycle-001 · PT-260723-HS066-HC1I |
| HS086 | Trần Đức Sơn | 12C | 12C | 23/07/2026 · 500.000đ · cycle-001 · PT-260723-HS086-3RE8 |
| HS022 | Trần Hữu Tài | 12B | 12B | 24/07/2026 · 600.000đ · cycle-001 · PT-260724-HS022-QR5M |
| HS070 | Minh Hoàng | 8A | 8A | 24/07/2026 · 600.000đ · cycle-001 · PT-260724-HS070-7WTP |
| HS005 | Lê Gia Bảo | 6A | 6A | 24/07/2026 · 600.000đ · cycle-001 · PT-260725-HS005-GVTH |
| HS040 | Trần Thanh Nhàn | 11A | 11A | 25/07/2026 · 600.000đ · cycle-001 · PT-260725-HS040-0JLN |
| HS046 | Huỳnh Thị Quỳnh Như | 11A | 11A | 24/07/2026 · 500.000đ · cycle-001 · PT-260725-HS046-B97O |
| HS064 | Ngô Vân Khánh | 9A | 9A | 24/07/2026 · 600.000đ · cycle-001 · PT-260725-HS064-EVR0 |
| HS068 | Trần Lê Uyên Như | 12B | 12B | 25/07/2026 · 600.000đ · cycle-001 · PT-260725-HS068-Z8FX |
| HS062 | Đỗ Lê Nguyên Phúc | 9A | 9A | 26/07/2026 · 600.000đ · không có tuitionCycleId · PT-260728-HS062-CHB7 |

## 8. Phiếu thu tháng 8/2026 phân bổ cho kỳ T6/T7

_Không có trường hợp._

## Quy tắc diễn giải

- Mức kỳ vọng được xác định theo thứ tự: thỏa thuận cá nhân đang hiệu lực tại ngày bắt đầu kỳ → mức mặc định của lớp.
- Mức 600.000đ chỉ được đánh dấu bất thường khi đã có mức kỳ vọng khác; không tự động kết luận đó là sai lịch sử.
- Phiếu thiếu `tuitionPeriodId` được giữ nguyên; báo cáo không tự phân bổ lại.
- Trường hợp kỳ 700.000đ / thỏa thuận 500.000đ cần điều chỉnh kỳ hoặc đối soát phiếu thu sau khi chủ tài khoản xác nhận.

## Đề nghị xử lý tiếp theo

1. Rà soát nhóm kỳ 700.000đ / thỏa thuận 500.000đ trước.
2. Rà soát nhóm phiếu thu thiếu `tuitionPeriodId` và nhóm thu bù tháng 8.
3. Chỉ sau khi xác nhận mới tạo adjustment/void-replacement; không sửa trực tiếp lịch sử.
