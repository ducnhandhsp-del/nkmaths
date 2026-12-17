import { parseDMY } from '../../../helpers';

type Row = Record<string, any>;

// Operations writes counters in the same transaction as attendance rows.
// Reject incomplete counters instead of inferring zero from an unloaded list.
export function validAttendanceCounts(lesson: Row) {
  const c = lesson.attendanceCount;
  return !!c && Number.isSafeInteger(lesson.version) && lesson.version > 0 && !!lesson.updatedAt
    && [c.present, c.absent, c.excused, c.total].every(n => Number.isSafeInteger(n) && n >= 0)
    && c.present + c.absent + c.excused === c.total;
}

export const overviewMonth = (now: Date) => new Date(now.getFullYear(), now.getMonth(), 1).getTime();

// Only canonical, strictly older lessons may be omitted. Uncertain dates
// and future lessons stay on the normal read path, including month rollover.
export function olderLesson(date: unknown, month: number) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const time = parseDMY(date);
  return time > 0 && time < month;
}

// Keep all headers in the original order. Never publish a partially
// fulfilled history after an error. Retries reuse only successful reads.
export async function loadLessonWindow(
  lessons: Row[],
  map: (lesson: Row, phase: 'initial' | 'header' | 'history') => Promise<Row>,
  month?: number,
  isCached?: (lesson: Row) => boolean,
) {
  const pending = new Map<number, Row>();
  const logs = await Promise.all(lessons.filter(l => l.status !== 'voided').map((lesson, index) => {
    const defer = month !== undefined && olderLesson(lesson.businessDate, month) && !isCached?.(lesson);
    if (defer) pending.set(index, lesson);
    return map(lesson, defer ? 'header' : 'initial');
  }));
  if (!pending.size || month === undefined) return { logs };
  const complete = logs.slice();
  let active: Promise<Row[]> | undefined;
  let activeScope: ReadonlySet<string> | undefined;
  const load = (ids?: ReadonlySet<string>): Promise<Row[]> => {
    if (active) return activeScope === ids ? active : active.then(() => load(ids));
    activeScope = ids;
    const batch = Array.from(pending).filter(([, lesson]) => !ids || ids.has(lesson.id));
    active = Promise.allSettled(batch.map(async ([index, lesson]) => {
      complete[index] = await map(lesson, 'history');
      pending.delete(index);
    })).then(() => {
      if (batch.some(([index]) => pending.has(index))) throw new Error('Chưa tải đủ lịch sử điểm danh. Vui lòng thử lại.');
      return complete.slice();
    }).finally(() => { active = undefined; });
    return active;
  };
  return { logs, history: { month, count: pending.size, load } };
}
