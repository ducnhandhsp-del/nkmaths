# Finance Full-Screen Audit Report — 2026-10-03

> Follow-up implementation sau audit: [Direct edit staging report](DIRECT_EDIT_STAGING_REPORT.md).
> Runtime staging `edd98db` đã hỗ trợ sửa confirmed cùng ID; monthly pilot và full S6
> đạt `verified=true`, cleanup/lock verified. Production vẫn `871b69e`. Verdict/findings
> bên dưới là snapshot audit trước triển khai, không phải hiện trạng staging mới.
> Chưa đủ bằng chứng authenticated UI/mobile/export/performance để chốt toàn màn PASS.

## Kết luận điều hành

Audit hồ sơ đã **đạt tiêu chí hoàn tất trong phạm vi được phép** (`COMPLETE_WITH_LIMITATIONS`). Hai ca direct edit confirmed đã được tái hiện trên emulator với read-back bất biến; timeout client-abort/retry cũng đã có fixture và audit-count độc lập. Các ca staging mutation, UI mobile/export/empty/error và performance vẫn chưa đủ bằng chứng runtime. Đây **không phải** tuyên bố toàn màn Học phí đạt nghiệp vụ hay sẵn sàng deploy.

Verdict sản phẩm tại thời điểm audit trước triển khai: **NOT_READY_FOR_OWNER_TARGET**. Ba blocker khi đó: sửa phiếu thu confirmed cùng ID chưa được hỗ trợ, sửa phiếu chi confirmed cùng ID chưa được hỗ trợ, và mutation pilot staging chưa chạy vì routing đang khóa. Không có bằng chứng production bị mất/trùng tiền trong snapshot read-only. Kết quả triển khai staging sau audit được ghi riêng ở follow-up phía trên.

Audit phân biệt baseline tháng 10 với lịch sử tháng 7. Các số liệu cũ như 7 học sinh thiếu thỏa thuận và 12 kỳ cần rà soát không được dùng lại nếu không có snapshot hiện tại.

## Baseline, thời gian và phạm vi

| Mục | Giá trị |
|---|---|
| Ngày audit | 03/10/2026 |
| Runtime baseline | `871b69e` |
| Docs baseline | `eca040c` |
| Audit HEAD | `65236228bd6605ed8da5289ee89a101d61cf294b` |
| Bắt đầu/kết thúc | `2026-10-03T09:23:15Z` → `2026-10-03T10:22:19Z` |
| Spec | `docs/specs/FINANCE_FULL_SCREEN_AUDIT_SPEC_2026_10_03.md` |
| Production | `ltnk-prod-20260728`, Firebase Standalone, read-only |
| Staging | `ltnk-staging-20260715`, `globalWriteLocked=true`, read-only |
| Mutation/deploy/correction | Không thực hiện |

Đã bao phủ static source map, domain/monthly calculation, Functions, bridge, Rules, emulator integration, direct-edit rejection/read-back, timeout/retry idempotency, production read-only, staging routing/candidate QA, desktop UI và dữ liệu audit. Mobile, export, performance profile và mutation staging không được giả lập bằng giá trị thiếu.

## Coverage và trạng thái ca kiểm thử

`PASS` chỉ dùng khi assertion có expected/actual độc lập và evidence liên kết. `NOT_RUN` là chưa có điều kiện chạy; `BLOCKED` là ca cần quyền/fixture hoặc đang bị điều kiện môi trường chặn; `FAIL` là actual trái expected của owner/spec audit.

