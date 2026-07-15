# Firebase Gate C — Pilot Design Index

**Sản phẩm:** Lớp Toán NK

**Branch:** `codex/firebase-foundation`

**Baseline:** `pre-firebase-2026-07-15` / `e18c5da`

**Gate B:** Được người dùng duyệt ngày 15/07/2026

**Trạng thái:** Thiết kế pilot; chưa cho phép code Firebase hoặc tạo cloud project

## 1. Mục tiêu Gate C

Gate C khóa thiết kế chi tiết cho hai bề mặt Firebase V1:

1. Parent Portal public chuyển khỏi việc gọi GAS trực tiếp.
2. Thuê phòng trở thành miền ghi Firebase production đầu tiên.

Gate C không lặp lại Foundation, Security, Data Model, Contract, Migration, Recovery và Release của Gate B. Tài liệu Gate C chỉ cụ thể hóa query, command, mapping, công thức, cutover và rollback cho hai phạm vi pilot.

## 2. Bộ tài liệu

| Thứ tự | Tài liệu | Nội dung |
|---:|---|---|
| 1 | `PARENT_PORTAL_FIREBASE_SPEC.md` | Read model, lookup Function, App Check, rate limit, legacy mirror, contract và cutover portal |
| 2 | `RENTAL_FIREBASE_PILOT_SPEC.md` | 4 suất thuê, kỳ tháng, bảng giá, thu đủ, mapping, đối soát và cutover miền rental |
| 3 | `FIREBASE_FOUNDATION_IMPLEMENTATION_ROADMAP.md` | Thứ tự triển khai sau khi Gate C được duyệt; không phải lệnh cho phép code |

## 3. Decision records

### C-001 — Read model riêng cho Parent Portal

- **Ngày:** 15/07/2026
- **Lý do:** Portal phải chuyển sang Firebase V1 trong khi Vận hành và Tài chính vẫn còn nguồn ghi legacy.
- **Quyết định:** Thêm `portalSnapshots/{studentId}` là read model server-only, dẫn xuất từ nguồn canonical. `portalLookups` chỉ xác thực mã học sinh + phone HMAC. Portal Function ghép hai document này và không đọc Firestore từ browser.
- **Tài liệu ảnh hưởng:** Data Model/Index, Identity/Security, Parent Portal Firebase Spec.
- **Migration impact:** Tạo snapshot/mirror có fingerprint; không chuyển source of truth của operations/finance.
- **Security impact:** Không lưu phone trong snapshot; direct client read/write đều deny.
- **Test impact:** Kiểm tra stale snapshot, generic failure, HMAC, rate limit và no-store.
- **Người duyệt:** Chờ duyệt Gate C.

### C-002 — Thuê phòng dùng V5 calendar-month, không dùng ca thuê

- **Ngày:** 15/07/2026
- **Lý do:** Production đã tối ưu để chỉ tải 4 suất và tính số buổi trực tiếp từ lịch cố định; 40 ca cũ gây nặng và không còn là nghiệp vụ chính.
- **Quyết định:** Firestore không sinh/tải session rental. Một kỳ là `slot + calendar month`; số buổi là số lần lịch cố định rơi trong phần giao giữa tháng và thời hạn thuê.
- **Tài liệu ảnh hưởng:** Rental Pilot Spec; làm rõ Data Model `rentalPeriods.billableSessions` là `plannedSessions` trong V1.
- **Migration impact:** `LichThuePhong`/40 ca chỉ là bằng chứng legacy, không import thành documents vận hành.
- **Security impact:** Giảm bề mặt dữ liệu và query.
- **Test impact:** Đối soát các tháng biên và đúng 4 suất.
- **Người duyệt:** Chờ duyệt Gate C.

### C-003 — Không nghỉ/bù trong Rental V1

