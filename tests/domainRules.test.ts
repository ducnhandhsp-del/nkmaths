import assert from 'node:assert/strict';

import { digitsOnlyPhone, fmtCompactVNDVi, fmtVND, isStudentActive, normalizeClassCode, normalizePhoneWithLeadingZero } from '../src/helpers';
import { txClasses } from '../src/useAppData';
import {
  buildDataHealthReport,
  buildChartData,
  buildPaidMap,
  calcMonthlyExpense,
  calcMonthlyRevenue,
  calcStudentAttendance,
  calcStudentAbsenceStreak,
  countUniqueStudentAttendances,
  getAttendanceRisk,
  getClassSessionTarget,
  getMonthlyTuitionState,
  getPaymentTuitionPeriod,
  getUniquePaidStudentIdsByReceiptPeriod,
  getTuitionAccountState,
  getTuitionCycleState,
  getTuitionSessionProgress,
  hasLegacyTuitionEvidence,
  isPaidFn,
  isStudentActiveOnDate,
  isStudentBillableInMonth,
  lessonCountByClassPeriod,
  normalizeAttendanceStatus,
  summarizeTuitionAccounts,
} from '../src/measures';
import type { Expense, Payment, Student, TeachingLog } from '../src/types';
import { addMonthsAtAnchor, agreementPeriodAt, getTuitionPeriodStatus, periodLabel, referenceAttendanceCount } from '../src/monthlyTuition';

const baseStudent: Student = {
  id: 'HS001',
  name: 'Nguyen Van A',
  dob: '',
  branch: '',
  grade: '10',
  school: '',
  teacher: '',
  parentName: '',
  parentPhone: '',
  studentPhone: '',
  address: '',
  academicLevel: '',
  goal: '',
  supportNeeded: '',
  classId: '10A',
  startDate: '15/06/2026',
  endDate: '',
  status: 'active',
};

assert.equal(addMonthsAtAnchor('2026-01-31', 1), '2026-02-28', 'month-end anchor clamps in February');
assert.equal(addMonthsAtAnchor('2026-01-31', 2), '2026-03-31', 'month-end anchor returns to day 31');
assert.equal(addMonthsAtAnchor('2024-01-31', 1), '2024-02-29', 'leap-year February preserves a day-31 anchor');
assert.deepEqual(
  agreementPeriodAt({ id: 'AGR1', studentId: 'HS001', amount: 2_000_000, label: 'Kèm', effectiveFrom: '2026-06-15', anchorDay: 15, status: 'active', version: 1 }, '2026-07-15'),
  { start: '2026-07-15', endExclusive: '2026-08-15', ordinal: 2 },
  'a receipt on the boundary date belongs to the next service period only when explicitly selected',
);
assert.equal(periodLabel({ periodStart: '2026-06-15', periodEndExclusive: '2026-07-15' }), '15/06/2026–14/07/2026', 'period label displays the inclusive final service date');
assert.equal(getTuitionPeriodStatus({ id: 'period-1', studentId: 'HS001', agreementId: 'AGR1', periodStart: '2026-06-15', periodEndExclusive: '2026-07-15', dueDate: '2026-07-15', amountDue: 2_000_000, amountPaid: 500_000, refundedAmount: 0, balance: 1_500_000, status: 'partial', version: 1 }, new Date('2026-07-01T12:00:00')),
  'partial', 'partial amount paid remains visible as partial before period end');
assert.deepEqual(referenceAttendanceCount(
  { periodStart: '2026-06-15', periodEndExclusive: '2026-07-15' } as any,
  [{ date: '2026-06-20', attendanceList: [{ maHS: 'HS001', trangThai: 'Có mặt' }] }, { date: '2026-07-15', attendanceList: [{ maHS: 'HS001', trangThai: 'Vắng' }] }],
  'HS001',
), { present: 1, absent: 0, excused: 0 }, 'reference attendance uses the half-open service interval');

assert.equal(fmtVND(undefined), '0đ', 'undefined money falls back to zero');
assert.equal(fmtVND(null), '0đ', 'null money falls back to zero');
assert.equal(fmtVND(Number.NaN), '0đ', 'NaN money falls back to zero');
assert.equal(fmtVND(Number.POSITIVE_INFINITY), '0đ', 'infinite money falls back to zero');
assert.equal(fmtVND(0), '0đ', 'zero money is formatted without a separator');
assert.equal(fmtVND(-1234), '-1.234đ', 'negative money keeps its sign and Vietnamese separator');
assert.equal(fmtCompactVNDVi(undefined), '0đ', 'undefined compact money falls back to zero');
assert.equal(fmtCompactVNDVi(Number.NaN), '0đ', 'NaN compact money falls back to zero');
assert.equal(fmtCompactVNDVi(36_700_000), '36,7 triệu', 'compact millions use Vietnamese decimal separator');
assert.equal(fmtCompactVNDVi(700_000), '700.000đ', 'sub-million amounts use exact Vietnamese money formatting');
assert.equal(fmtCompactVNDVi(1_250_000_000), '1,3 tỷ', 'compact billions round to one decimal place');
assert.equal(fmtCompactVNDVi(-2_100_000), '-2,1 triệu', 'negative compact money keeps its sign');

assert.equal(isStudentActive(baseStudent), true, 'active student without an end date is active');
assert.equal(isStudentActive({ ...baseStudent, endDate: '' }), true, 'empty end date keeps an active student active');
assert.equal(isStudentActive({ ...baseStudent, endDate: '---' }), true, 'legacy empty end date keeps an active student active');
assert.equal(isStudentActive({ ...baseStudent, status: 'inactive', endDate: '' }), false, 'inactive status is inactive without an end date');
assert.equal(
  isStudentActive({ ...baseStudent, endDate: '31/12/2099' }),
  false,
  'an explicit end date is inactive under the current non-date-aware helper contract',
);

