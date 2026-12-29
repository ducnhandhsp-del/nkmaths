import periodState from '../../functions/src/finance/tuitionPeriodState';
import { groupBy, type Data, type Emit, type Row } from './health-data';

const { tuitionDate, tuitionDay } = periodState;

const dateFields = ['dob', 'startDate', 'endDate', 'date', 'businessDate', 'effectiveFrom', 'effectiveUntil',
  'periodStart', 'periodEndExclusive', 'dueDate', 'paidDate', 'expenseDate', 'effectiveDate', 'activeFrom', 'activeTo'];
const required: Partial<Record<keyof Data, string[]>> = {
  enrollments: ['startDate'], lessonSessions: ['businessDate'], events: ['date'],
  periods: ['periodStart', 'periodEndExclusive'], tuitionAgreements: ['effectiveFrom'],
  payments: ['paidDate'], expenses: ['expenseDate'], adjustments: ['effectiveDate'],
  financeAdjustments: ['effectiveDate'], rentalSlots: ['startDate', 'endDate'], scheduleRules: ['activeFrom'],
};

function day(value: unknown): string {
  if (typeof value !== 'string') return '';
  if (/^\d{10}(?:\d{3})?$/.test(value)) return tuitionDay(new Date(Number(value) * (value.length === 10 ? 1000 : 1)));
  return tuitionDate(value);
}

// Mutate only copies made from the projected snapshots, never SDK objects or test inputs.
export function normalizeData(input: Data, emit: Emit) {
  const data = {} as Data;
  for (const name of Object.keys(input) as (keyof Data)[]) {
    data[name] = input[name].map(raw => {
      const row = { ...raw };
      for (const field of ['parentPhone', 'studentPhone', 'phone']) {
        const value = row[field];
        if (value == null || value === '') continue;
        if (typeof value !== 'string') emit('CORE', 'PHONE_TYPE', row.path, { field });
        else if (!/^(?:0|\+84)\d+$/.test(value.replace(/[\s().-]/g, ''))) {
          emit('CORE', 'PHONE_PREFIX', row.path, { field }, 'WARNING');
        }
      }
      for (const field of dateFields) {
        const value = row[field];
        if ((value == null || value === '') && !required[name]?.includes(field)) continue;
        row[field] = day(value);
        if (!row[field]) emit('CORE', 'INVALID_DATE', row.path, { field }, 'WARNING');
        else if (['enrollments', 'lessonSessions', 'events'].includes(name) && value !== row[field]) {
          // Student 360 validates ISO business days before matching registrations.
          emit('CORE', 'STUDENT_360_DATE_FORMAT', row.path, { field }, 'WARNING');
        }
      }
      for (const field of ['createdAt', 'updatedAt']) {
        if (typeof row[field]?.toDate === 'function') row[field] = row[field].toDate().toISOString();
      }
      if (row.startDate && row.endDate && row.startDate > row.endDate) emit('CORE', 'INVALID_RANGE', row.path);
      if (row.monthKey != null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(row.monthKey)) {
        emit('CORE', 'INVALID_MONTH', row.path, { field: 'monthKey' });
      }
      return row;
    });
  }
  return data;
}

// Student 360 considers both ends of each enrollment inclusive, even after a class transfer.
export const enrolledOn = (e: Row, date: string) => e.startDate && e.startDate <= date
  && (e.status === 'active' || (e.status === 'closed' && e.endDate)) && (!e.endDate || date <= e.endDate);

// The importer attached an enrollmentId to a regular mark only for a unique student/class/day match.
// A later edit can invalidate that historical link for Student 360. Keep it visible for review.
function historicalClassDrift(entry: Row, lesson: Row, mark: Row) {
  return mark.attendanceType === 'regular' && mark.enrollmentId === entry.id && entry.source === 'migration'
    && mark.migrationBatchId && mark.migrationBatchId === lesson.migrationBatchId
    && Date.parse(entry.updatedAt) > Math.max(Date.parse(mark.updatedAt), Date.parse(lesson.updatedAt));
}