| Case | Trạng thái | Bằng chứng chính | Ghi chú |
|---|---|---|---|
| DE-01 | PASS | `tests/domainRules.test.ts`, `tests/monthlyTuitionReporting.test.ts` | Không tạo nợ giả từ attendance/legacy thiếu điều kiện. |
| DE-02 | PASS | Domain + Functions cutover tests | Biên tháng, năm nhuận, mức cá nhân/lớp và thay mức có assertion. |
| DE-03 | PASS | Monthly reporting + cutover tests | Ngoài enrollment, review, kỳ tương lai và cancelled được kiểm tra. |
| RC-01 | NOT_RUN | Production read-only + unit contracts | Chưa mutation thu thiếu/nhiều phiếu/nộp dư trên fixture audit. |
| RC-02 | PASS | `monthlyTuitionReporting.test.ts`, Functions integration, production read-only | As-of/date/period và key scope được kiểm tra độc lập. |
| RC-03 | FAIL | `financeDirectEdit.audit.cjs`, `service.ts:121-123`, bridge, production UI | Confirmed receipt bị từ chối khi sửa cùng ID; read-back giữ nguyên amount/method/status/version. |
| RC-04 | NOT_RUN | — | Chưa mutation amount khi kỳ có nhiều phiếu. |
| RC-05 | NOT_RUN | — | Chưa mutation đổi học sinh/kỳ và read-back nguyên tử. |
| RC-06 | FAIL | `service.ts`, `App.tsx`, `ModalFinance.tsx` | Có guard adjustment/void nhưng chưa có direct-edit contract. |
| EX-01 | FAIL | `financeDirectEdit.audit.cjs`, `service.ts:1073-1076`, bridge, production UI | Confirmed expense bị từ chối khi sửa cùng ID; read-back giữ nguyên amount/content/status/version; mapping canonical đã được kiểm tra. |
| EX-02 | PASS | Functions emulator integration | Refund/reversal, linked cycle, reconciliation và tách expense đã read-back. |
| WR-01 | BLOCKED | Staging candidate QA/routing | Lock được chứng minh; optimistic rollback/draft preservation chưa chạy mutation. |
| WR-02 | NOT_RUN | `expectedVersion` contract | Chưa chạy hai phiên sửa cùng version trên staging. |
| WR-03 | PASS | `financeDirectEdit.audit.cjs`, emulator replay + bridge identity | Client abort được mô phỏng; retry cùng requestId trả 200, read-back version 1 và audit count 1. Đây là PASS của cơ chế hiện tại, không phải PASS cho direct edit. |
| WR-04 | BLOCKED | `useDomains.ts` error path | Chưa tạo transaction error trong form finance để kiểm tra draft/reload. |
| XS-01 | NOT_RUN | Read path/source map | Chưa có save hợp lệ để đối chiếu toàn bộ consumer sau read-back. |
| UI-01 | BLOCKED | Production desktop read-only | Desktop debt/receipt/expense/paging đã xem; mobile/export/empty/error chưa chạy. |
| PF-01 | NOT_RUN | Build output | Chưa có cold/warm/request/reads measurement hợp lệ. |

**Tổng hợp: 6 PASS, 3 FAIL, 6 NOT_RUN, 3 BLOCKED.** Coverage đã được cập nhật sau lượt chạy lại; các ca composite chỉ được nâng khi toàn bộ assertion bắt buộc có actual độc lập.

## Bằng chứng thực thi và dữ liệu

Các lệnh oracle đã chạy:

- `npm.cmd run test:domain` — exit `0`.
- `npm.cmd --prefix functions test` — exit `0`; finance migration, monthly business month/cutover, tuition cycle guard và các suite Functions liên quan đều PASS.
- `npm.cmd run test:firebase:contracts` — exit `0`.
- `npm.cmd run test:firebase:rules` — exit `0`.
- `npx.cmd tsx tests/firebase/integration/functions.integration.test.ts` — exit `0` trên emulator mới, chạy tuần tự sau Rules.
- `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080; GCLOUD_PROJECT=demo-nk-local; node functions/lib/rental/recoveryEmulatorDrill.js` — exit `0`, `restored=8 verified=8`.
- `node tests/firebase/consistency/bridgeConsistency.audit.cjs` — exit `0`, 10/10.
- `node tests/firebase/consistency/classSaveConsistency.audit.cjs` — exit `0`, 12/12.
- `npm.cmd run firebase:candidate:qa -- --env staging --expect-routing locked --artifact dist/firebase-staging-admin --report output/audits/finance-2026-10-03/candidate-qa-staging.json` — exit `0`, `verified=true`.
- `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080; GCLOUD_PROJECT=demo-nk-local; node tests/firebase/consistency/financeDirectEdit.audit.cjs` — exit `0`; confirmed receipt/expense direct edit trả `400`, read-back giữ nguyên dữ liệu và version; client abort + retry cùng requestId cho `retryStatus=200`, `auditCount=1`.
- `NODE_OPTIONS=--max-old-space-size=4096 npm.cmd run lint` — exit `0`.
- `npm.cmd run build` — exit `0`; main chunk khoảng 1,006 kB trước gzip.
- `npm.cmd run build:admin:staging` — exit `0`; candidate build được tạo.

