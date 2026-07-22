import assert from 'node:assert/strict';

import { lockedDomainCapabilities } from './capabilities';
import { canonicalJson, normalizeAuditMetadata, payloadHash } from './idempotency';
import { sanitizeMetadata } from './logging';
import { evaluateDomainWriteAccess, parseWriteCommand } from './mutations';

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

assert.deepEqual(
  sanitizeMetadata({ requestId: 'safe', phone: '0123456789', adminToken: 'secret', outcome: 'success' }),
  { requestId: 'safe', outcome: 'success' },
);

console.log('firebase functions foundation tests ok');
