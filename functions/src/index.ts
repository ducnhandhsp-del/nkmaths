import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { setGlobalOptions } from 'firebase-functions/v2';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret } from 'firebase-functions/params';

import { requireAdminActor } from './shared/auth';
import { studentHistoryRequest } from './training/studentHistory';
import { readMonthlyDrafts } from './training/monthlyDrafts';
import { monthlyRunAction, runScheduledMonthlyDrafts } from './training/monthlyAutomation';
import { reportAction } from './training/reportActions';
import { attentionSettings } from './training/attentionSettings';
import { attentionWorkflow, closeAttentionWeek } from './training/attentionWorkflow';
import { monday, shift } from './shared/attentionFlow';
import type { Actor } from './shared/contracts';
import { payloadHash } from './shared/idempotency';
import { buildSystemCapabilities } from './shared/capabilities';
import { REGION, SYSTEM_CAPABILITIES_CONTRACT, successEnvelope } from './shared/contracts';
import { logEvent, safeErrorMetadata } from './shared/logging';
import { isUuid, requireDomainWritesEnabled } from './shared/mutations';
import { executeOperationsWrite, OPERATIONS_WRITE_CONTRACT } from './operations/service';
import { executeScoresWrite, SCORES_WRITE_CONTRACT } from './scores/service';
import { executeFinanceWrite, FINANCE_WRITE_CONTRACT } from './finance/service';
import { executeReportsWrite, REPORTS_WRITE_CONTRACT } from './reports/service';
import { monthEndRequestId, previousLocalMonthKey } from './reports/monthEnd';
import { ENROLLMENT_CONTRACT_VERSION, TRAINING_CONTRACT_VERSION } from './training/contracts';
import { executeTrainingWrite, TRAINING_WRITE_CONTRACT } from './training/service';
import { RENTAL_CONTRACT_VERSION } from './rental/domain';
import { runRentalIntegritySweep } from './rental/integrity';
import { runTuitionPeriodSweep } from './finance/tuitionPeriodSweep';
import { getOnlineExamAccess as readOnlineExamAccess, issueOnlineExamTicket as createOnlineExamTicket } from './onlineExam/service';
import { captureGasRentalObservation, observeRentalParity } from './rental/observation';
import {
  collectRentalPeriod,
  createRentalSlot,
  endRentalSlot,
  getRentalMonth,
  rebuildRentalPeriods,
  reconcileRentalMonth,
  requireRentalWritesEnabled,
  updateRentalSlot,
  voidRentalPayment,
} from './rental/service';

initializeApp({ credential: applicationDefault() });
setGlobalOptions({ region: REGION, maxInstances: 10, memory: '256MiB', timeoutSeconds: 30 });

const db = getFirestore();
const emulator = process.env.FUNCTIONS_EMULATOR === 'true';
const rentalGasScriptUrl = defineSecret('RENTAL_GAS_SCRIPT_URL');
const rentalGasAdminToken = defineSecret('RENTAL_GAS_ADMIN_TOKEN');
const onlineExamSsoSecret = defineSecret('ONLINE_EXAM_SSO_SECRET');

const onlineExamCallableOptions = {
  region: REGION,
  enforceAppCheck: !emulator,
  secrets: [onlineExamSsoSecret],
};

const isOnlineExamStagingRuntime = () => process.env.LTN_FIREBASE_ENV === 'staging' || process.env.GCLOUD_PROJECT === 'ltnk-staging-20260715';

export const getOnlineExamAccess = onCall(onlineExamCallableOptions, async request => {
  if (!isOnlineExamStagingRuntime()) throw new HttpsError('not-found', 'Tính năng thi trực tuyến chưa được bật.');
  try {
    const result = await readOnlineExamAccess(db, getAuth(), request, onlineExamSsoSecret.value());
    logEvent('online_exam_access', { outcome: result.enabled ? 'enabled' : 'disabled' });
    return result;
  } catch (error) {
    logEvent('online_exam_access', { outcome: 'rejected' });
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('internal', 'Không kiểm tra được quyền thi trực tuyến.');
  }
});

export const issueOnlineExamTicket = onCall(onlineExamCallableOptions, async request => {
  if (!isOnlineExamStagingRuntime()) throw new HttpsError('not-found', 'Tính năng thi trực tuyến chưa được bật.');
  try {
    const result = await createOnlineExamTicket(db, getAuth(), request, onlineExamSsoSecret.value());
    logEvent('online_exam_ticket', { outcome: 'issued' });
    return result;
  } catch (error) {
    logEvent('online_exam_ticket', { outcome: 'rejected' });
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('internal', 'Không phát hành được vé thi trực tuyến.');
  }
});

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
    const capabilities = await buildSystemCapabilities(db, actor);
    logEvent('capabilities_read', { requestId, actorRole: actor.role, outcome: 'success' });
    return successEnvelope(SYSTEM_CAPABILITIES_CONTRACT, requestId, capabilities);
  } catch (error) {
    logEvent('capabilities_read', { requestId, outcome: 'rejected' });
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('internal', 'Không tải được cấu hình hệ thống.');
  }
});

