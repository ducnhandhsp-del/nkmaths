import { StrictMode, Suspense, useEffect, useState } from 'react';
import { AppErrorBoundary, isChunkLoadError, retryableLazy as lazy } from '../AppErrorBoundary';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'react-hot-toast';
import type { User } from 'firebase/auth';
import '../index.css';
import { ensureAdminFirebaseAccess } from './access';
import { getAdminFirebaseAuth, signInAdminWithGoogle, signOutAdmin } from './auth';
import { assertStandaloneAdminConfig, readFirebaseClientConfig } from './config';

const App = lazy(() => import('../App'));

const verifyingSession = (
  <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 20, background: '#f1f5f9', color: '#0f172a' }}>
    <section aria-live="polite" style={{ width: 'min(100%, 360px)', display: 'grid', justifyItems: 'center', gap: 12, padding: 22, border: '1px solid #e2e8f0', borderRadius: 16, background: '#fff', boxShadow: '0 18px 50px rgba(15,23,42,0.08)' }}>
      <div style={{ width: 34, height: 34, borderRadius: 999, border: '3px solid #c7d2fe', borderTopColor: '#4f46e5', animation: 'spin 0.8s linear infinite' }} />
      <div style={{ fontSize: 15, fontWeight: 900 }}>Đang xác minh phiên Google</div>
      <div style={{ color: '#64748b', fontSize: 12, fontWeight: 650, textAlign: 'center', lineHeight: 1.5 }}>Phiên đăng nhập được khôi phục tự động. Bạn không cần nhập mã admin.</div>
    </section>
  </div>
);

function FirebaseAdminGate() {
  const [config] = useState(() => {
    const config = readFirebaseClientConfig();
    assertStandaloneAdminConfig(config);
    return config;
  });
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [role, setRole] = useState<'owner' | 'admin' | undefined>();
  const [chunkError, setChunkError] = useState<unknown>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    void Promise.all([
      getAdminFirebaseAuth(config),
      import('firebase/auth').then(({ onAuthStateChanged }) => onAuthStateChanged),
    ])
      .then(([auth, onAuthStateChanged]) => {
        if (!active) return;
        unsubscribe = onAuthStateChanged(auth, next => {
          if (!next) {
            setUser(null);
            setRole(undefined);
            return;
          }
          setUser(undefined);
          setRole(undefined);
          void ensureAdminFirebaseAccess(config, { forceTokenRefresh: true }).then(access => {
              if (!active || access.user.uid !== next.uid) return;
              setUser(access.user);
              setRole(access.role);
              setError('');
            }).catch(err => {
              if (!active) return;
              if (isChunkLoadError(err)) return setChunkError(err);
              setError(err instanceof Error ? err.message : 'Không xác minh được phiên Firebase.');
              setUser(null);
              setRole(undefined);
            });
        });
      })
      .catch(err => {
        if (!active) return;
        if (isChunkLoadError(err)) return setChunkError(err);
        setError(err instanceof Error ? err.message : 'Không khởi tạo được Firebase.');
        setUser(null);
      });
    return () => { active = false; unsubscribe(); };
  }, [config]);

  if (chunkError) throw chunkError;
  if (user === undefined) return verifyingSession;

  if (!user) return (
    <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 20, background: '#f1f5f9' }}>
      <section style={{ width: 'min(100%,420px)', background: 'white', border: '1px solid #e2e8f0', borderRadius: 16, padding: 24 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>Đăng nhập Admin</h1>
        <p style={{ color: '#64748b', lineHeight: 1.5 }}>Dùng tài khoản Google owner/admin đã được cấp quyền.</p>
        {error && <p style={{ color: '#dc2626' }}>{error}</p>}
        <button onClick={() => { setError(''); void signInAdminWithGoogle(config).catch(err => setError(err instanceof Error ? err.message : 'Đăng nhập thất bại.')); }} style={{ width: '100%', minHeight: 44, border: 0, borderRadius: 10, background: '#4f46e5', color: 'white', fontWeight: 900, cursor: 'pointer' }}>Đăng nhập bằng Google</button>
      </section>
    </div>
  );

  return (
    <Suspense fallback={verifyingSession}>
      <App key={user.uid} firebaseAccount={{ uid: user.uid, role, displayName: user.displayName, email: user.email, photoURL: user.photoURL }} onFirebaseSignOut={() => signOutAdmin(config)} />
    </Suspense>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode>
  <AppErrorBoundary>
    <Toaster position="top-center" />
    <FirebaseAdminGate />
  </AppErrorBoundary>
</StrictMode>);
