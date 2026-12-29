# NK Manager · Kiểm soát truy cập và ghi đồng thời · 12/2026

Phạm vi là mã trong checkout đang làm việc và dữ liệu giả lập. Đã kiểm kê các điểm vào trong `functions/src`, đối chiếu `firestore.rules`, Firebase client, adapter và test. Các CLI import, khôi phục và đối soát được tách khỏi HTTP. Không chạy CLI trên dữ liệu thật, không triển khai, không xác nhận IAM hoặc cấu hình production.

Theo ma trận NK, Manager giữ dữ liệu chính thức trên Firestore cho A02–A04, A06–A11 và B04. Điểm chấm Classroom chỉ trở thành điểm chính thức sau khi giáo viên xác nhận. Các thay đổi dùng lại command, transaction và collection hiện có.

## Kết quả theo mức ưu tiên

| Mức | Phạm vi | Xử lý và giới hạn |
|---|---|---|
| P0 | Truy cập dữ liệu | Chưa ghi nhận P0 qua các kiểm thử chính sách cục bộ. Giữ Rules chặn mọi ghi trực tiếp, mặc định từ chối đường dẫn khác. Thêm test quyền hồ sơ, đọc có giới hạn, dữ liệu riêng, sổ thu và điểm danh. |
| P1 | [Thu và hủy](../../functions/src/finance/service.ts) | Kiểm tra `expectedPeriodVersion` khi client gửi kể cả thu thường. Hai phiếu khác mã cùng dựa trên một phiên bản chỉ ghi được một. Chặn ghi đè phiếu thu/chi cũ thiếu trạng thái bằng lệnh tạo. Hủy vẫn kiểm tra quyền, phiên bản và lý do. Test đối chiếu tổng tháng, số dư, số phiếu và audit sau khi gửi lại. |
| P1 | [Lịch thuê](../../functions/src/rental/service.ts) | Tạo/sửa lịch đọc và ghi cùng `uniqueKeys/rentalSchedule` trong transaction để kiểm tra trùng lịch cả khi truy vấn rỗng. Khi tính lại hoặc kết thúc suất, đọc tổng tháng trong transaction trước khi ghi để tránh mất cập nhật từ suất khác. Thu/hủy kiểm tra phiên bản và giá trị tiền. |
| P1 | [Ghi buổi](../../functions/src/operations/service.ts) | Giữ khóa theo lịch và phiên bản buổi, tăng phiên bản từng dòng từ Firestore. Từ chối danh sách sai kiểu, trên 200 dòng hoặc thiếu danh sách khi đã có điểm danh. |
| P2 | [Cài đặt](../../functions/src/reports/service.ts) | Giới hạn trường và kiểu dữ liệu. Lệnh thiếu phiên bản được đối chiếu với phiên bản 0, tránh ghi đè cấu hình đã có phiên bản mới hơn. Hai người cùng tạo cấu hình thì chỉ một lệnh thành công. |
| P2 | [Đầu vào](../../functions/src/shared/writeValidation.ts) và [gửi lại](../../functions/src/shared/idempotency.ts) | Kiểm tra kiểu chuỗi của điện thoại, ngày lịch, giờ, mã tài liệu, tiền nguyên VND, điểm và UUID. Giữ bí danh từ client cũ. Từ chối dùng lại UUID với nội dung hoặc người gửi khác. Loại mã yêu cầu sai định dạng và tên hành động bị từ chối khỏi log sự kiện. |

## Ranh giới quyền

