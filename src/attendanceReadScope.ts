import type { Student, Payment } from './types';
import { parseDMY } from './helpers';
import { classIdOf, getClassSessionTarget, hasLegacyTuitionEvidence } from './measures';

// Monthly debt comes from tuition periods. Legacy receipts can still require
// attendance across classes, including transfers and earlier reporting dates.
export function summaryLessonIds(
  logs: any[], students: Student[], classes: any[], periods: {studentId: string}[], payments: Payment[],
) {
  const monthly = new Set(periods.map(p => p.studentId));
  const ranges = students.filter(s => !monthly.has(s.id) && hasLegacyTuitionEvidence(s.id, payments)
    && getClassSessionTarget(classes.find(c => classIdOf(c) === String(s.classId || '').trim())) > 0)
    .map(s => ({ start: parseDMY(s.startDate) || 0, end: parseDMY(s.endDate) || Infinity }));
  const ids = new Set<string>();
  for (const log of logs) {
    if (!log.deferredAttendance) continue;
    const ts = parseDMY(log.rawDate || log.date);
    if (!log.summaryVerified || !ts || ranges.some(r => ts >= r.start && ts <= r.end)) ids.add(log.id);
  }
  return ids;
}
