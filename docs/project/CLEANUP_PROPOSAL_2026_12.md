# Đề xuất dọn ổ đĩa và mã cũ · 29/12/2026

**Chờ chủ dự án duyệt.** Kiểm kê tại `release/student-360-v1-2`, mốc ứng dụng `f6c504d`. Chưa xóa, di chuyển hay lưu trữ file, chưa gỡ hoặc prune worktree. Các lệnh thay đổi bên dưới chỉ dành cho chủ dự án sau khi duyệt riêng từng việc.

## Đề nghị duyệt

- [ ] **A.** Dọn hai tham chiếu Git đã mất thư mục. Hầu như không thu hồi dung lượng vì chỉ còn metadata.
- [ ] **B.** Xét riêng `exam-staging-deploy` sau khi kiểm tra cả file bị bỏ qua. Giữ các worktree còn lại. Ưu tiên bảo toàn hai commit ở `phase3-p1-release` trước khi bàn chuyện dọn khoảng 589,5 MiB.
- [ ] **C.** Rà bốn file không thấy import và các công cụ xử lý sự cố cũ. Nếu duyệt, tách đợt lưu trữ khỏi phát hành Production để có thể hoàn tác riêng.

## Worktree đã kiểm kê

Nguồn là `git worktree list --porcelain`, `git worktree prune --dry-run --verbose`, `git --no-optional-locks -C <đường-dẫn> status --porcelain --untracked-files=normal` và `git rev-list --count HEAD..<tip>`. “Riêng” đếm commit chưa có trong lịch sử release, không kết luận nội dung chưa được cherry-pick. “Sạch” chưa tính file ignored. MiB tính theo kích thước file, bỏ qua junction và `.git`, không bảo đảm dung lượng thực thu hồi.

