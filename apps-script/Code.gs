// Generated from docs/gas/LOP_TOAN_NK_GAS_2026_2027_FULL.gs.
// Do not edit this generated bundle directly until apps-script/ is promoted to the source of truth.
// LOP_TOAN_NK_2026_2027 - Google Apps Script
// Schema mới theo SHEET_SPEC_2026_2027.md
// Mục tiêu:
// - Sheet mới sạch, ít trùng lặp.
// - Apps Script làm adapter để app React hiện tại vẫn đọc được format cũ.
// - Dễ copy vào Apps Script và deploy mới.
//
// Cách dùng lần đầu:
// 1. Tạo Google Sheet mới theo template hoặc để script tự tạo header.
// 2. Mở Extensions -> Apps Script.
// 3. Dán toàn bộ file này vào Code.gs.
// 4. Chạy setupSheets() một lần để tạo/chuẩn hóa header.
// 5. Deploy Web App:
//    - Execute as: Me
//    - Who has access: Anyone
// 6. Copy Web App URL vào app React.
//
// Lưu ý:
// - Header ở dòng 1.
// - Data bắt đầu dòng 2.
// - Không merge cells.
// - Tất cả ngày nghiệp vụ dùng DD/MM/YYYY.
// - CreatedAt/UpdatedAt dùng timestamp dạng HH:mm:ss - DD/MM/YYYY.

var DATA_START = 2;
var TZ = 'Asia/Ho_Chi_Minh';
var SCORES_CONTRACT_VERSION = 'scores-v2';

var SHEETS = {
  CONFIG: 'Config',
  HOCSINH: 'HocSinh',
  GIAOVIEN: 'GiaoVien',
  LOPHOC: 'LopHoc',
  DANGKYLOP: 'DangKyLop',
  BUOIHOC: 'BuoiHoc',
  DIEMDANH: 'DiemDanh',
  BAIKIEMTRA: 'BaiKiemTra',
  KETQUADIEM: 'KetQuaDiem',
  HOCPHI: 'HocPhi',
  CHIPHI: 'ChiPhi',
  KHACHTHUE: 'KhachThuePhong',
  LICHTHUESERIES: 'LichThuePhongSeries',
  KYTHUE: 'KyThuePhong',
  SUATTHUE: 'TP_Suat',
  KYTHUETHANG: 'TP_Ky',
  DIEUCHINHTHUE: 'TP_DieuChinh',
  LICHTHUE: 'LichThuePhong',
  THUTHUE: 'TP_Thu',
  BANGGIATHUE: 'BangGiaThuePhong',
  NGHIHOC: 'NghiHoc',
  NHATKYHETHONG: 'NhatKyHeThong'
};

var HEADERS = {};
HEADERS[SHEETS.CONFIG] = [
  'Key', 'Value', 'Group', 'Note', 'UpdatedAt'
];

HEADERS[SHEETS.HOCSINH] = [
  'MaHS', 'HoTen', 'NgaySinh', 'CoSo', 'Khoi', 'Truong',
  'TenPhuHuynh', 'SDTPhuHuynh', 'SDTHocSinh', 'DiaChi',
  'HocLucToan', 'MucTieu', 'CanHoTro', 'TrangThai',
  'NgayBatDau', 'NgayKetThuc', 'LyDoNghi',
  'FacebookURL', 'GhiChu', 'CreatedAt', 'UpdatedAt'
];

HEADERS[SHEETS.GIAOVIEN] = [
  'MaGV', 'HoTen', 'SDT', 'Email', 'TrangThai', 'ChuyenMon',
  'DonGiaMoiBuoi', 'LuongCoBan', 'PhuCap',
  'GhiChu', 'CreatedAt', 'UpdatedAt'
];

HEADERS[SHEETS.LOPHOC] = [
  'MaLop', 'TenLop', 'NamHoc', 'Khoi', 'CoSo', 'MaGV',
  'TrangThai', 'HocPhiMacDinh',
  'Buoi1', 'Buoi2', 'Buoi3',
  'NgayBatDau', 'NgayKetThuc',
  'GhiChu', 'CreatedAt', 'UpdatedAt'
];

HEADERS[SHEETS.DANGKYLOP] = [
  'MaDangKy', 'MaHS', 'MaLop', 'NgayVao', 'NgayRa',
  'TrangThai', 'GhiChu', 'CreatedAt', 'UpdatedAt'
];

HEADERS[SHEETS.BUOIHOC] = [
  'MaBuoi', 'Ngay', 'MaLop', 'CaDay', 'MaGV',
  'TrangThai', 'LoaiBuoiHoc', 'NoiDung', 'BaiTapVeNha', 'GhiChuGV',
  'CreatedAt', 'UpdatedAt'
];

HEADERS[SHEETS.DIEMDANH] = [
  'MaDiemDanh', 'MaBuoi', 'MaHS', 'TrangThai', 'LoaiDiemDanh', 'GhiChu', 'UpdatedAt'
];

HEADERS[SHEETS.BAIKIEMTRA] = [
  'MaBaiKT', 'TenBaiKT', 'MaLop', 'MaBuoi', 'NgayKiemTra',
  'LoaiBaiKT', 'ChuyenDe', 'DiemToiDa', 'TrongSo', 'MaGV',
  'TrangThai', 'GhiChu', 'CreatedAt', 'UpdatedAt'
];

HEADERS[SHEETS.KETQUADIEM] = [
  'MaKetQua', 'MaBaiKT', 'MaHS', 'Diem', 'TrangThai', 'NhanXet',
  'CreatedAt', 'UpdatedAt'
];

HEADERS[SHEETS.HOCPHI] = [
  'MaPhieuThu', 'NgayThu', 'MaHS', 'MaLop',
  'ThangHP', 'NamHP', 'SoTien', 'HinhThuc',
  'NguoiNop', 'NguoiThu', 'TrangThai', 'GhiChu',
  'CreatedAt', 'UpdatedAt'
];

HEADERS[SHEETS.CHIPHI] = [
  'MaPhieuChi', 'NgayChi', 'NguoiChi', 'HangMuc',
  'SoTien', 'NoiDung', 'MaLop', 'MaGV',
  'TrangThai', 'GhiChu', 'CreatedAt', 'UpdatedAt'
];

HEADERS[SHEETS.LICHTHUE] = [
  'MaCaThue', 'MaLichThue', 'MaSuatThue', 'MaKyThueThang', 'LoaiBuoi', 'MaBuoiGoc', 'MaKhachThue', 'MaLichLogic', 'TenLich', 'NguoiThue', 'SDTNguoiThue', 'Phong',
  'Ngay', 'GioBatDau', 'GioKetThuc', 'DieuHoa', 'DonGia', 'TrangThai',
  'GhiChu', 'CreatedAt', 'UpdatedAt'
];

HEADERS[SHEETS.THUTHUE] = ['MaThuThue', 'MaKyThueThang', 'MaSuatThue', 'NgayThu', 'SoTien', 'LoaiGiaoDich', 'HinhThuc', 'GhiChu', 'CreatedAt', 'UpdatedAt'];

HEADERS[SHEETS.KHACHTHUE] = ['MaKhachThue', 'HoTen', 'SDT', 'TrangThai', 'GhiChu', 'CreatedAt', 'UpdatedAt'];
HEADERS[SHEETS.LICHTHUESERIES] = ['MaLichThue', 'TenLich', 'MaKhachThue', 'NguoiThue', 'SDTNguoiThue', 'Phong', 'NgayBatDau', 'NgayKetThuc', 'QuyTacLap', 'DieuHoaMacDinh', 'DonGiaMacDinh', 'TrangThai', 'GhiChu', 'CreatedAt', 'UpdatedAt'];
HEADERS[SHEETS.KYTHUE] = ['MaKyThue', 'MaLichLogic', 'TenLich', 'NguoiThue', 'TuNgay', 'DenNgay', 'SoBuoiKy', 'SoBuoiDaXep', 'DonGiaBuoi', 'PhaiThu', 'TrangThai', 'GhiChu', 'CreatedAt', 'UpdatedAt'];
HEADERS[SHEETS.SUATTHUE] = ['MaSuatThue', 'TenSuat', 'MaKhachThue', 'NguoiThue', 'SDTNguoiThue', 'Phong', 'NgayBatDau', 'NgayKetThuc', 'QuyTacTuan', 'SoBuoiTuan', 'DonGiaBuoi', 'TrangThai', 'GhiChu', 'CreatedAt', 'UpdatedAt'];
HEADERS[SHEETS.KYTHUETHANG] = ['MaKyThueThang', 'MaSuatThue', 'TenSuat', 'TuNgay', 'DenNgay', 'SoBuoiKeHoach', 'SoBuoiDaDienRa', 'SoBuoiNghi', 'SoBuoiBu', 'DonGiaBuoi', 'TamTinh', 'PhaiThu', 'DaThu', 'ConNo', 'TrangThai', 'NgayDenHan', 'ClosedAt', 'GhiChu', 'CreatedAt', 'UpdatedAt'];
HEADERS[SHEETS.DIEUCHINHTHUE] = ['MaDieuChinh', 'MaSuatThue', 'MaKyThueThang', 'MaBuoiGoc', 'NgayGoc', 'GioBatDauGoc', 'GioKetThucGoc', 'LoaiDieuChinh', 'NgayMoi', 'GioBatDauMoi', 'GioKetThucMoi', 'SoTien', 'LyDo', 'TrangThai', 'CreatedAt', 'UpdatedAt'];
HEADERS[SHEETS.BANGGIATHUE] = ['MaBangGia', 'TenBangGia', 'DonGia', 'ThoiLuongPhut', 'DieuHoa', 'TrangThai', 'ThuTu', 'GhiChu', 'CreatedAt', 'UpdatedAt'];

HEADERS[SHEETS.NGHIHOC] = [
  'MaNghi', 'Ngay', 'MaHS', 'MaBuoi', 'LyDo',
  'TrangThai', 'NguoiBao', 'GhiChu',
  'CreatedAt', 'UpdatedAt'
];

HEADERS[SHEETS.NHATKYHETHONG] = [
  'LogId', 'Time', 'Action', 'Entity', 'EntityId', 'User', 'Detail', 'Status'
];

var STATUS_VI_TO_CODE = {
  'Có mặt': 'present',
  'Co mat': 'present',
  'present': 'present',
  'Vắng': 'absent',
  'Vang': 'absent',
  'absent': 'absent',
  'Muộn': 'present',
  'Muon': 'present',
  'late': 'present',
  'Có phép': 'excused',
  'Co phep': 'excused',
  'Nghỉ có phép': 'excused',
  'Nghi co phep': 'excused',
  'excused': 'excused'
};

var STATUS_CODE_TO_VI = {
  present: 'Có mặt',
  absent: 'Vắng',
  late: 'Có mặt',
  excused: 'Có phép'
};

// ─────────────────────────────────────────────────────────────
// Entry points
// ─────────────────────────────────────────────────────────────

function doGet(e) {
  return jsonOut({
    ok: true,
    msg: 'Lop Toan NK GAS 2026-2027',
    version: '2026.2027.1',
    time: nowStr()
  });
}

function isPublicAction(action) {
  return action === 'lookupStudentPortal';
}

function checkAdminToken(d) {
  var configured = str(getConfig('adminToken')).trim() || '314159';

  var provided = str(d && (d.adminToken || d.token || d.AdminToken)).trim();
  if (!provided || provided !== configured) {
    return {
      ok: false,
      error: 'Không có quyền truy cập dữ liệu quản trị.'
    };
  }

  return null;
}

function isWriteAction(action) {
  action = str(action);
  return action.indexOf('save') === 0 || action.indexOf('update') === 0 || action.indexOf('delete') === 0 || action.indexOf('reopen') === 0 || action.indexOf('repair') === 0 || action.indexOf('transfer') === 0 ||
    action === 'markRentalSessionAbsent' || action === 'rescheduleRentalSession' || action === 'createRentalMakeup' || action === 'recalculateRentalPeriods';
}

function requestIdOf(d) {
  return str(d && (d.requestId || d.request_id || d.RequestId));
}

function idempotencyKeyOf(requestId) {
  return 'IDEMPOTENCY_' + str(requestId).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 120);
}

function cleanupIdempotencyKeys(props) {
  var ttlMs = 7 * 24 * 60 * 60 * 1000;
  var now = Date.now();
  var all = props.getProperties();
  Object.keys(all).forEach(function(key) {
    if (key.indexOf('IDEMPOTENCY_') !== 0) return;
    try {
      var item = JSON.parse(all[key] || '{}');
      if (item.storedAt && now - Number(item.storedAt) > ttlMs) props.deleteProperty(key);
    } catch (err) {}
  });
}

function runIdempotentWrite(d, fn) {
  var requestId = requestIdOf(d);
  if (!requestId || !isWriteAction(d.action)) return fn(d);

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var props = PropertiesService.getScriptProperties();
    var key = idempotencyKeyOf(requestId);
    var stored = props.getProperty(key);
    if (stored) {
      var replay = JSON.parse(stored);
      var replayResult = replay.result || { ok: true };
      replayResult.duplicate = true;
      replayResult.requestId = requestId;
      return replayResult;
    }

    var result = fn(d);
    if (result && result.ok !== false) {
      result.requestId = requestId;
      props.setProperty(key, JSON.stringify({
        storedAt: Date.now(),
        action: str(d.action),
        result: result
      }));
      cleanupIdempotencyKeys(props);
    }
    return result;
  } finally {
    lock.releaseLock();
  }
}

function doPost(e) {
  var result;
  try {
    var data = {};
    if (e && e.postData && e.postData.contents) {
      data = JSON.parse(e.postData.contents);
    }

    var action = data.action;
    var map = {
      getData: getData,
      getRoomRental: getRoomRentalV5,
      saveRentalMonthlyPayment: saveRentalMonthlyPaymentV5,
      saveRentalSlot: saveRentalSlotV5,
      updateRentalSlot: updateRentalSlotV5,
      getScores: getScores,
      lookupStudentPortal: lookupStudentPortal,

      saveHS: saveHS,
      updateHS: updateHS,
      transferStudents: transferStudents,
      deleteHS: deleteHS,

      saveClass: saveClass,
      updateClass: updateClass,
      deleteClass: deleteClass,

      savePayment: savePayment,
      updatePayment: updatePayment,
      deletePayment: deletePayment,

      saveExpense: saveExpense,
      updateExpense: updateExpense,
      deleteExpense: deleteExpense,

      saveAssessment: saveAssessment,
      updateAssessment: updateAssessment,
      deleteAssessment: deleteAssessment,
      saveScores: saveScores,
      reopenAssessment: reopenAssessment,
      saveDiary: saveDiary,
      updateDiary: updateDiary,
      deleteDiary: deleteDiary,
      repairCoreIntegrity: repairCoreIntegrity,

      saveTeacher: saveTeacher,
      updateTeacher: updateTeacher,
      deleteTeacher: deleteTeacher,

      saveLeave: saveLeave,
      updateLeave: updateLeave,
      deleteLeave: deleteLeave,

      setupSheets: function() {
        setupSheets();
        return { ok: true, msg: 'setupSheets completed' };
      }
    };

    if (map[action]) {
      var authError = isPublicAction(action) ? null : checkAdminToken(data);
      result = authError || runIdempotentWrite(data, map[action]);
    }
    else result = { ok: false, error: 'Unknown action: ' + action };
  } catch (err) {
    result = { ok: false, error: err && err.stack ? err.stack : String(err) };
  }

  return jsonOut(result);
}

// ─────────────────────────────────────────────────────────────
// Setup
// ─────────────────────────────────────────────────────────────

function setupSheets() {
  var names = requiredSheetNames();

  names.forEach(function(name) {
    ensureSheet(name, HEADERS[name]);
  });
  applyTextFormats();

  seedConfig();
  logSystem('setupSheets', 'System', '', 'Created/verified headers', 'ok');
}

function requiredSheetNames() {
  return [
    SHEETS.CONFIG,
    SHEETS.HOCSINH,
    SHEETS.GIAOVIEN,
    SHEETS.LOPHOC,
    SHEETS.DANGKYLOP,
    SHEETS.BUOIHOC,
    SHEETS.DIEMDANH,
    SHEETS.BAIKIEMTRA,
    SHEETS.KETQUADIEM,
    SHEETS.HOCPHI,
    SHEETS.CHIPHI,
    SHEETS.BANGGIATHUE,
    SHEETS.SUATTHUE,
    SHEETS.KYTHUETHANG,
    SHEETS.THUTHUE,
    SHEETS.NGHIHOC,
    SHEETS.NHATKYHETHONG
  ];
}

function seedRentalPricePlans() {
  if (getRows(SHEETS.BANGGIATHUE).length) return;
  var now = nowStr();
  appendObject(SHEETS.BANGGIATHUE, { MaBangGia: makeRentalPricePlanId(), TenBangGia: '90 phut - khong dieu hoa', DonGia: 60000, ThoiLuongPhut: 90, DieuHoa: 'Khong', TrangThai: 'active', ThuTu: 1, GhiChu: '', CreatedAt: now, UpdatedAt: now });
  appendObject(SHEETS.BANGGIATHUE, { MaBangGia: makeRentalPricePlanId(), TenBangGia: '90 phut - co dieu hoa', DonGia: 70000, ThoiLuongPhut: 90, DieuHoa: 'Co', TrangThai: 'active', ThuTu: 2, GhiChu: '', CreatedAt: now, UpdatedAt: now });
}

function ensureSheet(name, headers) {
  var sheet = sh(name);
  if (!sheet) {
    sheet = ss().insertSheet(name);
  }

  var currentLastCol = Math.max(sheet.getLastColumn(), headers.length);
  var existing = [];
  if (sheet.getLastRow() >= 1 && currentLastCol > 0) {
    existing = sheet.getRange(1, 1, 1, currentLastCol).getValues()[0].map(function(v) { return str(v); });
  }

  while (existing.length && !str(existing[existing.length - 1])) existing.pop();

  var finalHeaders = existing.length ? existing.slice() : [];
  var changed = finalHeaders.length === 0;
  headers.forEach(function(h) {
    if (finalHeaders.indexOf(h) < 0) {
      finalHeaders.push(h);
      changed = true;
    }
  });

  if (changed && finalHeaders.length) {
    sheet.getRange(1, 1, 1, finalHeaders.length).setValues([finalHeaders]);
  }

  sheet.setFrozenRows(1);
  try {
    sheet.getRange(1, 1, 1, Math.max(finalHeaders.length, headers.length))
      .setFontWeight('bold')
      .setBackground('#0f172a')
      .setFontColor('#ffffff');
    sheet.autoResizeColumns(1, Math.max(finalHeaders.length, headers.length));
  } catch (e) {}
}

function applyTextFormats() {
  formatColumnsAsText(SHEETS.HOCSINH, [
    'MaHS', 'id',
    'SDT', 'SoDienThoai', 'phone',
    'SDTPhuHuynh', 'SDTHocSinh', 'parentPhone', 'studentPhone'
  ]);
  formatColumnsAsText(SHEETS.GIAOVIEN, ['MaGV', 'id', 'teacherId', 'SDT', 'SDTGV', 'SoDienThoai', 'phone']);
  formatColumnsAsText(SHEETS.BAIKIEMTRA, ['MaBaiKT', 'MaLop', 'MaBuoi', 'MaGV']);
  formatColumnsAsText(SHEETS.KETQUADIEM, ['MaKetQua', 'MaBaiKT', 'MaHS']);
  formatColumnsAsText(SHEETS.THUTHUE, ['MaThuThue', 'MaKyThueThang', 'MaSuatThue']);
  formatColumnsAsText(SHEETS.SUATTHUE, ['MaSuatThue', 'MaKhachThue', 'SDTNguoiThue']);
  formatColumnsAsText(SHEETS.KYTHUETHANG, ['MaKyThueThang', 'MaSuatThue']);
  formatColumnsAsText(SHEETS.DIEUCHINHTHUE, ['MaDieuChinh', 'MaSuatThue', 'MaKyThueThang', 'MaBuoiGoc', 'GioBatDauGoc', 'GioKetThucGoc', 'GioBatDauMoi', 'GioKetThucMoi']);
}

function formatColumnsAsText(sheetName, headerNames) {
  var sheet = getSheet(sheetName);
  var headers = getHeaders(sheetName);
  headerNames.forEach(function(headerName) {
    var idx = headers.indexOf(headerName) + 1;
    if (idx > 0) sheet.getRange(1, idx, Math.max(sheet.getMaxRows(), 1), 1).setNumberFormat('@');
  });
}

function seedConfig() {
  var rows = getRows(SHEETS.CONFIG);
  var map = {};
  rows.forEach(function(r) { map[str(r.Key)] = true; });

  var defaults = [
    { Key: 'adminToken', Value: '314159', Group: 'security', Note: 'Token bat buoc cho cac action quan tri. Nen doi sang chuoi dai hon sau khi on dinh.' },
    { Key: 'schoolYear', Value: '2026-2027', Group: 'general', Note: 'Năm học hiện tại' },
    { Key: 'baseTuition', Value: '600000', Group: 'finance', Note: 'Học phí mặc định' },
    { Key: 'caDayOptions', Value: '7h30,9h,13h30,15h30,17h30,19h30', Group: 'schedule', Note: 'Ca dạy chuẩn' }
  ];

  defaults.forEach(function(item) {
    if (!map[item.Key]) {
      item.UpdatedAt = nowStr();
      appendObject(SHEETS.CONFIG, item);
    }
  });
}

// ─────────────────────────────────────────────────────────────
// Core getData adapter
// ─────────────────────────────────────────────────────────────

function getData() {
  try {
    var readRows = createSnapshotReader();
    var studentsRaw = readRows(SHEETS.HOCSINH);
    var teachersRaw = readRows(SHEETS.GIAOVIEN);
    var classesRaw = readRows(SHEETS.LOPHOC);
    var regsRaw = readRows(SHEETS.DANGKYLOP);
    var lessonsRaw = readRows(SHEETS.BUOIHOC);
    var attRaw = readRows(SHEETS.DIEMDANH);
    var paymentsRaw = readRows(SHEETS.HOCPHI);
    var expensesRaw = readRows(SHEETS.CHIPHI);
    var leaveRaw = readRows(SHEETS.NGHIHOC);

    var teacherMap = buildTeacherMap(teachersRaw);
    var teacherNameToId = buildTeacherNameToId(teachersRaw);
    var classMap = buildClassMap(classesRaw);
    var studentMap = buildStudentMap(studentsRaw);

    var activeRegByStudent = buildActiveRegistrationMap(regsRaw);
    var attendanceByLesson = groupAttendanceByLesson(attRaw);

    var hs = studentsRaw
      .filter(function(r) { return studentIdOf(r); })
      .map(function(s) {
        var maHS = studentIdOf(s);
        var reg = activeRegByStudent[maHS] || null;
        var regClassId = reg ? registrationClassIdOf(reg) : '';
        var cls = regClassId ? classMap[regClassId] : null;
        var classTeacherId = cls ? classTeacherIdOf(cls, teacherNameToId) : '';
        var teacher = classTeacherId ? teacherMap[classTeacherId] : null;
        var studentName = str(s.HoTen || s.name || s['Họ và tên học sinh']) || '---';
        var parentName = str(s.TenPhuHuynh || s.PhuHuynh || s.parentName || s['Họ và tên phụ huynh']);
        var parentPhone = str(s.SDTPhuHuynh || s.SDT || s.parentPhone || s['Số điện thoại phụ huynh (Zalo)']);
        var studentPhone = str(s.SDTHocSinh || s.studentPhone || s['Số điện thoại học sinh']);
        var status = normalizeGeneralStatus(s.TrangThai || s.status) || 'active';

        return {
          id: maHS,
          'Mã HS': maHS,
          name: studentName,
          'Họ và tên học sinh': studentName,
          dob: formatDate(s.NgaySinh),
          'Ngày tháng năm sinh': formatDate(s.NgaySinh),
          branch: str(s.CoSo),
          'Cơ sở học tập': str(s.CoSo),
          grade: str(s.Khoi),
          'Khối lớp hiện tại': str(s.Khoi),
          school: str(s.Truong),
          'Trường đang học': str(s.Truong),
          teacher: teacher ? teacherNameOf(teacher) : '',
          'Giáo viên trực tiếp giảng dạy': teacher ? teacherNameOf(teacher) : '',
          parentName: parentName,
          'Họ và tên phụ huynh': parentName,
          parentPhone: parentPhone,
          'Số điện thoại phụ huynh (Zalo)': parentPhone,
          studentPhone: studentPhone,
          'Số điện thoại học sinh': studentPhone,
          address: str(s.DiaChi),
          'Địa chỉ thường trú': str(s.DiaChi),
          academicLevel: str(s.HocLucToan),
          'Học lực môn Toán hiện tại': str(s.HocLucToan),
          goal: str(s.MucTieu),
          'Mục tiêu điểm số học kỳ tới': str(s.MucTieu),
          supportNeeded: str(s.CanHoTro),
          'Kiến thức em cần hỗ trợ thêm': str(s.CanHoTro),
          classId: regClassId,
          'Mã Lớp': regClassId,
          startDate: formatDate(s.NgayBatDau),
          'Ngày bắt đầu': formatDate(s.NgayBatDau),
          endDate: formatDate(s.NgayKetThuc),
          'Ngày kết thúc': formatDate(s.NgayKetThuc),
          status: status,
          'Trạng thái': status,
          notes: str(s.GhiChu),
          facebookUrl: str(s.FacebookURL),
          createdAt: str(s.CreatedAt),
          updatedAt: str(s.UpdatedAt)
        };
      });

    var uCls = classesRaw
      .filter(function(c) { return classIdOf(c); })
      .map(function(c) {
        var classId = classIdOf(c);
        var maGV = classTeacherIdOf(c, teacherNameToId);
        var t = maGV ? teacherMap[maGV] : null;
        var teacherName = t ? teacherNameOf(t) : classTeacherNameOf(c);
        return {
          MaLop: classId,
          'Ma Lop': classId,
          'Mã Lớp': classId,
          TenLop: str(c.TenLop),
          'Tên Lớp': str(c.TenLop),
          Khoi: str(c.Khoi),
          MaGV: maGV,
          teacherId: maGV,
          'Khối': str(c.Khoi),
          GiaoVien: teacherName,
          'Giáo viên': teacherName,
          CoSo: str(c.CoSo),
          'Cơ sở': str(c.CoSo),
          Buoi1: str(c.Buoi1),
          'Buổi 1': str(c.Buoi1),
          Buoi2: str(c.Buoi2),
          'Buổi 2': str(c.Buoi2),
          Buoi3: str(c.Buoi3),
          'Buổi 3': str(c.Buoi3),
          NamHoc: str(c.NamHoc),
          TrangThai: normalizeGeneralStatus(c.TrangThai),
          HocPhiMacDinh: num(c.HocPhiMacDinh)
        };
      });

    var py = paymentsRaw
      .filter(function(p) { return str(p.MaPhieuThu); })
      .map(function(p) {
        var paymentStudentId = str(p.MaHS || p.maHS || p.studentId || p['Mã HS']);
        var paymentClassId = str(p.MaLop || p.classId || p['Mã Lớp']);
        var st = studentMap[paymentStudentId] || {};
        var th = num(p.ThangHP || p.Thang);
        var yr = num(p.NamHP || p.Nam);
        var status = str(p.TrangThai || p.DaDong || p.status) || 'paid';
        return {
          id: str(p.MaPhieuThu),
          date: formatDate(p.NgayThu),
          docNum: str(p.MaPhieuThu),
          description: 'Học phí tháng ' + th + '/' + yr,
          studentId: paymentStudentId,
          studentName: str(st.HoTen || st.name) || paymentStudentId,
          payer: str(p.NguoiNop),
          method: str(p.HinhThuc),
          amount: num(p.SoTien),
          note: str(p.GhiChu),
          thangHP: th,
          namHP: yr,
          Thang: th,
          Nam: yr,
          maLop: paymentClassId,
          status: status,
          DaDong: status,
          createdAt: str(p.CreatedAt),
          updatedAt: str(p.UpdatedAt)
        };
      });

    var ex = expensesRaw
      .filter(function(e) { return str(e.MaPhieuChi); })
      .map(function(e) {
        return {
          id: str(e.MaPhieuChi),
          date: formatDate(e.NgayChi),
          docNum: str(e.MaPhieuChi),
          description: str(e.NoiDung),
          category: str(e.HangMuc),
          amount: num(e.SoTien),
          spender: str(e.NguoiChi),
          maLop: str(e.MaLop),
          maGV: str(e.MaGV),
          status: str(e.TrangThai) || 'active',
          createdAt: str(e.CreatedAt),
          updatedAt: str(e.UpdatedAt)
        };
      });

    var logs = lessonsRaw
      .filter(function(l) { return str(l.MaBuoi); })
      .map(function(l) {
        var maBuoi = str(l.MaBuoi);
        var maGV = lessonTeacherIdOf(l);
        var lessonClassId = str(l.MaLop || l.classId || l['Mã Lớp']);
        var t = maGV ? teacherMap[maGV] : null;
        var attListRaw = attendanceByLesson[maBuoi] || [];
        var attList = attListRaw.map(function(a) {
          var stCode = normalizeAttendanceStatus(a.TrangThai);
          var stVi = statusCodeToVi(stCode);
          var attStudentId = studentIdOf(a);
          var stu = studentMap[attStudentId] || {};
          return {
            maHS: attStudentId,
            'Mã HS': attStudentId,
            MaHS: attStudentId,
            tenHS: str(stu.HoTen || stu.name) || attStudentId,
            trangThai: stVi,
            TrangThai: stVi,
            'Trạng thái': stVi,
            ghiChu: str(a.GhiChu),
            GhiChu: str(a.GhiChu),
            'Ghi chú': str(a.GhiChu),
            loaiDiemDanh: str(a.LoaiDiemDanh || 'regular') === 'extra' ? 'extra' : 'regular',
            LoaiDiemDanh: str(a.LoaiDiemDanh || 'regular') === 'extra' ? 'extra' : 'regular'
          };
        });

        var present = 0, absent = 0, late = 0, excused = 0;
        attListRaw.forEach(function(a) {
          var st = normalizeAttendanceStatus(a.TrangThai);
          if (st === 'present') present++;
          else if (st === 'absent') absent++;
          else if (st === 'excused') excused++;
          else if (st === 'late') present++;
        });

        return {
          maBuoi: maBuoi,
          id: maBuoi,
          rawDate: formatDate(l.Ngay),
          date: formatDate(l.Ngay),
          originalDate: formatDate(l.Ngay),
          classId: lessonClassId,
          originalClassId: lessonClassId,
          caDay: str(l.CaDay),
          originalCaDay: str(l.CaDay),
          maGV: maGV,
          MaGV: maGV,
          teacherName: t ? teacherNameOf(t) : str(l.GiaoVien || l.teacherName || l.MaGV),
          lessonType: normalizeLessonType(l.LoaiBuoiHoc),
          LoaiBuoiHoc: normalizeLessonType(l.LoaiBuoiHoc),
          content: str(l.NoiDung) || '---',
          homework: str(l.BaiTapVeNha) || '---',
          teacherNote: str(l.GhiChuGV),
          present: present,
          absent: absent,
          late: late,
          excused: excused,
          attendanceList: attList,
          status: str(l.TrangThai) || 'completed',
          createdAt: str(l.CreatedAt),
          updatedAt: str(l.UpdatedAt)
        };
      })
      .sort(function(a, b) {
        return parseDMY(b.date) - parseDMY(a.date);
      });

    var tv = teachersRaw
      .filter(function(t) { return teacherIdOf(t); })
      .map(function(t) {
        var teacherId = teacherIdOf(t);
        var teacherName = teacherNameOf(t);
        var specialization = str(t.ChuyenMon || t.specialization || t.subject || t.MonDay);
        var baseSalary = num(t.LuongCoBan || t.baseSalary || t.salary);
        var hourlyRate = num(t.DonGiaMoiBuoi || t.hourlyRate || t.DonGia);
        var allowance = num(t.PhuCap || t.allowance);
        return {
          id: teacherId,
          MaGV: teacherId,
          name: teacherName,
          HoTen: teacherName,
          TenGV: teacherName,
          GiaoVien: teacherName,
          phone: str(t.SDT || t.phone || t.SDTGV || t.SoDienThoai),
          SDT: str(t.SDT || t.phone || t.SDTGV || t.SoDienThoai),
          email: str(t.Email || t.email),
          Email: str(t.Email || t.email),
          gender: '',
          dob: '',
          address: '',
          idNumber: '',
          specialization: specialization,
          ChuyenMon: specialization,
          subject: specialization,
          qualification: '',
          degree: '',
          experience: 0,
          baseSalary: baseSalary,
          LuongCoBan: baseSalary,
          salary: baseSalary,
          hourlyRate: hourlyRate,
          DonGiaMoiBuoi: hourlyRate,
          allowance: allowance,
          PhuCap: allowance,
          status: normalizeGeneralStatus(t.TrangThai) || 'active',
          TrangThai: normalizeGeneralStatus(t.TrangThai) || 'active',
          notes: str(t.GhiChu || t.notes),
          GhiChu: str(t.GhiChu || t.notes),
          createdAt: str(t.CreatedAt),
          classes: getClassIdsByTeacher(classesRaw, teacherId, teacherNameToId)
        };
      });

    var totalRevenue = py.reduce(function(s, p) { return s + num(p.amount); }, 0);
    var totalExpense = ex.reduce(function(s, e) { return s + num(e.amount); }, 0);

    var coreIntegrity = buildCoreIntegrityAudit({
      lessons: lessonsRaw,
      attendance: attRaw,
      enrollments: regsRaw,
      students: studentsRaw
    });

    return {
      ok: true,
      hs: hs,
      uCls: uCls,
      py: py,
      ex: ex,
      logs: logs,
      tv: tv,
      hl: [],
      leaveRequests: readLeaveRequestsAdapter(leaveRaw, studentsRaw, lessonsRaw),
      integrity: { counts: coreIntegrity.counts },
      summary: {
        totalRevenue: totalRevenue,
        totalExpense: totalExpense,
        chart: []
      }
    };
  } catch (err) {
    return { ok: false, error: 'getData: ' + (err && err.stack ? err.stack : String(err)) };
  }
}

