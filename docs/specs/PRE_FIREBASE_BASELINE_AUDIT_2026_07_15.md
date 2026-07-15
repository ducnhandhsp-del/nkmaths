# Pre-Firebase Baseline Audit — 15/07/2026

## 1. Mục đích

Đóng băng một baseline có thể truy vết trước khi tách worktree và bắt đầu thiết kế/triển khai Firebase. Checkpoint này ghi nhận trạng thái ứng dụng React/Vercel, GAS/Sheets, Parent Portal và các contract nghiệp vụ đang vận hành.

Checkpoint không tạo Firebase project, không thay đổi dữ liệu Sheets production và không deploy phiên bản mới.

## 2. Git baseline

- Repository: `C:\Users\Admin\QUAN_LY_TOAN_NK`
- Branch: `main`
- Parent trước checkpoint: `796751c` (`feat: align room rental with app ui`)
- Remote baseline trước checkpoint: `origin/main` tại `796751c`
- Tag dự kiến: `pre-firebase-2026-07-15`
- Commit dự kiến: `chore: checkpoint stable app before firebase migration`

Trước checkpoint có:

- 27 file tracked đã thay đổi.
- 7 tài liệu spec chưa được Git theo dõi.
- Khoảng 5.710 dòng thêm và 682 dòng xóa trong các file tracked.

## 3. Phạm vi thay đổi được đóng băng

### Backend GAS

- Bảo vệ action quản trị bằng admin token.
- Smoke test production gửi token và kiểm tra ba contract đọc.
- Bổ sung integrity guards cho buổi trùng, enrollment chồng lấn và enrollment mở của học sinh đã nghỉ.
- Scores contract `scores-v2`, roster snapshot và version conflict.
- Room Rental contract `5.0-calendar-month` theo suất/kỳ tháng, không trả danh sách ca đã sinh.
- Kiểm tra syntax và action mapping trong GAS bundle.

### Frontend

- UI Điểm số và Thuê phòng đã đồng nhất với app.
- Scores cache/contract gate và khóa ghi khi backend không đạt version.
- Room Rental tải theo tháng, hiển thị bốn suất và thu đủ theo kỳ.
- Tối ưu filter, modal, mobile navigation và một số màn vận hành/báo cáo.
- Các integrity fixes liên quan học sinh, chuyển lớp và lịch sử enrollment.

### Tài liệu

- Core integrity repair.
- Room Rental V3/monthly/simple operations/pricing/cycle migration.
- Scores safety and UX.
- Firebase Migration Spec V1.

## 4. Kết quả kiểm thử local

| Kiểm tra | Kết quả |
|---|---|
| `npm.cmd run lint` | Pass — TypeScript `tsc --noEmit` |
| `npm.cmd run test:domain` | Pass — `domain rules ok` |
| `npm.cmd run gas:check` | Pass — GAS syntax, manifest, mappings và credential hints |
| `npm.cmd run build:admin` | Pass — 1.709 modules |
| `npm.cmd run build:portal` | Pass — 1.678 modules |
| `git diff --check` | Pass; chỉ có cảnh báo LF/CRLF của Windows |

Kích thước build tại thời điểm audit:

- Admin JS: `683.99 kB`, gzip `192.51 kB`.
- Parent Portal JS: `224.72 kB`, gzip `70.62 kB`.
- Admin còn cảnh báo chunk lớn hơn 500 kB; đây là rủi ro hiệu năng đã biết, không phải lỗi release.

## 5. Production smoke test

### Vercel

- `https://nkmaths.vercel.app`: HTTP `200`.

### GAS main contract

- Kết quả: pass.
- Thời gian quan sát: `10.646 ms`.
- Học sinh: `84`.
- Lớp: `10`.
- Phiếu thu: `36`.
- Phiếu chi: `3`.
- Buổi học/nhật ký: `89`.
- Giáo viên: `2`.

### Scores

- Kết quả: pass.
- Contract: `scores-v2`.
- Thời gian quan sát: `2.928 ms`.
- Bài kiểm tra: `1`.
- Kết quả điểm hiện có: `0`.
- Mỗi bài có roster và version hợp lệ.

### Room Rental

- Kết quả: pass.
- Contract: `5.0-calendar-month`.
- Tháng kiểm tra: `2026-07`.
- Thời gian request quan sát: `6.647 ms`.
- Thời gian backend báo cáo: `1.552 ms`.
- Suất thuê: `4`.
- Kỳ tháng: `4`.
- Phiếu thu: `3`.
- Bảng giá: `60.000đ` và `70.000đ`.
- Session rows được lưu/trả về: `0`.

### Core integrity production

```text
duplicateLessonGroups   = 0
overlappingEnrollments  = 0
inactiveOpenEnrollments = 0
```

## 6. Contract và bundle audit

- `apps-script/Code.gs` và `docs/gas/LOP_TOAN_NK_GAS_2026_2027_FULL.gs` cùng nội dung nghiệp vụ.
- Bản `apps-script/Code.gs` chỉ thêm hai dòng header cảnh báo đây là generated bundle.
- Frontend Scores và Rental khớp contract production hiện tại.
- Smoke test chỉ gọi action đọc: `getData`, `getScores`, `getRoomRental`; không ghi Sheets.
- CI smoke test đã nhận `GAS_ADMIN_TOKEN_PROD` qua GitHub secret, không commit giá trị thật.

## 7. Credential và dữ liệu nhạy cảm

- Không phát hiện Firebase key, private key, service-account JSON, refresh token hoặc client secret trong phạm vi checkpoint.
- `.env.local`, `.vercel`, `.clasp.json`, client secret và service-account files bị loại khỏi Git.
- `.env.example` chỉ chứa placeholder.
- Admin token dùng chung hiện tại vẫn là một rủi ro legacy đã biết; Firebase Migration V1 sẽ thay bằng Google Auth + allowlist, không đổi token trong checkpoint này để tránh làm lệch production.

## 8. Tồn đọng đã biết

### Mức trung bình

- Admin bundle lớn hơn 500 kB. Firebase SDK phải lazy-load theo miền để không làm tăng initial bundle không kiểm soát.
- `getData` production mất khoảng 10 giây trong lần smoke quan sát. Đây là một động lực chính của migration theo query phạm vi.

### Mức thấp/dormant

- `useDomains.ts` còn handler `saveMaterial`, `updateMaterial`, `deleteMaterial`, nhưng GAS hiện không expose các action này.
- Các handler đã tồn tại từ baseline trước; Học liệu không còn trong navigation/phạm vi app quản lý nên không chặn checkpoint.
- Không mở rộng GAS cho Học liệu trong migration Firebase nếu chưa có quyết định sản phẩm mới.

### Vận hành

- Working copy trên Windows phát cảnh báo chuyển LF sang CRLF khi Git chạm file. `git diff --check` không phát hiện whitespace error.
- Parent Portal hiện tra cứu công khai bằng mã học sinh và số điện thoại qua GAS; Firebase V1 phải chuyển sang Cloud Function có App Check/rate limit và không đọc Firestore trực tiếp.

## 9. Điều kiện sử dụng checkpoint

Checkpoint là điểm xuất phát cho worktree `codex/firebase-foundation` khi:

- Commit và tag được tạo thành công.
- Working tree sau commit sạch.
- Tag trỏ đúng commit checkpoint.
- Không có cloud project hoặc deployment mới phát sinh trong quy trình này.

Mọi thay đổi Firebase sau checkpoint phải diễn ra trong worktree/branch riêng và giữ feature flag production ở `LEGACY_ONLY` cho đến khi qua đúng gate.
