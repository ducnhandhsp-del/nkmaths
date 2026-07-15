# Firebase Source Baseline Spec

**Decision ID:** `FB-B-BASELINE-001`

**Baseline commit:** `e18c5da`

**Mục đích:** Khóa nguồn, contract, dữ liệu và bất biến nghiệp vụ hiện tại trước khi thiết kế mapping Firebase

## 1. Phạm vi

Tài liệu này mô tả hệ thống đang chạy, không mô tả schema Firestore đích. Đây là nguồn để:

- chứng minh migration không bỏ sót sheet/action;
- xác định dữ liệu gốc và dữ liệu dẫn xuất;
- xây snapshot, transform và reconciliation;
- viết contract tests giữ nguyên hành vi production;
- phân biệt dữ liệu active, legacy và dormant.

Không thuộc phạm vi:

- thay đổi công thức nghiệp vụ;
- sửa dữ liệu production;
- loại bỏ sheet legacy;
- thiết kế UI mới;
- tạo Firebase project.

## 2. Nguồn chuẩn hiện tại

| Nguồn | Vai trò | Mức ưu tiên |
|---|---|---:|
| `apps-script/Code.gs` | Backend contract và logic production | 1 |
| Google Sheets production | Dữ liệu production | 1 |
| `src/types.ts` | Kiểu dữ liệu frontend | 2 |
| `src/useAppData.ts` | Main read/transform/cache | 2 |
| `src/useDomains.ts` | CRUD core domains | 2 |
| `src/useScores.ts` | Scores v2 contract | 2 |
| `src/useRoomRental.ts` | Rental V5 contract | 2 |
| `docs/specs/*` | Quyết định nghiệp vụ đã duyệt | 3 |
| LocalStorage | Cache hiển thị | Không phải source of truth |

Khi code và tài liệu mâu thuẫn, migration phải dừng để lập decision record. Không tự chọn phía thuận tiện hơn.

## 3. Bản đồ dữ liệu Sheets

### 3.1 Sheet active bắt buộc

| Sheet | Khóa | Miền | Ghi chú |
|---|---|---|---|
| `Config` | `Key` | Settings/security | Chứa cấu hình runtime legacy |
| `HocSinh` | `MaHS` | Training | Dữ liệu học sinh và liên hệ |
| `GiaoVien` | `MaGV` | Training | Giáo viên, đơn giá và trạng thái |
| `LopHoc` | `MaLop` | Training | Lớp, lịch cố định, học phí mặc định |
| `DangKyLop` | `MaDangKy` | Enrollment | Lịch sử học sinh thuộc lớp |
| `BuoiHoc` | `MaBuoi` | Operations | Buổi học/nhật ký |
| `DiemDanh` | `MaDiemDanh` | Operations | Một dòng theo buổi + học sinh |
| `BaiKiemTra` | `MaBaiKT` | Scores | Bài kiểm tra và trạng thái chốt |
| `KetQuaDiem` | `MaKetQua` | Scores | Một dòng theo bài + học sinh |
| `HocPhi` | `MaPhieuThu` | Finance | Phiếu thu học phí |
| `ChiPhi` | `MaPhieuChi` | Finance | Phiếu chi |
| `NghiHoc` | `MaNghi` | Operations | Yêu cầu/nghỉ học legacy |
| `NhatKyHeThong` | `LogId` | Audit | Audit legacy dạng text |
| `TP_Suat` | `MaSuatThue` | Rental | Suất thuê cố định |
| `TP_Ky` | `MaKyThueThang` | Rental | Kỳ tháng theo suất |
| `TP_Thu` | `MaThuThue` | Rental | Phiếu thu thuê phòng |
| `BangGiaThuePhong` | `MaBangGia` | Rental | 60.000/70.000 |

### 3.2 Sheet rental legacy/compatibility

