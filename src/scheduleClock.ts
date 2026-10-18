import { normalizeCaDayLabel, normalizeScheduleCaText, toInputDate } from './helpers';
import type { TeachingLog } from './types';

export function parseScheduleSlot(raw: unknown) {
  const text = normalizeScheduleCaText(raw);
  const match = text.match(/^(T[2-7]|CN)\b[\s:–—.-]*(\d{1,2})\s*[h:]\s*(\d{0,2})/i);
  if (!match) return null;
  const hour = Number(match[2]), minute = Number(match[3] || 0);
  if (hour > 23 || minute > 59) return null;
  return { day: match[1].toUpperCase(), caDay: normalizeCaDayLabel(`${hour}:${String(minute).padStart(2, '0')}`), startMinute: hour * 60 + minute };
}

// Detect the old fixed-slot conversion for review only. Never accept it as an exact match.
export function resolveScheduledLog(slot: {classId: string; isoDate: string; caDay: string}, logs: TeachingLog[]) {
  const candidates = logs.filter(log => log.classId === slot.classId && toInputDate(log.rawDate || log.date) === slot.isoDate);
  const exact = candidates.find(log => log.caDay && normalizeCaDayLabel(log.caDay) === slot.caDay);
  if (exact) return { log: exact, timeConflict: false };
  const time = slot.caDay.match(/^(\d{1,2})h(\d{0,2})$/);
  if (!time) return { log: undefined, timeConflict: false };
  const minute = Number(time[1]) * 60 + Number(time[2] || 0);
  const oldSlots = [450, 555, 840, 930, 1050, 1170];
  const nearest = oldSlots.reduce((best, next) => Math.abs(next - minute) < Math.abs(best - minute) ? next : best);
  const oldLabel = normalizeCaDayLabel(`${Math.floor(nearest / 60)}:${String(nearest % 60).padStart(2, '0')}`);
  const conflict = candidates.find(log => !log.caDay || (oldLabel !== slot.caDay && normalizeCaDayLabel(log.caDay) === oldLabel));
  return { log: conflict, timeConflict: Boolean(conflict) };
}
