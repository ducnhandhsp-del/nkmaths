import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'react-hot-toast';
import '../index.css';
import App from '../App';
import { initializeFirebaseAppCheck } from './appCheck';
import { getAdminFirebaseAuth, signInAdminWithGoogle } from './auth';
import { readFirebaseClientConfig } from './config';

const config = readFirebaseClientConfig();
function FirebaseAdminGate() { const [user, setUser] = useState<unknown>(undefined), [error, setError] = useState(''); useEffect(() => { let unsubscribe = () => {}; void Promise.all([initializeFirebaseAppCheck('admin', config), getAdminFirebaseAuth(config)]).then(([, auth]) => { void import('firebase/auth').then(({ onAuthStateChanged }) => { unsubscribe = onAuthStateChanged(auth, next => setUser(next)); }); }).catch(err => { setError(err instanceof Error ? err.message : 'Không khởi tạo được Firebase.'); setUser(null); }); return () => unsubscribe(); }, []); if (user === undefined) return <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', fontWeight: 800 }}>Đang xác minh Firebase…</div>; if (!user) return <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 20, background: '#f1f5f9' }}><section style={{ width: 'min(100%,420px)', background: 'white', border: '1px solid #e2e8f0', borderRadius: 16, padding: 24 }}><h1 style={{ margin: 0, fontSize: 22 }}>Đăng nhập Admin</h1><p style={{ color: '#64748b', lineHeight: 1.5 }}>Dùng tài khoản Google owner/admin đã được cấp quyền cho Firebase {config.environment}.</p>{error && <p style={{ color: '#dc2626' }}>{error}</p>}<button onClick={() => { setError(''); void signInAdminWithGoogle(config).catch(err => setError(err instanceof Error ? err.message : 'Đăng nhập thất bại.')); }} style={{ width: '100%', minHeight: 44, border: 0, borderRadius: 10, background: '#4f46e5', color: 'white', fontWeight: 900, cursor: 'pointer' }}>Đăng nhập bằng Google</button></section></div>; return <App />; }
createRoot(document.getElementById('root')!).render(<StrictMode><Toaster position="top-center" /><FirebaseAdminGate /></StrictMode>);
