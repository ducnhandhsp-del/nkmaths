import { readAdminSnapshot } from '../../src/data/adapters/firebase/adminDataBridge';
import { AdminReadSession } from '../../src/data/adapters/firebase/adminReadSession';

type Row = Record<string, any>;
const many = (n: number, make: (i: number) => Row) => Array.from({ length: n }, (_, i) => make(i));

export function fixture(scale = 1) {
  const data: Record<string, Row[]> = {};
  const students = 115 * scale;
  const student = (i: number) => 'S' + i % students;
  data.students = many(students, i => ({ id: student(i), name: 'Fixture ' + i, classId: 'C0', version: 1 }));
  data.classes = many(12 * scale, i => ({ id: 'C' + i }));
  data.teachers = many(2 * scale, i => ({ id: 'T' + i }));
  data.tuitionAccounts = data.students.map(s => ({ id: s.id }));
  data.tuitionAgreements = many(112 * scale, i => ({ id: 'A' + i, studentId: student(i), status: 'active', effectiveFrom: '2026-07-01' }));
  data.enrollments = many(128 * scale, i => ({ id: 'E' + i, studentId: student(i), classId: 'C0' }));
  data.payments = many(414 * scale, i => ({ id: 'R' + i, studentId: student(i), amount: 500000, status: 'confirmed', tuitionPeriodId: 'P' + i, businessDate: '2026-12-01' }));
  for (let i = 0; i < 531 * scale; i++) {
    const path = 'tuitionAccounts/' + student(i) + '/periods';
    const delta = i < 68 * scale ? 20000 : 0;
    const month = String(8 + Math.floor(i / students)).padStart(2, '0');
    const period = { schemaVersion: 1, studentId: student(i), updatedAt: '2026-12-01T00:00:00Z', id: 'P' + i, agreementId: 'A' + i % students, periodStart: '2026-' + month + '-01',
      periodEndExclusive: month === '12' ? '2027-01-01' : '2026-' + String(+month + 1).padStart(2, '0') + '-01',
      version: i < 180 * scale ? 2 : 1, originalAmountDue: 500000, amountDue: 500000 + delta, adjustmentTotal: delta };
    (data[path] ??= []).push(period);
    if (delta) data[path + '/' + period.id + '/adjustments'] = [{ id: 'D', amountDelta: delta, effectiveDate: '2026-08-03' }];
  }
  data.lessonSessions = many(569 * scale, i => {
    const id = 'L' + i;
    data['lessonSessions/' + id + '/attendance'] = many(i < 513 * scale ? 8 : 7, j => ({ id: student(i + j), status: 'present' }));
    return { id, status: i < 568 * scale ? 'active' : 'voided', version: 1, updatedAt: '2026-12-10', classId: 'C0',
      businessDate: i < 11 * scale ? '2026-12-01' : '2026-11-01' };
  });
  return data;
}

export async function sample(data: ReturnType<typeof fixture>, session: AdminReadSession,
  optimized: boolean, month = '', reason = 'boot', failPath = '', reuseAttendance = optimized) {
  let children = 0, pages = 0, documents = 0, reusedTargets = 0;
  const run = session.begin(reason, month ? new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1).getTime() : undefined, optimized, reuseAttendance);
  try {
    const { history: deferred, ...result } = await readAdminSnapshot(async (path, size = 100) => {
      if (path === failPath) throw Error('simulated failure');
      const rows = data[path] || [];
      for (let i = 0; i <= rows.length; i += size) {
        const count = Math.min(size, rows.length - i);
        const shared = run.pin(path, path + '/' + i, () => () => {});
        if (shared) reusedTargets += count;
        run.page(path, count, false, shared);
        if (path.includes('/')) children++;
        pages++;
      }
      documents += rows.length;
      return structuredClone(rows);
    }, async () => null, run);
    run.finish(true);
    return { result, deferred, children, pages, documents, reusedTargets, history: run.history.counts };
  } catch (err) {
    run.finish(false);
    throw err;
  }
}
