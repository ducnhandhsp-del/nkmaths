import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import type { Actor } from '../shared/contracts';
import { executeFinanceWrite } from './service';

async function main() {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Firestore emulator required');
  initializeApp({ projectId: 'demo-nk-local' });
  const db = getFirestore();
  const actor: Actor = { uid: 'void-summary-test', role: 'owner', capabilities: ['finance.void', 'finance.edit'] };
  const month = '2098-07';
  const summary = db.doc(`monthlySummaries/${month}-finance`);
  const studentId = 'VOID_SUMMARY';
  const periodId = 'period-2098-07-01';
  const period = db.doc(`tuitionAccounts/${studentId}/periods/${periodId}`);
  const cycle = db.doc(`tuitionAccounts/${studentId}/cycles/cycle-001`);
  await period.set({ studentId, amountDue: 100000, amountPaid: 100000, refundedAmount: 0, balance: 0, status: 'paid', version: 1 });
  await cycle.set({ amountDue: 200000, actualPaidAmount: 200000, status: 'paid', statusBeforePayment: 'overdue', version: 1 });
  await db.doc(`tuitionAccounts/${studentId}`).set({ outstandingAmount: 0, collectibleCycleCount: 0, paidCycleCount: 1, status: 'paid', version: 1 });
  const payments = [
    { id: 'PT_VOID_MONTH', amount: 100000, tuitionPeriodId: periodId },
    { id: 'PT_VOID_CYCLE', amount: 200000, tuitionCycleId: 'cycle-001' },
    { id: 'PT_VOID_UNLINKED', amount: 300000 },
    { id: 'PT_VOID_REMAIN', amount: 400000 },
  ];
  for (const payment of payments) await db.doc(`payments/${payment.id}`).set({ ...payment, studentId, paidDate: `${month}-10`, status: 'confirmed', version: 1 });
  await db.doc('payments/PT_VOID_DRAFT').set({ studentId, paidDate: `${month}-10`, amount: 999000, status: 'draft', createdBy: actor.uid, version: 1 });
  await db.doc('expenses/PC_VOID').set({ expenseDate: `${month}-12`, amount: 50000, status: 'confirmed', version: 1 });
  await db.doc('expenses/PC_VOID_REMAIN').set({ expenseDate: `${month}-12`, amount: 20000, category: 'Operating', status: 'confirmed', version: 1 });
  await db.doc('expenses/PC_VOID_DRAFT').set({ expenseDate: `${month}-12`, amount: 999000, status: 'draft', createdBy: actor.uid, version: 1 });
  await summary.set({ paymentTotal: 1000000, paymentCount: 4, expenseTotal: 70000, expenseCount: 2 });
  const voidCommand = (action: string, id: string, expectedVersion = 1) => ({ action, command: { requestId: randomUUID(), expectedVersion, reason: 'Emulator verification', payload: { id } } });
  async function totals(paymentTotal: number, paymentCount: number, expenseTotal: number, expenseCount: number) {
    const snap = await summary.get();
    assert.equal(snap.get('paymentTotal'), paymentTotal);
    assert.equal(snap.get('paymentCount'), paymentCount);
    assert.equal(snap.get('expenseTotal'), expenseTotal);
    assert.equal(snap.get('expenseCount'), expenseCount);
  }
  const command = voidCommand('voidPayment', 'PT_VOID_MONTH');
  for (const [action, id] of [['voidPayment', 'PT_VOID_MONTH'], ['voidExpense', 'PC_VOID']]) {
    await assert.rejects(executeFinanceWrite(db, actor, { action, command: { requestId: randomUUID(), reason: 'missing version', payload: { id } } }), /phiên bản/);
  }
  // Another editor changed the document after confirmation was opened.
  await db.doc('payments/PT_VOID_MONTH').update({ version: 2 });
  await assert.rejects(executeFinanceWrite(db, actor, command), /Dữ liệu đã thay đổi/);
  assert.equal((await db.doc('payments/PT_VOID_MONTH').get()).get('status'), 'confirmed');
  await totals(1000000, 4, 70000, 2);
  await db.doc('payments/PT_VOID_MONTH').update({ version: 1 });
  const result = await executeFinanceWrite(db, actor, command);
  await totals(900000, 3, 70000, 2);
  assert.equal((await period.get()).get('amountPaid'), 0);
  assert.equal((await period.get()).get('balance'), 100000);
  assert.deepEqual(await executeFinanceWrite(db, actor, command), result);
  await totals(900000, 3, 70000, 2);
  assert.equal((await db.doc('payments/PT_VOID_MONTH').get()).get('version'), 2);
  assert.equal((await db.collection('auditLogs').where('requestId', '==', command.command.requestId).get()).size, 1);
  await executeFinanceWrite(db, actor, voidCommand('voidPayment', 'PT_VOID_CYCLE'));
  await totals(700000, 2, 70000, 2);
  assert.equal((await cycle.get()).get('actualPaidAmount'), 0);
  assert.equal((await db.doc(`tuitionAccounts/${studentId}`).get()).get('outstandingAmount'), 200000);
  await executeFinanceWrite(db, actor, voidCommand('voidPayment', 'PT_VOID_UNLINKED'));
  await totals(400000, 1, 70000, 2);
  await executeFinanceWrite(db, actor, voidCommand('voidPayment', 'PT_VOID_DRAFT'));
  await totals(400000, 1, 70000, 2);
  await assert.rejects(executeFinanceWrite(db, actor, voidCommand('voidExpense', 'PC_VOID', 2)), /Dữ liệu đã thay đổi/);
  await totals(400000, 1, 70000, 2);
  const expenseCommand = voidCommand('voidExpense', 'PC_VOID');
  const expenseResult = await executeFinanceWrite(db, actor, expenseCommand);
  await totals(400000, 1, 20000, 1);
  assert.deepEqual(await executeFinanceWrite(db, actor, expenseCommand), expenseResult);
  await totals(400000, 1, 20000, 1);
  await executeFinanceWrite(db, actor, voidCommand('voidExpense', 'PC_VOID_DRAFT'));
  await totals(400000, 1, 20000, 1);
  await executeFinanceWrite(db, actor, { action: 'updateExpense', command: { requestId: randomUUID(), expectedVersion: 1, payload: { id: 'PC_VOID_REMAIN', expenseDate: '2098-08-01', amount: 20000 } } });
  await totals(400000, 1, 0, 0);
  assert.equal((await db.doc('monthlySummaries/2098-08-finance').get()).get('expenseTotal'), 20000);
  await executeFinanceWrite(db, actor, voidCommand('voidExpense', 'PC_VOID_REMAIN', 2));
  assert.equal((await db.doc('monthlySummaries/2098-08-finance').get()).get('expenseTotal'), 0);
  assert.equal((await db.doc('monthlySummaries/2098-08-finance').get()).get('expenseCount'), 0);
  await totals(400000, 1, 0, 0);
  console.log('Void cash summaries: monthly/cycle/unlinked receipts, expenses, replay, draft, conflict and date transfer PASS');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
