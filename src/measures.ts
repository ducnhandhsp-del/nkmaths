/**
 * measures.ts — Semantic Layer
 * Lớp Toán NK · v28.0
 *
 * Nơi duy nhất định nghĩa mọi "measure" / KPI / derived field.
 * Pure functions, không phụ thuộc React — testable độc lập.
 *
 * Quy ước:
 *   - helper hiển thị/chung như fmtVND và isStudentActive nằm trong helpers.ts
 *   - KPI, aggregation và derived state nghiệp vụ nằm trong file này
 */

import type { Student, Payment, Expense, TeachingLog, ClassRecord, CoreIntegritySummary, TechnicalIssueTarget } from './types';
import { uniqueSnapshots } from './student360';
import { RULES } from './rules';
import { isLessonOffLog, isStudentActive, normalizeClassCode, formatDate, parseDMY, localDateStr } from './helpers';

/* ─────────────────────────────────────────────
   FORMATTERS — số tiền rút gọn
───────────────────────────────────────────── */

/**
 * Định dạng tiền rút gọn: 1500000 → "1.5tr", 2000000000 → "2tỷ"
 * Thay thế cả fmtM (AppComponents) lẫn fmtVND tuỳ context.
 */
export const formatMoneyShort = (amount: number): string => {
  if (amount === 0) return '0';
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  const compact = (value: number, unit: string) =>
    `${sign}${Number.isInteger(value) ? value : value.toFixed(1).replace('.', ',')}${unit}`;
  if (abs >= 1_000_000_000) return compact(abs / 1_000_000_000, 'B');
  if (abs >= 1_000_000) return compact(abs / 1_000_000, 'M');
  if (abs >= 1_000) return compact(abs / 1_000, 'K');
  return `${amount}đ`;
};

/* ─────────────────────────────────────────────
   HỌC SINH — derived fields
───────────────────────────────────────────── */

/** Danh sách học sinh đang hoạt động */
export const getActiveStudents = (students: Student[]): Student[] =>
  students.filter(isStudentActive);

export const classRoster = (students: Student[], classId: string, period?: Period) =>
  students.filter(s => s.classId === classId && (period ? isStudentActiveInMonth(s, period) : isStudentActive(s)));

/** Historical activity must use the lesson date, not today's inactive status. */
export const isStudentActiveOnDate = (
  student: Pick<Student, 'status' | 'startDate' | 'endDate'>,
  rawDate: string,
): boolean => {
  const dateTs = parseDMY(rawDate || '');
  if (!dateTs) return isStudentActive(student as Pick<Student, 'status' | 'endDate'>);

  const startTs = parseDMY(student.startDate || '');
  const endTs = parseDMY(student.endDate || '');
  const endRaw = String(student.endDate || '').trim();

  if (startTs && dateTs < startTs) return false;
  if (endTs && endRaw && endRaw !== '---') return dateTs <= endTs;
  return student.status !== 'inactive';
};

export interface Period {
  m: number;
  y: number;
}

export const periodKey = (period: Period): string => `${period.m}/${period.y}`;

export const parsePeriod = (raw: string): Period | null => {
  const s = String(raw || '').includes(' - ') ? String(raw || '').split(' - ')[1] : String(raw || '');
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return { m: parseInt(s.split('/')[1], 10), y: parseInt(s.split('/')[2], 10) };
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return { m: parseInt(s.slice(5, 7), 10), y: parseInt(s.slice(0, 4), 10) };
  const ts = parseDMY(s);
  if (!ts) return null;
  const d = new Date(ts);
  return { m: d.getMonth() + 1, y: d.getFullYear() };
};

export const isSamePeriod = (raw: string, period: Period): boolean => {
  const parsed = parsePeriod(raw);
  return parsed?.m === period.m && parsed?.y === period.y;
};

export const isStudentActiveInMonth = (student: Pick<Student, 'status' | 'startDate' | 'endDate'>, period: Period): boolean => {
  const monthStart = new Date(period.y, period.m - 1, 1).getTime();
  const nextMonthStart = new Date(period.y, period.m, 1).getTime();
  const startTs = parseDMY(student.startDate || '');
  const endTs = parseDMY(student.endDate || '');
  const endRaw = String(student.endDate || '').trim();
  const inactiveStatus = student.status === 'inactive';

  if (startTs && startTs >= nextMonthStart) return false;
  if (inactiveStatus && (!endRaw || endRaw === '---' || !endTs)) return false;
  if (endTs && endRaw && endRaw !== '---' && endTs < monthStart) return false;
  return isStudentActive(student as Pick<Student, 'status' | 'endDate'>) || (!!startTs && (!endTs || endTs >= monthStart));
};

export const isStudentBillableInMonth = (student: Pick<Student, 'startDate' | 'endDate'>, period: Period): boolean => {
  const monthStart = new Date(period.y, period.m - 1, 1).getTime();
  const startTs = parseDMY(student.startDate || '');
  if (startTs) {
    const d = new Date(startTs);
    const startMonth = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    if (monthStart < startMonth) return false;
  }

  const endRaw = String(student.endDate || '').trim();
  const endTs = parseDMY(endRaw);
  if (endTs && endRaw && endRaw !== '---') {
    const d = new Date(endTs);
    const leaveMonth = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    if (monthStart > leaveMonth) return false;
  }

  return true;
};

/** Màu badge học lực */
export const getLevelColor = (level: string) =>
  RULES.academic.levelColor[level] ?? RULES.academic.levelColorDefault;

/* ─────────────────────────────────────────────
   HỌC PHÍ — payment measures
───────────────────────────────────────────── */

/**
 * Xây paidMap: studentId → Set<"mo/yr">
 * Dùng để check isPaid(sid, mo, yr) trong O(1).
 */
export const buildPaidMap = (
  payments: Payment[],
  curYr: number,
): Map<string, Set<string>> => {
  const m = new Map<string, Set<string>>();
  payments.forEach(p => {
    if (!isConfirmedPayment(p) || Number(p.amount) <= 0) return;
    if (!m.has(p.studentId)) m.set(p.studentId, new Set());
    const period = getPaymentTuitionPeriod(p, curYr);
    if (!period) return;
    m.get(p.studentId)!.add(periodKey(period));
  });
  return m;
};

export const isConfirmedPayment = (payment: Payment): boolean => !payment.status || payment.status === 'confirmed';
export const isConfirmedExpense = (expense: Expense): boolean => !expense.status || expense.status === 'confirmed';

/** Legacy fallback only applies when there is evidence of the old model. */
export const hasLegacyTuitionEvidence = (
  studentId: string,
  payments: Payment[] = [],
  tlogs: TeachingLog[] = [],
): boolean => {
  const id = String(studentId || '').trim();
  if (!id) return false;
  // Attendance is reference context only. It must not create a collectible
  // legacy debt account for a student who has no period/agreement or receipt.
  void tlogs;
  if (payments.some(payment => (
    payment.studentId === id
    && !payment.tuitionPeriodId
    && isConfirmedPayment(payment)
    && Number(payment.amount) > 0
  ))) return true;
  return false;
};

export const tuitionCycleIdFromOrdinal = (ordinal: number): string =>
  Number.isSafeInteger(ordinal) && ordinal >= 1 && ordinal <= 999
    ? `cycle-${String(ordinal).padStart(3, '0')}`
    : '';

export const tuitionCycleOrdinal = (cycleId: unknown): number | null => {
  const match = /^cycle-(\d{3})(?:-r\d{3})?$/i.exec(String(cycleId || '').trim());
  const ordinal = match ? Number(match[1]) : 0;
  return Number.isSafeInteger(ordinal) && ordinal >= 1 ? ordinal : null;
};

