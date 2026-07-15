# Firebase Gate F2 — Cloud dev/staging bootstrap report

**Ngày:** 15/07/2026
**Worktree:** `C:\Users\Admin\QUAN_LY_TOAN_NK_FIREBASE`
**Branch:** `codex/firebase-foundation`
**Phạm vi được cấp:** dev/staging; không production, không import dữ liệu nghiệp vụ, không đổi app production.

## 1. Kết luận hiện tại

Cloud foundation dev/staging đã được tạo và backend foundation đã deploy tại Singapore. Auth, Firestore, Rules, Functions, allowlist, App Check, Hosting staging, monitoring và budget alerts đều đã có. App Vercel/GAS/Google Sheets production vẫn vận hành độc lập và không bị thay đổi.

Gate F2 **đạt** ngày 15/07/2026:

1. positive role-matrix 4/4 đạt bằng hai Google user trên dev và staging;
2. App Check positive smoke đạt trên hai origin Firebase Hosting staging thật;
3. budget alerts tổng 200.000 VND/tháng đã tạo theo phê duyệt của owner.

Parent Portal lookup/rate-limit và portal pepper chưa được mở trong foundation deployment; phần đó chỉ triển khai khi có artifact P1 riêng, không ghép vào Functions health/capability.

## 2. Cloud inventory

| Hạng mục | Dev | Staging |
|---|---|---|
| Project ID | `ltnk-dev-20260715` | `ltnk-staging-20260715` |
| Region | `asia-southeast1` | `asia-southeast1` |
| Billing | Đã liên kết | Đã liên kết |
| Firestore | Standard `(default)` | Standard `(default)` |
| Delete protection | Bật | Bật |
| PITR | Tắt theo phạm vi F2 | Tắt theo phạm vi F2 |
| Google Auth | Bật | Bật |
| Web apps | Admin + Portal | Admin + Portal |
| Functions | `foundationHealth`, `systemGetCapabilities` | `foundationHealth`, `systemGetCapabilities` |
| Artifact cleanup | 7 ngày | 14 ngày |
| App Check | Chưa yêu cầu ở dev | Admin + Portal, reCAPTCHA Enterprise, TTL 1 giờ |
| Hosting | Không triển khai | Admin + Portal staging |
| Monitoring | Metric + dashboard foundation | Metric + dashboard foundation |

Hosting staging:

- admin: `https://ltnk-staging-20260715.web.app`;
- portal: `https://ltnk-portal-stg-20260715.web.app`.

App Check staging chỉ cho các domain Firebase Hosting mặc định của hai site staging. Domain Vercel production không được thêm.

## 3. Auth và authorization

Allowlist cố định:

| Email | Role |
|---|---|
| `ducnhandhsp@gmail.com` | `owner` |
| `kiensp98@gmail.com` | `admin` |

Batch đã ghi:

- dev: `auth-bootstrap-dev-2026-07-15T15-06-01-278Z-bbfc6607`;
- staging: `auth-bootstrap-staging-2026-07-15T15-06-25-641Z-4046394a`.

Mỗi batch đặt custom claims, ghi hai `users/{uid}` và một `auditLogs/{batchId}`. Firestore user docs và audit log được commit nguyên tử. Đối soát đọc ngược đạt 4/4: claim role, `appAccess`, document role và status `active` đều khớp.

Positive role-matrix đạt 4/4:

- dev owner và dev admin;
- staging owner và staging admin.

Rules và Functions yêu cầu đồng thời:

- Google Auth hợp lệ;
- claim `appAccess=true`;
- claim role là `owner` hoặc `admin`;
- `users/{uid}.status=active`;
- role trong claim khớp role trong document.

Thiếu claim hoặc claim/document lệch role đều bị từ chối.

## 4. Security và smoke evidence

