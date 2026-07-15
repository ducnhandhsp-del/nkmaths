# Rental Firebase Pilot Spec

**Gate:** C — First production write pilot

**Contract nguồn:** `5.0-calendar-month`

**Mục tiêu:** Chuyển Thuê phòng sang Firestore/Functions làm nguồn ghi duy nhất mà giữ nguyên công thức, UI gọn và dữ liệu đã thu.

## 1. Phạm vi

### 1.1. Có trong pilot

- 4 suất thuê cố định hiện có.
- Lịch 2 hoặc 3 buổi/tuần theo từng suất.
- Chọn tháng; backend tính số buổi trong tháng.
- Hai bảng giá 60.000đ và 70.000đ/buổi.
- Thêm/sửa/kết thúc suất và kiểm tra trùng phòng.
- Kỳ tháng dẫn xuất từ suất + lịch.
- KPI tháng: tổng buổi, phải thu, đã thu, còn thu.
- Thu trước được, nhưng chỉ thu đủ balance.
- Trạng thái `Chưa thu`, `Đã thu`, `Quá hạn`.
- Phiếu thu append-only, void có lý do; không hard delete.
- Chi tiết liên hệ/private profile qua Function có quyền.
- Cache-first admin và realtime/targeted refresh có kiểm soát.

### 1.2. Không có trong pilot

- Sinh hoặc tải danh sách ca thuê theo từng ngày.
- Điểm danh phòng, hoàn thành ca, nghỉ, bù, đổi ca.
- Chu kỳ 8/12 buổi.
- Thu thiếu/trả góp.
- Cộng doanh thu Thuê phòng vào Học phí/Tài chính/Báo cáo chung.
- Nhiều phòng hoặc multi-center.
- Khách thuê tự đăng nhập.
- Xóa giao dịch đã xác nhận.

## 2. Nguồn nghiệp vụ ưu tiên

Spec này thay thế cho pilot các nội dung mâu thuẫn trong:

- `ROOM_RENTAL_CYCLE_BILLING_MIGRATION_SPEC.md`;
- `ROOM_RENTAL_V3_MONTHLY_SLOT_SPEC.md`;
- `ROOM_RENTAL_SIMPLE_OPERATIONS_SPEC.md` liên quan 3 sub-tab/ca thuê;
- logic nghỉ/bù/ca hoàn thành cũ.

Giữ lại các quyết định còn phù hợp:

- Thuê phòng độc lập tài chính trung tâm.
- Một bảng chính gọn theo suất.
- Kỳ tính theo tháng được chọn.
- Bảng giá backend-authoritative.
- Kỳ đã thu không đổi ngầm.

## 3. Bất biến

1. V1 có đúng một trung tâm và một phòng logic `Phòng học`.
2. Một suất active có đúng 2 hoặc 3 schedule rules active trong mỗi đoạn hiệu lực.
3. Một rule có weekday, giờ bắt đầu/kết thúc và khoảng hiệu lực.
4. Số buổi kỳ = số ngày khớp một rule trong phần giao của tháng với thời hạn suất/rule.
5. Không có session document; một occurrence chỉ là kết quả tính toán tạm khi audit/detail cần.
6. `amountDue = plannedSessions × unitPrice` bằng integer VND.
7. Nghỉ/bù ngoài hệ thống không thay đổi planned sessions hoặc amountDue.
8. Cho thu trước ngay khi period hợp lệ tồn tại.
9. UI không cho nhập số tiền; command thu đúng balance tại transaction time.
10. Một period có tối đa một payment `confirmed` trong pilot.
11. Period đã có payment confirmed đóng băng count, unit price và amount due.
12. Payment confirmed không sửa/xóa; correction là void có reason và audit.
13. Mọi command có requestId, expectedVersion, transaction, audit và idempotency.
14. Thuê phòng không đi vào ledger học phí/thu chi hoặc báo cáo doanh thu chung.

## 4. Dữ liệu production mục tiêu

### 4.1. Bốn suất logic