assert.equal(digitsOnlyPhone('090 123 4567'), '0901234567', 'phone digits remove spaces');
assert.equal(digitsOnlyPhone('090-123-4567'), '0901234567', 'phone digits remove punctuation');
assert.equal(digitsOnlyPhone('+84 912 345 678'), '84912345678', 'phone digits preserve international prefix digits');
assert.equal(digitsOnlyPhone('abc09x01y23z'), '090123', 'phone digits remove letters');
assert.equal(digitsOnlyPhone(''), '', 'empty phone remains empty');
assert.equal(digitsOnlyPhone(undefined), '', 'undefined phone becomes empty');
assert.equal(digitsOnlyPhone(null), '', 'null phone becomes empty');

assert.equal(normalizePhoneWithLeadingZero('912345678'), '0912345678', 'nine local digits receive a leading zero');
assert.equal(normalizePhoneWithLeadingZero('912 345 678'), '0912345678', 'formatted nine local digits receive a leading zero');
assert.equal(normalizePhoneWithLeadingZero('0912345678'), '0912345678', 'ten digits with a leading zero remain unchanged');
assert.equal(normalizePhoneWithLeadingZero('12345678'), '12345678', 'eight digits remain unchanged');
assert.equal(normalizePhoneWithLeadingZero('+84 912 345 678'), '84912345678', 'eleven international digits remain unchanged');
assert.equal(normalizePhoneWithLeadingZero(undefined), '', 'undefined rental phone becomes empty');
assert.equal(normalizePhoneWithLeadingZero(null), '', 'null rental phone becomes empty');

assert.equal(normalizeClassCode({ MaLop: ' 10a ' }), '10A', 'canonical MaLop is trimmed and uppercased');
assert.equal(normalizeClassCode({ classId: ' 11b ' }), '11B', 'legacy classId is accepted at the adapter boundary');
assert.equal(normalizeClassCode({ id: ' 12c ' }), '12C', 'legacy id is accepted at the adapter boundary');
assert.equal(normalizeClassCode({ 'MÃ£ Lá»›p': ' 9a ' }), '9A', 'real mojibake class key is accepted');
assert.equal(normalizeClassCode({ MaLop: '', classId: '8a' }), '8A', 'empty canonical value falls through to a supported legacy value');
assert.equal(normalizeClassCode(' 7a '), '7A', 'a scalar class code is normalized safely');
assert.equal(normalizeClassCode({ 'Mã Lớp': ' 10b ' }), '10B', 'Vietnamese legacy class key is accepted');
assert.equal(normalizeClassCode({}), '', 'a class record without a supported identity stays empty');
assert.equal(normalizeClassCode(''), '', 'empty class code remains intentionally empty');
assert.equal(normalizeClassCode(undefined), '', 'undefined class code remains intentionally empty');
assert.equal(normalizeClassCode(null), '', 'null class code remains intentionally empty');

const normalizedClasses = txClasses([
  { MaLop: '10a', TenLop: 'Lớp 10A' },
  { classId: '11b' },
  { id: '12c' },
  { 'MÃ£ Lá»›p': '9a' },
  { MaLop: '' },
  null,
] as any[], []);
assert.deepEqual(
  normalizedClasses.map(item => item.MaLop),
  ['10A', '11B', '12C', '9A'],
  'class adapter emits one canonical MaLop for every parseable record and skips invalid records without throwing',
);

assert.equal(isStudentBillableInMonth(baseStudent, { m: 5, y: 2026 }), false, 'before start month is not billable');
assert.equal(
  isStudentActiveOnDate({ ...baseStudent, status: 'inactive', endDate: '10/07/2026' }, '05/07/2026'),
  true,
  'a student remains active for historical lessons before their end date',
);
assert.equal(
  isStudentActiveOnDate({ ...baseStudent, status: 'inactive', endDate: '10/07/2026' }, '11/07/2026'),
  false,
  'a student is inactive for lessons after their end date',
);
assert.equal(isStudentBillableInMonth(baseStudent, { m: 6, y: 2026 }), true, 'start month is billable');
assert.equal(isStudentBillableInMonth({ ...baseStudent, endDate: '10/08/2026' }, { m: 8, y: 2026 }), true, 'leave month is still billable');
assert.equal(isStudentBillableInMonth({ ...baseStudent, endDate: '10/08/2026' }, { m: 9, y: 2026 }), false, 'months after leave month are not billable');
assert.equal(
  getMonthlyTuitionState({
    student: { ...baseStudent, status: 'inactive', endDate: '' },
    period: { m: 8, y: 2026 },
    payments: [],
    baseTuition: 600000,
  }).status,
  'inactive',
  'inactive student without endDate is not billable',
);

const payments: Payment[] = [
  {
    id: 'PT1',
    date: '28/06/2026',
    docNum: 'PT1',
    description: '',
    studentId: 'HS001',
    studentName: 'Nguyen Van A',
    payer: '',
    method: 'Chuyen khoan',
    amount: 600000,
    note: '',
    thangHP: 5,
    namHP: 2026,
  },
];

assert.deepEqual(getPaymentTuitionPeriod(payments[0]), { m: 5, y: 2026 }, 'tuition period prefers thangHP/namHP');
assert.equal(isPaidFn(buildPaidMap(payments, 2026))('HS001', 5, 2026), true, 'paid map uses tuition period');
assert.equal(isPaidFn(buildPaidMap(payments, 2026))('HS001', 6, 2026), false, 'paid map does not confuse receipt month with tuition month');
assert.equal(
  hasLegacyTuitionEvidence('HS-NEW', [], []),
  false,
  'a student without a monthly period, legacy receipt, or attendance is not treated as legacy debt',
);
assert.equal(
  hasLegacyTuitionEvidence('HS001', [{ ...payments[0], tuitionPeriodId: '' }], []),
  true,
  'a confirmed receipt without a tuition period is legacy evidence',
);
assert.equal(
  hasLegacyTuitionEvidence('HS001', [{ ...payments[0], tuitionPeriodId: 'period-1' }], []),
  false,
  'a period-linked receipt does not activate the legacy fallback',
);
assert.equal(
  hasLegacyTuitionEvidence('HS001', [], [{ attendanceList: [{ maHS: 'HS001' }] } as TeachingLog]),
  false,
  'attendance history alone does not create legacy debt without a period or receipt',
);