export const studentReportAction = onCall({ region: REGION, enforceAppCheck: !emulator, timeoutSeconds: 300 }, async request =>
  reportAction(db, await requireAdminActor(request, db), request.data));

export const studentMonthlyDrafts = onCall({ region: REGION, enforceAppCheck: !emulator, timeoutSeconds: 300 }, async request =>
  readMonthlyDrafts(db, await requireAdminActor(request, db), request.data || {}));

export const studentMonthlyRun = onCall({
  region: REGION,
  enforceAppCheck: !emulator,
  timeoutSeconds: 540,
  memory: '512MiB',
}, async request => monthlyRunAction(db, await requireAdminActor(request, db), request.data || {}));

export const studentAttentionWorkflow = onCall({ region: REGION, enforceAppCheck: !emulator, timeoutSeconds: 300 }, async request =>
  attentionWorkflow(db, await requireAdminActor(request, db), request.data || {}));

export const studentAttentionSettings = onCall({ region: REGION, enforceAppCheck: !emulator }, async request => {
  const actor = await requireAdminActor(request, db);
  return attentionSettings(db, actor, request.data || {});
});

export const studentHistory = onCall({ region: REGION, enforceAppCheck: !emulator }, async request => {
  const actor = await requireAdminActor(request, db);
  return studentHistoryRequest(db, actor, request.data || {});
});

export const trainingWrite = onCall({
  region: REGION,
  enforceAppCheck: !emulator,
}, async request => {
  const data = request.data && typeof request.data === 'object' ? request.data as Record<string, unknown> : {};
  const command = data.command && typeof data.command === 'object' ? data.command as Record<string, unknown> : {};
  const requestId = typeof command.requestId === 'string' ? command.requestId : crypto.randomUUID();
  const action = typeof data.action === 'string' ? data.action : '';
  try {
    const actor = await requireAdminActor(request, db);
    await requireDomainWritesEnabled(db, 'training', TRAINING_CONTRACT_VERSION);
    if (action === 'transferStudents') await requireDomainWritesEnabled(db, 'enrollment', ENROLLMENT_CONTRACT_VERSION);
    if(action==='saveStudent' && (command.payload as Record<string,unknown> | undefined)?.tuitionMode) await requireDomainWritesEnabled(db,'finance','finance-v1');
    const result = await executeTrainingWrite(db, actor, data);
    logEvent('training_write', { requestId, action, actorRole: actor.role, outcome: 'success' });
    return successEnvelope(TRAINING_WRITE_CONTRACT, requestId, result);
  } catch (error) {
    logEvent('training_write', { requestId, action, outcome: 'rejected' });
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('internal', 'Không thực hiện được thao tác đào tạo.');
  }
});

export const operationsWrite = onCall({ region: REGION, enforceAppCheck: !emulator }, async request => {
  const data = request.data && typeof request.data === 'object' ? request.data as Record<string, unknown> : {};
  const command = data.command && typeof data.command === 'object' ? data.command as Record<string, unknown> : {};
  const requestId = typeof command.requestId === 'string' ? command.requestId : crypto.randomUUID();
  const action = typeof data.action === 'string' ? data.action : '';
  try {
    const actor = await requireAdminActor(request, db);
    await requireDomainWritesEnabled(db, 'operations', 'operations-v1');
    const result = await executeOperationsWrite(db, actor, data);
    logEvent('operations_write', { requestId, action, actorRole: actor.role, outcome: 'success' });
    return successEnvelope(OPERATIONS_WRITE_CONTRACT, requestId, result);
  } catch (error) {
    logEvent('operations_write', { requestId, action, outcome: 'rejected' });
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('internal', 'Không thực hiện được thao tác vận hành.');
  }
});

