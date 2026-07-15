import { getAdminFirebaseAuth, signInAdminWithGoogle, signOutAdmin } from './auth';
import { readFirebaseClientConfig } from './config';
import { getFirebaseFirestore } from './firestore';

const ALLOWED_EMAILS = new Set([
  'ducnhandhsp@gmail.com',
  'kiensp98@gmail.com',
]);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

const environmentNode = document.querySelector<HTMLDivElement>('#environment');
const statusNode = document.querySelector<HTMLDivElement>('#status');
const signInButton = document.querySelector<HTMLButtonElement>('#sign-in');
const signOutButton = document.querySelector<HTMLButtonElement>('#sign-out');
const verifyAccessButton = document.querySelector<HTMLButtonElement>('#verify-access');

if (!environmentNode || !statusNode || !signInButton || !signOutButton || !verifyAccessButton) {
  throw new Error('Thiếu phần tử giao diện bootstrap Firebase.');
}

function setStatus(message: string, kind: 'neutral' | 'success' | 'error' = 'neutral') {
  statusNode.textContent = message;
  statusNode.dataset.kind = kind;
}

function setBusy(busy: boolean) {
  signInButton.disabled = busy;
  signOutButton.disabled = busy;
}

async function start() {
  if (!LOCAL_HOSTS.has(window.location.hostname)) {
    throw new Error('Trang bootstrap chỉ được chạy trên localhost hoặc 127.0.0.1.');
  }

  const config = readFirebaseClientConfig();
  if (config.environment !== 'dev' && config.environment !== 'staging') {
    throw new Error('Trang bootstrap chỉ chấp nhận Firebase dev hoặc staging.');
  }

  environmentNode.textContent = `Môi trường: ${config.environment} · Project: ${config.projectId}`;
  const auth = await getAdminFirebaseAuth(config);
  const { browserSessionPersistence, onAuthStateChanged, setPersistence } = await import('firebase/auth');
  await setPersistence(auth, browserSessionPersistence);

  onAuthStateChanged(auth, async user => {
    verifyAccessButton.disabled = !user;
    if (!user) {
      setStatus('Chưa đăng nhập. Hãy chọn lần lượt từng tài khoản trong allowlist.');
      return;
    }
    const email = user.email?.trim().toLowerCase() ?? '';
    if (!ALLOWED_EMAILS.has(email)) {
      await signOutAdmin(config);
      setStatus(`Tài khoản ${email || '(không có email)'} không nằm trong allowlist.`, 'error');
      return;
    }
    setStatus(`Đã ghi nhận ${email} trên ${config.environment}. Có thể đăng xuất để chọn tài khoản còn lại.`, 'success');
  });

  signInButton.addEventListener('click', async () => {
    setBusy(true);
    try {
      const result = await signInAdminWithGoogle(config);
      const email = result.user.email?.trim().toLowerCase() ?? '';
      if (!ALLOWED_EMAILS.has(email)) await signOutAdmin(config);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Không thể đăng nhập Google.', 'error');
    } finally {
      setBusy(false);
    }
  });

  signOutButton.addEventListener('click', async () => {
    setBusy(true);
    try {
      await signOutAdmin(config);
      setStatus('Đã đăng xuất. Có thể chọn tài khoản còn lại.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Không thể đăng xuất.', 'error');
    } finally {
      setBusy(false);
    }
  });

  verifyAccessButton.addEventListener('click', async () => {
    const user = auth.currentUser;
    if (!user) {
      setStatus('Cần đăng nhập trước khi kiểm tra quyền.', 'error');
      return;
    }
    setBusy(true);
    verifyAccessButton.disabled = true;
    try {
      await user.getIdToken(true);
      const db = await getFirebaseFirestore('admin', config);
      const { collection, doc, getDoc, getDocs, limit, query } = await import('firebase/firestore');
      const profile = await getDoc(doc(db, `users/${user.uid}`));
      const role = profile.get('role');
      const status = profile.get('status');
      const expectedRole = user.email?.toLowerCase() === 'ducnhandhsp@gmail.com' ? 'owner' : 'admin';
      if (!profile.exists() || role !== expectedRole || status !== 'active') {
        throw new Error('User document không khớp role/status dự kiến.');
      }

      let canListUsers = false;
      try {
        const users = await getDocs(query(collection(db, 'users'), limit(20)));
        canListUsers = users.size === 2;
      } catch (error) {
        const code = (error as { code?: string }).code ?? '';
        if (!code.includes('permission-denied')) throw error;
      }
      if ((expectedRole === 'owner') !== canListUsers) {
        throw new Error('Ma trận quyền owner/admin không đúng kỳ vọng.');
      }
      setStatus(`Kiểm tra đạt: ${expectedRole}, active, ma trận quyền đúng trên ${config.environment}.`, 'success');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Kiểm tra quyền thất bại.', 'error');
    } finally {
      setBusy(false);
      verifyAccessButton.disabled = !auth.currentUser;
    }
  });
}

start().catch(error => {
  setStatus(error instanceof Error ? error.message : 'Bootstrap Firebase thất bại.', 'error');
  setBusy(true);
});
