# Production deployment và audit finance — 03/10/2026

## Kết luận

Hosting Admin và Functions production đã deploy thành công từ runtime `327ff5404927dc4dda8d15413c4a8fe72e2d7eef`. **Audit finance chưa đạt PASS**: còn lỗi bảo toàn người thu, nhãn kỳ phí sai và một kỳ có số tiền đã thu không khớp phiếu confirmed. Audit Edge chỉ đọc/mở form/hủy form; không lưu, hủy hoặc điều chỉnh phiếu thật. Không migration hoặc sửa dữ liệu production.

## Deployment evidence

- Project `ltnk-prod-20260728`; URL https://ltnk-prod-20260728.web.app/app.
- Safe wrapper: production `functions`, sau đó `hosting:production-admin`; cả hai exit 0, clean source commit; 19 Functions cập nhật thành công.
- Lint, build, build admin production và Functions tests: PASS trước deploy. Build còn cảnh báo chunk lớn và static/dynamic Firestore import; không đồng nghĩa performance PASS.
- Functions artifact SHA256: `75488f841a719784ca4f02d27d94d55ee8675511fa14a92d41a3beec53b785f0`.
- Remote Hosting verified `2026-10-03T13:06:32.476Z`: `/assets/app-DkpOii_K.js`, SHA256 `ecdc3ead213c81db46fd09e68bbd9483c2823f716586e65d2876b0742733009c`; config `/assets/rental-C3FfyZjj.js`, SHA256 `30508ed52c45bf26987d9f822c9d4d1e6f16d762c306eb0020b9e5f04ec34143`; no-store, project đúng.
- Health `2026-10-03T13:08:18.772Z`: ok=true, environment=prod, region=asia-southeast1, contract=system-capabilities-v1.
- Routing không thay đổi: standalone, globalWriteLocked=false, 7 domain Firebase read/write.

## Firestore read-only parity

Transaction-consistent captures: `2026-10-03T13:04:53.250Z` và `2026-10-03T13:08:26.166Z`. Capture đầu trước deployment hoàn tất, capture sau deployment hoàn tất; không phải bằng chứng không có thay đổi ngoài khoảng này.

| Collection | Count | SHA256 giống nhau trước/sau |
| --- | ---: | --- |
| payments | 194 | fff28dd37dce936f72965984030bd7404dc1520577f5bbf8f92fc39254b6d4d8 |
| expenses | 6 | 6c53722f019bd12964703ffc22ab7c6e06dc18702c7be1820e07c4fa830b8a2d |
| tuitionAgreements | 93 | 651e49c4fa24a71bd1d5e7f1f6d79e28aeeb94e556715fc772fb93d5d3ecfdb1 |
| collectionGroup periods | 323 | 0fd2099065c98ca6b7b557a0e569dffca4aecf52db95effd92898767367d59a9 |

Payments: confirmed=191, draft=2, voided=1; confirmed total=116.550.000đ; duplicate document numbers=0. October cash receipts confirmed=6, total=3.600.000đ, trùng danh sách Edge. Expenses confirmed total=6.095.000đ, duplicate numbers=0. Không đưa tên học sinh/người nộp vào báo cáo.

## Findings và cách tái hiện

### FIN-PROD-01 — P1: form confirmed không bảo toàn người thu

Mở phiếu confirmed `PT-261003-HS069-JQHM`, chọn **Sửa và lưu**, không thay đổi trường, quan sát Người thu. Firestore collectorName có giá trị; form chọn **Tự động theo lớp** (value rỗng). Đã hủy form, không submit.

