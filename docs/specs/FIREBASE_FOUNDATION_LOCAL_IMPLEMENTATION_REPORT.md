# Firebase Foundation Local — Implementation Report

**Ngày kiểm tra:** 15/07/2026

**Worktree:** `C:\Users\Admin\QUAN_LY_TOAN_NK_FIREBASE`

**Branch:** `codex/firebase-foundation`

**Phạm vi quyền:** F1 — local/Emulator only

## 1. Kết luận

Gate F1 đạt. Firebase Foundation đã được cài trong worktree độc lập và chỉ chạy với Firebase Emulator Suite. App production, Google Sheets, GAS và các bản Vercel hiện tại không bị thay đổi.

Không thực hiện trong phase này:

- không đăng nhập Firebase CLI bằng tài khoản Google;
- không tạo hoặc kết nối Firebase/Google Cloud project;
- không tạo billing resource;
- không deploy Rules, Functions, Hosting hoặc frontend;
- không đọc, ghi hoặc import dữ liệu production;
- không đưa Firebase adapter vào luồng chạy legacy hiện tại.

## 2. Thành phần đã triển khai

### 2.1 Local Firebase runtime

- Project ID local cố định: `demo-nk-local` — ID dành riêng cho Emulator, không đại diện cloud project.
- Emulator: Authentication `9099`, Firestore `8080`, Functions `5001`, Emulator UI `4000`.
- Functions region cố định: `asia-southeast1`.
- Firebase Web SDK, Firebase CLI và Rules test SDK được khóa phiên bản trong package lock.
- Functions dùng Node.js 22 theo cấu hình runtime và Java 21 cho Firestore Emulator.

### 2.2 Cấu hình an toàn theo môi trường

- Profile mặc định vẫn là `legacy`; Firebase mặc định tắt.
- Profile hỗ trợ: `legacy`, `hybrid`, `firebase`.
- Môi trường hỗ trợ: `disabled`, `local`, `dev`, `staging`, `prod`.
- `local` chỉ chấp nhận project ID bắt đầu bằng `demo-`.
- `dev/staging/prod` từ chối project ID `demo-*`.
- `staging/prod` bắt buộc App Check site key.
- Sai môi trường hoặc thiếu contract sẽ khóa ghi thay vì fallback không an toàn.

### 2.3 Contract và repository boundary

- Có canonical envelope, request/command ID, error code và runtime validation.
- Có capability contract `system-capabilities-v1`.
- Repository factory giữ GAS làm nguồn mặc định ở profile legacy.
- Firebase system repository mới chỉ là adapter foundation/capability; chưa thay repository nghiệp vụ.
- Mọi domain mặc định `writeSource=locked`, `writesEnabled=false`.

### 2.4 Security foundation

- Firestore Rules mặc định deny.
- Người dùng đã xác thực với vai trò owner/admin chỉ được đọc các collection nghiệp vụ trong phạm vi cho phép.
- Direct client write vào dữ liệu nghiệp vụ bị chặn; write nhạy cảm phải đi qua Functions trong phase sau.
- Collection portal/private/audit/idempotency/migration/unique-key/rate-limit bị chặn trực tiếp.
- Query danh sách yêu cầu giới hạn bản ghi.
- Function callable kiểm tra Auth và allowlist `users/{uid}`.
- App Check được enforce ngoài Emulator; Emulator chỉ bỏ enforce để chạy local integration test.
- Structured logging có cơ chế che token, secret, mật khẩu, điện thoại, CCCD, email, địa chỉ và payload nhạy cảm.
- Có primitive transaction cho idempotency, payload hash và audit log.

### 2.5 Persistence policy

- Admin có thể dùng persistent cache khi Firebase được bật ở phase sau.
- Parent Portal mặc định memory-only, không lưu persistent cache trên thiết bị.

## 3. Kết quả kiểm tra

| Kiểm tra | Kết quả |
|---|---|
| TypeScript `npm.cmd run lint` | Đạt |
| Admin build `npm.cmd run build` | Đạt |
| Parent Portal build `npm.cmd run build:portal` | Đạt |
| Functions TypeScript build | Đạt |
| Firebase contract tests | Đạt |
| Firestore Rules tests trên Emulator | Đạt |
| Auth + Firestore + Functions integration trên Emulator | Đạt |
| Domain regression tests | Đạt |
| Secret/PII scan phạm vi F1 | Đạt; chỉ có fixture `example.test` và cấu hình `demo-nk-local` |
| `git diff --check` | Đạt |

