# Sửa mapping và đối chiếu kỳ lệch — 03/10/2026

> Follow-up: hai bản sửa đã deploy Hosting production từ `dae3c2b`, Functions giữ `327ff54`; [release evidence](MAPPING_FIX_PRODUCTION_RELEASE.md). Phần Code local bên dưới là trạng thái trước deployment.

## Code local

- FIN-PROD-01: Payment có collector ở model UI; bridge giữ collector canonical và fallback snapshot khi thiếu (không fallback nếu canonical cố ý rỗng). txPayments map tới UI; form dùng cùng helper và giữ người thu lịch sử trong options dù không còn ở roster.
- FIN-PROD-02: riêng ô tháng học phí ở desktop/mobile dùng getPaymentTuitionPeriod; cash filtering/KPI vẫn dùng getPaymentReceiptPeriod. Không đổi backend, schema Firestore hay logic thu tiền.
- Regression test pipeline canonical → bridge → txPayments → form helper; canonical thắng snapshot, rỗng không khôi phục snapshot cũ, cache cũ fallback; thu tháng 10/2026 cho học phí tháng 9/2026.
- Chưa deploy thay đổi local; runtime production vẫn `327ff54`. Chưa chạy authenticated UI save/read-back cho bản sửa này.

Kiểm thử: lint (tsc), test:domain (domain rules, monthly reporting, finance UI mapping), build thường và build:admin:staging PASS. Lint lần đầu thiếu Node heap, đã chạy lại với 4096MB; build trong sandbox bị chặn đọc thư mục cha của config, đã chạy lại bằng quyền build được duyệt. Vẫn có warning chunk >500KB và static/dynamic Firestore import. Không khẳng định mobile visual/performance hay deployed save/read-back PASS từ unit tests/build.

## Đối chiếu chứng từ chỉ đọc

Firestore transaction read-only `2026-10-03T13:33:18.807Z`:

- Kỳ `tuitionAccounts/HS041/periods/period-2026-08-29`: due=600.000đ, paid=600.000đ, balance=0, status=paid, version=1; updatedBy=tuition-period-month-migration.
- Phiếu liên kết duy nhất `PT-260809-HS041-MS3M`: amount=600.000đ, paidDate=2026-08-09, status=draft, version=1, confirmedAt=null, snapshotStatus=draft, revisions=0.
- Description: Học phí chu kỳ - kỳ đối soát T8/2026; note trống. Nội dung này gợi ý nguồn chuyển đổi, **không đủ chứng minh phân bổ đúng kỳ**.
- Audit query exact entityId `2026-10-03T13:34:05.747Z`: 1 log finance.savePayment SUCCESS, source=admin-web; chưa thấy confirm action trong kết quả query. SUCCESS là lưu phiếu, không phải xác nhận đã nhận tiền.
- Confirmed receipt total gắn kỳ=0, lệch aggregate=600.000đ. Không có thao tác ghi/repair production.

## Cần owner cung cấp/duyệt trước repair

Sao kê hoặc biên nhận gốc của phiếu trên (ngày, số tiền, kỳ thực sự đóng; có thể che thông tin tài khoản/PII không cần thiết). Phiếu nháp không chứng minh chưa nhận tiền thực tế; absence audit cũng không loại trừ lịch sử import khác.

Nếu đã nhận đúng kỳ: duyệt xác nhận phiếu theo workflow và tính lại aggregate, không chỉ sửa status trực tiếp. Nếu chưa nhận: duyệt repair số đã thu/số dư. Nếu nhận cho kỳ khác: duyệt xử lý phân bổ theo nghiệp vụ; không đoán từ description. Mỗi phương án cần dry-run exact target, backup, version guard, audit, replay và read-back/parity. Không tự confirm draft hoặc sửa kỳ trong lượt này.

Đề xuất bảng/thuật ngữ: [Công nợ tổng hợp](../../specs/FINANCE_DEBT_OVERVIEW_PROPOSAL_2026_10_03.md). Chưa triển khai bảng mới.
