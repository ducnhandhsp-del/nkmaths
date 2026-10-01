# Spec — correction mức cá nhân 500.000đ production

Ngày: 01/10/2026  
Trạng thái: **đã apply và smoke test đạt**

## Quyết định nghiệp vụ

18 học sinh trong `personalRateProposals` được xác định là tiếp tục có mức cá nhân hiện tại **500.000đ/tháng**. Mức này được lưu trên agreement học phí của từng học sinh và snapshot của các kỳ; mức lớp 600.000đ không còn được dùng cho 18 hồ sơ này.

Các phiếu thu lịch sử, ngày thu, số tiền và trạng thái không bị sửa. `legacyCycleOverride` vẫn được giữ để truy nguyên cycle cũ.

## Kết quả apply

- Correction plan hash: `3831f2a187f0c12f212872dc75956b4843f8d81804318c438da651d395b64385`.
- Cập nhật 18 agreement và 71 kỳ.
- Tổng writes: 89.
- Backup trước correction: `gs://ltnk-prod-20260728-firestore-backup/ready-20261001T1047`.
- Batch: `tuition-personal-rate-correction-3831f2a187f0c12f2128`.

## Smoke test production

- 18/18 mức cá nhân có agreement `amount=500000`, `rateScope=student` và các kỳ tương ứng đều 500.000đ.
- 33/33 phiếu tháng 8/T7 có `tuitionPeriodId` và kỳ bắt đầu trong tháng 7.
- 13 kỳ có nhiều phiếu thu; tổng tiền từng phiếu được giữ nguyên.
- Không có payment amount không hợp lệ.
- Không có payment trỏ tới kỳ không tồn tại.
- Không có ID kỳ trùng với cycle cũ.
- Nhóm bắt đầu 15/6 có kỳ đầu `15/6–15/7`.
- Production hiện không có học sinh bắt đầu đúng 10/8 để test trực tiếp; đây là cảnh báo dữ liệu mẫu, không phải lỗi logic.

Routing production đã mở lại `standalone`, `globalWriteLocked=false`, mọi domain ở `FIREBASE_WRITE`.