export const scoresWrite = onCall({ region: REGION, enforceAppCheck: !emulator }, async request => {
  const data=request.data&&typeof request.data==='object'?request.data as Record<string,unknown>:{};
  const command=data.command&&typeof data.command==='object'?data.command as Record<string,unknown>:{};
  const requestId=typeof command.requestId==='string'?command.requestId:crypto.randomUUID(),action=typeof data.action==='string'?data.action:'';
  try{const actor=await requireAdminActor(request,db);await requireDomainWritesEnabled(db,'scores','scores-v3-firestore');const result=await executeScoresWrite(db,actor,data);logEvent('scores_write',{requestId,action,actorRole:actor.role,outcome:'success'});return successEnvelope(SCORES_WRITE_CONTRACT,requestId,result);}catch(error){logEvent('scores_write',{requestId,action,outcome:'rejected'});if(error instanceof HttpsError)throw error;throw new HttpsError('internal','Không thực hiện được thao tác điểm số.');}
});

export const financeWrite = onCall({ region: REGION, enforceAppCheck: !emulator }, async request => {
  const data=request.data&&typeof request.data==='object'?request.data as Record<string,unknown>:{};
  const command=data.command&&typeof data.command==='object'?data.command as Record<string,unknown>:{};
  const requestId=typeof command.requestId==='string'?command.requestId:crypto.randomUUID(),action=typeof data.action==='string'?data.action:'';
  let actor: Actor | undefined;
  try {
    actor = await requireAdminActor(request, db);
    await requireDomainWritesEnabled(db, 'finance', 'finance-v1');
    const result = await executeFinanceWrite(db, actor, data);
    logEvent('finance_write', { requestId, action, actorRole: actor.role, outcome: 'success' });
    return successEnvelope(FINANCE_WRITE_CONTRACT, requestId, result);
  } catch (error) {
    logEvent('finance_write', { requestId, action, outcome: 'rejected', ...safeErrorMetadata(error) });
    if (actor && isUuid(requestId) && ['updatePayment', 'updateExpense', 'saveTuitionRateChange'].includes(action)) {
      const errorCode = error instanceof HttpsError ? error.code : 'internal';
      const failureId = payloadHash({ uid: actor.uid, requestId, action, errorCode });
      try {
        await db.doc(`auditLogs/FAILED-${failureId}`).set({ schemaVersion: 2, actorUid: actor.uid, actorRole: actor.role, requestId, action: `finance.${action}`, resultCode: 'FAILED', errorCode, occurredAt: new Date(), source: 'admin-web', changedFields: [], ...(Number.isSafeInteger(command.expectedVersion) ? { expectedVersion: command.expectedVersion } : {}) });
      } catch (auditError) {
        logEvent('finance_failed_audit_error', { requestId, ...safeErrorMetadata(auditError) });
      }
    }
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('internal', 'Không thực hiện được thao tác tài chính.');
  }
});

export const reportsWrite = onCall({region:REGION,enforceAppCheck:!emulator},async request=>{const data=request.data&&typeof request.data==='object'?request.data as Record<string,unknown>:{};const command=data.command&&typeof data.command==='object'?data.command as Record<string,unknown>:{};const requestId=typeof command.requestId==='string'?command.requestId:crypto.randomUUID(),action=typeof data.action==='string'?data.action:'';try{const actor=await requireAdminActor(request,db);await requireDomainWritesEnabled(db,'reports','reports-v1');const result=await executeReportsWrite(db,actor,data);logEvent('reports_write',{requestId,action,actorRole:actor.role,outcome:'success'});return successEnvelope(REPORTS_WRITE_CONTRACT,requestId,result);}catch(error){logEvent('reports_write',{requestId,action,outcome:'rejected'});if(error instanceof HttpsError)throw error;throw new HttpsError('internal','Không thực hiện được thao tác báo cáo/cài đặt.');}});

export const tuitionMonthEndSnapshot = onSchedule({
  region: REGION,
  schedule: '10 0 1 * *',
  timeZone: 'Asia/Ho_Chi_Minh',
  retryCount: 2,
  timeoutSeconds: 300,
  memory: '512MiB',
}, async () => {
  const monthKey = previousLocalMonthKey();
  const requestId = monthEndRequestId(monthKey);
  try {
    await requireDomainWritesEnabled(db, 'reports', 'reports-v1');
    const actor = { uid: 'system:tuition-month-end', role: 'owner' as const, capabilities: ['reports.rebuild' as const] };
    const result = await executeReportsWrite(db, actor, {
      action: 'rebuildTuitionMonthlySnapshot',
      command: { requestId, payload: { monthKey }, reason: `Tự động chốt công nợ cuối tháng ${monthKey}` },
    }, 'scheduled-job');
    logEvent('tuition_month_end_snapshot', { requestId, monthKey, outcome: 'success' });
    void result;
  } catch (error) {
    logEvent('tuition_month_end_snapshot', { requestId, monthKey, outcome: 'failed', ...safeErrorMetadata(error) });
    throw error;
  }
});

