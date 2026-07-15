import assert from 'node:assert/strict';

import { lockedDomainCapabilities } from './capabilities';
import { canonicalJson, payloadHash } from './idempotency';
import { sanitizeMetadata } from './logging';

const locked = lockedDomainCapabilities();
assert.equal(Object.values(locked).every(domain => !domain.writesEnabled && domain.writeSource === 'locked'), true);

assert.equal(canonicalJson({ b: 2, a: 1 }), canonicalJson({ a: 1, b: 2 }));
assert.equal(payloadHash({ b: 2, a: 1 }), payloadHash({ a: 1, b: 2 }));
assert.notEqual(payloadHash({ amount: 1 }), payloadHash({ amount: 2 }));

assert.deepEqual(
  sanitizeMetadata({ requestId: 'safe', phone: '0123456789', adminToken: 'secret', outcome: 'success' }),
  { requestId: 'safe', outcome: 'success' },
);

console.log('firebase functions foundation tests ok');