Đường dẫn dưới đây tính từ `C:\Users\Admin\`. Nhóm **Codex** có dạng `.codex\worktrees\<tên>\QUAN_LY_TOAN_NK_FIREBASE`. Nhóm **Temp** nằm dưới `AppData\Local\Temp\`.

| Thư mục | HEAD và nhánh | Kết quả và khuyến nghị |
|---|---|---|
| Temp · `codex-finance-receipt-edit-20261009` | `00f2f9d` · `codex/app-save-safety-20261009` | Prunable. Thư mục mất, commit nằm trong release. Chỉ dọn metadata. |
| Temp · `codex-finance-void-summary-20261009` | `39b9dd1` · `codex/finance-void-summary-20261009` | Prunable. Nhánh riêng còn giữ commit ngoài release. Giữ nguyên nhánh. |
| Codex · `exam-staging-deploy` | `3daeefd` · detached | Sạch, 0 riêng, 4,1 MiB. Ứng viên gỡ nếu chủ dự án xác nhận hết dùng. |
| Codex · `phase3-p1-release` | `00a0737` · detached | Sạch, **2 riêng**, 589,5 MiB. Chưa có nhánh local chứa HEAD. Giữ cả `dba7a1b` và `00a0737`. |
| Codex · `phase3-finance-only` | `980ca92` · `codex/student-tuition-modal-layout-20261026` | Sạch, 3 riêng, 10,3 MiB. Giữ để so nội dung và kiểm tra junction. |
| Codex · `reads-6b-20261214` | `cf2fce4` · `codex/reads-6c-20261214` | Sạch, 0 riêng, 12,1 MiB. Hoãn vì có junction dùng chung và có thể còn bằng chứng đo. |
| Codex · `release-ui-acceptance-20261211` | `4b56708` · `codex/release-candidate-20261211` | Sạch, 11 riêng, 152,7 MiB. Giữ để đối chiếu và bảo toàn bằng chứng QA. |
| `QUAN_LY_TOAN_NK` | `e18c5da` · `main` | Worktree chính, 54 dòng trạng thái. Ngoài phạm vi. |
| `QUAN_LY_TOAN_NK\_firebase_gates` | `b027738` · `codex/data-integrity-gates` | 39 dòng trạng thái. Giữ. |
| `QUAN_LY_TOAN_NK_FIREBASE` | `43fe78c` · `codex/firebase-foundation` | 297 dòng trạng thái, chứa dependencies dùng chung. Giữ. |
| `QUAN_LY_TOAN_NK_FIREBASE\output\reads6d` | `d260362` · `codex/manager-6g` | 7 dòng trạng thái. **Là worktree nằm trong output**, không dọn cả cây thư mục. |
| `QUAN_LY_TOAN_NK_FIREBASE_360` | `f6c504d` · `release/student-360-v1-2` | Worktree đang bàn giao. Giữ. |

Hai junction `node_modules` và `functions/node_modules` của release trỏ đến các thư mục tương ứng trong `QUAN_LY_TOAN_NK_FIREBASE`. Nhiều worktree khác dùng cùng đích. Không xóa đích, không chạy lệnh dọn đệ quy qua link. Giữ `.env*`, bản sao lưu, manifest, bằng chứng QA và báo cáo riêng tư ngoài Git. Nếu cần thu hồi thêm dung lượng, đo riêng từng thư mục build có thể tạo lại sau khi kết thúc kiểm chứng phát hành.

### PowerShell cho chủ dự án

Chạy ở gốc `QUAN_LY_TOAN_NK_FIREBASE_360`. Trước mỗi thao tác, đóng tiến trình đang dùng worktree và đọc lại trạng thái. Nếu thư mục chỉ tạm mất kết nối hoặc đã di chuyển, dừng để khôi phục đường dẫn hoặc dùng `git worktree repair` với đường dẫn đúng.

**A. Kiểm tra trước.** Hai mã nhánh phải còn đúng, cả hai đường dẫn phải vắng, và dry-run chỉ được liệt kê `codex-finance-receipt-edit-20261009` cùng `finance-void-summary` (tên metadata của mục thứ hai).

```powershell
git worktree list --porcelain
git rev-parse --short refs/heads/codex/app-save-safety-20261009
git rev-parse --short refs/heads/codex/finance-void-summary-20261009
Test-Path -LiteralPath 'C:\Users\Admin\AppData\Local\Temp\codex-finance-receipt-edit-20261009'
Test-Path -LiteralPath 'C:\Users\Admin\AppData\Local\Temp\codex-finance-void-summary-20261009'
git worktree prune --dry-run --verbose
```

**Chỉ sau khi duyệt A** và xác nhận lại kết quả ngay trước khi chạy. Prune áp dụng toàn repo, dừng nếu có thêm ứng viên. Không xóa nhánh.

```powershell
git worktree prune --verbose
git worktree list
```

**B. Giữ mốc detached có commit riêng.** Nếu chủ dự án đồng ý tạo nhánh bảo toàn, kiểm tra HEAD vẫn là `00a0737` rồi chạy riêng khối sau. Không gỡ worktree này.

```powershell
git branch archive/phase3-p1-release-20261229 00a0737
git log -2 --oneline archive/phase3-p1-release-20261229
```

**B. Chỉ xét gỡ bản exam.** Đoạn kiểm tra sau dừng nếu HEAD đổi, có nhánh mới gắn vào, có thay đổi, file ignored hoặc commit chưa nằm trong release. Nếu có file ignored, xem và sao lưu riêng sau khi xác định chủ sở hữu. Không ép gỡ.

```powershell
& {
  $exam = 'C:\Users\Admin\.codex\worktrees\exam-staging-deploy\QUAN_LY_TOAN_NK_FIREBASE'
  if (!(Test-Path -LiteralPath $exam -PathType Container)) { throw 'Không thấy thư mục' }
  $tip = git -C $exam rev-parse HEAD
  if ($LASTEXITCODE -ne 0 -or $tip -notlike '3daeefd*') { throw 'HEAD đã thay đổi' }
  git -C $exam symbolic-ref -q HEAD
  if ($LASTEXITCODE -ne 1) { throw 'Cần kiểm tra lại trạng thái detached' }
  git merge-base --is-ancestor $tip refs/heads/release/student-360-v1-2
  if ($LASTEXITCODE -ne 0) { throw 'Chưa xác nhận commit thuộc release' }
  $state = git --no-optional-locks -C $exam status --porcelain --ignored --untracked-files=all
  if ($LASTEXITCODE -ne 0 -or $state) { $state; throw 'Dừng để kiểm tra file cục bộ' }
  git worktree list --porcelain
  if ((Read-Host 'Sau khi duyệt B và đối chiếu đường dẫn, nhập GO-EXAM để gỡ') -ceq 'GO-EXAM') {
    git worktree remove -- $exam
    if ($LASTEXITCODE -ne 0) { throw 'Dừng, không dùng --force' }
    git worktree list
  }
}
```

## C. Mã nguồn và công cụ cũ

Đã lần theo import, export và import động chuỗi cố định bằng TypeScript từ sáu HTML ở gốc, đối chiếu `git grep` trong mã, test và script. Trong 100 file TS/TSX ở `src/`, có 7 file ngoài đồ thị đó. Bốn file đầu dưới đây chưa thấy nơi import. Ba file còn lại là hai adapter Thuê phòng và `vite-env.d.ts`. Cần kiểm tra cả công cụ ngoài repo và đường dẫn tạo lúc chạy trước khi quyết định.

| File dưới `src/` | Đề xuất |
|---|---|
| `FilterMenu.tsx` | Chưa thấy nơi dùng. Rà bộ lọc hiện hành và tài liệu UI trước khi lưu trữ. |
| `MonthlyFinanceTab.tsx` | Màn hiện hành dùng `FinanceTab.tsx`. Giữ để đối chiếu cơ chế chuyển kỳ đến khi chủ lớp duyệt lưu trữ. |
| `OnlineExamTeacherApp.tsx` | Chưa thấy entry HTML. Xác nhận với bên phụ trách thi staging trước khi lưu trữ UI. Không kéo theo `functions/src/onlineExam/`. |
| `aggregations.ts` | `App.tsx` chỉ nhắc trong chú thích. Đối chiếu hàm còn cần với `measures.ts` và test SSOT. |
| `data/adapters/gas/systemRepository.ts`, `data/shadow/adminShadow.ts` | **Giữ.** `repositoryFactory.ts` dùng GAS khi profile là legacy. `useAppData.ts` gọi `compareAdminSnapshots` khi hybrid. Chỉ xét sau quyết định ngừng hai profile. |
| `data/adapters/firebase/rentalRepository.ts`, `rentalUiMapper.ts` cùng thư mục | **Giữ.** `legacy/room-rental/rentalStagingBridge.ts` import cả hai. `rentalStagingEntry.tsx` đã nằm ở legacy. Test `rentalSlotActions.test.ts` đọc bridge và `rentalParity.test.ts` dùng mapper. |
| `vite-env.d.ts` | Giữ khai báo kiểu toàn cục, không cần import. |

### Script ứng viên lưu trữ sau khi đóng hồ sơ

Không chạy script sửa dữ liệu để xác định có còn dùng hay không. Duyệt theo vụ việc, kiểm tra tài liệu, npm scripts, CI và runbook khôi phục.

| Nhóm dưới `scripts/` | File và hướng xử lý |
|---|---|
| Phiếu HS041 | Xét lưu trữ `firebase-ready/repair-production-hs041-receipt.mjs`, `firebase-ready/repair-staging-hs041-receipt.mjs`, `firebase-standalone/investigate-hs041-july.mjs` và `firebase-standalone/investigate-staging-hs041-finance.mjs` cùng tham chiếu hồ sơ sau khi xác nhận đóng vụ việc. |
| Chất lượng dữ liệu cũ | Xét `firebase-ready/repair-production-confirmed-data-quality.mjs`, `repair-staging-data-quality.mjs`, `repair-staging-assessment-titles.mjs` và `repair-rental-period-status.mjs` trong cùng thư mục. Giữ nếu còn runbook dựa vào chúng. |
| Chuyển đổi một lần | Rà `tuitionLegacyCycleArchiveProduction.cjs`, `tuitionPeriodMonthMigrationProduction.cjs` và `firebase-ready/migrate-schedule-occurrences.mjs` sau khi xác nhận không còn cần đối soát hoặc phục hồi. |
| Công cụ còn cần | Giữ `firebase-ready/repair-roster-from-manifest.ts` cho diễn tập 17 hồ sơ, `repair-report-snapshot.mjs` vì có npm script, `rebuild-production-monthly-summary.mjs` và `rebuild-staging-monthly-summary.mjs` để khôi phục tổng tháng. Giữ `tuitionPersonalRateCorrectionProduction.cjs` vì `tuition:migration:personal-rate` còn gọi. |

Nếu duyệt C, lập commit riêng cho từng nhóm. Có thể lưu dưới `legacy/` kèm README ghi mốc Git và cách phục hồi. Kiểm tra lại import tương đối, đường dẫn trong tài liệu và script npm. Không đưa JSON hay thông tin xác thực vào kho lưu trữ. Chạy lại lint, build Admin/Portal/Functions, offline, health test và E2E. Nếu có hồi quy, hoàn tác đúng commit lưu trữ.
