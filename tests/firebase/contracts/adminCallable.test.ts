import assert from 'node:assert/strict';

import { invokeAdminCallableWith } from '../../../src/firebase/callable';

const accessCalls: boolean[] = [];
let attempts = 0;
const recovered = await invokeAdminCallableWith<{ ok: boolean }>({
  ensureAccess: async force => { accessCalls.push(force); },
  invoke: async () => {
    attempts += 1;
    if (attempts === 1) throw Object.assign(new Error('Unauthenticated'), { code: 'functions/unauthenticated' });
    return { ok: true };
  },
});
assert.deepEqual(recovered, { ok: true });
assert.deepEqual(accessCalls, [false, true], 'unauthenticated retries once after a forced token refresh');
assert.equal(attempts, 2);

let nonAuthAttempts = 0;
await assert.rejects(
  invokeAdminCallableWith({
    ensureAccess: async () => undefined,
    invoke: async () => {
      nonAuthAttempts += 1;
      throw Object.assign(new Error('Permission denied'), { code: 'functions/permission-denied' });
    },
  }),
  /Permission denied/,
);
assert.equal(nonAuthAttempts, 1, 'non-auth failures are never retried');

console.log('firebase admin callable contract tests ok');