const invalidAmountPayments: Payment[] = [
  { ...payments[0], id: 'PT-ZERO', amount: 0, thangHP: 6, namHP: 2026 },
  { ...payments[0], id: 'PT-NEGATIVE', amount: -600000, thangHP: 6, namHP: 2026 },
];
assert.equal(isPaidFn(buildPaidMap(invalidAmountPayments, 2026))('HS001', 6, 2026), false, 'zero or negative receipts cannot close a tuition period');
assert.equal(
  getMonthlyTuitionState({ student: baseStudent, period: { m: 6, y: 2026 }, payments: invalidAmountPayments, baseTuition: 600000 }).status,
  'unpaid',
  'zero or negative receipts do not mark monthly tuition as paid',
);
assert.equal(calcMonthlyRevenue(invalidAmountPayments, 6, 2026), 0, 'zero or negative receipts do not count as revenue');
const invalidAmountExpenses: Expense[] = [
  { id: 'PC-ZERO', date: '28/06/2026', docNum: 'PC-ZERO', description: '', category: '', amount: 0, spender: '' },
  { id: 'PC-NEGATIVE', date: '28/06/2026', docNum: 'PC-NEGATIVE', description: '', category: '', amount: -50000, spender: '' },
];
assert.equal(calcMonthlyExpense(invalidAmountExpenses, 6, 2026), 0, 'zero or negative expenses do not reduce reported expense');
const amountChart = buildChartData(invalidAmountPayments, invalidAmountExpenses);
assert.equal(amountChart.every(point => point.Thu === 0 && point.Chi === 0), true, 'chart ignores invalid finance amounts');

assert.equal(normalizeAttendanceStatus('Vắng'), 'absent');
assert.equal(normalizeAttendanceStatus('Nghỉ có phép'), 'excused');
assert.equal(normalizeAttendanceStatus('Có mặt'), 'present');

const logs: TeachingLog[] = [
  {
    rawDate: '01/06/2026',
    date: '01/06/2026',
    originalDate: '01/06/2026',
    originalClassId: '10A',
    originalCaDay: '15h30',
    classId: '10A',
    content: '',
    homework: '',
    teacherNote: '',
    teacherName: '',
    caDay: '15h30',
    present: 0,
    absent: 0,
    late: 0,
    attendanceList: [{ maHS: 'HS001', trangThai: 'Vắng' }],
  },
  {
    rawDate: '03/06/2026',
    date: '03/06/2026',
    originalDate: '03/06/2026',
    originalClassId: '10A',
    originalCaDay: '15h30',
    classId: '10A',
    content: '',
    homework: '',
    teacherNote: '',
    teacherName: '',
    caDay: '15h30',
    present: 0,
    absent: 0,
    late: 0,
    attendanceList: [{ maHS: 'HS001', trangThai: 'Có phép' }],
  },
];

const attendance = calcStudentAttendance(logs, 'HS001', { m: 6, y: 2026 });
assert.equal(attendance.absent, 1, 'absence count is month scoped');
assert.equal(attendance.excused, 1, 'excused count is month scoped');
assert.equal(getAttendanceRisk({ ...attendance, streak: 2 }).tone, 'warning', 'streak 2 is warning');

const previousMonthAbsenceLogs: TeachingLog[] = [
  { ...logs[0], rawDate: '25/05/2026', date: '25/05/2026', attendanceList: [{ maHS: 'HS001', trangThai: 'Vắng' }] },
  { ...logs[0], rawDate: '28/05/2026', date: '28/05/2026', attendanceList: [{ maHS: 'HS001', trangThai: 'Vắng' }] },
  { ...logs[0], rawDate: '02/06/2026', date: '02/06/2026', attendanceList: [{ maHS: 'HS001', trangThai: 'Có mặt' }] },
];
assert.equal(
  calcStudentAbsenceStreak(previousMonthAbsenceLogs, 'HS001', '10A', { m: 6, y: 2026 }),
  0,
  'absence streak is scoped to the selected month',
);

const twoSlotClass = { MaLop: '10A', 'Mã Lớp': '10A', 'Buổi 1': 'T2 15h30', 'Buổi 2': 'T5 15h30' };
const threeSlotClass = { MaLop: '10B', 'Mã Lớp': '10B', 'Buổi 1': 'T2 15h30', 'Buổi 2': 'T4 15h30', 'Buổi 3': 'T6 15h30' };
assert.equal(getClassSessionTarget(twoSlotClass), 8, '2 sessions/week target is 8');
assert.equal(getClassSessionTarget(threeSlotClass), 12, '3 sessions/week target is 12');

const lessonCounts = lessonCountByClassPeriod(logs, { m: 6, y: 2026 });
assert.deepEqual(
  getTuitionSessionProgress(baseStudent, [twoSlotClass], lessonCounts),
  { done: 2, target: 8, due: false, overdue: false },
  'class lesson progress still counts unique class lessons for class-level stats',
);
const makeupAttendanceLogs: TeachingLog[] = [
  {
    ...logs[0],
    maBuoi: 'B1',
    rawDate: '16/06/2026',
    date: '16/06/2026',
    classId: '10A',
    originalClassId: '10A',
    attendanceList: [{ maHS: 'HS001', trangThai: 'Váº¯ng' }],
  },
  {
    ...logs[0],
    maBuoi: 'B2',
    rawDate: '17/06/2026',
    date: '17/06/2026',
    classId: '10B',
    originalClassId: '10B',
    attendanceList: [{ maHS: 'HS001', trangThai: 'CÃ³ máº·t', LoaiDiemDanh: 'extra' }],
  },
  {
    ...logs[0],
    maBuoi: 'B2',
    rawDate: '17/06/2026',
    date: '17/06/2026',
    classId: '10B',
    originalClassId: '10B',
    attendanceList: [{ maHS: 'HS001', trangThai: 'CÃ³ máº·t', LoaiDiemDanh: 'extra' }],
  },
];
assert.equal(
  countUniqueStudentAttendances(makeupAttendanceLogs, 'HS001'),
  1,
  'tuition attendance counts present makeup in another class once and ignores absence',
);
assert.deepEqual(
  getTuitionCycleState({ student: baseStudent, classes: [twoSlotClass, threeSlotClass], payments: [], tlogs: makeupAttendanceLogs, baseTuition: 600000 }).sessionProgress,
  { done: 1, target: 8, due: false, overdue: false },
  'tuition cycle counts student attendance rows, not host class lessons',
);