function getRoomRental() {
  try {
    var startedAt = Date.now();
    var readRows = createSnapshotReader();
    var bookings = readRows(SHEETS.LICHTHUE);
    var payments = readRows(SHEETS.THUTHUE);
    var adjustments = readRows(SHEETS.DIEUCHINHTHUE);
    var periods = calculateRentalPeriodRows(
      readRows(SHEETS.KYTHUETHANG),
      bookings,
      payments,
      adjustments,
      new Date()
    ).map(function(item) { return item.row; });
    return {
      ok: true,
      contractVersion: '3.3-summary',
      bookings: [],
      payments: [],
      cycles: [],
      slots: readRows(SHEETS.SUATTHUE),
      monthlyPeriods: periods,
      adjustments: [],
      customers: [],
      series: [],
      pricePlans: [],
      performance: { readOnly: true, summaryOnly: true, sourceBookings: bookings.length, durationMs: Date.now() - startedAt }
    };
  } catch (err) {
    return { ok: false, error: 'getRoomRental: ' + String(err) };
  }
}

function getRoomRentalSlotSessions(d) {
  try {
    var slotId = str(d && (d.slotId || d.MaSuatThue));
    var periodId = str(d && (d.periodId || d.MaKyThueThang));
    if (!slotId) return { ok: false, error: 'Thiếu mã suất thuê.' };
    var bookings = getRows(SHEETS.LICHTHUE).filter(function(row) {
      return str(row.MaSuatThue) === slotId && (!periodId || str(row.MaKyThueThang) === periodId);
    }).sort(function(a, b) {
      return rentalDateTimeValue(a.Ngay, a.GioBatDau) - rentalDateTimeValue(b.Ngay, b.GioBatDau);
    });
    return { ok: true, contractVersion: '3.3-summary', slotId: slotId, periodId: periodId, bookings: bookings, count: bookings.length };
  } catch (err) {
    return { ok: false, error: 'getRoomRentalSlotSessions: ' + String(err) };
  }
}

function rentalMigrationGroups() {
  return [
    { id: 'VAN6', name: 'Văn 6', renter: 'Trần Thị Linh Nhi', phone: '0935198289', size: 8, series: ['LT-20260713-155910-57B78'], times: { 'LT-20260713-155910-57B78': ['09:15', '10:45'] } },
    { id: 'VAN10', name: 'Văn 10', renter: 'Trần Thị Linh Nhi', phone: '0935198289', size: 8, series: ['LT-20260713-155923-E48B1', 'LT-20260713-155930-03753'], times: { 'LT-20260713-155923-E48B1': ['13:30', '15:00'], 'LT-20260713-155930-03753': ['15:30', '17:00'] } },
    { id: 'VAN9', name: 'Văn 9', renter: 'Trần Thị Linh Nhi', phone: '0935198289', size: 12, series: ['LT-20260713-155935-F9531', 'LT-20260713-155944-8BAAD'], times: { 'LT-20260713-155935-F9531': ['07:30', '09:00'], 'LT-20260713-155944-8BAAD': ['13:30', '15:00'] } },
    { id: 'HOA', name: 'Hóa 12', renter: 'Minh Bách', phone: '0865386518', size: 12, series: ['LT-20260713-160418-C06BB', 'LT-20260713-160426-A0C29'], times: { 'LT-20260713-160418-C06BB': ['19:30', '21:00'], 'LT-20260713-160426-A0C29': ['13:45', '15:15'] } }
  ];
}

function rentalMigrationExpected() { return { VAN6: '8+3', VAN10: '7', VAN9: '12', HOA: '10' }; }

function rentalMigrationFingerprint() {
  return getRows(SHEETS.LICHTHUE).map(function(r) { return [str(r.MaCaThue), str(r.MaLichThue), formatDate(r.Ngay), str(r.TrangThai), num(r.DonGia)].join('|'); }).sort().join('\n');
}

function rentalMigrationMetaKey(batchId) { return 'RENTAL_MIGRATION_' + str(batchId).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 100); }
function rentalSnapshotName(batchId, sheetName) { return '__SNAP_' + str(batchId).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 50) + '_' + sheetName; }

function dryRunRentalCycles() {
  try {
    var rows = getRows(SHEETS.LICHTHUE).filter(function(r) { return str(r.TrangThai) !== 'cancelled'; });
    var result = rentalMigrationGroups().map(function(group) {
      var items = rows.filter(function(r) { return group.series.indexOf(str(r.MaLichThue)) >= 0; }).sort(function(a, b) {
        var aTime = (group.times[str(a.MaLichThue)] || [a.GioBatDau])[0];
        var bTime = (group.times[str(b.MaLichThue)] || [b.GioBatDau])[0];
        return rentalDateTimeValue(a.Ngay, aTime) - rentalDateTimeValue(b.Ngay, bTime);
      });
      var cycles = [];
      for (var i = 0; i < items.length; i += group.size) {
        var slice = items.slice(i, i + group.size);
        if (slice.length) cycles.push({ from: formatDate(slice[0].Ngay), to: formatDate(slice[slice.length - 1].Ngay), sessions: slice.length, expectedSessions: group.size, unitPrice: num(slice[0].DonGia), due: slice.reduce(function(sum, x) { return sum + num(x.DonGia); }, 0), bookingIds: slice.map(function(x) { return str(x.MaCaThue); }) });
      }
      return { id: group.id, name: group.name, renter: group.renter, cycleSize: group.size, bookings: items.length, cycles: cycles };
    });
    var mapped = result.reduce(function(sum, group) { return sum + group.bookings; }, 0);
    return { ok: mapped === rows.length, dryRun: true, groups: result, bookingCount: rows.length, mappedBookingCount: mapped, paymentCount: getRows(SHEETS.THUTHUE).length, fingerprint: rentalMigrationFingerprint(), error: mapped === rows.length ? '' : 'Unmapped active rental bookings: ' + (rows.length - mapped) };
  } catch (err) { return { ok: false, error: 'dryRunRentalCycles: ' + String(err) }; }
}

function snapshotRentalData(d) {
  var batchId = str(d.batchId) || ('RRM-' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmmss'));
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    setupSheetsIfMissingOnly();
    var props = PropertiesService.getScriptProperties();
    var key = rentalMigrationMetaKey(batchId);
    var existing = props.getProperty(key);
    if (existing) return { ok: true, batchId: batchId, duplicate: true, snapshot: JSON.parse(existing) };
    var sourceNames = [SHEETS.KHACHTHUE, SHEETS.LICHTHUESERIES, SHEETS.LICHTHUE, SHEETS.THUTHUE];
    var copies = [];
    sourceNames.forEach(function(sourceName) {
      var targetName = rentalSnapshotName(batchId, sourceName);
      if (sh(targetName)) throw new Error('Snapshot sheet already exists: ' + targetName);
      var copy = getSheet(sourceName).copyTo(ss());
      copy.setName(targetName);
      copies.push({ source: sourceName, snapshot: targetName, rows: Math.max(copy.getLastRow() - 1, 0) });
    });
    var meta = { batchId: batchId, createdAt: nowStr(), status: 'snapshotted', fingerprint: rentalMigrationFingerprint(), sheets: copies };
    props.setProperty(key, JSON.stringify(meta));
    logSystem('snapshotRentalData', 'Rental', batchId, 'Snapshot sheets created: ' + copies.map(function(x) { return x.snapshot; }).join(', '), 'ok');
    return { ok: true, batchId: batchId, snapshot: meta };
  } catch (err) { return { ok: false, error: 'snapshotRentalData: ' + String(err) }; }
  finally { try { lock.releaseLock(); } catch (ignore) {} }
}

function normalizeRentalTime(value) {
  var raw = str(value);
  var m = raw.match(/(?:T|^)(\d{1,2}):(\d{2})/);
  if (!m) m = raw.match(/(\d{1,2}):(\d{2})/);
  return m ? ('0' + Number(m[1])).slice(-2) + ':' + m[2] : raw;
}

function replaceRentalRows(rows, sheetName) {
  var sheet = getSheet(sheetName), headers = getHeaders(sheetName);
  var values = rows.map(function(row) { return headers.map(function(h) { return row[h] == null ? '' : row[h]; }); });
  if (values.length) sheet.getRange(DATA_START, 1, values.length, headers.length).setValues(values);
}

function applyRentalCycleMigration(d) {
  var batchId = str(d.batchId);
  var lock = LockService.getScriptLock();
  try {
    if (!batchId) return { ok: false, error: 'Missing batchId.' };
    lock.waitLock(30000);
    setupSheetsIfMissingOnly(); applyTextFormats();
    var props = PropertiesService.getScriptProperties(), key = rentalMigrationMetaKey(batchId), stored = props.getProperty(key);
    if (!stored) return { ok: false, error: 'Snapshot not found for batch.' };
    var meta = JSON.parse(stored);
    if (meta.status === 'applied') return { ok: true, batchId: batchId, duplicate: true, verification: verifyRentalCycleMigration({ batchId: batchId }) };
    if (meta.fingerprint !== rentalMigrationFingerprint()) return { ok: false, error: 'Rental data changed after snapshot. Create a new snapshot batch before applying.' };
    var dry = dryRunRentalCycles(), expected = rentalMigrationExpected(); if (!dry.ok) return dry;
    for (var i = 0; i < dry.groups.length; i++) if (dry.groups[i].cycles.map(function(x) { return x.sessions; }).join('+') !== expected[dry.groups[i].id]) return { ok: false, error: 'Dry-run mismatch: ' + dry.groups[i].id };
    var configBySeries = {};
    rentalMigrationGroups().forEach(function(group) { group.series.forEach(function(seriesId) { configBySeries[seriesId] = group; }); });
    var bookings = getRows(SHEETS.LICHTHUE), bookingToCycle = {};
    dry.groups.forEach(function(group) { group.cycles.forEach(function(cycle, index) { cycle.bookingIds.forEach(function(id) { bookingToCycle[id] = 'KT-' + batchId + '-' + group.id + '-' + (index + 1); }); }); });
    bookings.forEach(function(row) {
      var group = configBySeries[str(row.MaLichThue)]; if (!group) return;
      var hours = group.times[str(row.MaLichThue)] || [normalizeRentalTime(row.GioBatDau), normalizeRentalTime(row.GioKetThuc)];
      row.MaLichLogic = group.id; row.TenLich = group.name; row.NguoiThue = group.renter; row.SDTNguoiThue = group.phone;
      row.GioBatDau = hours[0]; row.GioKetThuc = hours[1]; row.UpdatedAt = nowStr();
    });
    replaceRentalRows(bookings, SHEETS.LICHTHUE);
    var cycles = [];
    dry.groups.forEach(function(group) { group.cycles.forEach(function(cycle, index) { cycles.push({ MaKyThue: 'KT-' + batchId + '-' + group.id + '-' + (index + 1), MaLichLogic: group.id, TenLich: group.name, NguoiThue: group.renter, TuNgay: cycle.from, DenNgay: cycle.to, SoBuoiKy: cycle.expectedSessions, SoBuoiDaXep: cycle.sessions, DonGiaBuoi: cycle.unitPrice, PhaiThu: cycle.due, TrangThai: 'open', GhiChu: 'Migration ' + batchId, CreatedAt: nowStr(), UpdatedAt: nowStr() }); }); });
    appendObjects(SHEETS.KYTHUE, cycles);
    var payments = getRows(SHEETS.THUTHUE);
    payments.forEach(function(row) { if (bookingToCycle[str(row.MaCaThue)]) { row.MaKyThue = bookingToCycle[str(row.MaCaThue)]; row.UpdatedAt = nowStr(); } });
    replaceRentalRows(payments, SHEETS.THUTHUE);
    meta.status = 'applied'; meta.appliedAt = nowStr(); meta.result = { cycles: cycles.length, bookings: bookings.length, payments: payments.length, due: cycles.reduce(function(sum, c) { return sum + num(c.PhaiThu); }, 0) }; props.setProperty(key, JSON.stringify(meta));
    logSystem('applyRentalCycleMigration', SHEETS.KYTHUE, batchId, 'Normalized bookings and created ' + cycles.length + ' rental cycles', 'ok');
    return { ok: true, batchId: batchId, result: meta.result, verification: verifyRentalCycleMigration({ batchId: batchId }) };
  } catch (err) { return { ok: false, error: 'applyRentalCycleMigration: ' + String(err) }; }
  finally { try { lock.releaseLock(); } catch (ignore) {} }
}

function verifyRentalCycleMigration(d) {
  try {
    var batchId = str(d.batchId), cycles = getRows(SHEETS.KYTHUE).filter(function(x) { return str(x.GhiChu).indexOf('Migration ' + batchId) >= 0; });
    var bookings = getRows(SHEETS.LICHTHUE).filter(function(x) { return ['VAN6', 'VAN10', 'VAN9', 'HOA'].indexOf(str(x.MaLichLogic)) >= 0 && str(x.TrangThai) !== 'cancelled'; });
    var expected = rentalMigrationExpected(), counts = {}, due = 0;
    cycles.forEach(function(c) { counts[str(c.MaLichLogic)] = (counts[str(c.MaLichLogic)] || []).concat([num(c.SoBuoiDaXep)]); due += num(c.PhaiThu); });
    var groupsOk = Object.keys(expected).every(function(id) { return (counts[id] || []).join('+') === expected[id]; });
    var linkedPayments = getRows(SHEETS.THUTHUE).filter(function(p) { return str(p.MaCaThue) && !str(p.MaKyThue); }).length;
    return { ok: groupsOk && cycles.length === 5 && bookings.length === 40 && linkedPayments === 0, batchId: batchId, cycleCount: cycles.length, bookingCount: bookings.length, unpaidPaymentLinks: linkedPayments, cyclesBySchedule: counts, expected: expected, due: due, cycles: cycles };
  } catch (err) { return { ok: false, error: 'verifyRentalCycleMigration: ' + String(err) }; }
}

function rollbackRentalCycleMigration(d) {
  var batchId = str(d.batchId), lock = LockService.getScriptLock();
  try {
    if (!batchId) return { ok: false, error: 'Missing batchId.' };
    lock.waitLock(30000);
    var stored = PropertiesService.getScriptProperties().getProperty(rentalMigrationMetaKey(batchId));
    if (!stored) return { ok: false, error: 'Snapshot not found for batch.' };
    var meta = JSON.parse(stored);
    (meta.sheets || []).forEach(function(item) {
      var source = sh(item.snapshot); if (!source) throw new Error('Missing snapshot sheet: ' + item.snapshot);
      var target = getSheet(item.source); target.clear();
      source.getDataRange().copyTo(target.getRange(1, 1));
    });
    var cycleSheet = getSheet(SHEETS.KYTHUE), headers = getHeaders(SHEETS.KYTHUE), noteCol = headers.indexOf('GhiChu') + 1;
    for (var row = cycleSheet.getLastRow(); row >= DATA_START; row--) if (noteCol && str(cycleSheet.getRange(row, noteCol).getDisplayValue()).indexOf('Migration ' + batchId) >= 0) cycleSheet.deleteRow(row);
    meta.status = 'rolled_back'; meta.rolledBackAt = nowStr(); PropertiesService.getScriptProperties().setProperty(rentalMigrationMetaKey(batchId), JSON.stringify(meta));
    logSystem('rollbackRentalCycleMigration', 'Rental', batchId, 'Restored rental sheets from snapshot', 'ok');
    return { ok: true, batchId: batchId };
  } catch (err) { return { ok: false, error: 'rollbackRentalCycleMigration: ' + String(err) }; }
  finally { try { lock.releaseLock(); } catch (ignore) {} }
}

function rentalV3SlotDefinitions() {
  return [
    { id: 'ST-VAN6', name: 'Văn 6', series: ['LT-20260713-155910-57B78'], renter: 'Trần Thị Linh Nhi', phone: '0935198289', start: '23/06/2026', rule: 'T3 09:15-10:45; T7 09:15-10:45', weekly: 2 },
    { id: 'ST-VAN10', name: 'Văn 10', series: ['LT-20260713-155923-E48B1', 'LT-20260713-155930-03753'], renter: 'Trần Thị Linh Nhi', phone: '0935198289', start: '06/07/2026', rule: 'T2 13:30-15:00; T7 15:30-17:00', weekly: 2 },
    { id: 'ST-VAN9', name: 'Văn 9', series: ['LT-20260713-155935-F9531', 'LT-20260713-155944-8BAAD'], renter: 'Trần Thị Linh Nhi', phone: '0935198289', start: '07/07/2026', rule: 'T3,T5 07:30-09:00; T4 13:30-15:00', weekly: 3 },
    { id: 'ST-HOA12', name: 'Hóa 12', series: ['LT-20260713-160418-C06BB', 'LT-20260713-160426-A0C29'], renter: 'Minh Bách', phone: '0865386518', start: '04/07/2026', rule: 'T3,T5 19:30-21:00; T7 13:45-15:15', weekly: 3 }
  ];
}

function rentalV3Date(value) { var p = formatDate(value).split('/'); return new Date(Number(p[2]), Number(p[1]) - 1, Number(p[0]), 12, 0, 0); }
function rentalV3DMY(date) { return Utilities.formatDate(date, TZ, 'dd/MM/yyyy'); }
function rentalV3AddMonths(date, count) { var day = date.getDate(), next = new Date(date.getFullYear(), date.getMonth() + count, 1, 12); var last = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate(); return new Date(next.getFullYear(), next.getMonth(), Math.min(day, last), 12); }
function rentalV3Periods(slot) {
  var start = rentalV3Date(slot.start), endLimit = rentalV3Date('31/05/2027'), out = [], index = 1;
  while (start <= endLimit) {
    var next = rentalV3AddMonths(start, 1), end = new Date(next.getTime() - 24 * 60 * 60 * 1000);
    if (end > endLimit) end = endLimit;
    out.push({ id: 'KTT-' + slot.id + '-' + index++, from: rentalV3DMY(start), to: rentalV3DMY(end) });
    start = next;
  }
  return out;
}
function rentalV3FindPeriod(periods, date) { var key = rentalDateKey(date); for (var i = 0; i < periods.length; i++) if (key >= rentalDateKey(periods[i].from) && key <= rentalDateKey(periods[i].to)) return periods[i]; return null; }

function dryRunRentalV3Migration() {
  try {
    var rows = getRows(SHEETS.LICHTHUE), slots = rentalV3SlotDefinitions(), mapped = 0, unassigned = [], detail = [];
    slots.forEach(function(slot) {
      var periods = rentalV3Periods(slot), bookings = rows.filter(function(row) { return slot.series.indexOf(str(row.MaLichThue)) >= 0; });
      var assigned = bookings.filter(function(row) { return !!rentalV3FindPeriod(periods, row.Ngay); });
      mapped += assigned.length; if (assigned.length !== bookings.length) unassigned = unassigned.concat(bookings.filter(function(row) { return !rentalV3FindPeriod(periods, row.Ngay); }).map(function(row) { return str(row.MaCaThue); }));
      detail.push({ slot: slot.id, name: slot.name, bookings: bookings.length, periods: periods.length, assigned: assigned.length, currentPeriod: periods[0] });
    });
    var active = rows.filter(function(row) { return str(row.TrangThai) !== 'cancelled'; }).length;
    return { ok: mapped === active && unassigned.length === 0, dryRun: true, slotCount: slots.length, activeBookings: active, assignedBookings: mapped, unassignedBookings: unassigned, slots: detail };
  } catch (err) { return { ok: false, error: 'dryRunRentalV3Migration: ' + String(err) }; }
}

function applyRentalV3Migration(d) {
  var batchId = str(d.batchId), lock = LockService.getScriptLock();
  try {
    if (!batchId) return { ok: false, error: 'Missing batchId.' };
    lock.waitLock(30000); setupSheetsIfMissingOnly(); applyTextFormats();
    var dry = dryRunRentalV3Migration(); if (!dry.ok) return dry;
    var marker = 'V3 migration ' + batchId;
    if (getRows(SHEETS.SUATTHUE).some(function(row) { return str(row.GhiChu).indexOf(marker) >= 0; })) return { ok: true, duplicate: true, batchId: batchId, verification: verifyRentalV3Migration({ batchId: batchId }) };
    var slots = rentalV3SlotDefinitions(), bookings = getRows(SHEETS.LICHTHUE), periodsOut = [];
    slots.forEach(function(slot) {
      appendObject(SHEETS.SUATTHUE, { MaSuatThue: slot.id, TenSuat: slot.name, NguoiThue: slot.renter, SDTNguoiThue: slot.phone, Phong: 'Phòng học', NgayBatDau: slot.start, NgayKetThuc: '31/05/2027', QuyTacTuan: slot.rule, SoBuoiTuan: slot.weekly, DonGiaBuoi: 60000, TrangThai: 'active', GhiChu: marker, CreatedAt: nowStr(), UpdatedAt: nowStr() });
      var periods = rentalV3Periods(slot), slotBookings = bookings.filter(function(row) { return slot.series.indexOf(str(row.MaLichThue)) >= 0; });
      periods.forEach(function(period) {
        var inPeriod = slotBookings.filter(function(row) { return rentalV3FindPeriod([period], row.Ngay); });
        periodsOut.push({ MaKyThueThang: period.id, MaSuatThue: slot.id, TenSuat: slot.name, TuNgay: period.from, DenNgay: period.to, SoBuoiKeHoach: inPeriod.length, SoBuoiDaDienRa: 0, SoBuoiNghi: 0, SoBuoiBu: 0, DonGiaBuoi: 60000, PhaiThu: 0, DaThu: 0, ConNo: 0, TrangThai: rentalDateKey(period.to) < rentalDateKey(todayStr()) ? 'awaiting_close' : 'running', GhiChu: marker, CreatedAt: nowStr(), UpdatedAt: nowStr() });
      });
      slotBookings.forEach(function(row) { var period = rentalV3FindPeriod(periods, row.Ngay); row.MaSuatThue = slot.id; row.MaKyThueThang = period ? period.id : ''; row.LoaiBuoi = 'scheduled'; row.MaBuoiGoc = ''; row.UpdatedAt = nowStr(); });
    });
    replaceRentalRows(bookings, SHEETS.LICHTHUE); appendObjects(SHEETS.KYTHUETHANG, periodsOut);
    logSystem('applyRentalV3Migration', SHEETS.SUATTHUE, batchId, 'Created 4 slots and ' + periodsOut.length + ' monthly periods', 'ok');
    return { ok: true, batchId: batchId, slots: slots.length, periods: periodsOut.length, verification: verifyRentalV3Migration({ batchId: batchId }) };
  } catch (err) { return { ok: false, error: 'applyRentalV3Migration: ' + String(err) }; }
  finally { try { lock.releaseLock(); } catch (ignore) {} }
}

function verifyRentalV3Migration(d) {
  var marker = 'V3 migration ' + str(d.batchId), slots = getRows(SHEETS.SUATTHUE).filter(function(row) { return str(row.GhiChu).indexOf(marker) >= 0; }), periods = getRows(SHEETS.KYTHUETHANG).filter(function(row) { return str(row.GhiChu).indexOf(marker) >= 0; }), bookings = getRows(SHEETS.LICHTHUE).filter(function(row) { return str(row.MaSuatThue) && str(row.MaKyThueThang); });
  return { ok: slots.length === 4 && bookings.length === 40 && periods.length > 0, slotCount: slots.length, periodCount: periods.length, assignedBookings: bookings.length };
}

function rentalDaysBetween(fromValue, toValue) {
  var from = rentalV3Date(fromValue), to = rentalV3Date(toValue);
  return Math.floor((to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000));
}

function rentalSessionOccurred(row, now) {
  if (str(row.TrangThai) === 'completed') return true;
  if (str(row.TrangThai) !== 'confirmed') return false;
  return rentalDateTimeValue(row.Ngay, row.GioKetThuc) < now.getTime();
}

function rentalRowsByPeriod(rows, keyName, include) {
  var out = {};
  rows.forEach(function(row) {
    if (include && !include(row)) return;
    var id = str(row[keyName]);
    if (!id) return;
    if (!out[id]) out[id] = [];
    out[id].push(row);
  });
  return out;
}

function calculateRentalPeriodRows(periods, bookings, payments, adjustments, now) {
  now = now || new Date();
  var today = todayStr();
  var bookingsByPeriod = rentalRowsByPeriod(bookings, 'MaKyThueThang', function(row) { return str(row.TrangThai) !== 'cancelled'; });
  var paymentsByPeriod = rentalRowsByPeriod(payments, 'MaKyThueThang');
  var adjustmentsByPeriod = rentalRowsByPeriod(adjustments, 'MaKyThueThang', function(row) { return str(row.TrangThai) === 'approved'; });

  return periods.map(function(period) {
    var id = str(period.MaKyThueThang);
    var rows = bookingsByPeriod[id] || [];
    var planned = 0, absent = 0, occurred = 0, makeup = 0, estimate = 0;
    rows.forEach(function(row) {
      if (str(row.LoaiBuoi || 'scheduled') !== 'makeup') planned++;
      if (str(row.TrangThai) === 'absent') absent++;
      if (rentalSessionOccurred(row, now)) {
        occurred++;
        if (str(row.LoaiBuoi) === 'makeup') makeup++;
        estimate += num(row.DonGia || period.DonGiaBuoi);
      }
    });
    var adjustment = (adjustmentsByPeriod[id] || []).reduce(function(sum, row) { return sum + num(row.SoTien); }, 0);
    var paid = (paymentsByPeriod[id] || []).reduce(function(sum, row) { return sum + num(row.SoTien); }, 0);
    var ended = rentalDateKey(period.DenNgay) < rentalDateKey(today);
    var daysAfter = rentalDaysBetween(period.DenNgay, today), daysLeft = rentalDaysBetween(today, period.DenNgay);
    var due = ended ? Math.max(estimate + adjustment, 0) : 0;
    var balance = Math.max(due - paid, 0), status = 'running';
    if (!ended && daysLeft <= 3) status = 'closing_soon';
    if (ended) status = balance <= 0 && due > 0 ? 'paid' : (daysAfter > 7 && balance > 0 ? 'overdue' : 'due');
    var calculated = {
      SoBuoiKeHoach: planned,
      SoBuoiDaDienRa: occurred,
      SoBuoiNghi: absent,
      SoBuoiBu: makeup,
      TamTinh: Math.max(estimate + adjustment, 0),
      PhaiThu: due,
      DaThu: paid,
      ConNo: balance,
      TrangThai: status,
      NgayDenHan: ended ? formatDate(period.DenNgay) : '',
      ClosedAt: ended ? (period.ClosedAt || nowStr()) : ''
    };
    var changed = Object.keys(calculated).some(function(key) { return str(period[key]) !== str(calculated[key]); });
    var row = {};
    Object.keys(period).forEach(function(key) { row[key] = period[key]; });
    Object.keys(calculated).forEach(function(key) { row[key] = calculated[key]; });
    if (changed) row.UpdatedAt = nowStr();
    return { row: row, changed: changed };
  });
}

