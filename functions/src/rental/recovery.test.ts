import assert from 'node:assert/strict';

import { Timestamp } from 'firebase-admin/firestore';

import { decodeFirestoreValue, encodeFirestoreValue } from './recovery';

const timestamp = Timestamp.fromDate(new Date('2026-07-16T12:00:00.000Z'));
const encoded = encodeFirestoreValue({
  createdAt: timestamp,
  nested: { approvedAt: '2026-07-16T00:00:00.000+07:00' },
  bytes: Buffer.from('rental-recovery'),
});
const decoded = decodeFirestoreValue(encoded) as { createdAt: Timestamp; nested: { approvedAt: string }; bytes: Buffer };

assert.equal(decoded.createdAt.toDate().toISOString(), '2026-07-16T12:00:00.000Z');
assert.equal(decoded.nested.approvedAt, '2026-07-16T00:00:00.000+07:00');
assert.equal(decoded.bytes.toString('utf8'), 'rental-recovery');

console.log('firebase rental recovery tests ok');