Lượt emulator mới cũng đạt: `npm.cmd run test:firebase:rules` exit `0`, `npx.cmd tsx tests/firebase/integration/functions.integration.test.ts` exit `0`, recovery drill exit `0` với `restored=8 verified=8`. Integration read-back đã xác nhận payment/cycle/account/expense, refund reversal, reconciliation, tuition snapshot, monthly summary và settings. Harness direct-edit/timeout chạy trên commit `d45c02f` và dùng fixture `AUDIT_*` tự dọn sau kiểm thử.

Wrapper `npm.cmd run test:firebase:emulated` từng exit `1` vì recovery drill không kế thừa `FIRESTORE_EMULATOR_HOST`; các thành phần Rules, Functions integration và recovery đã được chạy riêng với biến môi trường rõ ràng và đều PASS. Wrapper không được dùng làm oracle duy nhất.

Snapshot read-only:

| Environment | Students | Classes | Teachers | Payments | Expenses | Finance adjustments | Tuition periods | Routing |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| staging | 86 | 10 | 2 | 61 | 3 | 0 | 0 | locked |
| production | 106 | 11 | 2 | 194 | 6 | 0 | 323 | standalone |

Production payment invariant: 191 confirmed, 2 draft, 1 voided; 193/194 có `tuitionPeriodId`; không trùng `receiptNumber`; core amount/date/student fields hợp lệ trong query audit. Production expense: 6 confirmed, amount dương; không trùng **`voucherNumber`**. Đây là field canonical của expense; `docNum` chỉ là tên cũ/raw được báo cáo trước đó và không được dùng làm oracle.

## Findings theo mẫu bàn giao

### FI-001 — Direct edit confirmed receipt chưa tồn tại

- Severity: P1, release blocker cho owner target.
- Classification: reproduced / code-risk / UX.
- Confidence và status: high / OPEN.
- Khu vực, action, case IDs: Phiếu thu; `updatePayment`; RC-03, RC-06.
- Điều kiện, fixture và bước tái hiện: fixture `AUDIT_DIRECT_EDIT_PAYMENT` confirmed trên emulator; gọi `financeWrite/updatePayment` với cùng ID và expectedVersion; production UI cũng chỉ có `Xem biên lai`, `Điều chỉnh`, `Đóng`; static trace `useDomains → adminWriteBridge → savePayment → service`.
- Actual / expected và nguồn expected: service trả `400` và read-back giữ `amount=500000`, `method=cash`, `status=confirmed`, `version=1`; expected của owner là mở phiếu, sửa, lưu cùng ID, tăng version và read-back. Expected lấy từ mục 1/7 của audit spec.
- Ảnh hưởng: không thể sửa metadata/amount/date và chứng minh phân bổ kỳ/tổng tháng cũ-mới trong một command; không phải bằng chứng production đang mất tiền.
- File/function/dòng tại commit audit: `functions/src/finance/service.ts:121-123`, `src/data/adapters/firebase/adminWriteBridge.ts:51`, `src/App.tsx:1002-1010`, `src/ModalFinance.tsx:1302-1306`.
- Nguyên nhân đã chứng minh; giả thuyết còn lại: đã chứng minh contract immutable và UI không nối direct edit; chưa có giả thuyết lỗi dữ liệu.
- Evidence IDs và test commands/exit codes: `EV-FRESH-DIRECT-EDIT`, `EV-SOURCE-RECEIPT`, `EV-UI-PROD-RECEIPT`, `EV-EMULATOR-INTEGRATION`; harness exit 0, source trace, CUA read-only, Functions integration exit 0.
- Hướng sửa: action `updatePayment` riêng, whitelist field, transaction allocation old/new, version/idempotency/audit/read-back; không alias ngầm vào `savePayment`.
- Regression và rủi ro: refund/adjustment/void phụ thuộc phải được khóa policy; đổi student/period có nguy cơ chuyển sai công nợ.
- Quyết định cần model/owner chốt: field nào confirmed được sửa và policy khi đã có refund/transfer/adjustment.