function writeRentalPeriodBatch(indexedPeriods, calculatedPeriods) {
  var changed = [];
  calculatedPeriods.forEach(function(item, index) {
    if (item.changed) changed.push({ rowNumber: indexedPeriods[index].rowNumber, row: item.row });
  });
  if (!changed.length) return 0;

  var sheet = getSheet(SHEETS.KYTHUETHANG), headers = getHeaders(SHEETS.KYTHUETHANG);
  changed.sort(function(a, b) { return a.rowNumber - b.rowNumber; });
  var groups = [];
  changed.forEach(function(item) {
    var group = groups[groups.length - 1];
    if (!group || item.rowNumber !== group[group.length - 1].rowNumber + 1) groups.push([item]);
    else group.push(item);
  });
  groups.forEach(function(group) {
    var values = group.map(function(item) {
      return headers.map(function(header) { return item.row[header] == null ? '' : item.row[header]; });
    });
    sheet.getRange(group[0].rowNumber, 1, values.length, headers.length).setValues(values);
  });
  return changed.length;
}

function recalculateRentalPeriods(d) {
  try {
    var startedAt = Date.now();
    var indexedPeriods = getRowsWithRowNumbers(SHEETS.KYTHUETHANG);
    var calculated = calculateRentalPeriodRows(
      indexedPeriods.map(function(item) { return item.data; }),
      getRows(SHEETS.LICHTHUE),
      getRows(SHEETS.THUTHUE),
      getRows(SHEETS.DIEUCHINHTHUE),
      new Date()
    );
    var changed = writeRentalPeriodBatch(indexedPeriods, calculated);
    if (!(d && d.silent)) logSystem('recalculateRentalPeriods', SHEETS.KYTHUETHANG, '', 'Updated ' + changed + ' periods', 'ok');
    return { ok: true, periods: indexedPeriods.length, changed: changed, durationMs: Date.now() - startedAt, batchWrite: true };
  } catch (err) { return { ok: false, error: 'recalculateRentalPeriods: ' + String(err) }; }
}

function assertRentalPeriodMutable(periodId) {
  var period = findObjectByValue(SHEETS.KYTHUETHANG, 'MaKyThueThang', periodId);
  if (!period) throw new Error('Không tìm thấy kỳ thuê tháng.');
  if (['due', 'overdue', 'paid'].indexOf(str(period.TrangThai)) >= 0) throw new Error('Kỳ đã chốt; hãy tạo điều chỉnh ở kỳ tiếp theo.');
  return period;
}

function markRentalSessionAbsent(d) {
  try {
    var id = str(d.id || d.MaCaThue), row = findRowByValue(SHEETS.LICHTHUE, 'MaCaThue', id); if (row < 0) return { ok: false, error: 'Không tìm thấy buổi thuê.' };
    var item = getObjectAtRow(SHEETS.LICHTHUE, row); assertRentalPeriodMutable(item.MaKyThueThang); item.TrangThai = 'absent'; item.GhiChu = [str(item.GhiChu), 'Nghỉ: ' + str(d.reason || d.LyDo)].filter(Boolean).join(' | '); item.UpdatedAt = nowStr(); updateRowObject(SHEETS.LICHTHUE, row, item); recalculateRentalPeriods({ silent: true }); return { ok: true, id: id };
  } catch (err) { return { ok: false, error: 'markRentalSessionAbsent: ' + String(err) }; }
}

function rescheduleRentalSession(d) {
  try {
    var id = str(d.id || d.MaCaThue), row = findRowByValue(SHEETS.LICHTHUE, 'MaCaThue', id); if (row < 0) return { ok: false, error: 'Không tìm thấy buổi thuê.' };
    var item = getObjectAtRow(SHEETS.LICHTHUE, row), oldPeriod = str(item.MaKyThueThang); assertRentalPeriodMutable(oldPeriod);
    item.Ngay = formatDate(d.date || d.Ngay); item.GioBatDau = str(d.startTime || d.GioBatDau); item.GioKetThuc = str(d.endTime || d.GioKetThuc); item.LoaiBuoi = 'rescheduled';
    var period = getRows(SHEETS.KYTHUETHANG).filter(function(p) { return str(p.MaSuatThue) === str(item.MaSuatThue); }); item.MaKyThueThang = (rentalV3FindPeriod(period.map(function(p) { return { id: str(p.MaKyThueThang), from: p.TuNgay, to: p.DenNgay }; }), item.Ngay) || {}).id || oldPeriod;
    var conflict = hasRentalConflict(item, id); if (conflict) return { ok: false, error: conflict }; item.UpdatedAt = nowStr(); updateRowObject(SHEETS.LICHTHUE, row, item); recalculateRentalPeriods({ silent: true }); return { ok: true, id: id };
  } catch (err) { return { ok: false, error: 'rescheduleRentalSession: ' + String(err) }; }
}

function createRentalMakeup(d) {
  try {
    var originalId = str(d.originalId || d.MaBuoiGoc), original = findObjectByValue(SHEETS.LICHTHUE, 'MaCaThue', originalId); if (!original) return { ok: false, error: 'Không tìm thấy buổi nghỉ gốc.' };
    if (['absent', 'cancelled'].indexOf(str(original.TrangThai)) < 0) return { ok: false, error: 'Chỉ tạo bù cho buổi nghỉ hoặc đã hủy.' };
    if (getRows(SHEETS.LICHTHUE).some(function(row) { return str(row.MaBuoiGoc) === originalId && str(row.TrangThai) !== 'cancelled'; })) return { ok: false, error: 'Buổi nghỉ này đã có lịch bù.' };
    var item = {}; Object.keys(original).forEach(function(key) { item[key] = original[key]; }); item.MaCaThue = makeRentalBookingId(formatDate(d.date || d.Ngay)); item.Ngay = formatDate(d.date || d.Ngay); item.GioBatDau = str(d.startTime || d.GioBatDau); item.GioKetThuc = str(d.endTime || d.GioKetThuc); item.LoaiBuoi = 'makeup'; item.MaBuoiGoc = originalId; item.TrangThai = 'confirmed';
    var periods = getRows(SHEETS.KYTHUETHANG).filter(function(p) { return str(p.MaSuatThue) === str(item.MaSuatThue); }).map(function(p) { return { id: str(p.MaKyThueThang), from: p.TuNgay, to: p.DenNgay }; }); var target = rentalV3FindPeriod(periods, item.Ngay); if (!target) return { ok: false, error: 'Ngày bù không thuộc kỳ thuê nào.' }; assertRentalPeriodMutable(target.id); item.MaKyThueThang = target.id;
    var conflict = hasRentalConflict(item, ''); if (conflict) return { ok: false, error: conflict }; item.CreatedAt = nowStr(); item.UpdatedAt = nowStr(); appendObject(SHEETS.LICHTHUE, item); recalculateRentalPeriods({ silent: true }); return { ok: true, id: item.MaCaThue };
  } catch (err) { return { ok: false, error: 'createRentalMakeup: ' + String(err) }; }
}

function saveRentalMonthlyPayment(d) {
  try {
    recalculateRentalPeriods({ silent: true }); var periodId = str(d.periodId || d.MaKyThueThang), period = findObjectByValue(SHEETS.KYTHUETHANG, 'MaKyThueThang', periodId); if (!period) return { ok: false, error: 'Không tìm thấy kỳ thuê.' };
    if (['due', 'overdue'].indexOf(str(period.TrangThai)) < 0) return { ok: false, error: 'Chỉ thu tiền khi kỳ đã đến hạn.' };
    var amount = Math.abs(num(d.amount || d.SoTien)), type = str(d.transactionType || d.LoaiGiaoDich) === 'refund' ? 'refund' : 'collection', remaining = num(period.ConNo), paid = num(period.DaThu); if (amount <= 0) return { ok: false, error: 'Số tiền phải lớn hơn 0.' }; if (type === 'collection' && amount > remaining) return { ok: false, error: 'Số tiền vượt công nợ kỳ (' + remaining + 'đ).' }; if (type === 'refund' && amount > paid) return { ok: false, error: 'Số hoàn vượt số đã thu.' };
    var obj = { MaThuThue: makeRentalPaymentId(), MaCaThue: '', MaKyThue: '', MaKyThueThang: periodId, NgayThu: formatDate(d.date || d.NgayThu) || todayStr(), SoTien: type === 'refund' ? -amount : amount, LoaiGiaoDich: type, HinhThuc: normalizePaymentMethod(d.method || d.HinhThuc), GhiChu: str(d.note || d.GhiChu), CreatedAt: nowStr(), UpdatedAt: nowStr() }; appendObject(SHEETS.THUTHUE, obj); recalculateRentalPeriods({ silent: true }); return { ok: true, id: obj.MaThuThue };
  } catch (err) { return { ok: false, error: 'saveRentalMonthlyPayment: ' + String(err) }; }
}

function saveRentalSlot(d) {
  try {
    setupSheetsIfMissingOnly();
    var schedules = Array.isArray(d.scheduleSlots) ? d.scheduleSlots : [];
    if (!str(d.name) || !str(d.renterName) || !str(d.renterPhone)) return { ok: false, error: 'Cần tên suất, giáo viên và số điện thoại.' };
    if (schedules.length !== 2 && schedules.length !== 3) return { ok: false, error: 'Suất thuê cần đúng 2 hoặc 3 lịch mỗi tuần.' };
    var slotId = 'ST-' + Utilities.getUuid().replace(/-/g, '').slice(0, 10).toUpperCase(), seriesId = makeRentalSeriesId(), customer = ensureRentalCustomer({ renterName: d.renterName, renterPhone: d.renterPhone, name: d.name, note: d.note });
    var slotDef = { id: slotId, name: str(d.name), start: formatDate(d.startDate), end: formatDate(d.endDate) || '31/05/2027' };
    var periodDefs = rentalV3Periods({ id: slotId, start: slotDef.start }), start = rentalV3Date(slotDef.start), end = rentalV3Date(slotDef.end), pending = [];
    for (var cur = new Date(start.getTime()); cur <= end; cur.setDate(cur.getDate() + 1)) {
      var weekday = cur.getDay() === 0 ? 7 : cur.getDay();
      schedules.forEach(function(schedule) {
        if (Number(schedule.weekday) !== weekday) return;
        var date = rentalV3DMY(cur), target = rentalV3FindPeriod(periodDefs, date);
        var item = { MaCaThue: makeRentalBookingId(date), MaLichThue: seriesId, MaSuatThue: slotId, MaKyThueThang: target ? target.id : '', LoaiBuoi: 'scheduled', MaBuoiGoc: '', MaKhachThue: customer.MaKhachThue, MaLichLogic: slotId, TenLich: slotDef.name, NguoiThue: customer.HoTen, SDTNguoiThue: customer.SDT, Phong: str(d.roomName || 'Phòng học'), Ngay: date, GioBatDau: str(schedule.startTime), GioKetThuc: str(schedule.endTime), DieuHoa: false, DonGia: num(d.unitPrice), TrangThai: 'confirmed', GhiChu: str(d.note), CreatedAt: nowStr(), UpdatedAt: nowStr() };
        var conflict = hasRentalConflict(item, ''); if (conflict) throw new Error(conflict); pending.push(item);
      });
    }
    var rule = schedules.map(function(s) { return 'T' + (Number(s.weekday) + 1) + ' ' + str(s.startTime) + '-' + str(s.endTime); }).join('; ');
    appendObject(SHEETS.SUATTHUE, { MaSuatThue: slotId, TenSuat: slotDef.name, MaKhachThue: customer.MaKhachThue, NguoiThue: customer.HoTen, SDTNguoiThue: customer.SDT, Phong: str(d.roomName || 'Phòng học'), NgayBatDau: slotDef.start, NgayKetThuc: slotDef.end, QuyTacTuan: rule, SoBuoiTuan: schedules.length, DonGiaBuoi: num(d.unitPrice), TrangThai: 'active', GhiChu: str(d.note), CreatedAt: nowStr(), UpdatedAt: nowStr() });
    appendObjects(SHEETS.LICHTHUE, pending);
    appendObjects(SHEETS.KYTHUETHANG, periodDefs.map(function(period) { return { MaKyThueThang: period.id, MaSuatThue: slotId, TenSuat: slotDef.name, TuNgay: period.from, DenNgay: period.to, DonGiaBuoi: num(d.unitPrice), TrangThai: 'running', CreatedAt: nowStr(), UpdatedAt: nowStr() }; }));
    recalculateRentalPeriods({ silent: true }); return { ok: true, id: slotId, bookings: pending.length, periods: periodDefs.length };
  } catch (err) { return { ok: false, error: 'saveRentalSlot: ' + String(err) }; }
}

function normalizeRentalName(value) {
  return str(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();
}

function normalizeRentalPhone(value) {
  var digits = str(value).replace(/\D/g, '');
  return digits.length > 9 ? digits.slice(-9) : digits;
}

function rentalDateTimeValue(dateValue, timeValue) {
  var d = formatDate(dateValue).split('/');
  var normalized = normalizeRentalTime(timeValue);
  var t = normalized.match(/^(\d{2}):(\d{2})$/);
  if (d.length !== 3 || !t) return 0;
  return new Date(Number(d[2]), Number(d[1]) - 1, Number(d[0]), Number(t[1]), Number(t[2]), 0, 0).getTime();
}

// ─────────────────────────────────────────────────────────────
// Room rental V4: 4 compact sheets, derived sessions, exceptions only
// ─────────────────────────────────────────────────────────────

var RENTAL_V4_CONTRACT = '4.0-compact';

function rr4Date(value) {
  var p = formatDate(value).split('/');
  if (p.length !== 3) return null;
  var date = new Date(Number(p[2]), Number(p[1]) - 1, Number(p[0]), 12, 0, 0, 0);
  return isNaN(date.getTime()) ? null : date;
}

function rr4Dmy(date) { return Utilities.formatDate(date, TZ, 'dd/MM/yyyy'); }

function rr4AddMonths(date, count) {
  var day = date.getDate();
  var first = new Date(date.getFullYear(), date.getMonth() + count, 1, 12, 0, 0, 0);
  var lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0, 12, 0, 0, 0).getDate();
  return new Date(first.getFullYear(), first.getMonth(), Math.min(day, lastDay), 12, 0, 0, 0);
}

function rr4DaysBetween(fromValue, toValue) {
  var from = rr4Date(fromValue), to = rr4Date(toValue);
  return from && to ? Math.floor((to.getTime() - from.getTime()) / 86400000) : 0;
}

function rr4DateTime(dateValue, timeValue) {
  var date = rr4Date(dateValue);
  var match = str(timeValue).match(/^(\d{1,2}):(\d{2})$/);
  if (!date || !match) return 0;
  date.setHours(Number(match[1]), Number(match[2]), 0, 0);
  return date.getTime();
}

