import type { Expense, Payment, Student, TuitionAgreementRecord, TuitionPeriodRecord } from './types';
import { getTuitionPeriodMonth } from './monthlyTuition';

export type TuitionAsOfAdjustment = { amountDelta?: number; effectiveDate?: string; status?: string; type?: string };
export type TuitionAsOfPeriod = TuitionPeriodRecord & {
  originalAmountDue?: number;
  adjustmentReason?: string;
  adjustments?: TuitionAsOfAdjustment[];
};

export type TuitionAsOfRow = {
  studentId: string;
  studentName: string;
  className: string;
  periodStart: string;
  periodEndExclusive: string;
  tuitionMonth: number;
  tuitionYear: number;
  amountDue: number;
  collected: number;
  refunded: number;
  balance: number;
  overdue: boolean;
  historyNeedsReview: boolean;
  requiresReview: boolean;
  outsideEnrollment: boolean;
};

export type TuitionAsOfReport = {
  rows: TuitionAsOfRow[];
  totalDue: number;
  totalCollected: number;
  totalBalance: number;
  overdueBalance: number;
  reviewBalance: number;
  reviewPeriodCount: number;
  studentsWithoutAgreement: Student[];
  periodsNeedingHistoryReview: number;
};

const isoDate = (value: unknown): string => {
  const raw = String(value ?? '').trim();
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(raw)?.[1];
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  const date = iso || (dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : '');
  if (!date) return '';
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : '';
};

const confirmed = (status: unknown) => !status || ['confirmed', 'active', 'paid', 'đã thu', 'đã chi'].includes(String(status).trim().toLocaleLowerCase('vi'));