### FI-002 — Direct edit confirmed expense chưa tồn tại

- Severity: P1.
- Classification: reproduced / code-risk / UX.
- Confidence và status: high / OPEN.
- Khu vực, action, case IDs: Phiếu chi; `updateExpense`; EX-01.
- Điều kiện, fixture và bước tái hiện: fixture `AUDIT_DIRECT_EDIT_EXPENSE` confirmed trên emulator; gọi `financeWrite/updateExpense` với cùng ID và expectedVersion; UI không có edit; bridge map `updateExpense → saveExpense`; service từ chối confirmed.
- Actual / expected và nguồn expected: service trả `400` và read-back giữ `amount=100000`, `content=Audit fixture`, `status=confirmed`, `version=1`; expected giữ cùng ID, sửa và lưu theo owner/audit spec.
- Ảnh hưởng: không sửa được amount/date/category/payee/content theo flow đơn giản; chưa chứng minh lỗi tổng chi production.
- File/function/dòng tại commit audit: `functions/src/finance/service.ts:1073-1076`, `src/data/adapters/firebase/adminWriteBridge.ts:59`, `src/ModalFinance.tsx:1348-1360`.
- Nguyên nhân đã chứng minh; giả thuyết còn lại: mapping canonical không phải nguyên nhân mất dữ liệu.
- Evidence IDs và test commands/exit codes: `EV-FRESH-DIRECT-EDIT`, `EV-SOURCE-EXPENSE`, `EV-UI-PROD-EXPENSE`, `EV-PROD-READ`; harness exit 0, source trace và query read-only.
- Hướng sửa: `updateExpense` transaction riêng, canonical `voucherNumber`, giữ field ẩn/created metadata, audit before/after và read-back.
- Regression và rủi ro: phải phân biệt sửa thường với void/hoàn tiền; cần kiểm tra category/report scope.
- Quyết định cần model/owner chốt: field nhạy cảm và quyền sửa confirmed expense.

### FI-003 — Spec cũ và quyết định owner xung đột

- Severity: P1.
- Classification: policy / code-risk.
- Confidence và status: high / OPEN.
- Khu vực, action, case IDs: receipt/expense; RC-03, RC-06, EX-01.
- Điều kiện, fixture và bước tái hiện: spec cũ yêu cầu confirmed immutable; owner yêu cầu direct edit cùng ID.
- Actual / expected và nguồn expected: runtime đang theo spec cũ; expected mới là direct edit có version/audit/history.
- Ảnh hưởng: nếu chỉ đổi action name sẽ làm hở invariant allocation/refund và lịch sử báo cáo.
- File/function/dòng: `docs/specs/TUITION_MONTHLY_AGREEMENT_AND_CASH_LEDGER_SPEC.md`, finance service và flow map.
- Nguyên nhân đã chứng minh; giả thuyết còn lại: policy overpayment/as-of và quyền field-level còn cần owner chốt.
- Evidence IDs: `EV-SPEC-CONFLICT`, `EV-SOURCE-RECEIPT`, `EV-SOURCE-EXPENSE`.
- Hướng sửa: chốt policy trước, sau đó implement contract/transaction/tests/rollout theo gate.
- Regression và rủi ro: báo cáo lịch sử cần phân biệt current state với as-of revision.
- Quyết định cần model/owner chốt: field whitelist, dependent adjustment/refund, audit history và rollback.

### FI-004 — Staging thiếu fixture monthly và đang khóa ghi

