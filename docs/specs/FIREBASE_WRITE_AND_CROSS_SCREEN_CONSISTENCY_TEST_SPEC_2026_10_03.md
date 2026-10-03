# Spec kiểm thử cơ chế ghi và đồng bộ chéo màn Firebase Admin

Ngày: 03/10/2026. Trạng thái: spec để triển khai kiểm thử; chưa phải báo cáo kết quả toàn app.

## 1. Mục tiêu và phạm vi

Mọi thao tác trên Firebase Admin phải ghi đúng dữ liệu, xử lý lỗi nhất quán và hiển thị kết quả thống nhất ở các màn cùng sử dụng dữ liệu đó. Firestore là source of truth; cache chỉ phục vụ hiển thị. Khác biệt nghiệp vụ giữa các domain được giữ nguyên.

Phạm vi: Đào tạo, Vận hành/điểm danh, Điểm số, Học phí/thu chi, Báo cáo/Cài đặt và Thuê phòng. Tổng quan là màn tiêu thụ dữ liệu và điểm vào thao tác, phải được kiểm thử chéo màn. Bao gồm desktop/mobile và các điểm mở cùng form từ nhiều màn.

Parent Portal, Online Exam, import Sheets và migration dữ liệu production ngoài phạm vi spec này. Spec không cho phép tự triển khai sửa code, deploy hay chạy mutation production. Từng thay đổi sau audit phải có phạm vi và regression riêng.

## 2. Baseline và bằng chứng đã có

- Baseline phát hành đầu ngày: [RELEASE_BASELINE_2026_10_03.md](../project/RELEASE_BASELINE_2026_10_03.md), code `facd779`, audit `008ad41`.
- Bản sửa gán giáo viên trong lớp đã deploy Hosting production trong phiên làm việc ngày 03/10: commit `219cfd8b64d005b0b24b47da3fb76581bb18f84e`; bundle `/assets/app-DDIyYpvn.js`; SHA-256 `56a464ad725d6def4abeaa3f4d7e56da56be7b548c2a2d39e0ae7f8a4c2029e8`.
- Pilot lớp 10B trên staging: đổi từ `GV0002` sang `GV0001`, version 2 → 3, request `8889cc78-71c9-4206-8825-59e704c8e097`, audit SUCCESS; khôi phục `GV0002`, version 3 → 4, request `b63a7fa5-7c3b-44c1-9dea-5a3cebf6e961`, audit SUCCESS. Đây là bằng chứng cho hai thao tác cụ thể, chưa chứng minh toàn bộ flow lỗi hoặc đồng bộ chéo màn.
- Cuối pilot, staging khóa ghi 7/7 domain; candidate QA đạt. Phải đọc lại trạng thái runtime trước đợt kiểm thử mới, không dùng trạng thái này như hằng số.

## 3. Source map cần kiểm tra

| Nhóm | Frontend | Tầng ghi/backend |
| --- | --- | --- |
| Học sinh, lớp, giáo viên | `App.tsx`, modal tương ứng, `useDomains.ts` | `adminWriteBridge.ts`, `trainingWrite`, training service |
| Buổi học/điểm danh | `OperationsTab.tsx`, `ModalDiary.tsx`, `useDomains.ts` | `operationsWrite`, operations service |
| Học phí/thu chi | Các form Finance, `useDomains.ts` | `financeWrite`, finance service và monthly tuition service |
| Điểm số | `ScoresTab.tsx`, `useScores.ts` | scores bridge, `scoresWrite`, scores service |
| Báo cáo/Cài đặt | `App.tsx`, `SettingsTab.tsx`, `ReportsTab.tsx` | reports bridge, `reportsWrite`, reports service |
| Thuê phòng | `RoomRentalTab.tsx`, `useRoomRental.ts` | `rentalStagingBridge.ts`, rental repository/service |
| Đọc và liên kết chéo màn | `adminDataBridge.ts`, `useAppData.ts`, `measures.ts`, domain loaders | Firestore collections/subcollections và snapshot báo cáo |

Audit phải lập danh sách mọi action có thể đi tới từ UI, ghi rõ điểm vào, mapper, guard, callable, document đích, refresh/cache và màn tiêu thụ. Action chỉ tồn tại trong backend phải đánh dấu backend-only; action UI không có backend tương ứng là FAIL.

## 4. Chuẩn hành vi chung

### 4.1. Quyền và nguồn dữ liệu

