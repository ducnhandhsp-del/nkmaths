import { createHash } from 'node:crypto';

export const RENTAL_CONTRACT_VERSION = 'rental-firebase-v1' as const;
export const RENTAL_CALCULATION_VERSION = 'rental-calendar-month-v1' as const;
export const RENTAL_ROOM_NAME = 'Phòng học' as const;

export type RentalPaymentStatus = 'confirmed' | 'voided';
export type RentalPeriodStatus = 'unpaid' | 'paid' | 'overdue';
export type RentalSlotStatus = 'active' | 'inactive' | 'ended';

export type RentalScheduleRule = {
  id: string;
  version: number;
  weekday: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  startTime: string;
  endTime: string;
  activeFrom: string;
  activeTo?: string;
};

export type RentalSlotCore = {
  id: string;
  version: number;
  name: string;
  startDate: string;
  endDate: string;
  unitPrice: number;
  status: RentalSlotStatus;
};

export type FrozenRentalPeriod = {
  startDate: string;
  endDate: string;
  dueDate: string;
  plannedSessions: number;
  billableSessions: number;
  unitPrice: number;
  amountDue: number;
  amountPaid: number;
  balance: number;
  status: RentalPeriodStatus;
  paymentId?: string;
  sourceFingerprint: string;
};

export type RentalPeriodCalculation = FrozenRentalPeriod & {
  slotId: string;
  slotNameSnapshot: string;
  monthKey: string;
  frozen: boolean;
  calculationVersion: typeof RENTAL_CALCULATION_VERSION;
  occurrences: string[];
};

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_RE = /^(\d{4})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function assertBusinessDate(value: string, field = 'date'): string {
  const match = DATE_RE.exec(value);
  if (!match) throw new Error(`${field} không đúng YYYY-MM-DD.`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new Error(`${field} không hợp lệ.`);
  }
  return value;
}

export function assertMonthKey(value: string): string {
  const match = MONTH_RE.exec(value);
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) throw new Error('monthKey không hợp lệ.');
  return value;
}

export function assertLocalTime(value: string, field = 'time'): string {
  if (!TIME_RE.test(value)) throw new Error(`${field} không đúng HH:mm.`);
  return value;
}

function dateFromKey(value: string): Date {
  assertBusinessDate(value);
  return new Date(`${value}T00:00:00.000Z`);
}