| Suất | Bắt đầu | Kết thúc mặc định | Lịch cố định |
|---|---|---|---|
| Văn 6 | 23/06/2026 | 31/05/2027 | Thứ 3 09:15–10:45; Thứ 7 09:15–10:45 |
| Văn 10 | 06/07/2026 | 31/05/2027 | Thứ 2 13:30–15:00; Thứ 7 15:30–17:00 |
| Văn 9 | 07/07/2026 | 31/05/2027 | Thứ 3 07:30–09:00; Thứ 4 13:30–15:00; Thứ 5 07:30–09:00 |
| Hóa 12 | 04/07/2026 | 31/05/2027 | Thứ 3 19:30–21:00; Thứ 5 19:30–21:00; Thứ 7 13:45–15:15 |

Tên/phone/CCCD thật không ghi trong Git. Migration đọc trực tiếp từ snapshot production và đối soát bằng safe ID/hash.

### 4.2. Fixtures bắt buộc

Với unit price 60.000đ:

| Tháng | Suất | Số buổi | Phải thu |
|---|---|---:|---:|
| 06/2026 | Văn 6 | 3 | 180.000đ |
| 06/2026 | Ba suất còn lại | 0 | 0đ |
| 07/2026 | Văn 6 | 8 | 480.000đ |
| 07/2026 | Văn 10 | 7 | 420.000đ |
| 07/2026 | Văn 9 | 12 | 720.000đ |
| 07/2026 | Hóa 12 | 12 | 720.000đ |
| 07/2026 | Tổng | 39 | 2.340.000đ |

Nếu snapshot production có unit price khác do điều hòa, số buổi giữ nguyên và số tiền dùng price snapshot thực tế. Chênh lệch với bảng fixture phải giải thích bằng price plan, không sửa count.

## 5. Công thức kỳ tháng

### 5.1. Input

```ts
type MonthKey = `${number}-${string}`;

interface RentalCalculationInput {
  monthKey: MonthKey;
  slotStartDate: string;
  slotEndDate: string;
  scheduleRules: Array<{
    weekday: 1 | 2 | 3 | 4 | 5 | 6 | 7;
    startTime: string;
    endTime: string;
    activeFrom: string;
    activeTo?: string;
  }>;
  unitPrice: number;
  overdueGraceDays: 0;
}
```

### 5.2. Khoảng tính

```text
from = max(firstDayOfMonth, slot.startDate)
to   = min(lastDayOfMonth, slot.endDate)
```

Với mỗi ngày `d` trong `[from, to]`, mỗi rule được tính một buổi khi:

- weekday của `d` khớp rule;
- `d >= rule.activeFrom`;
- `rule.activeTo` rỗng hoặc `d <= rule.activeTo`.

Rules cùng slot không được overlap trên cùng weekday/date range. Nếu input invalid, không tạo period.

### 5.3. Output

```text
plannedSessions = tổng occurrences
billableSessions = plannedSessions
amountDue = plannedSessions * unitPrice
dueDate = ngày occurrence cuối cùng trong kỳ
```

Nếu `plannedSessions = 0`, period không xuất hiện trong bảng tháng và không có payment.

### 5.4. Status

```text
if confirmedPayment.amount == amountDue -> paid
else if today > dueDate + overdueGraceDays -> overdue
else -> unpaid
```

`overdueGraceDays = 0` trong pilot để đúng GAS V5 hiện hành. UI map:

```text
unpaid  -> Chưa thu
paid    -> Đã thu
overdue -> Quá hạn
```

Không có status `running`, `closing_soon`, `due`, `completed`, `cancelled` ở bảng chính pilot.

## 6. Document IDs

IDs không chứa PII:

```text
rentalSlots/{slotId}                         random stable UUID/ULID
rentalSlots/{slotId}/scheduleRules/{ruleId}  random stable UUID/ULID
rentalPeriods/{slotId}_{YYYY-MM}             deterministic
rentalPayments/{paymentId}                   random UUID/ULID
rentalPrivateProfiles/{profileId}            random UUID/ULID
```

Legacy IDs được giữ trong migration metadata/mapping, không dùng phone/name làm ID.