function rr4ParseRule(rule) {
  var out = [];
  str(rule).split(';').forEach(function(part) {
    var match = str(part).trim().match(/^(.+?)\s+(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/);
    if (!match) return;
    match[1].split(',').forEach(function(dayText) {
      var dayMatch = str(dayText).trim().match(/^T([2-7])$/i);
      if (dayMatch) out.push({ weekday: Number(dayMatch[1]) - 1, startTime: match[2], endTime: match[3] });
    });
  });
  return out;
}

function rr4PeriodDefs(slot, untilValue) {
  var start = rr4Date(slot.NgayBatDau), endLimit = rr4Date(slot.NgayKetThuc), until = rr4Date(untilValue);
  var out = [], index = 1;
  if (!start || !endLimit || !until) return out;
  if (until > endLimit) until = endLimit;
  while (start <= until && start <= endLimit) {
    var next = rr4AddMonths(start, 1);
    var end = new Date(next.getTime() - 86400000);
    if (end > endLimit) end = endLimit;
    out.push({ id: 'KTT-' + str(slot.MaSuatThue) + '-' + index, from: rr4Dmy(start), to: rr4Dmy(end), index: index });
    start = next;
    index++;
  }
  return out;
}

function rr4PeriodForDate(slot, dateValue) {
  var dateKey = rentalDateKey(dateValue);
  var defs = rr4PeriodDefs(slot, dateValue);
  for (var i = 0; i < defs.length; i++) {
    if (dateKey >= rentalDateKey(defs[i].from) && dateKey <= rentalDateKey(defs[i].to)) return defs[i];
  }
  return null;
}

function rr4VirtualId(slotId, dateValue, startTime) {
  return 'VS~' + str(slotId) + '~' + ymdFromDMY(formatDate(dateValue)) + '~' + str(startTime).replace(':', '');
}

function rr4BaseSessions(slot, period) {
  var rules = rr4ParseRule(slot.QuyTacTuan), start = rr4Date(period.from), end = rr4Date(period.to), out = [];
  if (!start || !end) return out;
  for (var date = new Date(start.getTime()); date <= end; date.setDate(date.getDate() + 1)) {
    for (var i = 0; i < rules.length; i++) {
      var rule = rules[i];
      if (date.getDay() !== rule.weekday) continue;
      var dmy = rr4Dmy(date), id = rr4VirtualId(slot.MaSuatThue, dmy, rule.startTime);
      out.push({
        MaCaThue: id,
        MaLichThue: '',
        MaSuatThue: slot.MaSuatThue,
        MaKyThueThang: period.id,
        LoaiBuoi: 'scheduled',
        MaBuoiGoc: '',
        MaKhachThue: slot.MaKhachThue,
        MaLichLogic: slot.MaSuatThue,
        TenLich: slot.TenSuat,
        NguoiThue: slot.NguoiThue,
        SDTNguoiThue: slot.SDTNguoiThue,
        Phong: slot.Phong || 'Phòng học',
        Ngay: dmy,
        GioBatDau: rule.startTime,
        GioKetThuc: rule.endTime,
        DieuHoa: false,
        DonGia: num(slot.DonGiaBuoi),
        TrangThai: 'confirmed',
        GhiChu: '',
        CreatedAt: '',
        UpdatedAt: ''
      });
    }
  }
  return out;
}

function rr4Clone(source) {
  var out = {};
  Object.keys(source || {}).forEach(function(key) { out[key] = source[key]; });
  return out;
}

function rr4Sessions(slot, period, adjustments) {
  var approved = adjustments.filter(function(row) {
    return str(row.MaSuatThue) === str(slot.MaSuatThue) && str(row.TrangThai) === 'approved';
  });
  var byOriginal = {};
  approved.forEach(function(row) {
    var originalId = str(row.MaBuoiGoc);
    if (!originalId) return;
    if (!byOriginal[originalId]) byOriginal[originalId] = [];
    byOriginal[originalId].push(row);
  });

  var sessions = rr4BaseSessions(slot, period).map(function(base) {
    var changes = byOriginal[str(base.MaCaThue)] || [];
    var absence = null, reschedule = null;
    changes.forEach(function(change) {
      if (str(change.LoaiDieuChinh) === 'absent') absence = change;
      if (str(change.LoaiDieuChinh) === 'reschedule') reschedule = change;
    });
    var item = rr4Clone(base);
    if (reschedule) {
      item.LoaiBuoi = 'rescheduled';
      item.MaBuoiGoc = base.MaCaThue;
      item.Ngay = formatDate(reschedule.NgayMoi);
      item.GioBatDau = str(reschedule.GioBatDauMoi);
      item.GioKetThuc = str(reschedule.GioKetThucMoi);
      item.GhiChu = 'Dời từ ' + formatDate(base.Ngay) + (reschedule.LyDo ? ' · ' + str(reschedule.LyDo) : '');
    } else if (absence) {
      item.TrangThai = 'absent';
      item.GhiChu = str(absence.LyDo);
    }
    return item;
  });

  approved.forEach(function(change) {
    if (str(change.LoaiDieuChinh) !== 'makeup' || str(change.MaKyThueThang) !== str(period.id)) return;
    sessions.push({
      MaCaThue: 'MK~' + str(change.MaDieuChinh),
      MaLichThue: '',
      MaSuatThue: slot.MaSuatThue,
      MaKyThueThang: period.id,
      LoaiBuoi: 'makeup',
      MaBuoiGoc: change.MaBuoiGoc,
      MaKhachThue: slot.MaKhachThue,
      MaLichLogic: slot.MaSuatThue,
      TenLich: slot.TenSuat,
      NguoiThue: slot.NguoiThue,
      SDTNguoiThue: slot.SDTNguoiThue,
      Phong: slot.Phong || 'Phòng học',
      Ngay: formatDate(change.NgayMoi),
      GioBatDau: str(change.GioBatDauMoi),
      GioKetThuc: str(change.GioKetThucMoi),
      DieuHoa: false,
      DonGia: num(slot.DonGiaBuoi),
      TrangThai: 'confirmed',
      GhiChu: str(change.LyDo) || 'Buổi bù',
      CreatedAt: change.CreatedAt,
      UpdatedAt: change.UpdatedAt
    });
  });
  sessions.sort(function(a, b) { return rr4DateTime(a.Ngay, a.GioBatDau) - rr4DateTime(b.Ngay, b.GioBatDau); });
  return sessions;
}

function rr4SessionOccurred(session, now) {
  if (str(session.TrangThai) !== 'confirmed' && str(session.TrangThai) !== 'completed') return false;
  return str(session.TrangThai) === 'completed' || rr4DateTime(session.Ngay, session.GioKetThuc) < now.getTime();
}

function rr4PeriodRow(slot, period, adjustments, payments, now, existing) {
  var sessions = rr4Sessions(slot, period, adjustments);
  var planned = sessions.filter(function(row) { return str(row.LoaiBuoi) !== 'makeup'; }).length;
  var occurred = sessions.filter(function(row) { return rr4SessionOccurred(row, now); }).length;
  var absent = sessions.filter(function(row) { return str(row.TrangThai) === 'absent'; }).length;
  var makeup = sessions.filter(function(row) { return str(row.LoaiBuoi) === 'makeup' && rr4SessionOccurred(row, now); }).length;
  var moneyAdjustment = adjustments.filter(function(row) {
    return str(row.MaKyThueThang) === str(period.id) && str(row.LoaiDieuChinh) === 'amount_adjustment' && str(row.TrangThai) === 'approved';
  }).reduce(function(sum, row) { return sum + num(row.SoTien); }, 0);
  var paid = payments.filter(function(row) { return str(row.MaKyThueThang) === str(period.id); }).reduce(function(sum, row) { return sum + num(row.SoTien); }, 0);
  var estimate = Math.max(occurred * num(slot.DonGiaBuoi) + moneyAdjustment, 0);
  var today = todayStr(), ended = rentalDateKey(period.to) < rentalDateKey(today);
  var due = ended ? estimate : 0, balance = Math.max(due - paid, 0), status = 'running';
  if (!ended && rr4DaysBetween(today, period.to) <= 3) status = 'closing_soon';
  if (ended) status = balance <= 0 ? 'paid' : (rr4DaysBetween(period.to, today) > 7 ? 'overdue' : 'due');
  return {
    MaKyThueThang: period.id,
    MaSuatThue: slot.MaSuatThue,
    TenSuat: slot.TenSuat,
    TuNgay: period.from,
    DenNgay: period.to,
    SoBuoiKeHoach: planned,
    SoBuoiDaDienRa: occurred,
    SoBuoiNghi: absent,
    SoBuoiBu: makeup,
    DonGiaBuoi: num(slot.DonGiaBuoi),
    TamTinh: estimate,
    PhaiThu: due,
    DaThu: paid,
    ConNo: balance,
    TrangThai: status,
    NgayDenHan: ended ? period.to : '',
    ClosedAt: ended ? (existing && existing.ClosedAt ? existing.ClosedAt : nowStr()) : '',
    GhiChu: existing && existing.GhiChu ? existing.GhiChu : 'Kỳ tự động theo ngày bắt đầu suất thuê',
    CreatedAt: existing && existing.CreatedAt ? existing.CreatedAt : nowStr(),
    UpdatedAt: nowStr()
  };
}

function rr4RowsEqual(a, b, headers) {
  if (a.length !== b.length) return false;
  for (var i = 0; i < a.length; i++) {
    for (var j = 0; j < headers.length; j++) {
      if (str(a[i][headers[j]]) !== str(b[i][headers[j]])) return false;
    }
  }
  return true;
}

function rr4ReplaceRows(sheetName, rows) {
  var sheet = getSheet(sheetName), headers = getHeaders(sheetName), last = sheet.getLastRow();
  if (last >= DATA_START) sheet.getRange(DATA_START, 1, last - DATA_START + 1, headers.length).clearContent();
  if (!rows.length) return;
  var values = rows.map(function(row) { return headers.map(function(header) { return row[header] == null ? '' : row[header]; }); });
  sheet.getRange(DATA_START, 1, values.length, headers.length).setValues(values);
}

function rr4SyncPeriods(now) {
  now = now || new Date();
  var slots = getRows(SHEETS.SUATTHUE), existing = getRows(SHEETS.KYTHUETHANG);
  var adjustments = getRows(SHEETS.DIEUCHINHTHUE), payments = getRows(SHEETS.THUTHUE), existingById = {};
  existing.forEach(function(row) { existingById[str(row.MaKyThueThang)] = row; });
  var output = [];
  slots.forEach(function(slot) {
    rr4PeriodDefs(slot, todayStr()).forEach(function(period) {
      output.push(rr4PeriodRow(slot, period, adjustments, payments, now, existingById[period.id]));
    });
  });
  output.sort(function(a, b) {
    var byDate = rentalDateKey(a.TuNgay).localeCompare(rentalDateKey(b.TuNgay));
    return byDate || str(a.MaSuatThue).localeCompare(str(b.MaSuatThue));
  });
  var headers = HEADERS[SHEETS.KYTHUETHANG];
  var comparable = output.map(function(row) { var copy = rr4Clone(row); copy.UpdatedAt = existingById[str(row.MaKyThueThang)] ? existingById[str(row.MaKyThueThang)].UpdatedAt : ''; return copy; });
  if (!rr4RowsEqual(existing, comparable, headers)) rr4ReplaceRows(SHEETS.KYTHUETHANG, output);
  return output;
}

function getRoomRentalV4() {
  try {
    var startedAt = Date.now();
    setupSheetsIfMissingOnly();
    var periods = rr4SyncPeriods(new Date());
    return {
      ok: true,
      contractVersion: RENTAL_V4_CONTRACT,
      bookings: [],
      payments: getRows(SHEETS.THUTHUE),
      cycles: [],
      slots: getRows(SHEETS.SUATTHUE),
      monthlyPeriods: periods,
      adjustments: [],
      customers: [],
      series: [],
      pricePlans: [],
      performance: { summaryOnly: true, generatedSessions: true, storedSessions: 0, durationMs: Date.now() - startedAt }
    };
  } catch (err) { return { ok: false, error: 'getRoomRentalV4: ' + String(err) }; }
}

function getRoomRentalSlotSessionsV4(d) {
  try {
    var slotId = str(d && (d.slotId || d.MaSuatThue)), periodId = str(d && (d.periodId || d.MaKyThueThang));
    var slot = findObjectByValue(SHEETS.SUATTHUE, 'MaSuatThue', slotId);
    if (!slot) return { ok: false, error: 'Không tìm thấy suất thuê.' };
    var periods = rr4SyncPeriods(new Date()).filter(function(row) { return str(row.MaSuatThue) === slotId; });
    var periodRow = null;
    for (var i = 0; i < periods.length; i++) if ((!periodId && rentalDateKey(todayStr()) >= rentalDateKey(periods[i].TuNgay) && rentalDateKey(todayStr()) <= rentalDateKey(periods[i].DenNgay)) || str(periods[i].MaKyThueThang) === periodId) periodRow = periods[i];
    if (!periodRow) return { ok: true, contractVersion: RENTAL_V4_CONTRACT, slotId: slotId, periodId: periodId, bookings: [], count: 0 };
    var sessions = rr4Sessions(slot, { id: periodRow.MaKyThueThang, from: periodRow.TuNgay, to: periodRow.DenNgay }, getRows(SHEETS.DIEUCHINHTHUE));
    return { ok: true, contractVersion: RENTAL_V4_CONTRACT, slotId: slotId, periodId: periodRow.MaKyThueThang, bookings: sessions, count: sessions.length };
  } catch (err) { return { ok: false, error: 'getRoomRentalSlotSessionsV4: ' + String(err) }; }
}

function rr4Context(sessionId) {
  var parts = str(sessionId).split('~');
  if (parts.length !== 4 || parts[0] !== 'VS') throw new Error('Buổi thuê không hợp lệ hoặc là buổi bù.');
  var slot = findObjectByValue(SHEETS.SUATTHUE, 'MaSuatThue', parts[1]);
  if (!slot) throw new Error('Không tìm thấy suất thuê.');
  var ymd = parts[2], date = ymd.slice(6, 8) + '/' + ymd.slice(4, 6) + '/' + ymd.slice(0, 4), start = parts[3].slice(0, 2) + ':' + parts[3].slice(2, 4);
  var rules = rr4ParseRule(slot.QuyTacTuan), dateObj = rr4Date(date), rule = null;
  for (var i = 0; i < rules.length; i++) if (dateObj && rules[i].weekday === dateObj.getDay() && rules[i].startTime === start) rule = rules[i];
  if (!rule) throw new Error('Không khớp quy tắc lịch của suất thuê.');
  var period = rr4PeriodForDate(slot, date);
  if (!period) throw new Error('Ngày thuê không thuộc kỳ hợp lệ.');
  return { id: sessionId, slot: slot, period: period, date: date, startTime: rule.startTime, endTime: rule.endTime };
}

function rr4AssertMutable(period) {
  if (rentalDateKey(period.to) < rentalDateKey(todayStr())) throw new Error('Kỳ thuê đã chốt, không thể sửa buổi.');
}

function rr4AdjustmentId() {
  return 'DC-' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().replace(/-/g, '').substring(0, 5).toUpperCase();
}

function rr4AppendAdjustment(context, type, values) {
  values = values || {};
  var item = {
    MaDieuChinh: rr4AdjustmentId(),
    MaSuatThue: context.slot.MaSuatThue,
    MaKyThueThang: values.periodId || context.period.id,
    MaBuoiGoc: context.id,
    NgayGoc: context.date,
    GioBatDauGoc: context.startTime,
    GioKetThucGoc: context.endTime,
    LoaiDieuChinh: type,
    NgayMoi: values.date || '',
    GioBatDauMoi: values.startTime || '',
    GioKetThucMoi: values.endTime || '',
    SoTien: num(values.amount),
    LyDo: str(values.reason),
    TrangThai: 'approved',
    CreatedAt: nowStr(),
    UpdatedAt: nowStr()
  };
  appendObject(SHEETS.DIEUCHINHTHUE, item);
  return item;
}

function rr4ApprovedChanges(originalId) {
  return getRows(SHEETS.DIEUCHINHTHUE).filter(function(row) { return str(row.MaBuoiGoc) === str(originalId) && str(row.TrangThai) === 'approved'; });
}

function rr4Overlap(startA, endA, startB, endB) { return str(startA) < str(endB) && str(startB) < str(endA); }

function rr4HasConflict(slotId, dateValue, startTime, endTime, ignoreId) {
  var adjustments = getRows(SHEETS.DIEUCHINHTHUE), slots = getRows(SHEETS.SUATTHUE);
  for (var i = 0; i < slots.length; i++) {
    var slot = slots[i];
    if (str(slot.TrangThai) === 'ended') continue;
    var period = rr4PeriodForDate(slot, dateValue);
    if (!period) continue;
    var sessions = rr4Sessions(slot, period, adjustments);
    for (var j = 0; j < sessions.length; j++) {
      var session = sessions[j];
      if (str(session.MaCaThue) === str(ignoreId) || str(session.TrangThai) === 'absent') continue;
      if (formatDate(session.Ngay) === formatDate(dateValue) && rr4Overlap(startTime, endTime, session.GioBatDau, session.GioKetThuc)) return session;
    }
  }
  return null;
}

function markRentalSessionAbsentV4(d) {
  try {
    var context = rr4Context(d && (d.id || d.MaCaThue));
    rr4AssertMutable(context.period);
    if (rr4ApprovedChanges(context.id).some(function(row) { return ['absent', 'reschedule'].indexOf(str(row.LoaiDieuChinh)) >= 0; })) return { ok: false, error: 'Buổi này đã có điều chỉnh.' };
    var item = rr4AppendAdjustment(context, 'absent', { reason: d.reason || d.LyDo });
    rr4SyncPeriods(new Date());
    return { ok: true, id: item.MaDieuChinh };
  } catch (err) { return { ok: false, error: 'markRentalSessionAbsentV4: ' + String(err) }; }
}

function rescheduleRentalSessionV4(d) {
  try {
    var context = rr4Context(d && (d.id || d.MaCaThue)), date = formatDate(d.date || d.NgayMoi), start = str(d.startTime || d.GioBatDauMoi), end = str(d.endTime || d.GioKetThucMoi);
    rr4AssertMutable(context.period);
    if (!rr4Date(date) || !start || !end || start >= end) return { ok: false, error: 'Ngày hoặc khung giờ mới không hợp lệ.' };
    if (rentalDateKey(date) < rentalDateKey(context.period.from) || rentalDateKey(date) > rentalDateKey(context.period.to)) return { ok: false, error: 'Chỉ được dời buổi trong cùng kỳ thuê.' };
    if (rr4ApprovedChanges(context.id).some(function(row) { return ['absent', 'reschedule'].indexOf(str(row.LoaiDieuChinh)) >= 0; })) return { ok: false, error: 'Buổi này đã có điều chỉnh.' };
    var conflict = rr4HasConflict(context.slot.MaSuatThue, date, start, end, context.id);
    if (conflict) return { ok: false, error: 'Trùng phòng với ' + str(conflict.TenLich) + ' lúc ' + str(conflict.GioBatDau) + '-' + str(conflict.GioKetThuc) + '.' };
    var item = rr4AppendAdjustment(context, 'reschedule', { date: date, startTime: start, endTime: end, reason: d.reason || d.LyDo });
    rr4SyncPeriods(new Date());
    return { ok: true, id: item.MaDieuChinh };
  } catch (err) { return { ok: false, error: 'rescheduleRentalSessionV4: ' + String(err) }; }
}

function createRentalMakeupV4(d) {
  try {
    var context = rr4Context(d && (d.originalId || d.MaBuoiGoc)), date = formatDate(d.date || d.NgayMoi), start = str(d.startTime || d.GioBatDauMoi), end = str(d.endTime || d.GioKetThucMoi);
    if (!rr4ApprovedChanges(context.id).some(function(row) { return str(row.LoaiDieuChinh) === 'absent'; })) return { ok: false, error: 'Chỉ tạo bù cho buổi đã ghi nghỉ.' };
    var targetPeriod = rr4PeriodForDate(context.slot, date);
    if (!targetPeriod) return { ok: false, error: 'Ngày bù ngoài thời gian thuê.' };
    if (!rr4Date(date) || !start || !end || start >= end) return { ok: false, error: 'Ngày hoặc khung giờ bù không hợp lệ.' };
    var conflict = rr4HasConflict(context.slot.MaSuatThue, date, start, end, '');
    if (conflict) return { ok: false, error: 'Trùng phòng với ' + str(conflict.TenLich) + ' lúc ' + str(conflict.GioBatDau) + '-' + str(conflict.GioKetThuc) + '.' };
    var item = rr4AppendAdjustment(context, 'makeup', { periodId: targetPeriod.id, date: date, startTime: start, endTime: end, reason: d.reason || d.LyDo || 'Bù buổi nghỉ' });
    rr4SyncPeriods(new Date());
    return { ok: true, id: item.MaDieuChinh };
  } catch (err) { return { ok: false, error: 'createRentalMakeupV4: ' + String(err) }; }
}

function saveRentalMonthlyPaymentV4(d) {
  try {
    var periods = rr4SyncPeriods(new Date()), periodId = str(d && (d.periodId || d.MaKyThueThang)), period = null;
    for (var i = 0; i < periods.length; i++) if (str(periods[i].MaKyThueThang) === periodId) period = periods[i];
    if (!period) return { ok: false, error: 'Không tìm thấy kỳ thuê.' };
    var amount = Math.abs(num(d.amount || d.SoTien)), type = str(d.transactionType || d.LoaiGiaoDich) === 'refund' ? 'refund' : 'collection';
    if (amount <= 0) return { ok: false, error: 'Số tiền phải lớn hơn 0.' };
    if (type === 'collection' && amount > num(period.ConNo)) return { ok: false, error: 'Số tiền vượt công nợ kỳ (' + num(period.ConNo) + 'đ).' };
    if (type === 'refund' && amount > num(period.DaThu)) return { ok: false, error: 'Số hoàn vượt số đã thu.' };
    var rawMethod = removeVietnamese(str(d.method || d.HinhThuc)).toLowerCase();
    var item = {
      MaThuThue: makeRentalPaymentId(),
      MaKyThueThang: periodId,
      MaSuatThue: period.MaSuatThue,
      NgayThu: formatDate(d.date || d.NgayThu) || todayStr(),
      SoTien: type === 'refund' ? -amount : amount,
      LoaiGiaoDich: type,
      HinhThuc: rawMethod.indexOf('chuyen') >= 0 || rawMethod === 'bank' ? 'Chuyển khoản' : 'Tiền mặt',
      GhiChu: str(d.note || d.GhiChu),
      CreatedAt: nowStr(),
      UpdatedAt: nowStr()
    };
    appendObject(SHEETS.THUTHUE, item);
    rr4SyncPeriods(new Date());
    return { ok: true, id: item.MaThuThue };
  } catch (err) { return { ok: false, error: 'saveRentalMonthlyPaymentV4: ' + String(err) }; }
}

function rr4RuleConflict(candidate, existing) {
  if (rentalDateKey(candidate.NgayKetThuc) < rentalDateKey(existing.NgayBatDau) || rentalDateKey(existing.NgayKetThuc) < rentalDateKey(candidate.NgayBatDau)) return null;
  var a = rr4ParseRule(candidate.QuyTacTuan), b = rr4ParseRule(existing.QuyTacTuan);
  for (var i = 0; i < a.length; i++) for (var j = 0; j < b.length; j++) if (a[i].weekday === b[j].weekday && rr4Overlap(a[i].startTime, a[i].endTime, b[j].startTime, b[j].endTime)) return { candidate: a[i], existing: b[j] };
  return null;
}

function saveRentalSlotV4(d) {
  try {
    setupSheetsIfMissingOnly();
    var schedules = d && d.scheduleSlots instanceof Array ? d.scheduleSlots : [];
    var name = str(d && d.name), renter = str(d && d.renterName), phone = str(d && d.renterPhone).replace(/\D/g, '');
    var startDate = formatDate(d && d.startDate), endDate = formatDate(d && d.endDate), unitPrice = num(d && d.unitPrice);
    if (!name || !renter || phone.length < 9 || !rr4Date(startDate) || !rr4Date(endDate) || rentalDateKey(startDate) > rentalDateKey(endDate) || unitPrice <= 0 || !schedules.length) return { ok: false, error: 'Thông tin suất thuê chưa hợp lệ.' };
    var parts = [];
    schedules.forEach(function(schedule) {
      var weekday = Number(schedule.weekday), start = str(schedule.startTime), end = str(schedule.endTime);
      if (weekday < 1 || weekday > 6 || !start || !end || start >= end) throw new Error('Lịch tuần chưa hợp lệ.');
      parts.push('T' + (weekday + 1) + ' ' + start + '-' + end);
    });
    var slotId = 'ST-' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().replace(/-/g, '').substring(0, 4).toUpperCase();
    var slot = { MaSuatThue: slotId, TenSuat: name, MaKhachThue: '', NguoiThue: renter, SDTNguoiThue: phone, Phong: str(d.roomName || 'Phòng học'), NgayBatDau: startDate, NgayKetThuc: endDate, QuyTacTuan: parts.join('; '), SoBuoiTuan: schedules.length, DonGiaBuoi: unitPrice, TrangThai: 'active', GhiChu: str(d.note), CreatedAt: nowStr(), UpdatedAt: nowStr() };
    var existing = getRows(SHEETS.SUATTHUE);
    for (var i = 0; i < existing.length; i++) {
      var conflict = rr4RuleConflict(slot, existing[i]);
      if (str(existing[i].TrangThai) !== 'ended' && conflict) return { ok: false, error: 'Trùng lịch phòng với ' + str(existing[i].TenSuat) + ' (' + conflict.existing.startTime + '-' + conflict.existing.endTime + ').' };
    }
    appendObject(SHEETS.SUATTHUE, slot);
    rr4SyncPeriods(new Date());
    return { ok: true, id: slotId };
  } catch (err) { return { ok: false, error: 'saveRentalSlotV4: ' + String(err) }; }
}

function recalculateRentalPeriodsV4() {
  try {
    var startedAt = Date.now(), rows = rr4SyncPeriods(new Date());
    return { ok: true, periods: rows.length, storedSessions: 0, durationMs: Date.now() - startedAt };
  } catch (err) { return { ok: false, error: 'recalculateRentalPeriodsV4: ' + String(err) }; }
}

// ─────────────────────────────────────────────────────────────────────────────
// Thuê phòng V5 - tính theo tháng dương lịch, không sinh/lưu danh sách ca
// ─────────────────────────────────────────────────────────────────────────────

var RENTAL_V5_CONTRACT = '5.0-calendar-month';

function rr5MonthKey(value) {
  var raw = str(value);
  if (/^\d{4}-\d{2}$/.test(raw)) {
    var month = Number(raw.substring(5, 7));
    if (month >= 1 && month <= 12) return raw;
  }
  return Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
}

function rr5MonthBounds(monthKey) {
  var year = Number(monthKey.substring(0, 4)), month = Number(monthKey.substring(5, 7));
  return {
    start: new Date(year, month - 1, 1),
    end: new Date(year, month, 0)
  };
}

function rr5PeriodId(slotId, monthKey) {
  return 'KTT-' + str(slotId) + '-' + monthKey.replace('-', '');
}

function rr5ComputePeriod(slot, monthKey, existing, payments, now) {
  var id = rr5PeriodId(slot.MaSuatThue, monthKey);
  var paidFromRows = payments.filter(function(row) { return str(row.MaKyThueThang) === id; }).reduce(function(sum, row) { return sum + num(row.SoTien); }, 0);
  var frozen = existing && (num(existing.DaThu) > 0 || paidFromRows > 0);
  if (frozen) {
    var frozenDue = num(existing.PhaiThu), frozenPaid = Math.max(num(existing.DaThu), paidFromRows), frozenBalance = Math.max(frozenDue - frozenPaid, 0);
    return {
      MaKyThueThang: id,
      MaSuatThue: slot.MaSuatThue,
      TenSuat: str(existing.TenSuat || slot.TenSuat),
      Thang: str(existing.Thang || monthKey),
      TuNgay: formatDate(existing.TuNgay),
      DenNgay: formatDate(existing.DenNgay),
      SoBuoiKeHoach: num(existing.SoBuoiKeHoach),
      SoBuoiDaDienRa: num(existing.SoBuoiDaDienRa),
      SoBuoiNghi: num(existing.SoBuoiNghi),
      SoBuoiBu: num(existing.SoBuoiBu),
      DonGiaBuoi: num(existing.DonGiaBuoi),
      TamTinh: num(existing.TamTinh || frozenDue),
      PhaiThu: frozenDue,
      DaThu: frozenPaid,
      ConNo: frozenBalance,
      TrangThai: frozenBalance <= 0 ? 'paid' : str(existing.TrangThai || 'unpaid'),
      NgayDenHan: formatDate(existing.NgayDenHan),
      ClosedAt: str(existing.ClosedAt),
      GhiChu: str(existing.GhiChu),
      CreatedAt: str(existing.CreatedAt),
      UpdatedAt: str(existing.UpdatedAt || nowStr())
    };
  }

  var bounds = rr5MonthBounds(monthKey), contractStart = rr4Date(slot.NgayBatDau), contractEnd = rr4Date(slot.NgayKetThuc);
  if (!contractStart || !contractEnd || str(slot.TrangThai) === 'paused') return null;
  var from = contractStart > bounds.start ? contractStart : bounds.start;
  var to = contractEnd < bounds.end ? contractEnd : bounds.end;
  if (from > to) return null;

  var rules = rr4ParseRule(slot.QuyTacTuan), count = 0, lastDate = '';
  for (var date = new Date(from.getTime()); date <= to; date.setDate(date.getDate() + 1)) {
    for (var i = 0; i < rules.length; i++) {
      if (date.getDay() !== rules[i].weekday) continue;
      count++;
      lastDate = rr4Dmy(date);
    }
  }
  if (!count) return null;

  var paid = paidFromRows;
  var planned = count;
  var unitPrice = num(slot.DonGiaBuoi);
  var due = planned * unitPrice;
  var dueDate = lastDate;
  var balance = Math.max(due - paid, 0), status = 'unpaid';
  if (due > 0 && balance <= 0) status = 'paid';
  else if (dueDate && rentalDateKey(todayStr()) > rentalDateKey(dueDate)) status = 'overdue';

  return {
    MaKyThueThang: id,
    MaSuatThue: slot.MaSuatThue,
    TenSuat: slot.TenSuat,
    Thang: monthKey,
    TuNgay: rr4Dmy(from),
    DenNgay: rr4Dmy(to),
    SoBuoiKeHoach: planned,
    SoBuoiDaDienRa: 0,
    SoBuoiNghi: 0,
    SoBuoiBu: 0,
    DonGiaBuoi: unitPrice,
    TamTinh: due,
    PhaiThu: due,
    DaThu: paid,
    ConNo: balance,
    TrangThai: status,
    NgayDenHan: dueDate,
    ClosedAt: status === 'paid' ? (existing && existing.ClosedAt ? existing.ClosedAt : nowStr()) : '',
    GhiChu: 'Kỳ tháng ' + monthKey.substring(5, 7) + '/' + monthKey.substring(0, 4),
    CreatedAt: existing && existing.CreatedAt ? existing.CreatedAt : nowStr(),
    UpdatedAt: nowStr()
  };
}

function rr5BuildSnapshot(monthKey) {
  var slots = getRows(SHEETS.SUATTHUE), existing = getRows(SHEETS.KYTHUETHANG), payments = getRows(SHEETS.THUTHUE), existingById = {};
  existing.forEach(function(row) { existingById[str(row.MaKyThueThang)] = row; });
  var periods = [], activeSlots = [];
  slots.forEach(function(slot) {
    var id = rr5PeriodId(slot.MaSuatThue, monthKey);
    var period = rr5ComputePeriod(slot, monthKey, existingById[id], payments, new Date());
    if (!period) return;
    periods.push(period);
    activeSlots.push(slot);
  });
  periods.sort(function(a, b) { return str(a.TenSuat).localeCompare(str(b.TenSuat)); });
  var ids = {};
  periods.forEach(function(period) { ids[str(period.MaKyThueThang)] = true; });
  return {
    month: monthKey,
    slots: activeSlots,
    monthlyPeriods: periods,
    payments: payments.filter(function(row) { return ids[str(row.MaKyThueThang)]; }),
    pricePlans: rr5ActivePricePlans()
  };
}

function rr5CacheKey(monthKey) {
  return 'ROOM_RENTAL_V5_' + monthKey.replace('-', '');
}

function rr5InvalidateMonth(monthKey) {
  try { CacheService.getScriptCache().remove(rr5CacheKey(monthKey)); } catch (err) {}
}

function rr5CachedSnapshot(monthKey) {
  var cache = CacheService.getScriptCache(), key = rr5CacheKey(monthKey), raw = cache.get(key);
  if (raw) {
    try { return JSON.parse(raw); } catch (err) {}
  }
  var snapshot = rr5BuildSnapshot(monthKey);
  try { cache.put(key, JSON.stringify(snapshot), 120); } catch (err) {}
  return snapshot;
}

function getRoomRentalV5(d) {
  try {
    setupSheetsIfMissingOnly();
    seedRentalPricePlans();
    var startedAt = Date.now(), monthKey = rr5MonthKey(d && d.month), snapshot = rr5CachedSnapshot(monthKey);
    return {
      ok: true,
      contractVersion: RENTAL_V5_CONTRACT,
      month: monthKey,
      slots: snapshot.slots,
      monthlyPeriods: snapshot.monthlyPeriods,
      payments: snapshot.payments,
      pricePlans: snapshot.pricePlans || rr5ActivePricePlans(),
      performance: { summaryOnly: true, generatedSessions: false, storedSessions: 0, durationMs: Date.now() - startedAt }
    };
  } catch (err) { return { ok: false, error: 'getRoomRentalV5: ' + String(err) }; }
}

function rr5UpsertPeriod(period) {
  var row = findRowByValue(SHEETS.KYTHUETHANG, 'MaKyThueThang', period.MaKyThueThang);
  if (row > 0) updateRowObject(SHEETS.KYTHUETHANG, row, period);
  else appendObject(SHEETS.KYTHUETHANG, period);
}

function saveRentalMonthlyPaymentV5(d) {
  try {
    setupSheetsIfMissingOnly();
    seedRentalPricePlans();
    var monthKey = rr5MonthKey(d && d.month), periodId = str(d && (d.periodId || d.MaKyThueThang));
    rr5InvalidateMonth(monthKey);
    var snapshot = rr5BuildSnapshot(monthKey), period = null;
    for (var i = 0; i < snapshot.monthlyPeriods.length; i++) if (str(snapshot.monthlyPeriods[i].MaKyThueThang) === periodId) period = snapshot.monthlyPeriods[i];
    if (!period) return { ok: false, error: 'Không tìm thấy kỳ thuê trong tháng đã chọn.' };
    if (num(period.PhaiThu) <= 0) return { ok: false, error: 'Kỳ thuê không có số tiền phải thu.' };
    if (num(period.ConNo) <= 0) return { ok: false, error: 'Kỳ thuê đã được thu đủ.' };

    var rawMethod = removeVietnamese(str(d.method || d.HinhThuc)).toLowerCase();
    var payment = {
      MaThuThue: makeRentalPaymentId(),
      MaKyThueThang: period.MaKyThueThang,
      MaSuatThue: period.MaSuatThue,
      NgayThu: formatDate(d.date || d.NgayThu) || todayStr(),
      SoTien: num(period.ConNo),
      LoaiGiaoDich: 'collection',
      HinhThuc: rawMethod.indexOf('chuyen') >= 0 || rawMethod === 'bank' ? 'Chuyển khoản' : 'Tiền mặt',
      GhiChu: str(d.note || d.GhiChu) || 'Thu đủ tiền thuê tháng ' + monthKey.substring(5, 7) + '/' + monthKey.substring(0, 4),
      CreatedAt: nowStr(),
      UpdatedAt: nowStr()
    };
    appendObject(SHEETS.THUTHUE, payment);
    period.DaThu = num(period.PhaiThu);
    period.ConNo = 0;
    period.TrangThai = 'paid';
    period.ClosedAt = nowStr();
    period.UpdatedAt = nowStr();
    rr5UpsertPeriod(period);
    rr5InvalidateMonth(monthKey);
    logSystem('saveRentalMonthlyPayment', SHEETS.THUTHUE, payment.MaThuThue, 'Thu đủ ' + period.MaKyThueThang, 'ok');
    return { ok: true, contractVersion: RENTAL_V5_CONTRACT, period: period, payment: payment };
  } catch (err) { return { ok: false, error: 'saveRentalMonthlyPaymentV5: ' + String(err) }; }
}

function rr5InvalidateSlotMonths(startDate, endDate) {
  var start = rr4Date(startDate), end = rr4Date(endDate);
  if (!start || !end) return;
  start = new Date(start.getFullYear(), start.getMonth(), 1);
  for (var i = 0; start <= end && i < 24; i++) {
    rr5InvalidateMonth(Utilities.formatDate(start, TZ, 'yyyy-MM'));
    start.setMonth(start.getMonth() + 1);
  }
}

function rr5ActivePricePlans() {
  return getRows(SHEETS.BANGGIATHUE).filter(function(row) {
    return str(row.TrangThai || 'active') === 'active' && num(row.DonGia) > 0;
  }).sort(function(a, b) {
    return num(a.ThuTu) - num(b.ThuTu) || num(a.DonGia) - num(b.DonGia);
  });
}

function rr5ResolvePricePlan(d) {
  var plans = rr5ActivePricePlans(), requestedId = str(d && d.pricePlanId), requestedPrice = num(d && d.unitPrice);
  if (requestedId) {
    for (var i = 0; i < plans.length; i++) if (str(plans[i].MaBangGia) === requestedId) return plans[i];
    throw new Error('Bảng giá đã chọn không còn hiệu lực.');
  }
  for (var j = 0; j < plans.length; j++) if (num(plans[j].DonGia) === requestedPrice) return plans[j];
  if (requestedPrice > 0) return { MaBangGia: '', TenBangGia: 'Đơn giá cũ', DonGia: requestedPrice, DieuHoa: requestedPrice >= 70000 ? 'Co' : 'Khong' };
  throw new Error('Chưa chọn đơn giá thuê phòng.');
}

function rr5BuildSlotFromInput(d, existingSlot, slotId) {
  var schedules = d && d.scheduleSlots instanceof Array ? d.scheduleSlots : [];
  var name = str(d && d.name), renter = str(d && d.renterName), phone = str(d && d.renterPhone).replace(/\D/g, '');
  var startDate = formatDate(d && d.startDate), endDate = formatDate(d && d.endDate), plan = rr5ResolvePricePlan(d);
  if (!name || !renter || phone.length < 9 || !rr4Date(startDate) || !rr4Date(endDate) || rentalDateKey(startDate) > rentalDateKey(endDate) || (schedules.length !== 2 && schedules.length !== 3)) throw new Error('Thông tin suất thuê chưa hợp lệ.');

  var parts = [], normalized = [];
  schedules.forEach(function(schedule) {
    var weekday = Number(schedule.weekday), start = str(schedule.startTime), end = str(schedule.endTime);
    if (weekday < 1 || weekday > 6 || !start || !end || start >= end) throw new Error('Lịch tuần chưa hợp lệ.');
    for (var i = 0; i < normalized.length; i++) {
      if (normalized[i].weekday === weekday && rr4Overlap(start, end, normalized[i].startTime, normalized[i].endTime)) throw new Error('Các buổi trong cùng suất đang bị trùng giờ.');
    }
    normalized.push({ weekday: weekday, startTime: start, endTime: end });
    parts.push('T' + (weekday + 1) + ' ' + start + '-' + end);
  });

  return {
    MaSuatThue: slotId,
    TenSuat: name,
    MaKhachThue: str(existingSlot && existingSlot.MaKhachThue),
    NguoiThue: renter,
    SDTNguoiThue: phone,
    Phong: str(d.roomName || 'Phòng học'),
    NgayBatDau: startDate,
    NgayKetThuc: endDate,
    QuyTacTuan: parts.join('; '),
    SoBuoiTuan: schedules.length,
    DonGiaBuoi: num(plan.DonGia),
    TrangThai: str(existingSlot && existingSlot.TrangThai) || 'active',
    GhiChu: str(d.note),
    CreatedAt: str(existingSlot && existingSlot.CreatedAt) || nowStr(),
    UpdatedAt: nowStr()
  };
}

function rr5FindSlotConflict(candidate, ignoreSlotId) {
  var existing = getRows(SHEETS.SUATTHUE);
  for (var i = 0; i < existing.length; i++) {
    if (str(existing[i].MaSuatThue) === str(ignoreSlotId) || str(existing[i].TrangThai) === 'ended') continue;
    var conflict = rr4RuleConflict(candidate, existing[i]);
    if (conflict) return { slot: existing[i], conflict: conflict };
  }
  return null;
}

function saveRentalSlotV5(d) {
  try {
    setupSheetsIfMissingOnly();
    seedRentalPricePlans();
    var slotId = 'ST-' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().replace(/-/g, '').substring(0, 4).toUpperCase();
    var slot = rr5BuildSlotFromInput(d, null, slotId), collision = rr5FindSlotConflict(slot, '');
    if (collision) return { ok: false, error: 'Trùng lịch phòng với ' + str(collision.slot.TenSuat) + ' (' + collision.conflict.existing.startTime + '-' + collision.conflict.existing.endTime + ').' };
    appendObject(SHEETS.SUATTHUE, slot);
    rr5InvalidateSlotMonths(slot.NgayBatDau, slot.NgayKetThuc);
    logSystem('saveRentalSlot', SHEETS.SUATTHUE, slotId, 'Tạo suất thuê theo tháng', 'ok');
    return { ok: true, contractVersion: RENTAL_V5_CONTRACT, id: slotId, slot: slot };
  } catch (err) { return { ok: false, error: 'saveRentalSlotV5: ' + String(err) }; }
}

function updateRentalSlotV5(d) {
  try {
    setupSheetsIfMissingOnly();
    seedRentalPricePlans();
    var slotId = str(d && (d.id || d.slotId || d.MaSuatThue)), row = findRowByValue(SHEETS.SUATTHUE, 'MaSuatThue', slotId);
    if (row < 0) return { ok: false, error: 'Không tìm thấy suất thuê cần sửa.' };
    var oldSlot = getObjectAtRow(SHEETS.SUATTHUE, row), slot = rr5BuildSlotFromInput(d, oldSlot, slotId), collision = rr5FindSlotConflict(slot, slotId);
    if (collision) return { ok: false, error: 'Trùng lịch phòng với ' + str(collision.slot.TenSuat) + ' (' + collision.conflict.existing.startTime + '-' + collision.conflict.existing.endTime + ').' };
    updateRowObject(SHEETS.SUATTHUE, row, slot);
    rr5InvalidateSlotMonths(oldSlot.NgayBatDau, oldSlot.NgayKetThuc);
    rr5InvalidateSlotMonths(slot.NgayBatDau, slot.NgayKetThuc);
    logSystem('updateRentalSlot', SHEETS.SUATTHUE, slotId, 'Cập nhật suất thuê; kỳ đã thu được giữ nguyên', 'ok');
    return { ok: true, contractVersion: RENTAL_V5_CONTRACT, id: slotId, slot: slot };
  } catch (err) { return { ok: false, error: 'updateRentalSlotV5: ' + String(err) }; }
}

function getScores() {
  try {
    setupSheetsIfMissingOnly();
    var readRows = createSnapshotReader();
    var assessments = readRows(SHEETS.BAIKIEMTRA);
    var scores = readRows(SHEETS.KETQUADIEM);
    var enrollments = readRows(SHEETS.DANGKYLOP);
    var students = readRows(SHEETS.HOCSINH);
    return {
      ok: true,
      contractVersion: SCORES_CONTRACT_VERSION,
      assessments: assessments,
      scores: scores,
      enrollments: enrollments,
      rosters: buildAssessmentRosterMap(assessments, enrollments, students),
      versions: buildAssessmentVersionMap(assessments, scores)
    };
  } catch (err) {
    return { ok: false, error: 'getScores: ' + String(err) };
  }
}

function lookupStudentPortal(d) {
  try {
    var maHS = str(d.studentId || d.maHS || d.id).toUpperCase();
    var lookupPhone = normalizeLookupPhone(d.parentPhone || d.phone || d.sdt);
    if (!maHS || lookupPhone.length < 10) {
      return { ok: false, error: 'Không tìm thấy thông tin phù hợp.' };
    }

    var readRows = createSnapshotReader();
    var studentsRaw = readRows(SHEETS.HOCSINH);
    var classesRaw = readRows(SHEETS.LOPHOC);
    var regsRaw = readRows(SHEETS.DANGKYLOP);
    var teachersRaw = readRows(SHEETS.GIAOVIEN);
    var lessonsRaw = readRows(SHEETS.BUOIHOC);
    var attRaw = readRows(SHEETS.DIEMDANH);
    var paymentsRaw = readRows(SHEETS.HOCPHI);

    var student = null;
    for (var i = 0; i < studentsRaw.length; i++) {
      if (studentIdOf(studentsRaw[i]).toUpperCase() === maHS) {
        student = studentsRaw[i];
        break;
      }
    }
    if (!student) return { ok: false, error: 'Không tìm thấy thông tin phù hợp.' };

    var storedPhone = str(student.SDTPhuHuynh || student.SDT || student.parentPhone || student['Số điện thoại phụ huynh (Zalo)']);
    if (!lookupPhoneMatches(storedPhone, lookupPhone)) {
      return { ok: false, error: 'Không tìm thấy thông tin phù hợp.' };
    }

    var teacherMap = buildTeacherMap(teachersRaw);
    var teacherNameToId = buildTeacherNameToId(teachersRaw);
    var classMap = buildClassMap(classesRaw);
    var activeRegByStudent = buildActiveRegistrationMap(regsRaw);
    var reg = activeRegByStudent[maHS] || null;
    var classId = reg ? registrationClassIdOf(reg) : '';
    var cls = classId ? classMap[classId] : null;
    var teacherId = cls ? classTeacherIdOf(cls, teacherNameToId) : '';
    var teacher = teacherId ? teacherMap[teacherId] : null;
    var studentName = str(student.HoTen || student.name || student['Họ và tên học sinh']) || maHS;
    var tuitionAmount = cls ? num(cls.HocPhiMacDinh) : 0;
    if (!tuitionAmount) tuitionAmount = num(getConfig('baseTuition'));
    var scheduleSlots = cls ? [cls.Buoi1, cls.Buoi2, cls.Buoi3].filter(function(slot) { return !!str(slot); }).length : 0;
    var tuitionTarget = scheduleSlots >= 3 ? 12 : scheduleSlots >= 2 ? 8 : scheduleSlots === 1 ? 4 : 0;

    var payments = paymentsRaw
      .filter(function(p) {
        return str(p.MaHS || p.maHS || p.studentId || p['Mã HS']).toUpperCase() === maHS;
      })
      .map(function(p) {
        var th = num(p.ThangHP || p.Thang);
        var yr = num(p.NamHP || p.Nam);
        return {
          id: str(p.MaPhieuThu),
          docNum: str(p.MaPhieuThu),
          date: formatDate(p.NgayThu),
          amount: num(p.SoTien),
          method: str(p.HinhThuc),
          note: str(p.GhiChu),
          thangHP: th,
          namHP: yr,
          maLop: str(p.MaLop || p.classId || p['Mã Lớp']),
          status: str(p.TrangThai || p.DaDong || p.status) || 'paid'
        };
      })
      .sort(function(a, b) {
        return parseDMY(b.date) - parseDMY(a.date);
      });

    var lessonMap = {};
    lessonsRaw.forEach(function(l) {
      var lessonId = str(l.MaBuoi);
      if (lessonId) lessonMap[lessonId] = l;
    });

    var attendance = attRaw
      .filter(function(a) {
        return studentIdOf(a).toUpperCase() === maHS;
      })
      .map(function(a) {
        var lessonId = str(a.MaBuoi);
        var lesson = lessonMap[lessonId] || {};
        var lessonClassId = str(lesson.MaLop || lesson.classId || lesson['Mã Lớp']);
        return {
          lessonId: lessonId,
          date: formatDate(lesson.Ngay),
          classId: lessonClassId,
          caDay: str(lesson.CaDay),
          status: statusCodeToVi(normalizeAttendanceStatus(a.TrangThai)),
          note: str(a.GhiChu),
          type: str(a.LoaiDiemDanh || 'regular') === 'extra' ? 'extra' : 'regular',
          content: str(lesson.NoiDung)
        };
      })
      .filter(function(a) {
        return !!a.lessonId && !!a.date;
      })
      .sort(function(a, b) {
        return parseDMY(b.date) - parseDMY(a.date);
      });

    return {
      ok: true,
      student: {
        id: maHS,
        name: studentName,
        classId: classId,
        grade: str(student.Khoi),
        school: str(student.Truong),
        teacher: teacher ? teacherNameOf(teacher) : '',
        parentName: str(student.TenPhuHuynh || student.PhuHuynh || student.parentName || student['Họ và tên phụ huynh']),
        status: normalizeGeneralStatus(student.TrangThai || student.status) || 'active',
        startDate: formatDate(student.NgayBatDau),
        endDate: formatDate(student.NgayKetThuc)
      },
      tuitionAmount: tuitionAmount,
      tuitionCycle: {
        target: tuitionTarget,
        collectionThreshold: tuitionTarget ? Math.ceil(tuitionTarget / 2) : 0
      },
      payments: payments,
      attendance: attendance,
      generatedAt: nowStr()
    };
  } catch (err) {
    try {
      logSystem('lookupStudentPortal', SHEETS.HOCSINH, str(d.studentId || d.maHS || d.id), String(err), 'error');
    } catch (logErr) {}
    return { ok: false, error: 'Không tìm thấy thông tin phù hợp.' };
  }
}

// ─────────────────────────────────────────────────────────────
// HocSinh actions
// ─────────────────────────────────────────────────────────────

function saveHS(d) {
  try {
    setupSheetsIfMissingOnly();
    var obj = normalizeStudentInput(d);
    if (!obj.MaHS) obj.MaHS = makeSequentialId(SHEETS.HOCSINH, 'MaHS', 'HS', 3);
    obj.CreatedAt = obj.CreatedAt || nowStr();
    obj.UpdatedAt = nowStr();

    appendObject(SHEETS.HOCSINH, obj);

    var classId = str(d.classId || d.MaLop || d['Mã Lớp']);
    if (classId) {
      ensureActiveEnrollment(obj.MaHS, classId, obj.NgayBatDau || todayStr(), '');
    }

    logSystem('saveHS', SHEETS.HOCSINH, obj.MaHS, 'Created student ' + obj.HoTen, 'ok');
    return { ok: true, id: obj.MaHS };
  } catch (err) {
    return { ok: false, error: 'saveHS: ' + String(err) };
  }
}

function updateHS(d) {
  try {
    setupSheetsIfMissingOnly();
    var obj = normalizeStudentInput(d);
    if (!obj.MaHS) return { ok: false, error: 'Missing MaHS/id' };

    var row = findStudentRow(obj.MaHS);
    var existing = row > 0 ? getObjectAtRow(SHEETS.HOCSINH, row) : null;

    if (existing) {
      obj.CreatedAt = existing.CreatedAt || obj.CreatedAt || nowStr();
    } else {
      obj.CreatedAt = obj.CreatedAt || nowStr();
    }
    obj.UpdatedAt = nowStr();

    if (row > 0) updateRowObject(SHEETS.HOCSINH, row, obj);
    else appendObject(SHEETS.HOCSINH, obj);

    var classId = str(d.classId || d.MaLop || d['Mã Lớp']);
    var previousStatus = existing ? normalizeGeneralStatus(existing.TrangThai || existing.status) : '';
    if (obj.TrangThai === 'inactive') {
      closeActiveEnrollments(obj.MaHS, obj.NgayKetThuc || todayStr(), 'inactive', 'Đóng khi học sinh nghỉ học');
    } else if (classId) {
      var openEnrollments = getOpenEnrollments(obj.MaHS);
      var hasOtherOpenClass = openEnrollments.some(function(registration) {
        return registrationClassIdOf(registration) !== classId;
      });
      var effectiveDate = formatDate(d.transferDate || d.statusChangeDate || d.reactivationDate);
      if (!effectiveDate) {
        effectiveDate = previousStatus === 'inactive' || hasOtherOpenClass
          ? todayStr()
          : (obj.NgayBatDau || todayStr());
      }
      ensureActiveEnrollment(obj.MaHS, classId, effectiveDate, hasOtherOpenClass ? 'Chuyển lớp' : '');
    }

    logSystem('updateHS', SHEETS.HOCSINH, obj.MaHS, 'Updated student ' + obj.HoTen, 'ok');
    return { ok: true, id: obj.MaHS };
  } catch (err) {
    return { ok: false, error: 'updateHS: ' + String(err) };
  }
}

function transferStudents(d) {
  try {
    setupSheetsIfMissingOnly();
    var students = Array.isArray(d.students) ? d.students : [];
    var targetClassId = str(d.targetClassId || d.classId || d.MaLop);
    var transferDate = formatDate(d.transferDate);
    if (!students.length) return { ok: false, error: 'Danh sách chuyển lớp đang trống.' };
    if (!targetClassId || findClassRow(targetClassId) < DATA_START) return { ok: false, error: 'Lớp đích không hợp lệ.' };
    if (!transferDate) return { ok: false, error: 'Ngày chuyển lớp không hợp lệ.' };

    students.forEach(function(student) {
      var studentId = studentIdOf(student);
      if (!studentId || findStudentRow(studentId) < DATA_START) throw new Error('Không tìm thấy học sinh ' + studentId + '.');
      getOpenEnrollments(studentId).forEach(function(registration) {
        if (registrationClassIdOf(registration) === targetClassId) return;
        var startDate = formatDate(registration.NgayVao || registration.startDate);
        if (startDate && parseDMY(transferDate) <= parseDMY(startDate)) {
          throw new Error('Ngày chuyển lớp của ' + studentId + ' phải sau ngày bắt đầu lớp hiện tại.');
        }
      });
    });

    var ids = [];
    students.forEach(function(student) {
      var payload = {};
      Object.keys(student).forEach(function(key) { payload[key] = student[key]; });
      payload.id = studentIdOf(student);
      payload.classId = targetClassId;
      payload.transferDate = transferDate;
      payload.status = 'active';
      var result = updateHS(payload);
      if (!result || result.ok !== true) throw new Error(result && result.error ? result.error : 'Không thể chuyển lớp.');
      ids.push(payload.id);
    });
    logSystem('transferStudents', SHEETS.DANGKYLOP, ids.join(','), 'Transferred to ' + targetClassId + ' from ' + transferDate, 'ok');
    return { ok: true, ids: ids, targetClassId: targetClassId, transferDate: transferDate };
  } catch (err) {
    return { ok: false, error: 'transferStudents: ' + String(err) };
  }
}

function deleteHS(d) {
  try {
    var id = str(d.id || d.MaHS || d.maHS || d.studentId || d['Mã HS']);
    if (!id) return { ok: false, error: 'Missing student id' };

    var references = {
      payments: getRows(SHEETS.HOCPHI).filter(function(row) { return str(row.MaHS) === id; }).length,
      attendance: getRows(SHEETS.DIEMDANH).filter(function(row) { return str(row.MaHS) === id; }).length,
      scores: getRows(SHEETS.KETQUADIEM).filter(function(row) { return str(row.MaHS) === id; }).length
    };
    if (references.payments || references.attendance || references.scores) {
      return { ok: false, error: 'Không thể xóa học sinh đã có dữ liệu nghiệp vụ. Hãy chuyển sang trạng thái Đã nghỉ.', references: references };
    }

    var row = findStudentRow(id);
    if (row > 0) {
      getSheet(SHEETS.HOCSINH).deleteRow(row);
    }

    // Xóa các đăng ký lớp liên quan để app không còn thấy học sinh trong lớp.
    deleteRowsByAnyValue(SHEETS.DANGKYLOP, ['MaHS', 'maHS', 'studentId', 'Mã HS'], id);

    logSystem('deleteHS', SHEETS.HOCSINH, id, 'Deleted student', 'ok');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: 'deleteHS: ' + String(err) };
  }
}