const fullTwoSlotProgress = getTuitionSessionProgress(baseStudent, [twoSlotClass], new Map([['10A', 8]]));
assert.deepEqual(fullTwoSlotProgress, { done: 8, target: 8, due: true, overdue: false }, '2 sessions/week reaches tuition due at 8 lessons');
const overdueTwoSlotProgress = getTuitionSessionProgress(baseStudent, [twoSlotClass], new Map([['10A', 9]]));
assert.deepEqual(overdueTwoSlotProgress, { done: 9, target: 8, due: false, overdue: true }, '2 sessions/week is overdue after passing 8 lessons');

const enrollmentPayment: Payment = { ...payments[0], date: '20/06/2026', thangHP: 6, namHP: 2026, amount: 300000 };
const enrollmentState = getMonthlyTuitionState({
  student: baseStudent,
  period: { m: 6, y: 2026 },
  payments: [enrollmentPayment],
  baseTuition: 600000,
  pastDue: true,
});
assert.equal(
  enrollmentState.status,
  'paid',
  'enrollment month is closed when it has a tuition-period payment even if amount is below base tuition',
);
assert.equal(enrollmentState.outstandingAmount, 0, 'partial enrollment payment does not create automatic carry-over debt');
assert.equal(enrollmentState.amount, 300000, 'paid enrollment month shows the actual paid amount');

const legacyCycleEnrollmentState = getTuitionAccountState({
  student: baseStudent,
  classes: [twoSlotClass],
  payments: [{ ...enrollmentPayment, tuitionCycleId: 'cycle-001' }],
  tlogs: [],
  baseTuition: 600000,
});
assert.equal(legacyCycleEnrollmentState.cycles[0]?.status, 'paid', 'legacy enrollment cycle accepts a lower confirmed tuition amount');
assert.equal(legacyCycleEnrollmentState.totalOutstandingAmount, 0, 'legacy enrollment cycle does not create a false shortfall');

const nextMonthState = getMonthlyTuitionState({
  student: baseStudent,
  period: { m: 7, y: 2026 },
  payments: [enrollmentPayment],
  baseTuition: 600000,
  pastDue: false,
});
assert.equal(nextMonthState.status, 'unpaid', 'next month is independent from the paid enrollment month');
assert.equal(nextMonthState.outstandingAmount, 600000, 'next month uses base tuition when unpaid');

const prepaidJuly: Payment = { ...payments[0], date: '28/06/2026', thangHP: 7, namHP: 2026, amount: 600000 };
assert.equal(calcMonthlyRevenue([prepaidJuly], 6, 2026), 600000, 'cash revenue follows receipt date for prepaid tuition');
assert.equal(
  getMonthlyTuitionState({
    student: baseStudent,
    period: { m: 7, y: 2026 },
    payments: [prepaidJuly],
    baseTuition: 600000,
    pastDue: false,
  }).status,
  'paid',
  'debt status follows tuition period for prepaid tuition',
);
assert.equal(
  getMonthlyTuitionState({
    student: baseStudent,
    period: { m: 6, y: 2026 },
    payments: [prepaidJuly],
    baseTuition: 600000,
    pastDue: false,
  }).status,
  'unpaid',
  'prepaid next-month tuition does not mark the receipt month as paid',
);

const cycleLogs: TeachingLog[] = Array.from({ length: 9 }, (_, i) => ({
  rawDate: `${String(i + 1).padStart(2, '0')}/06/2026`,
  date: `${String(i + 1).padStart(2, '0')}/06/2026`,
  originalDate: `${String(i + 1).padStart(2, '0')}/06/2026`,
  originalClassId: '10A',
  originalCaDay: i % 2 === 0 ? '15h30' : '17h30',
  classId: '10A',
  caDay: i % 2 === 0 ? '15h30' : '17h30',
  content: '',
  homework: '',
  teacherNote: '',
  teacherName: '',
  maGV: '',
  present: 0,
  absent: 0,
  late: 0,
  excused: 0,
  attendanceList: [],
}));
cycleLogs.forEach((log, index) => {
  log.maBuoi = `CYCLE-${index + 1}`;
  log.attendanceList = [{ maHS: 'HS001', trangThai: 'CÃ³ máº·t' }];
});
const cycleStudent: Student = { ...baseStudent, startDate: '01/06/2026' };
assert.deepEqual(
  getTuitionCycleState({ student: cycleStudent, classes: [twoSlotClass], payments: [], tlogs: cycleLogs, baseTuition: 600000 }).sessionProgress,
  { done: 1, target: 8, due: false, overdue: false },
  'fixed-cycle adapter exposes progress within the current attendance cycle',
);
const cyclePaid = getTuitionCycleState({
  student: cycleStudent,
  classes: [twoSlotClass],
  payments: [{ ...payments[0], date: '09/06/2026', thangHP: 6, namHP: 2026 }],
  tlogs: cycleLogs,
  baseTuition: 600000,
});
assert.equal(cyclePaid.status, 'due', 'an early payment closes cycle one while the current cycle is immediately collectible');
assert.deepEqual(cyclePaid.sessionProgress, { done: 1, target: 8, due: false, overdue: false }, 'payment date does not reset fixed attendance progress');
const cycleAfterNextLesson = getTuitionCycleState({
  student: cycleStudent,
  classes: [twoSlotClass],
  payments: [{ ...payments[0], date: '09/06/2026', thangHP: 6, namHP: 2026 }],
  tlogs: [...cycleLogs, { ...cycleLogs[0], maBuoi: 'CYCLE-10', rawDate: '10/06/2026', date: '10/06/2026', originalDate: '10/06/2026', caDay: '15h30', originalCaDay: '15h30' }],
  baseTuition: 600000,
});
assert.equal(cycleAfterNextLesson.status, 'due', 'the paid cycle remains closed while the next cycle is immediately collectible');
assert.deepEqual(cycleAfterNextLesson.sessionProgress, { done: 2, target: 8, due: false, overdue: false }, 'tenth attendance advances fixed cycle two to 2/8');

