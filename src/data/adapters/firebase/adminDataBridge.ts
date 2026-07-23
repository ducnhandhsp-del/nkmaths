import { getAdminFirestore } from '../../../firebase/firestore';
import { initializeFirebaseAppCheck } from '../../../firebase/appCheck';
import { readFirebaseClientConfig, type FirebaseClientConfig } from '../../../firebase/config';

type Row = Record<string, any>;
export type FirebaseAdminCoreSnapshot = { ok: true; source: 'firebase'; contractVersion: 'admin-read-v1'; hs: Row[]; tv: Row[]; uCls: Row[]; logs: Row[]; py: Row[]; ex: Row[]; leaveRequests: Row[]; integrity: Record<string, unknown> };
export type FirebaseAdminScoresSnapshot = { ok: true; source: 'firebase'; contractVersion: 'scores-v2'; assessments: Row[]; scores: Row[]; enrollments: Row[]; rosters: Record<string, string[]>; versions: Record<string, string> };

const toPlain = (value: any): any => {
  if (value && typeof value.toDate === 'function') return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(toPlain);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toPlain(item)]));
  return value;
};
const weekday = (value: number) => value === 7 ? 'CN' : `T${value + 1}`;
const clock = (value: unknown) => String(value || '').replace(/^0/, '').replace(':00', 'h').replace(':', 'h');
export const firebaseClassScheduleLabel = (item: Row) => `${weekday(Number(item.weekday))} ${clock(item.startTime)}`;
const attendanceLabel = (status: unknown) => status === 'present' ? 'Có mặt' : status === 'absent' ? 'Vắng' : 'Có phép';

async function rows(collectionName: string, max: number, config: FirebaseClientConfig): Promise<Row[]> {
  const db = await getAdminFirestore(config); const { collection, getDocs, limit, query } = await import('firebase/firestore');
  const snapshot = await getDocs(query(collection(db, collectionName), limit(max)));
  return snapshot.docs.map(item => ({ id: item.id, ...toPlain(item.data()) }));
}

export async function loadFirebaseAdminCore(config: FirebaseClientConfig = readFirebaseClientConfig()): Promise<FirebaseAdminCoreSnapshot> {
  await initializeFirebaseAppCheck('admin', config);
  const [studentDocs, teacherDocs, classDocs, lessonDocs, paymentDocs, expenseDocs, leaveDocs] = await Promise.all([
    rows('students', 100, config), rows('teachers', 100, config), rows('classes', 100, config), rows('lessonSessions', 100, config), rows('payments', 100, config), rows('expenses', 100, config), rows('leaveRequests', 100, config),
  ]);
  const teacherNames = new Map(teacherDocs.map(item => [item.id, String(item.name || '')]));
  const classes = classDocs.map(item => { const schedule = Array.isArray(item.schedule) ? item.schedule : []; return { id: item.id, MaLop: item.classCode || item.id, TenLop: item.name || item.classCode || item.id, Khoi: item.grade || '', CoSo: item.branch || '', MaGV: item.teacherId || '', teacherId: item.teacherId || '', GiaoVien: teacherNames.get(String(item.teacherId || '')) || '', HocPhiMacDinh: Number(item.defaultTuition || 0), Buoi1: schedule[0] ? firebaseClassScheduleLabel(schedule[0]) : '', Buoi2: schedule[1] ? firebaseClassScheduleLabel(schedule[1]) : '', Buoi3: schedule[2] ? firebaseClassScheduleLabel(schedule[2]) : '', status: item.status, createdAt: item.createdAt, updatedAt: item.updatedAt }; });
  const classTeachers = new Map(classes.map(item => [String(item.MaLop), String(item.GiaoVien)]));
  const students = studentDocs.filter(item => item.legacyTombstone !== true).map(item => ({ id: item.id, name: item.name || '', branch: item.branch || '', grade: item.grade || '', school: item.school || '', parentName: item.parentName || '', classId: item.currentClassId || '', teacher: classTeachers.get(String(item.currentClassId || '')) || '', startDate: item.startDate || '', endDate: item.endDate || '', status: item.status || 'active', supportNeeded: item.supportNeeds || '', notes: item.note || '', createdAt: item.createdAt, updatedAt: item.updatedAt }));
  const db = await getAdminFirestore(config); const { collection, getDocs, limit, query } = await import('firebase/firestore');
  const logs = await Promise.all(lessonDocs.map(async lesson => { const attendance = await getDocs(query(collection(db, `lessonSessions/${lesson.id}/attendance`), limit(100))); const attendanceList = attendance.docs.map(item => { const data = toPlain(item.data()); return { maHS: data.studentId || item.id, trangThai: attendanceLabel(data.status), ghiChu: data.note || '', attendanceType: data.attendanceType || 'regular' }; }); return { id: lesson.id, maBuoi: lesson.id, rawDate: lesson.businessDate, date: lesson.businessDate, classId: lesson.classId || '', teacherId: lesson.teacherId || '', maGV: lesson.teacherId || '', teacherName: teacherNames.get(String(lesson.teacherId || '')) || '', caDay: lesson.startTime || '', content: lesson.content || '', homework: lesson.homework || '', teacherNote: lesson.teacherNote || '', lessonType: lesson.lessonType || 'regular', status: lesson.status, attendanceList, createdAt: lesson.createdAt, updatedAt: lesson.updatedAt }; }));
  const payments = paymentDocs.map(item => ({ id: item.id, MaPhieuThu: item.receiptNumber || item.id, MaHS: item.studentId || '', MaLop: item.classId || '', NgayThu: item.paidDate || '', SoTien: Number(item.amount || 0), HinhThuc: item.method || '', NguoiNop: item.payerName || '', GhiChu: item.note || '', ThangHP: item.tuitionMonth || 0, NamHP: item.tuitionYear || 0, status: item.status, CreatedAt: item.createdAt, UpdatedAt: item.updatedAt }));
  const expenses = expenseDocs.map(item => ({ id: item.id, MaPhieuChi: item.voucherNumber || item.id, NgayChi: item.expenseDate || '', SoTien: Number(item.amount || 0), HangMuc: item.category || '', NoiDung: item.content || '', NguoiChi: item.spenderName || '', status: item.status, CreatedAt: item.createdAt, UpdatedAt: item.updatedAt }));
  const teachers = teacherDocs.map(item => ({ id: item.id, MaGV: item.teacherCode || item.id, HoTen: item.name || '', phone: item.phone || '', email: item.email || '', specialization: item.specialty || '', baseSalary: Number(item.baseSalary || 0), hourlyRate: Number(item.perSessionRate || 0), allowance: Number(item.allowance || 0), status: item.status || 'active', createdAt: item.createdAt }));
  const leaveRequests = leaveDocs.map(item => ({ id: item.id, studentId: item.studentId || '', classId: item.classId || '', date: item.businessDate || '', reason: item.reason || '', status: item.status || '', approvedBy: item.approvedBy || '', approvedAt: item.approvedAt || '' }));
  return {
    ok: true,
    source: 'firebase',
    contractVersion: 'admin-read-v1',
    hs: students,
    tv: teachers,
    uCls: classes,
    logs,
    py: payments,
    ex: expenses,
    leaveRequests,
    integrity: {
      counts: {
        duplicateLessonGroups: 0,
        overlappingEnrollments: 0,
        inactiveOpenEnrollments: 0,
      },
    },
  };
}

