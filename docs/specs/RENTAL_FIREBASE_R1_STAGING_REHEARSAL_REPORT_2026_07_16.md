# Báo cáo diễn tập Thuê phòng Firebase R1 staging

**Ngày:** 16/07/2026  
**Project:** `ltnk-staging-20260715`  
**Region:** `asia-southeast1`  
**Phạm vi:** Firebase staging; không thay đổi Firebase production hoặc app production.

## 1. Kết luận

Phần backend, dữ liệu và màn Thuê phòng đọc từ Firebase của R1 staging rehearsal đã hoàn thành, đối soát 100% và vẫn khóa ghi.

- Deploy Firestore Rules, Indexes và 10 Functions thành công.
- 8 Rental Functions đã được tạo trên staging; 2 Foundation Functions được cập nhật.
- Dry-run staging đạt `critical/high = 0`, chênh lệch `0đ`.
- Import staging thành công; apply readback khớp `78/78` document.
- Verify độc lập khớp `78/78` document, mismatch `0`.
- Migration batch, project/environment và plan hash đều khớp.
- `globalWriteLocked=true`.
- Rental routing ở `FIREBASE_READ`, `writeSource=locked`, `writesEnabled=false`.
- Health smoke trả đúng `staging` và `asia-southeast1`.
- Callable Thuê phòng thiếu Auth/App Check bị từ chối HTTP 401.
- Smoke tương tác bằng tài khoản allowlist đạt: App Check, Google Auth, contract và environment đều khớp.
- `rentalGetMonth` staging hiển thị đúng baseline tháng 07/2026: 4 suất, 40 buổi, 2.400.000đ, nguồn Firebase.
- Màn Thuê phòng thật đã được nối qua profile staging tại `/app`, giữ nguyên bố cục desktop/mobile và chạy chỉ đọc.
- Cache Thuê phòng được tách theo nguồn `gas`/`firebase`, tránh dùng lẫn snapshot giữa hai profile.
- App production và bundle production tiếp tục dùng GAS, không kéo Firebase runtime vào entry chính.
- Không deploy hoặc ghi dữ liệu vào Firebase production.

Plan hash dữ liệu:

`f4117077bbfddc5346cca4cc61c4748dc612373a13cc3e6e8883599033144746`

Approval hash ràng buộc riêng với staging:

`a4fb006f320e8d41dd2fbeb06115a7f87078d5f62cb92828ce01bdeaf6991997`

## 2. Dữ liệu đã diễn tập

- 12 tháng: 06/2026–05/2027.
- 4 suất active.
- 10 schedule rules.
- 46 kỳ tháng.
- 4 phiếu thu.
- 2 bảng giá.
- 12 monthly summaries.
- Tổng cộng 78 planned documents.
- Tổng phải thu source/staging: `28.920.000đ / 28.920.000đ`.
- Tổng đã thu source/staging: `1.740.000đ / 1.740.000đ`.
- Chênh lệch: `0đ`.

Resolution lịch sử tiếp tục được áp dụng:

- Văn 6 tháng 06/2026 giữ snapshot đã thu 2 buổi/120.000đ.
- Hóa 12 bắt đầu thực tế 14/06/2026; kỳ 06/2026 giữ 6 buổi/360.000đ và được khóa lịch sử.

## 3. Các gate đã đạt

- Functions build/unit/contract tests.
- Admin build và Parent Portal build.
- Firestore Rules tests.
- Emulator E2E bằng Node 22:
  - Auth;
  - create slot;
  - idempotent replay;
  - rebuild;
  - get month;
  - collect;
  - payment replay;
  - reconcile;
  - unauthenticated denial.
- Secret scan và `git diff --check` sạch trước checkpoint.
- Staging cloud deploy và health/security negative smoke đạt.
- Apply verification và independent verification đều 100%.
- Contract parity Firebase → UI đạt cho lịch, kỳ tháng, bảng giá, phiếu thu và KPI.
- Desktop/mobile visual QA đạt; không tràn ngang, đủ 4 suất và các thao tác ghi đều bị khóa.
- Production build kiểm tra lại chỉ có legacy entry; không có Firebase chunk.

Checkpoint trước staging: `0051e93` (`feat(firebase): complete rental R1 dev migration`).

## 4. Màn Thuê phòng staging đã nối

- Google Auth và App Check tương tác đã đạt theo lần kiểm tra ngày 16/07/2026.
- Lần smoke đầu tiên phát hiện test UI dùng nhầm baseline fixture 39 buổi/2.340.000đ; dữ liệu thật đã đối soát là 40 buổi/2.400.000đ. Điều kiện smoke đã được sửa theo snapshot thật.
- Lần kiểm tra lại sau deploy đạt cả ba trạng thái xanh: App Check, backend/Auth và Thuê phòng Firebase.
- `useRoomRental` nhận bridge theo profile: không truyền bridge thì tiếp tục gọi GAS; entry staging truyền Firebase bridge.
- Firebase bridge kiểm tra App Check, Google Auth, capability, environment và routing trước khi đọc tháng.
- Mapper chuyển snapshot Firebase về đúng data shape UI hiện hữu, gồm cả lịch sử phiếu thu.
- UI staging hiển thị nguồn Firebase, trạng thái đã đối soát và chế độ chỉ đọc.
- Nút thêm suất, ghi thu, sửa và các write handler đều bị khóa fail-closed trong profile staging.
- Đã deploy riêng `functions:rentalGetMonth` và `hosting:staging-admin`; không deploy production.

URL màn Thuê phòng staging: `https://ltnk-staging-20260715.web.app/app`

## 5. Phần chưa đạt của R1 staging

- Vì write lock đang bật, chưa chạy create/edit/collect bằng tài khoản staging thật.
- Chưa diễn tập backup/restore và rollback backend/frontend.
- Chưa có shadow compare chạy theo lịch hoặc theo giao dịch.

Trang smoke staging đã được cập nhật để sau khi Google Login sẽ kiểm tra:

- App Check token;
- capability/environment;
- `rentalGetMonth` tháng 07/2026;
- baseline 4 suất, 40 buổi, 2.400.000đ;
- không hiển thị token hoặc PII.

URL: `https://ltnk-staging-20260715.web.app`

## 6. Kế hoạch tiếp theo

1. Owner đăng nhập smoke rồi xác nhận trực tiếp màn `/app` bằng tài khoản allowlist.
2. Chuẩn bị backup/restore target và diễn tập rollback khi write vẫn khóa.
3. Bổ sung shadow compare chạy theo lịch hoặc theo giao dịch.
4. Chỉ sau các gate trên mới xin mở write staging để E2E create/edit/collect/void.
5. Production Foundation F3 và production cutover vẫn là phase riêng, cần owner duyệt riêng.
