// Compiled Functions against isolated demo data. No access to a live project.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createRequire } = require('node:module');
const { test, after } = require('node:test');
const fromFunctions = createRequire(require.resolve('../../../functions/package.json'));
const { initializeApp, deleteApp } = fromFunctions('firebase-admin/app');
const { getFirestore } = fromFunctions('firebase-admin/firestore');
const { executeFinanceWrite } = fromFunctions('./lib/finance/service');
const { ensureCurrentStudentTuition } = fromFunctions('./lib/finance/tuitionPeriodSweep');
const { executeTrainingWrite } = fromFunctions('./lib/training/service');
const { resolveActorCapabilities } = fromFunctions('./lib/shared/permissions');
const { createRentalSlot, updateRentalSlot, rebuildRentalPeriods, collectRentalPeriod, voidRentalPayment,
  reconcileRentalMonth, endRentalSlot } = fromFunctions('./lib/rental/service');
const { runRentalIntegritySweep } = fromFunctions('./lib/rental/integrity');

assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^127\.0\.0\.1:\d+$/);
const app = initializeApp({ projectId: 'demo-edge-' + randomUUID().slice(0, 8) });
const db = getFirestore(app);
after(() => deleteApp(app));
const actor = { uid: 'test-owner', role: 'owner', capabilities: resolveActorCapabilities('owner', []) };
const cmd = (action, payload, expectedVersion) => ({
  action, command: { requestId: randomUUID(), payload, expectedVersion, reason: 'Kiểm thử đối soát' },
});
const finance = input => executeFinanceWrite(db, actor, input);
const period = (studentId, start) => db.doc('tuitionAccounts/' + studentId + '/periods/period-' + start);
const row = (studentId, periodStart, periodEndExclusive) => ({
  studentId, periodStart, periodEndExclusive, dueDate: periodEndExclusive, version: 1, status: 'unpaid',
  amountPaid: 0, refundedAmount: 0, amountDue: 600000, balance: 600000, classId: 'A',
});
const receipt = (ref, id, amount) => cmd('savePayment', { id, studentId: ref.parent.parent.id,
  tuitionPeriodId: ref.id, amount, method: 'cash', paidDate: '2025-02-03' });

test('partial, excess, move across years, refund, reverse, void and replay conserve cash', async () => {
  const a = period('S', '2024-12-01'), b = period('S', '2025-01-01');
  await db.doc('students/S').set({ status: 'active', name: 'S' });
  await a.set(row('S', '2024-12-01', '2025-01-01'));
  await b.set(row('S', '2025-01-01', '2025-02-01'));
  await finance(receipt(a, 'P1', 300000));
  await finance(receipt(a, 'P2', 400000));
  assert.equal((await a.get()).get('amountPaid'), 700000);
  const moved = cmd('updatePayment', { id: 'P2', tuitionPeriodId: b.id, paidDate: '2025-03-01' }, 1);
  await finance(moved);
  const payment = await db.doc('payments/P2').get();
  assert.deepEqual([payment.get('tuitionMonth'), payment.get('tuitionYear'), payment.get('documentSnapshot.tuitionMonth')], [1, 2025, 1]);
  assert.equal((await a.get()).get('balance'), 300000);
  assert.equal((await b.get()).get('balance'), 200000);
  const summary = month => db.doc('monthlySummaries/2025-' + month + '-finance').get();
  assert.equal((await summary('02')).get('paymentTotal'), 300000);
  const refund = cmd('saveAdjustment', { id: 'R', paymentId: 'P2', type: 'refund', amount: 100000, effectiveDate: '2025-03-02' });
  await finance(refund);
  assert.equal((await b.get()).get('balance'), 300000);
  await assert.rejects(finance(cmd('voidPayment', { id: 'P2' }, 2)), /điều chỉnh/);
  assert.equal((await summary('03')).get('paymentTotal'), 400000);
  await finance(cmd('reverseAdjustment', { id: 'RR', adjustmentId: 'R', effectiveDate: '2025-03-03' }));
  const cancel = cmd('voidPayment', { id: 'P2' }, 2);
  const result = await finance(cancel);
  assert.deepEqual(await finance(cancel), result);
  const march = await summary('03');
  assert.deepEqual(['paymentTotal', 'paymentCount', 'expenseTotal', 'refundTotal'].map(k => march.get(k)), [0, 0, 0, 0]);
  assert.equal((await b.get()).get('balance'), 600000);
  assert.equal((await b.get()).get('status'), 'overdue');
});