const makeCycleLog = (date: string, id: string, options: {
  classId?: string;
  status?: string;
  lessonType?: string;
  attendanceType?: string;
} = {}): TeachingLog => ({
  rawDate: date,
  date,
  originalDate: date,
  originalClassId: options.classId || '10A',
  originalCaDay: '15h30',
  classId: options.classId || '10A',
  caDay: '15h30',
  content: 'Bài học',
  homework: '',
  teacherNote: '',
  teacherName: '',
  maBuoi: id,
  lessonType: options.lessonType || 'regular',
  present: 1,
  absent: 0,
  late: 0,
  excused: 0,
  attendanceList: [{
    maHS: 'HS001',
    trangThai: options.status || 'Có mặt',
    LoaiDiemDanh: options.attendanceType || 'regular',
  }],
});

const julyCycleLogs = Array.from({ length: 9 }, (_, index) =>
  makeCycleLog(`${String(index + 1).padStart(2, '0')}/07/2026`, `JULY-${index + 1}`),
);

const classSpecificTuitionAccount = getTuitionAccountState({
  student: baseStudent,
  classes: [{ ...twoSlotClass, defaultTuition: 500000 }],
  payments: [],
  tlogs: julyCycleLogs,
  baseTuition: 600000,
});
assert.equal(classSpecificTuitionAccount.oldestUnpaidCollectibleCycle?.outstandingAmount, 500000, 'class tuition overrides the global default for debt calculation');

const twentyAttendances = Array.from({ length: 20 }, (_, index) => {
  const day = index + 1;
  const date = day <= 30
    ? `${String(day).padStart(2, '0')}/06/2026`
    : `${String(day - 30).padStart(2, '0')}/07/2026`;
  return makeCycleLog(date, `FIXED-${index + 1}`);
});
const oneReceiptTwentyAttendanceAccount = getTuitionAccountState({
  student: cycleStudent,
  classes: [twoSlotClass],
  payments: [{ ...payments[0], date: '09/06/2026' }],
  tlogs: twentyAttendances,
  baseTuition: 600000,
});
assert.equal(oneReceiptTwentyAttendanceAccount.attendanceCount, 20, 'fixed account counts all valid attendances from startDate');
assert.deepEqual(
  oneReceiptTwentyAttendanceAccount.cycles.map(cycle => ({ index: cycle.cycleIndex, done: cycle.done, status: cycle.status })),
  [
    { index: 1, done: 8, status: 'paid' },
    { index: 2, done: 8, status: 'overdue' },
    { index: 3, done: 4, status: 'due' },
  ],
  'fixed account splits attendance into stable 1-8, 9-16, and 17-24 cycles',
);
assert.equal(oneReceiptTwentyAttendanceAccount.currentCycle.cycleIndex, 3, 'attendance position selects the current cycle');
assert.equal(oneReceiptTwentyAttendanceAccount.oldestUnpaidCollectibleCycle?.cycleIndex, 2, 'oldest unpaid completed cycle is collected first');
assert.equal(oneReceiptTwentyAttendanceAccount.totalOutstandingAmount, 1200000, 'multiple unpaid cycles contribute to total debt');
assert.deepEqual(
  summarizeTuitionAccounts([oneReceiptTwentyAttendanceAccount]),
  {
    dueAmount: 600000,
    overdueAmount: 600000,
    totalOutstandingAmount: 1200000,
    dueCycleCount: 1,
    overdueCycleCount: 1,
    collectibleCycleCount: 2,
    dueStudentCount: 1,
    overdueStudentCount: 1,
    collectibleStudentCount: 1,
    reviewStudentCount: 0,
  },
  'cycle summary separates due and overdue amounts while counting one student once',
);

const lateReceiptAccount = getTuitionAccountState({
  student: cycleStudent,
  classes: [twoSlotClass],
  payments: [{ ...payments[0], date: '12/06/2026' }],
  tlogs: twentyAttendances.slice(0, 12),
  baseTuition: 600000,
});
assert.equal(lateReceiptAccount.cycles[0].status, 'paid', 'late first receipt pays cycle one');
assert.deepEqual(
  { index: lateReceiptAccount.currentCycle.cycleIndex, done: lateReceiptAccount.currentCycle.done, status: lateReceiptAccount.currentCycle.status },
  { index: 2, done: 4, status: 'due' },
  'late receipt does not reset cycle two progress',
);

const sameMonthTwoReceiptAccount = getTuitionAccountState({
  student: cycleStudent,
  classes: [twoSlotClass],
  payments: [
    { ...payments[0], id: 'PT-C1', date: '02/07/2026', thangHP: 7, namHP: 2026, createdAt: '08:00:00 - 02/07/2026' },
    { ...payments[0], id: 'PT-C2', date: '20/07/2026', thangHP: 7, namHP: 2026, createdAt: '08:00:00 - 20/07/2026' },
  ],
  tlogs: twentyAttendances,
  baseTuition: 600000,
});
assert.deepEqual(
  sameMonthTwoReceiptAccount.cycles.slice(0, 2).map(cycle => cycle.payment?.id),
  ['PT-C1', 'PT-C2'],
  'two receipts in the same tuition month pay consecutive cycles',
);
assert.equal(sameMonthTwoReceiptAccount.totalOutstandingAmount, 600000, 'only cycle three remains due after two receipts');

