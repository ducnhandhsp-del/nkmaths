# Spec audit toàn màn Học phí: Công nợ, Phiếu thu, Phiếu chi

Ngày: 03/10/2026. Trạng thái: spec thực hiện audit; chưa phải báo cáo kết quả hoặc lệnh triển khai runtime.

## 1. Mục tiêu và quyết định của owner

Audit toàn luồng tài chính để xác định lỗi nghiệp vụ, bất nhất chéo màn, bước thao tác thừa và chi phí tải/tính toán. Kết quả phải đủ bằng chứng để model cao hơn phản biện và chọn phương án triển khai.

Owner yêu cầu luồng sửa thông thường: **mở phiếu → sửa → lưu**. Phiếu giữ cùng ID; người dùng không phải lưu bản cũ, hủy phiếu hay tạo phiếu thay thế để sửa. Hệ thống tự ghi audit/version trước và sau. Hủy phiếu, hoàn tiền và điều chỉnh số phải thu vẫn là các nghiệp vụ riêng.

Spec `TUITION_MONTHLY_AGREEMENT_AND_CASH_LEDGER_SPEC.md`, mục 7.5 và 11, đang quy định confirmed receipt/expense bất biến và sửa bằng void/replacement. Audit phải ghi đây là quyết định cũ cần thay thế theo yêu cầu owner, phân tích chỗ thực thi hiện tại và phương án chuyển đổi. Không lấy quy định cũ làm lý do giữ UX rườm rà; không coi yêu cầu mới là bằng chứng backend đã hỗ trợ sửa trực tiếp.

## 2. Baseline và phạm vi

- Runtime release: `871b69e`; báo cáo sau deploy: `eca040c`; baseline/handoff cập nhật tại `a5e62a7`. Khi chạy audit phải ghi lại HEAD thực tế và dirty diff.
- Đọc [baseline](../project/RELEASE_BASELINE_2026_10_03.md), [handoff](../project/AI_HANDOFF_CURRENT.md), [consistency report](FIREBASE_WRITE_CONSISTENCY_EXECUTION_REPORT_2026_10_03.md) và [spec học phí tháng](TUITION_MONTHLY_AGREEMENT_AND_CASH_LEDGER_SPEC.md).
- Production: `ltnk-prod-20260728`. Staging: `ltnk-staging-20260715`, trạng thái bàn giao đang khóa ghi; đọc lại routing khi audit bắt đầu.
- S6 staging gần nhất `verified=true`, rental repair 9 period và integrity 12/12 là bằng chứng trong phạm vi đã chạy. Chưa thay thế audit tài chính/UI hoặc kiểm thử sửa confirmed receipt/expense.
- Phạm vi chính: Công nợ, Phiếu thu, Phiếu chi; mọi điểm vào form thu/chi/sửa, chi tiết, biên lai, lọc, tổng tiền, phân trang, xuất dữ liệu và đối soát đang có.
- Phạm vi chéo màn: Tổng quan, Báo cáo, Học sinh, Lớp, Giáo viên có dùng cùng dữ liệu tài chính. Thuê phòng chỉ kiểm tra ranh giới dữ liệu nếu được đưa vào tổng thu/chi, không mở rộng thành audit rental riêng.
- Danh sách 7 học sinh thiếu thỏa thuận và 12 kỳ cần rà soát là số liệu quan sát cũ. Audit phải xác minh lại snapshot hiện tại và phân loại; không giả định số lượng vẫn giữ nguyên.

## 3. Quy trình và quyền thực thi

1. Lập inventory action/field/status/quyền, source map và contract map từ code hiện tại.
2. Audit tĩnh và chạy test hiện có; viết fixture tối thiểu khi cần chứng minh rủi ro.
3. Chạy emulator: UI/hook/bridge/backend/read-back theo mức phù hợp; ghi rõ tầng nào được mô phỏng.
4. Đọc production để đối soát nếu có quyền truy cập; ghi timestamp, project, query/pagination và phạm vi snapshot. Dữ liệu đang thay đổi phải dùng mốc nhất quán hoặc đánh dấu bất định.
5. Quan sát UI desktop/mobile và đo hiệu năng. Staging mutation chỉ chạy theo runbook/pilot được owner cho phép, có fixture, snapshot trước, cleanup, read-back và khóa lại. Thiếu quyền hoặc điều kiện thì đánh dấu BLOCKED và bàn giao.
6. Tổng hợp bốn file và prompt review; kết thúc ở đề xuất sửa có phạm vi rõ.

