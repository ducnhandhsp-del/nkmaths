const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createRequire } = require('node:module');
const fromFunctions = createRequire(require.resolve('../../../functions/package.json'));
const { initializeApp, deleteApp } = fromFunctions('firebase-admin/app');
const { getFirestore } = fromFunctions('firebase-admin/firestore');
const { executeFinanceWrite } = require('../../../functions/lib/finance/service');
const { executeOperationsWrite } = require('../../../functions/lib/operations/service');
const { executeTrainingWrite } = require('../../../functions/lib/training/service');
const { executeScoresWrite } = require('../../../functions/lib/scores/service');
const { executeReportsWrite } = require('../../../functions/lib/reports/service');
const rental = require('../../../functions/lib/rental/service');

assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^127\.0\.0\.1:\d+$/);
const app = initializeApp({ projectId: 'demo-nk-guards-' + randomUUID().slice(0, 8) });
const db = getFirestore(app);
const actors = ['first', 'second'].map(uid => ({
  uid, role: 'owner', capabilities: ['finance.create', 'finance.confirm', 'finance.void', 'settings.manage'],
}));
const write = (action, payload, expectedVersion, reason) => ({
  action, command: { requestId: randomUUID(), payload, expectedVersion, reason },
});
const invalid = promise => assert.rejects(promise, { code: 'invalid-argument' });

// The emulator can close the losing transaction on a lock timeout before
// the SDK retries. Replay only that exact transport error, once, unchanged.
async function withLockRetry(run) {
  try { return await run(); } catch (err) {
    if (err.code !== 3 || !/Transaction is invalid or closed/i.test(err.message)) throw err;
    return run();
  }
}

async function race(run, code) {
  const results = await Promise.allSettled(actors.map((actor, i) => {
    const requestId = randomUUID();
    return withLockRetry(() => run(actor, i, requestId));
  }));
  const wins = results.filter(x => x.status === 'fulfilled');
  const losses = results.filter(x => x.status === 'rejected');
  assert.equal(wins.length, 1, losses.map(x => x.reason.message).join(', '));
  assert.equal(losses[0].reason.code, code, losses[0].reason.message);
  return wins[0].value;
}