export async function loadFirebaseAdminScores(config: FirebaseClientConfig = readFirebaseClientConfig()): Promise<FirebaseAdminScoresSnapshot> {
  await initializeFirebaseAppCheck('admin', config);
  const [assessmentDocs, enrollmentDocs] = await Promise.all([rows('assessments', 100, config), rows('enrollments', 100, config)]); const db = await getAdminFirestore(config); const { collection, getDocs, limit, query } = await import('firebase/firestore');
  const nested = await Promise.all(assessmentDocs.map(async assessment => { const snapshot = await getDocs(query(collection(db, `assessments/${assessment.id}/scores`), limit(100))); return snapshot.docs.map(item => ({ id: item.id, ...toPlain(item.data()), assessmentId: assessment.id })); })); const scores = nested.flat();
  const assessments = assessmentDocs.map(item => ({ id: item.id, MaBaiKT: item.id, TenBaiKT: item.title || '', MaLop: item.classId || '', MaBuoi: item.lessonSessionId || '', NgayKiemTra: item.assessmentDate || '', LoaiBaiKT: item.type || 'quick', ChuyenDe: item.topic || '', DiemToiDa: Number(item.scale || 10), TrongSo: Number(item.weight || 1), MaGV: item.teacherId || '', TrangThai: item.status || 'draft', GhiChu: item.note || '', Nguon: item.sourceType || 'manual', MaNguon: item.sourceId || '', MaBaiLam: item.submissionId || '', CreatedAt: item.createdAt, UpdatedAt: item.updatedAt }));
  const scoreRows = scores.map(item => ({ id: `${item.assessmentId}_${item.studentId || item.id}`, MaKetQua: `${item.assessmentId}_${item.studentId || item.id}`, MaBaiKT: item.assessmentId, MaHS: item.studentId || item.id, Diem: item.score ?? '', TrangThai: item.status || 'scored', NhanXet: item.comment || '', CreatedAt: item.createdAt, UpdatedAt: item.updatedAt }));
  const enrollments = enrollmentDocs.map(item => ({ MaHS: item.studentId || '', MaLop: item.classId || '', NgayVao: item.startDate || '', NgayRa: item.endDate || '', TrangThai: item.status || '' })); const rosters = Object.fromEntries(assessmentDocs.map(item => [item.id, Array.isArray(item.rosterStudentIds) ? item.rosterStudentIds.map(String) : []])); const versions = Object.fromEntries(assessmentDocs.map(item => [item.id, String(item.resultVersion || '')]));
  return { ok: true, source: 'firebase', contractVersion: 'scores-v2', assessments, scores: scoreRows, enrollments, rosters, versions };
}