- Chỉ mở ghi khi phiên hiện tại đã tải live snapshot hợp lệ, có quyền theo action và routing cho phép. Cache-only không được mở ghi.
- Backend phải kiểm tra Auth, App Check theo cấu hình môi trường, quyền và routing độc lập với UI.
- Khóa toàn cục, khóa domain, pilot hết hạn và thiếu capability phải từ chối ghi; không phát sinh mutation nghiệp vụ.
- Phiên đã mở trước khi thay đổi quyền/routing cũng phải bị backend từ chối. UI trình bày lỗi rõ và tải lại trạng thái phù hợp.
- Không fallback runtime sang GAS/Sheets/Vercel khi Firebase lỗi.

### 4.2. Command và concurrency

- Một thao tác logic có một `requestId` ổn định. Retry/replay sau timeout phải dùng cùng ID và cùng payload; thao tác mới có ID mới.
- Hợp đồng semantic gồm action, requestId, payload, version khi áp dụng và reason khi nghiệp vụ yêu cầu. Rental được phép giữ wire contract riêng đã định nghĩa; phải có bảng mapping và cùng bảo đảm an toàn.
- Cập nhật bản ghi versioned phải gửi version đã đọc. Tạo mới kiểm tra collision/duplicate theo contract. Không ép mọi thao tác tạo/rebuild phải có `expectedVersion`.
- Lệnh ghi nhiều bản ghi phải có điều kiện concurrency theo contract và tính nguyên tử phù hợp; nêu rõ aggregate/version nào được bảo vệ. Ngoại lệ chưa có guard phải được báo cáo, không tự ghi N/A.
- Replay cùng ID/payload trả kết quả cũ, không tạo thêm tác động. Cùng ID nhưng payload/actor/action khác phải bị từ chối theo contract.

### 4.3. Mapping và bảo toàn dữ liệu

- Kiểm tra từ input UI → payload → document Firestore → dữ liệu đọc lại → tên/giá trị hiển thị.
- Liên kết ưu tiên ID canonical (`teacherId`, studentId, classId, periodId…). Tên chỉ là nhãn hoặc fallback legacy theo helper hiện có; tên/ID không được lệch sau lựa chọn mới.
- Sửa một trường phải giữ nguyên các trường ngoài phạm vi, kể cả trường không có control trong form. Chỉ bỏ qua metadata cập nhật/version và thay đổi dẫn xuất đã được liệt kê trước ca test.
- Kiểm tra null, rỗng, số 0, số điện thoại bắt đầu bằng 0, tiếng Việt và ngày bằng helper chuẩn. Không dùng `||` làm mất giá trị 0/rỗng có ý nghĩa.
- Snapshot lịch sử được giữ theo nghiệp vụ; thay đổi phân công hiện tại không tự viết lại lịch sử.

### 4.4. Trạng thái lưu, lỗi và read-back

- Optimistic update là tùy chọn. Nếu có, phải phân biệt đang lưu với dữ liệu đã xác nhận.
- Chỉ báo thành công sau phản hồi backend xác nhận đúng entity/kết quả. Không đóng form do promise resolve khi bên trong đã bắt lỗi ghi.
- Khi lỗi/conflict: giữ nội dung người dùng nhập, không báo thành công, không tự retry ghi đè. Dữ liệu hiển thị optimistic phải được đối soát lại với Firestore.
- Trong QA, mỗi ca thành công phải read-back trực tiếp Firestore và kiểm tra UI sau reload ở phiên độc lập. Read-back không được lấy từ localStorage hoặc optimistic state.
- Trong runtime, sau ghi phải có đường đối soát dữ liệu canonical: response có dữ liệu/version đủ dùng hoặc reload từ Firestore. Nếu reload lỗi sau khi ghi thành công, thông báo dữ liệu chưa cập nhật; không tuyên bố ghi thất bại và khuyến khích tạo lệnh mới gây trùng.
- Timeout sau commit là trạng thái kết quả chưa rõ; cần reconcile/replay cùng requestId để xác định kết quả trước khi cho retry.

### 4.5. Audit và quan sát lỗi

- Ghi thành công có audit truy được actor, action, entity, requestId, thời điểm và result. Version trước/sau, changedFields/hash áp dụng theo contract từng action.
- ChangedFields hiện có thể là danh sách field được ghi hoặc tên aggregate, chưa chắc là diff thực. QA phải tự diff trước/sau; không dùng audit SUCCESS hay changedFields làm bằng chứng duy nhất cho mapping đúng.
- Lỗi bị từ chối phải có mã lỗi/bằng chứng callable hoặc log thích hợp, và dữ liệu/version không đổi. Không mặc định mọi lỗi có audit FAILED: audit dùng chung hiện tạo SUCCESS trong transaction; kiểm tra failure observability riêng.
- Replay không tạo thêm audit thành công nghiệp vụ cho cùng một tác động. Số lượng log kỹ thuật có thể khác số lượng mutation.
- Bằng chứng chỉ giữ dữ liệu tối thiểu, che thông tin cá nhân; không lưu token, khóa hoặc credential.

