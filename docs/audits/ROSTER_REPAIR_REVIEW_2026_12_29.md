# Duyệt đăng ký và điểm danh · 29/12/2026

Bản tổng hợp công khai. Danh sách chi tiết 17 hồ sơ và bằng chứng theo buổi chỉ lưu nội bộ. Xem [tổng hợp kiểm tra](PROD_HEALTH_TRIAGE_2026_12_29.md).

Có 52 lỗi CORE thuộc 15 học sinh. Đối chiếu ngày nghỉ và học lại, ngày chuyển lớp, các lượt ngoài đăng ký và lịch sử nhập. Xác nhận học bù theo sổ gốc, không tự kéo dài đăng ký. Hai hồ sơ còn lại cần kiểm tra cảnh báo nhập và trạng thái kỳ phí. Không suy ra nghĩa vụ tài chính từ điểm danh.

## Diễn tập kỹ thuật trên Firestore Emulator

[Script](../../scripts/firebase-ready/repair-roster-from-manifest.ts) cố định `demo-nk-local` và chỉ nhận máy cục bộ. Không có chế độ ghi Production. Mỗi manifest chứa quyết định của **một** học sinh. Dùng dữ liệu giả, lưu tệp trong `output/`. Ví dụ dưới đây dùng mã giả của bài kiểm thử, cần có dữ liệu tương ứng trên Emulator.

```json
{
  "studentId": "DEMO901",
  "classId": "B",
  "action": "transfer",
  "enrollmentId": "new901",
  "startDate": "2020-09-24",
  "reason": "Diễn tập chuyển lớp theo sổ giả lập"
}
```

| Thao tác | Ngoài `studentId`, `classId`, `action`, `reason` | Giới hạn |
|---|---|---|
| `transfer` | `enrollmentId` của lớp mới, `startDate` | Dời hai đầu mút theo liên kết cũ. Ngày cuối lớp trước bằng ngày chuyển trừ một. |
| `extend` | `enrollmentId`, `endDate` | Chỉ kéo dài đợt đóng, không vượt ngày nghỉ, không chồng lấn. |
| `insert` | `startDate`, `endDate` | Chỉ tạo đợt đã đóng trong khoảng nghỉ cùng lớp, mã xác định theo học sinh, lớp và ngày đầu. Không sao chép mức phí hoặc viết lại liên kết cũ. |

Chạy kiểm thử trên Emulator trống, dùng dữ liệu giả tự tạo trong [bộ kiểm thử](../../tests/firebase/repair-roster.test.ts).

```powershell
node node_modules/firebase-tools/lib/bin/firebase.js emulators:exec --only firestore --project demo-nk-local "node --import tsx --test tests/firebase/repair-roster.test.ts"
```

Khi diễn tập thủ công trên Emulator đã có dữ liệu, xem `changes`, `fixed` và `remaining` trước. Nếu chấp nhận, truyền chính xác `hash` của bản xem trước ở lệnh thứ hai.

```powershell
node --import tsx scripts/firebase-ready/repair-roster-from-manifest.ts --emulator --manifest output/roster-demo.json --dry-run
node --import tsx scripts/firebase-ready/repair-roster-from-manifest.ts --emulator --manifest output/roster-demo.json --apply --confirm "THAY_BANG_HASH_DA_DUYET"
```

Mặc định chỉ xem trước. SHA-256 gắn với manifest, kết quả và `updateTime` chính xác của hồ sơ, đăng ký, điểm danh, buổi và sự kiện lịch sử trên Emulator. Script dừng nếu có thay đổi sau duyệt, phát sinh lệch mới hoặc không khớp thêm dòng điểm danh nào. Ghi đăng ký và `auditLogs/roster-<hash>` trong cùng giao dịch, tăng phiên bản, lưu trước/sau và đọc lại. Lặp cùng mã xác nhận không ghi lần hai.

**Kết quả kiểm thử.** Emulator 10/10, kiểm thử sức khỏe 20/20, offline 30/30 cùng kiểm thử đọc Firebase và Functions 21/21. Lint và build đạt. Đây là kết quả kiểm thử công cụ. Để cân nhắc sửa thật cần quyết định riêng của chủ lớp, khóa ghi, bản sao lưu mới đã xác minh và quy trình đối soát sau sửa. Chưa thực hiện các bước đó.