async function finance() {
  const studentId = 'GUARD', tuitionPeriodId = 'period-2025-01-01';
  const period = db.doc('tuitionAccounts/' + studentId + '/periods/' + tuitionPeriodId);
  const summary = db.doc('monthlySummaries/2025-01-finance');
  await period.set({ studentId, version: 1, tuitionMonth: 1, tuitionYear: 2025, amountDue: 500000,
    amountPaid: 0, balance: 500000, status: 'unpaid' });
  const payload = { id: 'PT1', studentId, tuitionPeriodId, expectedPeriodVersion: 1,
    amount: 200000, paidDate: '15/01/2025', method: 'cash' };
  const save = (actor, patch) => executeFinanceWrite(db, actor, write('savePayment', { ...payload, ...patch }));
  for (const amount of [-1, 0, true, [100], 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    await invalid(save(actors[0], { amount }));
  }
  for (const paidDate of ['2025-02-29', '2025-13-01', '2025-01-01x', ['2025-01-01']]) {
    await invalid(save(actors[0], { paidDate }));
  }
  assert.equal((await summary.get()).exists, false);
  assert.equal((await db.collection('payments').get()).size, 0);
  const commands = actors.map((_, i) => write('savePayment', { ...payload, id: 'PT' + i }));
  await race((actor, i) => executeFinanceWrite(db, actor, commands[i]), 'aborted');
  const receipts = await db.collection('payments').get();
  assert.equal(receipts.size, 1);
  assert.equal((await summary.get()).get('paymentTotal'), 200000);
  assert.equal((await period.get()).get('balance'), 300000);
  const id = receipts.docs[0].id;
  const voids = actors.map(() => write('voidPayment', { id }, 1, 'Fixture'));
  await race((actor, i) => executeFinanceWrite(db, actor, voids[i]), 'aborted');
  assert.equal((await summary.get()).get('paymentCount'), 0);
  assert.equal((await summary.get()).get('paymentTotal'), 0);
  assert.equal((await period.get()).get('balance'), 500000);
  assert.equal((await receipts.docs[0].ref.get()).get('version'), 2);
  const retry = write('savePayment', { ...payload, id: 'PT_RETRY', expectedPeriodVersion: 3 });
  const repeat = () => executeFinanceWrite(db, actors[0], retry);
  const [first, second] = await Promise.all([withLockRetry(repeat), withLockRetry(repeat)]);
  assert.deepEqual(first, second);
  assert.equal((await db.collection('auditLogs').where('requestId', '==', retry.command.requestId).get()).size, 1);
  await assert.rejects(executeFinanceWrite(db, actors[1], retry), { code: 'already-exists' });
  const changed = { ...retry.command, payload: { ...retry.command.payload, amount: 100000 } };
  await assert.rejects(executeFinanceWrite(db, actors[0], { ...retry, command: changed }), { code: 'already-exists' });
  assert.equal((await period.get()).get('version'), 4);
  await save(actors[1], { id: 'PT_NEXT', amount: 300000, expectedPeriodVersion: 4 });
  assert.equal((await period.get()).get('balance'), 0);
  assert.equal((await summary.get()).get('paymentTotal'), 500000);
  for (const [collection, action] of [['payments', 'savePayment'], ['expenses', 'saveExpense']]) {
    const ref = db.doc(collection + '/LEGACY');
    await ref.set({ amount: 123, version: 1 });
    await assert.rejects(executeFinanceWrite(db, actors[0], write(action, {
      ...payload, id: 'LEGACY', category: 'Fixture', expenseDate: payload.paidDate, expectedPeriodVersion: 5,
    })), { code: 'failed-precondition' });
    assert.deepEqual((await ref.get()).data(), { amount: 123, version: 1 });
  }
}

async function lessons() {
  const payload = { classId: 'C1', teacherId: 'T1', startTime: '09:00', businessDate: '2024-02-29',
    attendanceList: [{ studentId: 'S1', status: 'present' }] };
  const save = (actor, patch, version) => executeOperationsWrite(db, actor, write('saveLesson', { ...payload, ...patch }, version));
  for (const patch of [{ startTime: '25:00' }, { businessDate: '2025-02-29' }, { attendanceList: {} },
    { attendanceList: Array(201).fill(payload.attendanceList[0]) }]) await invalid(save(actors[0], patch));
  const create = actors.map((_, i) => write('saveLesson', { ...payload, id: 'LESSON' + i }));
  const result = await race((actor, i) => executeOperationsWrite(db, actor, create[i]), 'already-exists');
  const ref = db.doc('lessonSessions/' + result.id);
  await invalid(save(actors[0], { id: result.id, attendanceList: null }, 1));
  await invalid(save(actors[0], { id: result.id, attendanceList: undefined }, 1));
  assert.equal((await ref.get()).get('version'), 1);
  const updates = actors.map(() => write('saveLesson', { ...payload, id: result.id }, 1));
  await race((actor, i) => executeOperationsWrite(db, actor, updates[i]), 'aborted');
  assert.equal((await ref.collection('attendance').doc('S1').get()).get('version'), 2);
  assert.equal((await db.collection('lessonSessions').get()).size, 1);
}

async function rooms() {
  await db.doc('rentalPricePlans/P1').set({ status: 'active', unitPrice: 60000, durationMinutes: 90 });
  const payload = { name: 'Fixture', renterName: 'Fixture', renterPhone: '0900000000',
    startDate: '2025-01-01', endDate: '2025-12-31', pricePlanId: 'P1',
    schedules: [2, 6].map(weekday => ({ weekday, startTime: '09:00', endTime: '10:30' })) };
  const create = (actor, patch) => rental.createRentalSlot(db, actor, { requestId: randomUUID(), payload: { ...payload, ...patch } });
  await invalid(create(actors[0], { renterPhone: 123456789 }));
  const slot = await race((actor, _, requestId) => rental.createRentalSlot(db, actor, { requestId, payload }), 'failed-precondition');
  assert.equal((await db.collection('rentalSlots').get()).size, 1);
  const other = await create(actors[1], {
    schedules: payload.schedules.map(rule => ({ ...rule, startTime: '11:00', endTime: '12:30' })),
  });
  const monthKey = '2025-01';
  // Independent slots share the same month. Both periods must reach the summary.
  await Promise.all([slot, other].map(({ id }, i) => {
    const request = { requestId: randomUUID(), monthKey, slotId: id };
    return withLockRetry(() => rental.rebuildRentalPeriods(db, actors[i], request));
  }));
  const periods = await db.collection('rentalPeriods').where('monthKey', '==', monthKey).get();
  assert.equal(periods.size, 2);
  const total = periods.docs.reduce((sum, doc) => sum + doc.get('amountDue'), 0);
  const summary = db.doc('monthlySummaries/rental_' + monthKey);
  assert.equal((await summary.get()).get('amountDue'), total);
  const periodId = slot.id + '_' + monthKey;
  const input = { periodId, expectedVersion: 1, method: 'cash', paidDate: '2025-01-15' };
  await invalid(rental.collectRentalPeriod(db, actors[0], { ...input, requestId: randomUUID(), expectedVersion: true }));
  const payment = await race((actor, _, requestId) => rental.collectRentalPeriod(db, actor, { ...input, requestId }), 'aborted');
  assert.equal((await db.collection('rentalPayments').get()).size, 1);
  assert.equal((await summary.get()).get('amountPaid'), payment.amount);
  assert.equal((await summary.get()).get('balance'), total - payment.amount);
  await race((actor, _, requestId) => rental.voidRentalPayment(db, actor, {
    requestId, paymentId: payment.paymentId, expectedVersion: 1, reason: 'Fixture',
  }), 'aborted');
  assert.equal((await summary.get()).get('amountPaid'), 0);
  assert.equal((await summary.get()).get('balance'), total);
  await race((actor, _, requestId) => rental.endRentalSlot(db, actor, {
    requestId, slotId: slot.id, endDate: '2025-02-28', expectedVersion: 1, reason: 'Fixture',
  }), 'aborted');
  assert.equal((await db.doc('rentalSlots/' + slot.id).get()).get('version'), 2);
}

async function profiles() {
  const student = { id: 'S1', name: 'Fixture', startDate: '2024-02-29T00:00:00.000Z', parentPhone: '0900000000' };
  const save = patch => executeTrainingWrite(db, actors[0], write('saveStudent', { ...student, ...patch }));
  await invalid(save({ parentPhone: 900000000 }));
  await invalid(save({ studentPhone: ['0900000000'] }));
  await invalid(save({ baseTuition: true }));
  await invalid(save({ startDate: '2024-02-30' }));
  await invalid(save({ classId: 'A/B' }));
  await invalid(executeTrainingWrite(db, actors[0], write('saveClass', {
    id: 'C1', name: 'Fixture', schedule: [{ weekday: 1, startTime: '09:00', endTime: '09:70' }],
  })));
  await invalid(executeTrainingWrite(db, actors[0], write('saveTeacher', { name: 'Fixture', id: 'T1', phone: 900000000 })));
  await save({});
  assert.equal((await db.doc('students/S1').get()).get('parentPhone'), student.parentPhone);
  const exam = { id: 'A1', title: 'Quiz', classId: 'C1', scale: 10, assessmentDate: '2025-01-01', rosterStudentIds: ['S1'] };
  await invalid(executeScoresWrite(db, actors[0], write('saveAssessment', { ...exam, scale: true })));
  await executeScoresWrite(db, actors[0], write('saveAssessment', exam));
  await invalid(executeScoresWrite(db, actors[0], write('saveScores', { id: exam.id, entries: [{ studentId: 'S1', score: false }] }, 1)));
  for (const patch of [{ tuitionDueDay: 32 }, { defaultTuition: -1 }, { bankAccount: 123 }, { unknown: 1 }]) {
    await invalid(executeReportsWrite(db, actors[0], write('saveAppSettings', patch)));
  }
  const settings = actors.map(() => write('saveAppSettings', { tuitionDueDay: 15 }));
  await race((actor, i) => executeReportsWrite(db, actor, settings[i]), 'aborted');
}

async function main() {
  try {
    await profiles();
    await finance();
    await lessons();
    await rooms();
    console.log('PASS Firebase validation, replay and concurrent writes');
  } finally {
    await deleteApp(app);
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
