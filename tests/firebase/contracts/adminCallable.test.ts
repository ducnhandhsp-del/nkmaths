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

let blockedWrites = 0;
let finishPreparation: (() => void) | undefined;
await assert.rejects(invokeAdminCallableWith({
  preparationTimeoutMs: 5,
  ensureAccess: () => new Promise<void>(resolve => { finishPreparation = resolve; }),
  invoke: async () => { blockedWrites++; return {}; },
}), (error: any) => error.code === 'auth/network-request-failed' && error.message.includes('Nội dung vẫn được giữ'));
finishPreparation?.();
await new Promise(resolve => setTimeout(resolve, 10));
assert.equal(blockedWrites, 0, 'late auth resolution after timeout must never start a write');

await assert.rejects(invokeAdminCallableWith({
  ensureAccess: async () => { throw Object.assign(new Error('Firebase raw auth failure'), { code: 'auth/network-request-failed' }); },
  invoke: async () => { blockedWrites++; },
}), /Không kết nối được dịch vụ đăng nhập/);
assert.equal(blockedWrites, 0);

let networkAttempts = 0;
await assert.rejects(invokeAdminCallableWith({
  ensureAccess: async () => undefined,
  invoke: async () => { networkAttempts++; throw Object.assign(new Error('network lost'), { code: 'functions/unavailable' }); },
}), /network lost/);
assert.equal(networkAttempts, 1, 'uncertain writes must not be automatically retried');

let expiredAttempts = 0;
await assert.rejects(invokeAdminCallableWith({
  preparationTimeoutMs: 5,
  ensureAccess: async force => { if (force) await new Promise(() => {}); },
  invoke: async () => { expiredAttempts++; throw Object.assign(new Error('Unauthenticated'), { code: 'functions/unauthenticated' }); },
}), /Không kết nối được dịch vụ đăng nhập/);
assert.equal(expiredAttempts, 1, 'failed forced refresh cannot send a second command');
console.log('auth preparation deadline and retry safety tests passed');
