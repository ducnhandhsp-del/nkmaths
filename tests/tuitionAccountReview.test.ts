import assert from 'node:assert/strict';
import reviewState from '../functions/src/finance/tuitionReviewState';
const { tuitionReviewSnapshot, tuitionReviewIsValid, hasConfirmedTuitionDebt } = reviewState;
const student = { id: 'HS043', version: 1, status: 'inactive' };
const key = tuitionReviewSnapshot(student, [], [], []);
const review = { status: 'checked', snapshotKey: key };
assert.equal(tuitionReviewIsValid(review, key, [], '2026-10-10'), true);
assert.notEqual(tuitionReviewSnapshot({ ...student, version: 2 }, [], [], []), key);
assert.equal(tuitionReviewIsValid({ ...review, status: 'open' }, key, [], '2026-10-10'), false);
const future = { id: 'next', version: 1, periodStart: '2026-11-01', amountDue: 500000, amountPaid: 0, status: 'upcoming' };
assert.equal(hasConfirmedTuitionDebt([future], '2026-10-10'), false);
assert.equal(hasConfirmedTuitionDebt([future], '2026-11-01'), true);
assert.equal(tuitionReviewIsValid(review, key, [future], '2026-11-01'), false);
assert.equal(hasConfirmedTuitionDebt([{ ...future, status: 'waived' }], '2026-11-01'), false);
assert.equal(hasConfirmedTuitionDebt([{ ...future, status: 'reviewRequired' }], '2026-11-01'), false);
assert.equal(hasConfirmedTuitionDebt([{ ...future, status: 'partial', amountPaid: 250000 }], '2026-11-01'), true);
assert.equal(hasConfirmedTuitionDebt([{ ...future, status: 'paid', amountPaid: 500000 }], '2026-11-01'), false);
assert.equal(hasConfirmedTuitionDebt([{ ...future, status: 'paid', amountPaid: 0 }], '2026-11-01'), true);
const periods = [{ ...future, id: 'b' }, { ...future, id: 'a' }];
assert.equal(tuitionReviewSnapshot(student, periods, [], []), tuitionReviewSnapshot(student, periods.slice().reverse(), [], []));
console.log('tuition account review state tests passed');

const enrollment = { ...student, startDate: '2026-09-01', endDate: '2026-10-10' };
const open = { ...future, periodStart: '2026-09-01', periodEndExclusive: '2026-10-01', status: 'unpaid' };
assert.equal(hasConfirmedTuitionDebt([open], '2026-11-01', enrollment), true);
for (const change of [{ periodStart: '2026-08-01' }, { periodStart: '2026-10-10' },
  { periodEndExclusive: '2026-11-01' }, { periodStart: '' }, { reviewRequired: true }]) {
  const items = [{ ...open, ...change }];
  assert.equal(hasConfirmedTuitionDebt(items, '2026-11-01', enrollment), false, JSON.stringify(change));
  assert.equal(tuitionReviewIsValid(review, key, items, '2026-11-01', enrollment), true);
}
const closed = { id: 'A', effectiveFrom: '2026-09-01', effectiveUntil: '2026-09-15' };
assert.notEqual(tuitionReviewSnapshot(student, [], [closed], []),
  tuitionReviewSnapshot(student, [], [{ ...closed, effectiveUntil: '2026-10-01' }], []));