## 5. Ma trận thao tác

Mỗi action bên dưới cần ca thành công, read-back/bảo toàn field, lỗi input, guard quyền/routing, replay và kiểm tra chéo màn. Update versioned thêm conflict. Lifecycle/đa bản ghi thêm kiểm tra nguyên tử và lịch sử. Tên action phải xác nhận lại từ code ở commit chạy test.

| Mã | Nhóm action | Kỳ vọng nghiệp vụ cần kiểm tra |
| --- | --- | --- |
| TR-01 | saveStudent: tạo/sửa | ID, phone string, ngày, lớp ban đầu; không đổi lớp qua sửa hồ sơ |
| TR-02 | saveClass: tạo/sửa | Teacher ID/name, lịch, cơ sở, học phí; giữ trường ẩn |
| TR-03 | saveTeacher: tạo/sửa | ID, trạng thái, phone, mức tiền và field hồ sơ |
| TR-04 | transferStudents | Đóng/mở enrollment đúng ngày; roster hiện tại/lịch sử đúng; không chuyển một phần nếu contract nguyên tử |
| TR-05 | deactivateStudent/Teacher/Class | Điều kiện ngừng/bế giảng; lịch sử còn truy được; chặn khi còn liên kết đang hoạt động |
| OP-01 | saveLesson: tạo/sửa | Lesson ID, ngày/ca/giáo viên; attendance và nội dung lưu cùng nghiệp vụ |
| OP-02 | voidLesson | Trạng thái hủy, lý do, lịch sử; tổng hợp loại đúng buổi hủy |
| OP-03 | Leave request actions được UI expose | Quyền, trạng thái, ngày và liên kết; action UI/backend khớp |
| SC-01 | saveAssessment | Roster, lớp/ngày, teacher ID, trọng số và trạng thái |
| SC-02 | saveScores/finalize | Điểm 0, vắng/miễn, roster, số thiếu; chốt đúng version |
| SC-03 | reopenAssessment/voidAssessment/syncAssessmentRoster | State transition, reason, lịch sử điểm và roster không mất |
| FI-01 | saveTuitionAgreement | Mức cá nhân, ngày hiệu lực, ngày neo; không fallback 600.000đ thành nợ |
| FI-02 | ensureTuitionPeriod/adjustTuitionPeriod | Khoảng ngày, tháng nghiệp vụ, amountDue, create idempotent và quyền điều chỉnh |
| FI-03 | savePayment: tạo/cập nhật được phép | Period ID, ngày thu, tiền nhập, trả một phần/nhiều phiếu/nộp bổ sung; số dư đúng |
| FI-04 | voidPayment | Quyền, lý do, status; số dư và sổ tiền được đối soát đúng |
| FI-05 | saveExpense/voidExpense | Draft/confirmed/voided, quyền xác nhận, tiền/ngày/nội dung |
| FI-06 | saveAdjustment/reverseAdjustment | Điều chỉnh/hoàn/đảo theo contract; không tính hai lần, giữ chuỗi lịch sử |
| FI-07 | reconcileFinance | Kết quả đối soát, không làm mất/chuyển sai dữ liệu nguồn |
| RP-01 | saveAppSettings | Quyền settings.manage, version và field ngoài phạm vi giữ nguyên |
| RP-02 | rebuildMonthlySummaries/rebuildTuitionMonthlySnapshot | Quyền reports.rebuild, kỳ đúng, nguồn/thời điểm; snapshot khớp dữ liệu cùng phạm vi |
| RR-01 | Tạo/sửa slot, rebuildPeriods | Lịch thuê/giá, kỳ dẫn xuất, retry giữa hai bước không tạo trùng |
| RR-02 | collectPeriod/voidPayment và lifecycle UI expose | Version, quyền, tiền đã thu/số dư, audit và lịch sử |

Một hàng gộp nhiều action không được chỉ chạy một action rồi PASS cả hàng. Report phải tách ca theo action và từng điểm vào UI khác biệt.

## 6. Bộ ca chung và tiêu chí đạt