test('void uses remaining receipts and preserves review even with a stale paid aggregate', async () => {
  const p = period('V', '2024-12-01');
  await db.doc('students/V').set({ name: 'V' });
  await p.set({ ...row('V', '2024-12-01', '2025-01-01'), status: 'reviewRequired', reviewRequired: true });
  await finance(receipt(p, 'V1', 100000));
  await finance(receipt(p, 'V2', 200000));
  await p.update({ amountPaid: 100000 });
  const race = await Promise.allSettled([1, 2].map(() => finance(cmd('voidPayment', { id: 'V1' }, 1))));
  assert.equal(race.filter(r => r.status === 'fulfilled').length, 1);
  const saved = await p.get();
  assert.deepEqual([saved.get('amountPaid'), saved.get('balance'), saved.get('status')], [200000, 400000, 'reviewRequired']);
});

test('manual ensure uses agreement version, refuses overlaps and cannot reopen cancellation', async () => {
  const studentId = 'E', agreementId = 'RATE-E-2025-01-01-abc123';
  await db.doc('students/E').set({ status: 'active', startDate: '01/01/2025', endDate: '01/04/2025' });
  await db.doc('tuitionAgreements/' + agreementId).set({ studentId, status: 'active', effectiveFrom: '2025-01-01', amount: 600000, version: 2, anchorDay: 1 });
  const ensure = (periodStart, version) => finance(cmd('ensureTuitionPeriod', { studentId, agreementId, periodStart }, version));
  await assert.rejects(ensure('2025-01-01', 1), /thay đổi/);
  await ensure('2025-01-01', 2);
  const p = period('E', '2025-01-01');
  await p.update({ status: 'cancelled' });
  await assert.rejects(finance(cmd('adjustTuitionPeriod', { studentId, periodStart: '2025-01-01', amountDue: 100000 }, 1)));
  await db.doc('tuitionAccounts/E/periods/legacy').set(row('E', '2025-02-02', '2025-03-02'));
  await assert.rejects(ensure('2025-02-01', 2), /trùng|chồng/i);
  await assert.rejects(ensure('2025-04-01', 2), /nghỉ/);
  assert.equal((await p.get()).get('status'), 'cancelled');
});

test('resume gap, current period only, class transfer preserves paid period and private rate', async () => {
  await db.doc('settings/backendRouting').set({ globalWriteLocked: false, domains: {
    finance: { state: 'FIREBASE_WRITE', readSource: 'firebase', writeSource: 'firebase', writesEnabled: true, writeContract: 'finance-v1' },
    rental: { readSource: 'firebase' },
  } });
  for (const id of ['A', 'B']) await db.doc('classes/' + id).set({ status: 'active', name: id, version: 1,
    tuitionCycleTarget: 12, defaultTuition: id === 'A' ? 600000 : 700000 });
  for (const id of ['PRIV', 'CLASS']) {
    await db.doc('students/' + id).set({ currentClassId: 'A', status: 'active', startDate: '2025-01-01', version: 1 });
    await db.doc('tuitionAgreements/OLD-' + id).set({ studentId: id, effectiveFrom: '2025-01-01', effectiveUntil: '2025-03-08', status: 'closed' });
    await db.doc('tuitionAgreements/NEW-' + id).set({ studentId: id, effectiveFrom: '2025-05-09', status: 'active',
      amount: id === 'PRIV' ? 500000 : 600000, anchorDay: 9, rateScope: id === 'PRIV' ? 'student' : 'class', classId: 'A', version: 1 });
    assert.equal((await ensureCurrentStudentTuition(db, id, '2025-04-10')).reason, 'no_current_agreement');
    assert.equal((await ensureCurrentStudentTuition(db, id, '2025-05-09')).status, 'created');
    const p = period(id, '2025-05-09');
    await finance(receipt(p, 'PAY-' + id, 250000));
    assert.equal((await p.get()).get('amountDue'), id === 'PRIV' ? 500000 : 600000);
  }
  await executeTrainingWrite(db, actor, cmd('transferStudents', { studentIds: ['PRIV', 'CLASS'], targetClassId: 'B', transferDate: '2025-05-21' }));
  for (const id of ['PRIV', 'CLASS']) {
    assert.equal((await period(id, '2025-05-09').get()).get('classId'), 'A');
    assert.equal((await db.doc('students/' + id).get()).get('currentClassId'), 'B');
    const rates = await db.collection('tuitionAgreements').where('studentId', '==', id).get();
    const changed = rates.docs.filter(d => d.get('classId') === 'B');
    assert.equal(changed.length, id === 'PRIV' ? 0 : 1);
    if (changed.length) {
      assert.equal(changed[0].get('amount'), 700000);
      assert.equal(changed[0].get('effectiveFrom'), (await db.doc('tuitionAgreements/NEW-' + id).get()).get('effectiveUntil'));
    }
  }
});

