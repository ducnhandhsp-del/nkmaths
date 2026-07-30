import assert from 'node:assert/strict';

import { ensureAdminFirebaseAccessWith } from '../../../src/firebase/access';

const events: string[] = [];
let forceRefresh: boolean | undefined;
const user = {
  uid: 'owner-1',
  getIdTokenResult: async (force?: boolean) => {
    events.push('token');
    forceRefresh = force;
    return { claims: { role: 'owner' } };
  },
} as any;

const access = await ensureAdminFirebaseAccessWith({
  initializeAppCheck: async () => { events.push('app-check'); },
  getAuth: async () => ({
    authStateReady: async () => { events.push('auth-ready'); },
    currentUser: user,
  }),
}, { forceTokenRefresh: true });

assert.deepEqual(events, ['app-check', 'auth-ready', 'token']);
assert.equal(forceRefresh, true);
assert.equal(access.user.uid, 'owner-1');
assert.equal(access.role, 'owner');

await assert.rejects(
  ensureAdminFirebaseAccessWith({
    initializeAppCheck: async () => undefined,
    getAuth: async () => ({
      authStateReady: async () => undefined,
      currentUser: null,
    }),
  }),
  /Cần đăng nhập Google/,
);

const noRole = await ensureAdminFirebaseAccessWith({
  initializeAppCheck: async () => undefined,
  getAuth: async () => ({
    authStateReady: async () => undefined,
    currentUser: {
      uid: 'user-2',
      getIdTokenResult: async () => ({ claims: {} }),
    } as any,
  }),
});
assert.equal(noRole.role, undefined);

console.log('firebase admin access contract tests ok');