Period deterministic giúp rebuild/idempotency nhưng document tạo/ghi phải qua Function.

## 7. Rental slot model

Theo Gate B và bổ sung:

```ts
interface RentalSlotDocument {
  schemaVersion: 1;
  version: number;
  name: string;
  normalizedName: string;
  renterName: string;
  phone: string;
  roomName: 'Phòng học';
  startDate: string;
  endDate: string;
  pricePlanId: string;
  unitPrice: number;
  airConditioning: boolean;
  status: 'active' | 'inactive' | 'ended';
  note?: string;
  privateProfileId?: string;
  scheduleRuleCount: 2 | 3;
  createdAt: Timestamp;
  createdBy: string;
  updatedAt: Timestamp;
  updatedBy: string;
}
```

Phone là string canonical, giữ số 0. List/admin detail được cache persistent trên thiết bị cá nhân; không log raw. CCCD không đặt trong document này.

## 8. Schedule rule versioning

Sửa lịch không overwrite lịch sử. Command update nhận `effectiveFrom`:

- Rules cũ được đóng `activeTo = effectiveFrom - 1 ngày`.
- Rules mới bắt đầu `activeFrom = effectiveFrom`.
- `effectiveFrom` mặc định ngày hiện tại ở UI nhưng server validate.
- Không được nằm trước slot start hoặc sau slot end.
- Paid periods không recompute.
- Unpaid periods bị ảnh hưởng được rebuild từ đúng rule segments.

Sửa tên/contact/note không cần version schedule. Sửa price plan dùng cùng `effectiveFrom`; unit price period được quyết định theo price segment có hiệu lực ở đầu phần tính. Pilot không cho một period có hai đơn giá; nếu đổi giá giữa tháng, effective date tự chuyển sang ngày đầu tháng kế tiếp. UI thông báo rõ.

## 9. Price plans

`settings/rentalPricePlans` hoặc collection cấu hình server-controlled chứa:

| ID logic | Giá | Điều hòa | Thời lượng |
|---|---:|---|---:|
| standard-90 | 60.000đ | Không | 90 phút |
| ac-90 | 70.000đ | Có | 90 phút |

Quy tắc:

- Client gửi `pricePlanId`, không quyết định amount.
- Server đọc active plan và snapshot `unitPrice/airConditioning` vào slot/period.
- Fallback unit price chỉ dùng migration compatibility, không dùng command Firebase production.
- Thay bảng giá không đổi paid periods.
- Thay bảng giá cho suất có hiệu lực từ tháng được chọn, không retroactive im lặng.

## 10. Period model