- **20 callable quản trị** gồm `systemGetCapabilities`, 6 hàm `student*`, 5 hàm `*Write` và 8 hàm `rental*`. Tất cả gọi `requireAdminActor` trước nghiệp vụ, kiểm tra UID, claim `appAccess`, vai trò owner/admin khớp hồ sơ active. Finance, reports, settings và Student 360 áp dụng thêm quyền theo thao tác hoặc lớp. Thuê phòng dùng chính sách owner/admin V1.
- **2 callable thi staging** là `getOnlineExamAccess` và `issueOnlineExamTicket`. Giữ cơ chế Google và liên kết giáo viên riêng. Cả 22 callable bật App Check ngoài emulator. **HTTP** `foundationHealth` là GET công khai chỉ trả thông tin dịch vụ. Sáu khai báo lịch chạy dùng ngữ cảnh hệ thống, gồm một tác vụ chỉ dành cho staging.
- **Rules** cho phép owner/admin đang hoạt động đọc các collection nghiệp vụ theo chính sách hiện tại, có giới hạn khi list. Admin chỉ đọc hồ sơ tài khoản của mình, owner được list tối đa 20. Không cho client truy cập audit, khóa, hồ sơ thuê riêng hay lịch sử nội bộ. Quyền đọc một document bao gồm cả các trường liên hệ. [Admin SDK không chịu Rules](https://firebase.google.com/docs/firestore/security/rules-conditions), nên kiểm tra schema ghi ở Functions. Không sửa Rules hoặc giao diện.

## Lưu ý vận hành

- **P1** Hai yêu cầu khác mã phiếu, khác UUID và không gửi phiên bản kỳ có thể là hai khoản thu hợp lệ. Giữ nghiệp vụ thu nhiều lần. Khi mất phản hồi, dùng lại UUID ban đầu và đối chiếu phiếu trước khi gửi mới. Khóa idempotency đặt hạn 7 ngày, chưa kiểm chứng cấu hình TTL thực tế.
- **P2** Khóa lịch dùng chung cho một phòng. Theo dõi độ trễ khi có nhiều người cùng sửa lịch. Chưa kiểm thử tải, chính sách IAM, App Check thiết bị thật hay xác nhận phạm vi PII theo từng chức danh. Nếu cần phân quyền từng trường, cần thống nhất lại chính sách đọc và cấu trúc tài liệu trước.

## Kiểm chứng

Chạy với Node 22 và Firebase Emulator Suite cục bộ. Lượt chạy đầy đủ dùng cổng riêng do cổng mặc định đang bận. Chỉ điều chỉnh địa chỉ emulator và mã dự án demo trong bản sao test tạm thời. Giữ nguyên cấu hình dự án và các điều kiện kiểm tra.

- Đạt `npm.cmd run lint`, `build`, `functions:build`, `test:domain`, `test:student360`, `test:firebase:reads`, `test:firebase:contracts` và các bước của `test:firebase:emulated`. Vite cảnh báo chunk trên 500 kB và Firestore được import cả tĩnh lẫn động.
- [Rules](../../tests/firebase/rules/firestore.rules.test.ts) và [HTTP](../../tests/firebase/integration/functions.integration.test.ts) đạt, bao gồm 20/20 callable quản trị trả 401 khi chưa đăng nhập và kiểm tra 403 với hồ sơ không hợp lệ. Hai callable thi chỉ kiểm tra bằng unit test, không phát vé thật.
- [Ghi đồng thời](../../tests/firebase/integration/writeGuards.cjs) đạt với hai người dùng giả lập gọi service đã biên dịch. Đối chiếu dữ liệu và audit sau khi ghi, kể cả hai suất thuê khác nhau cùng cập nhật một tháng. [Đối soát thu chi và thuê phòng](../../tests/firebase/integration/financeRentalEdges.cjs) đạt 5/5, khôi phục 8/8 tài liệu và tự động hóa tháng đều đạt.
- Đạt 9/9 bài bổ sung về lịch thuê, kết thúc suất, tài khoản học phí, hủy thu chi, chốt tiền, miễn thu, học phí ban đầu, đơn giá và quét kỳ. Riêng bài miễn thu đếm toàn bộ collection `payments`, nên phải chạy trên emulator trống để tránh tính cả phiếu từ bài trước.
- Lượt chạy đầu từng gặp timeout khóa, emulator đóng transaction và trả gRPC 3. Đã đưa kiểm tra phiên bản kỳ lên trước truy vấn phụ. Riêng test cho phép thử lại một lần với nguyên UUID khi gặp đúng lỗi đóng transaction này, vẫn yêu cầu một lần ghi và lỗi nghiệp vụ ở lệnh cạnh tranh. Không thêm retry ở client.