const rentalCallableOptions = { region: REGION, enforceAppCheck: !emulator } as const;
const rentalRequestId = (data: unknown): string => {
  const value = data && typeof data === 'object' ? (data as Record<string, unknown>).requestId : undefined;
  return typeof value === 'string' && value ? value : crypto.randomUUID();
};

export const rentalGetMonth = onCall(rentalCallableOptions, async request => {
  const requestId = rentalRequestId(request.data);
  const actor = await requireAdminActor(request, db);
  const result = await getRentalMonth(db, request.data);
  logEvent('rental_get_month', { requestId, actorRole: actor.role, outcome: 'success' });
  return successEnvelope(RENTAL_CONTRACT_VERSION, requestId, result);
});

export const rentalCreateSlot = onCall(rentalCallableOptions, async request => {
  const requestId = rentalRequestId(request.data);
  const actor = await requireAdminActor(request, db);
  await requireRentalWritesEnabled(db);
  const result = await createRentalSlot(db, actor, request.data);
  logEvent('rental_create_slot', { requestId, actorRole: actor.role, outcome: 'success' });
  return successEnvelope(RENTAL_CONTRACT_VERSION, requestId, result);
});

export const rentalUpdateSlot = onCall(rentalCallableOptions, async request => {
  const requestId = rentalRequestId(request.data);
  const actor = await requireAdminActor(request, db);
  await requireRentalWritesEnabled(db);
  const result = await updateRentalSlot(db, actor, request.data);
  logEvent('rental_update_slot', { requestId, actorRole: actor.role, outcome: 'success' });
  return successEnvelope(RENTAL_CONTRACT_VERSION, requestId, result);
});

export const rentalEndSlot = onCall(rentalCallableOptions, async request => {
  const requestId = rentalRequestId(request.data);
  const actor = await requireAdminActor(request, db);
  await requireRentalWritesEnabled(db);
  const result = await endRentalSlot(db, actor, request.data);
  logEvent('rental_end_slot', { requestId, actorRole: actor.role, outcome: 'success' });
  return successEnvelope(RENTAL_CONTRACT_VERSION, requestId, result);
});

export const rentalCollectPeriod = onCall(rentalCallableOptions, async request => {
  const requestId = rentalRequestId(request.data);
  const actor = await requireAdminActor(request, db);
  await requireRentalWritesEnabled(db);
  const result = await collectRentalPeriod(db, actor, request.data);
  logEvent('rental_collect_period', { requestId, actorRole: actor.role, outcome: 'success' });
  return successEnvelope(RENTAL_CONTRACT_VERSION, requestId, result);
});

export const rentalVoidPayment = onCall(rentalCallableOptions, async request => {
  const requestId = rentalRequestId(request.data);
  const actor = await requireAdminActor(request, db);
  await requireRentalWritesEnabled(db);
  const result = await voidRentalPayment(db, actor, request.data);
  logEvent('rental_void_payment', { requestId, actorRole: actor.role, outcome: 'success' });
  return successEnvelope(RENTAL_CONTRACT_VERSION, requestId, result);
});

export const rentalRebuildPeriods = onCall(rentalCallableOptions, async request => {
  const requestId = rentalRequestId(request.data);
  const actor = await requireAdminActor(request, db);
  await requireRentalWritesEnabled(db);
  const result = await rebuildRentalPeriods(db, actor, request.data);
  logEvent('rental_rebuild_periods', { requestId, actorRole: actor.role, outcome: 'success' });
  return successEnvelope(RENTAL_CONTRACT_VERSION, requestId, result);
});

export const rentalReconcileMonth = onCall(rentalCallableOptions, async request => {
  const requestId = rentalRequestId(request.data);
  const actor = await requireAdminActor(request, db);
  const result = await reconcileRentalMonth(db, request.data);
  logEvent('rental_reconcile_month', { requestId, actorRole: actor.role, outcome: 'success' });
  return successEnvelope(RENTAL_CONTRACT_VERSION, requestId, result);
});

export const studentAttentionWeekly = onSchedule({
  region: REGION, schedule: '0 6 * * 1', timeZone: 'Asia/Ho_Chi_Minh', retryCount: 2, timeoutSeconds: 540, maxInstances: 1,
}, async event => {
  const day = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(event.scheduleTime));
  await closeAttentionWeek(db, shift(monday(day),-7));
});

export const studentMonthlyAutoDrafts = onSchedule({
  region: REGION,
  schedule: '0 6 1 * *',
  timeZone: 'Asia/Ho_Chi_Minh',
  retryCount: 2,
  timeoutSeconds: 540,
  memory: '512MiB',
  maxInstances: 1,
}, async event => {
  await runScheduledMonthlyDrafts(db, event.scheduleTime);
});