function normalizeStudentInput(d) {
  var name = str(d.HoTen || d.name || d['Họ và tên học sinh']);
  var parentName = str(d.TenPhuHuynh || d.PhuHuynh || d.parentName || d['Họ và tên phụ huynh']);
  var parentPhone = str(d.SDTPhuHuynh || d.SDT || d.parentPhone || d['Số điện thoại phụ huynh (Zalo)']);
  var studentPhone = str(d.SDTHocSinh || d.studentPhone || d['Số điện thoại học sinh']);
  var status = normalizeGeneralStatus(d.TrangThai || d.status || d['Trạng thái']) || 'active';
  var startDate = formatDate(d.NgayBatDau || d.startDate || d['Ngày bắt đầu']) || todayStr();
  var endDate = formatDate(d.NgayKetThuc || d.endDate || d['Ngày kết thúc']);

  return {
    MaHS: str(d.MaHS || d.maHS || d.studentId || d.id || d['Mã HS']),
    HoTen: name,
    name: name,
    NgaySinh: formatDate(d.NgaySinh || d.dob || d['Ngày tháng năm sinh']),
    CoSo: str(d.CoSo || d.branch || d['Cơ sở học tập']),
    Khoi: normalizeGrade(d.Khoi || d.grade || d['Khối lớp hiện tại']),
    Truong: str(d.Truong || d.school || d['Trường đang học']),
    TenPhuHuynh: parentName,
    PhuHuynh: parentName,
    parentName: parentName,
    SDT: parentPhone,
    SDTPhuHuynh: parentPhone,
    parentPhone: parentPhone,
    SDTHocSinh: studentPhone,
    studentPhone: studentPhone,
    DiaChi: str(d.DiaChi || d.address || d['Địa chỉ thường trú']),
    HocLucToan: str(d.HocLucToan || d.academicLevel || d['Học lực môn Toán hiện tại']),
    MucTieu: str(d.MucTieu || d.goal || d['Mục tiêu điểm số học kỳ tới']),
    CanHoTro: str(d.CanHoTro || d.supportNeeded || d['Kiến thức em cần hỗ trợ thêm']),
    TrangThai: status,
    status: status,
    NgayBatDau: startDate,
    startDate: startDate,
    NgayKetThuc: endDate,
    endDate: endDate,
    LyDoNghi: str(d.LyDoNghi || d.reason || ''),
    FacebookURL: str(d.FacebookURL || d.facebookUrl || d['Facebook URL']),
    GhiChu: str(d.GhiChu || d.notes || d['Ghi chú'] || d['Ghi chu GV'])
  };
}

// ─────────────────────────────────────────────────────────────
// LopHoc actions
// ─────────────────────────────────────────────────────────────

function saveClass(d) {
  try {
    setupSheetsIfMissingOnly();
    var obj = normalizeClassInput(d);
    if (!obj.MaLop) return { ok: false, error: 'Missing MaLop' };
    obj.CreatedAt = obj.CreatedAt || nowStr();
    obj.UpdatedAt = nowStr();
    appendObject(SHEETS.LOPHOC, obj);

    logSystem('saveClass', SHEETS.LOPHOC, obj.MaLop, 'Created class ' + obj.TenLop, 'ok');
    return { ok: true, id: obj.MaLop };
  } catch (err) {
    return { ok: false, error: 'saveClass: ' + String(err) };
  }
}

function updateClass(d) {
  try {
    setupSheetsIfMissingOnly();
    var obj = normalizeClassInput(d);
    if (!obj.MaLop) return { ok: false, error: 'Missing MaLop' };

    var row = findClassRow(obj.MaLop);
    var existing = row > 0 ? getObjectAtRow(SHEETS.LOPHOC, row) : null;
    obj.CreatedAt = existing && existing.CreatedAt ? existing.CreatedAt : (obj.CreatedAt || nowStr());
    obj.UpdatedAt = nowStr();

    if (row > 0) updateRowObject(SHEETS.LOPHOC, row, obj);
    else appendObject(SHEETS.LOPHOC, obj);

    logSystem('updateClass', SHEETS.LOPHOC, obj.MaLop, 'Updated class ' + obj.TenLop, 'ok');
    return { ok: true, id: obj.MaLop };
  } catch (err) {
    return { ok: false, error: 'updateClass: ' + String(err) };
  }
}

function deleteClass(d) {
  try {
    var id = str(d.MaLop || d['Ma Lop'] || d['Mã Lớp'] || d.id);
    if (!id) return { ok: false, error: 'Missing class id' };

    var references = {
      enrollments: getRows(SHEETS.DANGKYLOP).filter(function(row) { return registrationClassIdOf(row) === id; }).length,
      lessons: getRows(SHEETS.BUOIHOC).filter(function(row) { return str(row.MaLop) === id; }).length,
      payments: getRows(SHEETS.HOCPHI).filter(function(row) { return str(row.MaLop) === id; }).length,
      assessments: getRows(SHEETS.BAIKIEMTRA).filter(function(row) { return str(row.MaLop) === id; }).length
    };
    if (references.enrollments || references.lessons || references.payments || references.assessments) {
      return { ok: false, error: 'Không thể xóa lớp đã có dữ liệu liên kết. Hãy chuyển lớp sang trạng thái ngừng hoạt động.', references: references };
    }

    var row = findClassRow(id);
    if (row > 0) getSheet(SHEETS.LOPHOC).deleteRow(row);

    logSystem('deleteClass', SHEETS.LOPHOC, id, 'Deleted class', 'ok');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: 'deleteClass: ' + String(err) };
  }
}

function normalizeClassInput(d) {
  var teacherNameOrId = str(d.MaGV || d.teacherId || d.GiaoVien || d.TenGV || d.teacherName || d['Giáo viên']);
  var maGV = teacherNameOrId;
  if (teacherNameOrId && !teacherNameOrId.match(/^GV/i)) {
    maGV = findTeacherIdByName(teacherNameOrId) || teacherNameOrId;
  }
  var teacherName = teacherNameOrId;
  if (maGV && maGV.match(/^GV/i)) {
    teacherName = findTeacherNameById(maGV) || teacherNameOrId;
  }

  return {
    MaLop: str(d.MaLop || d['Ma Lop'] || d['Mã Lớp']),
    TenLop: str(d.TenLop || d['Tên Lớp']),
    NamHoc: str(d.NamHoc || getConfig('schoolYear') || '2026-2027'),
    Khoi: normalizeGrade(d.Khoi || d['Khối']),
    CoSo: str(d.CoSo || d['Cơ sở']),
    MaGV: maGV,
    teacherId: maGV,
    GiaoVien: teacherName,
    TenGV: teacherName,
    teacherName: teacherName,
    TrangThai: normalizeGeneralStatus(d.TrangThai || d.status) || 'active',
    HocPhiMacDinh: num(d.HocPhiMacDinh || d.tuition || getConfig('baseTuition') || 0),
    Buoi1: str(d.Buoi1 || d['Buổi 1']),
    Buoi2: str(d.Buoi2 || d['Buổi 2']),
    Buoi3: str(d.Buoi3 || d['Buổi 3']),
    NgayBatDau: formatDate(d.NgayBatDau || d.startDate),
    NgayKetThuc: formatDate(d.NgayKetThuc || d.endDate),
    GhiChu: str(d.GhiChu || d.notes)
  };
}

// ─────────────────────────────────────────────────────────────
// HocPhi actions
// ─────────────────────────────────────────────────────────────

function savePayment(d) {
  try {
    setupSheetsIfMissingOnly();
    var obj = normalizePaymentInput(d);
    var error = validatePayment(obj);
    if (error) return { ok: false, error: error };
    if (!obj.MaPhieuThu) obj.MaPhieuThu = makePaymentId(obj.MaHS, obj.ThangHP, obj.NamHP);
    obj.CreatedAt = obj.CreatedAt || nowStr();
    obj.UpdatedAt = nowStr();

    appendObject(SHEETS.HOCPHI, obj);
    logSystem('savePayment', SHEETS.HOCPHI, obj.MaPhieuThu, 'Created payment', 'ok');
    return { ok: true, id: obj.MaPhieuThu };
  } catch (err) {
    return { ok: false, error: 'savePayment: ' + String(err) };
  }
}

function updatePayment(d) {
  try {
    setupSheetsIfMissingOnly();
    var obj = normalizePaymentInput(d);
    var error = validatePayment(obj);
    if (error) return { ok: false, error: error };
    if (!obj.MaPhieuThu) return savePayment(d);

    var row = findRowByValue(SHEETS.HOCPHI, 'MaPhieuThu', obj.MaPhieuThu);
    var existing = row > 0 ? getObjectAtRow(SHEETS.HOCPHI, row) : null;
    obj.CreatedAt = existing && existing.CreatedAt ? existing.CreatedAt : (obj.CreatedAt || nowStr());
    obj.UpdatedAt = nowStr();

    if (row > 0) updateRowObject(SHEETS.HOCPHI, row, obj);
    else appendObject(SHEETS.HOCPHI, obj);

    logSystem('updatePayment', SHEETS.HOCPHI, obj.MaPhieuThu, 'Updated payment', 'ok');
    return { ok: true, id: obj.MaPhieuThu };
  } catch (err) {
    return { ok: false, error: 'updatePayment: ' + String(err) };
  }
}

function deletePayment(d) {
  try {
    var id = str(d.id || d.MaPhieuThu || d.docNum || d.soCT);
    if (!id) return { ok: false, error: 'Missing payment id' };

    var row = findRowByValue(SHEETS.HOCPHI, 'MaPhieuThu', id);
    if (row > 0) getSheet(SHEETS.HOCPHI).deleteRow(row);

    logSystem('deletePayment', SHEETS.HOCPHI, id, 'Deleted payment', 'ok');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: 'deletePayment: ' + String(err) };
  }
}

function normalizePaymentInput(d) {
  var maHS = str(d.MaHS || d.maHS || d.studentId || d['Mã HS']);
  var thang = num(d.ThangHP || d.Thang || d.thangHP || d.month);
  var nam = num(d.NamHP || d.Nam || d.namHP || d.year);
  var date = formatDate(d.NgayThu || d.date || d.timeStamp) || todayStr();
  var classId = str(d.MaLop || d.classId || d['Mã Lớp']) || getActiveClassId(maHS, date);
  var status = str(d.TrangThai || d.DaDong || d.status || 'paid');

  return {
    MaPhieuThu: str(d.MaPhieuThu || d.soCT || d.docNum || d.id),
    NgayThu: date,
    MaHS: maHS,
    MaLop: classId,
    ThangHP: thang,
    Thang: thang,
    NamHP: nam,
    Nam: nam,
    SoTien: num(d.SoTien || d.soTien || d.amount),
    HinhThuc: normalizePaymentMethod(d.HinhThuc || d.method),
    NguoiNop: str(d.NguoiNop || d.nguoiNop || d.payer),
    NguoiThu: str(d.NguoiThu || d.collector || ''),
    TrangThai: status,
    DaDong: status,
    GhiChu: str(d.GhiChu || d.note || d.notes)
  };
}

function validatePayment(obj) {
  if (!(num(obj.SoTien) > 0)) return 'Số tiền thu phải lớn hơn 0.';
  return '';
}

// ─────────────────────────────────────────────────────────────
// ChiPhi actions
// ─────────────────────────────────────────────────────────────

function saveExpense(d) {
  try {
    setupSheetsIfMissingOnly();
    var obj = normalizeExpenseInput(d);
    var error = validateExpense(obj);
    if (error) return { ok: false, error: error };
    if (!obj.MaPhieuChi) obj.MaPhieuChi = makeExpenseId();
    obj.CreatedAt = obj.CreatedAt || nowStr();
    obj.UpdatedAt = nowStr();

    appendObject(SHEETS.CHIPHI, obj);
    logSystem('saveExpense', SHEETS.CHIPHI, obj.MaPhieuChi, 'Created expense', 'ok');
    return { ok: true, id: obj.MaPhieuChi };
  } catch (err) {
    return { ok: false, error: 'saveExpense: ' + String(err) };
  }
}

function updateExpense(d) {
  try {
    setupSheetsIfMissingOnly();
    var obj = normalizeExpenseInput(d);
    var error = validateExpense(obj);
    if (error) return { ok: false, error: error };
    if (!obj.MaPhieuChi) return saveExpense(d);

    var row = findRowByValue(SHEETS.CHIPHI, 'MaPhieuChi', obj.MaPhieuChi);
    var existing = row > 0 ? getObjectAtRow(SHEETS.CHIPHI, row) : null;
    obj.CreatedAt = existing && existing.CreatedAt ? existing.CreatedAt : (obj.CreatedAt || nowStr());
    obj.UpdatedAt = nowStr();

    if (row > 0) updateRowObject(SHEETS.CHIPHI, row, obj);
    else appendObject(SHEETS.CHIPHI, obj);

    logSystem('updateExpense', SHEETS.CHIPHI, obj.MaPhieuChi, 'Updated expense', 'ok');
    return { ok: true, id: obj.MaPhieuChi };
  } catch (err) {
    return { ok: false, error: 'updateExpense: ' + String(err) };
  }
}

function deleteExpense(d) {
  try {
    var id = str(d.id || d.MaPhieuChi || d.docNum || d.soCT);
    if (!id) return { ok: false, error: 'Missing expense id' };

    var row = findRowByValue(SHEETS.CHIPHI, 'MaPhieuChi', id);
    if (row > 0) getSheet(SHEETS.CHIPHI).deleteRow(row);

    logSystem('deleteExpense', SHEETS.CHIPHI, id, 'Deleted expense', 'ok');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: 'deleteExpense: ' + String(err) };
  }
}

function normalizeExpenseInput(d) {
  return {
    MaPhieuChi: str(d.MaPhieuChi || d.soCT || d.docNum || d.id),
    NgayChi: formatDate(d.NgayChi || d.date) || todayStr(),
    NguoiChi: str(d.NguoiChi || d.spender),
    HangMuc: str(d.HangMuc || d.category),
    SoTien: num(d.SoTien || d.amount),
    NoiDung: str(d.NoiDung || d.description),
    MaLop: str(d.MaLop || d.classId || ''),
    MaGV: str(d.MaGV || d.teacherId || ''),
    TrangThai: str(d.TrangThai || d.status || 'active'),
    GhiChu: str(d.GhiChu || d.note || '')
  };
}

function validateExpense(obj) {
  if (!(num(obj.SoTien) > 0)) return 'Số tiền chi phải lớn hơn 0.';
  return '';
}

// ─────────────────────────────────────────────────────────────
// Thuê phòng actions - independent from HocPhi/ChiPhi and all center reports
// Diem so actions - isolated from attendance and lesson logs
function scoreRowsForAssessment(scores, assessmentId) {
  return (scores || []).filter(function(item) { return str(item.MaBaiKT) === str(assessmentId); });
}

function scoreVersionForAssessment(assessment, scores) {
  var stableAssessment = {
    MaBaiKT: str(assessment.MaBaiKT),
    TenBaiKT: str(assessment.TenBaiKT),
    MaLop: str(assessment.MaLop),
    MaBuoi: str(assessment.MaBuoi),
    NgayKiemTra: formatDate(assessment.NgayKiemTra),
    LoaiBaiKT: str(assessment.LoaiBaiKT),
    ChuyenDe: str(assessment.ChuyenDe),
    DiemToiDa: num(assessment.DiemToiDa),
    TrongSo: num(assessment.TrongSo),
    MaGV: str(assessment.MaGV),
    TrangThai: str(assessment.TrangThai),
    GhiChu: str(assessment.GhiChu),
    UpdatedAt: str(assessment.UpdatedAt)
  };
  var stableScores = scoreRowsForAssessment(scores, assessment.MaBaiKT).map(function(item) {
    return {
      MaKetQua: str(item.MaKetQua),
      MaHS: str(item.MaHS),
      Diem: item.Diem === '' || item.Diem == null ? '' : num(item.Diem),
      TrangThai: str(item.TrangThai),
      NhanXet: str(item.NhanXet),
      UpdatedAt: str(item.UpdatedAt)
    };
  }).sort(function(a, b) { return a.MaHS.localeCompare(b.MaHS); });
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify({ assessment: stableAssessment, scores: stableScores }));
  return Utilities.base64EncodeWebSafe(digest).replace(/=+$/g, '');
}

function buildAssessmentVersionMap(assessments, scores) {
  var versions = {};
  (assessments || []).forEach(function(assessment) {
    var id = str(assessment.MaBaiKT);
    if (id) versions[id] = scoreVersionForAssessment(assessment, scores || []);
  });
  return versions;
}

function scoreConflictOf(assessment, scores, d) {
  var expectedUpdatedAt = str(d.expectedUpdatedAt || d.ExpectedUpdatedAt);
  if (expectedUpdatedAt && expectedUpdatedAt !== str(assessment.UpdatedAt)) {
    return { ok: false, code: 'SCORE_CONFLICT', error: 'Bài kiểm tra đã được cập nhật ở phiên khác. Dữ liệu mới đã được tải lại.' };
  }
  var expectedVersion = str(d.expectedVersion || d.ExpectedVersion);
  if (expectedVersion && expectedVersion !== scoreVersionForAssessment(assessment, scores || [])) {
    return { ok: false, code: 'SCORE_CONFLICT', error: 'Điểm của bài kiểm tra đã thay đổi ở phiên khác. Dữ liệu mới đã được tải lại.' };
  }
  return null;
}