- Firestore anonymous read/write dev và staging: bị từ chối.
- Callable thiếu Auth/App Check dev và staging: HTTP 401.
- `foundationHealth` dev và staging: HTTP 200, `Cache-Control: no-store`, đúng environment và region.
- Emulator Rules test: owner/admin matrix đạt; missing/mismatched claims bị từ chối.
- Emulator Functions integration: Auth claim + allowlist thành công; unauthenticated bị từ chối.
- App Check staging: hai web app đã đăng ký reCAPTCHA Enterprise riêng, TTL 3600 giây.
- Firebase Hosting admin và portal staging: HTTP 200, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`.
- App Check positive smoke: đạt trên cả admin và portal staging.
- Admin authenticated smoke: `ducnhandhsp@gmail.com` gọi `systemGetCapabilities` thành công; contract, environment `staging` và region `asia-southeast1` khớp.
- Không có dữ liệu Thuê phòng, Parent Portal hoặc dữ liệu nghiệp vụ nào được import.

## 5. Observability

Đã tạo trên cả dev và staging:

- log-based metric `firebase_capability_rejections`;
- dashboard `LTNK Firebase Foundation` gồm request rate, p95 latency, capability rejects và error logs;
- dashboard được tạo từ `infra/firebase/monitoring-foundation-dashboard.template.json`.

Không có token, email người dùng hoặc PII trong metric filter/log metadata.

Đã tạo budget theo tháng dương lịch:

- `LTNK Dev - 100k VND`: 100.000 VND/tháng;
- `LTNK Staging - 100k VND`: 100.000 VND/tháng;
- ngưỡng actual spend: 25%, 50%, 80%, 100%;
- ngưỡng forecasted spend: 100%;
- gửi cho nhóm nhận cảnh báo Billing/IAM mặc định.

Tổng mức cảnh báo là 200.000 VND/tháng. Budget chỉ cảnh báo, không phải hard cap và không tự tắt backend.

## 6. Build và test

Runtime chuẩn: Node.js `22.23.1`.

Đã đạt:

- `npm.cmd run lint`;
- `npm.cmd run build`;
- `npm.cmd run build:portal`;
- staging admin smoke build;
- staging portal smoke build;
- `npm.cmd run test:firebase:local`;
- Functions build/contract tests;
- Firestore Rules tests;
- Auth + Functions Emulator integration tests;
- dev deploy + smoke;
- staging deploy + smoke;
- `git diff --check`.

Admin build vẫn dùng `legacy/disabled` mặc định nên Firebase SDK foundation không tự thay backend production.

## 7. Rollback và teardown

### 7.1. Rollback ứng dụng

Không cần thao tác production: app hiện tại vẫn dùng GAS/Sheets và chưa nhận Firebase config. Nếu cloud dev/staging lỗi, dừng test Firebase; production tiếp tục vận hành từ checkpoint cũ.

### 7.2. Khóa cloud an toàn

1. Giữ Firestore Rules deny-by-default và domain writes locked.
2. Không import hoặc ghi dữ liệu nghiệp vụ.
3. Thu hồi session/test access nếu có dấu hiệu tài khoản sai.
4. Kiểm tra audit logs và Cloud Logging trước khi xóa resource.

### 7.3. Teardown dev/staging

Teardown là thao tác phá hủy và phải được owner cấp quyền riêng. Thứ tự đề xuất:

1. lưu manifest project, Functions, Auth users, Rules version và dashboard;
2. xóa Functions foundation nếu chỉ muốn ngừng compute;
3. xóa App Check registrations/reCAPTCHA keys và monitoring resources;
4. gỡ billing link nếu giữ project rỗng;
5. chỉ xóa project khi đã xác nhận không còn dữ liệu/test evidence cần giữ.

Không xóa project, Firestore database, Auth users hoặc billing trong Gate F2 hiện tại.

## 8. Trạng thái đóng Gate và bước kế tiếp

Gate F2 đã đủ bằng chứng kỹ thuật để đóng. Checkpoint Git được tạo sau vòng lint/build/test cuối.

Bước kế tiếp đề xuất là Gate F3: thiết kế và triển khai pilot Thuê phòng trên Firebase dev trước, giữ nguyên công thức nghiệp vụ, chưa import production và chưa đổi routing production. Quyền F3 không được suy diễn từ F2; owner cần cấp phạm vi riêng trước khi thực hiện.
