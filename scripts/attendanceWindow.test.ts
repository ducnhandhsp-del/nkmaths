import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLessonWindow, overviewMonth } from '../src/data/adapters/firebase/attendanceWindow';

const month = overviewMonth(new Date(2026, 11, 15));
const lessons = [
  { id: 'previous', businessDate: '2026-11-30' },
  { id: 'current', businessDate: '2026-12-01' },
  { id: 'void', businessDate: '2026-11-02', status: 'voided' },
  { id: 'legacy', businessDate: 'unknown' },
  { id: 'future', businessDate: '2027-01-01' },
  { id: 'old', businessDate: '2025-12-01' },
];

test('full mode reads every non-voided lesson without a second phase', async () => {
  const result = await loadLessonWindow(lessons, async (l, phase) => {
    assert.equal(phase, 'initial');
    return l;
  });
  assert.equal(result.history, undefined);
  assert.deepEqual(result.logs, lessons.filter(l => l.status !== 'voided'));
});

test('overview keeps headers, concurrent opens share reads and retry only failed lessons', async () => {
  const reads: string[] = [];
  let fail = true;
  const result = await loadLessonWindow(lessons, async (lesson, phase) => {
    if (phase === 'header') return { id: lesson.id };
    reads.push(lesson.id);
    if (phase === 'history' && lesson.id === 'old' && fail) throw Error('offline');
    return lesson;
  }, month);
  assert.deepEqual(reads, ['current', 'legacy', 'future']);
  assert.equal(result.history?.count, 2);
  const pending = result.history!.load();
  assert.equal(pending, result.history!.load());
  await assert.rejects(pending, /Chưa tải đủ/);
  assert.deepEqual(result.logs[0], { id: 'previous' });
  fail = false;
  const all = await result.history!.load();
  assert.deepEqual(all, lessons.filter(l => l.status !== 'voided'));
  assert.deepEqual(await result.history!.load(), all);
  assert.deepEqual(reads, ['current', 'legacy', 'future', 'previous', 'old', 'old']);
});

test('no pending history for current month only, initial failures propagate', async () => {
  const current = [lessons[1]];
  assert.equal((await loadLessonWindow(current, async l => l, month)).history, undefined);
  await assert.rejects(loadLessonWindow(current, async () => { throw Error('offline'); }, month), /offline/);
});
