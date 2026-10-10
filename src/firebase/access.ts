import type { User } from 'firebase/auth';

import { initializeFirebaseAppCheck } from './appCheck';
import { getAdminFirebaseAuth } from './auth';
import { readFirebaseClientConfig, type FirebaseClientConfig } from './config';

export type AdminFirebaseAccess = {
  user: User;
  role: 'owner' | 'admin' | undefined;
};

type AdminAccessDependencies = {
  initializeAppCheck: () => Promise<unknown>;
  getAuth: () => Promise<{
    authStateReady: () => Promise<void>;
    currentUser: User | null;
  }>;
};

export async function ensureAdminFirebaseAccessWith(
  dependencies: AdminAccessDependencies,
  options: { forceTokenRefresh?: boolean } = {},
): Promise<AdminFirebaseAccess> {
  await dependencies.initializeAppCheck();
  const auth = await dependencies.getAuth();
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) throw new Error('Cần đăng nhập Google để truy cập Firebase.');
  const token = await user.getIdTokenResult(options.forceTokenRefresh === true);
  const claim = String(token.claims.role || '');
  return {
    user,
    role: claim === 'owner' || claim === 'admin' ? claim : undefined,
  };
}

export async function ensureAdminFirebaseAccess(
  config: FirebaseClientConfig = readFirebaseClientConfig(),
  options: { forceTokenRefresh?: boolean } = {},
): Promise<AdminFirebaseAccess> {
  return ensureAdminFirebaseAccessWith({
    initializeAppCheck: () => initializeFirebaseAppCheck('admin', config),
    getAuth: () => getAdminFirebaseAuth(config),
  }, options);
}

/** Callable authentication only; roles remain enforced by the server. */
export async function prepareAdminFirebaseCallable(
  config: FirebaseClientConfig,
  forceTokenRefresh = false,
): Promise<void> {
  const [appCheck, auth] = await Promise.all([
    initializeFirebaseAppCheck('admin', config),
    getAdminFirebaseAuth(config),
  ]);
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) throw Object.assign(new Error('Phiên đăng nhập đã kết thúc. Hãy đăng nhập lại; nội dung đang nhập vẫn được giữ.'), { code: 'auth/user-token-expired' });
  // Prime SDK caches before invoking: the SDK's HTTP timeout does not cover
  // token acquisition. No role/claim parsing or forced refresh on normal saves.
  await Promise.all([
    user.getIdToken(forceTokenRefresh),
    appCheck ? import('firebase/app-check').then(({ getToken }) => getToken(appCheck, false)) : Promise.resolve(),
  ]);
}