Audit không tự triển khai sửa runtime/schema, correction dữ liệu, migration, deploy hoặc thay routing cloud. Kết quả có thể kèm runner kiểm thử local; không thêm dependency. Không ghi production để tái hiện lỗi. Raw dữ liệu nhạy cảm chỉ lưu ignored `output/`; hồ sơ bàn giao dùng mã giả và số tiền tối thiểu cần chứng minh.

## 4. Source map bắt buộc

Xác minh đường dẫn/function thực tế, không chỉ liệt kê tên dự kiến:

| Tầng | Điểm bắt đầu cần lần theo |
| --- | --- |
| UI và modal | `src/FinanceTab.tsx`, `src/ModalFinance.tsx`, `src/App.tsx`, các điểm mở form chéo màn |
| Công thức | `src/measures.ts`, helpers ngày/tiền, selectors của các màn liên quan |
| Hook và đọc dữ liệu | `src/useDomains.ts`, `src/useAppData.ts`, cache và reload |
| Bridge/repository | `src/data/adapters/firebase/`, mapping update/save, request identity và errors |
| Backend | `functions/src/finance/`, reports, shared permissions/mutations/audit |
| Contract/storage | types, Firestore Rules/indexes, payments, expenses, accounts/cycles/periods/agreements/adjustments/summaries |

Mỗi action ghi rõ: điểm vào UI → handler → command/action → callable → quyền/routing → transaction reads/writes → Firestore read-back → invalidation/reload → màn dùng lại kết quả. Nêu chính xác ID, version, null/undefined, date format, amount và field ẩn ở từng mapping.

## 5. Bất biến nghiệp vụ cần kiểm tra

- Firestore là nguồn dữ liệu chuẩn; cache/optimistic state không chứng minh ghi thành công.
- Kỳ tháng được ưu tiên; không cộng lại cycle legacy khi đã có kỳ. Điểm danh hoặc mức gợi ý không tự tạo nợ cho học sinh thiếu thỏa thuận.
- Mức cá nhân ưu tiên mức lớp. Phải phân biệt gợi ý hiện tại với mức đã chốt cho kỳ lịch sử; không áp mức mới ngược về lịch sử.
- Không tính nợ trước ngày bắt đầu, sau ngày kết thúc hoặc kỳ tương lai; phân biệt nợ collectible, quá hạn, review balance và thiếu cấu hình.
- Ngày thu/chi quyết định dòng tiền; kỳ được chọn quyết định phân bổ học phí. Không suy ra kỳ từ ngày thu, lớp hiện tại hoặc tháng legacy khi đã có `tuitionPeriodId`.
- Cho phép thu thiếu và nhiều phiếu theo contract. Nộp dư/kỳ đã đủ phải xác minh chính sách và hành vi thực tế: spec cũ chặn overpayment nhưng baseline có yêu cầu nhập tiền bổ sung. Ghi rõ bất nhất và quyết định cần chốt, không tự chọn công thức mới.
- Refund, waiver, fee adjustment, transfer và void có tác động khác nhau; không đồng nhất sửa phiếu với hoàn tiền hoặc giảm số phải thu.
- Tổng dòng tiền và tổng dư nợ có phạm vi khác nhau. Mỗi phép parity phải khai báo status, ngày, kỳ, học sinh và adjustment/refund được tính.
- Giữ ID, createdAt/createdBy và các trường không sửa; version tăng đúng một lần cho một command thành công. Backend kiểm tra capability, routing và expectedVersion.
- Audit tự ghi actor/requestId/action/result, field thay đổi, version trước/sau; trước/sau đủ tái dựng tác động tiền. Kiểm tra đường FAILED riêng và xử lý dữ liệu nhạy cảm.

