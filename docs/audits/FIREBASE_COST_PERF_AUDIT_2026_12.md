# NK Manager · Chi phí Firestore và tải dữ liệu Admin · 12/2026

## Kết luận

Sau vòng 2, ở 5× với cache điểm danh hợp lệ, bước từ Tổng quan sang chi tiết giảm từ **3.230 xuống 915 truy vấn con** cho học phí. Giữ đủ kỳ, lịch sử có điều chỉnh và kết quả công nợ. Attention giới hạn 500 cặp lớp–học sinh trong yêu cầu đọc tuần hiện tại. Sĩ số 575 không tự động làm vượt ngưỡng.

Bản sửa giữ lại điểm danh ngoài tháng đã xác thực, giới hạn đọc đồng thời, tái sử dụng đăng ký khi chốt tuần, thu hẹp nguồn khi thử lại/xuất báo cáo và bỏ một cặp ghi tiến độ. Không đổi UI, DTO, quyền truy cập, cách tính điểm/công nợ, cơ chế optimistic update, Rules, index hay lịch chạy. Không chạy trên dữ liệu thật, không deploy.

**Phạm vi bằng chứng.** Checkout Firebase Standalone tại HEAD `43fe78c` có thay đổi chưa commit và có tệp đang được sửa song song. [Handoff](../project/AI_HANDOFF_CURRENT.md) ghi nhận bản Hosting ở worktree khác. Các số dưới đây đo mã local, không xác nhận cấu hình production. Riêng checkout này dùng localStorage cho `attendanceCache.ts`, còn handoff mô tả IndexedDB ở nhánh phát hành. Handoff ngày 17/12 ghi nhận hai job Student 360 tạm dừng. Phân tích scheduler bên dưới áp dụng khi chạy, chi phí không tự phát sinh từ khai báo mã nguồn.

