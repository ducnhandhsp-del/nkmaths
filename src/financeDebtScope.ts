import periodState from '../functions/src/finance/tuitionPeriodState';
import { buildTuitionAsOfReport, type TuitionAsOfRow } from './monthlyTuitionReporting';
import type { Expense, Payment, Student, TuitionAgreementRecord } from './types';
const businessDateFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Saigon', year: 'numeric', month: '2-digit', day: '2-digit' });

/** One scope for table, counts, KPIs and exports. Monthly periods only. */
export function buildFinanceDebtScope(args: {
  month: string;
  today?: string;
  students: Student[];
  agreements: TuitionAgreementRecord[];
  periods: Parameters<typeof buildTuitionAsOfReport>[0]['periods'];
  payments: Payment[];
  expenses: Expense[];
}) {
  const today = args.today || periodState.tuitionDay();
  const [month, year] = args.month.split('/').map(Number);
  const lastDay = month && year ? new Date(year, month, 0).getDate() : 0;
  const endOfMonth = month && year ? `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}` : today;
  const asOfDate = endOfMonth < today ? endOfMonth : today;
  // Current documents cannot prove a pre-edit historical value without revisions.
  // Keep those records visible as review rather than report today's value as history.
  const businessDate = (value?: string) => {
    if (!value) return '';
    const parsed = new Date(value);
    if (!Number.isFinite(parsed.getTime())) return '';
    const parts = businessDateFormatter.formatToParts(parsed);
    return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-');
  };
  const changedAfter = (item: { version?: number; updatedAt?: string; createdAt?: string }) =>
    Boolean(item.createdAt && businessDate(item.createdAt) > asOfDate)
    || Number(item.version || 1) > 1 && (!businessDate(item.updatedAt) || businessDate(item.updatedAt) > asOfDate);
  const historicalReview = new Set<string>();
  if (asOfDate < today) {
    for (const period of args.periods) if (changedAfter(period)) historicalReview.add(`${period.studentId}/${period.id}`);
    for (const payment of args.payments) if (payment.tuitionPeriodId && changedAfter(payment)) historicalReview.add(`${payment.studentId}/${payment.tuitionPeriodId}`);
    const paymentsById = new Map(args.payments.map(payment => [payment.id, payment]));
    for (const expense of args.expenses) {
      const payment = paymentsById.get(String(expense.linkedPaymentId || ''));
      if (payment?.tuitionPeriodId && changedAfter(expense)) historicalReview.add(`${payment.studentId}/${payment.tuitionPeriodId}`);
    }
  }
  const historicalPeriods = args.periods.map(period => historicalReview.has(`${period.studentId}/${period.id}`)
    ? { ...period, status: 'reviewRequired' as const } : period);
  const selectedPeriods = !args.month ? historicalPeriods : historicalPeriods.filter(period => {
    const start = periodState.tuitionDate(period.periodStart);
    return Number(start.slice(5, 7)) === month && Number(start.slice(0, 4)) === year;
  });
  const report = buildTuitionAsOfReport({ ...args, periods: selectedPeriods, asOfDate });
  const { rows } = report;
  const rowsByStudent = new Map<string, TuitionAsOfRow[]>();
  for (const row of rows) {
    const group = rowsByStudent.get(row.studentId) || [];
    group.push(row);
    rowsByStudent.set(row.studentId, group);
  }
  const liveReport = !args.month && asOfDate === today ? report : buildTuitionAsOfReport({ ...args, asOfDate: today });
  const liveByPeriod = new Map(liveReport.rows.map(row => [`${row.studentId}/${row.periodId}`, row]));
  return { asOfDate, rows, rowsByStudent, liveByPeriod, report };
}

export const isCollectibleDebt = (row: TuitionAsOfRow) => !row.requiresReview
  && !row.outsideEnrollment && row.balance > 0
  && ['unpaid', 'partial', 'overdue'].includes(row.status);

/** Student profile and end-of-month notices always show live debt, independent of the attendance month. */
export function studentDebt(student: Student, args: Omit<Parameters<typeof buildFinanceDebtScope>[0], 'students' | 'month'>) {
  const periods = args.periods.filter(period => period.studentId === student.id);
  const { report } = buildFinanceDebtScope({ ...args, students: [student], periods, month: '' });
  const openRows = report.rows.filter(isCollectibleDebt).sort((a, b) => a.periodStart.localeCompare(b.periodStart));
  return { periods, report, openRows, totalDue: openRows.reduce((sum, row) => sum + row.balance, 0) };
}

/** Debt UI only: missing setup alone is not evidence of a financial obligation. */
export const hasActionableFinanceReview = (rows: TuitionAsOfRow[]) => rows.some(row =>
  row.status !== 'cancelled' && (
    row.overpayment > 0
    || (row.requiresReview && !row.outsideEnrollment && row.balance > 0 && row.amountDue > 0)
  ));