| Mã | Cách kiểm tra | PASS |
| --- | --- | --- |
| C01 | Lưu giá trị mới khác giá trị ban đầu | Response đúng entity; Firestore đúng trường, version theo contract |
| C02 | Diff toàn document trước/sau | Không mất/đổi field ngoài danh sách được phép |
| C03 | Reload và mở phiên B đã đăng nhập | Giá trị canonical đúng, không lấy optimistic/cache làm bằng chứng |
| C04 | Hai phiên đọc version v; A ghi; B ghi từ v | B bị conflict, không ghi đè A; form B giữ nội dung |
| C05 | Global/domain lock, pilot hết hạn, thiếu quyền | UI và backend chặn; documents/version không đổi |
| C06 | Chỉ có cache hoặc live load thất bại | Không mở ghi; không fallback nguồn khác |
| C07 | Double-click khi đang lưu | Một tác động nghiệp vụ; số tiền/bản ghi/version không tăng hai lần |
| C08 | Replay cùng requestId/payload; đổi payload giữ ID | Replay không thêm tác động; payload khác bị từ chối |
| C09 | Ngắt phản hồi sau commit rồi retry | Xác định đã ghi bằng reconcile/replay; không tạo lệnh trùng |
| C10 | Input không hợp lệ, callable lỗi, conflict | Không toast thành công/đóng form sai; giữ draft; optimistic được đối soát |
| C11 | Backend thành công nhưng reload thất bại | Phân biệt ghi thành công và dữ liệu hiển thị chưa cập nhật; không ghi lại tự động |
| C12 | Đọc audit và lỗi theo request | Đủ liên kết, đúng version khi áp dụng; tác động đúng một lần |
| C13 | Mở cùng thao tác từ shortcut/detail/bảng, desktop/mobile | Cùng payload semantic, guard, dữ liệu sau ghi và hành vi lỗi |

C04 không áp dụng nguyên xi cho create/rebuild; thay bằng ca collision, snapshot/input thay đổi hoặc concurrency đa bản ghi theo contract. N/A phải có lý do và ca thay thế được reviewer chấp nhận.

## 7. Đồng bộ chéo màn

So sánh phải cùng mốc thời gian, filter, trạng thái và phạm vi. Không ép các bộ đếm có định nghĩa khác nhau bằng nhau.

| Mã | Thay đổi nguồn | Màn/đối tượng cần đối chiếu |
| --- | --- | --- |
| X01 | Đổi giáo viên của lớp | Lớp học, danh sách lớp của Giáo viên, phân công lịch tương lai; lesson lịch sử giữ giáo viên đã dạy |
| X02 | Chuyển lớp/nghỉ học | Học sinh, sĩ số lớp, roster theo ngày, lịch sử điểm danh/điểm; enrollment không chồng sai |
| X03 | Ghi/sửa/hủy buổi học | Lịch dạy, nhật ký/điểm danh, Tổng quan, thống kê vận hành; buổi hủy loại theo nghiệp vụ |
| X04 | Lưu/chốt/mở lại khảo sát | Bài khảo sát, Sổ điểm, chi tiết học sinh/lớp và Báo cáo cùng roster/status |
| X05 | Tạo thỏa thuận/kỳ, thu/hủy/điều chỉnh | Học phí, lịch sử phiếu, Học sinh/Lớp/Giáo viên, Tổng quan, sổ thu chi; không cộng trùng cycle cũ với kỳ tháng |
| X06 | Phiếu thu ngày khác tháng nghiệp vụ | Báo cáo tiền theo ngày thu; học phí theo kỳ đã gán, không ép hai tổng khác phạm vi bằng nhau |
| X07 | Rebuild báo cáo | Snapshot khớp nguồn tại thời điểm rebuild, hiển thị nguồn/thời điểm; snapshot cũ không giả làm dữ liệu live |
| X08 | Settings | Các màn dùng setting nhận giá trị mới sau refresh; setting gợi ý không sửa ngược dữ liệu lịch sử |
| X09 | Thu/hủy tiền thuê | Kỳ thuê, lịch sử thu và báo cáo có hợp đồng bao gồm thuê phòng; nếu báo cáo không bao gồm thì ghi rõ phạm vi |

Mỗi màn ghi rõ cơ chế cập nhật: local state, reload sau ghi, auto refresh, manual refresh hoặc rebuild snapshot. Đo thời gian thực tế và khai báo giới hạn tối đa trước chạy; màn cần thao tác refresh phải thể hiện rõ. Không dùng từ “đồng bộ” mà không có điều kiện/thời điểm cụ thể.

## 8. Trình tự thực hiện

