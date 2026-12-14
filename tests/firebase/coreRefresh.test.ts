import assert from 'node:assert/strict';
import { CoreRefresh } from '../../src/data/adapters/firebase/coreRefresh';

async function verify() {
  const session = new CoreRefresh();
  const parent = { id: 'fake', version: 1, updatedAt: '2026-12-01', attendanceCount: { total: 1 } };
  let reads = 0;
  const read = async () => [{ value: ++reads }];
  const load = async (reason: string, lesson = parent, success = true) => {
    const run = session.begin(reason);
    const rows = await run.attendance(lesson, read);
    run.finish(success);
    return rows[0].value;
  };
  assert.equal(await load('boot'), 1);
  assert.equal(await load('interval'), 1);
  parent.version++;
  assert.equal(await load('interval'), 2);
  parent.updatedAt = '2026-12-02';
  assert.equal(await load('interval'), 3);
  assert.equal(await load('mutation'), 4);
  assert.equal(await load('manual'), 5);
  assert.equal(await load('visibility'), 6);
  await load('interval', parent, false);
  assert.equal(await load('interval'), 7);
  const late = session.begin('interval');
  await late.attendance(parent, read);
  session.clear();
  late.finish(true);
  assert.equal(await load('interval'), 8);
  assert.equal(await load('interval', { ...parent, updatedAt: '' }), 9);
  assert.equal(await load('interval'), 10);
  parent.attendanceCount.total = 2;
  assert.equal(await load('interval'), 11);
  assert.equal(await load('interval'), 12);
  console.log('PASS refresh, revision, invalidation, failed load, late response, count mismatch');
}
void verify().catch(error => { console.error(error); process.exitCode = 1; });
