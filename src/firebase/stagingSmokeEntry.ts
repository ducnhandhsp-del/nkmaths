import { initializeFirebaseAppCheck } from './appCheck';
import { signInAdminWithGoogle } from './auth';
import { assertBackendEnvironment, readFirebaseClientConfig, type FirebaseSurface } from './config';
import { getFirebaseFunctions } from './functions';
import { parseRentalMonthEnvelope } from '../data/contracts/rental';

const surface = String(import.meta.env.VITE_FIREBASE_SURFACE ?? '') as FirebaseSurface;
if (surface !== 'admin' && surface !== 'portal') throw new Error('VITE_FIREBASE_SURFACE phải là admin hoặc portal.');

const config = readFirebaseClientConfig();
if (config.environment !== 'staging' && config.environment !== 'prod') throw new Error('Smoke page chỉ được build cho staging/production.');

const metaNode = document.querySelector<HTMLDivElement>('#meta');
const appCheckStatus = document.querySelector<HTMLDivElement>('#app-check-status');
const backendStatus = document.querySelector<HTMLDivElement>('#backend-status');
const rentalStatus = document.querySelector<HTMLDivElement>('#rental-status');
const retryButton = document.querySelector<HTMLButtonElement>('#retry');
const adminTestButton = document.querySelector<HTMLButtonElement>('#admin-test');

if (!metaNode || !appCheckStatus || !backendStatus || !rentalStatus || !retryButton || !adminTestButton) {
  throw new Error('Thiếu phần tử giao diện staging smoke.');
}

metaNode.textContent = `Surface: ${surface} · Project: ${config.projectId} · Region: ${config.functionsRegion}`;
adminTestButton.hidden = surface !== 'admin';
rentalStatus.hidden = surface !== 'admin';

function setStatus(node: HTMLDivElement, message: string, kind: 'neutral' | 'success' | 'error' = 'neutral') {
  node.textContent = message;
  node.dataset.kind = kind;
}

async function verifyAppCheck() {
  retryButton.disabled = true;
  try {
    const appCheck = await initializeFirebaseAppCheck(surface, config);
    if (!appCheck) throw new Error('App Check chưa được khởi tạo.');
    const { getToken } = await import('firebase/app-check');
    const result = await getToken(appCheck, true);
    if (!result.token) throw new Error('Không nhận được App Check token.');
    setStatus(appCheckStatus, `App Check đạt trên ${surface} ${config.environment}.`, 'success');
  } catch (error) {
    setStatus(appCheckStatus, error instanceof Error ? error.message : 'App Check thất bại.', 'error');
    throw error;
  } finally {
    retryButton.disabled = false;
  }
}

retryButton.addEventListener('click', () => {
  verifyAppCheck().catch(() => undefined);
});

adminTestButton.addEventListener('click', async () => {
  adminTestButton.disabled = true;
  try {
    await verifyAppCheck();
    const signIn = await signInAdminWithGoogle(config);
    await signIn.user.getIdToken(true);
    const functions = await getFirebaseFunctions('admin', config);
    const { httpsCallable } = await import('firebase/functions');
    const callable = httpsCallable(functions, 'systemGetCapabilities');
    const response = await callable({ requestId: crypto.randomUUID() });
    const envelope = response.data as {
      ok?: boolean;
      data?: { environment?: string; region?: string };
    };
    if (!envelope.ok || !envelope.data?.environment || !envelope.data?.region) {
      throw new Error('Capability contract không hợp lệ.');
    }
    assertBackendEnvironment(config, {
      environment: envelope.data.environment,
      region: envelope.data.region,
    });
    setStatus(backendStatus, `Backend đạt cho ${signIn.user.email ?? 'Google user'}; contract và environment khớp.`, 'success');
    const rentalCallable = httpsCallable(functions, 'rentalGetMonth');
    const rentalResponse = await rentalCallable({ monthKey: '2026-07', requestId: crypto.randomUUID() });
    const rentalEnvelope = parseRentalMonthEnvelope(rentalResponse.data);
    if (!rentalEnvelope.ok || !rentalEnvelope.data) throw new Error('Rental staging contract không hợp lệ.');
    const rental = rentalEnvelope.data;
    if (rental.slots.length !== 4 || rental.kpis.totalSessions !== 40 || rental.kpis.amountDue !== 2_400_000) {
      throw new Error('Rental staging baseline tháng 07/2026 không khớp dữ liệu đã đối soát.');
    }
    setStatus(
      rentalStatus,
      `Thuê phòng đạt: ${rental.slots.length} suất · ${rental.kpis.totalSessions} buổi · ${new Intl.NumberFormat('vi-VN').format(rental.kpis.amountDue)}đ · nguồn Firebase.`,
      'success',
    );
  } catch (error) {
    setStatus(backendStatus, error instanceof Error ? error.message : 'Backend smoke thất bại.', 'error');
    setStatus(rentalStatus, 'Chưa xác minh được dữ liệu Thuê phòng Firebase.', 'error');
  } finally {
    adminTestButton.disabled = false;
  }
});

verifyAppCheck().catch(() => undefined);
