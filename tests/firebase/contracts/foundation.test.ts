import assert from 'node:assert/strict';

import { assertDomainMutationAllowed, hasActionCapability, parseSystemCapabilitiesEnvelope } from '../../../src/data/contracts/capabilities';
import { createRepositoryContext } from '../../../src/data/repositories/repositoryFactory';
import { readFirebaseClientConfig, assertBackendEnvironment, assertStandaloneAdminConfig } from '../../../src/firebase/config';
import { assertPortalDoesNotPersist, getFirebaseCachePolicy } from '../../../src/firebase/persistence';
import { authorityCacheKey, requireAuthorityAdapter } from '../../../src/data/standaloneAuthority';

const legacy = readFirebaseClientConfig({});
assert.equal(legacy.profile, 'legacy');
assert.equal(legacy.enabled, false);
assert.equal(legacy.environment, 'disabled');

assert.throws(
  () => readFirebaseClientConfig({ VITE_BACKEND_PROFILE: 'legacy', VITE_FIREBASE_ENV: 'local' }),
  /legacy không được bật Firebase/,
);

const local = readFirebaseClientConfig({
  VITE_BACKEND_PROFILE: 'hybrid',
  VITE_FIREBASE_ENV: 'local',
});
assert.equal('rental' in createRepositoryContext(local), false);
assert.equal(local.projectId, 'demo-nk-local');
assert.equal(local.useEmulators, true);
assert.equal(local.functionsRegion, 'asia-southeast1');

assert.throws(
  () => readFirebaseClientConfig({
    VITE_BACKEND_PROFILE: 'hybrid',
    VITE_FIREBASE_ENV: 'local',
    VITE_FIREBASE_PROJECT_ID: 'real-project',
  }),
  /demo-/,
);

assert.throws(
  () => readFirebaseClientConfig({
    VITE_BACKEND_PROFILE: 'firebase',
    VITE_FIREBASE_ENV: 'prod',
    VITE_FIREBASE_PROJECT_ID: 'nk-prod',
  }),
  /App Check|VITE_FIREBASE_API_KEY/,
);

assert.doesNotThrow(() => assertBackendEnvironment(local, { environment: 'local', region: 'asia-southeast1' }));
assert.throws(() => assertBackendEnvironment(local, { environment: 'staging', region: 'asia-southeast1' }), /Sai Firebase environment/);
assert.throws(() => assertStandaloneAdminConfig(local), /VITE_BACKEND_PROFILE=firebase/);

const standaloneLocal = readFirebaseClientConfig({
  VITE_BACKEND_PROFILE: 'firebase',
  VITE_FIREBASE_ENV: 'local',
});
assert.doesNotThrow(() => assertStandaloneAdminConfig(standaloneLocal));
assert.throws(() => requireAuthorityAdapter('firebase', undefined, 'Scores'), /khong duoc fallback sang GAS/);
const firebaseAdapter = async () => ({ ok: true });
assert.equal(requireAuthorityAdapter('firebase', firebaseAdapter, 'Scores'), firebaseAdapter);
assert.equal(authorityCacheKey('scores-cache', 'firebase', 'ltnk-staging'), 'scores-cache:firebase:ltnk-staging');
assert.equal(authorityCacheKey('scores-cache', 'legacy'), 'scores-cache:legacy');
assert.throws(() => authorityCacheKey('scores-cache', 'firebase'), /project ID/);

const portalCache = getFirebaseCachePolicy('portal');
assert.equal(portalCache.persistent, false);
assert.doesNotThrow(() => assertPortalDoesNotPersist('portal', portalCache));
assert.throws(() => assertPortalDoesNotPersist('portal', { ...portalCache, persistent: true }), /không được bật persistent cache/);

const repository = createRepositoryContext(legacy);
assert.equal(repository.source, 'gas');
const legacyCapabilities = await repository.system.getCapabilities();
assert.equal(legacyCapabilities.domains.rental.readContract, '5.0-calendar-month');
assert.equal(legacyCapabilities.domains.portal.writesEnabled, false);
assert.doesNotThrow(() => assertDomainMutationAllowed(legacyCapabilities, 'rental', 'gas', '5.0-calendar-month'));
assert.throws(() => assertDomainMutationAllowed(legacyCapabilities, 'portal', 'gas'), /bị khóa/);

const capabilityData = {
  contractVersion: 'system-capabilities-v1',
  environment: 'local',
  region: 'asia-southeast1',
  serverTime: new Date().toISOString(),
  maintenance: { globalWriteLocked: true },
  actor: { role: 'admin', capabilities: ['finance.view', 'finance.create', 'finance.confirm'] },
  domains: Object.fromEntries([
    'training', 'enrollment', 'operations', 'scores', 'finance', 'rental', 'reports', 'portal',
  ].map(key => [key, {
    state: 'LEGACY_ONLY',
    readSource: 'gas',
    writeSource: 'locked',
    readContract: `${key}-v1`,
    writesEnabled: false,
  }])),
};
const envelope = parseSystemCapabilitiesEnvelope({
  ok: true,
  contractVersion: 'system-capabilities-v1',
  requestId: 'request-1',
  correlationId: 'request-1',
  serverTime: new Date().toISOString(),
  data: capabilityData,
});
assert.equal(envelope.ok, true);
assert.equal(envelope.data?.domains.rental.writesEnabled, false);
assert.equal(hasActionCapability(envelope.data, 'finance.confirm'), true);
assert.equal(hasActionCapability(envelope.data, 'finance.void'), false);
assert.throws(() => parseSystemCapabilitiesEnvelope({ ...envelope, contractVersion: 'old-contract' }), /chưa dùng contract tương thích/);

console.log('firebase foundation contract tests ok');