| Sheet | Trạng thái tại baseline | Migration policy |
|---|---|---|
| `KhachThuePhong` | Legacy | Chỉ đọc khi mapping nếu còn reference |
| `LichThuePhongSeries` | Legacy | Không dùng làm nguồn UI V5 |
| `KyThuePhong` | Legacy chu kỳ cũ | Giữ lịch sử; không cộng số dư V5 |
| `LichThuePhong` | Legacy session rows | V5 không tải/trả về; chỉ dùng đối soát lịch sử nếu cần |
| `TP_DieuChinh` | Có schema nhưng không thuộc UI V5 hiện hành | Không tự migrate thành tiền nếu chưa có mapping được duyệt |

Không xóa các sheet legacy trong Gate B hoặc pilot. Mỗi sheet phải được snapshot dù không import vào collection active.

## 4. Header canonical tại baseline

### 4.1 Training

```text
HocSinh:
MaHS, HoTen, NgaySinh, CoSo, Khoi, Truong,
TenPhuHuynh, SDTPhuHuynh, SDTHocSinh, DiaChi,
HocLucToan, MucTieu, CanHoTro, TrangThai,
NgayBatDau, NgayKetThuc, LyDoNghi,
FacebookURL, GhiChu, CreatedAt, UpdatedAt

GiaoVien:
MaGV, HoTen, SDT, Email, TrangThai, ChuyenMon,
DonGiaMoiBuoi, LuongCoBan, PhuCap,
GhiChu, CreatedAt, UpdatedAt

LopHoc:
MaLop, TenLop, NamHoc, Khoi, CoSo, MaGV,
TrangThai, HocPhiMacDinh, Buoi1, Buoi2, Buoi3,
NgayBatDau, NgayKetThuc, GhiChu, CreatedAt, UpdatedAt

DangKyLop:
MaDangKy, MaHS, MaLop, NgayVao, NgayRa,
TrangThai, GhiChu, CreatedAt, UpdatedAt
```

### 4.2 Operations và Scores

```text
BuoiHoc:
MaBuoi, Ngay, MaLop, CaDay, MaGV,
TrangThai, LoaiBuoiHoc, NoiDung, BaiTapVeNha, GhiChuGV,
CreatedAt, UpdatedAt

DiemDanh:
MaDiemDanh, MaBuoi, MaHS, TrangThai,
LoaiDiemDanh, GhiChu, UpdatedAt

BaiKiemTra:
MaBaiKT, TenBaiKT, MaLop, MaBuoi, NgayKiemTra,
LoaiBaiKT, ChuyenDe, DiemToiDa, TrongSo, MaGV,
TrangThai, GhiChu, CreatedAt, UpdatedAt

KetQuaDiem:
MaKetQua, MaBaiKT, MaHS, Diem, TrangThai, NhanXet,
CreatedAt, UpdatedAt
```

### 4.3 Finance

```text
HocPhi:
MaPhieuThu, NgayThu, MaHS, MaLop,
ThangHP, NamHP, SoTien, HinhThuc,
NguoiNop, NguoiThu, TrangThai, GhiChu,
CreatedAt, UpdatedAt

ChiPhi:
MaPhieuChi, NgayChi, NguoiChi, HangMuc,
SoTien, NoiDung, MaLop, MaGV,
TrangThai, GhiChu, CreatedAt, UpdatedAt
```

### 4.4 Rental V5

```text
TP_Suat:
MaSuatThue, TenSuat, MaKhachThue, NguoiThue, SDTNguoiThue,
Phong, NgayBatDau, NgayKetThuc, QuyTacTuan, SoBuoiTuan,
DonGiaBuoi, TrangThai, GhiChu, CreatedAt, UpdatedAt

TP_Ky:
MaKyThueThang, MaSuatThue, TenSuat, TuNgay, DenNgay,
SoBuoiKeHoach, SoBuoiDaDienRa, SoBuoiNghi, SoBuoiBu,
DonGiaBuoi, TamTinh, PhaiThu, DaThu, ConNo,
TrangThai, NgayDenHan, ClosedAt, GhiChu, CreatedAt, UpdatedAt

TP_Thu:
MaThuThue, MaKyThueThang, MaSuatThue, NgayThu, SoTien,
LoaiGiaoDich, HinhThuc, GhiChu, CreatedAt, UpdatedAt

BangGiaThuePhong:
MaBangGia, TenBangGia, DonGia, ThoiLuongPhut, DieuHoa,
TrangThai, ThuTu, GhiChu, CreatedAt, UpdatedAt
```

