# Audit UI staging sau pilot HS041

Ngày 04/10/2026. Phạm vi: đọc UI staging sau pilot, không ghi dữ liệu. URL `https://ltnk-staging-20260715.web.app/app`.

## Kết quả đạt

- Màn Học phí giữ đúng bố cục production: sidebar, ba tab Công nợ / Phiếu thu / Phiếu chi, filter gọn trên một toolbar, bảng desktop không tràn.
- Phiếu thu tìm `HS041` trả đúng 3 chứng từ:
  - 15/09/2026, T7/2026, 600.000đ.
  - 09/08/2026, T9/2026, 600.000đ, người thu Nguyễn Thị Kiên.
  - 13/07/2026, T8/2026, 600.000đ.
- Chọn filter **T8/2026** ở Phiếu thu chỉ giữ phiếu ngày thu 09/08/2026; cột tháng học phí vẫn hiển thị T9/2026. Điều này xác nhận hai trục ngày thu và tháng học phí đang tách đúng.
- Phiếu chi chọn T7/2026 trả đúng 3 chứng từ: 543.000đ, 2.000.000đ và 120.000đ.
- Firestore read-back cùng thời điểm xác nhận HS041 là confirmed v2, kỳ đã thu đủ 600.000đ, dư nợ 0; snapshot T7/T8 đã rebuild đúng.

## Blocker đồng bộ UI

Ở tab Công nợ, tìm `HS041` vẫn hiển thị **Cần thu 600.000đ**. Mở chi tiết học sinh hiển thị **“Cần thu · 4 kỳ”, 2.400.000đ**, tổng đã thu 1.800.000đ và lịch sử 3 giao dịch đều ghi **“Chưa gán chu kỳ”**.

Trong khi đó, dữ liệu canonical đã có kỳ tháng `period-2026-08-29` với `amountPaid=600000`, `balance=0`, status `paid`, và phiếu HS041 đã `confirmed`. Vì vậy đây là lỗi data-flow/UI của màn Công nợ vẫn tổng hợp theo cycle cũ hoặc chưa nối payment → monthly period, không phải lỗi repair hay snapshot.

## Đánh giá

| Khu vực | Kết quả |
|---|---|
| Bố cục desktop và filter | PASS |
| Phiếu thu, tách ngày thu/tháng học phí | PASS |
| Phiếu chi và lọc tháng chi | PASS |
| Firestore/read-back HS041 | PASS |
| Công nợ HS041 sau repair | **BLOCKED** |
| UI mobile | Chưa chạy trong phiên này; Edge connector không cung cấp viewport override |

Không nên tuyên bố UI audit toàn màn Học phí PASS hoặc deploy production khi blocker Công nợ còn tồn tại. Việc tiếp theo là sửa nguồn tổng hợp Công nợ để ưu tiên monthly periods/confirmed receipts, giữ cycle cũ chỉ ở vùng lịch sử đối chiếu; sau đó lặp lại đúng test HS041 và regression học sinh mức 500.000đ.
