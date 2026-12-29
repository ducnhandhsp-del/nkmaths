import { HttpsError } from 'firebase-functions/v2/https';

export function invalidInput(field: string): never {
  throw new HttpsError('invalid-argument', field + ' không hợp lệ.');
}

export function documentKey(value: unknown, field: string): string {
  if (typeof value !== 'string') return invalidInput(field);
  const id = value.trim();
  if (!id || /[/\u0000-\u001f]/.test(id) || id === '.' || id === '..' || /^__.*__$/.test(id)
    || Buffer.byteLength(id) > 1500) return invalidInput(field);
  return id;
}

// Keep the calendar day sent by the app, including for legacy ISO timestamps.
export function businessDay(value: unknown): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  const iso = /^(\d{4}-\d{2}-\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?)?$/.exec(raw);
  const day = dmy ? [dmy[3], dmy[2].padStart(2, '0'), dmy[1].padStart(2, '0')].join('-') : iso?.[1];
  if (!day) return invalidInput('Ngày nghiệp vụ');
  const millis = Date.parse(day + 'T00:00:00Z');
  if (!Number.isFinite(millis) || new Date(millis).toISOString().slice(0, 10) !== day) return invalidInput('Ngày nghiệp vụ');
  return day;
}

export function numericInput(value: unknown, field: string): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^[+-]?\d+(?:\.\d+)?$/.test(value.trim()) && Number.isFinite(Number(value))) return Number(value);
  return invalidInput(field);
}

export function vnd(value: unknown, allowZero = false): number {
  const n = numericInput(value, 'Số tiền');
  if (!Number.isSafeInteger(n) || n < (allowZero ? 0 : 1)) return invalidInput('Số tiền VND');
  return n;
}

export function localTime(value: unknown): string {
  if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.trim())) return invalidInput('Giờ');
  return value.trim();
}

// The bridges also send legacy aliases. Validate known fields without dropping
// extra form data or rewriting the payload used by the replay check.
export function checkWriteFields(payload: Record<string, unknown>): void {
  for (const field of ['id', 'studentId', 'teacherId', 'classId', 'currentClassId', 'targetClassId', 'targetId',
    'scheduleOccurrenceId', 'lessonId', 'lessonSessionId', 'maBuoi', 'assessmentId', 'agreementId',
    'tuitionPeriodId', 'tuitionCycleId', 'paymentId', 'adjustmentId']) {
    const value = payload[field];
    if (value != null && value !== '') documentKey(value, field);
  }
  for (const field of ['name', 'title', 'phone', 'parentPhone', 'studentPhone', 'dob', 'reason', 'method',
    'note', 'status', 'category', 'decision', 'monthKey', 'notBefore', 'studentCode', 'teacherCode', 'classCode']) {
    if (payload[field] != null && typeof payload[field] !== 'string') invalidInput(field);
  }
  for (const field of ['settleActualFee', 'transferOpenTuition', 'finalize']) {
    if (payload[field] != null && typeof payload[field] !== 'boolean') invalidInput(field);
  }
}