## 5. GAS action surface

### 5.1 Public action

```text
lookupStudentPortal
```

Đây là action anonymous duy nhất. Nó phải khớp cả mã học sinh và số điện thoại phụ huynh, trả lỗi chung và payload tối thiểu.

### 5.2 Protected reads

```text
getData
getScores
getRoomRental
```

### 5.3 Protected commands

```text
saveHS, updateHS, transferStudents, deleteHS
saveClass, updateClass, deleteClass
saveTeacher, updateTeacher, deleteTeacher
saveDiary, updateDiary, deleteDiary
saveLeave, updateLeave, deleteLeave
saveAssessment, updateAssessment, deleteAssessment
saveScores, reopenAssessment
savePayment, updatePayment, deletePayment
saveExpense, updateExpense, deleteExpense
saveRentalSlot, updateRentalSlot, saveRentalMonthlyPayment
repairCoreIntegrity
setupSheets
```

`setupSheets` và `repairCoreIntegrity` là maintenance commands, không được expose trong UI Firebase V1.

### 5.4 Dormant frontend mismatch

Frontend còn handler `saveMaterial`, `updateMaterial`, `deleteMaterial`; GAS baseline không expose các action này. Học liệu không thuộc sản phẩm hiện tại nên:

- không thiết kế Firebase collection/action cho Materials trong V1;
- không thêm GAS action chỉ để làm contract cân bằng;
- nếu Học liệu quay lại, phải mở domain decision riêng.

## 6. Contract baseline

### 6.1 Main data

`getData` trả tối thiểu:

```text
hs, uCls, py, ex, logs, tv, summary, integrity
```

Frontend hiện cache response đã transform trong LocalStorage và tự reload theo network/visibility/interval.

### 6.2 Scores

Contract bắt buộc:

```text
contractVersion = scores-v2
assessments[]
scores[]
enrollments[]
rosters: assessmentId -> studentId[]
versions: assessmentId -> fingerprint
```

Mutation gửi `expectedUpdatedAt`, `expectedVersion`, và khi ghi điểm có `expectedStudentIds`. Backend phải từ chối `SCORE_CONFLICT` hoặc `ROSTER_CHANGED` trước khi ghi.

### 6.3 Rental

Contract bắt buộc:

```text
contractVersion = 5.0-calendar-month
month
slots[]
monthlyPeriods[]
payments[]
pricePlans[]
performance.storedSessions = 0
```

Rental UI không phụ thuộc danh sách 40 ca lịch sử. Kỳ tháng và số buổi được tính từ suất + lịch cố định.

## 7. Bất biến nghiệp vụ phải giữ

### 7.1 Student và enrollment

- `MaHS`, `MaLop`, `MaGV` là chuỗi ổn định.
- Số điện thoại giữ chuỗi và số 0 đầu.
- Học sinh inactive phải có ngày kết thúc đáng tin cậy.
- Một học sinh không có enrollment chồng lấn.
- `transferDate` là ngày đầu lớp mới; lớp cũ kết thúc ngày liền trước.
- Enrollment đã đóng giữ lại để tính roster/lịch sử.

### 7.2 Lesson và attendance

- Business key buổi học là lớp + ngày + khoảng giờ chuẩn hóa.
- Không có hai buổi trùng/xung đột cho cùng lớp.
- Một học sinh chỉ có một attendance trong một buổi.
- Attendance chỉ có `present`, `absent`, `excused` tương ứng Có mặt, Vắng, Có phép.
- Chỉ attendance hợp lệ trong khoảng enrollment/start/end mới tác động nghiệp vụ phụ thuộc.

