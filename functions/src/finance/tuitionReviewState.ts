// Pure contract shared by the callable and admin loader. No Firebase/runtime imports.
import { tuitionDate, tuitionWindow } from './tuitionPeriodState';
type Row = Record<string, any>;
export function tuitionReviewSnapshot(student: Row, periods: Row[], agreements: Row[], payments: Row[]): string {
  const items = (rows: Row[], fields: string[]) => rows.map(item => fields.map(field => item[field] ?? null))
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return JSON.stringify([
    items([student], ['id', 'version', 'status', 'startDate', 'endDate', 'classId']),
    items(periods, ['id', 'version', 'status', 'periodStart', 'periodEndExclusive', 'amountDue', 'amountPaid', 'refundedAmount', 'balance']),
    items(agreements, ['id', 'version', 'status', 'amount', 'effectiveFrom', 'effectiveUntil']),
    items(payments, ['id', 'version', 'status', 'amount', 'tuitionPeriodId', 'tuitionCycleId']),
  ]);
}
export function hasConfirmedTuitionDebt(periods: Row[], today: string, student?: Row, agreements: Row[] = []): boolean {
  return periods.some(period => !['waived', 'cancelled', 'reviewRequired'].includes(String(period.status))
    && !period.reviewRequired && tuitionDate(period.periodStart) <= today
    && !tuitionWindow(period, student, agreements.find(a => a.id === period.agreementId)).needsReview
    && Math.max(0, Number(period.amountDue || 0) - Number(period.amountPaid || 0) + Number(period.refundedAmount || 0)) > 0);
}
export function tuitionReviewIsValid(review: Row | undefined, snapshotKey: string, periods: Row[], today: string, student?: Row, agreements?: Row[]): boolean {
  return review?.status === 'checked' && review.snapshotKey === snapshotKey && !hasConfirmedTuitionDebt(periods, today, student, agreements);
}
export default { tuitionReviewSnapshot, tuitionReviewIsValid, hasConfirmedTuitionDebt };
