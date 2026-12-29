import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { endRentalSlot, rebuildRentalPeriods, reconcileRentalMonth } from './service';
import type { Actor } from '../shared/contracts';

async function main() {
  const projectId = process.env.GCLOUD_PROJECT || 'demo-nk-rental-end';
  if (!projectId.startsWith('demo-') || !process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Only demo Firestore emulator is allowed.');
  const app = initializeApp({ projectId });
  const db = getFirestore(app);
  const id = `end-${randomUUID()}`;
  const now = Timestamp.now();
  const actor = { uid: 'owner-test', role: 'owner', capabilities: [] } as Actor;
  const slot = { id, schemaVersion: 1, version: 1, name: 'Test suất', normalizedName: 'test', renterName: 'A', phone: '0900000000', roomName: 'Phòng học', startDate: '2026-07-01', endDate: '2026-12-31', status: 'active', pricePlanId: 'plan', unitPrice: 60000, airConditioning: false, scheduleRuleCount: 2, note: '', createdAt: now, createdBy: actor.uid, updatedAt: now, updatedBy: actor.uid };
  const base = { schemaVersion: 1, version: 1, slotId: id, slotNameSnapshot: slot.name, plannedSessions: 8, billableSessions: 8, unitPrice: 60000, amountDue: 480000, amountPaid: 0, balance: 480000, status: 'unpaid', frozen: false, createdAt: now, updatedAt: now, sourceFingerprint: 'test', calculationVersion: 1 };
  try {
    await db.doc(`rentalSlots/${id}`).set(slot);
    for (const weekday of [2, 4]) await db.doc(`rentalSlots/${id}/scheduleRules/r-${weekday}`).set({ schemaVersion: 1, version: 1, slotId: id, slotName: slot.name, slotStatus: 'active', roomName: slot.roomName, weekday, startTime: '09:00', endTime: '10:30', activeFrom: slot.startDate, activeTo: null });
    await db.doc(`rentalPeriods/${id}_2026-07`).set({ ...base, monthKey: '2026-07', startDate: '2026-07-01', endDate: '2026-07-31', dueDate: '2026-07-30', frozen: true, amountPaid: 480000, balance: 0, status: 'paid', paymentId: 'old-payment' });
    await db.doc(`rentalPeriods/${id}_2026-08`).set({ ...base, monthKey: '2026-08', startDate: '2026-08-01', endDate: '2026-08-31', dueDate: '2026-08-27' });
    await db.doc(`rentalPeriods/${id}_2026-09`).set({ ...base, monthKey: '2026-09', startDate: '2026-09-01', endDate: '2026-09-30', dueDate: '2026-09-29' });
    // The second period needs a real parent and two billable sessions for reconciliation.
    const other = db.doc(`rentalSlots/${id}-other`);
    await other.set({ ...slot, id: other.id, startDate: '2026-09-01', endDate: '2026-09-03' });
    for (const weekday of [2, 4]) await other.collection('scheduleRules').doc('r-' + weekday).set({
      version: 1, slotId: other.id, weekday, startTime: '11:00', endTime: '12:30', activeFrom: '2026-09-01',
    });
    await rebuildRentalPeriods(db, actor, { requestId: randomUUID(), monthKey: '2026-09', slotId: other.id });
    const input = { requestId: randomUUID(), slotId: id, expectedVersion: 1, endDate: '2026-08-15', reason: 'Ngừng thuê' };
    await assert.rejects(endRentalSlot(db, actor, { ...input, requestId: randomUUID(), expectedVersion: 9 }));
    assert.equal((await db.doc(`rentalPeriods/${id}_2026-09`).get()).get('amountDue'), 480000);
    const result = await endRentalSlot(db, actor, input);
    assert.deepEqual(await endRentalSlot(db, actor, input), result, 'same request safely replays');
    const frozen = await db.doc(`rentalPeriods/${id}_2026-07`).get();
    assert.equal(frozen.get('version'), 1); assert.equal(frozen.get('amountPaid'), 480000);
    const partial = await db.doc(`rentalPeriods/${id}_2026-08`).get();
    assert.equal(partial.get('plannedSessions'), 4); assert.equal(partial.get('amountDue'), 240000);
    assert.equal((await db.doc(`rentalPeriods/${id}_2026-09`).get()).get('balance'), 0);
    const summary = await db.doc('monthlySummaries/rental_2026-09').get();
    assert.equal(summary.get('amountDue'), 120000, 'other slots remain in month total');
    assert.equal((await reconcileRentalMonth(db, { monthKey: '2026-09', requestId: randomUUID() })).ok, true, 'retained zero period is not an integrity warning');
    assert.equal((await db.doc(`rentalSlots/${id}/scheduleRules/r-2`).get()).get('slotStatus'), 'ended');
    assert.equal((await db.doc(`rentalSlots/${id}`).get()).get('version'), 2);
    const audit = await db.collection('auditLogs').where('requestId', '==', input.requestId).get();
    assert.equal(audit.size, 1);
    await assert.rejects(endRentalSlot(db, actor, { ...input, requestId: randomUUID(), expectedVersion: 2 }));
    console.log('Rental end-slot emulator: atomic/version/replay/frozen/future/month totals PASS');
  } finally { await deleteApp(app); }
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
