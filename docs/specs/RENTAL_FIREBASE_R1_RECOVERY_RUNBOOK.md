# Runbook backup, restore và shadow compare Thuê phòng R1

**Phạm vi:** Firebase dev/staging và Firestore Emulator cô lập. Không dùng tool này để restore production.

## 1. Bất biến an toàn

- Backup/shadow chỉ chấp nhận `ltnk-dev-20260715` hoặc `ltnk-staging-20260715`.
- Backup chỉ chạy khi global write và Rental write đều khóa.
- Restore/verify/drill bắt buộc có `FIRESTORE_EMULATOR_HOST` và project `demo-*`.
- Restore từ chối target đã có document trùng; không overwrite âm thầm.
- Manifest backup có checksum, document count, project, database, routing state và migration batch.
- File backup chứa dữ liệu nghiệp vụ, được ghi mode hạn chế và phải nằm trong `output/` đã git-ignore.
- Shadow report không chứa nội dung document, phone hoặc private profile.

## 2. Tạo backup staging chỉ-đọc

```powershell
npm.cmd run rental:recovery -- --backup `
  --project ltnk-staging-20260715 `
  --output output/migration/rental/r1-staging-recovery-backup.json
```

Gate đạt khi log trả `writeLocked=true`, document count lớn hơn 0 và checksum có 64 ký tự hex.

## 3. Restore drill cô lập

Build Functions trước, sau đó chạy Firestore Emulator bằng project demo riêng:

```powershell
npm.cmd run functions:build
node node_modules/firebase-tools/lib/bin/firebase.js emulators:exec `
  --project demo-nk-restore `
  --only firestore `
  "node functions/lib/rental/recoveryCli.js --drill-emulator --project demo-nk-restore --snapshot output/migration/rental/r1-staging-recovery-backup.json --report output/migration/rental/r1-staging-restore-drill.report.json"
```

Gate đạt khi `verified=true`, `matched=checked`, mismatch `0`, `rpoDocuments=0` và RTO nhỏ hơn 2 giờ.

## 4. Shadow compare với đúng migration batch

Phải dùng snapshot có `snapshotId` trùng `settings/backendRouting.domains.rental.migrationBatchId`:

```powershell
npm.cmd run rental:recovery -- --shadow `
  --project ltnk-staging-20260715 `
  --snapshot output/migration/rental/r1-dev-source-refresh.json `
  --resolutions infra/firebase/rental-r1-dev-resolutions.json `
  --report output/migration/rental/r1-staging-shadow.report.json
```

Gate đạt khi `verified=true`, `matched=checked`, mismatch `0`, `criticalOrHigh=0` và `moneyDifference=0`.

Nếu snapshot ID sai, toàn bộ document có thể báo `CONTENT_MISMATCH` dù tổng tiền bằng 0. Không sửa Firebase; chọn đúng evidence batch rồi chạy lại.

## 5. Kết quả drill 16/07/2026

- Backup: 80 document; checksum `63be90c94ac8299fe43fd45a10d43e291684c26285ed2ad1d8e704f47027c931`.
- Restore Emulator: `80/80`, mismatch `0`, RPO document `0`, RTO `3.590 ms`.
- Shadow compare: `78/78`, mismatch `0`, chênh lệch `0đ`.
- Firebase staging giữ nguyên `FIREBASE_READ`; write vẫn khóa.

## 6. Khi drill lỗi

1. Giữ write lock; không mở write để thử.
2. Giữ nguyên backup, source snapshot và report lỗi.
3. Phân loại `MISSING`, `CONTENT_MISMATCH`, checksum lỗi hoặc sai migration batch.
4. Chỉ sửa tool/transformer trên local và chạy lại Emulator.
5. Không restore ngược vào staging/production bằng CLI này.
