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
  periodId: string;
  studentName: string;
  className: string;
  periodStart: string;
  periodEndExclusive: string;
  tuitionMonth: number;
  tuitionYear: number;
  amountDue: number;
  collected: number;
  refunded: number;
  overpayment: number;
  balance: number;
  status: 'upcoming' | 'unpaid' | 'partial' | 'paid' | 'overdue' | 'waived' | 'cancelled' | 'reviewRequired';
  overdue: boolean;
  historyNeedsReview: boolean;
  requiresReview: boolean;
  outsideEnrollment: boolean;
};

export type TuitionAsOfReport = {
  rows: TuitionAsOfRow[];
  totalDue: number;
  totalCollected: number;
  actualReceived: number;
  totalOverpayment: number;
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

// `paidDate` is the canonical Firestore field. `date` remains the UI/legacy
// alias so imported snapshots and existing Payment objects continue to work.
const paymentDate = (payment: Payment): string => isoDate((payment as Payment & { paidDate?: string }).paidDate || payment.date || '');

export type TuitionStudentSummary = {
  hasMonthlyModel: boolean;
  status: 'paid' | 'due' | 'overdue' | 'needs_review' | 'not_due';
  outstanding: number;
  due: number;
  overdue: number;
  overpayment: number;
  review: number;
  rows: TuitionAsOfRow[];
};

export function summarizeTuitionRows(studentId: string, rows: TuitionAsOfRow[], hasMonthlyModel: boolean): TuitionStudentSummary {
  const scoped = rows.filter(row => row.studentId === studentId);
  const activeRows = scoped.filter(row => row.status !== 'cancelled');
  const review = activeRows.filter(row => row.requiresReview || row.outsideEnrollment);
  const collectible = activeRows.filter(row => !row.requiresReview && !row.outsideEnrollment);
  const outstanding = collectible.reduce((sum, row) => sum + row.balance, 0);
  const due = collectible.filter(row => row.status === 'unpaid' || row.status === 'partial').reduce((sum, row) => sum + row.balance, 0);
  const overdue = collectible.filter(row => row.status === 'overdue').reduce((sum, row) => sum + row.balance, 0);
  const overpayment = activeRows.reduce((sum, row) => sum + row.overpayment, 0);
  const status: TuitionStudentSummary['status'] = !hasMonthlyModel
    ? 'not_due'
    : review.length > 0
      ? 'needs_review'
      : overdue > 0
        ? 'overdue'
        : outstanding > 0
          ? 'due'
          : collectible.length > 0
            ? 'paid'
            : 'not_due';
  return { hasMonthlyModel, status, outstanding, due, overdue, overpayment, review: review.reduce((sum, row) => sum + row.balance, 0), rows: scoped };
}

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
  const paymentById = new Map(args.payments.map(payment => [payment.id, payment]));
  const paidByPeriod = new Map<string, number>();
  const refundedByPeriod = new Map<string, number>();
  for (const payment of args.payments) {
    const paidDate = paymentDate(payment);
    if (!payment.tuitionPeriodId || !confirmed(payment.status) || !paidDate || paidDate > asOf) continue;
    const k = periodKey(payment.studentId, payment.tuitionPeriodId);
    paidByPeriod.set(k, (paidByPeriod.get(k) || 0) + Math.max(0, Number(payment.amount) || 0));
  }
  for (const expense of args.expenses) {
    const expenseDate = isoDate(expense.date);
    const type = String(expense.sourceType || '').toLowerCase();
    if (!confirmed(expense.status) || !type.includes('tuition_refund') || !expenseDate || expenseDate > asOf) continue;
    const payment = paymentById.get(String(expense.linkedPaymentId || ''));
    const pid = String((expense as Expense & { tuitionPeriodId?: string }).tuitionPeriodId || payment?.tuitionPeriodId || '');
    const sid = String(payment?.studentId || (expense as Expense & { studentId?: string }).studentId || '');
    const k = periodKey(sid, pid);
    refundedByPeriod.set(k, (refundedByPeriod.get(k) || 0) + (type.includes('reversal') ? -1 : 1) * Math.abs(Number(expense.amount) || 0));
  }

  const rows = args.periods
    .filter(period => isoDate(period.periodStart) && isoDate(period.periodStart) <= asOf)
    .map(period => {
      const start = isoDate(period.periodStart);
      const businessMonth = getTuitionPeriodMonth(period);
      const student = studentById.get(period.studentId);
      const enrollmentStart = isoDate(student?.startDate);
      const enrollmentEnd = isoDate(student?.endDate);
      // Frozen monthly billing wins over compatibility metadata from old cycles.
      const initialDue = Number(period.originalAmountDue ?? period.amountDue ?? 0);
      const periodAdjustments = period.adjustments || [];
      const adjustments = periodAdjustments.filter(item => confirmed(item.status) && Boolean(isoDate(item.effectiveDate)) && isoDate(item.effectiveDate) <= asOf);
      const amountDue = Math.max(0, initialDue + adjustments.reduce((sum, item) => sum + Number(item.amountDelta || 0), 0));
      const key = periodKey(period.studentId, period.id);
      const paid = paidByPeriod.get(key) || 0;
      const refunded = Math.max(0, refundedByPeriod.get(key) || 0);
      const className = period.className || period.classId || '';
      const confirmedNoCollection = amountDue <= 0;
      const outsideEnrollment = !confirmedNoCollection && Boolean((enrollmentStart && start < enrollmentStart) || (enrollmentEnd && start > enrollmentEnd));
      const historyNeedsReview = Boolean((period.adjustmentReason && !periodAdjustments.length) || periodAdjustments.some(item => confirmed(item.status) && !isoDate(item.effectiveDate)));
      const requiresReview = !confirmedNoCollection && (historyNeedsReview || period.status === 'reviewRequired' || outsideEnrollment || Boolean(enrollmentStart && start < enrollmentStart)
        || Boolean(enrollmentEnd && enrollmentEnd < isoDate(period.periodEndExclusive)));
      const balance = Math.max(0, amountDue - paid + refunded);
      const overpayment = Math.max(0, paid - refunded - amountDue);
      const status: TuitionAsOfRow['status'] = period.status === 'cancelled' ? 'cancelled'
        : amountDue <= 0 ? 'waived'
          : requiresReview ? 'reviewRequired'
            : asOf < start ? 'upcoming'
              : balance <= 0 ? 'paid'
                : isoDate(period.dueDate || period.periodEndExclusive) <= asOf ? 'overdue'
                  : paid - refunded > 0 ? 'partial' : 'unpaid';
      return {
        studentId: period.studentId,
        periodId: period.id,
        studentName: studentById.get(period.studentId)?.name || period.studentId,
        className,
        periodStart: start,
        periodEndExclusive: isoDate(period.periodEndExclusive),
        tuitionMonth: businessMonth?.m || 0,
        tuitionYear: businessMonth?.y || 0,
        amountDue,
        collected: paid,
        refunded,
        overpayment,
        balance,
        status,
        overdue: status === 'overdue',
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

  const collectibleRows = rows.filter(row => row.status !== 'cancelled' && !row.requiresReview && !row.outsideEnrollment);
  const reviewRows = rows.filter(row => row.status !== 'cancelled' && (row.requiresReview || row.outsideEnrollment));
  const actualReceived = args.payments
    .filter(payment => {
      const paidDate = paymentDate(payment);
      return confirmed(payment.status) && Boolean(paidDate) && paidDate <= asOf;
    })
    .reduce((sum, payment) => sum + Math.max(0, Number(payment.amount) || 0), 0);
  return {
    rows,
    totalDue: collectibleRows.reduce((sum, row) => sum + row.amountDue, 0),
    totalCollected: collectibleRows.reduce((sum, row) => sum + row.collected - row.refunded, 0),
    actualReceived,
    totalOverpayment: collectibleRows.reduce((sum, row) => sum + row.overpayment, 0),
    totalBalance: collectibleRows.reduce((sum, row) => sum + row.balance, 0),
    overdueBalance: collectibleRows.filter(row => row.overdue).reduce((sum, row) => sum + row.balance, 0),
    reviewBalance: reviewRows.reduce((sum, row) => sum + row.balance, 0),
    reviewPeriodCount: reviewRows.length,
    studentsWithoutAgreement,
    periodsNeedingHistoryReview: rows.filter(row => row.historyNeedsReview).length,
  };
}