```ts
interface RentalPeriodDocument {
  schemaVersion: 1;
  version: number;
  slotId: string;
  slotNameSnapshot: string;
  monthKey: string;
  startDate: string;
  endDate: string;
  dueDate: string;
  plannedSessions: number;
  billableSessions: number;
  unitPrice: number;
  amountDue: number;
  amountPaid: number;
  balance: number;
  status: 'unpaid' | 'paid' | 'overdue';
  paymentId?: string;
  frozen: boolean;
  calculationVersion: 'rental-calendar-month-v1';
  sourceFingerprint: string;
  computedAt: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

Source fingerprint gồm slot version, applicable rule IDs/versions, price snapshot, month và calculation version. Period là derived document nhưng paid period là financial snapshot: rebuild không được thay giá/count/due.

## 11. Payment model

```ts
interface RentalPaymentDocument {
  schemaVersion: 1;
  version: number;
  receiptNumber: string;
  slotId: string;
  periodId: string;
  monthKey: string;
  paidDate: string;
  paidAt: Timestamp;
  amount: number;
  method: 'cash' | 'bank';
  transactionType: 'collection';
  status: 'confirmed' | 'voided';
  note?: string;
  voidedAt?: Timestamp;
  voidedBy?: string;
  voidReason?: string;
  requestId: string;
  createdAt: Timestamp;
  createdBy: string;
}
```

Receipt number do backend cấp bằng unique key/transaction; không dùng `Date.now()` một mình.

### 11.1. Thu tiền

Transaction `collectRentalPeriod`:

1. authorize owner/admin;
2. validate contract/requestId;
3. claim idempotency;
4. đọc period + version;
5. rebuild/check period nếu chưa frozen;
6. reject nếu amountDue <= 0, balance <= 0 hoặc đã có confirmed payment;
7. amount = current balance, bỏ qua mọi amount client;
8. tạo payment confirmed;
9. set period paid/frozen/paymentId/amountPaid/balance=0;
10. update rental monthly summary;
11. ghi audit trong transaction/batch an toàn;
12. finalize idempotency và trả canonical result.

Thu trước được phép ngay khi period tồn tại, không yêu cầu `today >= dueDate`.

### 11.2. Void

`voidRentalPayment`:

- owner/admin đều được theo quyết định quyền V1;
- reason bắt buộc, tối thiểu length;
- không xóa payment;
- set status voided;
- period bỏ paymentId, amountPaid=0, balance=amountDue, status derived theo ngày;
- period vẫn giữ financial snapshot count/price/due của lần đã thu, không recompute lịch mới trong cùng command;
- ghi audit before/after và liên kết payment.

Nếu cần thu lại, dùng request mới sau void.

## 12. Private profile

`rentalPrivateProfiles` giữ legal identity data như CCCD/ngày cấp. Chỉ privileged Function đọc/ghi; Firestore client direct deny.

Pilot UI:

- List không tải private profile.
- Modal chi tiết chỉ tải khi người dùng bấm xem thông tin riêng.
- Không persistent-cache private profile.
- Update có audit và field redaction.

## 13. Commands

```text
getRentalMonth(monthKey)
getRentalSlotDetail(slotId, monthKey)
getRentalPrivateProfile(slotId)
createRentalSlot(payload)
updateRentalSlot(slotId, expectedVersion, effectiveFrom, payload)
endRentalSlot(slotId, expectedVersion, endDate, reason)
collectRentalPeriod(periodId, expectedVersion, paidDate, method, note)
voidRentalPayment(paymentId, expectedVersion, reason)
rebuildRentalPeriods(slotId?, monthKey?)
reconcileRentalMonth(monthKey)
```

Không có:

```text
createRentalSession
markAbsent
createMakeup
completeSession
cancelSeries
partialPayment
deletePayment
```

## 14. Query contract

`getRentalMonth` trả đúng dữ liệu cần bảng:

```ts
interface RentalMonthSnapshot {
  contractVersion: 'rental-firebase-v1';
  monthKey: string;
  slots: RentalSlotSummary[];       // max assertion ban đầu 20, production hiện 4
  periods: RentalPeriodSummary[];   // tối đa một period/slot/tháng
  kpis: {
    totalSessions: number;
    amountDue: number;
    amountPaid: number;
    balance: number;
  };
  pricePlans: RentalPricePlan[];
  generatedAt: string;
  source: 'firebase';
}
```

Không trả sessions, toàn bộ lịch sử payments hoặc private profile. Detail query mới trả payment của period và rule segments cần hiển thị.

## 15. Conflict check

Một candidate conflict khi đồng thời:

- cùng room;
- slot/rule date ranges overlap;
- cùng weekday;
- time ranges overlap theo `[start, end)`;
- cả hai không ended/inactive trong đoạn đó.

Function query candidate active rules theo room/weekday rồi kiểm tra chính xác trong transaction. Update bỏ qua rule version của chính slot sẽ được đóng. Không chỉ kiểm tra client.

## 16. UI pilot

Giữ một subtab/màn Thuê phòng trong Vận hành:

- Toolbar: tiêu đề, chọn tháng, `+ Thêm suất`.
- 4 KPI compact: Tổng buổi, Phải thu, Đã thu, Còn thu.
- Desktop table: Suất thuê, Lịch, Kỳ hiện tại, Số buổi, Tiền thuê, Trạng thái, Thao tác.
- Mobile card giữ cùng thông tin/action.
- Giáo viên/contact/private data ở modal chi tiết.
- Mỗi schedule rule một dòng/cột rõ, không gộp hai giờ trùng nhãn.
- Actions: Chi tiết, Sửa, Zalo, Thu; menu có Kết thúc/Void khi hợp lệ.
- `Thu` mở modal xác nhận ngày, phương thức, note và số tiền read-only bằng balance.
- Không có filter tìm kiếm/trạng thái; chỉ chọn tháng.

Cache:

- cache theo `monthKey`, stale-while-revalidate;
- mutation patch canonical response và invalidate đúng month/slot;
- listener chỉ dùng nếu bounded; không listener toàn lịch sử;
- private profile không persist;
- stale data hiển thị timestamp và khóa mutation khi contract/routing không an toàn.

## 17. Mapping legacy → Firestore

| Source | Target | Quy tắc |
|---|---|---|
| `TP_Suat` | `rentalSlots` | Một row canonical → một slot; map renter/phone/room/date/unit price/status |
| `TP_Suat.QuyTacTuan` | `scheduleRules` | Parse từng rule, weekday/time, activeFrom = slot start |
| `TP_BangGia` | rental price settings | Chỉ active 60k/70k được duyệt |
| `TP_Ky` | `rentalPeriods` | Import paid/unpaid months; recompute và compare trước apply |
| `ThuThuePhong` | `rentalPayments` | Map period/slot, amount/method/date; confirmed only khi hợp lệ |
| `LichThuePhong` | Không import operational | Chỉ dùng kiểm toán lịch sử/mapping evidence |
| `KyThuePhong` | Không import ledger V1 | Legacy 8/12 history, archive reference |
| `TP_DieuChinh` | Không import ledger V1 | Quarantine/review; không tự cộng trừ |
| Private renter fields | `rentalPrivateProfiles` | Server-only, không xuất vào Git/report |

## 18. Migration dry-run

Dry-run bắt buộc xuất:

- source snapshot ID/checksum;
- 4 slot mappings;
- rule mappings và date ranges;
- production contact fields present/valid dưới dạng boolean/hash, không raw;
- price plan mapping;
- period counts theo month;
- payment mappings;
- orphan/duplicate/conflict;
- count/money before/after;
- fixtures 06/2026 và 07/2026;
- legacy sessions observed nhưng target session documents = 0;
- quarantined legacy cycles/adjustments;
- target document plan và deterministic IDs;
- transformer/calculation version.

Apply bị chặn nếu:

- active slots khác 4 tại baseline mà chưa được owner giải thích;
- mapping slot/rule không đủ;
- conflict phòng > 0;
- duplicate/orphan payment > 0;
- chênh lệch tiền > 0đ;
- unreviewed critical/high issue > 0;
- snapshot/version thay sau approval.

## 19. Reconciliation

### 19.1. Theo tháng

Cho mỗi slot/period:

- start/end overlap;
- schedule occurrences;
- unit price;
- amount due;
- payment amount/status;
- balance/status/dueDate;
- source fingerprint.

### 19.2. Tổng

- slot count/rule count;
- period count;
- confirmed/voided payment count;
- total due/paid/balance theo tháng;
- total confirmed payment toàn kỳ;
- target sessions stored = 0;
- rental summary bằng source documents;
- rental totals không xuất hiện trong finance/tuition summary.

Chênh lệch tiền chấp nhận = 0đ. Không bù chênh bằng adjustment tự sinh.

## 20. Shadow compare

Trong `SHADOW_COMPARE`:

- UI vẫn dùng GAS V5;
- Firebase tính cùng month snapshot;
- compare slot safe ID/name, rules, count, due/paid/balance/status, price plans, KPIs;
- không compare 40 legacy sessions như target requirement;
- report không chứa phone/private profile;
- chạy ít nhất qua các tháng 06/2026, 07/2026, tháng hiện tại và một tháng tương lai trong thời hạn;
- 0 critical drift trước `FIREBASE_READ`.

## 21. Cutover production

### 21.1. Pre-gate

- Foundation/Auth/Rules/Functions/backup/PITR đạt.
- Rental indexes ready.
- Staging import/rehearsal/restore đạt.
- Shadow compare sạch.
- UI desktop/mobile đạt.
- Vercel/GAS rollback target sẵn sàng.

### 21.2. Cửa sổ 15–30 phút

1. Bật maintenance/write lock riêng rental.
2. Xác minh request GAS đang chạy bằng requestId.
3. Snapshot `TP_Suat`, `TP_Ky`, `TP_BangGia`, `ThuThuePhong` và legacy evidence liên quan.
4. Dry-run production cùng approved tool version.
5. Import delta batch idempotent.
6. Reconcile 4 slots/count/money/payment.
7. Bật `FIREBASE_READ`, smoke month snapshots.
8. Deploy frontend đã tương thích backend.
9. Bật `FIREBASE_WRITE`.
10. Thực hiện một command kiểm soát không phá dữ liệu hoặc phiếu thật đã có chủ đích.
11. Reconcile, mở app.

Không mở lại GAS rental write sau bước 9.

## 22. Rollback

### Trước Firebase write

- Route về GAS V5; source chưa đổi.
- Giữ Firestore import để điều tra hoặc xóa ở staging theo batch.

### Sau Firebase write

- Khóa Firebase rental write.
- Xác minh command in-flight/idempotency.
- Không tự route ghi về GAS.
- Rollback frontend/Functions về Firebase release trước nếu dữ liệu vẫn đúng.
- Nếu cần reverse migration, xuất audit/payment delta, dry-run compensation về legacy, reconcile 0đ rồi owner mới cho phép GAS write.
- Không xóa payment Firebase để khớp source.

Mục tiêu RTO <= 2 giờ; ưu tiên read-only an toàn hơn mở ghi split-brain.

## 23. Observability

- query latency/cache hit/read count theo month;
- command success/unknown/duplicate/conflict;
- audit/idempotency consistency;
- period rebuild drift;
- payment due/paid/balance reconciliation;
- conflict check rejects;
- Rules/Auth/App Check errors;
- Firestore reads/writes/Functions cost;
- rental summary freshness;
- route/version distribution.

P0 nếu mất/trùng payment hoặc rental totals đi vào Finance. P1 nếu period money drift, Rules sai hoặc mutation bị mở với contract cũ.

## 24. Test matrix

- tháng bắt đầu/kết thúc hợp đồng;
- tháng 28/29/30/31 ngày;
- lịch 2/3 buổi, cùng weekday khác giờ;
- fixtures 3 / 8 / 7 / 12 / 12;
- 60k/70k;
- price effective next month;
- schedule effective date/history;
- conflict date/time/room;
- prepayment;
- exact full payment/no partial;
- two devices collect concurrently;
- timeout trước/sau commit;
- duplicate requestId/payload conflict;
- paid period freeze;
- void + recollect;
- end slot;
- direct client write denied;
- private profile no-cache;
- legacy 40 sessions not loaded/imported;
- rental not included in finance reports;
- cache stale/contract mismatch/read-only;
- desktop/mobile.

## 25. Pilot success window

Rental pilot đạt để mở miền tiếp theo khi:

- tối thiểu 14 ngày production hoặc trọn một kỳ thu thực tế, lấy mốc dài hơn;
- không có P0/P1 mở;
- mọi payment có audit/idempotency;
- reconciliation hằng ngày 0đ drift;
- không duplicate/orphan;
- P95/cost trong ngưỡng Gate B;
- backup/restore drill còn hiệu lực;
- owner xác nhận UI vận hành đủ nhanh và đúng.

## 26. Acceptance Gate

- Production đọc đúng 4 suất, không tải 40 ca.
- Công thức calendar-month đạt fixtures.
- Không có nghỉ/bù/ca lẻ/8–12 cycle trong code path pilot.
- Thu trước và thu đủ hoạt động an toàn.
- Paid period immutable; void không delete.
- Price plan backend-authoritative.
- Migration money/count/relation drift = 0.
- Rental độc lập Finance.
- Rules/Functions/idempotency/audit/backup/rollback đạt.
- Desktop/mobile và cache-first đạt.
- Owner duyệt cutover sau staging rehearsal.
