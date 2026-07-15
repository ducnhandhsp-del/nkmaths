# Firebase Foundation Implementation Roadmap

**Mục đích:** Chia nhỏ triển khai sau Gate C thành các bước có quyền, gate và rollback rõ ràng.

**Trạng thái hiện tại:** Chỉ là roadmap; chưa cho phép code Firebase, cài dependency, tạo project hoặc deploy.

## 1. Nguyên tắc triển khai

- Repo production hiện tại tiếp tục vận hành độc lập.
- Mọi thay đổi Firebase thực hiện trong `C:\Users\Admin\QUAN_LY_TOAN_NK_FIREBASE` trên branch `codex/firebase-foundation`.
- Một pull/commit group chỉ xử lý một lớp: foundation, portal hoặc rental.
- Local/emulator trước cloud.
- Dev/staging trước production.
- Backend/indexes/Rules trước frontend.
- Không browser dual-write.
- Không đổi công thức nghiệp vụ trong migration.
- Mỗi phase có lint, tests, builds, artifacts và go/no-go.

## 2. Các quyền cần cấp riêng

| Quyền | Nội dung được phép | Không bao gồm |
|---|---|---|
| F0 — Spec | Viết/audit tài liệu | Code, dependency, cloud |
| F1 — Foundation local | Cài dependency được duyệt, config Emulator, repository/contracts/tests local | Login CLI, cloud project, production |
| F2 — Cloud dev/staging | Tạo/kết nối dev + staging, Auth/Firestore/Functions/Rules/App Check test | Production project/data |
| F3 — Production foundation | Tạo prod, Blaze, IAM, backup/PITR, deploy nền chưa mở domain write | Import/cutover rental |
| P1 — Portal cutover | Mirror/import portal, deploy Function/portal Vercel | Rental write |
| R1 — Rental pilot | Migration/cutover rental theo cửa sổ bảo trì | Các miền khác |

Không suy diễn quyền phase sau từ phase trước.

## 3. Phase F1 — Foundation local

### Phạm vi code

- Firebase modular SDK versions được khóa trong package lock.
- Firebase CLI/dev tooling phù hợp; không thêm thư viện nếu SDK/chức năng hiện có đủ.
- `firebase/` hoặc cấu trúc đã duyệt trong Foundation Spec.
- Environment schema, không commit values production.
- Emulator Suite cho Auth, Firestore, Functions.
- Canonical contract/runtime validation.
- Repository interfaces/factory và legacy adapter wrappers.
- Firebase adapter skeleton chỉ kết nối Emulator.
- Domain routing/capability model fail-closed.
- Structured logging/redaction helpers.
- Test fixtures không PII.

### Không làm

- Không đổi UI nghiệp vụ ngoài loading/read-only cần cho foundation.
- Không tạo project.
- Không dùng Gmail/service account production.
- Không deploy.
- Không import Sheets.

### Gate F1

- lint/build admin/build portal đạt;
- unit/contract/Rules/Emulator tests đạt local;
- secret scan sạch;
- legacy profile vẫn build/chạy như checkpoint;
- Firebase SDK không nằm trong portal/admin bundle khi profile legacy không cần;
- worktree diff chỉ đúng scope foundation.

## 4. Phase F2 — Cloud dev/staging bootstrap

### Người dùng cần chuẩn bị

- Hai tài khoản Google đã bật MFA.
- Owner đăng nhập Firebase/Google Cloud CLI trong phiên tương tác; không gửi mật khẩu/token qua chat hoặc commit.
- Chọn billing account cho staging/prod; production Blaze đã được chấp nhận.
- Xác nhận tên hiển thị và suffix project ID duy nhất.
- Xác nhận Vercel admin origin, portal staging origin và portal production origin.
- Xác nhận spreadsheet production chỉ được share cho service identity tối thiểu khi mirror được triển khai.

### Công việc

- Tạo dev/staging theo region `asia-southeast1`.
- Đăng ký admin/portal web apps riêng.
- Bật Google Auth và allowlist hai UID qua bootstrap có audit.
- Deploy Rules mặc định deny, indexes, Functions health/capability.
- Cấu hình App Check staging.
- Cấu hình Secret Manager cho portal pepper staging.
- Tạo budget alerts, log/dashboard cơ bản.
- Chạy Emulator-to-staging integration tests.

### Gate F2