## 6. Ma trận kiểm thử tối thiểu

Mỗi ca có ID, môi trường, fixture, bước, expected độc lập, actual, assertion và evidence. Trạng thái: PASS/FAIL/NOT_RUN/BLOCKED/NOT_APPLICABLE. Ca mục tiêu chưa có implementation phải ghi rõ chưa hỗ trợ, không báo PASS bằng stub giả thành công.

| ID | Ca kiểm tra | Bằng chứng cần có |
| --- | --- | --- |
| DE-01 | Kỳ tháng cùng cycle legacy; thiếu agreement; chỉ có attendance | Không trùng nợ/không tạo nợ giả; tách review và cấu hình |
| DE-02 | Mức cá nhân, mức lớp, thay mức, ngày giữa tháng/cuối tháng/năm nhuận | Mức và biên kỳ đúng; kỳ lịch sử không đổi ngoài yêu cầu |
| DE-03 | Học sinh nghỉ/chuyển lớp; kỳ tương lai và kỳ ngoài enrollment | Đúng eligibility, lớp lịch sử, collectible/as-of |
| RC-01 | Thu đủ, thu thiếu, nhiều phiếu; kỳ đã đủ/nộp dư | Allocation và số còn thiếu/status đúng; chính sách dư được ghi rõ |
| RC-02 | Ngày thu khác tháng kỳ; phiếu legacy và phiếu gắn kỳ tháng | Dòng tiền/kỳ nghiệp vụ đúng; không liên kết nhầm |
| RC-03 | Sửa note/method/date của draft và confirmed cùng ID | Quyền/field/version/audit; đổi ngày cập nhật đúng tổng tháng cũ/mới |
| RC-04 | Sửa tăng/giảm amount khi kỳ có nhiều phiếu | Tính từ tập phiếu hiệu lực; không cộng lại đóng góp cũ |
| RC-05 | Đổi học sinh hoặc kỳ; lớp hiện tại khác lớp lịch sử | Gỡ đóng góp cũ và áp đóng góp mới nguyên tử; snapshot nhất quán |
| RC-06 | Sửa phiếu đã có refund/transfer/adjustment hoặc đã void | Phân tích invariant và phương án UX; không âm tiền/đứt liên kết |
| EX-01 | Tạo/sửa phiếu chi: amount/date/category/payee/content/note/method | Cùng ID, field ẩn còn, tổng chi tháng cũ/mới và category đúng |
| EX-02 | Hủy/hoàn tiền; refund so với operating expense | Không tính hai lần; nghiệp vụ và trạng thái được giữ riêng |
| WR-01 | Chưa liveReady, cache-only, thiếu capability, staging khóa | Chặn đúng; không optimistic success giả; draft giữ nguyên |
| WR-02 | Hai phiên sửa cùng version, hai phiếu cùng kỳ | Không lost update; conflict rõ; draft giữ nguyên |
| WR-03 | Double-click, retry sau timeout trước/sau commit | Cùng command giữ identity; một mutation/audit/version; read-back xác định kết quả |
| WR-04 | Lỗi transaction, reload tự động trong khi edit/save | Không partial write/read-after-write; modal và draft không reset |
| XS-01 | Save → read-back → reload → chuyển màn | Công nợ/phiếu/tổng quan/hồ sơ/báo cáo nhất quán cùng scope |
| UI-01 | Desktop/mobile, lọc tháng/lớp/search/status, empty/error/paging/export | Đủ hành động; tổng theo phạm vi rõ; không mất bộ lọc/draft |
| PF-01 | Cold/warm load, chuyển tab/lọc, save/reload | Số request/reads, thời gian, render/tính toán lặp có số đo |

Ưu tiên P0 sai/mất/trùng tiền hoặc ghi sai đối tượng/quyền; P1 sai công nợ/báo cáo, mất draft, stale data sau save; P2 UX/performance đã đo; P3 cải thiện nhỏ. Severity và độ chắc chắn là hai trường riêng.

## 7. Phân tích phương án sửa và lưu trực tiếp

Model review phải nhận được phương án cụ thể cho receipt và expense, bao gồm:

1. Field nào sửa được ở draft/confirmed/voided; kiểm tra quyền hiện có và quyền cần bổ sung, không suy ra từ quyền tạo.
2. Sửa metadata so với sửa amount/student/period/date: command nào dùng chung, field nào backend whitelist.
3. Transaction cần đọc document/query nào trước khi ghi; version guard nào bảo vệ phiếu và kỳ cũ/mới; giới hạn reads/writes thực tế.
4. Tính lại contribution bằng dữ liệu hiệu lực, bao gồm refund/adjustment chain. Phương án trường hợp đổi kỳ/học sinh đã có nghiệp vụ phụ thuộc.
5. Audit tự động bảo toàn trước/sau; người dùng không phải tạo bản lưu thủ công hoặc nhập lý do cho mọi sửa thông thường. Nếu cần lý do cho trường hợp đặc biệt, phải giải thích tác động nghiệp vụ và đề xuất UX tối thiểu.
6. Reports/summaries/cache có cập nhật nguyên tử được không; nếu dùng rebuild bất đồng bộ thì có trạng thái pending, retry idempotent và điểm xác nhận nhất quán rõ ràng.
7. Hệ quả với báo cáo lịch sử: báo cáo theo dữ liệu đã sửa hiện tại và báo cáo tại một mốc trước sửa khác nhau thế nào; cần revision/audit nào để tái dựng. Không tự tuyên bố audit hiện có đáp ứng.
8. Phạm vi file/contract/schema cần đổi, tương thích phiếu legacy, kế hoạch rollout/rollback và regression. Tách migration bắt buộc khỏi thay code nếu có.

Luồng đích: mở đúng phiếu, form điền sẵn, chỉnh field, bấm Lưu, backend xác nhận và read-back, UI cập nhật. Conflict/lỗi giữ form và draft. Hủy phiếu vẫn là action riêng. Không bắt người dùng void/reissue cho ca sửa thông thường.

## 8. Audit tối ưu

Đo tối thiểu cold/warm load và ba lượt thao tác lặp với cùng dataset, viewport và network profile; ghi raw samples, median, payload size, số callable/query và phạm vi tải. Chỉ ghi p95 khi số mẫu đủ và nêu số mẫu. Không suy ra Firestore billed reads từ request browser nếu chưa đo được.

Tìm reload toàn app lặp, tính toán công nợ lặp giữa màn, query không index/pagination, filter chạy sai scope và việc cache tạo stale totals. Đề xuất tối ưu kèm bằng chứng, lợi ích dự kiến, rủi ro invalidation và phương án đo sau sửa. Không đặt ngưỡng tốc độ tùy ý hoặc refactor file lớn chỉ vì kích thước.

## 9. Bộ hồ sơ bàn giao cho model cao hơn

Đường dẫn cố định: `docs/audits/finance-2026-10-03/`. Audit phải tạo đủ bốn file dưới đây; spec này không tạo báo cáo giả trước khi chạy.

### FINANCE_AUDIT_REPORT.md

Gồm baseline/time/environment, phạm vi đã chạy, bảng coverage, verdict theo khu vực, findings, mâu thuẫn spec, dữ liệu cần owner xác minh, phương án direct edit và thứ tự sửa. Mỗi finding dùng mẫu:

```markdown
### FI-001 — Tên vấn đề
- Severity: P0/P1/P2/P3
- Classification: reproduced / code-risk / data-review / UX / performance
- Confidence và status:
- Khu vực, action, case IDs:
- Điều kiện, fixture và bước tái hiện:
- Actual / expected và nguồn expected:
- Ảnh hưởng tiền, dữ liệu, quyền hoặc thao tác:
- File/function/dòng tại commit đã audit:
- Nguyên nhân đã chứng minh; giả thuyết còn lại:
- Evidence IDs và test commands/exit codes:
- Hướng sửa; file/contract bị ảnh hưởng:
- Regression và rủi ro:
- Quyết định cần model/owner chốt:
```

### FINANCE_FLOW_MAP.md