export const getPaymentTuitionPeriod = (payment: Payment, fallbackYear?: number): Period | null => {
  const m = Number((payment as any).thangHP);
  const y = Number((payment as any).namHP);
  if (m >= 1 && m <= 12 && y >= 2000) return { m, y };
  const period = parsePeriod(payment.date || '');
  if (period) return period;
  return m >= 1 && m <= 12 && fallbackYear ? { m, y: fallbackYear } : null;
};

export const hasExplicitPaymentTuitionPeriod = (payment: Payment): boolean => {
  const m = Number((payment as any).thangHP);
  const y = Number((payment as any).namHP);
  return m >= 1 && m <= 12 && y >= 2000;
};

// Explicit empty canonical values must not resurrect an older snapshot collector.
export const getPaymentCollectorName = (payment: Partial<Payment>): string => {
  const raw = payment as Record<string, any>;
  return String(raw.collector ?? raw.nguoiThu ?? raw.NguoiThu ?? raw.collectorName ?? raw['Người thu'] ?? raw.documentSnapshot?.collectorName ?? '').trim();
};

export const getPaymentReceiptPeriod = (payment: Payment): Period | null => parsePeriod((payment as Payment & { paidDate?: string }).paidDate || payment.date || '');

export const isCashReceipt = (payment: Payment) => isConfirmedPayment(payment) && Number(payment.amount) > 0;
export const isCashExpense = (expense: Expense) => isConfirmedExpense(expense)
  && (Number(expense.amount) > 0 || expense.sourceType === 'tuition_refund_reversal');

export function paymentClassId(payment: Payment, students: Student[]) {
  const raw = payment as Payment & { MaLop?: string; 'Mã Lớp'?: string; classId?: string };
  return String(raw.maLop || raw.MaLop || raw['Mã Lớp'] || raw.classId
    || students.find(s => s.id === payment.studentId)?.classId || '').trim();
}

export function receiptsInMonth(payments: Payment[], period: Period) {
  return payments.filter(p => {
    const receipt = getPaymentReceiptPeriod(p);
    return isCashReceipt(p) && receipt?.m === period.m && receipt?.y === period.y;
  });
}

export const getUniquePaidStudentIdsByReceiptPeriod = (payments: Payment[], period: Period): Set<string> => {
  const ids = new Set<string>();
  receiptsInMonth(payments, period).forEach(payment => {
    const studentId = String(payment.studentId || '').trim();
    if (studentId) ids.add(studentId);
  });
  return ids;
};

/** Kiểm tra học sinh đã đóng học phí tháng/năm chưa */
export const isPaidFn = (
  paidMap: Map<string, Set<string>>,
) => (sid: string, mo: number, yr: number): boolean =>
  paidMap.get(sid)?.has(`${mo}/${yr}`) ?? false;

/** Số học sinh đã đóng học phí tháng hiện tại */
export const countPaidStudents = (
  activeStudents: Student[],
  isPaid: (sid: string, mo: number, yr: number) => boolean,
  mo: number,
  yr: number,
): number => activeStudents.filter(s => isPaid(s.id, mo, yr)).length;

/** Tỷ lệ đóng học phí (%) */
export const calcPaidPct = (paidCount: number, totalActive: number): number =>
  totalActive > 0 ? Math.round((paidCount / totalActive) * 100) : 0;

/** Tổng thu trong tháng/năm */
export const calcMonthlyRevenue = (payments: Payment[], mo: number, yr: number): number =>
  receiptsInMonth(payments, { m: mo, y: yr }).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

/** Tổng chi trong tháng/năm */
export const calcMonthlyExpense = (expenses: Expense[], mo: number, yr: number): number =>
  expenses.filter(e => {
    if (!isCashExpense(e)) return false;
    const period = parsePeriod(e.date || '');
    return period?.m === mo && period?.y === yr;
  }).reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

/* ─────────────────────────────────────────────
   CHUYÊN CẦN — attendance measures
───────────────────────────────────────────── */

export interface AttendanceSummary {
  present: number;
  absent:  number;
  late:    number;
  excused: number;
  total:   number;
  pct:     number | null;
}

export type AttendanceStatus = 'present' | 'absent' | 'excused';

export const attendanceStudentId = (entry: any): string =>
  String(entry?.studentId || entry?.maHS || entry?.['Mã HS'] || entry?.['MÃ£ HS'] || entry?.MaHS || '').trim();

export const normalizeAttendanceStatus = (raw: unknown): AttendanceStatus => {
  const s = String(raw || '').trim();
  if (s === 'Vắng' || s === 'Váº¯ng') return 'absent';
  if (s === 'Có phép' || s === 'CÃ³ phÃ©p' || s === 'Nghỉ có phép' || s === 'Nghá»‰ cÃ³ phÃ©p') return 'excused';
  const n = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (n === 'vang' || n === 'absent') return 'absent';
  if (n === 'co phep' || n === 'nghi co phep' || n === 'excused') return 'excused';
  return 'present';
};

type AttendanceLog = TeachingLog & {
  status?: string; profileLessonStatus?: string; profileAttendanceState?: string;
  deferredAttendance?: boolean; attendanceDeferred?: boolean; summaryVerified?: boolean;
};

export function taughtLesson(log: AttendanceLog) {
  const status = log.profileLessonStatus || log.status;
  return !isLessonOffLog(log) && (!status || status === 'recorded' || status === 'completed');
}

export function attendanceSummary(present = 0, absent = 0, excused = 0): AttendanceSummary {
  const total = present + absent + excused;
  return { present, absent, excused, late: 0, total, pct: total ? Math.round(100 * present / total) : null };
}