1. Chốt commit/code, artifact, project, role và routing; tạo Source Map, danh sách action, field được phép thay đổi và ma trận coverage.
2. Chạy contract/domain/Functions tests hiện có. Bổ sung test hành vi còn thiếu ở mapper/guard/retry; không chỉ test backend bypass UI mapper.
3. Chạy emulator cho conflict, role/rules, replay, timeout, create collision, lỗi giữa các bước và transaction nhiều bản ghi bằng fixtures tách biệt. App Check emulator không thay thế smoke App Check thật trên staging.
4. Build/verify staging artifact; đọc trạng thái routing; snapshot các fixture trước test. Dùng fixtures QA riêng. Ca đảo/void tài chính dùng lifecycle đúng nghiệp vụ, không hard-delete để làm sạch lịch sử.
5. Mở pilot theo runbook, chạy UI success/read-back và kiểm thử chéo màn. Thực hiện lock/expired/stale-session tests theo cửa sổ riêng, rồi khôi phục routing; không để pilot hết hạn giữa cleanup.
6. Khôi phục mọi thay đổi tạm, read-back/diff xác nhận cleanup. Khóa staging và đọc lại routing thực; nếu cleanup lỗi, khóa ghi, ghi rõ residue và xử lý trước khi chốt PASS.
7. Lập báo cáo coverage, findings, bằng chứng và quyết định đạt/chưa đạt. Production chỉ smoke đọc nếu đã được đưa vào phạm vi; write tests chạy emulator/staging.

Lệnh tham khảo theo repo: `npm.cmd run test:domain`, `npm.cmd run test:firebase:contracts`, `npm.cmd run test:firebase:local`. Khi sửa code bắt buộc `npm.cmd run lint` và `npm.cmd run build`. Chạy pilot/lock theo [runbook](../project/FIREBASE_STANDALONE_RUNBOOK.md); safe-deploy theo release policy, không fallback CLI thủ công.

## 9. Bằng chứng và báo cáo

Mỗi test case lưu: testRunId, caseId, commit/artifact hash, environment/project, role đã che danh tính, action/điểm vào UI, entity/document paths, preconditions, requestId, version trước/sau, fields kỳ vọng, diff thực tế, response/error code, audit/log reference, read-back timestamp, ảnh UI khi cần, cross-screen filters/refresh/thời gian, cleanup và kết quả.

Kết quả dùng `PASS`, `FAIL`, `NOT_TESTED`, `BLOCKED`, `N/A`. Không gom BLOCKED/NOT_TESTED thành PASS. Report lưu dưới `docs/audits/`; artifact chi tiết dưới `output/consistency/<testRunId>/` theo ignore policy. Có bảng action × case và bảng liên kết chéo màn × bằng chứng.

Findings hiện cần xác minh, chưa phải kết luận đã kiểm thử:

- Bridge Admin tạo UUID mỗi lần invoke: cần C08/C09 end-to-end chứng minh retry giữ ID.
- `withSave` có thể bắt lỗi và resolve; các form đóng bằng `.then(...)` cần C10 chứng minh không đóng sai khi ghi lỗi.
- Form lớp giữ object edit trong state; cần C02 kiểm tra field ẩn và C10/C11 kiểm tra reset khi chuyển trạng thái saving.
- Contract version/cache/refresh của Scores và Rental riêng: cần đối chiếu semantic và readiness theo phiên.
- Audit SUCCESS chưa chứng minh field được chọn đã lưu đúng; cần direct diff/read-back.

## 10. Điều kiện hoàn tất

- Có inventory đầy đủ action/điểm vào UI, mapping source và concurrency contract; mọi ca bắt buộc đã PASS hoặc N/A có lý do/ca thay thế.
- Không còn lỗi sai tiền, mất/trùng dữ liệu, ghi vượt quyền/khóa, overwrite do conflict, mapping ID/name sai hoặc báo thành công giả.
- Các liên kết chéo màn đạt trong cùng phạm vi; khác biệt snapshot/filter được giải thích bằng bằng chứng.
- Cleanup xác minh, routing cuối khóa và không có residue nghiệp vụ chưa xử lý.
- Có báo cáo kết quả tại đúng commit/artifact, hạn chế còn lại và backlog riêng. Test backend đạt nhưng UI chưa kiểm thử không đủ chốt toàn app đồng bộ.
- Việc đạt spec không bao gồm sửa 7 học sinh thiếu thỏa thuận/12 kỳ cần rà soát trong baseline; các dữ liệu đó cần audit và quyết định nghiệp vụ riêng.