Inventory toàn action hiện có, sequence đọc/ghi, document dependencies, mapping field/status/quyền và formula catalog. Mỗi công thức nêu input, filter/status/time basis, consumers, source location và khác biệt quan sát. Đánh dấu asynchronous boundaries và invalidation. Sơ đồ ngắn hoặc bảng được dùng khi giúp lần theo luồng.

### FINANCE_AUDIT_EVIDENCE.json

JSON hợp lệ, có version và liên kết ngược tới findings/cases. Mẫu tối thiểu:

```json
{
  "schemaVersion": "finance-audit-evidence-v1",
  "auditId": "finance-2026-10-03",
  "baseline": {"runtimeRelease": "871b69e", "docsCommit": "eca040c", "auditedHead": "REQUIRED", "dirtyFiles": []},
  "startedAt": "REQUIRED_ISO", "completedAt": null,
  "environment": {"projectId": "REQUIRED", "mode": "emulator|staging|production-readonly", "asOf": "REQUIRED", "timezone": "Asia/Saigon"},
  "cases": [{"caseId": "RC-04", "status": "NOT_RUN", "findingIds": [], "fixtureId": null, "expectedSource": null, "assertions": [], "evidenceIds": [], "command": null, "exitCode": null}],
  "evidence": [{"id": "EV-001", "kind": "code|test|UI|Firestore|trace|measurement", "capturedAt": "REQUIRED", "sourceCommit": "REQUIRED", "path": "REQUIRED", "sha256": null, "redacted": true}],
  "parity": [], "measurements": [], "limitations": [], "cleanup": {"required": false, "verified": null}
}
```

Thay placeholder trước bàn giao. Assertion phải có expected/actual, pass boolean và nguồn độc lập; hai giá trị thiếu không được PASS. Tiền dùng integer VND, không dùng số đã làm tròn trên UI làm oracle. Snapshot before/after chứa field liên quan và unchanged checks. Lỗi ghi đủ code/message/stack đã loại secret. Artifact ignored phải có checksum và trích đoạn đã ẩn thông tin trong hồ sơ; chỉ dẫn tới file không được cung cấp là chưa đủ bằng chứng.

### FINANCE_REVIEW_PROMPT.md

Prompt sẵn để copy sang model cao hơn, liệt kê ba file đầu và các source cần đọc, baseline/quyết định owner, findings ưu tiên và giới hạn. Yêu cầu model:

- Kiểm tra nguồn expected và độ mạnh từng evidence; phản biện kết luận vượt quá coverage.
- Phân biệt lỗi code, dữ liệu, UX và chính sách cũ.
- Chọn phương án sửa trực tiếp cùng ID cho receipt/expense, kèm transaction/document map, audit/history và xử lý dependent refund/adjustment.
- Chốt mâu thuẫn overpayment/as-of/quyền còn mở; nêu lựa chọn cần owner quyết định.
- Trả implementation plan theo P0/P1, file/contract changes, test matrix và gate staging/production.
- Không triển khai code/deploy/correction khi nhiệm vụ chỉ là phân tích.

## 10. Tiêu chí hoàn tất audit

- Đủ bốn file, liên kết không hỏng, JSON parse được, findings liên kết với evidence/case và source commit.
- Inventory phủ Công nợ/Phiếu thu/Phiếu chi và điểm vào chéo màn; mọi case có status và mọi phần chưa chạy có lý do.
- Mỗi PASS có assertion thật; chưa chạy browser/read-back không được ghi UI/Firestore PASS.
- Có phân tích direct edit cụ thể cho cả thu/chi, các dependency và mâu thuẫn spec; có phương án giảm thao tác và measurement hiệu năng.
- Production chỉ đọc; nếu staging mutation được phép thì backup/cleanup/routing cuối có bằng chứng.
- Verdict phân biệt audit hoàn tất với app đạt nghiệp vụ và readiness để triển khai. Không dùng S6 lịch sử để tuyên bố mọi màn tài chính đồng bộ.
- Thay đổi tooling quan trọng chạy `npm.cmd run lint`, `npm.cmd run build` và test đúng phạm vi, ghi exit code; tài liệu thuần kiểm tra diff/link/JSON mà không cần chạy lại suite runtime.