Emulator integration đã xác nhận:

- HTTP health trả `200` và `Cache-Control: no-store`;
- method không hỗ trợ bị từ chối;
- tài khoản fixture đã xác thực và có allowlist owner đọc được capability;
- capability local trả toàn bộ domain ở trạng thái khóa ghi;
- request không đăng nhập bị từ chối;
- direct Firestore business write bị Rules từ chối như thiết kế;
- Firebase CLI xác nhận `demo-nk-local`; truy cập dịch vụ không được emulate sẽ thất bại thay vì đi nhầm cloud.

## 4. Kiểm tra không ảnh hưởng app hiện tại

- Không import bất kỳ file `src/firebase/*` hoặc Firebase adapter mới vào `main.tsx`, `portalMain.tsx`, `App.tsx` hay luồng dữ liệu GAS hiện tại.
- Admin bundle sau F1 giữ đúng kích thước baseline: `683.99 kB`, gzip `192.51 kB`.
- Portal bundle sau F1 giữ đúng kích thước baseline: `224.72 kB`, gzip `70.62 kB`.
- Cảnh báo chunk admin lớn hơn 500 kB là cảnh báo baseline sẵn có, không phát sinh do Firebase Foundation.

## 5. Dependency audit và rủi ro còn lại

### 5.1 Repo chính

- Repo production trước F1: 13 cảnh báo runtime (`2 low`, `6 moderate`, `4 high`, `1 critical`).
- Worktree sau F1: 11 cảnh báo runtime (`2 low`, `5 moderate`, `4 high`), không còn cảnh báo critical trong kết quả hiện tại.
- Không chạy `npm audit fix` trong F1 vì đây là thay đổi dependency diện rộng, nằm ngoài scope và có thể ảnh hưởng app ổn định.

### 5.2 Functions

- Functions còn 8 cảnh báo moderate trong dependency bắc cầu của Google Cloud/Firebase Admin.
- `npm audit fix --force` đề xuất đổi major `firebase-admin`; không áp dụng vì có nguy cơ phá tương thích với `firebase-functions`.
- Cần theo dõi bản vá upstream và nâng theo một task dependency riêng có regression test.

### 5.3 Runtime local

- Máy hiện chạy Node.js 24, trong khi Functions khai báo Node.js 22. Emulator local vẫn pass toàn bộ test nhưng có cảnh báo dùng host Node 24.
- Trước cloud dev/staging nên chuẩn hóa Node.js 22 cho Functions và CI để khớp runtime đích.

## 6. Gate F1

| Tiêu chí | Trạng thái |
|---|---|
| Chỉ thay đổi trong worktree Firebase | Đạt |
| Local/Emulator trước cloud | Đạt |
| Legacy app không đổi source of truth | Đạt |
| Fail-closed khi contract/môi trường sai | Đạt |
| Rules/Auth negative tests | Đạt |
| Không secret/PII production | Đạt |
| Không tạo cloud resource/deploy | Đạt |
| Có đường tiếp tục sang F2 nhưng chưa tự cấp quyền | Đạt |

## 7. Bước tiếp theo đề xuất

Thực hiện **F2 — Cloud dev/staging bootstrap**, chưa tạo production và chưa chuyển dữ liệu nghiệp vụ:

1. Chuẩn hóa Node.js 22 cho Functions/CI và chạy lại toàn bộ Gate F1.
2. Owner đăng nhập Firebase CLI trực tiếp bằng Google; không gửi mật khẩu, MFA code hoặc token qua chat.
3. Tạo hai project tách biệt `dev` và `staging` tại Singapore; chưa tạo production.
4. Bật Google Authentication, đăng ký admin/portal web app riêng và allowlist hai UID owner/admin.
5. Deploy Rules deny-by-default, indexes, health/capability Functions và App Check staging.
6. Thiết lập budget alerts, logging cơ bản và kiểm tra teardown/rollback.
7. Chạy Emulator-to-staging test; chỉ khi Gate F2 đạt mới xin quyền F3.

Quyền phù hợp cho task kế tiếp:

> Cho phép chuẩn hóa Node.js 22 và bootstrap Firebase dev/staging theo Gate F2; chưa tạo production, chưa import dữ liệu và chưa đổi app production.