- **Ngày:** 15/07/2026
- **Lý do:** Người dùng đã chốt tiền thuê tính theo đủ các buổi lịch cố định; buổi nghỉ tự sắp xếp ngoài hệ thống và không làm thay đổi tiền.
- **Quyết định:** Không có command/session/adjustment nghỉ, bù hoặc hoàn thành ca trong pilot. Số tiền không phụ thuộc điểm danh phòng.
- **Tài liệu ảnh hưởng:** Rental Pilot Spec; các spec V3 cũ không còn là nguồn nghiệp vụ hiện hành.
- **Migration impact:** `TP_DieuChinh`, `DieuChinhThue`, `SoBuoiNghi`, `SoBuoiBu` không nhập vào ledger V1.
- **Security impact:** Không có mutation exception tương ứng.
- **Test impact:** Xác minh không có code path làm giảm/tăng tiền theo nghỉ/bù.
- **Người duyệt:** Chờ duyệt Gate C.

### C-004 — Thu trước nhưng chỉ thu đủ

- **Ngày:** 15/07/2026
- **Lý do:** Người dùng cần thu trước; số suất ít và không cần thu thiếu.
- **Quyết định:** Cho phép thu toàn bộ balance ngay khi kỳ tháng tồn tại, kể cả trước ngày đến hạn. Không nhập số tiền tùy ý. Một period chỉ có tối đa một payment `confirmed`; correction dùng void có lý do, không xóa.
- **Tài liệu ảnh hưởng:** Rental Pilot Spec, Contract/Repository, Test/Release.
- **Migration impact:** Phiếu nguồn phải map đúng period; trùng/partial đưa vào review, không tự cộng.
- **Security impact:** Command transaction + idempotency + audit bắt buộc.
- **Test impact:** Timeout/retry/concurrent collection và exact-balance tests.
- **Người duyệt:** Chờ duyệt Gate C.

## 4. Nguồn ưu tiên khi tài liệu cũ khác nhau

Thứ tự nguồn cho hai phạm vi pilot:

```text
Gate B approved specs
  -> Gate C approved specs
  -> production contract hiện hành
  -> spec nghiệp vụ cũ chỉ để truy vết lịch sử
```

Đối với Thuê phòng, `ROOM_RENTAL_V3_MONTHLY_SLOT_SPEC.md` và các spec chu kỳ 8/12 buổi là lịch sử thiết kế. Công thức nguồn của pilot là GAS V5 `5.0-calendar-month` cùng các quyết định C-002 đến C-004.

## 5. Phụ thuộc triển khai

```text
Gate B approved
      |
      v
Gate C specs approved
      |
      v
Foundation local implementation
      |
      v
Dev/Staging cloud bootstrap
      |
      +------> Parent Portal staging -> production
      |
      +------> Rental staging rehearsal -> production pilot
```

Không dùng thành công của Parent Portal để bỏ qua rental write gate. Portal chỉ đọc read model; Thuê phòng là giao dịch ghi production.

## 6. Gate nghiệm thu Gate C

- Công thức rental V5 được mô tả bằng input/output có thể test.
- Mapping 4 suất và fixtures tháng biên rõ, không chứa PII.
- Không còn nghiệp vụ 40 ca/nghỉ/bù trong pilot.
- Thu trước/thu đủ/idempotency/void được khóa.
- Portal có read model, freshness, HMAC, rate limit và generic error.
- Portal không cần chuyển source of truth của Finance/Operations trước thời điểm đã định.
- Có migration, shadow, cutover, rollback và reconciliation riêng cho portal/rental.
- Có roadmap triển khai và các quyền người dùng phải cấp ở từng bước.
- Không có Firebase code, dependency, credential, project hoặc deployment trong commit Gate C.

## 7. Quyền bắt đầu code

Gate C được duyệt vẫn không tự động cho phép tạo cloud project hoặc deploy production. Công việc tiếp theo phải là task riêng, một trong hai dạng:

1. `Cho phép code Firebase Foundation local, chưa tạo cloud project`; hoặc
2. `Cho phép bootstrap Firebase dev/staging theo roadmap` sau khi Foundation local đạt.

Production cần quyền riêng sau staging rehearsal.