function sameStringSet(left, right) {
  var a = (left || []).map(str).filter(Boolean).sort();
  var b = (right || []).map(str).filter(Boolean).sort();
  if (a.length !== b.length) return false;
  for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function scoreStudentEligibleAtDate(student, assessmentDate) {
  if (!student) return false;
  var studentStatus = normalizeGeneralStatus(student.TrangThai || student.status);
  var studentEndDate = student.NgayKetThuc || student.endDate;
  if (studentStatus === 'inactive' && !str(studentEndDate)) return false;
  return isDateInRange(assessmentDate, student.NgayBatDau || student.startDate, studentEndDate);
}

function assessmentRosterIdsFromRows(assessment, registrations, studentsById) {
  var roster = {};
  var classId = str(assessment.MaLop);
  var assessmentDate = formatDate(assessment.NgayKiemTra) || todayStr();
  (registrations || []).forEach(function(registration) {
    if (registrationClassIdOf(registration) !== classId) return;
    if (!isDateInRange(assessmentDate, registration.NgayVao || registration.startDate, registration.NgayRa || registration.endDate)) return;
    var studentId = registrationStudentIdOf(registration);
    if (studentId && scoreStudentEligibleAtDate(studentsById[studentId], assessmentDate)) roster[studentId] = true;
  });
  return Object.keys(roster).sort();
}

function buildAssessmentRosterMap(assessments, registrations, students) {
  var studentsById = {};
  (students || []).forEach(function(student) {
    var id = studentIdOf(student);
    if (id) studentsById[id] = student;
  });
  var result = {};
  (assessments || []).forEach(function(assessment) {
    var id = str(assessment.MaBaiKT);
    if (id) result[id] = assessmentRosterIdsFromRows(assessment, registrations || [], studentsById);
  });
  return result;
}

function normalizeAssessmentInput(d) {
  return {
    MaBaiKT: str(d.MaBaiKT || d.id),
    TenBaiKT: str(d.TenBaiKT || d.name),
    MaLop: str(d.MaLop || d.classId),
    MaBuoi: str(d.MaBuoi || d.lessonId),
    NgayKiemTra: formatDate(d.NgayKiemTra || d.date) || todayStr(),
    LoaiBaiKT: str(d.LoaiBaiKT || d.type || 'quick'),
    ChuyenDe: str(d.ChuyenDe || d.topic),
    DiemToiDa: num(d.DiemToiDa != null ? d.DiemToiDa : d.maxScore),
    TrongSo: num(d.TrongSo != null ? d.TrongSo : d.weight) || 1,
    MaGV: str(d.MaGV || d.teacherId),
    TrangThai: str(d.TrangThai || d.status || 'entering'),
    GhiChu: str(d.GhiChu || d.note)
  };
}

function validateAssessment(obj) {
  if (!obj.TenBaiKT) return 'Thiếu tên bài kiểm tra.';
  if (!obj.MaLop) return 'Thiếu lớp của bài kiểm tra.';
  if (!obj.NgayKiemTra) return 'Thiếu ngày kiểm tra.';
  if (!(obj.DiemToiDa > 0)) return 'Thang điểm phải lớn hơn 0.';
  if (!(obj.TrongSo > 0)) return 'Trọng số phải lớn hơn 0.';
  if (['draft', 'entering', 'finalized'].indexOf(obj.TrangThai) < 0) return 'Trạng thái bài kiểm tra không hợp lệ.';
  return '';
}

function saveAssessment(d) {
  try {
    setupSheetsIfMissingOnly();
    var obj = normalizeAssessmentInput(d);
    var error = validateAssessment(obj);
    if (error) return { ok: false, error: error };
    obj.MaBaiKT = makeAssessmentId(obj.NgayKiemTra);
    obj.TrangThai = obj.TrangThai === 'finalized' ? 'entering' : obj.TrangThai;
    obj.CreatedAt = nowStr();
    obj.UpdatedAt = nowStr();
    appendObject(SHEETS.BAIKIEMTRA, obj);
    logSystem('saveAssessment', SHEETS.BAIKIEMTRA, obj.MaBaiKT, 'Created assessment', 'ok');
    return { ok: true, id: obj.MaBaiKT, assessment: obj };
  } catch (err) {
    return { ok: false, error: 'saveAssessment: ' + String(err) };
  }
}

function updateAssessment(d) {
  try {
    setupSheetsIfMissingOnly();
    var id = str(d.MaBaiKT || d.id);
    var row = findRowByValue(SHEETS.BAIKIEMTRA, 'MaBaiKT', id);
    if (row < DATA_START) return { ok: false, error: 'Không tìm thấy bài kiểm tra.' };
    var existing = getObjectAtRow(SHEETS.BAIKIEMTRA, row);
    if (str(existing.TrangThai) === 'finalized') return { ok: false, error: 'Bài đã chốt. Hãy mở lại trước khi sửa.' };
    var conflict = scoreConflictOf(existing, getRows(SHEETS.KETQUADIEM), d);
    if (conflict) return conflict;
    var obj = normalizeAssessmentInput(d);
    obj.MaBaiKT = id;
    obj.TrangThai = str(existing.TrangThai || 'entering');
    obj.CreatedAt = existing.CreatedAt || nowStr();
    obj.UpdatedAt = nowStr();
    var error = validateAssessment(obj);
    if (error) return { ok: false, error: error };
    updateRowObject(SHEETS.BAIKIEMTRA, row, obj);
    logSystem('updateAssessment', SHEETS.BAIKIEMTRA, id, 'Updated assessment', 'ok');
    return { ok: true, id: id, assessment: obj };
  } catch (err) {
    return { ok: false, error: 'updateAssessment: ' + String(err) };
  }
}

function deleteAssessment(d) {
  try {
    setupSheetsIfMissingOnly();
    var id = str(d.MaBaiKT || d.id);
    var row = findRowByValue(SHEETS.BAIKIEMTRA, 'MaBaiKT', id);
    if (row < DATA_START) return { ok: false, error: 'Không tìm thấy bài kiểm tra.' };
    var existing = getObjectAtRow(SHEETS.BAIKIEMTRA, row);
    if (str(existing.TrangThai) === 'finalized') return { ok: false, error: 'Bài đã chốt. Hãy mở lại trước khi xóa.' };
    var allScores = getRows(SHEETS.KETQUADIEM);
    var conflict = scoreConflictOf(existing, allScores, d);
    if (conflict) return conflict;
    var oldScores = scoreRowsForAssessment(allScores, id);
    try {
      deleteRowsByValue(SHEETS.KETQUADIEM, 'MaBaiKT', id);
      getSheet(SHEETS.BAIKIEMTRA).deleteRow(row);
    } catch (mutationErr) {
      try {
        if (findRowByValue(SHEETS.BAIKIEMTRA, 'MaBaiKT', id) < DATA_START) appendObject(SHEETS.BAIKIEMTRA, existing);
        deleteRowsByValue(SHEETS.KETQUADIEM, 'MaBaiKT', id);
        if (oldScores.length) appendObjects(SHEETS.KETQUADIEM, oldScores);
      } catch (rollbackErr) {
        throw new Error(String(mutationErr) + ' | rollback failed: ' + String(rollbackErr));
      }
      throw mutationErr;
    }
    logSystem('deleteAssessment', SHEETS.BAIKIEMTRA, id, 'Deleted assessment and scores', 'ok');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: 'deleteAssessment: ' + String(err) };
  }
}

function normalizeScoreEntry(entry, assessment, existingCreatedAt) {
  var studentId = str(entry.MaHS || entry.studentId);
  var status = str(entry.TrangThai || entry.status);
  if (!studentId) return { error: 'Có kết quả thiếu mã học sinh.' };
  if (['scored', 'absent', 'exempt'].indexOf(status) < 0) return { error: 'Trạng thái điểm của ' + studentId + ' không hợp lệ.' };
  var score = '';
  if (status === 'scored') {
    var rawScore = entry.Diem != null ? entry.Diem : entry.score;
    if (rawScore === '' || rawScore == null || isNaN(Number(rawScore))) return { error: 'Thiếu điểm của ' + studentId + '.' };
    score = Number(rawScore);
    if (score < 0 || score > num(assessment.DiemToiDa)) return { error: 'Điểm của ' + studentId + ' vượt thang điểm.' };
  }
  return { value: {
    MaKetQua: makeScoreId(str(assessment.MaBaiKT), studentId),
    MaBaiKT: str(assessment.MaBaiKT),
    MaHS: studentId,
    Diem: score,
    TrangThai: status,
    NhanXet: str(entry.NhanXet || entry.comment),
    CreatedAt: existingCreatedAt || nowStr(),
    UpdatedAt: nowStr()
  } };
}

function isStudentEligibleForAssessment(studentId, assessment) {
  studentId = str(studentId);
  var classId = str(assessment.MaLop);
  var assessmentDate = formatDate(assessment.NgayKiemTra);
  if (!studentId || !classId || !assessmentDate) return false;

  var studentRow = findStudentRow(studentId);
  if (studentRow < DATA_START) return false;
  var student = getObjectAtRow(SHEETS.HOCSINH, studentRow);
  if (!scoreStudentEligibleAtDate(student, assessmentDate)) return false;

  var registrations = getRows(SHEETS.DANGKYLOP);
  for (var i = 0; i < registrations.length; i++) {
    var registration = registrations[i];
    if (registrationStudentIdOf(registration) !== studentId) continue;
    if (registrationClassIdOf(registration) !== classId) continue;
    if (isDateInRange(assessmentDate, registration.NgayVao || registration.startDate, registration.NgayRa || registration.endDate)) return true;
  }
  return false;
}

function assessmentRosterIds(assessment) {
  var studentsById = {};
  getRows(SHEETS.HOCSINH).forEach(function(student) {
    var id = studentIdOf(student);
    if (id) studentsById[id] = student;
  });
  return assessmentRosterIdsFromRows(assessment, getRows(SHEETS.DANGKYLOP), studentsById);
}

function saveScores(d) {
  try {
    setupSheetsIfMissingOnly();
    var assessmentId = str(d.MaBaiKT || d.assessmentId);
    var assessmentRow = findRowByValue(SHEETS.BAIKIEMTRA, 'MaBaiKT', assessmentId);
    if (assessmentRow < DATA_START) return { ok: false, error: 'Không tìm thấy bài kiểm tra.' };
    var assessment = getObjectAtRow(SHEETS.BAIKIEMTRA, assessmentRow);
    if (str(assessment.TrangThai) === 'finalized') return { ok: false, error: 'Bài đã chốt. Hãy mở lại trước khi sửa điểm.' };
    var inputEntries = Array.isArray(d.entries) ? d.entries : [];
    var allScores = getRows(SHEETS.KETQUADIEM);
    var oldRows = scoreRowsForAssessment(allScores, assessmentId);
    var conflict = scoreConflictOf(assessment, allScores, d);
    if (conflict) return conflict;
    var eligibleStudentIds = assessmentRosterIds(assessment);
    if (!Array.isArray(d.expectedStudentIds)) {
      return { ok: false, code: 'ROSTER_REQUIRED', error: 'Thiếu danh sách học sinh dùng để đối soát. Hãy tải lại màn Điểm số.' };
    }
    if (!sameStringSet(d.expectedStudentIds, eligibleStudentIds)) {
      return {
        ok: false,
        code: 'ROSTER_CHANGED',
        error: 'Danh sách học sinh của bài kiểm tra đã thay đổi. Dữ liệu mới đã được tải lại.',
        details: { expectedStudentIds: d.expectedStudentIds, actualStudentIds: eligibleStudentIds }
      };
    }
    var eligibleById = {};
    eligibleStudentIds.forEach(function(studentId) { eligibleById[studentId] = true; });
    var oldCreated = {};
    oldRows.forEach(function(item) { oldCreated[str(item.MaHS)] = item.CreatedAt; });
    var seen = {};
    var rows = [];
    for (var i = 0; i < inputEntries.length; i++) {
      var studentId = str(inputEntries[i].MaHS || inputEntries[i].studentId);
      if (seen[studentId]) return { ok: false, error: 'Học sinh ' + studentId + ' bị trùng trong danh sách.' };
      if (!eligibleById[studentId]) return { ok: false, error: 'Học sinh ' + studentId + ' không thuộc lớp của bài kiểm tra vào ngày kiểm tra.' };
      seen[studentId] = true;
      var normalized = normalizeScoreEntry(inputEntries[i], assessment, oldCreated[studentId]);
      if (normalized.error) return { ok: false, error: normalized.error };
      rows.push(normalized.value);
    }
    if (d.finalize === true) {
      if (!eligibleStudentIds.length) return { ok: false, error: 'Không có danh sách học sinh hợp lệ để chốt.' };
      for (var j = 0; j < eligibleStudentIds.length; j++) {
        if (!seen[eligibleStudentIds[j]]) return { ok: false, error: 'Còn học sinh chưa nhập: ' + eligibleStudentIds[j] + '.' };
      }
    }
    var assessmentBefore = Object.assign({}, assessment);
    try {
      deleteRowsByValue(SHEETS.KETQUADIEM, 'MaBaiKT', assessmentId);
      if (rows.length) appendObjects(SHEETS.KETQUADIEM, rows);
      assessment.TrangThai = d.finalize === true ? 'finalized' : (rows.length ? 'entering' : 'draft');
      assessment.UpdatedAt = nowStr();
      updateRowObject(SHEETS.BAIKIEMTRA, assessmentRow, assessment);
    } catch (mutationErr) {
      try {
        deleteRowsByValue(SHEETS.KETQUADIEM, 'MaBaiKT', assessmentId);
        if (oldRows.length) appendObjects(SHEETS.KETQUADIEM, oldRows);
        updateRowObject(SHEETS.BAIKIEMTRA, assessmentRow, assessmentBefore);
      } catch (rollbackErr) {
        throw new Error(String(mutationErr) + ' | rollback failed: ' + String(rollbackErr));
      }
      throw mutationErr;
    }
    logSystem('saveScores', SHEETS.KETQUADIEM, assessmentId, d.finalize === true ? 'Finalized scores' : 'Saved score draft', 'ok');
    return { ok: true, finalized: d.finalize === true, count: rows.length, assessment: assessment };
  } catch (err) {
    return { ok: false, error: 'saveScores: ' + String(err) };
  }
}

function reopenAssessment(d) {
  try {
    setupSheetsIfMissingOnly();
    var id = str(d.MaBaiKT || d.id);
    var row = findRowByValue(SHEETS.BAIKIEMTRA, 'MaBaiKT', id);
    if (row < DATA_START) return { ok: false, error: 'Không tìm thấy bài kiểm tra.' };
    var assessment = getObjectAtRow(SHEETS.BAIKIEMTRA, row);
    if (str(assessment.TrangThai) !== 'finalized') return { ok: false, error: 'Bài kiểm tra chưa ở trạng thái đã chốt.' };
    var conflict = scoreConflictOf(assessment, getRows(SHEETS.KETQUADIEM), d);
    if (conflict) return conflict;
    assessment.TrangThai = 'entering';
    assessment.UpdatedAt = nowStr();
    updateRowObject(SHEETS.BAIKIEMTRA, row, assessment);
    logSystem('reopenAssessment', SHEETS.BAIKIEMTRA, id, 'Reopened assessment: ' + str(d.reason || 'No reason supplied'), 'ok');
    return { ok: true, assessment: assessment };
  } catch (err) {
    return { ok: false, error: 'reopenAssessment: ' + String(err) };
  }
}

function normalizeRentalBookingInput(d, overrideDate) {
  return {
    MaCaThue: str(d.MaCaThue || d.id),
    MaLichThue: str(d.MaLichThue || d.seriesId),
    MaKhachThue: str(d.MaKhachThue || d.customerId),
    TenLich: str(d.TenLich || d.name),
    NguoiThue: str(d.NguoiThue || d.renterName),
    SDTNguoiThue: str(d.SDTNguoiThue || d.renterPhone),
    Phong: str(d.Phong || d.roomName || 'PhÃ²ng há»c'),
    Ngay: formatDate(overrideDate || d.Ngay || d.date) || todayStr(),
    GioBatDau: str(d.GioBatDau || d.startTime),
    GioKetThuc: str(d.GioKetThuc || d.endTime),
    DieuHoa: (d.DieuHoa === true || d.airConditioning === true || str(d.DieuHoa || d.airConditioning).toLowerCase() === 'true') ? 'Có' : 'Không',
    DonGia: num(d.DonGia || d.amount),
    TrangThai: str(d.TrangThai || d.status || 'confirmed'),
    GhiChu: str(d.GhiChu || d.note)
  };
}

function rentalTimeMinutes(value) {
  var parts = str(value).split(':');
  return Number(parts[0] || 0) * 60 + Number(parts[1] || 0);
}

function isRentalTime(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(str(value));
}

function hasRentalConflict(obj, ignoreId) {
  var rows = getRows(SHEETS.LICHTHUE);
  var start = rentalTimeMinutes(obj.GioBatDau);
  var end = rentalTimeMinutes(obj.GioKetThuc);
  if (!obj.Ngay || !isRentalTime(obj.GioBatDau) || !isRentalTime(obj.GioKetThuc) || end <= start) return 'Khung giờ thuê chưa hợp lệ.';
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    if (str(row.MaCaThue) === str(ignoreId) || str(row.TrangThai) === 'cancelled') continue;
    if (str(row.Phong || 'PhÃ²ng há»c') !== str(obj.Phong || 'PhÃ²ng há»c')) continue;
    if (formatDate(row.Ngay) !== obj.Ngay) continue;
    var existingStart = rentalTimeMinutes(row.GioBatDau);
    var existingEnd = rentalTimeMinutes(row.GioKetThuc);
    if (start < existingEnd && end > existingStart) return 'Trùng giờ với ca thuê ' + str(row.TenLich || row.MaCaThue) + '.';
  }
  return '';
}

function saveRentalBooking(d) {
  try {
    setupSheetsIfMissingOnly();
    var dates = Array.isArray(d.repeatDates) && d.repeatDates.length ? d.repeatDates : [d.date || d.Ngay];
    var repeatDays = Array.isArray(d.repeatDays) ? d.repeatDays : [];
    if (d.createSeries === true && repeatDays.length !== 2 && repeatDays.length !== 3) return { ok: false, error: 'Recurring rental must have exactly 2 or 3 weekly sessions.' };
    var seriesId = str(d.seriesId || d.MaLichThue) || makeRentalSeriesId();
    var logicalId = str(d.logicalScheduleId || d.MaLichLogic) || ('LR-' + seriesId);
    var customer = ensureRentalCustomer(d);
    var created = [];
    var pending = [];
    for (var i = 0; i < dates.length; i++) {
      var obj = normalizeRentalBookingInput(d, dates[i]);
      obj.MaLichThue = seriesId;
      obj.MaLichLogic = logicalId;
      obj.MaKhachThue = customer.MaKhachThue;
      obj.NguoiThue = customer.HoTen;
      obj.SDTNguoiThue = customer.SDT;
      obj.MaCaThue = makeRentalBookingId(obj.Ngay);
      var conflict = hasRentalConflict(obj, '');
      if (conflict) return { ok: false, error: conflict };
      pending.push(obj);
    }
    if (pending.length > 1 || d.createSeries === true) upsertRentalSeries(d, seriesId, customer, pending);
    for (var j = 0; j < pending.length; j++) {
      pending[j].CreatedAt = nowStr();
      pending[j].UpdatedAt = nowStr();
      appendObject(SHEETS.LICHTHUE, pending[j]);
      created.push(pending[j].MaCaThue);
    }
    if (d.createSeries === true) createRentalCyclesForSeries(logicalId, seriesId, customer, repeatDays.length === 3 ? 12 : 8);
    logSystem('saveRentalBooking', SHEETS.LICHTHUE, seriesId, 'Created ' + created.length + ' rental booking(s)', 'ok');
    return { ok: true, ids: created };
  } catch (err) {
    return { ok: false, error: 'saveRentalBooking: ' + String(err) };
  }
}

function createRentalCyclesForSeries(logicalId, seriesId, customer, cycleSize) {
  var existing = getRows(SHEETS.KYTHUE).filter(function(row) { return str(row.MaLichLogic) === logicalId; });
  if (existing.length) return;
  var rows = getRows(SHEETS.LICHTHUE).filter(function(row) { return str(row.MaLichThue) === seriesId && str(row.TrangThai) !== 'cancelled'; }).sort(function(a, b) { return rentalDateTimeValue(a.Ngay, a.GioBatDau) - rentalDateTimeValue(b.Ngay, b.GioBatDau); });
  var cycles = [];
  for (var i = 0; i < rows.length; i += cycleSize) {
    var slice = rows.slice(i, i + cycleSize); if (!slice.length) continue;
    cycles.push({ MaKyThue: 'KT-' + logicalId + '-' + (cycles.length + 1), MaLichLogic: logicalId, TenLich: str(slice[0].TenLich), NguoiThue: str(customer.HoTen), TuNgay: formatDate(slice[0].Ngay), DenNgay: formatDate(slice[slice.length - 1].Ngay), SoBuoiKy: cycleSize, SoBuoiDaXep: slice.length, DonGiaBuoi: num(slice[0].DonGia), PhaiThu: slice.reduce(function(sum, row) { return sum + num(row.DonGia); }, 0), TrangThai: 'open', GhiChu: 'Auto cycle ' + seriesId, CreatedAt: nowStr(), UpdatedAt: nowStr() });
  }
  appendObjects(SHEETS.KYTHUE, cycles);
}

function updateRentalBooking(d) {
  try {
    setupSheetsIfMissingOnly();
    var id = str(d.id || d.MaCaThue);
    if (!id) return { ok: false, error: 'Thiếu mã ca thuê.' };
    var row = findRowByValue(SHEETS.LICHTHUE, 'MaCaThue', id);
    if (row < 0) return { ok: false, error: 'Không tìm thấy ca thuê cần cập nhật.' };
    var existing = getObjectAtRow(SHEETS.LICHTHUE, row);
    var obj = normalizeRentalBookingInput(d);
    obj.MaCaThue = id;
    obj.MaLichThue = str(d.seriesId || d.MaLichThue || existing.MaLichThue);
    var customer = ensureRentalCustomer(d, existing);
    obj.MaKhachThue = customer.MaKhachThue;
    obj.NguoiThue = customer.HoTen;
    obj.SDTNguoiThue = customer.SDT;
    var conflict = hasRentalConflict(obj, id);
    if (conflict) return { ok: false, error: conflict };
    obj.CreatedAt = existing.CreatedAt || nowStr();
    obj.UpdatedAt = nowStr();
    updateRowObject(SHEETS.LICHTHUE, row, obj);
    logSystem('updateRentalBooking', SHEETS.LICHTHUE, id, 'Updated rental booking', 'ok');
    return { ok: true, id: id };
  } catch (err) {
    return { ok: false, error: 'updateRentalBooking: ' + String(err) };
  }
}

function deleteRentalBooking(d) {
  return cancelRentalBooking(d);
}
/* legacy hard-delete code intentionally unreachable; records are retained in V2.
  try {
    var id = str(d.id || d.MaCaThue);
    if (!id) return { ok: false, error: 'Thiếu mã ca thuê.' };
    var row = findRowByValue(SHEETS.LICHTHUE, 'MaCaThue', id);
    if (row > 0) getSheet(SHEETS.LICHTHUE).deleteRow(row);
    deleteRowsByValue(SHEETS.THUTHUE, 'MaCaThue', id);
    logSystem('deleteRentalBooking', SHEETS.LICHTHUE, id, 'Deleted rental booking and its rental payments', 'ok');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: 'deleteRentalBooking: ' + String(err) };
  }
} */

function cancelRentalBooking(d) {
  try {
    var id = str(d.id || d.MaCaThue), row = findRowByValue(SHEETS.LICHTHUE, 'MaCaThue', id);
    if (row < 0) return { ok: false, error: 'Khong tim thay ca thue.' };
    var obj = getObjectAtRow(SHEETS.LICHTHUE, row);
    obj.TrangThai = 'cancelled'; obj.UpdatedAt = nowStr();
    updateRowObject(SHEETS.LICHTHUE, row, obj);
    return { ok: true, id: id };
  } catch (err) { return { ok: false, error: 'cancelRentalBooking: ' + String(err) }; }
}

function cancelRentalSeries(d) {
  try {
    var id = str(d.seriesId || d.MaLichThue), today = todayStr(), count = 0;
    if (!id) return { ok: false, error: 'Thieu ma lich thue.' };
    getRows(SHEETS.LICHTHUE).forEach(function(item) {
      if (str(item.MaLichThue) === id && str(item.TrangThai) !== 'completed' && formatDate(item.Ngay) >= today) {
        var row = findRowByValue(SHEETS.LICHTHUE, 'MaCaThue', item.MaCaThue);
        item.TrangThai = 'cancelled'; item.UpdatedAt = nowStr(); updateRowObject(SHEETS.LICHTHUE, row, item); count++;
      }
    });
    var seriesRow = findRowByValue(SHEETS.LICHTHUESERIES, 'MaLichThue', id);
    if (seriesRow > 0) { var series = getObjectAtRow(SHEETS.LICHTHUESERIES, seriesRow); series.TrangThai = 'cancelled'; series.UpdatedAt = nowStr(); updateRowObject(SHEETS.LICHTHUESERIES, seriesRow, series); }
    return { ok: true, count: count };
  } catch (err) { return { ok: false, error: 'cancelRentalSeries: ' + String(err) }; }
}

function saveRentalPayment(d) {
  try {
    setupSheetsIfMissingOnly();
    var bookingId = str(d.MaCaThue || d.bookingId);
    var booking = bookingId ? findObjectByValue(SHEETS.LICHTHUE, 'MaCaThue', bookingId) : null;
    if (!booking) return { ok: false, error: 'Không tìm thấy ca thuê để ghi khoản thu.' };
    var amount = Math.abs(num(d.SoTien || d.amount));
    if (amount <= 0) return { ok: false, error: 'Số tiền thu phải lớn hơn 0.' };
    var type = str(d.LoaiGiaoDich || d.transactionType || 'collection') === 'refund' ? 'refund' : 'collection';
    var cycle = findRentalCycleForBooking(booking);
    var collected = getRows(SHEETS.THUTHUE).filter(function(row) { return cycle ? str(row.MaKyThue) === str(cycle.MaKyThue) : str(row.MaCaThue) === bookingId; }).reduce(function(sum, row) { return sum + num(row.SoTien); }, 0);
    if (type === 'refund' && amount > collected) return { ok: false, error: 'So tien hoan vuot so da thu rong (' + collected + ').' };
    if (type === 'refund') amount = -amount;
    var remaining = Math.max(cycle ? num(cycle.PhaiThu) - collected : num(booking.DonGia) - collected, 0);
    if (amount > remaining) return { ok: false, error: 'Số tiền thu vượt phần còn phải thu (' + remaining + 'đ).' };
    var obj = {
      MaThuThue: makeRentalPaymentId(),
      MaCaThue: bookingId,
      MaKyThue: cycle ? str(cycle.MaKyThue) : '',
      NgayThu: formatDate(d.NgayThu || d.date) || todayStr(),
      SoTien: amount,
      LoaiGiaoDich: type,
      HinhThuc: normalizePaymentMethod(d.HinhThuc || d.method),
      GhiChu: str(d.GhiChu || d.note),
      CreatedAt: nowStr(),
      UpdatedAt: nowStr()
    };
    appendObject(SHEETS.THUTHUE, obj);
    logSystem('saveRentalPayment', SHEETS.THUTHUE, obj.MaThuThue, 'Recorded rental payment', 'ok');
    return { ok: true, id: obj.MaThuThue };
  } catch (err) {
    return { ok: false, error: 'saveRentalPayment: ' + String(err) };
  }
}

function rentalDateKey(value) {
  var parts = formatDate(value).split('/');
  return parts.length === 3 ? parts[2] + '-' + parts[1] + '-' + parts[0] : '';
}

function findRentalCycleForBooking(booking) {
  var logicalId = str(booking.MaLichLogic), dateKey = rentalDateKey(booking.Ngay);
  if (!logicalId || !dateKey) return null;
  var rows = getRows(SHEETS.KYTHUE);
  for (var i = 0; i < rows.length; i++) {
    var cycle = rows[i];
    if (str(cycle.MaLichLogic) !== logicalId) continue;
    if (dateKey >= rentalDateKey(cycle.TuNgay) && dateKey <= rentalDateKey(cycle.DenNgay)) return cycle;
  }
  return null;
}

function ensureRentalCustomer(d, existingBooking) {
  var id = str(d.MaKhachThue || d.customerId || (existingBooking && existingBooking.MaKhachThue));
  var name = str(d.NguoiThue || d.renterName || (existingBooking && existingBooking.NguoiThue));
  var phone = str(d.SDTNguoiThue || d.renterPhone || (existingBooking && existingBooking.SDTNguoiThue));
  var found = id ? findObjectByValue(SHEETS.KHACHTHUE, 'MaKhachThue', id) : null;
  if (found) return found;
  if (!name || !phone) throw new Error('Can nhap ho ten va so dien thoai nguoi thue.');
  var byPhone = getRows(SHEETS.KHACHTHUE).filter(function(r) { return str(r.SDT) === phone; })[0];
  if (byPhone) return byPhone;
  var obj = { MaKhachThue: makeRentalCustomerId(), HoTen: name, SDT: phone, TrangThai: 'active', GhiChu: '', CreatedAt: nowStr(), UpdatedAt: nowStr() };
  appendObject(SHEETS.KHACHTHUE, obj); return obj;
}

function upsertRentalSeries(d, id, customer, bookings) {
  var row = findRowByValue(SHEETS.LICHTHUESERIES, 'MaLichThue', id), dates = bookings.map(function(x) { return x.Ngay; }).sort();
  var obj = { MaLichThue: id, TenLich: str(d.TenLich || d.name), MaKhachThue: customer.MaKhachThue, NguoiThue: customer.HoTen, SDTNguoiThue: customer.SDT, Phong: str(d.Phong || d.roomName || 'Phong hoc'), NgayBatDau: dates[0] || todayStr(), NgayKetThuc: dates[dates.length - 1] || todayStr(), QuyTacLap: str(d.repeatRule || 'custom'), DieuHoaMacDinh: bookings[0] ? bookings[0].DieuHoa : 'Khong', DonGiaMacDinh: bookings[0] ? bookings[0].DonGia : 0, TrangThai: 'active', GhiChu: str(d.GhiChu || d.note), CreatedAt: nowStr(), UpdatedAt: nowStr() };
  if (row > 0) { var old = getObjectAtRow(SHEETS.LICHTHUESERIES, row); obj.CreatedAt = old.CreatedAt || nowStr(); updateRowObject(SHEETS.LICHTHUESERIES, row, obj); } else appendObject(SHEETS.LICHTHUESERIES, obj);
}

function normalizeRentalCustomer(d) { return { MaKhachThue: str(d.MaKhachThue || d.id), HoTen: str(d.HoTen || d.name), SDT: str(d.SDT || d.phone), TrangThai: str(d.TrangThai || d.status || 'active'), GhiChu: str(d.GhiChu || d.note) }; }
function saveRentalCustomer(d) { try { setupSheetsIfMissingOnly(); var obj = normalizeRentalCustomer(d); if (!obj.HoTen || !obj.SDT) return { ok: false, error: 'Can nhap ho ten va so dien thoai.' }; obj.MaKhachThue = obj.MaKhachThue || makeRentalCustomerId(); obj.CreatedAt = nowStr(); obj.UpdatedAt = nowStr(); appendObject(SHEETS.KHACHTHUE, obj); return { ok: true, id: obj.MaKhachThue }; } catch (err) { return { ok: false, error: String(err) }; } }
function updateRentalCustomer(d) { try { var obj = normalizeRentalCustomer(d), row = findRowByValue(SHEETS.KHACHTHUE, 'MaKhachThue', obj.MaKhachThue); if (row < 0) return { ok: false, error: 'Khong tim thay khach thue.' }; var old = getObjectAtRow(SHEETS.KHACHTHUE, row); obj.CreatedAt = old.CreatedAt || nowStr(); obj.UpdatedAt = nowStr(); updateRowObject(SHEETS.KHACHTHUE, row, obj); return { ok: true, id: obj.MaKhachThue }; } catch (err) { return { ok: false, error: String(err) }; } }
function normalizeRentalPricePlan(d) { return { MaBangGia: str(d.MaBangGia || d.id), TenBangGia: str(d.TenBangGia || d.name), DonGia: num(d.DonGia || d.amount), ThoiLuongPhut: num(d.ThoiLuongPhut || d.durationMinutes || 90), DieuHoa: (d.DieuHoa === true || d.airConditioning === true || str(d.DieuHoa).toLowerCase() === 'true') ? 'Co' : 'Khong', TrangThai: str(d.TrangThai || d.status || 'active'), ThuTu: num(d.ThuTu || d.order), GhiChu: str(d.GhiChu || d.note) }; }
function saveRentalPricePlan(d) { try { setupSheetsIfMissingOnly(); var obj = normalizeRentalPricePlan(d); if (!obj.TenBangGia || obj.DonGia <= 0) return { ok: false, error: 'Can nhap ten va don gia hop le.' }; obj.MaBangGia = obj.MaBangGia || makeRentalPricePlanId(); obj.CreatedAt = nowStr(); obj.UpdatedAt = nowStr(); appendObject(SHEETS.BANGGIATHUE, obj); return { ok: true, id: obj.MaBangGia }; } catch (err) { return { ok: false, error: String(err) }; } }
function updateRentalPricePlan(d) { try { var obj = normalizeRentalPricePlan(d), row = findRowByValue(SHEETS.BANGGIATHUE, 'MaBangGia', obj.MaBangGia); if (row < 0) return { ok: false, error: 'Khong tim thay bang gia.' }; var old = getObjectAtRow(SHEETS.BANGGIATHUE, row); obj.CreatedAt = old.CreatedAt || nowStr(); obj.UpdatedAt = nowStr(); updateRowObject(SHEETS.BANGGIATHUE, row, obj); return { ok: true, id: obj.MaBangGia }; } catch (err) { return { ok: false, error: String(err) }; } }

