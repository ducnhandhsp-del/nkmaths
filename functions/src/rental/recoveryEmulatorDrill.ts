import assert from 'node:assert/strict';

import { deleteApp, initializeApp } from 'firebase-admin/app';
import { Timestamp, getFirestore } from 'firebase-admin/firestore';

import { captureRentalBackup, parseRentalBackup, restoreRentalBackup, verifyRentalBackup } from './recovery';

async function clearEmulator(projectId: string): Promise<void> {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host) throw new Error('Recovery drill bắt buộc FIRESTORE_EMULATOR_HOST.');
  const response = await fetch(`http://${host}/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: 'DELETE' });
  if (!response.ok) throw new Error(`Không clear được Firestore Emulator: HTTP ${response.status}.`);
}

async function main(): Promise<void> {
  const projectId = process.env.GCLOUD_PROJECT || 'demo-nk-local';
  if (!projectId.startsWith('demo-') || !process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Recovery drill chỉ chạy trên project demo-* và Firestore Emulator.');
  await clearEmulator(projectId);
  const app = initializeApp({ projectId }, `rental-recovery-test-${Date.now()}`);
  const db = getFirestore(app);
  try {
    await db.doc('settings/backendRouting').set({
      globalWriteLocked: true,
      domains: { rental: { state: 'FIREBASE_READ', writeSource: 'locked', writesEnabled: false, migrationBatchId: 'rental-fixture' } },
      updatedAt: Timestamp.fromDate(new Date('2026-07-16T00:00:00.000Z')),
    });
    await db.doc('rentalSlots/slot-1').set({ id: 'slot-1', name: 'Hóa 12', migrationBatchId: 'rental-fixture' });
    await db.doc('rentalSlots/slot-1/scheduleRules/rule-1').set({ weekday: 2, startTime: '19:30', endTime: '21:00' });
    await db.doc('rentalPeriods/slot-1_2026-07').set({ slotId: 'slot-1', monthKey: '2026-07', amountDue: 780_000, amountPaid: 0 });
    await db.doc('monthlySummaries/rental_2026-07').set({ domain: 'rental', monthKey: '2026-07', amountDue: 780_000 });
    await db.doc('migrationBatches/rental-fixture').set({ domain: 'rental', status: 'verified' });
    await db.doc('auditLogs/rental-audit').set({ action: 'rentalCollectPeriod', entityType: 'rentalPayment' });
    await db.doc('auditLogs/unrelated-audit').set({ action: 'saveStudent', entityType: 'student' });
    await db.doc('idempotencyKeys/request-1').set({ action: 'rentalCollectPeriod', resultRef: 'rentalPayment/payment-1' });

    const manifest = await captureRentalBackup(db, 'ltnk-staging-20260715', '2026-07-16T12:00:00.000Z');
    assert.equal(manifest.controls.globalWriteLocked, true);
    assert.equal(manifest.documents.some(document => document.path === 'auditLogs/rental-audit'), true);
    assert.equal(manifest.documents.some(document => document.path === 'auditLogs/unrelated-audit'), false);
    assert.equal(parseRentalBackup(structuredClone(manifest)).contentChecksum, manifest.contentChecksum);
    const tampered = structuredClone(manifest);
    (tampered.documents[0].data as Record<string, unknown>).tampered = true;
    assert.throws(() => parseRentalBackup(tampered), /checksum/);

    await clearEmulator(projectId);
    const restored = await restoreRentalBackup(db, manifest);
    assert.equal(restored, manifest.documentCount);
    const verified = await verifyRentalBackup(db, manifest);
    assert.equal(verified.verified, true);
    assert.equal(verified.matched, manifest.documentCount);

    await db.doc('rentalPeriods/slot-1_2026-07').update({ amountDue: 1 });
    const drifted = await verifyRentalBackup(db, manifest);
    assert.equal(drifted.verified, false);
    assert.deepEqual(drifted.mismatches, [{ path: 'rentalPeriods/slot-1_2026-07', code: 'CONTENT_MISMATCH' }]);
    console.log(`firebase rental recovery emulator drill ok: restored=${restored} verified=${verified.matched}`);
  } finally {
    await clearEmulator(projectId);
    await deleteApp(app);
  }
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Rental recovery emulator drill failed.');
  process.exitCode = 1;
});
