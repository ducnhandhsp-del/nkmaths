import assert from 'node:assert/strict';

import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';

const baseUrl = 'http://127.0.0.1:5001/demo-nk-local/asia-southeast1/foundationHealth';
const callableUrl = 'http://127.0.0.1:5001/demo-nk-local/asia-southeast1/systemGetCapabilities';

const response = await fetch(baseUrl, { headers: { Accept: 'application/json' } });
assert.equal(response.status, 200);
assert.match(response.headers.get('cache-control') || '', /no-store/);
const body = await response.json() as Record<string, unknown>;
assert.equal(body.ok, true);
assert.equal(body.environment, 'local');
assert.equal(body.region, 'asia-southeast1');
assert.equal(body.contractVersion, 'system-capabilities-v1');

const rejected = await fetch(baseUrl, { method: 'POST' });
assert.equal(rejected.status, 405);

const authResponse = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'owner@example.test', password: 'local-only-password', returnSecureToken: true }),
});
assert.equal(authResponse.status, 200);
const authData = await authResponse.json() as { localId: string; idToken: string };
assert.ok(authData.localId);
assert.ok(authData.idToken);

const claimsResponse = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-api-key', {
  method: 'POST',
  headers: {
    Authorization: 'Bearer owner',
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    localId: authData.localId,
    customAttributes: JSON.stringify({ role: 'owner', appAccess: true }),
  }),
});
assert.equal(claimsResponse.status, 200);

const renewedAuthResponse = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'owner@example.test', password: 'local-only-password', returnSecureToken: true }),
});
assert.equal(renewedAuthResponse.status, 200);
const renewedAuthData = await renewedAuthResponse.json() as { idToken: string };
assert.ok(renewedAuthData.idToken);

const testEnv = await initializeTestEnvironment({
  projectId: 'demo-nk-local',
  firestore: { host: '127.0.0.1', port: 8080 },
});

try {
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, `users/${authData.localId}`), { role: 'owner', status: 'active' });
    await setDoc(doc(db, 'settings/backendRouting'), { globalWriteLocked: true, domains: {} });
  });

  const capabilityResponse = await fetch(callableUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${renewedAuthData.idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ data: { requestId: '00000000-0000-4000-8000-000000000001' } }),
  });
  assert.equal(capabilityResponse.status, 200);
  const capabilityBody = await capabilityResponse.json() as {
    result: { ok: boolean; data: { environment: string; maintenance: { globalWriteLocked: boolean }; domains: Record<string, { writesEnabled: boolean; writeSource: string }> } };
  };
  assert.equal(capabilityBody.result.ok, true);
  assert.equal(capabilityBody.result.data.environment, 'local');
  assert.equal(capabilityBody.result.data.maintenance.globalWriteLocked, true);
  assert.equal(Object.values(capabilityBody.result.data.domains).every(domain => !domain.writesEnabled && domain.writeSource === 'locked'), true);

  const unauthenticated = await fetch(callableUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: { requestId: '00000000-0000-4000-8000-000000000002' } }),
  });
  assert.notEqual(unauthenticated.status, 200);
} finally {
  await testEnv.cleanup();
}

console.log('firebase functions emulator integration tests ok');