// BuoiHoc + DiemDanh actions
// ─────────────────────────────────────────────────────────────

function saveDiary(d) {
  try {
    setupSheetsIfMissingOnly();

    var lesson = normalizeLessonInput(d, false);
    if (!lesson.MaBuoi) {
      lesson.MaBuoi = lesson.LoaiBuoiHoc === 'regular' && lesson.MaLop
        ? makeLessonId(lesson.Ngay, lesson.MaLop, lesson.CaDay)
        : makeAdhocLessonId(lesson.Ngay, lesson.MaLop, lesson.CaDay, lesson.LoaiBuoiHoc);
    }

    lesson.CreatedAt = lesson.CreatedAt || nowStr();
    lesson.UpdatedAt = nowStr();

    var existingRow = findRowByValue(SHEETS.BUOIHOC, 'MaBuoi', lesson.MaBuoi);
    var conflictingLesson = findLessonSlotConflict(lesson, lesson.MaBuoi);
    if (conflictingLesson) {
      return { ok: false, error: 'Đã có buổi học trùng hoặc chồng giờ: ' + str(conflictingLesson.MaBuoi) + '.' };
    }
    if (existingRow > 0) updateRowObject(SHEETS.BUOIHOC, existingRow, lesson);
    else appendObject(SHEETS.BUOIHOC, lesson);

    replaceAttendanceForLesson(lesson.MaBuoi, d.attendanceList || d.attendance || []);

    logSystem('saveDiary', SHEETS.BUOIHOC, lesson.MaBuoi, 'Saved diary/lesson', 'ok');
    return { ok: true, id: lesson.MaBuoi, maBuoi: lesson.MaBuoi };
  } catch (err) {
    return { ok: false, error: 'saveDiary: ' + String(err) };
  }
}

function updateDiary(d) {
  try {
    setupSheetsIfMissingOnly();

    var oldMaBuoi = str(d.originalId || d.MaBuoi || d.maBuoi || d.id);
    if (!oldMaBuoi) {
      var oldDate = formatDate(d.originalDate || d.date);
      var oldClass = str(d.originalClassId || d.classId);
      var oldCa = str(d.originalCaDay || d.caDay);
      oldMaBuoi = makeLessonId(oldDate, oldClass, oldCa);
    }

    var row = findRowByValue(SHEETS.BUOIHOC, 'MaBuoi', oldMaBuoi);
    var existing = row > 0 ? getObjectAtRow(SHEETS.BUOIHOC, row) : null;

    var lesson = normalizeLessonInput(d, true);
    if (!lesson.MaBuoi) {
      var oldDateForCompare = existing ? formatDate(existing.Ngay) : formatDate(d.originalDate || d.date);
      var oldClassForCompare = existing ? str(existing.MaLop || existing.classId) : str(d.originalClassId || d.classId);
      var oldCaForCompare = existing ? normalizeCaDay(existing.CaDay || existing.caDay) : normalizeCaDay(d.originalCaDay || d.caDay);
      var oldTypeForCompare = existing ? normalizeLessonType(existing.LoaiBuoiHoc || existing.lessonType) : normalizeLessonType(d.originalLessonType || d.originalLoaiBuoiHoc || d.lessonType);
      var identityChanged =
        oldDateForCompare !== lesson.Ngay ||
        oldClassForCompare !== lesson.MaLop ||
        oldCaForCompare !== lesson.CaDay ||
        oldTypeForCompare !== lesson.LoaiBuoiHoc;

      lesson.MaBuoi = identityChanged
        ? (lesson.LoaiBuoiHoc === 'regular' && lesson.MaLop
          ? makeLessonId(lesson.Ngay, lesson.MaLop, lesson.CaDay)
          : makeAdhocLessonId(lesson.Ngay, lesson.MaLop, lesson.CaDay, lesson.LoaiBuoiHoc))
        : (oldMaBuoi || makeLessonId(lesson.Ngay, lesson.MaLop, lesson.CaDay));
    }

    var conflictingLesson = findLessonSlotConflict(lesson, oldMaBuoi);
    if (conflictingLesson) {
      return { ok: false, error: 'Đã có buổi học trùng hoặc chồng giờ: ' + str(conflictingLesson.MaBuoi) + '.' };
    }
    var targetRow = findRowByValue(SHEETS.BUOIHOC, 'MaBuoi', lesson.MaBuoi);
    if (targetRow > 0 && targetRow !== row) {
      return { ok: false, error: 'Đã có buổi học cùng ngày/lớp/ca. Vui lòng mở buổi đó để cập nhật.' };
    }

    lesson.CreatedAt = existing && existing.CreatedAt ? existing.CreatedAt : (lesson.CreatedAt || nowStr());
    lesson.UpdatedAt = nowStr();

    if (row > 0) {
      updateRowObject(SHEETS.BUOIHOC, row, lesson);
      if (oldMaBuoi !== lesson.MaBuoi) {
        replaceAttendanceLessonId(oldMaBuoi, lesson.MaBuoi);
      }
    } else {
      appendObject(SHEETS.BUOIHOC, lesson);
    }

    replaceAttendanceForLesson(lesson.MaBuoi, d.attendanceList || d.attendance || []);

    logSystem('updateDiary', SHEETS.BUOIHOC, lesson.MaBuoi, 'Updated diary/lesson', 'ok');
    return { ok: true, id: lesson.MaBuoi, maBuoi: lesson.MaBuoi };
  } catch (err) {
    return { ok: false, error: 'updateDiary: ' + String(err) };
  }
}

function deleteDiary(d) {
  try {
    setupSheetsIfMissingOnly();

    var maBuoi = str(d.MaBuoi || d.maBuoi || d.id);
    if (!maBuoi) {
      maBuoi = makeLessonId(formatDate(d.date), str(d.classId), str(d.caDay));
    }

    var row = findRowByValue(SHEETS.BUOIHOC, 'MaBuoi', maBuoi);
    if (row > 0) getSheet(SHEETS.BUOIHOC).deleteRow(row);

    deleteRowsByValue(SHEETS.DIEMDANH, 'MaBuoi', maBuoi);

    logSystem('deleteDiary', SHEETS.BUOIHOC, maBuoi, 'Deleted lesson and attendance', 'ok');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: 'deleteDiary: ' + String(err) };
  }
}

function buildCoreIntegrityAudit(snapshot) {
  snapshot = snapshot || {};
  var lessons = snapshot.lessons || getRows(SHEETS.BUOIHOC);
  var attendance = snapshot.attendance || getRows(SHEETS.DIEMDANH);
  var enrollments = snapshot.enrollments || getRows(SHEETS.DANGKYLOP);
  var students = snapshot.students || getRows(SHEETS.HOCSINH);
  var lessonMap = buildMap(lessons, 'MaBuoi');
  var studentMap = buildMap(students, 'MaHS');
  var duplicateMap = {};

  lessons.forEach(function(lesson) {
    var key = [formatDate(lesson.Ngay), str(lesson.MaLop), normalizeCaDay(lesson.CaDay)].join('|');
    if (!duplicateMap[key]) duplicateMap[key] = [];
    duplicateMap[key].push(lesson);
  });

  var duplicateLessonGroups = Object.keys(duplicateMap).filter(function(key) {
    return duplicateMap[key].length > 1;
  }).map(function(key) {
    var rows = duplicateMap[key];
    var expectedId = makeLessonId(rows[0].Ngay, rows[0].MaLop, rows[0].CaDay);
    var canonical = rows.filter(function(row) { return str(row.MaBuoi) === expectedId; })[0] || rows[0];
    var ids = rows.map(function(row) { return str(row.MaBuoi); });
    var studentIds = {};
    attendance.forEach(function(row) {
      if (ids.indexOf(str(row.MaBuoi)) >= 0 && str(row.MaHS)) studentIds[str(row.MaHS)] = true;
    });
    return {
      key: key,
      canonicalId: str(canonical.MaBuoi),
      duplicateIds: ids.filter(function(id) { return id !== str(canonical.MaBuoi); }),
      lessonIds: ids,
      uniqueAttendanceCount: Object.keys(studentIds).length
    };
  });

  var attendanceByStudent = {};
  attendance.forEach(function(row) {
    var studentId = str(row.MaHS);
    var lesson = lessonMap[str(row.MaBuoi)];
    if (!studentId || !lesson) return;
    if (!attendanceByStudent[studentId]) attendanceByStudent[studentId] = [];
    attendanceByStudent[studentId].push({
      date: formatDate(lesson.Ngay),
      classId: str(lesson.MaLop)
    });
  });

  var enrollmentsByStudent = {};
  enrollments.forEach(function(row) {
    var studentId = registrationStudentIdOf(row);
    if (!studentId) return;
    if (!enrollmentsByStudent[studentId]) enrollmentsByStudent[studentId] = [];
    enrollmentsByStudent[studentId].push(row);
  });

  var overlappingEnrollments = [];
  Object.keys(enrollmentsByStudent).forEach(function(studentId) {
    var rows = enrollmentsByStudent[studentId];
    var openRows = rows.filter(function(row) {
      return normalizeGeneralStatus(row.TrangThai || row.status) === 'active' && !str(row.NgayRa || row.endDate);
    });
    openRows.forEach(function(activeRow) {
      var activeStart = formatDate(activeRow.NgayVao || activeRow.startDate);
      rows.forEach(function(previousRow) {
        if (previousRow === activeRow) return;
        var previousStart = formatDate(previousRow.NgayVao || previousRow.startDate);
        var previousEnd = formatDate(previousRow.NgayRa || previousRow.endDate);
        if (!activeStart || !previousStart || !previousEnd) return;
        if (parseDMY(previousEnd) < parseDMY(activeStart)) return;

        var activeClassId = registrationClassIdOf(activeRow);
        var evidenceDates = (attendanceByStudent[studentId] || []).filter(function(item) {
          return item.classId === activeClassId &&
            parseDMY(item.date) >= parseDMY(previousStart) &&
            parseDMY(item.date) <= parseDMY(previousEnd);
        }).map(function(item) { return item.date; }).sort(function(left, right) {
          return parseDMY(left) - parseDMY(right);
        });
        var transferDate = evidenceDates[0] || shiftDate(previousEnd, 1);
        var previousNewEnd = shiftDate(transferDate, -1);
        overlappingEnrollments.push({
          studentId: studentId,
          previousEnrollmentId: str(previousRow.MaDangKy),
          activeEnrollmentId: str(activeRow.MaDangKy),
          previousClassId: registrationClassIdOf(previousRow),
          activeClassId: activeClassId,
          transferDate: transferDate,
          previousNewEnd: previousNewEnd,
          evidence: evidenceDates[0] ? 'attendance' : 'previous_end',
          canRepair: !!previousNewEnd && parseDMY(previousNewEnd) >= parseDMY(previousStart)
        });
      });
    });
  });

  var inactiveOpenEnrollments = [];
  enrollments.forEach(function(row) {
    var studentId = registrationStudentIdOf(row);
    var student = studentMap[studentId];
    var isOpen = normalizeGeneralStatus(row.TrangThai || row.status) === 'active' && !str(row.NgayRa || row.endDate);
    if (!student || !isOpen || normalizeGeneralStatus(student.TrangThai || student.status) !== 'inactive') return;
    inactiveOpenEnrollments.push({
      studentId: studentId,
      enrollmentId: str(row.MaDangKy),
      classId: registrationClassIdOf(row),
      endDate: formatDate(student.NgayKetThuc || student.endDate) || todayStr()
    });
  });

  return {
    duplicateLessonGroups: duplicateLessonGroups,
    overlappingEnrollments: overlappingEnrollments,
    inactiveOpenEnrollments: inactiveOpenEnrollments,
    counts: {
      duplicateLessonGroups: duplicateLessonGroups.length,
      overlappingEnrollments: overlappingEnrollments.length,
      inactiveOpenEnrollments: inactiveOpenEnrollments.length
    }
  };
}

function assertExpectedRepairCount(d, counts) {
  var expected = d.expected || {};
  ['duplicateLessonGroups', 'overlappingEnrollments', 'inactiveOpenEnrollments'].forEach(function(key) {
    if (expected[key] === undefined || expected[key] === null) return;
    if (Number(expected[key]) !== Number(counts[key])) {
      throw new Error('Dry-run thay đổi: ' + key + ' dự kiến ' + expected[key] + ' nhưng thực tế ' + counts[key] + '.');
    }
  });
}

function mergeDuplicateLessonGroup(group) {
  var allIds = group.lessonIds || [];
  var canonicalId = str(group.canonicalId);
  var attendance = getRows(SHEETS.DIEMDANH);
  var mergedByStudent = {};

  attendance.forEach(function(row) {
    var lessonId = str(row.MaBuoi);
    var studentId = str(row.MaHS);
    if (allIds.indexOf(lessonId) < 0 || !studentId) return;
    if (!mergedByStudent[studentId] || lessonId === canonicalId) {
      var merged = {};
      Object.keys(row).forEach(function(key) { merged[key] = row[key]; });
      merged.MaBuoi = canonicalId;
      merged.MaDiemDanh = makeAttendanceId(canonicalId, studentId);
      merged.UpdatedAt = nowStr();
      mergedByStudent[studentId] = merged;
    }
  });

  allIds.forEach(function(lessonId) { deleteRowsByValue(SHEETS.DIEMDANH, 'MaBuoi', lessonId); });
  appendObjects(SHEETS.DIEMDANH, Object.keys(mergedByStudent).map(function(studentId) {
    return mergedByStudent[studentId];
  }));

  var assessments = getRows(SHEETS.BAIKIEMTRA);
  assessments.forEach(function(assessment, index) {
    if (group.duplicateIds.indexOf(str(assessment.MaBuoi)) < 0) return;
    assessment.MaBuoi = canonicalId;
    assessment.UpdatedAt = nowStr();
    updateRowObject(SHEETS.BAIKIEMTRA, DATA_START + index, assessment);
  });
  group.duplicateIds.forEach(function(lessonId) { deleteRowsByValue(SHEETS.BUOIHOC, 'MaBuoi', lessonId); });
}

function repairCoreIntegrity(d) {
  try {
    setupSheetsIfMissingOnly();
    var before = buildCoreIntegrityAudit();
    if (d.dryRun !== false) return { ok: true, dryRun: true, audit: before };
    assertExpectedRepairCount(d, before.counts);
    var blocked = before.overlappingEnrollments.filter(function(item) { return !item.canRepair; });
    if (blocked.length) return { ok: false, error: 'Có enrollment cần đối soát thủ công.', blocked: blocked };

    before.duplicateLessonGroups.forEach(mergeDuplicateLessonGroup);
    before.overlappingEnrollments.forEach(function(item) {
      var previousRow = findRowByValue(SHEETS.DANGKYLOP, 'MaDangKy', item.previousEnrollmentId);
      var activeRow = findRowByValue(SHEETS.DANGKYLOP, 'MaDangKy', item.activeEnrollmentId);
      if (previousRow < DATA_START || activeRow < DATA_START) throw new Error('Không tìm thấy enrollment trong mapping dry-run.');
      var previous = getObjectAtRow(SHEETS.DANGKYLOP, previousRow);
      var active = getObjectAtRow(SHEETS.DANGKYLOP, activeRow);
      previous.NgayRa = item.previousNewEnd;
      previous.TrangThai = 'transferred';
      previous.UpdatedAt = nowStr();
      active.NgayVao = item.transferDate;
      active.NgayRa = '';
      active.TrangThai = 'active';
      active.UpdatedAt = nowStr();
      updateRowObject(SHEETS.DANGKYLOP, previousRow, previous);
      updateRowObject(SHEETS.DANGKYLOP, activeRow, active);
    });
    before.inactiveOpenEnrollments.forEach(function(item) {
      var row = findRowByValue(SHEETS.DANGKYLOP, 'MaDangKy', item.enrollmentId);
      if (row < DATA_START) throw new Error('Không tìm thấy enrollment đang mở của học sinh nghỉ.');
      var enrollment = getObjectAtRow(SHEETS.DANGKYLOP, row);
      enrollment.NgayRa = item.endDate;
      enrollment.TrangThai = 'inactive';
      enrollment.GhiChu = [str(enrollment.GhiChu), 'Đóng bởi repairCoreIntegrity'].filter(Boolean).join(' · ');
      enrollment.UpdatedAt = nowStr();
      updateRowObject(SHEETS.DANGKYLOP, row, enrollment);
    });

    var after = buildCoreIntegrityAudit();
    if (after.counts.duplicateLessonGroups || after.counts.overlappingEnrollments || after.counts.inactiveOpenEnrollments) {
      throw new Error('Đối soát sau sửa chưa sạch: ' + JSON.stringify(after.counts));
    }
    var batchId = str(d.batchId || requestIdOf(d) || ('CORE-' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmmss')));
    logSystem('repairCoreIntegrity', 'CoreIntegrity', batchId, 'Before=' + JSON.stringify(before.counts) + '; After=' + JSON.stringify(after.counts), 'ok');
    return { ok: true, dryRun: false, batchId: batchId, before: before, after: after };
  } catch (err) {
    return { ok: false, error: 'repairCoreIntegrity: ' + String(err) };
  }
}

function normalizeLessonType(raw) {
  var s = str(raw).toLowerCase();
  if (s === 'extra' || s === 'review' || s === 'on_tap' || s === 'on tap' || s === 'them_buoi' || s === 'them buoi') return 'extra';
  return 'regular';
}

function normalizeLessonInput(d, isUpdate) {
  var date = formatDate(d.Ngay || d.date || d.rawDate) || todayStr();
  var classId = str(d.MaLop || d.classId || d['Mã Lớp']);
  var caDay = normalizeCaDay(d.CaDay || d.caDay);
  var teacherNameOrId = str(d.MaGV || d.teacherId || d.GiaoVien || d.teacherName || d['Giáo viên']);
  var maGV = teacherNameOrId;

  if (!maGV && classId) {
    var classRow = findClassRow(classId);
    var cls = classRow > 0 ? getObjectAtRow(SHEETS.LOPHOC, classRow) : null;
    if (cls) maGV = classTeacherIdOf(cls, buildTeacherNameToId(getRows(SHEETS.GIAOVIEN)));
  }

  if (maGV && !maGV.match(/^GV/i)) {
    maGV = findTeacherIdByName(maGV) || maGV;
  }
  var teacherName = maGV && maGV.match(/^GV/i) ? findTeacherNameById(maGV) : teacherNameOrId;

  return {
    MaBuoi: str(d.MaBuoi || d.maBuoi || d.id),
    Ngay: date,
    MaLop: classId,
    CaDay: caDay,
    MaGV: maGV,
    GiaoVien: teacherName,
    teacherName: teacherName,
    TrangThai: str(d.TrangThai || d.status || 'completed'),
    LoaiBuoiHoc: normalizeLessonType(d.LoaiBuoiHoc || d.lessonType || d.loaiBuoiHoc),
    NoiDung: str(d.NoiDung || d.content) || '---',
    BaiTapVeNha: str(d.BaiTapVeNha || d.homework) || '---',
    GhiChuGV: str(d.GhiChuGV || d.teacherNote)
  };
}

function lessonStartMinutes(value) {
  var normalized = normalizeCaDay(value).toLowerCase();
  var match = normalized.match(/^(\d{1,2})(?:h|:)(\d{0,2})/);
  if (!match) return null;
  var hours = Number(match[1]);
  var minutes = Number(match[2] || 0);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function lessonsConflict(left, right) {
  if (formatDate(left.Ngay) !== formatDate(right.Ngay)) return false;
  if (str(left.MaLop) !== str(right.MaLop)) return false;
  var leftTime = lessonStartMinutes(left.CaDay);
  var rightTime = lessonStartMinutes(right.CaDay);
  if (leftTime === null || rightTime === null) {
    return normalizeCaDay(left.CaDay) === normalizeCaDay(right.CaDay);
  }
  return Math.abs(leftTime - rightTime) < 90;
}

function findLessonSlotConflict(lesson, ignoredLessonId) {
  var ignoredId = str(ignoredLessonId);
  var lessons = getRows(SHEETS.BUOIHOC);
  for (var i = 0; i < lessons.length; i++) {
    if (str(lessons[i].MaBuoi) === ignoredId) continue;
    if (lessonsConflict(lesson, lessons[i])) return lessons[i];
  }
  return null;
}

function replaceAttendanceForLesson(maBuoi, attendanceList) {
  deleteRowsByValue(SHEETS.DIEMDANH, 'MaBuoi', maBuoi);

  if (!attendanceList || attendanceList.length === 0) return;

  var rows = [];
  for (var i = 0; i < attendanceList.length; i++) {
    var a = attendanceList[i];
    var maHS = studentIdOf(a);
    if (!maHS) continue;

    var statusCode = normalizeAttendanceStatus(a.TrangThai || a.trangThai || a['Trạng thái']);
    var obj = {
      MaDiemDanh: makeAttendanceId(maBuoi, maHS),
      MaBuoi: maBuoi,
      MaHS: maHS,
      TrangThai: statusCode || 'present',
      LoaiDiemDanh: str(a.LoaiDiemDanh || a.loaiDiemDanh || a.attendanceType || 'regular') === 'extra' ? 'extra' : 'regular',
      GhiChu: str(a.GhiChu || a.ghiChu || a['Ghi chú']),
      UpdatedAt: nowStr()
    };
    rows.push(obj);
  }

  appendObjects(SHEETS.DIEMDANH, rows);
}

function replaceAttendanceLessonId(oldMaBuoi, newMaBuoi) {
  var sheet = getSheet(SHEETS.DIEMDANH);
  var headers = getHeaders(SHEETS.DIEMDANH);
  var idxMaBuoi = headers.indexOf('MaBuoi') + 1;
  var idxMaDD = headers.indexOf('MaDiemDanh') + 1;
  if (idxMaBuoi < 1) return;

  var last = sheet.getLastRow();
  for (var r = DATA_START; r <= last; r++) {
    var val = str(sheet.getRange(r, idxMaBuoi).getValue());
    if (val === oldMaBuoi) {
      sheet.getRange(r, idxMaBuoi).setValue(newMaBuoi);
      if (idxMaDD > 0) {
        var rowObj = getObjectAtRow(SHEETS.DIEMDANH, r);
        sheet.getRange(r, idxMaDD).setValue(makeAttendanceId(newMaBuoi, str(rowObj.MaHS)));
      }
    }
  }
}

// ─────────────────────────────────────────────────────────────
// GiaoVien actions
// ─────────────────────────────────────────────────────────────

function saveTeacher(d) {
  try {
    setupSheetsIfMissingOnly();
    var obj = normalizeTeacherInput(d);
    if (!obj.MaGV) obj.MaGV = makeSequentialId(SHEETS.GIAOVIEN, 'MaGV', 'GV', 4);
    obj.CreatedAt = obj.CreatedAt || nowStr();
    obj.UpdatedAt = nowStr();

    appendObject(SHEETS.GIAOVIEN, obj);
    logSystem('saveTeacher', SHEETS.GIAOVIEN, obj.MaGV, 'Created teacher ' + obj.HoTen, 'ok');
    return { ok: true, id: obj.MaGV };
  } catch (err) {
    return { ok: false, error: 'saveTeacher: ' + String(err) };
  }
}

function updateTeacher(d) {
  try {
    setupSheetsIfMissingOnly();
    var obj = normalizeTeacherInput(d);
    if (!obj.MaGV) return saveTeacher(d);

    var row = findTeacherRow(obj.MaGV, obj.HoTen);
    var existing = row > 0 ? getObjectAtRow(SHEETS.GIAOVIEN, row) : null;
    obj.CreatedAt = existing && existing.CreatedAt ? existing.CreatedAt : (obj.CreatedAt || nowStr());
    obj.UpdatedAt = nowStr();

    if (row > 0) updateRowObject(SHEETS.GIAOVIEN, row, obj);
    else appendObject(SHEETS.GIAOVIEN, obj);

    logSystem('updateTeacher', SHEETS.GIAOVIEN, obj.MaGV, 'Updated teacher ' + obj.HoTen, 'ok');
    return { ok: true, id: obj.MaGV };
  } catch (err) {
    return { ok: false, error: 'updateTeacher: ' + String(err) };
  }
}

function deleteTeacher(d) {
  try {
    var id = str(d.id || d.MaGV || d.teacherId || d.TenGV || d.GiaoVien || d.name || d.teacherName);
    if (id && !id.match(/^GV/i)) id = findTeacherIdByName(id) || id;
    if (!id) return { ok: false, error: 'Missing teacher id' };

    var references = {
      classes: getRows(SHEETS.LOPHOC).filter(function(row) { return str(row.MaGV || row.teacherId) === id; }).length,
      lessons: getRows(SHEETS.BUOIHOC).filter(function(row) { return str(row.MaGV || row.teacherId) === id; }).length,
      assessments: getRows(SHEETS.BAIKIEMTRA).filter(function(row) { return str(row.MaGV || row.teacherId) === id; }).length
    };
    if (references.classes || references.lessons || references.assessments) {
      return { ok: false, error: 'Không thể xóa giáo viên đang có dữ liệu liên kết. Hãy chuyển sang trạng thái ngừng hoạt động.', references: references };
    }

    var row = findTeacherRow(id, str(d.TenGV || d.GiaoVien || d.name || d.teacherName));
    if (row > 0) getSheet(SHEETS.GIAOVIEN).deleteRow(row);

    logSystem('deleteTeacher', SHEETS.GIAOVIEN, id, 'Deleted teacher', 'ok');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: 'deleteTeacher: ' + String(err) };
  }
}

function normalizeTeacherInput(d) {
  var name = str(d.HoTen || d.TenGV || d.GiaoVien || d.name || d.teacherName);
  var phone = str(d.SDT || d.SDTGV || d.SoDienThoai || d.phone);
  var email = str(d.Email || d.email);
  var status = normalizeGeneralStatus(d.TrangThai || d.status) || 'active';
  var specialization = str(d.ChuyenMon || d.specialization || d.subject || 'Toán');
  var hourlyRate = num(d.DonGiaMoiBuoi || d.DonGia || d.hourlyRate);
  var baseSalary = num(d.LuongCoBan || d.baseSalary || d.salary);
  var allowance = num(d.PhuCap || d.allowance);
  var notes = str(d.GhiChu || d.notes || d.Note);

  return {
    MaGV: str(d.MaGV || d.id || d.teacherId),
    HoTen: name,
    TenGV: name,
    GiaoVien: name,
    name: name,
    teacherName: name,
    SDT: phone,
    SDTGV: phone,
    SoDienThoai: phone,
    phone: phone,
    Email: email,
    email: email,
    TrangThai: status,
    status: status,
    ChuyenMon: specialization,
    specialization: specialization,
    subject: specialization,
    DonGiaMoiBuoi: hourlyRate,
    DonGia: hourlyRate,
    hourlyRate: hourlyRate,
    LuongCoBan: baseSalary,
    baseSalary: baseSalary,
    salary: baseSalary,
    PhuCap: allowance,
    allowance: allowance,
    GhiChu: notes,
    notes: notes
  };
}

// ─────────────────────────────────────────────────────────────
// NghiHoc actions
// ─────────────────────────────────────────────────────────────

function findTeacherRow(id, name) {
  id = str(id);
  name = normalizeName(name);

  var headers = getHeaders(SHEETS.GIAOVIEN);
  var idHeaders = ['MaGV', 'id', 'teacherId'];
  for (var i = 0; i < idHeaders.length; i++) {
    if (headers.indexOf(idHeaders[i]) >= 0) {
      var row = findRowByValue(SHEETS.GIAOVIEN, idHeaders[i], id);
      if (row > 0) return row;
    }
  }

  if (!name) return -1;
  var rows = getRows(SHEETS.GIAOVIEN);
  for (var j = 0; j < rows.length; j++) {
    if (normalizeName(teacherNameOf(rows[j])) === name) return DATA_START + j;
  }

  return -1;
}

function findClassRow(id) {
  id = str(id);
  if (!id) return -1;

  var headers = getHeaders(SHEETS.LOPHOC);
  var idHeaders = ['MaLop', 'Ma Lop', 'Mã Lớp', 'classId', 'id'];
  for (var i = 0; i < idHeaders.length; i++) {
    if (headers.indexOf(idHeaders[i]) >= 0) {
      var row = findRowByValue(SHEETS.LOPHOC, idHeaders[i], id);
      if (row > 0) return row;
    }
  }

  return -1;
}

function findStudentRow(id) {
  id = str(id);
  if (!id) return -1;

  var headers = getHeaders(SHEETS.HOCSINH);
  var idHeaders = ['MaHS', 'id', 'studentId', 'Mã HS'];
  for (var i = 0; i < idHeaders.length; i++) {
    if (headers.indexOf(idHeaders[i]) >= 0) {
      var row = findRowByValue(SHEETS.HOCSINH, idHeaders[i], id);
      if (row > 0) return row;
    }
  }

  return -1;
}

function saveLeave(d) {
  try {
    setupSheetsIfMissingOnly();
    var obj = normalizeLeaveInput(d);
    if (!obj.MaNghi) obj.MaNghi = makeLeaveId(obj.Ngay, obj.MaHS);
    obj.CreatedAt = obj.CreatedAt || nowStr();
    obj.UpdatedAt = nowStr();

    appendObject(SHEETS.NGHIHOC, obj);
    logSystem('saveLeave', SHEETS.NGHIHOC, obj.MaNghi, 'Created leave request', 'ok');
    return { ok: true, id: obj.MaNghi };
  } catch (err) {
    return { ok: false, error: 'saveLeave: ' + String(err) };
  }
}

function updateLeave(d) {
  try {
    setupSheetsIfMissingOnly();
    var obj = normalizeLeaveInput(d);
    if (!obj.MaNghi) return saveLeave(d);

    var row = findRowByValue(SHEETS.NGHIHOC, 'MaNghi', obj.MaNghi);
    var existing = row > 0 ? getObjectAtRow(SHEETS.NGHIHOC, row) : null;
    obj.CreatedAt = existing && existing.CreatedAt ? existing.CreatedAt : (obj.CreatedAt || nowStr());
    obj.UpdatedAt = nowStr();

    if (row > 0) updateRowObject(SHEETS.NGHIHOC, row, obj);
    else appendObject(SHEETS.NGHIHOC, obj);

    logSystem('updateLeave', SHEETS.NGHIHOC, obj.MaNghi, 'Updated leave request', 'ok');
    return { ok: true, id: obj.MaNghi };
  } catch (err) {
    return { ok: false, error: 'updateLeave: ' + String(err) };
  }
}

function deleteLeave(d) {
  try {
    var id = str(d.id || d.MaNghi);
    if (!id) return { ok: false, error: 'Missing leave id' };

    var row = findRowByValue(SHEETS.NGHIHOC, 'MaNghi', id);
    if (row > 0) getSheet(SHEETS.NGHIHOC).deleteRow(row);

    logSystem('deleteLeave', SHEETS.NGHIHOC, id, 'Deleted leave request', 'ok');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: 'deleteLeave: ' + String(err) };
  }
}

function normalizeLeaveInput(d) {
  return {
    MaNghi: str(d.MaNghi || d.id),
    Ngay: formatDate(d.Ngay || d.date) || todayStr(),
    MaHS: str(d.MaHS || d.studentId),
    MaBuoi: str(d.MaBuoi || d.maBuoi || d.lessonId),
    LyDo: str(d.LyDo || d.reason),
    TrangThai: str(d.TrangThai || d.status || 'pending'),
    NguoiBao: str(d.NguoiBao || d.reportedBy),
    GhiChu: str(d.GhiChu || d.note || d.notes)
  };
}

function readLeaveRequestsAdapter(rows, studentsRaw, lessonsRaw) {
  rows = rows || [];
  var studentMap = buildMap(studentsRaw || [], 'MaHS');
  var lessonMap = buildMap(lessonsRaw || [], 'MaBuoi');

  return rows.filter(function(r) { return str(r.MaNghi); }).map(function(r) {
    var st = studentMap[str(r.MaHS)] || {};
    var lesson = lessonMap[str(r.MaBuoi)] || {};
    return {
      id: str(r.MaNghi),
      studentId: str(r.MaHS),
      studentName: str(st.HoTen) || str(r.MaHS),
      classId: str(lesson.MaLop),
      date: formatDate(r.Ngay),
      reason: str(r.LyDo),
      status: str(r.TrangThai) || 'pending',
      createdAt: str(r.CreatedAt),
      approvedBy: '',
      approvedAt: ''
    };
  });
}

// ─────────────────────────────────────────────────────────────
// Enrollment helpers
// ─────────────────────────────────────────────────────────────

function ensureActiveEnrollment(maHS, maLop, ngayVao, note) {
  maHS = str(maHS);
  maLop = str(maLop);
  if (!maHS || !maLop) return;

  var regs = getRows(SHEETS.DANGKYLOP);
  var effectiveDate = formatDate(ngayVao) || todayStr();

  for (var i = 0; i < regs.length; i++) {
    var r = regs[i];
    var isOpen = normalizeGeneralStatus(r.TrangThai || r.status) === 'active' && !str(r.NgayRa || r.endDate);
    if (registrationStudentIdOf(r) === maHS && isOpen) {
      if (registrationClassIdOf(r) === maLop) {
        return r;
      }
      var previousStart = formatDate(r.NgayVao || r.startDate);
      var previousEnd = shiftDate(effectiveDate, -1);
      if (previousStart && parseDMY(previousEnd) < parseDMY(previousStart)) {
        throw new Error('Ngày chuyển lớp phải sau ngày bắt đầu của đăng ký lớp hiện tại.');
      }
      var row = DATA_START + i;
      r.NgayRa = previousEnd;
      r.endDate = r.NgayRa;
      r.TrangThai = 'transferred';
      r.status = 'transferred';
      r.UpdatedAt = nowStr();
      updateRowObject(SHEETS.DANGKYLOP, row, r);
    }
  }

  var obj = {
    MaDangKy: makeSequentialId(SHEETS.DANGKYLOP, 'MaDangKy', 'DK', 4),
    MaHS: maHS,
    MaLop: maLop,
    NgayVao: effectiveDate,
    NgayRa: '',
    TrangThai: 'active',
    GhiChu: note || '',
    CreatedAt: nowStr(),
    UpdatedAt: nowStr()
  };
  appendObject(SHEETS.DANGKYLOP, obj);
  return obj;
}

function getOpenEnrollments(maHS) {
  maHS = str(maHS);
  return getRows(SHEETS.DANGKYLOP).filter(function(registration) {
    return registrationStudentIdOf(registration) === maHS &&
      normalizeGeneralStatus(registration.TrangThai || registration.status) === 'active' &&
      !str(registration.NgayRa || registration.endDate);
  });
}

function closeActiveEnrollments(maHS, endDate, status, note) {
  maHS = str(maHS);
  var normalizedEndDate = formatDate(endDate) || todayStr();
  var regs = getRows(SHEETS.DANGKYLOP);
  var closed = 0;
  regs.forEach(function(registration, index) {
    var isOpen = registrationStudentIdOf(registration) === maHS &&
      normalizeGeneralStatus(registration.TrangThai || registration.status) === 'active' &&
      !str(registration.NgayRa || registration.endDate);
    if (!isOpen) return;
    var startDate = formatDate(registration.NgayVao || registration.startDate);
    if (startDate && parseDMY(normalizedEndDate) < parseDMY(startDate)) {
      throw new Error('Ngày nghỉ không thể trước ngày bắt đầu đăng ký lớp.');
    }
    registration.NgayRa = normalizedEndDate;
    registration.endDate = normalizedEndDate;
    registration.TrangThai = status || 'inactive';
    registration.status = registration.TrangThai;
    registration.GhiChu = [str(registration.GhiChu), str(note)].filter(Boolean).join(' · ');
    registration.UpdatedAt = nowStr();
    updateRowObject(SHEETS.DANGKYLOP, DATA_START + index, registration);
    closed++;
  });
  return closed;
}

function buildActiveRegistrationMap(regs) {
  var map = {};
  regs.forEach(function(r) {
    var maHS = registrationStudentIdOf(r);
    if (!maHS) return;
    var status = normalizeGeneralStatus(r.TrangThai || r.status);
    var hasNoEnd = !str(r.NgayRa || r.endDate);
    if (status === 'active' && hasNoEnd) {
      map[maHS] = r;
    }
  });

  // fallback: nếu có active nhưng có NgayRa trống không chuẩn, vẫn lấy dòng active mới nhất
  regs.forEach(function(r) {
    var maHS = registrationStudentIdOf(r);
    if (!maHS || map[maHS]) return;
    var status = normalizeGeneralStatus(r.TrangThai || r.status);
    if (status === 'active' || status === 'trial') {
      map[maHS] = r;
    }
  });

  return map;
}

function getActiveClassId(maHS, refDate) {
  var regs = getRows(SHEETS.DANGKYLOP);
  var best = '';
  maHS = str(maHS);
  refDate = formatDate(refDate) || todayStr();

  for (var i = 0; i < regs.length; i++) {
    var r = regs[i];
    if (registrationStudentIdOf(r) !== maHS) continue;
    var status = normalizeGeneralStatus(r.TrangThai || r.status);
    if (status !== 'active' && status !== 'trial') continue;
    if (isDateInRange(refDate, r.NgayVao || r.startDate, r.NgayRa || r.endDate)) {
      best = registrationClassIdOf(r);
    }
  }

  if (!best) {
    var active = buildActiveRegistrationMap(regs)[maHS];
    if (active) best = registrationClassIdOf(active);
  }

  return best;
}

// ─────────────────────────────────────────────────────────────
// Generic sheet helpers
// ─────────────────────────────────────────────────────────────

function ss() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function sh(name) {
  return ss().getSheetByName(name);
}

function getSheet(name) {
  var sheet = sh(name);
  if (!sheet) {
    ensureSheet(name, HEADERS[name] || []);
    sheet = sh(name);
  }
  return sheet;
}

function jsonOut(obj) {
  var out = ContentService.createTextOutput(JSON.stringify(obj));
  out.setMimeType(ContentService.MimeType.JSON);
  return out;
}

function setupSheetsIfMissingOnly() {
  var names = requiredSheetNames();
  var created = false;
  names.forEach(function(name) {
    if (!sh(name)) {
      ensureSheet(name, HEADERS[name]);
      created = true;
    }
  });
  if (created) applyTextFormats();
}

function createSnapshotReader() {
  var rowsBySheet = {};
  return function(sheetName) {
    if (!Object.prototype.hasOwnProperty.call(rowsBySheet, sheetName)) {
      rowsBySheet[sheetName] = getRows(sheetName);
    }
    return rowsBySheet[sheetName];
  };
}

function getHeaders(sheetName) {
  var sheet = getSheet(sheetName);
  var defaults = HEADERS[sheetName] || [];
  var lastCol = Math.max(sheet.getLastColumn(), defaults.length);
  if (lastCol < 1) return [];

  var existing = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function(v) { return str(v); });
  while (existing.length && !str(existing[existing.length - 1])) existing.pop();

  if (existing.length === 0) {
    if (defaults.length) sheet.getRange(1, 1, 1, defaults.length).setValues([defaults]);
    return defaults;
  }

  var headers = existing.slice();
  var changed = false;
  defaults.forEach(function(h) {
    if (headers.indexOf(h) < 0) {
      headers.push(h);
      changed = true;
    }
  });

  if (changed) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }

  return headers;
}

