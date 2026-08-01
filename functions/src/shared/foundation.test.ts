import assert from 'node:assert/strict';

import { lockedDomainCapabilities } from './capabilities';
import { canonicalJson, normalizeAuditMetadata, payloadHash } from './idempotency';
import { safeErrorMetadata, sanitizeMetadata } from './logging';
import { evaluateDomainWriteAccess, parseWriteCommand } from './mutations';
import { hasCapability, resolveActorCapabilities } from './permissions';

const locked = lockedDomainCapabilities();
assert.equal(Object.values(locked).every(domain => !domain.writesEnabled && domain.writeSource === 'locked'), true);

assert.equal(canonicalJson({ b: 2, a: 1 }), canonicalJson({ a: 1, b: 2 }));
assert.equal(payloadHash({ b: 2, a: 1 }), payloadHash({ a: 1, b: 2 }));
assert.notEqual(payloadHash({ amount: 1 }), payloadHash({ amount: 2 }));

assert.deepEqual(normalizeAuditMetadata({
  changedFields: ['name', 'phone', 'bad field'], previousVersion: 1, nextVersion: 2,
  before: { phone: '0900000000' }, after: { phone: '0911111111' }, payload: { secret: true },
}), {
  changedFields: ['name', 'phone'], previousVersion: 1, nextVersion: 2,
  beforeHash: payloadHash({ phone: '0900000000' }), afterHash: payloadHash({ phone: '0911111111' }),
});

const writeRouting = {
  globalWriteLocked: false,
  domains: {
    training: {
      state: 'FIREBASE_WRITE', readSource: 'firebase', writeSource: 'firebase', writesEnabled: true,
      writeContract: 'training-write-v1', writePilotExpiresAt: '2026-08-31T23:59:59.000+07:00',
    },
  },
};
assert.equal(evaluateDomainWriteAccess(writeRouting, 'training', 'training-write-v1', Date.parse('2026-08-01T00:00:00+07:00')).allowed, true);
assert.equal(evaluateDomainWriteAccess({ ...writeRouting, globalWriteLocked: true }, 'training', 'training-write-v1').code, 'GLOBAL_WRITE_LOCKED');
assert.equal(evaluateDomainWriteAccess(writeRouting, 'training', 'wrong-contract').code, 'WRITE_CONTRACT_MISMATCH');
assert.equal(evaluateDomainWriteAccess(writeRouting, 'training', 'training-write-v1', Date.parse('2026-09-01T00:00:00+07:00')).code, 'WRITE_PILOT_EXPIRED');

assert.deepEqual(parseWriteCommand({
  requestId: '00000000-0000-4000-8000-000000000201', payload: { name: 'Fixture' }, expectedVersion: 1,
}), {
  requestId: '00000000-0000-4000-8000-000000000201', payload: { name: 'Fixture' }, expectedVersion: 1,
});
assert.throws(() => parseWriteCommand({ requestId: 'bad', payload: {} }));

const ownerCapabilities = resolveActorCapabilities('owner', []);
const adminCapabilities = resolveActorCapabilities('admin', ['finance.confirm', 'reports.rebuild', 'unknown']);
assert.equal(ownerCapabilities.includes('reports.rebuild'), true);
assert.equal(adminCapabilities.includes('finance.create'), true);
assert.equal(adminCapabilities.includes('finance.confirm'), true);
assert.equal(adminCapabilities.includes('reports.rebuild'), false);
assert.equal(hasCapability({ uid: 'owner', role: 'owner', capabilities: ownerCapabilities }, 'data.migrate'), true);
assert.equal(hasCapability({ uid: 'admin', role: 'admin', capabilities: adminCapabilities }, 'finance.void'), false);

assert.deepEqual(
  sanitizeMetadata({ requestId: 'safe', phone: '0123456789', adminToken: 'secret', outcome: 'success' }),
  { requestId: 'safe', outcome: 'success' },
);

const safeIndexError = safeErrorMetadata(Object.assign(
  new Error('9 FAILED_PRECONDITION: The query requires a COLLECTION_GROUP_ASC index for collection attendance and field studentId.'),
  { code: 9 },
));
assert.equal(safeIndexError.errorReason, 'FIRESTORE_COLLECTION_GROUP_INDEX_MISSING');
assert.equal(safeIndexError.errorCode, 9);
assert.equal(typeof safeIndexError.errorFingerprint, 'string');
assert.equal(JSON.stringify(safeIndexError).includes('studentId'), false);

console.log('firebase functions foundation tests ok');
