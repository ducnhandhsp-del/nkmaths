/** Focused PA01 release-gate probes. Firestore emulator only. */
/** Phase 3 acceptance probes. Run only against a demo Firestore emulator.
 * The initial ten assertions failed against the audited code and now gate the patch.
 * Keep this suite independent of Production and normal deploy scripts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import type { Actor } from '../shared/contracts';
import { executeReportsWrite } from '../reports/service';
import { executeFinanceWrite } from './service';

const projectId = process.env.GCLOUD_PROJECT || 'demo-nk-phase3';
if (!process.env.FIRESTORE_EMULATOR_HOST || !projectId.startsWith('demo-')) {
  throw new Error('Phase 3 probes require a demo Firestore emulator; production is forbidden.');
}
const app = initializeApp({ projectId });
const db = getFirestore(app);
const actor: Actor = { uid: 'phase3-local-auditor', role: 'owner', capabilities: ['finance.create', 'finance.confirm', 'finance.edit', 'finance.void', 'finance.adjust', 'finance.refund', 'reports.rebuild'] };
const prefix = randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase();
const command = (payload: Record<string, unknown>, expectedVersion?: number) => ({ requestId: randomUUID(), payload, ...(expectedVersion == null ? {} : { expectedVersion }) });
const probes: Array<[string, () => Promise<void>]> = [];
const probe = (name: string, fn: () => Promise<void>) => probes.push([name, fn]);

probe('PA01: confirmed period receipt updates cash summary atomically', async () => {
  const studentId = `P3S${prefix}`;
  const periodId = 'period-2026-10-01';
  const receiptId = `P3P${prefix}`;
  await db.doc(`students/${studentId}`).set({ name: 'Emulator fixture', status: 'active' });
  await db.doc(`tuitionAccounts/${studentId}/periods/${periodId}`).set({ studentId, periodStart: '2026-10-01', periodEndExclusive: '2026-11-01', tuitionMonth: 10, tuitionYear: 2026, amountDue: 600000, amountPaid: 0, refundedAmount: 0, balance: 600000, status: 'unpaid', version: 1 });
  await executeFinanceWrite(db, actor, { action: 'savePayment', command: command({ id: receiptId, studentId, tuitionPeriodId: periodId, paidDate: '2026-10-01', amount: 100000, method: 'cash' }) });
  assert.equal((await db.doc(`payments/${receiptId}`).get()).get('status'), 'confirmed', 'fixture must have a saved receipt');
  assert.equal((await db.doc('monthlySummaries/2026-10-finance').get()).get('paymentTotal'), 100000);
});

probe('PA01 sibling: confirmed expense updates cash summary atomically', async () => {
  const expenseId = `P3E${prefix}`;
  await executeFinanceWrite(db, actor, { action: 'saveExpense', command: command({ id: expenseId, expenseDate: '2026-09-01', amount: 50000, category: 'Operating' }) });
  assert.equal((await db.doc(`expenses/${expenseId}`).get()).get('status'), 'confirmed', 'fixture must have a saved expense');
  assert.equal((await db.doc('monthlySummaries/2026-09-finance').get()).get('expenseTotal'), 50000);
});

probe('PA01 sibling: confirmed refund adjustment updates cash summary atomically', async () => {
  const studentId = `P3R${prefix}`;
  const periodId = 'period-2026-08-01';
  const paymentId = `P3RP${prefix}`;
  await db.doc(`tuitionAccounts/${studentId}/periods/${periodId}`).set({ studentId, amountDue: 100000, amountPaid: 100000, refundedAmount: 0, balance: 0, status: 'paid', version: 1 });
  await db.doc(`payments/${paymentId}`).set({ studentId, tuitionPeriodId: periodId, paidDate: '2026-08-01', amount: 100000, status: 'confirmed', version: 1 });
  await executeFinanceWrite(db, actor, { action: 'saveAdjustment', command: { ...command({ id: `P3RA${prefix}`, paymentId, type: 'refund', amount: 50000, effectiveDate: '2026-08-02' }), reason: 'Emulator fixture' } });
  assert.equal((await db.doc('monthlySummaries/2026-08-finance').get()).get('refundTotal'), 50000);
});

probe('PA01: replay and concurrent receipts do not lose summary increments', async () => {
  const studentId = `P3I${prefix}`;
  const periodId = 'period-2026-05-01';
  await db.doc(`students/${studentId}`).set({ name: 'Idempotency fixture', status: 'active' });
  await db.doc(`tuitionAccounts/${studentId}/periods/${periodId}`).set({ studentId, periodStart: '2026-05-01', periodEndExclusive: '2026-06-01', amountDue: 500000, amountPaid: 0, refundedAmount: 0, balance: 500000, status: 'unpaid', version: 1 });
  const first = command({ id: `P3I1${prefix}`, studentId, tuitionPeriodId: periodId, paidDate: '2026-05-01', amount: 100000, method: 'cash' });
  await executeFinanceWrite(db, actor, { action: 'savePayment', command: first });
  await executeFinanceWrite(db, actor, { action: 'savePayment', command: first });
  assert.equal((await db.doc('monthlySummaries/2026-05-finance').get()).get('paymentTotal'), 100000);
  const second = command({ id: `P3I2${prefix}`, studentId, tuitionPeriodId: periodId, paidDate: '2026-05-02', amount: 100000, method: 'cash' });
  const third = command({ id: `P3I3${prefix}`, studentId, tuitionPeriodId: periodId, paidDate: '2026-05-03', amount: 100000, method: 'cash' });
  await Promise.all([
    executeFinanceWrite(db, actor, { action: 'savePayment', command: second }),
    executeFinanceWrite(db, actor, { action: 'savePayment', command: third }),
  ]);
  assert.equal((await db.doc('monthlySummaries/2026-05-finance').get()).get('paymentTotal'), 300000);
});

probe('PA01: payment edit moves cash month, then void reverses it', async () => {
  const studentId = `P3MV${prefix}`, periodId = 'period-2026-02-01', paymentId = `P3MP${prefix}`;
  await db.doc(`students/${studentId}`).set({ name: 'Month move fixture', status: 'active' });
  await db.doc(`tuitionAccounts/${studentId}/periods/${periodId}`).set({ studentId, periodStart: '2026-02-01', periodEndExclusive: '2026-03-01', amountDue: 300000, amountPaid: 0, refundedAmount: 0, balance: 300000, status: 'unpaid', version: 1 });
  await executeFinanceWrite(db, actor, { action: 'savePayment', command: command({ id: paymentId, studentId, tuitionPeriodId: periodId, paidDate: '2026-02-01', amount: 100000, method: 'cash' }) });
  await executeFinanceWrite(db, actor, { action: 'updatePayment', command: command({ id: paymentId, paidDate: '2026-03-01', amount: 150000 }, 1) });
  assert.equal((await db.doc('monthlySummaries/2026-02-finance').get()).get('paymentTotal'), 0);
  assert.equal((await db.doc('monthlySummaries/2026-03-finance').get()).get('paymentTotal'), 150000);
  await executeFinanceWrite(db, actor, { action: 'voidPayment', command: { ...command({ id: paymentId }, 2), reason: 'Emulator void fixture' } });
  assert.equal((await db.doc('monthlySummaries/2026-03-finance').get()).get('paymentTotal'), 0);
});

probe('PA01: concurrent monthly rebuild and receipt preserve ledger parity', async () => {
  const studentId = `P3B${prefix}`;
  const periodId = 'period-2026-04-01';
  const receiptId = `P3BP${prefix}`;
  await db.doc(`students/${studentId}`).set({ name: 'Rebuild fixture', status: 'active', startDate: '2026-04-01' });
  await db.doc(`tuitionAccounts/${studentId}/periods/${periodId}`).set({ studentId, periodStart: '2026-04-01', periodEndExclusive: '2026-05-01', amountDue: 200000, amountPaid: 0, refundedAmount: 0, balance: 200000, status: 'unpaid', version: 1 });
  await Promise.all([
    executeFinanceWrite(db, actor, { action: 'savePayment', command: command({ id: receiptId, studentId, tuitionPeriodId: periodId, paidDate: '2026-04-02', amount: 100000, method: 'cash' }) }),
    executeReportsWrite(db, actor, { action: 'rebuildMonthlySummaries', command: { ...command({ monthKey: '2026-04' }), reason: 'Emulator parity fixture' } }),
  ]);
  const confirmed = (await db.collection('payments').where('paidDate', '>=', '2026-04-01').where('paidDate', '<', '2026-05-01').get()).docs.filter(doc => doc.get('status') === 'confirmed');
  const summary = await db.doc('monthlySummaries/2026-04-finance').get();
  assert.equal(summary.get('paymentCount'), confirmed.length);
  assert.equal(summary.get('paymentTotal'), confirmed.reduce((total, doc) => total + Number(doc.get('amount') || 0), 0));
});

async function main() {
  let failed = 0;
  for (const [name, fn] of probes) {
    try { await fn(); console.log(`PASS ${name}`); }
    catch (error) { failed++; console.error(`RED ${name}: ${error instanceof Error ? error.message : String(error)}`); }
  }
  console.log(`Phase 3 emulator probes: ${failed}/${probes.length} red`);
  await deleteApp(app);
  if (failed) process.exitCode = 1;
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