function getRows(sheetName) {
  var sheet = getSheet(sheetName);
  var headers = getHeaders(sheetName);
  var last = sheet.getLastRow();
  if (last < DATA_START) return [];

  var range = sheet.getRange(DATA_START, 1, last - DATA_START + 1, headers.length);
  var values = range.getValues();
  var displays = range.getDisplayValues();
  var out = [];

  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var displayRow = displays[i];
    var obj = {};
    var allBlank = true;
    for (var j = 0; j < headers.length; j++) {
      obj[headers[j]] = isTextDataColumn(sheetName, headers[j]) ? displayRow[j] : row[j];
      if (str(displayRow[j]) !== '') allBlank = false;
    }
    if (!allBlank) out.push(obj);
  }
  return out;
}

function getRowsWithRowNumbers(sheetName) {
  var sheet = getSheet(sheetName);
  var headers = getHeaders(sheetName);
  var last = sheet.getLastRow();
  if (last < DATA_START) return [];

  var range = sheet.getRange(DATA_START, 1, last - DATA_START + 1, headers.length);
  var values = range.getValues();
  var displays = range.getDisplayValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var obj = {}, allBlank = true;
    for (var j = 0; j < headers.length; j++) {
      obj[headers[j]] = isTextDataColumn(sheetName, headers[j]) ? displays[i][j] : values[i][j];
      if (str(displays[i][j]) !== '') allBlank = false;
    }
    if (!allBlank) out.push({ rowNumber: DATA_START + i, data: obj });
  }
  return out;
}

function getObjectAtRow(sheetName, row) {
  var sheet = getSheet(sheetName);
  var headers = getHeaders(sheetName);
  var range = sheet.getRange(row, 1, 1, headers.length);
  var values = range.getValues()[0];
  var displays = range.getDisplayValues()[0];
  var obj = {};
  headers.forEach(function(h, i) {
    obj[h] = isTextDataColumn(sheetName, h) ? displays[i] : values[i];
  });
  return obj;
}

function isTextDataColumn(sheetName, headerName) {
  if (sheetName === SHEETS.HOCSINH) {
    return headerName === 'MaHS' || headerName === 'id' ||
      headerName === 'SDT' || headerName === 'SoDienThoai' || headerName === 'phone' ||
      headerName === 'SDTPhuHuynh' || headerName === 'SDTHocSinh' ||
      headerName === 'parentPhone' || headerName === 'studentPhone';
  }
  if (sheetName === SHEETS.GIAOVIEN) {
    return headerName === 'MaGV' || headerName === 'id' || headerName === 'teacherId' ||
      headerName === 'SDT' || headerName === 'SDTGV' || headerName === 'SoDienThoai' ||
      headerName === 'phone';
  }
  if (sheetName === SHEETS.LICHTHUE) {
    return headerName === 'MaCaThue' || headerName === 'MaLichThue' || headerName === 'MaLichLogic' ||
      headerName === 'MaSuatThue' || headerName === 'MaKyThueThang' || headerName === 'MaBuoiGoc' ||
      headerName === 'MaKhachThue' || headerName === 'SDTNguoiThue' || headerName === 'GioBatDau' || headerName === 'GioKetThuc';
  }
  if (sheetName === SHEETS.THUTHUE) {
    return headerName === 'MaThuThue' || headerName === 'MaCaThue' || headerName === 'MaKyThue' || headerName === 'MaKyThueThang';
  }
  if (sheetName === SHEETS.KYTHUE) {
    return headerName === 'MaKyThue' || headerName === 'MaLichLogic';
  }
  if (sheetName === SHEETS.SUATTHUE) {
    return headerName === 'MaSuatThue' || headerName === 'MaKhachThue' || headerName === 'SDTNguoiThue';
  }
  if (sheetName === SHEETS.KYTHUETHANG) {
    return headerName === 'MaKyThueThang' || headerName === 'MaSuatThue';
  }
  return false;
}

function appendObject(sheetName, obj) {
  var sheet = getSheet(sheetName);
  var headers = getHeaders(sheetName);
  var row = headers.map(function(h) {
    return obj[h] == null ? '' : obj[h];
  });
  sheet.appendRow(row);
}

function appendObjects(sheetName, objs) {
  if (!objs || objs.length === 0) return;
  var sheet = getSheet(sheetName);
  var headers = getHeaders(sheetName);
  var rows = objs.map(function(obj) {
    return headers.map(function(h) {
      return obj[h] == null ? '' : obj[h];
    });
  });
  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, headers.length).setValues(rows);
}

function updateRowObject(sheetName, row, obj) {
  var sheet = getSheet(sheetName);
  var headers = getHeaders(sheetName);
  var existing = row >= DATA_START ? getObjectAtRow(sheetName, row) : {};
  var values = headers.map(function(h) {
    return Object.prototype.hasOwnProperty.call(obj, h)
      ? (obj[h] == null ? '' : obj[h])
      : (existing[h] == null ? '' : existing[h]);
  });
  sheet.getRange(row, 1, 1, headers.length).setValues([values]);
}

function findRowByValue(sheetName, headerName, value) {
  value = str(value);
  if (!value) return -1;

  var sheet = getSheet(sheetName);
  var headers = getHeaders(sheetName);
  var col = headers.indexOf(headerName) + 1;
  if (col < 1) return -1;

  var last = sheet.getLastRow();
  if (last < DATA_START) return -1;

  var vals = sheet.getRange(DATA_START, col, last - DATA_START + 1, 1).getValues();
  for (var i = 0; i < vals.length; i++) {
    if (str(vals[i][0]) === value) return DATA_START + i;
  }
  return -1;
}

function findObjectByValue(sheetName, headerName, value) {
  var row = findRowByValue(sheetName, headerName, value);
  if (row > 0) return getObjectAtRow(sheetName, row);
  return null;
}

function deleteRowsByValue(sheetName, headerName, value) {
  value = str(value);
  if (!value) return;

  var sheet = getSheet(sheetName);
  var headers = getHeaders(sheetName);
  var col = headers.indexOf(headerName) + 1;
  if (col < 1) return;

  for (var r = sheet.getLastRow(); r >= DATA_START; r--) {
    if (str(sheet.getRange(r, col).getValue()) === value) {
      sheet.deleteRow(r);
    }
  }
}

function deleteRowsByAnyValue(sheetName, headerNames, value) {
  value = str(value);
  if (!value) return;

  var sheet = getSheet(sheetName);
  var headers = getHeaders(sheetName);
  var cols = [];
  headerNames.forEach(function(headerName) {
    var col = headers.indexOf(headerName) + 1;
    if (col > 0) cols.push(col);
  });
  if (cols.length === 0) return;

  for (var r = sheet.getLastRow(); r >= DATA_START; r--) {
    for (var i = 0; i < cols.length; i++) {
      if (str(sheet.getRange(r, cols[i]).getValue()) === value) {
        sheet.deleteRow(r);
        break;
      }
    }
  }
}

// ─────────────────────────────────────────────────────────────
// Utility functions
// ─────────────────────────────────────────────────────────────

function str(v) {
  if (v == null) return '';
  return String(v).trim();
}

function normalizeLookupPhone(v) {
  var digits = str(v).replace(/\D/g, '');
  if (digits.indexOf('84') === 0 && digits.length >= 11) {
    digits = '0' + digits.substring(2);
  }
  return digits;
}

function lookupPhoneMatches(stored, input) {
  var a = normalizeLookupPhone(stored);
  var b = normalizeLookupPhone(input);
  if (!a || !b || b.length < 10) return false;
  return a === b;
}

function num(v) {
  if (v == null || v === '') return 0;
  var n = Number(String(v).replace(/,/g, ''));
  return isNaN(n) ? 0 : n;
}

function nowStr() {
  return Utilities.formatDate(new Date(), TZ, 'HH:mm:ss - dd/MM/yyyy');
}

function todayStr() {
  return Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy');
}

function formatDate(val) {
  if (!val) return '';

  if (Object.prototype.toString.call(val) === '[object Date]') {
    if (!isNaN(val.getTime())) {
      return Utilities.formatDate(val, TZ, 'dd/MM/yyyy');
    }
  }

  var s = str(val);
  if (!s) return '';

  // HH:mm - DD/MM/YYYY
  var hm = s.match(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}\/\d{1,2}\/\d{4})/);
  if (hm) return normalizeDMY(hm[2]);

  // DD/MM/YYYY
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) return normalizeDMY(s);

  // YYYY-MM-DD or ISO
  var iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return pad2(iso[3]) + '/' + pad2(iso[2]) + '/' + iso[1];
  }

  // Date string fallback
  var d = new Date(s);
  if (!isNaN(d.getTime())) {
    return Utilities.formatDate(d, TZ, 'dd/MM/yyyy');
  }

  return s;
}

function normalizeDMY(s) {
  var p = str(s).split('/');
  if (p.length !== 3) return s;
  return pad2(p[0]) + '/' + pad2(p[1]) + '/' + p[2];
}

function parseDMY(s) {
  s = formatDate(s);
  if (!s) return 0;
  var p = s.split('/');
  if (p.length !== 3) return 0;
  var d = Number(p[0]);
  var m = Number(p[1]);
  var y = Number(p[2]);
  if (!d || !m || !y) return 0;
  return new Date(y, m - 1, d).getTime();
}

function shiftDate(value, dayDelta) {
  var timestamp = parseDMY(value);
  if (!timestamp) return '';
  var date = new Date(timestamp);
  date.setDate(date.getDate() + Number(dayDelta || 0));
  return Utilities.formatDate(date, TZ, 'dd/MM/yyyy');
}

function ymdFromDMY(s) {
  s = formatDate(s);
  var p = s.split('/');
  if (p.length !== 3) return Utilities.formatDate(new Date(), TZ, 'yyyyMMdd');
  return p[2] + pad2(p[1]) + pad2(p[0]);
}

function pad2(v) {
  return String(v).padStart(2, '0');
}

function safeIdPart(v) {
  return str(v)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .replace(/_+/g, '_')
    .toUpperCase();
}

function makeLessonId(date, classId, caDay) {
  return 'BH-' + ymdFromDMY(date) + '-' + safeIdPart(classId) + '-' + safeIdPart(caDay);
}

function makeAdhocLessonId(date, classId, caDay, lessonType) {
  var suffix = Utilities.getUuid().replace(/-/g, '').substring(0, 6).toUpperCase();
  return makeLessonId(date, classId, caDay) + '-' + safeIdPart(lessonType || 'extra') + '-' + Utilities.formatDate(new Date(), TZ, 'HHmmss') + '-' + suffix;
}

function makeAttendanceId(maBuoi, maHS) {
  return 'DD-' + safeIdPart(maBuoi) + '-' + safeIdPart(maHS);
}

function makePaymentId(maHS, thang, nam) {
  return 'PT-' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmmss') + '-' + safeIdPart(maHS) + '-T' + thang + '-' + nam;
}

function makeExpenseId() {
  return 'PC-' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmmss');
}

function makeRentalSeriesId() {
  return 'LT-' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().replace(/-/g, '').substring(0, 5).toUpperCase();
}

function makeAssessmentId(date) {
  return 'KT-' + ymdFromDMY(date) + '-' + Utilities.formatDate(new Date(), TZ, 'HHmmss') + '-' + Utilities.getUuid().replace(/-/g, '').substring(0, 4).toUpperCase();
}

function makeScoreId(assessmentId, studentId) {
  return 'KQ-' + safeIdPart(assessmentId) + '-' + safeIdPart(studentId);
}

function makeRentalBookingId(date) {
  return 'CT-' + ymdFromDMY(date) + '-' + Utilities.formatDate(new Date(), TZ, 'HHmmss') + '-' + Utilities.getUuid().replace(/-/g, '').substring(0, 5).toUpperCase();
}

function makeRentalPaymentId() {
  return 'TT-' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().replace(/-/g, '').substring(0, 5).toUpperCase();
}

function makeRentalCustomerId() { return 'KT-' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().replace(/-/g, '').substring(0, 4).toUpperCase(); }
function makeRentalPricePlanId() { return 'BG-' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmmss') + '-' + Utilities.getUuid().replace(/-/g, '').substring(0, 4).toUpperCase(); }

function makeLeaveId(date, maHS) {
  return 'NG-' + ymdFromDMY(date) + '-' + safeIdPart(maHS);
}

function makeLogId() {
  return 'LOG-' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmmss-SSS');
}

function makeSequentialId(sheetName, headerName, prefix, width) {
  var rows = getRows(sheetName);
  var max = 0;
  rows.forEach(function(r) {
    var id = str(r[headerName]);
    var m = id.match(new RegExp('^' + prefix + '(\\d+)$', 'i'));
    if (m) max = Math.max(max, Number(m[1]));
  });
  var n = max + 1;
  return prefix + String(n).padStart(width, '0');
}

function normalizeGrade(v) {
  var s = str(v);
  if (!s) return '';
  var m = s.match(/\d+/);
  return m ? m[0] : s;
}

function normalizeGeneralStatus(v) {
  var s = str(v);
  if (!s) return '';
  var n = removeVietnamese(s).toLowerCase();
  if (n === 'dang hoc' || n === 'dang day' || n === 'active') return 'active';
  if (n === 'da nghi' || n === 'ngung hoat dong' || n === 'inactive') return 'inactive';
  if (n === 'tam nghi' || n === 'nghi phep' || n === 'onleave') return 'onleave';
  if (n === 'hoc thu' || n === 'trial') return 'trial';
  return s;
}

function normalizeAttendanceStatus(v) {
  var s = str(v);
  if (!s) return 'present';
  if (STATUS_VI_TO_CODE[s]) return STATUS_VI_TO_CODE[s];

  var n = removeVietnamese(s).toLowerCase();
  if (n === 'co mat' || n === 'comat' || n === 'present') return 'present';
  if (n === 'vang' || n === 'absent') return 'absent';
  if (n === 'muon' || n === 'late') return 'present';
  if (n === 'co phep' || n === 'nghi co phep' || n === 'excused') return 'excused';
  return s;
}

function statusCodeToVi(code) {
  code = normalizeAttendanceStatus(code);
  return STATUS_CODE_TO_VI[code] || code || 'Có mặt';
}

function removeVietnamese(s) {
  return str(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function normalizeCaDay(v) {
  var s = str(v);
  if (!s) return '';
  s = s.replace(':00', 'h').replace(':30', 'h30');
  s = s.replace(/^(\d{1,2})h00$/, '$1h');
  return s;
}

function normalizePaymentMethod(v) {
  var s = str(v);
  var n = removeVietnamese(s).toLowerCase();
  if (!s) return '';
  if (n.indexOf('chuyen') >= 0 || n === 'bank') return 'bank';
  if (n.indexOf('tien mat') >= 0 || n === 'cash') return 'cash';
  if (n.indexOf('momo') >= 0) return 'momo';
  return s;
}

function isDateInRange(date, start, end) {
  var t = parseDMY(date);
  var st = parseDMY(start);
  var en = parseDMY(end);
  if (st && t < st) return false;
  if (en && t > en) return false;
  return true;
}

// ─────────────────────────────────────────────────────────────
// Maps and joins
// ─────────────────────────────────────────────────────────────

function buildMap(rows, key) {
  var map = {};
  rows.forEach(function(r) {
    var k = str(r[key]);
    if (k) map[k] = r;
  });
  return map;
}

function studentIdOf(s) {
  return str(s.MaHS || s.maHS || s.studentId || s.id || s['Mã HS']);
}

function buildStudentMap(rows) {
  var map = {};
  rows.forEach(function(s) {
    var id = studentIdOf(s);
    if (id) map[id] = s;
  });
  return map;
}

function classIdOf(c) {
  return str(c.MaLop || c['Ma Lop'] || c['Mã Lớp'] || c.classId || c.id);
}

function registrationStudentIdOf(r) {
  return str(r.MaHS || r.maHS || r.studentId || r.id || r['Mã HS']);
}

function registrationClassIdOf(r) {
  return str(r.MaLop || r.classId || r['Ma Lop'] || r['Mã Lớp']);
}

function buildClassMap(rows) {
  var map = {};
  rows.forEach(function(c) {
    var id = classIdOf(c);
    if (id) map[id] = c;
  });
  return map;
}

function teacherIdOf(t) {
  return str(t.MaGV || t.id || t.teacherId);
}

function teacherNameOf(t) {
  return str(t.HoTen || t.TenGV || t.GiaoVien || t.name || t.teacherName);
}

function classTeacherNameOf(c) {
  return str(c.GiaoVien || c.TenGV || c.teacherName || c['Giáo viên'] || c['GiÃ¡o viÃªn'] || c.MaGV);
}

function classTeacherIdOf(c, teacherNameToId) {
  var id = str(c.MaGV || c.maGV || c.teacherId);
  if (id) return id;

  var name = classTeacherNameOf(c);
  if (!name || name.match(/^GV/i)) return name;

  return teacherNameToId[normalizeName(name)] || findTeacherIdByName(name) || '';
}

function lessonTeacherIdOf(l) {
  var raw = str(l.MaGV || l.maGV || l.teacherId || l.GiaoVien || l.teacherName || l['Giáo viên'] || l['GiÃ¡o viÃªn']);
  if (!raw) return '';
  if (raw.match(/^GV/i)) return raw;
  return findTeacherIdByName(raw) || raw;
}

function buildTeacherMap(rows) {
  var map = {};
  rows.forEach(function(t) {
    var id = teacherIdOf(t);
    if (id) map[id] = t;
  });
  return map;
}

function buildTeacherNameToId(rows) {
  var map = {};
  rows.forEach(function(t) {
    var name = normalizeName(teacherNameOf(t));
    var id = teacherIdOf(t);
    if (name && id) map[name] = id;
  });
  return map;
}

function normalizeName(v) {
  return removeVietnamese(v).toLowerCase().replace(/\s+/g, ' ').trim();
}

function findTeacherIdByName(name) {
  var rows = getRows(SHEETS.GIAOVIEN);
  var n = normalizeName(name);
  if (!n) return '';

  for (var i = 0; i < rows.length; i++) {
    if (normalizeName(teacherNameOf(rows[i])) === n) return teacherIdOf(rows[i]);
  }

  // fallback theo tên cuối, chỉ dùng nếu match duy nhất
  var last = n.split(' ').pop();
  var matches = [];
  for (var j = 0; j < rows.length; j++) {
    var tn = normalizeName(teacherNameOf(rows[j]));
    if (last && tn.indexOf(last) >= 0) matches.push(rows[j]);
  }
  if (matches.length === 1) return teacherIdOf(matches[0]);

  return '';
}

function findTeacherNameById(id) {
  var t = findObjectByValue(SHEETS.GIAOVIEN, 'MaGV', id);
  return t ? teacherNameOf(t) : '';
}

function getClassIdsByTeacher(classesRaw, maGV, teacherNameToId) {
  var out = [];
  classesRaw.forEach(function(c) {
    if (classTeacherIdOf(c, teacherNameToId || {}) === maGV) out.push(classIdOf(c));
  });
  return out;
}

function groupAttendanceByLesson(rows) {
  var map = {};
  rows.forEach(function(r) {
    var k = str(r.MaBuoi);
    if (!k) return;
    if (!map[k]) map[k] = [];
    map[k].push(r);
  });
  return map;
}

// ─────────────────────────────────────────────────────────────
// Config and logs
// ─────────────────────────────────────────────────────────────

function getConfig(key) {
  var rows = getRows(SHEETS.CONFIG);
  key = str(key);
  for (var i = 0; i < rows.length; i++) {
    if (str(rows[i].Key) === key) return str(rows[i].Value);
  }
  return '';
}

function logSystem(action, entity, entityId, detail, status) {
  try {
    var obj = {
      LogId: makeLogId(),
      Time: nowStr(),
      Action: str(action),
      Entity: str(entity),
      EntityId: str(entityId),
      User: Session.getActiveUser ? String(Session.getActiveUser().getEmail() || '') : '',
      Detail: str(detail),
      Status: str(status || 'ok')
    };
    appendObject(SHEETS.NHATKYHETHONG, obj);
  } catch (e) {
    // Không để log làm hỏng nghiệp vụ chính.
  }
}

// ─────────────────────────────────────────────────────────────
// Debug helpers
// ─────────────────────────────────────────────────────────────

function debugGetData() {
  Logger.log(JSON.stringify(getData(), null, 2));
}

function debugSetup() {
  setupSheets();
}