export function buildTuitionAsOfReport(args: {
  asOfDate: string;
  students: Student[];
  agreements: TuitionAgreementRecord[];
  periods: TuitionAsOfPeriod[];
  payments: Payment[];
  expenses: Expense[];
}): TuitionAsOfReport {
  const asOf = isoDate(args.asOfDate);
  const studentById = new Map(args.students.map(student => [student.id, student]));
  const periodKey = (studentId: unknown, periodId: unknown) => `${String(studentId ?? '')}/${String(periodId ?? '')}`;
  const paymentsByPeriod = new Map<string, Payment[]>();
  for (const payment of args.payments) {
    const paidDate = isoDate(payment.date || '');
    if (!payment.tuitionPeriodId || !confirmed(payment.status) || !paidDate || paidDate > asOf) continue;
    const key = periodKey(payment.studentId, payment.tuitionPeriodId);
    const rows = paymentsByPeriod.get(key) || [];
    rows.push(payment);
    paymentsByPeriod.set(key, rows);
  }
  const paymentById = new Map(args.payments.map(payment => [payment.id, payment]));
  const refundsByPeriod = new Map<string, number>();
  for (const expense of args.expenses) {
    const expenseDate = isoDate(expense.date);
    if (!confirmed(expense.status) || !String(expense.sourceType || '').toLowerCase().includes('tuition_refund') || !expenseDate || expenseDate > asOf) continue;
    const sourcePaymentId = String(expense.linkedPaymentId || '');
    const payment = paymentById.get(sourcePaymentId);
    const periodId = String((expense as Expense & { tuitionPeriodId?: string }).tuitionPeriodId || payment?.tuitionPeriodId || '');
    const studentId = String(payment?.studentId || (expense as Expense & { studentId?: string }).studentId || '');
    if (periodId && studentId) {
      const direction = String(expense.sourceType).includes('reversal') ? -1 : 1;
      const key = periodKey(studentId, periodId);
      refundsByPeriod.set(key, (refundsByPeriod.get(key) || 0) + direction * Math.abs(Number(expense.amount) || 0));
    }
  }

  const rows = args.periods
    .filter(period => period.status !== 'cancelled' && isoDate(period.periodStart) && isoDate(period.periodStart) <= asOf)
    .map(period => {
      const start = isoDate(period.periodStart);
      const businessMonth = getTuitionPeriodMonth(period);
      const student = studentById.get(period.studentId);
      const enrollmentStart = isoDate(student?.startDate);
      const enrollmentEnd = isoDate(student?.endDate);
      const initialDue = Number(period.originalAmountDue ?? period.amountDue ?? 0);
      const periodAdjustments = period.adjustments || [];
      const adjustments = periodAdjustments.filter(item => confirmed(item.status) && Boolean(isoDate(item.effectiveDate)) && isoDate(item.effectiveDate) <= asOf);
      const amountDue = Math.max(0, initialDue + adjustments.reduce((sum, item) => sum + Number(item.amountDelta || 0), 0));
      const key = periodKey(period.studentId, period.id);
      const paid = (paymentsByPeriod.get(key) || []).reduce((sum, payment) => sum + Math.max(0, Number(payment.amount) || 0), 0);
      const refunded = Math.max(0, refundsByPeriod.get(key) || 0);
      const className = period.className || period.classId || '';
      const outsideEnrollment = Boolean((enrollmentStart && start < enrollmentStart) || (enrollmentEnd && start > enrollmentEnd));
      const historyNeedsReview = Boolean((period.adjustmentReason && !periodAdjustments.length) || periodAdjustments.some(item => confirmed(item.status) && !isoDate(item.effectiveDate)));
      const requiresReview = historyNeedsReview || period.status === 'reviewRequired' || outsideEnrollment || Boolean(enrollmentStart && start < enrollmentStart)
        || Boolean(enrollmentEnd && enrollmentEnd < isoDate(period.periodEndExclusive));
      const balance = Math.max(0, amountDue - paid + refunded);
      return {
        studentId: period.studentId,
        studentName: studentById.get(period.studentId)?.name || period.studentId,
        className,
        periodStart: start,
        periodEndExclusive: isoDate(period.periodEndExclusive),
        tuitionMonth: businessMonth?.m || 0,
        tuitionYear: businessMonth?.y || 0,
        amountDue,
        collected: paid,
        refunded,
        balance,
        overdue: !requiresReview && !outsideEnrollment && Boolean(isoDate(period.periodEndExclusive) && asOf >= isoDate(period.periodEndExclusive) && balance > 0),
        historyNeedsReview,
        requiresReview,
        outsideEnrollment,
      };
    });

  const studentsWithoutAgreement = args.students.filter(student => {
    if (student.status !== 'active' || (isoDate(student.startDate) && isoDate(student.startDate) > asOf) || (isoDate(student.endDate) && isoDate(student.endDate) < asOf)) return false;
    return !args.agreements.some(agreement => agreement.studentId === student.id
      && Boolean(isoDate(agreement.effectiveFrom)) && isoDate(agreement.effectiveFrom) <= asOf
      && (!isoDate(agreement.effectiveUntil) || isoDate(agreement.effectiveUntil) > asOf));
  });

  const collectibleRows = rows.filter(row => !row.requiresReview && !row.outsideEnrollment);
  const reviewRows = rows.filter(row => row.requiresReview || row.outsideEnrollment);
  return {
    rows,
    totalDue: collectibleRows.reduce((sum, row) => sum + row.amountDue, 0),
    totalCollected: collectibleRows.reduce((sum, row) => sum + row.collected - row.refunded, 0),
    totalBalance: collectibleRows.reduce((sum, row) => sum + row.balance, 0),
    overdueBalance: collectibleRows.filter(row => row.overdue).reduce((sum, row) => sum + row.balance, 0),
    reviewBalance: reviewRows.reduce((sum, row) => sum + row.balance, 0),
    reviewPeriodCount: reviewRows.length,
    studentsWithoutAgreement,
    periodsNeedingHistoryReview: rows.filter(row => row.historyNeedsReview).length,
  };
}
