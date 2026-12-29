import type { AppCheck } from 'firebase/app-check';

import { getFirebaseClientApp } from './app';
import { readFirebaseClientConfig, type FirebaseClientConfig, type FirebaseSurface } from './config';

const instances = new Map<string, Promise<AppCheck | null>>();

export function initializeFirebaseAppCheck(
  surface: FirebaseSurface,
  config: FirebaseClientConfig = readFirebaseClientConfig(),
): Promise<AppCheck | null> {
  if (!config.enabled || config.useEmulators) return Promise.resolve(null);
  if (!config.appCheckSiteKey) return Promise.reject(new Error('Thiếu App Check site key.'));
  const key = `${surface}:${config.environment}`;
  const existing = instances.get(key);
  if (existing) return existing;

  const promise = Promise.all([getFirebaseClientApp(surface, config), import('firebase/app-check')])
    .then(([app, { ReCaptchaEnterpriseProvider, initializeAppCheck }]) => initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(config.appCheckSiteKey),
      isTokenAutoRefreshEnabled: true,
    }));
  instances.set(key, promise);
  void promise.catch(() => {
    if (instances.get(key) === promise) instances.delete(key);
  });
  return promise;
}