- staging không truy cập prod;
- unauthorized/direct writes deny;
- owner/admin role matrix đạt;
- portal Function generic failure/App Check/rate-limit đạt;
- environment/secret scan đạt;
- teardown/rollback dev/staging được ghi nhận.

## 5. Phase F3 — Production foundation

### Công việc

- Tạo production project Firestore Standard/Functions Singapore.
- Link Blaze billing.
- IAM owner/admin/operator theo least privilege; chuẩn bị break-glass.
- Tạo admin/portal web apps production.
- Auth Google + hai UID allowlist.
- App Check registrations.
- Backup hằng ngày + PITR.
- Budget alerts/dashboard/alerts.
- Rules/indexes/health Functions production, chưa mở domain write.
- Restore drill vào staging cô lập.

### Gate F3

- backup/PITR/restore drill đạt;
- production Rules deny-by-default;
- Auth/allowlist/App Check smoke đạt;
- routing tất cả miền vẫn `LEGACY_ONLY` hoặc locked;
- không có business data/import ngoài fixture kiểm soát;
- owner duyệt foundation production.

## 6. Phase P1 — Parent Portal

Thứ tự:

1. Implement portal canonical builder/read model/mirror local.
2. Migration dry-run trên snapshot đã kiểm soát.
3. Import/reconcile staging.
4. Portal Function + Rules/App Check staging.
5. Contract/security/E2E desktop/mobile.
6. Production portal snapshot/lookup import.
7. Shadow compare.
8. Deploy backend, rồi portal Vercel.
9. Theo dõi 24 giờ.

Gate theo `PARENT_PORTAL_FIREBASE_SPEC.md`. Portal không mở rental write và không thay source of truth của Finance/Operations.

## 7. Phase R1 — Rental pilot

Thứ tự:

1. Implement rental pure calculation + fixtures.
2. Implement Firestore repositories/Functions/Rules/idempotency/audit.
3. Implement migration tool default dry-run.
4. Staging import + reconciliation + UI E2E.
5. Restore/rollback rehearsal.
6. Production snapshot/dry-run approval.
7. Cửa sổ bảo trì 15–30 phút.
8. Import delta, reconcile, backend-first deploy.
9. Bật `FIREBASE_READ`, sau đó `FIREBASE_WRITE`.
10. Theo dõi pilot và hằng ngày đối soát.

Gate theo `RENTAL_FIREBASE_PILOT_SPEC.md`.

## 8. Thứ tự commit/PR đề xuất

```text
1. firebase foundation config + emulator
2. canonical contracts + repository routing
3. auth/rules/app-check local tests
4. observability/idempotency/audit foundation
5. portal read model + function + tests
6. portal frontend adapter
7. rental domain calculation + tests
8. rental functions/rules/repository
9. migration/reconciliation tooling
10. rental UI adapter + E2E
```

Không gộp portal public security và rental financial write vào cùng một deployment change.

## 9. Kiểm tra bắt buộc mỗi phase

```text
npm.cmd run lint
npm.cmd run build
npm.cmd run build:portal
domain/unit tests
contract tests
Rules tests
Emulator integration tests
secret/PII scan
git diff --check
```

Phase cloud bổ sung staging smoke, security negative tests, reconciliation và release manifest.

## 10. Dữ liệu và secret người dùng không cung cấp qua chat

Không gửi:

- mật khẩu Google;
- MFA code;
- Firebase refresh token;
- service-account JSON/private key;
- billing data;
- App Check secret/portal pepper;
- raw Sheets snapshot chứa PII.

Owner đăng nhập trực tiếp bằng browser/CLI và lưu secrets trong Secret Manager/Vercel environment. Codex chỉ dùng phiên đã đăng nhập hoặc lệnh được owner phê duyệt, không chép secret vào repo/log.

## 11. Các xác nhận cần trước F2/F3

Trước cloud bootstrap cần chốt:

- tên project/display name và project ID suffix;
- production portal hostname;
- billing account;
- break-glass account/cách lưu recovery;
- spreadsheet sharing với service identity cho mirror;
- budget alert recipients/ngưỡng tiền;
- maintenance window production.

Các mục này không cản Foundation local F1.

## 12. Điều kiện mở task kế tiếp

Sau khi Gate C được người dùng duyệt, task an toàn kế tiếp là:

> Cho phép code Firebase Foundation local trong worktree, chỉ dùng Emulator, chưa tạo cloud project.

Task đó không tự cấp quyền F2/F3/P1/R1.
