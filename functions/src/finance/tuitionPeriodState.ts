// Pure rules used by the callable, account review and browser reports.
type Period = {
  periodStart?: unknown; periodEndExclusive?: unknown; dueDate?: unknown;
  status?: unknown; reviewRequired?: unknown;
};
const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
export const tuitionDay = (instant = new Date()) => calendar.format(instant);

export function tuitionDate(value: unknown): string {
  const raw = String(value ?? '').trim();
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  const iso = dmy ? [dmy[3], dmy[2].padStart(2, '0'), dmy[1].padStart(2, '0')].join('-')
    : /^(\d{4}-\d{2}-\d{2})(?:T.+)?$/.exec(raw)?.[1];
  if (!iso || (!dmy && !Number.isFinite(Date.parse(raw)))) return '';
  const date = new Date(iso + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : '';
}

export function tuitionWindow(period: Period, student?: { startDate?: unknown; endDate?: unknown },
  agreement?: { effectiveFrom?: unknown; effectiveUntil?: unknown }) {
  const start = tuitionDate(period.periodStart);
  const end = tuitionDate(period.periodEndExclusive);
  const entered = tuitionDate(student?.startDate);
  const left = tuitionDate(student?.endDate);
  const from = tuitionDate(agreement?.effectiveFrom);
  const until = tuitionDate(agreement?.effectiveUntil);
  const outsideEnrollment = Boolean((entered && start < entered) || (left && start >= left));
  // Closing an agreement does not cancel a period already started (e.g. resume).
  const needsReview = outsideEnrollment || !start || Boolean(
    (period.periodEndExclusive && (!end || end <= start)) || (left && end > left)
    || (from && start < from) || (until && start >= until)
    || (student?.startDate && !entered) || (student?.endDate && !left)
  );
  return { outsideEnrollment, needsReview };
}

export function tuitionStatus(period: Period, today: string, due: number, netPaid: number,
  review = period.status === 'reviewRequired' || period.reviewRequired === true):
  'cancelled' | 'waived' | 'reviewRequired' | 'paid' | 'upcoming' | 'overdue' | 'partial' | 'unpaid' {
  if (period.status === 'cancelled') return 'cancelled';
  if (due <= 0) return 'waived';
  if (review) return 'reviewRequired';
  if (netPaid >= due) return 'paid';
  if (today < tuitionDate(period.periodStart)) return 'upcoming';
  const end = tuitionDate(period.periodEndExclusive || period.dueDate);
  if (end && today >= end) return 'overdue';
  return netPaid > 0 ? 'partial' : 'unpaid';
}

export default { tuitionDate, tuitionDay, tuitionStatus, tuitionWindow };