export function auditCore(data: Data, today: string, emit: Emit) {
  const students = new Map(data.students.map(s => [s.id, s]));
  const classes = new Set(data.classes.map(c => c.id));
  const roster = groupBy(data.enrollments, e => e.studentId);
  for (const [studentId, entries] of roster) {
    const student = students.get(studentId);
    for (const [i, entry] of entries.entries()) {
      if (!student || !classes.has(entry.classId)) emit('CORE', 'ORPHAN_ENROLLMENT', entry.path);
      if (entry.status === 'active' && student?.status === 'inactive') emit('CORE', 'INACTIVE_OPEN_ENROLLMENT', entry.path);
      if (!['active', 'closed'].includes(entry.status) || (entry.status === 'closed' && !entry.endDate)) {
        emit('CORE', 'INVALID_ENROLLMENT', entry.path);
      }
      for (const other of entries.slice(0, i)) {
        if (entry.startDate && other.startDate && entry.startDate <= (other.endDate || '9999-12-31')
          && other.startDate <= (entry.endDate || '9999-12-31')) {
          emit('CORE', 'OVERLAPPING_ENROLLMENTS', entry.path, { related: other.path });
        }
      }
    }
  }
  for (const student of data.students) {
    if (student.status !== 'active' || student.startDate > today) continue;
    const current = (roster.get(student.id) || []).filter(e => enrolledOn(e, today));
    if (current.length !== 1 || current[0].classId !== student.currentClassId || current[0].status !== 'active') {
      emit('CORE', 'ROSTER_MISMATCH', student.path, { field: 'currentClassId', related: current[0]?.path }, 'WARNING');
    }
  }
  const lessons = new Map(data.lessonSessions.map(l => [l.id, l]));
  const seen = new Map<string, string>();
  for (const lesson of lessons.values()) {
    if (lesson.status === 'voided' || !lesson.classId || !lesson.businessDate || !lesson.startTime) continue;
    const key = [lesson.classId, lesson.businessDate, lesson.startTime].join('|');
    if (seen.has(key)) emit('CORE', 'DUPLICATE_LESSON', lesson.path, { related: seen.get(key) });
    else seen.set(key, lesson.path);
  }
  function check360(path: string, studentId: string, classId: string, date: string, mark?: Row, lesson?: Row) {
    const entries = roster.get(studentId) || [];
    const matches = entries.filter(e => enrolledOn(e, date));
    const current = matches[0];
    if (!students.has(studentId)) {
      emit('CORE', 'STUDENT_360_ROSTER_MISMATCH', path, { field: 'studentId' });
      return;
    }
    if (matches.length !== 1) {
      emit('CORE', 'STUDENT_360_ROSTER_MISMATCH', path, { related: current?.path, field: 'enrollments', expected: 1, actual: matches.length });
      return;
    }
    if (current.classId === classId) return;
    const details = { related: current.path, field: 'classId', expected: current.classId, actual: classId };
    if (mark && lesson && classes.has(classId) && classes.has(current.classId) && historicalClassDrift(current, lesson, mark)) {
      emit('CORE', 'STUDENT_360_HISTORICAL_CLASS_DRIFT', path, details, 'WARNING');
      return;
    }
    // A transfer explains the other class, but does not extend either enrollment.
    const transfer = mark && entries.some(e => e.classId === classId && (
      (e.source === 'transfer' && e.previousEnrollmentId === current.id && e.startDate > date)
      || (current.source === 'transfer' && current.previousEnrollmentId === e.id && e.endDate && e.endDate < date)
    ));
    emit('CORE', transfer ? 'STUDENT_360_TRANSFER_DATE_MISMATCH' : 'STUDENT_360_ROSTER_MISMATCH', path, details);
  }
  for (const event of data.events) check360(event.path, event.path.split('/')[1], event.classId, event.date);
  for (const mark of data.attendance) {
    const lesson = lessons.get(mark.path.split('/')[1]);
    if (!lesson || mark.studentId !== mark.id || !students.has(mark.studentId)) {
      emit('CORE', 'INVALID_ATTENDANCE_LINK', mark.path);
    } else if (!['planned', 'voided'].includes(lesson.status) && mark.attendanceType !== 'extra') {
      check360(mark.path, mark.studentId, lesson.classId, lesson.businessDate, mark, lesson);
    }
  }
}
