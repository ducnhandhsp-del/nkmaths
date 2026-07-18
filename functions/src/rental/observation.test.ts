import assert from 'node:assert/strict';

import { Timestamp } from 'firebase-admin/firestore';

import { normalizeRentalObservationValue } from './observation';

const source = normalizeRentalObservationValue({
  schemaVersion: 1,
  amountDue: 360_000,
  migrationBatchId: 'fresh-source-snapshot',
  createdAt: '2026-07-18T00:00:00.000Z',
  computedAt: '2026-07-18T00:00:00.000Z',
  paidAt: '2026-07-18T00:00:00.000Z',
  requestId: 'migration:fresh-source-snapshot',
  migrationResolution: { reason: 'fresh approval wording' },
  nested: { updatedBy: 'migration', status: 'unpaid' },
});
const firebase = normalizeRentalObservationValue({
  schemaVersion: 1,
  amountDue: 360_000,
  migrationBatchId: 'original-import-batch',
  createdAt: Timestamp.fromDate(new Date('2026-07-16T00:00:00.000Z')),
  computedAt: Timestamp.fromDate(new Date('2026-07-16T00:00:00.000Z')),
  paidAt: Timestamp.fromDate(new Date('2026-07-16T00:00:00.000Z')),
  requestId: 'migration:original-import-batch',
  migrationResolution: { reason: 'original approval wording' },
  nested: { updatedBy: 'owner', status: 'unpaid' },
});
assert.deepEqual(source, firebase);
assert.notDeepEqual(source, normalizeRentalObservationValue({ schemaVersion: 1, amountDue: 420_000, nested: { status: 'unpaid' } }));

console.log('firebase rental observation tests ok');
