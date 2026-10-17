import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import type { Actor } from '../shared/contracts';
import { executeFinanceWrite } from './service';

async function main() {
  const projectId = process.env.GCLOUD_PROJECT || 'demo-nk-cash-create';
  if (!projectId.startsWith('demo-') || !process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Only demo Firestore emulator is allowed.');
  const app = initializeApp({ projectId });
  const db = getFirestore(app);
  const actor: Actor = { uid: 'cash-create-test', role: 'owner', capabilities: ['finance.create', 'finance.confirm'] };
  const date = '2026-10-15';
  const requestId = randomUUID();
  const command = (id: string, amount: number, request: string) => ({
    action: 'saveExpense',
    command: { requestId: request, payload: { id, expenseDate: date, amount, category: 'Vận hành', content: 'Kiểm thử local' } },
  });
  try {
    const first = command(`PC_CREATE_${randomUUID()}`, 100_000, requestId);
    const second = command(`PC_CREATE_${randomUUID()}`, 50_000, randomUUID());
    await Promise.all([executeFinanceWrite(db, actor, first), executeFinanceWrite(db, actor, second)]);
    const summary = db.doc('monthlySummaries/2026-10-finance');
    assert.equal((await summary.get()).get('expenseCount'), 2);
    assert.equal((await summary.get()).get('expenseTotal'), 150_000);
    await executeFinanceWrite(db, actor, first);
    assert.equal((await summary.get()).get('expenseCount'), 2, 'replay must not count twice');
    assert.equal((await summary.get()).get('expenseTotal'), 150_000);
    console.log('Cash summary creation: concurrent writes and replay PASS');
  } finally {
    await deleteApp(app);
  }
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
