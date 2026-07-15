import type { FirebaseSurface } from './config';

export type FirebaseCachePolicy = {
  persistent: boolean;
  clearOnSignOut: boolean;
  maxAgeMs: number;
};

const ADMIN_POLICY: FirebaseCachePolicy = {
  persistent: true,
  clearOnSignOut: false,
  maxAgeMs: 24 * 60 * 60 * 1000,
};

const PORTAL_POLICY: FirebaseCachePolicy = {
  persistent: false,
  clearOnSignOut: true,
  maxAgeMs: 0,
};

export function getFirebaseCachePolicy(surface: FirebaseSurface): FirebaseCachePolicy {
  return surface === 'portal' ? { ...PORTAL_POLICY } : { ...ADMIN_POLICY };
}

export function assertPortalDoesNotPersist(surface: FirebaseSurface, policy: FirebaseCachePolicy) {
  if (surface === 'portal' && policy.persistent) throw new Error('Parent Portal không được bật persistent cache.');
}
