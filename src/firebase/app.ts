import type { FirebaseApp } from 'firebase/app';

import { readFirebaseClientConfig, type FirebaseClientConfig, type FirebaseSurface } from './config';

const appPromises = new Map<string, Promise<FirebaseApp>>();

export function getFirebaseClientApp(
  surface: FirebaseSurface,
  config: FirebaseClientConfig = readFirebaseClientConfig(),
): Promise<FirebaseApp> {
  if (!config.enabled) return Promise.reject(new Error('Firebase chưa được bật cho build này.'));
  const appName = `ltn-${surface}-${config.environment}`;
  const existing = appPromises.get(appName);
  if (existing) return existing;

  const promise = import('firebase/app').then(({ getApp, getApps, initializeApp }) => {
    const found = getApps().find(app => app.name === appName);
    if (found) return getApp(appName);
    return initializeApp({
      apiKey: config.apiKey,
      authDomain: config.authDomain,
      projectId: config.projectId,
      appId: config.appId,
    }, appName);
  });
  appPromises.set(appName, promise);
  void promise.catch(() => {
    if (appPromises.get(appName) === promise) appPromises.delete(appName);
  });
  return promise;
}

export function resetFirebaseClientAppsForTests() {
  appPromises.clear();
}
