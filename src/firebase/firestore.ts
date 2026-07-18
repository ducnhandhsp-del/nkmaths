import type { Firestore } from 'firebase/firestore';
import { getFirebaseClientApp } from './app';
import { readFirebaseClientConfig, type FirebaseClientConfig, type FirebaseSurface } from './config';

const emulatorConnected = new WeakSet<Firestore>();

export async function getFirebaseFirestore(surface: FirebaseSurface, config: FirebaseClientConfig = readFirebaseClientConfig()): Promise<Firestore> {
  const app = await getFirebaseClientApp(surface, config);
  const { connectFirestoreEmulator, getFirestore } = await import('firebase/firestore');
  const db = getFirestore(app);
  if (config.useEmulators && !emulatorConnected.has(db)) {
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    emulatorConnected.add(db);
  }
  return db;
}

export const getAdminFirestore = (config: FirebaseClientConfig = readFirebaseClientConfig()) => getFirebaseFirestore('admin', config);
