# Firebase Gate B — System Design Index

**Sản phẩm:** Lớp Toán NK

**Branch:** `codex/firebase-foundation`

**Baseline:** `pre-firebase-2026-07-15` / `e18c5da`

**Trạng thái:** Đã được người dùng duyệt ngày 15/07/2026; không tự cấp quyền viết code Firebase hoặc tạo cloud project

## 1. Mục tiêu Gate B

Gate B biến định hướng trong `FIREBASE_MIGRATION_SPEC_V1.md` thành thiết kế có thể kiểm thử và triển khai mà không phải đoán thêm kiến trúc.

Gate B trả lời đầy đủ tám câu hỏi:

1. Hệ thống hiện tại có những nguồn, action và bất biến nào?
2. Firebase được tổ chức theo môi trường, region và module ra sao?
3. Ai được đọc/ghi dữ liệu nào và qua kênh nào?
4. Dữ liệu được lưu theo document, ID, timestamp và index nào?
5. Frontend giao tiếp với GAS/Firebase qua contract nào?
6. Dữ liệu được snapshot, transform, import và đối soát thế nào?
7. Hệ thống được theo dõi, sao lưu và phục hồi thế nào?
8. Test, release, cutover và rollback phải qua những gate nào?

## 2. Bộ tài liệu chuẩn

| Thứ tự | Tài liệu | Nguồn quyết định chính |
|---:|---|---|
| 1 | `FIREBASE_SOURCE_BASELINE_SPEC.md` | Sheet, GAS action, frontend hook, invariant hiện tại |
| 2 | `FIREBASE_FOUNDATION_SPEC.md` | Project, region, module, environment, emulator, feature flag |
| 3 | `FIREBASE_IDENTITY_SECURITY_SPEC.md` | Google Auth, allowlist, Rules, App Check, PII, Parent Portal |
| 4 | `FIREBASE_DATA_MODEL_INDEX_SPEC.md` | Collection, document, ID, timestamp, relation, index |
| 5 | `FIREBASE_CONTRACT_REPOSITORY_SPEC.md` | Contract envelope, repository, adapter, cache, error code |
| 6 | `FIREBASE_MIGRATION_TOOLING_SPEC.md` | Snapshot, transform, dry-run, batch, import, reconciliation |
| 7 | `FIREBASE_OBSERVABILITY_RECOVERY_SPEC.md` | Log, metric, alert, backup, PITR, RPO/RTO, cost |
| 8 | `FIREBASE_TEST_RELEASE_SPEC.md` | Test pyramid, CI, deploy order, cutover, rollback |

Gate C sau Gate B gồm:

- `PARENT_PORTAL_FIREBASE_SPEC.md`
- `RENTAL_FIREBASE_PILOT_SPEC.md`

Chỉ mục và roadmap Gate C nằm tại:

- `FIREBASE_GATE_C_INDEX.md`
- `FIREBASE_FOUNDATION_IMPLEMENTATION_ROADMAP.md`

Hai tài liệu Gate C không được dùng để thay đổi các quyết định nền đã khóa tại Gate B. Nếu cần thay đổi, phải cập nhật spec nguồn và ghi decision record.

## 3. Thứ tự đọc và phụ thuộc

```text
Migration Spec V1
       |
       v
Source Baseline -----> Foundation
       |                  |
       v                  v
Data Model <-------- Identity/Security
       |                  |
       +-------> Contract/Repository
                          |
                          v
                 Migration Tooling
                          |
                          v
               Observability/Recovery
                          |
                          v
                    Test/Release
```

Không viết repository trước khi Data Model và Contract được duyệt. Không viết migration script trước khi Source Baseline, ID mapping và Reconciliation Gate được duyệt. Không deploy backend trước Rules tests và Emulator tests.

## 4. Quyết định đã khóa từ Gate A

- Một trung tâm, không thiết kế multi-tenant trong V1.
- Hai người dùng nội bộ bằng Google Sign-In.
- Tài khoản chính là `owner`; tài khoản còn lại là `admin`.
- Cả hai có đầy đủ quyền nghiệp vụ; chỉ owner quản trị allowlist/cấu hình.
- Vercel tiếp tục host admin app và Parent Portal.
- Firestore và Cloud Functions dùng `asia-southeast1` Singapore.
- Thuê phòng là pilot đầu tiên.
- Parent Portal chuyển cùng V1 và giữ tra cứu bằng mã học sinh + số điện thoại.
- Parent Portal không đọc Firestore trực tiếp.
- Giữ nguyên công thức nghiệp vụ production khi migration.
- Không browser dual-write.
- Tài chính chuyển cuối.
- Production dùng Blaze; bật daily backup và PITR từ pilot.
- RPO bằng 0 cho giao dịch đã xác nhận; RTO tối đa 2 giờ.
- Cutover mỗi miền có thể khóa ghi 15–30 phút.
- Sheets chuyển read-only sau 60 ngày và chỉ dùng xuất/đối soát.
- Thiết bị admin là thiết bị cá nhân, được dùng persistent cache có kiểm soát.

## 5. Nguyên tắc thay đổi spec

Mỗi quyết định có đúng một tài liệu nguồn:

- Quyền và PII: Identity/Security.
- Field và index: Data Model/Index.
- Request/response và error: Contract/Repository.
- Import/reconciliation: Migration Tooling.
- Backup/RTO/alert: Observability/Recovery.
- Test/deploy/cutover: Test/Release.

Khi một tài liệu phụ cần dùng lại quyết định, chỉ tham chiếu; không sao chép chi tiết rồi sửa riêng.

Mỗi thay đổi sau khi Gate B được duyệt phải ghi:

```text
Decision ID
Ngày
Lý do
Tài liệu bị ảnh hưởng
Migration impact
Security impact
Test impact
Người duyệt
```

## 6. Gate nghiệm thu tài liệu

Một spec chỉ đạt khi:

- Không còn thuật ngữ mơ hồ như “có thể”, “tùy”, “sau này xử lý” đối với luồng critical.
- Có phạm vi và non-goals.
- Có source of truth và owner của dữ liệu.
- Có failure modes và error code.
- Có tiêu chí test/acceptance đo được.
- Có tác động tới security, cost, migration và rollback.
- Không mâu thuẫn Gate A hoặc spec nguồn khác.
- Không chứa secret, token, email thật hoặc dữ liệu cá nhân production.

## 7. Gate cho phép code

Hoàn thành Gate B không tự động cho phép code. Chỉ bắt đầu Foundation implementation khi:

1. Tám tài liệu Gate B đã được review chéo.
2. Không còn quyết định critical ở trạng thái mở.
3. Người dùng duyệt Gate B.
4. Worktree sạch và branch đúng.
5. Có task triển khai riêng ghi rõ “cho phép code Foundation”.

Tạo Firebase cloud project, đăng nhập CLI, bật billing, import dữ liệu, deploy Functions/Rules hoặc thay đổi Vercel production đều cần quyền ở các bước riêng.