Theo [kiến trúc](https://docs.google.com/document/d/1rZVGHCBSVfEU0QKHHPTUQPUxpxy5JfiH/edit) và [ma trận NK](https://docs.google.com/document/d/1UOh-FNJclDXE08kHJO3tB2_Qn_HT2oBL/edit), Manager giữ bản chính trên Firestore cho A02–A04, A06–A11 và B04. Student 360/Attention giao A06–A09, A11 và B05. F04 dùng kết quả giáo viên duyệt. Điểm chấm ở Classroom không tự trở thành điểm chính thức. Dùng lại cache theo tài khoản, phiên bản buổi, kiểm tra quyền trong transaction, quy tắc 6C và bộ tổng hợp hiện hữu.

## Vòng 2 — Tối ưu truy vấn con học phí

**Nguyên nhân.** Trong `adminDataBridge.ts`, `readAdminSnapshot` đọc `periods` theo từng học sinh rồi gọi `history.load` cho từng kỳ. Trước sửa, `screen` luôn đọc `adjustments`, kể cả ngay sau Tổng quan. Tại 5× có 575 danh sách kỳ và 2.655 danh sách điều chỉnh. Mỗi danh sách vừa một trang trong fixture. Giới hạn 24 truy vấn đồng thời chỉ điều tiết tốc độ gửi.

**Kết quả trên fixture cục bộ.** Đếm trang truy vấn con ở lần mở chi tiết, gồm cả trang rỗng. Cache điểm danh đầy đủ và hợp lệ, không phát sinh trang điểm danh. Cột tài liệu gồm cả collection gốc. Đơn vị 1× có 115 học sinh.

| Quy mô | Trang kỳ giữ nguyên | Trang điều chỉnh trước → sau | Tổng trang con trước → sau | Bớt trang con | Tài liệu trả về trước → sau |
|---|---:|---:|---:|---:|---:|
| 1× | 115 | 531 → 68 | 646 → 183 | 463 (71,7%) | 2.066 → 2.066 |
| 3× | 345 | 1.593 → 204 | 1.938 → 549 | 1.389 (71,7%) | 6.198 → 6.198 |
| 5× | 575 | 2.655 → 340 | 3.230 → 915 | 2.315 (71,7%) | 10.330 → 10.330 |

Đã chạy `npm.cmd run test:firebase:reads` trước và sau sửa. `adminReadSession.test.ts` tái tạo mốc trước bằng phiên mới có cùng cache điểm danh và chưa có dấu học phí. Đo sau khi chuyển trực tiếp và khi có một lần tự làm mới xen giữa. Kiểm tra toàn bộ snapshot với đường đọc đủ, đối chiếu từng dòng công nợ toàn kỳ, tháng 8 và tháng 12/2026. Mức giảm đến từ các trang rỗng. Tỷ lệ 71,7% chỉ áp dụng cho số trang con trên fixture, không dùng để dự báo hóa đơn, RPC hay độ trễ mạng.

**Thời gian xử lý chi tiết trong Chromium.** Chạy lại `tests/firebase/adminReadBench.ts`, chế độ `scopedPersisted`, Chromium headless 151.0.7922.34, 1366×900, chặn mạng, bỏ một lượt làm nóng và lấy 30 mẫu. Đơn vị ms, p50 / p95. Cột trước lấy từ vòng 1.

| Quy mô | Trước | Sau |
|---|---:|---:|
| 1× | 28,4 / 33,5 | 22,4 / 26,0 |
| 3× | 88,6 / 131,6 | 64,9 / 83,2 |
| 5× | 139,4 / 199,7 | 131,1 / 229,4 |

p95 ở 5× tăng trong lần đo này. Máy cũng đang chạy kiểm thử khác. Hai đợt không kiểm soát cùng tải máy, chưa thể kết luận về tốc độ mở màn hình thực tế.

Đo bổ sung sau khi tắt emulator, dùng cùng Chromium và `sample` trong `adminReadFixture.ts`. Mỗi cặp dùng chung fixture và cache điểm danh, đổi thứ tự hai lần đọc sau mỗi cặp. Đối chứng mở chi tiết trong phiên mới, bản tối ưu mở trong phiên vừa đọc Tổng quan. Chỉ tính thời gian gọi `sample` cho chi tiết, kiểm tra số trang và so JSON với bản đầy đủ ngoài thời gian đo. Bỏ cặp làm nóng, lấy 30 cặp mỗi quy mô. Cả hai đường chạy trên mã vòng 2.

| Quy mô | Chưa có dấu học phí (p50 / p95, ms) | Có dấu từ Tổng quan (p50 / p95, ms) |
|---|---:|---:|
| 1× | 17,7 / 27,8 | 14,9 / 26,0 |
| 3× | 60,9 / 82,7 | 50,2 / 69,5 |
| 5× | 133,7 / 171,0 | 104,7 / 155,4 |

**Điều kiện an toàn (Manager A08–A09).** Firestore giữ dữ liệu chính thức. Rules hiện cho đọc từng đường dẫn con với trang tối đa 100. Không mở rộng quyền cho `collectionGroup`. Các luồng ghi chuẩn trong `monthlyTuition.ts`, `rateSettings.ts` và `service.ts` tăng phiên bản kỳ cùng giao dịch khi tạo điều chỉnh. Không dựa vào phiên bản tài khoản để bỏ đọc danh sách kỳ.

- `adminReadSession.ts` báo phạm vi Tổng quan cho `tuitionHistory.ts`. Chỉ sau lượt Tổng quan thành công mới dùng dấu lịch sử rỗng khi vào chi tiết trong cùng phiên tài khoản. Luôn đọc lại từng danh sách kỳ từ máy chủ và kiểm tra lại điều kiện 6C, mã học sinh, mã kỳ, phiên bản, thời điểm cập nhật, ngày bắt đầu và số tiền gốc. Không lưu dòng tài chính trong cache này hay ghi dấu xuống đĩa.
- Kỳ v1–v2 đủ điều kiện dùng suy luận 6C. Từ v3 phải có kết quả đọc rỗng đã xác minh. Tổng điều chỉnh bằng 0 vẫn có thể gồm hai dòng trái dấu, ảnh hưởng công nợ giữa hai ngày hiệu lực. Kỳ mới, thay đổi, thiếu dấu hoặc từng có lịch sử đều đọc lại. Lỗi tải và reset hủy dấu. Đọc tay, sau ghi, kết nối lại, thử lại và khi hiện tab vẫn kiểm tra đầy đủ. Nếu phát hiện lịch sử bất thường ở v1–v2, tắt lối tắt trong phiên.
- Giới hạn còn lại là thao tác ngoài hợp đồng sửa riêng tài liệu con mà không cập nhật kỳ cha. Khi nghi ngờ, làm mới thủ công để đọc lại toàn bộ. Hoàn tác bằng cách bỏ việc chuyển dấu từ Tổng quan sang chi tiết, không cần di trú dữ liệu.

**Attention (A06–A09, A11, B05).** `useBoard` nhận các dòng có tín hiệu cần hỗ trợ từ `list(...).attention`. Giới hạn 500 tính trên mảng đầu vào trước khi loại trùng, chỉ ở `read` tuần hiện tại. Các hồ sơ đang mở hoặc còn hẹn có thể được bổ sung sau đó. Đọc tuần đã chốt và chốt tuần dùng nguồn riêng. Các nhóm 100 hồ sơ, 30 mã đăng ký và 8 lượt xử lý không thay thế giới hạn đầu vào.

Giữ ngưỡng 500. Vượt ngưỡng, callable trả HTTP 400 với `ATTENTION_CANDIDATE_LIMIT`, giới hạn và số lượng nhận được trước khi đối soát hay ghi hồ sơ. Không cắt danh sách. UI hiện có vẫn cảnh báo dữ liệu có thể cũ. Mỗi lần đọc tuần hiện tại có thể ghi `attentionCases` và lấy lại các hồ sơ còn mở. Chia yêu cầu ở client dễ lặp xử lý hoặc chỉ ghi thành công một phần. Nếu thường xuyên vượt ngưỡng, cần thiết kế phân trang phía máy chủ tách phần đối soát có ghi khỏi việc đọc các trang nhất quán, giữ kiểm tra quyền lớp và quyền tài chính.

**Kiểm chứng vòng 2.** Node 22.24.0, Java 21, project giả lập `demo-nk-local`. `tests/firebase/integration/functions.integration.test.ts` xác nhận với 500 mã khác nhau, hồ sơ có tín hiệu ở vị trí cuối vẫn xuất hiện. Với 501 và 575, kiểm tra HTTP 400 và đúng nội dung lỗi có cấu trúc. Đây là kiểm tra giới hạn đầu vào, chỉ một hồ sơ có dữ liệu nghiệp vụ trong 500 ứng viên.

Đạt `npm.cmd run lint`, `npm.cmd run build`, `npm.cmd --prefix functions run lint`, `test:offline` (32/32, benchmark đọc và 22/22 Functions), `test:domain`, `test:student360`, `test:audit:health` (14/14) và `test:firebase:local` (Functions build, contracts, Rules, tích hợp, phục hồi và các ca biên). Không deploy. Chưa đo tải thật hoặc kiểm chứng hóa đơn.

Chạy thêm 10/10 kịch bản đạt trên Firestore Emulator riêng, tách dữ liệu giữa các ca. Gồm sáu ca học phí (`rateSettings`, `initialTuition`, `tuitionPeriodSweep`, `collectionSettlement`, `periodCollectionDecision`, `voidCashSummary`), `tuitionAccountReview`, `phase3Red`, `endSlot` và `rentalScheduleIntegrity`.

## Đo số đọc (vòng 1)

Một đơn vị 1× có 115 học sinh, 569 buổi gồm 568 buổi chưa hủy, 531 kỳ và 68 dòng điều chỉnh. 3× và 5× nhân cả số lớp, học sinh và buổi. `sample` gọi bộ chuyển đổi thật với dữ liệu giả ở bộ nhớ. Mỗi cặp dưới đây là **số trang truy vấn con / số tài liệu trả về toàn bộ**. Không tính `settings/app` vì fixture trả null trực tiếp. Các trang rỗng vẫn được đếm.

| Lần tải | 1× | 3× | 5× |
|---|---:|---:|---:|
| Đọc đủ, tắt tối ưu | 1.214 / 6.555 | 3.642 / 19.665 | 6.070 / 32.775 |
| Khởi động đầy đủ, bật 6C, cache trống | 751 / 6.555 | 2.253 / 19.665 | 3.755 / 32.775 |
| Tổng quan giới hạn tháng, cache trống | 194 / 2.154 | 582 / 6.462 | 970 / 10.770 |
| Tổng quan giới hạn tháng, cache đủ | 183 / 2.066 | 549 / 6.198 | 915 / 10.330 |
| Chi tiết sau Tổng quan, cache đủ, trước sửa | 1.203 / 6.467 | 3.609 / 19.401 | 6.015 / 32.335 |
| Chi tiết cùng điều kiện, sau sửa | 646 / 2.066 | 1.938 / 6.198 | 3.230 / 10.330 |

- Lần mở chi tiết 1× giảm 557 trang con và 4.401 tài liệu trả về (68,1%). 5× giảm 2.785 trang con và 22.005 tài liệu. Trước sửa đã đo trực tiếp bằng fixture, sau sửa còn đối chiếu với đường đi không có cache ngoài tháng. Dữ liệu chi tiết bằng deep equality với lần đọc đầy đủ. Nếu một phiên bản buổi thay đổi, chỉ đọc lại một danh sách.
- Kết quả này chỉ áp dụng khi `VITE_ADMIN_READ_MODE=scoped`, đã có cache điểm danh hợp lệ nhưng Tổng quan vẫn khởi động theo tháng. `useAppData` mặc định tải đủ và dùng lại điểm danh khi đã có UID. Snapshot UI đầy đủ cũng có thể bỏ qua bước theo tháng. Ở 1×, F5 tải đủ với cache đã giảm 6.555 xuống 2.066 từ trước. Không cộng lại lợi ích 6D.
- Theo [6C](NK_MANAGER_FIREBASE_READS_6C_2026_12_14.md), số đọc Query Explain riêng lịch sử điều chỉnh là 141 khi mở và 71 khi tự làm mới trên dữ liệu tháng 12. Fixture không tái tạo phân bố phiên bản đó. Không ngoại suy các số cũ thành chi phí hiện tại.
- [Cách tính phí Firestore](https://firebase.google.com/docs/firestore/pricing) tính tối thiểu một lượt đọc cho truy vấn rỗng. Số trang, tài liệu, RPC và hóa đơn là bốn đại lượng khác nhau. Cần tính thêm lượt đọc do Rules, index phù hợp, retry, listener thay đổi hoặc nối lại. `getAll` giảm số chuyến mạng, `select` giảm dung lượng truyền. Cả hai vẫn có thể đọc cùng số tài liệu. Không coi `shared` trong telemetry là số lượt được miễn phí.

## Xử lý dữ liệu trong Chromium (vòng 1)

Chạy `tests/firebase/adminReadBench.ts` với esbuild trong bộ nhớ, Playwright Chromium headless 151.0.7922.34, viewport 1366×900, chặn mạng, bỏ một lượt làm nóng và lấy 30 mẫu mỗi ô. Đơn vị ms, p50 / p95. Mở gồm khởi tạo session, sao chép fixture, chuyển đổi và tạo JSON. Chi tiết là bước dựng lại snapshot đầy đủ. Không đo Auth, mạng Firestore, gắn kết React, LCP hoặc thiết bị thật.

| Bước | 1× | 3× | 5× |
|---|---:|---:|---:|
| Mở đủ, tắt tối ưu | 49,8 / 58,6 | 143,7 / 167,9 | 249,4 / 320,4 |
| Mở đủ, bật 6C | 44,2 / 49,9 | 135,7 / 160,9 | 223,6 / 267,7 |
| Mở Tổng quan, cache trống | 22,3 / 28,3 | 68,8 / 79,1 | 119,3 / 166,1 |
| Mở Tổng quan, nạp cache đủ | 26,5 / 32,8 | 83,5 / 113,2 | 138,2 / 156,5 |
| Chi tiết sau Tổng quan, cache ban đầu trống | 40,8 / 47,3 | 128,3 / 145,8 | 202,8 / 238,2 |
| Chi tiết sau Tổng quan, cache ban đầu đủ | 28,4 / 33,5 | 88,6 / 131,6 | 139,4 / 199,7 |

Đây là so sánh các chế độ trên cùng mã sau sửa. Việc parse cache trước làm tăng p50 mở Tổng quan 18,9 ms ở 5×. Bước chi tiết giảm 63,4 ms. Dữ liệu tổng hợp có ít trường hơn hồ sơ thật. `attendanceCache.ts` giới hạn 2.500.000 đơn vị độ dài chuỗi JSON, TTL 7 ngày và bỏ bản lưu khi quá giới hạn. Khi quota trình duyệt, TTL hay số trường thực khác fixture, lợi ích này có thể mất. Tải lạnh 5× vẫn có nguy cơ gây khựng do tạo JSON và xử lý tập lớn trên luồng chính.

## Phát hiện và thay đổi theo luồng (vòng 1)

### Admin, điểm danh và thuê phòng

| Vị trí | Chi phí và xử lý |
|---|---|
| `src/data/adapters/firebase/adminDataBridge.ts` – `readAdminSnapshot` | Mỗi lượt vẫn quét 14 collection gốc và đọc `settings/app`. Trang 20 cho đối soát, 50 cho snapshot/tổng hợp, còn lại 100. Phân trang giới hạn mỗi yêu cầu, tổng vẫn tăng theo lịch sử. Kích thước chia hết cho số dòng/trang tạo thêm trang cuối rỗng. Bộ lọc tháng chỉ hoãn điểm danh con. Không bỏ học sinh ngừng học hoặc kỳ cũ vì còn kiểm tra toàn vẹn và công nợ. |
| `adminDataBridge.ts` – đọc con | Một danh sách kỳ/học sinh, một lịch sử/kỳ không qua được 6C và một danh sách điểm danh/buổi chưa hủy bị trượt cache. Thay việc gửi đồng thời không giới hạn bằng hai hàng đợi chạy song song, tối đa 24 cho kỳ và điều chỉnh, 32 cho điểm danh. `loadFirebaseAdminScores` vẫn tải assessments, enrollments và một scores/bài, tối đa 24 đồng thời. Giữ thứ tự kết quả và dừng phát thêm ở cả hai hàng đợi khi một nhóm lỗi, các yêu cầu đã gửi vẫn có thể hoàn tất. Đây là giới hạn tải, không làm giảm số tài liệu của lượt lạnh thành công. |
| `adminReadSession.ts`, `attendanceCache.ts` | Trước sửa, lượt theo tháng thay toàn bộ map bằng các buổi đã hiện. Nay chỉ chuyển tiếp bản ngoài tháng có dấu phiên bản còn khớp, không đưa vào DTO Tổng quan. Phiên bản, updatedAt, ngày, trạng thái hoặc số lượng thay đổi thì đọc lại. Các lượt manual/online vẫn xác minh từ server. Không nới khóa project/UID/môi trường, TTL hay điều kiện ghi cache. |
| Listener | Chỉ thấy `onSnapshot` ở `readCollectionPages` trong adapter. Chế độ scoped ghim tới 80 trang của 6 collection khi tab hiện, đồng thời dùng `getDocsFromServer`. `finish` bỏ trang không dùng, `reset` dừng khi lỗi, unmount, offline hoặc ẩn tab qua `useAppData`. Đã chặn ghim sau finish, chống callback lỗi đồng bộ và finish lặp. Không thấy listener Firestore còn sống vô hạn trong luồng này. Listener ghim vẫn có thể tính phí khi dữ liệu thay đổi. Tự làm mới 5 phút và cooldown khi hiện lại 2 phút vẫn có thể gây nhiều lượt đọc. |
| `tuitionHistory.ts` | Chỉ bỏ qua v1–v2 đủ điều kiện hoặc tái dùng kết quả rỗng đã xác minh khi interval. Screen, sau lưu, tải tay, nối lại vẫn duyệt lịch sử. Không suy từ tổng bằng 0 vì điều chỉnh trái dấu có thể triệt tiêu. Không thay cache tài chính. |
| `adminWriteBridge.ts` | Ghi qua callable có requestId. Xác minh chứng từ và kỳ cũ/mới, đọc lịch sử sau quyết định khoản thu, kiểm tra review, có thể tiếp nối bằng reload toàn bộ. Readback mức phí/học sinh trước kia tuần tự theo số thay đổi. Nay chạy từng nhóm tối đa 8, kiểm đủ trường từ server, chưa xác minh thì vẫn báo lỗi. Không bỏ các bước bảo vệ sau ghi. |
| `src/data/cache/rentalCache.ts`, `useRoomRental.ts` | Cache local tối đa sáu khóa tháng, không tự tạo truy vấn hay listener. TTL hai phút chỉ bỏ qua fetch ở đường GAS. Firebase dùng bản hiển thị ban đầu và gom yêu cầu đang chạy theo tháng, force có thể nối thêm lần tải sau ghi. Không dùng TTL để che dữ liệu mới từ server. |

### Student 360 và Attention

- `studentHistory.ts` kiểm tra tài khoản, quyền lớp và đăng ký trong transaction. Đọc toàn bộ events **của học sinh** cùng monthlyReports theo studentId. Đã chạy hai truy vấn độc lập song song trong transaction chỉ đọc, chọn đúng trường nguồn để tránh kéo cả nội dung phiếu. Vẫn trả đủ timeline, giữ lọc tài chính, ghi chú riêng và ngày. Add ghi event + audit, thêm cập nhật học sinh khi đổi mục tiêu. Request trùng được kiểm tra trước ghi.
- `attentionSettings.ts` chỉ đọc cấu hình và quyền cần thiết, lưu current + version để giữ lịch sử. `attentionWorkflow.ts` cần danh sách người có thể nhận việc. Đã lọc tài khoản active, lấy riêng trường cần và lập map quyền. Còn quét grants, attentionCases, danh sách tuần và các dòng của tuần đã chọn trước lọc. Chế độ không chọn tuần chỉ lấy ID các tuần. Xem tuần cũ dùng lại manifest đã tải.
- `attentionSources.ts` và `sourceReads.ts` thay hai lần gọi/hồ sơ bằng getAll tối đa 100 học sinh và truy vấn đăng ký theo 30 mã duy nhất. Chốt tuần tận dụng chính snapshot đăng ký trong transaction, kể cả rỗng. Không loại đăng ký lớp khác trước khi kiểm tra trùng. Lưu hỗ trợ dùng lại học sinh đã đọc. Cache buổi/lớp, mức phí theo agreementId và hoàn/đảo chỉ có hiệu lực trong lần chạy transaction đó.
- Với 115 / 345 / 575 mã duy nhất, kiểm thử helper đếm 2 / 4 / 6 getAll và 4 / 12 / 20 truy vấn đăng ký, thay cho 115 / 345 / 575 lần mỗi loại. Khi chốt tuần, số truy vấn đăng ký **bổ sung** bằng 0. Chỉ số 575 kiểm tra helper, không giả định callable nhận 575 ứng viên.
- CC01 còn lấy lịch sử lớp rồi lọc ngày và đọc từng dấu điểm danh theo cặp học sinh–buổi, nay getAll nhóm 100 và chọn trường. HP01 còn kỳ theo học sinh, payments theo học sinh, lịch sử theo kỳ đủ điều kiện và danh sách hoàn/đảo toàn hệ thống một lần nếu cần. Nên đo trước khi thêm cửa sổ ngày vì chuỗi vắng liên tiếp và số dư tại ngày chốt cần đúng lịch sử.
- Đọc Attention hiện tại có thể ghi cases nếu hash thay đổi. Save tạo case, event và audit. Chốt tuần tạo manifest cùng các dòng trong một giao dịch nguyên tử. Chưa tách giao dịch vì có thể làm lộ tuần đang ghi dở. Nếu số buổi mỗi lớp và số học sinh cùng tăng 5 lần, số cặp có thể tăng 25 lần. Nguy cơ tranh chấp và quá thời gian cao hơn dự báo tuyến tính.

### Monthly Drafts và Automation

- `monthlyDrafts.ts` vẫn cần tên, đăng ký, các buổi của tháng báo cáo và tháng trước, mỗi buổi hợp lệ một danh sách điểm danh và mỗi học sinh một truy vấn praise. Có thể đọc nhiều praise cũ, lọc ngày trong bộ nhớ. Các lượt toàn trường hoặc chỉ theo lớp vẫn lấy roster và học sinh toàn cục để phát hiện thiếu đăng ký. Nay chỉ lấy các trường dùng, chạy hai nguồn gốc song song. Đọc cá nhân sử dụng getAll theo ID thay vì từng lần get. Vẫn phân biệt thiếu dữ liệu với lỗi đọc.
- Retry trong `monthlyAutomation.ts` và xuất nhiều phiếu trong `reportActions.ts` chỉ lấy hồ sơ/đăng ký của học sinh được chọn, giữ các lớp liên quan để bảo toàn cảnh báo. Khi nhóm tối đa 30 mã, lọc điểm danh theo trường studentId như đường đọc danh sách, không suy từ ID tài liệu. Retry vẫn lọc khóa tháng/lớp/học sinh cuối cùng. Lỗi cấp lần chạy thiếu mã vẫn dùng đường dự phòng. Truy vấn buổi theo ngày còn bao gồm các lớp khác trước bước lọc.
- `monthlyPublication.ts` và `reportActions.ts` dùng lại quyền đã đọc trong **cùng giao dịch**. Đọc phiếu và các bản xuất tối đa 100 tài liệu mỗi nhóm. Xuất 200 phiếu thay 200 lần đọc version nối tiếp bằng 2 getAll, vẫn kiểm revision, fingerprint, phê duyệt và đúng thứ tự yêu cầu. Lịch sử versions vẫn đọc toàn bộ khi được yêu cầu. Lưu/duyệt/gửi tiếp tục ghi phiếu, receipt, audit và khi cần bản duyệt hoặc trạng thái gửi.
- `monthlyAutomation.ts` giữ 5 phiếu song song, khóa 10 phút. Phiếu đủ điều kiện vẫn đọc routing và phiếu hiện có trong transaction riêng. Bản trùng, đã duyệt hoặc đã gửi được bảo vệ. Mỗi phiếu, kể cả giữ nguyên, vẫn ghi một item phục vụ điều tra lỗi. Hai bản tiến độ run và period nay cùng một batch, bỏ cập nhật lặp cuối ngay trước giao dịch kết thúc. Không bỏ audit hoặc kiểm tra khóa ghi.
- Với N phiếu và K = ceil(N/5), lượt hoàn tất bình thường giảm **2 lần ghi**. Riêng tiến độ giảm từ 2 × (1 + K) lần ghi và từng ấy commit xuống 2K lần ghi trong K commit. 575 phiếu tương ứng 232 → 230 ghi, 232 → 115 commit. Ngoài ra còn 2 ghi lúc bắt đầu, có thể thêm 1 receipt, N item, số phiếu thực sự tạo/cập nhật và 3 ghi kết thúc. Đây là đếm từ mã, chưa trừ hoặc cộng trường hợp lỗi và retry. Scheduler không truyền requestId nên tái phát cùng lịch vẫn có thể tạo run, item và audit mới.

### Học phí, vận hành và các đường ít dùng

| Nguồn trong Functions | Phát hiện và quyết định |
|---|---|
| `finance/initialTuition.ts`, `rateSettings.ts` | Bốn kiểm tra có dữ liệu lịch sử chỉ cần limit(1). Preview/save trước kia lấy toàn bộ agreements ngay cả khi đổi phí cho một học sinh. Nay truy vấn theo tối đa 30 mã/nhóm, chuyển lớp dùng lại agreements trong giao dịch. Kỳ và phiếu của mỗi em đọc song song, kiểm tra xung đột đường dẫn tạo mới qua getAll nhóm 100. Giữ dữ liệu đầy đủ cho previewToken, không bỏ điều chỉnh tương lai. Còn quét students khi chọn lớp để giữ fallback currentClassId/classId, đọc lịch sử từng kỳ tương lai. Chặn trên 60 học sinh active và trên 350 thay đổi. |
| `finance/service.ts` | Đảo hoàn tiền cho kỳ tháng không còn đọc account và toàn bộ cycles legacy. Đối soát vẫn quét payments, financeAdjustments, tuitionAccounts cùng các nhóm cycles, periods, adjustments trong một giao dịch. Đã lập map chu kỳ theo học sinh một lần, giảm bước CPU từ tích số tài khoản và chu kỳ về tổng hai tập. Ghi phiếu còn cập nhật kỳ, lịch sử sửa, tổng hợp tháng, idempotency và audit theo nghiệp vụ. `monthlySummaries` cùng tháng dễ tranh chấp khi ghi đồng thời. |
| `finance/tuitionPeriodSweep.ts` | Trang 100 học sinh active, xử lý tuần tự một transaction/em. Đọc lại routing, học sinh và lớp để kiểm tra trạng thái tại thời điểm ghi. Giới hạn 101 agreements và 121 periods để phát hiện vượt 100/120, kiểm tra mốc thời gian và kỳ chồng. Không cache qua giao dịch. Chưa song song hóa ghi học phí thật. |
| `finance/monthlyTuition.ts`, `tuitionAccountReview.ts`, `tuitionCycles.ts` | Quyết định kỳ cần kiểm tra receipts và có thể cả adjustments. Review dùng toàn bộ kỳ, agreements, payments của em để so khóa. Đường legacy lấy cả cycles và attendance theo studentId, sau đó getAll các buổi có mặt. Có thể tốn nhiều cho học sinh học lâu năm. Không lấy số dư hiện tại thay lịch sử tại ngày chốt. |
| `operations/service.ts` | Ghi buổi đọc attendance cũ limit(201), chặn nếu đã có trên 200. Mỗi lần lưu set lại mọi điểm danh được gửi, xóa mục bị bỏ, ghi buổi, occurrence và health issue, cộng audit và idempotency. Với A mục gửi và D mục xóa, đường lưu bình thường ghi A + 5 và xóa D. Không bỏ ghi từng dòng vì sẽ đổi version, updatedAt/By và cách xác minh buổi. |
| Thuê phòng | Đối chiếu thêm `rental/service.ts` để giải thích chi phí cache. getRentalMonth đọc 4 danh sách giới hạn 20/20/50/10, rồi scheduleRules riêng từng suất (tối đa 20). Rebuild và đối soát cũng duyệt rules từng suất. Khi tăng dữ liệu cần kiểm tra cả nguy cơ thiếu dòng ở ngưỡng limit, không tự thay phân trang hoặc DTO. |
| CLI ngoại tuyến | `finance/migrationCli.ts` còn đọc review từng account. `monthlyTuitionCutoverCli.ts` có quét nguồn và đọc từng tài liệu ở nhánh xác minh. Có lô đọc 100, ghi 400 trong tooling. Đây là chi phí khi chạy import, không cộng vào mở trang. Không chạy import trong audit. |

## Chỉ mục, giới hạn và rủi ro 3–5×

**Đối chiếu tĩnh** với `firestore.indexes.json` và các truy vấn đang gọi. Chưa phát hiện chỉ mục tổng hợp bắt buộc bị thiếu trong phạm vi. Chưa xác nhận chỉ mục đang active ở Firebase thật. Emulator không xác nhận đủ chỉ mục trên môi trường đích.

| Mẫu truy vấn | Kết luận |
|---|---|
| tuitionAgreements(studentId, status), payments(studentId, tuitionPeriodId) | Đã khai báo composite COLLECTION tăng dần cho từng cặp. |
| collectionGroup attendance.studentId và scheduleRules.weekday | Có override COLLECTION_GROUP tăng dần. Các group scan đối soát không thêm bộ lọc. |
| payments(studentId, tuitionCycleId) | Chưa có composite riêng. Hai điều kiện bằng có thể dùng [index merging](https://firebase.google.com/docs/firestore/query-data/index-overview). Đo Query Explain nếu đường legacy còn nóng. |
| status + orderBy(documentId()) của sweep, orderBy(documentId()) của adapter, businessDate với hai cận trên cùng trường, các truy vấn bằng hoặc in trên một trường | Dựa trên index một trường mặc định và thứ tự ID. [Giới hạn truy vấn](https://firebase.google.com/docs/firestore/query-data/queries) cho phép tối đa 30 nhánh sau chuẩn hóa. Mỗi lô mới chỉ có một điều kiện in và tối đa 30 mã, xử lý danh sách rỗng riêng. |
| Thu hẹp thêm theo lớp và ngày hoặc loại sự kiện và ngày | Nếu đổi truy vấn cần kiểm tra composite lessonSessions(classId, businessDate) và events(kind, date) tại scope tương ứng. Phải giữ thứ tự chứng cứ, dữ liệu thiếu ngày và tính tương thích fingerprint. Chưa tạo index dự phòng để tránh tăng chi phí ghi. |

`functions/src/index.ts` và `shared/contracts.ts` đặt vùng `asia-southeast1`, mặc định 256 MiB, 30 giây, tối đa 10 instance. Không đặt riêng concurrency. Chưa xác minh vị trí database thật. Không tăng tài nguyên khi chưa có số liệu bộ nhớ và thời gian thực.

| Nhóm | RAM / timeout server | Rủi ro |
|---|---|---|
| studentHistory, studentAttentionSettings, financeWrite, operationsWrite | 256 MiB / 30 s | `src/firebase/callable.ts` mặc định 20 s. Đối soát toàn hệ thống, đổi mức phí cả lớp hoặc tải lịch sử dài có thể quá hạn ở client trước. |
| studentAttentionWorkflow, studentMonthlyDrafts, studentReportAction | 256 MiB / 300 s | Client 180 s. Attention xử lý nhóm 8 hồ sơ. Monthly nhóm 10 truy vấn buổi hoặc praise, xuất tối đa 200. Dữ liệu 3–5× có thể đội bộ nhớ và kéo dài transaction. |
| studentMonthlyRun, studentMonthlyAutoDrafts | 512 MiB / 540 s | Client chạy tay 300 s. Với 575 phiếu có 115 lượt nhóm 5. Bỏ qua tải nguồn, trung bình hơn 2,61 s/nhóm sẽ vượt hạn client. Scheduler tối đa 1 instance, retry 2. |
| studentAttentionWeekly | 256 MiB / 540 s | Tối đa 1 instance, retry 2. Chốt tuần nguyên tử bị giới hạn transaction trước hạn function. |
| tuitionPeriodSweep, tuitionMonthEndSnapshot | 256 MiB / 540 s và 512 MiB / 300 s | Sweep tối đa 1 instance, retry 1. Với 575 em active, ngân sách dưới 0,94 s/em kể cả chi phí phân trang. Month-end retry 2. |

[Giới hạn Firestore](https://firebase.google.com/docs/firestore/quotas) gồm transaction tối đa 270 s, hết hạn nếu nhàn rỗi 60 s, tài liệu tối đa 1 MiB. Cần theo dõi kích thước mảng episodes, errors lặp trong latest/run, audit chứa attendance và biên bản đối soát. [Timeout phía client](https://firebase.google.com/docs/functions/manage-functions) độc lập với server. Nếu phía gọi hết hạn, cần đọc lại trạng thái/requestId trước khi gửi lệnh mới.

## Kiểm chứng và hoàn tác (vòng 1)

- **Kết quả cuối ngày 29/12/2026, tất cả bộ kiểm thử đã chạy đều đạt.** `npm.cmd run test:firebase:local` kết thúc với mã 0 trên Node 22.24.0, Java 21 và project giả lập `demo-nk-local`. Lệnh chuẩn chạy từ đầu đến cuối với thư mục tạm riêng sau khi các cổng mặc định trống. Các lần thử trước bị ngắt kết nối hoặc hết thời gian khởi động emulator.
- Đã qua Rules, tích hợp adapter, callable, xác thực ghi và gửi lại yêu cầu, chốt tuần, quyền xem lịch sử, duyệt và xuất báo cáo, thử lại đúng phiếu lỗi, sửa đồng thời và phục hồi thuê phòng 8/8. Nhóm 5 ca tài chính và thuê phòng cuối lệnh đạt 5/5, không bỏ qua ca nào. Đây là kiểm chứng cục bộ, chưa nghiệm thu phát hành.
- `npm.cmd --prefix functions run lint` và `npm.cmd run test:firebase:contracts` đạt, gồm cả `npm.cmd --prefix functions test`. Bộ contract lần đầu dừng ở ca lịch thuê vừa được thêm song song. Đã chạy lại nguyên bộ sau khi logic thuê phòng trong workspace được cập nhật.
- Firestore Emulator riêng đạt 7 kịch bản `training/monthlyAutomation`, `finance/rateSettings`, `finance/initialTuition`, `finance/tuitionPeriodSweep`, `finance/collectionSettlement`, `finance/periodCollectionDecision` và `finance/voidCashSummary`. Các ca đếm toàn collection cần dữ liệu riêng. Lần đầu dùng chung project giả lập làm lẫn học sinh, phiếu thu và audit giữa fixture. Đã chạy lại các ca đó trong project hoặc tiến trình sạch, không đổi kỳ vọng.
- Đã qua `npm.cmd run lint`, `npm.cmd run build`, `npm.cmd run functions:build`, `npm.cmd run test:firebase:reads`, `npm.cmd run test:student360`, `npm.cmd run test:domain` và `tsx tests/firebase/tuitionHistory.test.ts`. Vite còn cảnh báo trộn import tĩnh/động Firestore và hai chunk lớn khoảng 1.139 kB và 675 kB trước gzip, tương ứng 322 kB và 175 kB sau gzip. Cần đo tải trang đầu trên thiết bị thật trước khi cân nhắc tách bundle.
- `tests/firebase/adminReadSession.test.ts` kiểm tra tải 1×/3×/5×, thứ tự snapshot, cache ngoài tháng, thay phiên bản, refresh thủ công, lỗi, giới hạn đồng thời, listener và số nhóm đọc học sinh. `functions/src/training/monthlyAutomation.emulator.ts` bổ sung so nguồn retry với toàn bộ, kiểm tra item, số đếm, thứ tự xuất và từ chối bản cũ.
- Hoàn tác bằng cách khôi phục riêng các thay đổi hiệu năng trong adapter và Functions từ bản trước khi đưa lên môi trường đích. Không cần chuyển đổi dữ liệu hay hạ phiên bản cache. Tránh reset toàn workspace có thay đổi song song. Có thể dùng cấu hình baseline sẵn có để so đường đọc đầy đủ trong bản thử.
- Trước phát hành, đối chiếu đúng worktree phát hành. Đo Query Explain và p95 thực trên môi trường được phép cho thao tác tải lạnh, F5, mở chi tiết, chốt tuần, retry một phiếu và đối soát. Theo dõi số lần retry transaction, RAM đỉnh và các ngưỡng 500 ứng viên, 200 phiếu xuất, 350 thay đổi phí. Chưa kiểm chứng tải thật 3–5×, chi phí tiền hoặc độ trễ người dùng cuối.