const lateJuneJulyReceipts = getTuitionAccountState({
  student: cycleStudent,
  classes: [twoSlotClass],
  payments: [
    { ...payments[0], id: 'PT-LATE-JUNE', date: '05/08/2026', thangHP: 6, namHP: 2026, tuitionCycleId: 'cycle-001', tuitionCycleOrdinal: 1 },
    { ...payments[0], id: 'PT-LATE-JULY', date: '05/08/2026', thangHP: 7, namHP: 2026, tuitionCycleId: 'cycle-002', tuitionCycleOrdinal: 2 },
  ],
  tlogs: twentyAttendances.slice(0, 16),
  baseTuition: 600000,
});
assert.deepEqual(
  lateJuneJulyReceipts.cycles.slice(0, 2).map(cycle => cycle.status),
  ['paid', 'paid'],
  'confirmed receipts collected in August still close the June and July tuition cycles',
);
assert.equal(lateJuneJulyReceipts.totalOutstandingAmount, 0, 'late receipts do not remain in current tuition debt');

const explicitCycleAccount = getTuitionAccountState({
  student: cycleStudent,
  classes: [twoSlotClass],
  payments: [
    { ...payments[0], id: 'PT-EXPLICIT-2', date: '02/07/2026', tuitionCycleId: 'cycle-002', tuitionCycleOrdinal: 2 },
    { ...payments[0], id: 'PT-EXPLICIT-1', date: '20/07/2026', tuitionCycleId: 'cycle-001', tuitionCycleOrdinal: 1 },
    { ...payments[0], id: 'PT-DRAFT-3', date: '21/07/2026', tuitionCycleId: 'cycle-003', tuitionCycleOrdinal: 3, status: 'draft' },
  ],
  tlogs: twentyAttendances,
  baseTuition: 600000,
});
assert.deepEqual(
  explicitCycleAccount.cycles.slice(0, 3).map(cycle => cycle.payment?.id || null),
  ['PT-EXPLICIT-1', 'PT-EXPLICIT-2', null],
  'explicit tuitionCycleId is authoritative and draft receipts do not close a cycle',
);
assert.equal(explicitCycleAccount.totalOutstandingAmount, 600000, 'draft receipts do not reduce tuition debt');

const adjustedAllocationAccount = getTuitionAccountState({
  student: cycleStudent,
  classes: [twoSlotClass],
  payments: [
    { ...payments[0], id: 'PT-ADJ-1', tuitionCycleId: 'cycle-001', tuitionCycleOrdinal: 1 },
    { ...payments[0], id: 'PT-ADJ-2', tuitionCycleId: 'cycle-002', effectiveTuitionCycleId: 'cycle-002-r001', adjustmentCount: 3, feeAdjustmentAmount: 100000, refundedAmount: 100000 },
  ],
  tlogs: twentyAttendances,
  baseTuition: 600000,
});
assert.equal(adjustedAllocationAccount.cycles[1].cycleId, 'cycle-002-r001', 'cycle transfer keeps the receipt immutable but changes its effective allocation');
assert.equal(adjustedAllocationAccount.cycles[1].status, 'overdue', 'fee increase and refund reopen an underpaid historical cycle');
assert.equal(adjustedAllocationAccount.cycles[1].outstandingAmount, 200000, 'adjusted debt uses effective fee minus net amount after refunds');
assert.equal(adjustedAllocationAccount.totalOutstandingAmount, 800000, 'adjusted debt is combined with the current unpaid cycle');

const earlyReceiptAccount = getTuitionAccountState({
  student: cycleStudent,
  classes: [twoSlotClass],
  payments: [{ ...payments[0], date: '03/06/2026' }],
  tlogs: twentyAttendances.slice(0, 3),
  baseTuition: 600000,
});
assert.deepEqual(
  { index: earlyReceiptAccount.currentCycle.cycleIndex, done: earlyReceiptAccount.currentCycle.done, status: earlyReceiptAccount.currentCycle.status },
  { index: 1, done: 3, status: 'paid' },
  'early receipt pays cycle one while attendance remains at 3/8',
);

const sameDayReceiptAccount = getTuitionAccountState({
  student: cycleStudent,
  classes: [twoSlotClass],
  payments: [
    { ...payments[0], id: 'SAME-1', date: '09/06/2026', createdAt: '' },
    { ...payments[0], id: 'SAME-2', date: '09/06/2026', createdAt: '' },
  ],
  tlogs: twentyAttendances,
  baseTuition: 600000,
});
assert.deepEqual(sameDayReceiptAccount.cycles.slice(0, 2).map(cycle => cycle.payment?.id), ['SAME-1', 'SAME-2'], 'same-day receipts keep stable source order');
assert.deepEqual(sameDayReceiptAccount.reviewReasons, ['same_day_receipt_order'], 'ambiguous same-day receipt order is flagged for review');

const midMonthPaidState = getTuitionCycleState({
  student: baseStudent,
  classes: [twoSlotClass],
  payments: [{ ...payments[0], date: '28/06/2026', thangHP: 6, namHP: 2026 }],
  tlogs: julyCycleLogs.slice(0, 7),
  baseTuition: 600000,
});
assert.equal(midMonthPaidState.status, 'paid', 'A: an early receipt pays cycle one without moving its boundary');
assert.deepEqual(midMonthPaidState.sessionProgress, { done: 7, target: 8, due: false, overdue: false }, 'A: fixed progress includes attendance before and after the receipt');

