import assert from 'node:assert/strict';
import { CoreRefresh, type AttendanceStorage } from '../../src/data/adapters/firebase/coreRefresh';
import { loadLessonWindow } from '../../src/data/adapters/firebase/attendanceWindow';

function memoryStorage(): AttendanceStorage {
  const map = new Map<string, string>();
  return {
    getItem: k => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, v); },
    removeItem: k => { map.delete(k); },
  };
}

async function verify() {
  const session = new CoreRefresh();
  const parent = { id: 'fake', version: 1, updatedAt: '2026-12-01', attendanceCount: { total: 1 } };
  let reads = 0;
  const read = async () => [{ id: 'S1', status: 'present', version: ++reads }];
  const load = async (reason: string, lesson = parent, success = true) => {
    const run = session.begin(reason);
    const rows = await run.attendance(lesson, read);
    run.finish(success);
    return rows[0].version;
  };
  assert.equal(await load('boot'), 1);
  assert.equal(await load('interval'), 1);
  parent.version++;
  assert.equal(await load('interval'), 2);
  parent.updatedAt = '2026-12-02';
  assert.equal(await load('interval'), 3);
  assert.equal(await load('mutation'), 3);
  assert.equal(await load('manual'), 4);
  assert.equal(await load('visibility'), 5);
  await load('interval', parent, false);
  assert.equal(await load('interval'), 6);
  const late = session.begin('interval');
  await late.attendance(parent, read);
  session.clear();
  late.finish(true);
  assert.equal(await load('interval'), 7);
  assert.equal(await load('interval', { ...parent, updatedAt: '' }), 8);
  assert.equal(await load('interval'), 9);
  parent.attendanceCount.total = 2;
  assert.equal(await load('interval'), 10);
  assert.equal(await load('interval'), 11);

  // Persistent cache across F5 reload + immediate hydration of older lessons
  const storage = memoryStorage();
  const key = 'ltn-att-cache-firebase-ltnk-prod-20260728:production:owner-1:v1';
  const oldLesson = { id: 'L_OLD', status: 'recorded', businessDate: '2026-11-05', version: 2, updatedAt: '2026-11-06', attendanceCount: { total: 1 } };
  const curLesson = { id: 'L_CUR', status: 'recorded', businessDate: '2026-12-10', version: 1, updatedAt: '2026-12-10', attendanceCount: { total: 1 } };
  const decMonth = new Date(2026, 11, 1).getTime();
  let serverCalls = 0;

  // 1. Cold boot: L_CUR loaded immediately, L_OLD deferred then loaded and persisted
  const cold = new CoreRefresh({ cacheKey: key, storage });
  const coldRun = cold.begin('boot');
  const w1 = await loadLessonWindow([oldLesson, curLesson], async (lesson, phase) => {
    if (phase === 'header') return { id: lesson.id, deferred: true };
    const rows = await coldRun.attendance(lesson, async () => [{ id: lesson.id, call: ++serverCalls }]);
    return { id: lesson.id, rows };
  }, decMonth, l => coldRun.hasCached(l));
  coldRun.finish(true);
  assert.equal(serverCalls, 1);
  assert.ok(w1.history, 'cold boot defers uncached older lesson');
  await w1.history.load();
  coldRun.persist();
  assert.equal(serverCalls, 2);

  // 2. Simulated F5 reload (brand new CoreRefresh, same storage): 0 server calls, 0 deferred!
  const warm = new CoreRefresh({ cacheKey: key, storage });
  const warmRun = warm.begin('boot');
  const w2 = await loadLessonWindow([oldLesson, curLesson], async (lesson, phase) => {
    if (phase === 'header') return { id: lesson.id, deferred: true };
    const rows = await warmRun.attendance(lesson, async () => [{ id: lesson.id, call: ++serverCalls }]);
    return { id: lesson.id, rows };
  }, decMonth, l => warmRun.hasCached(l));
  warmRun.finish(true);
  assert.equal(serverCalls, 2, 'F5 reload must reuse both current and older lessons with 0 server reads');
  assert.equal(w2.history, undefined, 'cached older lessons must not trigger blocking history screen');

  // 3. Cross-device edit on oldLesson -> automatically invalidated and re-fetched
  oldLesson.version++;
  const edited = new CoreRefresh({ cacheKey: key, storage });
  const editedRun = edited.begin('boot');
  assert.equal(editedRun.hasCached(oldLesson), false);
  assert.equal(editedRun.hasCached(curLesson), true);

  // 4. Manual refresh bypasses cache completely
  const manualRun = edited.begin('manual');
  assert.equal(manualRun.hasCached(curLesson), false);

  console.log('PASS refresh, revision, invalidation, persistent F5 reload & zero-block hydration');
}
void verify().catch(error => { console.error(error); process.exitCode = 1; });
