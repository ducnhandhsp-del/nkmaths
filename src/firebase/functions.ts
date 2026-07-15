import type { Functions } from 'firebase/functions';

import { getFirebaseClientApp } from './app';
import { readFirebaseClientConfig, type FirebaseClientConfig, type FirebaseSurface } from './config';

const emulatorConnected = new WeakSet<Functions>();

export async function getFirebaseFunctions(
  surface: FirebaseSurface,
  config: FirebaseClientConfig = readFirebaseClientConfig(),
): Promise<Functions> {
  const app = await getFirebaseClientApp(surface, config);
  const { connectFunctionsEmulator, getFunctions } = await import('firebase/functions');
  const functions = getFunctions(app, config.functionsRegion);
  if (config.useEmulators && !emulatorConnected.has(functions)) {
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    emulatorConnected.add(functions);
  }
  return functions;
}