Trace: `adminDataBridge.ts:140` trả NguoiThu; `useAppData.ts` txPayments không map NguoiThu sang collector/nguoiThu. `ModalFinance.tsx:317,329` chỉ khởi tạo từ nguoiThu/collector; `:540` giữ chuỗi rỗng với confirmed; `functions/src/finance/service.ts:167` dùng nullish fallback nên chuỗi rỗng có thể ghi đè collectorName và snapshot. Đây là lỗi form tái hiện được và nguy cơ mất dữ liệu được chứng minh bằng code, **chưa thực hiện ghi để chứng minh mất dữ liệu trên production**. Tạm tránh sửa phiếu confirmed nếu chưa kiểm tra/chọn lại người thu.

### FIN-PROD-02 — P1: Kỳ phí dùng ngày thu thay vì tháng học phí

Cùng phiếu: ngày thu 03/10/2026, Firestore tuitionMonth=9, tuitionYear=2026, snapshot cũng tháng 9; bảng hiển thị Kỳ phí=T10/2026. Detail/form liên kết kỳ 29/08–28/09. `FinanceTab.tsx:696` dùng `getPaymentReceiptPeriod`, helper `measures.ts:194` lấy payment.date. Lỗi ở hiển thị, không phải metadata snapshot. Giữ lọc/báo cáo tiền thực thu theo ngày thu, sửa riêng cột Kỳ phí theo attribution học phí.

### FIN-PROD-03 — P1: một period lệch confirmed receipt oracle (pre-existing)

`tuitionAccounts/HS041/periods/period-2026-08-29`: due=600.000, paid=600.000, balance=0, refunded=0, status=paid, version=1. Phiếu liên kết `PT-260809-HS041-MS3M` là draft=600.000, không có confirmed; expected confirmedPaid=0, expected balance=600.000. Backend reconcileFinance dùng confirmed receipts làm oracle (`service.ts:1171–1174`). Lệch có cả hai capture, updatedBy=tuition-period-month-migration. Không kết luận chưa nhận tiền thực tế: owner phải đối chiếu chứng từ trước khi quyết định confirm draft hay sửa aggregate. Không tự repair.

### FIN-PROD-04 — audit tooling: nonvoid không đồng nghĩa confirmed

`tuitionPeriodMonthAuditProduction.cjs` báo 193 receipt / 117.750.000đ cho nonvoid, bao gồm 2 draft. Không dùng nhãn confirmedReceiptTotal của runner này làm oracle. Audit trên dùng lọc status===confirmed độc lập: 191 / 116.550.000đ.

### FIN-PROD-05 — P2: pagination empty

Search `AUDIT_NO_MATCH_327FF54` trên bản mới: EmptyState **có** hiển thị đúng, nhưng pager ghi `1–0 / 0 mục`. Không báo nhầm thiếu EmptyState từ quan sát bản cũ.

## Coverage và giới hạn

- PASS deploy identity, health, read-only collection parity; desktop receipt filter tháng 10 và tổng 6 phiếu, preview/detail, confirmed edit entry point; expense list/detail và confirmed edit form (ngày, số tiền, hạng mục, người chi, nội dung giữ đúng ở mẫu 120.000đ); đóng form không lưu; empty state.
- FAIL receipt collector preservation và tuition-period display; DATA_REVIEW một kỳ lệch confirmed aggregate.
- Staging service monthly pilot, full S6, emulator callable conflict/lock/retry evidence giữ nguyên trong [báo cáo staging](DIRECT_EDIT_STAGING_REPORT.md); không nâng thành authenticated browser save evidence.
- NOT_RUN trong lượt production này: write/retry/conflict/timeout/void/revision audit mới trên dữ liệu thật; mobile, export download/visual QA, error UI, browser performance measurements đầy đủ. Preview không tương đương export PASS; tool latency không tương đương UI performance.
- Không chốt toàn màn hay toàn app PASS. Sửa FIN-PROD-01/02 và audit runner, kiểm thử regression + staged authenticated save/read-back trước release kế tiếp; FIN-PROD-03 cần phương án repair riêng, backup/dry-run/owner approval/parity.

Runtime release là commit đã deploy; các tài liệu của audit này được thêm sau deploy, không nằm trong artifact runtime đó.
