import type { Auth } from 'firebase/auth';

import { getFirebaseClientApp } from './app';
import { readFirebaseClientConfig, type FirebaseClientConfig } from './config';

const emulatorConnected = new WeakSet<Auth>();

export async function getAdminFirebaseAuth(config: FirebaseClientConfig = readFirebaseClientConfig()): Promise<Auth> {
  const app = await getFirebaseClientApp('admin', config);
  const { connectAuthEmulator, getAuth } = await import('firebase/auth');
  const auth = getAuth(app);
  if (config.useEmulators && !emulatorConnected.has(auth)) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    emulatorConnected.add(auth);
  }
  return auth;
}

export async function signInAdminWithGoogle(config: FirebaseClientConfig = readFirebaseClientConfig()) {
  const auth = await getAdminFirebaseAuth(config);
  const { GoogleAuthProvider, signInWithPopup } = await import('firebase/auth');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, provider);
}

import { clearPersistedAttendanceCaches } from '../data/adapters/firebase/coreRefresh';

export async function signOutAdmin(config: FirebaseClientConfig = readFirebaseClientConfig()) {
  clearPersistedAttendanceCaches();
  const auth = await getAdminFirebaseAuth(config);
  const { signOut } = await import('firebase/auth');
  return signOut(auth);
}