const firstCycleSeven = getTuitionCycleState({
  student: baseStudent,
  classes: [twoSlotClass],
  payments: [],
  tlogs: [
    ...Array.from({ length: 7 }, (_, index) => makeCycleLog(`${String(index + 15).padStart(2, '0')}/06/2026`, `FIRST-${index + 1}`)),
    makeCycleLog('14/06/2026', 'BEFORE-START'),
  ],
  baseTuition: 600000,
});
assert.equal(firstCycleSeven.status, 'due', 'B: seven attendances since start date are in the collection window');
assert.equal(firstCycleSeven.done, 7, 'B: attendance before startDate is ignored');
assert.equal(getTuitionCycleState({
  student: baseStudent,
  classes: [twoSlotClass],
  payments: [],
  tlogs: Array.from({ length: 3 }, (_, index) => makeCycleLog(`${String(index + 15).padStart(2, '0')}/06/2026`, `BEFORE-COLLECTION-${index + 1}`)),
  baseTuition: 600000,
}).status, 'due', 'B: collection is available before the reference session count');
const halfCycleCollectionState = getTuitionCycleState({
  student: baseStudent,
  classes: [twoSlotClass],
  payments: [],
  tlogs: Array.from({ length: 4 }, (_, index) => makeCycleLog(`${String(index + 15).padStart(2, '0')}/06/2026`, `COLLECTION-${index + 1}`)),
  baseTuition: 600000,
});
assert.equal(halfCycleCollectionState.collectionThreshold, 4, 'B: the half-cycle count remains a reference value');
assert.equal(halfCycleCollectionState.status, 'due', 'B: collection is available throughout the current cycle');
assert.equal(getTuitionCycleState({
  student: baseStudent,
  classes: [twoSlotClass],
  payments: [],
  tlogs: [...Array.from({ length: 8 }, (_, index) => makeCycleLog(`${String(index + 15).padStart(2, '0')}/06/2026`, `DUE-${index + 1}`))],
  baseTuition: 600000,
}).status, 'due', 'B: eighth attendance is due');
assert.equal(getTuitionCycleState({
  student: baseStudent,
  classes: [twoSlotClass],
  payments: [],
  tlogs: [...Array.from({ length: 9 }, (_, index) => makeCycleLog(`${String(index + 15).padStart(2, '0')}/06/2026`, `OVERDUE-${index + 1}`))],
  baseTuition: 600000,
}).status, 'overdue', 'B: ninth attendance is overdue');

const prepaidCycleState = getTuitionCycleState({
  student: baseStudent,
  classes: [twoSlotClass],
  payments: [{ ...payments[0], date: '28/06/2026', thangHP: 7, namHP: 2026 }],
  tlogs: [makeCycleLog('28/06/2026', 'PAYMENT-DAY'), makeCycleLog('01/07/2026', 'AFTER-PAYMENT')],
  baseTuition: 600000,
});
assert.equal(prepaidCycleState.done, 2, 'C: payment-day attendance remains in its fixed cycle');
assert.equal(prepaidCycleState.status, 'paid', 'C: prepaid tuition pays cycle one without starting a new boundary');

const adjustedPaymentState = getTuitionCycleState({
  student: baseStudent,
  classes: [twoSlotClass],
  payments: [{ ...payments[0], date: '28/06/2026', amount: 300000 }],
  tlogs: [],
  baseTuition: 600000,
});
assert.equal(adjustedPaymentState.status, 'due', 'D: a partial receipt leaves the cycle collectible');
assert.equal(adjustedPaymentState.amount, 300000, 'D: remaining debt is reduced by the receipt amount');
assert.equal(adjustedPaymentState.paidAmount, 300000, 'D: actual paid amount is available to admin and portal');
assert.equal(adjustedPaymentState.adjustedPayment, true, 'D: non-standard amount is marked for UI review');
assert.equal(adjustedPaymentState.outstandingAmount, 300000, 'D: partial payment exposes the remaining debt');
const splitCycleState = getTuitionAccountState({
  student: baseStudent,
  classes: [twoSlotClass],
  payments: [
    { ...payments[0], id: 'SPLIT-1', tuitionCycleId: 'cycle-001', amount: 200000 },
    { ...payments[0], id: 'SPLIT-2', tuitionCycleId: 'cycle-001', amount: 400000 },
  ],
  tlogs: [],
  baseTuition: 600000,
});
assert.equal(splitCycleState.cycles[0].paidAmount, 600000, 'D: receipts for one cycle are aggregated');
assert.equal(splitCycleState.cycles[0].status, 'paid', 'D: split receipts close the cycle at the due amount');
assert.equal(splitCycleState.reviewReasons.includes('duplicate_cycle_allocation'), false, 'D: multiple receipts are no longer treated as duplicate data');

const crossClassExtra = makeCycleLog('01/07/2026', 'EXTRA-1', { classId: '10B', lessonType: 'extra', attendanceType: 'extra' });
const crossClassState = getTuitionCycleState({
  student: baseStudent,
  classes: [twoSlotClass, threeSlotClass],
  payments: [],
  tlogs: [crossClassExtra, { ...crossClassExtra }],
  baseTuition: 600000,
});
assert.equal(crossClassState.done, 1, 'E: present extra attendance in another class counts once by MaBuoi + MaHS');

const leavingStudent = { ...baseStudent, status: 'inactive', endDate: '20/06/2026' };
const leavingState = getTuitionCycleState({
  student: leavingStudent,
  classes: [twoSlotClass],
  payments: [],
  tlogs: [
    ...Array.from({ length: 4 }, (_, index) => makeCycleLog(`${String(index + 15).padStart(2, '0')}/06/2026`, `LEAVE-${index + 1}`)),
    makeCycleLog('21/06/2026', 'AFTER-END'),
  ],
  baseTuition: 600000,
});
assert.equal(leavingState.done, 4, 'F: attendance after endDate is ignored');
assert.equal(leavingState.status, 'needs_review', 'F: leaving mid-cycle requires manual review instead of automatic debt');
assert.equal(leavingState.outstandingAmount, 0, 'F: manual-review state does not create automatic debt');

