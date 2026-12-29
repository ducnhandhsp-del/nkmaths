import assert from 'node:assert/strict';
import { fixture, sample } from './adminReadFixture';
import { AdminReadSession } from '../../src/data/adapters/firebase/adminReadSession';
import { measureCoreIntegrity, readAdminSnapshot } from '../../src/data/adapters/firebase/adminDataBridge';
import { buildFinanceDebtScope } from '../../src/financeDebtScope';
import { createRequire } from 'node:module';

const { readStudents } = createRequire(import.meta.url)('../../functions/src/training/sourceReads.ts') as
  typeof import('../../functions/src/training/sourceReads');

Object.defineProperty(globalThis, 'document', { value: { visibilityState: 'visible' } });
async function verify(scale: number) {
  const session = new AdminReadSession();
  const data = fixture(scale);
  const baseline = await sample(data, session, false);
  const regular = new AdminReadSession();
  const refreshFull = (reason: string) => sample(data, regular, false, '', reason, '', true);
  assert.deepEqual((await refreshFull('boot')).result, baseline.result);
  let fullDocs = 0;
  for (let i = 0; i < 6; i++) {
    const result = await refreshFull('interval');
    assert.equal(result.children, (115 + 68) * scale);
    assert.deepEqual(result.result, baseline.result);
    fullDocs += result.documents;
  }
  assert.equal((await refreshFull('manual')).children, baseline.children);
  regular.reset();
  assert.equal((await refreshFull('online')).children, baseline.children);
  const overview = await sample(data, session, true, '2026-12');
  const debt = (snapshot: typeof baseline.result, month: string) => buildFinanceDebtScope({
    month, today: '2026-12-14', students: snapshot.hs as any, payments: snapshot.py as any,
    expenses: snapshot.ex as any, agreements: snapshot.tuitionAgreements as any, periods: snapshot.tuitionPeriods as any,
  }).rows;
  assert.deepEqual(overview.result.tuitionPeriods, baseline.result.tuitionPeriods);
  assert.deepEqual(overview.result.hs, baseline.result.hs);
  for (const month of ['', '08/2026', '12/2026']) {
    const expected = debt(baseline.result, month);
    assert.ok(expected.length);
    assert.deepEqual(debt(overview.result, month), expected);
  }
  assert.deepEqual(overview.result.logs.filter(l => !l.deferredAttendance), baseline.result.logs.filter(l => l.date.startsWith('2026-12')));
  assert.ok(overview.children < baseline.children * 0.3);
  assert.equal(overview.deferred?.count, 557 * scale);
  // Only the requested history is filled. A later full load reuses it.
  const coldOverview = await sample(data, new AdminReadSession(), true, '2026-12');
  const firstDeferred = 11 * scale;
  assert.equal(coldOverview.result.logs[firstDeferred].deferredAttendance, true);
  const partial = await coldOverview.deferred!.load(new Set(['L' + firstDeferred]));
  assert.deepEqual(partial[firstDeferred], baseline.result.logs[firstDeferred]);
  assert.equal(partial[firstDeferred + 1].deferredAttendance, true);
  assert.deepEqual(await coldOverview.deferred!.load(), baseline.result.logs);
  let returned = 0, shared = 0;
  for (let i = 0; i < 6; i++) {
    const refresh = await sample(data, session, true, '2026-12', 'interval');
    assert.deepEqual(refresh.result, overview.result);
    returned += refresh.documents;
    shared += refresh.reusedTargets;
  }
  console.log({ scale, before: baseline.children, overview: overview.children, beforeDocs: baseline.documents, fullDocs,
    overviewDocs: overview.documents, sixRefreshDocs: returned, shared, unshared: returned - shared });
  const detail = await sample(data, session, true, '', 'screen');
  assert.deepEqual(detail.result, baseline.result);
  // A full cache may outlive the UI snapshot. Student 360 can immediately
  // show older rows whose revisions were verified against the new snapshot.
  let raw = '';
  const options = { cacheKey: 'test', storage: {
    getItem: () => raw, setItem: (_key: string, value: string) => { raw = value; }, removeItem: () => { raw = ''; },
  } };
  const cold = await sample(data, new AdminReadSession(options), false, '', 'boot', '', true);
  assert.ok(raw.length);
  const persisted = new AdminReadSession(options);
  // Same persisted attendance, no in-session tuition stamps: the old screen path.
  const before = await sample(data, new AdminReadSession(options), true, '', 'screen');
  assert.equal(before.children, (115 + 531) * scale);
  assert.equal(before.history.queried, 531 * scale);
  const scoped = await sample(data, persisted, true, '2026-12');
  assert.deepEqual(scoped.result, baseline.result, 'validated F5 cache provides older rows without extra reads');
  assert.equal(scoped.deferred, undefined);
  const direct = await sample(data, persisted, true, '', 'screen');
  assert.deepEqual(direct.result, baseline.result);
  assert.equal(direct.children, (115 + 68) * scale);
  assert.equal((await sample(data, persisted, true, '', 'screen')).children, before.children,
    'only the transition from an accepted overview may skip screen reads');
  await sample(data, persisted, true, '2026-12', 'interval');
  const warm = await sample(data, persisted, true, '', 'screen');
  assert.deepEqual(warm.result, baseline.result);
  assert.deepEqual(warm.result, before.result);
  assert.deepEqual(warm.history, { queried: 68 * scale, byVersion: 463 * scale, verifiedEmpty: 0, documents: 68 * scale });
  assert.equal(warm.children, direct.children);
  assert.equal(before.pages - warm.pages, 463 * scale);
  assert.equal(before.documents, warm.documents);
  for (const month of ['', '08/2026', '12/2026']) {
    assert.deepEqual(debt(warm.result, month), debt(baseline.result, month));
  }
  assert.equal(detail.children - warm.children, 557 * scale);
  assert.equal(detail.documents - warm.documents, 4401 * scale);
  console.log({ scale, cold: [cold.children, cold.pages, cold.documents],
    scoped: [scoped.children, scoped.pages, scoped.documents], beforeDetail: [before.children, before.pages, before.documents],
    warmDetail: [warm.children, warm.pages, warm.documents], history: warm.history });
  const stale = new AdminReadSession(options);
  const changedData = fixture(scale);
  const lastId = 'L' + (568 * scale - 1);
  const lastLesson = changedData.lessonSessions[568 * scale - 1];
  lastLesson.version++;
  changedData['lessonSessions/' + lastId + '/attendance'][0].status = 'absent';
  await sample(changedData, stale, true, '2026-12');
  const updated = await sample(changedData, stale, true, '', 'screen');
  assert.equal(updated.children, warm.children + 1);
  assert.equal(updated.result.logs.at(-1)?.attendanceList[0].trangThai, 'Vắng');
  await sample(changedData, stale, true, '2026-12', 'manual');
  assert.equal((await sample(changedData, stale, true, '', 'screen')).children, detail.children);
  persisted.reset();
  stale.reset();
  const lesson = data.lessonSessions[0];
  const attendance = data['lessonSessions/L0/attendance'];
  attendance[0].status = 'absent';
  lesson.version++;
  const changed = await refreshFull('interval');
  assert.equal(changed.children, (115 + 68) * scale + 1);
  assert.equal(changed.result.logs[0].attendanceList[0].trangThai, 'Vắng');
  const separate = new AdminReadSession();
  assert.equal((await sample(data, separate, false, '', 'interval', '', true)).children, (115 + 68 + 568) * scale);
  const oldStamp = lesson.updatedAt;
  delete lesson.updatedAt;
  assert.equal((await refreshFull('mutation')).children, 646 * scale + 1);
  lesson.updatedAt = oldStamp;
  assert.equal((await sample(data, session, true, '', 'interval')).result.logs[0].attendanceList[0].trangThai, 'Vắng');
  attendance[0].status = 'present';
  assert.equal((await sample(data, session, true, '', 'manual')).result.logs[0].attendanceList[0].trangThai, 'Có mặt');
  lesson.version++;
  await assert.rejects(sample(data, session, true, '', 'interval', 'lessonSessions/L0/attendance'));
  const restored = await sample(data, session, true, '2026-11', 'online');
  assert.equal(restored.reusedTargets, 0);
  assert.ok(restored.result.logs[0].attendanceList.length, 'future lessons must not be silently omitted');
  assert.ok(restored.result.logs.at(-1)?.attendanceList.length);
  session.reset();
}
async function verifyDetailHistory() {
  const data = fixture();
  const session = new AdminReadSession();
  const path = 'tuitionAccounts/S0/periods';
  const period = data[path][1];
  const historyPath = path + '/' + period.id + '/adjustments';
  const overview = () => sample(data, session, true, '2026-12');
  const detail = (fail = '') => sample(data, session, true, '', 'screen', fail);
  const full = () => sample(data, new AdminReadSession(), false);
  period.version = 3;
  await overview();
  assert.equal((await detail()).history.verifiedEmpty, 1);
  await overview();
  // Offsetting changes still affect the amount due between their effective dates.
  period.version++;
  data[historyPath] = [
    { amountDelta: -500000, effectiveDate: '2026-09-10' },
    { amountDelta: 500000, effectiveDate: '2026-10-01' },
  ];
  const changed = await detail();
  assert.equal(changed.history.queried, 69);
  assert.deepEqual(changed.result, (await full()).result);
  await overview();
  await assert.rejects(detail(historyPath), /simulated failure/);
  assert.equal((await detail()).history.queried, 531, 'failed snapshot must discard tuition stamps');
  await overview();
  const newPeriod = { ...period, id: 'new', version: 1 };
  data[path].push(newPeriod);
  const added = await detail();
  assert.equal(added.history.queried, 70, 'new periods need their own server check');
  assert.deepEqual(added.result, (await full()).result);
  data[path].pop();
  for (const reason of ['manual', 'mutation', 'online', 'retry', 'visibility']) {
    await overview();
    assert.equal((await sample(data, session, true, '', reason)).history.queried, 531);
  }
  await overview();
  session.reset();
  assert.equal((await detail()).history.queried, 531);
}
async function verifyConcurrency() {
  const data = fixture();
  const peak = [0, 0], active = [0, 0];
  const snapshot = await readAdminSnapshot(async path => {
    if (!path.includes('/')) return data[path] || [];
    const group = Number(path.endsWith('/attendance'));
    peak[group] = Math.max(peak[group], ++active[group]);
    await new Promise<void>(resolve => setImmediate(resolve));
    active[group]--;
    return data[path] || [];
  }, async () => null);
  assert.deepEqual(peak, [24, 32]);
  assert.deepEqual(snapshot, (await sample(data, new AdminReadSession(), false)).result);
  let sent = 0, periods = 0;
  await assert.rejects(readAdminSnapshot(async path => {
    if (path === 'students') return data.students;
    if (path.endsWith('/periods')) {
      periods++;
      await new Promise<void>(resolve => setImmediate(resolve));
      return [];
    }
    if (path === 'lessonSessions') return data.lessonSessions;
    if (path.endsWith('/attendance')) { sent++; throw Error('offline'); }
    return [];
  }, async () => null), /offline/);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(sent, 32);
  assert.equal(periods, 24, 'failed attendance must also stop the queued tuition reads');
}
async function verifyStudentReads(scale: number) {
  const ids = Array.from({ length: 115 * scale }, (_, i) => 'S' + i);
  const gets: number[] = [], queries: number[] = [];
  const db = { collection: (name: string) => ({
    doc: (id: string) => ({ id }),
    where: (field: string, operator: string, group: string[]) => {
      assert.deepEqual([name, field, operator], ['enrollments', 'studentId', 'in']);
      return { select: () => group };
    },
  }) };
  const tx = {
    getAll: async (...args: unknown[]) => {
      const docs = args.slice(0, -1);
      gets.push(docs.length);
      return docs;
    },
    get: async (group: string[]) => {
      queries.push(group.length);
      return { docs: group.map(studentId => ({ studentId })) };
    },
  };
  const read = (roster?: Parameters<typeof readStudents>[3]) => readStudents(
    db as unknown as Parameters<typeof readStudents>[0], tx as unknown as Parameters<typeof readStudents>[1],
    [...ids, ids[0]], roster);
  const first = await read();
  assert.deepEqual(first.students.map(s => s.id), ids);
  assert.equal(first.roster.length, ids.length);
  assert.equal(queries.length, Math.ceil(ids.length / 30));
  assert.equal(gets.length, Math.ceil(ids.length / 100));
  assert.ok(Math.max(...gets) <= 100 && Math.max(...queries) <= 30);
  queries.length = 0;
  assert.deepEqual(await read(first.roster), first);
  assert.equal(queries.length, 0, 'weekly close must reuse the full roster, including an empty one');
  assert.deepEqual((await read([])).roster, []);
  assert.equal(queries.length, 0);
}
async function main() {
  const tuitionSnapshot = { domain: 'tuition_debt', monthKey: '2026-12', quality: 'best_effort' };
  const boot = await readAdminSnapshot(async path => {
    assert.doesNotMatch(path, /rental|scheduleRules|monthlySummaries/i);
    return path === 'tuitionMonthlySnapshots' ? [tuitionSnapshot] : [];
  }, async () => null);
  assert.deepEqual(boot.monthlySummaries, [tuitionSnapshot]);

  const session = new AdminReadSession();
  let stops = 0;
  const run = session.begin('boot', undefined, true);
  const listen = () => () => { stops++; };
  assert.equal(run.pin('payments', 'page1', listen), false);
  assert.equal(run.pin('payments', 'page1', listen), true);
  assert.equal(run.pin('lessonSessions/x/attendance', 'child', listen), false);
  run.finish(true);
  session.begin('interval', undefined, true).finish(true);
  assert.equal(stops, 1);
  const late = session.begin('interval', undefined, true);
  session.reset();
  late.pin('payments', 'page1', listen);
  late.finish(true);
  session.reset();
  assert.equal(stops, 1);
  const failed = session.begin('boot', undefined, true);
  failed.pin('students', 'sync-error', fail => { fail(); return listen(); });
  assert.equal(stops, 2);
  for (let i = 0; i < 85; i++) failed.pin('students', String(i), listen);
  failed.finish(false);
  assert.equal(stops, 82);
  run.pin('students', 'after-finish', listen);
  session.reset();
  assert.equal(stops, 82);
  assert.deepEqual(measureCoreIntegrity([{ id: 'S', status: 'inactive' }],
    Array.from({ length: 2 }, () => ({ classId: 'A', businessDate: '2026-11-02', startTime: '08:00' })),
    [{ studentId: 'S', status: 'active', startDate: '2026-11-01' },
     { studentId: 'S', status: 'closed', startDate: '2026-10-01', endDate: '2026-11-01' }]),
  { duplicateLessonGroups: 1, overlappingEnrollments: 1, inactiveOpenEnrollments: 1 });
  await verifyConcurrency();
  await verifyDetailHistory();
  for (const scale of [1, 3, 5]) {
    await verifyStudentReads(scale);
    await verify(scale);
  }
}
void main().catch(err => { console.error(err); process.exitCode = 1; });