function dateKey(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function addDays(value: string, days: number): string {
  const date = dateFromKey(value);
  date.setUTCDate(date.getUTCDate() + days);
  return dateKey(date);
}

export function monthBounds(monthKey: string): { start: string; end: string } {
  assertMonthKey(monthKey);
  const [year, month] = monthKey.split('-').map(Number);
  return { start: `${monthKey}-01`, end: dateKey(new Date(Date.UTC(year, month, 0))) };
}

function isoWeekday(value: string): 1 | 2 | 3 | 4 | 5 | 6 | 7 {
  const day = dateFromKey(value).getUTCDay();
  return (day === 0 ? 7 : day) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
}

function maxDate(...values: string[]): string {
  return values.reduce((result, value) => value > result ? value : result);
}

function minDate(...values: string[]): string {
  return values.reduce((result, value) => value < result ? value : result);
}

export function validateScheduleRules(rules: RentalScheduleRule[], expectedActiveCount?: 2 | 3): void {
  if (!Array.isArray(rules) || rules.length === 0) throw new Error('Suất thuê cần lịch tuần.');
  for (const rule of rules) {
    if (!Number.isInteger(rule.weekday) || rule.weekday < 1 || rule.weekday > 7) throw new Error('Thứ trong tuần không hợp lệ.');
    assertLocalTime(rule.startTime, 'startTime');
    assertLocalTime(rule.endTime, 'endTime');
    if (rule.startTime >= rule.endTime) throw new Error('Giờ kết thúc phải sau giờ bắt đầu.');
    assertBusinessDate(rule.activeFrom, 'activeFrom');
    if (rule.activeTo) {
      assertBusinessDate(rule.activeTo, 'activeTo');
      if (rule.activeTo < rule.activeFrom) throw new Error('Khoảng hiệu lực lịch không hợp lệ.');
    }
  }
  if (expectedActiveCount) {
    const activeSegments = rules.filter(rule => !rule.activeTo);
    if (activeSegments.length !== expectedActiveCount) throw new Error(`Suất thuê phải có đúng ${expectedActiveCount} lịch đang hiệu lực.`);
  }
}

export function rulesConflict(left: RentalScheduleRule, right: RentalScheduleRule): boolean {
  if (left.weekday !== right.weekday) return false;
  const leftTo = left.activeTo || '9999-12-31';
  const rightTo = right.activeTo || '9999-12-31';
  if (left.startTime >= right.endTime || right.startTime >= left.endTime) return false;
  const first = maxDate(left.activeFrom, right.activeFrom);
  const last = minDate(leftTo, rightTo);
  if (first > last) return false;
  const daysToOccurrence = (left.weekday - isoWeekday(first) + 7) % 7;
  return addDays(first, daysToOccurrence) <= last;
}

export function findRuleConflict(
  candidateRules: RentalScheduleRule[],
  existing: Array<{ slotId: string; slotName: string; status: RentalSlotStatus; rules: RentalScheduleRule[] }>,
  ignoreSlotId = '',
): { slotId: string; slotName: string; candidateRuleId: string; existingRuleId: string } | null {
  for (const candidate of candidateRules) {
    for (const slot of existing) {
      if (slot.slotId === ignoreSlotId || slot.status === 'ended' || slot.status === 'inactive') continue;
      for (const rule of slot.rules) {
        if (rulesConflict(candidate, rule)) {
          return { slotId: slot.slotId, slotName: slot.slotName, candidateRuleId: candidate.id, existingRuleId: rule.id };
        }
      }
    }
  }
  return null;
}

function sourceFingerprint(slot: RentalSlotCore, rules: RentalScheduleRule[], monthKey: string): string {
  const normalized = {
    calculationVersion: RENTAL_CALCULATION_VERSION,
    monthKey,
    slot: { id: slot.id, version: slot.version, startDate: slot.startDate, endDate: slot.endDate, unitPrice: slot.unitPrice },
    rules: [...rules].sort((a, b) => a.id.localeCompare(b.id) || a.version - b.version)
      .map(rule => ({ id: rule.id, version: rule.version, weekday: rule.weekday, startTime: rule.startTime, endTime: rule.endTime, activeFrom: rule.activeFrom, activeTo: rule.activeTo || '' })),
  };
  return createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
}

export function calculateRentalPeriod(input: {
  slot: RentalSlotCore;
  rules: RentalScheduleRule[];
  monthKey: string;
  today: string;
  frozen?: FrozenRentalPeriod;
}): RentalPeriodCalculation | null {
  const { slot, rules, monthKey, today, frozen } = input;
  assertMonthKey(monthKey);
  assertBusinessDate(today, 'today');
  assertBusinessDate(slot.startDate, 'slot.startDate');
  assertBusinessDate(slot.endDate, 'slot.endDate');
  if (!Number.isSafeInteger(slot.unitPrice) || slot.unitPrice <= 0) throw new Error('Đơn giá phải là số nguyên VND dương.');
  if (slot.startDate > slot.endDate) throw new Error('Thời hạn suất thuê không hợp lệ.');
  validateScheduleRules(rules);
  if (frozen) {
    return { ...frozen, slotId: slot.id, slotNameSnapshot: slot.name, monthKey, frozen: true, calculationVersion: RENTAL_CALCULATION_VERSION, occurrences: [] };
  }
  if (slot.status === 'inactive') return null;
  const bounds = monthBounds(monthKey);
  const startDate = maxDate(bounds.start, slot.startDate);
  const endDate = minDate(bounds.end, slot.endDate);
  if (startDate > endDate) return null;
  const occurrences: string[] = [];
  for (let cursor = startDate; cursor <= endDate; cursor = addDays(cursor, 1)) {
    for (const rule of rules) {
      if (rule.weekday === isoWeekday(cursor) && cursor >= rule.activeFrom && (!rule.activeTo || cursor <= rule.activeTo)) occurrences.push(cursor);
    }
  }
  if (occurrences.length === 0) return null;
  const plannedSessions = occurrences.length;
  const amountDue = plannedSessions * slot.unitPrice;
  const dueDate = occurrences[occurrences.length - 1];
  return {
    slotId: slot.id, slotNameSnapshot: slot.name, monthKey, startDate, endDate, dueDate,
    plannedSessions, billableSessions: plannedSessions, unitPrice: slot.unitPrice, amountDue,
    amountPaid: 0, balance: amountDue, status: today > dueDate ? 'overdue' : 'unpaid', frozen: false,
    calculationVersion: RENTAL_CALCULATION_VERSION, sourceFingerprint: sourceFingerprint(slot, rules, monthKey), occurrences,
  };
}

export function normalizeLegacyDate(raw: unknown): string {
  const value = String(raw || '').trim();
  if (DATE_RE.test(value)) return assertBusinessDate(value);
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (match) return assertBusinessDate(`${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`);
  const instant = new Date(value);
  if (!Number.isNaN(instant.getTime())) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(instant);
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value || '';
    return assertBusinessDate(`${part('year')}-${part('month')}-${part('day')}`);
  }
  throw new Error(`Ngày legacy không hợp lệ: ${value || '(trống)'}.`);
}

export function parseLegacyWeeklyRule(raw: unknown, activeFrom: string, activeTo?: string): RentalScheduleRule[] {
  assertBusinessDate(activeFrom, 'activeFrom');
  if (activeTo) assertBusinessDate(activeTo, 'activeTo');
  const rules: RentalScheduleRule[] = [];
  for (const part of String(raw || '').split(';').map(value => value.trim()).filter(Boolean)) {
    const match = /^((?:T[2-8])(?:\s*,\s*T[2-8])*)\s+([0-2]\d:[0-5]\d)-([0-2]\d:[0-5]\d)$/i.exec(part);
    if (!match) throw new Error(`Quy tắc tuần legacy không hợp lệ: ${part}.`);
    for (const dayText of match[1].split(',').map(value => value.trim())) {
      rules.push({
        id: `rule-${rules.length + 1}`, version: 1,
        weekday: (Number(dayText.slice(1)) - 1) as RentalScheduleRule['weekday'],
        startTime: match[2], endTime: match[3], activeFrom, ...(activeTo ? { activeTo } : {}),
      });
    }
  }
  validateScheduleRules(rules);
  return rules;
}

export function normalizePhone(raw: unknown): string {
  const phone = String(raw || '').replace(/\D/g, '');
  if (phone.length < 9 || phone.length > 15) throw new Error('Số điện thoại người thuê không hợp lệ.');
  return phone;
}

export function normalizedText(raw: unknown, field: string, maxLength: number, required = false): string {
  const value = String(raw || '').trim();
  if (required && !value) throw new Error(`${field} là bắt buộc.`);
  if (value.length > maxLength) throw new Error(`${field} vượt quá ${maxLength} ký tự.`);
  return value;
}
