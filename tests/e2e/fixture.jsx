import { createRoot } from 'react-dom/client';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { getAdminFirebaseAuth } from '../../src/firebase/auth';
import { readFirebaseClientConfig } from '../../src/firebase/config';
import { AppErrorBoundary } from '../../src/AppErrorBoundary';

const config = readFirebaseClientConfig();
if (!config.useEmulators || config.projectId !== 'demo-nk-e2e') throw Error('Emulator only');

function Crash() {
  if (!window.recovered) throw Error('fixture-private-detail');
  return <div>Đã khôi phục</div>;
}

if (location.hash === '#runtime') {
  createRoot(document.getElementById('root')).render(<AppErrorBoundary><Crash /></AppErrorBoundary>);
} else {
  window.signInOwner = async ({ email, password }) => {
    await signInWithEmailAndPassword(await getAdminFirebaseAuth(config), email, password);
  };
}