test('schedule edits, end date, frozen period, collision and monthly summary read-back', async () => {
  await db.doc('rentalPricePlans/plan').set({ status: 'active', unitPrice: 60000, durationMinutes: 90 });
  await db.doc('settings/backendRouting').set({ domains: { rental: { readSource: 'firebase' } } }, { merge: true });
  const monthKey = '2025-04';
  const slot = (name, startTime, endTime, startDate = '2025-04-01', endDate = '2025-05-31') => ({
    name, renterName: name, renterPhone: '0900000000', pricePlanId: 'plan', startDate, endDate,
    schedules: [2, 4].map(weekday => ({ weekday, startTime, endTime })),
  });
  const create = payload => createRentalSlot(db, actor, { requestId: randomUUID(), payload });
  const a = await create(slot('First', '08:00', '09:30'));
  const b = await create(slot('Second', '09:30', '11:00'));
  const edit = (endTime, endDate = '2025-05-31') => updateRentalSlot(db, actor, {
    requestId: randomUUID(), slotId: a.id, expectedVersion: 1, effectiveFrom: '2025-04-15',
    payload: slot('First', '08:00', endTime, '2025-04-01', endDate),
  });
  await assert.rejects(edit('09:31'), /Trùng/);
  await assert.rejects(edit('08:00'), /kết thúc/);
  const rebuild = monthKey => rebuildRentalPeriods(db, actor, { requestId: randomUUID(), monthKey });
  await rebuild(monthKey);
  await rebuild('2025-05');
  const ref = db.doc('rentalPeriods/' + a.id + '_' + monthKey);
  const collect = async () => collectRentalPeriod(db, actor, { requestId: randomUUID(), periodId: ref.id,
    expectedVersion: (await ref.get()).get('version'), paidDate: '2025-04-10', method: 'cash' });
  const paid = await collect();
  const frozen = await ref.get();
  await edit('09:20', '2025-04-30');
  const may = db.doc('rentalPeriods/' + a.id + '_2025-05');
  await assert.rejects(collectRentalPeriod(db, actor, { requestId: randomUUID(), periodId: may.id,
    expectedVersion: (await may.get()).get('version'), paidDate: '2025-04-25', method: 'cash' }), /Tính lại kỳ/);
  assert.equal((await db.collection('rentalPayments').get()).size, 1);
  await rebuild('2025-05');
  assert.equal((await db.doc('rentalPeriods/' + a.id + '_2025-05').get()).get('balance'), 0);
  await rebuild(monthKey);
  assert.ok(frozen.updateTime.isEqual((await ref.get()).updateTime));
  await voidRentalPayment(db, actor, { requestId: randomUUID(), paymentId: paid.paymentId, expectedVersion: 1, reason: 'Nhập nhầm' });
  await rebuild(monthKey);
  assert.equal((await ref.get()).get('balance'), paid.amount);
  await create(slot('Next', '08:00', '09:30', '2025-06-01', '2025-06-30'));
  const summary = db.doc('monthlySummaries/rental_' + monthKey);
  const reconcile = () => reconcileRentalMonth(db, { requestId: randomUUID(), monthKey });
  assert.equal((await reconcile()).ok, true);
  await summary.update({ balance: 1 });
  const drift = await runRentalIntegritySweep(db);
  assert.ok(drift.months.find(m => m.monthKey === monthKey).issues.some(i => i.code === 'SUMMARY_MISMATCH' && i.field === 'balance'));
  await rebuild(monthKey);
  const rules = await db.collection('rentalSlots/' + b.id + '/scheduleRules').get();
  await rules.docs[0].ref.update({ startTime: '09:19' });
  assert.ok((await reconcile()).issues.some(i => i.code === 'SCHEDULE_CONFLICT'));
  await rules.docs[0].ref.update({ startTime: '09:30' });
  await endRentalSlot(db, actor, { requestId: randomUUID(), slotId: b.id, expectedVersion: 1, endDate: '2025-04-15', reason: 'Trả phòng' });
  assert.equal((await reconcile()).ok, true);
});
