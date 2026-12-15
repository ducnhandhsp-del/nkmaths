import test from 'node:test';
import assert from 'node:assert/strict';
import { summaryLessonIds } from '../src/attendanceReadScope';
import { loadLessonWindow, validAttendanceCounts, overviewMonth } from '../src/data/adapters/firebase/attendanceWindow';

test('validate all three status counts and lesson revision', () => {
  const base = { version: 1, updatedAt: '2026-11-01' };
  const counts = { present: 2, absent: 1, excused: 1, total: 4 };
  assert.ok(validAttendanceCounts({ ...base, attendanceCount: counts }));
  assert.ok(!validAttendanceCounts({ attendanceCount: counts }));
  for (const bad of [{ total: 3 }, { present: -1, total: 1 }, { excused: undefined }, { total: '4' }]) {
    assert.ok(!validAttendanceCounts({ ...base, attendanceCount: { ...counts, ...bad } }));
  }
});

test('legacy tuition covers both endpoints, cross-class history, and incomplete counts', () => {
  const students = [{ id: 'S', classId: 'A', startDate: '2026-06-15', endDate: '2026-07-18' }] as any;
  const payments = [{ studentId: 'S', amount: 1, status: 'confirmed' }] as any;
  const logs = ['2026-06-14','2026-06-15','2026-07-18','2026-07-19'].map((date,i) =>
    ({ date, id: String(i), classId: 'B', deferredAttendance: true, summaryVerified: i !== 3 }));
  const classes = [{ MaLop:'A', Buoi1:'T2' }];
  assert.deepEqual([...summaryLessonIds(logs, students, classes, [], payments)], ['1','2','3']);
  assert.deepEqual([...summaryLessonIds(logs, students, classes, [{studentId:'S'}], payments)], ['3']);
  assert.deepEqual([...summaryLessonIds(logs, students, classes, [], [])], ['3']);
});

test('full profile reuses completed reads even if requested while summary loads', async () => {
  const calls: string[] = [];
  const rows = ['a','b','c'].map(id => ({ id, businessDate: '2026-10-10' }));
  const {history} = await loadLessonWindow(rows, async (l, phase) => {
    if (phase === 'header') return {pending:true};
    calls.push(l.id);
    return l;
  }, overviewMonth(new Date(2026,11,15)));
  const summary = history!.load(new Set(['a']));
  const full = history!.load();
  assert.equal((await summary)[1].pending, true);
  assert.deepEqual(await full, rows);
  assert.deepEqual(calls, ['a','b','c']);
});

import { CoreRefresh } from '../src/data/adapters/firebase/coreRefresh';

test('mutation reuses verified rows only while the lesson revision matches', async () => {
  const session = new CoreRefresh();
  const lesson = { id: 'L', version: 1, updatedAt: 'a', attendanceCount: { total: 1 } };
  const boot = session.begin('boot');
  boot.finish(true);
  await boot.attendance(lesson, async () => [{ status: 'present' }]);
  const save = session.begin('mutation');
  save.finish(true);
  assert.deepEqual(await save.attendance(lesson, async () => assert.fail()), [{ status: 'present' }]);
  assert.deepEqual(await save.attendance({ ...lesson, version: 2 }, async () => [{ status: 'absent' }]), [{ status: 'absent' }]);
  session.begin('manual').finish(false);
  const retry = session.begin('mutation');
  assert.deepEqual(await retry.attendance(lesson, async () => []), []);
  assert.equal(retry.counts.skippedQueries, 0);
});
