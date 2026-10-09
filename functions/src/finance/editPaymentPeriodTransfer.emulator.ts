import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { executeFinanceWrite } from './service';
import type { Actor } from '../shared/contracts';

async function main() {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Firestore emulator required');
  initializeApp({ projectId: 'demo-nk-local' });
  const db = getFirestore();
  const actor: Actor = { uid: 'receipt-edit-test', role: 'owner', capabilities: ['finance.edit'] };
  const studentId = 'EDIT_TEST';
  const sourceId = 'period-2026-07-01';
  const targetId = 'period-2026-09-01';
  await db.doc(`tuitionAccounts/${studentId}/periods/${sourceId}`).set({ studentId, amountDue: 500000, amountPaid: 250000, refundedAmount: 0, balance: 250000, status: 'partial', dueDate: '2026-07-01', version: 1, periodStart: '2026-07-01', periodEndExclusive: '2026-08-01', tuitionMonth: 7, tuitionYear: 2026 });
  await db.doc(`tuitionAccounts/${studentId}/periods/${targetId}`).set({ studentId, amountDue: 500000, amountPaid: 0, refundedAmount: 0, balance: 500000, status: 'unpaid', dueDate: '2026-09-01', version: 1, periodStart: '2026-09-01', periodEndExclusive: '2026-10-01', tuitionMonth: 9, tuitionYear: 2026 });
  await db.doc('payments/PT_EDIT_TEST').set({ receiptNumber: 'PT_EDIT_TEST', studentId, classId: 'TEST', tuitionPeriodId: sourceId, periodStart: '2026-07-01', periodEndExclusive: '2026-08-01', paidDate: '2026-10-05', amount: 250000, method: 'cash', payerName: 'Test', collectorName: 'Test', description: 'Test', note: '', status: 'confirmed', version: 1, documentSnapshot: { tuitionPeriodId: sourceId, tuitionMonth: 7, tuitionYear: 2026, amount: 250000, status: 'confirmed' } });
  const command = { action: 'updatePayment', command: { requestId: randomUUID(), expectedVersion: 1, payload: { id: 'PT_EDIT_TEST', tuitionPeriodId: targetId, paidDate: '2026-10-05', amount: 300000 } } };
  const result = await executeFinanceWrite(db, actor, command) as Record<string, unknown>;
  assert.deepEqual(await executeFinanceWrite(db, actor, command), result);
  assert.equal(result.tuitionPeriodId, targetId);
  assert.equal(result.periodVersion, 2);
  assert.equal(result.amountPaid, 300000);
  assert.equal(result.previousTuitionPeriodId, sourceId);
  assert.equal(result.previousPeriodVersion, 2);
  assert.equal(result.previousAmountPaid, 0);
  assert.equal(result.previousBalance, 500000);
  const [payment, source, target, revision, audit] = await Promise.all([
    db.doc('payments/PT_EDIT_TEST').get(),
    db.doc(`tuitionAccounts/${studentId}/periods/${sourceId}`).get(),
    db.doc(`tuitionAccounts/${studentId}/periods/${targetId}`).get(),
    db.doc('payments/PT_EDIT_TEST/revisions/2').get(),
    db.collection('auditLogs').where('requestId', '==', command.command.requestId).get(),
  ]);
  assert.equal(payment.get('tuitionPeriodId'), targetId);
  assert.equal(payment.get('amount'), 300000);
  assert.equal(payment.get('documentSnapshot.tuitionMonth'), 9);
  assert.equal(source.get('amountPaid'), 0);
  assert.equal(source.get('balance'), 500000);
  assert.equal(target.get('amountPaid'), 300000);
  assert.equal(target.get('balance'), 200000);
  assert.equal(revision.exists, true);
  assert.equal(audit.size, 1);
  assert.equal(audit.docs[0].get('resultCode'), 'SUCCESS');
  console.log('Confirmed receipt edit and period transfer emulator audit PASS');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
