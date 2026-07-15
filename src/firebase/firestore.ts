import type { Firestore } from 'firebase/firestore';

import { getFirebaseClientApp } from './app';
import { readFirebaseClientConfig, type FirebaseClientConfig, type FirebaseSurface } from './config';

const emulatorConnected = new WeakSet<Firestore>();

export async function getFirebaseFirestore(
  surface: FirebaseSurface,
  config: FirebaseClientConfig = readFirebaseClientConfig(),
): Promise<Firestore> {
  const app = await getFirebaseClientApp(surface, config);
  const { connectFirestoreEmulator, getFirestore } = await import('firebase/firestore');
  const firestore = getFirestore(app);
  if (config.useEmulators && !emulatorConnected.has(firestore)) {
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    emulatorConnected.add(firestore);
  }
  return firestore;
}
