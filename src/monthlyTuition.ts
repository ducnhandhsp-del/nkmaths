export type TuitionAgreement = {
  rateScope?: 'class' | 'student';
  rateSource?: string;
  classId?: string;
  id: string;
  studentId: string;
  enrollmentId?: string;
  amount: number;
  label: string;
  effectiveFrom: string;
  effectiveUntil?: string;
  anchorDay: number;
  status: 'active' | 'closed';
  version: number;
};

export type TuitionPeriod = {
  id: string;
  studentId: string;
  agreementId: string;
  periodStart: string;
  periodEndExclusive: string;
  tuitionMonth?: number;
  tuitionYear?: number;
  dueDate: string;
  amountDue: number;
  amountPaid: number;
  refundedAmount: number;
  balance: number;
  status: 'upcoming' | 'unpaid' | 'partial' | 'paid' | 'overdue' | 'waived' | 'cancelled' | 'reviewRequired';
  classId?: string;
  className?: string;
  version: number;
};

export function normalizeBusinessDate(value: unknown): string {
  const raw = String(value ?? '').trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (iso) return raw;
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  return dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : '';
}

export function addMonthsAtAnchor(anchorDate: string, monthOffset: number): string {
  const iso = normalizeBusinessDate(anchorDate);
  if (!iso || !Number.isInteger(monthOffset)) return '';
  const [year, month, day] = iso.split('-').map(Number);
  const targetMonth = month - 1 + monthOffset;
  const first = new Date(Date.UTC(year, targetMonth, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const result = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(day, lastDay)));
  return `${result.getUTCFullYear()}-${String(result.getUTCMonth() + 1).padStart(2, '0')}-${String(result.getUTCDate()).padStart(2, '0')}`;
}

export function periodIdFromStart(periodStart: string): string {
  return `period-${normalizeBusinessDate(periodStart)}`;
}

export function agreementPeriodAt(agreement: TuitionAgreement, date: string): { start: string; endExclusive: string; ordinal: number } | null {
  const effective = normalizeBusinessDate(agreement.effectiveFrom);
  const target = normalizeBusinessDate(date);
  if (!effective || !target || target < effective) return null;
  const anchorDay = Number(agreement.anchorDay) || Number(effective.slice(-2));
  const [startYear, startMonth] = effective.split('-').map(Number);
  const [targetYear, targetMonth] = target.split('-').map(Number);
  let monthOffset = (targetYear - startYear) * 12 + targetMonth - startMonth;
  const anchoredDate = (offset: number) => {
    const first = new Date(Date.UTC(startYear, startMonth - 1 + offset, 1));
    const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    const day = Math.min(anchorDay, lastDay);
    return `${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  };
  while (monthOffset > 0 && anchoredDate(monthOffset) > target) monthOffset -= 1;
  const start = monthOffset === 0 ? effective : anchoredDate(monthOffset);
  const endExclusive = anchoredDate(monthOffset + 1);
  if (target < start || target >= endExclusive) return null;
  return { start, endExclusive, ordinal: monthOffset + 1 };
}

export function formatBusinessDate(value: string): string {
  const iso = normalizeBusinessDate(value);
  if (!iso) return value || '—';
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
}

export function periodLabel(period: Pick<TuitionPeriod, 'periodStart' | 'periodEndExclusive'>): string {
  const end = normalizeBusinessDate(period.periodEndExclusive);
  const previousDay = end ? new Date(Date.parse(`${end}T00:00:00Z`) - 86400000).toISOString().slice(0, 10) : '';
  return `${formatBusinessDate(period.periodStart)}–${formatBusinessDate(previousDay)}`;
}

/** Business month follows the inclusive last service date. */
export function getTuitionPeriodMonth(period: Pick<TuitionPeriod, 'periodEndExclusive'> & { tuitionMonth?: number; tuitionYear?: number }): { m: number; y: number } | null {
  const storedMonth = Number(period.tuitionMonth);
  const storedYear = Number(period.tuitionYear);
  if (Number.isInteger(storedMonth) && storedMonth >= 1 && storedMonth <= 12 && Number.isInteger(storedYear) && storedYear >= 2000 && storedYear <= 2200) {
    return { m: storedMonth, y: storedYear };
  }
  const end = normalizeBusinessDate(period.periodEndExclusive);
  if (!end) return null;
  const lastServiceDate = new Date(`${end}T00:00:00Z`);
  if (!Number.isFinite(lastServiceDate.getTime())) return null;
  lastServiceDate.setUTCDate(lastServiceDate.getUTCDate() - 1);
  return { m: lastServiceDate.getUTCMonth() + 1, y: lastServiceDate.getUTCFullYear() };
}

export function getTuitionPeriodStatus(period: TuitionPeriod, asOf = new Date()): TuitionPeriod['status'] {
  if (period.status === 'cancelled' || period.status === 'waived' || period.status === 'reviewRequired') return period.status;
  const balance = Math.max(0, Number(period.amountDue || 0) - Number(period.amountPaid || 0) + Number(period.refundedAmount || 0));
  const today = `${asOf.getFullYear()}-${String(asOf.getMonth() + 1).padStart(2, '0')}-${String(asOf.getDate()).padStart(2, '0')}`;
  if (Number(period.amountDue) <= 0) return 'waived';
  if (balance <= 0) return 'paid';
  if (today < normalizeBusinessDate(period.periodStart)) return 'upcoming';
  if (today >= normalizeBusinessDate(period.periodEndExclusive)) return 'overdue';
  return Number(period.amountPaid || 0) > 0 ? 'partial' : 'unpaid';
}

export function referenceAttendanceCount(
  period: TuitionPeriod,
  logs: Array<{ date?: string; rawDate?: string; attendanceList?: Array<{ maHS?: string; trangThai?: string }> }>,
  studentId: string,
): { present: number; absent: number; excused: number } {
  const result = { present: 0, absent: 0, excused: 0 };
  const from = normalizeBusinessDate(period.periodStart);
  const until = normalizeBusinessDate(period.periodEndExclusive);
  for (const log of logs) {
    const date = normalizeBusinessDate(log.rawDate || log.date);
    if (!date || date < from || date >= until) continue;
    const attendance = (log.attendanceList || []).find(item => String(item.maHS || '') === studentId);
    if (!attendance) continue;
    if (attendance.trangThai === 'Có mặt') result.present += 1;
    else if (attendance.trangThai === 'Vắng') result.absent += 1;
    else if (attendance.trangThai === 'Có phép') result.excused += 1;
  }
  return result;
}
