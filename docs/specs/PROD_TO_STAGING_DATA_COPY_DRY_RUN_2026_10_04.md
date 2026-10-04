# Dry-run sao chép Firestore production → staging

Ngày 04/10/2026. Owner chỉ duyệt dry-run, chưa duyệt apply.

## Mục tiêu và giới hạn

Đưa staging về cùng dữ liệu nghiệp vụ tại một mốc production để so sánh UI/nghiệp vụ. Không đồng bộ liên tục, không ghi production, không sửa giao diện, không deploy và không lấy Sheets làm nguồn.

- Nguồn cố định: `ltnk-prod-20260728`.
- Đích cố định: `ltnk-staging-20260715`.
- Công cụ: `scripts/firebase-standalone/prod-staging-copy-dry-run.mjs`.
- Bằng chứng local, git-ignore: `output/audits/prod-staging-copy-2026-10-04/dry-run.json`.

Công cụ chỉ dùng API đọc. Duyệt root collections và subcollections, kể cả con của document cha không tồn tại. So sánh đường dẫn/hash nội dung, không xuất nội dung cá nhân vào báo cáo Git. Các trường timestamp/reference được chuẩn hóa để so sánh giữa project. Mỗi bản ghi giữ updateTime làm căn cứ kiểm tra thay đổi sau dry-run.

Follow-up owner yêu cầu field-level diff và backup: công cụ hiện lưu full normalized values vào `field-snapshot.private.json` trong output git-ignore, chứa PII và không phải snapshot apply/restore. `analyze-copy-preview.mjs` tạo diff/reconciliation riêng. [Kết quả và phương án xử lý](../audits/finance-2026-10-04/PROD_STAGING_FIELD_DIFF_AND_BACKUP_REPORT.md); backup staging đã xuất, chưa restore drill/apply.

## Cách đọc kết quả

- `create`: có ở production, chưa có ở staging.
- `different`: cùng đường dẫn nhưng khác nội dung; cần xem diff trước apply, không mặc định ghi đè.
- `same`: cùng nội dung.
- `stagingOnly`: chỉ có ở staging; không phải lệnh xóa. Phân biệt fixture, nghiệp vụ riêng và dữ liệu lịch sử trước khi quyết định.
- Root chưa được xác định thuộc nghiệp vụ bị loại mặc định. Danh sách candidate trong script chỉ là đề xuất, không là allowlist apply đã duyệt.

Đọc live tuần tự không tạo snapshot nguyên tử. Hash/path không phải backup có thể restore. Vì vậy dry-run hoàn tất không đồng nghĩa `applyReady=true`.

## Phạm vi đề xuất để xét apply

Học sinh/lớp/giáo viên; buổi học/chuyên cần; khảo sát/điểm và roster/enrollment liên quan; thỏa thuận học phí, tài khoản và tất cả kỳ/subcollections; phiếu thu/chi/điều chỉnh và revision liên quan; thuê phòng và các liên kết; snapshot báo cáo tương ứng.

Phải xác minh tên collections thực tế và dependencies trước khi chốt allowlist. Không chỉ sao chép top-level documents. Giữ nguyên ID, liên kết, version, snapshot mức cá nhân, kỳ lịch sử và chứng từ. Không tự đổi nháp thành đã thu; không repair số dư nguồn trong quá trình copy. Tồn tại dữ liệu nguồn được ghi riêng, không che để parity đạt.

Không sao chép Firebase Auth, quyền/admin users/claims, token, secrets, settings/routing/capabilities/environment, idempotency requests, audit vận hành và job/outbox thông báo từ production. Phân biệt revision nghiệp vụ của chứng từ với audit môi trường. Cấu hình nghiệp vụ cần thiết trong settings chỉ được chuyển từng field sau review, không ghi đè toàn document.

## Gate trước apply

1. Dry-run đủ cả hai project, không thiếu quyền/read error; chốt roots/dependencies và diff trường của các document khác nội dung.
2. Chốt chính sách dữ liệu cá nhân và tắt tác động bên ngoài ở staging, gồm jobs/triggers/notifications. Khóa UI không chặn Admin SDK hoặc triggers.
3. Backup staging có thể khôi phục, manifest/checksum và kiểm tra restore. Dùng runbook managed backup hiện có khi staging đã khóa ghi; dry-run này chưa tạo backup.
4. Tạo snapshot nguồn bất biến hoặc cơ chế đọc nhất quán đã xác minh. Nếu không giữ được mốc nguồn, dừng và làm mới dry-run; không tự khóa production.
5. Đối chiếu trước copy: số lượng, tổng thu/chi theo trạng thái/tháng tiền, số kỳ và dư nợ theo kỳ, liên kết thiếu, phiên bản, mức500k/600k. Ghi rõ lệch nguồn nếu có.
6. Owner duyệt manifest/diff cụ thể: create/update nào, cách giữ hoặc loại staging-only nào, masking và rollback. Chưa có approval thì không apply.
7. Apply riêng với project guard, checksum snapshot, version/updateTime guard ở đích, checkpoint/replay idempotent, backup và journal. Không merge trộn hai bộ dữ liệu rồi gọi là parity; không hard-delete hàng loạt.
8. Read-back toàn bộ scope, checksum/content parity theo chính sách masking, totals và liên kết; xác minh config/quyền staging không đổi, fixture riêng không lẫn nghiệp vụ.
9. Ghi nhãn mốc dữ liệu trong hồ sơ audit, kiểm tra browser cùng bộ lọc và giữ staging khóa khi chưa có pilot được duyệt.

## Kết luận nghiệm thu

Chỉ gọi COPY PASS khi dữ liệu read-back khớp snapshot đã duyệt và mọi loại trừ/chênh lệch được giải thích. COPY PASS không thay thế audit nghiệp vụ hoặc browser save/read-back. Bất kỳ gate thiếu bằng chứng phải báo BLOCKED/NOT_RUN; không suy ra từ tổng số document.