- Severity: P1 cho audit mutation.
- Classification: data-review / environment.
- Confidence và status: high / BLOCKED.
- Khu vực, action, case IDs: staging write gate; RC-03/04/05/06, EX-01/02, WR-01/02/03/04, XS-01.
- Điều kiện: `globalWriteLocked=true`, finance writes disabled, 0 tuition periods và 61 payment legacy.
- Actual / expected: candidate QA/routing đúng trạng thái locked; expected của mutation là fixture được owner duyệt, mở theo runbook, snapshot/cleanup/read-back rồi khóa lại.
- Ảnh hưởng: không được dùng staging để tuyên bố direct edit, rollback, conflict hay cross-screen parity PASS.
- Evidence IDs: `EV-CANDIDATE-QA`, `EV-STAGING-LOCK`, `EV-STAGING-READ`.
- Hướng sửa: tạo fixture monthly tối thiểu và chạy pilot được phê duyệt; không mở ghi tự phát trong audit.
- Regression và rủi ro: mutation không cleanup có thể làm lệch staging.
- Quyết định cần owner chốt: fixture IDs, quyền mở ghi, thời gian pilot và cleanup query.

### FI-005 — Performance audit chưa có số đo

- Severity: P2.
- Classification: performance / not-measured.
- Confidence và status: high / OPEN.
- Khu vực, action, case IDs: load/filter/save/reload; PF-01.
- Điều kiện: browser session không cung cấp Performance API usable; chưa có raw samples cold/warm.
- Actual / expected: chỉ có build-size signal; expected là median/request/read/payload theo spec, không suy ra billed reads.
- Ảnh hưởng: chưa định lượng tối ưu/invalidation giữa FinanceTab và consumers.
- Evidence IDs: `EV-BUILD`, `EV-PERF-LIMIT`.
- Hướng sửa: chạy measurement harness với dataset/viewport/network cố định sau khi mutation contract ổn định.
- Regression và rủi ro: tối ưu cache trước khi chốt invalidation có thể làm stale totals.
- Quyết định cần model/owner chốt: ngưỡng chấp nhận và mẫu đo.

### Bằng chứng UI runtime còn thiếu

- Production `/app` đã mở được tới màn đăng nhập `Đăng nhập Admin`; phiên audit không có tài khoản owner/admin nên không thể quan sát authenticated mobile, export, empty và error state.
- Static source có nhánh responsive/mobile, `EmptyState`, pager và export receipt/expense; đây là bằng chứng code, không thay thế UI runtime evidence.
- Vì vậy `UI-01` vẫn `BLOCKED`, `PF-01` vẫn `NOT_RUN`; không nâng status từ static inspection hoặc từ optimistic state.

## Đề xuất direct edit và gate tiếp theo

1. Owner chốt field policy cho receipt/expense confirmed; giữ void/refund/adjustment là nghiệp vụ riêng.
2. Implement action `updatePayment` và `updateExpense` thật sự, không alias; transaction đọc bản ghi hiện tại, allocation/period/cycle cũ-mới và dependent adjustment/refund.
3. Ghi `requestId`, actor, previous/next version, changedFields, before/after hash, idempotency; response chỉ thành công sau commit và read-back.
4. Bổ sung emulator cases RC-03/04/05/06, EX-01/02, WR-02/04, XS-01; direct-edit rejection và WR-03 timeout/retry đã có bằng chứng nhưng vẫn cần contract mới nếu owner muốn direct edit; tạo staging fixture và chạy pilot theo runbook.
5. Đo PF-01 sau khi invalidation đã rõ. Chỉ xem xét production khi P1 blocker đóng, JSON assertions PASS, parity/read-back PASS và staging đã cleanup/khóa lại.

## Tuyên bố bàn giao

Hồ sơ audit đã đạt tiêu chí hoàn tất ở mức `COMPLETE_WITH_LIMITATIONS`; các giới hạn và ca chưa chạy được liên kết trong `FINANCE_AUDIT_EVIDENCE.json`. Không deploy, không ghi production và không sửa dữ liệu trong audit này. Kết luận “audit hoàn tất” không đồng nghĩa “toàn màn Học phí PASS”.