export const tuitionPeriodSweep = onSchedule({
  region: REGION, schedule: '15 0 * * *', timeZone: 'Asia/Ho_Chi_Minh', retryCount: 1, timeoutSeconds: 540, maxInstances: 1,
}, async () => {
  const environment = emulator ? 'local' : process.env.LTN_FIREBASE_ENV || 'unknown';
  if (!['dev','staging','prod','local'].includes(environment)) {
    logEvent('tuition_period_sweep',{outcome:'skipped',reason:'environment_not_enabled'});return;
  }
  const result = await runTuitionPeriodSweep(db);
  logEvent('tuition_period_sweep',{outcome:result.blocked?'needs_review':'success',businessDate:result.businessDate,created:result.created,existing:result.existing,blocked:result.blocked,skipped:result.skipped});
  for(const item of result.rows.filter(row=>row.status==='blocked'))logEvent('tuition_period_sweep_blocked',{studentId:item.studentId,reason:item.reason});
});

export const rentalIntegritySweep = onSchedule({
  region: REGION,
  schedule: '30 2 * * *',
  timeZone: 'Asia/Ho_Chi_Minh',
  retryCount: 0,
}, async () => {
  const environment = emulator ? 'local' : process.env.LTN_FIREBASE_ENV || 'unknown';
  if (environment !== 'dev' && environment !== 'staging' && environment !== 'prod' && environment !== 'local') {
    logEvent('rental_integrity_sweep', { outcome: 'skipped', reason: 'environment_not_enabled' });
    return;
  }
  const result = await runRentalIntegritySweep(db);
  logEvent('rental_integrity_sweep', {
    outcome: result.ok ? 'success' : 'drift',
    monthCount: result.monthCount,
    driftMonthCount: result.driftMonthCount,
  });
  if (!result.ok) {
    const failed = result.months.filter(m => m.issues?.some(i => i.code === 'MONTH_CHECK_FAILED'));
    // A completed check can report financial drift. Keep the health result red
    // and emit a structured error, while reserving job failure for incomplete checks.
    console.error(JSON.stringify({
      severity: 'ERROR', message: 'RENTAL_INTEGRITY_DRIFT', ok: false,
      driftMonths: result.months.filter(m => !m.ok).map(m => m.monthKey),
      failedMonths: failed.map(m => m.monthKey),
    }));
    if (failed.length) throw new Error(`RENTAL_INTEGRITY_INCOMPLETE:${failed.length}`);
  }
});

export const rentalShadowObservation = process.env.LTN_FIREBASE_ENV === 'staging' ? onSchedule({
  region: REGION,
  schedule: '15 3 * * *',
  timeZone: 'Asia/Ho_Chi_Minh',
  retryCount: 0,
  timeoutSeconds: 300,
  secrets: [rentalGasScriptUrl, rentalGasAdminToken],
}, async () => {
  const environment = emulator ? 'local' : process.env.LTN_FIREBASE_ENV || 'unknown';
  if (environment !== 'staging') {
    logEvent('rental_shadow_observation', { outcome: 'skipped', reason: 'environment_not_staging' });
    return;
  }
  const routing = (await db.doc('settings/backendRouting').get()).data() || {};
  const rental = ((routing.domains as Record<string, unknown> | undefined)?.rental || {}) as Record<string, unknown>;
  if (routing.globalWriteLocked !== true || rental.writesEnabled !== false || rental.writeSource !== 'locked') {
    logEvent('rental_shadow_observation', { outcome: 'blocked', reason: 'write_not_locked' });
    throw new Error('RENTAL_OBSERVATION_WRITE_NOT_LOCKED');
  }
  const snapshot = await captureGasRentalObservation(rentalGasScriptUrl.value(), rentalGasAdminToken.value(), '2026-06', '2027-05');
  const report = await observeRentalParity(db, 'ltnk-staging-20260715', snapshot, [{
    refHash: 'e07e755b75d6aa09', action: 'preserve-source-period', approvedBy: 'owner',
    approvedAt: '2026-07-16T00:00:00.000+07:00',
    reason: 'Owner confirmed Hóa 12 actually started on 2026-06-14; preserve the June historical period.',
  }]);
  logEvent('rental_shadow_observation', {
    outcome: report.verified ? 'success' : 'drift', checked: report.checked, matched: report.matched,
    mismatchCount: report.mismatches.length, moneyDifference: report.moneyDifference,
  });
  if (!report.verified) throw new Error(`RENTAL_SHADOW_DRIFT:${report.mismatches.length}:${report.moneyDifference}`);
}) : undefined;