const phaseTwoSnapshot = [
  leavingState,
  getTuitionCycleState({
    student: baseStudent,
    classes: [twoSlotClass],
    payments: [],
    tlogs: Array.from({ length: 8 }, (_, index) => makeCycleLog(`${String(index + 15).padStart(2, '0')}/06/2026`, `PHASE2-DUE-${index + 1}`)),
    baseTuition: 600000,
  }),
];
const phaseTwoCollectible = phaseTwoSnapshot.filter(state => state.status === 'due' || state.status === 'overdue');
assert.equal(phaseTwoCollectible.length, 1, 'phase 2: manual-review records are excluded from the collectible list');
assert.equal(phaseTwoCollectible.reduce((sum, state) => sum + state.outstandingAmount, 0), 600000, 'phase 2: only due/overdue states contribute to current debt');
assert.equal(phaseTwoSnapshot.filter(state => state.status === 'needs_review').length, 1, 'phase 2: manual-review records remain separately auditable');

const juneEndTs = new Date(2026, 5, 30, 23, 59, 59, 999).getTime();
const historicalLogs = [
  ...Array.from({ length: 8 }, (_, index) => makeCycleLog(`${String(index + 15).padStart(2, '0')}/06/2026`, `HISTORY-JUNE-${index + 1}`)),
  makeCycleLog('01/07/2026', 'HISTORY-JULY-1'),
];
const historicalPayments = [{ ...payments[0], date: '02/07/2026', thangHP: 7, namHP: 2026 }];
const juneSnapshot = getTuitionCycleState({
  student: baseStudent,
  classes: [twoSlotClass],
  payments: historicalPayments,
  tlogs: historicalLogs,
  baseTuition: 600000,
  asOfTs: juneEndTs,
});
assert.equal(juneSnapshot.status, 'due', 'phase 3: a later receipt does not close an earlier month-end snapshot');
assert.equal(juneSnapshot.done, 8, 'phase 3: attendance after the snapshot is excluded');
assert.equal(juneSnapshot.outstandingAmount, 600000, 'phase 3: historical due amount is reconstructed at the cutoff');
assert.equal(getTuitionCycleState({
  student: baseStudent,
  classes: [twoSlotClass],
  payments: historicalPayments,
  tlogs: historicalLogs,
  baseTuition: 600000,
}).status, 'due', 'phase 3: the later receipt pays cycle one while the current cycle remains collectible');
assert.equal(getTuitionCycleState({
  student: { ...baseStudent, status: 'inactive', endDate: '20/07/2026' },
  classes: [twoSlotClass],
  payments: [],
  tlogs: historicalLogs,
  baseTuition: 600000,
  asOfTs: juneEndTs,
}).status, 'due', 'phase 3: a student who leaves after the cutoff is active at the cutoff');
const notStartedHistoricalState = getTuitionCycleState({
  student: { ...baseStudent, startDate: '01/07/2026' },
  classes: [twoSlotClass],
  payments: [],
  tlogs: historicalLogs,
  baseTuition: 600000,
  asOfTs: juneEndTs,
});
assert.equal(notStartedHistoricalState.status, 'not_started', 'phase 3: a future enrollment has a distinct historical status');
assert.equal(notStartedHistoricalState.outstandingAmount, 0, 'phase 3: a student who has not started by the cutoff has no debt');

assert.equal(getTuitionCycleState({
  student: baseStudent,
  classes: [],
  payments: [],
  tlogs: [],
  baseTuition: 600000,
}).status, 'no_schedule', 'student without a valid class schedule cannot create automatic debt');
assert.equal(getTuitionCycleState({
  student: { ...baseStudent, status: 'inactive', endDate: '' },
  classes: [],
  payments: [],
  tlogs: [],
  baseTuition: 600000,
}).status, 'inactive', 'inactive student without a reliable endDate never creates automatic cycle debt');

const receiptPaidIds = getUniquePaidStudentIdsByReceiptPeriod([
  { ...payments[0], studentId: 'HS001', date: '02/07/2026', amount: 600000 },
  { ...payments[0], studentId: 'HS001', date: '10/07/2026', amount: 100000 },
  { ...payments[0], studentId: 'HS002', date: '10/07/2026', amount: 500000 },
  { ...payments[0], studentId: '', date: '10/07/2026', amount: 600000 },
  { ...payments[0], studentId: 'HS003', date: '30/06/2026', amount: 600000 },
], { m: 7, y: 2026 });
assert.deepEqual([...receiptPaidIds].sort(), ['HS001', 'HS002'], 'release: receipt-month paid counts are unique by studentId');

const health = buildDataHealthReport({
  students: [{ ...baseStudent, classId: 'MISSING' }],
  classes: [twoSlotClass],
  payments: [{ ...payments[0], studentId: 'HS999' }],
  tlogs: [{ ...logs[0], attendanceList: [] }],
});
assert.equal(health.totalIssues, 3, 'data health counts unknown class, unknown payment student, and missing attendance');
assert.equal(health.tone, 'danger', 'data health is danger when payment/student or class relation is broken');

const integrityHealth = buildDataHealthReport({
  students: [baseStudent],
  classes: [twoSlotClass],
  payments: [],
  tlogs: [{ ...logs[0], attendanceList: [{ maHS: 'HS999', trangThai: 'Có mặt' }] }],
  integrity: {
    counts: {
      duplicateLessonGroups: 1,
      overlappingEnrollments: 2,
      inactiveOpenEnrollments: 4,
    },
  },
});
assert.equal(integrityHealth.totalIssues, 8, 'data health includes orphan attendance and backend integrity counts');
assert.equal(integrityHealth.issues.find(issue => issue.key === 'duplicate-lessons')?.count, 1, 'duplicate lessons are visible');
assert.equal(integrityHealth.issues.find(issue => issue.key === 'overlap-enrollment')?.count, 2, 'overlapping enrollments are visible');
assert.equal(integrityHealth.issues.find(issue => issue.key === 'inactive-open-enrollment')?.count, 4, 'inactive open enrollments are visible');

console.log('domain rules ok');
