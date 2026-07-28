import assert from 'node:assert/strict';
import { normalizeAdminTime } from '../../../src/data/adapters/firebase/adminWriteBridge';

assert.equal(normalizeAdminTime('14h'), '14:00');
assert.equal(normalizeAdminTime('14h00'), '14:00');
assert.equal(normalizeAdminTime('17:30'), '17:30');
assert.equal(normalizeAdminTime(' 7h30 '), '07:30');
assert.equal(normalizeAdminTime('T2 17h30'), '17:30');
assert.equal(normalizeAdminTime('24h'), '');
assert.equal(normalizeAdminTime('không rõ'), '');

console.log('admin write bridge time normalization: ok');
