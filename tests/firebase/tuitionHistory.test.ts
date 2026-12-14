import assert from 'node:assert/strict';
import { TuitionHistory } from '../../src/data/adapters/firebase/tuitionHistory';
import { buildTuitionAsOfReport } from '../../src/monthlyTuitionReporting';

async function verify() {
  const p = { schemaVersion: 1, id: 'period-2026-11-01', studentId: 'S', version: 1,
    periodStart: '2026-11-01', periodEndExclusive: '2026-12-01', updatedAt: '2026-11-02T00:00:00Z',
    originalAmountDue: 500000, amountDue: 500000, adjustmentTotal: 0 };
  const history = new TuitionHistory();
  const boot = history.begin('boot');
  const impossible = async () => { throw Error('unnecessary read'); };
  for (const version of [1, 2]) {
    assert.deepEqual(await boot.load('S', { ...p, version }, impossible), []);
  }
  const changes = [
    { amountDelta: -500000, effectiveDate: '2026-11-15', status: 'confirmed' },
    { amountDelta: 500000, effectiveDate: '2026-12-01', status: 'confirmed' },
  ];
  const adjusted = { ...p, version: 3 };
  const rows = await boot.load('S', adjusted, async () => changes);
  assert.deepEqual(rows, changes);
  const due = (asOfDate: string) => buildTuitionAsOfReport({ asOfDate,
    periods: [{ ...adjusted, adjustments: rows } as any], payments: [], students: [], agreements: [], expenses: [],
  }).rows[0].amountDue;
  assert.deepEqual(['2026-11-14','2026-11-15','2026-11-30','2026-12-01'].map(due), [500000, 0, 0, 500000]);
  for (const patch of [{ adjustmentReason: 'review' }, { adjustmentTotal: 1 }, { originalAmountDue: 0 },
    { schemaVersion: 2 }, { version: null }, { studentId: 'other' }, { updatedAt: '' },
    { adjustmentTotal: undefined }, { periodStart: undefined }, { id: '' }]) {
    assert.deepEqual(await boot.load('S', { ...p, ...patch }, async () => changes), changes);
  }
  boot.finish(true);
  const older = { ...p, version: 4 };
  const initial = history.begin('boot');
  await initial.load('S', older, async () => []);
  initial.finish(true);
  const refresh = history.begin('interval');
  assert.deepEqual(await refresh.load('S', older, impossible), []);
  assert.deepEqual(await refresh.load('S', { ...older, updatedAt: '2026-11-03' }, async () => changes), changes);
  assert.deepEqual(await refresh.load('S', { ...older, version: 5 }, async () => changes), changes);
  assert.deepEqual(await refresh.load('other', { ...older, studentId: 'other' }, async () => changes), changes);
  assert.equal(refresh.counts.verifiedEmpty, 1);
  refresh.finish(false);
  await assert.rejects(history.begin('interval').load('S', older, impossible));
  for (const reason of ['manual','visibility','mutation','retry']) {
    await assert.rejects(history.begin(reason).load('S', p, impossible));
  }
  const late = history.begin('boot');
  await late.load('S', older, async () => []);
  history.clear();
  late.finish(true);
  await assert.rejects(history.begin('interval').load('S', older, impossible));
  const manual = history.begin('manual');
  await manual.load('S', p, async () => changes);
  manual.finish(true);
  assert.deepEqual(await history.begin('interval').load('S', p, async () => changes), changes);
  console.log('PASS history, net zero, as-of, fail closed, isolated versions and manual fallback');
}
void verify().catch(error => { console.error(error); process.exitCode = 1; });
