import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { setGlobalOptions } from 'firebase-functions/v2';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';

import { requireAdminActor } from './shared/auth';
import { buildSystemCapabilities } from './shared/capabilities';
import { REGION, SYSTEM_CAPABILITIES_CONTRACT, successEnvelope } from './shared/contracts';
import { logEvent } from './shared/logging';

initializeApp({ credential: applicationDefault() });
setGlobalOptions({ region: REGION, maxInstances: 10, memory: '256MiB', timeoutSeconds: 30 });

const db = getFirestore();
const emulator = process.env.FUNCTIONS_EMULATOR === 'true';

export const foundationHealth = onRequest({ region: REGION, cors: false }, (request, response) => {
  if (request.method !== 'GET') {
    response.status(405).json({ ok: false, errorCode: 'METHOD_NOT_ALLOWED' });
    return;
  }
  response.set('Cache-Control', 'no-store');
  response.status(200).json({
    ok: true,
    service: 'ltn-firebase-foundation',
    environment: emulator ? 'local' : process.env.LTN_FIREBASE_ENV || 'unknown',
    region: REGION,
    contractVersion: SYSTEM_CAPABILITIES_CONTRACT,
    serverTime: new Date().toISOString(),
  });
});

export const systemGetCapabilities = onCall({
  region: REGION,
  enforceAppCheck: !emulator,
}, async request => {
  const requestId = typeof request.data?.requestId === 'string' ? request.data.requestId : crypto.randomUUID();
  try {
    const actor = await requireAdminActor(request, db);
    const capabilities = await buildSystemCapabilities(db);
    logEvent('capabilities_read', { requestId, actorRole: actor.role, outcome: 'success' });
    return successEnvelope(SYSTEM_CAPABILITIES_CONTRACT, requestId, capabilities);
  } catch (error) {
    logEvent('capabilities_read', { requestId, outcome: 'rejected' });
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('internal', 'Không tải được cấu hình hệ thống.');
  }
});