export function checkedAttendanceStatus(raw: unknown): AttendanceStatus | null {
  const status = normalizeAttendanceStatus(raw);
  if (status !== 'present') return status;
  const value = String(raw || '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return ['present', 'co mat', 'comat', 'late', 'muon'].includes(value) || raw === 'CÃ³ máº·t' ? 'present' : null;
}

// Whole-class operational totals include extras. Individual regular attendance excludes them.
export function attendanceIndex(logs: AttendanceLog[], period?: Period, includeExtra = false) {
  const eligible = period ? logs.filter(log => isSamePeriod(log.rawDate || log.date, period)) : logs;
  const named = eligible.filter(log => log.id || log.maBuoi);
  const unique = uniqueSnapshots(named, log => log.id || log.maBuoi!, () => {});
  const lessons = [...unique.values(), ...eligible.filter(log => !log.id && !log.maBuoi)].filter(taughtLesson);
  const byStudent = new Map<string, AttendanceSummary>();
  const history = new Map<string, { log: AttendanceLog; status: AttendanceStatus }[]>();
  let present = 0, absent = 0, excused = 0;
  for (const log of lessons) {
    const state = log.profileAttendanceState || log.attendanceState;
    if (state && state !== 'complete') continue;
    if (log.deferredAttendance || log.attendanceDeferred) {
      if (log.summaryVerified) {
        present += Number(log.present || 0); absent += Number(log.absent || 0); excused += Number(log.excused || 0);
      }
      continue;
    }
    const marks = new Map<string, any>();
    for (const entry of log.attendanceList || []) {
      const id = attendanceStudentId(entry);
      if (id) marks.set(id, marks.has(id) ? null : entry);
    }
    for (const [id, entry] of marks) {
      if (!entry) continue;
      const status = checkedAttendanceStatus(entry.profileStatus ?? entry.status ?? entry.trangThai ?? entry['Trạng thái'] ?? entry.TrangThai ?? entry['Tráº¡ng thÃ¡i']);
      const type = entry.profileType || entry.attendanceType || entry.loaiDiemDanh || entry.LoaiDiemDanh || 'regular';
      if (!status || !['regular', 'extra'].includes(type)) continue;
      if (status === 'present') present++;
      else if (status === 'absent') absent++;
      else excused++;
      if (!includeExtra && type === 'extra') continue;
      const row = byStudent.get(id) || attendanceSummary();
      if (!history.has(id)) history.set(id, []);
      history.get(id)!.push({ log, status });
      row[status]++;
      row.total++;
      row.pct = Math.round(100 * row.present / row.total);
      byStudent.set(id, row);
    }
  }
  function streak(id: string, classId?: string) {
    const rows = (history.get(id) || []).filter(r => !classId || r.log.classId === classId)
      .sort(({log: a}, {log: b}) => parseDMY(b.rawDate || b.date) - parseDMY(a.rawDate || a.date)
        || (b.caDay || '').localeCompare(a.caDay || '', 'vi', { numeric: true }));
    const stop = rows.findIndex(row => row.status !== 'absent');
    return stop < 0 ? rows.length : stop;
  }
  return { byStudent, streak, totals: attendanceSummary(present, absent, excused), lessonCount: lessons.length };
}

export const calcStudentAttendance = (logs: TeachingLog[], studentId: string, period?: Period): AttendanceSummary =>
  attendanceIndex(logs, period, true).byStudent.get(studentId) || attendanceSummary();

export const calcStudentAbsenceStreak = (
  tlogs: TeachingLog[],
  studentId: string,
  classId?: string,
  period?: Period,
): number => {
  return attendanceIndex(tlogs, period).streak(studentId, classId);
};

export const getAttendanceRisk = (summary: Pick<AttendanceSummary, 'absent' | 'pct'> & { streak?: number }): { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' } => {
  const streak = summary.streak || 0;
  if (summary.absent >= RULES.attendance.absentAlertThreshold + 2 || streak >= 3) return { label: 'Vắng nhiều', tone: 'danger' };
  if (summary.absent >= RULES.attendance.absentAlertThreshold || streak >= 2) return { label: 'Cần theo dõi', tone: 'warning' };
  if (summary.pct === null) return { label: 'Chưa có dữ liệu', tone: 'neutral' };
  return { label: 'Ổn định', tone: 'success' };
};

/** Màu chuyên cần dựa trên % */
export const attendanceColor = (pct: number | null): string => {
  if (pct === null) return '#94a3b8';
  if (pct >= RULES.attendance.goodAttendancePct) return '#10b981';
  if (pct >= RULES.attendance.avgAttendancePct)  return '#f97316';
  return '#ef4444';
};

export const classIdOf = (classRecord: Partial<ClassRecord> | Record<string, any> | null | undefined): string =>
  normalizeClassCode(classRecord);

export const classScheduleSlots = (classRecord: Partial<ClassRecord> | Record<string, any> | null | undefined): string[] =>
  [classRecord?.['Buổi 1'], classRecord?.['Buá»•i 1'], classRecord?.Buoi1, classRecord?.['Buổi 2'], classRecord?.['Buá»•i 2'], classRecord?.Buoi2, classRecord?.['Buổi 3'], classRecord?.['Buá»•i 3'], classRecord?.Buoi3]
    .map(v => String(v || '').trim())
    .filter(Boolean);

export const getClassSessionTarget = (classRecord: Partial<ClassRecord> | Record<string, any> | null | undefined): number => {
  const slots = classScheduleSlots(classRecord).length;
  if (slots >= 3) return RULES.finance.threeSessionsPerWeekDueAt;
  if (slots >= 2) return RULES.finance.twoSessionsPerWeekDueAt;
  if (slots === 1) return RULES.finance.oneSessionPerWeekDueAt;
  return 0;
};

export const getClassTuition = (
  classRecord: Partial<ClassRecord> | Record<string, any> | null | undefined,
  fallback = 0,
): number => {
  const configured = Number(classRecord?.defaultTuition || classRecord?.HocPhiMacDinh || 0);
  const scheduled = classRecord?.tuitionRateSchedule;
  if (scheduled && typeof scheduled === 'object' && String(scheduled.effectiveFrom) <= localDateStr() && Number(scheduled.amount)>0) return Number(scheduled.amount);
  return Number.isSafeInteger(configured) && configured > 0 ? configured : fallback;
};

export const lessonCountByClassPeriod = (tlogs: TeachingLog[], period: Period): Map<string, number> => {
  const sets = new Map<string, Set<string>>();
  tlogs.forEach(log => {
    if (isLessonOffLog(log)) return;
    const classId = String(log.classId || '').trim();
    if (!classId || !isSamePeriod(log.rawDate || log.date || '', period)) return;
    if (!sets.has(classId)) sets.set(classId, new Set());
    sets.get(classId)!.add(`${log.rawDate || log.date || ''}|${log.caDay || ''}`);
  });
  const counts = new Map<string, number>();
  sets.forEach((set, key) => counts.set(key, set.size));
  return counts;
};

const lessonDateTs = (log: Pick<TeachingLog, 'rawDate' | 'date'>): number =>
  parseDMY(log.rawDate || log.date || '') || 0;

const paymentDateTs = (payment: Pick<Payment, 'date'>): number =>
  parseDMY(payment.date || '') || 0;

export const countUniqueClassLessons = (
  tlogs: TeachingLog[],
  classId: string,
  opts: { fromTs?: number; fromExclusive?: boolean; toTs?: number } = {},
): number => {
  const fromTs = opts.fromTs || 0;
  const toTs = opts.toTs || Number.POSITIVE_INFINITY;
  const lessons = new Set<string>();
  tlogs.forEach(log => {
    if (isLessonOffLog(log)) return;
    if (String(log.classId || '').trim() !== classId) return;
    const ts = lessonDateTs(log);
    if (!ts) return;
    if (opts.fromExclusive ? ts <= fromTs : ts < fromTs) return;
    if (ts > toTs) return;
    lessons.add(`${log.rawDate || log.date || ''}|${log.caDay || ''}`);
  });
  return lessons.size;
};

const lessonUniqueKey = (log: TeachingLog): string =>
  String(log.maBuoi || log.id || `${log.rawDate || log.date || ''}|${log.classId || ''}|${log.caDay || ''}`).trim();

const attendanceStatusOf = (entry: any): AttendanceStatus =>
  normalizeAttendanceStatus(
    entry?.trangThai
    || entry?.['Trạng thái']
    || entry?.['Tráº¡ng thÃ¡i']
    || entry?.['TrÃ¡ÂºÂ¡ng thÃƒÂ¡i']
    || entry?.TrangThai
    || entry?.status
    || '',
  );

export const countUniqueStudentAttendances = (
  tlogs: TeachingLog[],
  studentId: string,
  opts: { fromTs?: number; fromExclusive?: boolean; toTs?: number } = {},
): number => {
  const sid = String(studentId || '').trim();
  if (!sid) return 0;
  const fromTs = opts.fromTs || 0;
  const toTs = opts.toTs || Number.POSITIVE_INFINITY;
  const lessons = new Set<string>();

  tlogs.forEach(log => {
    if (isLessonOffLog(log)) return;
    const ts = lessonDateTs(log);
    if (!ts) return;
    if (opts.fromExclusive ? ts <= fromTs : ts < fromTs) return;
    if (ts > toTs) return;

    const present = (log.attendanceList || []).some((entry: any) => (
      attendanceStudentId(entry) === sid && attendanceStatusOf(entry) === 'present'
    ));
    if (!present) return;

    const key = lessonUniqueKey(log);
    if (key) lessons.add(key);
  });

  return lessons.size;
};

export interface SessionProgress {
  done: number;
  target: number;
  due: boolean;
  overdue: boolean;
}

export const getTuitionSessionProgress = (
  student: Pick<Student, 'classId'>,
  classes: Array<Partial<ClassRecord> | Record<string, any>>,
  lessonCounts: Map<string, number>,
): SessionProgress => {
  const classId = String(student.classId || '').trim();
  const classRecord = classes.find(c => classIdOf(c) === classId);
  const target = getClassSessionTarget(classRecord);
  const done = lessonCounts.get(classId) || 0;
  return {
    done,
    target,
    due: target > 0 && done === target,
    overdue: target > 0 && done > target,
  };
};

export type TuitionStatus = 'inactive' | 'not_started' | 'paid' | 'not_due' | 'due' | 'overdue' | 'no_schedule' | 'needs_review';

export type MonthlyTuitionStatus = 'inactive' | 'not_billable' | 'paid' | 'unpaid' | 'overdue';

export interface MonthlyTuitionState {
  student: Student;
  period: Period;
  billable: boolean;
  inactive: boolean;
  paid: boolean;
  payments: Payment[];
  payment?: Payment;
  status: MonthlyTuitionStatus;
  amount: number;
  paidAmount: number;
  outstandingAmount: number;
  isEnrollmentMonth: boolean;
}

export const isEnrollmentMonth = (student: Pick<Student, 'startDate'>, period: Period): boolean => {
  const startTs = parseDMY(student.startDate || '');
  if (!startTs) return false;
  const d = new Date(startTs);
  return d.getMonth() + 1 === period.m && d.getFullYear() === period.y;
};

export const getMonthlyTuitionState = ({
  student,
  period,
  payments = [],
  baseTuition = 0,
  pastDue = false,
}: {
  student: Student;
  period: Period;
  payments?: Payment[];
  baseTuition?: number;
  pastDue?: boolean;
}): MonthlyTuitionState => {
  const inactive = !isStudentActiveInMonth(student, period);
  const billable = !inactive && isStudentBillableInMonth(student, period);
  const periodPayments = payments.filter(payment => {
    if (!isConfirmedPayment(payment) || payment.studentId !== student.id || Number(payment.amount) <= 0) return false;
    const paymentPeriod = getPaymentTuitionPeriod(payment);
    return paymentPeriod?.m === period.m && paymentPeriod?.y === period.y;
  });
  const paidAmount = periodPayments.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
  const paid = periodPayments.length > 0;
  const status: MonthlyTuitionStatus = inactive
    ? 'inactive'
    : !billable
      ? 'not_billable'
      : paid
        ? 'paid'
        : pastDue
          ? 'overdue'
          : 'unpaid';
  const outstandingAmount = status === 'unpaid' || status === 'overdue' ? baseTuition : 0;
  return {
    student,
    period,
    billable,
    inactive,
    paid,
    payments: periodPayments,
    payment: periodPayments[0],
    status,
    amount: paid ? paidAmount : outstandingAmount,
    paidAmount,
    outstandingAmount,
    isEnrollmentMonth: isEnrollmentMonth(student, period),
  };
};

export const getTuitionStatus = ({
  inactive,
  paid,
  pastDue,
  sessionDue,
  sessionOverdue,
}: {
  inactive: boolean;
  paid: boolean;
  pastDue: boolean;
  sessionDue?: boolean;
  sessionOverdue?: boolean;
}): TuitionStatus => {
  if (inactive) return 'inactive';
  if (paid) return 'paid';
  if (sessionOverdue) return 'overdue';
  if (sessionDue) return 'due';
  if (pastDue) return 'due';
  return 'not_due';
};

export interface TuitionPeriodState {
  student: Student;
  period: Period;
  billable: boolean;
  inactive: boolean;
  paid: boolean;
  payment?: Payment;
  status: TuitionStatus;
  sessionProgress: SessionProgress;
  amount: number;
  outstandingAmount: number;
}

export interface TuitionCycleState {
  student: Student;
  classRecord?: Partial<ClassRecord> | Record<string, any>;
  target: number;
  collectionThreshold: number;
  done: number;
  status: TuitionStatus;
  lastPayment?: Payment;
  cycleStartDate: string;
  cycleStartTs: number;
  amount: number;
  paidAmount: number;
  adjustedPayment: boolean;
  outstandingAmount: number;
  sessionProgress: SessionProgress;
  billable: boolean;
  inactive: boolean;
  asOfTs?: number;
}

export interface TuitionCycleItem {
  cycleId: string;
  cycleIndex: number;
  startAttendanceIndex: number;
  endAttendanceIndex: number;
  done: number;
  target: number;
  collectionThreshold: number;
  payment?: Payment;
  paid: boolean;
  status: TuitionStatus;
  amount: number;
  paidAmount: number;
  adjustedPayment: boolean;
  outstandingAmount: number;
}

export interface TuitionAccountState {
  student: Student;
  classRecord?: Partial<ClassRecord> | Record<string, any>;
  target: number;
  collectionThreshold: number;
  attendanceCount: number;
  cycles: TuitionCycleItem[];
  currentCycle: TuitionCycleItem;
  paidCycleCount: number;
  dueCycles: TuitionCycleItem[];
  overdueCycles: TuitionCycleItem[];
  unpaidCollectibleCycles: TuitionCycleItem[];
  oldestUnpaidCollectibleCycle?: TuitionCycleItem;
  totalOutstandingAmount: number;
  lastPayment?: Payment;
  status: TuitionStatus;
  billable: boolean;
  inactive: boolean;
  reviewReasons: string[];
  asOfTs?: number;
}

export interface TuitionAccountSummary {
  dueAmount: number;
  overdueAmount: number;
  totalOutstandingAmount: number;
  dueCycleCount: number;
  overdueCycleCount: number;
  collectibleCycleCount: number;
  dueStudentCount: number;
  overdueStudentCount: number;
  collectibleStudentCount: number;
  reviewStudentCount: number;
}

export const summarizeTuitionAccounts = (accounts: TuitionAccountState[]): TuitionAccountSummary => {
  const dueStudents = new Set<string>();
  const overdueStudents = new Set<string>();
  const collectibleStudents = new Set<string>();
  const reviewStudents = new Set<string>();
  let dueAmount = 0;
  let overdueAmount = 0;
  let dueCycleCount = 0;
  let overdueCycleCount = 0;
  accounts.forEach(account => {
    const studentId = String(account.student.id || '').trim();
    account.dueCycles.forEach(cycle => {
      dueAmount += cycle.outstandingAmount;
      dueCycleCount += 1;
    });
    account.overdueCycles.forEach(cycle => {
      overdueAmount += cycle.outstandingAmount;
      overdueCycleCount += 1;
    });
    if (studentId && account.dueCycles.length > 0) dueStudents.add(studentId);
    if (studentId && account.overdueCycles.length > 0) overdueStudents.add(studentId);
    if (studentId && account.unpaidCollectibleCycles.length > 0) collectibleStudents.add(studentId);
    if (studentId && (account.status === 'needs_review' || account.reviewReasons.length > 0)) reviewStudents.add(studentId);
  });
  return {
    dueAmount,
    overdueAmount,
    totalOutstandingAmount: dueAmount + overdueAmount,
    dueCycleCount,
    overdueCycleCount,
    collectibleCycleCount: dueCycleCount + overdueCycleCount,
    dueStudentCount: dueStudents.size,
    overdueStudentCount: overdueStudents.size,
    collectibleStudentCount: collectibleStudents.size,
    reviewStudentCount: reviewStudents.size,
  };
};

const paymentOrderTs = (payment: Payment): number =>
  parseDMY(payment.createdAt || payment.updatedAt || '') || 0;

export const getTuitionAccountState = ({
  student,
  classes,
  payments = [],
  tlogs = [],
  baseTuition = 0,
  asOfTs,
}: {
  student: Student;
  classes: Array<Partial<ClassRecord> | Record<string, any>>;
  payments?: Payment[];
  tlogs?: TeachingLog[];
  baseTuition?: number;
  asOfTs?: number;
}): TuitionAccountState => {
  const snapshotTs = Number(asOfTs) > 0 ? Number(asOfTs) : 0;
  const startTs = parseDMY(student.startDate || '') || 0;
  const endTs = parseDMY(student.endDate || '') || 0;
  const hasEndDate = endTs > 0;
  const endedAtSnapshot = hasEndDate && (!snapshotTs || endTs <= snapshotTs);
  const inactiveWithoutEndDate = student.status === 'inactive' && !hasEndDate;
  const inactive = inactiveWithoutEndDate || endedAtSnapshot;
  const notStartedAtSnapshot = snapshotTs > 0 && startTs > snapshotTs;
  const classId = String(student.classId || '').trim();
  const classRecord = classes.find(c => classIdOf(c) === classId);
  const target = getClassSessionTarget(classRecord);
  const classTuition = getClassTuition(classRecord, baseTuition);
  const collectionThreshold = target > 0 ? Math.ceil(target / 2) : 0;
  const attendanceToTs = [endedAtSnapshot ? endTs : 0, snapshotTs]
    .filter(ts => ts > 0)
    .reduce((earliest, ts) => Math.min(earliest, ts), Number.POSITIVE_INFINITY);
  const attendanceCount = target > 0 && !notStartedAtSnapshot
    ? countUniqueStudentAttendances(tlogs, student.id, {
        fromTs: startTs,
        toTs: Number.isFinite(attendanceToTs) ? attendanceToTs : undefined,
      })
    : 0;
  const orderedPayments = payments
    .map((payment, index) => ({
      payment,
      index,
      receiptTs: paymentDateTs(payment),
      orderTs: paymentOrderTs(payment),
    }))
    .filter(row => (
      row.payment.studentId === student.id
      && !row.payment.tuitionPeriodId
      && isConfirmedPayment(row.payment)
      && Number(row.payment.amount) > 0
      && row.receiptTs > 0
      && (!snapshotTs || row.receiptTs <= snapshotTs)
      && (!startTs || row.receiptTs >= startTs)
    ))
    .sort((a, b) => (
      a.receiptTs - b.receiptTs
      || a.orderTs - b.orderTs
      || a.index - b.index
    ));
  const reviewReasons: string[] = [];
  for (let index = 1; index < orderedPayments.length; index += 1) {
    const previous = orderedPayments[index - 1];
    const current = orderedPayments[index];
    if (previous.receiptTs === current.receiptTs && (!previous.orderTs || previous.orderTs === current.orderTs)) {
      reviewReasons.push('same_day_receipt_order');
      break;
    }
  }

  const paymentByCycle = new Map<number, Array<typeof orderedPayments[number]>>();
  const legacyPayments: typeof orderedPayments = [];
  orderedPayments.forEach(item => {
    const explicitOrdinal = Number(item.payment.effectiveTuitionCycleOrdinal)
      || tuitionCycleOrdinal(item.payment.effectiveTuitionCycleId)
      || Number(item.payment.tuitionCycleOrdinal)
      || tuitionCycleOrdinal(item.payment.tuitionCycleId);
    if (!explicitOrdinal) {
      legacyPayments.push(item);
      return;
    }
    const allocated = paymentByCycle.get(explicitOrdinal) || [];
    allocated.push(item);
    paymentByCycle.set(explicitOrdinal, allocated);
  });
  legacyPayments.forEach(item => {
    let inferredOrdinal = 1;
    while (paymentByCycle.has(inferredOrdinal)) inferredOrdinal += 1;
    paymentByCycle.set(inferredOrdinal, [item]);
  });

  const attendanceCycleIndex = target > 0
    ? Math.max(1, Math.ceil(attendanceCount / target))
    : 1;
  const allocatedCycleIndexes = Array.from(paymentByCycle.keys());
  const cycleCount = Math.max(1, attendanceCycleIndex, ...allocatedCycleIndexes);
  const cycles: TuitionCycleItem[] = Array.from({ length: cycleCount }, (_, offset) => {
    const cycleIndex = offset + 1;
    const allocatedPayments = paymentByCycle.get(cycleIndex) || [];
    const allocatedPayment = allocatedPayments[allocatedPayments.length - 1]?.payment;
    const cycleId = String(allocatedPayment?.effectiveTuitionCycleId || allocatedPayment?.tuitionCycleId || tuitionCycleIdFromOrdinal(cycleIndex));
    const startAttendanceIndex = offset * target + 1;
    const endAttendanceIndex = cycleIndex * target;
    const done = target > 0
      ? Math.max(0, Math.min(target, attendanceCount - offset * target))
      : 0;
    const payment = allocatedPayment;
    const hasAdjustment = allocatedPayments.some(item => {
      const itemPayment = item.payment;
      return Number(itemPayment.adjustmentCount || 0) > 0
        || Number(itemPayment.feeAdjustmentAmount || 0) !== 0
        || Number(itemPayment.refundedAmount || 0) > 0;
    });
    const effectiveAmountDue = Math.max(0, classTuition + allocatedPayments.reduce((sum, item) => sum + Number(item.payment.feeAdjustmentAmount || 0), 0));
    const netPaidAmount = allocatedPayments.reduce((sum, item) => sum + Math.max(0, Number(item.payment.amount || 0) - Number(item.payment.refundedAmount || 0)), 0);
    // Kỳ nhập học được chốt khi đã có phiếu thu dương, kể cả mức thu linh hoạt
    // thấp hơn mức lớp. Đây là rule legacy/monthly đã chốt: không phát sinh
    // khoản nợ phần chênh và không kéo phần chênh sang kỳ kế tiếp.
    const hasEnrollmentMonthPayment = allocatedPayments.some(item => {
      const paymentPeriod = getPaymentTuitionPeriod(item.payment);
      return Boolean(paymentPeriod && isEnrollmentMonth(student, paymentPeriod));
    });
    const effectiveCollectionAmount = hasEnrollmentMonthPayment ? netPaidAmount : effectiveAmountDue;
    const paid = allocatedPayments.length > 0 && netPaidAmount >= effectiveCollectionAmount;
    let status: TuitionStatus;
    if (notStartedAtSnapshot) status = 'not_started';
    else if (target <= 0) status = inactive ? 'inactive' : 'no_schedule';
    else if (paid) status = 'paid';
    else if (inactiveWithoutEndDate) status = 'inactive';
    else if (inactive && cycleIndex === attendanceCycleIndex && done < target) status = done > 0 ? 'needs_review' : 'inactive';
    else if (cycleIndex < attendanceCycleIndex) status = 'overdue';
    else if (cycleIndex === attendanceCycleIndex) status = 'due';
    else status = 'not_due';
    const paidAmount = netPaidAmount;
    const adjustedPayment = allocatedPayments.length > 1 || (!!payment && (hasAdjustment || (classTuition > 0 && paidAmount !== classTuition)));
    const outstandingAmount = status === 'due' || status === 'overdue'
      ? Math.max(0, effectiveCollectionAmount - paidAmount)
      : 0;
    return {
      cycleId,
      cycleIndex,
      startAttendanceIndex,
      endAttendanceIndex,
      done,
      target,
      collectionThreshold,
      payment,
      paid,
      status,
      amount: paid ? paidAmount : outstandingAmount,
      paidAmount,
      adjustedPayment,
      outstandingAmount,
    };
  });
  const currentCycle = cycles[attendanceCycleIndex - 1] || cycles[0];
  const dueCycles = cycles.filter(cycle => cycle.status === 'due');
  const overdueCycles = cycles.filter(cycle => cycle.status === 'overdue');
  const unpaidCollectibleCycles = cycles.filter(cycle => cycle.status === 'due' || cycle.status === 'overdue');
  const totalOutstandingAmount = unpaidCollectibleCycles.reduce((sum, cycle) => sum + cycle.outstandingAmount, 0);
  const lastPayment = orderedPayments[orderedPayments.length - 1]?.payment;
  const status: TuitionStatus = notStartedAtSnapshot
    ? 'not_started'
    : inactiveWithoutEndDate
      ? 'inactive'
    : target <= 0
      ? inactive ? 'inactive' : 'no_schedule'
      : overdueCycles.length > 0
        ? 'overdue'
        : dueCycles.length > 0
          ? 'due'
          : currentCycle.status;
  const billable = target > 0 && (status === 'not_due' || status === 'paid' || status === 'due' || status === 'overdue');
  return {
    student,
    classRecord,
    target,
    collectionThreshold,
    attendanceCount,
    cycles,
    currentCycle,
    paidCycleCount: cycles.filter(cycle => cycle.paid).length,
    dueCycles,
    overdueCycles,
    unpaidCollectibleCycles,
    oldestUnpaidCollectibleCycle: unpaidCollectibleCycles[0],
    totalOutstandingAmount,
    lastPayment,
    status,
    billable,
    inactive,
    reviewReasons,
    asOfTs: snapshotTs || undefined,
  };
};

export const getTuitionCycleState = ({
  student,
  classes,
  payments = [],
  tlogs = [],
  baseTuition = 0,
  asOfTs,
}: {
  student: Student;
  classes: Array<Partial<ClassRecord> | Record<string, any>>;
  payments?: Payment[];
  tlogs?: TeachingLog[];
  baseTuition?: number;
  asOfTs?: number;
}): TuitionCycleState => {
  const account = getTuitionAccountState({ student, classes, payments, tlogs, baseTuition, asOfTs });
  const current = account.currentCycle;
  const startTs = parseDMY(student.startDate || '') || 0;
  const done = current.done;
  const target = account.target;
  const sessionProgress = {
    done,
    target,
    due: target > 0 && done === target,
    overdue: current.status === 'overdue',
  };
  const paidAmount = current.paidAmount;
  return {
    student,
    classRecord: account.classRecord,
    target,
    collectionThreshold: account.collectionThreshold,
    done,
    status: account.status,
    lastPayment: account.lastPayment,
    cycleStartDate: student.startDate || '',
    cycleStartTs: startTs,
    amount: account.status === 'paid' ? paidAmount : account.totalOutstandingAmount,
    paidAmount,
    adjustedPayment: current.adjustedPayment,
    outstandingAmount: account.totalOutstandingAmount,
    sessionProgress,
    billable: account.billable,
    inactive: account.inactive,
    asOfTs: account.asOfTs,
  };
};

export const getTuitionPeriodState = ({
  student,
  period,
  classes,
  payments = [],
  isPaid,
  lessonCounts = new Map<string, number>(),
  baseTuition = 0,
  pastDue = false,
}: {
  student: Student;
  period: Period;
  classes: Array<Partial<ClassRecord> | Record<string, any>>;
  payments?: Payment[];
  isPaid?: (sid: string, mo: number, yr: number) => boolean;
  lessonCounts?: Map<string, number>;
  baseTuition?: number;
  pastDue?: boolean;
}): TuitionPeriodState => {
  const inactive = !isStudentActiveInMonth(student, period);
  const billable = !inactive && isStudentBillableInMonth(student, period);
  const payment = payments.find(p => {
    if (!isConfirmedPayment(p) || p.studentId !== student.id || Number(p.amount) <= 0) return false;
    const paymentPeriod = getPaymentTuitionPeriod(p);
    return paymentPeriod?.m === period.m && paymentPeriod?.y === period.y;
  });
  const paid = !!payment || !!isPaid?.(student.id, period.m, period.y);
  const sessionProgress = getTuitionSessionProgress(student, classes, lessonCounts);
  const status = !billable
    ? (inactive ? 'inactive' : 'not_due')
    : getTuitionStatus({
      inactive,
      paid,
      pastDue,
      sessionDue: sessionProgress.due,
      sessionOverdue: sessionProgress.overdue,
    });
  const classRecord = classes.find(c => classIdOf(c) === String(student.classId || '').trim());
  const amount = billable ? getClassTuition(classRecord, baseTuition) : 0;
  return {
    student,
    period,
    billable,
    inactive,
    paid,
    payment,
    status,
    sessionProgress,
    amount,
    outstandingAmount: billable && !paid && !inactive ? amount : 0,
  };
};

/* ─────────────────────────────────────────────
   DATA HEALTH — đọc nhanh các lệch dữ liệu nguồn
───────────────────────────────────────────── */

export type DataHealthTone = 'success' | 'warning' | 'danger' | 'neutral';

export interface DataHealthIssue {
  key: string;
  label: string;
  count: number;
  tone: DataHealthTone;
  detail: string;
  remedy: string;
  records?: DataHealthRecord[];
}

export interface DataHealthRecord {
  label: string;
  path: string;
  target?: TechnicalIssueTarget;
}

export interface DataHealthReport {
  issues: DataHealthIssue[];
  totalIssues: number;
  tone: DataHealthTone;
}

export function groupFinanceIssues(report?: CoreIntegritySummary['financeReconciliation']) {
  const issueMeta: Record<string, { label: string; detail: string; remedy: string }> = {
    PERIOD_OVERPAYMENT: { label: 'Kỳ học phí nộp vượt', detail: 'Tiền phân bổ sau hoàn lớn hơn khoản phải thu của kỳ.', remedy: 'Mở học phí học sinh, đối chiếu từng phiếu và kỳ. Owner chọn cách xử lý khoản vượt trước khi điều chỉnh.' },
    PERIOD_AMOUNT_PAID_MISMATCH: { label: 'Tiền đã thu của kỳ chưa khớp phiếu', detail: 'Số đã thu lưu trên kỳ khác tổng phân bổ từ phiếu nguồn.', remedy: 'Đối chiếu phiếu nguồn và phân bổ của kỳ; lập phương án tính lại có kiểm soát phiên bản trước khi sửa.' },
    PERIOD_BALANCE_MISMATCH: { label: 'Số dư kỳ học phí chưa khớp', detail: 'Số dư lưu trên kỳ khác khoản phải thu sau thu, hoàn và điều chỉnh.', remedy: 'Mở học phí học sinh, đối chiếu số phải thu, phân bổ, hoàn tiền và điều chỉnh rồi duyệt phương án sửa.' },
    PAYMENT_MISSING_CYCLE: { label: 'Phiếu thu thiếu chu kỳ', detail: 'Phiếu thu đã xác nhận nhưng chưa gắn tuitionCycleId hợp lệ.', remedy: 'Bổ sung tuitionCycleId/tuitionCycleOrdinal từ chu kỳ thực tế của học sinh.' },
    EFFECTIVE_CYCLE_MISSING: { label: 'Thiếu chu kỳ hiệu lực', detail: 'Phiếu thu hoặc điều chỉnh trỏ tới chu kỳ không tồn tại.', remedy: 'Kiểm tra studentId, tuitionCycleId và tạo/bổ sung đúng chu kỳ trước khi đối soát lại.' },
    CYCLE_PAYMENT_MISMATCH: { label: 'Chu kỳ lệch phiếu thu', detail: 'paymentId trên chu kỳ không khớp phiếu thu đang tham chiếu.', remedy: 'Sửa liên kết paymentId của chu kỳ hoặc tuitionCycleId của phiếu thu.' },
    ADJUSTED_AMOUNT_MISMATCH: { label: 'Lệch số tiền sau điều chỉnh', detail: 'Số tiền chu kỳ không khớp phiếu thu và các điều chỉnh đã xác nhận.', remedy: 'Kiểm tra amountDue, adjustedAmountDue và các dòng fee_adjustment.' },
    NET_APPLIED_MISMATCH: { label: 'Lệch số tiền thực thu', detail: 'Số tiền thực phân bổ cho chu kỳ không khớp sau hoàn/điều chỉnh.', remedy: 'Kiểm tra netAppliedAmount, actualPaidAmount và các dòng refund.' },
    ACCOUNT_OUTSTANDING_MISMATCH: { label: 'Lệch công nợ học sinh', detail: 'Tổng outstandingAmount của tài khoản không khớp các chu kỳ.', remedy: 'Mở hồ sơ học sinh, kiểm tra các chu kỳ và chạy lại đối soát tài chính.' },
    ADJUSTMENT_NON_LIFO_REVERSAL: { label: 'Đảo điều chỉnh sai thứ tự', detail: 'Dòng reversal không đảo điều chỉnh mới nhất đang hiệu lực.', remedy: 'Kiểm tra adjustmentId/reversesAdjustmentId và tạo reversal đúng thứ tự LIFO.' },
    REFUND_EXCEEDS_PAYMENT: { label: 'Hoàn tiền vượt phiếu thu', detail: 'Tổng hoàn tiền lớn hơn số tiền phiếu thu.', remedy: 'Kiểm tra amount của phiếu thu và các dòng refund liên quan.' },
  };
  const reconciliationRecords = (report?.issues || []).map(issue => {
    const meta = issueMeta[issue.code] || { label: 'Dữ liệu học phí cần kiểm tra', detail: 'Kết quả đối soát cần được xác minh theo phiếu và kỳ thực tế.', remedy: 'Mở hồ sơ liên quan để đối chiếu dữ liệu nguồn và xác nhận phương án xử lý.' };
    const paymentId = String(issue.paymentId || '').trim();
    const studentId = String(issue.studentId || '').trim();
    const cycleId = String(issue.effectiveCycleId || '').trim();
    const periodId = String(issue.tuitionPeriodId || '').trim();
    return {
      issue,
      meta,
      record: {
        label: periodId ? `Kỳ ${periodId} · HS ${studentId}` : paymentId ? `Phiếu ${paymentId}${studentId ? ` · HS ${studentId}` : ''}` : studentId ? `HS ${studentId}` : issue.code,
        path: periodId ? `tuitionAccounts/${studentId}/periods/${periodId}` : paymentId ? `payments/${paymentId}${cycleId ? ` · tuitionAccounts/${studentId}/cycles/${cycleId}` : ''}` : studentId ? `tuitionAccounts/${studentId}${cycleId ? `/cycles/${cycleId}` : ''}` : 'financeReconciliations/(issue không có ID)',
        target: paymentId
          ? { type: 'payment', id: paymentId, view: 'detail' } as TechnicalIssueTarget
          : studentId
            ? { type: 'finance-student', id: studentId } as TechnicalIssueTarget
            : { type: 'screen', screen: 'finance', sub: 'ledger' } as TechnicalIssueTarget,
      },
    };
  });
  const reconciliationIssues = Object.entries(reconciliationRecords.reduce<Record<string, { count: number; records: DataHealthRecord[]; meta: { label: string; detail: string; remedy: string } }>>((groups, item) => {
    const group = groups[item.issue.code] || { count: 0, records: [], meta: item.meta };
    group.count += 1;
    group.records.push(item.record);
    groups[item.issue.code] = group;
    return groups;
  }, {})).map(([code, group]) => ({ key: `finance-${code}`, label: group.meta.label, count: group.count, tone: group.meta.label.includes('vượt') || group.meta.label.includes('thiếu') || group.meta.label.includes('lệch') ? 'danger' as const : 'warning' as const, detail: `${group.meta.detail} ${group.count} mục cảnh báo trong kết quả đối soát${report?.reconciledAt || report?.createdAt ? ` ngày ${formatDate(String(report?.reconciledAt || report?.createdAt))}` : ' gần nhất (chưa rõ thời điểm)'}.`, remedy: group.meta.remedy, records: group.records }));
  return reconciliationIssues;
}

export const buildDataHealthReport = ({
  students,
  classes,
  payments,
  tlogs,
  integrity,
  monthlySummaries = [],
}: {
  students: Student[];
  classes: Array<Partial<ClassRecord> | Record<string, any>>;
  payments: Payment[];
  tlogs: TeachingLog[];
  integrity?: CoreIntegritySummary;
  monthlySummaries?: Array<Record<string, any>>;
}): DataHealthReport => {
  const classIds = new Set(classes.map(classIdOf).filter(Boolean));
  const studentIds = new Set([
    ...students.map(s => String(s.id || '').trim()).filter(Boolean),
    ...(integrity?.knownStudentIds || []).map(id => String(id || '').trim()).filter(Boolean),
  ]);
  const activeStudents = students.filter(isStudentActive);

  const missingClass = activeStudents.filter(s => !String(s.classId || '').trim()).length;
  const unknownClass = activeStudents.filter(s => {
    const classId = String(s.classId || '').trim();
    return !!classId && !classIds.has(classId);
  }).length;
  const classWithoutSchedule = classes.filter(c => classIdOf(c) && classScheduleSlots(c).length === 0).length;
  const paymentWithoutStudent = payments.filter(p => !studentIds.has(String(p.studentId || '').trim())).length;
  const paymentWithoutPeriod = payments.filter(p => !hasExplicitPaymentTuitionPeriod(p)).length;
  const lessonWithoutAttendance = tlogs.filter(log => !isLessonOffLog(log) && (!Array.isArray(log.attendanceList) || log.attendanceList.length === 0)).length;
  const orphanAttendance = tlogs.reduce((count, log) => count + (Array.isArray(log.attendanceList)
    ? log.attendanceList.filter(row => !studentIds.has(String(row.maHS || '').trim())).length
    : 0), 0);
  const duplicateLessonGroups = Number(integrity?.counts?.duplicateLessonGroups || 0);
  const overlappingEnrollments = Number(integrity?.counts?.overlappingEnrollments || 0);
  const inactiveOpenEnrollments = Number(integrity?.counts?.inactiveOpenEnrollments || 0);

  const studentRecord = (student: Student): DataHealthRecord => ({
    label: `${student.id} · ${student.name || 'Chưa có tên'}`,
    path: `students/${student.id}`,
    target: { type: 'student', id: student.id },
  });
  const paymentRecord = (payment: Payment, field: string): DataHealthRecord => ({
    label: `${payment.docNum || payment.id} · ${payment.studentId || 'Chưa có mã HS'}`,
    path: `payments/${payment.id || payment.docNum} · thiếu ${field}`,
    target: { type: 'payment', id: payment.id || payment.docNum, view: 'detail' },
  });
  const classRecord = (item: Record<string, any>): DataHealthRecord => {
    const id = classIdOf(item);
    return {
      label: id || 'Lớp không có mã',
      path: `classes/${id || '(thiếu classId)'}`,
      target: id ? { type: 'class', id } : { type: 'screen', screen: 'training', sub: 'classes' },
    };
  };
  const lessonRecord = (log: TeachingLog, suffix = ''): DataHealthRecord => ({
    label: `${log.id || log.maBuoi || 'Buổi không có mã'} · ${log.classId || 'Chưa có lớp'}`,
    path: `lessonSessions/${log.id || log.maBuoi || '(thiếu id)'}${suffix}`,
    target: log.id || log.maBuoi ? { type: 'lesson', id: String(log.id || log.maBuoi) } : { type: 'screen', screen: 'operations', sub: 'lessons' },
  });
  const reconciliationIssues = groupFinanceIssues(integrity?.financeReconciliation);
  const snapshotIssues = monthlySummaries.filter(row => row.domain === 'tuition_debt' && row.quality === 'best_effort');
  const snapshotRecords = snapshotIssues.flatMap(row => {
    const monthKey = String(row.monthKey || '(không rõ tháng)');
    const rows = Array.isArray(row.rows) ? row.rows : [];
    const incomplete = rows.filter((item: any) => String(item.snapshotProvenance || '').startsWith('exact-cycle') === false || String(item.snapshotVersion || '') !== 'tuition-cycle-snapshot-v1');
    return (incomplete.length ? incomplete : [{ studentId: '', cycleId: '' }]).map((item: any) => ({
      label: item.studentId ? `HS ${item.studentId} · chu kỳ ${item.cycleId || 'không rõ'}` : `Snapshot công nợ ${monthKey}`,
      path: item.studentId ? `tuitionAccounts/${item.studentId}/cycles/${item.cycleId || '(thiếu cycleId)'}` : `tuitionMonthlySnapshots/${monthKey}`,
      target: item.studentId ? { type: 'finance-student', id: String(item.studentId) } as TechnicalIssueTarget : { type: 'screen', screen: 'reports', sub: 'finance' } as TechnicalIssueTarget,
    }));
  });

  const issues: DataHealthIssue[] = [
    {
      key: 'missing-class',
      label: 'HS chưa có lớp',
      count: missingClass,
      tone: missingClass > 0 ? 'warning' : 'success',
      detail: 'Học sinh đang học nhưng classId trống.',
      remedy: 'Mở hồ sơ học sinh và bổ sung classId/lớp hiện tại.',
      records: activeStudents.filter(s => !String(s.classId || '').trim()).map(studentRecord),
    },
    {
      key: 'unknown-class',
      label: 'HS sai lớp',
      count: unknownClass,
      tone: unknownClass > 0 ? 'danger' : 'success',
      detail: 'classId của học sinh không tồn tại trong danh sách lớp.',
      remedy: 'Sửa classId của học sinh về một lớp đang tồn tại.',
      records: activeStudents.filter(s => { const id = String(s.classId || '').trim(); return !!id && !classIds.has(id); }).map(studentRecord),
    },
    {
      key: 'class-no-schedule',
      label: 'Lớp thiếu lịch',
      count: classWithoutSchedule,
      tone: classWithoutSchedule > 0 ? 'warning' : 'success',
      detail: 'Lớp chưa có Buổi 1/Buổi 2/Buổi 3.',
      remedy: 'Mở lớp và bổ sung lịch học hợp lệ.',
      records: classes.filter(c => classIdOf(c) && classScheduleSlots(c).length === 0).map(classRecord),
    },
    {
      key: 'payment-no-student',
      label: 'Phiếu thu lệch HS',
      count: paymentWithoutStudent,
      tone: paymentWithoutStudent > 0 ? 'danger' : 'success',
      detail: 'Phiếu thu có mã học sinh không tồn tại.',
      remedy: 'Bổ sung studentId đúng hoặc liên kết phiếu với học sinh hiện có.',
      records: payments.filter(p => !studentIds.has(String(p.studentId || '').trim())).map(p => paymentRecord(p, 'studentId')),
    },
    {
      key: 'payment-no-period',
      label: 'Phiếu thu thiếu kỳ',
      count: paymentWithoutPeriod,
      tone: paymentWithoutPeriod > 0 ? 'warning' : 'success',
      detail: 'Không đọc được tháng/năm học phí từ phiếu thu.',
      remedy: 'Bổ sung tuitionMonth và tuitionYear; đây là tháng học phí, không phải tháng thu.',
      records: payments.filter(p => !hasExplicitPaymentTuitionPeriod(p)).map(p => paymentRecord(p, 'tuitionMonth/tuitionYear')),
    },
    {
      key: 'lesson-no-attendance',
      label: 'Buổi thiếu điểm danh',
      count: lessonWithoutAttendance,
      tone: lessonWithoutAttendance > 0 ? 'warning' : 'success',
      detail: 'Buổi học chưa ghi danh sách điểm danh.',
      remedy: 'Mở buổi học và bổ sung danh sách điểm danh.',
      records: tlogs.filter(log => !isLessonOffLog(log) && (!Array.isArray(log.attendanceList) || log.attendanceList.length === 0)).map(log => lessonRecord(log, ' · thiếu điểm danh')),
    },
    {
      key: 'duplicate-lessons',
      label: 'Buổi học trùng',
      count: duplicateLessonGroups,
      tone: duplicateLessonGroups > 0 ? 'danger' : 'success',
      detail: 'Có nhiều mã buổi cho cùng lớp, ngày và giờ học.',
      remedy: 'Kiểm tra các buổi trùng trong dữ liệu vận hành và giữ lại một bản ghi canonical.',
    },
    {
      key: 'orphan-attendance',
      label: 'Điểm danh lệch HS',
      count: orphanAttendance,
      tone: orphanAttendance > 0 ? 'danger' : 'success',
      detail: 'Điểm danh tham chiếu học sinh không còn trong danh sách.',
      remedy: 'Bổ sung lại hồ sơ học sinh legacy hoặc kiểm tra maHS trong attendance.',
      records: tlogs.flatMap(log => (Array.isArray(log.attendanceList) ? log.attendanceList.filter(row => !studentIds.has(String(row.maHS || '').trim())).map(row => lessonRecord(log, ` / attendance/${row.maHS || '(thiếu maHS)'}`)) : [])),
    },
    {
      key: 'overlap-enrollment',
      label: 'Đăng ký chồng lấn',
      count: overlappingEnrollments,
      tone: overlappingEnrollments > 0 ? 'danger' : 'success',
      detail: 'Khoảng thời gian lớp cũ và lớp mới đang chồng lên nhau.',
      remedy: 'Bổ sung NgàyRa cho đăng ký cũ hoặc sửa khoảng thời gian bị chồng.',
    },
    {
      key: 'inactive-open-enrollment',
      label: 'HS nghỉ còn mở lớp',
      count: inactiveOpenEnrollments,
      tone: inactiveOpenEnrollments > 0 ? 'danger' : 'success',
      detail: 'Học sinh đã nghỉ nhưng đăng ký lớp chưa có ngày kết thúc.',
      remedy: 'Bổ sung endDate/NgàyRa cho enrollment đã kết thúc.',
    },
    ...reconciliationIssues,
    ...(snapshotIssues.length ? [{ key: 'legacy-snapshot-incomplete', label: 'Công nợ cũ cần đối chiếu lịch sử', count: snapshotRecords.length, tone: 'warning' as const, detail: 'Dữ liệu công nợ cũ thiếu thông tin lịch sử lớp, học phí hoặc lịch học; số tính lại cần được đối chiếu.', remedy: 'Mở học phí học sinh và đối chiếu kỳ, phiếu nguồn cùng lịch sử học trước khi xác nhận số dư.', records: snapshotRecords }] : []),
  ];
  const totalIssues = issues.reduce((sum, issue) => sum + issue.count, 0);
  const tone: DataHealthTone = issues.some(issue => issue.tone === 'danger')
    ? 'danger'
    : totalIssues > 0
      ? 'warning'
      : 'success';

  return { issues, totalIssues, tone };
};

/* ─────────────────────────────────────────────
   CHART DATA — transforms cho biểu đồ
───────────────────────────────────────────── */

export interface ChartPoint { month: string; Thu: number; Chi: number; }

/** Build chart data 12 tháng gần nhất từ payments + expenses */
export const buildChartData = (payments: Payment[], expenses: Expense[]): ChartPoint[] => {
  const now  = new Date();
  const cmap: Record<string, ChartPoint> = {};
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const k = `${d.getMonth() + 1}/${d.getFullYear().toString().slice(2)}`;
    cmap[k]  = { month: k, Thu: 0, Chi: 0 };
  }
  const toKey = (raw: string): string | null => {
    if (!raw) return null;
    let s = raw.includes(' - ') ? raw.split(' - ')[1] : raw;
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) {
      const p = s.split('/');
      return `${parseInt(p[1])}/${p[2].slice(2)}`;
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
      // B2 FIX: parse component trực tiếp — tránh UTC midnight shift
      return `${parseInt(s.slice(5, 7))}/${s.slice(2, 4)}`;
    }
    return null;
  };
  payments.forEach(p => { const amount = Number(p.amount); const k = toKey(p.date); if (isConfirmedPayment(p) && amount > 0 && k && cmap[k]) cmap[k].Thu += amount / 1e6; });
  expenses.forEach(e => { const amount = Number(e.amount); const k = toKey(e.date); if (isConfirmedExpense(e) && (amount > 0 || e.sourceType === 'tuition_refund_reversal') && k && cmap[k]) cmap[k].Chi += amount / 1e6; });
  return Object.values(cmap);
};