### 7.3 Scores

- Roster lấy theo enrollment tại ngày kiểm tra, không dùng lớp hiện tại.
- `scored` có điểm từ 0 đến thang điểm.
- `absent` không tự thành 0; `exempt` không vào trung bình.
- Bài finalized chỉ sửa qua reopen có lý do/audit.
- Phiên cũ không được ghi đè phiên mới.

### 7.4 Tuition/finance

- Không tính nợ trước `startDate`, sau `endDate` hoặc cho tháng tương lai.
- Tôn trọng dữ liệu `ThangHP/NamHP` theo contract hiện hành.
- Chỉ học sinh billable được tính.
- Không nhân đôi attendance khi tính tiến độ.
- Migration giữ kết quả engine production tại cutover; không đồng thời thay công thức.
- Tiền là số nguyên VND.
- Phiếu đã báo thành công không được tạo lần hai khi retry.

### 7.5 Rental

- V5 có đúng bốn suất production tại baseline.
- Mỗi khung lịch cố định là một rule riêng khi sang Firebase.
- Kỳ chính là tháng dương lịch theo contract V5.
- Số phải thu tháng bằng số buổi hợp lệ theo engine hiện tại nhân đơn giá kỳ.
- Thu đủ, không thu thiếu và không thu vượt trong UI hiện hành.
- Phiếu thu liên kết đúng suất và kỳ.
- Doanh thu thuê phòng độc lập doanh thu học phí.

## 8. Dữ liệu production quan sát tại checkpoint

```text
HocSinh                   84
LopHoc                    10
HocPhi                    36
ChiPhi                     3
BuoiHoc/NhatKy            89
GiaoVien                   2
BaiKiemTra                 1
KetQuaDiem                 0
Rental slots               4
Rental periods 2026-07     4
Rental payments 2026-07    3
```

Integrity:

```text
duplicateLessonGroups      0
overlappingEnrollments     0
inactiveOpenEnrollments    0
```

Các số này là bằng chứng checkpoint, không phải hard-coded acceptance cho các tháng tương lai.

## 9. Định dạng dữ liệu legacy cần normalize

Ngày có thể là:

- `DD/MM/YYYY`
- `YYYY-MM-DD`
- ISO UTC string
- timestamp string từ Sheets

Timestamp audit legacy có thể là `HH:mm:ss - DD/MM/YYYY`.

Trạng thái có thể là tiếng Việt, không dấu hoặc code tiếng Anh. Transform phải dùng mapping explicit, không so sánh string thô.

Tên giáo viên ưu tiên `MaGV`, fallback tên chỉ dùng để mapping legacy và phải xuất cảnh báo.

Các ô trống, `---`, khoảng trắng, số tiền dạng text và phone dạng number phải được phát hiện trong dry-run.

## 10. Baseline fingerprint

Mỗi snapshot phải ghi:

```text
sourceSpreadsheetIdHash
snapshotAt
sheetName
headerHash
rowCount
orderedRowHash
transformerVersion
```

Không lưu Spreadsheet ID thật trong report Git. `orderedRowHash` dùng giá trị normalized theo thứ tự nguồn để phát hiện thay đổi giữa dry-run và apply.

## 11. Acceptance Gate

Source Baseline đạt khi:

- Mọi sheet active/legacy được phân loại.
- Mọi GAS action production được phân loại public/read/command/maintenance.
- Các contract main/scores/rental có version hoặc minimum shape rõ.
- Tất cả invariant critical có test owner ở Gate B.
- Mọi field legacy có mapping đích hoặc quyết định `archive_only`/`not_migrated`.
- Snapshot tool không xuất PII vào Git/log.
- Không có Material domain vô tình quay lại scope Firebase V1.
